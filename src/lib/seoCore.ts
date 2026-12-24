// Pure SEO + structured-data builders (no React, no DOM), shared by:
//  • the app at runtime (src/lib/seo.ts → updates <head> on each route), and
//  • the build-time prerender (scripts/prerender-seo.mjs → writes a static
//    <head>, JSON-LD, crawlable text, sitemap.xml and llms.txt per route, so
//    search engines, AI crawlers and link previews see them without JS).
import type { SiteContent, FaqItem, PricingPlan } from '../content/defaults';
import { hideAddOnPrice } from './addonPrice';

export const SITE_NAME = 'Cursive';
export const SITE_URL = 'https://cursivepublishing.com';
export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const DEFAULT_IMAGE = `${SITE_URL}/og-image.png`;
export const LOGO_URL = `${SITE_URL}/icon-512.png`;
const LANG = 'en-IN';

export interface SeoResult {
  title: string;
  description: string;
  noindex?: boolean;
}

export interface BlogPostMeta {
  slug: string;
  title: string;
  excerpt?: string | null;
  body?: string | null;
  cover_url?: string | null;
  author_name?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
}

// Crumb labels for indexable subpages (Home is implicit position 1).
export const CRUMB_LABELS: Record<string, string> = {
  '/services': 'Services',
  '/journeys': 'Journeys',
  '/planner': 'Plan Your Book',
  '/portfolio': 'Portfolio',
  '/plans': 'Plans',
  '/blog': 'Blog',
  '/get-started': 'Get Started',
  '/faq': 'FAQ',
  '/about': 'About Us',
  '/terms': 'Terms & Conditions',
  '/privacy': 'Privacy Policy',
  '/publishing-agreement': 'Publishing Agreement',
  '/customize': 'Design Your Book',
  '/testimonials': 'Author Stories',
};

// ── helpers ─────────────────────────────────────────────────────────────
const squash = (t: string) => (t || '').replace(/\s+/g, ' ').trim();

