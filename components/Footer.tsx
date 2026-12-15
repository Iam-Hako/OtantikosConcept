'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { 
  Truck, 
  Award, 
  ShieldCheck, 
  RotateCcw, 
  CreditCard, 
  Headphones, 
  MapPin, 
  Phone, 
  Mail,
  Lock,
  Sparkles
} from 'lucide-react';
import { DataService } from '@/lib/data/store-data';
import { Category } from '@/lib/types/ecommerce';
import { useTranslation } from '@/lib/i18n/language-context';
import LanguageSelector from '@/components/LanguageSelector';

interface FooterProps {
  initialCategories?: Category[];
}

export default function Footer({ initialCategories = [] }: FooterProps) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const [categories, setCategories] = useState<Category[]>(
    initialCategories.filter((c) => c.is_active !== false)
  );

  useEffect(() => {
    if (initialCategories.length === 0) { DataService.getCategories().then((list) => setCategories(list.filter((c) => c.is_active !== false))); }
    const handleCategoriesChanged = () => {
      DataService.getCategories().then((list) => setCategories(list.filter((c) => c.is_active !== false)));
    };
    window.addEventListener('otantikos_categories_changed', handleCategoriesChanged);
    return () => {
      window.removeEventListener('otantikos_categories_changed', handleCategoriesChanged);
    };
  }, []);

  if (pathname?.startsWith('/admin')) return null;

  return (
    <footer className="bg-white text-stone-700 pt-10 sm:pt-14 pb-0 border-t border-stone-200">
      <div className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* TOP VALUE PROPOSITIONS & TRUST BADGES (6 RED OUTLINE ICONS - IMAGE 2) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6 pb-10 border-b border-stone-100 text-center">
          
          {/* Badge 1 */}
          <div className="flex flex-col items-center gap-2 group">
            <div className="w-12 h-12 rounded-2xl border border-red-200 bg-red-50/50 flex items-center justify-center text-[#e60012] group-hover:scale-110 transition-transform">
              <Truck className="w-6 h-6 stroke-[1.6]" />
            </div>
            <div>
              <h4 className="font-bold text-xs sm:text-[13px] text-stone-900">{t('footer.badge_same_day', 'Aynı Gün Hızlı Kargo')}</h4>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                {t('footer.badge_same_day_sub', "Hafta içi 15:00'e kadar verilen siparişler aynı gün kargoda.")}
              </p>
            </div>
          </div>

          {/* Badge 2 */}
          <div className="flex flex-col items-center gap-2 group">
            <div className="w-12 h-12 rounded-2xl border border-red-200 bg-red-50/50 flex items-center justify-center text-[#e60012] group-hover:scale-110 transition-transform">
              <Award className="w-6 h-6 stroke-[1.6]" />
            </div>
            <div>
              <h4 className="font-bold text-xs sm:text-[13px] text-stone-900">{t('footer.badge_satisfaction', 'Memnuniyet Garantisi')}</h4>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                {t('footer.badge_satisfaction_sub', 'İade ve değişim süreçlerinde koşulsuz müşteri memnuniyeti.')}
              </p>
            </div>
          </div>

          {/* Badge 3 */}
          <div className="flex flex-col items-center gap-2 group">
            <div className="w-12 h-12 rounded-2xl border border-red-200 bg-red-50/50 flex items-center justify-center text-[#e60012] group-hover:scale-110 transition-transform">
              <ShieldCheck className="w-6 h-6 stroke-[1.6]" />
            </div>
            <div>
              <h4 className="font-bold text-xs sm:text-[13px] text-stone-900">{t('footer.badge_authentic', 'Orijinal Ürün Garantisi')}</h4>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                {t('footer.badge_authentic_sub', 'Satılan tüm ürünler %100 orijinal ve kalite garantilidir.')}
              </p>
            </div>
          </div>

          {/* Badge 4 */}
          <div className="flex flex-col items-center gap-2 group">
            <div className="w-12 h-12 rounded-2xl border border-red-200 bg-red-50/50 flex items-center justify-center text-[#e60012] group-hover:scale-110 transition-transform">
              <RotateCcw className="w-6 h-6 stroke-[1.6]" />
            </div>
            <div>
              <h4 className="font-bold text-xs sm:text-[13px] text-stone-900">{t('footer.badge_easy_return', 'Kolay İade')}</h4>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                {t('footer.badge_easy_return_sub', 'Satın aldığınız ürünü 14 gün içinde kolayca iade edebilirsiniz.')}
              </p>
            </div>
          </div>

          {/* Badge 5 */}
          <div className="flex flex-col items-center gap-2 group">
            <div className="w-12 h-12 rounded-2xl border border-red-200 bg-red-50/50 flex items-center justify-center text-[#e60012] group-hover:scale-110 transition-transform">
              <CreditCard className="w-6 h-6 stroke-[1.6]" />
            </div>
            <div>
              <h4 className="font-bold text-xs sm:text-[13px] text-stone-900">{t('footer.badge_secure', 'Güvenli Alışveriş')}</h4>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                {t('footer.badge_secure_sub', '256 Bit SSL ve iyzico altyapısı ile güvenli ödeme yapın.')}
              </p>
            </div>
          </div>

          {/* Badge 6 */}
          <div className="flex flex-col items-center gap-2 group">
            <div className="w-12 h-12 rounded-2xl border border-red-200 bg-red-50/50 flex items-center justify-center text-[#e60012] group-hover:scale-110 transition-transform">
              <Headphones className="w-6 h-6 stroke-[1.6]" />
            </div>
            <div>
              <h4 className="font-bold text-xs sm:text-[13px] text-stone-900">{t('footer.badge_support', 'Kesintisiz İletişim')}</h4>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                {t('footer.badge_support_sub', 'Destek ekibimize WhatsApp ve çağrı merkezi üzerinden ulaşın.')}
              </p>
            </div>
          </div>

        </div>

        {/* MAIN CORPORATE & STORE COLUMNS (IMAGE 2) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-8 py-10 text-xs">
          
          {/* Col 1: Brand, Logo & Social */}
          <div className="space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="w-11 h-11 bg-black rounded-xl flex flex-col items-center justify-center text-white shadow-xs group-hover:scale-105 transition-transform">
                <span className="text-[10px] font-black tracking-tighter leading-none">OTAN</span>
                <span className="text-[10px] font-black tracking-tighter leading-none mt-0.5">TIKOS</span>
              </div>
              <div className="flex flex-col">
                <span className="font-sans font-black text-lg text-stone-900 tracking-tight leading-none group-hover:text-black transition">
                  Otantikos
                </span>
                <span className="text-[9px] font-extrabold text-stone-900 tracking-widest uppercase mt-0.5">
                  CONCEPT
                </span>
              </div>
            </Link>

            <div className="space-y-2">
              <p className="text-[11px] font-bold text-stone-500">{t('footer.follow_us', 'Bizi Takip Edin')}</p>
              <div className="flex items-center gap-2 text-stone-600">
                <a 
                  href="https://instagram.com" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-[#e60012] hover:text-white flex items-center justify-center transition"
                  aria-label="Instagram"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                  </svg>
                </a>
                <a 
                  href="https://facebook.com" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-[#e60012] hover:text-white flex items-center justify-center transition"
                  aria-label="Facebook"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                </a>
                <a 
                  href="https://youtube.com" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-[#e60012] hover:text-white flex items-center justify-center transition"
                  aria-label="YouTube"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                  </svg>
                </a>
              </div>
            </div>

            <p className="text-[10px] text-stone-400 pt-2">
              Otantikos 2026 | Concept Store
            </p>
          </div>

          {/* Col 2: Kurumsal */}
          <div>
            <h4 className="font-black text-xs text-[#e60012] uppercase tracking-wider mb-3">
              {t('footer.corporate', 'Kurumsal')}
            </h4>
            <ul className="space-y-2 text-stone-600 font-medium">
              <li>
                <Link href="/hakkimizda" className="hover:text-[#e60012] transition">
                  Hakkımızda & Hikayemiz
                </Link>
              </li>
              <li>
                <Link href="/toptan-satis" className="hover:text-[#e60012] transition flex items-center gap-1 text-amber-700 font-bold">
                  <Sparkles className="w-3 h-3 text-amber-600" />
                  <span>Tahtakale Toptan Satış</span>
                </Link>
              </li>
              <li>
                <Link href="/iletisim" className="hover:text-[#e60012] transition">
                  Eminönü Mağazamız
                </Link>
              </li>
              <li>
                <Link href="/hakkimizda" className="hover:text-[#e60012] transition">
                  Marka Felsefemiz
                </Link>
              </li>
              <li>
                <Link href="/iletisim" className="hover:text-[#e60012] transition">
                  İletişim & Konum
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Yardım */}
          <div>
            <h4 className="font-black text-xs text-[#e60012] uppercase tracking-wider mb-3">
              {t('footer.help', 'Yardım')}
            </h4>
            <ul className="space-y-2 text-stone-600 font-medium">
              <li>
                <Link href="/siparis-takip" className="hover:text-[#e60012] transition">
                  Müşteri Hizmetleri
                </Link>
              </li>
              <li>
                <Link href="/siparis-takip" className="hover:text-[#e60012] transition">
                  Sipariş & Kargo Takibi
                </Link>
              </li>
              <li>
                <Link href="/iade-ve-teslimat" className="hover:text-[#e60012] transition">
                  İade ve Değişim Rehberi
                </Link>
              </li>
              <li>
                <Link href="/giris" className="hover:text-[#e60012] transition">
                  Giriş Yap / Kayıt Ol
                </Link>
              </li>
              <li>
                <Link href="/sepet" className="hover:text-[#e60012] transition">
                  Alışveriş Sepetim
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Alışveriş & Yasal */}
          <div>
            <h4 className="font-black text-xs text-[#e60012] uppercase tracking-wider mb-3">
              {t('footer.legal', 'Alışveriş & Yasal')}
            </h4>
            <ul className="space-y-2 text-stone-600 font-medium">
              <li>
                <Link href="/iade-ve-teslimat" className="hover:text-[#e60012] transition">
                  İptal ve İade Koşulları
                </Link>
              </li>
              <li>
                <Link href="/mesafeli-satis-sozlesmesi" className="hover:text-[#e60012] transition">
                  Mesafeli Satış Sözleşmesi
                </Link>
              </li>
              <li>
                <Link href="/on-bilgilendirme-formu" className="hover:text-[#e60012] transition">
                  Ön Bilgilendirme Formu
                </Link>
              </li>
              <li>
                <Link href="/gizlilik-politikasi" className="hover:text-[#e60012] transition">
                  Gizlilik ve Güvenlik
                </Link>
              </li>
              <li>
                <Link href="/kvkk" className="hover:text-[#e60012] transition">
                  Kişisel Verilerin Korunması (KVKK)
                </Link>
              </li>
              <li>
                <Link href="/cerez-politikasi" className="hover:text-[#e60012] transition">
                  Çerez Politikası
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 5: Popüler Kategoriler */}
          <div>
            <h4 className="font-black text-xs text-[#e60012] uppercase tracking-wider mb-3">
              {t('footer.categories', 'Popüler Kategoriler')}
            </h4>
            <ul className="space-y-2 text-stone-600 font-medium">
              <li>
                <Link href="/kategori/tum-urunler" className="hover:text-[#e60012] transition">
                  {t('footer.all_collections', 'Tüm Koleksiyon')}
                </Link>
              </li>
              {categories.slice(0, 5).map((c) => (
                <li key={c.id}>
                  <Link href={`/kategori/${c.slug}`} className="hover:text-[#e60012] transition flex items-center gap-1.5">
                    {c.icon && <span>{c.icon}</span>}
                    <span>{c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 6: İletişim Bilgileri */}
          <div>
            <h4 className="font-black text-xs text-[#e60012] uppercase tracking-wider mb-3">
              {t('footer.contact_info', 'İletişim Bilgileri')}
            </h4>
            <div className="space-y-2.5 text-stone-600">
              <p className="font-bold text-stone-900 leading-tight">
                Otantikos Hediyelik Eşya Oyuncak Tic. Ltd. Şti.
              </p>
              
              <div className="flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#e60012] shrink-0" />
                <a href="tel:+905374676590" className="hover:text-[#e60012] transition font-bold text-stone-800">
                  0537 467 65 90
                </a>
              </div>

              <div className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#e60012] shrink-0" />
                <a href="mailto:info@otantikosconcept.com" className="hover:text-[#e60012] transition font-medium truncate">
                  info@otantikosconcept.com
                </a>
              </div>

              <div className="flex items-start gap-1.5 pt-1 text-[11px] leading-relaxed">
                <MapPin className="w-3.5 h-3.5 text-[#e60012] shrink-0 mt-0.5" />
                <span>Süleymaniye Mah. Uzunçarşı Cad. Tamburacı ve Görenli Han No: 187 / 2G Fatih / İSTANBUL</span>
              </div>

              <p className="text-[10px] text-stone-400 pt-1">
                Hocapaşa V.D. | VKN: 6491340351 | MERSİS: 0649134035100001
              </p>
            </div>
          </div>

        </div>

        {/* PAYMENT SECURITY & IYZICO & LANGUAGE ROW */}
        <div className="py-4 border-t border-stone-100 flex flex-col md:flex-row items-center justify-between gap-4 text-stone-500 text-xs">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <span className="flex items-center gap-1 font-semibold text-stone-700">
              <Lock className="w-3.5 h-3.5 text-emerald-600" />
              256-Bit SSL Güvenli Alışveriş
            </span>
            <span>•</span>
            <span className="flex items-center gap-1 font-semibold text-stone-700">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              3D Secure ile Korunan Ödeme
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center md:justify-end gap-3 sm:gap-4 w-full md:w-auto">
            <LanguageSelector variant="footer" />
            <div className="relative h-7 w-52 sm:w-60 max-w-full">
              <Image
                src="/images/iyzico/logo_band_white.svg"
                alt="iyzico, Visa, MasterCard, Troy ile Güvenli Ödeme"
                fill
                className="object-contain object-center sm:object-right invert"
              />
            </div>
          </div>
        </div>

      </div>

      {/* BOTTOM PANORAMIC CHARACTER STRIP */}
      <div className="w-full overflow-hidden leading-none select-none pointer-events-none mt-4 pb-14 sm:pb-0">
        <img
          src="/images/footer_otantikos_characters_v2.png?v=20260909_2"
          alt="Otantikos Sevimli Karakterler"
          className="w-full h-auto max-h-[140px] sm:max-h-[200px] object-cover object-bottom block"
          loading="eager"
        />
      </div>
    </footer>
  );
}
