import { DataService } from '@/lib/data/store-data';
import { retrieveIyzicoPaymentResult, isIyzicoConfigured } from '@/lib/services/iyzico-service';
import { sendMetaPurchaseForOrder } from '@/lib/meta/order-events';

/**
 * "Ödeme bekleniyor" siparişlerin temizliği ve kurtarılması.
 *
 * Kredi kartlı siparişler, müşteri iyzico ödeme ekranına gönderilmeden ÖNCE
 * `payment_status = 'pending'` olarak oluşturulur. Müşteri ödemeyi tamamlarsa
 * iyzico callback'i siparişi "paid" yapar; ödeme reddedilirse "failed" yapar.
 *
 * Ama müşteri ödeme ekranını kapatırsa, kartı iyzico formunda reddedilip
 * vazgeçerse ya da callback ağ hatası yüzünden hiç gelmezse sipariş sonsuza
 * kadar "Ödeme bekleniyor" kalır. Bu servis o siparişleri iyzico'ya sorar:
 *   - iyzico "ödendi" derse → sipariş ödendi olarak işaretlenir (kayıp satış kurtarılır)
 *   - aksi halde → "Ödeme tamamlanmadı" olarak iptal edilir
 *
 * iyzico ödeme formu token'ı 30 dakika geçerlidir; bu yüzden 35 dakikadan
 * yeni siparişlere dokunulmaz (müşteri hâlâ ödeme ekranında olabilir).
 */

export const PENDING_PAYMENT_GRACE_MINUTES = 35;

export interface ReconcileResult {
  checked: number;
  recovered: string[];
  abandoned: string[];
  skipped: number;
}

export async function reconcilePendingCardOrders(limit = 25): Promise<ReconcileResult> {
  const result: ReconcileResult = { checked: 0, recovered: [], abandoned: [], skipped: 0 };
  const { createAdminClient } = await import('@/lib/supabase/admin');
  const supabase = createAdminClient();

  const cutoff = new Date(Date.now() - PENDING_PAYMENT_GRACE_MINUTES * 60_000).toISOString();
  const { data: rows, error } = await supabase
    .from('orders')
    .select('id, order_number, total_amount, payment_token, admin_notes, created_at')
    .eq('payment_status', 'pending')
    .eq('payment_method', 'credit_card')
    .neq('status', 'iptal_edildi')
    .lt('created_at', cutoff)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) throw new Error(error.message);

  for (const row of rows || []) {
    result.checked += 1;

    if (row.payment_token && isIyzicoConfigured) {
      const payment = await retrieveIyzicoPaymentResult(row.payment_token, row.order_number);
      if (payment.success) {
        const paid = typeof payment.paidPrice === 'number' ? payment.paidPrice : 0;
        if (paid > 0 && paid + 0.05 < Number(row.total_amount)) {
          // Tutar uyuşmuyorsa otomatik onaylama; admin elle baksın.
          await appendNote(supabase, row, `⚠️ iyzico'da ödeme var ama tutar farklı (Ödenen: ${paid}, Beklenen: ${row.total_amount}). Elle kontrol edin.`);
          result.skipped += 1;
          continue;
        }
        await DataService.markOrderPaid(row.order_number, 'credit_card');
        await appendNote(supabase, row, '✅ Ödeme callback\'i gelmemişti; iyzico sorgusuyla doğrulanıp otomatik onaylandı.');
        await sendMetaPurchaseForOrder(row.order_number);
        result.recovered.push(row.order_number);
        continue;
      }
    }

    const note = row.payment_token
      ? 'Ödeme tamamlanmadı: müşteri iyzico ödeme ekranından ödemeyi bitirmeden çıktı (otomatik kapatıldı).'
      : 'Ödeme tamamlanmadı: iyzico\'dan onay gelmedi (otomatik kapatıldı). Emin olmak için iyzico panelinden sipariş numarasını kontrol edebilirsiniz.';
    await supabase
      .from('orders')
      .update({
        payment_status: 'failed',
        status: 'iptal_edildi',
        admin_notes: row.admin_notes ? `${row.admin_notes} | ${note}` : note,
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .eq('payment_status', 'pending');
    result.abandoned.push(row.order_number);
  }

  return result;
}

async function appendNote(supabase: any, row: { id: string; admin_notes?: string | null }, note: string) {
  await supabase
    .from('orders')
    .update({ admin_notes: row.admin_notes ? `${row.admin_notes} | ${note}` : note })
    .eq('id', row.id);
}
