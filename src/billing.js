// Lógica de cobranza: periodos, cargos, QR/push CoDi y conciliación de pagos.
import { EventEmitter } from 'node:events';
import { db, q, tx } from './db.js';
import { config } from './config.js';
import * as pey from './pey.js';

/** Bus de eventos para actualizar el panel en vivo (SSE). */
export const bus = new EventEmitter();
bus.setMaxListeners(1000);

/** Fecha (YYYY-MM-DD) y hora en la Ciudad de México (UTC−6, sin horario de verano). */
export function mxNow(date = new Date()) {
  const mx = new Date(date.getTime() - 6 * 3600 * 1000);
  return { day: mx.toISOString().slice(0, 10), hour: mx.getUTCHours() };
}

export const TEST_CLABE = { clabe: '012180015826225713', name: 'Ramón Orraca Lascurain' };

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export function periodInfo(key, dueDay = 10) {
  const [y, m] = key.split('-').map(Number);
  const day = String(Math.min(Math.max(dueDay, 1), 28)).padStart(2, '0');
  return {
    key,
    name: `${MONTHS[m - 1]} ${y}`,
    short: `${MONTHS_SHORT[m - 1]} ${y}`,
    due_date: `${y}-${String(m).padStart(2, '0')}-${day}`,
  };
}

