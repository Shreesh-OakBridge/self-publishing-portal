import { Home, BookOpen, Compass } from 'lucide-react';
import { withBase } from '../lib/basePath';

// Shown for unknown URLs (marked noindex in seo.ts), instead of silently
// rendering the homepage at a wrong address.
export default function NotFound() {
  const links = [
    { href: '/', label: 'Homepage', Icon: Home },
    { href: '/plans', label: 'Publishing plans', Icon: BookOpen },
    { href: '/journeys', label: 'Choose your journey', Icon: Compass },
  ];
  return (
    <section className="py-24 px-4">
      <div className="max-w-xl mx-auto text-center">
        <p className="text-amber-700 font-semibold tracking-widest text-sm mb-3">404</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-3">This page doesn’t exist</h1>
        <p className="text-gray-600 mb-8">The link may be old or mistyped. Here are some good places to continue:</p>
        <div className="grid sm:grid-cols-3 gap-3">
          {links.map(({ href, label, Icon }) => (
            <a
              key={href}
              href={withBase(href)}
              className="flex flex-col items-center gap-2 rounded-2xl border border-gray-200 p-5 hover:border-amber-300 hover:shadow-md transition-all"
            >
              <Icon className="w-6 h-6 text-amber-700" />
              <span className="font-semibold text-gray-800 text-sm">{label}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
