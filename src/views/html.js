// Plantillas HTML con escape automático: html`...${valor}...`. Usa raw() para HTML confiable.
class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Raw(String(s));

const esc = (v) => String(v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function render(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += render(v) + strings[i + 1]; });
  return new Raw(out);
}

const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const money = (cents) => mxn.format((cents || 0) / 100);

const dtf = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'short' });
const df = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'long' });
export const dateTime = (unix) => (unix ? dtf.format(new Date(unix * 1000)) : '—');
export const dateLong = (iso) => df.format(new Date(`${iso}T12:00:00-06:00`));

export const STATUS = {
  paid: { label: 'Pagado', cls: 'ok' },
  partial: { label: 'Parcial', cls: 'warn' },
  pending: { label: 'Pendiente', cls: 'due' },
};

export const BANK_STATUS = {
  ACTIVE: { label: 'Activa', cls: 'ok' },
  PENDING: { label: 'En registro con Banxico', cls: 'warn' },
  PROCESSING: { label: 'En registro con Banxico', cls: 'warn' },
  ERROR: { label: 'Error de registro', cls: 'due' },
};

export const METHOD = {
  CODI_PN: 'CoDi · notificación push',
  CODI_QR: 'CoDi · QR',
  LINK_CODI: 'Link de pago · CoDi',
  LINK_CARD: 'Link de pago · tarjeta',
  SAMPLE: 'Ejemplo',
};
export const methodLabel = (m) => METHOD[m] || m;

export const REMINDER = { before: 'Antes de vencer', due: 'Día de vencimiento', after: 'Cuota vencida' };