// Meta descriptions: ~155 chars, cut on a word boundary.
export function clip(text: string, max = 155): string {
  const t = squash(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).replace(/[,;:.\s—–-]+$/, '')}…`;
}

const firstSentence = (text: string) => squash(text).split(/(?<=\.)\s/)[0].slice(0, 300);

export const priceNumber = (p: string) => Number((p || '').replace(/[^0-9.]/g, '')) || 0;
export const isQuotePrice = (p: string) => !/[0-9]/.test(p || '');

// Strip simple Markdown to plain text (blog bodies, static pages).
export function plainText(md: string): string {
  return (md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// ── page titles & descriptions ─────────────────────────────────────────
export function buildSeo(path: string, c: SiteContent, post?: BlogPostMeta | null): SeoResult {
  const t = (s: string) => `${s} — ${SITE_NAME}`;
  const d = (s: string) => clip(s);
  if (path === '/journeys') return { title: t('Choose Your Publishing Journey'), description: d(c.journeys.subheading) };
  if (path.startsWith('/journey/')) {
    const slug = decodeURIComponent(path.slice('/journey/'.length));
    const j = c.journeys.items.find((x) => x.slug === slug);
    if (j) return { title: t(`${j.title}: Book Publishing Journey`), description: d(`${j.tagline} ${j.intro}`) };
    return { title: t('Journeys'), description: d(c.journeys.subheading) };
  }
  if (path.startsWith('/blog/')) {
    if (post) return { title: t(post.title), description: d(post.excerpt || plainText(post.body || '')) };
    return { title: t('Blog'), description: d(c.blog.subheading) };
  }
  switch (path) {
    case '':
    case '/':
      return {
        title: `${SITE_NAME} — Professional Self-Publishing in India | An Imprint of OakBridge`,
        description: d(c.hero.subheading),
      };
    case '/services':
      return { title: t('Self-Publishing Services: Editing, Design, ISBN & Print'), description: d(c.services.subheading) };
    case '/portfolio':
      return { title: t('Portfolio of Published Books'), description: d(c.portfolio.subheading) };
    case '/plans': {
      const fixed = c.pricing.plans.filter((p) => !isQuotePrice(p.price));
      const from = fixed.length ? `from ${fixed[0].price} + GST` : '';
      return {
        title: t('Self-Publishing Plans & Pricing'),
        description: d(`Compare ${c.pricing.plans.map((p) => p.name).join(', ')} publishing plans ${from}. ${c.pricing.subheading}`),
      };
    }
    case '/get-started':
      return { title: t('Start Your Publishing Journey'), description: d(c.getStarted.subheading) };
    case '/planner':
      return {
        title: t('Plan Your Book — Instant Publishing Estimate'),
        description: 'Answer a few quick questions and get an instant estimate for publishing your book — budget, production timeline and a recommended plan.',
      };
    case '/faq':
      return { title: t('Self-Publishing FAQ'), description: d(c.faq.subtitle) };
    case '/about':
      return { title: t(c.pages.about.title), description: d(firstSentence(c.pages.about.body)) };
    case '/terms':
      return { title: t(c.pages.terms.title), description: 'Terms & Conditions for using Cursive publishing services.' };
    case '/privacy':
      return { title: t(c.pages.privacy.title), description: 'How Cursive collects, uses and protects your personal data.' };
    case '/publishing-agreement':
      return { title: t(c.pages.publishingAgreement.title), description: 'The publishing agreement that applies to Cursive publishing plans.' };
    case '/customize':
      return { title: t('Design Your Book — Paper, Cover, Size & Timeline'), description: d(c.customizer.subheading) };
    case '/blog':
      return { title: t('Self-Publishing Blog'), description: d(c.blog.subheading) };
    case '/testimonials':
      // Thin until real stories exist — keep it out of search until then.
      return {
        title: t('Author Stories & Testimonials'),
        description: d(c.testimonials.subheading),
        noindex: c.testimonials.items.length === 0,
      };
    case '/royalty-calculator':
      return { title: t('Royalty Calculator'), description: d(c.royaltyCalc.subheading), noindex: true };
    case '/login':
    case '/signup':
      return { title: t('Sign In or Sign Up'), description: 'Access your Cursive author account.', noindex: true };
    case '/account':
      return { title: t('My Account'), description: 'Your Cursive publishing dashboard.', noindex: true };
    case '/project':
      return { title: t('Project Workspace'), description: 'Your project workspace.', noindex: true };
    case '/hub':
      return { title: t('Author Hub'), description: 'Your author hub — earnings, referrals and achievements.', noindex: true };
    case '/checkout':
      return { title: t('Checkout'), description: 'Complete your order.', noindex: true };
    case '/quote':
      return { title: t('Request a Quote'), description: 'Request a tailored quote for your book.', noindex: true };
    case '/admin':
      return { title: t('Admin'), description: 'Cursive admin.', noindex: true };
    case '/reset-password':
      return { title: t('Reset Password'), description: 'Set a new password.', noindex: true };
    default:
      // Unknown URL → the 404 page; keep it out of search results.
      return { title: t('Page not found'), description: d(c.hero.subheading), noindex: true };
  }
}

// ── structured data (schema.org JSON-LD) ───────────────────────────────
const faqPage = (url: string, items: FaqItem[]) => ({
  '@type': 'FAQPage',
  '@id': `${url}#faq`,
  url,
  mainEntity: items.map((q) => ({
    '@type': 'Question',
    name: q.question,
    acceptedAnswer: { '@type': 'Answer', text: q.answer },
  })),
});

const crumbs = (items: { name: string; path: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: 'Home', path: '/' }, ...items].map((it, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: it.name,
    item: `${SITE_URL}${it.path === '/' ? '/' : it.path}`,
  })),
});

function planOffer(p: PricingPlan) {
  const quote = isQuotePrice(p.price);
  const price = priceNumber(p.price);
  return {
    '@type': 'Offer',
    name: `${p.name} plan`,
    description: [p.tagline, ...p.features.map(hideAddOnPrice)].filter(Boolean).join(' · '),
    url: `${SITE_URL}/plans`,
    availability: 'https://schema.org/InStock',
    seller: { '@id': ORG_ID },
    ...(quote
      ? {}
      : {
          price: String(price),
          priceCurrency: 'INR',
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            price: String(price),
            priceCurrency: 'INR',
            valueAddedTaxIncluded: false,
          },
        }),
  };
}

function priceRange(c: SiteContent): string {
  const prices = c.pricing.plans.filter((p) => !isQuotePrice(p.price)).map((p) => priceNumber(p.price));
  if (!prices.length) return '₹₹₹';
  const f = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  return `${f(Math.min(...prices))} – ${f(Math.max(...prices))}`;
}

