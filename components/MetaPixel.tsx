'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ATTRIBUTION_COOKIE, CONSENT_EVENT, META_PIXEL_ID } from '@/lib/meta/config';
import { ensureMetaPixelLoaded, hasMarketingConsent, syncConsentCookie, trackMetaEvent } from '@/lib/meta/pixel';

const ATTR_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'] as const;

/** Reklamdan gelen ilk temas bilgisini (UTM + fbclid) 30 günlük çereze yazar. */
function captureAttribution(searchParams: URLSearchParams | null) {
  if (!searchParams) return;
  const found: Record<string, string> = {};
  ATTR_KEYS.forEach((k) => {
    const v = searchParams.get(k);
    if (v) found[k] = v.slice(0, 300);
  });
  if (Object.keys(found).length === 0) return;

  found.landing_path = window.location.pathname.slice(0, 300);
  found.ts = String(Date.now());
  const value = encodeURIComponent(JSON.stringify(found));
  document.cookie = `${ATTRIBUTION_COOKIE}=${value}; path=/; max-age=2592000; SameSite=Lax; Secure`;
}

/**
 * Meta Pixel yükleyicisi.
 * - NEXT_PUBLIC_META_PIXEL_ID tanımlı değilse hiçbir şey render/yükleme yapmaz.
 * - Çerez onayı verilmeden script yüklenmez (KVKK).
 * - Her sayfa geçişinde PageView gönderir; /admin altında çalışmaz.
 */
export default function MetaPixel() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [consented, setConsented] = useState(false);
  const lastTrackedPath = useRef<string | null>(null);

  useEffect(() => {
    if (!META_PIXEL_ID) return;
    if (hasMarketingConsent()) setConsented(true);
    const onConsent = () => setConsented(true);
    window.addEventListener(CONSENT_EVENT, onConsent);
    return () => window.removeEventListener(CONSENT_EVENT, onConsent);
  }, []);

  useEffect(() => {
    if (!META_PIXEL_ID || !consented) return;
    if (pathname?.startsWith('/admin')) return;

    syncConsentCookie();
    ensureMetaPixelLoaded();
    captureAttribution(searchParams as unknown as URLSearchParams);

    const key = `${pathname}?${searchParams?.toString() || ''}`;
    if (lastTrackedPath.current === key) return;
    lastTrackedPath.current = key;
    trackMetaEvent('PageView', {}, { mirrorToServer: false });
  }, [consented, pathname, searchParams]);

  return null;
}
