import { NextResponse } from 'next/server';
import { applyRateLimit } from '@/lib/security/rate-limit';
import { META_CURRENCY } from '@/lib/meta/config';
import { purchaseEventId, sendMetaPurchaseForOrder } from '@/lib/meta/order-events';

/**
 * Ödeme başarı sayfası için Purchase verisi.
 *
 * - Tarayıcı Pixel'inin Purchase olayına göndereceği value / currency / içerikleri
 *   veritabanındaki ödenmiş siparişten üretir (URL'deki değere güvenmeyiz).
 * - Sunucu (Conversions API) Purchase'ı iyzico callback'inde gönderilememişse
 *   burada bir kez daha dener. İdempotenttir; aynı event_id ile gider.
 * - Sadece son 48 saatte ödenmiş siparişler için yanıt verir.
 */

const MAX_AGE_MS = 48 * 60 * 60 * 1000;

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const limited = applyRateLimit(request, {
    actionName: 'meta-purchase',
    limit: 20,
    windowSeconds: 60,
    errorMessage: 'Too many requests',
  });
  if (limited) return limited;

  let orderNumber = '';
  try {
    const body = await request.json();
    orderNumber = typeof body?.order_number === 'string' ? body.order_number.trim().toUpperCase().slice(0, 40) : '';
  } catch {
    // ignore
  }
  if (!/^OTN-[A-Z0-9-]{4,30}$/.test(orderNumber)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ ok: false }, { status: 404 });

  try {
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const supabase = createAdminClient();
    const { data: order } = await supabase
      .from('orders')
      .select('order_number, total_amount, payment_status, updated_at, created_at, items:order_items(product_id, quantity, price)')
      .eq('order_number', orderNumber)
      .maybeSingle();

    const ts = Date.parse((order as any)?.updated_at || (order as any)?.created_at || '');
    if (!order || order.payment_status !== 'paid' || !Number.isFinite(ts) || Date.now() - ts > MAX_AGE_MS) {
      return NextResponse.json({ ok: false }, { status: 404 });
    }

    // Callback'te gönderilemediyse sunucu Purchase'ı burada tamamla (idempotent)
    await sendMetaPurchaseForOrder(orderNumber);

    const items = ((order as any).items || []) as Array<{ product_id: string; quantity: number; price: number }>;
    const contents = items.map((it) => ({
      id: String(it.product_id),
      quantity: Number(it.quantity) || 1,
      item_price: Number(Number(it.price || 0).toFixed(2)),
    }));

    return NextResponse.json(
      {
        ok: true,
        event_id: purchaseEventId(orderNumber),
        custom_data: {
          currency: META_CURRENCY,
          value: Number(Number(order.total_amount).toFixed(2)),
          order_id: order.order_number,
          content_type: 'product',
          content_ids: contents.map((c) => c.id),
          contents,
          num_items: contents.reduce((a, c) => a + c.quantity, 0),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[meta] purchase payload hatası', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
