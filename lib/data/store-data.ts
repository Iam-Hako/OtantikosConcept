// Central High-Resilience Data Layer for Otantikos Concept
// Connects to Supabase PostgreSQL with automated client-side & local state synchronization

import { 
  Product, 
  Category, 
  Order, 
  OrderStatus,
  PaymentStatus,
  ReturnRequest, 
  Question, 
  Review, 
  LiveChatSession, 
  LiveChatMessage, 
  WholesaleRequest,
  AccountingTransaction,
  ProfitSummary,
  ProductProfitStat,
  UserAddress,
  HomeBanner
} from '@/lib/types/ecommerce';
import { createClient } from '@/lib/supabase/client';
import { safeDecodeURIComponent } from '@/lib/utils/format';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function deduplicateOrders(list: Order[]): Order[] {
  if (!Array.isArray(list)) return [];
  const seenIds = new Set<string>();
  const seenNumbers = new Set<string>();
  const recentFingerprints = new Map<string, { timestamp: number; index: number }>();
  const result: Order[] = [];

  for (const ord of list) {
    if (!ord) continue;
    const idKey = (ord.id || '').trim().toLowerCase();
    const numKey = (ord.order_number || '').trim().toUpperCase();

    if ((idKey && seenIds.has(idKey)) || (numKey && seenNumbers.has(numKey))) {
      continue;
    }

    // Detect rapid accidental duplicate submissions (same customer phone/name + same total_amount + same item count within 20s)
    const phoneKey = (ord.shipping_address?.phone || ord.guest_phone || '').replace(/\D/g, '');
    const nameKey = (ord.shipping_address?.full_name || ord.guest_name || '').trim().toLowerCase();
    const itemCount = Array.isArray(ord.items) ? ord.items.length : 0;
    const fingerprint = `${phoneKey || nameKey}|${Number(ord.total_amount).toFixed(2)}|${itemCount}|${ord.delivery_type || ''}`;
    const createdTs = new Date(ord.created_at || 0).getTime();

    if ((phoneKey || nameKey) && createdTs > 0 && recentFingerprints.has(fingerprint)) {
      const prev = recentFingerprints.get(fingerprint)!;
      if (Math.abs(prev.timestamp - createdTs) < 20000) {
        // Keep the paid one if one is paid and the other is pending
        const prevOrd = result[prev.index];
        if (prevOrd && prevOrd.payment_status !== 'paid' && ord.payment_status === 'paid') {
          result[prev.index] = ord;
        }
        continue;
      }
    }

    const idx = result.length;
    result.push(ord);
    if (idKey) seenIds.add(idKey);
    if (numKey) seenNumbers.add(numKey);
    if ((phoneKey || nameKey) && createdTs > 0) {
      recentFingerprints.set(fingerprint, { timestamp: createdTs, index: idx });
    }
  }

  return result;
}

async function hydrateOrderProductSlugs(orders: Order[], supabase?: any): Promise<Order[]> {
  if (!Array.isArray(orders) || orders.length === 0) return [];

  // First pass: copy joined product.slug if present, or resolve from runtimeProducts
  const byId = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const p of runtimeProducts) {
    if (p.id && p.slug) byId.set(p.id, p.slug);
    if (p.name && p.slug) byName.set(normalizeTurkish(p.name), p.slug);
  }

  let needsDbLookup = false;
  const missingProdIds = new Set<string>();
  const missingNames = new Set<string>();

  for (const ord of orders) {
    if (!Array.isArray(ord.items)) continue;
    for (const item of ord.items) {
      const resolved =
        item.product_slug ||
        item.product?.slug ||
        (item.product_id ? byId.get(item.product_id) : undefined) ||
        (item.product_name ? byName.get(normalizeTurkish(item.product_name)) : undefined);
      if (resolved) {
        item.product_slug = resolved;
      } else {
        needsDbLookup = true;
        if (item.product_id && UUID_REGEX.test(item.product_id)) {
          missingProdIds.add(item.product_id);
        }
        if (item.product_name) {
          missingNames.add(item.product_name);
        }
      }
    }
  }

  if (needsDbLookup && supabase) {
    try {
      if (missingProdIds.size > 0) {
        const { data: prodByIds } = await supabase
          .from('products')
          .select('id, name, slug')
          .in('id', Array.from(missingProdIds));
        if (Array.isArray(prodByIds)) {
          for (const pr of prodByIds) {
            if (pr.id && pr.slug) byId.set(pr.id, pr.slug);
            if (pr.name && pr.slug) byName.set(normalizeTurkish(pr.name), pr.slug);
          }
        }
      }

      const stillMissingNames = Array.from(missingNames).filter((nm) => !byName.has(normalizeTurkish(nm)));
      if (stillMissingNames.length > 0) {
        const { data: prodByNames } = await supabase
          .from('products')
          .select('id, name, slug')
          .in('name', stillMissingNames);
        if (Array.isArray(prodByNames)) {
          for (const pr of prodByNames) {
            if (pr.id && pr.slug) byId.set(pr.id, pr.slug);
            if (pr.name && pr.slug) byName.set(normalizeTurkish(pr.name), pr.slug);
          }
        }
      }

      for (const ord of orders) {
        if (!Array.isArray(ord.items)) continue;
        for (const item of ord.items) {
          if (!item.product_slug) {
            item.product_slug =
              (item.product_id ? byId.get(item.product_id) : undefined) ||
              (item.product_name ? byName.get(normalizeTurkish(item.product_name)) : undefined) ||
              null;
          }
        }
      }
    } catch {
      // Ignore slug lookup error
    }
  }

  return orders;
}

export function normalizeTurkish(text: string): string {
  if (!text) return '';
  return text
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .toLowerCase()
    .trim();
}

// Purge any leftover legacy mock or cache data to guarantee pure Supabase Single Source of Truth
if (typeof window !== 'undefined') {
  try {
    const keysToPurge = [
      'otantikos_categories',
      'otantikos_kargo_cache',
      'otantikos_products',
      'otantikos_orders',
      'otantikos_returns',
      'otantikos_questions',
      'otantikos_reviews',
      'otantikos_mock_data_legacy',
      'otantikos_legacy_v0'
    ];
    keysToPurge.forEach((k) => localStorage.removeItem(k));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('otantikos_saved_addresses_') || key.startsWith('otantikos_categories'))) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore
  }
}

// In-Memory Runtime Store (Ephemeral memory only - 0 localStorage usage)
let runtimeProducts: Product[] = [];
let runtimeOrders: Order[] = [];
let runtimeReturns: ReturnRequest[] = [];
let runtimeQuestions: Question[] = [];
let runtimeReviews: Review[] = [];
let runtimeChatSessions: LiveChatSession[] = [];
let runtimeWholesale: WholesaleRequest[] = [];
let runtimeTransactions: AccountingTransaction[] = [];
let runtimeAddresses: UserAddress[] = [];

