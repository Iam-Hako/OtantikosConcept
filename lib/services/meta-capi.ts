import crypto from 'crypto';
import type { Order } from '@/lib/types/ecommerce';

/**
 * Meta Conversions API (sunucu tarafı).
 * META_PIXEL_ID (veya NEXT_PUBLIC_META_PIXEL_ID) ve META_CAPI_ACCESS_TOKEN
 * tanımlı değilse hiçbir şey göndermez.
 */

const GRAPH_VERSION = 'v21.0';

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let d = String(raw).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d.length >= 11 ? d : null;
}

function normalizeName(raw?: string | null): string | null {
  if (!raw) return null;
  const v = raw.trim().toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşüâîû]/g, '');
  return v || null;
}

export function isMetaCapiConfigured() {
  return Boolean((process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID) && process.env.META_CAPI_ACCESS_TOKEN);
}

export interface MetaRequestContext {
  ip?: string | null;
  userAgent?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  sourceUrl?: string;
}

export async function sendMetaPurchaseEvent(order: Order, ctx: MetaRequestContext): Promise<void> {
  if (!isMetaCapiConfigured()) return;
  const pixelId = (process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID || '').replace(/[^0-9]/g, '');
  const token = process.env.META_CAPI_ACCESS_TOKEN as string;

  const email = (order.guest_email || '').trim().toLowerCase();
  const phone = normalizePhone(order.guest_phone || order.shipping_address?.phone);
  const nameParts = (order.guest_name || order.shipping_address?.full_name || '').trim().split(/\s+/).filter(Boolean);
  const fn = normalizeName(nameParts[0]);
  const ln = nameParts.length > 1 ? normalizeName(nameParts[nameParts.length - 1]) : null;
  const externalId = order.user_id || email || null;

  const user_data: Record<string, unknown> = { country: [sha256('tr')] };
  if (email) user_data.em = [sha256(email)];
  if (phone) user_data.ph = [sha256(phone)];
  if (fn) user_data.fn = [sha256(fn)];
  if (ln) user_data.ln = [sha256(ln)];
  if (externalId) user_data.external_id = [sha256(String(externalId))];
  if (ctx.ip) user_data.client_ip_address = ctx.ip;
  if (ctx.userAgent) user_data.client_user_agent = ctx.userAgent;
  if (ctx.fbp) user_data.fbp = ctx.fbp;
  if (ctx.fbc) user_data.fbc = ctx.fbc;

  const items = order.items || [];
  const contents = items
    .filter((it) => it.product_id)
    .map((it) => ({
      id: String(it.product_id),
      quantity: Number(it.quantity) || 1,
      item_price: Number(it.price ?? it.unit_price) || undefined,
    }));

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: `purchase_${order.order_number.toUpperCase()}`,
        action_source: 'website',
        event_source_url: ctx.sourceUrl || 'https://www.otantikosconcept.com/odeme/basarili',
        user_data,
        custom_data: {
          currency: 'TRY',
          value: Number(order.total_amount) || 0,
          order_id: order.order_number,
          content_type: 'product',
          content_ids: contents.map((c) => c.id),
          contents,
          num_items: contents.reduce((a, c) => a + c.quantity, 0),
        },
      },
    ],
  };
  if (process.env.META_TEST_EVENT_CODE) payload.test_event_code = process.env.META_TEST_EVENT_CODE;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events?access_token=${encodeURIComponent(token)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) {
      console.error('Meta CAPI Purchase error:', res.status, (await res.text()).slice(0, 500));
    }
  } catch (err) {
    // Meta'ya ulaşılamaması ödeme akışını asla bozmamalı
    console.error('Meta CAPI Purchase request failed:', err);
  }
}
