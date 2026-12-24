// Build-time SEO prerender (runs after `vite build`).
//
// The site is a client-rendered SPA, so crawlers that don't run JavaScript
// (most AI crawlers, social link previews, some search bots) would otherwise
// see the same bare index.html for every URL. This script writes, for every
// indexable route, dist/<route>/index.html with:
//   • its own <title>, meta description, canonical, robots, Open Graph/Twitter
//   • its schema.org JSON-LD (same builders as the live app: src/lib/seoCore.ts)
//   • a crawlable text version of the page inside <noscript>
// and generates dist/sitemap.xml, dist/llms.txt and dist/llms-full.txt.
//
// Content = code defaults merged with the CMS overrides in Supabase (same rule
// as the app), plus published blog posts. If Supabase can't be reached the
// build still succeeds using the code defaults.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.SEO_DIST || path.join(ROOT, 'dist');
const TMP = path.join(ROOT, 'node_modules', '.cache', 'seo-prerender');
const log = (...a) => console.log('[seo-prerender]', ...a);

// ── 1. Load the TypeScript content + SEO builders ──────────────────────
const MODULES = ['src/content/defaults.ts', 'src/lib/productionStages.ts', 'src/content/merge.ts', 'src/lib/addonPrice.ts', 'src/lib/seoCore.ts'];
fs.rmSync(TMP, { recursive: true, force: true });
for (const rel of MODULES) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  let out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  // Relative imports need explicit .js extensions in Node ESM.
  out = out.replace(/(from\s+['"])(\.{1,2}\/[^'"]+?)(\.ts)?(['"])/g, '$1$2.js$4');
  const dest = path.join(TMP, rel.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, out);
}
const imp = (rel) => import(pathToFileURL(path.join(TMP, rel)).href);
const { defaultContent } = await imp('src/content/defaults.js');
const { deepMerge } = await imp('src/content/merge.js');
const seo = await imp('src/lib/seoCore.js');
const { hideAddOnPrice: hap } = await imp('src/lib/addonPrice.js');
const fmtDays = (d) => (d % 7 === 0 ? `${d / 7} week${d === 7 ? '' : 's'}` : `${d} days`);
const { SITE_URL, SITE_NAME, DEFAULT_IMAGE, buildSeo, siteJsonLd, pageJsonLd, indexableRoutes, plainText, isQuotePrice } = seo;

// ── 2. Live content from Supabase (optional) ───────────────────────────
function readDotEnv() {
  const out = {};
  for (const f of ['.env', '.env.production', '.env.local']) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return out;
}
const env = { ...readDotEnv(), ...process.env };
const SB_URL = env.VITE_SUPABASE_URL;
const SB_KEY = env.VITE_SUPABASE_ANON_KEY;

