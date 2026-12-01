import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import QRCode from 'qrcode';
import { config, isProd } from './config.js';
import { q, newToken } from './db.js';
import * as billing from './billing.js';
import { verify } from './webhooks.js';
import { reconcileCharge, startReconciler } from './reconcile.js';
import { startReminders, reminderOutlook } from './reminders.js';
import * as pey from './pey.js';
import { seedDemo, ensureDemoPool, demoCondo, setDemo, clearDemo } from './demo.js';
import * as views from './views/pages.js';

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

const send = (res, page, status = 200) => res.status(status).type('html').send(String(page));
const wantsJson = (req) => req.is('application/json') || (req.get('accept') || '').includes('application/json');
const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const cents = (v) => Math.round(Number(String(v ?? '').replace(/[^0-9.]/g, '')) * 100);
const normPhone = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  return d.length === 12 && d.startsWith('52') ? d.slice(2) : d.length === 10 ? d : '';
};

// Webhook de pey (cuerpo crudo para verificar la firma)
app.post('/webhooks/pey', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  const rawBody = req.body?.toString('utf8') || '';
  let id = req.get('webhook-id') || `nosig-${crypto.randomUUID()}`;
  if (config.peyWebhookSecret) {
    try { ({ id } = verify(config.peyWebhookSecret, req.headers, rawBody)); } catch (e) {
      console.warn('[webhook] rechazado:', e.message);
      return res.status(401).json({ ok: false, error: e.message });
    }
  } else if (!config.peyMock) {
    console.error('[webhook] PEY_WEBHOOK_SECRET no está configurado; se rechaza el evento');
    return res.status(500).json({ ok: false, error: 'webhook secret not configured' });
  }

  if (q.one('SELECT id FROM webhook_events WHERE id = ?', id)) return res.json({ ok: true, duplicate: true });

  let evt;
  try { evt = JSON.parse(rawBody); } catch { return res.status(400).json({ ok: false, error: 'JSON inválido' }); }

  let result = 'ignored';
  try {
    if (evt.type === 'codi.qr.payment_received' || evt.type === 'codi.pn.payment_received') {
      const r = billing.applyPaymentEvent(evt);
      billing.emitPayment(r);
      result = r ? (r.ctx ? `applied charge ${r.ctx.id}` : 'unmatched') : 'duplicate';
    } else if (evt.type === 'payment_link.status_updated') {
      const rs = billing.applyPaymentLinkEvent(evt);
      rs.forEach(billing.emitPayment);
      result = `payment link ${evt.status}: ${rs.length} pagos nuevos`;
    } else if (/bank/i.test(evt.type || '') && (evt.codiStatus || evt.status)) {
      const n = billing.setBankStatusById(evt.id || evt.bankAccountId, evt.codiStatus || evt.status);
      result = `bank status updated (${n})`;
    }
  } catch (e) {
    console.error('[webhook] error procesando', e);
    return res.status(500).json({ ok: false }); // pey reintentará
  }
  q.run('INSERT OR IGNORE INTO webhook_events (id, type, body, result) VALUES (?, ?, ?, ?)', id, evt.type || '', rawBody, result);
  console.log(`[webhook] ${evt.type} → ${result}`);
  res.json({ ok: true });
});

app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '500kb' }));
app.use(express.static(path.resolve('public'), { maxAge: isProd ? '1h' : 0 }));

// Sesión de administración
const COOKIE = 'vecinpago_admin';
const adminSig = () => crypto.createHmac('sha256', config.sessionSecret).update(`admin:${config.adminPassword}`).digest('base64url');
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((p) => p[0]));
const isAdmin = (req) => {
  const v = cookies(req)[COOKIE];
  return v && v.length === adminSig().length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(adminSig()));
};
function requireAdmin(req, res, next) {
  if (isAdmin(req)) return next();
  if (wantsJson(req)) return res.status(401).json({ ok: false, error: 'Inicia sesión' });
  res.redirect('/login');
}