// Site-wide graph: the organisation (also a local professional service) and
// the website. Same @ids on every page so search engines merge them.
export function siteJsonLd(c: SiteContent): object {
  const socials = [
    c.footer.social?.facebook,
    c.footer.social?.instagram,
    c.footer.social?.linkedin,
    c.footer.social?.twitter,
    c.footer.social?.youtube,
  ].filter((u): u is string => !!u && !!u.trim());
  const email = c.footer.email || 'info@cursivepublishing.com';
  const phone = (c.footer.phone || '').trim();

  const org: Record<string, unknown> = {
    '@type': ['Organization', 'ProfessionalService'],
    '@id': ORG_ID,
    name: SITE_NAME,
    alternateName: ['Cursive Publishing', 'Cursive by OakBridge'],
    url: `${SITE_URL}/`,
    logo: { '@type': 'ImageObject', url: LOGO_URL, width: 512, height: 512 },
    image: DEFAULT_IMAGE,
    description:
      'Cursive is a professional self-publishing service in India and an imprint of OakBridge Publishing. It offers editing, cover and interior design, ISBN, printing, eBook publishing and distribution on Amazon, Flipkart and Kindle, with up to 80% print royalty, 100% eBook royalty and authors keeping 100% of their rights.',
    slogan: 'Your story, beautifully published.',
    parentOrganization: { '@type': 'Organization', name: 'OakBridge Publishing' },
    knowsAbout: [
      'Self-publishing',
      'Book publishing',
      'Manuscript editing',
      'Proofreading',
      'Book cover design',
      'Book typesetting',
      'ISBN registration',
      'Print-on-demand',
      'eBook publishing',
      'Amazon KDP and Kindle publishing',
      'Book distribution in India',
      'Author royalties',
    ],
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Spaze iTech Park, Tower B3, Sector 49',
      addressLocality: 'Gurugram',
      addressRegion: 'Haryana',
      postalCode: '122018',
      addressCountry: 'IN',
    },
    geo: { '@type': 'GeoCoordinates', latitude: 28.4089, longitude: 77.0508 },
    areaServed: [{ '@type': 'Country', name: 'India' }, 'Worldwide'],
    priceRange: priceRange(c),
    email,
    ...(phone ? { telephone: phone } : {}),
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      email,
      ...(phone ? { telephone: phone } : {}),
      areaServed: 'IN',
      availableLanguage: ['English', 'Hindi'],
    },
    ...(socials.length ? { sameAs: socials } : {}),
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      org,
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        name: SITE_NAME,
        alternateName: 'Cursive Publishing',
        url: `${SITE_URL}/`,
        inLanguage: LANG,
        publisher: { '@id': ORG_ID },
      },
    ],
  };
}

const PAGE_TYPES: Record<string, string> = {
  '/about': 'AboutPage',
  '/journeys': 'CollectionPage',
  '/portfolio': 'CollectionPage',
  '/blog': 'CollectionPage',
  '/faq': 'FAQPage',
};

