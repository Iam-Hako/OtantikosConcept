'use client';

import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { Product, ProductVariant, CartItem, DeliveryType, Coupon } from '@/lib/types/ecommerce';
import { calculateDynamicShippingFee } from '@/lib/services/dhl-service';
import { toast } from 'sonner';
import { trackMetaEvent } from '@/lib/analytics/meta-pixel';

interface CartContextType {
  items: CartItem[];
  addItem: (product: Product, variant?: ProductVariant | null, quantity?: number) => void;
  removeItem: (productId: string, variantId?: string | null) => void;
  updateQuantity: (productId: string, quantity: number, variantId?: string | null) => void;
  clearCart: () => void;
  totalItems: number;
  totalDesi: number;
  billableDesi: number;
  subtotal: number;
  shippingFee: number;
  giftWrapFee: number;
  hasGiftWrap: boolean;
  setHasGiftWrap: (val: boolean) => void;
  giftNote: string;
  setGiftNote: (val: string) => void;
  deliveryType: DeliveryType;
  setDeliveryType: (val: DeliveryType) => void;
  appliedCoupon: Coupon | null;
  discountAmount: number;
  applyCoupon: (code: string) => Promise<{ success: boolean; message: string; discount?: number }>;
  removeCoupon: () => void;
  total: number;
  kdvAmount: number; // 20% included KDV breakdown
  isDrawerOpen: boolean;
  setIsDrawerOpen: (val: boolean) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  removeOutOfStockItems: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'otantikos_cart_v2';
const GIFT_OPTIONS_KEY = 'otantikos_gift_v2';
const COUPON_STORAGE_KEY = 'otantikos_coupon_v2';
const GIFT_WRAP_PRICE = 50.00;

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hasGiftWrap, setHasGiftWrap] = useState<boolean>(false);
  const [giftNote, setGiftNote] = useState<string>('');
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('kargo');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  // Load from LocalStorage
  useEffect(() => {
    setIsMounted(true);
    if (typeof window === 'undefined') return;
    try {
      const savedCart = localStorage.getItem(CART_STORAGE_KEY);
      if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed)) {
          const validItems: CartItem[] = parsed.filter(
            (i: any) =>
              i &&
              typeof i === 'object' &&
              i.product &&
              typeof i.product === 'object' &&
              typeof i.product.id === 'string' &&
              typeof i.quantity === 'number' &&
              i.quantity > 0
          );
          setItems(validItems);
        }
      }

      const savedGift = localStorage.getItem(GIFT_OPTIONS_KEY);
      if (savedGift) {
        const parsed = JSON.parse(savedGift);
        if (parsed && typeof parsed === 'object') {
          setHasGiftWrap(Boolean(parsed.hasGiftWrap));
          setGiftNote(typeof parsed.giftNote === 'string' ? parsed.giftNote.slice(0, 500) : '');
          if (parsed.deliveryType === 'magaza_teslim' || parsed.deliveryType === 'kargo') {
            setDeliveryType(parsed.deliveryType);
          }
        }
      }

      const savedCoupon = localStorage.getItem(COUPON_STORAGE_KEY);
      if (savedCoupon) {
        const parsedCoupon = JSON.parse(savedCoupon);
        if (parsedCoupon && parsedCoupon.code) {
          setAppliedCoupon(parsedCoupon);
        }
      }
    } catch {
      // LocalStorage access error ignored
    }
  }, []);

  // Save to LocalStorage
  useEffect(() => {
    if (!isMounted || typeof window === 'undefined') return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
      localStorage.setItem(
        GIFT_OPTIONS_KEY,
        JSON.stringify({ hasGiftWrap, giftNote, deliveryType })
      );
      if (appliedCoupon) {
        localStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(appliedCoupon));
      } else {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch {
      // LocalStorage access error ignored
    }
  }, [items, hasGiftWrap, giftNote, deliveryType, appliedCoupon, isMounted]);

  const addItem = (product: Product, variant?: ProductVariant | null, quantity = 1) => {
    if (product.is_active === false) {
      toast.error(`"${product.name}" satıştan kaldırılmıştır.`);
      return;
    }

    if (product.is_published === false) {
      toast.error(`"${product.name}" yalnızca mağaza içi satışa açıktır, online sepete eklenemez.`);
      return;
    }

    const effectiveStock = product.stock <= 0
      ? 0
      : variant
      ? Math.min(product.stock, variant.stock)
      : product.stock;

    if (effectiveStock <= 0) {
      toast.error(`Üzgünüz, "${product.name}" şu anda tükenmiştir ve sepete eklenemez.`);
      return;
    }

    setItems((prevItems) => {
      const existingIndex = prevItems.findIndex(
        (item) =>
          item.product.id === product.id &&
          (variant ? item.variant?.id === variant.id : !item.variant)
      );

      const maxStock = effectiveStock;

      if (existingIndex > -1) {
        const currentQty = prevItems[existingIndex].quantity;
        const newQty = Math.min(currentQty + quantity, maxStock);
        
        if (newQty === currentQty && currentQty >= maxStock) {
          toast.warning(`Stok sınırına ulaşıldı (Maksimum ${maxStock} adet).`);
          return prevItems;
        }

        const updated = [...prevItems];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: newQty,
        };
        return updated;
      } else {
        const initialQty = Math.max(1, Math.min(quantity, maxStock));
        return [...prevItems, { product, variant, quantity: initialQty }];
      }
    });

    const unitPrice = Number(variant?.price_override ?? product.price) || 0;
    const addedQty = Math.max(1, Math.min(quantity, effectiveStock));
    trackMetaEvent('AddToCart', {
      content_ids: [product.id],
      content_name: product.name,
      content_type: 'product',
      contents: [{ id: product.id, quantity: addedQty, item_price: unitPrice }],
      value: Number((unitPrice * addedQty).toFixed(2)),
      currency: 'TRY',
    });

    const variantText = variant ? ` (${variant.value})` : '';
    toast.success(`${product.name}${variantText} sepete eklendi!`);
    setIsDrawerOpen(true);
  };

  const removeItem = (productId: string, variantId?: string | null) => {
    setItems((prevItems) =>
      prevItems.filter(
        (item) =>
          !(
            item.product.id === productId &&
            (variantId ? item.variant?.id === variantId : !item.variant)
          )
      )
    );
    toast.info('Ürün sepetten çıkarıldı.');
  };

  const updateQuantity = (productId: string, quantity: number, variantId?: string | null) => {
    if (quantity <= 0) {
      removeItem(productId, variantId);
      return;
    }

    setItems((prevItems) =>
      prevItems.map((item) => {
        if (
          item.product.id === productId &&
          (variantId ? item.variant?.id === variantId : !item.variant)
        ) {
          const effectiveStock = item.product.stock <= 0
            ? 0
            : item.variant
            ? Math.min(item.product.stock, item.variant.stock)
            : item.product.stock;

          if (effectiveStock <= 0) {
            toast.error(`"${item.product.name}" tükendiği için adedi artırılamaz.`);
            return {
              ...item,
              quantity: 0,
            };
          }

          return {
            ...item,
            quantity: Math.min(quantity, effectiveStock),
          };
        }
        return item;
      })
    );
  };

  const clearCart = () => {
    setItems([]);
    setHasGiftWrap(false);
    setGiftNote('');
    setAppliedCoupon(null);
  };

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);

  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => {
      const itemPrice = item.variant?.price_override ?? item.product.price;
      return sum + itemPrice * item.quantity;
    }, 0);
  }, [items]);

  // Dynamic Discount Calculation based on applied coupon and subtotal
  const discountAmount = useMemo(() => {
    if (!appliedCoupon || subtotal <= 0) return 0;
    if (subtotal < appliedCoupon.min_order_amount) return 0;

    let discount = 0;
    if (appliedCoupon.discount_type === 'fixed') {
      discount = Math.min(appliedCoupon.discount_value, subtotal);
    } else if (appliedCoupon.discount_type === 'percentage') {
      discount = subtotal * (appliedCoupon.discount_value / 100);
      if (appliedCoupon.max_discount_amount && appliedCoupon.max_discount_amount > 0) {
        discount = Math.min(discount, appliedCoupon.max_discount_amount);
      }
    }
    return Math.round(discount * 100) / 100;
  }, [appliedCoupon, subtotal]);

  const applyCoupon = useCallback(async (code: string): Promise<{ success: boolean; message: string; discount?: number }> => {
    const trimmed = (code || '').trim().toUpperCase();
    if (!trimmed) {
      toast.error('Lütfen bir kupon kodu giriniz.');
      return { success: false, message: 'Lütfen bir kupon kodu giriniz.' };
    }

    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: trimmed, subtotal }),
      });
      const data = await res.json();

      if (data.valid && data.coupon) {
        setAppliedCoupon(data.coupon);
        toast.success(data.message || 'Kupon başarıyla uygulandı!');
        return { success: true, message: data.message, discount: data.discountAmount };
      } else {
        toast.error(data.message || 'Geçersiz kupon kodu.');
        return { success: false, message: data.message || 'Geçersiz kupon kodu.' };
      }
    } catch {
      toast.error('Kupon doğrulanırken sunucu hatası oluştu.');
      return { success: false, message: 'Sunucu bağlantı hatası.' };
    }
  }, [subtotal]);

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
    toast.info('İndirim kuponu sepetten kaldırıldı.');
  }, []);

  // Dinamik DHL Desi Kargo Hesabı (Tahtakale Mağaza Teslim ₺0.00)
  const { totalDesi, billableDesi, shippingFee } = calculateDynamicShippingFee(items, deliveryType);

  const giftWrapFee = hasGiftWrap && items.length > 0 ? GIFT_WRAP_PRICE : 0;
  const total = Math.max(0, subtotal - discountAmount) + shippingFee + giftWrapFee;

  // %20 KDV dahil dökümü
  const kdvAmount = subtotal > 0 ? (subtotal - discountAmount) - (subtotal - discountAmount) / 1.2 : 0;

  const removeOutOfStockItems = () => {
    setItems((prevItems) =>
      prevItems.filter((item) => {
        if (item.product.is_active === false || item.product.is_published === false) {
          return false;
        }
        const effectiveStock = item.product.stock <= 0
          ? 0
          : item.variant
          ? Math.min(item.product.stock, item.variant.stock)
          : item.product.stock;
        return effectiveStock > 0 && item.quantity > 0;
      })
    );
    toast.success('Satışa kapalı veya tükenen ürünler sepetten temizlendi.');
  };

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        totalItems,
        totalDesi,
        billableDesi,
        subtotal,
        shippingFee,
        giftWrapFee,
        hasGiftWrap,
        setHasGiftWrap,
        giftNote,
        setGiftNote,
        deliveryType,
        setDeliveryType,
        appliedCoupon,
        discountAmount,
        applyCoupon,
        removeCoupon,
        total,
        kdvAmount,
        isDrawerOpen,
        setIsDrawerOpen,
        openDrawer: () => setIsDrawerOpen(true),
        closeDrawer: () => setIsDrawerOpen(false),
        removeOutOfStockItems,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
