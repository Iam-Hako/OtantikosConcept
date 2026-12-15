'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { 
  ShieldCheck, 
  Truck, 
  Store, 
  CreditCard, 
  Lock, 
  Check, 
  ArrowLeft, 
  Gift, 
  FileText,
  AlertCircle,
  Sparkles,
  X,
  MessageCircle,
  Clock,
  ArrowRight,
  Bell,
  CheckCircle2,
  Phone,
  MapPin
} from 'lucide-react';
import { useCart } from '@/lib/store/cart-store';
import { productUnitPrice, trackMetaEvent } from '@/lib/meta/pixel';
import { useAuth } from '@/lib/store/auth-context';
import { TURKISH_PROVINCES } from '@/lib/data/provinces-and-districts';
import { DataService } from '@/lib/data/store-data';
import { UserAddress } from '@/lib/types/ecommerce';
import { formatPrice, safeDecodeURIComponent } from '@/lib/utils/format';
import { toast } from 'sonner';
import TurkishAddressSelector from '@/components/TurkishAddressSelector';
import { CouponInput } from '@/components/CouponInput';

// Online sales active flag (can be toggled via NEXT_PUBLIC_ONLINE_SALES_ACTIVE in .env.local)
const isOnlineSalesActive = process.env.NEXT_PUBLIC_ONLINE_SALES_ACTIVE === 'true';

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams?.get('error');

  const { user, isAdmin } = useAuth();
  const {
    items,
    subtotal,
    shippingFee,
    totalDesi,
    billableDesi,
    giftWrapFee,
    hasGiftWrap,
    giftNote,
    deliveryType,
    setDeliveryType,
    appliedCoupon,
    discountAmount,
    total,
    kdvAmount,
    clearCart,
  } = useCart();

  // Meta: ödeme sayfasına girildiğinde bir kez InitiateCheckout
  const initiateCheckoutSentRef = useRef(false);
  useEffect(() => {
    if (initiateCheckoutSentRef.current || items.length === 0) return;
    initiateCheckoutSentRef.current = true;
    const contents = items.map((it) => ({
      id: it.product.id,
      quantity: it.quantity,
      item_price: Number(productUnitPrice(it.product, it.variant).toFixed(2)),
    }));
    trackMetaEvent('InitiateCheckout', {
      content_type: 'product',
      content_ids: contents.map((c) => c.id),
      contents,
      num_items: contents.reduce((a, c) => a + c.quantity, 0),
      value: Number(Number(total).toFixed(2)),
    });
  }, [items, total]);

  // Pre-launch email notification state
  const [notifyEmail, setNotifyEmail] = useState(user?.email || '');
  const [isNotified, setIsNotified] = useState(false);

  // Step & Modal state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [paymentMethod, setPaymentMethod] = useState<'iyzico' | 'magaza_nakit' | 'admin_test'>('iyzico');
  const [isIyzicoModalOpen, setIsIyzicoModalOpen] = useState(false);
  const [iyzicoHtml, setIyzicoHtml] = useState('');
  const iyzicoContainerRef = useRef<HTMLDivElement>(null);

  // Default to admin_test when online sales are pre-launch and an admin is logged in
  useEffect(() => {
    if (!isOnlineSalesActive && (isAdmin || user?.role === 'admin')) {
      setPaymentMethod((prev) => (prev === 'iyzico' ? 'admin_test' : prev));
    }
  }, [isAdmin, user?.role]);

  // Sync user profile fields when auth resolves
  useEffect(() => {
    if (user) {
      setFullName((prev) => prev || user.full_name || '');
      setEmail((prev) => prev || user.email || '');
      setPhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  // Address & Contact state
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');

  const handlePhoneChange = (val: string) => {
    const raw = val.replace(/\D/g, '');
    if (!raw) {
      setPhone('');
      return;
    }
    const digits = raw.startsWith('0') ? raw.slice(0, 11) : ('0' + raw).slice(0, 11);
    if (digits.length <= 4) {
      setPhone(digits);
    } else if (digits.length <= 7) {
      setPhone(`${digits.slice(0, 4)} ${digits.slice(4)}`);
    } else if (digits.length <= 9) {
      setPhone(`${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`);
    } else {
      setPhone(`${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)}`);
      if (typeof window !== 'undefined' && digits.length === 11) {
        localStorage.setItem('otantikos_customer_phone', digits);
      }
    }
  };
  const [province, setProvince] = useState('İstanbul');
  const [district, setDistrict] = useState('Fatih');
  const [neighborhood, setNeighborhood] = useState('');
  const [street, setStreet] = useState('');
  const [buildingNo, setBuildingNo] = useState('');
  const [apartmentNo, setApartmentNo] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [courierNote, setCourierNote] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<UserAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);

  useEffect(() => {
    async function loadAddresses() {
      try {
        const addrs = await DataService.getUserAddresses(user?.id || 'guest');
        setSavedAddresses(addrs);
        if (addrs.length > 0) {
          const defaultAddr = addrs.find((a) => a.is_default) || addrs[0];
          setSelectedAddressId(defaultAddr.id);
          setFullName(defaultAddr.full_name);
          setPhone(defaultAddr.phone);
          setProvince(defaultAddr.province);
          setDistrict(defaultAddr.district);
          setNeighborhood(defaultAddr.neighborhood || '');
          setFullAddress(defaultAddr.address_detail);
          setPostalCode(defaultAddr.postal_code || '');
        }
      } catch {}
    }
    loadAddresses();
  }, [user?.id]);

  // Invoice state
  const [invoiceType, setInvoiceType] = useState<'individual' | 'corporate'>('individual');
  const [identityNumber, setIdentityNumber] = useState('');
  const [companyTitle, setCompanyTitle] = useState('');
  const [taxOffice, setTaxOffice] = useState('');
  const [taxNumber, setTaxNumber] = useState('');

  // Legal approvals
  const [acceptDistanceSales, setAcceptDistanceSales] = useState(true);
  const [acceptPreInfo, setAcceptPreInfo] = useState(true);
  const [acceptKvkk, setAcceptKvkk] = useState(true);

  // Catch URL errors from iyzico callback
  useEffect(() => {
    if (urlError) {
      toast.error(safeDecodeURIComponent(urlError), { duration: 6000 });
    }
  }, [urlError]);

  // Handle iyzico checkout form script injection
  useEffect(() => {
    if (isIyzicoModalOpen && iyzicoHtml && iyzicoContainerRef.current) {
      try {
        iyzicoContainerRef.current.innerHTML = '';
        const range = document.createRange();
        range.selectNode(iyzicoContainerRef.current);
        const fragment = range.createContextualFragment(iyzicoHtml);
        iyzicoContainerRef.current.appendChild(fragment);
      } catch (err) {
        console.error('iyzico script execution error:', err);
      }
    }
  }, [isIyzicoModalOpen, iyzicoHtml]);

  // Handle pre-launch email submission
  const handleNotifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyEmail.trim() || !notifyEmail.includes('@')) {
      toast.error('Lütfen geçerli bir e-posta adresi giriniz.');
      return;
    }
    setIsNotified(true);
    toast.success('Bildirim kaydınız alındı! Satışlar başladığında ilk size haber vereceğiz.');
  };

  // Build prefilled WhatsApp message with selected cart items (strictly in-stock and published items)
  const inStockCartItems = items.filter((it) => {
    const isMasterStock = Number(it.product.stock) > 0;
    const isVarStock = it.variant ? Number(it.variant.stock) > 0 : true;
    return isMasterStock && isVarStock && it.product.is_published !== false;
  });

  const whatsappCartMessage = encodeURIComponent(
    `Merhaba Otantikos Concept, sepetimdeki şu ürünler için sipariş vermek istiyorum:\n\n` +
    inStockCartItems.map((it) => `• ${it.product.name} ${it.variant ? `(${it.variant.value})` : ''} - ${it.quantity} Adet (${formatPrice((it.variant?.price_override ?? it.product.price) * it.quantity)})`).join('\n') +
    `\n\nAra Toplam: ${formatPrice(subtotal)}\nToplam Tutar: ${formatPrice(total)}\n\nSiparişim için yardımcı olabilir misiniz?`
  );

  // Active district list based on selected province
  const currentDistricts = TURKISH_PROVINCES.find((p) => p.name === province)?.districts || [];

  const handleProvinceChange = (newProvince: string) => {
    setProvince(newProvince);
    const found = TURKISH_PROVINCES.find((p) => p.name === newProvince);
    if (found && found.districts.length > 0) {
      setDistrict(found.districts[0]);
    }
  };

  const handleCompleteOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isSubmittingRef.current || isSubmitting) {
      return;
    }

    if (items.length === 0) {
      toast.error('Sepetiniz boş.');
      router.push('/kategori/tum-urunler');
      return;
    }

    if (!acceptDistanceSales || !acceptPreInfo || !acceptKvkk) {
      toast.error('Lütfen Mesafeli Satış Sözleşmesi ve Yasal Onayları kabul ediniz.');
      return;
    }

    if (!fullName.trim() || !phone.trim() || !email.trim()) {
      toast.error('Lütfen ad, soyad, telefon ve e-posta alanlarını doldurunuz.');
      return;
    }

    // Telefon Numarası Doğrulaması (Eksik veya hatalı numara girişini kesinlikle engeller)
    const cleanPhoneDigits = phone.replace(/\D/g, '');
    const isValidTrPhone =
      (cleanPhoneDigits.length === 11 && cleanPhoneDigits.startsWith('05')) ||
      (cleanPhoneDigits.length === 10 && cleanPhoneDigits.startsWith('5')) ||
      (cleanPhoneDigits.length === 12 && cleanPhoneDigits.startsWith('905'));

    if (!isValidTrPhone) {
      toast.error('Lütfen 11 haneli geçerli ve eksiksiz bir cep telefonu giriniz (Örn: 0554 XXX XX XX).');
      return;
    }

    if (deliveryType !== 'magaza_teslim') {
      const hasCompleteSavedAddress = Boolean(selectedAddressId && fullAddress.trim().length >= 8);
      if (!province || !district || (!neighborhood && !hasCompleteSavedAddress)) {
        toast.error('Lütfen İl, İlçe ve Mahalle seçimlerinizi tamamlayınız.');
        return;
      }
      if (!hasCompleteSavedAddress && (!street || !street.trim())) {
        toast.error('Lütfen Cadde veya Sokak bilginizi seçiniz / giriniz.');
        return;
      }
      if (!hasCompleteSavedAddress && (!buildingNo || !buildingNo.trim())) {
        toast.error('Lütfen Bina / Kapı No bilginizi giriniz.');
        return;
      }
      if (!fullAddress.trim() || fullAddress.trim().length < 8) {
        toast.error('Lütfen açık teslimat adresinizi eksiksiz giriniz.');
        return;
      }
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      // 1. Race Condition Inventory Check (Strict Zero-Stock Prevention)
      const allProducts = await DataService.getProducts();
      for (const item of items) {
        const prod = allProducts.find((p) => p.id === item.product.id);
        if (!prod || prod.is_active === false) {
          toast.error(`"${item.product.name}" satıştan kaldırılmıştır. Lütfen sepetinizden çıkarınız.`);
          setIsSubmitting(false);
          return;
        }

        if (prod.is_published === false && deliveryType !== 'magaza_teslim') {
          toast.error(`"${item.product.name}" online kargo gönderimine kapalıdır (yalnızca mağazadan teslim alınabilir).`);
          setIsSubmitting(false);
          return;
        }

        if (Number(prod.stock) <= 0) {
          toast.error(`Üzgünüz, "${item.product.name}" tükenmiştir ve satın alınamaz! Lütfen sepetinizden çıkarınız.`);
          setIsSubmitting(false);
          return;
        }

        let availStock = Number(prod.stock);
        if (item.variant) {
          const liveVariant = prod.variants?.find((v) => v.id === item.variant?.id || v.value === item.variant?.value);
          const varStock = liveVariant ? Number(liveVariant.stock) : 0;
          availStock = Math.min(availStock, varStock);
        }

        if (availStock < item.quantity || availStock <= 0) {
          toast.error(`Üzgünüz, "${item.product.name}${item.variant ? ' (' + item.variant.value + ')' : ''}" için yeterli stok bulunamadı! (Mevcut: ${Math.max(0, availStock)} adet)`);
          setIsSubmitting(false);
          return;
        }
      }

      const orderPayloadItems = items.map((i) => ({
        product_id: i.product.id,
        variant_id: i.variant?.id || null,
        quantity: Math.floor(Math.max(1, i.quantity)),
      }));

      const addressData = {
        full_name: fullName.trim(),
        phone: phone.trim(),
        province,
        district,
        neighborhood,
        street,
        building_no: buildingNo,
        apartment_no: apartmentNo,
        address_detail: deliveryType === 'magaza_teslim' ? 'Tahtakale Eminönü Mağaza Teslim' : fullAddress.trim(),
        full_address: deliveryType === 'magaza_teslim' ? 'Tahtakale Eminönü Mağaza Teslim' : fullAddress.trim(),
        zip_code: postalCode.trim(),
        courier_note: courierNote.trim() || undefined,
        invoice_type: invoiceType,
        identity_number: identityNumber.trim(),
        company_title: companyTitle.trim(),
        tax_office: taxOffice.trim(),
        tax_number: taxNumber.trim(),
      };

      // 2A. iyzico Payment Flow
      if (paymentMethod === 'iyzico') {
        const response = await fetch('/api/iyzico/initialize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: orderPayloadItems,
            delivery_type: deliveryType,
            has_gift_wrap: hasGiftWrap,
            gift_note: giftNote ? giftNote.trim().slice(0, 500) : '',
            shipping_address: addressData,
            billing_address: addressData,
            user_id: user?.id || null,
            guest_email: email.trim().toLowerCase(),
            guest_name: fullName.trim(),
            guest_phone: phone.trim(),
            identity_number: identityNumber.trim() || '11111111111',
            coupon_code: appliedCoupon?.code || null,
          }),
        });

        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'iyzico ödeme formu başlatılamadı.');
        }

        if (result.isPreLaunch) {
          router.push('/yakinda');
          return;
        }

        // iyzico'nun barındırdığı ödeme sayfasına yönlendir. Sayfa içine gömülen form
        // (özellikle iPhone Safari'de 3D Secure adımında) yarıda kalabiliyor ve sipariş
        // "Ödeme bekleniyor" durumunda asılı kalıyordu. Gömülü form yalnızca yedek.
        if (result.paymentPageUrl && !result.isSimulated) {
          window.location.href = result.paymentPageUrl;
          return;
        } else if (result.checkoutFormContent) {
          setIyzicoHtml(result.checkoutFormContent);
          setIsIyzicoModalOpen(true);
        } else {
          router.push('/yakinda');
        }
      } 
      // 2B. Admin Test Order (No credit card, real order created)
      else if (paymentMethod === 'admin_test') {
        const response = await fetch('/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: orderPayloadItems,
            delivery_type: deliveryType,
            has_gift_wrap: hasGiftWrap,
            gift_note: giftNote ? giftNote.trim().slice(0, 500) : '',
            shipping_address: addressData,
            billing_address: addressData,
            user_id: user?.id || null,
            guest_email: email.trim().toLowerCase(),
            guest_name: fullName.trim(),
            guest_phone: phone.trim(),
            payment_method: 'admin_test',
            is_admin_test: true,
            coupon_code: appliedCoupon?.code || null,
          }),
        });

        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'Yönetici test siparişi oluşturulamadı.');
        }

        clearCart();
        toast.success('🧪 Yönetici test siparişi başarıyla oluşturuldu!', {
          description: 'Sipariş paneline ve kargo takip sistemine canlı olarak işlendi.',
        });
        router.push(`/odeme/basarili?order_number=${result.order_number}&email=${encodeURIComponent(email)}`);
      }
      // 2C. Direct Store Delivery Cash/POS
      else {
        const response = await fetch('/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: orderPayloadItems,
            delivery_type: 'magaza_teslim',
            has_gift_wrap: hasGiftWrap,
            gift_note: giftNote ? giftNote.trim().slice(0, 500) : '',
            shipping_address: addressData,
            billing_address: addressData,
            user_id: user?.id || null,
            guest_email: email.trim().toLowerCase(),
            guest_name: fullName.trim(),
            guest_phone: phone.trim(),
            coupon_code: appliedCoupon?.code || null,
          }),
        });

        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'Sipariş oluşturulamadı.');
        }

        clearCart();
        toast.success('Siparişiniz mağazadan teslim alınmak üzere oluşturuldu!');
        router.push(`/odeme/basarili?order_number=${result.order_number}&email=${encodeURIComponent(email)}`);
      }
    } catch (err: any) {
      toast.error(err.message || 'Ödeme işlemi sırasında bir hata oluştu.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="bg-white min-h-[70vh] flex items-center justify-center">
        <div className="w-full max-w-[1840px] mx-auto px-4 py-20 text-center space-y-4">
          <h2 className="text-xl font-bold text-stone-900">Sepetiniz Boş</h2>
          <p className="text-xs text-stone-500 max-w-sm mx-auto">
            Sepetinize henüz ürün eklemediniz. Tahtakale özgün koleksiyonumuzu hemen keşfedebilirsiniz.
          </p>
          <Link href="/kategori/tum-urunler" className="inline-flex px-5 py-2.5 bg-[#e60012] hover:bg-[#c90010] text-white text-xs font-bold rounded-xl transition shadow-xs">
            Ürünlere Göz Atın
          </Link>
        </div>
      </div>
    );
  }

  // =========================================================================
  // PRE-LAUNCH SCREEN: DISPLAYED WHEN ONLINE SALES ARE PREPARING
  // =========================================================================
  if (!isOnlineSalesActive && !isAdmin && user?.role !== 'admin') {
    return (
      <div className="bg-white min-h-screen">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 pb-24 lg:pb-16 text-center">
          
          {/* Top Breadcrumb / Back Link */}
          <div className="flex items-center justify-between border-b border-stone-200 pb-4">
            <Link href="/sepet" className="inline-flex items-center gap-2 text-xs font-semibold text-stone-600 hover:text-[#e60012] transition">
              <ArrowLeft className="w-4 h-4" />
              <span>Sepete Geri Dön</span>
            </Link>
            <div className="flex items-center gap-2 text-xs text-stone-500">
              <Lock className="w-3.5 h-3.5 text-emerald-600" />
              <span>256-Bit SSL & iyzico Sanal POS Hazırlığı</span>
            </div>
          </div>

          {/* Hero Announcement */}
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-50 text-[#e60012] border border-red-200 text-xs font-bold">
              <Clock className="w-3.5 h-3.5 text-[#e60012]" />
              <span>Geri Sayım Başladı • Altyapı Hazırlığı Sürüyor</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-serif font-black text-stone-900 leading-tight">
              Online Satışlarımız Çok Yakında Başlıyor!
            </h1>

            <p className="text-xs sm:text-sm text-stone-600 max-w-xl mx-auto leading-relaxed">
              Otantikos Concept Eminönü Tahtakale koleksiyonumuz için doğrudan kredi kartı ve <strong>iyzico Sanal POS</strong> satış altyapımız tamamlanmak üzeredir. Çok yakında tüm Türkiye&apos;ye 3D Secure güvenli ödeme ve taksit seçenekleriyle online sipariş alımına başlıyoruz.
            </p>
          </div>

          {/* Official iyzico Logo Band */}
          <div className="p-4 sm:p-5 bg-stone-50 rounded-3xl border border-stone-200 shadow-2xs max-w-xl mx-auto space-y-2">
            <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">
              BDDK Lisanslı iyzico Sanal POS Entegrasyonu
            </span>
            <div className="relative h-7 w-60 max-w-full mx-auto opacity-90">
              <Image
                src="/images/iyzico/logo_band_colored.svg"
                alt="iyzico, Visa, MasterCard, Troy"
                fill
                className="object-contain"
              />
            </div>
            <p className="text-[10px] text-stone-400">
              256-Bit SSL Sertifikası • 3D Secure SMS Koruması • Tüm Banka Kartlarına Taksit İmkanı
            </p>
          </div>

          {/* Selected Cart Items Mini Preview (Customer's Cart is Safe!) */}
          <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 max-w-xl mx-auto text-left space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-bold text-xs uppercase tracking-wider text-stone-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#e60012]" />
                <span>Seçtiğiniz Ürünler ({items.length} Kalem)</span>
              </h3>
              <span className="text-xs font-black text-[#e60012]">{formatPrice(