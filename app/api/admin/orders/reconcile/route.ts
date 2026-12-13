import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyAdminAuth } from '@/lib/supabase/auth-guard';
import { reconcilePendingCardOrders } from '@/lib/services/payment-reconcile';

export const dynamic = 'force-dynamic';

/** Admin: askıda kalan "Ödeme bekleniyor" siparişleri iyzico'dan doğrular / kapatır. */
export async function POST() {
  const auth = await verifyAdminAuth();
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: auth.error || 'Yetkisiz' }, { status: 403 });
  }
  try {
    const result = await reconcilePendingCardOrders();
    if (result.recovered.length || result.abandoned.length) {
      try {
        revalidatePath('/admin/siparisler');
        revalidatePath('/admin');
      } catch {
        // ignore
      }
    }
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Kontrol başarısız' }, { status: 500 });
  }
}
