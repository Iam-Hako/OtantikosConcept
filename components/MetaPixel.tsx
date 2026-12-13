'use client';

import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { CONSENT_EVENT, hasMarketingConsent, ensureMetaPixel, trackMetaEvent } from '@/lib/analytics/meta-pixel';

/**
 * Meta Pixel'i yalnızca çerez onayı verildikten sonra yükler ve
 * her sayfa geçişinde PageView gönderir. Admin panelinde çalışmaz.
 */
export default function MetaPixel() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [consented, setConsented] = useState(false);
  const isAdmin = Boolean(pathname?.startsWith('/admin'));

  useEffect(() => {
    setConsented(hasMarketingConsent());
    const onConsent = () => setConsented(hasMarketingConsent());
    window.addEventListener(CONSENT_EVENT, onConsent);
    return () => window.removeEventListener(CONSENT_EVENT, onConsent);
  }, []);

  const search = searchParams?.toString() || '';
  useEffect(() => {
    if (!consented || isAdmin) return;
    if (ensureMetaPixel()) trackMetaEvent('PageView');
  }, [consented, isAdmin, pathname, search]);

  return null;
}
