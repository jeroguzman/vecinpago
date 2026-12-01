// Conciliación de respaldo: si un webhook no llega, consulta el estado de la transacción en pey.
import { q } from './db.js';
import { config } from './config.js';
import * as pey from './pey.js';
import { applyPaymentEvent, applyPaymentLinkEvent, emitPayment } from './billing.js';

function toEvent(t, type, extra = {}) {
  return {
    type,
    transactionId: t.id,
    amount: t.amountBreakdown?.base ?? t.amount,
    concept: t.description,
    datePaid: t.datePaid,
    metadata: t.metadata,
    ...extra,
  };
}

/** Revisa en pey si el cargo ya se pagó (push y QR). Devuelve cuántos pagos nuevos registró. */
export async function reconcileCharge(chargeId) {
  if (config.peyMock) return 0;
  const c = q.one('SELECT * FROM charges WHERE id = ?', chargeId);
  if (!c || c.status === 'paid' || c.is_sample) return 0;
  let added = 0;

  const pushes = q.all(`SELECT transaction_id FROM push_requests WHERE charge_id = ?
    AND created_at > unixepoch() - 86400 ORDER BY created_at DESC LIMIT 3`, chargeId);
  for (const p of pushes) {
    try {
      const t = await pey.getTransaction(p.transaction_id);
      if (t?.status === 'PAID') {
        const r = applyPaymentEvent(toEvent(t, 'codi.pn.payment_received', {
          metadata: { ...(t.metadata || {}), externalMetadata: { ...(t.metadata?.externalMetadata || {}), app: 'vecinpago', chargeId: String(chargeId) } },
        }));
        if (r) { emitPayment(r); added++; }
      }
    } catch { /* se reintenta en la siguiente vuelta */ }
  }

  const qrs = q.all('SELECT qr_id FROM charge_qrs WHERE charge_id = ? ORDER BY created_at DESC LIMIT 3', chargeId);
  for (const { qr_id: qrId } of qrs) {
    try {
      const res = await pey.getQrTransactions(qrId);
      for (const t of res?.items || []) {
        if (t.status !== 'PAID') continue;
        const r = applyPaymentEvent(toEvent(t, 'codi.qr.payment_received', { codiQrId: qrId }));
        if (r) { emitPayment(r); added++; }
      }
    } catch { /* idem */ }
  }
  const links = q.all('SELECT link_id FROM charge_links WHERE charge_id = ? ORDER BY created_at DESC LIMIT 3', chargeId);
  for (const { link_id: linkId } of links) {
    try {
      const link = await pey.getPaymentLink(linkId);
      for (const r of applyPaymentLinkEvent({ ...link, paymentLinkId: link.id })) { emitPayment(r); added++; }
    } catch { /* idem */ }
  }
  return added;
}

/** Cada 90 s revisa los cargos con actividad reciente (push enviada o QR visto en los últimos 30 min). */
export function startReconciler() {
  if (config.peyMock) return;
  const tick = async () => {
    const rows = q.all(`SELECT id FROM charges WHERE status != 'paid' AND is_sample = 0
      AND (last_push_at > unixepoch() - 1800 OR qr_seen_at > unixepoch() - 1800
        OR EXISTS (SELECT 1 FROM charge_links l WHERE l.charge_id = charges.id AND l.created_at > unixepoch() - 1800))
      ORDER BY coalesce(last_push_at, qr_seen_at) DESC LIMIT 10`);
    for (const r of rows) await reconcileCharge(r.id);
  };
  setInterval(() => tick().catch((e) => console.error('[reconcile]', e.message)), 90_000).unref();
}
