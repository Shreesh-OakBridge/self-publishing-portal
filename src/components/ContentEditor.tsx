import { useMemo, useState, useEffect, useRef } from 'react';
import { reconcileLayout, homeSectionLabel, HOME_SECTION_CONTENT, HOME_SECTION_ELSEWHERE, moveItem } from '../lib/homeLayout';
import type { HomeLayoutSection } from '../content/defaults';
import { Save, RotateCcw, Plus, Trash2, CheckCircle, AlertCircle, GripVertical, ArrowUp, ArrowDown, Eye, EyeOff, LayoutTemplate } from 'lucide-react';
import { supabaseAdmin as supabase } from '../lib/supabaseAdmin';
import { useContent } from '../content/ContentProvider';
import { defaultContent, SiteContent } from '../content/defaults';
import MediaUploadField from './MediaUploadField';
import { SERVICE_ICONS, SERVICE_ICON_NAMES } from '../lib/serviceIcons';

type Json = unknown;

// Visual grid picker for choosing a service icon by name.
function IconPickerField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="mb-3">
      <label className="block text-xs font-semibold text-gray-500 mb-1.5">{label}</label>
      <div className="flex flex-wrap gap-2">
        {SERVICE_ICON_NAMES.map((name) => {
          const Icon = SERVICE_ICONS[name];
          const selected = value === name;
          return (
            <button
              key={name}
              type="button"
              title={name}
              onClick={() => onChange(name)}
              className={`w-10 h-10 rounded-lg flex items-center justify-center border transition-colors ${
                selected
                  ? 'bg-amber-600 border-amber-600 text-white'
                  : 'bg-white border-gray-200 text-gray-600 hover:border-amber-300 hover:bg-amber-50'
              }`}
            >
              <Icon className="w-5 h-5" />
            </button>
          );
        })}
      </div>
      {value && <p className="mt-1.5 text-xs text-gray-400">Selected: {value}</p>}
    </div>
  );
}

const SECTION_LABELS: Record<string, string> = {
  branding: 'Logo & Branding',
  getStarted: 'Get Started (funnel)',
  hero: 'Hero / Banner',
  valueProps: 'Value Proposition (hidden section)',
  video: 'Process & Video (hidden — add a video to use)',
  confidenceBar: 'Confidence Bar',
  editorialSample: 'Editing Sample',
  services: 'Services',
  journeys: 'Journeys (Choose Your Journey)',
  authorHub: 'Author Hub',
  portfolio: 'Portfolio',
  testimonials: 'Testimonials',
  pricing: 'Pricing Plans',
  customizer: 'Design Your Book (prices are internal only)',
  manuscript: 'Manuscript Section',
  royaltyCalc: 'Royalty Calculator',
  editorial: 'Editorial Review',
  projectWorkspace: 'Project Workspace (Stage Tracker)',
  contact: 'Contact Section',
  faq: 'FAQ',
  pages: 'Static Pages (About / Terms / Privacy)',
  footer: 'Footer',
};

// Sections whose object keys should be edited one-at-a-time via sub-tabs
// (e.g. the Static Pages section → About / Terms / Privacy).
const SUBSECTIONS: Record<string, Record<string, string>> = {
  pages: {
    about: 'About Us',
    terms: 'Terms & Conditions',
    privacy: 'Privacy Policy',
    publishingAgreement: 'Publishing Agreement',
  },
};

// Content fields that hold media — rendered as drag-and-drop uploaders.
const MEDIA_FIELDS: Record<string, { label: string; accept: 'image' | 'video' | 'audio' }> = {
  videoUrl: { label: 'Video', accept: 'video' },
  posterUrl: { label: 'Video Poster Image', accept: 'image' },
  imageUrl: { label: 'Hero Image', accept: 'image' },
  logoUrl: { label: 'Logo Image', accept: 'image' },
  coverUrl: { label: 'Book Cover Image', accept: 'image' },
  bannerUrl: { label: 'Banner Image', accept: 'image' },
  photoUrl: { label: 'Photo', accept: 'image' },
  sampleImageUrl: { label: 'Edited Sample Page (image)', accept: 'image' },
};