app.get('/login', (req, res) => send(res, views.login({})));
app.post('/login', (req, res) => {
  const a = Buffer.from(String(req.body.password || ''));
  const b = Buffer.from(config.adminPassword);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(res, views.login({ error: 'Contraseña incorrecta' }), 401);
  res.setHeader('Set-Cookie', `${COOKIE}=${adminSig()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 14}${isProd ? '; Secure' : ''}`);
  res.redirect('/admin');
});
app.get('/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0`);
  res.redirect('/');
});

// Carga de datos
const getCondo = (id) => q.one('SELECT * FROM condos WHERE id = ?', Number(id));

function nextPeriodKeyFor(condoId) {
  const cur = billing.currentPeriodKey();
  const latest = q.one('SELECT key FROM periods WHERE condo_id = ? ORDER BY key DESC LIMIT 1', condoId)?.key;
  if (!latest || latest < cur) return cur;
  return billing.nextPeriodKey(latest);
}

function loadDashboard(condo, periodId, { admin, demo, liveSrc }) {
  const periods = q.all('SELECT * FROM periods WHERE condo_id = ? ORDER BY key DESC', condo.id);
  const period = periods.find((p) => p.id === Number(periodId)) || periods[0] || null;
  const nextKey = nextPeriodKeyFor(condo.id);
  const base = { condo, periods, period, admin, demo, liveSrc, nextKeyName: billing.periodInfo(nextKey).name.toLowerCase(),
    unitsCount: q.one('SELECT count(*) AS n FROM units WHERE condo_id = ? AND active = 1', condo.id).n };
  if (!period) return { ...base, stats: {}, tiles: [], feed: [], unmatched: [], delinquents: [] };
  const tiles = q.all(`SELECT u.id AS unit_id, u.label, u.resident_name, u.token, c.status, c.amount_cents, c.paid_cents, c.is_sample,
      (c.status != 'paid' AND c.is_sample = 0) AS payable
    FROM units u LEFT JOIN charges c ON c.unit_id = u.id AND c.period_id = ?
    WHERE u.condo_id = ? AND u.active = 1 ORDER BY u.sort, u.id`, period.id, condo.id);
  const feed = q.all(`SELECT p.*, u.label AS unit_label FROM payments p JOIN charges c ON c.id = p.charge_id
    LEFT JOIN units u ON u.id = p.unit_id WHERE c.period_id = ? ORDER BY p.date_paid DESC LIMIT 8`, period.id);
  const unmatched = admin ? q.all('SELECT * FROM payments WHERE charge_id IS NULL ORDER BY date_paid DESC LIMIT 5') : [];
  return { ...base, stats: billing.periodStats(period.id), tiles, feed, unmatched, delinquents: billing.delinquents(condo.id),
    reminders: admin ? reminderOutlook(condo) : null };
}

function renderDashboard(req, res, condo, opts) {
  const data = loadDashboard(condo, req.query.p, opts);
  if (req.get('X-Partial')) return data.period ? send(res, views.dashboardLive(data)) : res.status(204).end();
  send(res, views.dashboard(data));
}

// Páginas públicas
app.get('/', (req, res) => send(res, views.landing()));
app.get('/health', (req, res) => res.json({ ok: true, mock: config.peyMock }));

app.get('/demo', (req, res) => {
  const pool = ensureDemoPool();
  if (!pool) return send(res, views.noDemo(), 404);
  renderDashboard(req, res, pool.condo, { admin: false, demo: true, liveSrc: `/demo${req.query.p ? `?p=${Number(req.query.p)}` : ''}` });
});
app.get('/demo/probar', (req, res) => {
  const pool = ensureDemoPool();
  if (!pool?.open.length) return res.redirect('/demo');
  const pick = pool.open[Math.floor(Math.random() * pool.open.length)];
  res.redirect(`/r/${pick.token}?demo=1`);
});

// Portal del residente
function unitByToken(token) {
  const unit = q.one('SELECT * FROM units WHERE token = ?', String(token));
  return unit ? { unit, condo: getCondo(unit.condo_id) } : null;
}