export function currentPeriodKey(date = new Date()) {
  // Hora de CDMX (UTC−6, sin horario de verano desde 2022).
  const mx = new Date(date.getTime() - 6 * 3600 * 1000);
  return `${mx.getUTCFullYear()}-${String(mx.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function nextPeriodKey(key) {
  let [y, m] = key.split('-').map(Number);
  m += 1;
  if (m > 12) { m = 1; y += 1; }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export const feeOf = (unit, condo) => unit.fee_cents ?? condo.default_fee_cents;

/** Crea el periodo (si no existe) y un cargo por cada unidad activa. Idempotente. */
export function generatePeriod(condoId, key) {
  const condo = q.one('SELECT * FROM condos WHERE id = ?', condoId);
  if (!condo) throw new Error('Condominio no encontrado');
  const info = periodInfo(key, condo.due_day);
  return tx(() => {
    q.run('INSERT OR IGNORE INTO periods (condo_id, key, name, due_date) VALUES (?, ?, ?, ?)',
      condoId, key, info.name, info.due_date);
    const period = q.one('SELECT * FROM periods WHERE condo_id = ? AND key = ?', condoId, key);
    const units = q.all('SELECT * FROM units WHERE condo_id = ? AND active = 1 ORDER BY sort, id', condoId);
    let created = 0;
    for (const u of units) {
      const amount = feeOf(u, condo);
      if (!amount || amount <= 0) continue;
      const concept = `Mant ${info.short} ${u.label}`.slice(0, 40);
      const r = q.run(
        `INSERT OR IGNORE INTO charges (unit_id, period_id, amount_cents, concept, num_ref)
         VALUES (?, ?, ?, ?, '0')`, u.id, period.id, amount, concept);
      if (r.changes) {
        const id = Number(r.lastInsertRowid);
        q.run('UPDATE charges SET num_ref = ? WHERE id = ?', String(id % 10_000_000), id);
        created++;
      }
    }
    return { period, created };
  });
}

export function chargeContext(chargeId) {
  return q.one(`
    SELECT c.*, u.label AS unit_label, u.phone, u.resident_name, u.token AS unit_token, u.condo_id,
           p.name AS period_name, p.key AS period_key, p.due_date,
           k.name AS condo_name, k.bank_account_id, k.bank_status, k.is_demo
    FROM charges c JOIN units u ON u.id = c.unit_id JOIN periods p ON p.id = c.period_id
    JOIN condos k ON k.id = u.condo_id WHERE c.id = ?`, chargeId);
}

const remaining = (c) => Math.max(0, c.amount_cents - c.paid_cents);
const metaFor = (c) => ({ app: 'vecinpago', chargeId: String(c.id), unitId: String(c.unit_id), period: c.period_key });
const bankFor = (c) => (c.bank_account_id && c.bank_status === 'ACTIVE' ? c.bank_account_id : undefined);

/**
 * Devuelve el QR CoDi del cargo, creándolo en pey la primera vez.
 * Es por el saldo pendiente, sin expiración; si se paga dos veces, el excedente queda como saldo a favor.
 */
export async function ensureQr(chargeId) {
  const c = chargeContext(chargeId);
  if (!c) throw new Error('Cargo no encontrado');
  if (c.status === 'paid') return c;
  if (c.qr_string) return c;
  const res = await pey.createQr({
    amountCents: remaining(c),
    concept: c.concept,
    numRef: c.num_ref,
    expiration: 0,
    bankAccountId: bankFor(c),
    metadata: metaFor(c),
  });
  tx(() => {
    q.run('INSERT OR IGNORE INTO charge_qrs (qr_id, charge_id) VALUES (?, ?)', res.id, chargeId);
    q.run('UPDATE charges SET qr_id = ?, qr_string = ? WHERE id = ? AND qr_string IS NULL', res.id, res.qrString, chargeId);
  });
  return chargeContext(chargeId);
}

/** Envía una notificación push CoDi al celular del residente por el saldo pendiente. */
export async function sendPush(chargeId, { phone } = {}) {
  const c = chargeContext(chargeId);
  if (!c) throw new Error('Cargo no encontrado');
  if (c.status === 'paid') throw new Error('Este cargo ya está pagado');
  const to = (phone || c.phone || '').replace(/\D/g, '').slice(-10);
  if (to.length !== 10) throw new Error('La unidad no tiene un celular de 10 dígitos');
  const res = await pey.createPush({
    amountCents: remaining(c),
    phone: to,
    concept: c.concept,
    numRef: c.num_ref,
    expiration: config.pushExpiration,
    bankAccountId: bankFor(c),
    metadata: metaFor(c),
  });
  tx(() => {
    q.run('INSERT OR IGNORE INTO push_requests (transaction_id, charge_id, codi_id) VALUES (?, ?, ?)',
      res.transactionId, chargeId, res.codiId);
    q.run(`UPDATE charges SET last_push_at = unixepoch(), last_push_tx = ?, push_count = push_count + 1
           WHERE id = ?`, res.transactionId, chargeId);
  });
  bus.emit('change', { condoId: c.condo_id, kind: 'push', chargeId, unitId: c.unit_id, unitLabel: c.unit_label });
  return res;
}

/** Envía push a todas las unidades con saldo pendiente del periodo (secuencial para cuidar el rate limit). */
export async function sendPushToPending(periodId) {
  const rows = q.all(`SELECT c.id FROM charges c JOIN units u ON u.id = c.unit_id
    WHERE c.period_id = ? AND c.status != 'paid' AND length(u.phone) = 10`, periodId);
  const result = { sent: 0, failed: [] };
  for (const r of rows) {
    try { await sendPush(r.id); result.sent++; } catch (e) {
      result.failed.push({ chargeId: r.id, error: e.message });
      if (e.type === 'CALL_LIMIT_REACHED') break;
    }
  }
  return result;
}

function extMeta(metadata) {
  if (!metadata || typeof metadata !== 'object') return {};
  return { ...metadata, ...(metadata.externalMetadata || {}) };
}

/**
 * Concilia un evento de pago (codi.qr.payment_received / codi.pn.payment_received).
 * Idempotente por transactionId. Devuelve null si ya se había registrado.
 */
export function applyPaymentEvent(evt) {
  const meta = extMeta(evt.metadata);
  const amountCents = Math.round(Number(evt.amount) * 100);
  if (!evt.transactionId || !Number.isFinite(amountCents)) throw new Error('Evento de pago incompleto');

  return tx(() => {
    if (q.one('SELECT id FROM payments WHERE transaction_id = ?', evt.transactionId)) return null;

    // 1) metadata.chargeId  2) transactionId de la push  3) IDC del QR  4) link de pago
    let charge = null;
    if (meta.app === 'vecinpago' && meta.chargeId) charge = q.one('SELECT * FROM charges WHERE id = ?', Number(meta.chargeId));
    if (!charge && evt.paymentLinkId) {
      const cl = q.one('SELECT charge_id FROM charge_links WHERE link_id = ?', evt.paymentLinkId);
      if (cl) charge = q.one('SELECT * FROM charges WHERE id = ?', cl.charge_id);
    }
    if (!charge && /^charge-\d+$/.test(evt.clientReferenceId || '')) {
      charge = q.one('SELECT * FROM charges WHERE id = ?', Number(evt.clientReferenceId.slice(7)));
    }
    if (!charge && evt.type === 'codi.pn.payment_received') {
      const pr = q.one('SELECT charge_id FROM push_requests WHERE transaction_id = ?', evt.transactionId);
      if (pr) charge = q.one('SELECT * FROM charges WHERE id = ?', pr.charge_id);
    }
    if (!charge && evt.codiQrId) {
      const cq = q.one('SELECT charge_id FROM charge_qrs WHERE qr_id = ?', evt.codiQrId);
      if (cq) charge = q.one('SELECT * FROM charges WHERE id = ?', cq.charge_id);
    }

    const ctx = charge ? chargeContext(charge.id) : null;
    const method = evt.type === 'codi.pn.payment_received' ? 'CODI_PN'
      : evt.type === 'payment_link' ? (evt.paymentMethod === 'CARD' ? 'LINK_CARD' : 'LINK_CODI')
      : 'CODI_QR';
    const r = q.run(`INSERT INTO payments (transaction_id, condo_id, unit_id, charge_id, amount_cents, method,
        tracking_key, num_ref, concept, date_paid, raw) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      evt.transactionId, ctx?.condo_id ?? null, ctx?.unit_id ?? null, ctx?.id ?? null, amountCents, method,
      evt.metadata?.trackingKey ?? null, evt.numRef ?? null, evt.concept ?? null,
      Number(evt.datePaid) || Math.floor(Date.now() / 1000), JSON.stringify(evt));

    if (ctx) {
      const paid = ctx.paid_cents + amountCents;
      const status = paid >= ctx.amount_cents ? 'paid' : 'partial';
      q.run(`UPDATE charges SET paid_cents = ?, status = ?, paid_at = CASE WHEN ? = 'paid' THEN unixepoch() ELSE paid_at END
             WHERE id = ?`, paid, status, status, ctx.id);
      // El QR ya no corresponde al saldo: se generará uno nuevo por lo que falte.
      if (status === 'partial') q.run('UPDATE charges SET qr_id = NULL, qr_string = NULL WHERE id = ?', ctx.id);
    }
    return { paymentId: Number(r.lastInsertRowid), ctx, amountCents, method };
  });
}

