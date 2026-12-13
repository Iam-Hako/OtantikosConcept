import { DataService } from '@/lib/data/store-data';
import { META_CURRENCY, SITE_URL } from './config';
import {
  buildMetaUserData,
  readMetaRequestContext,
  sendMetaEvents,
  type MetaUserData,
} from './capi';

/**
 * Sipariş bazlı Meta olayları.
 *
 * Neden ayrı bir "order context" tablosu?
 *   iyzico ödeme dönüşü (callback) iyzico'dan cross-site POST ile gelir; bu
 *   istekte müşterinin _fbp/_fbc çerezleri ve gerçek IP/UA'sı güvenilir değildir.
 *   Bu yüzden müşterinin bağlamını ödeme BAŞLATILIRKEN kaydediyor, Purchase
 *   olayını ödeme onaylanınca bu kayıttan üretiyoruz.
 */

export function purchaseEventId(orderNumber: string): string {
  return `purchase_${orderNumber}`;
}

interface SaveContextInput {
  orderNumber: string;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
  city?: string | null;
  district?: string | null;
  zip?: string | null;
  userId?: string | null;
}

/** /api/iyzico/initialize içinde, sipariş oluşturulduktan sonra çağrılır. Asla hata fırlatmaz. */
export async function saveMetaOrderContext(request: Request, input: SaveContextInput): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const ctx = readMetaRequestContext(request);
    const userData: MetaUserData = buildMetaUserData({
      email: input.email,
      phone: input.phone,
      fullName: input.fullName,
      city: input.city,
      state: input.district,
      zip: input.zip,
      country: 'tr',
      externalId: input.userId || input.email || null,
      clientIp: ctx.clientIp,
      userAgent: ctx.userAgent,
      fbp: ctx.fbp,
      fbc: ctx.fbc,
    });

    const { createAdminClient } = await import('@/lib/supabase/admin');
    const supabase = createAdminClient();
    await supabase.from('meta_order_context').upsert(
      {
        order_number: input.orderNumber,
        consent: ctx.consent,
        user_data: userData,
        attribution: ctx.attribution,
        event_source_url: `${SITE_URL}/odeme`,
        purchase_event_id: purchaseEventId(input.orderNumber),
      },
      { onConflict: 'order_number' }
    );
  } catch (err) {
    console.error('[meta] order context kaydedilemedi', err);
  }
}

/**
 * Ödeme onaylandığında Purchase olayını Conversions API ile gönderir.
 * İdempotenttir: aynı sipariş için ikinci kez gönderilmez. Asla hata fırlatmaz.
 */
export async function sendMetaPurchaseForOrder(orderNumber: string): Promise<void> {
  if (!orderNumber || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const supabase = createAdminClient();

    const { data: ctx } = await supabase
      .from('meta_order_context')
      .select('*')
      .eq('order_number', orderNumber)
      .maybeSingle();

    // Bağlam yoksa (eski sipariş / admin testi) veya çerez onayı yoksa gönderme
    if (!ctx || !ctx.consent || ctx.purchase_sent_at) return;

    const order = await DataService.getOrderById(orderNumber);
    if (!order || order.payment_status !== 'paid') return;

    const items = order.items || [];
    const contents = items.map((it) => ({
      id: String(it.product_id),
      quantity: Number(it.quantity) || 1,
      item_price: Number(it.price) || 0,
    }));

    const result = await sendMetaEvents([
      {
        eventName: 'Purchase',
        eventId: ctx.purchase_event_id || purchaseEventId(orderNumber),
        eventSourceUrl: ctx.event_source_url,
        userData: (ctx.user_data || {}) as MetaUserData,
        orderNumber,
        customData: {
          currency: META_CURRENCY,
          value: Number(Number(order.total_amount).toFixed(2)),
          order_id: order.order_number,
          content_type: 'product',
          content_ids: contents.map((c) => c.id),
          contents,
          num_items: contents.reduce((a, c) => a + c.quantity, 0),
        },
      },
    ]);

    if (result.status === 'sent') {
      await supabase
        .from('meta_order_context')
        .update({ purchase_sent_at: new Date().toISOString() })
        .eq('order_number', orderNumber);
    }
  } catch (err) {
    console.error('[meta] Purchase gönderilemedi', err);
  }
}
