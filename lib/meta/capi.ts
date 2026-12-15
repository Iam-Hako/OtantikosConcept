// Yalnızca sunucu tarafında import edilmelidir (crypto + gizli token kullanır).
import crypto from 'crypto';
import { ATTRIBUTION_COOKIE, CONSENT_COOKIE, META_PIXEL_ID } from './config';

/**
 * Meta Conversions API (sunucu tarafı olaylar).
 *
 * Kişisel veriler Meta'ya ve veritabanına yalnızca SHA-256 ile hash'lenmiş
 * olarak gider. Token yoksa gönderim yapılmaz, sadece "skipped" olarak loglanır.
 */

const GRAPH_VERSION = (process.env.META_GRAPH_API_VERSION || 'v21.0').trim();

export function isMetaCapiConfigured(): boolean {
  return Boolean(META_PIXEL_ID && process.env.META_CAPI_ACCESS_TOKEN);
}

// ---------- Normalizasyon + hash ----------

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hashed(value: string | null | undefined, normalize: (v: string) => string): string | undefined {
  if (!value) return undefined;
  const norm = normalize(String(value));
  return norm ? sha256(norm) : undefined;
}

const normEmail = (v: string) => v.trim().toLowerCase();
const normName = (v: string) => v.trim().toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşüâîû]/g, '');
const normCity = (v: string) => v.trim().toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşüâîû]/g, '');
const normZip = (v: string) => v.trim().toLowerCase().replace(/\s+/g, '');
const normPlain = (v: string) => v.trim().toLowerCase();

/** 0537 467 65 90 / 5374676590 / +90 537... -> 905374676590 */
export function normalizeTrPhone(v: string): string {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d.length >= 10 ? d : '';
}

export interface MetaUserInput {
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country?: string | null;
  externalId?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  fbp?: string | null;
  fbc?: string | null;
}

/** Meta user_data nesnesi (hash'lenmiş alanlar + ham ip/ua/fbp/fbc). */
export type MetaUserData = Record<string, string | string[]>;

export function buildMetaUserData(input: MetaUserInput): MetaUserData {
  const out: MetaUserData = {};
  const parts = (input.fullName || '').trim().split(/\s+/).filter(Boolean);
  const first = parts.length > 0 ? parts[0] : '';
  const last = parts.length > 1 ? parts[parts.length - 1] : '';

  const em = hashed(input.email, normEmail);
  const ph = hashed(input.phone, normalizeTrPhone);
  const fn = hashed(first, normName);
  const ln = hashed(last, normName);
  const ct = hashed(input.city, normCity);
  const st = hashed(input.state, normCity);
  const zp = hashed(input.zip, normZip);
  const country = hashed(input.country || 'tr', normPlain);
  const ext = hashed(input.externalId, normPlain);

  if (em) out.em = [em];
  if (ph) out.ph = [ph];
  if (fn) out.fn = [fn];
  if (ln) out.ln = [ln];
  if (ct) out.ct = [ct];
  if (st) out.st = [st];
  if (zp) out.zp = [zp];
  if (country) out.country = [country];
  if (ext) out.external_id = [ext];
  if (input.clientIp) out.client_ip_address = input.clientIp;
  if (input.userAgent) out.client_user_agent = input.userAgent.slice(0, 512);
  if (input.fbp) out.fbp = input.fbp;
  if (input.fbc) out.fbc = input.fbc;
  return out;
}

// ---------- İstek bağlamı (çerezler, IP, UA) ----------

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx < 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  });
  return out;
}

export function getRequestIp(request: Request): string | null {
  const h = request.headers;
  const ip =
    h.get('cf-connecting-ip') ||
    h.get('x-real-ip') ||
    (h.get('x-forwarded-for') || '').split(',')[0];
  return ip && ip.trim() ? ip.trim() : null;
}

export interface MetaRequestContext {
  consent: boolean;
  fbp: string | null;
  fbc: string | null;
  clientIp: string | null;
  userAgent: string | null;
  attribution: Record<string, string>;
}