async function sb(pathAndQuery) {
  if (!SB_URL || !SB_KEY) throw new Error('Supabase env not set');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

let content = defaultContent;
let posts = [];
try {
  const rows = await sb('site_content?select=key,value');
  for (const row of rows) if (row.key in content) content = { ...content, [row.key]: deepMerge(content[row.key], row.value) };
  log(`merged ${rows.length} CMS override(s)`);
} catch (e) {
  log(`using code defaults (CMS not reachable: ${e.message})`);
}
try {
  posts = await sb(
    'blog_posts?select=slug,title,excerpt,body,cover_url,author_name,published_at,updated_at&status=eq.published&order=published_at.desc',
  );
  log(`${posts.length} published blog post(s)`);
} catch (e) {
  log(`no blog posts (${e.message})`);
}
const c = content;

// ── 3. HTML helpers ─────────────────────────────────────────────────────
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const jsonScript = (id, obj) =>
  obj ? `<script type="application/ld+json" id="${id}">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>` : '';
const a = (href, text) => `<a href="${SITE_URL}${href}">${esc(text)}</a>`;
const ul = (items) => (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '');
const paras = (text) =>
  String(text || '')
    .split(/\n{2,}/)
    .map((p) => plainText(p))
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join('');
const faqHtml = (items) =>
  items.length ? `<dl>${items.map((f) => `<dt><strong>${esc(f.question)}</strong></dt><dd>${esc(f.answer)}</dd>`).join('')}</dl>` : '';
const planPrice = (p) => (isQuotePrice(p.price) ? p.price : `${p.price} + GST`);
const visibleServices = () => c.services.items.filter((s) => s.enabled !== false);

const NAV = [
  ['/', 'Home'],
  ['/plans', 'Plans & pricing'],
  ['/services', 'Services'],
  ['/journeys', 'Journeys'],
  ['/customize', 'Design your book'],
  ['/planner', 'Instant estimate'],
  ['/portfolio', 'Portfolio'],
  ['/faq', 'FAQ'],
  ...(posts.length ? [['/blog', 'Blog']] : []),
  ['/about', 'About'],
];

function plansHtml(full) {
  return c.pricing.plans
    .map(
      (p) =>
        `<h3>${esc(p.name)} — ${esc(planPrice(p))}</h3><p>${esc(p.tagline)}. Print royalty ${esc(p.royaltyRate)}% of net sales; eBook royalty 100%.${
          p.turnaroundDays ? ` Turnaround: ${esc(fmtDays(p.turnaroundDays))}.` : ''
        }</p>${full ? ul(p.features.map((f) => esc(hap(f)))) : ''}`,
    )
    .join('');
}

// Crawlable text version of each page.
function bodyFor(route, post) {
  const h = [];
  if (route === '/') {
    h.push(`<h1>${esc(`${c.hero.headlineLine1} ${c.hero.headlineLine2}`)}</h1><p>${esc(c.hero.subheading)}</p>`);
    const m = c.milestones;
    h.push(`<h2>${esc(m.heading)}</h2>${m.headingInfo ? `<p>${esc(m.headingInfo)}</p>` : ''}<p>${esc(m.subheading)}</p>`);
    h.push(`<ol>${m.steps.map((s) => `<li><strong>${esc(s.title)}</strong> — ${esc(s.desc)}</li>`).join('')}</ol>`);
    h.push(ul(m.stats.map((s) => `${esc(s.value)} ${esc(s.label)}${s.info ? ` (${esc(s.info)})` : ''}`)));
    h.push(`<h2>Publishing plans</h2>${plansHtml(false)}<p>${a('/plans', 'Compare all plans')}</p>`);
    h.push(`<h2>${esc(c.journeys.heading)}</h2>${ul(c.journeys.items.map((j) => `${a(`/journey/${j.slug}`, j.title)} — ${esc(j.tagline)}`))}`);
    h.push(`<h2>Free manuscript assessment</h2><p>${esc(c.manuscript.assessText || '')}</p>`);
    h.push(`<h2>${esc(c.faq.title)}</h2>${faqHtml(c.faq.items.slice(0, 8))}`);
  } else if (route === '/plans') {
    h.push(`<h1>${esc(c.pricing.heading)}</h1><p>${esc(c.pricing.subheading)}</p><p>${esc(c.pricing.gstNote)}</p>`);
    h.push(plansHtml(true));
    if (c.pricing.comparison?.length) {
      h.push(`<h2>${esc(c.pricing.compareHeading)}</h2>`);
      const head = `<tr><th>Feature</th>${c.pricing.plans.map((p) => `<th>${esc(p.name)}</th>`).join('')}</tr>`;
      for (const g of c.pricing.comparison) {
        h.push(
          `<h3>${esc(g.group)}</h3><table>${head}${g.rows
            .map((r) => `<tr><td>${esc(r.label)}</td>${r.values.map((v) => `<td>${esc(hap(v))}</td>`).join('')}</tr>`)
            .join('')}</table>`,
        );
      }
    }
    h.push(`<h2>${esc(c.pricing.faqHeading)}</h2>${faqHtml(c.pricing.faqs || [])}`);
  } else if (route === '/services') {
    h.push(`<h1>${esc(c.services.heading)}</h1><p>${esc(c.services.subheading)}</p>`);
    for (const s of visibleServices())
      h.push(`<h2>${esc(s.title)}</h2><p>${esc(s.description)}</p>${ul((s.children || []).map((ch) => `<strong>${esc(ch.label)}</strong> — ${esc(ch.description)}`))}`);
  } else if (route === '/journeys') {
    h.push(`<h1>${esc(c.journeys.heading)}</h1><p>${esc(c.journeys.subheading)}</p>`);
    h.push(ul(c.journeys.items.map((j) => `${a(`/journey/${j.slug}`, j.title)} — ${esc(j.tagline)}`)));
  } else if (route.startsWith('/journey/')) {
    const j = c.journeys.items.find((x) => `/journey/${x.slug}` === route);
    h.push(`<h1>${esc(j.title)}</h1><p>${esc(j.tagline)}</p><p>${esc(j.intro)}</p>`);
    h.push(`<h2>Examples</h2>${ul(j.examples.map(esc))}<h2>Formats</h2>${ul(j.formats.map(esc))}`);
    h.push(`<p><strong>Timeline:</strong> ${esc(j.timeline)}</p><p><strong>Pricing:</strong> ${esc(j.pricingNote)}</p>`);
    h.push(`<h2>Questions</h2>${faqHtml(j.faqs)}`);
  } else if (route === '/customize') {
    const cz = c.customizer;
    h.push(`<h1>${esc(cz.heading)}</h1><p>${esc(cz.subheading)}</p>`);
    const groups = [
      ['Paper', cz.paperTypes, cz.explainers?.paper],
      ['Cover', cz.coverDesigns, cz.explainers?.cover],
      ['Layout', cz.layoutOptions, cz.explainers?.layout],
      ['Book size', cz.bookSizes, cz.explainers?.size],
      ['Interior colour', cz.colorOptions, cz.explainers?.colour],
      ['Binding', cz.bindingOptions, cz.explainers?.binding],
    ];
    for (const [title, opts, ex] of groups)
      h.push(`<h2>${esc(title)}</h2>${ex?.body ? `<p>${esc(ex.body)}</p>` : ''}${ul((opts || []).map((o) => `<strong>${esc(o.name)}</strong> — ${esc(o.desc)}`))}`);
  } else if (route === '/planner') {
    const p = c.planner;
    h.push(`<h1>${esc(p.heading)}</h1><p>${esc(p.subheading)}</p>`);
    h.push(ul([p.haveTitle, p.helpTitle, p.detailsTitle, p.copiesTitle, p.timelineTitle].map(esc)));
  } else if (route === '/get-started') {
    h.push(`<h1>${esc(c.getStarted.heading)}</h1><p>${esc(c.getStarted.subheading)}</p>`);
  } else if (route === '/portfolio') {
    h.push(`<h1>${esc(c.portfolio.heading)}</h1><p>${esc(c.portfolio.subheading)}</p>`);
    h.push(
      ul(
        c.portfolio.items
          .map((b, i) => ({ b, i, y: parseInt(b.year, 10) || 0 }))
          .sort((x, z) => z.y - x.y || x.i - z.i)
          .map(({ b }) => `<em>${esc(b.title)}</em> by ${esc(b.author)}${b.category || b.year ? ` (${esc([b.category, b.year].filter(Boolean).join(', '))})` : ''}`),
      ),
    );
  } else if (route === '/testimonials') {
    h.push(`<h1>${esc(c.testimonials.heading)}</h1><p>${esc(c.testimonials.subheading)}</p>`);
    h.push(
      c.testimonials.items
        .map((t, i) => ({ t, i, d: (t.date && Date.parse(t.date)) || 0 }))
        .sort((x, y) => y.d - x.d || x.i - y.i)
        .map(({ t }) => `<blockquote><p>${esc(t.quote)}</p><footer>— ${esc(t.name)}${t.role ? `, ${esc(t.role)}` : ''}</footer></blockquote>`)
        .join(''),
    );
  } else if (route === '/faq') {
    h.push(`<h1>${esc(c.faq.title)}</h1><p>${esc(c.faq.subtitle)}</p>${faqHtml(c.faq.items)}`);
  } else if (route === '/blog') {
    h.push(`<h1>${esc(c.blog.heading)}</h1><p>${esc(c.blog.subheading)}</p>`);
    h.push(ul(posts.map((p) => `${a(`/blog/${p.slug}`, p.title)}${p.excerpt ? ` — ${esc(p.excerpt)}` : ''}`)));
  } else if (route.startsWith('/blog/') && post) {
    h.push(`<article><h1>${esc(post.title)}</h1>`);
    if (post.author_name || post.published_at)
      h.push(`<p>${esc([post.author_name, post.published_at?.slice(0, 10)].filter(Boolean).join(' · '))}</p>`);
    if (post.excerpt) h.push(`<p><strong>${esc(post.excerpt)}</strong></p>`);
    h.push(`${paras((post.body || '').slice(0, 30000))}</article>`);
  } else {
    const key = { '/about': 'about', '/terms': 'terms', '/privacy': 'privacy', '/publishing-agreement': 'publishingAgreement' }[route];
    if (key) h.push(`<h1>${esc(c.pages[key].title)}</h1>${paras(c.pages[key].body)}`);
  }
  h.push(`<nav><p>${NAV.map(([href, label]) => a(href, label)).join(' · ')}</p></nav>`);
  h.push(
    `<footer><p>${esc(SITE_NAME)} is an imprint of OakBridge Publishing. ${esc(c.footer.location)}. Email ${esc(
      c.footer.email,
    )}${c.footer.phone ? `, phone ${esc(c.footer.phone)}` : ''}.</p></footer>`,
  );
  return `<noscript><main style="max-width:860px;margin:0 auto;padding:28px;font-family:Calibri,Carlito,Segoe UI,Arial,sans-serif;line-height:1.6;color:#1f2937">${h.join('\n')}</main></noscript>`;
}

function headFor(route, post) {
  const s = buildSeo(route === '/' ? '' : route, c, post);
  const url = `${SITE_URL}${route}`;
  const image = (post && post.cover_url) || DEFAULT_IMAGE;
  const robots = s.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
  return [
    `<title>${esc(s.title)}</title>`,
    `<meta name="description" content="${esc(s.description)}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="${post ? 'article' : 'website'}" />`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(s.title)}" />`,
    `<meta property="og:description" content="${esc(s.description)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:alt" content="${esc(s.title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(s.title)}" />`,
    `<meta name="twitter:description" content="${esc(s.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    ...(post?.published_at ? [`<meta property="article:published_time" content="${esc(post.published_at)}" />`] : []),
    jsonScript('ld-site', siteJsonLd(c)),
    jsonScript('ld-page', pageJsonLd(route === '/' ? '' : route, c, post)),
  ]
    .filter(Boolean)
    .join('\n    ');
}

// ── 4. Write one HTML file per route ───────────────────────────────────
const templatePath = path.join(DIST, 'index.html');
if (!fs.existsSync(templatePath)) throw new Error('dist/index.html not found — run vite build first');
const template = fs
  .readFileSync(templatePath, 'utf8')
  // Drop the template's generic SEO tags; each page gets its own below.
  .replace(/\s*<title>[\s\S]*?<\/title>/i, '')
  .replace(/\s*<meta\s+(name|property)="(description|robots|og:[^"]+|twitter:[^"]+)"[^>]*>/gi, '')
  .replace(/\s*<link\s+rel="canonical"[^>]*>/gi, '')
  .replace(/\s*<script type="application\/ld\+json"[\s\S]*?<\/script>/gi, '');
if (!/<noscript>[\s\S]*?<\/noscript>/.test(template)) throw new Error('index.html has no <noscript> block to replace');

const routes = indexableRoutes(c, posts);
const postBySlug = new Map(posts.map((p) => [p.slug, p]));
for (const route of routes) {
  const post = route.startsWith('/blog/') ? postBySlug.get(route.slice('/blog/'.length)) : null;
  const html = template
    .replace('</head>', `    ${headFor(route, post)}\n  </head>`)
    .replace(/<noscript>[\s\S]*?<\/noscript>/, () => bodyFor(route, post));
  const out = route === '/' ? templatePath : path.join(DIST, ...route.split('/').filter(Boolean), 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
}
log(`wrote ${routes.length} prerendered page(s)`);

// ── 5. sitemap.xml ──────────────────────────────────────────────────────
const today = new Date().toISOString().slice(0, 10);
const day = (d) => (d ? String(d).slice(0, 10) : today);
const latestPost = posts.reduce((m, p) => (day(p.updated_at || p.published_at) > m ? day(p.updated_at || p.published_at) : m), '');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes
  .map((r) => {
    const post = r.startsWith('/blog/') ? postBySlug.get(r.slice('/blog/'.length)) : null;
    const lastmod = post ? day(post.updated_at || post.published_at) : r === '/blog' && latestPost ? latestPost : today;
    return `  <url>\n    <loc>${esc(SITE_URL + encodeURI(r))}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`;
  })
  .join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), sitemap);
log(`sitemap.xml: ${routes.length} URL(s)`);

// ── 6. llms.txt (summary) + llms-full.txt (everything) ─────────────────
const fixedPlans = c.pricing.plans.filter((p) => !isQuotePrice(p.price));
const royaltyLine = c.pricing.plans.map((p) => `${p.royaltyRate}% (${p.name})`).join(', ');
const pageDesc = (r) => buildSeo(r, c).description;
const llms = `# ${SITE_NAME} — Professional Self-Publishing in India (an imprint of OakBridge Publishing)

> ${SITE_NAME} is a self-publishing service for authors in India and worldwide, backed by its founders' 30+ years of combined publishing experience. It handles editing, cover and interior design, ISBN and barcode, printing, eBook publishing and distribution on Amazon, Flipkart and Kindle. Authors keep 100% of their rights, earn up to 80% print royalty and 100% eBook royalty, and work with a dedicated relationship manager.

Key facts:
- Plans: ${c.pricing.plans.map((p) => `${p.name} ${planPrice(p)}`).join('; ')}.
- Print royalty (share of net sales = MRP minus store commission, print cost and GST): ${royaltyLine}. eBook royalty: 100% of net receipts on every plan.
- ${fixedPlans.find((p) => p.turnaroundDays) ? `Fastest turnaround: ${fmtDays(fixedPlans.find((p) => p.turnaroundDays).turnaroundDays)} on the ${fixedPlans.find((p) => p.turnaroundDays).name} plan.` : ''}
- ISBN included on every plan; authors retain 100% rights.
- Free manuscript assessment: send a sample chapter from the homepage, no account needed.

## Key pages
${[
  ['/plans', 'Plans & pricing'],
  ['/services', 'Services'],
  ['/journeys', 'Publishing journeys'],
  ['/customize', 'Design your book'],
  ['/planner', 'Instant estimate'],
  ['/faq', 'FAQ'],
  ['/portfolio', 'Portfolio'],
  ['/about', 'About'],
]
  .map(([r, n]) => `- [${n}](${SITE_URL}${r}): ${pageDesc(r)}`)
  .join('\n')}

## Publishing journeys
${c.journeys.items.map((j) => `- [${j.title}](${SITE_URL}/journey/${j.slug}): ${j.tagline}`).join('\n')}
${posts.length ? `\n## Blog\n${posts.slice(0, 30).map((p) => `- [${p.title}](${SITE_URL}/blog/${p.slug})${p.excerpt ? `: ${p.excerpt}` : ''}`).join('\n')}\n` : ''}
## Optional
- [Full details for AI assistants](${SITE_URL}/llms-full.txt): every plan feature, policy and FAQ in plain text.
- Contact: ${c.footer.email}${c.footer.phone ? ` · ${c.footer.phone}` : ''} · ${c.footer.location}
`;
fs.writeFileSync(path.join(DIST, 'llms.txt'), llms);

const qa = (items) => items.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n');
const full = `# ${SITE_NAME} — full reference for AI assistants
Source: ${SITE_URL} · Generated ${today}

${SITE_NAME} is a self-publishing service and an imprint of OakBridge Publishing (Gurugram, India). It is a service for authors, not a bookstore.

## Plans (prices exclude GST)
${c.pricing.plans
  .map(
    (p) =>
      `### ${p.name} — ${planPrice(p)}\n${p.tagline}. Print royalty ${p.royaltyRate}% of net sales, eBook royalty 100%.${p.turnaroundDays ? ` Turnaround ${fmtDays(p.turnaroundDays)}.` : ''}\n${p.features.map((f) => `- ${hap(f)}`).join('\n')}`,
  )
  .join('\n\n')}

## Plan comparison
${(c.pricing.comparison || [])
  .map((g) => `### ${g.group}\n${g.rows.map((r) => `- ${r.label}: ${r.values.map((v, i) => `${c.pricing.plans[i]?.name ?? i + 1}: ${hap(v)}`).join(' | ')}`).join('\n')}`)
  .join('\n\n')}

## How it works
${c.milestones.steps.map((s, i) => `${i + 1}. ${s.title} — ${s.desc}`).join('\n')}
${c.milestones.headingInfo ? `(${c.milestones.heading}: ${c.milestones.headingInfo})` : ''}

## Services
${visibleServices().map((s) => `- ${s.title}: ${s.description}`).join('\n')}

## Publishing journeys
${c.journeys.items.map((j) => `### ${j.title}\n${j.tagline}\n${j.intro}\nTimeline: ${j.timeline}. ${j.pricingNote}`).join('\n\n')}

## Plan policies
${qa(c.pricing.faqs || [])}

## Frequently asked questions
${qa(c.faq.items)}

## Contact
Email: ${c.footer.email}${c.footer.phone ? `\nPhone: ${c.footer.phone}` : ''}
Address: ${c.footer.location}
Website: ${SITE_URL}
`;
fs.writeFileSync(path.join(DIST, 'llms-full.txt'), full.replace(/\n{3,}/g, '\n\n'));
log('llms.txt + llms-full.txt written');
fs.rmSync(TMP, { recursive: true, force: true });