/**
 * Webhook payment_link.status_updated (o GET /payment-link/{id}): registra cada transacción liquidada.
 * Se registra el monto base (sin propina ni comisión). Devuelve los pagos nuevos.
 */
export function applyPaymentLinkEvent(evt) {
  if (!['PAID', 'PARTIAL'].includes(evt.status)) return [];
  const out = [];
  for (const t of evt.transactions || []) {
    const r = applyPaymentEvent({
      type: 'payment_link',
      transactionId: t.transactionId,
      amount: t.amountBreakdown?.base ?? t.amount,
      datePaid: t.datePaid,
      metadata: t.metadata,
      paymentMethod: t.paymentMethod,
      paymentLinkId: evt.paymentLinkId,
      clientReferenceId: evt.clientReferenceId,
    });
    if (r) out.push(r);
  }
  return out;
}

/**
 * Devuelve el link de pago de pey para el saldo del cargo. Reutiliza el último si el monto coincide,
 * lo actualiza si cambió el saldo (solo se puede mientras esté PENDING) o crea uno nuevo.
 */
export async function ensurePaymentLink(chargeId) {
  const c = chargeContext(chargeId);
  if (!c) throw new Error('Cargo no encontrado');
  if (c.status === 'paid') throw new Error('Este cargo ya está pagado');
  if (!config.peyMock && !config.baseUrl.startsWith('https://')) {
    throw new Error('Para crear links de pago, BASE_URL debe empezar con https://');
  }
  const amountCents = remaining(c);
  const last = q.one('SELECT * FROM charge_links WHERE charge_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', chargeId);
  if (last && last.amount_cents === amountCents) return last.url;
  if (last) {
    try {
      await pey.updatePaymentLink(last.link_id, amountCents);
      q.run('UPDATE charge_links SET amount_cents = ? WHERE link_id = ?', amountCents, last.link_id);
      return last.url;
    } catch { /* ya no está PENDING: se crea uno nuevo */ }
  }
  const portal = `${config.baseUrl}/r/${c.unit_token}`;
  const res = await pey.createPaymentLink({
    amountCents,
    successUrl: `${portal}?link=1`,
    backUrl: portal,
    clientReferenceId: `charge-${c.id}`,
    metadata: metaFor(c),
  });
  q.run('INSERT OR IGNORE INTO charge_links (link_id, charge_id, url, amount_cents) VALUES (?, ?, ?, ?)', res.id, chargeId, res.url, amountCents);
  return res.url;
}

