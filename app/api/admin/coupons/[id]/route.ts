import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { CouponService, mapCouponRow } from '@/lib/services/coupon-service';
import { parseCouponInput, requireAdmin } from '../shared';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (!UUID.test(params.id)) return NextResponse.json({ error: 'Geçersiz kupon' }, { status: 400 });

  const body = await request.json().catch(() => ({}));
  const { row, error } = parseCouponInput(body, true);
  if (error || !row) return NextResponse.json({ error }, { status: 400 });

  const supabase = createAdminClient();
  const { data, error: dbErr } = await supabase.from('coupons').update(row).eq('id', params.id).select('*').single();
  if (dbErr) {
    const msg = dbErr.code === '23505' ? `"${row.code}" kodlu bir kupon zaten var.` : dbErr.message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  CouponService.invalidateCache();
  return NextResponse.json({ coupon: mapCouponRow(data) });
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (!UUID.test(params.id)) return NextResponse.json({ error: 'Geçersiz kupon' }, { status: 400 });

  const supabase = createAdminClient();
  // Kullanım kayıtları (coupon_redemptions) muhasebe için kalır; coupon_id NULL olur.
  const { error } = await supabase.from('coupons').delete().eq('id', params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  CouponService.invalidateCache();
  return NextResponse.json({ success: true });
}
