import { Coupon, CouponAudience } from '@/lib/types/ecommerce';
import { calculateCouponDiscount } from '@/lib/utils/coupon-math';

export { calculateCouponDiscount };

/**
 * Kupon servisi (yalnızca sunucu tarafı).
 *
 * Kuponlar Supabase'deki `coupons` tablosunda tutulur ve admin panelinden
 * (/admin/kuponlar) yönetilir. Kullanımlar `coupon_redemptions` tablosuna,
 * sipariş ödendiği anda bir kez yazılır (sipariş numarası benzersizdir).
 *
 * Tablo okunamazsa (ör. ağ hatası) eski sabit kupon listesine düşülür ki
 * ödeme akışı kuponsuz da olsa asla kırılmasın.
 */

const FALLBACK_COUPONS: Coupon[] = [
  { code: 'OTANTIKOS50', description: '500 ₺ ve üzeri alışverişlerde net 50 ₺ indirim!', discount_type: 'fixed', discount_value: 50, min_order_amount: 500, is_active: true, audience: 'all', is_public: true },
  { code: 'HOSGELDIN', description: '500 ₺ ve üzeri alışverişlerde %10 Hoş Geldin indirimi!', discount_type: 'percentage', discount_value: 10, min_order_amount: 500, max_discount_amount: 250, is_active: true, audience: 'all', is_public: true },
  { code: 'TAHTAKALE100', description: '1.000 ₺ ve üzeri alışverişlerde net 100 ₺ indirim!', discount_type: 'fixed', discount_value: 100, min_order_amount: 1000, is_active: true, audience: 'all', is_public: true },
];

const CACHE_TTL_MS = 30_000;
let cache: { at: number; list: Coupon[] } | null = null;

export interface CouponContext {
  userId?: string | null;
  email?: string | null;
  /** Kargo ücreti; "ücretsiz kargo" kuponunun indirim tutarı bu değerdir. */
  shippingFee?: number;
}

export interface CouponValidation {
  valid: boolean;
  coupon?: Coupon;
  discountAmount: number;
  message: string;
  /** Kupon geçerli ama giriş gerekiyor gibi, kullanıcının çözebileceği durumlar */
  requiresLogin?: boolean;
}

export function normalizeCouponCode(code: string): string {
  return (code || '').trim().toUpperCase().replace(/\s+/g, '');
}

