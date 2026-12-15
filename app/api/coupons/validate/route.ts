import { NextResponse } from 'next/server';
import { CouponService } from '@/lib/services/coupon-service';
import { applyRateLimit } from '@/lib/security/rate-limit';
import { getAuthenticatedSessionUser } from '@/lib/supabase/auth-guard';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    // Rate limit: max 30 coupon attempts per minute
    const rateLimitResponse = applyRateLimit(request, {
      actionName: 'coupon-validate',
      limit: 30,
      windowSeconds: 60,
      errorMessage: 'Çok sık kupon denemesi yapıldı. Lütfen biraz bekleyiniz.',
    });
    if (rateLimitResponse) return rateLimitResponse;

    const body = await request.json().catch(() => ({}));
    const { code, subtotal, shipping_fee, email } = body;

    if (!code || typeof code !== 'string') {
      return NextResponse.json({
        valid: false,
        message: 'Lütfen geçerli bir indirim kuponu kodu giriniz.',
        discountAmount: 0,
      }, { status: 400 });
    }

    const numericSubtotal = typeof subtotal === 'number' && !isNaN(subtotal) ? subtotal : 0;
    const numericShipping = typeof shipping_fee === 'number' && !isNaN(shipping_fee) ? shipping_fee : 0;
    const sessionUser = await getAuthenticatedSessionUser().catch(() => null);

    const result = await CouponService.validateCoupon(code, numericSubtotal, {
      userId: sessionUser?.id || null,
      email: sessionUser?.email || (typeof email === 'string' ? email : null),
      shippingFee: numericShipping,
    });

    return NextResponse.json({
      success: result.valid,
      ...result,
    });
  } catch (error: any) {
    return NextResponse.json({
      valid: false,
      message: error?.message || 'Kupon doğrulanırken bir hata oluştu.',
      discountAmount: 0,
    }, { status: 500 });
  }
}

export async function GET() {
  try {
    // Sepette ve kayıt sayfasında gösterilebilecek, herkese açık aktif kuponlar
    const active = (await CouponService.getPublicCoupons()).map((c) => ({
      code: c.code,
      description: c.description,
      min_order_amount: c.min_order_amount,
      discount_type: c.discount_type,
      discount_value: c.discount_value,
      audience: c.audience || 'all',
    }));

    return NextResponse.json({ coupons: active });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Hata' }, { status: 500 });
  }
}
