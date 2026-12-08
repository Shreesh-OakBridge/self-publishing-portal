// Deep-merge an override object over a base, key by key. Objects merge
// recursively; arrays and primitives in the override replace the base.
// Pure (no React) so the build-time SEO prerender can reuse it.
export function deepMerge<T>(base: T, override: unknown): T {
  if (
    override == null ||
    typeof override !== 'object' ||
    Array.isArray(override) ||
    typeof base !== 'object' ||
    base == null ||
    Array.isArray(base)
  ) {
    return (override == null ? base : (override as T));
  }
  const result: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(override as Record<string, unknown>)) {
    const baseValue = (base as Record<string, unknown>)[key];
    result[key] = deepMerge(baseValue, value);
  }
  return result as T;
}
