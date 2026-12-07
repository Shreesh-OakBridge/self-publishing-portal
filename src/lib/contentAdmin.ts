import { supabaseAdmin as supabase } from './supabaseAdmin';

// Admin helpers for the CMS `site_content` table.

// Replace a whole section override.
export async function saveContent(key: string, value: unknown) {
  const { error } = await supabase
    .from('site_content')
    .upsert({ key, value, updated_at: new Date().toISOString() });
  return error;
}

// Merge only the given fields into a section override, leaving everything
// else in it untouched (and everything not overridden on the code defaults).
export async function patchContent(key: string, patch: Record<string, unknown>) {
  const { data, error: readErr } = await supabase.from('site_content').select('value').eq('key', key).maybeSingle();
  if (readErr) return readErr;
  const current = (data?.value && typeof data.value === 'object' ? data.value : {}) as Record<string, unknown>;
  return saveContent(key, { ...current, ...patch });
}
