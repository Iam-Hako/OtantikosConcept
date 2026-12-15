'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import { 
  Search, 
  ShoppingBag, 
  Heart, 
  User, 
  Menu, 
  X, 
  ChevronDown, 
  Package, 
  Settings,
  Truck,
  LogOut,
  Sparkles
} from 'lucide-react';
import { useCart } from '@/lib/store/cart-store';
import { useWishlist } from '@/lib/store/wishlist-store';
import { useAuth } from '@/lib/store/auth-context';
import { DataService } from '@/lib/data/store-data';
import { Category } from '@/lib/types/ecommerce';
import { useTranslation } from '@/lib/i18n/language-context';
import LanguageSelector from '@/components/LanguageSelector';
import SearchModal from '@/components/SearchModal';

interface NavbarProps {
  initialCategories?: Category[];
}

export default function Navbar({ initialCategories = [] }: NavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { totalItems, openDrawer } = useCart();
  const { totalFavorites } = useWishlist();
  const { user, isAdmin, logout } = useAuth();
  const { t } = useTranslation();

  const [categories, setCategories] = useState<Category[]>(
    initialCategories.filter((c) => c.is_active !== false)
  );
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const userDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialCategories.length === 0) { DataService.getCategories().then((list) => setCategories(list.filter(c => c.is_active !== false))); }

    const handleCustomOpenSearch = () => {
      setIsSearchModalOpen(true);
    };
    const handleCustomOpenMenu = () => {
      setIsMobileMenuOpen(true);
    };
    const handleCategoriesChanged = () => {
      DataService.getCategories().then((list) => setCategories(list.filter(c => c.is_active !== false)));
    };
    window.addEventListener('otantikos:open_search', handleCustomOpenSearch);
    window.addEventListener('otantikos:open_menu', handleCustomOpenMenu);
    window.addEventListener('otantikos_categories_changed', handleCategoriesChanged);
    return () => {
      window.removeEventListener('otantikos:open_search', handleCustomOpenSearch);
      window.removeEventListener('otantikos:open_menu', handleCustomOpenMenu);
      window.removeEventListener('otantikos_categories_changed', handleCategoriesChanged);
    };
  }, []);

  // Menü açıkken alttaki bildirim/kurulum balonları menünün üstüne binmesin
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isMobileMenuOpen) document.body.dataset.mobileMenu = 'open';
    else delete document.body.dataset.mobileMenu;
    return () => {
      delete document.body.dataset.mobileMenu;
    };
  }, [isMobileMenuOpen]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target as Node)) {
        setIsUserDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Hide on admin paths as requested by user
  if (pathname?.startsWith('/admin')) {
    return null;
  }

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-stone-200/90 transition-all shadow-2xs">
      {/* Search Modal Component */}
      <SearchModal 
        isOpen={isSearchModalOpen} 
        onClose={() => setIsSearchModalOpen(false)} 
      />

      {/* MAIN MINISO STYLE HEADER ROW */}
      <div className="w-full max-w-[1840px] mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-18 gap-2 sm:gap-6">
          
          {/* Mobile Menu Trigger & Logo */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 md:shrink-0">
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden p-1.5 sm:p-2 -ml-1.5 sm:ml-0 shrink-0 text-stone-700 hover:text-[#e60012] focus:outline-none"
              aria-label="Menüyü Aç"
            >
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>

            {/* Siyah Üstü Beyaz Otantikos Logo */}
            <Link href="/" className="flex items-center gap-2 sm:gap-2.5 group min-w-0">
              <div className="w-9 h-9 sm:w-11 sm:h-11 bg-black rounded-xl flex flex-col items-center justify-center text-white shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                <span className="text-[9px] sm:text-[11px] font-black tracking-tighter leading-none">OTAN</span>
                <span className="text-[9px] sm:text-[11px] font-black tracking-tighter leading-none mt-0.5">TIKOS</span>
              </div>
              {/* Çok dar ekranlarda (<360px) yalnızca logo kutusu kalır */}
              <div className="flex flex-col min-w-0 max-[359px]:hidden">
                <span className="font-sans font-black text-base sm:text-xl text-stone-900 tracking-tight leading-none group-hover:text-black transition">
                  Otantikos
                </span>
                <span className="text-[9px] font-extrabold text-stone-900 tracking-widest uppercase mt-0.5">
                  CONCEPT
                </span>
              </div>
            </Link>
          </div>

          {/* MINISO STYLE WIDE SEARCH BAR */}
          <div className="hidden md:flex flex-1 max-w-2xl mx-4 lg:mx-8">
            <button
              onClick={() => setIsSearchModalOpen(true)}
              className="w-full flex items-center justify-between py-2.5 px-4 bg-[#f5f5f5] hover:bg-stone-200/60 border border-stone-200/80 rounded-md text-stone-400 text-xs sm:text-sm transition group cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-stone-400">
                <Search className="w-4 h-4 text-stone-400 group-hover:text-stone-600 transition-colors" />
                <span className="text-xs sm:text-sm text-stone-400 font-normal group-hover:text-stone-600 transition-colors">
                  Ara...
                </span>
              </div>
              <kbd className="hidden lg:inline-flex items-center px-2 py-0.5 text-[10px] font-mono text-stone-400 bg-white border border-stone-200 rounded">
                Ctrl K
              </kbd>
            </button>
          </div>

          {/* MINISO STYLE RIGHT ACTION ICONS */}
          <div className="flex items-center gap-0.5 sm:gap-1 lg:gap-3 shrink-0">
            
            {/* Dil Seçici: yalnızca tablet/masaüstü. Mobilde başlığı taşırıyordu; mobilde dil seçimi alt bilgide (footer). */}
            <div className="hidden md:block shrink-0">
              <LanguageSelector variant="navbar" />
            </div>

            {/* Favorilerim */}
            <Link
              href="/favorilerim"
              className="flex flex-row items-center justify-center gap-1.5 w-10 h-10 lg:w-auto lg:h-auto lg:px-2.5 lg:py-2 text-stone-700 hover:text-[#e60012] transition rounded-lg group"
              aria-label={t('nav.favorites', 'Favorilerim')}
            >
              <div className="relative">
                <Heart className="w-5 h-5 sm:w-5 sm:h-5 stroke-[1.8] group-hover:scale-110 transition-transform" />
                {totalFavorites > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#e60012] text-white text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                    {totalFavorites}
                  </span>
                )}
              </div>
              <span className="hidden lg:inline text-xs font-semibold text-stone-700">{t('nav.favorites', 'Favorilerim')}</span>
            </Link>

            {/* Hesabım Dropdown */}
            <div className="relative" ref={userDropdownRef}>
              <button
                onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
                aria-label={t('nav.account', 'Hesabım')}
                className="flex flex-row items-center justify-center gap-1.5 w-10 h-10 lg:w-auto lg:h-auto lg:px-2.5 lg:py-2 text-xs font-semibold text-stone-700 hover:text-[#e60012] transition rounded-lg group cursor-pointer"
              >
                <User className="w-5 h-5 sm:w-5 sm:h-5 stroke-[1.8] group-hover:scale-110 transition-transform" />
                <span className="hidden lg:inline text-xs font-semibold text-stone-700 max-w-[90px] truncate">
                  {user ? (user.full_name?.split(' ')[0] || user.email?.split('@')[0]) : t('nav.account', 'Hesabım')}
                </span>
                <ChevronDown className="w-3 h-3 text-stone-400 hidden lg:inline" />
              </button>

              {/* Dropdown Menu */}
              {isUserDropdownOpen && (
                <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] bg-white rounded-2xl shadow-xl border border-stone-100 py-2 z-50 animate-scale-in">
                  {user ? (
                    <>
                      <div className="px-4 py-2 border-b border-stone-100">
                        <p className="text-xs text-stone-400">Giriş Yapıldı</p>
                        <p className="text-xs font-bold text-stone-900 truncate">{user.email}</p>
                        {isAdmin && (
                          <span className="inline-block mt-1 px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-full">
                            ⭐ Yönetici (Admin)
                          </span>
                        )}
                      </div>
                      <Link
                        href="/hesabim"
                        onClick={() => setIsUserDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-xs text-stone-700 hover:bg-stone-50 hover:text-[#e60012] font-medium transition"
                      >
                        <User className="w-4 h-4 text-stone-400" />
                        <span>Siparişlerim & Bilgilerim</span>
                      </Link>
                      <Link
                        href="/siparis-takip"
                        onClick={() => setIsUserDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-xs text-stone-700 hover:bg-stone-50 hover:text-[#e60012] font-medium transition"
                      >
                        <Truck className="w-4 h-4 text-stone-400" />
                        <span>Kargo Takibi</span>
                      </Link>
                      {isAdmin && (
                        <div className="space-y-0.5 pt-1">
                          <Link
                            href="/admin/bannerlar"
                            onClick={() => setIsUserDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs text-orange-700 font-bold bg-orange-50 hover:bg-orange-100 transition"
                          >
                            <Sparkles className="w-4 h-4 text-orange-600" />
                            <span>Afiş & Banner Vitrini</span>
                          </Link>
                          <Link
                            href="/admin/kategoriler"
                            onClick={() => setIsUserDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs text-amber-800 font-bold bg-amber-50 hover:bg-amber-100 transition"
                          >
                            <Package className="w-4 h-4 text-amber-700" />
                            <span>Kategori & Emoji Yöneticisi</span>
                          </Link>
                          <Link
                            href="/admin"
                            onClick={() => setIsUserDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs text-red-700 font-bold bg-red-50 hover:bg-red-100 transition"
                          >
                            <Settings className="w-4 h-4 text-[#e60012]" />
                            <span>Admin Yönetim Paneli</span>
                          </Link>
                        </div>
                      )}
                      <div className="border-t border-stone-100 my-1"></div>
                      <button
                        onClick={() => {
                          logout();
                          setIsUserDropdownOpen(false);
                        }}
                        className="w-full text-left flex items-center gap-2.5 px-4 py-2 text-xs text-rose-600 hover:bg-rose-50 font-bold transition cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Çıkış Yap</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="px-4 py-2 border-b border-stone-100 text-center">
                        <Link
                          href="/giris"
                          onClick={() => setIsUserDropdownOpen(false)}
                          className="block w-full py-2 px-4 bg-[#e60012] hover:bg-[#c90010] text-white text-xs font-bold rounded-xl transition shadow-xs"
                        >
                          Giriş Yap / Kayıt Ol
                        </Link>
                      </div>
                      <Link
                        href="/siparis-takip"
                        onClick={() => setIsUserDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-xs text-stone-700 hover:bg-stone-50 hover:text-[#e60012] transition"
                      >
                        <Package className="w-4 h-4 text-[#e60012]" />
                        <span>Misafir Sipariş Takibi</span>
                      </Link>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Sepetim */}
            <button
              onClick={openDrawer}
              className="flex flex-row items-center justify-center gap-1.5 w-10 h-10 lg:w-auto lg:h-auto lg:px-2.5 lg:py-2 text-stone-700 hover:text-[#e60012] transition rounded-lg group cursor-pointer"
              aria-label={t('nav.cart', 'Sepetim')}
            >
              <div className="relative">
                <ShoppingBag className="w-5 h-5 sm:w-5 sm:h-5 stroke-[1.8] group-hover:scale-110 transition-transform" />
                {totalItems > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-[#e60012] text-white text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center animate-scale">
                    {totalItems}
                  </span>
                )}
              </div>
              <span className="hidden lg:inline text-xs font-semibold text-stone-700">{t('nav.cart', 'Sepetim')}</span>
            </button>

          </div>

        </div>

        {/* MINISO MOBILE ROW 2: FULL-WIDTH SEARCH BAR (EXACT AS SCREENSHOT) */}
        <div className="md:hidden pb-3 pt-0.5">
          <button
            onClick={() => setIsSearchModalOpen(true)}
            className="w-full flex items-center justify-between py-2 px-3.5 bg-[#f5f5f5] hover:bg-stone-200/60 border border-stone-200/80 rounded-lg text-stone-400 text-xs transition group cursor-pointer"
          >
            <span className="text-xs text-stone-400 font-normal group-hover:text-stone-600 transition-colors">
              {t('nav.search_placeholder', 'Ürün, kategori veya marka ara...')}
            </span>
            <Search className="w-4 h-4 text-stone-400 group-hover:text-stone-600 transition-colors" />
          </button>
        </div>
      </div>

      {/* MINISO STYLE CATEGORIES SUBNAV (DESKTOP ONLY - ON MOBILE ONLY SIDE DRAWER IS USED) */}
      <nav className="hidden md:block border-t border-stone-100 bg-white">
        <div className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8">
          <ul className="flex items-center justify-start lg:justify-between text-[11px] sm:text-xs font-semibold text-stone-700 py-2 gap-4 sm:gap-6 overflow-x-auto no-scrollbar">
            
            {/* Tüm Ürünler */}
            <li className="shrink-0">
              <Link 
                href="/kategori/tum-urunler" 
                className="flex items-center gap-1.5 hover:text-[#e60012] transition-colors py-1 whitespace-nowrap group"
              >
                <span className="text-base group-hover:scale-110 transition-transform">🎒</span>
                <span className="font-bold text-stone-900 group-hover:text-[#e60012]">{t('nav.all_products', 'Tüm Ürünler')}</span>
              </Link>
            </li>

            {/* İndirimli Ürünler */}
            <li className="shrink-0">
              <Link 
                href="/kategori/tum-urunler" 
                className="flex items-center gap-1.5 hover:text-[#e60012] transition-colors py-1 whitespace-nowrap group"
              >
                <span className="text-base group-hover:scale-110 transition-transform">🏷️</span>
                <span className="text-[#e60012] font-bold">{t('nav.discounted', 'İndirimli Ürünler')}</span>
              </Link>
            </li>

            {/* Yeni */}
            <li className="shrink-0">
              <Link 
                href="/kategori/tum-urunler" 
                className="flex items-center gap-1.5 hover:text-[#e60012] transition-colors py-1 whitespace-nowrap group"
              >
                <span className="text-base group-hover:scale-110 transition-transform">⭐</span>
                <span>{t('nav.new_arrivals', 'Yeni')}</span>
              </Link>
            </li>

            {/* Dynamic DB Categories */}
            {categories.map((category) => (
              <li key={category.id} className="shrink-0">
                <Link
                  href={`/kategori/${category.slug}`}
                  className="flex items-center gap-1.5 hover:text-[#e60012] transition-colors py-1 whitespace-nowrap group"
                >
                  <span className="text-base group-hover:scale-110 transition-transform">
                    {category.icon || '🛍️'}
                  </span>
                  <span>{category.name}</span>
                </Link>
              </li>
            ))}

            {/* Tahtakale Toptan */}
            <li className="shrink-0">
              <Link 
                href="/toptan-satis" 
                className="flex items-center gap-1.5 hover:text-[#e60012] transition-colors py-1 whitespace-nowrap group"
              >
                <span className="text-base group-hover:scale-110 transition-transform">📦</span>
                <span>{t('nav.wholesale', 'Tahtakale Toptan')}</span>
              </Link>
            </li>

            {/* Sipariş Takip */}
            <li className="shrink-0">
              <Link 
                href="/siparis-takip" 
                className="flex items-center gap-1.5 hover:text-[#e60012] transition-colors py-1 whitespace-nowrap group"
              >
                <span className="text-base group-hover:scale-110 transition-transform">🚚</span>
                <span>{t('nav.order_tracking', 'Sipariş Takip')}</span>
              </Link>
            </li>

            {/* Canlı Destek */}
            <li className="shrink-0">
              <a 
                href="https://wa.me/905374676590" 
                target="_blank" 
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 hover:text-[#e60012] transition-colors py-1 whitespace-nowrap group text-emerald-600 font-bold"
              >
                <span className="text-base group-hover:scale-110 transition-transform">💬</span>
                <span>{t('nav.live_chat', 'Canlı Destek')}</span>
              </a>
            </li>

          </ul>
        </div>
      </nav>

      {/* MINISO STYLE FULL-HEIGHT MOBILE SIDE DRAWER (IMAGE 4) */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsMobileMenuOpen(false)}
          />

          {/* Drawer Container */}
          <div className="relative w-full max-w-sm bg-white h-full flex flex-col shadow-2xl z-10 animate-slide-right overflow-hidden">
            {/* Drawer Top Header matching Image 4 */}
            <div className="flex items-center justify-between p-4 border-b border-stone-100 bg-white">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 bg-black rounded-xl flex flex-col items-center justify-center text-white shadow-xs">
                  <span className="text-[9px] font-black tracking-tighter leading-none">OTAN</span>
                  <span className="text-[9px] font-black tracking-tighter leading-none mt-0.5">TIKOS</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-sans font-black text-base text-stone-900 tracking-tight leading-none">
                    Otantikos
                  </span>
                  <span className="text-[8px] font-extrabold text-stone-900 tracking-widest uppercase mt-0.5">
                    CONCEPT
                  </span>
                </div>
              </div>

              <button
                onClick={() => setIsMobileMenuOpen(false)}
                className="w-9 h-9 rounded-full bg-stone-100 text-stone-600 hover:text-stone-900 flex items-center justify-center transition"
                aria-label="Menüyü Kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Content: önce kategoriler, dil seçimi en altta */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Tüm ürünler + hızlı filtreler */}
              <div className="space-y-2">
                <Link
                  href="/kategori/tum-urunler"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-between h-14 px-4 rounded-2xl bg-[#e60012] text-white shadow-sm active:scale-[0.98] transition-transform"
                >
                  <span className="font-bold text-base">{t('nav.all_products', 'Tüm Ürünler')}</span>
                  <span className="text-2xl select-none">🎒</span>
                </Link>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: t('nav.discounted', 'İndirimli'), emoji: '🏷️' },
                    { label: t('nav.new_arrivals', 'Yeni'), emoji: '⭐' },
                    { label: t('nav.popular', 'Popüler'), emoji: '✨' },
                  ].map((chip) => (
                    <Link
                      key={chip.label}
                      href="/kategori/tum-urunler"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex flex-col items-center justify-center gap-0.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200/80 text-[11px] font-bold text-stone-800 active:scale-[0.97] transition-transform"
                    >
                      <span className="text-lg leading-none select-none">{chip.emoji}</span>
                      <span className="truncate max-w-full px-1">{chip.label}</span>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Kategoriler */}
              {categories.length > 0 && (
                <div>
                  <div className="px-1 pb-2 text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                    {t('nav.categories', 'Kategoriler')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {categories.map((cat) => (
                      <Link
                        key={cat.id}
                        href={`/kategori/${cat.slug}`}
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 min-h-[56px] p-2.5 rounded-2xl bg-white border border-stone-200 hover:border-[#e60012]/50 shadow-2xs active:scale-[0.98] transition"
                      >
                        <span className="w-10 h-10 shrink-0 rounded-xl bg-stone-100 flex items-center justify-center overflow-hidden">
                          {cat.image_url ? (
                            <img src={cat.image_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-xl select-none">{cat.icon || '🧸'}</span>
                          )}
                        </span>
                        <span className="text-[13px] font-bold text-stone-900 leading-tight line-clamp-2">{cat.name}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Store Links */}
              <div className="pt-2 space-y-2">
                <Link
                  href="/toptan-satis"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-between p-3 bg-stone-50 rounded-xl text-stone-800 text-xs font-bold hover:bg-stone-100 transition"
                >
                  <span className="flex items-center gap-2">
                    <span>📦</span>
                    <span>{t('nav.wholesale', 'Tahtakale Toptan Alışveriş')}</span>
                  </span>
                  <ChevronDown className="w-4 h-4 -rotate-90 text-stone-400" />
                </Link>

                <Link
                  href="/siparis-takip"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-between p-3 bg-stone-50 rounded-xl text-stone-800 text-xs font-bold hover:bg-stone-100 transition"
                >
                  <span className="flex items-center gap-2">
                    <span>🚚</span>
                    <span>{t('nav.order_tracking', 'Sipariş ve Kargo Takibi')}</span>
                  </span>
                  <ChevronDown className="w-4 h-4 -rotate-90 text-stone-400" />
                </Link>

                <a
                  href="https://wa.me/905374676590"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold hover:bg-emerald-100 transition"
                >
                  <span className="flex items-center gap-2">
                    <span>💬</span>
                    <span>{t('nav.live_chat', 'WhatsApp Canlı Destek')}</span>
                  </span>
                  <ChevronDown className="w-4 h-4 -rotate-90 text-emerald-600" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

    </header>
  );
}