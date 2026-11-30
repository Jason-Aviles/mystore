/* IndexNow: tells Bing (whose index also feeds ChatGPT / Copilot search),
   Yandex and other participating engines that these URLs changed, so they
   recrawl now instead of whenever. Run AFTER a deploy is live:
     npm run seo:indexnow
   Reads the LIVE sitemap, so it always submits exactly what is deployed.
   The key file public/<KEY>.txt proves we own the site. Google doesn't use
   IndexNow — for Google, the sitemap in Search Console does this job. */
const SITE = 'https://darkdivine.store';
const KEY = '69c0cfa1f4100d437e497b6fc16dcbf3';

const xml = await (await fetch(`${SITE}/sitemap.xml`)).text();
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urls.length) throw new Error('indexnow: no URLs in the live sitemap');

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: urls }),
});
// 200 = accepted, 202 = accepted (key validation pending)
console.log(`indexnow: submitted ${urls.length} URLs → HTTP ${res.status}`);
if (res.status >= 400) { console.error(await res.text()); process.exit(1); }