// Item templates for lists whose default is empty, so "Add" creates a proper
// entry (not a bare string). Keyed by section, then by list field name.
const LIST_ITEM_SHAPES: Record<string, Record<string, Json>> = {
  testimonials: {
    items: { quote: '', name: '', role: '', rating: 5, date: '', photoUrl: '', photoAlt: '', coverUrl: '', coverAlt: '' },
  },
  portfolio: {
    items: { title: '', author: '', category: '', year: '', coverUrl: '', coverAlt: '', linkUrl: '' },
  },
};

// The default value for a section, with empty lists given an item template.
function sectionShape(section: string): Json {
  const base = JSON.parse(JSON.stringify((defaultContent as unknown as Record<string, Json>)[section] ?? null)) as Json;
  const extra = LIST_ITEM_SHAPES[section];
  if (extra && base && typeof base === 'object' && !Array.isArray(base)) {
    const obj = base as Record<string, Json>;
    for (const [k, item] of Object.entries(extra)) {
      if (Array.isArray(obj[k]) && (obj[k] as Json[]).length === 0) obj[k] = [item];
    }
  }
  return base;
}

function humanize(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\b(\d+)\b/g, '$1')
    .trim();
}

// Build a blank template matching the shape of an existing item, so "Add"
// produces an empty entry with the right fields.
function blankFromTemplate(template: Json): Json {
  if (typeof template === 'string') return '';
  if (typeof template === 'number') return 0;
  if (typeof template === 'boolean') return false;
  if (Array.isArray(template)) return [];
  if (template && typeof template === 'object') {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(template)) out[k] = blankFromTemplate(v);
    return out;
  }
  return '';
}

// Fill in any keys missing from a previously-saved value using the matching
// default as a template — e.g. a new field (like a service's `children`
// sub-list) added after an admin already customized that section. Array
// items are matched by position, falling back to the first default item's
// shape. This only shapes the editor's initial draft so new fields become
// visible/editable; it never overwrites the admin's actual saved values, and
// never touches how the live site reads content.
function backfillShape(value: Json, template: Json): Json {
  if (Array.isArray(value)) {
    const templateArr = Array.isArray(template) ? template : [];
    return value.map((v, i) => backfillShape(v, templateArr[i] ?? templateArr[0] ?? v));
  }
  if (value && typeof value === 'object' && template && typeof template === 'object' && !Array.isArray(template)) {
    const tmpl = template as Record<string, Json>;
    const val = value as Record<string, Json>;
    const out: Record<string, Json> = { ...tmpl, ...val };
    for (const k of Object.keys(val)) out[k] = backfillShape(val[k], tmpl[k]);
    return out;
  }
  return value ?? template;
}

// Drag grip + move up/down for one list item.
function ItemHandle({
  onDragStart,
  onUp,
  onDown,
  className = '',
}: {
  onDragStart: () => void;
  onUp?: () => void;
  onDown?: () => void;
  className?: string;
}) {
  const btn = 'p-0.5 rounded text-gray-400 hover:text-amber-700 hover:bg-amber-50 disabled:opacity-25 disabled:hover:bg-transparent';
  return (
    <span className={`inline-flex items-center gap-0.5 normal-case ${className}`}>
      <span
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          onDragStart();
        }}
        className="cursor-grab active:cursor-grabbing p-0.5 text-gray-400 hover:text-amber-700"
        title="Drag to reorder"
        aria-hidden="true"
      >
        <GripVertical className="w-4 h-4" />
      </span>
      <button type="button" onClick={onUp} disabled={!onUp} className={btn} aria-label="Move up">
        <ArrowUp className="w-3.5 h-3.5" />
      </button>
      <button type="button" onClick={onDown} disabled={!onDown} className={btn} aria-label="Move down">
        <ArrowDown className="w-3.5 h-3.5" />
      </button>
    </span>
  );
}