app.get('/r/:token', asyncH(async (req, res) => {
  const found = unitByToken(req.params.token);
  if (!found) return send(res, views.notFound(), 404);
  const { unit, condo } = found;
  const listCharges = () => q.all(`SELECT c.*, p.name AS period_name, p.due_date FROM charges c JOIN periods p ON p.id = c.period_id
    WHERE c.unit_id = ? ORDER BY p.key DESC`, unit.id);
  let charges = listCharges();
  // Al volver de la página de pago, se consulta a pey por si el webhook todavía no llega.
  const fromLink = req.query.link === '1';
  if (fromLink) {
    for (const c of charges.filter((x) => x.status !== 'paid' && !x.is_sample)) await reconcileCharge(c.id);
    charges = listCharges();
  }
  const stillDue = charges.some((x) => x.status !== 'paid' && !x.is_sample);
  const qrs = {};
  for (const c of charges.filter((x) => x.status !== 'paid' && !x.is_sample)) {
    try {
      const full = await billing.ensureQr(c.id);
      if (full?.qr_string) {
        qrs[c.id] = await QRCode.toString(full.qr_string, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
        q.run('UPDATE charges SET qr_seen_at = unixepoch() WHERE id = ?', c.id);
      }
    } catch (e) { console.error('[qr]', e.message); }
  }
  charges = listCharges();
  const payments = q.all(`SELECT p.*, pe.name AS period_name FROM payments p LEFT JOIN charges c ON c.id = p.charge_id
    LEFT JOIN periods pe ON pe.id = c.period_id WHERE p.unit_id = ? ORDER BY p.date_paid DESC LIMIT 24`, unit.id);
  send(res, views.portal({
    unit, condo, charges, payments, qrs,
    balance: billing.unitBalance(unit.id),
    demo: Boolean(condo.is_demo),
    justPaid: req.query.pagado === '1' || (fromLink && !stillDue),
    confirming: fromLink && stillDue,
  }));
}));

// Límite simple por IP para la push del demo (cuida el rate limit de la API).
const demoHits = new Map();
function demoAllowed(ip) {
  const now = Date.now();
  const hits = (demoHits.get(ip) || []).filter((t) => now - t < 3600_000);
  if (hits.length >= config.demoPushPerHour) return false;
  hits.push(now); demoHits.set(ip, hits);
  return true;
}

app.post('/r/:token/push/:chargeId', asyncH(async (req, res) => {
  const found = unitByToken(req.params.token);
  const charge = found && q.one('SELECT * FROM charges WHERE id = ? AND unit_id = ?', Number(req.params.chargeId), found.unit.id);
  if (!charge || charge.is_sample) return res.status(404).json({ ok: false, error: 'Cargo no encontrado' });
  const phone = normPhone(req.body.phone);
  if (!phone) return res.status(400).json({ ok: false, error: 'Escribe un celular de 10 dígitos' });
  if (found.condo.is_demo && !demoAllowed(req.ip)) {
    return res.status(429).json({ ok: false, error: 'Demasiados intentos. Escanea el QR o intenta en un rato.' });
  }
  // En condominios reales solo se permite el celular registrado de la unidad (o registrarlo si no hay).
  if (!found.condo.is_demo) {
    if (found.unit.phone && found.unit.phone !== phone) {
      return res.status(400).json({ ok: false, error: 'Ese no es el celular registrado de la unidad. Pide a la administración que lo actualice.' });
    }
  }
  await billing.sendPush(charge.id, { phone });
  res.json({ ok: true, message: 'Listo: revisa la app de tu banco y acepta el cobro CoDi.' });
}));

app.post('/r/:token/link/:chargeId', asyncH(async (req, res) => {
  const found = unitByToken(req.params.token);
  const charge = found && q.one('SELECT * FROM charges WHERE id = ? AND unit_id = ?', Number(req.params.chargeId), found.unit.id);
  if (!charge || charge.is_sample) return res.status(404).json({ ok: false, error: 'Cargo no encontrado' });
  const url = await billing.ensurePaymentLink(charge.id);
  res.json({ ok: true, url });
}));

app.post('/r/:token/verificar/:chargeId', asyncH(async (req, res) => {
  const found = unitByToken(req.params.token);
  const charge = found && q.one('SELECT * FROM charges WHERE id = ? AND unit_id = ?', Number(req.params.chargeId), found.unit.id);
  if (!charge) return res.status(404).json({ ok: false, error: 'Cargo no encontrado' });
  const added = await reconcileCharge(charge.id);
  res.json({ ok: true, message: added ? 'Pago encontrado' : 'Aún no vemos el pago. Puede tardar unos segundos.', reload: Boolean(added) });
}));

app.get('/r/:token/recibo/:paymentId', (req, res) => {
  const found = unitByToken(req.params.token);
  const payment = found && q.one(`SELECT p.*, pe.name AS period_name FROM payments p LEFT JOIN charges c ON c.id = p.charge_id
    LEFT JOIN periods pe ON pe.id = c.period_id WHERE p.id = ? AND p.unit_id = ?`, Number(req.params.paymentId), found.unit.id);
  if (!payment) return send(res, views.notFound(), 404);
  send(res, views.receipt({ ...found, payment }));
});

// Eventos en vivo (SSE)
function sse(req, res, filter) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\n');
  const onChange = (e) => { if (filter(e)) res.write(`event: change\ndata: ${JSON.stringify(e)}\n\n`); };
  billing.bus.on('change', onChange);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => { clearInterval(ping); billing.bus.off('change', onChange); });
}

