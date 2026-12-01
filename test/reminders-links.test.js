import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vecinpago-test-'));
process.env.DATABASE_PATH = path.join(dir, 'test.db');
process.env.PEY_MOCK = '1';

const { reminderKind, nextReminderDay, runReminders, MAX_PER_CHARGE } = await import('../src/reminders.js');
const billing = await import('../src/billing.js');
const { q, newToken } = await import('../src/db.js');

const cfg = { remind_before_days: 3, remind_on_due: 1, remind_after_days: 3 };

test('qué recordatorio toca cada día', () => {
  assert.equal(reminderKind('2026-12-10', '2026-12-06', cfg), null);
  assert.equal(reminderKind('2026-12-10', '2026-12-07', cfg), 'before');
  assert.equal(reminderKind('2026-12-10', '2026-12-10', cfg), 'due');
  assert.equal(reminderKind('2026-12-10', '2026-12-11', cfg), null);
  assert.equal(reminderKind('2026-12-10', '2026-12-13', cfg), 'after');
  assert.equal(reminderKind('2026-12-10', '2027-01-09', cfg), 'after', '30 días después todavía cuenta');
  assert.equal(reminderKind('2026-12-10', '2027-01-12', cfg), null, 'después de un mes ya no');
  assert.equal(reminderKind('2026-12-10', '2026-12-07', { ...cfg, remind_before_days: 0 }), null);
  assert.equal(reminderKind('2026-12-10', '2026-12-10', { ...cfg, remind_on_due: 0 }), null);
  // Cruce de mes y de año
  assert.equal(reminderKind('2027-01-02', '2026-12-30', cfg), 'before');
});

test('siguiente día de recordatorio', () => {
  assert.equal(nextReminderDay('2026-12-10', '2026-12-01', cfg), '2026-12-07');
  assert.equal(nextReminderDay('2026-12-10', '2026-12-08', cfg), '2026-12-10');
  assert.equal(nextReminderDay('2026-12-10', '2026-12-11', cfg), '2026-12-13');
  assert.equal(nextReminderDay('2026-12-10', '2026-12-01', { remind_before_days: 0, remind_on_due: 0, remind_after_days: 0 }), null);
});

function setup({ phone = '5512345678', sample = 0, remindersOn = 1 } = {}) {
  const c = q.run('INSERT INTO condos (name, default_fee_cents, due_day, sample, reminders_on) VALUES (?, 150000, 10, ?, ?)',
    `Privada ${Math.random()}`, sample, remindersOn);
  const condoId = Number(c.lastInsertRowid);
  q.run('INSERT INTO units (condo_id, label, phone, token) VALUES (?, ?, ?, ?)', condoId, 'Casa 1', phone, newToken());
  const { period } = billing.generatePeriod(condoId, '2026-12');
  return { condoId, charge: q.one('SELECT * FROM charges WHERE period_id = ?', period.id) };
}

// 7 de diciembre de 2026, 9:00 en CDMX (3 días antes del vencimiento del día 10).
const at = (iso) => new Date(iso);
const DAY7 = at('2026-12-07T15:00:00Z');

const logCount = (chargeId) => q.one('SELECT count(*) AS n FROM reminder_log WHERE charge_id = ?', chargeId).n;

test('manda el recordatorio una sola vez por día', async () => {
  const { charge } = setup();
  await runReminders(DAY7);
  assert.equal(logCount(charge.id), 1);
  assert.equal(q.one('SELECT push_count FROM charges WHERE id = ?', charge.id).push_count, 1);
  await runReminders(at('2026-12-07T20:00:00Z'));
  assert.equal(logCount(charge.id), 1, 'la segunda vuelta del mismo día no repite');
  assert.equal(q.one('SELECT kind FROM reminder_log WHERE charge_id = ?', charge.id).kind, 'before');
});

test('respeta el horario de 9:00 a 20:00 (hora del centro)', async () => {
  const { charge } = setup();
  const r = await runReminders(at('2026-12-07T13:59:00Z')); // 7:59 en CDMX
  assert.equal(r.skipped, true);
  assert.equal(logCount(charge.id), 0);
});

