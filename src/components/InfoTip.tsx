import { useId, useState } from 'react';
import { Info } from 'lucide-react';

// Small (i) "info blip": shows a caveat on hover, keyboard focus or tap.
export default function InfoTip({
  text,
  className = '',
  tone = 'dark',
}: {
  text: string;
  className?: string;
  // 'dark' = on dark backgrounds (gold icon); 'light' = on white/cream.
  tone?: 'dark' | 'light';
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!text.trim()) return null;
  return (
    <span className={`relative inline-flex align-middle ${className}`}>
      <button
        type="button"
        aria-label="More info"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        className={`inline-flex items-center justify-center w-5 h-5 rounded-full focus:outline-none focus-visible:ring-2 ${
          tone === 'dark'
            ? 'text-amber-300 hover:text-amber-200 focus-visible:ring-amber-300'
            : 'text-amber-700 hover:text-amber-900 focus-visible:ring-amber-400'
        }`}
      >
        <Info className="w-4 h-4" />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className={`absolute z-20 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 rounded-lg text-xs font-normal normal-case tracking-normal leading-snug px-3 py-2 shadow-lg text-left ${
            tone === 'dark' ? 'bg-white text-stone-800' : 'bg-stone-900 text-white'
          }`}
          style={{ fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' }}
        >
          {text}
          <span
            className={`absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent ${
              tone === 'dark' ? 'border-t-white' : 'border-t-stone-900'
            }`}
          />
        </span>
      )}
    </span>
  );
}