app.get('/events/condo/:id', (req, res) => {
  const condo = getCondo(req.params.id);
  if (!condo || (!condo.is_demo && !isAdmin(req))) return res.status(403).end();
  sse(req, res, (e) => e.condoId === condo.id);
});
app.get('/events/unit/:token', (req, res) => {
  const found = unitByToken(req.params.token);
  if (!found) return res.status(404).end();
  sse(req, res, (e) => e.kind === 'payment' && e.unitId === found.unit.id);
});

// Administración
app.get('/admin', requireAdmin, (req, res) => {
  const condos = q.all('SELECT * FROM condos ORDER BY is_demo DESC, sample, name').map((c) => {
    const latest = q.one('SELECT id FROM periods WHERE condo_id = ? ORDER BY key DESC LIMIT 1', c.id);
    return { ...c, units: q.one('SELECT count(*) AS n FROM units WHERE condo_id = ? AND active = 1', c.id).n, pct: latest ? billing.periodStats(latest.id).pct : 0 };
  });
  send(res, views.condoList({ condos, flash: req.query.ok }));
});

app.post('/admin/condos/ejemplo', requireAdmin, (req, res) => {
  const condo = seedDemo();
  res.redirect(`/admin?ok=${encodeURIComponent(`Se creó "${condo.name}" con datos de ejemplo${condo.is_demo ? ' y quedó como demo' : ''}`)}`);
});

app.post('/admin/condos', requireAdmin, (req, res) => {
  const r = q.run('INSERT INTO condos (name, address, kind, default_fee_cents, due_day) VALUES (?, ?, ?, ?, ?)',
    String(req.body.name || '').trim() || 'Mi condominio', String(req.body.address || '').trim(),
    ['condominio', 'privada', 'edificio'].includes(req.body.kind) ? req.body.kind : 'condominio',
    cents(req.body.fee) || 0, Math.min(28, Math.max(1, Number(req.body.due_day) || 10)));
  res.redirect(`/admin/c/${r.lastInsertRowid}/unidades`);
});

app.param('cid', (req, res, next, id) => {
  req.condo = getCondo(id);
  if (!req.condo) return send(res, views.notFound(), 404);
  next();
});

app.get('/admin/c/:cid', requireAdmin, (req, res) => {
  renderDashboard(req, res, req.condo, { admin: true, demo: false, liveSrc: `/admin/c/${req.condo.id}${req.query.p ? `?p=${Number(req.query.p)}` : ''}` });
});

app.post('/admin/c/:cid/periodo', requireAdmin, (req, res) => {
  const { period } = billing.generatePeriod(req.condo.id, nextPeriodKeyFor(req.condo.id));
  res.redirect(`/admin/c/${req.condo.id}?p=${period.id}`);
});

