/* Build-time SEO prerender — runs after `vite build`.
   The store is a client-rendered SPA, so before this every URL served the
   same index.html: product pages showed Google and link previews the
   homepage title, description and image, with no canonical and no content.
   This writes one HTML file per indexable route with its own <head> (title,
   description, canonical, Open Graph/Twitter, JSON-LD) and a plain-HTML
   snapshot of the page inside #root that React replaces on load. Netlify
   serves dist/shop.html for /shop before the SPA fallback (app.html).
   The catalog comes from the live database (public anon read), falling back
   to src/data/products.json so the build never fails on a network hiccup. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { metaFor, indexablePaths, productLd, abs, SITE_URL, BRAND, COLLECTIONS, NOINDEX } from '../src/lib/seo.js';
import { normalizeMediaUrl } from '../src/lib/media.js';
import { DEFAULT_HOMEPAGE } from '../src/lib/homeContent.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, ''));

function env(key) {
  if (process.env[key]) return process.env[key];
  try { // local builds: vite reads .env itself, node doesn't
    const line = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/).find((l) => l.startsWith(key + '='));
    return line ? line.slice(key.length + 1).trim() : '';
  } catch { return ''; }
}

async function rest(table, query) {
  const url = env('VITE_SUPABASE_URL'); const key = env('VITE_SUPABASE_ANON_KEY');
  if (!url || !key) throw new Error('no Supabase env');
  const res = await fetch(`${url}/rest/v1/${table}?${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`${table} ${res.status}`);
  return res.json();
}

async function loadCatalog() {
  try {
    const [rows, vars, camps] = await Promise.all([
      rest('products', 'select=*&order=created_at'),
      rest('product_variants', 'select=product_handle,option1,option2,inventory_qty'),
      rest('preorder_campaigns', 'select=id,status,opens_at,closes_at'),
    ]);
    const products = rows.filter((r) => (r.status || 'active') === 'active').map((r) => ({
      ...r.data, handle: r.handle, title: r.title, price: Number(r.price), category: r.category,
      collection: r.collection, status: r.status, campaignId: r.campaign_id || null,
      images: (r.images?.length ? r.images : r.data?.images || []).map(normalizeMediaUrl),
      stock: vars.filter((v) => v.product_handle === r.handle).reduce((s, v) => s + Math.max(0, v.inventory_qty || 0), 0),
    }));
    console.log(`prerender-seo: ${products.length} live products from the database`);
    return { products, campaigns: Object.fromEntries(camps.map((c) => [c.id, c])) };
  } catch (e) {
    console.warn(`prerender-seo: database unavailable (${e.message}) — using src/data/products.json`);
    const seed = readJson('src/data/products.json').filter((p) => (p.status || 'active') === 'active');
    return {
      products: seed.map((p) => ({ ...p, images: (p.images || []).map(normalizeMediaUrl), stock: (p.variants || []).reduce((s, v) => s + Math.max(0, v[2] || 0), 0) })),
      campaigns: null,
    };
  }
}

/* same rule as the storefront (preorder.js): live = inside the window */
function availability(p, campaigns) {
  if (!p.stock) return 'OutOfStock';
  if (!p.campaignId) return 'InStock';
  const c = campaigns?.[p.campaignId];
  if (!c) return campaigns ? 'OutOfStock' : 'PreOrder';
  if (c.status === 'released') return 'InStock';
  const now = Date.now();
  const live = c.status === 'live' && !(c.opens_at && now < Date.parse(c.opens_at)) && !(c.closes_at && now >= Date.parse(c.closes_at));
  if (live) return 'PreOrder';
  return c.status === 'coming_soon' ? 'PreOrder' : 'OutOfStock';
}

