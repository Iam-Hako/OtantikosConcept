'use client';

import type { Product, ProductVariant } from '@/lib/types/ecommerce';
import {
  CONSENT_COOKIE,
  CONSENT_STORAGE_KEY,
  META_CURRENCY,
  META_PIXEL_ID,
  type MetaStandardEvent,
} from './config';

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
    _fbq?: unknown;
  }
}

export type MetaCustomData = {
  value?: number;
  currency?: string;
  content_ids?: string[];
  content_name?: string;
  content_type?: 'product' | 'product_group';
  content_category?: string;
  contents?: Array<{ id: string; quantity: number; item_price?: number }>;
  num_items?: number;
  search_string?: string;
  order_id?: string;
};

export function hasMarketingConsent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(CONSENT_STORAGE_KEY) === 'accepted') return true;
  } catch {
    // localStorage erişilemiyor olabilir (gizli mod / bölümlenmiş depolama)
  }
  // Onay sunucu çerezine de yansıtılır; localStorage okunamazsa çereze bak.
  try {
    return document.cookie.split('; ').some((c) => c === `${CONSENT_COOKIE}=accepted`);
  } catch {
    return false;
  }
}

/** localStorage'daki onayı sunucunun okuyabileceği çereze yansıtır (1 yıl). */
export function syncConsentCookie(): void {
  if (typeof document === 'undefined') return;
  if (!hasMarketingConsent()) return;
  if (document.cookie.split('; ').some((c) => c === `${CONSENT_COOKIE}=accepted`)) return;
  document.cookie = `${CONSENT_COOKIE}=accepted; path=/; max-age=31536000; SameSite=Lax; Secure`;
}

/**
 * Meta'nın resmi base code'unun eşdeğeri (kuyruklu stub + async script).
 * Birden çok kez çağrılması güvenlidir.
 */
export function ensureMetaPixelLoaded(): boolean {
  if (typeof window === 'undefined' || !META_PIXEL_ID) return false;
  if (window.fbq) return true;
  const n: any = function (...args: unknown[]) {
    if (n.callMethod) n.callMethod(...args);
    else n.queue.push(args);
  };
  n.push = n;
  n.loaded = true;
  n.version = '2.0';
  n.queue = [];
  window.fbq = n;
  if (!window._fbq) window._fbq = n;

  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);

  n('init', META_PIXEL_ID);
  return true;
}

export function newMetaEventId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Meta standart olayı gönderir.
 *  - Pixel ID yoksa veya çerez onayı yoksa hiçbir şey yapmaz.
 *  - Aynı event_id ile /api/meta/events üzerinden Conversions API'ye yansıtılır
 *    (Meta iki kaydı event_id ile tekilleştirir).
 */
export function trackMetaEvent(
  name: MetaStandardEvent,
  data: MetaCustomData = {},
  opts: { eventId?: string; mirrorToServer?: boolean } = {}
): void {
  if (typeof window === 'undefined' || !META_PIXEL_ID || !hasMarketingConsent()) return;

  const eventId = opts.eventId || newMetaEventId(name.toLowerCase());
  const payload: MetaCustomData = name === 'PageView' ? data : { currency: META_CURRENCY, ...data };

  try {
    ensureMetaPixelLoaded();
    window.fbq?.('track', name, payload, { eventID: eventId });
  } catch {
    // Pixel hatası alışverişi asla bozmamalı
  }

  const shouldMirror = opts.mirrorToServer !== false && name !== 'PageView' && name !== 'Purchase';
  if (!shouldMirror) return;
  syncConsentCookie();

  try {
    const body = JSON.stringify({
      event_name: name,
      event_id: eventId,
      event_source_url: window.location.href,
      custom_data: payload,
    });
    const blob = new Blob([body], { type: 'application/json' });
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && navigator.sendBeacon('/api/meta/events', blob)) {
      return;
    }
    fetch('/api/meta/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export function productUnitPrice(product: Product, variant?: ProductVariant | null): number {
  const override = variant?.price_override;
  const price = override !== undefined && override !== null ? Number(override) : Number(product.price);
  return Number.isFinite(price) ? Number(price.toFixed(2)) : 0;
}

/** Ürün -> Meta custom_data (content_ids katalog feed'indeki id ile aynıdır). */
export function productToMetaData(product: Product, variant?: ProductVariant | null, quantity = 1): MetaCustomData {
  const unit = productUnitPrice(product, variant);
  return {
    content_ids: [product.id],
    content_name: variant ? `${product.name} (${variant.value})` : product.name,
    content_type: 'product',
    content_category: product.category?.name || undefined,
    contents: [{ id: product.id, quantity, item_price: unit }],
    value: Number((unit * quantity).toFixed(2)),
    num_items: quantity,
  };
}
