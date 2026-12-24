import { useEffect, useState } from 'react';
import { supabase } from './supabase';

// Is at least one blog post published? The Blog page, its menu/footer links and
// the homepage section stay hidden until the first post goes up. One shared
// request per page load.
let pending: Promise<boolean> | null = null;

export function hasPublishedPosts(): Promise<boolean> {
  if (!pending) {
    pending = (async () => {
      try {
        const { count, error } = await supabase
          .from('blog_posts')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'published');
        return !error && (count ?? 0) > 0;
      } catch {
        return false;
      }
    })();
  }
  return pending;
}

/** null while checking, then true/false. */
export function useHasBlogPosts(): boolean | null {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    hasPublishedPosts().then((v) => alive && setHas(v));
    return () => {
      alive = false;
    };
  }, []);
  return has;
}
