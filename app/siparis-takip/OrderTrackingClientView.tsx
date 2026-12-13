'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { 
  Search, 
  Package, 
  Truck, 
  CheckCircle2, 
  Clock, 
  Store, 
  Gift, 
  MapPin, 
  AlertCircle,
  FileText,
  ExternalLink,
  CreditCard
} from 'lucide-react';
import { Order } from '@/lib/types/ecommerce';
import { DataService } from '@/lib/data/store-data';
import { useAuth } from '@/lib/store/auth-context';
import { useTranslation } from '@/lib/i18n/language-context';
import {
  formatPrice,
  formatDate,
  formatOrderPaymentSummary,
  formatOrderStatusLabel,
  buildCargoTrackingExternalUrl
} from '@/lib/utils/format';

interface OrderTrackingClientViewProps {
  initialOrder?: Order | null;
  initialOrderNumber?: string;
  initialEmail?: string;
}

interface LiveDhlTrackingInfo {
  status: string;
  statusDescription: string;
  estimatedDelivery?: string;
  events?: Array<{ timestamp?: string; date?: string; location: string; description: string }>;
}

export default function OrderTrackingClientView({
  initialOrder = null,
  initialOrderNumber = '',
  initialEmail = '',
}: OrderTrackingClientViewProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const queryOrderNumber = searchParams?.get('order_number') || searchParams?.get('siparis') || initialOrderNumber || '';
  const queryEmail = searchParams?.get('email') || initialEmail || '';

  const [orderNumber, setOrderNumber] = useState(queryOrderNumber);
  const [email, setEmail] = useState(queryEmail);
  const [order, setOrder] = useState<Order | null>(initialOrder);
  const [hasSearched, setHasSearched] = useState(Boolean(initialOrder));
  const [isLoading, setIsLoading] = useState(false);
  const [dhlLiveInfo, setDhlLiveInfo] = useState<LiveDhlTrackingInfo | null>(null);
  const [standaloneDhlTrack, setStandaloneDhlTrack] = useState<(LiveDhlTrackingInfo & { trackingNumber: string }) | null>(null);

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [user?.email, email]);

  useEffect(() => {
    if (!order?.tracking_number) {
      setDhlLiveInfo(null);
      return;
    }
    let active = true;
    fetch(`/api/dhl/track?tracking_number=${encodeURIComponent(order.tracking_number)}`)
      .then((res) => res.json())
      .then((data) => {
        if (active && data && data.statusDescription) {
          setDhlLiveInfo(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [order?.tracking_number]);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const queryCode = orderNumber.trim();
    if (!queryCode) return;

    setIsLoading(true);
    setHasSearched(true);
    setStandaloneDhlTrack(null);
    const verifyValue = (email || user?.email || '').trim();
    try {
      const res = await fetch(`/api/orders/track?order_number=${encodeURIComponent(queryCode)}&email=${encodeURIComponent(verifyValue)}`);
      const json = await res.json();
      if (res.ok && json.success && json.order) {
        setOrder(json.order);
      } else {
        const found = await DataService.getOrderByNumber(queryCode, verifyValue);
        if (found) {
          setOrder(found);
        } else {
          setOrder(null);
          // Fallback: if user typed a cargo tracking number directly, query live DHL tracking
          const dhlRes = await fetch(`/api/dhl/track?tracking_number=${encodeURIComponent(queryCode)}`);
          const dhlData = await dhlRes.json();
          if (dhlRes.ok && dhlData?.statusDescription && Array.isArray(dhlData.events) && dhlData.events.length > 0) {
            setStandaloneDhlTrack({
              trackingNumber: dhlData.trackingNumber || queryCode,
              status: dhlData.status || 'kargoya_verildi',
              statusDescription: dhlData.statusDescription,
              estimatedDelivery: dhlData.estimatedDelivery,
              events: dhlData.events,
            });
          }
        }
      }
    } catch {
      const found = await DataService.getOrderByNumber(queryCode, verifyValue);
      setOrder(found);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber && !initialOrder) {
      handleSearch();
    }
  }, [initialOrderNumber, user?.email]);

  const getStepIndex = (status: Order['status']) => {
    switch (status) {
      case 'siparis_alindi':
        return 0;
      case 'hazirlaniyor':
        return 1;
      case 'kargoya_verildi':
        return 2;
      case 'teslim_edildi':
        return 3;
      case 'iptal_edildi':
        return -1;
      default:
        return 0;
    }
  };

  const currentStep = order ? getStepIndex(order.status) : 0;

  return (
    <div className="bg-white min-h-screen">
      <div className="max-w-4xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8 pb-24 lg:pb-12">
        <div className="text-center space-y-2">
          <div className="inline-flex p-3 bg-red-50 text-[#e60012] rounded-2xl mb-1 shadow-2xs">
            <Truck className="w-7 h-7 sm:w-8 sm:h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-stone-900 leading-tight">
            {t('tracking.title', 'Canlı Kargo & Sipariş Takibi')}
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 max-w-md mx-auto">
            {t('tracking.subtitle', 'Sipariş numaranız (OTN-2026-XXXXX) ile siparişinizin Tahtakale depomuzdan teslimatına kadar olan sürecini canlı izleyin.')}
          </p>
        </div>

        <div className="bg-white p-5 sm:p-6 rounded-3xl border border-stone-200 shadow-2xs max-w-xl mx-auto">
          <form onSubmit={handleSearch} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold text-stone-700 mb-1">
                {t('tracking.order_no', 'Sipariş No (OTN-...) veya Kargo Takip No')} *
              </label>
              <input
                type="text"
                required
                autoCapitalize="characters"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                className="w-full text-base sm:text-xs p-3 bg-stone-50 border border-stone-300 rounded-xl focus:bg-white focus:outline-none focus:border-[#e60012] font-mono text-stone-900 transition"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-700 mb-1">
                {t('tracking.verification', 'E-Posta Adresi veya Alıcı Adı (Güvenlik Doğrulaması)')} {!user ? '*' : ''}
              </label>
              <input
                type="text"
                required={!user}
                placeholder="Siparişteki e-posta adresi veya isim"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full text-base sm:text-xs p-3 bg-stone-50 border border-stone-300 rounded-xl focus:bg-white focus:outline-none focus:border-[#e60012] text-stone-900 transition"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 bg-[#e60012] hover:bg-[#c90010] active:scale-95 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              <span>{isLoading ? t('tracking.searching', 'Sorgulanıyor...') : t('tracking.search_btn', 'Siparişi Canlı Sorgula')}</span>
            </button>
          </form>
        </div>

        {hasSearched && (
          <>
            {!order && standaloneDhlTrack ? (
              <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-8 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
                  <div>
                    <div className="text-xs text-stone-400">DHL Kargo Takip No:</div>
                    <strong className="font-mono text-base text-stone-900">{standaloneDhlTrack.trackingNumber}</strong>
                    <div className="text-xs text-emerald-700 font-semibold mt-1">{standaloneDhlTrack.statusDescription}</div>
                  </div>
                  <a
                    href={buildCargoTrackingExternalUrl(standaloneDhlTrack.trackingNumber, 'DHL Kargo')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#e60012] hover:bg-[#c90010] text-white font-bold text-xs rounded-xl shadow-xs transition"
                  >
                    <span>Kargo Firmasında Sorgula ↗</span>
                  </a>
                </div>
                {standaloneDhlTrack.events && standaloneDhlTrack.events.length > 0 && (
                  <div className="space-y-1.5">
                    {standaloneDhlTrack.events.map((ev, i) => (
                      <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between text-xs bg-stone-50 px-3 py-2 rounded-lg border border-stone-200">
                        <span className="font-semibold text-stone-800">{ev.description}</span>
                        <span className="text-stone-500 font-mono text-[11px]">{ev.location} • {formatDate(ev.timestamp || ev.date)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : !order ? (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 sm:p-8 text-center max-w-md mx-auto">
                <AlertCircle className="w-8 h-8 text-rose-600 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-stone-900">{t('tracking.not_found', 'Sipariş Bulunamadı')}</h3>
                <p className="text-xs text-stone-600 mt-1">
                  {t('tracking.not_found_desc', 'Girdiğiniz sipariş/takip numarası veya e-posta adresi eşleşmedi. Lütfen bilgilerinizi kontrol edip tekrar deneyiniz.')}
                </p>
              </div>
            ) : (() => {
              const payInfo = formatOrderPaymentSummary(order.payment_method, order.payment_status, order.created_at);
              return (
              <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-10 shadow-2xs space-y-6 sm:space-y-8 animate-slide-up">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 sm:pb-6 border-b border-stone-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-stone-400">Sipariş No:</span>
                      <strong className="font-mono text-sm sm:text-base text-stone-900">{order.order_number}</strong>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${payInfo.badgeClass}`}>
                        <CreditCard className="w-3 h-3 shrink-0" />
                        <span>{payInfo.label}</span>
                      </span>
                    </div>
                    <div className="text-xs text-stone-500 mt-1">
                      Sipariş Tarihi: {formatDate(order.created_at)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-stone-500">Mevcut Durum:</span>
                    <span className="px-3 py-1 bg-red-50 text-[#e60012] text-xs font-bold rounded-full border border-red-200">
                      {formatOrderStatusLabel(order.status)}
                    </span>
                  </div>
                </div>

                {/* Responsive Progress Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
                  <div className="p-3 rounded-2xl border border-stone-200/80 bg-stone-50/50 space-y-1">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs mx-auto shadow-2xs ${
                        currentStep >= 0 ? 'bg-[#e60012] text-white' : 'bg-stone-200 text-stone-500'
                      }`}
                    >
                      {currentStep > 0 ? '✓' : '1'}
                    </div>
                    <div className="font-bold text-stone-900 text-xs">Sipariş Alındı</div>
                    <div className="text-[10px] text-stone-400">Ödeme onaylandı</div>
                  </div>

                  <div className="p-3 rounded-2xl border border-stone-200/80 bg-stone-50/50 space-y-1">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs mx-auto shadow-2xs ${
                        currentStep >= 1 ? 'bg-[#e60012] text-white animate-pulse' : 'bg-stone-200 text-stone-500'
                      }`}
                    >
                      {currentStep > 1 ? '✓' : '2'}
                    </div>
                    <div className="font-bold text-[#e60012] text-xs">Hazırlanıyor</div>
                    <div className="text-[10px] text-stone-400">Depomuzda</div>
                  </div>

                  <div className="p-3 rounded-2xl border border-stone-200/80 bg-stone-50/50 space-y-1">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs mx-auto shadow-2xs ${
                        currentStep >= 2 ? 'bg-[#e60012] text-white' : 'bg-stone-200 text-stone-500'
                      }`}
                    >
                      {currentStep > 2 ? '✓' : '3'}
                    </div>
                    <div className="font-bold text-stone-900 text-xs">
                      {order.delivery_type === 'magaza_teslim' || order.delivery_type === 'pickup' ? 'Mağazada Hazır' : 'Kargoya Verildi'}
                    </div>
                    <div className="text-[10px] text-stone-400 truncate">
                      {order.tracking_number || 'Takip No Bekleniyor'}
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl border border-stone-200/80 bg-stone-50/50 space-y-1">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs mx-auto shadow-2xs ${
                        currentStep >= 3 ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-500'
                      }`}
                    >
                      {currentStep >= 3 ? '✓' : '4'}
                    </div>
                    <div className="font-bold text-stone-900 text-xs">Teslim Edildi</div>
                    <div className="text-[10px] text-stone-400">Alıcıya ulaştı</div>
                  </div>
                </div>

                {order.tracking_number && (
                  <div className="p-4 bg-red-50/40 border border-red-200 rounded-2xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Truck className="w-6 h-6 text-[#e60012] shrink-0" />
                        <div>
                          <h4 className="text-xs font-bold text-stone-900">
                            {order.tracking_carrier || 'DHL Kargo'} ile Sevk Edildi
                          </h4>
                          <p className="text-[11px] text-stone-600">
                            Kargo Takip No: <strong className="font-mono text-stone-900">{order.tracking_number}</strong>
                          </p>
                          {dhlLiveInfo && (
                            <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                              Canlı Kargo Durumu: {dhlLiveInfo.statusDescription}
                            </p>
                          )}
                        </div>
                      </div>
                      <a
                        href={buildCargoTrackingExternalUrl(order.tracking_number, order.tracking_carrier)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#e60012] hover:bg-[#c90010] text-white font-bold text-xs rounded-xl shadow-xs transition"
                      >
                        <span>Kargoyu Canlı Takip Et ↗</span>
                      </a>
                    </div>

                    {dhlLiveInfo?.events && dhlLiveInfo.events.length > 0 && (
                      <div className="pt-2 border-t border-red-200/60 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                          Kargo Hareket Geçmişi
                        </div>
                        {dhlLiveInfo.events.map((ev, i) => (
                          <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] bg-white/80 px-3 py-1.5 rounded-lg border border-red-100">
                            <span className="font-semibold text-stone-800">{ev.description}</span>
                            <span className="text-stone-500 font-mono text-[10px]">{ev.location} • {formatDate(ev.timestamp || ev.date)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-stone-100 text-xs">
                  <div className="space-y-3">
                    <h4 className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">
                      Teslimat & Adres Bilgileri
                    </h4>
                    <div className="p-4 rounded-xl bg-stone-50 space-y-1 text-stone-600">
                      <div className="font-semibold text-stone-900">
                        {order.shipping_address?.full_name ? (
                          order.shipping_address.full_name.split(' ').map(w => w.length > 2 ? w.slice(0, 2) + '***' : w).join(' ')
                        ) : 'Müşteri'}
                      </div>
                      <div>{order.shipping_address?.province} / {order.shipping_address?.district}</div>
                      <div className="text-stone-500">
                        {order.shipping_address?.full_address ? (
                          order.shipping_address.full_address.split(' ').map((w, idx) => idx > 1 && w.length > 2 ? w.slice(0, 2) + '***' : w).join(' ')
                        ) : ''}
                      </div>
                      {order.shipping_address?.courier_note && (
                        <div className="text-stone-500 italic mt-1">Kurye Notu: "{order.shipping_address.courier_note.slice(0, 30)}..."</div>
                      )}
                    </div>

                    {order.has_gift_wrap && (
                      <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-stone-800 space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-[11px] text-[#e60012]">
                          <Gift className="w-3.5 h-3.5" />
                          <span>Özel Hediye Paketi Talebi Mevcut</span>
                        </div>
                        {order.gift_note && (
                          <p className="text-[11px] italic text-stone-600">Not: "{order.gift_note}"</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">
                      Sipariş Edilen Ürünler
                    </h4>
                    <div className="divide-y divide-stone-100 bg-stone-50 rounded-xl p-3">
                      {order.items?.map((item, idx) => {
                        const slug = item.product_slug || item.product?.slug;
                        const productHref = slug
                          ? `/urun/${slug}`
                          : `/kategori/tum-urunler?ara=${encodeURIComponent(item.product_name)}`;
                        return (
                          <div key={idx} className="py-2 flex items-center justify-between text-xs gap-2">
                            <div className="min-w-0">
                              <a
                                href={productHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-semibold text-stone-900 hover:text-[#e60012] hover:underline transition"
                                title="Ürünü ayrı sekmede aç"
                              >
                                <span className="truncate">{item.product_name}</span>
                                <ExternalLink className="w-3 h-3 text-stone-400 shrink-0" />
                              </a>
                              {item.variant_name && (
                                <div className="text-[10px] text-stone-500">Seçenek: {item.variant_name}</div>
                              )}
                              <div className="text-[10px] text-stone-400">{item.quantity} Adet x {formatPrice(item.unit_price || item.price)}</div>
                            </div>
                            <span className="font-bold text-stone-900 shrink-0">{formatPrice(item.total_price || item.total)}</span>
                          </div>
                        );
                      })}

                      <div className="pt-2 flex justify-between font-bold text-stone-900">
                        <span>Toplam Tutar (KDV Dahil):</span>
                        <span className="text-[#e60012]">{formatPrice(order.total_amount)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              );
            })()}
          </>
        )}
      </div>
    </div>
  );
}

