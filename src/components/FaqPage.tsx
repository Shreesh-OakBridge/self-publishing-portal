import FaqList from './FaqList';
import { useContent } from '../content/ContentProvider';

export default function FaqPage() {
  const { faq } = useContent();
  return (
    <section className="py-16 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-3">{faq.title}</h1>
          <p className="text-lg text-gray-600">{faq.subtitle}</p>
        </div>

        {/* Long lists start short; one tap shows the rest. */}
        <FaqList items={faq.items} initial={6} />
      </div>
    </section>
  );
}
