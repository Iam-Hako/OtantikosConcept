'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Grid, Search, Heart, ShoppingBag } from 'lucide-react';
import { useCart } from '@/lib/store/cart-store';
import { useWishlist } from '@/lib/store/wishlist-store';
import { useTranslation } from '@/lib/i18n/language-context';

export default function MobileBottomNav() {
  const pathname = usePathname();
  const { totalItems, openDrawer } = useCart();
  const { totalFavorites } = useWishlist();
  const { t } = useTranslation();

  // Hide on admin routes or checkout for clean focus
  if (pathname?.startsWith('/admin') || pathname === '/odeme') {
    return null;
  }

  const isSearchActive = false;

  const handleOpenSearch = (e: React.MouseEvent) => {
    e.preventDefault();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('otantikos:open_search'));
    }
  };

  const handleOpenCategories = (e: React.MouseEvent) => {
    e.preventDefault();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('otantikos:open_menu'));
    }
  };

  return (
    <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-stone-200 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] px-1.5 sm:px-3 shadow-lg">
      <div className="flex items-center justify-around max-w-md mx-auto">
        {/* Home */}
        <Link
          href="/"
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium py-1 px-1 flex-1 min-w-0 whitespace-nowrap active:scale-90 transition-transform ${
            pathname === '/' ? 'text-amber-700 font-bold' : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="max-w-full truncate">{t('nav.home', 'Ana Sayfa')}</span>
        </Link>

        {/* Categories */}
        <button
          type="button"
          onClick={handleOpenCategories}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium py-1 px-1 flex-1 min-w-0 whitespace-nowrap active:scale-90 transition-transform text-stone-500 hover:text-stone-900 cursor-pointer"
        >
          <Grid className="w-5 h-5" />
          <span className="max-w-full truncate">{t('nav.categories', 'Kategoriler')}</span>
        </button>

        {/* Search */}
        <button
          type="button"
          onClick={handleOpenSearch}
          aria-label={t('nav.search_short', 'Canlı Arama Yap')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium py-1 px-1 flex-1 min-w-0 whitespace-nowrap active:scale-90 transition-transform ${
            isSearchActive ? 'text-amber-700 font-bold' : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          <Search className="w-5 h-5" />
          <span className="max-w-full truncate">{t('nav.search_short', 'Canlı Ara')}</span>
        </button>

        {/* Wishlist */}
        <Link
          href="/favorilerim"
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium py-1 px-1 flex-1 min-w-0 whitespace-nowrap active:scale-90 transition-transform ${
            pathname === '/favorilerim' ? 'text-amber-700 font-bold' : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          <div className="relative">
            <Heart className="w-5 h-5" />
            {totalFavorites > 0 && (
              <span className="absolute -top-1.5 -right-2 bg-rose-500 text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">
                {totalFavorites}
              </span>
            )}
          </div>
          <span className="max-w-full truncate">{t('nav.favorites', 'Favoriler')}</span>
        </Link>

        {/* Cart Trigger */}
        <button
          type="button"
          onClick={openDrawer}
          aria-label={t('nav.cart', 'Sepeti Görüntüle')}
          className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium py-1 px-1 flex-1 min-w-0 whitespace-nowrap text-stone-500 hover:text-amber-700 active:scale-90 transition-transform"
        >
          <div className="relative">
            <ShoppingBag className="w-5 h-5 text-stone-800" />
            {totalItems > 0 && (
              <span className="absolute -top-1.5 -right-2 bg-amber-600 text-white text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center shadow-xs">
                {totalItems}
              </span>
            )}
          </div>
          <span className="max-w-full truncate">{t('nav.cart', 'Sepet')}</span>
        </button>
      </div>
    </div>
  );
}