function toNumber(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function mapCouponRow(row: any): Coupon {
  return {
    id: row.id,
    code: row.code,
    description: row.description || '',
    discount_type: row.discount_type,
    discount_value: toNumber(row.discount_value),
    min_order_amount: toNumber(row.min_order_amount),
    max_discount_amount: row.max_discount_amount === null || row.max_discount_amount === undefined ? undefined : toNumber(row.max_discount_amount),
    audience: (row.audience || 'all') as CouponAudience,
    usage_limit: row.usage_limit ?? null,
    per_user_limit: row.per_user_limit ?? null,
    used_count: toNumber(row.used_count),
    starts_at: row.starts_at || undefined,
    expires_at: row.expires_at || undefined,
    is_active: Boolean(row.is_active),
    is_public: Boolean(row.is_public),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** İstemciye gönderilecek güvenli alanlar (kullanım sayıları gizli). */
export function toPublicCoupon(c: Coupon): Coupon {
  return {
    code: c.code,
    description: c.description,
    discount_type: c.discount_type,
    discount_value: c.discount_value,
    min_order_amount: c.min_order_amount,
    max_discount_amount: c.max_discount_amount,
    audience: c.audience,
    expires_at: c.expires_at,
    is_active: c.is_active,
  };
}

async function adminClient() {
  const { createAdminClient } = await import('@/lib/supabase/admin');
  return createAdminClient();
}

async function loadCoupons(force = false): Promise<Coupon[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.list;
  try {
    const supabase = await adminClient();
    const { data, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    const list = (data || []).map(mapCouponRow);
    cache = { at: Date.now(), list };
    return list;
  } catch (err) {
    console.error('[coupons] tablo okunamadı, yedek listeye düşüldü', err);
    return cache?.list || FALLBACK_COUPONS;
  }
}

function isWithinDates(c: Coupon, now = new Date()): boolean {
  if (c.starts_at && new Date(c.starts_at) > now) return false;
  if (c.expires_at && new Date(c.expires_at) < now) return false;
  return true;
}

async function countUserRedemptions(couponCode: string, ctx: CouponContext): Promise<number> {
  if (!ctx.userId && !ctx.email) return 0;
  const supabase = await adminClient();
  const filters: string[] = [];
  if (ctx.userId) filters.push(`user_id.eq.${ctx.userId}`);
  if (ctx.email) filters.push(`email.eq.${ctx.email.trim().toLowerCase()}`);
  const { count } = await supabase
    .from('coupon_redemptions')
    .select('id', { count: 'exact', head: true })
    .eq('code', couponCode)
    .or(filters.join(','));
  return count || 0;
}

async function hasPaidOrder(ctx: CouponContext): Promise<boolean> {
  if (!ctx.userId) return false;
  const supabase = await adminClient();
  const { count } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', ctx.userId)
    .eq('payment_status', 'paid');
  return (count || 0) > 0;
}

export const CouponService = {
  invalidateCache() {
    cache = null;
  },

  async listAll(): Promise<Coupon[]> {
    return loadCoupons(true);
  },

  /** Sepette öneri olarak gösterilebilecek aktif, herkese açık kuponlar */
  async getPublicCoupons(): Promise<Coupon[]> {
    const list = await loadCoupons();
    return list.filter((c) => c.is_active && c.is_public && isWithinDates(c) && !(c.usage_limit && (c.used_count || 0) >= c.usage_limit));
  },

  async getCouponByCode(code: string): Promise<Coupon | null> {
    const clean = normalizeCouponCode(code);
    if (!clean) return null;
    const list = await loadCoupons();
    return list.find((c) => c.code === clean) || null;
  },

  calculateDiscount: calculateCouponDiscount,

  async validateCoupon(code: string, subtotal: number, ctx: CouponContext = {}): Promise<CouponValidation> {
    const clean = normalizeCouponCode(code);
    if (!clean) {
      return { valid: false, discountAmount: 0, message: 'Lütfen bir indirim kuponu kodu giriniz.' };
    }

    const coupon = await this.getCouponByCode(clean);
    if (!coupon) {
      return { valid: false, discountAmount: 0, message: `"${clean}" kodlu kupon bulunamadı veya geçersiz.` };
    }
    if (!coupon.is_active) {
      return { valid: false, discountAmount: 0, message: `"${clean}" kuponu artık aktif değildir.` };
    }
    const now = new Date();
    if (coupon.starts_at && new Date(coupon.starts_at) > now) {
      return { valid: false, discountAmount: 0, message: `"${clean}" kuponu henüz kullanıma açılmadı.` };
    }
    if (coupon.expires_at && new Date(coupon.expires_at) < now) {
      return { valid: false, discountAmount: 0, message: `"${clean}" kuponunun kullanım süresi dolmuştur.` };
    }
    if (coupon.usage_limit && (coupon.used_count || 0) >= coupon.usage_limit) {
      return { valid: false, discountAmount: 0, message: `"${clean}" kuponunun kullanım kotası dolmuştur.` };
    }

    if (coupon.audience === 'registered' || coupon.audience === 'first_order') {
      if (!ctx.userId) {
        return {
          valid: false,
          requiresLogin: true,
          discountAmount: 0,
          message: `"${clean}" kuponu üyelere özeldir. Lütfen giriş yapın veya ücretsiz üye olun.`,
        };
      }
      if (coupon.audience === 'first_order') {
        try {
          if (await hasPaidOrder(ctx)) {
            return { valid: false, discountAmount: 0, message: `"${clean}" kuponu yalnızca ilk siparişinizde geçerlidir.` };
          }
        } catch {
          // Kontrol yapılamazsa kuponu reddetmek yerine devam et (ödeme kırılmasın)
        }
      }
    }

    const perUserLimit = coupon.per_user_limit || (coupon.audience === 'first_order' ? 1 : null);
    if (perUserLimit) {
      try {
        const used = await countUserRedemptions(coupon.code, ctx);
        if (used >= perUserLimit) {
          return { valid: false, discountAmount: 0, message: `"${clean}" kuponunu kullanım hakkınızı doldurdunuz.` };
        }
      } catch {
        // Sayım yapılamazsa engelleme
      }
    }

    if (subtotal < coupon.min_order_amount) {
      const remaining = Math.round((coupon.min_order_amount - subtotal) * 100) / 100;
      return {
        valid: false,
        coupon: toPublicCoupon(coupon),
        discountAmount: 0,
        message: `Bu kupon ${coupon.min_order_amount} ₺ ve üzeri alışverişlerde geçerlidir. (Kalan tutar: ${remaining} ₺)`,
      };
    }

    const discountAmount = calculateCouponDiscount(coupon, subtotal, ctx.shippingFee ?? 0);
    const discountLabel =
      coupon.discount_type === 'fixed'
        ? `${coupon.discount_value} ₺`
        : coupon.discount_type === 'percentage'
        ? `%${coupon.discount_value}`
        : 'Ücretsiz kargo';

    return {
      valid: true,
      coupon: toPublicCoupon(coupon),
      discountAmount,
      message:
        coupon.discount_type === 'free_shipping'
          ? `Tebrikler! ${coupon.code} kuponu ile kargo ücretsiz.`
          : `Tebrikler! ${coupon.code} kuponu ile ${discountLabel} (${discountAmount.toFixed(2)} ₺) indirim uygulandı.`,
    };
  },

  /**
   * Sipariş ödendiğinde (veya mağazada ödemeli sipariş oluştuğunda) kupon kullanımını kaydeder.
   * Aynı sipariş için ikinci kez sayılmaz. Asla hata fırlatmaz.
   */
  async recordRedemption(input: { code?: string | null; orderNumber: string; userId?: string | null; email?: string | null; discountAmount?: number }): Promise<void> {
    const code = normalizeCouponCode(input.code || '');
    if (!code || !input.orderNumber) return;
    try {
      const supabase = await adminClient();
      await supabase.rpc('record_coupon_redemption', {
        p_code: code,
        p_order_number: input.orderNumber,
        p_user_id: input.userId || null,
        p_email: input.email || null,
        p_discount: input.discountAmount || 0,
      });
      cache = null;
    } catch (err) {
      console.error('[coupons] kullanım kaydedilemedi', err);
    }
  },
};
