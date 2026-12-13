-- Meta (Facebook/Instagram) reklam altyapısı
-- 1) meta_order_context : ödeme başlatılırken müşterinin hash'lenmiş Meta bağlamı (Purchase CAPI için)
-- 2) meta_capi_events   : Conversions API gönderim logu (kişisel veri içermez)
-- 3) meta_ad_insights   : Meta Ads'ten çekilen günlük kampanya/reklam performansı (Kâr-Zarar için)
-- Tüm tablolar RLS açık; yazma yalnızca service_role, okuma yalnızca admin.

CREATE TABLE IF NOT EXISTS public.meta_order_context (
  order_number      text PRIMARY KEY,
  consent           boolean NOT NULL DEFAULT false,
  user_data         jsonb   NOT NULL DEFAULT '{}'::jsonb,  -- SHA-256 hash'li em/ph/fn/ln/ct + ip/ua/fbp/fbc
  attribution       jsonb   NOT NULL DEFAULT '{}'::jsonb,  -- utm_*, fbclid, landing_path
  event_source_url  text,
  purchase_event_id text,
  purchase_sent_at  timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meta_order_context_created_idx ON public.meta_order_context (created_at DESC);

CREATE TABLE IF NOT EXISTS public.meta_capi_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_name   text NOT NULL,
  event_id     text NOT NULL,
  order_number text,
  value        numeric(12,2),
  currency     text,
  status       text NOT NULL CHECK (status IN ('sent','failed','skipped')),
  http_status  integer,
  fbtrace_id   text,
  error        text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meta_capi_events_created_idx ON public.meta_capi_events (created_at DESC);
CREATE INDEX IF NOT EXISTS meta_capi_events_event_id_idx ON public.meta_capi_events (event_id);
CREATE INDEX IF NOT EXISTS meta_capi_events_order_idx ON public.meta_capi_events (order_number) WHERE order_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.meta_ad_insights (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  date              date NOT NULL,
  level             text NOT NULL CHECK (level IN ('account','campaign','adset','ad')),
  object_id         text NOT NULL,           -- seviyeye göre account/campaign/adset/ad id
  account_id        text,
  campaign_id       text,
  campaign_name     text,
  adset_id          text,
  adset_name        text,
  ad_id             text,
  ad_name           text,
  objective         text,
  spend             numeric(12,2) NOT NULL DEFAULT 0,
  impressions       bigint  NOT NULL DEFAULT 0,
  reach             bigint,
  clicks            bigint  NOT NULL DEFAULT 0,
  link_clicks       bigint,
  add_to_cart       integer NOT NULL DEFAULT 0,
  initiate_checkout integer NOT NULL DEFAULT 0,
  purchases         integer NOT NULL DEFAULT 0,
  purchase_value    numeric(12,2) NOT NULL DEFAULT 0,
  currency          text NOT NULL DEFAULT 'TRY',
  ctr               numeric GENERATED ALWAYS AS (CASE WHEN impressions > 0 THEN round(clicks::numeric * 100 / impressions, 4) END) STORED,
  cpc               numeric GENERATED ALWAYS AS (CASE WHEN clicks > 0 THEN round(spend / clicks, 4) END) STORED,
  roas              numeric GENERATED ALWAYS AS (CASE WHEN spend > 0 THEN round(purchase_value / spend, 4) END) STORED,
  raw               jsonb,
  synced_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT meta_ad_insights_unique UNIQUE (date, level, object_id)
);
CREATE INDEX IF NOT EXISTS meta_ad_insights_date_idx ON public.meta_ad_insights (date DESC);
CREATE INDEX IF NOT EXISTS meta_ad_insights_campaign_idx ON public.meta_ad_insights (campaign_id, date DESC);

ALTER TABLE public.meta_order_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_capi_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_ad_insights   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read meta_capi_events" ON public.meta_capi_events;
CREATE POLICY "Admins read meta_capi_events" ON public.meta_capi_events
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admins read meta_ad_insights" ON public.meta_ad_insights;
CREATE POLICY "Admins read meta_ad_insights" ON public.meta_ad_insights
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admins read meta_order_context" ON public.meta_order_context;
CREATE POLICY "Admins read meta_order_context" ON public.meta_order_context
  FOR SELECT USING (public.is_admin());

-- Günlük özet görünümü (kampanya seviyesi) - Kâr-Zarar ekranı ve raporlar için
CREATE OR REPLACE VIEW public.meta_daily_campaign_summary
WITH (security_invoker = true) AS
SELECT date, campaign_id, max(campaign_name) AS campaign_name,
       sum(spend) AS spend, sum(impressions) AS impressions, sum(clicks) AS clicks,
       sum(purchases) AS purchases, sum(purchase_value) AS purchase_value,
       CASE WHEN sum(spend) > 0 THEN round(sum(purchase_value) / sum(spend), 4) END AS roas
FROM public.meta_ad_insights
WHERE level = 'campaign'
GROUP BY date, campaign_id;
