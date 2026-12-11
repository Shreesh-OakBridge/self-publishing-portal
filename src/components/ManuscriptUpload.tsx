import { useEffect, useState, Fragment } from 'react';
import { FileText, UploadCloud, ShieldAlert, Loader2, CheckCircle, AlertCircle, ChevronDown, Link as LinkIcon, ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useContent } from '../content/ContentProvider';
import EditorialReview from './EditorialReview';

const BUCKET = 'manuscripts';
const ACCEPT = '.doc,.docx,.pdf,.rtf,.odt,.epub';
const MAX_MB = 50;
const MAX_BYTES = MAX_MB * 1024 * 1024;
const URL_REGEX = /^https?:\/\/.+/i;

interface Manuscript {
  id: string;
  title: string;
  genre: string | null;
  file_name: string | null;
  external_url: string | null;
  word_count: number | null;
  status: string;
  content: string | null;
  expert_review_status: string | null;
  expert_review_feedback: string | null;
  expert_review_price: number | null;
  created_at: string;
}

const countWords = (t: string) => t.trim().match(/\S+/g)?.length ?? 0;

const STATUS_COLOR: Record<string, string> = {
  submitted: 'bg-amber-100 text-amber-800',
  in_review: 'bg-blue-100 text-blue-800',
  accepted: 'bg-green-100 text-green-800',
  changes_requested: 'bg-rose-100 text-rose-800',
};
const STATUS_LABEL: Record<string, string> = {
  submitted: 'Submitted',
  in_review: 'In Review',
  accepted: 'Accepted',
  changes_requested: 'Changes Requested',
};
const fmt = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

