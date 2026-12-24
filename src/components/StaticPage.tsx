import { useContent } from '../content/ContentProvider';

// Renders About / Terms / Privacy / Publishing Agreement from CMS content.
// Body is plain text with blank lines separating paragraphs.
export default function StaticPage({
  pageKey,
}: {
  pageKey: 'about' | 'terms' | 'privacy' | 'publishingAgreement';
}) {
  const { pages } = useContent();
  const page = pages[pageKey];
  const paragraphs = page.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  return (
    <section className="py-16 px-4">
      {page.bannerUrl && (
        <div className="max-w-5xl mx-auto mb-10">
          <img
            src={page.bannerUrl}
            alt={page.bannerAlt || page.title}
            className="w-full h-auto rounded-2xl shadow-sm"
          />
        </div>
      )}
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-8">{page.title}</h1>
        <div className="space-y-5 text-gray-700 leading-relaxed">
          {paragraphs.map((p, i) => {
            // "Effective date: …" → small grey line under the title.
            if (/^effective date:/i.test(p)) {
              return (
                <p key={i} className="-mt-5 text-sm text-gray-500">
                  {p}
                </p>
              );
            }
            // "3. Fees and payment. The full fee…" → bold clause heading + text.
            const clause = p.match(/^(\d+)\.\s+([^.\n]{2,70}?)\.\s+([\s\S]+)$/);
            if (clause) {
              return (
                <div key={i} className="pt-2">
                  <h2 className="text-lg font-bold text-gray-900 mb-1.5">
                    <span className="text-amber-700">{clause[1]}.</span> {clause[2]}
                  </h2>
                  <p className="whitespace-pre-line">{clause[3]}</p>
                </div>
              );
            }
            return (
              <p key={i} className="whitespace-pre-line">
                {p}
              </p>
            );
          })}
        </div>
      </div>
    </section>
  );
}
