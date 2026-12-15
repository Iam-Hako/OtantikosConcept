import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { CouponService, mapCouponRow } from '@/lib/services/coupon-service';
import { parseCouponInput, requireAdmin } from './shared';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const supabase = createAdminClient();
  const [{ data: coupons, error }, { data: redemptions }] = await Promise.all([
    supabase.from('coupons').select('*').order('created_at', { ascending: false }),
    supabase.from('coupon_redemptions').select('code, discount_amount'),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const totals: Record<string, number> = {};
  for (const r of redemptions || []) {
    totals[r.code] = (totals[r.code] || 0) + Number(r.discount_amount || 0);
  }

  return NextResponse.json({
    coupons: (coupons || []).map((c) => ({ ...mapCouponRow(c), total_discount: Math.round((totals[c.code] || 0) * 100) / 100 })),
  });
}

export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const { row, error } = parseCouponInput(body);
  if (error || !row) return NextResponse.json({ error }, { status: 400 });

  const supabase = createAdminClient();
  const { data, error: dbErr } = await supabase.from('coupons').insert(row).select('*').single();
  if (dbErr) {
    const msg = dbErr.code === '23505' ? `"${row.code}" kodlu bir kupon zaten var.` : dbErr.message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  CouponService.invalidateCache();
  return NextResponse.json({ coupon: mapCouponRow(data) });
}