app.post('/admin/c/:cid/p/:pid/push', requireAdmin, asyncH(async (req, res) => {
  const period = q.one('SELECT * FROM periods WHERE id = ? AND condo_id = ?', Number(req.params.pid), req.condo.id);
  if (!period) return res.status(404).json({ ok: false, error: 'Periodo no encontrado' });
  const r = await billing.sendPushToPending(period.id);
  const msg = `Cobro enviado a ${r.sent} unidades${r.failed.length ? ` · ${r.failed.length} con error (${r.failed[0].error})` : ''}`;
  res.json({ ok: true, message: msg });
}));

app.post('/admin/charges/:id/push', requireAdmin, asyncH(async (req, res) => {
  await billing.sendPush(Number(req.params.id));
  res.json({ ok: true, message: 'Cobro push enviado', reload: true });
}));

app.get('/admin/c/:cid/unidades', requireAdmin, (req, res) => {
  const units = q.all('SELECT * FROM units WHERE condo_id = ? AND active = 1 ORDER BY sort, id', req.condo.id)
    .map((u) => ({ ...u, balance: billing.unitBalance(u.id) }));
  send(res, views.unitsPage({ condo: req.condo, units, flash: req.query.ok }));
});

function upsertUnit(condoId, { label, resident_name, phone, fee }) {
  label = String(label || '').trim();
  if (!label) return false;
  const existing = q.one('SELECT id FROM units WHERE condo_id = ? AND label = ?', condoId, label);
  const feeCents = fee !== undefined && String(fee).trim() !== '' ? cents(fee) : null;
  if (existing) {
    q.run('UPDATE units SET resident_name = ?, phone = ?, fee_cents = ?, active = 1 WHERE id = ?',
      String(resident_name || '').trim(), normPhone(phone), feeCents, existing.id);
  } else {
    const sort = q.one('SELECT coalesce(max(sort), 0) + 1 AS s FROM units WHERE condo_id = ?', condoId).s;
    q.run('INSERT INTO units (condo_id, label, resident_name, phone, fee_cents, token, sort) VALUES (?, ?, ?, ?, ?, ?, ?)',
      condoId, label, String(resident_name || '').trim(), normPhone(phone), feeCents, newToken(), sort);
  }
  return true;
}

app.post('/admin/c/:cid/unidades', requireAdmin, (req, res) => {
  upsertUnit(req.condo.id, req.body);
  res.redirect(`/admin/c/${req.condo.id}/unidades?ok=${encodeURIComponent('Unidad guardada')}`);
});

