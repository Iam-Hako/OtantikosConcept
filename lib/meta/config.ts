/**
 * Meta (Facebook / Instagram) reklam altyapısı - ortak ayarlar.
 *
 * Tüm Meta özellikleri ortam değişkenleri tanımlanana kadar KAPALI kalır;
 * hiçbir değişken yoksa site eskisi gibi çalışır.
 *
 *  NEXT_PUBLIC_META_PIXEL_ID   -> Tarayıcı Pixel'i + Conversions API hedef dataset'i
 *  META_CAPI_ACCESS_TOKEN      -> Sunucu tarafı Conversions API (gizli, sadece sunucu)
 *  META_TEST_EVENT_CODE        -> (opsiyonel) Events Manager "Test Events" kodu
 *  META_GRAPH_API_VERSION      -> (opsiyonel) varsayılan v21.0
 *  META_CATALOG_FEED_TOKEN     -> (opsiyonel) katalog feed'ini ?token= ile korur
 */

export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim();
export const META_CURRENCY = 'TRY';
export const SITE_URL = 'https://www.otantikosconcept.com';
export const BRAND_NAME = 'Otantikos Concept';

/** localStorage anahtarı (CookieConsent bileşeni ile ortak). */
export const CONSENT_STORAGE_KEY = 'otantikos_cookie_consent';
/** Sunucunun da okuyabilmesi için onayın yansıtıldığı çerez. */
export const CONSENT_COOKIE = 'otantikos_consent';
/** Onay verildiğinde window üzerinde yayınlanan olay. */
export const CONSENT_EVENT = 'otantikos:cookie-consent';
/** İlk temas (UTM / fbclid) bilgisinin tutulduğu çerez. */
export const ATTRIBUTION_COOKIE = 'otantikos_attr';

/** Tarayıcıdan sunucuya yansıtılmasına izin verilen standart olaylar. */
export const MIRRORABLE_EVENTS = [
  'ViewContent',
  'AddToCart',
  'InitiateCheckout',
  'AddToWishlist',
  'Search',
  'Contact',
  'Lead',
] as const;

export type MirrorableMetaEvent = (typeof MIRRORABLE_EVENTS)[number];
export type MetaStandardEvent = MirrorableMetaEvent | 'PageView' | 'Purchase';

export function isMetaPixelEnabled(): boolean {
  return META_PIXEL_ID.length > 0;
}
