import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { defaultContent, SiteContent } from './defaults';
import { deepMerge } from './merge';
import { applyPendingContent } from './pendingContent';

interface ContentContextValue {
  content: SiteContent;
  loading: boolean;
}

const ContentContext = createContext<ContentContextValue>({
  content: defaultContent,
  loading: true,
});

export function ContentProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<SiteContent>(defaultContent);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase.from('site_content').select('key, value');
        if (error) throw error;
        if (active && data) {
          let merged: SiteContent = defaultContent;
          for (const row of data as { key: string; value: unknown }[]) {
            if (row.key in merged) {
              merged = {
                ...merged,
                [row.key]: deepMerge(
                  (merged as unknown as Record<string, unknown>)[row.key],
                  row.value
                ),
              };
            }
          }
          // Preview deployments also show the client's pending text changes.
          setContent(applyPendingContent(merged));
        }
      } catch (err) {
        // Fall back to defaults silently — the site still renders fully.
        console.error('Could not load site content, using defaults:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <ContentContext.Provider value={{ content, loading }}>{children}</ContentContext.Provider>
  );
}

export function useContent(): SiteContent {
  return useContext(ContentContext).content;
}

/** True until the saved CMS content has loaded (defaults are shown meanwhile). */
export function useContentLoading(): boolean {
  return useContext(ContentContext).loading;
}
