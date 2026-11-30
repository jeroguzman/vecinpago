// Verificación de firmas Standard Webhooks (https://www.standardwebhooks.com/) usada por pey.
import crypto from 'node:crypto';

const TOLERANCE_SECONDS = 5 * 60;

function secretBytes(secret) {
  const s = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
  return Buffer.from(s, 'base64');
}

export function sign(secret, id, timestamp, rawBody) {
  const mac = crypto.createHmac('sha256', secretBytes(secret))
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest('base64');
  return `v1,${mac}`;
}

/**
 * Verifica headers webhook-id / webhook-timestamp / webhook-signature.
 * Lanza Error si la firma no es válida.
 */
export function verify(secret, headers, rawBody, now = Math.floor(Date.now() / 1000)) {
  const id = headers['webhook-id'];
  const ts = headers['webhook-timestamp'];
  const sigHeader = headers['webhook-signature'];
  if (!id || !ts || !sigHeader) throw new Error('Faltan headers de Standard Webhooks');
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now - t) > TOLERANCE_SECONDS) throw new Error('Timestamp fuera de tolerancia');

  const expected = Buffer.from(sign(secret, id, ts, rawBody).slice(3), 'base64');
  const ok = String(sigHeader).split(' ').some((part) => {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) return false;
    const got = Buffer.from(sig, 'base64');
    return got.length === expected.length && crypto.timingSafeEqual(got, expected);
  });
  if (!ok) throw new Error('Firma inválida');
  return { id, timestamp: t };
}