export function emitPayment(result) {
  if (!result) return;
  const { ctx, amountCents, paymentId } = result;
  const fresh = ctx ? chargeContext(ctx.id) : null;
  bus.emit('change', {
    kind: 'payment', paymentId, amountCents,
    condoId: ctx?.condo_id ?? null, chargeId: ctx?.id ?? null, unitId: ctx?.unit_id ?? null,
    unitLabel: ctx?.unit_label ?? null, unitToken: ctx?.unit_token ?? null, status: fresh?.status ?? null,
  });
}

/** Resumen de un periodo para el panel. */
export function periodStats(periodId) {
  const s = q.one(`SELECT count(*) AS units,
      sum(amount_cents) AS billed, sum(min(paid_cents, amount_cents)) AS collected,
      sum(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_units,
      sum(CASE WHEN status = 'partial' THEN 1 ELSE 0 END) AS partial_units
    FROM charges WHERE period_id = ?`, periodId) || {};
  const billed = s.billed || 0, collected = s.collected || 0;
  return { ...s, billed, collected, pending: billed - collected, pct: billed ? Math.round((collected / billed) * 100) : 0 };
}

/** Saldo de una unidad: positivo = debe, negativo = saldo a favor. */
export function unitBalance(unitId) {
  // Todo pago (incluidos los de ejemplo del demo) tiene su fila en payments.
  const charged = q.one('SELECT coalesce(sum(amount_cents),0) AS t FROM charges WHERE unit_id = ?', unitId).t;
  const paid = q.one('SELECT coalesce(sum(amount_cents),0) AS t FROM payments WHERE unit_id = ?', unitId).t;
  return charged - paid;
}

/** Unidades con 2 o más periodos sin pagar completos. */
export function delinquents(condoId) {
  return q.all(`SELECT u.id, u.label, u.resident_name, u.phone, u.token,
      count(c.id) AS periods_due, sum(c.amount_cents - c.paid_cents) AS owed
    FROM units u JOIN charges c ON c.unit_id = u.id
    WHERE u.condo_id = ? AND c.status != 'paid'
    GROUP BY u.id HAVING periods_due >= 2 ORDER BY owed DESC`, condoId);
}

export async function useTestClabe(condoId) {
  const res = await pey.registerBankAccount({ alias: 'CLABE de prueba pey', name: TEST_CLABE.name,
    clabe: TEST_CLABE.clabe, entity: 'PERSON' });
  q.run(`UPDATE condos SET bank_account_id = ?, bank_status = ?, bank_alias = ?, bank_clabe_last4 = ? WHERE id = ?`,
    res.id, res.codiStatus, 'CLABE de prueba pey', TEST_CLABE.clabe.slice(-4), condoId);
  return refreshBank(condoId);
}

export async function registerCondoBank(condoId, { alias, name, clabe, entity, taxId }) {
  const res = await pey.registerBankAccount({ alias, name, clabe, entity, taxId });
  q.run(`UPDATE condos SET bank_account_id = ?, bank_status = ?, bank_alias = ?, bank_clabe_last4 = ? WHERE id = ?`,
    res.id, res.codiStatus, alias, clabe.slice(-4), condoId);
  return refreshBank(condoId);
}

export async function refreshBank(condoId) {
  const condo = q.one('SELECT * FROM condos WHERE id = ?', condoId);
  if (!condo?.bank_account_id) return condo;
  try {
    const acc = await pey.getBankAccount(condo.bank_account_id);
    if (acc?.codiStatus) q.run('UPDATE condos SET bank_status = ? WHERE id = ?', acc.codiStatus, condoId);
  } catch { /* se reintenta en la siguiente consulta */ }
  return q.one('SELECT * FROM condos WHERE id = ?', condoId);
}

export function setBankStatusById(bankAccountId, status) {
  const r = q.run('UPDATE condos SET bank_status = ? WHERE bank_account_id = ?', status, bankAccountId);
  return r.changes;
}

export { db };