const reviews = readJson('src/data/imported-reviews.json');
function rating(handle) {
  const list = reviews.filter((r) => r.product_handle === handle);
  return list.length ? { value: (list.reduce((s, r) => s + r.stars, 0) / list.length).toFixed(1), count: list.length } : null;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => `$${Number(n).toFixed(2)}`;

// ownership tags for Google Search Console / Bing Webmaster Tools — set the
// codes as Netlify env vars; nothing is printed when they're unset
const VERIFY = [
  ['google-site-verification', env('GOOGLE_SITE_VERIFICATION')],
  ['msvalidate.01', env('BING_SITE_VERIFICATION')],
].filter(([, v]) => v);

function headTags(m, extraLd) {
  const url = abs(m.path); const image = abs(m.image);
  const graph = { '@context': 'https://schema.org', '@graph': m.ld || [] };
  return [
    ...VERIFY.map(([n, v]) => `<meta name="${n}" content="${esc(v)}" />`),
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`,
    `<meta name="robots" content="${m.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:site_name" content="${BRAND}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:type" content="${m.type === 'product' ? 'product' : 'website'}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    `<script type="application/ld+json" id="seo-ld">${JSON.stringify(graph).replace(/</g, '\\u003c')}</script>`,
    extraLd ? `<script type="application/ld+json" id="seo-product-ld">${JSON.stringify(extraLd).replace(/</g, '\\u003c')}</script>` : '',
  ].filter(Boolean).join('\n  ');
}

const NAV = `<nav aria-label="Store"><a href="/">Home</a> · <a href="/shop">Shop all</a> · ${Object.entries(COLLECTIONS).map(([s, c]) => `<a href="/collection/${s}">${c.name}</a>`).join(' · ')} · <a href="/drop">The drop</a> · <a href="/size-guide">Size guide</a> · <a href="/contact">Support</a></nav>`;
const list = (items) => `<ul>${items.map((p) => `<li><a href="/product/${esc(p.handle)}">${esc(p.title)}</a> — ${money(p.price)}</li>`).join('')}</ul>`;

/* plain, crawlable snapshot of the page — React replaces it on load */
function body(m, route, products) {
  let main;
  const pm = route.match(/^\/product\/(.+)$/);
  const cm = route.match(/^\/collection\/(.+)$/);
  if (pm) {
    const p = products.find((x) => x.handle === pm[1]);
    const paras = Array.isArray(p.desc) ? p.desc : [p.desc].filter(Boolean);
    main = `<p><a href="/">Home</a> / <a href="/shop">Shop</a> / ${esc(p.title)}</p>
<h1>${esc(p.title)}</h1>${p.sub ? `<p>${esc(p.sub)}</p>` : ''}
<p>${money(p.price)}</p>
${p.images?.[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.title)}" width="640" height="800" />` : ''}
${paras.map((d) => `<p>${esc(d)}</p>`).join('\n')}
${Array.isArray(p.includes) && p.includes.length ? `<ul>${p.includes.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
<h2>More from ${BRAND}</h2>${list(products.filter((x) => x.handle !== p.handle).slice(0, 6))}`;
  } else if (cm) {
    const items = products.filter((p) => p.category === cm[1]);
    main = `<h1>${esc(COLLECTIONS[cm[1]].name)}</h1><p>${esc(m.description)}</p>${list(items)}`;
  } else if (route === '/' || route === '/shop') {
    main = `<h1>${route === '/' ? `${BRAND} — Limited-Run Streetwear` : 'Shop All'}</h1><p>${esc(m.description)}</p>${list(products)}`;
  } else {
    main = `<h1>${esc(m.title.split(' | ')[0])}</h1><p>${esc(m.description)}</p>`;
  }
  return `<div class="seo-shell">${NAV}<main>${main}</main></div>`;
}

// re-runs start from the untouched template (vite build empties dist, so a
// leftover app.html is always this build's)
const APP = path.join(DIST, 'app.html');
const template = fs.readFileSync(fs.existsSync(APP) ? APP : path.join(DIST, 'index.html'), 'utf8');
// the SPA fallback keeps the untouched template (homepage tags, empty root)
if (!fs.existsSync(APP)) fs.writeFileSync(APP, template);
const stripped = template
  .replace(/<title>[\s\S]*?<\/title>\s*/, '')
  .replace(/<meta name="description"[^>]*>\s*/, '')
  .replace(/<meta property="og:[^"]+"[^>]*>\s*/g, '')
  .replace(/<!-- absolute URL required[\s\S]*?-->\s*/, '');
if (!stripped.includes('<div id="root"></div>')) throw new Error('prerender-seo: #root not found in dist/index.html');

const { products, campaigns } = await loadCatalog();
// the homepage FAQ as the admin published it (site_settings id 1), else defaults
const faq = await rest('site_settings', 'select=data&id=eq.1')
  .then((rows) => rows?.[0]?.data?.homepage?.faqItems)
  .catch(() => null) || DEFAULT_HOMEPAGE.faqItems;
const routes = [...indexablePaths(products), ...NOINDEX];
for (const route of routes) {
  const m = metaFor(route, products, { faq });
  const p = route.startsWith('/product/') ? products.find((x) => `/product/${x.handle}` === route) : null;
  const ld = p ? productLd(p, { availability: availability(p, campaigns), rating: rating(p.handle) }) : null;
  const html = stripped
    .replace('</head>', `  ${headTags(m, ld)}\n</head>`)
    .replace('<div id="root"></div>', `<div id="root">${NOINDEX.includes(route) ? '' : body(m, route, products)}</div>`);
  const file = route === '/' ? 'index.html' : `${route.slice(1)}.html`;
  fs.mkdirSync(path.dirname(path.join(DIST, file)), { recursive: true });
  fs.writeFileSync(path.join(DIST, file), html);
}

// sitemap from the same route list, with product images
const today = new Date().toISOString().slice(0, 10);
const prio = (r) => (r === '/' ? '1.0' : r === '/shop' || r.startsWith('/product/') ? '0.9' : r.startsWith('/collection/') || r === '/drop' ? '0.8' : '0.5');
const urls = indexablePaths(products).map((r) => {
  const p = r.startsWith('/product/') ? products.find((x) => `/product/${x.handle}` === r) : null;
  const imgs = (p?.images || []).slice(0, 5).map((src) => `<image:image><image:loc>${esc(abs(src))}</image:loc></image:image>`).join('');
  return `  <url><loc>${SITE_URL}${r === '/' ? '/' : r}</loc><lastmod>${today}</lastmod><priority>${prio(r)}</priority>${imgs}</url>`;
});
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>
`);
// llms.txt — a plain summary AI assistants and AI search read to describe
// the brand accurately (and link to the right pages)
const llms = [
  `# ${BRAND}`,
  '',
  '> Dark Divine (also written DarkDivine) is a limited-run streetwear clothing brand. Official store: https://darkdivine.store. Every colorway is cut in one run, released in a drop, and never restocked.',
  '',
  'Not to be confused with the hard-rock band or the novels of the same name.',
  '',
  '## Shop',
  ...indexablePaths(products).filter((r) => r.startsWith('/product/')).map((r) => {
    const p = products.find((x) => `/product/${x.handle}` === r);
    return `- [${p.title}](${SITE_URL}${r}): ${metaFor(r, products).description} Price: ${money(p.price)}.`;
  }),
  '',
  '## Collections',
  ...Object.entries(COLLECTIONS).map(([s, c]) => `- [${c.name}](${SITE_URL}/collection/${s}): ${c.description}`),
  '',
  '## Help',
  `- [Size guide](${SITE_URL}/size-guide)`,
  `- [Shipping policy](${SITE_URL}/shipping): ships to the US and Canada; free US shipping over $100.`,
  `- [Returns & refunds](${SITE_URL}/refunds)`,
  `- [Contact](${SITE_URL}/contact): contact@darkdivine.store`,
  `- Instagram: https://instagram.com/darkdivine.official`,
  '',
].join('\n');
fs.writeFileSync(path.join(DIST, 'llms.txt'), llms);

console.log(`prerender-seo: ${routes.length} pages + sitemap (${urls.length} URLs) + llms.txt`);
