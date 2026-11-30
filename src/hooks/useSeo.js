import { useEffect } from 'react';
import { metaFor, abs, BRAND } from '../lib/seo';

/* Keeps <head> in step with the route: title, description, canonical,
   Open Graph / Twitter cards, robots and the route's JSON-LD graph. The
   build-time prerender writes the same tags (same selectors), so this
   updates them in place rather than adding duplicates. */

function upsert(selector, make) {
  let el = document.head.querySelector(selector);
  if (!el) { el = make(); document.head.appendChild(el); }
  return el;
}
function setMeta(attr, key, content) {
  const el = upsert(`meta[${attr}="${key}"]`, () => {
    const m = document.createElement('meta'); m.setAttribute(attr, key); return m;
  });
  el.setAttribute('content', content);
}

export function applyMeta(m) {
  const url = abs(m.path);
  const image = abs(m.image);
  document.title = m.title;
  setMeta('name', 'description', m.description);
  setMeta('name', 'robots', m.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large');
  upsert('link[rel="canonical"]', () => { const l = document.createElement('link'); l.rel = 'canonical'; return l; }).href = url;
  setMeta('property', 'og:site_name', BRAND);
  setMeta('property', 'og:title', m.title);
  setMeta('property', 'og:description', m.description);
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:image', image);
  setMeta('property', 'og:type', m.type === 'product' ? 'product' : 'website');
  setMeta('name', 'twitter:card', 'summary_large_image');
  setMeta('name', 'twitter:title', m.title);
  setMeta('name', 'twitter:description', m.description);
  setMeta('name', 'twitter:image', image);
  const ld = upsert('script#seo-ld', () => { const s = document.createElement('script'); s.id = 'seo-ld'; s.type = 'application/ld+json'; return s; });
  ld.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': m.ld || [] });
}

export default function useSeo(pathname, products, loading, faq) {
  useEffect(() => {
    // a product URL can't be resolved until the catalog arrives — keep the
    // prerendered tags rather than flash a not-found noindex
    if (loading && /^\/(product|collection)\//.test(pathname)) return;
    applyMeta(metaFor(pathname, products, { faq }));
  }, [pathname, products, loading, faq]);
}
