'use client';

/**
 * Meta (Facebook) Pixel – tarayıcı tarafı yardımcıları.
 *
 * - Pixel yalnızca NEXT_PUBLIC_META_PIXEL_ID tanımlıysa VE kullanıcı çerez
 *   bandında "Kabul Ediyorum" dediyse yüklenir (KVKK).
 * - Tüm fonksiyonlar Pixel yüklenmemişse sessizce hiçbir şey yapmaz.
 */

export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || '';
export const COOKIE_CONSENT_KEY = 'otantikos_cookie_consent';
export const CONSENT_EVENT = 'otantikos:cookie-consent';
const PENDING_PURCHASE_KEY = 'otantikos_pending_purchase';

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
    _fbq?: unknown;
  }
}

export type MetaContent = { id: string; quantity: number; item_price?: number };

export function hasMarketingConsent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(COOKIE_CONSENT_KEY) === 'accepted';
  } catch {
    return false;
  }
}

export function isPixelEnabled(): boolean {
  return Boolean(META_PIXEL_ID) && hasMarketingConsent();
}

/** Resmi Meta Pixel kurulum kodunun (fbevents.js) TypeScript karşılığı. Onay yoksa hiçbir şey yapmaz. */
export function ensureMetaPixel(): boolean {
  if (typeof window === 'undefined' || !isPixelEnabled()) return false;
  const w = window as any;
  if (typeof w.fbq === 'function') return true;
  try {
    const n: any = function (...args: any[]) {
      n.callMethod ? n.callMethod.apply(n, args) : n.queue.push(args);
    };
    w.fbq = n;
    if (!w._fbq) w._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    const t = document.createElement('script');
    t.async = true;
    t.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(t);
    w.fbq('init', META_PIXEL_ID.replace(/[^0-9]/g, ''));
    return true;
  } catch {
    return false;
  }
}

export function trackMetaEvent(
  eventName: 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase' | 'CompleteRegistration' | 'Contact',
  params?: Record<string, unknown>,
  eventId?: string
) {
  if (!ensureMetaPixel() || typeof window.fbq !== 'function') return;
  try {
    if (eventId) {
      window.fbq('track', eventName, params || {}, { eventID: eventId });
    } else {
      window.fbq('track', eventName, params || {});
    }
  } catch {
    // Pixel hatası alışverişi asla bozmamalı
  }
}

/** Meta'nın _fbp / _fbc çerezlerini okur (Conversions API eşleştirmesi için). */
export function getMetaBrowserIds(): { fbp?: string; fbc?: string } {
  if (typeof document === 'undefined') return {};
  const read = (name: string) => {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : undefined;
  };
  let fbc = read('_fbc');
  if (!fbc) {
    try {
      const fbclid = new URLSearchParams(window.location.search).get('fbclid');
      if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
    } catch {
      // ignore
    }
  }
  return { fbp: read('_fbp'), fbc };
}

/** Ödeme başlatılırken sipariş bilgisini saklar; başarı sayfasında Purchase için kullanılır. */
export function savePendingPurchase(data: { order_number: string; value: number; contents: MetaContent[] }) {
  try {
    sessionStorage.setItem(PENDING_PURCHASE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

/** Saklanan siparişi okur ve siler (aynı sipariş iki kez sayılmasın diye). */
export function consumePendingPurchase(orderNumber: string): { order_number: string; value: number; contents: MetaContent[] } | null {
  try {
    const raw = sessionStorage.getItem(PENDING_PURCHASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || String(parsed.order_number).toUpperCase() !== orderNumber.toUpperCase()) return null;
    sessionStorage.removeItem(PENDING_PURCHASE_KEY);
    return parsed;
  } catch {
    return null;
  }
}

/** Sunucu (CAPI) ile tarayıcı Pixel'inin aynı Purchase'ı tekilleştirmesi için ortak ID. */
export function purchaseEventId(orderNumber: string) {
  return `purchase_${orderNumber.toUpperCase()}`;
}