export default function ManuscriptUpload({ hideHeading = false }: { hideHeading?: boolean }) {
  const { user } = useAuth();
  const { contentPolicy } = useContent().manuscript;
  const [items, setItems] = useState<Manuscript[]>([]);
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [wordCount, setWordCount] = useState<number | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [counting, setCounting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Large-file fallback: instead of uploading, the author pastes a shareable
  // download link (Drive/Dropbox/WeTransfer/etc.) and we store the URL.
  const [useLink, setUseLink] = useState(false);
  const [externalUrl, setExternalUrl] = useState('');

  // Auto-detect word count: native for text files, mammoth for .docx.
  const handleFile = async (f: File | null) => {
    if (f && f.size > MAX_BYTES) {
      setStatus({
        type: 'err',
        msg: `That file is ${(f.size / 1024 / 1024).toFixed(1)} MB — over our ${MAX_MB} MB upload limit. No problem: paste a shareable download link below (Google Drive, Dropbox, WeTransfer, etc.) instead.`,
      });
      setFile(null);
      setWordCount(null);
      setExtractedText('');
      setUseLink(true);
      return;
    }
    setStatus(null);
    setFile(f);
    setWordCount(null);
    setExtractedText('');
    if (!f) return;
    const ext = f.name.split('.').pop()?.toLowerCase() || '';
    setCounting(true);
    try {
      if (['txt', 'md', 'rtf', 'csv'].includes(ext)) {
        const raw = await f.text();
        setExtractedText(raw);
        setWordCount(countWords(raw));
      } else if (ext === 'docx') {
        const arrayBuffer = await f.arrayBuffer();
        const mod = (await import('mammoth')) as unknown as {
          default?: { extractRawText: (i: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> };
          extractRawText: (i: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
        };
        const mammoth = mod.default ?? mod;
        const res = await mammoth.extractRawText({ arrayBuffer });
        setExtractedText(res.value || '');
        setWordCount(countWords(res.value || ''));
      } else {
        setWordCount(null); // pdf/doc/odt/epub — author enters manually
      }
    } catch (err) {
      console.error('word count failed:', err);
      setWordCount(null);
    } finally {
      setCounting(false);
    }
  };

  const load = async () => {
    if (!user) return;
    const { data } = await supabase
      .from('manuscripts')
      .select('id, title, genre, file_name, external_url, word_count, status, content, expert_review_status, expert_review_feedback, expert_review_price, created_at')
      .order('created_at', { ascending: false });
    setItems((data as Manuscript[]) ?? []);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !user) return;
    if (!title.trim()) {
      setStatus({ type: 'err', msg: 'Please enter a title.' });
      return;
    }

    if (useLink) {
      const url = externalUrl.trim();
      if (!url || !URL_REGEX.test(url)) {
        setStatus({ type: 'err', msg: 'Please paste a valid download link (starting with http:// or https://).' });
        return;
      }
      setBusy(true);
      setStatus(null);
      try {
        const { error: insErr } = await supabase.from('manuscripts').insert({
          user_id: user.id,
          title: title.trim(),
          genre: genre.trim() || null,
          external_url: url,
          word_count: wordCount,
          content: extractedText || null,
        });
        if (insErr) throw insErr;

        setStatus({ type: 'ok', msg: 'Manuscript submitted. Our team will review it shortly.' });
        setTitle('');
        setGenre('');
        setExternalUrl('');
        setUseLink(false);
        setWordCount(null);
        setExtractedText('');
        load();
      } catch (err) {
        console.error('Manuscript link submit failed:', err);
        setStatus({
          type: 'err',
          msg: err instanceof Error ? err.message : 'Submit failed. Please try again.',
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!file) {
      setStatus({ type: 'err', msg: 'Please choose a manuscript file.' });
      return;
    }
    if (file.size > MAX_BYTES) {
      setStatus({ type: 'err', msg: `That file is too large (max ${MAX_MB} MB) — use the download link option instead.` });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${user.id}/${Date.now()}-${safeName}`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (upErr) throw upErr;

      const { error: insErr } = await supabase.from('manuscripts').insert({
        user_id: user.id,
        title: title.trim(),
        genre: genre.trim() || null,
        file_path: path,
        file_name: file.name,
        file_size: file.size,
        word_count: wordCount,
        content: extractedText || null,
      });
      if (insErr) throw insErr;

      setStatus({ type: 'ok', msg: 'Manuscript submitted. Our team will review it shortly.' });
      setTitle('');
      setGenre('');
      setFile(null);
      setWordCount(null);
      setExtractedText('');
      load();
    } catch (err) {
      console.error('Manuscript upload failed:', err);
      setStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Upload failed. Please try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all';

  return (
    <section>
      {!hideHeading && (
        <div className="flex items-center space-x-2 mb-3">
          <FileText className="w-5 h-5 text-amber-600" />
          <h2 className="text-xl font-bold text-gray-900">My Manuscripts</h2>
        </div>
      )}

      <form onSubmit={submit} className="bg-white rounded-2xl border p-6 space-y-4 mb-4">
        <p className="text-sm text-gray-600">
          Upload your manuscript to start the publishing process. Your file is private and only
          visible to you and our team.
        </p>

        {status && (
          <div
            className={`flex items-center space-x-2 p-3 rounded-xl text-sm ${
              status.type === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'
            }`}
          >
            {status.type === 'ok' ? (
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{status.msg}</span>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-gray-700 font-semibold mb-2">
              Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className={inputClass}
              placeholder="Your book's working title"
            />
          </div>
          <div>
            <label className="block text-gray-700 font-semibold mb-2">Genre</label>
            <input
              type="text"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className={inputClass}
              placeholder="e.g. Fiction, Memoir, Poetry"
            />
          </div>
        </div>

        {useLink ? (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-gray-700 font-semibold">Download link</label>
              <button
                type="button"
                onClick={() => {
                  setUseLink(false);
                  setExternalUrl('');
                  setStatus(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Upload a file instead
              </button>
            </div>
            <div className="flex items-center gap-3 px-4 py-3 border-2 border-gray-300 rounded-xl focus-within:border-amber-500">
              <LinkIcon className="w-5 h-5 text-amber-600 flex-shrink-0" />
              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                className="w-full outline-none text-sm text-gray-700"
                placeholder="https://drive.google.com/... or https://wetransfer.com/..."
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">
              For files over {MAX_MB} MB: share a link from Google Drive, Dropbox, WeTransfer, etc. Make sure the
              link is set to "anyone with the link can view/download".
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-gray-700 font-semibold">Manuscript file</label>
              <button
                type="button"
                onClick={() => {
                  setUseLink(true);
                  setFile(null);
                  setWordCount(null);
                  setExtractedText('');
                  setStatus(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900"
              >
                <LinkIcon className="w-3.5 h-3.5" /> File over {MAX_MB} MB? Add a link instead
              </button>
            </div>
            <label className="flex items-center gap-3 px-4 py-3 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-amber-400">
              <UploadCloud className="w-5 h-5 text-amber-600 flex-shrink-0" />
              <span className="text-sm text-gray-600 truncate">
                {file ? file.name : 'Choose a file (DOC, DOCX, PDF, RTF, ODT, EPUB)'}
              </span>
              <input
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <p className="text-xs text-gray-500 mt-1">
              Accepted: DOC, DOCX, PDF, RTF, ODT, EPUB · Max {MAX_MB} MB.
            </p>
          </div>
        )}

        <div>
          <label className="block text-gray-700 font-semibold mb-2">
            Word count{' '}
            {counting && <span className="text-sm font-normal text-gray-400">(detecting…)</span>}
          </label>
          <input
            type="number"
            min="0"
            value={wordCount ?? ''}
            onChange={(e) => setWordCount(e.target.value ? parseInt(e.target.value, 10) : null)}
            className={inputClass}
            placeholder="Auto-detected for Word/text files — or enter manually"
          />
          <p className="text-xs text-gray-500 mt-1">
            Auto-detected for .docx and text files. For PDF/other formats, please enter the
            approximate word count — it helps us quote accurately.
          </p>
        </div>

        <p className="flex items-start gap-2 text-xs text-gray-600 bg-amber-50 border border-amber-100 rounded-xl p-3">
          <ShieldAlert className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
          <span>{contentPolicy}</span>
        </p>

        <button
          type="submit"
          disabled={busy}
          className="flex items-center gap-2 bg-gradient-to-r from-amber-600 to-amber-800 text-white px-6 py-3 rounded-xl font-semibold hover:from-amber-700 hover:to-amber-900 transition-all disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
          <span>{busy ? 'Uploading…' : 'Submit Manuscript'}</span>
        </button>
      </form>

      {items.length > 0 && (
        <div className="bg-white rounded-2xl border overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b">
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Title</th>
                <th className="px-4 py-3 font-semibold">Genre</th>
                <th className="px-4 py-3 font-semibold">Words</th>
                <th className="px-4 py-3 font-semibold">File</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <Fragment key={m.id}>
                  <tr className="border-b last:border-0 hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{fmt(m.created_at)}</td>
                    <td className="px-4 py-3 font-medium text-gray-900">{m.title}</td>
                    <td className="px-4 py-3 text-gray-600">{m.genre || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {m.word_count != null ? m.word_count.toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 max-w-[14rem] truncate">
                      {m.file_name ? (
                        m.file_name
                      ) : m.external_url ? (
                        <a
                          href={m.external_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-900 font-semibold"
                        >
                          <LinkIcon className="w-3.5 h-3.5" /> Link
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-1 rounded-full text-xs ${
                          STATUS_COLOR[m.status] ?? 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {STATUS_LABEL[m.status] ?? m.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setExpandedId(expandedId === m.id ? null : m.id)}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700 hover:text-amber-900 whitespace-nowrap"
                      >
                        Editorial review
                        <ChevronDown className={`w-4 h-4 transition-transform ${expandedId === m.id ? 'rotate-180' : ''}`} />
                      </button>
                    </td>
                  </tr>
                  {expandedId === m.id && (
                    <tr className="bg-gray-50/60">
                      <td colSpan={7} className="px-4 py-5">
                        <EditorialReview
                          manuscriptId={m.id}
                          text={m.content || ''}
                          reviewStatus={m.expert_review_status}
                          reviewFeedback={m.expert_review_feedback}
                          reviewPrice={m.expert_review_price}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
