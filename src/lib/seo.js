/* Search + social metadata — ONE source for the browser (useSeo, Product
   JSON-LD) and the build-time prerender (scripts/prerender-seo.mjs), so the
   HTML Google downloads and the page it renders can never disagree.
   Plain ESM with no imports: node runs this file directly at build time. */

export const SITE_URL = 'https://darkdivine.store';
export const BRAND = 'Dark Divine';
// every way people type the name — tells Google these all mean this store
export const BRAND_ALT = ['DarkDivine', 'Dark Divine Clothing', 'Dark Divine Streetwear', 'darkdivine.store'];
const SLOGAN = 'Illuminate The Darkness Within';
const BRAND_DESC = 'Dark Divine is a limited-run streetwear clothing brand: serpent 00 mesh jerseys, nylon track pants, hoodies and matching sets, cut in small numbers and never restocked.';
const DEFAULT_IMAGE = '/media/editorial/pendant-graded-1.webp';
const LOGO = '/media/brand/web-app-manifest-512x512.png';
const INSTAGRAM = 'https://instagram.com/darkdivine.official';
const EMAIL = 'contact@darkdivine.store';
const RETURNS_DAYS = 30; // must match the refund policy (CONFIG.returnsDays)

/** Routes that must never be indexed (private / transactional). */
export const NOINDEX = ['/cart', '/thanks', '/order-status', '/unsubscribe'];

export const PAGES = {
  '/': {
    title: 'Dark Divine Clothing | Limited-Run Streetwear & Jerseys',
    description: 'Limited-run streetwear: mesh jerseys, nylon pants, hoodies and matching sets, cut in small numbers and never restocked. Free US shipping over $100.',
  },
  '/shop': {
    title: 'Shop All Streetwear | Dark Divine',
    description: 'Shop every Dark Divine piece: City of Sins jerseys, nylon track pants, hoodies, tees and bundle sets. One run per colorway, never reprinted.',
  },
  '/drop': {
    title: 'The Current Drop | Dark Divine',
    description: 'The latest Dark Divine drop — dates, the pieces in it, and how to get in. Limited-run streetwear made in one run, then never again.',
  },
  '/about': {
    title: 'Our Story — Limited-Run Streetwear Brand | Dark Divine',
    description: 'Dark Divine makes limited-run streetwear in small numbers: every colorway is cut once, released in a drop, and never restocked. The serpent, the 00, and the story behind them.',
  },
  '/contact': {
    title: 'Contact & Support | Dark Divine',
    description: 'Questions about sizing, an order, shipping or returns? Contact Dark Divine support — real humans, replies within 24 hours.',
  },
  '/shipping': {
    title: 'Shipping Policy | Dark Divine',
    description: 'Dark Divine shipping: US and Canada destinations, tracked delivery, processing times, rates and free US shipping on orders over $100.',
  },
  '/refunds': {
    title: 'Returns & Refunds | Dark Divine',
    description: `Dark Divine returns and refunds: ${RETURNS_DAYS}-day returns on unworn items, how exchanges work, and what to do if an order arrives damaged or wrong.`,
  },
  '/privacy': { title: 'Privacy Policy | Dark Divine', description: 'How Dark Divine collects, uses and protects your information when you shop, sign up for drop alerts, or contact support.' },
  '/terms': { title: 'Terms of Service | Dark Divine', description: 'The terms that apply when you browse and buy from darkdivine.store, including preorders, pricing and payments.' },
  '/size-guide': {
    title: 'Size Guide — Jerseys, Hoodies & Pants | Dark Divine',
    description: 'Dark Divine size guide with real flat-lay measurements in inches and cm for jerseys, hoodies, tees and pants, plus a size recommender by height and weight.',
  },
  '/cart': { title: 'Your Cart | Dark Divine', description: 'Your Dark Divine cart.' },
  '/thanks': { title: 'Order Confirmed | Dark Divine', description: 'Thank you for your Dark Divine order.' },
  '/order-status': { title: 'Order Status | Dark Divine', description: 'Check the status of your Dark Divine order.' },
  '/unsubscribe': { title: 'Unsubscribe | Dark Divine', description: 'Manage Dark Divine email preferences.' },
};

/** Shop filters that double as collection landing pages (/collection/:slug). */
export const COLLECTIONS = {
  bundle: {
    name: 'Bundles',
    title: 'Jersey & Pants Bundle Sets | Dark Divine',
    description: 'Matching streetwear sets — a Dark Divine mesh jersey with nylon track pants, bundled for less than the pieces bought separately. Limited run, never restocked.',
  },
  jersey: {
    name: 'Jerseys',
    title: 'Streetwear Mesh Jerseys | Dark Divine',
    description: 'Dark Divine mesh jerseys with the serpent 00 — City of Sins colorways cut in one limited run and never reprinted.',
  },
  pants: {
    name: 'Pants',
    title: 'Nylon Track Pants & Sweatpants | Dark Divine',
    description: 'Dark Divine nylon track pants and stacked sweatpants with leg prints — limited-run streetwear bottoms, never restocked.',
  },
  essentials: {
    name: 'Essentials',
    title: 'Hoodies, Tees & Sweats — Core Essentials | Dark Divine',
    description: 'Dark Divine core essentials: hoodies, t-shirts and stacked sweatpants in the serpent and script designs. Free US shipping over $100.',
  },
};

export const abs = (u) => {
  if (!u) return SITE_URL + '/';
  try { return new URL(u, SITE_URL).href; } catch { return SITE_URL + '/'; }
};

const clip = (s, n = 158) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1)).replace(/[,;:—-]$/, '') + '…';
};

const CATEGORY_WORD = { bundle: 'Jersey & Pants Set', jersey: 'Mesh Jersey', pants: 'Track Pants', essentials: 'Streetwear' };

