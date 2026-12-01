// Cliente mínimo de la API de pey (https://docs.pey.mx). Versión de la spec: 2026-10-20.
import crypto from 'node:crypto';
import { config } from './config.js';

export class PeyError extends Error {
  constructor(status, body) {
    const e = body?.error || {};
    super(e.message || `pey respondió ${status}`);
    this.status = status;
    this.type = e.type || 'UNKNOWN';
    this.requestId = e.requestId;
  }
}

const ulid = () => crypto.randomBytes(13).toString('hex').toUpperCase().slice(0, 26);

async function call(method, path, body) {
  if (config.peyMock) return mock(method, path, body);
  const res = await fetch(config.peyBaseUrl + path, {
    method,
    headers: {
      Authorization: `Bearer ${config.peyApiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { error: { message: text } }; }
  if (!res.ok) throw new PeyError(res.status, json);
  return json;
}

const pesos = (cents) => Math.round(cents) / 100;
const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** POST /codi/qr — QR CoDi. amountCents=0 deja que el pagador escriba el monto. */
export function createQr({ amountCents, concept, numRef, expiration = 0, bankAccountId, metadata }) {
  return call('POST', '/codi/qr', clean({
    amount: pesos(amountCents),
    concept: concept?.slice(0, 40),
    expiration,
    numRef,
    bankAccountId,
    metadata,
  }));
}

/** POST /codi/pn — notificación push CoDi al celular del residente. */
export async function createPush({ amountCents, phone, concept, numRef, expiration, bankAccountId, metadata }) {
  const body = clean({
    amount: pesos(amountCents),
    phoneNumber: phone,
    concept: concept?.slice(0, 40),
    expiration,
    numRef,
    bankAccountId,
    metadata,
  });
  try {
    return await call('POST', '/codi/pn', body);
  } catch (e) {
    // La spec no publica un máximo de expiración; si la rechazan, reintenta con el mínimo.
    if (e instanceof PeyError && e.status === 400 && e.type === 'INVALID_PARAMETER' && body.expiration > 360
        && /expir/i.test(e.message)) {
      return call('POST', '/codi/pn', { ...body, expiration: 360 });
    }
    throw e;
  }
}

/** POST /bank-account — registra la CLABE del condominio para recibir los cobros directo. */
export function registerBankAccount({ alias, name, clabe, entity, taxId }) {
  return call('POST', '/bank-account', clean({ alias, name, clabe, entity, taxId }));
}

/** POST /payment-link/create — página de pago de pey (CoDi y, si la cuenta lo tiene, tarjeta). */
export function createPaymentLink({ amountCents, successUrl, backUrl, clientReferenceId, metadata }) {
  return call('POST', '/payment-link/create', clean({
    amount: pesos(amountCents),
    successUrl,
    backUrl,
    hasTip: false,
    isMultiplePayments: false,
    clientReferenceId,
    metadata,
  }));
}

/** POST /payment-link/update — solo cambia el monto y solo si el link sigue PENDING (si no, 409). */
export const updatePaymentLink = (paymentLinkId, amountCents) =>
  call('POST', '/payment-link/update', { paymentLinkId, amount: pesos(amountCents) });

export const getPaymentLink = (id) => call('GET', `/payment-link/${encodeURIComponent(id)}`);

export const getBankAccount = (id) => call('GET', `/bank-account/${encodeURIComponent(id)}`);
export const getTransaction = (id) => call('GET', `/transaction/${encodeURIComponent(id)}`);
export const mockLinkInfo = (id) => mockLinks.get(id);
export function markMockLinkPaid(id) { const l = mockLinks.get(id); if (l) l.status = 'PAID'; }
export const getQrTransactions = (idc) => call('GET', `/transaction/codi/qr/${encodeURIComponent(idc)}`);

// Modo simulado (PEY_MOCK=true): respuestas con la misma forma que la API real.
const mockBank = new Map();
const mockLinks = new Map();
function mock(method, path, body) {
  if (method === 'POST' && path === '/codi/qr') {
    const id = crypto.randomBytes(5).toString('hex');
    return { id, qrString: `MOCK-CODI|${id}|${body.amount}|${body.concept || ''}`, qrImage: null };
  }
  if (method === 'POST' && path === '/codi/pn') {
    if (!/^[0-9]{10}$/.test(body.phoneNumber || '')) {
      throw new PeyError(400, { error: { type: 'INVALID_PARAMETER', message: 'phoneNumber must be a 10-digit string' } });
    }
    return { transactionId: ulid(), codiId: String(Date.now()).padEnd(20, '0').slice(0, 20) };
  }
  if (method === 'POST' && path === '/bank-account') {
    const id = ulid();
    mockBank.set(id, { id, ...body, codiStatus: 'ACTIVE' });
    return { id, codiStatus: 'PENDING' };
  }
  if (method === 'POST' && path === '/payment-link/create') {
    const id = ulid();
    // La página de pago simulada vive en el propio servidor (/dev/link/:id).
    const link = { id, ...body, status: 'PENDING', url: `${config.baseUrl}/dev/link/${id}` };
    mockLinks.set(id, link);
    return { id, url: link.url };
  }
  if (method === 'POST' && path === '/payment-link/update') {
    const link = mockLinks.get(body.paymentLinkId);
    if (!link) throw new PeyError(404, { error: { message: 'Payment link not found' } });
    if (link.status !== 'PENDING') throw new PeyError(409, { error: { type: 'PAYMENT_LINK_NOT_PENDING', message: 'Payment link is not pending' } });
    link.amount = body.amount;
    return { id: link.id, url: link.url };
  }
  if (method === 'GET' && path.startsWith('/payment-link/')) {
    const link = mockLinks.get(path.split('/').pop());
    if (!link) throw new PeyError(404, { error: { message: 'Payment link not found' } });
    return { ...link, transactions: [] };
  }
  if (method === 'GET' && path.startsWith('/bank-account/')) {
    return mockBank.get(path.split('/').pop()) || { id: path.split('/').pop(), codiStatus: 'ACTIVE' };
  }
  throw new PeyError(404, { error: { message: `mock: ${method} ${path} no implementado` } });
}