app.post('/admin/c/:cid/unidades/importar', requireAdmin, (req, res) => {
  let n = 0;
  for (const line of String(req.body.csv || '').split(/\r?\n/)) {
    const cols = line.split(/\t|;|,(?![^"]*")/).map((s) => s.trim().replace(/^"|"$/g, ''));
    if (!cols[0] || /^unidad$/i.test(cols[0])) continue;
    if (upsertUnit(req.condo.id, { label: cols[0], resident_name: cols[1], phone: cols[2], fee: cols[3] })) n++;
  }
  res.redirect(`/admin/c/${req.condo.id}/unidades?ok=${encodeURIComponent(`${n} unidades importadas`)}`);
});

app.get('/admin/c/:cid/u/:uid', requireAdmin, (req, res) => {
  const unit = q.one('SELECT * FROM units WHERE id = ? AND condo_id = ?', Number(req.params.uid), req.condo.id);
  if (!unit) return send(res, views.notFound(), 404);
  const charges = q.all(`SELECT c.*, p.name AS period_name FROM charges c JOIN periods p ON p.id = c.period_id
    WHERE c.unit_id = ? ORDER BY p.key DESC`, unit.id);
  const payments = q.all('SELECT * FROM payments WHERE unit_id = ? ORDER BY date_paid DESC', unit.id);
  const reminders = q.all(`SELECT l.*, p.name AS period_name FROM reminder_log l JOIN charges c ON c.id = l.charge_id
    JOIN periods p ON p.id = c.period_id WHERE c.unit_id = ? ORDER BY l.id DESC LIMIT 20`, unit.id);
  send(res, views.unitDetail({ condo: req.condo, unit, charges, payments, reminders, balance: billing.unitBalance(unit.id) }));
});

// Demo público y eliminación
// Vuelve a la página desde donde se hizo la acción (solo rutas de /admin) con un mensaje.
const backWith = (req, msg) => {
  const to = String(req.body.back || '').startsWith('/admin') ? String(req.body.back) : '/admin';
  return `${to.split('?')[0]}?ok=${encodeURIComponent(msg)}`;
};

app.post('/admin/c/:cid/demo', requireAdmin, (req, res) => {
  setDemo(req.condo.id);
  res.redirect(backWith(req, `"${req.condo.name}" es ahora el demo público`));
});

app.post('/admin/c/:cid/quitar-demo', requireAdmin, (req, res) => {
  if (req.condo.is_demo) clearDemo();
  res.redirect(backWith(req, 'Ya no hay demo público'));
});

app.post('/admin/c/:cid/eliminar', requireAdmin, (req, res) => {
  if (String(req.body.confirm || '').trim() !== req.condo.name) {
    return res.redirect(`/admin/c/${req.condo.id}/ajustes?err=${encodeURIComponent('Para eliminarlo escribe el nombre exacto del condominio')}`);
  }
  // Unidades, periodos, cargos y pagos se borran en cascada.
  q.run('DELETE FROM condos WHERE id = ?', req.condo.id);
  res.redirect(`/admin?ok=${encodeURIComponent(`Se eliminó "${req.condo.name}"`)}`);
});

app.post('/admin/c/:cid/recordatorios', requireAdmin, (req, res) => {
  const days = (v) => Math.min(15, Math.max(0, Math.floor(Number(v) || 0)));
  q.run('UPDATE condos SET reminders_on = ?, remind_before_days = ?, remind_on_due = ?, remind_after_days = ? WHERE id = ?',
    req.body.reminders_on ? 1 : 0, days(req.body.remind_before_days), req.body.remind_on_due ? 1 : 0, days(req.body.remind_after_days), req.condo.id);
  res.redirect(`/admin/c/${req.condo.id}/ajustes?ok=${encodeURIComponent('Recordatorios guardados')}#recordatorios`);
});

app.get('/admin/c/:cid/ajustes', requireAdmin, asyncH(async (req, res) => {
  const condo = await billing.refreshBank(req.condo.id);
  const counts = {
    units: q.one('SELECT count(*) AS n FROM units WHERE condo_id = ?', condo.id).n,
    charges: q.one('SELECT count(*) AS n FROM charges c JOIN units u ON u.id = c.unit_id WHERE u.condo_id = ?', condo.id).n,
    payments: q.one("SELECT count(*) AS n FROM payments WHERE condo_id = ? AND method != 'SAMPLE'", condo.id).n,
  };
  send(res, views.settingsPage({ condo, counts, flash: req.query.ok, error: req.query.err, testClabe: billing.TEST_CLABE }));
}));

app.post('/admin/c/:cid/ajustes', requireAdmin, (req, res) => {
  q.run('UPDATE condos SET name = ?, kind = ?, default_fee_cents = ?, due_day = ?, address = ? WHERE id = ?',
    String(req.body.name || req.condo.name).trim(),
    ['condominio', 'privada', 'edificio'].includes(req.body.kind) ? req.body.kind : req.condo.kind,
    cents(req.body.fee), Math.min(28, Math.max(1, Number(req.body.due_day) || 10)), String(req.body.address || '').trim(), req.condo.id);
  res.redirect(`/admin/c/${req.condo.id}/ajustes?ok=Guardado`);
});

const bankRedirect = (res, condo, fn) => fn()
  .then(() => res.redirect(`/admin/c/${condo.id}/ajustes?ok=${encodeURIComponent('Cuenta registrada en pey')}`))
  .catch((e) => res.redirect(`/admin/c/${condo.id}/ajustes?err=${encodeURIComponent(e.message)}`));

app.post('/admin/c/:cid/banco/prueba', requireAdmin, (req, res) => bankRedirect(res, req.condo, () => billing.useTestClabe(req.condo.id)));
app.post('/admin/c/:cid/banco', requireAdmin, (req, res) => bankRedirect(res, req.condo, () => {
  const clabe = String(req.body.clabe || '').replace(/\D/g, '');
  if (clabe.length !== 18) return Promise.reject(new Error('La CLABE debe tener 18 dígitos'));
  return billing.registerCondoBank(req.condo.id, {
    alias: String(req.body.alias || '').trim(), name: String(req.body.name || '').trim(), clabe,
    entity: req.body.entity === 'PERSON' ? 'PERSON' : 'BUSINESS', taxId: String(req.body.taxId || '').trim() || undefined,
  });
}));
app.post('/admin/c/:cid/banco/refrescar', requireAdmin, asyncH(async (req, res) => {
  await billing.refreshBank(req.condo.id);
  res.redirect(`/admin/c/${req.condo.id}/ajustes`);
}));

// Simulador (solo con PEY_MOCK)
app.post('/dev/simulate/:chargeId', (req, res) => {
  if (!config.peyMock) return res.status(404).json({ ok: false, error: 'Solo disponible en modo simulado' });
  const c = billing.chargeContext(Number(req.params.chargeId));
  if (!c || c.status === 'paid') return res.status(400).json({ ok: false, error: 'Cargo no válido' });
  const r = billing.applyPaymentEvent({
    type: c.last_push_tx ? 'codi.pn.payment_received' : 'codi.qr.payment_received',
    transactionId: crypto.randomBytes(13).toString('hex').toUpperCase(),
    amount: (c.amount_cents - c.paid_cents) / 100,
    codiQrId: c.qr_id, concept: c.concept, numRef: c.num_ref, datePaid: Math.floor(Date.now() / 1000),
    metadata: { trackingKey: `SIM${Date.now()}`, externalMetadata: { app: 'vecinpago', chargeId: String(c.id) } },
  });
  billing.emitPayment(r);
  res.json({ ok: true, message: 'Pago simulado' });
});

app.get('/dev/link/:id', (req, res) => {
  const link = config.peyMock && pey.mockLinkInfo(req.params.id);
  if (!link) return send(res, views.notFound(), 404);
  send(res, views.mockLinkPage(link));
});

app.post('/dev/link/:id/pagar', (req, res) => {
  const link = config.peyMock && pey.mockLinkInfo(req.params.id);
  if (!link) return res.status(404).end();
  pey.markMockLinkPaid(link.id);
  const method = req.body.method === 'CARD' ? 'CARD' : 'CODI';
  const rs = billing.applyPaymentLinkEvent({
    type: 'payment_link.status_updated', status: 'PAID', paymentLinkId: link.id, clientReferenceId: link.clientReferenceId,
    remainingAmount: 0,
    transactions: [{
      transactionId: crypto.randomBytes(13).toString('hex').toUpperCase(), paymentMethod: method, amount: link.amount,
      amountBreakdown: { base: link.amount, tip: 0, fee: 0 }, datePaid: Math.floor(Date.now() / 1000),
      metadata: { trackingKey: method === 'CODI' ? `SIM${Date.now()}` : undefined, externalMetadata: link.metadata },
    }],
  });
  rs.forEach(billing.emitPayment);
  res.redirect(link.successUrl);
});

// Errores
app.use((req, res) => send(res, views.notFound(), 404));
app.use((err, req, res, _next) => {
  console.error('[error]', err);
  const msg = err.type ? `pey: ${err.message} (${err.type})` : err.message || 'Error inesperado';
  if (wantsJson(req) || req.path.startsWith('/r/') && req.method === 'POST') {
    return res.status(err.status && err.status < 600 ? err.status : 500).json({ ok: false, error: msg });
  }
  res.status(500).type('text').send(msg);
});

// Arranque: en una base nueva se crea el condominio de ejemplo como demo.
if (!q.one('SELECT count(*) AS n FROM condos').n) seedDemo();
startReconciler();
startReminders();
app.listen(config.port, () => {
  console.log(`VecinPago en ${config.baseUrl} · ${config.peyMock ? 'modo SIMULADO' : 'API de pey en producción'}`);
  if (config.adminPassword === 'admin') console.warn('Aviso: ADMIN_PASSWORD no configurado: la contraseña es "admin"');
  const d = demoCondo();
  if (d) console.log(`Demo: ${config.baseUrl}/demo`);
});

export default app;
