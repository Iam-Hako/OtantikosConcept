import { NextResponse } from 'next/server';
import { DataService } from '@/lib/data/store-data';
import { generateOrderNumber } from '@/lib/utils/format';
import { initializeIyzicoCheckoutForm, isIyzicoConfigured } from '@/lib/services/iyzico-service';
import { calculateDynamicShippingFee } from '@/lib/services/dhl-service';
import { CouponService } from '@/lib/services/coupon-service';
import { applyRateLimit } from '@/lib/security/rate-limit';
import { getAuthenticatedSessionUser } from '@/lib/supabase/auth-guard';
import { saveMetaOrderContext } from '@/lib/meta/order-events';

const ALLOWED_HOSTS = ['www.otantikosconcept.com', 'otantikosconcept.com', 'localhost:3000', '127.0.0.1:3000'];

export async function POST(request: Request) {
  try {
    // 1. Rate Limiting: Max 20 payment initialize requests per minute per IP
    const rateLimitResponse = applyRateLimit(request, {
      actionName: 'iyzico-init',
      limit: 20,
      windowSeconds: 60,
      errorMessage: 'Çok sık ödeme başlatma isteği yapıldı. Lütfen biraz bekleyiniz.',
    });
    if (rateLimitResponse) return rateLimitResponse;

    const body = await request.json();
    const {
      items,
      shipping_address,
      billing_address,
      delivery_type,
      has_gift_wrap,
      gift_note,
      guest_email,
      guest_name,
      guest_phone,
      identity_number,
      coupon_code,
    } = body;

    const isOnlineSalesActive = process.env.NEXT_PUBLIC_ONLINE_SALES_ACTIVE === 'true';
    if (!isOnlineSalesActive || !isIyzicoConfigured) {
      return NextResponse.json({
        success: true,
        isPreLaunch: true,
        message: 'Online kredi kartı satışlarımız geçici olarak devre dışıdır.',
      });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Sepetiniz boş.' }, { status: 400 });
    }

    if (!shipping_address || !shipping_address.full_name || !shipping_address.phone || !shipping_address.province) {
      return NextResponse.json({ error: 'Lütfen teslimat adresinizi eksiksiz giriniz.' }, { status: 400 });
    }

    // 1. Fetch fresh products from server single source of truth
    const allProducts = await DataService.getProducts();

    // 2. Verify items, stock, and calculate subtotal on server
    const verifiedItems = [];
    let calculatedSubtotal = 0;

    for (const item of items) {
      if (!item.product_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 500) {
        return NextResponse.json({ error: 'Geçersiz ürün adedi veya parametresi.' }, { status: 400 });
      }

      const prod = allProducts.find((p) => p.id === item.product_id);
      if (!prod) {
        return NextResponse.json({ error: `Ürün sistemde bulunamadı: ${item.product_name || item.product_id}` }, { status: 404 });
      }

      // Check Active and Published Status
      if (prod.is_active === false) {
        return NextResponse.json({ error: `"${prod.name}" satıştan kaldırılmıştır.` }, { status: 400 });
      }
      if (prod.is_published === false) {
        return NextResponse.json({ error: `"${prod.name}" online satışa kapalıdır (yalnızca mağaza içi satış).` }, { status: 400 });
      }

      // 1. Strict Product Master Stock Check
      if (Number(prod.stock) <= 0) {
        return NextResponse.json({ error: `Ürün tükendi: ${prod.name}` }, { status: 409 });
      }

      let verifiedUnitPrice = Number(prod.price);
      let variantName = null;

      // 2. Strict Variant & Quantity Stock Check
      if (prod.variants && prod.variants.length > 0) {
        if (!item.variant_id) {
          return NextResponse.json({ error: `Lütfen ürün için geçerli bir seçenek belirleyiniz: ${prod.name}` }, { status: 400 });
        }
        const v = prod.variants.find((vr) => vr.id === item.variant_id);
        if (!v || v.is_active === false) {
          return NextResponse.json({ error: `Seçilen varyant bulunamadı veya satışta değil: ${prod.name}` }, { status: 400 });
        }
        const variantStock = Number(v.stock);
        const effectiveStock = Math.min(Number(prod.stock), variantStock);

        if (effectiveStock <= 0 || item.quantity > effectiveStock) {
          return NextResponse.json({
            error: `Yetersiz stok: ${prod.name} (${v.value || 'Seçenek'}) - Kalan: ${Math.max(0, effectiveStock)}`
          }, { status: 409 });
        }
        if (v.price_override !== undefined && v.price_override !== null) {
          verifiedUnitPrice = Number(v.price_override);
        }
        variantName = `${v.name}: ${v.value}`;
      } else {
        if (Number(prod.stock) < item.quantity) {
          return NextResponse.json({ error: `Yetersiz stok: ${prod.name} - Kalan: ${prod.stock}` }, { status: 409 });
        }
      }

      if (isNaN(verifiedUnitPrice) || verifiedUnitPrice <= 0) {
        return NextResponse.json({ error: `Ürün fiyatı geçersiz: ${prod.name}` }, { status: 400 });
      }

      const itemTotal = verifiedUnitPrice * item.quantity;
      calculatedSubtotal += itemTotal;

      const prodDesi = Number((prod as any).desi || (prod as any).weight_kg) || 1;

      verifiedItems.push({
        product_id: prod.id,
        product_name: prod.name,
        variant_id: item.variant_id || null,
        variant_name: variantName || item.variant_name || null,
        price: verifiedUnitPrice,
        quantity: item.quantity,
        total: itemTotal,
        desi: prodDesi,
      });
    }

    const dynamicShipping = calculateDynamicShippingFee(verifiedItems, delivery_type);
    const verifiedShippingFee = dynamicShipping.shippingFee;
    const verifiedGiftWrapFee = has_gift_wrap ? 50 : 0;

    // Server-side strict coupon verification
    let verifiedDiscountAmount = 0;
    let appliedCouponCode: string | null = null;
    let appliedCouponIsFreeShipping = false;

    const sessionUser = await getAuthenticatedSessionUser();

    if (coupon_code && typeof coupon_code === 'string') {
      const couponValidation = await CouponService.validateCoupon(coupon_code, calculatedSubtotal, {
        userId: sessionUser?.id || null,
        email: sessionUser?.email || guest_email || null,
        shippingFee: verifiedShippingFee,
      });
      if (!couponValidation.valid) {
        // Sessizce kuponsuz devam etmek müşteriyi şaşırtır: ödeme ekranında beklediğinden yüksek tutar görür.
        return NextResponse.json({ error: couponValidation.message, coupon_error: true }, { status: 400 });
      }
      verifiedDiscountAmount = couponValidation.discountAmount;
      appliedCouponCode = couponValidation.coupon?.code || coupon_code.trim().toUpperCase();
      appliedCouponIsFreeShipping = couponValidation.coupon?.discount_type === 'free_shipping';
    }

    // Kupon indirimi ürün toplamından düşülür; "ücretsiz kargo" kuponu kargo ücreti kadar indirim yapar.
    const verifiedTotalAmount = Math.max(0, calculatedSubtotal + verifiedShippingFee - verifiedDiscountAmount) + verifiedGiftWrapFee;

    const orderNumber = generateOrderNumber();

    // Create order with pending payment status first
    const order = await DataService.createOrder({
      order_number: orderNumber,
      user_id: sessionUser?.id || null,
      guest_email: guest_email || sessionUser?.email || null,
      guest_name: guest_name || shipping_address.full_name,
      guest_phone: guest_phone || shipping_address.phone,
      total_amount: verifiedTotalAmount,
      shipping_fee: verifiedShippingFee,
      total_desi: dynamicShipping.totalDesi,
      gift_wrap_fee: verifiedGiftWrapFee,
      has_gift_wrap: Boolean(has_gift_wrap),
      gift_note: gift_note ? String(gift_note).slice(0, 500) : '',
      delivery_type: dynamicShipping.isPickup ? 'magaza_teslim' : 'kargo',
      shipping_address,
      billing_address: billing_address || shipping_address,
      items: verifiedItems,
      coupon_code: appliedCouponCode,
      discount_amount: verifiedDiscountAmount,
      payment_status: 'pending',
    });

    // Meta Conversions API için müşteri bağlamını sakla (onay yoksa Purchase gönderilmez)
    await saveMetaOrderContext(request, {
      orderNumber: order.order_number,
      email: guest_email || sessionUser?.email || null,
      phone: shipping_address.phone || guest_phone || null,
      fullName: shipping_address.full_name || guest_name || null,
      city: shipping_address.province || null,
      district: shipping_address.district || null,
      zip: shipping_address.zip_code || null,
      userId: sessionUser?.id || null,
    });

    // Determine callback URL securely against allowlisted hosts
    const rawHost = (request.headers.get('host') || 'www.otantikosconcept.com').toLowerCase();
    const safeHost = ALLOWED_HOSTS.includes(rawHost) ? rawHost : 'www.otantikosconcept.com';
    const proto = safeHost.startsWith('localhost') || safeHost.startsWith('127.0.0.1') ? 'http' : 'https';
    const appUrl = `${proto}://${safeHost}`;
    const callbackUrl = `${appUrl}/api/iyzico/callback?order_number=${encodeURIComponent(order.order_number)}`;

    // Client IP
    const forwarded = request.headers.get('x-forwarded-for');
    const ip = forwarded ? forwarded.split(',')[0].trim() : '85.95.230.1';

    // Build basket breakdown items for iyzico (Sum MUST EXACTLY equal verifiedTotalAmount)
    const iyzicoBasketItems: Array<{ id: string; name: string; category?: string; price: number }> = [];

    // Ücretsiz kargo kuponunda indirim kargo kaleminden düşülür, ürün fiyatları aynı kalır.
    const productDiscount = Math.max(0, Math.min(calculatedSubtotal, verifiedDiscountAmount - (appliedCouponIsFreeShipping ? verifiedShippingFee : 0)));
    const effectiveShippingFee = appliedCouponIsFreeShipping ? 0 : verifiedShippingFee;

    // Scale product item prices if discount is applied so item breakdown matches net total
    const discountRatio = calculatedSubtotal > 0 && productDiscount > 0
      ? Math.max(0, calculatedSubtotal - productDiscount) / calculatedSubtotal
      : 1;

    // 1. Expand verified product items by their quantity
    verifiedItems.forEach((it, idx) => {
      const unitPrice = Number((it.price * discountRatio).toFixed(2));
      for (let q = 1; q <= it.quantity; q++) {
        iyzicoBasketItems.push({
          id: `${it.product_id}-${q}`,
          name: it.variant_name ? `${it.product_name} (${it.variant_name})` : it.product_name,
          category: 'Kırtasiye & Hediyelik',
          price: unitPrice,
        });
      }
    });

    // 2. Add shipping fee as a basket item if applicable
    if (effectiveShippingFee > 0) {
      iyzicoBasketItems.push({
        id: 'shipping-fee',
        name: `DHL Kargo Taşıma Bedeli (${dynamicShipping.totalDesi} Desi)`,
        category: 'Kargo',
        price: effectiveShippingFee,
      });
    }

    // 3. Add gift wrap fee as a basket item if selected
    if (verifiedGiftWrapFee > 0) {
      iyzicoBasketItems.push({
        id: 'gift-wrap-fee',
        name: 'Özel Hediye Paketi Hizmeti',
        category: 'Hizmet',
        price: verifiedGiftWrapFee,
      });
    }

    // Ensure floating-point sum exactly matches totalAmount to 2 decimal places
    const sumBreakdown = iyzicoBasketItems.reduce((acc, it) => acc + Number(Number(it.price).toFixed(2)), 0);
    const roundingDiff = Number((verifiedTotalAmount - sumBreakdown).toFixed(2));
    if (Math.abs(roundingDiff) > 0.001 && iyzicoBasketItems.length > 0) {
      iyzicoBasketItems[iyzicoBasketItems.length - 1].price = Number(
        (iyzicoBasketItems[iyzicoBasketItems.length - 1].price + roundingDiff).toFixed(2)
      );
    }

    // Initialize iyzico Checkout Form
    const iyzicoRes = await initializeIyzicoCheckoutForm({
      orderNumber,
      totalAmount: verifiedTotalAmount,
      customerName: shipping_address.full_name || guest_name || 'Müşteri',
      customerEmail: guest_email || 'info@otantikosconcept.com',
      customerPhone: shipping_address.phone || guest_phone || '',
      customerIdentityNumber: identity_number || '11111111111',
      shippingAddress: {
        fullName: shipping_address.full_name,
        phone: shipping_address.phone,
        addressDetail: shipping_address.address_detail || shipping_address.address || 'Adres',
        province: shipping_address.province || 'İstanbul',
        district: shipping_address.district || 'Fatih',
        zipCode: shipping_address.zip_code || '34000',
      },
      billingAddress: billing_address ? {
        fullName: billing_address.full_name || shipping_address.full_name,
        phone: billing_address.phone || shipping_address.phone,
        addressDetail: billing_address.address_detail || billing_address.address || shipping_address.address_detail,
        province: billing_address.province || shipping_address.province,
        district: billing_address.district || shipping_address.district,
        zipCode: billing_address.zip_code || '34000',
      } : undefined,
      items: iyzicoBasketItems,
      callbackUrl,
      userIp: ip,
    });

    if (!iyzicoRes.success) {
      await DataService.deleteOrder(order.id).catch(() => {});
      return NextResponse.json({
        error: iyzicoRes.error || 'iyzico ödeme formu başlatılamadı.',
      }, { status: 400 });
    }

    if (iyzicoRes.token) {
      // Token'ı saklıyoruz: callback hiç gelmezse (sekme kapandı, ağ koptu) admin paneli
      // ödemeyi iyzico'dan sorgulayıp siparişi kurtarabilsin.
      await DataService.setOrderPaymentToken(order.id, iyzicoRes.token);
    }

    if (iyzicoRes.isPreLaunch) {
      await DataService.deleteOrder(order.id).catch(() => {});
      return NextResponse.json({
        success: true,
        isPreLaunch: true,
        message: iyzicoRes.message || 'Online satışlarımız çok yakında başlayacaktır!',
      });
    }

    return NextResponse.json({
      success: true,
      order_number: order.order_number,
      order_id: order.id,
      total_amount: order.total_amount,
      token: iyzicoRes.token,
      checkoutFormContent: iyzicoRes.checkoutFormContent,
      paymentPageUrl: iyzicoRes.paymentPageUrl,
      isSimulated: iyzicoRes.isSimulated,
    });
  } catch (err: any) {
    console.error('iyzico initialization error:', err);
    return NextResponse.json({ error: err.message || 'Ödeme altyapısında bir sorun oluştu.' }, { status: 500 });
  }
}