test('no manda a cuotas pagadas, sin celular, del ejemplo o con recordatorios apagados', async () => {
  const paid = setup();
  billing.applyPaymentEvent({ type: 'codi.pn.payment_received', transactionId: `TX-${Math.random()}`, amount: 1500,
    metadata: { externalMetadata: { app: 'vecinpago', chargeId: String(paid.charge.id) } } });
  const noPhone = setup({ phone: '' });
  const sample = setup({ sample: 1 });
  const off = setup({ remindersOn: 0 });
  await runReminders(DAY7);
  for (const x of [paid, noPhone, sample, off]) assert.equal(logCount(x.charge.id), 0);
});

test('no repite si la administración mandó el cobro hace menos de 12 horas', async () => {
  const { charge } = setup();
  q.run('UPDATE charges SET last_push_at = ? WHERE id = ?', Math.floor(DAY7.getTime() / 1000) - 3600, charge.id);
  await runReminders(DAY7);
  assert.equal(logCount(charge.id), 0);
});

test(`tope de ${MAX_PER_CHARGE} recordatorios por cuota`, async () => {
  const { charge } = setup();
  q.run('UPDATE charges SET reminder_count = ? WHERE id = ?', MAX_PER_CHARGE, charge.id);
  await runReminders(DAY7);
  assert.equal(logCount(charge.id), 0);
});

test('link de pago: se reutiliza y se actualiza cuando cambia el saldo', async () => {
  const { charge } = setup();
  const url1 = await billing.ensurePaymentLink(charge.id);
  assert.equal(await billing.ensurePaymentLink(charge.id), url1, 'mismo saldo, mismo link');
  billing.applyPaymentEvent({ type: 'codi.pn.payment_received', transactionId: `TX-${Math.random()}`, amount: 500,
    metadata: { externalMetadata: { app: 'vecinpago', chargeId: String(charge.id) } } });
  assert.equal(await billing.ensurePaymentLink(charge.id), url1, 'sigue PENDING: se actualiza el monto');
  assert.equal(q.one('SELECT amount_cents FROM charge_links WHERE charge_id = ?', charge.id).amount_cents, 100000);
});

test('link de pago: el webhook registra el pago una sola vez y sin la comisión', async () => {
  const { charge } = setup();
  await billing.ensurePaymentLink(charge.id);
  const link = q.one('SELECT * FROM charge_links WHERE charge_id = ?', charge.id);
  const evt = {
    type: 'payment_link.status_updated', status: 'PAID', paymentLinkId: link.link_id, clientReferenceId: `charge-${charge.id}`,
    remainingAmount: 0,
    transactions: [{ transactionId: 'LINK-TX-1', paymentMethod: 'CARD', datePaid: 1790724758, amount: 1535,
      amountBreakdown: { base: 1500, tip: 0, fee: 35 }, metadata: {} }],
  };
  assert.equal(billing.applyPaymentLinkEvent({ ...evt, status: 'PROCESSING' }).length, 0, 'PROCESSING no registra nada');
  const rs = billing.applyPaymentLinkEvent(evt);
  assert.equal(rs.length, 1);
  assert.equal(rs[0].method, 'LINK_CARD');
  assert.equal(billing.applyPaymentLinkEvent(evt).length, 0, 'el reintento no duplica');
  const c = q.one('SELECT * FROM charges WHERE id = ?', charge.id);
  assert.equal(c.status, 'paid');
  assert.equal(c.paid_cents, 150000);
  await assert.rejects(() => billing.ensurePaymentLink(charge.id), /ya está pagado/);
});

test('link de pago: se identifica por clientReferenceId aunque no se conozca el link', () => {
  const { charge } = setup();
  const rs = billing.applyPaymentLinkEvent({ status: 'PAID', paymentLinkId: 'DESCONOCIDO', clientReferenceId: `charge-${charge.id}`,
    transactions: [{ transactionId: 'LINK-TX-2', paymentMethod: 'CODI', amount: 1500, metadata: {} }] });
  assert.equal(rs[0].ctx.id, charge.id);
  assert.equal(rs[0].method, 'LINK_CODI');
});
