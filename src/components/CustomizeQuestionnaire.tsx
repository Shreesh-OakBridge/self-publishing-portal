import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { normalizeQuestions } from '../lib/customizerQuestions';

interface Props {
  answers: Record<string, string>;
  onAnswer: (id: string, value: string) => void;
  // Live estimate shown as the last cell of the grid, beside the questions.
  result?: ReactNode;
}

// "Tell us about your book" on Design Your Book. Every question is visible at
// once (no carousel), and nothing here shows a price — answers drive the
// timeline estimate and recommendations, and are saved with the preferences
// for the relationship manager. Questions are admin-editable
// (Admin → Site Content → Book Customizer → Questions).
export default function CustomizeQuestionnaire({ answers, onAnswer, result }: Props) {
  const { customizer } = useContent();
  const questions = normalizeQuestions(customizer.questions);
  // Questionnaire switched off → still show the estimate on its own.
  if (!customizer.questionnaireEnabled || questions.length === 0)
    return result ? <div className="max-w-md mx-auto mt-8 text-left">{result}</div> : null;

  const answered = questions.filter((q) => (answers[q.id] ?? '').trim()).length;
  const field =
    'w-full px-4 py-2.5 border-2 border-amber-200 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all bg-white text-sm';

  return (
    <div className="max-w-5xl mx-auto mt-8 text-left">
      <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3 mb-1">
          <div className="flex items-center gap-2 text-amber-800 text-sm font-semibold uppercase tracking-wide">
            <Sparkles className="w-4 h-4" /> Tell us about your book
          </div>
          <span className="text-xs text-gray-500">
            {answered}/{questions.length} answered
          </span>
        </div>
        <div className="h-1.5 bg-amber-100 rounded-full mb-5 overflow-hidden">
          <div className="h-full bg-amber-500 transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
        </div>
        <p className="text-sm text-gray-600 mb-5">
          Your answers shape the timeline and recommendations on this page.
        </p>

        <div className="grid md:grid-cols-2 gap-x-6 gap-y-5">
          {questions.map((q) => (
            <div key={q.id}>
              <label htmlFor={`cq-${q.id}`} className="block text-gray-900 font-semibold text-sm mb-2">
                {q.text}
              </label>

              {q.type === 'text' && (
                <input
                  id={`cq-${q.id}`}
                  type="text"
                  value={answers[q.id] ?? ''}
                  onChange={(e) => onAnswer(q.id, e.target.value)}
                  placeholder={q.placeholder || 'Your answer'}
                  className={field}
                />
              )}

              {q.type === 'number' && (
                <input
                  id={`cq-${q.id}`}
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={answers[q.id] ?? ''}
                  onChange={(e) => onAnswer(q.id, e.target.value)}
                  placeholder={q.placeholder || 'Enter a number'}
                  className={field}
                />
              )}

              {q.type === 'choice' && (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={q.text}>
                  {(q.options ?? []).map((opt) => {
                    const on = answers[q.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => onAnswer(q.id, on ? '' : opt.id)}
                        className={`px-4 py-2 rounded-full border-2 text-sm font-medium transition-all ${
                          on
                            ? 'border-amber-500 bg-amber-100 text-amber-900'
                            : 'border-gray-300 bg-white text-gray-700 hover:border-amber-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
          {/* Odd number of questions → the estimate fills the empty right-hand
              cell of the last row; otherwise it gets a full row of its own. */}
          {result && <div className={questions.length % 2 === 0 ? 'md:col-span-2' : ''}>{result}</div>}
        </div>
      </div>
    </div>
  );
}