// Per-page graph: WebPage + breadcrumb + page-specific entities.
export function pageJsonLd(path: string, c: SiteContent, post?: BlogPostMeta | null): object | null {
  const seo = buildSeo(path, c, post);
  if (seo.noindex) return null;
  const p = path === '' ? '/' : path;
  const url = `${SITE_URL}${p}`;
  const graph: Record<string, unknown>[] = [];

  // Blog posts: Article (the post page also renders its own after load).
  if (p.startsWith('/blog/')) {
    if (!post) return null;
    graph.push({
      '@type': 'BlogPosting',
      '@id': `${url}#article`,
      headline: post.title,
      description: seo.description,
      url,
      mainEntityOfPage: url,
      inLanguage: LANG,
      image: post.cover_url || DEFAULT_IMAGE,
      ...(post.published_at ? { datePublished: post.published_at } : {}),
      ...(post.updated_at || post.published_at ? { dateModified: post.updated_at || post.published_at } : {}),
      author: post.author_name ? { '@type': 'Person', name: post.author_name } : { '@id': ORG_ID },
      publisher: { '@id': ORG_ID },
    });
    graph.push(crumbs([{ name: 'Blog', path: '/blog' }, { name: post.title, path: p }]));
    return { '@context': 'https://schema.org', '@graph': graph };
  }

  const pageType = PAGE_TYPES[p] ?? 'WebPage';
  const page: Record<string, unknown> = {
    '@type': pageType,
    '@id': `${url}#webpage`,
    url,
    name: seo.title,
    description: seo.description,
    inLanguage: LANG,
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': ORG_ID },
    primaryImageOfPage: { '@type': 'ImageObject', url: DEFAULT_IMAGE },
  };
  if (pageType === 'FAQPage') {
    page.mainEntity = c.faq.items.map((q) => ({
      '@type': 'Question',
      name: q.question,
      acceptedAnswer: { '@type': 'Answer', text: q.answer },
    }));
  }
  graph.push(page);

  const label = CRUMB_LABELS[p];
  if (label) graph.push(crumbs([{ name: label, path: p }]));

  if (p === '/plans' || p === '/') {
    graph.push({
      '@type': 'Service',
      '@id': `${SITE_URL}/plans#service`,
      name: 'Self-publishing plans',
      serviceType: 'Book self-publishing',
      provider: { '@id': ORG_ID },
      areaServed: { '@type': 'Country', name: 'India' },
      url: `${SITE_URL}/plans`,
      hasOfferCatalog: {
        '@type': 'OfferCatalog',
        name: 'Cursive publishing plans',
        itemListElement: c.pricing.plans.map(planOffer),
      },
    });
    if (p === '/plans' && c.pricing.faqs?.length) graph.push(faqPage(url, c.pricing.faqs));
  }

  if (p === '/services') {
    for (const s of c.services.items.filter((x) => x.enabled !== false)) {
      graph.push({
        '@type': 'Service',
        name: s.title,
        description: s.description,
        serviceType: s.title,
        provider: { '@id': ORG_ID },
        areaServed: { '@type': 'Country', name: 'India' },
        url,
      });
    }
  }

  if (p === '/journeys') {
    graph.push({
      '@type': 'ItemList',
      name: c.journeys.heading,
      itemListElement: c.journeys.items.map((j, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: j.title,
        url: `${SITE_URL}/journey/${j.slug}`,
      })),
    });
  }

  if (p.startsWith('/journey/')) {
    const slug = decodeURIComponent(p.slice('/journey/'.length));
    const j = c.journeys.items.find((x) => x.slug === slug);
    if (j) {
      graph.push(crumbs([{ name: 'Journeys', path: '/journeys' }, { name: j.title, path: p }]));
      graph.push({
        '@type': 'Service',
        name: `Book publishing — ${j.title}`,
        description: squash(`${j.tagline} ${j.intro}`),
        serviceType: 'Book self-publishing',
        audience: { '@type': 'Audience', audienceType: j.title },
        provider: { '@id': ORG_ID },
        areaServed: { '@type': 'Country', name: 'India' },
        url,
      });
      if (j.faqs.length) graph.push(faqPage(url, j.faqs));
    }
  }

  if (p === '/portfolio' && c.portfolio.items.length) {
    graph.push({
      '@type': 'ItemList',
      name: c.portfolio.heading,
      itemListElement: c.portfolio.items.slice(0, 50).map((b, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'Book',
          name: b.title,
          author: { '@type': 'Person', name: b.author },
          ...(b.category ? { genre: b.category } : {}),
          ...(b.coverUrl ? { image: b.coverUrl } : {}),
          ...(b.linkUrl ? { url: b.linkUrl } : {}),
          publisher: { '@id': ORG_ID },
        },
      })),
    });
  }

  return { '@context': 'https://schema.org', '@graph': graph };
}

// ── indexable routes (sitemap + prerender) ─────────────────────────────
export function indexableRoutes(c: SiteContent, posts: BlogPostMeta[] = []): string[] {
  return [
    '/',
    '/plans',
    '/services',
    '/journeys',
    ...c.journeys.items.map((j) => `/journey/${j.slug}`),
    '/customize',
    '/planner',
    '/get-started',
    '/portfolio',
    '/faq',
    '/about',
    // Blog only once a post is published (it stays hidden until then).
    ...(posts.length ? ['/blog', ...posts.map((p) => `/blog/${p.slug}`)] : []),
    ...(c.testimonials.items.length ? ['/testimonials'] : []),
    '/terms',
    '/privacy',
    '/publishing-agreement',
  ];
}
