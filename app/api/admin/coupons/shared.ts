import { NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/lib/supabase/auth-guard';
import { normalizeCouponCode } from '@/lib/services/coupon-service';

export async function requireAdmin(): Promise<NextResponse | null> {
  const auth = await verifyAdminAuth();
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: auth.error || 'Bu işlem için yönetici yetkisi gereklidir.' }, { status: 403 });
  }
  return null;
}

const TYPES = ['fixed', 'percentage', 'free_shipping'];
const AUDIENCES = ['all', 'registered', 'first_order'];

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function dateOrNull(v: unknown): string | null {
  if (!v) return null;
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? 'invalid' : d.toISOString();
}

/** Formdan gelen kupon verisini doğrular ve DB satırına çevirir. partial=true: PATCH */
export function parseCouponInput(body: any, partial = false): { row?: Record<string, any>; error?: string } {
  const row: Record<string, any> = {};

  if (!partial || body.code !== undefined) {
    const code = normalizeCouponCode(String(body.code || ''));
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
      return { error: 'Kupon kodu 3-40 karakter olmalı; yalnızca harf (Türkçe karakter hariç), rakam, - ve _ içerebilir.' };
    }
    row.code = code;
  }
  if (body.description !== undefined) row.description = String(body.description || '').slice(0, 300);

  if (!partial || body.discount_type !== undefined) {
    if (!TYPES.includes(body.discount_type)) return { error: 'Geçersiz indirim türü.' };
    row.discount_type = body.discount_type;
  }
  if (!partial || body.discount_value !== undefined) {
    const v = numOrNull(body.discount_value) ?? 0;
    if (isNaN(v) || v < 0) return { error: 'İndirim değeri geçersiz.' };
    if ((row.discount_type || body.discount_type) === 'percentage' && (v <= 0 || v > 100)) {
      return { error: 'Yüzde indirim 1 ile 100 arasında olmalı.' };
    }
    if ((row.discount_type || body.discount_type) === 'fixed' && v <= 0) {
      return { error: 'Sabit indirim tutarı 0’dan büyük olmalı.' };
    }
    row.discount_value = v;
  }
  if (!partial || body.min_order_amount !== undefined) {
    const v = numOrNull(body.min_order_amount) ?? 0;
    if (isNaN(v) || v < 0) return { error: 'Minimum sepet tutarı geçersiz.' };
    row.min_order_amount = v;
  }
  if (body.max_discount_amount !== undefined) {
    const v = numOrNull(body.max_discount_amount);
    if (v !== null && (isNaN(v) || v <= 0)) return { error: 'En fazla indirim tutarı geçersiz.' };
    row.max_discount_amount = v;
  }
  if (!partial || body.audience !== undefined) {
    const a = body.audience || 'all';
    if (!AUDIENCES.includes(a)) return { error: 'Geçersiz kupon hedef kitlesi.' };
    row.audience = a;
  }
  for (const key of ['usage_limit', 'per_user_limit']) {
    if (body[key] !== undefined) {
      const v = numOrNull(body[key]);
      if (v !== null && (isNaN(v) || v < 1 || !Number.isInteger(v))) return { error: 'Kullanım limitleri pozitif tam sayı olmalı.' };
      row[key] = v;
    }
  }
  for (const key of ['starts_at', 'expires_at']) {
    if (body[key] !== undefined) {
      const d = dateOrNull(body[key]);
      if (d === 'invalid') return { error: 'Tarih geçersiz.' };
      row[key] = d;
    }
  }
  if (row.starts_at && row.expires_at && new Date(row.starts_at) >= new Date(row.expires_at)) {
    return { error: 'Bitiş tarihi başlangıç tarihinden sonra olmalı.' };
  }
  if (body.is_active !== undefined) row.is_active = Boolean(body.is_active);
  if (body.is_public !== undefined) row.is_public = Boolean(body.is_public);

  if (row.discount_type && row.discount_type !== 'percentage') row.max_discount_amount = null;
  if (row.discount_type === 'free_shipping') row.discount_value = 0;
  row.updated_at = new Date().toISOString();
  return { row };
}