export function productMeta(p) {
  const kind = /dark divine/i.test(p.title) ? 'Limited-Run Streetwear' : CATEGORY_WORD[p.category] || 'Streetwear';
  return {
    title: p.seoTitle || `${p.title} — ${kind} | ${BRAND}`,
    description: clip(p.seoDescription || p.short || (Array.isArray(p.desc) ? p.desc[0] : p.desc) || p.sub),
    image: p.images?.[0] || DEFAULT_IMAGE,
    path: `/product/${p.handle}`,
    type: 'product',
  };
}

/* ---------------- structured data ---------------- */

export function organizationLd() {
  return {
    '@type': ['Organization', 'Brand'], '@id': `${SITE_URL}/#org`, name: BRAND, alternateName: BRAND_ALT,
    url: SITE_URL + '/', logo: abs(LOGO), image: abs(DEFAULT_IMAGE), slogan: SLOGAN, description: BRAND_DESC,
    email: EMAIL, sameAs: [INSTAGRAM],
  };
}

export function websiteLd() {
  return { '@type': 'WebSite', '@id': `${SITE_URL}/#site`, name: BRAND, alternateName: BRAND_ALT, url: SITE_URL + '/', publisher: { '@id': `${SITE_URL}/#org` } };
}

export function breadcrumbLd(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(path) })),
  };
}

export function itemListLd(products) {
  return {
    '@type': 'ItemList',
    itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(`/product/${p.handle}`), name: p.title })),
  };
}

/** The homepage "Before You Ask" FAQ as FAQPage data — answer engines
    (ChatGPT, Perplexity, AI Overviews) quote self-contained Q&A directly.
    Answers may carry markdown links; only their text is kept. */
export function faqLd(items = []) {
  const qa = items.filter((i) => i?.question && i?.answer);
  if (!qa.length) return null;
  return {
    '@type': 'FAQPage',
    mainEntity: qa.map((i) => ({
      '@type': 'Question',
      name: i.question,
      acceptedAnswer: { '@type': 'Answer', text: String(i.answer).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') },
    })),
  };
}

/** availability: 'InStock' | 'OutOfStock' | 'PreOrder'; rating: { value, count } | null */
export function productLd(p, { availability = 'InStock', rating = null } = {}) {
  const meta = productMeta(p);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': abs(meta.path) + '#product',
    name: p.title,
    description: meta.description,
    sku: p.handle,
    category: p.collection || CATEGORY_WORD[p.category] || 'Streetwear',
    image: (p.images || []).slice(0, 6).map(abs),
    brand: { '@type': 'Brand', '@id': `${SITE_URL}/#org`, name: BRAND },
    offers: {
      '@type': 'Offer',
      url: abs(meta.path),
      price: Number(p.price).toFixed(2),
      priceCurrency: 'USD',
      itemCondition: 'https://schema.org/NewCondition',
      availability: `https://schema.org/${availability}`,
      seller: { '@type': 'Organization', name: BRAND },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'US',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: RETURNS_DAYS,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/ReturnShippingFees',
      },
    },
    ...(rating?.count > 0 && {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: rating.value, reviewCount: rating.count, bestRating: 5, worstRating: 1 },
    }),
  };
}

/** Everything a route needs in <head>. Unknown routes fall back to the
    homepage copy with noindex (the client renders the 404). */
export function metaFor(pathname, products = [], { faq = [] } = {}) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const live = products.filter((p) => (p.status || 'active') === 'active');

  const pm = path.match(/^\/product\/([^/]+)$/);
  if (pm) {
    const p = live.find((x) => x.handle === decodeURIComponent(pm[1]));
    if (!p) return { ...PAGES['/'], title: `Not Found | ${BRAND}`, path, image: DEFAULT_IMAGE, type: 'website', noindex: true, ld: [] };
    return {
      ...productMeta(p),
      ld: [breadcrumbLd([['Home', '/'], ['Shop', '/shop'], [p.title, `/product/${p.handle}`]])],
    };
  }

  const cm = path.match(/^\/collection\/([^/]+)$/);
  if (cm) {
    const c = COLLECTIONS[cm[1]];
    if (!c) return { ...PAGES['/shop'], path, image: DEFAULT_IMAGE, type: 'website', noindex: true, ld: [] };
    const items = live.filter((p) => p.category === cm[1]);
    return {
      title: c.title, description: c.description, path, image: items[0]?.images?.[0] || DEFAULT_IMAGE, type: 'website',
      ld: [breadcrumbLd([['Home', '/'], ['Shop', '/shop'], [c.name, path]]), itemListLd(items)],
    };
  }

  const page = PAGES[path];
  if (!page) return { ...PAGES['/'], title: `Not Found | ${BRAND}`, path, image: DEFAULT_IMAGE, type: 'website', noindex: true, ld: [] };
  const ld = path === '/' ? [organizationLd(), websiteLd(), faqLd(faq)].filter(Boolean)
    : path === '/shop' ? [breadcrumbLd([['Home', '/'], ['Shop', '/shop']]), itemListLd(live)]
      : [breadcrumbLd([['Home', '/'], [page.title.split(' | ')[0], path]])];
  return { ...page, path, image: DEFAULT_IMAGE, type: 'website', noindex: NOINDEX.includes(path), ld };
}

/** Every indexable URL, for the sitemap and the prerender. */
export function indexablePaths(products = []) {
  return [
    ...Object.keys(PAGES).filter((p) => !NOINDEX.includes(p)),
    ...Object.keys(COLLECTIONS).map((s) => `/collection/${s}`),
    ...products.filter((p) => (p.status || 'active') === 'active').map((p) => `/product/${p.handle}`),
  ];
}
