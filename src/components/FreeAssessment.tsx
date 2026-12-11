import { useEffect, useRef, useState } from 'react';
import { CheckCircle, Loader2, Send, Upload, MailCheck, ShieldAlert, ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useContent } from '../content/ContentProvider';
import { track } from '../lib/track';
import Turnstile, { type TurnstileHandle, turnstileEnabled } from './Turnstile';

// Free manuscript assessment — no account needed, but the visitor must prove
// they own the email (6-digit code) before the sample is accepted. Everything
// that matters runs server-side in the `assessment` edge function: bot check,
// rate limits, code check, a one-time signed upload into the private bucket,
// and recording the lead (which emails the team).
const ACCEPT = '.pdf,.doc,.docx,.rtf,.txt';
const MAX_MB = 10;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const RESEND_SECONDS = 30;

type Stage = 'form' | 'code';

async function callAssessment(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('assessment', { body });
  if (error) {
    let msg = '';
    try {
      msg = (await (error as { context?: Response }).context?.json())?.error ?? '';
    } catch {
      /* ignore */
    }
    throw new Error(msg || 'Something went wrong. Please try again.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export default function FreeAssessment() {
  const { manuscript: m } = useContent();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [hp, setHp] = useState(''); // honeypot
  const [stage, setStage] = useState<Stage>('form');
  const [code, setCode] = useState('');
  const [token, setToken] = useState(''); // verified-email token from the server
  const [verifiedFor, setVerifiedFor] = useState('');
  const [captcha, setCaptcha] = useState('');
  const captchaRef = useRef<TurnstileHandle>(null);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const field =
    'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none bg-white';
  const verified = !!token && verifiedFor === email.trim().toLowerCase();

  const validateForm = () => {
    if (!name.trim()) return 'Please enter your name.';
    if (!EMAIL_RE.test(email.trim())) return 'Please enter a valid email.';
    if (!file) return 'Please attach a sample chapter (PDF or Word).';
    if (file.size > MAX_MB * 1024 * 1024) return `The file must be under ${MAX_MB} MB — one or two chapters is plenty.`;
    return '';
  };

  const sendCode = async () => {
    if (turnstileEnabled && !captcha) {
      setError('Please complete the “I’m human” check above the button.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await callAssessment({ action: 'send', email: email.trim(), captchaToken: captcha || undefined });
      setStage('code');
      setCode('');
      setInfo(`We emailed a 6-digit code to ${email.trim()}. It expires in 10 minutes.`);
      setCooldown(RESEND_SECONDS);
      track('click_event', { label: 'assessment_code_sent' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      captchaRef.current?.reset();
      setBusy(false);
    }
  };

  const upload = async (verifiedToken: string) => {
    const ext = (file!.name.split('.').pop() || 'pdf').toLowerCase();
    const signed = await callAssessment({ action: 'upload-url', token: verifiedToken, ext });
    const up = await supabase.storage
      .from('sample-chapters')
      .uploadToSignedUrl(signed.path, signed.token, file!, { contentType: file!.type || undefined });
    if (up.error) throw new Error('Could not upload the file. Please use a PDF or Word file under 10 MB.');
    await callAssessment({
      action: 'submit',
      token: verifiedToken,
      path: signed.path,
      name,
      phone,
      title,
      genre,
      fileName: file!.name,
    });
    track('click_event', { label: 'free_assessment_submit' });
    setDone(true);
  };

  // Main button: validate → (email code if not verified yet) → upload + submit.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hp.trim()) {
      setDone(true);
      return;
    }
    const problem = validateForm();
    if (problem) return setError(problem);
    if (!verified) return sendCode();
    setBusy(true);
    setError('');
    try {
      await upload(token);
    } catch (err) {
      setError((err as Error).message);
      if (/expired|verify again/i.test((err as Error).message)) {
        setToken('');
        setVerifiedFor('');
      }
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    if (code.length !== 6) return setError('Enter the 6-digit code from the email.');
    setBusy(true);
    setError('');
    try {
      const res = await callAssessment({ action: 'verify', email: email.trim(), code });
      setToken(res.token);
      setVerifiedFor(email.trim().toLowerCase());
      setStage('form');
      setInfo('');
      await upload(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const policy = (
    <p className="mt-4 flex items-start gap-2 text-xs text-gray-600 bg-amber-50 border border-amber-100 rounded-xl p-3">
      <ShieldAlert className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
      <span>{m.contentPolicy}</span>
    </p>
  );

  if (done) {
    return (
      <div className="bg-white border border-green-200 rounded-3xl p-8 text-center h-full flex flex-col items-center justify-center">
        <CheckCircle className="w-14 h-14 text-green-600 mb-3" />
        <h3 className="text-xl font-bold text-gray-900 mb-2">Sample received</h3>
        <p className="text-gray-600 max-w-sm">{m.assessSuccess}</p>
      </div>
    );
  }

  if (stage === 'code') {
    return (
      <div className="bg-white border border-amber-200 rounded-3xl p-6 sm:p-8 shadow-sm h-full">
        <button
          type="button"
          onClick={() => {
            setStage('form');
            setError('');
            setInfo('');
          }}
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-amber-700 mb-4"
        >
          <ArrowLeft className="w-4 h-4" /> Change email
        </button>
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5">
          <MailCheck className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-gray-700">{info || `We emailed a 6-digit code to ${email.trim()}.`}</p>
        </div>
        <label htmlFor="fa-code" className="block text-sm font-semibold text-gray-700 mb-2">
          Verification code
        </label>
        <input
          id="fa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), verifyCode())}
          className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none tracking-[0.5em] text-center text-lg font-semibold"
          placeholder="••••••"
        />
        {error && (
          <p className="text-sm text-red-600 mt-3" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={verifyCode}
          disabled={busy}
          className="mt-4 w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-amber-600 to-amber-800 text-white px-6 py-3 rounded-full font-semibold hover:from-amber-700 hover:to-amber-900 transition-all disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
          Verify &amp; send my sample
        </button>
        <div className="text-center mt-3">
          <Turnstile ref={captchaRef} onToken={setCaptcha} className="flex justify-center mb-2" />
          <button
            type="button"
            onClick={sendCode}
            disabled={busy || cooldown > 0}
            className="text-sm text-amber-700 hover:underline disabled:text-gray-400 disabled:no-underline"
          >
            {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="bg-white border border-amber-200 rounded-3xl p-6 sm:p-8 shadow-sm h-full">
      <h3 className="text-2xl font-bold text-gray-900 mb-1">{m.assessTitle}</h3>
      <p className="text-gray-600 text-sm mb-5">{m.assessText}</p>

      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={hp}
        onChange={(e) => setHp(e.target.value)}
        className="hidden"
        aria-hidden="true"
      />

      <div className="grid sm:grid-cols-2 gap-3">
        <input className={field} placeholder="Your name *" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <div className="relative">
          <input
            className={field + (verified ? ' pr-24' : '')}
            type="email"
            placeholder="Email *"
            value={email}
            autoComplete="email"
            onChange={(e) => setEmail(e.target.value)}
          />
          {verified && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-xs font-semibold text-green-700">
              <CheckCircle className="w-4 h-4" /> Verified
            </span>
          )}
        </div>
        <input className={field} type="tel" placeholder="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
        <input className={field} placeholder="Genre (optional)" value={genre} onChange={(e) => setGenre(e.target.value)} />
        <input
          className={`${field} sm:col-span-2`}
          placeholder="Working title (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <label className="mt-3 flex items-center gap-3 border-2 border-dashed border-amber-300 rounded-xl px-4 py-3 cursor-pointer hover:bg-amber-50 transition-colors">
        <Upload className="w-5 h-5 text-amber-600 flex-shrink-0" />
        <span className="text-sm text-gray-700 truncate">
          {file ? file.name : `Attach a sample chapter — PDF or Word, up to ${MAX_MB} MB`}
        </span>
        <input
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError('');
          }}
        />
      </label>

      {policy}

      <Turnstile ref={captchaRef} onToken={setCaptcha} className="mt-4 flex justify-center" />

      {error && (
        <p className="text-sm text-red-600 mt-3" role="alert">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-4 w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-amber-600 to-amber-800 text-white px-6 py-3 rounded-full font-semibold hover:from-amber-700 hover:to-amber-900 transition-all disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
        {verified ? m.assessCta : 'Verify email & send'}
      </button>
      <p className="text-xs text-gray-400 mt-3 text-center">
        We’ll email you a one-time code to confirm it’s you. Your file is stored privately and only read by our editorial team.
      </p>
    </form>
  );
}
