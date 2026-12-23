import type { Key } from 'react';
import { Quote, Star, PenLine, ArrowRight } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { TestimonialItem } from '../content/defaults';
import { go } from '../lib/basePath';

// With enough testimonials and auto-rotate on, the cards glide as a seamless,
// never-ending marquee (pauses on hover); the admin "rotateSeconds" sets the
// pace. Otherwise it's a static / manually-scrollable row.
// Homepage section (hidden until there are testimonials), or — with
// `page` — the /testimonials page: a full grid, with a friendly empty state
// so the page never looks broken before real stories are added.
export default function Testimonials({ page = false }: { page?: boolean }) {
  const { testimonials } = useContent();
  // Chronological: newest first; undated testimonials follow in entered order.
  const time = (t: TestimonialItem) => (t.date ? Date.parse(t.date) || 0 : 0);
  const items = testimonials.items
    .map((t, i) => ({ t, i }))
    .sort((a, b) => time(b.t) - time(a.t) || a.i - b.i)
    .map(({ t }) => t);
  if (items.length === 0) {
    if (!page) return null;
    return (
      <section className="py-20 px-4">
        <div className="max-w-2xl mx-auto text-center">
          <span className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-5">
            <PenLine className="w-7 h-7" />
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-3">{testimonials.heading}</h1>
          <p className="text-lg text-gray-600 mb-8">
            Our authors’ stories are on their way. Be one of the first — start with a free manuscript assessment.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              onClick={() => go('/#submit')}
              className="inline-flex items-center gap-2 bg-amber-600 text-white px-6 py-3 rounded-full font-semibold hover:bg-amber-700"
            >
              Get a free assessment <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => go('/portfolio')}
              className="inline-flex items-center gap-2 border border-gray-300 text-gray-700 px-6 py-3 rounded-full font-semibold hover:bg-gray-50"
            >
              See our portfolio
            </button>
          </div>
        </div>
      </section>
    );
  }

  const overflow = items.length > 3;
  const autoRotate = testimonials.autoRotate ?? true;
  const rotateSeconds = testimonials.rotateSeconds ?? 4;
  const scrolling = !page && autoRotate && overflow;
  const duration = Math.max(16, items.length * Math.max(1, rotateSeconds));

  const Card = (t: TestimonialItem, key: Key, extra = '') => (
    <div
      key={key}
      className={`relative bg-gradient-to-br from-amber-50 to-stone-50 border border-amber-100 rounded-2xl p-8 flex flex-col shrink-0 ${extra}`}
    >
      <Quote className="w-9 h-9 text-amber-400 mb-4" />
      <div className="flex mb-4">
        {Array.from({ length: Math.max(0, Math.min(5, Math.round(t.rating || 0))) }).map((_, i) => (
          <Star key={i} className="w-4 h-4 text-amber-500 fill-amber-500" />
        ))}
      </div>
      <p className="text-gray-700 leading-relaxed flex-1">{t.quote}</p>
      <div className="mt-6 pt-5 border-t border-amber-200 flex items-center gap-3">
        {t.photoUrl && (
          <img
            src={t.photoUrl}
            alt={t.photoAlt || t.name}
            className="w-12 h-12 rounded-full object-cover border border-amber-200 flex-shrink-0"
            loading="lazy"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-bold text-gray-900">{t.name}</p>
          <p className="text-sm text-amber-700">{t.role}</p>
          {t.date && !Number.isNaN(Date.parse(t.date)) && (
            <p className="text-xs text-gray-400 mt-0.5">
              {new Date(t.date).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
            </p>
          )}
        </div>
        {t.coverUrl && (
          <img
            src={t.coverUrl}
            alt={t.coverAlt || `Book cover — ${t.name}`}
            className="w-10 h-14 rounded object-cover shadow-sm flex-shrink-0"
            loading="lazy"
          />
        )}
      </div>
    </div>
  );

  return (
    <section id="testimonials" className="py-20 px-4 bg-white">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-14">
          {page ? (
            <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">{testimonials.heading}</h1>
          ) : (
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">{testimonials.heading}</h2>
          )}
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">{testimonials.subheading}</p>
        </div>

        {scrolling ? (
          <div className="overflow-hidden -mx-4 px-4 md:mx-0 md:px-0">
            <div
              className="marquee-track flex w-max items-stretch"
              style={{ animationDuration: `${duration}s` }}
            >
              {items.map((t, i) => Card(t, `a-${i}`, 'w-[300px] sm:w-[340px] mr-5 md:mr-6'))}
              {items.map((t, i) => Card(t, `b-${i}`, 'w-[300px] sm:w-[340px] mr-5 md:mr-6'))}
            </div>
          </div>
        ) : (
          page ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">{items.map((t, i) => Card(t, i))}</div>
          ) : (
            <div className="flex md:flex-wrap md:justify-center gap-5 md:gap-8 overflow-x-auto md:overflow-visible -mx-4 px-4 md:mx-0 md:px-0 scrollbar-hide">
              {items.map((t, i) => Card(t, i, 'w-[83%] sm:w-[340px]'))}
            </div>
          )
        )}
      </div>
    </section>
  );
}
