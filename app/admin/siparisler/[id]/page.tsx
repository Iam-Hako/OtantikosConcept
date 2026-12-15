'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { 
  ArrowLeft, 
  Printer, 
  Save, 
  Truck, 
  Package, 
  Gift, 
  MapPin, 
  CreditCard, 
  FileText, 
  CheckCircle2,
  Clock,
  Tag,
  XCircle,
  AlertTriangle,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import { Order } from '@/lib/types/ecommerce';
import { DataService } from '@/lib/data/store-data';
import { actionUpdateOrderStatus, actionCancelOrder } from '@/app/actions/ecommerce-actions';
import {
  formatPrice,
  formatDate,
  formatOrderPaymentSummary,
  formatOrderStatusLabel,
  buildCargoTrackingExternalUrl
} from '@/lib/utils/format';
import { calculateItemsTotalDesi, calculateDhlShippingCost } from '@/lib/services/dhl-service';
import { toast } from 'sonner';

interface LiveTrackingState {
  statusDescription: string;
  estimatedDelivery?: string;
  events: Array<{ timestamp: string; location: string; description: string; statusCode?: string }>;
}

export default function OrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const orderId = params?.id as string;

  const [order, setOrder] = useState<Order | null>(null);
  const [status, setStatus] = useState<Order['status']>('siparis_alindi');
  const [trackingCarrier, setTrackingCarrier] = useState('DHL Kargo');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isCreatingDhl, setIsCreatingDhl] = useState(false);
  const [zplData, setZplData] = useState<string | null>(null);
  const [liveTracking, setLiveTracking] = useState<LiveTrackingState | null>(null);
  const [isCheckingTracking, setIsCheckingTracking] = useState(false);

  // Cancellation State
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [restockOnCancel, setRestockOnCancel] = useState(true);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    async function loadOrder() {
      const found = await DataService.getOrderById(orderId);
      if (found) {
        setOrder(found);
        setStatus(found.status);
        setTrackingCarrier(found.tracking_carrier || 'DHL Kargo');
        setTrackingNumber(found.tracking_number || '');
        setAdminNotes(found.admin_notes || '');
      }
    }
    if (orderId) loadOrder();
  }, [orderId]);

  const orderDesi = order ? (order.total_desi || calculateItemsTotalDesi(order.items || [])) : 1;
  const dhlEstimate = calculateDhlShippingCost(orderDesi);

  const handleCreateDhlShipment = async () => {
    if (!order) return;
    setIsCreatingDhl(true);
    try {
      const response = await fetch('/api/dhl/create-shipment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: order.id,
          order_number: order.order_number,
          weight_kg: orderDesi,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'DHL kargo kodu oluşturulamadı.');
      }
      setTrackingNumber(data.tracking_number);
      setTrackingCarrier('DHL Kargo');
      setStatus('kargoya_verildi');
      setOrder((prev) =>
        prev
          ? {
              ...prev,
              status: 'kargoya_verildi',
              tracking_number: data.tracking_number,
              tracking_carrier: 'DHL Kargo',
            }
          : null
      );
      if (data.zpl) {
        setZplData(data.zpl);
      }
      toast.success('DHL Kargo Takip Kodu ve 10×10 Barkod Oluşturuldu!', {
        description: `Takip No: ${data.tracking_number}`,
      });
    } catch (err: any) {
      toast.error(err.message || 'DHL kargo gönderisi oluşturulamadı.');
    } finally {
      setIsCreatingDhl(false);
    }
  };

  const handleDownloadZpl = () => {
    if (!trackingNumber) return;
    const content = zplData || `^XA^PW831^LL0959^FO50,50^A0N,40,40^FDOTANTIKOS CONCEPT - DHL eCom TR^FS^FO50,120^A0N,30,30^FDSiparis No: ${order?.order_number || ''}^FS^FO50,170^A0N,30,30^FDTakip No: ${trackingNumber}^FS^BY3,3,160^FO50,230^BCN,,Y,N^FD${trackingNumber}^FS^XZ`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `DHL_BARKOD_${order?.order_number || trackingNumber}.zpl`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('10×10 ZPL Barkod dosyası indirildi (Termal Yazıcı Uyumlu).');
  };

  const handleCheckLiveTracking = async (codeToCheck?: string) => {
    const code = (codeToCheck || trackingNumber).trim();
    if (!code) return;
    setIsCheckingTracking(true);
    try {
      const res = await fetch(`/api/dhl/track?tracking_number=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (res.ok && data?.statusDescription) {
        setLiveTracking({
          statusDescription: data.statusDescription,
          estimatedDelivery: data.estimatedDelivery,
          events: Array.isArray(data.events) ? data.events : [],
        });
      }
    } catch {
      // Ignore
    } finally {
      setIsCheckingTracking(false);
    }
  };

  useEffect(() => {
    if (order?.tracking_number) {
      handleCheckLiveTracking(order.tracking_number);
    }
  }, [order?.tracking_number]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;

    let cleanTracking = trackingNumber.trim();
    const effectiveStatus: Order['status'] =
      cleanTracking && (status === 'siparis_alindi' || status === 'hazirlaniyor')
        ? 'kargoya_verildi'
        : status;

    // If marking as 'kargoya_verildi' with DHL Kargo and no tracking number yet, attempt automatic DHL shipment creation
    if (
      effectiveStatus === 'kargoya_verildi' &&
      !cleanTracking &&
      trackingCarrier.toLowerCase().includes('dhl') &&
      order.delivery_type !== 'magaza_teslim'
    ) {
      setIsSaving(true);
      try {
        const dhlRes = await fetch('/api/dhl/create-shipment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: order.id,
            order_number: order.order_number,
            weight_kg: orderDesi,
          }),
        });
        const dhlJson = await dhlRes.json();
        if (!dhlRes.ok || !dhlJson.tracking_number) {
          toast.error(dhlJson.error || 'DHL kargo gönderisi oluşturulamadı. Takip numarasını manuel girebilirsiniz.');
          setIsSaving(false);
          return;
        }
        cleanTracking = String(dhlJson.tracking_number).trim();
        setTrackingNumber(cleanTracking);
        if (dhlJson.zpl) setZplData(dhlJson.zpl);
        toast.success('DHL gönderisi otomatik oluşturuldu!', {
          description: `Takip No: ${cleanTracking}`,
        });
      } catch {
        toast.error('DHL servisine bağlanılamadı. Takip numarasını manuel girerek kaydedebilirsiniz.');
        setIsSaving(false);
        return;
      }
    }

    setIsSaving(true);
    const res = await actionUpdateOrderStatus(
      order.id,
      effectiveStatus,
      cleanTracking,
      trackingCarrier,
      adminNotes
    );
    setIsSaving(false);

    if (res.success) {
      setStatus(effectiveStatus);
      setTrackingNumber(cleanTracking);
      setOrder((prev) =>
        prev
          ? {
              ...prev,
              status: effectiveStatus,
              tracking_number: cleanTracking || null,
              tracking_carrier: trackingCarrier || null,
              admin_notes: adminNotes || null,
            }
          : null
      );
      toast.success('Sipariş ve kargo bilgileri güncellendi!', {
        description: cleanTracking
          ? `Kargo Takip No (${trackingCarrier}): ${cleanTracking}`
          : 'Müşteri canlı sipariş takip çizelgesinde anında görüntülenecektir.',
      });
    } else {
      toast.error(res.error || 'Sipariş güncellenemedi.');
    }
  };

  const handleConfirmCancel = async () => {
    if (!order) return;
    setIsCancelling(true);
    try {
      const res = await actionCancelOrder(order.id, cancelReason, restockOnCancel);
      if (res.success) {
        setStatus('iptal_edildi');
        setOrder((prev) =>
          prev
            ? {
                ...prev,
                status: 'iptal_edildi',
                payment_status: 'refunded',
                admin_notes: cancelReason
                  ? `${prev.admin_notes ? prev.admin_notes + ' | ' : ''}İptal Nedeni: ${cancelReason}`
                  : prev.admin_notes,
              }
            : null
        );
        setIsCancelModalOpen(false);
        toast.success(`Sipariş #${order.order_number} başarıyla iptal edildi!`, {
          description: restockOnCancel ? 'Ürün stokları depoya otomatik olarak geri yüklendi.' : undefined,
        });
      } else {
        toast.error((res as any).error || (res as any).message || 'Sipariş iptal edilemedi.');
      }
    } catch {
      toast.error('İptal işlemi sırasında bir hata oluştu.');
    } finally {
      setIsCancelling(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (!order) {
    return <div className="p-8 text-center text-xs text-stone-500">Sipariş yükleniyor...</div>;
  }

  const paymentSummary = formatOrderPaymentSummary(order.payment_method, order.payment_status, order.created_at);

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-16">
      
      {/* Top Action Bar (hidden on print) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4 no-print">
        <div className="flex items-center gap-3">
          <Link href="/admin/siparisler" className="p-2.5 rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-100 min-h-[40px] flex items-center justify-center">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-serif font-black text-stone-900">
                Sipariş #{order.order_number}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  status === 'iptal_edildi'
                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {formatOrderStatusLabel(status)}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${paymentSummary.badgeClass}`}>
                {paymentSummary.label}
              </span>
            </div>
            <p className="text-xs text-stone-500">{formatDate(order.created_at)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {status !== 'iptal_edildi' && (
            <button
              type="button"
              onClick={() => {
                setCancelReason('');
                setRestockOnCancel(true);
                setIsCancelModalOpen(true);
              }}
              className="px-3.5 py-2.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 active:scale-95 font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 min-h-[40px] cursor-pointer"
              title="Siparişi İptal Et"
            >
              <XCircle className="w-4 h-4 text-rose-600" />
              <span>Siparişi İptal Et</span>
            </button>
          )}

          <Link
            href={`/admin/kargo-etiketi?alici=${encodeURIComponent(order.shipping_address?.full_name || '')}&tel=${encodeURIComponent(order.shipping_address?.phone || '')}&adres=${encodeURIComponent((order.shipping_address?.full_address || `${order.shipping_address?.district || ''} / ${order.shipping_address?.province || ''}`).trim())}&order=${encodeURIComponent(order.order_number)}`}
            className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-1.5 min-h-[40px]"
          >
            <Tag className="w-4 h-4" />
            <span>Kargo Etiketi Oluştur</span>
          </Link>

          <button
            onClick={handlePrint}
            className="px-4 py-2.5 bg-stone-900 hover:bg-stone-800 active:scale-95 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-1.5 min-h-[40px]"
          >
            <Printer className="w-4 h-4" />
            <span>Koli Fişi Yazdır</span>
          </button>
        </div>
      </div>

      {/* Cancelled Alert Banner */}
      {status === 'iptal_edildi' && (
        <div className="p-4 bg-rose-50 border-2 border-rose-200 rounded-2xl flex items-center gap-3 text-rose-900 no-print">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
          <div className="text-xs">
            <strong className="block font-bold">Bu sipariş iptal edilmiştir.</strong>
            <span>Ödeme durumu iade edilmiş ve ilgili ürün adetleri depoya geri yüklenmiştir.</span>
            {order.admin_notes && (
              <p className="mt-1 font-mono text-[11px] text-rose-700">{order.admin_notes}</p>
            )}
          </div>
        </div>
      )}

      {/* Admin Order Control Form (hidden on print) */}
      <form onSubmit={handleSave} className="bg-white p-4 sm:p-6 rounded-2xl border border-stone-200 shadow-2xs space-y-4 no-print">
        <h2 className="text-xs font-bold uppercase tracking-wider text-stone-900 border-b border-stone-100 pb-2">
          Sipariş Durumu & Kargo Takip Yönetimi
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-stone-700 mb-1">Sipariş Durumu</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Order['status'])}
              className="w-full text-base sm:text-xs p-3 bg-stone-50 border border-stone-300 rounded-xl font-bold text-stone-900"
            >
              <option value="siparis_alindi">1. Sipariş Alındı (Ödeme Onaylı)</option>
              <option value="hazirlaniyor">2. Hazırlanıyor / Paketleniyor</option>
              <option value="kargoya_verildi">3. Kargoya Verildi (Takip No ile)</option>
              <option value="teslim_edildi">4. Teslim Edildi</option>
              <option value="iptal_edildi">İptal Edildi</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-stone-700 mb-1">Kargo Firması</label>
            <select
              value={trackingCarrier}
              onChange={(e) => setTrackingCarrier(e.target.value)}
              className="w-full text-base sm:text-xs p-3 bg-stone-50 border border-stone-300 rounded-xl text-stone-900 font-semibold"
            >
              <option value="DHL Kargo">DHL Kargo (Resmi Anlaşmalı)</option>
              <option value="Yurtiçi Kargo">Yurtiçi Kargo</option>
              <option value="Aras Kargo">Aras Kargo</option>
              <option value="MNG Kargo">MNG Kargo</option>
              <option value="PTT Kargo">PTT Kargo</option>
              <option value="Eminönü Kurye">Eminönü Özel Kurye</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-stone-700 mb-1">Kargo Takip Numarası</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="Takip / barkod numarası giriniz..."
                className="w-full text-base sm:text-xs p-3 bg-stone-50 border border-stone-300 rounded-xl font-mono font-bold text-stone-900 focus:bg-white focus:border-amber-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCreateDhlShipment}
                disabled={isCreatingDhl}
                className="shrink-0 px-4 py-3 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5"
                title="DHL API ile otomatik gönderi oluştur ve barkod al"
              >
                <Truck className="w-4 h-4" />
                <span>{isCreatingDhl ? 'Hazırlanıyor...' : 'DHL Kodu Al'}</span>
              </button>
            </div>
            {trackingNumber && (
              <div className="mt-2 space-y-2 pt-2 border-t border-stone-200/60">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-stone-500 font-medium">Taşıyıcı: <strong className="text-stone-800">{trackingCarrier}</strong></span>
                    <a
                      href={buildCargoTrackingExternalUrl(trackingNumber, trackingCarrier)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-amber-700 hover:underline flex items-center gap-1"
                    >
                      <span>Kargo Canlı Takip ↗</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCheckLiveTracking()}
                      disabled={isCheckingTracking}
                      className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-[11px] rounded-lg transition inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${isCheckingTracking ? 'animate-spin' : ''}`} />
                      <span>Durumu Sorgula</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadZpl}
                    className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs rounded-lg transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
                    title="Termal yazıcılar için 10x10 ZPL barkod dosyasını indir"
                  >
                    <Printer className="w-3.5 h-3.5 text-amber-400" />
                    <span>10×10 ZPL Barkod İndir</span>
                  </button>
                </div>

                {liveTracking && (
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-[11px] space-y-1.5">
                    <div className="font-semibold text-stone-800">
                      Canlı Durum: <span className="text-emerald-700">{liveTracking.statusDescription}</span>
                    </div>
                    {liveTracking.events.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-stone-200">
                        {liveTracking.events.map((ev, i) => (
                          <div key={i} className="flex items-center justify-between text-[10px] text-stone-600">
                            <span>{ev.description}</span>
                            <span className="font-mono text-stone-400">{ev.location} • {formatDate(ev.timestamp)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* DHL Desi & Contracted Rate Card */}
            <div className="mt-2.5 p-3 bg-amber-50/80 border border-amber-200/80 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-amber-950">DHL eCom Tarife Hesabı:</span>
                <span className="px-2 py-0.5 bg-white border border-amber-300 rounded font-semibold text-amber-900">
                  {orderDesi} Desi (Faturalanan: {dhlEstimate.billableDesi} Desi)
                </span>
              </div>
              <div className="text-stone-700">
                <span>Anlaşmalı Maliyet: </span>
                <strong className="text-stone-900">₺{dhlEstimate.basePrice.toFixed(2)}</strong>
                <span className="text-stone-500 text-[11px] ml-1">(+KDV %20: ₺{dhlEstimate.totalWithKdv.toFixed(2)})</span>
              </div>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-stone-700 mb-1">Yönetici İç Operasyon Notu</label>
          <input
            type="text"
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            className="w-full text-base sm:text-xs p-3 bg-stone-50 border border-stone-300 rounded-xl text-stone-900"
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto px-6 py-3 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 min-h-[44px]"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Kaydediliyor...' : 'Durumu Canlı Güncelle'}</span>
          </button>
        </div>
      </form>

      {/* ========================================================= */}
      {/* 2. PRINTABLE PACKING SLIP (KOLİ / SİPARİŞ FİŞİ) */}
      {/* ========================================================= */}
      <div id="printable-slip" className="bg-white p-8 rounded-3xl border-2 border-dashed border-stone-300 shadow-sm space-y-6">
        
        {/* Slip Header */}
        <div className="flex items-center justify-between border-b-2 border-stone-900 pb-4">
          <div className="flex items-center gap-3">
            <div className="relative w-12 h-12 bg-stone-900 rounded-xl p-1 flex items-center justify-center">
              <Image src="/images/logo.webp" alt="Otantikos" width={44} height={44} className="object-contain" />
            </div>
            <div>
              <h2 className="font-serif font-black text-xl text-stone-900 tracking-tight">
                OTANTİKOS CONCEPT
              </h2>
              <p className="text-[10px] text-stone-500 uppercase font-bold tracking-widest">
                Eminönü Tahtakale Sevkiyat & Koli Fişi
              </p>
            </div>
          </div>

          <div className="text-right space-y-1">
            <div className="font-mono font-black text-lg text-stone-900">{order.order_number}</div>
            <div className="text-[11px] text-stone-500">{formatDate(order.created_at)}</div>
            <div className="text-[11px] font-bold text-stone-700">
              Ödeme: {paymentSummary.label}
            </div>
            {(trackingNumber || order.tracking_number) && (
              <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px]">
                <Truck className="w-3.5 h-3.5 text-amber-700" />
                <span className="font-semibold">{trackingCarrier || order.tracking_carrier || 'DHL Kargo'}:</span>
                <strong className="font-mono font-black">{trackingNumber || order.tracking_number}</strong>
              </div>
            )}
          </div>
        </div>

        {/* Sender & Recipient Columns */}
        <div className="grid grid-cols-2 gap-6 text-xs bg-stone-50 p-4 rounded-xl border border-stone-200">
          
          {/* Sender */}
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold text-stone-400 block">Gönderici Firma</span>
            <div className="font-bold text-stone-900">Otantikos Concept</div>
            <div className="text-stone-600">Tahtakale Tanburacı Han</div>
            <div className="text-stone-600">Eminönü / Fatih / İSTANBUL</div>
            <div className="text-stone-500">Tel: +90 (537) 467 65 90</div>
          </div>

          {/* Recipient */}
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold text-stone-400 block">Alıcı Müşteri & Teslimat</span>
            <div className="font-bold text-stone-900 text-sm">{order.shipping_address?.full_name || order.guest_name || 'Müşteri'}</div>
            <div className="text-stone-700 font-medium">
              {order.shipping_address?.province || ''} {order.shipping_address?.district ? `/ ${order.shipping_address.district}` : ''}
            </div>
            <div className="text-stone-600">{order.shipping_address?.full_address || 'Adres detayı belirtilmedi'}</div>
            <div className="text-stone-900 font-bold">Tel: {order.shipping_address?.phone || order.guest_phone || '-'}</div>
          </div>

        </div>

        {/* Packing Itemized List */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900 mb-2">
            Paket İçeriği & Ürün Listesi
          </h3>
          <table className="w-full text-left text-xs border border-stone-200 rounded-xl overflow-hidden">
            <thead className="bg-stone-100 text-stone-700 font-bold text-[11px] border-b border-stone-200">
              <tr>
                <th className="p-2.5">Sıra</th>
                <th className="p-2.5">Ürün Adı</th>
                <th className="p-2.5">Varyant / Seçenek</th>
                <th className="p-2.5 text-center">Adet</th>
                <th className="p-2.5 text-right">Birim Fiyat</th>
                <th className="p-2.5 text-right">Tutar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {order.items?.map((item, idx) => {
                const resolvedSlug = item.product_slug || item.product?.slug;
                const productHref = resolvedSlug
                  ? `/urun/${resolvedSlug}`
                  : `/kategori/tum-urunler?ara=${encodeURIComponent(item.product_name)}`;
                return (
                  <tr key={idx}>
                    <td className="p-2.5 text-stone-500">{idx + 1}</td>
                    <td className="p-2.5 font-semibold text-stone-900">
                      <a
                        href={productHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-stone-900 hover:text-[#e60012] hover:underline transition"
                        title="Ürünü ayrı sekmede aç"
                      >
                        <span>{item.product_name}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-stone-400 shrink-0 no-print" />
                      </a>
                    </td>
                    <td className="p-2.5 text-stone-600">{item.variant_name || '-'}</td>
                    <td className="p-2.5 text-center font-bold text-stone-900">{item.quantity}</td>
                    <td className="p-2.5 text-right text-stone-600">{formatPrice(item.price)}</td>
                    <td className="p-2.5 text-right font-bold text-stone-900">{formatPrice(item.total)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-stone-50 font-bold text-xs border-t border-stone-200">
              <tr>
                <td colSpan={5} className="p-2.5 text-right">Genel Toplam (KDV Dahil):</td>
                <td className="p-2.5 text-right text-sm text-stone-900">{formatPrice(order.total_amount)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Gift Note Banner on Packing Slip */}
        {order.has_gift_wrap && (
          <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-xl text-xs space-y-1">
            <div className="flex items-center gap-2 font-bold text-amber-900 text-sm">
              <Gift className="w-4 h-4 text-amber-700" />
              <span>DİKKAT: ÖZEL HEDİYE PAKETİ YAPILACAK</span>
            </div>
            {order.gift_note && (
              <p className="italic text-stone-700 bg-white p-2 rounded border border-amber-200">
                "{order.gift_note}"
              </p>
            )}
          </div>
        )}

        {/* Packing Sign-off Footer */}
        <div className="pt-4 border-t border-stone-300 flex items-center justify-between text-[11px] text-stone-500">
          <div>
            <span>Paketleyen Yetkili: __________________</span>
          </div>
          <div>
            <span>Kontrol / İmza: __________________</span>
          </div>
          <div>
            <span>Otantikos Tahtakale Depo</span>
          </div>
        </div>

      </div>

      {/* CANCELLATION CONFIRMATION MODAL */}
      {isCancelModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
            
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                </div>
                <h3 className="font-black text-sm text-stone-900">Siparişi İptal Et</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCancelModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3 bg-stone-50 rounded-xl space-y-1.5 text-xs text-stone-700">
              <div className="flex justify-between">
                <span className="text-stone-400">Sipariş No:</span>
                <strong className="font-mono text-stone-900">{order.order_number}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Müşteri:</span>
                <span className="font-semibold text-stone-900">{order.shipping_address?.full_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Tutar:</span>
                <strong className="text-orange-700">{formatPrice(order.total_amount)}</strong>
              </div>
            </div>

            {/* Quick Reason Presets */}
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-stone-700">İptal Nedeni</label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Müşteri Talebi / Vazgeçti',
                  'Yönetici Test Siparişi',
                  'Hatalı Sipariş',
                  'Stok Yetersizliği',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCancelReason(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition border cursor-pointer ${
                      cancelReason === preset
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Özel iptal açıklaması yazabilirsiniz..."
                className="w-full text-xs p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:bg-white focus:outline-none"
              />
            </div>

            {/* Restock Checkbox */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="detailRestockCheckbox"
                checked={restockOnCancel}
                onChange={(e) => setRestockOnCancel(e.target.checked)}
                className="w-4 h-4 text-orange-600 rounded border-stone-300 focus:ring-orange-500 cursor-pointer"
              />
              <label htmlFor="detailRestockCheckbox" className="text-xs font-semibold text-stone-800 cursor-pointer select-none">
                Siparişteki ürün adetlerini depoya otomatik geri yükle (Stok İadesi)
              </label>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsCancelModalOpen(false)}
                className="w-1/3 py-2.5 border border-stone-300 hover:bg-stone-50 text-stone-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isCancelling}
                onClick={handleConfirmCancel}
                className="w-2/3 py-2.5 bg-rose-600 hover:bg-rose-700 active:scale-95 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>{isCancelling ? 'İptal Ediliyor...' : 'Siparişi İptal Et'}</span>
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
