import { useEffect, useRef, useState } from 'react';
import { ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { resolveServiceIcon } from '../lib/serviceIcons';
import { go } from '../lib/basePath';
import { track } from '../lib/track';

// Unified onboarding funnel: (optional) journey intent → language →
// manuscript status → publish method. Selections are stashed in sessionStorage
// so the destination + checkout can record them. No sign-up is required to
// explore — visitors go straight to Plans (Expert) or the Book Customizer
// (Self); login is only asked for later, when they choose a plan or save a
// design. This is the single "start here" experience — the old /journeys browse
// page now folds in as the first (optional) step, and the rich
// /journey/<slug> detail pages remain reachable via "Learn more".
export default function GetStarted() {
  const { getStarted: g, journeys } = useContent();
  // A journey may be pre-selected when arriving from a /journey/<slug> page.
  const [journey, setJourney] = useState(() => {
    try {
      return sessionStorage.getItem('ob_journey') || '';
    } catch {
      return '';
    }
  });
  const [language, setLanguage] = useState('');
  const [status, setStatus] = useState('');

  // Journey is an optional intent hint — the funnel only requires the two
  // qualifying answers below, then sends the visitor to the plans.
  const ready = language && status;
  // Once the visitor tries to continue, missing answers are flagged clearly
  // (button stays clickable so it never looks broken).
  const [tried, setTried] = useState(false);
  const languageRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const missing = [!language && 'your book’s language', !status && 'how ready your script is'].filter(Boolean) as string[];
  const langErr = tried && !language;
  // Lets the floating WhatsApp button move up above the sticky Continue bar on phones.
  useEffect(() => {
    document.body.classList.add('has-sticky-cta');
    return () => document.body.classList.remove('has-sticky-cta');
  }, []);
  const statusErr = tried && !status;

  const proceed = () => {
    if (!ready) {
      setTried(true);
      const first = !language ? languageRef.current : statusRef.current;
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (first?.querySelector('button') as HTMLButtonElement | null)?.focus({ preventScroll: true });
      track('click_event', { label: 'get_started_incomplete', missing: missing.join(',') });
      return;
    }
    try {
      sessionStorage.setItem(
        'ob_onboarding',
        JSON.stringify({ journey, language, manuscript_status: status, publish_path: 'expert' })
      );
    } catch {
      /* ignore */
    }
    track('get_started', {
      journey,
      language,
      manuscript_status: status,
      publish_path: 'expert',
    });
    // Go straight to the plans — no sign-up wall. Plans is public; login is
    // requested later (choosing a plan). The selection is stashed for checkout.
    go('/plans');
  };

  const Radio = ({
    checked,
    label,
    onClick,
  }: {
    checked: boolean;
    label: string;
    onClick: () => void;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2.5 text-left transition-colors ${
        checked ? 'text-amber-700 font-semibold' : 'text-gray-700 hover:text-amber-700'
      }`}
    >
      <span
        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
          checked ? 'border-amber-600 bg-amber-600' : 'border-gray-400'
        }`}
      >
        {checked && <span className="w-2 h-2 rounded-full bg-white" />}
      </span>
      {label}
    </button>
  );

  return (
    <section className="py-14 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-2">{g.heading}</h1>
          <p className="text-gray-600">{g.subheading}</p>
        </div>

        {/* Journey intent (optional) — folds in the old "Choose Your Journey" page */}
        {journeys.items.length > 0 && (
          <div className="mb-10">
            <h2 className="text-lg font-bold text-gray-900 mb-1">{journeys.heading}</h2>
            <p className="text-sm text-gray-500 mb-4">
              {journeys.subheading} <span className="text-gray-400">(optional)</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {journeys.items.map((j, i) => {
                const Icon = resolveServiceIcon(j.icon, i);
                const selected = journey === j.slug;
                return (
                  <div
                    key={j.slug}
                    role="button"
                    tabIndex={0}
                    onClick={() => setJourney(selected ? '' : j.slug)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setJourney(selected ? '' : j.slug);
                      }
                    }}
                    className={`cursor-pointer text-left rounded-2xl border-2 p-4 transition-all ${
                      selected
                        ? 'border-amber-500 ring-2 ring-amber-200 bg-amber-50/40'
                        : 'border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-800 flex items-center justify-center flex-shrink-0">
                        <Icon className="w-5 h-5 text-white" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-gray-900 text-sm">{j.title}</h3>
                        <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{j.tagline}</p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            track('click_event', { label: 'journey_learn_more', journey: j.slug });
                            go(`/journey/${j.slug}`);
                          }}
                          className="inline-flex items-center gap-1 text-amber-700 text-xs font-semibold mt-2 hover:text-amber-900"
                        >
                          Learn more <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Language */}
        <div
          ref={languageRef}
          className={`mb-8 rounded-2xl p-5 transition-colors ${langErr ? 'bg-red-50 ring-2 ring-red-300' : ''}`}
        >
          <h2 id="gs-language" className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            {g.languageHeading} <span className="text-red-500" aria-hidden="true">*</span>
            {language && <CheckCircle2 className="w-5 h-5 text-green-600" aria-label="Answered" />}
          </h2>
          <div role="radiogroup" aria-labelledby="gs-language" aria-required="true" aria-invalid={langErr} className="flex flex-wrap gap-x-8 gap-y-3">
            {g.languages.map((l) => (
              <Radio key={l} checked={language === l} label={l} onClick={() => setLanguage(l)} />
            ))}
          </div>
          {langErr && (
            <p className="mt-3 text-sm font-semibold text-red-700 flex items-center gap-1.5" role="alert">
              <AlertCircle className="w-4 h-4" /> Please choose the language your book is written in.
            </p>
          )}
        </div>

        {/* Manuscript status */}
        <div
          ref={statusRef}
          className={`mb-8 rounded-2xl p-5 transition-colors ${statusErr ? 'bg-red-50 ring-2 ring-red-300' : ''}`}
        >
          <h2 id="gs-status" className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            {g.statusHeading} <span className="text-red-500" aria-hidden="true">*</span>
            {status && <CheckCircle2 className="w-5 h-5 text-green-600" aria-label="Answered" />}
          </h2>
          <div role="radiogroup" aria-labelledby="gs-status" aria-required="true" aria-invalid={statusErr} className="flex flex-wrap gap-x-8 gap-y-3">
            {g.statuses.map((s) => (
              <Radio key={s} checked={status === s} label={s} onClick={() => setStatus(s)} />
            ))}
          </div>
          {statusErr && (
            <p className="mt-3 text-sm font-semibold text-red-700 flex items-center gap-1.5" role="alert">
              <AlertCircle className="w-4 h-4" /> Please tell us how ready your script is.
            </p>
          )}
        </div>

        {/* CTA — on phones/tablets it floats above the bottom nav so Continue is
            always in reach; on desktop it sits in place below the questions. */}
        <div className="sticky sticky-above-bottom-nav bottom-16 md:bottom-0 lg:static z-30 -mx-4 px-4 py-3 lg:mx-0 lg:px-0 lg:py-0 bg-white/95 backdrop-blur border-t border-gray-200 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] lg:bg-transparent lg:backdrop-blur-none lg:border-0 lg:shadow-none">
          <div className="flex items-center justify-between gap-3 lg:flex-col lg:justify-center lg:gap-0 lg:text-center">
            <p className={`text-sm font-semibold lg:mb-3 ${ready ? 'text-green-700' : 'text-gray-600'}`}>
              {ready ? '✓ All set' : `${2 - missing.length} of 2 answered`}
              <span className="hidden lg:inline">{ready ? ' — all required answers done' : ' required answers done'}</span>
            </p>
            <button
              onClick={proceed}
              aria-describedby="gs-missing"
              className="inline-flex items-center gap-2 bg-gradient-to-r from-amber-600 to-amber-800 text-white px-6 py-3 lg:px-10 lg:py-4 rounded-full text-base lg:text-lg font-semibold hover:from-amber-700 hover:to-amber-900 transition-all flex-shrink-0"
            >
              {g.ctaLabel}
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
          {!ready ? (
            <p
              id="gs-missing"
              role={tried ? 'alert' : undefined}
              className={`text-xs lg:text-sm mt-2 lg:mt-3 lg:text-center ${tried ? 'text-red-700 font-semibold' : 'text-gray-500'}`}
            >
              Still needed: {missing.join(' and ')}.
            </p>
          ) : (
            <p className="hidden lg:block text-sm text-gray-500 mt-3 text-center">
              No account needed to look — you can explore the plans right away.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
