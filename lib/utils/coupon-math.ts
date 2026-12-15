import type { Coupon } from '@/lib/types/ecommerce';

/** Sunucu ve tarayıcıda aynı kalan kupon indirim hesabı. */
export function calculateCouponDiscount(
  coupon: Pick<Coupon, 'discount_type' | 'discount_value' | 'min_order_amount' | 'max_discount_amount'>,
  subtotal: number,
  shippingFee = 0
): number {
  if (subtotal <= 0 || subtotal < coupon.min_order_amount) return 0;
  let discount = 0;
  if (coupon.discount_type === 'fixed') {
    discount = Math.min(coupon.discount_value, subtotal);
  } else if (coupon.discount_type === 'percentage') {
    discount = subtotal * (Math.min(coupon.discount_value, 100) / 100);
    if (coupon.max_discount_amount && coupon.max_discount_amount > 0) {
      discount = Math.min(discount, coupon.max_discount_amount);
    }
  } else if (coupon.discount_type === 'free_shipping') {
    discount = Math.max(0, shippingFee);
  }
  return Math.round(discount * 100) / 100;
}

export function describeCoupon(c: Pick<Coupon, 'discount_type' | 'discount_value' | 'min_order_amount' | 'max_discount_amount'>): string {
  const value =
    c.discount_type === 'fixed'
      ? `${c.discount_value} ₺ indirim`
      : c.discount_type === 'percentage'
      ? `%${c.discount_value} indirim${c.max_discount_amount ? ` (en fazla ${c.max_discount_amount} ₺)` : ''}`
      : 'Ücretsiz kargo';
  return c.min_order_amount > 0 ? `${c.min_order_amount} ₺ ve üzeri: ${value}` : value;
}