export function deduplicateLiveChatMessages(messages: LiveChatMessage[]): LiveChatMessage[] {
  if (!Array.isArray(messages)) return [];
  const result: LiveChatMessage[] = [];

  for (const m of messages) {
    if (!m || !m.message_text) continue;

    // Exact ID match
    const exactIndex = result.findIndex((existing) => existing.id && m.id && existing.id === m.id);
    if (exactIndex >= 0) {
      result[exactIndex] = m;
      continue;
    }

    // Temporary optimistic ID replacing with real Supabase UUID
    const tempIndex = result.findIndex((existing) => {
      const isExistingTemp = !existing.id || existing.id.startsWith('msg-') || existing.id.startsWith('temp-');
      const isIncomingReal = m.id && !m.id.startsWith('msg-') && !m.id.startsWith('temp-');
      if (isExistingTemp && isIncomingReal && existing.sender_type === m.sender_type && existing.message_text.trim() === m.message_text.trim()) {
        const time1 = new Date(existing.created_at).getTime();
        const time2 = new Date(m.created_at).getTime();
        return Math.abs(time1 - time2) < 20000;
      }
      return false;
    });

    if (tempIndex >= 0) {
      result[tempIndex] = m;
    } else {
      result.push(m);
    }
  }

  return result.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

export const DEFAULT_STORE_CATEGORIES: Category[] = [];

let runtimeCategories: Category[] = [];

export const DEFAULT_HOME_BANNERS: HomeBanner[] = [
  {
    id: 'banner-default-1',
    title: 'Yeni Dönemde Tarzını Yansıt!',
    subtitle: 'Eminönü Tahtakale vitrinimizden sevimli kırtasiye, defter ve tasarım hediyelik koleksiyonları.',
    badge_text: 'YENİ DÖNEM',
    image_url: '/images/miniso_otantikos_banner.jpg',
    mobile_image_url: '/images/miniso_otantikos_banner_mobile.jpg?v=20260909_1',
    button_text: 'Hemen Alışverişe Başla',
    button_url: '/kategori/tum-urunler',
    bg_gradient: 'from-sky-200/60 via-rose-100/50 to-amber-100/60',
    display_order: 1,
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'banner-default-2',
    title: 'Sevimli Sürpriz Figür & Blind Box',
    subtitle: 'En trend sevimli figürler, anime karakterleri ve sürpriz kutuları şimdi keşfet!',
    badge_text: 'SÜRPRİZ KUTU',
    image_url: '/images/banner_sanrio_blindbox.jpg',
    mobile_image_url: '/images/banner_sanrio_blindbox_mobile.jpg?v=20260909_1',
    button_text: 'Koleksiyonu İncele',
    button_url: '/kategori/tum-urunler',
    bg_gradient: 'from-pink-100 via-rose-50 to-purple-100',
    display_order: 2,
    is_active: true,
    created_at: '2026-01-02T00:00:00.000Z',
  },
  {
    id: 'banner-default-3',
    title: 'Yumuşacık Peluş & Sevimli Hediyelikler',
    subtitle: 'Tahtakale Eminönü özel peluş ayıcıklar, sevimli minderler ve şık çalışma masası gereçleri.',
    badge_text: 'ÖZEL KOLEKSİYON',
    image_url: '/images/banner_cute_plush_toys.jpg',
    mobile_image_url: '/images/banner_cute_plush_toys_mobile.jpg?v=20260909_1',
    button_text: 'Şimdi Keşfet',
    button_url: '/kategori/tum-urunler',
    bg_gradient: 'from-amber-100 via-yellow-50 to-orange-100',
    display_order: 3,
    is_active: true,
    created_at: '2026-01-03T00:00:00.000Z',
  },
];

let runtimeBanners: HomeBanner[] = [...DEFAULT_HOME_BANNERS];

function upgradeCatalogImgUrl(url: string | null | undefined): string | null | undefined {
  if (typeof url === 'string' && url.startsWith('/images/katalog/') && !url.endsWith('?v=2')) {
    return `${url.split('?')[0]}?v=2`;
  }
  return url;
}

function normalizeProductRow(p: any): Product {
  const sortedImages = Array.isArray(p.images)
    ? [...p.images]
        .sort((a: any, b: any) => (Number(a.display_order) || 0) - (Number(b.display_order) || 0))
        .map((img: any) => ({ ...img, image_url: upgradeCatalogImgUrl(img.image_url) || img.image_url }))
    : [];
  const sortedVariants = Array.isArray(p.variants)
    ? [...p.variants]
        .sort((a: any, b: any) => {
          if (a.sku && b.sku) {
            return String(a.sku).localeCompare(String(b.sku), undefined, { numeric: true });
          }
          return 0;
        })
        .map((v: any) => ({ ...v, image_url: upgradeCatalogImgUrl(v.image_url) ?? null }))
    : [];

  return {
    ...p,
    images: sortedImages,
    variants: sortedVariants,
    is_published: p.is_published ?? true,
    wholesale_price: p.wholesale_price ? Number(p.wholesale_price) : null,
  } as Product;
}

export const DataService = {
  // ==========================================
  // 1. PRODUCTS & CATALOG
  // ==========================================
  async getProducts(): Promise<Product[]> {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('products')
        .select(`
          *,
          category:categories(*),
          images:product_images(*),
          variants:product_variants(*),
          specifications:product_specifications(*)
        `)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (!error && data) {
        runtimeProducts = data.map(normalizeProductRow);
        
        return runtimeProducts;
      }
    } catch {
      // Fallback
    }

    const localProds = runtimeProducts;
    return localProds.filter(p => p.is_active);
  },

  async getPublicProducts(): Promise<Product[]> {
    const all = await this.getProducts();
    return all
      .filter(p => p.is_active && p.is_published !== false)
      .map(p => ({ ...p, cost_price: null }));
  },

  async toggleProductPublish(id: string, isPublished: boolean): Promise<boolean> {
    const idx = runtimeProducts.findIndex(p => p.id === id);
    if (idx > -1) {
      runtimeProducts[idx].is_published = isPublished;
      runtimeProducts[idx].updated_at = new Date().toISOString();
    }
    return true;
  },

  async getAllAdminProducts(): Promise<Product[]> {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('products')
        .select(`
          *,
          category:categories(*),
          images:product_images(*),
          variants:product_variants(*),
          specifications:product_specifications(*)
        `)
        .order('created_at', { ascending: false });

      if (!error && data) {
        runtimeProducts = data.map(normalizeProductRow);
        
        return runtimeProducts;
      }
    } catch {
      // Fallback
    }

    return runtimeProducts;
  },

  async getProductBySlug(slug: string): Promise<Product | null> {
    const raw = (slug || '').trim();
    const decoded = safeDecodeURIComponent(raw).trim().toLowerCase();
    const candidates = Array.from(new Set([raw, decoded].filter(Boolean)));
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('products')
        .select(`
          *,
          category:categories(*),
          images:product_images(*),
          variants:product_variants(*),
          specifications:product_specifications(*)
        `)
        .in('slug', candidates)
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeProductRow(data);
        return { ...normalized, cost_price: null };
      }
    } catch {
      // Fallback
    }
    const products = await this.getPublicProducts();
    return products.find(p => p.slug === raw || p.slug === decoded || p.id === raw) || null;
  },

  async getProductById(id: string): Promise<Product | null> {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('products')
        .select(`
          *,
          category:categories(*),
          images:product_images(*),
          variants:product_variants(*),
          specifications:product_specifications(*)
        `)
        .eq('id', id)
        .maybeSingle();

      if (!error && data) {
        return normalizeProductRow(data);
      }
    } catch {
      // Fallback
    }
    const products = await this.getAllAdminProducts();
    return products.find(p => p.id === id) || null;
  },

  async search(query: string, onlyPublished: boolean = true): Promise<Product[]> {
    const products = onlyPublished ? await this.getPublicProducts() : await this.getProducts();
    if (!query || !query.trim()) return products;
    const q = normalizeTurkish(query);

    return products.filter((p) => {
      const nameMatch = normalizeTurkish(p.name).includes(q);
      const skuMatch = p.sku ? normalizeTurkish(p.sku).includes(q) : false;
      const catMatch = p.category?.name ? normalizeTurkish(p.category.name).includes(q) : false;
      const descMatch = p.description ? normalizeTurkish(p.description).includes(q) : false;
      return nameMatch || skuMatch || catMatch || descMatch;
    });
  },

  async saveProduct(productData: Partial<Product>): Promise<Product> {
    const localList = runtimeProducts;
    const existingIdx = localList.findIndex(p => p.id === productData.id || p.slug === productData.slug);

    let savedProduct: Product;

    const categories = await this.getCategories();
    const resolvedCat = categories.find(c => c.id === productData.category_id) || null;
    const formattedVariants = (productData.variants || []).map((v, i) => ({
      ...v,
      id: v.id || `var-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`,
      stock: Number(productData.stock) <= 0 ? 0 : Math.max(0, Number(v.stock) || 0),
    }));

    if (existingIdx > -1) {
      savedProduct = {
        ...localList[existingIdx],
        ...productData,
        category: productData.category_id !== undefined ? resolvedCat : localList[existingIdx].category,
        variants: productData.variants !== undefined ? formattedVariants : localList[existingIdx].variants,
        updated_at: new Date().toISOString(),
      } as Product;
      localList[existingIdx] = savedProduct;
    } else {
      const generatedSku = productData.sku && productData.sku.trim()
        ? productData.sku.trim()
        : `OTK-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      savedProduct = {
        id: productData.id || `prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        name: productData.name || 'Yeni Ürün',
        slug: productData.slug || `yeni-urun-${Date.now()}`,
        description: productData.description || '',
        short_description: productData.short_description || '',
        price: Number(productData.price || 0),
        cost_price: productData.cost_price !== undefined && productData.cost_price !== null ? Number(productData.cost_price) : null,
        wholesale_price: productData.wholesale_price ? Number(productData.wholesale_price) : null,
        desi: productData.desi !== undefined && productData.desi !== null ? Number(productData.desi) : 1,
        stock: Number(productData.stock || 0),
        sku: generatedSku,
        is_published: productData.is_published ?? true,
        category_id: productData.category_id || null,
        category: resolvedCat,
        is_featured: productData.is_featured ?? false,
        is_new: productData.is_new ?? true,
        is_active: productData.is_active ?? true,
        rating: 5.0,
        review_count: 0,
        video_url: productData.video_url || null,
        images: productData.images && productData.images.length > 0 ? productData.images : [],
        variants: formattedVariants,
        specifications: productData.specifications || [],
        created_at: new Date().toISOString(),
      };
      localList.unshift(savedProduct);
    }

    runtimeProducts = localList;
    

    // Persist parent product and sub-tables to Supabase
    try {
      const supabase = createClient();
      const isCustomId = savedProduct.id.startsWith('prod-');
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(savedProduct.id);
      const conflictTarget = isUuid ? 'id' : 'slug';
      
      const { data: upsertedProduct, error: prodErr } = await supabase
        .from('products')
        .upsert({
          id: isUuid ? savedProduct.id : undefined,
          name: savedProduct.name,
          slug: savedProduct.slug,
          description: savedProduct.description,
          short_description: savedProduct.short_description,
          price: savedProduct.price,
          cost_price: savedProduct.cost_price,
          wholesale_price: savedProduct.wholesale_price,
          is_published: savedProduct.is_published,
          stock: savedProduct.stock,
          sku: savedProduct.sku,
          category_id: savedProduct.category_id && UUID_REGEX.test(savedProduct.category_id) ? savedProduct.category_id : null,
          is_featured: savedProduct.is_featured,
          is_new: savedProduct.is_new,
          is_active: savedProduct.is_active,
          video_url: savedProduct.video_url,
        }, { onConflict: conflictTarget })
        .select()
        .maybeSingle();

      if (!prodErr && upsertedProduct) {
        const prodDbId = upsertedProduct.id;
        savedProduct.id = prodDbId;

        // Sync Variants (Always delete first to remove deleted variants)
        if (savedProduct.variants !== undefined) {
          await supabase.from('product_variants').delete().eq('product_id', prodDbId);
          if (savedProduct.variants.length > 0) {
            await supabase.from('product_variants').insert(
              savedProduct.variants.map((v) => ({
                product_id: prodDbId,
                name: v.name,
                value: v.value,
                stock: v.stock,
                price_override: v.price_override || null,
                is_active: v.is_active ?? true,
              }))
            );
          }
        }

        // Sync Images (Always delete first to remove deleted photos/cover)
        if (savedProduct.images !== undefined) {
          await supabase.from('product_images').delete().eq('product_id', prodDbId);
          if (savedProduct.images.length > 0) {
            await supabase.from('product_images').insert(
              savedProduct.images.map((img, i) => ({
                product_id: prodDbId,
                image_url: img.image_url,
                is_cover: img.is_cover || i === 0,
                display_order: img.display_order || i + 1,
              }))
            );
          }
        }

        // Sync Specifications (Always delete first to remove deleted specs)
        if (savedProduct.specifications !== undefined) {
          await supabase.from('product_specifications').delete().eq('product_id', prodDbId);
          if (savedProduct.specifications.length > 0) {
            await supabase.from('product_specifications').insert(
              savedProduct.specifications.map((s, i) => ({
                product_id: prodDbId,
                spec_key: s.spec_key,
                spec_value: s.spec_value,
                display_order: s.display_order || i + 1,
              }))
            );
          }
        }
      }
    } catch {
      // Fallback to local
    }

    return savedProduct;
  },

  async updateQuickStockAndPrice(
    productId: string, 
    newStock: number, 
    newPrice: number, 
    newCostPrice?: number | null,
    newWholesalePrice?: number | null, 
    newIsPublished?: boolean
  ): Promise<boolean> {
    const localList = runtimeProducts;
    const idx = localList.findIndex(p => p.id === productId);
    if (idx > -1) {
      localList[idx].stock = newStock;
      if (newStock <= 0 && localList[idx].variants) {
        localList[idx].variants = localList[idx].variants.map(v => ({ ...v, stock: 0 }));
      }
      localList[idx].price = newPrice;
      if (newCostPrice !== undefined) localList[idx].cost_price = newCostPrice;
      if (newWholesalePrice !== undefined) localList[idx].wholesale_price = newWholesalePrice;
      if (newIsPublished !== undefined) localList[idx].is_published = newIsPublished;
      localList[idx].updated_at = new Date().toISOString();
      runtimeProducts = localList;
    }

    try {
      const supabase = createClient();
      if (!productId.startsWith('prod-')) {
        const updatePayload: any = { stock: newStock, price: newPrice };
        if (newCostPrice !== undefined) updatePayload.cost_price = newCostPrice;
        if (newWholesalePrice !== undefined) updatePayload.wholesale_price = newWholesalePrice;
        if (newIsPublished !== undefined) updatePayload.is_published = newIsPublished;
        await supabase.from('products').update(updatePayload).eq('id', productId);
      }
    } catch {
      // Fallback
    }

    return true;
  },

  async deleteProduct(productId: string): Promise<boolean> {
    let localList = runtimeProducts;
    localList = localList.filter(p => p.id !== productId && p.slug !== productId);
    runtimeProducts = localList;

    try {
      const supabase = createClient();
      await supabase.from('product_images').delete().eq('product_id', productId);
      await supabase.from('product_variants').delete().eq('product_id', productId);
      await supabase.from('product_specifications').delete().eq('product_id', productId);
      await supabase.from('reviews').delete().eq('product_id', productId);
      await supabase.from('questions').delete().eq('product_id', productId);
      await supabase.from('in_stock_alerts').delete().eq('product_id', productId);
      if (UUID_REGEX.test(productId)) {
        await supabase.from('products').delete().eq('id', productId);
      } else {
        await supabase.from('products').delete().eq('slug', productId);
      }
    } catch {
      // Ignore
    }
    return true;
  },

  // ==========================================
  // 2. CATEGORIES
  // ==========================================
  async getCategories(): Promise<Category[]> {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('display_order', { ascending: true });

      if (!error && data) {
        runtimeCategories = data as Category[];
        return runtimeCategories;
      }
      if (error) {
        console.error('DataService getCategories Supabase error:', error.message);
      }
    } catch (err) {
      console.error('DataService getCategories error:', err);
    }

    return runtimeCategories;
  },

  async saveCategory(cat: Partial<Category>): Promise<Category> {
    const isUuid = cat.id ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cat.id) : false;
    const supabase = createClient();
    const payload: any = {
      name: cat.name,
      slug: cat.slug,
      description: cat.description || '',
      image_url: cat.image_url || '',
      display_order: Number(cat.display_order) || 1,
      is_active: cat.is_active ?? true,
    };
    if (cat.icon) payload.icon = cat.icon;
    if (isUuid && cat.id) {
      payload.id = cat.id;
    }

    let saved = {
      id: cat.id || `cat-${Date.now()}`,
      name: cat.name || 'Yeni Kategori',
      slug: cat.slug || `kategori-${Date.now()}`,
      description: cat.description || '',
      image_url: cat.image_url || '',
      icon: cat.icon || null,
      display_order: Number(cat.display_order) || 1,
      is_active: cat.is_active ?? true,
      created_at: new Date().toISOString(),
    } as Category;

    try {
      const conflictTarget = isUuid ? 'id' : 'slug';
      let { data, error } = await supabase
        .from('categories')
        .upsert(payload, { onConflict: conflictTarget })
        .select()
        .maybeSingle();

      if (error && error.message?.includes('icon')) {
        delete payload.icon;
        const retry = await supabase
          .from('categories')
          .upsert(payload, { onConflict: conflictTarget })
          .select()
          .maybeSingle();
        data = retry.data;
        error = retry.error;
      }

      if (!error && data) {
        saved = data as Category;
      } else if (error) {
        console.error('DataService saveCategory Supabase error:', error.message);
      }
    } catch (err) {
      console.error('DataService saveCategory error:', err);
    }

    const idx = runtimeCategories.findIndex((c) => c.id === saved.id || c.slug === saved.slug);
    if (idx > -1) {
      runtimeCategories[idx] = saved;
    } else {
      runtimeCategories.push(saved);
    }
    return saved;
  },

  async deleteCategory(categoryId: string): Promise<boolean> {
    try {
      const supabase = createClient();
      await supabase.from('products').update({ category_id: null }).eq('category_id', categoryId);
      if (UUID_REGEX.test(categoryId)) {
        await supabase.from('categories').delete().eq('id', categoryId);
      } else {
        await supabase.from('categories').delete().eq('slug', categoryId);
      }
      runtimeCategories = runtimeCategories.filter((c) => c.id !== categoryId && c.slug !== categoryId);
      return true;
    } catch (err) {
      console.error('DataService deleteCategory error:', err);
      return false;
    }
  },

  // ==========================================
  // 2.5 BANNERS & HERO SLIDER
  // ==========================================
  async getHomeBanners(): Promise<HomeBanner[]> {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('home_banners')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true });

      if (!error && data && data.length > 0) {
        runtimeBanners = data as HomeBanner[];
        return runtimeBanners;
      }
      if (error) {
        console.error('DataService getHomeBanners Supabase error:', error.message);
      }
    } catch (err) {
      console.error('DataService getHomeBanners error:', err);
    }

    const activeList = runtimeBanners.filter((b) => b.is_active);
    return activeList.length > 0 ? activeList : DEFAULT_HOME_BANNERS;
  },

  async getAllAdminBanners(): Promise<HomeBanner[]> {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('home_banners')
        .select('*')
        .order('display_order', { ascending: true });

      if (!error && data && data.length > 0) {
        runtimeBanners = data as HomeBanner[];
        return runtimeBanners;
      }
      if (error) {
        console.error('DataService getAllAdminBanners Supabase error:', error.message);
      }
    } catch (err) {
      console.error('DataService getAllAdminBanners error:', err);
    }

    return runtimeBanners.length > 0 ? runtimeBanners : DEFAULT_HOME_BANNERS;
  },

  async saveBanner(banner: Partial<HomeBanner>): Promise<HomeBanner> {
    const list = runtimeBanners.length > 0 ? [...runtimeBanners] : [...DEFAULT_HOME_BANNERS];
    const idx = list.findIndex(b => b.id === banner.id);

    let savedBanner: HomeBanner;
    if (idx > -1) {
      savedBanner = { ...list[idx], ...banner } as HomeBanner;
      list[idx] = savedBanner;
    } else {
      savedBanner = {
        id: banner.id || `banner-${Date.now()}`,
        title: banner.title || 'Yeni Kampanya',
        subtitle: banner.subtitle || '',
        badge_text: banner.badge_text || '',
        image_url: banner.image_url || '/images/miniso_otantikos_banner.jpg',
        mobile_image_url: banner.mobile_image_url || banner.image_url || '/images/miniso_otantikos_banner_mobile.jpg?v=20260909_1',
        button_text: banner.button_text || 'Hemen Keşfet',
        button_url: banner.button_url || '/kategori/tum-urunler',
        bg_gradient: banner.bg_gradient || 'from-sky-200/60 via-rose-100/50 to-amber-100/60',
        display_order: banner.display_order ?? (list.length + 1),
        is_active: banner.is_active ?? true,
        created_at: new Date().toISOString(),
      };
      list.push(savedBanner);
    }

    runtimeBanners = list;

    try {
      const supabase = createClient();
      const isUuid = savedBanner.id ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(savedBanner.id) : false;
      const { data, error } = await supabase
        .from('home_banners')
        .upsert({
          id: isUuid ? savedBanner.id : undefined,
          title: savedBanner.title,
          subtitle: savedBanner.subtitle,
          badge_text: savedBanner.badge_text,
          image_url: savedBanner.image_url,
          mobile_image_url: savedBanner.mobile_image_url,
          button_text: savedBanner.button_text,
          button_url: savedBanner.button_url,
          bg_gradient: savedBanner.bg_gradient,
          display_order: savedBanner.display_order,
          is_active: savedBanner.is_active,
        })
        .select()
        .maybeSingle();

      if (error) {
        // Sessizce yutmak, afişin "kaydedildi" görünüp sayfayı yenileyince kaybolmasına yol açıyordu.
        throw new Error(error.message);
      }
      if (data) {
        savedBanner.id = data.id;
        const replaceIdx = runtimeBanners.findIndex(b => b.id === banner.id);
        if (replaceIdx > -1) runtimeBanners[replaceIdx] = savedBanner;
      }
    } catch (err) {
      console.error('DataService saveBanner error:', err);
      throw err;
    }

    return savedBanner;
  },

  async deleteBanner(bannerId: string): Promise<boolean> {
    runtimeBanners = runtimeBanners.filter(b => b.id !== bannerId);

    try {
      const isUuid = bannerId ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bannerId) : false;
      if (isUuid) {
        const supabase = createClient();
        await supabase.from('home_banners').delete().eq('id', bannerId);
      }
    } catch {
      // Ignore
    }
    return true;
  },

  async toggleBannerActive(bannerId: string, isActive: boolean): Promise<boolean> {
    const idx = runtimeBanners.findIndex(b => b.id === bannerId);
    if (idx > -1) {
      runtimeBanners[idx].is_active = isActive;
    }

    try {
      const isUuid = bannerId ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bannerId) : false;
      if (isUuid) {
        const supabase = createClient();
        await supabase.from('home_banners').update({ is_active: isActive }).eq('id', bannerId);
      }
    } catch {
      // Ignore
    }
    return true;
  },

  async resetDefaultBanners(): Promise<HomeBanner[]> {
    runtimeBanners = [...DEFAULT_HOME_BANNERS];
    return runtimeBanners;
  },

  // ==========================================
  // 3. ORDERS
  // ==========================================
  async getOrders(userId?: string): Promise<Order[]> {
    try {
      const supabase = createClient();
      let query = supabase
        .from('orders')
        .select('*, items:order_items(*, product:products(slug))')
        .order('created_at', { ascending: false });
      
      if (userId) query = query.eq('user_id', userId);
      let { data, error } = await query;

      if (error) {
        let fallbackQuery = supabase
          .from('orders')
          .select('*, items:order_items(*)')
          .order('created_at', { ascending: false });
        if (userId) fallbackQuery = fallbackQuery.eq('user_id', userId);
        const fb = await fallbackQuery;
        data = fb.data as any;
        error = fb.error;
      }
      
      if (!error && data) {
        const cleanList = await hydrateOrderProductSlugs(deduplicateOrders(data as Order[]), supabase);
        if (!userId && (cleanList.length > 0 || runtimeOrders.length === 0)) {
          runtimeOrders = cleanList;
        }
        if (cleanList.length > 0) {
          return cleanList;
        }
      }
    } catch {
      // Fallback
    }

    const localOrders = deduplicateOrders(runtimeOrders);
    if (userId) return localOrders.filter(o => o.user_id === userId);
    return localOrders;
  },

  async getOrderByNumber(orderNumber: string, emailOrName?: string): Promise<Order | null> {
    const cleanNumber = orderNumber ? orderNumber.trim().toUpperCase() : '';
    if (!cleanNumber) return null;

    if (typeof window !== 'undefined') {
      try {
        const url = `/api/orders/track?order_number=${encodeURIComponent(cleanNumber)}${emailOrName ? `&email=${encodeURIComponent(emailOrName.trim())}` : ''}`;
        const res = await fetch(url);
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.order) {
            return json.order as Order;
          }
        }
      } catch {
        // Fallback to direct client
      }
    }

    try {
      const supabase = createClient();
      let { data, error } = await supabase
        .from('orders')
        .select('*, items:order_items(*, product:products(slug))')
        .eq('order_number', cleanNumber)
        .maybeSingle();

      if (error) {
        const fb = await supabase
          .from('orders')
          .select('*, items:order_items(*)')
          .eq('order_number', cleanNumber)
          .maybeSingle();
        data = fb.data as any;
        error = fb.error;
      }

      if (!error && data) {
        const [found] = await hydrateOrderProductSlugs([data as Order], supabase);
        if (emailOrName !== undefined) {
          const q = emailOrName.trim().toLowerCase();
          if (!q) return null;
          const guestEmail = (found.guest_email || '').trim().toLowerCase();
          const name = (found.shipping_address?.full_name || found.guest_name || '').trim().toLowerCase();
          if (guestEmail !== q && name !== q && !(q.length >= 3 && (guestEmail.includes(q) || name.includes(q)))) {
            return null;
          }
        }
        return found;
      }
    } catch {
      // Fallback
    }

    const orders = await this.getOrders();
    const found = orders.find(o => o.order_number.toUpperCase() === cleanNumber || (o.tracking_number || '').toUpperCase() === cleanNumber);
    if (!found) return null;

    if (emailOrName !== undefined) {
      const q = emailOrName.trim().toLowerCase();
      if (!q) return null;
      const guestEmail = (found.guest_email || '').trim().toLowerCase();
      const name = (found.shipping_address?.full_name || found.guest_name || '').trim().toLowerCase();
      if (guestEmail !== q && name !== q && !(q.length >= 3 && (guestEmail.includes(q) || name.includes(q)))) {
        return null;
      }
    }
    return found;
  },

  async getOrderById(orderId: string): Promise<Order | null> {
    if (!orderId) return null;
    const cleanId = orderId.trim();

    // 1. Direct authenticated Supabase lookup first (works in both Admin browser session and Server Admin Client)
    try {
      const supabase = createClient();
      const isUuid = UUID_REGEX.test(cleanId);
      let query = supabase.from('orders').select('*, items:order_items(*, product:products(slug))');
      if (isUuid) {
        query = query.eq('id', cleanId.toLowerCase());
      } else {
        query = query.eq('order_number', cleanId.toUpperCase());
      }
      let { data, error } = await query.maybeSingle();

      if (error) {
        let fbQuery = supabase.from('orders').select('*, items:order_items(*)');
        if (isUuid) {
          fbQuery = fbQuery.eq('id', cleanId.toLowerCase());
        } else {
          fbQuery = fbQuery.eq('order_number', cleanId.toUpperCase());
        }
        const fb = await fbQuery.maybeSingle();
        data = fb.data as any;
        error = fb.error;
      }

      if (!error && data) {
        const [hydrated] = await hydrateOrderProductSlugs([data as Order], supabase);
        return hydrated;
      }
    } catch {
      // Fallback
    }

    // 2. Fallback to /api/orders/track in browser
    if (typeof window !== 'undefined') {
      try {
        const url = `/api/orders/track?order_number=${encodeURIComponent(cleanId)}`;
        const res = await fetch(url);
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.order) {
            return json.order as Order;
          }
        }
      } catch {
        // Fallback
      }
    }

    const orders = await this.getOrders();
    return orders.find(o => o.id === cleanId || o.id.toLowerCase() === cleanId.toLowerCase() || o.order_number === cleanId || o.order_number === cleanId.toUpperCase()) || null;
  },

  syncRuntimeProductId(oldId: string, newUuid: string) {
    const p = runtimeProducts.find(prod => prod.id === oldId || prod.id === newUuid);
    if (p) p.id = newUuid;
  },

  syncRuntimeCategoryId(oldId: string, newUuid: string) {
    const c = runtimeCategories.find(cat => cat.id === oldId || cat.id === newUuid);
    if (c) c.id = newUuid;
  },

  async createOrder(orderData: Partial<Order>): Promise<Order> {
    const validDelivery: 'kargo' | 'magaza_teslim' = 
      orderData.delivery_type === 'magaza_teslim' || orderData.delivery_type === 'pickup' || (orderData.delivery_type as any) === 'magazadan_teslim' 
        ? 'magaza_teslim' 
        : 'kargo';

    const orderPaymentStatus: PaymentStatus = orderData.payment_status || 'paid';
    const initialStatus: OrderStatus = orderData.status || 'siparis_alindi';

    // Server-side idempotency guard: prevent accidental double order creation within 15 seconds for identical cart/customer
    const incomingPhone = (orderData.shipping_address?.phone || orderData.guest_phone || '').replace(/\D/g, '');
    const incomingName = (orderData.shipping_address?.full_name || orderData.guest_name || '').trim().toLowerCase();
    const incomingTotal = Number(orderData.total_amount || 0).toFixed(2);
    const incomingItemCount = Array.isArray(orderData.items) ? orderData.items.length : 0;
    const nowMs = Date.now();

    const duplicateRecent = runtimeOrders.find((existing) => {
      const exPhone = (existing.shipping_address?.phone || existing.guest_phone || '').replace(/\D/g, '');
      const exName = (existing.shipping_address?.full_name || existing.guest_name || '').trim().toLowerCase();
      const exTotal = Number(existing.total_amount || 0).toFixed(2);
      const exItemCount = Array.isArray(existing.items) ? existing.items.length : 0;
      const exAgeMs = nowMs - new Date(existing.created_at || 0).getTime();
      return (
        exAgeMs >= 0 &&
        exAgeMs < 15000 &&
        ((incomingPhone && exPhone === incomingPhone) || (incomingName && exName === incomingName)) &&
        exTotal === incomingTotal &&
        exItemCount === incomingItemCount &&
        existing.delivery_type === validDelivery &&
        existing.payment_method === (orderData.payment_method || 'credit_card')
      );
    });

    if (duplicateRecent) {
      return duplicateRecent;
    }

    // Always pre-generate a real UUID v4 so INSERT into orders & order_items never needs .select('id') (avoiding SELECT RLS failures!)
    const orderUuid = orderData.id && UUID_REGEX.test(orderData.id) ? orderData.id : generateUuidV4();

    const newOrder: Order = {
      id: orderUuid,
      order_number: orderData.order_number || `OTN-2026-${Math.floor(10000 + Math.random() * 90000)}`,
      user_id: orderData.user_id && UUID_REGEX.test(orderData.user_id) ? orderData.user_id : null,
      guest_email: orderData.guest_email || null,
      guest_name: orderData.guest_name || orderData.shipping_address?.full_name || null,
      guest_phone: orderData.guest_phone || orderData.shipping_address?.phone || null,
      status: initialStatus,
      total_amount: orderData.total_amount || 0,
      shipping_fee: orderData.shipping_fee || 0,
      total_desi: orderData.total_desi || 0,
      gift_wrap_fee: orderData.gift_wrap_fee || 0,
      has_gift_wrap: orderData.has_gift_wrap || false,
      gift_note: orderData.gift_note || null,
      delivery_type: validDelivery,
      shipping_address: orderData.shipping_address!,
      billing_address: orderData.billing_address || orderData.shipping_address!,
      tracking_number: orderData.tracking_number || null,
      tracking_carrier: orderData.tracking_carrier || null,
      admin_notes: orderData.admin_notes || null,
      payment_status: orderPaymentStatus,
      payment_method: orderData.payment_method || 'credit_card',
      coupon_code: orderData.coupon_code || null,
      discount_amount: orderData.discount_amount || 0,
      created_at: new Date().toISOString(),
      items: orderData.items || [],
    };

    runtimeOrders = deduplicateOrders([newOrder, ...runtimeOrders]);

    // Deduct stock immediately ONLY if order is already paid
    const shouldDeductStockImmediately = newOrder.payment_status === 'paid';

    if (shouldDeductStockImmediately) {
      const prods = runtimeProducts;
      newOrder.items?.forEach((item) => {
        const p = prods.find(pr => pr.id === item.product_id || pr.name === item.product_name);
        if (p) {
          p.stock = Math.max(0, p.stock - item.quantity);
          if (item.variant_id && p.variants) {
            const v = p.variants.find(vr => vr.id === item.variant_id);
            if (v) v.stock = Math.max(0, v.stock - item.quantity);
          }
        }
      });
    }

    // Persist Order, Order Items and Deduct Stock in Supabase WITHOUT .select('id')
    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();

      const { error: orderErr } = await supabaseAdmin
        .from('orders')
        .insert({
          id: orderUuid,
          order_number: newOrder.order_number,
          user_id: newOrder.user_id,
          guest_email: newOrder.guest_email,
          guest_name: newOrder.guest_name,
          guest_phone: newOrder.guest_phone,
          status: newOrder.status,
          total_amount: newOrder.total_amount,
          shipping_fee: newOrder.shipping_fee,
          gift_wrap_fee: newOrder.gift_wrap_fee,
          has_gift_wrap: newOrder.has_gift_wrap,
          gift_note: newOrder.gift_note,
          delivery_type: newOrder.delivery_type,
          shipping_address: newOrder.shipping_address,
          billing_address: newOrder.billing_address,
          tracking_number: newOrder.tracking_number,
          tracking_carrier: newOrder.tracking_carrier,
          admin_notes: newOrder.admin_notes,
          payment_status: newOrder.payment_status,
          payment_method: newOrder.payment_method,
          coupon_code: newOrder.coupon_code,
          discount_amount: newOrder.discount_amount || 0,
        });

      if (!orderErr && newOrder.items && newOrder.items.length > 0) {
        const orderItemsPayload = [];
        for (const item of newOrder.items) {
          let resolvedProdId: string | null = item.product_id && UUID_REGEX.test(item.product_id) ? item.product_id : null;
          const resolvedVarId: string | null = item.variant_id && UUID_REGEX.test(item.variant_id) ? item.variant_id : null;

          if (!resolvedProdId) {
            const { data: pFound } = await supabaseAdmin.from('products').select('id, stock').eq('name', item.product_name).maybeSingle();
            if (pFound?.id) resolvedProdId = pFound.id;
          }

          orderItemsPayload.push({
            id: generateUuidV4(),
            order_id: orderUuid,
            product_id: resolvedProdId,
            variant_id: resolvedVarId,
            product_name: item.product_name,
            variant_name: item.variant_name || null,
            price: item.price,
            quantity: item.quantity,
            total: item.total,
          });

          if (shouldDeductStockImmediately) {
            if (resolvedProdId) {
              const { data: pData } = await supabaseAdmin.from('products').select('stock').eq('id', resolvedProdId).maybeSingle();
              if (pData && typeof pData.stock === 'number') {
                await supabaseAdmin.from('products').update({ stock: Math.max(0, pData.stock - item.quantity), updated_at: new Date().toISOString() }).eq('id', resolvedProdId);
              }
            }
            if (resolvedVarId) {
              const { data: vData } = await supabaseAdmin.from('product_variants').select('stock').eq('id', resolvedVarId).maybeSingle();
              if (vData && typeof vData.stock === 'number') {
                await supabaseAdmin.from('product_variants').update({ stock: Math.max(0, vData.stock - item.quantity) }).eq('id', resolvedVarId);
              }
            }
          }
        }

        await supabaseAdmin.from('order_items').insert(orderItemsPayload);
      } else if (orderErr) {
        console.error('DataService createOrder Supabase insert error:', orderErr.message);
      }
    } catch (err) {
      console.error('DataService createOrder Supabase error:', err);
    }

    return newOrder;
  },

  /** iyzico ödeme formu token'ını siparişe yazar (callback gelmezse ödemeyi sonradan doğrulamak için). */
  async setOrderPaymentToken(orderId: string, token: string): Promise<void> {
    const order = runtimeOrders.find((o) => o.id === orderId);
    if (order) order.payment_token = token;
    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();
      await supabaseAdmin.from('orders').update({ payment_token: token }).eq('id', orderId);
    } catch (err) {
      console.error('DataService setOrderPaymentToken error:', err);
    }
  },

  async markOrderPaid(orderNumberOrId: string, paymentMethod: string = 'credit_card'): Promise<boolean> {
    let order = runtimeOrders.find(o => o.id === orderNumberOrId || o.order_number === orderNumberOrId) || null;
    if (!order) {
      order = await this.getOrderById(orderNumberOrId);
    }

    const wasAlreadyPaid = order?.payment_status === 'paid';
    const nextStatus: OrderStatus = !order || order.status === 'siparis_alindi' ? 'hazirlaniyor' : order.status;
    const nowIso = new Date().toISOString();

    if (order) {
      order.payment_status = 'paid';
      order.payment_method = paymentMethod;
      order.status = nextStatus;
      order.updated_at = nowIso;
    }

    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();
      const isUuid = UUID_REGEX.test(orderNumberOrId);

      // Update order status in Supabase
      const updateData = {
        payment_status: 'paid',
        payment_method: paymentMethod,
        status: nextStatus,
        updated_at: nowIso,
      };
      if (isUuid) {
        await supabaseAdmin.from('orders').update(updateData).eq('id', orderNumberOrId);
      } else {
        await supabaseAdmin.from('orders').update(updateData).eq('order_number', orderNumberOrId);
      }

      // Deduct stock if not previously paid
      if (!wasAlreadyPaid && order?.items && order.items.length > 0) {
        const prods = runtimeProducts;
        order.items.forEach((item) => {
          const p = prods.find(pr => pr.id === item.product_id || pr.name === item.product_name);
          if (p) {
            p.stock = Math.max(0, p.stock - item.quantity);
            if (item.variant_id && p.variants) {
              const v = p.variants.find(vr => vr.id === item.variant_id);
              if (v) v.stock = Math.max(0, v.stock - item.quantity);
            }
          }
        });

        for (const item of order.items) {
          let resolvedProdId = item.product_id && UUID_REGEX.test(item.product_id) ? item.product_id : null;
          const resolvedVarId = item.variant_id && UUID_REGEX.test(item.variant_id) ? item.variant_id : null;

          if (!resolvedProdId) {
            const { data: pFound } = await supabaseAdmin.from('products').select('id, stock').eq('name', item.product_name).maybeSingle();
            if (pFound?.id) resolvedProdId = pFound.id;
          }

          if (resolvedProdId) {
            const { data: pData } = await supabaseAdmin.from('products').select('stock').eq('id', resolvedProdId).maybeSingle();
            if (pData && typeof pData.stock === 'number') {
              await supabaseAdmin.from('products').update({ stock: Math.max(0, pData.stock - item.quantity), updated_at: nowIso }).eq('id', resolvedProdId);
            }
          }
          if (resolvedVarId) {
            const { data: vData } = await supabaseAdmin.from('product_variants').select('stock').eq('id', resolvedVarId).maybeSingle();
            if (vData && typeof vData.stock === 'number') {
              await supabaseAdmin.from('product_variants').update({ stock: Math.max(0, vData.stock - item.quantity) }).eq('id', resolvedVarId);
            }
          }
        }
      }
    } catch (err) {
      console.error('DataService markOrderPaid Supabase error:', err);
    }

    // Kupon kullanımını ödeme kesinleştiğinde say (idempotent)
    if (!wasAlreadyPaid && order?.coupon_code) {
      try {
        const { CouponService } = await import('@/lib/services/coupon-service');
        await CouponService.recordRedemption({
          code: order.coupon_code,
          orderNumber: order.order_number,
          userId: order.user_id || null,
          email: order.guest_email || null,
          discountAmount: Number(order.discount_amount || 0),
        });
      } catch (err) {
        console.error('DataService markOrderPaid coupon redemption error:', err);
      }
    }

    return true;
  },

  async markOrderFailed(orderNumberOrId: string, reason?: string): Promise<boolean> {
    let order = runtimeOrders.find(o => o.id === orderNumberOrId || o.order_number === orderNumberOrId) || null;
    if (!order) {
      order = await this.getOrderById(orderNumberOrId);
    }

    const noteText = reason ? `iyzico Ödeme Başarısız: ${reason}` : 'iyzico ödeme başarısız oldu veya kart reddedildi.';
    const mergedNotes = order?.admin_notes ? `${order.admin_notes} | ${noteText}` : noteText;
    const nowIso = new Date().toISOString();

    if (order) {
      order.payment_status = 'failed';
      order.status = 'iptal_edildi';
      order.admin_notes = mergedNotes;
      order.updated_at = nowIso;
    }

    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();
      const isUuid = UUID_REGEX.test(orderNumberOrId);
      const updateData = {
        payment_status: 'failed',
        status: 'iptal_edildi',
        admin_notes: mergedNotes,
        updated_at: nowIso,
      };
      if (isUuid) {
        await supabaseAdmin.from('orders').update(updateData).eq('id', orderNumberOrId);
      } else {
        await supabaseAdmin.from('orders').update(updateData).eq('order_number', orderNumberOrId);
      }
    } catch (err) {
      console.error('DataService markOrderFailed Supabase error:', err);
    }

    return true;
  },

  async updateOrderStatus(
    orderId: string,
    status: Order['status'],
    trackingNumber?: string,
    trackingCarrier?: string,
    adminNotes?: string
  ): Promise<boolean> {
    const cleanTracking = trackingNumber !== undefined ? trackingNumber.trim() : undefined;
    const cleanCarrier = trackingCarrier !== undefined ? trackingCarrier.trim() : undefined;

    // Auto-advance status to 'kargoya_verildi' if a tracking number is assigned while still in initial stages
    const effectiveStatus: Order['status'] =
      cleanTracking && (status === 'siparis_alindi' || status === 'hazirlaniyor')
        ? 'kargoya_verildi'
        : status;

    const orders = runtimeOrders;
    const order = orders.find(o => o.id === orderId || o.order_number === orderId);

    if (effectiveStatus === 'iptal_edildi' && (!order || order.status !== 'iptal_edildi')) {
      await this.cancelOrder(orderId, adminNotes || 'Durum İptal Edildi olarak güncellendi', true);
      return true;
    }

    const nowIso = new Date().toISOString();
    if (order) {
      order.status = effectiveStatus;
      if (cleanTracking !== undefined) order.tracking_number = cleanTracking || null;
      if (cleanCarrier !== undefined) order.tracking_carrier = cleanCarrier || null;
      if (adminNotes !== undefined) order.admin_notes = adminNotes;
      order.updated_at = nowIso;
    }

    const updateData: any = { status: effectiveStatus, updated_at: nowIso };
    if (cleanTracking !== undefined) updateData.tracking_number = cleanTracking || null;
    if (cleanCarrier !== undefined) updateData.tracking_carrier = cleanCarrier || null;
    if (adminNotes !== undefined) updateData.admin_notes = adminNotes;

    const isUuid = UUID_REGEX.test(orderId);

    // 1. Update via current client (carries browser session on client, or admin client on server)
    try {
      const supabase = createClient();
      if (isUuid) {
        await supabase.from('orders').update(updateData).eq('id', orderId);
      } else {
        await supabase.from('orders').update(updateData).eq('order_number', order?.order_number || orderId);
      }
    } catch {
      // Fallback
    }

    // 2. Also update via explicit Admin client
    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();
      if (isUuid) {
        await supabaseAdmin.from('orders').update(updateData).eq('id', orderId);
      } else {
        await supabaseAdmin.from('orders').update(updateData).eq('order_number', order?.order_number || orderId);
      }
    } catch (err) {
      console.error('DataService updateOrderStatus error:', err);
    }
    return true;
  },

  async cancelOrder(
    orderId: string,
    cancelReason?: string,
    restockItems: boolean = true
  ): Promise<{ success: boolean; message: string }> {
    let order = runtimeOrders.find((o) => o.id === orderId || o.order_number === orderId) || null;
    if (!order) {
      order = await this.getOrderById(orderId);
    }
    if (!order) {
      return { success: false, message: 'Sipariş sistemde bulunamadı.' };
    }

    if (order.status === 'iptal_edildi') {
      return { success: false, message: 'Bu sipariş zaten daha önce iptal edilmiştir.' };
    }

    const wasStockDeducted = order.payment_status === 'paid';
    const nextPaymentStatus: PaymentStatus = order.payment_status === 'paid' ? 'refunded' : 'failed';
    const noteText = cancelReason
      ? `İptal Nedeni: ${cancelReason} (${new Date().toLocaleDateString('tr-TR')} ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })})`
      : `Yönetici tarafından iptal edildi (${new Date().toLocaleDateString('tr-TR')})`;
    const nextNotes = order.admin_notes ? `${order.admin_notes} | ${noteText}` : noteText;
    const nowIso = new Date().toISOString();

    order.status = 'iptal_edildi';
    order.payment_status = nextPaymentStatus;
    order.admin_notes = nextNotes;
    order.updated_at = nowIso;

    // Restock items in memory
    if (restockItems && wasStockDeducted && order.items && order.items.length > 0) {
      for (const item of order.items) {
        const prod = runtimeProducts.find((p) => p.id === item.product_id || p.name === item.product_name);
        if (prod) {
          prod.stock = (prod.stock || 0) + item.quantity;
          if (item.variant_id && prod.variants) {
            const v = prod.variants.find((vr) => vr.id === item.variant_id);
            if (v) {
              v.stock = (v.stock || 0) + item.quantity;
            }
          }
        }
      }
    }

    // Update in Supabase
    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();
      const isUuid = UUID_REGEX.test(order.id);
      const updateData: any = {
        status: 'iptal_edildi',
        payment_status: nextPaymentStatus,
        admin_notes: nextNotes,
        updated_at: nowIso,
      };

      if (isUuid) {
        await supabaseAdmin.from('orders').update(updateData).eq('id', order.id);
      } else {
        await supabaseAdmin.from('orders').update(updateData).eq('order_number', order.order_number);
      }

      // Restock items in database
      if (restockItems && wasStockDeducted && order.items && order.items.length > 0) {
        for (const item of order.items) {
          if (item.product_id && UUID_REGEX.test(item.product_id)) {
            const { data: pData } = await supabaseAdmin.from('products').select('stock').eq('id', item.product_id).maybeSingle();
            if (pData && typeof pData.stock === 'number') {
              await supabaseAdmin.from('products').update({ stock: pData.stock + item.quantity, updated_at: nowIso }).eq('id', item.product_id);
            }
          }
          if (item.variant_id && UUID_REGEX.test(item.variant_id)) {
            const { data: vData } = await supabaseAdmin.from('product_variants').select('stock').eq('id', item.variant_id).maybeSingle();
            if (vData && typeof vData.stock === 'number') {
              await supabaseAdmin.from('product_variants').update({ stock: vData.stock + item.quantity }).eq('id', item.variant_id);
            }
          }
        }
      }
    } catch (err) {
      console.error('DataService cancelOrder error:', err);
    }

    return { success: true, message: 'Sipariş başarıyla iptal edildi ve stoklar güncellendi.' };
  },

  async deleteOrder(orderId: string): Promise<boolean> {
    const order = runtimeOrders.find((o) => o.id === orderId || o.order_number === orderId);
    if (order && order.status !== 'iptal_edildi' && (order.payment_status === 'paid' || order.delivery_type === 'magaza_teslim')) {
      await this.cancelOrder(order.id, 'Sipariş silinmeden önce stoklar iade edildi', true);
    }

    runtimeOrders = runtimeOrders.filter((o) => o.id !== orderId && o.order_number !== orderId);
    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
      if (isUuid) {
        await supabaseAdmin.from('order_items').delete().eq('order_id', orderId);
        await supabaseAdmin.from('returns').delete().eq('order_id', orderId);
        await supabaseAdmin.from('orders').delete().eq('id', orderId);
      } else {
        const { data: found } = await supabaseAdmin.from('orders').select('id').eq('order_number', orderId).maybeSingle();
        if (found?.id) {
          await supabaseAdmin.from('order_items').delete().eq('order_id', found.id);
          await supabaseAdmin.from('returns').delete().eq('order_id', found.id);
          await supabaseAdmin.from('orders').delete().eq('id', found.id);
        } else {
          await supabaseAdmin.from('orders').delete().eq('order_number', orderId);
        }
      }
    } catch (err) {
      console.error('DataService deleteOrder error:', err);
    }
    return true;
  },

  async clearAllOrders(): Promise<boolean> {
    runtimeOrders = [];
    try {
      const supabase = createClient();
      await supabase.from('order_items').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('returns').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('orders').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    } catch (err) {
      console.error('DataService clearAllOrders error:', err);
    }
    return true;
  },

  // ==========================================
  // 4. RETURNS (RMA)
  // ==========================================
  async getReturns(userId?: string): Promise<ReturnRequest[]> {
    if (typeof window !== 'undefined') {
      try {
        const url = userId ? `/api/returns?user_id=${encodeURIComponent(userId)}` : '/api/returns';
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            runtimeReturns = data;
            return data;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      let query = supabase.from('returns').select('*').order('created_at', { ascending: false });
      if (userId) {
        query = query.eq('user_id', userId);
      }
      const { data, error } = await query;
      if (!error && data) {
        runtimeReturns = data as ReturnRequest[];
        return runtimeReturns;
      }
    } catch {
      // Fallback
    }

    const returns = runtimeReturns;
    if (userId) return returns.filter(r => r.user_id === userId);
    return returns;
  },

  async createReturn(req: Partial<ReturnRequest>): Promise<ReturnRequest> {
    const orders = await this.getOrders();
    const retUuid = generateUuidV4();
    const newReturn: ReturnRequest = {
      id: retUuid,
      order_id: req.order_id!,
      order_item_id: req.order_item_id || null,
      user_id: req.user_id || null,
      reason: req.reason || 'Diğer',
      details: req.details || '',
      status: 'talep_alindi',
      created_at: new Date().toISOString(),
      order: orders.find(o => o.id === req.order_id || o.order_number === req.order_id),
    };

    const returns = runtimeReturns;
    returns.unshift(newReturn);
    runtimeReturns = returns;

    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/returns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: req.order_id,
            order_item_id: req.order_item_id,
            user_id: req.user_id,
            reason: req.reason,
            details: req.details,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.return_request) {
            const idx = runtimeReturns.findIndex((r) => r.id === newReturn.id);
            if (idx > -1) {
              runtimeReturns[idx] = data.return_request;
            }
            return data.return_request;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      let orderDbId: string = (newReturn.order?.id && UUID_REGEX.test(newReturn.order.id) ? newReturn.order.id : req.order_id) || '';
      if (orderDbId && !UUID_REGEX.test(orderDbId)) {
        const { data: ordFound } = await supabase.from('orders').select('id').eq('order_number', orderDbId).maybeSingle();
        if (ordFound?.id) orderDbId = ordFound.id;
      }

      if (orderDbId && UUID_REGEX.test(orderDbId)) {
        await supabase.from('returns').insert({
          id: retUuid,
          order_id: orderDbId,
          user_id: newReturn.user_id && UUID_REGEX.test(newReturn.user_id) ? newReturn.user_id : null,
          reason: newReturn.reason,
          details: newReturn.details,
          status: newReturn.status,
        });
      }
    } catch {
      // Fallback
    }

    return newReturn;
  },

  async updateReturnStatus(returnId: string, status: ReturnRequest['status'], adminResponse?: string): Promise<boolean> {
    const returns = runtimeReturns;
    const ret = returns.find(r => r.id === returnId);
    const wasAlreadyRefunded = ret?.status === 'tamamlandi' || (ret?.status as any) === 'iade_edildi';

    if (ret) {
      ret.status = status;
      if (adminResponse !== undefined) ret.admin_response = adminResponse;
      ret.updated_at = new Date().toISOString();
    }
    runtimeReturns = returns;

    const isRefundedStatus = status === 'tamamlandi' || (status as any) === 'iade_edildi';

    // Automatic Inventory Restock on Approved & Completed Return
    if (isRefundedStatus && !wasAlreadyRefunded && ret?.order_id) {
      try {
        const order = await this.getOrderById(ret.order_id);
        if (order && order.items && order.items.length > 0) {
          const itemsToRestock = ret.order_item_id
            ? order.items.filter((it) => (it as any).id === ret.order_item_id || it.product_id === ret.order_item_id)
            : order.items;

          const finalItems = itemsToRestock.length > 0 ? itemsToRestock : order.items;

          // 1. Restock in memory
          finalItems.forEach((item) => {
            const prod = runtimeProducts.find((p) => p.id === item.product_id || p.name === item.product_name);
            if (prod) {
              prod.stock = (prod.stock || 0) + item.quantity;
              if (item.variant_id && prod.variants) {
                const v = prod.variants.find((vr) => vr.id === item.variant_id);
                if (v) v.stock = (v.stock || 0) + item.quantity;
              }
            }
          });

          // 2. Restock in Supabase via Admin Client
          const { createAdminClient } = await import('@/lib/supabase/admin');
          const supabaseAdmin = createAdminClient();

          for (const item of finalItems) {
            if (item.product_id && !item.product_id.startsWith('prod-')) {
              const { data: pData } = await supabaseAdmin.from('products').select('stock').eq('id', item.product_id).maybeSingle();
              if (pData && typeof pData.stock === 'number') {
                await supabaseAdmin.from('products').update({ stock: pData.stock + item.quantity, updated_at: new Date().toISOString() }).eq('id', item.product_id);
              }
            }
            if (item.variant_id && !item.variant_id.startsWith('var-')) {
              const { data: vData } = await supabaseAdmin.from('product_variants').select('stock').eq('id', item.variant_id).maybeSingle();
              if (vData && typeof vData.stock === 'number') {
                await supabaseAdmin.from('product_variants').update({ stock: vData.stock + item.quantity }).eq('id', item.variant_id);
              }
            }
          }
        }
      } catch (restockErr) {
        console.error('updateReturnStatus restock error:', restockErr);
      }
    }

    if (typeof window !== 'undefined') {
      try {
        await fetch('/api/returns', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: returnId, status, admin_response: adminResponse }),
        });
      } catch {
        // Fallback
      }
    }

    try {
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const supabaseAdmin = createAdminClient();
      if (!returnId.startsWith('ret-')) {
        await supabaseAdmin.from('returns').update({
          status,
          admin_response: adminResponse,
          updated_at: new Date().toISOString(),
        }).eq('id', returnId);
      }
    } catch {
      // Fallback
    }

    return true;
  },

  // ==========================================
  // 5. Q&A (QUESTIONS & ANSWERS)
  // ==========================================
  async getQuestions(productId?: string): Promise<Question[]> {
    if (typeof window !== 'undefined') {
      try {
        const url = productId ? `/api/questions?product_id=${encodeURIComponent(productId)}` : '/api/questions';
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            runtimeQuestions = data;
            return data;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      let query = supabase.from('questions').select('*').order('created_at', { ascending: false });
      if (productId && !productId.startsWith('prod-')) {
        query = query.eq('product_id', productId).eq('is_approved', true);
      }
      const { data, error } = await query;
      if (!error && data) {
        const mapped = (data as Question[]).map(q => productId ? { ...q, user_email: undefined } : q);
        if (!productId) {
          runtimeQuestions = mapped;
        }
        return mapped;
      }
    } catch {
      // Fallback
    }

    const questions = runtimeQuestions;
    if (productId) {
      return questions
        .filter(q => q.product_id === productId && q.is_approved)
        .map(q => ({ ...q, user_email: undefined }));
    }
    return questions;
  },

  async addQuestion(productId: string, userName: string, userEmail: string, questionText: string): Promise<Question> {
    const qUuid = generateUuidV4();
    const newQ: Question = {
      id: qUuid,
      product_id: productId,
      user_name: userName,
      user_email: userEmail,
      question_text: questionText,
      is_approved: false,
      created_at: new Date().toISOString(),
    };

    const questions = runtimeQuestions;
    questions.unshift(newQ);
    runtimeQuestions = questions;

    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_id: productId,
            user_name: userName,
            user_email: userEmail,
            question_text: questionText,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.question) return data.question;
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      await supabase.from('questions').insert({
        id: qUuid,
        product_id: productId && UUID_REGEX.test(productId) ? productId : null,
        user_name: userName,
        user_email: userEmail,
        question_text: questionText,
        is_approved: false,
      });
    } catch {
      // Fallback
    }

    return newQ;
  },

  async answerAndApproveQuestion(questionId: string, answerText: string, isApproved = true): Promise<boolean> {
    const questions = runtimeQuestions;
    const q = questions.find(item => item.id === questionId);
    if (q) {
      q.answer_text = answerText;
      q.is_approved = isApproved;
      q.answered_at = new Date().toISOString();
    }
    runtimeQuestions = questions;

    if (typeof window !== 'undefined') {
      try {
        await fetch('/api/questions', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: questionId, answer_text: answerText, is_approved: isApproved }),
        });
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      if (!questionId.startsWith('q-')) {
        await supabase.from('questions').update({
          answer_text: answerText,
          is_approved: isApproved,
          answered_at: new Date().toISOString(),
        }).eq('id', questionId);
      }
    } catch {
      // Fallback
    }

    return true;
  },

  // ==========================================
  // 6. REVIEWS
  // ==========================================
  async getReviews(productId?: string): Promise<Review[]> {
    if (typeof window !== 'undefined') {
      try {
        const url = productId ? `/api/reviews?product_id=${encodeURIComponent(productId)}` : '/api/reviews';
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            runtimeReviews = data;
            return data;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      let query = supabase.from('reviews').select('*').order('created_at', { ascending: false });
      if (productId && !productId.startsWith('prod-')) {
        query = query.eq('product_id', productId).eq('is_approved', true);
      }
      const { data, error } = await query;
      if (!error && data) {
        runtimeReviews = data as Review[];
        return runtimeReviews;
      }
    } catch {
      // Fallback
    }

    const reviews = runtimeReviews;
    if (productId) return reviews.filter(r => r.product_id === productId && r.is_approved);
    return reviews;
  },

  async addReview(productId: string, userName: string, rating: number, comment: string): Promise<Review> {
    const revUuid = generateUuidV4();
    const newRev: Review = {
      id: revUuid,
      product_id: productId,
      user_name: userName,
      rating,
      comment,
      is_approved: true,
      created_at: new Date().toISOString(),
    };

    const reviews = runtimeReviews;
    reviews.unshift(newRev);
    runtimeReviews = reviews;

    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_id: productId,
            user_name: userName,
            rating,
            comment,
            is_approved: true,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.review) return data.review;
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      await supabase.from('reviews').insert({
        id: revUuid,
        product_id: productId && UUID_REGEX.test(productId) ? productId : null,
        user_name: userName,
        rating,
        comment,
        is_approved: true,
      });
    } catch {
      // Fallback
    }

    return newRev;
  },

  async moderateReview(reviewId: string, isApproved: boolean): Promise<boolean> {
    const reviews = runtimeReviews;
    const r = reviews.find(item => item.id === reviewId);
    if (r) {
      r.is_approved = isApproved;
    }
    runtimeReviews = reviews;

    if (typeof window !== 'undefined') {
      try {
        await fetch('/api/reviews', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: reviewId, is_approved: isApproved }),
        });
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      if (!reviewId.startsWith('rev-')) {
        await supabase.from('reviews').update({
          is_approved: isApproved,
        }).eq('id', reviewId);
      }
    } catch {
      // Fallback
    }

    return true;
  },

  // ==========================================
  // 7. LIVE CHAT (REALTIME SESSIONS & MESSAGES)
  // ==========================================
  async getChatSessions(): Promise<LiveChatSession[]> {
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/live-chat');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            runtimeChatSessions = data;
            
            return data;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('live_chat_sessions')
        .select(`
          *,
          messages:live_chat_messages(*)
        `)
        .order('updated_at', { ascending: false });

      if (!error && data) {
        data.forEach((s: any) => {
          if (s.messages && Array.isArray(s.messages)) {
            s.messages.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
            s.last_message = s.messages[s.messages.length - 1] || null;
          }
        });
        runtimeChatSessions = data as LiveChatSession[];
        
        return runtimeChatSessions;
      }
    } catch {
      // Fallback to local
    }
    return runtimeChatSessions;
  },

  async getChatSession(sessionId: string): Promise<LiveChatSession | null> {
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch(`/api/live-chat?session_id=${encodeURIComponent(sessionId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.session_id) {
            return data as LiveChatSession;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('live_chat_sessions')
        .select(`
          *,
          messages:live_chat_messages(*)
        `)
        .eq('session_id', sessionId)
        .maybeSingle();

      if (!error && data) {
        if (data.messages && Array.isArray(data.messages)) {
          data.messages.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          data.last_message = data.messages[data.messages.length - 1] || null;
        }
        return data as LiveChatSession;
      }
    } catch {
      // Fallback
    }

    const sessions = runtimeChatSessions;
    return sessions.find(s => s.session_id === sessionId) || null;
  },

  async getChatSessionByEmail(email: string): Promise<LiveChatSession | null> {
    if (!email) return null;
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch(`/api/live-chat?customer_email=${encodeURIComponent(email)}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.session_id) {
            return data as LiveChatSession;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('live_chat_sessions')
        .select(`
          *,
          messages:live_chat_messages(*)
        `)
        .eq('customer_email', email)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        if (data.messages && Array.isArray(data.messages)) {
          data.messages.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          data.last_message = data.messages[data.messages.length - 1] || null;
        }
        return data as LiveChatSession;
      }
    } catch {
      // Fallback
    }

    const sessions = runtimeChatSessions;
    return sessions.find(s => s.customer_email === email) || null;
  },

  async sendMessage(
    sessionId: string,
    senderType: 'customer' | 'admin',
    messageText: string,
    customerName?: string,
    customerEmail?: string
  ): Promise<LiveChatMessage> {
    const newMsg: LiveChatMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      session_id: sessionId,
      sender_type: senderType,
      message_text: messageText,
      created_at: new Date().toISOString(),
    };

    // 1. Update local state immediately for instant feedback
    const sessions = runtimeChatSessions;
    let session = sessions.find(s => s.session_id === sessionId);
    if (!session) {
      session = {
        id: `chat-${sessionId}`,
        session_id: sessionId,
        customer_name: customerName || 'Ziyaretçi',
        customer_email: customerEmail || null,
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        messages: [newMsg],
        last_message: newMsg,
      };
      sessions.unshift(session);
    } else {
      session.messages = session.messages || [];
      session.messages.push(newMsg);
      session.last_message = newMsg;
      session.updated_at = new Date().toISOString();
      if (customerName && session.customer_name === 'Ziyaretçi') {
        session.customer_name = customerName;
      }
      if (customerEmail && !session.customer_email) {
        session.customer_email = customerEmail;
      }
    }

    runtimeChatSessions = sessions;
    

    // 2. BroadcastChannel for 0ms cross-tab sync
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const bc = new BroadcastChannel('otantikos_live_chat');
        bc.postMessage({
          type: 'new_message',
          sessionId,
          senderType,
          message: newMsg,
          session,
        });
        bc.close();
      } catch {
        // Ignore
      }
    }

    // 3. Post to Server API (Unified single source of truth)
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/live-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: sessionId,
            sender_type: senderType,
            message_text: messageText,
            customer_name: session.customer_name,
            customer_email: session.customer_email,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.message) {
            return data.message;
          }
        }
      } catch {
        // API fallback to direct Supabase client if offline
        try {
          const supabase = createClient();
          await supabase
            .from('live_chat_sessions')
            .upsert({
              session_id: sessionId,
              customer_name: session.customer_name,
              customer_email: session.customer_email,
              status: 'active',
              updated_at: new Date().toISOString(),
            }, { onConflict: 'session_id' });

          await supabase
            .from('live_chat_messages')
            .insert({
              session_id: sessionId,
              sender_type: senderType,
              message_text: messageText,
            });
        } catch {
          // Graceful fallback
        }
      }
    }

    return newMsg;
  },

  async updateChatSessionStatus(sessionId: string, status: 'active' | 'closed'): Promise<boolean> {
    const sessions = runtimeChatSessions;
    const session = sessions.find(s => s.session_id === sessionId);
    if (session) {
      session.status = status;
      session.updated_at = new Date().toISOString();
    }
    runtimeChatSessions = sessions;

    if (typeof window !== 'undefined') {
      try {
        await fetch('/api/live-chat', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sessionId, status }),
        });
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      await supabase
        .from('live_chat_sessions')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('session_id', sessionId);
    } catch {
      // Fallback
    }

    return true;
  },

  async deleteChatSession(sessionId: string): Promise<boolean> {
    runtimeChatSessions = runtimeChatSessions.filter(s => s.session_id !== sessionId);

    if (typeof window !== 'undefined') {
      try {
        await fetch(`/api/live-chat?session_id=${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
        });
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      await supabase
        .from('live_chat_messages')
        .delete()
        .eq('session_id', sessionId);

      await supabase
        .from('live_chat_sessions')
        .delete()
        .eq('session_id', sessionId);
    } catch {
      // Fallback
    }

    return true;
  },

  // ==========================================
  // 8. WHOLESALE B2B
  // ==========================================
  async getWholesaleRequests(): Promise<WholesaleRequest[]> {
    const normalizeRow = (r: any): WholesaleRequest => ({
      ...r,
      company_name: r.company_name || r.contact_name || 'Müşteri',
      contact_name: r.contact_name || r.company_name || 'Müşteri',
      address: r.address || r.city || '',
      city: r.city || r.address || '',
      admin_notes: r.admin_notes || '',
      status: r.status || 'beklemede',
    });

    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/wholesale', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            runtimeWholesale = data.map(normalizeRow);
            return runtimeWholesale;
          }
        }
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('wholesale_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const dbList = data.map(normalizeRow);
        const serverStored: WholesaleRequest[] =
          typeof globalThis !== 'undefined' && Array.isArray((globalThis as any).__otantikos_wholesale_requests)
            ? (globalThis as any).__otantikos_wholesale_requests
            : [];

        const mergedMap = new Map<string, WholesaleRequest>();
        for (const item of dbList) {
          if (item?.id) mergedMap.set(item.id, item);
        }
        for (const item of serverStored) {
          if (item?.id && !mergedMap.has(item.id)) mergedMap.set(item.id, normalizeRow(item));
        }
        for (const item of runtimeWholesale) {
          if (item?.id && !mergedMap.has(item.id)) mergedMap.set(item.id, normalizeRow(item));
        }

        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        if (merged.length > 0 || runtimeWholesale.length === 0) {
          runtimeWholesale = merged;
        }
        return runtimeWholesale;
      }
    } catch {
      // Fallback
    }

    return runtimeWholesale;
  },

  async addWholesaleRequest(req: Omit<WholesaleRequest, 'id' | 'status' | 'created_at'>): Promise<WholesaleRequest> {
    const reqUuid = generateUuidV4();
    const cleanAddress = (req.address || req.city || '').trim();
    const cleanPhoneDigits = (req.phone || '').replace(/\D/g, '');
    const fallbackEmail = (req.email && req.email.trim()) ? req.email.trim() : `${cleanPhoneDigits || 'talep'}@otantikosconcept.com`;

    const newReq: WholesaleRequest = {
      ...req,
      id: reqUuid,
      company_name: req.contact_name || req.company_name,
      address: cleanAddress,
      city: cleanAddress,
      email: fallbackEmail,
      status: 'beklemede',
      admin_notes: '',
      created_at: new Date().toISOString(),
    };

    const list = runtimeWholesale;
    list.unshift(newReq);
    runtimeWholesale = list;

    let savedViaApiDb = false;

    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/wholesale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(req),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.request) {
            newReq.id = data.request.id || reqUuid;
          }
          if (data?.savedToDb) {
            savedViaApiDb = true;
            return data.request || newReq;
          }
        }
      } catch {
        // Fallback
      }
    }

    // If API did not confirm DB write, insert directly via Supabase WITHOUT .select('id') so INSERT RLS ("WITH CHECK (TRUE)") succeeds
    if (!savedViaApiDb) {
      try {
        const supabase = createClient();
        const insertPayload: Record<string, any> = {
          id: newReq.id && UUID_REGEX.test(newReq.id) ? newReq.id : reqUuid,
          company_name: req.contact_name || req.company_name,
          contact_name: req.contact_name,
          email: fallbackEmail,
          phone: req.phone,
          city: cleanAddress,
          estimated_volume: 'Belirtilmedi',
          notes: req.notes || `Teslimat Adresi: ${cleanAddress}`,
          status: 'beklemede',
        };
        let { error } = await supabase.from('wholesale_requests').insert(insertPayload);
        if (error && error.message?.includes('estimated_volume')) {
          delete insertPayload.estimated_volume;
          await supabase.from('wholesale_requests').insert(insertPayload);
        }
      } catch {
        // Fallback
      }
    }

    return newReq;
  },

  async updateWholesaleStatus(id: string, status: WholesaleRequest['status'], adminNotes?: string): Promise<boolean> {
    const nowIso = new Date().toISOString();
    const list = runtimeWholesale;
    const item = list.find(r => r.id === id);
    if (item) {
      item.status = status;
      if (adminNotes !== undefined) item.admin_notes = adminNotes;
      item.updated_at = nowIso;
    }
    runtimeWholesale = list;

    if (typeof window !== 'undefined') {
      try {
        await fetch('/api/wholesale', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, status, admin_notes: adminNotes }),
        });
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      const updatePayload: any = { status, updated_at: nowIso };
      if (adminNotes !== undefined) updatePayload.admin_notes = adminNotes;
      await supabase.from('wholesale_requests').update(updatePayload).eq('id', id);
    } catch {
      // Fallback
    }

    return true;
  },

  async deleteWholesaleRequest(id: string): Promise<boolean> {
    runtimeWholesale = runtimeWholesale.filter(r => r.id !== id);

    if (typeof window !== 'undefined') {
      try {
        await fetch(`/api/wholesale?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
      } catch {
        // Fallback
      }
    }

    try {
      const supabase = createClient();
      await supabase.from('wholesale_requests').delete().eq('id', id);
    } catch {
      // Fallback
    }

    return true;
  },

  // ==========================================
  // 10. ACCOUNTING & PROFIT / LOSS (ALIS - SATIS & KAR ZARAR)
  // ==========================================
  async getAccountingTransactions(): Promise<AccountingTransaction[]> {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('accounting_transactions')
        .select('*')
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        runtimeTransactions = data as AccountingTransaction[];
        return runtimeTransactions;
      }
    } catch {
      // Fallback
    }
    return runtimeTransactions;
  },

  async saveAccountingTransaction(txData: Partial<AccountingTransaction>): Promise<AccountingTransaction> {
    const qty = Math.max(1, Number(txData.quantity) || 1);
    const unitPrice = Number(txData.unit_price) || 0;
    const totalAmount = Number(txData.total_amount) || (qty * unitPrice);
    const unitCost = txData.unit_cost !== undefined && txData.unit_cost !== null ? Number(txData.unit_cost) : 0;
    const totalCost = txData.total_cost !== undefined && txData.total_cost !== null ? Number(txData.total_cost) : (qty * unitCost);

    let netProfit = 0;
    if (txData.type === 'sale') {
      netProfit = totalAmount - totalCost;
    } else if (txData.type === 'purchase') {
      netProfit = -totalAmount; // Purchase is direct cost/expense
    } else if (txData.type === 'expense') {
      netProfit = -totalAmount;
    }

    const tx: AccountingTransaction = {
      id: txData.id || `tx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      type: txData.type || 'sale',
      product_id: txData.product_id || null,
      product_name: txData.product_name || 'Genel Kalem',
      quantity: qty,
      unit_price: unitPrice,
      total_amount: totalAmount,
      unit_cost: unitCost,
      total_cost: totalCost,
      net_profit: netProfit,
      customer_name: txData.customer_name || null,
      customer_phone: txData.customer_phone || null,
      sale_channel: txData.sale_channel || 'magaza',
      supplier_name: txData.supplier_name || null,
      payment_method: txData.payment_method || 'nakit',
      payment_status: txData.payment_status || (txData.payment_method === 'veresiye' ? 'pending' : 'paid'),
      due_date: txData.due_date || null,
      document_no: txData.document_no || null,
      notes: txData.notes || null,
      transaction_date: txData.transaction_date || new Date().toISOString().split('T')[0],
      update_stock: Boolean(txData.update_stock),
      created_at: txData.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Update in-memory runtime transactions
    const existingIndex = runtimeTransactions.findIndex((t) => t.id === tx.id);
    if (existingIndex >= 0) {
      runtimeTransactions[existingIndex] = tx;
    } else {
      runtimeTransactions.unshift(tx);
    }

    // Optional Stock Update
    if (tx.product_id && tx.update_stock) {
      try {
        const prod = runtimeProducts.find((p) => p.id === tx.product_id);
        if (prod) {
          if (tx.type === 'purchase') {
            prod.stock += qty;
            if (unitPrice > 0) prod.cost_price = unitPrice;
          } else if (tx.type === 'sale') {
            prod.stock = Math.max(0, prod.stock - qty);
          }
        }
      } catch {
        // Ignore local sync notice
      }
    }

    // Save to Supabase
    try {
      const supabase = createClient();
      const payload: any = {
        type: tx.type,
        product_id: tx.product_id && UUID_REGEX.test(tx.product_id) ? tx.product_id : null,
        product_name: tx.product_name,
        quantity: tx.quantity,
        unit_price: tx.unit_price,
        total_amount: tx.total_amount,
        unit_cost: tx.unit_cost,
        total_cost: tx.total_cost,
        net_profit: tx.net_profit,
        customer_name: tx.customer_name,
        customer_phone: tx.customer_phone,
        sale_channel: tx.sale_channel,
        supplier_name: tx.supplier_name,
        payment_method: tx.payment_method,
        payment_status: tx.payment_status,
        due_date: tx.due_date,
        document_no: tx.document_no,
        notes: tx.notes,
        transaction_date: tx.transaction_date,
        update_stock: tx.update_stock,
        updated_at: new Date().toISOString(),
      };

      if (tx.id && UUID_REGEX.test(tx.id)) {
        payload.id = tx.id;
      }

      const { data, error } = await supabase
        .from('accounting_transactions')
        .upsert(payload)
        .select()
        .maybeSingle();

      if (!error && data?.id) {
        tx.id = data.id;
      }
    } catch {
      // Fallback
    }

    return tx;
  },

  async toggleTransactionPaymentStatus(id: string, newStatus: 'paid' | 'pending'): Promise<boolean> {
    const tx = runtimeTransactions.find((t) => t.id === id);
    if (tx) {
      tx.payment_status = newStatus;
      tx.updated_at = new Date().toISOString();
    }

    try {
      const supabase = createClient();
      await supabase
        .from('accounting_transactions')
        .update({ payment_status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', id);
    } catch {
      // Fallback
    }

    return true;
  },

  async deleteAccountingTransaction(id: string): Promise<boolean> {
    runtimeTransactions = runtimeTransactions.filter((t) => t.id !== id);

    try {
      const supabase = createClient();
      await supabase.from('accounting_transactions').delete().eq('id', id);
    } catch {
      // Fallback
    }

    return true;
  },

  async updateProductCostPrice(productId: string, costPrice: number): Promise<boolean> {
    const prod = runtimeProducts.find((p) => p.id === productId);
    if (prod) {
      prod.cost_price = costPrice;
    }

    try {
      const supabase = createClient();
      await supabase.from('products').update({ cost_price: costPrice }).eq('id', productId);
    } catch {
      // Fallback
    }

    return true;
  },

  async getProfitSummary(options?: { startDate?: string; endDate?: string; channel?: string }): Promise<ProfitSummary> {
    const [txList, orders, products] = await Promise.all([
      this.getAccountingTransactions(),
      this.getOrders(),
      this.getAllAdminProducts(),
    ]);

    // Build cost lookup map for products
    const productCostMap = new Map<string, number>();
    products.forEach((p) => {
      productCostMap.set(p.id, Number(p.cost_price) || 0);
      productCostMap.set(p.name.toLowerCase().trim(), Number(p.cost_price) || 0);
    });

    let totalRevenue = 0;
    let totalPurchasesAmount = 0;
    let totalCost = 0;
    let totalExpenses = 0;
    let totalSalesCount = 0;
    let totalPurchasesCount = 0;
    let collectedProfit = 0;
    let pendingReceivables = 0;
    let pendingPayables = 0;

    const salesByChannel = {
      magaza: 0,
      toptan: 0,
      website: 0,
    };

    const isDateInRange = (dateStr: string) => {
      if (!dateStr) return true;
      const d = dateStr.split('T')[0];
      if (options?.startDate && d < options.startDate) return false;
      if (options?.endDate && d > options.endDate) return false;
      return true;
    };

    // 1. Process Accounting Transactions (Manual Sales, Purchases, Expenses)
    txList.forEach((tx) => {
      if (!isDateInRange(tx.transaction_date)) return;

      if (tx.type === 'sale') {
        if (options?.channel && options.channel !== 'all' && tx.sale_channel !== options.channel) {
          return;
        }

        totalRevenue += tx.total_amount;
        totalCost += (tx.total_cost || 0);
        totalSalesCount++;

        const isPaid = tx.payment_status !== 'pending';
        if (isPaid) {
          collectedProfit += (tx.net_profit || (tx.total_amount - (tx.total_cost || 0)));
        } else {
          pendingReceivables += tx.total_amount;
        }

        const ch = (tx.sale_channel || 'magaza') as 'magaza' | 'toptan' | 'website';
        if (salesByChannel[ch] !== undefined) {
          salesByChannel[ch] += tx.total_amount;
        }
      } else if (tx.type === 'purchase') {
        if (!options?.channel || options.channel === 'all') {
          totalPurchasesCount++;
          totalPurchasesAmount += tx.total_amount;
          if (tx.payment_status === 'pending') {
            pendingPayables += tx.total_amount;
          }
        }
      } else if (tx.type === 'expense') {
        if (!options?.channel || options.channel === 'all') {
          totalExpenses += tx.total_amount;
          collectedProfit -= tx.total_amount;
        }
      }
    });

    // 2. Process E-Commerce Web Orders (Paid & Non-Cancelled Online Orders)
    if (!options?.channel || options.channel === 'all' || options.channel === 'website') {
      orders.forEach((o) => {
        if (o.payment_status === 'paid' && o.status !== 'iptal_edildi' && isDateInRange(o.created_at)) {
          totalRevenue += o.total_amount;
          salesByChannel.website += o.total_amount;
          totalSalesCount++;

          // Compute cost of items sold online
          let orderCost = 0;
          if (Array.isArray(o.items)) {
            o.items.forEach((item) => {
              const unitCost = (item.product_id ? productCostMap.get(item.product_id) : undefined) ||
                productCostMap.get(item.product_name.toLowerCase().trim()) || 0;
              orderCost += unitCost * item.quantity;
            });
          }
          totalCost += orderCost;
          collectedProfit += (o.total_amount - orderCost);
        }
      });
    }

    const netProfit = totalRevenue - totalCost - totalExpenses;
    const profitMargin = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100) : 0;

    return {
      totalRevenue,
      totalPurchasesAmount,
      totalCost,
      totalExpenses,
      netProfit,
      collectedProfit,
      pendingReceivables,
      pendingPayables,
      profitMargin: Math.round(profitMargin * 10) / 10,
      totalSalesCount,
      totalPurchasesCount,
      salesByChannel,
    };
  },

  async getProductProfitStats(): Promise<ProductProfitStat[]> {
    const [txList, orders, products] = await Promise.all([
      this.getAccountingTransactions(),
      this.getOrders(),
      this.getAllAdminProducts(),
    ]);

    const statMap = new Map<string, {
      productId?: string | null;
      productName: string;
      totalSoldQuantity: number;
      totalRevenue: number;
      totalCost: number;
      currentStock: number;
      unitCostPrice: number;
      unitSalePrice: number;
    }>();

    // Initialize with all products
    products.forEach((p) => {
      statMap.set(p.id, {
        productId: p.id,
        productName: p.name,
        totalSoldQuantity: 0,
        totalRevenue: 0,
        totalCost: 0,
        currentStock: p.stock,
        unitCostPrice: Number(p.cost_price) || 0,
        unitSalePrice: Number(p.price) || 0,
      });
    });

    // 1. Accumulate Manual Sales
    txList.forEach((tx) => {
      if (tx.type === 'sale') {
        const key = tx.product_id || tx.product_name.toLowerCase().trim();
        let existing = statMap.get(key);
        if (!existing && tx.product_id) {
          existing = statMap.get(tx.product_id);
        }
        if (!existing) {
          existing = {
            productId: tx.product_id || null,
            productName: tx.product_name,
            totalSoldQuantity: 0,
            totalRevenue: 0,
            totalCost: 0,
            currentStock: 0,
            unitCostPrice: tx.unit_cost || 0,
            unitSalePrice: tx.unit_price || 0,
          };
          statMap.set(key, existing);
        }

        existing.totalSoldQuantity += tx.quantity;
        existing.totalRevenue += tx.total_amount;
        existing.totalCost += (tx.total_cost || 0);
      }
    });

    // 2. Accumulate Web Orders (Excluding Cancelled Orders)
    orders.forEach((o) => {
      if (o.payment_status === 'paid' && o.status !== 'iptal_edildi' && Array.isArray(o.items)) {
        o.items.forEach((item) => {
          const key = item.product_id || item.product_name.toLowerCase().trim();
          let existing = statMap.get(key);
          if (!existing && item.product_id) {
            existing = statMap.get(item.product_id);
          }
          if (!existing) {
            existing = {
              productId: item.product_id || null,
              productName: item.product_name,
              totalSoldQuantity: 0,
              totalRevenue: 0,
              totalCost: 0,
              currentStock: 0,
              unitCostPrice: 0,
              unitSalePrice: item.price,
            };
            statMap.set(key, existing);
          }

          const unitCost = existing.unitCostPrice || 0;
          existing.totalSoldQuantity += item.quantity;
          existing.totalRevenue += item.total || (item.price * item.quantity);
          existing.totalCost += unitCost * item.quantity;
        });
      }
    });

    return Array.from(statMap.values())
      .map((item) => {
        const netProfit = item.totalRevenue - item.totalCost;
        const profitMargin = item.totalRevenue > 0 ? Math.round(((netProfit / item.totalRevenue) * 100) * 10) / 10 : 0;
        return {
          ...item,
          netProfit,
          profitMargin,
        };
      })
      .sort((a, b) => b.netProfit - a.netProfit);
  },

  // ==========================================
  // 10. USER DELIVERY ADDRESSES
  // ==========================================
  async getUserAddresses(userId: string): Promise<UserAddress[]> {
    if (!userId || userId === 'guest') return [];

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('user_addresses')
        .select('*')
        .eq('user_id', userId)
        .order('is_default', { ascending: false });

      if (!error && data) {
        runtimeAddresses = data as UserAddress[];
        return runtimeAddresses;
      }
      if (error) {
        console.error('DataService getUserAddresses Supabase error:', error.message);
      }
    } catch (err) {
      console.error('DataService getUserAddresses error:', err);
    }

    return runtimeAddresses.filter((a) => a.user_id === userId);
  },

  async saveUserAddress(addr: Partial<UserAddress>): Promise<UserAddress> {
    if (!addr.user_id || addr.user_id === 'guest') {
      throw new Error('Adres kaydetmek için oturum açılması gereklidir.');
    }
    const isUuid = addr.id ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(addr.id) : false;
    const supabase = createClient();
    const payload: any = {
      user_id: addr.user_id,
      title: addr.title || 'Ev Adresim',
      full_name: addr.full_name || '',
      phone: addr.phone || '',
      province: addr.province || 'İstanbul',
      district: addr.district || 'Fatih',
      neighborhood: addr.neighborhood || '',
      address_detail: addr.address_detail || '',
      postal_code: addr.postal_code || '',
      is_default: addr.is_default ?? false,
    };
    if (isUuid && addr.id) {
      payload.id = addr.id;
    }

    try {
      if (payload.is_default && payload.user_id) {
        await supabase
          .from('user_addresses')
          .update({ is_default: false })
          .eq('user_id', payload.user_id);
      }

      const { data, error } = await supabase
        .from('user_addresses')
        .upsert(payload)
        .select()
        .maybeSingle();

      if (!error && data) {
        const saved = data as UserAddress;
        const idx = runtimeAddresses.findIndex((a) => a.id === saved.id);
        if (idx > -1) {
          runtimeAddresses[idx] = saved;
        } else {
          runtimeAddresses.unshift(saved);
        }
        return saved;
      }
      if (error) {
        console.error('DataService saveUserAddress Supabase error:', error.message);
      }
    } catch (err) {
      console.error('DataService saveUserAddress error:', err);
    }

    return addr as UserAddress;
  },

  async deleteUserAddress(addressId: string, userId?: string): Promise<boolean> {
    runtimeAddresses = runtimeAddresses.filter((a) => a.id !== addressId);
    try {
      const isUuid = addressId ? UUID_REGEX.test(addressId) : false;
      if (isUuid) {
        const supabase = createClient();
        let query = supabase.from('user_addresses').delete().eq('id', addressId);
        if (userId) {
          query = query.eq('user_id', userId);
        }
        await query;
      }
      return true;
    } catch (err) {
      console.error('DataService deleteUserAddress Supabase error:', err);
      return false;
    }
  },

  async setDefaultUserAddress(userId: string, addressId: string): Promise<boolean> {
    try {
      const supabase = createClient();
      await supabase.from('user_addresses').update({ is_default: false }).eq('user_id', userId);
      const isUuid = addressId ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(addressId) : false;
      if (isUuid) {
        await supabase.from('user_addresses').update({ is_default: true }).eq('id', addressId);
      }
      runtimeAddresses.forEach((a) => {
        if (a.user_id === userId) {
          a.is_default = a.id === addressId;
        }
      });
      return true;
    } catch (err) {
      console.error('DataService setDefaultUserAddress Supabase error:', err);
      return false;
    }
  }
};


