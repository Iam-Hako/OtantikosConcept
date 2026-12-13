import { DataService } from '@/lib/data/store-data';
import { BRAND_NAME, META_CURRENCY, SITE_URL } from '@/lib/meta/config';
import type { Product } from '@/lib/types/ecommerce';

/**
 * Meta Commerce Manager ürün kataloğu feed'i (CSV).
 *
 * Commerce Manager > Katalog > Veri kaynakları > "Zamanlanmış feed" kısmına:
 *   https://www.otantikosconcept.com/api/meta/catalog
 * (META_CATALOG_FEED_TOKEN tanımlıysa sonuna ?token=... ekleyin.)
 *
 * id alanı = Supabase product.id -> Pixel'deki content_ids ile birebir eşleşir,
 * böylece dinamik (Advantage+ katalog) reklamlar çalışır.
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const COLUMNS = [
  'id',
  'title',
  'description',
  'availability',
  'condition',
  'price',
  'link',
  'image_link',
  'additional_image_link',
  'brand',
  'product_type',
  'quantity_to_sell_on_facebook',
] as const;

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function absoluteUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

function cleanText(s: string | null | undefined, max: number): string {
  return (s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function productRow(p: Product): Record<(typeof COLUMNS)[number], string> | null {
  const images = (p.images || [])
    .filter((img) => img.image_url && !img.image_url.includes('logo.webp'))
    .sort((a, b) => Number(b.is_cover) - Number(a.is_cover) || (a.display_order || 0) - (b.display_order || 0))
    .map((img) => absoluteUrl(img.image_url));
  if (images.length === 0) return null; // Meta görselsiz ürünü reddeder

  const price = Number(p.price);
  if (!Number.isFinite(price) || price <= 0) return null;

  const activeVariants = (p.variants || []).filter((v) => v.is_active !== false);
  const stock = activeVariants.length > 0
    ? Math.min(Number(p.stock) || 0, activeVariants.reduce((a, v) => a + (Number(v.stock) || 0), 0))
    : Number(p.stock) || 0;

  return {
    id: p.id,
    title: cleanText(p.name, 150),
    description: cleanText(p.description || p.short_description || p.name, 5000),
    availability: stock > 0 ? 'in stock' : 'out of stock',
    condition: 'new',
    price: `${price.toFixed(2)} ${META_CURRENCY}`,
    link: `${SITE_URL}/urun/${encodeURIComponent(p.slug)}`,
    image_link: images[0],
    additional_image_link: images.slice(1, 11).join(','),
    brand: BRAND_NAME,
    product_type: cleanText(p.category?.name || '', 750),
    quantity_to_sell_on_facebook: String(Math.max(0, stock)),
  };
}

export async function GET(request: Request) {
  const requiredToken = process.env.META_CATALOG_FEED_TOKEN;
  if (requiredToken) {
    const token = new URL(request.url).searchParams.get('token');
    if (token !== requiredToken) return new Response('Unauthorized', { status: 401 });
  }

  const products = await DataService.getPublicProducts();
  const rows = products.map(productRow).filter((r): r is NonNullable<typeof r> => r !== null);

  const csv = [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => csvCell(r[c])).join(','))].join('\n');

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'inline; filename="otantikos-meta-catalog.csv"',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
