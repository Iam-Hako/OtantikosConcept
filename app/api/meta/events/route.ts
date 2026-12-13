import { NextResponse } from 'next/server';
import { applyRateLimit } from '@/lib/security/rate-limit';
import { getAuthenticatedSessionUser } from '@/lib/supabase/auth-guard';
import { MIRRORABLE_EVENTS, META_CURRENCY, SITE_URL } from '@/lib/meta/config';
import { buildMetaUserData, isMetaCapiConfigured, readMetaRequestContext, sendMetaEvents } from '@/lib/meta/capi';

/**
 * Tarayıcı Pixel olaylarını aynı event_id ile Conversions API'ye yansıtır.
 * Reklam engelleyiciler / iOS kısıtlamaları yüzünden kaybolan olayları geri kazanır.
 */

const ALLOWED_HOSTS = ['www.otantikosconcept.com', 'otantikosconcept.com', 'localhost:3000', '127.0.0.1:3000'];

function num(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Number(n.toFixed(2)) : undefined;
}

function str(v: unknown, max = 200): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
}

function sanitizeCustomData(raw: any): Record<string, unknown> {
  const out: Record<string, unknown> = { currency: META_CURRENCY };
  if (!raw || typeof raw !== 'object') return out;

  const value = num(raw.value);
  if (value !== undefined) out.value = value;
  const numItems = num(raw.num_items);
  if (numItems !== undefined) out.num_items = Math.round(numItems);

  if (Array.isArray(raw.content_ids)) {
    out.content_ids = raw.content_ids.filter((x: unknown) => typeof x === 'string').slice(0, 50).map((x: string) => x.slice(0, 100));
  }
  if (Array.isArray(raw.contents)) {
    out.contents = raw.contents
      .filter((c: any) => c && typeof c.id === 'string')
      .slice(0, 50)
      .map((c: any) => ({ id: c.id.slice(0, 100), quantity: Math.max(1, Math.round(num(c.quantity) || 1)), item_price: num(c.item_price) }));
  }
  const name = str(raw.content_name);
  if (name) out.content_name = name;
  const cat = str(raw.content_category);
  if (cat) out.content_category = cat;
  if (raw.content_type === 'product' || raw.content_type === 'product_group') out.content_type = raw.content_type;
  const search = str(raw.search_string, 100);
  if (search) out.search_string = search;
  return out;
}

export async function POST(request: Request) {
  const limited = applyRateLimit(request, {
    actionName: 'meta-events',
    limit: 120,
    windowSeconds: 60,
    errorMessage: 'Too many events',
  });
  if (limited) return limited;

  // Yapılandırılmamışsa sessizce kabul et (site davranışı değişmesin)
  if (!isMetaCapiConfigured()) return new NextResponse(null, { status: 204 });

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }

  const eventName = String(body?.event_name || '');
  const eventId = str(body?.event_id, 100);
  if (!(MIRRORABLE_EVENTS as readonly string[]).includes(eventName) || !eventId) {
    return NextResponse.json({ error: 'invalid event' }, { status: 400 });
  }

  const ctx = readMetaRequestContext(request);
  if (!ctx.consent) return new NextResponse(null, { status: 204 });

  let eventSourceUrl = SITE_URL;
  try {
    const u = new URL(String(body?.event_source_url || ''));
    if (ALLOWED_HOSTS.includes(u.host)) eventSourceUrl = u.toString().slice(0, 1000);
  } catch {
    // varsayılan
  }

  const sessionUser = await getAuthenticatedSessionUser().catch(() => null);

  await sendMetaEvents([
    {
      eventName,
      eventId,
      eventSourceUrl,
      userData: buildMetaUserData({
        email: sessionUser?.email || null,
        externalId: sessionUser?.id || null,
        clientIp: ctx.clientIp,
        userAgent: ctx.userAgent,
        fbp: ctx.fbp,
        fbc: ctx.fbc,
      }),
      customData: sanitizeCustomData(body?.custom_data),
    },
  ]);

  return new NextResponse(null, { status: 204 });
}