function Field({
  label,
  value,
  onChange,
  shape,
}: {
  label: string;
  value: Json;
  onChange: (v: Json) => void;
  // Matching default value — used as the template when adding to a list.
  shape?: Json;
}) {
  // Which list item is being dragged (lists only; harmless elsewhere).
  const dragFrom = useRef<number | null>(null);

  // Boolean -> checkbox
  if (typeof value === 'boolean') {
    return (
      <label className="flex items-center space-x-2 py-1">
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => onChange(e.target.checked)}
          className="w-4 h-4 accent-amber-600"
        />
        <span className="text-sm font-medium text-gray-700">{label}</span>
      </label>
    );
  }

  // String -> input or textarea
  if (typeof value === 'string') {
    const multiline = value.length > 70 || value.includes('\n');
    return (
      <div className="mb-3">
        <label className="block text-xs font-semibold text-gray-500 mb-1">{label}</label>
        {multiline ? (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={Math.min(6, Math.max(2, Math.ceil(value.length / 70)))}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none resize-y"
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none"
          />
        )}
      </div>
    );
  }

  // Number
  if (typeof value === 'number') {
    return (
      <div className="mb-3">
        <label className="block text-xs font-semibold text-gray-500 mb-1">{label}</label>
        <input
          type="number"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none"
        />
      </div>
    );
  }

  // Array
  if (Array.isArray(value)) {
    const items = value as Json[];
    const shapeItem = Array.isArray(shape) && shape.length > 0 ? shape[0] : undefined;
    const addItem = () => {
      const template = items.length > 0 ? items[0] : shapeItem ?? '';
      const blank = blankFromTemplate(template);
      // Portfolio books (title + author + cover): a new upload goes to the TOP
      // with this year, so it shows first on the site (newest first).
      const isBook = (t: Json | undefined) =>
        !!t && typeof t === 'object' && !Array.isArray(t) && 'author' in t && 'coverUrl' in t;
      if (isBook(template) && blank && typeof blank === 'object' && !Array.isArray(blank)) {
        onChange([{ ...blank, year: String(new Date().getFullYear()) }, ...items]);
        return;
      }
      onChange([...items, blank]);
    };
    const removeItem = (i: number) => onChange(items.filter((_, idx) => idx !== i));
    const reorder = (from: number, to: number) => onChange(moveItem(items, from, to));
    const updateItem = (i: number, v: Json) =>
      onChange(items.map((item, idx) => (idx === i ? v : item)));

    const itemsAreStrings = items.every((it) => typeof it === 'string');

    return (
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <label className="block text-sm font-bold text-gray-700">{label}</label>
          <button
            type="button"
            onClick={addItem}
            className="flex items-center space-x-1 text-xs text-amber-700 hover:text-amber-900 font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>
        <div className={itemsAreStrings ? 'space-y-2' : 'space-y-3'}>
          {items.map((item, i) => (
            <div
              key={i}
              onDragOver={(e) => {
                if (dragFrom.current !== null) e.preventDefault();
              }}
              onDrop={(e) => {
                e.stopPropagation();
                if (dragFrom.current !== null) reorder(dragFrom.current, i);
                dragFrom.current = null;
              }}
              className={
                itemsAreStrings
                  ? 'flex items-start gap-2'
                  : 'border border-gray-200 rounded-xl p-3 bg-gray-50 relative'
              }
            >
              {itemsAreStrings ? (
                <>
                  <ItemHandle
                    onDragStart={() => (dragFrom.current = i)}
                    onUp={i > 0 ? () => reorder(i, i - 1) : undefined}
                    onDown={i < items.length - 1 ? () => reorder(i, i + 1) : undefined}
                    className="mt-5"
                  />
                  <div className="flex-1">
                    <Field label={`${i + 1}`} value={item} onChange={(v) => updateItem(i, v)} />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(i)}
                    className="mt-5 text-gray-400 hover:text-red-600"
                    aria-label="Remove item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <span className="flex items-center gap-1 text-xs font-bold text-gray-400 uppercase">
                      <ItemHandle
                        onDragStart={() => (dragFrom.current = i)}
                        onUp={i > 0 ? () => reorder(i, i - 1) : undefined}
                        onDown={i < items.length - 1 ? () => reorder(i, i + 1) : undefined}
                      />
                      {label.replace(/s$/, '')} {i + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(i)}
                      className="text-gray-400 hover:text-red-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <Field label="" value={item} shape={shapeItem} onChange={(v) => updateItem(i, v)} />
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Object
  if (value && typeof value === 'object') {
    const obj = value as Record<string, Json>;
    const shapeObj =
      shape && typeof shape === 'object' && !Array.isArray(shape) ? (shape as Record<string, Json>) : undefined;
    return (
      <div className={label ? 'mb-4' : ''}>
        {label && <h4 className="text-sm font-bold text-gray-800 mb-2">{label}</h4>}
        <div className={label ? 'pl-3 border-l-2 border-amber-200 space-y-1' : 'space-y-1'}>
          {[
            ...Object.entries(obj),
            // Show newer fields (e.g. date, year) even on items saved before they existed.
            ...(shapeObj
              ? Object.entries(shapeObj).filter(([k, d]) => !(k in obj) && typeof d === 'string')
              : []),
          ].map(([k, v]) => {
            const media = MEDIA_FIELDS[k];
            if (k === 'date') {
              return (
                <div key={k} className="mb-3">
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Date (sorts newest first)</label>
                  <input
                    type="date"
                    value={typeof v === 'string' ? v : ''}
                    onChange={(e) => onChange({ ...obj, date: e.target.value })}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none"
                  />
                </div>
              );
            }
            if (k === 'icon') {
              return (
                <IconPickerField
                  key={k}
                  label="Icon"
                  value={typeof v === 'string' ? v : ''}
                  onChange={(nv) => onChange({ ...obj, [k]: nv })}
                />
              );
            }
            if (media) {
              // Alt text is stored in a sibling key, e.g. coverUrl → coverAlt.
              const altKey = k.replace(/Url$/, '') + 'Alt';
              const altVal = typeof obj[altKey] === 'string' ? (obj[altKey] as string) : '';
              return (
                <MediaUploadField
                  key={k}
                  label={media.label}
                  accept={media.accept}
                  value={typeof v === 'string' ? v : ''}
                  onChange={(nv) => onChange({ ...obj, [k]: nv })}
                  alt={media.accept === 'image' ? altVal : undefined}
                  onAltChange={
                    media.accept === 'image' ? (na) => onChange({ ...obj, [altKey]: na }) : undefined
                  }
                />
              );
            }
            return (
              <Field
                key={k}
                label={humanize(k)}
                value={v}
                shape={shapeObj?.[k]}
                onChange={(nv) => onChange({ ...obj, [k]: nv })}
              />
            );
          })}
        </div>
      </div>
    );
  }

  return null;
}

export default function ContentEditor() {
  const content = useContent();
  // `homeLayout` (Layout tab) and `navigation` (Navigation Management tab) have
  // their own dedicated editors, so they're not shown in the generic list here.
  const sections = useMemo(
    () => (Object.keys(content) as (keyof SiteContent)[]).filter((k) => k !== 'homeLayout' && k !== 'navigation' && k !== 'planner' && k !== 'milestones'),
    [content]
  );
  const [active, setActive] = useState<keyof SiteContent>(sections[0]);
  // Backfill each section against its default shape so fields added after an
  // admin already customized that section (e.g. a new sub-list) show up and
  // are editable, without disturbing anything the admin already saved.
  const [drafts, setDrafts] = useState<Record<string, Json>>(() => {
    const out: Record<string, Json> = {};
    for (const key of Object.keys(content) as (keyof SiteContent)[]) {
      out[key] = backfillShape(content[key] as Json, defaultContent[key] as Json);
    }
    return out;
  });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // ── Homepage order: drag the sections in the sidebar ───────────────────
  const [home, setHome] = useState<HomeLayoutSection[]>(() => reconcileLayout(content.homeLayout.sections));
  const [homeDirty, setHomeDirty] = useState(false);
  const [applyMembers, setApplyMembers] = useState(true);
  const [homeSaving, setHomeSaving] = useState(false);
  const [homeMsg, setHomeMsg] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const homeDrag = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const changeHome = (next: HomeLayoutSection[]) => {
    setHome(next);
    setHomeDirty(true);
    setHomeMsg(null);
  };
  const saveHome = async () => {
    setHomeSaving(true);
    // Members keep their own show/hide choices; only the order is copied.
    const members = reconcileLayout(
      content.homeLayout.loggedInSections?.length ? content.homeLayout.loggedInSections : content.homeLayout.sections,
    );
    const loggedInSections = applyMembers
      ? home.map((h) => ({ key: h.key, enabled: members.find((m) => m.key === h.key)?.enabled ?? h.enabled }))
      : members;
    const { error } = await supabase.from('site_content').upsert({
      key: 'homeLayout',
      value: { sections: home, loggedInSections },
      updated_at: new Date().toISOString(),
    });
    setHomeSaving(false);
    if (error) {
      console.error(error);
      setHomeMsg({ type: 'err', msg: 'Could not save the order.' });
    } else {
      setHomeDirty(false);
      setHomeMsg({ type: 'ok', msg: 'Homepage order saved — refresh the site to see it.' });
    }
  };
  const homeContentKeys = new Set(Object.values(HOME_SECTION_CONTENT).filter(Boolean) as string[]);
  const otherSections = sections.filter((k) => !homeContentKeys.has(k as string));

  const draft = drafts[active];

  // Sub-tab handling for sectioned editors (e.g. Static Pages).
  const subConfig = SUBSECTIONS[active as string];
  const subKeys = subConfig ? Object.keys(subConfig) : [];
  const [subKey, setSubKey] = useState<string>('');
  useEffect(() => {
    if (subConfig) {
      setSubKey((prev) => (prev && prev in subConfig ? prev : subKeys[0]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const setDraft = (v: Json) => {
    setDrafts((d) => ({ ...d, [active]: v }));
    setStatus(null);
  };

  const setSubDraft = (v: Json) => {
    const obj = (draft && typeof draft === 'object' ? draft : {}) as Record<string, Json>;
    setDraft({ ...obj, [subKey]: v });
  };

  const save = async () => {
    setSaving(true);
    setStatus(null);
    const { error } = await supabase
      .from('site_content')
      .upsert({ key: active, value: draft, updated_at: new Date().toISOString() });
    if (error) {
      setStatus({ type: 'err', msg: 'Could not save. Please try again.' });
      console.error('Save error:', error);
    } else {
      setStatus({ type: 'ok', msg: 'Saved. Changes are live on the site.' });
    }
    setSaving(false);
  };

  const resetToDefault = () => {
    setDraft(JSON.parse(JSON.stringify(defaultContent[active])));
    setStatus({ type: 'ok', msg: 'Reset to default — remember to Save.' });
  };

  return (
    <div className="grid md:grid-cols-[260px_1fr] gap-6">
      <nav className="space-y-4">
        {/* Homepage sections in their live order — drag to rearrange. */}
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-gray-400 mb-2">
            <LayoutTemplate className="w-3.5 h-3.5" /> Homepage — drag to reorder
          </p>
          <ul className="space-y-1">
            {home.map((h, i) => {
              const key = HOME_SECTION_CONTENT[h.key] ?? null;
              const elsewhere = HOME_SECTION_ELSEWHERE[h.key];
              const isActive = !!key && active === key;
              return (
                <li
                  key={h.key}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    homeDrag.current = i;
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(i);
                  }}
                  onDragLeave={() => setDragOver((d) => (d === i ? null : d))}
                  onDrop={() => {
                    if (homeDrag.current !== null) changeHome(moveItem(home, homeDrag.current, i));
                    homeDrag.current = null;
                    setDragOver(null);
                  }}
                  onDragEnd={() => {
                    homeDrag.current = null;
                    setDragOver(null);
                  }}
                  className={`group flex items-center gap-1 rounded-lg border text-sm transition-colors ${
                    dragOver === i ? 'border-amber-400 bg-amber-50' : isActive ? 'border-amber-600 bg-amber-600 text-white' : 'border-transparent hover:bg-amber-50'
                  } ${h.enabled ? '' : 'opacity-50'}`}
                >
                  <span className={`cursor-grab active:cursor-grabbing pl-1.5 py-2 ${isActive ? 'text-white/70' : 'text-gray-300 group-hover:text-gray-500'}`} title="Drag to reorder">
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!key) return;
                      setActive(key as keyof SiteContent);
                      setStatus(null);
                    }}
                    title={key ? 'Edit this section’s content' : elsewhere ? `Edited in ${elsewhere}` : ''}
                    className={`flex-1 min-w-0 text-left py-2 font-medium truncate ${key ? '' : 'cursor-default'} ${
                      isActive ? 'text-white' : 'text-gray-700'
                    }`}
                  >
                    {homeSectionLabel(h.key).replace(/\s*\(.*\)\s*$/, '')}
                    {!key && elsewhere && <span className={`block text-[10px] ${isActive ? 'text-white/80' : 'text-gray-400'}`}>{elsewhere}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => changeHome(home.map((x, idx) => (idx === i ? { ...x, enabled: !x.enabled } : x)))}
                    className={`p-1.5 rounded ${isActive ? 'text-white hover:bg-white/10' : 'text-gray-400 hover:text-amber-700'}`}
                    title={h.enabled ? 'Shown — click to hide on the homepage' : 'Hidden — click to show on the homepage'}
                    aria-label={h.enabled ? 'Hide section' : 'Show section'}
                  >
                    {h.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {homeDirty && (
            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 space-y-2">
              <label className="flex items-start gap-1.5 text-xs text-gray-700">
                <input type="checkbox" checked={applyMembers} onChange={(e) => setApplyMembers(e.target.checked)} className="mt-0.5 accent-amber-600" />
                Same order for logged-in members
              </label>
              <div className="flex gap-2">
                <button
                  onClick={saveHome}
                  disabled={homeSaving}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50"
                >
                  {homeSaving ? 'Saving…' : 'Save order'}
                </button>
                <button
                  onClick={() => {
                    setHome(reconcileLayout(content.homeLayout.sections));
                    setHomeDirty(false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 text-xs hover:bg-white"
                >
                  Undo
                </button>
              </div>
            </div>
          )}
          {homeMsg && (
            <p className={`mt-2 text-xs ${homeMsg.type === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{homeMsg.msg}</p>
          )}
        </div>

        {/* Everything else (pages, footer, branding…) */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-2">Other content</p>
          <div className="space-y-1">
            {otherSections.map((s) => (
              <button
                key={s}
                onClick={() => {
                  setActive(s);
                  setStatus(null);
                }}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active === s ? 'bg-amber-600 text-white' : 'text-gray-700 hover:bg-amber-50'
                }`}
              >
                {SECTION_LABELS[s] ?? humanize(s)}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <div className="bg-white rounded-2xl border p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold text-gray-900">
            {SECTION_LABELS[active] ?? humanize(active)}
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={resetToDefault}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-gradient-to-r from-amber-600 to-amber-800 text-white text-sm font-semibold hover:from-amber-700 hover:to-amber-900 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving…' : 'Save'}</span>
            </button>
          </div>
        </div>

        {status && (
          <div
            className={`flex items-center space-x-2 p-3 rounded-lg mb-4 text-sm ${
              status.type === 'ok'
                ? 'bg-green-50 text-green-800'
                : 'bg-red-50 text-red-800'
            }`}
          >
            {status.type === 'ok' ? (
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{status.msg}</span>
          </div>
        )}

        {subConfig ? (
          <>
            <div className="flex flex-wrap gap-2 mb-5 border-b border-gray-200 pb-3">
              {subKeys.map((k) => (
                <button
                  key={k}
                  onClick={() => setSubKey(k)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                    subKey === k
                      ? 'bg-amber-100 text-amber-800'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {subConfig[k]}
                </button>
              ))}
            </div>
            {subKey && draft && typeof draft === 'object' && (
              <Field
                label=""
                value={(draft as Record<string, Json>)[subKey]}
                shape={(sectionShape(active) as Record<string, Json> | null)?.[subKey]}
                onChange={setSubDraft}
              />
            )}
          </>
        ) : (
          <Field label="" value={draft} shape={sectionShape(active)} onChange={setDraft} />
        )}
      </div>
    </div>
  );
}
