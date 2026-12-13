'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { COOKIE_CONSENT_KEY, CONSENT_EVENT } from '@/lib/analytics/meta-pixel';

export default function CookieConsent() {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const consent = localStorage.getItem(COOKIE_CONSENT_KEY);
      if (!consent) {
        setIsVisible(true);
      }
    } catch {
      // Ignore
    }
  }, []);

  const saveConsent = (value: 'accepted' | 'essential') => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(COOKIE_CONSENT_KEY, value);
      } catch {
        // Ignore
      }
      try {
        window.dispatchEvent(new Event(CONSENT_EVENT));
      } catch {
        // Ignore
      }
    }
    setIsVisible(false);
  };

  const acceptCookies = () => saveConsent('accepted');
  const rejectOptionalCookies = () => saveConsent('essential');

  if (!isVisible || pathname?.startsWith('/admin')) return null;

  return (
    <div className="fixed bottom-16 lg:bottom-0 left-0 right-0 z-40 p-4 bg-stone-900/95 backdrop-blur-md text-stone-200 border-t border-stone-800 shadow-2xl animate-slide-up">
      <div className="w-full max-w-[1840px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
        <div className="flex items-start sm:items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
          <p className="leading-relaxed">
            Sizlere daha iyi bir alışveriş deneyimi sunmak, güvenliği sağlamak, site trafiğini analiz etmek ve reklamlarımızın performansını ölçmek (Meta Pixel) için çerezleri (cookies) kullanıyoruz. Detaylı bilgi için{' '}
            <Link href="/cerez-politikasi" className="text-amber-400 underline hover:text-amber-300">
              Çerez Politikası
            </Link>{' '}
            ve{' '}
            <Link href="/kvkk" className="text-amber-400 underline hover:text-amber-300">
              KVKK Aydınlatma Metni
            </Link>
            'mizi inceleyebilirsiniz.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0 w-full sm:w-auto justify-end">
          <button
            onClick={rejectOptionalCookies}
            className="w-full sm:w-auto px-5 py-2 bg-transparent hover:bg-stone-800 text-stone-300 border border-stone-600 font-semibold rounded-lg transition"
          >
            Yalnızca Zorunlu
          </button>
          <button
            onClick={acceptCookies}
            className="w-full sm:w-auto px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg shadow-sm transition"
          >
            Kabul Ediyorum
          </button>
        </div>
      </div>
    </div>
  );
}