export function readMetaRequestContext(request: Request): MetaRequestContext {
  const cookies = parseCookies(request.headers.get('cookie'));
  let attribution: Record<string, string> = {};
  try {
    const raw = cookies[ATTRIBUTION_COOKIE];
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.entries(parsed).forEach(([k, v]) => {
          if (typeof v === 'string') attribution[k] = v.slice(0, 300);
        });
      }
    }
  } catch {
    attribution = {};
  }

  let fbc = cookies._fbc || null;
  if (!fbc && attribution.fbclid) {
    const ts = Number(attribution.ts) || Date.now();
    fbc = `fb.1.${ts}.${attribution.fbclid}`;
  }

  return {
    consent: cookies[CONSENT_COOKIE] === 'accepted',
    fbp: cookies._fbp || null,
    fbc,
    clientIp: getRequestIp(request),
    userAgent: request.headers.get('user-agent'),
    attribution,
  };
}

// ---------- Gönderim ----------

export interface MetaServerEvent {
  eventName: string;
  eventId: string;
  eventTime?: number; // unix saniye
  eventSourceUrl?: string | null;
  actionSource?: 'website' | 'physical_store' | 'chat' | 'phone_call' | 'other';
  userData: MetaUserData;
  customData?: Record<string, unknown>;
  /** Sadece loglama için */
  orderNumber?: string | null;
}

export interface MetaSendResult {
  status: 'sent' | 'failed' | 'skipped';
  httpStatus?: number;
  fbtraceId?: string;
  error?: string;
}

export async function sendMetaEvents(events: MetaServerEvent[]): Promise<MetaSendResult> {
  if (events.length === 0) return { status: 'skipped', error: 'no events' };

  let result: MetaSendResult;
  if (!isMetaCapiConfigured()) {
    result = { status: 'skipped', error: 'META_CAPI_ACCESS_TOKEN / NEXT_PUBLIC_META_PIXEL_ID tanımlı değil' };
  } else {
    const nowSec = Math.floor(Date.now() / 1000);
    const body: Record<string, unknown> = {
      access_token: process.env.META_CAPI_ACCESS_TOKEN,
      data: events.map((e) => ({
        event_name: e.eventName,
        event_time: e.eventTime || nowSec,
        event_id: e.eventId,
        action_source: e.actionSource || 'website',
        event_source_url: e.eventSourceUrl || undefined,
        user_data: e.userData,
        custom_data: e.customData || undefined,
      })),
    };
    if (process.env.META_TEST_EVENT_CODE) body.test_event_code = process.env.META_TEST_EVENT_CODE;

    try {
      const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${META_PIXEL_ID}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(4000),
        cache: 'no-store',
      });
      const json: any = await res.json().catch(() => ({}));
      result = res.ok
        ? {
            status: 'sent',
            httpStatus: res.status,
            fbtraceId: json?.fbtrace_id,
            // Meta'nın kabul ettiği olay sayısı + uyarı mesajları (teşhis için)
            error:
              Number(json?.events_received) === events.length && !(json?.messages || []).length
                ? undefined
                : `events_received=${json?.events_received ?? '?'} ${JSON.stringify(json?.messages || [])}`.slice(0, 500),
          }
        : {
            status: 'failed',
            httpStatus: res.status,
            fbtraceId: json?.error?.fbtrace_id,
            error: String(json?.error?.message || res.statusText).slice(0, 500),
          };
    } catch (err: any) {
      result = { status: 'failed', error: String(err?.message || err).slice(0, 500) };
    }
  }

  await logMetaEvents(events, result);
  return result;
}

/** meta_capi_events tablosuna kişisel veri içermeyen log yazar (best-effort). */
async function logMetaEvents(events: MetaServerEvent[], result: MetaSendResult) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const supabase = createAdminClient();
    await supabase.from('meta_capi_events').insert(
      events.map((e) => ({
        event_name: e.eventName,
        event_id: e.eventId,
        order_number: e.orderNumber || null,
        value: typeof e.customData?.value === 'number' ? e.customData.value : null,
        currency: typeof e.customData?.currency === 'string' ? e.customData.currency : null,
        status: result.status,
        http_status: result.httpStatus ?? null,
        fbtrace_id: result.fbtraceId ?? null,
        error: result.error ?? null,
      }))
    );
  } catch (err) {
    console.error('[meta] log yazılamadı', err);
  }
}
