import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { fetchProducts, money, variantQty } from '../lib/catalog';
import { DEFAULT_CONFIG, fetchSiteSettings, previewRequested } from '../lib/config';
import { supabase as sb, hasSupabase as sbOn } from '../lib/supabase';
import { mergeHomepage } from '../lib/homeContent';
import { initMetaPixel, metaTrack } from '../lib/meta';
import { fetchCurrentCampaign, fetchFeaturedDrop, fetchCampaignStates, readUnlock, saveUnlock, isPreorderProduct, preorderBlock, effectiveStatus, msToNextBoundary } from '../lib/preorder';
import { MOTION_STORAGE_KEY, readSavedMotionPause, resolveMotionPaused } from '../lib/motionPreference';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const ls = {
  get(k, fb) { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

export function StoreProvider({ children }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState(() => ls.get('dd_cart', []));
  const [wishlist, setWishlist] = useState(() => ls.get('dd_wish', []));
  const [recent, setRecent] = useState(() => ls.get('dd_recent', []));
  const [unlocked, setUnlocked] = useState(() => {
    let inSession = false;
    try { inSession = Boolean(sessionStorage.getItem('dd_access')); } catch { /* private mode */ }
    // a campaign unlock counts only until its preorder closes — readUnlock
    // drops expired ones, so access genuinely ends with the campaign
    return Boolean(ls.get('dd_access', 0)) || inSession || Boolean(readUnlock());
  });
  const [campaign, setCampaign] = useState(null); // current preorder campaign (live or coming soon)
  const [subscribed, setSubscribed] = useState(() => Boolean(ls.get('dd_subscribed', 0)));
  const [cartOpen, setCartOpen] = useState(false);
  const [quickView, setQuickView] = useState(null); // product handle or null
  const [toast, setToast] = useState('');
  const [settings, setSettings] = useState({});
  // preview: 'off' | 'draft' (signed-in admin sees the unpublished draft) | 'signin' (asked, not signed in)
  const [preview, setPreview] = useState('off');
  const [settingsReady, setSettingsReady] = useState(false); // real admin settings applied
  const [featuredDrop, setFeaturedDrop] = useState(null);
  const [campaignStates, setCampaignStates] = useState(null); // id → {status, opens_at, closes_at}
  const [clock, setClock] = useState(() => Date.now()); // bumped when a countdown expires
  const [userMotionPaused, setUserMotionPaused] = useState(readSavedMotionPause);
  const [systemReducedMotion, setSystemReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const motionPaused = resolveMotionPaused(userMotionPaused, systemReducedMotion);

  // admin-saved overrides merge over the shipped defaults; a FEATURED drop
  // then feeds every existing drop surface (gate, homepage timer, Drop page,
  // announcement bar) through the same keys they already read
  const CONFIG = useMemo(() => {
    const base = { ...DEFAULT_CONFIG, ...settings, homepage: mergeHomepage(settings.homepage) };
    const d = featuredDrop;
    if (!d) return base;
    const L = d.landing || {};
    const cd = L.countdown || {};
    const countdownAt = cd.enabled ? cd.at || '' : '';
    const expired = Boolean(countdownAt) && clock >= Date.parse(countdownAt);
    const out = {
      ...base,
      dropName: L.heading || d.name || base.dropName,
      dropDescription: L.description || '',
      dropImage: L.heroImage || d.hero_image_url || base.dropImage,
      dropImage2: L.heroImage2 || '',
      dropButtonText: L.buttonText || '',
      dropButtonHref: L.buttonHref || '',
      dropDate: countdownAt,
      countdownHidden: !cd.enabled,
      countdownLabel: cd.label || '',
      countdownExpiredText: cd.expiredText || '',
      countdownTz: cd.tz || '',
      featuredDropId: d.id,
      featuredDropStatus: d.status,
      ...(L.announcement ? { anncText: L.announcement } : {}),
    };
    // the saved announcement was written while the preorder was open — once
    // the drop is CLOSED (status, or live past closes_at) the bar says so.
    // Not on countdown expiry alone: that countdown may be the one to OPEN.
    const fresh = { ...d, ...(campaignStates?.[d.id] || {}) };
    if (effectiveStatus(fresh) === 'closed') {
      out.anncText = `${L.heading || d.name} · ${cd.expiredText || 'Preorder closed'}`;
    }
    // countdown hit zero with "unlock the store" on: the gate and the
    // preorder-only lock step aside for everyone, automatically
    if (expired && cd.unlockOnExpiry) {
      out.gateEnabled = false;
      out.preorderOnlyLock = false;
      out.storeUnlockedByCountdown = true;
    }
    return out;
  }, [settings, featuredDrop, clock, campaignStates]);

  // re-evaluate the instant the featured countdown reaches zero
  useEffect(() => {
    const at = Date.parse(featuredDrop?.landing?.countdown?.at || '');
    if (Number.isNaN(at) || at <= Date.now()) return undefined;
    const wait = Math.min(at - Date.now() + 250, 2147483000);
    const t = setTimeout(() => setClock(Date.now()), wait);
    return () => clearTimeout(t);
  }, [featuredDrop, clock]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const wantPreview = previewRequested();
      let isAdmin = false;
      if (wantPreview && sbOn) {
        const { data } = await sb.auth.getSession();
        isAdmin = Boolean(data?.session);
      }
      const s = await fetchSiteSettings({ draft: wantPreview && isAdmin }).catch(() => null);
      if (!alive) return;
      if (s) setSettings(s);
      setSettingsReady(true);
      if (s?.featuredDropId) {
        const d = await fetchFeaturedDrop(s.featuredDropId, { draft: wantPreview && isAdmin }).catch(() => null);
        if (alive) setFeaturedDrop(d);
      }
      setPreview(wantPreview ? (isAdmin ? 'draft' : 'signin') : 'off');
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReducedMotion(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('motion-paused', motionPaused);
    if (motionPaused) document.querySelectorAll('video').forEach((video) => video.pause());
    return () => document.documentElement.classList.remove('motion-paused');
  }, [motionPaused]);
  /* drop states: refreshed when the tab comes back and every 5 minutes, so
     an admin opening/closing a drop reaches shoppers mid-visit */
  useEffect(() => {
    const load = () => fetchCampaignStates().then((st) => { if (st) setCampaignStates(st); }).catch(() => {});
    load();
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    const t = setInterval(load, 5 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t); };
  }, []);
  // re-evaluate the instant any drop's window opens or closes
  useEffect(() => {
    const ms = msToNextBoundary([...Object.values(campaignStates || {}), featuredDrop].filter(Boolean));
    if (ms == null) return undefined;
    const t = setTimeout(() => setClock(Date.now()), Math.min(ms + 250, 2147483000));
    return () => clearTimeout(t);
  }, [campaignStates, featuredDrop, clock]);
  useEffect(() => {
    if (featuredDrop && ['coming_soon', 'live'].includes(featuredDrop.status)) { setCampaign(featuredDrop); return; }
    fetchCurrentCampaign().then(setCampaign).catch(() => {});
  }, [featuredDrop]);
  /* remember OFF: purge any permanent unlock left over from when remember
     was on — the gate must greet this browser again on its next visit
     (the current session stays unlocked so nobody gets locked mid-browse) */
  useEffect(() => {
    if (CONFIG.gateRemember !== true && ls.get('dd_access', 0)) {
      ls.set('dd_access', 0);
      try { sessionStorage.setItem('dd_access', '1'); } catch { /* private mode */ }
    }
  }, [CONFIG.gateRemember]);
  useEffect(() => { if (CONFIG.metaPixelId) initMetaPixel(CONFIG.metaPixelId); }, [CONFIG.metaPixelId]);
  // admin preview also loads DRAFT products, so a drop's unreleased pieces
  // can be checked on the real pages before they go live
  const previewDrafts = preview === 'draft';
  useEffect(() => { fetchProducts({ includeDrafts: previewDrafts }).then((p) => { setProducts(p); setLoading(false); }); }, [previewDrafts]);
  const reloadProducts = useCallback(() => fetchProducts({ includeDrafts: previewDrafts }).then(setProducts), [previewDrafts]);

  useEffect(() => { ls.set('dd_cart', cart); ls.set('dd_cart_touched', Date.now()); }, [cart]);
  useEffect(() => { ls.set('dd_wish', wishlist); }, [wishlist]);
  useEffect(() => { ls.set('dd_recent', recent); }, [recent]);

  const byHandle = useCallback((h) => products.find((p) => p.handle === h), [products]);

  /* Inventory-capped: the cart can never hold more units than the real
     variant stock. Returns what actually happened so the caller can be
     honest in the toast — never a silent lie, never a fake success. */
  const addToCart = useCallback((handle, o1, o2 = '', qty = 1) => {
    const prod = products.find((p) => p.handle === handle);
    const available = prod ? variantQty(prod, o1, o2) : 0;
    const key = [handle, o1, o2].join('|');
    const inCart = cart.find((l) => l.key === key)?.qty || 0;
    const blocked = preorderBlock(prod, campaignStates);
    if (blocked) return { ok: false, reason: blocked === 'soon' ? 'preorder_soon' : 'preorder_closed', available: 0 };
    if (available <= 0) return { ok: false, reason: 'soldout', available: 0 };
    if (inCart >= available) return { ok: false, reason: 'maxed', available, inCart };
    const add = Math.min(qty, available - inCart);
    setCart((c) => {
      // re-clamp against the updater's OWN state: two adds in the same
      // React batch each compute from the stale render, and without this
      // a double-click on the last unit puts 2 in the cart
      const line = c.find((l) => l.key === key);
      return line
        ? c.map((l) => (l.key === key ? { ...l, qty: Math.min(l.qty + add, available) } : l))
        : [...c, { key, handle, o1, o2, qty: Math.min(add, available) }];
    });
    metaTrack('AddToCart', prod && { content_ids: [handle], content_name: prod.title, value: prod.price, currency: 'USD' });
    return { ok: true, added: add, capped: add < qty, available };
  }, [products, cart, campaignStates]);
  const setQty = useCallback((key, qty) => {
    if (qty <= 0) {
      setCart((c) => c.filter((l) => l.key !== key));
      return { ok: true, qty: 0 };
    }
    const line = cart.find((l) => l.key === key);
    const prod = line && products.find((p) => p.handle === line.handle);
    // unknown product (catalog still loading): allow the edit rather than block
    const available = prod ? variantQty(prod, line.o1, line.o2) : Infinity;
    if (available <= 0) return { ok: false, reason: 'soldout', qty: line?.qty ?? 0, available: 0 };
    const next = Math.min(qty, available);
    setCart((c) => c.map((l) => (l.key === key ? { ...l, qty: next } : l)));
    return { ok: next === qty, qty: next, available };
  }, [products, cart]);
  const removeLine = useCallback((key) => setCart((c) => c.filter((l) => l.key !== key)), []);
  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  const cartTotal = cart.reduce((s, l) => { const p = byHandle(l.handle); return s + (p ? p.price * l.qty : 0); }, 0);

  const toggleWish = useCallback((handle) => {
    let added = false;
    setWishlist((w) => {
      added = !w.includes(handle);
      return added ? [...w, handle] : w.filter((h) => h !== handle);
    });
    return added;
  }, []);

  const markViewed = useCallback((handle) => {
    setRecent((r) => [handle, ...r.filter((h) => h !== handle)].slice(0, 8));
  }, []);

  const unlock = useCallback((viaCampaign = null, accessCode = '') => {
    if (viaCampaign) {
      // campaign unlock: persists exactly until the preorder closes, then
      // the gate greets this browser again — access is never open-ended.
      // The code rides along so checkout can re-verify it on the server.
      saveUnlock(viaCampaign, accessCode);
      try { sessionStorage.setItem('dd_access', '1'); } catch { /* private mode */ }
    } else if (CONFIG.gateRemember === true) ls.set('dd_access', 1);
    else { try { sessionStorage.setItem('dd_access', '1'); } catch { /* private mode */ } }
    setUnlocked(true);
  }, [CONFIG.gateRemember]);
  const isPreorder = useCallback((p) => isPreorderProduct(p, campaign), [campaign]);
  // 'soon' | 'closed' | null — a preorder piece that can't be bought right now
  const preorderState = useCallback((p) => preorderBlock(p, campaignStates), [campaignStates, clock]); // clock: re-check when a drop window flips
  const markSubscribed = useCallback(() => { ls.set('dd_subscribed', 1); setSubscribed(true); }, []);

  const showToast = useCallback((msg) => {
    setToast(msg);
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(''), 2600);
  }, []);
  const toggleMotion = useCallback(() => {
    setUserMotionPaused((current) => {
      const next = !current;
      ls.set(MOTION_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({
    products, loading, reloadProducts, byHandle, money, CONFIG,
    cart, addToCart, setQty, removeLine, cartCount, cartTotal,
    wishlist, toggleWish, recent, markViewed,
    unlocked, unlock, subscribed, markSubscribed,
    campaign, isPreorder, preorderState, campaignStates,
    cartOpen, setCartOpen, quickView, setQuickView, toast, showToast,
    motionPaused, systemReducedMotion, toggleMotion, preview, featuredDrop, settingsReady,
  }), [preview, featuredDrop, settingsReady, products, loading, CONFIG, cart, wishlist, recent, unlocked, subscribed, cartOpen, quickView, toast, motionPaused, systemReducedMotion,
       byHandle, addToCart, setQty, removeLine, cartCount, cartTotal, toggleWish, markViewed,
       unlock, markSubscribed, showToast, reloadProducts, campaign, isPreorder, preorderState, campaignStates, toggleMotion]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
