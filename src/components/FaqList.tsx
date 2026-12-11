import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FaqItem } from '../content/defaults';

// Accordion FAQ list that shows the first few questions and expands the rest
// on demand, so long lists don't turn into a wall to scroll on phone/desktop.
export default function FaqList({ items, initial = 4 }: { items: FaqItem[]; initial?: number }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  if (!items.length) return null;
  const hidden = Math.max(0, items.length - initial);
  const shown = expanded ? items : items.slice(0, initial);

  return (
    <>
      <div id={listId} className="space-y-3">
        {shown.map((f, i) => (
          <details key={i} className="group bg-white rounded-2xl border border-gray-200 p-5">
            <summary className="flex items-center justify-between gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <span className="font-semibold text-gray-900 text-[18px] leading-snug">{f.question}</span>
              <ChevronDown className="w-5 h-5 text-amber-700 flex-shrink-0 group-open:rotate-180 transition-transform" />
            </summary>
            <p className="text-gray-600 mt-3 leading-relaxed">{f.answer}</p>
          </details>
        ))}
      </div>
      {hidden > 0 && (
        <div className="text-center mt-5">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            aria-controls={listId}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full border-2 border-amber-500 text-amber-800 text-sm font-semibold hover:bg-amber-50 transition-colors"
          >
            {expanded ? 'Show fewer questions' : `Show ${hidden} more question${hidden === 1 ? '' : 's'}`}
            <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
      )}
    </>
  );
}
