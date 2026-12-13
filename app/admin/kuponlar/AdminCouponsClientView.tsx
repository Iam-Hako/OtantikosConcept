'use client';

import { useEffect, useMemo, useState } from 'react';
import { Ticket, Plus, Trash2, Edit3, RefreshCw, X, Copy, UserPlus, Wallet, Percent, Truck } from 'lucide-react';
import { toast } from 'sonner';
import type { Coupon, CouponAudience, DiscountType } from '@/lib/types/ecommerce';
import { describeCoupon } from '@/lib/utils/coupon-math';
import { formatPrice } from '@/lib/utils/format';

type AdminCoupon = Coupon & { total_discount?: number };

interface FormState {
  code: string;
  description: string;
  discount_type: DiscountType;
  discount_value: string;
  min_order_amount: string;
  max_discount_amount: string;
  audience: CouponAudience;
  usage_limit: string;
  per_user_limit: string;
  starts_at: string;
  expires_at: string;
  is_active: boolean;
  is_public: boolean;
}

const EMPTY: FormState = {
  code: '',
  description: '',
  discount_type: 'fixed',
  discount_value: '',
  min_order_amount: '0',
  max_discount_amount: '',
  audience: 'all',
  usage_limit: '',
  per_user_limit: '',
  starts_at: '',
  expires_at: '',
  is_active: true,
  is_public: false,
};

/** Hazır şablonlar: en sık kullanılan kupon tipleri tek tıkla doldurulur. */
const PRESETS: Array<{ key: string; title: string; hint: string; icon: any; form: Partial<FormState> }> = [
  {
    key: 'signup',
    title: 'Kayıt kuponu',
    hint: 'Üye olan müşterinin ilk siparişinde, kişi başı 1 kez',
    icon: UserPlus,
    form: { code: 'HOSGELDIN10', discount_type: 'percentage', discount_value: '10', max_discount_amount: '150', min_order_amount: '0', audience: 'first_order', per_user_limit: '1', is_public: true, description: 'Üyelere özel ilk siparişe %10 indirim' },
  },
  {
    key: 'threshold',
    title: 'X ₺ üzeri indirim',
    hint: 'Sepet belirli tutarı geçince sabit indirim',
    icon: Wallet,
    form: { code: 'SEPET75', discount_type: 'fixed', discount_value: '75', min_order_amount: '750', audience: 'all', is_public: true, description: '750 ₺ ve üzeri alışverişte 75 ₺ indirim' },
  },
  {
    key: 'normal',
    title: 'Normal kupon',
    hint: 'Herkese açık yüzde indirim, alt limit yok',
    icon: Percent,
    form: { code: 'INDIRIM5', discount_type: 'percentage', discount_value: '5', min_order_amount: '0', audience: 'all', description: 'Tüm siparişlerde %5 indirim' },
  },
  {
    key: 'shipping',
    title: 'Ücretsiz kargo',
    hint: 'Kargo ücretini sıfırlar',
    icon: Truck,
    form: { code: 'KARGOBEDAVA', discount_type: 'free_shipping', discount_value: '0', min_order_amount: '300', audience: 'all', description: '300 ₺ ve üzeri siparişlerde kargo bedava' },
  },
];

const AUDIENCE_LABEL: Record<CouponAudience, string> = {
  all: 'Herkes',
  registered: 'Sadece üyeler',
  first_order: 'Üyenin ilk siparişi (kayıt kuponu)',
};

