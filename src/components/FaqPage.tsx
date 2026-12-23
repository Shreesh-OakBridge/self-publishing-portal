import FaqList from './FaqList';
import { useContent } from '../content/ContentProvider';
import type { FaqItem } from '../content/defaults';

// Questions grouped under headings (General, Marketing, Distribution…) by each
// item's `category`, in the order the groups first appear. Jump links on top.
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export default function FaqPage() {
  const { faq } = useContent();
  const groups: { name: string; items: FaqItem[] }[] = [];
  for (const it of faq.items) {
    const name = (it.category || '').trim() || 'General';
    let g = groups.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!g) groups.push((g = { name, items: [] }));
    g.items.push(it);
  }
  const multi = groups.length > 1;

  return (
    <section className="py-16 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-3">{faq.title}</h1>
          <p className="text-lg text-gray-600">{faq.subtitle}</p>
          {multi && (
            <nav aria-label="FAQ sections" className="mt-6 flex flex-wrap justify-center gap-2">
              {groups.map((g) => (
                <a
                  key={g.name}
                  href={`#faq-${slug(g.name)}`}
                  className="px-4 py-2 rounded-full border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100"
                >
                  {g.name} <span className="text-amber-600/70">({g.items.length})</span>
                </a>
              ))}
            </nav>
          )}
        </div>

        {groups.map((g) => (
          <div key={g.name} id={`faq-${slug(g.name)}`} className="scroll-mt-28 mb-12 last:mb-0">
            {multi && <h2 className="text-2xl font-bold text-gray-900 mb-4">{g.name} FAQs</h2>}
            {/* Long lists start short; one tap shows the rest. */}
            <FaqList items={g.items} initial={6} />
          </div>
        ))}
      </div>
    </section>
  );
}
