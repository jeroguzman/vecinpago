import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vecinpago-test-'));
process.env.DATABASE_PATH = path.join(dir, 'test.db');
process.env.PEY_MOCK = '1';

const { sign, verify } = await import('../src/webhooks.js');
const billing = await import('../src/billing.js');
const { q, newToken } = await import('../src/db.js');

const secret = 'whsec_' + Buffer.from('super-secreto-de-prueba-123456').toString('base64');

test('verifica una firma Standard Webhooks válida', () => {
  const body = JSON.stringify({ type: 'codi.pn.payment_received' });
  const ts = String(Math.floor(Date.now() / 1000));
  const headers = { 'webhook-id': 'msg_1', 'webhook-timestamp': ts, 'webhook-signature': sign(secret, 'msg_1', ts, body) };
  assert.equal(verify(secret, headers, body).id, 'msg_1');
});

test('acepta varias firmas separadas por espacio (rotación de secreto)', () => {
  const body = '{}';
  const ts = String(Math.floor(Date.now() / 1000));
  const headers = { 'webhook-id': 'm', 'webhook-timestamp': ts, 'webhook-signature': `v1,AAAA ${sign(secret, 'm', ts, body)}` };
  assert.doesNotThrow(() => verify(secret, headers, body));
});

test('rechaza cuerpo alterado, firma ajena y timestamps viejos', () => {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = sign(secret, 'msg_2', ts, '{"amount":1}');
  assert.throws(() => verify(secret, { 'webhook-id': 'msg_2', 'webhook-timestamp': ts, 'webhook-signature': sig }, '{"amount":1000}'), /Firma/);
  assert.throws(() => verify('whsec_b3Rybw==', { 'webhook-id': 'msg_2', 'webhook-timestamp': ts, 'webhook-signature': sig }, '{"amount":1}'), /Firma/);
  const old = String(Math.floor(Date.now() / 1000) - 3600);
  assert.throws(() => verify(secret, { 'webhook-id': 'x', 'webhook-timestamp': old, 'webhook-signature': sign(secret, 'x', old, '{}') }, '{}'), /Timestamp/);
  assert.throws(() => verify(secret, {}, '{}'), /headers/);
});

function setupCondo() {
  const c = q.run("INSERT INTO condos (name, default_fee_cents) VALUES ('Privada Test', 150000)");
  const condoId = Number(c.lastInsertRowid);
  const u = q.run('INSERT INTO units (condo_id, label, phone, token) VALUES (?, ?, ?, ?)', condoId, 'Casa 1', '5512345678', newToken());
  const { period } = billing.generatePeriod(condoId, '2026-12');
  const charge = q.one('SELECT * FROM charges WHERE period_id = ?', period.id);
  return { condoId, unitId: Number(u.lastInsertRowid), charge };
}

test('generar periodo es idempotente', () => {
  const { condoId } = setupCondo();
  const again = billing.generatePeriod(condoId, '2026-12');
  assert.equal(again.created, 0);
});

test('concilia por metadata y no duplica el mismo transactionId', () => {
  const { charge } = setupCondo();
  const evt = {
    type: 'codi.pn.payment_received', transactionId: 'TX-1', amount: 1500, datePaid: 1790724758,
    metadata: { trackingKey: 'ABC', externalMetadata: { app: 'vecinpago', chargeId: String(charge.id) } },
  };
  const r1 = billing.applyPaymentEvent(evt);
  assert.equal(r1.ctx.id, charge.id);
  assert.equal(billing.applyPaymentEvent(evt), null, 'el reintento del webhook no debe duplicar');
  const after = q.one('SELECT * FROM charges WHERE id = ?', charge.id);
  assert.equal(after.status, 'paid');
  assert.equal(after.paid_cents, 150000);
  assert.equal(q.one('SELECT count(*) AS n FROM payments WHERE transaction_id = ?', 'TX-1').n, 1);
});

test('pago parcial y luego el resto; el QR se regenera por el saldo', async () => {
  const { charge, unitId } = setupCondo();
  await billing.ensureQr(charge.id);
  const qrId = q.one('SELECT qr_id FROM charges WHERE id = ?', charge.id).qr_id;
  billing.applyPaymentEvent({ type: 'codi.qr.payment_received', transactionId: 'TX-P1', amount: 500, codiQrId: qrId, metadata: {} });
  let c = q.one('SELECT * FROM charges WHERE id = ?', charge.id);
  assert.equal(c.status, 'partial');
  assert.equal(c.qr_string, null);
  assert.equal(billing.unitBalance(unitId), 100000);
  billing.applyPaymentEvent({ type: 'codi.qr.payment_received', transactionId: 'TX-P2', amount: 1000, codiQrId: qrId, metadata: {} });
  c = q.one('SELECT * FROM charges WHERE id = ?', charge.id);
  assert.equal(c.status, 'paid');
  assert.equal(billing.unitBalance(unitId), 0);
});

test('concilia una push por su transactionId aunque falte la metadata', async () => {
  const { charge } = setupCondo();
  const res = await billing.sendPush(charge.id);
  const r = billing.applyPaymentEvent({ type: 'codi.pn.payment_received', transactionId: res.transactionId, amount: 1500, metadata: {} });
  assert.equal(r.ctx.id, charge.id);
});

test('un pago desconocido se guarda como "sin identificar"', () => {
  const r = billing.applyPaymentEvent({ type: 'codi.qr.payment_received', transactionId: 'TX-X', amount: 99, codiQrId: 'nope', metadata: {} });
  assert.equal(r.ctx, null);
  assert.equal(q.one('SELECT charge_id FROM payments WHERE transaction_id = ?', 'TX-X').charge_id, null);
});
