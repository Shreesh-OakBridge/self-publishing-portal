import { useEffect } from 'react';
import { useContent } from '../content/ContentProvider';
import type { SiteContent } from '../content/defaults';
import { stripBase } from './basePath';
import { SITE_NAME, SITE_URL, DEFAULT_IMAGE, buildSeo, pageJsonLd, siteJsonLd } from './seoCore';

// Runtime <head> manager. Titles, descriptions and JSON-LD come from the
// shared, pure builders in seoCore.ts — the same ones the build-time
// prerender uses — so the static HTML and the live app always agree.
export { SITE_NAME, SITE_URL };

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(url: string) {
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

function setJsonLd(id: string, obj: object | null) {
  let el = document.getElementById(id) as HTMLScriptElement | null;
  if (!obj) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('script');
    el.id = id;
    el.type = 'application/ld+json';
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(obj);
}

export function applySeo(path: string, c: SiteContent) {
  // Individual blog posts own their <head> (BlogPost sets title/description/
  // canonical/OG + its own Article schema from the fetched post). Keep the
  // site-level schema, but don't overwrite the post's tags.
  if (path.startsWith('/blog/')) {
    setJsonLd('ld-site', siteJsonLd(c));
    setJsonLd('ld-page', null);
    return;
  }

  const { title, description, noindex } = buildSeo(path, c);
  const url = `${SITE_URL}${path === '' ? '/' : path}`;

  document.title = title;
  setMeta('name', 'description', description);
  setMeta(
    'name',
    'robots',
    noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  );
  setCanonical(url);

  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', description);
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:type', 'website');
  setMeta('property', 'og:image', DEFAULT_IMAGE);
  setMeta('name', 'twitter:title', title);
  setMeta('name', 'twitter:description', description);

  setJsonLd('ld-site', siteJsonLd(c));
  setJsonLd('ld-page', pageJsonLd(path, c));
}

// Applies SEO for the current route. Call once at the app root.
export function useSeo() {
  const content = useContent();
  useEffect(() => {
    applySeo(stripBase(window.location.pathname), content);
  }, [content]);
}
