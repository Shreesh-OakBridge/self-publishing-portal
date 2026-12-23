import { HelpCircle, Megaphone, Truck, type LucideIcon } from 'lucide-react';
import FaqList from './FaqList';
import { useContent } from '../content/ContentProvider';
import type { FaqItem } from '../content/defaults';

// Questions grouped under headings (General, Marketing, Distribution…) by each
// item's `category`, in the order the groups first appear. Jump links on top.
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const GROUP_META: Record<string, { icon: LucideIcon; blurb: string }> = {
  general: { icon: HelpCircle, blurb: 'Rights, timelines, royalties and the basics of publishing with Cursive.' },
  marketing: { icon: Megaphone, blurb: 'How we help readers discover your book — by package.' },
  distribution: { icon: Truck, blurb: 'Where your book is sold, and how it reaches readers.' },
};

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
        <div className="text-center mb-12">
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-3">{faq.title}</h1>
          <p className="text-lg text-gray-600">{faq.subtitle}</p>
          {multi && (
            <>
              {/* ornamental rule */}
              <div className="mt-6 flex items-center justify-center gap-3" aria-hidden="true">
                <span className="h-px w-16 bg-gradient-to-r from-transparent to-amber-300" />
                <span className="w-1.5 h-1.5 rotate-45 bg-amber-400" />
                <span className="h-px w-16 bg-gradient-to-l from-transparent to-amber-300" />
              </div>
              <nav aria-label="FAQ sections" className="mt-6 flex flex-wrap justify-center gap-2">
                {groups.map((g) => {
                  const Icon = GROUP_META[slug(g.name)]?.icon ?? HelpCircle;
                  return (
                    <a
                      key={g.name}
                      href={`#faq-${slug(g.name)}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100 hover:border-amber-400 transition-colors"
                    >
                      <Icon className="w-4 h-4" />
                      {g.name} <span className="text-amber-600/70">({g.items.length})</span>
                    </a>
                  );
                })}
              </nav>
            </>
          )}
        </div>

        {groups.map((g, gi) => {
          const meta = GROUP_META[slug(g.name)];
          const Icon = meta?.icon ?? HelpCircle;
          return (
            <div key={g.name} id={`faq-${slug(g.name)}`} className="scroll-mt-28">
              {/* divider between sections */}
              {multi && gi > 0 && (
                <div className="my-12 flex items-center gap-4" aria-hidden="true">
                  <span className="h-px flex-1 bg-gray-200" />
                  <span className="w-1.5 h-1.5 rotate-45 bg-amber-300" />
                  <span className="h-px flex-1 bg-gray-200" />
                </div>
              )}
              {multi && (
                <div className="mb-5 pb-4 border-b-2 border-amber-200 flex items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                    <Icon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-2xl font-bold text-gray-900 leading-tight flex items-center gap-2 flex-wrap">
                      {g.name} FAQs
                      <span className="text-xs font-semibold text-amber-800 bg-amber-100 rounded-full px-2.5 py-0.5">
                        {g.items.length} question{g.items.length === 1 ? '' : 's'}
                      </span>
                    </h2>
                    {meta?.blurb && <p className="text-sm text-gray-500 mt-1">{meta.blurb}</p>}
                  </div>
                </div>
              )}
              {/* Long lists start short; one tap shows the rest. */}
              <FaqList items={g.items} initial={6} numbered />
            </div>
          );
        })}
      </div>
    </section>
  );
}