function toLocalInput(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function couponState(c: AdminCoupon): { label: string; cls: string } {
  const now = Date.now();
  if (!c.is_active) return { label: 'Pasif', cls: 'bg-stone-100 text-stone-600 border-stone-200' };
  if (c.expires_at && new Date(c.expires_at).getTime() < now) return { label: 'Süresi doldu', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return { label: 'Planlandı', cls: 'bg-sky-50 text-sky-700 border-sky-200' };
  if (c.usage_limit && (c.used_count || 0) >= c.usage_limit) return { label: 'Kota doldu', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  return { label: 'Aktif', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

export default function AdminCouponsClientView() {
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);

  const load = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/coupons', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kuponlar yüklenemedi');
      setCoupons(data.coupons || []);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const openNew = (preset?: Partial<FormState>) => {
    setEditingId(null);
    setForm({ ...EMPTY, ...(preset || {}) });
    setIsFormOpen(true);
  };

  const openEdit = (c: AdminCoupon) => {
    setEditingId(c.id || null);
    setForm({
      code: c.code,
      description: c.description || '',
      discount_type: c.discount_type,
      discount_value: String(c.discount_value ?? ''),
      min_order_amount: String(c.min_order_amount ?? 0),
      max_discount_amount: c.max_discount_amount ? String(c.max_discount_amount) : '',
      audience: c.audience || 'all',
      usage_limit: c.usage_limit ? String(c.usage_limit) : '',
      per_user_limit: c.per_user_limit ? String(c.per_user_limit) : '',
      starts_at: toLocalInput(c.starts_at),
      expires_at: toLocalInput(c.expires_at),
      is_active: c.is_active,
      is_public: Boolean(c.is_public),
    });
    setIsFormOpen(true);
  };

  const preview = useMemo(() => {
    const value = Number(form.discount_value || 0);
    const min = Number(form.min_order_amount || 0);
    const max = form.max_discount_amount ? Number(form.max_discount_amount) : undefined;
    return describeCoupon({ discount_type: form.discount_type, discount_value: value, min_order_amount: min, max_discount_amount: max });
  }, [form.discount_type, form.discount_value, form.min_order_amount, form.max_discount_amount]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        ...form,
        description: form.description.trim() || preview,
        starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        max_discount_amount: form.max_discount_amount || null,
        usage_limit: form.usage_limit || null,
        per_user_limit: form.per_user_limit || null,
      };
      const res = await fetch(editingId ? `/api/admin/coupons/${editingId}` : '/api/admin/coupons', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kaydedilemedi');
      toast.success(editingId ? 'Kupon güncellendi' : `${data.coupon.code} kuponu oluşturuldu`);
      setIsFormOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const toggleActive = async (c: AdminCoupon) => {
    const res = await fetch(`/api/admin/coupons/${c.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !c.is_active }),
    });
    const data = await res.json();
    if (!res.ok) return toast.error(data.error || 'Güncellenemedi');
    setCoupons((list) => list.map((x) => (x.id === c.id ? { ...x, is_active: !c.is_active } : x)));
  };

  const remove = async (c: AdminCoupon) => {
    if (!confirm(`${c.code} kuponu silinsin mi? Geçmiş kullanım kayıtları korunur.`)) return;
    const res = await fetch(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) return toast.error(data.error || 'Silinemedi');
    toast.success(`${c.code} silindi`);
    setCoupons((list) => list.filter((x) => x.id !== c.id));
  };

  const input = 'w-full text-sm px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl focus:bg-white focus:outline-none focus:border-stone-500';
  const labelCls = 'block text-[11px] font-bold text-stone-600 mb-1';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-black text-stone-900 flex items-center gap-2">
            <Ticket className="w-6 h-6 text-[#e60012]" />
            <span>İndirim Kuponları</span>
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Kayıt kuponu, sepet tutarı kuponu, ücretsiz kargo veya genel indirim kodları oluşturun. Kupon, ödeme anında sunucuda tekrar doğrulanır.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} /> Yenile
          </button>
          <button onClick={() => openNew()} className="px-4 py-2 bg-[#e60012] hover:bg-[#c90010] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" /> Yeni Kupon
          </button>
        </div>
      </div>

      {/* Hazır şablonlar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            onClick={() => openNew(p.form)}
            className="text-left p-4 bg-white border border-stone-200 hover:border-[#e60012] rounded-2xl shadow-2xs transition cursor-pointer"
          >
            <p.icon className="w-5 h-5 text-[#e60012] mb-2" />
            <div className="text-sm font-bold text-stone-900">{p.title}</div>
            <div className="text-[11px] text-stone-500 mt-0.5 leading-snug">{p.hint}</div>
          </button>
        ))}
      </div>

      {/* Liste */}
      <div className="bg-white border border-stone-200 rounded-2xl shadow-xs overflow-hidden">
        {isLoading && coupons.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-400">Yükleniyor…</div>
        ) : coupons.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-400">Henüz kupon yok. Yukarıdaki şablonlardan biriyle başlayın.</div>
        ) : (
          <div className="divide-y divide-stone-100">
            {coupons.map((c) => {
              const st = couponState(c);
              return (
                <div key={c.id} className="p-4 flex flex-col md:flex-row md:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => { navigator.clipboard?.writeText(c.code); toast.success('Kod kopyalandı'); }}
                        className="font-mono font-black text-sm text-stone-900 inline-flex items-center gap-1 cursor-pointer"
                        title="Kopyala"
                      >
                        {c.code} <Copy className="w-3 h-3 text-stone-400" />
                      </button>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}`}>{st.label}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-stone-50 text-stone-600 border-stone-200">
                        {AUDIENCE_LABEL[c.audience || 'all']}
                      </span>
                      {c.is_public && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-violet-50 text-violet-700 border-violet-200">Sepette öneriliyor</span>
                      )}
                    </div>
                    <div className="text-xs text-stone-700 mt-1">{describeCoupon(c)}</div>
                    {c.description && <div className="text-[11px] text-stone-400 mt-0.5 truncate">{c.description}</div>}
                  </div>
                  <div className="flex items-center gap-4 text-[11px] text-stone-500 shrink-0">
                    <div>
                      <div className="font-bold text-stone-900 text-sm">
                        {c.used_count || 0}{c.usage_limit ? ` / ${c.usage_limit}` : ''}
                      </div>
                      kullanım
                    </div>
                    <div>
                      <div className="font-bold text-stone-900 text-sm">{formatPrice(c.total_discount || 0)}</div>
                      toplam indirim
                    </div>
                    <div>
                      <div className="font-bold text-stone-900 text-sm">
                        {c.expires_at ? new Date(c.expires_at).toLocaleDateString('tr-TR') : '—'}
                      </div>
                      bitiş
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-stone-600 cursor-pointer select-none">
                      <input type="checkbox" checked={c.is_active} onChange={() => toggleActive(c)} className="w-4 h-4 accent-[#e60012]" />
                      Aktif
                    </label>
                    <button onClick={() => openEdit(c)} className="p-2 rounded-lg hover:bg-stone-100 text-stone-600 cursor-pointer" aria-label="Düzenle">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button onClick={() => remove(c)} className="p-2 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer" aria-label="Sil">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Form */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setIsFormOpen(false)}>
          <form
            onSubmit={save}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100 sticky top-0 bg-white z-10">
              <h2 className="font-bold text-stone-900">{editingId ? 'Kuponu düzenle' : 'Yeni kupon'}</h2>
              <button type="button" onClick={() => setIsFormOpen(false)} className="p-1.5 rounded-full hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Kupon kodu</label>
                  <input
                    required
                    value={form.code}
                    onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    className={`${input} font-mono font-bold`}
                    placeholder="HOSGELDIN10"
                    maxLength={40}
                  />
                </div>
                <div>
                  <label className={labelCls}>Kimler kullanabilir?</label>
                  <select value={form.audience} onChange={(e) => set('audience', e.target.value as CouponAudience)} className={input}>
                    <option value="all">Herkes (misafir dahil)</option>
                    <option value="registered">Sadece üye olanlar</option>
                    <option value="first_order">Üyenin ilk siparişi (kayıt kuponu)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>İndirim türü</label>
                  <select value={form.discount_type} onChange={(e) => set('discount_type', e.target.value as DiscountType)} className={input}>
                    <option value="fixed">Sabit tutar (₺)</option>
                    <option value="percentage">Yüzde (%)</option>
                    <option value="free_shipping">Ücretsiz kargo</option>
                  </select>
                </div>
                {form.discount_type !== 'free_shipping' && (
                  <div>
                    <label className={labelCls}>{form.discount_type === 'percentage' ? 'İndirim oranı (%)' : 'İndirim tutarı (₺)'}</label>
                    <input required type="number" min="0" step="0.01" value={form.discount_value} onChange={(e) => set('discount_value', e.target.value)} className={input} />
                  </div>
                )}
                {form.discount_type === 'percentage' && (
                  <div>
                    <label className={labelCls}>En fazla indirim (₺, ops.)</label>
                    <input type="number" min="0" step="0.01" value={form.max_discount_amount} onChange={(e) => set('max_discount_amount', e.target.value)} className={input} placeholder="Sınırsız" />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Minimum sepet tutarı (₺)</label>
                  <input type="number" min="0" step="0.01" value={form.min_order_amount} onChange={(e) => set('min_order_amount', e.target.value)} className={input} />
                </div>
                <div>
                  <label className={labelCls}>Toplam kullanım limiti</label>
                  <input type="number" min="1" step="1" value={form.usage_limit} onChange={(e) => set('usage_limit', e.target.value)} className={input} placeholder="Sınırsız" />
                </div>
                <div>
                  <label className={labelCls}>Kişi başı limit</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.per_user_limit}
                    onChange={(e) => set('per_user_limit', e.target.value)}
                    className={input}
                    placeholder={form.audience === 'first_order' ? '1 (otomatik)' : 'Sınırsız'}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Başlangıç (ops.)</label>
                  <input type="datetime-local" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)} className={input} />
                </div>
                <div>
                  <label className={labelCls}>Bitiş (ops.)</label>
                  <input type="datetime-local" value={form.expires_at} onChange={(e) => set('expires_at', e.target.value)} className={input} />
                </div>
              </div>

              <div>
                <label className={labelCls}>Müşterinin göreceği açıklama</label>
                <input value={form.description} onChange={(e) => set('description', e.target.value)} className={input} placeholder={preview} maxLength={300} />
              </div>

              <div className="flex flex-wrap gap-5 text-xs font-semibold text-stone-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} className="w-4 h-4 accent-[#e60012]" />
                  Aktif
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.is_public} onChange={(e) => set('is_public', e.target.checked)} className="w-4 h-4 accent-[#e60012]" />
                  Sepette ve kayıt sayfasında öner
                </label>
              </div>

              <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-700">
                <span className="font-bold">Özet:</span> {form.code || 'KOD'} · {preview} · {AUDIENCE_LABEL[form.audience]}
                {form.audience !== 'all' && ' · Müşterinin giriş yapmış olması gerekir'}
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-stone-100 sticky bottom-0 bg-white">
              <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 text-xs font-bold rounded-xl border border-stone-300 cursor-pointer">
                Vazgeç
              </button>
              <button type="submit" disabled={isSaving} className="px-5 py-2 text-xs font-bold rounded-xl bg-[#e60012] hover:bg-[#c90010] text-white disabled:opacity-60 cursor-pointer">
                {isSaving ? 'Kaydediliyor…' : editingId ? 'Güncelle' : 'Kuponu oluştur'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
