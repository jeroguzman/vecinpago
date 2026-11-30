// Condominio demo para el jurado: historial de ejemplo + cargos reales de monto pequeño.
import { q, tx, newToken } from './db.js';
import { config } from './config.js';
import { periodInfo, currentPeriodKey, nextPeriodKey } from './billing.js';

const FEE = 185000; // $1,850.00 de cuota "realista" para el historial de ejemplo
const NAMES = ['Mariana Ríos', 'Luis Hernández', 'Sofía Castillo', 'Jorge Méndez', 'Valeria Núñez', 'Diego Salas',
  'Fernanda Ortiz', 'Ricardo Peña', 'Daniela Vega', 'Andrés Lara', 'Paola Guzmán', 'Emilio Rangel',
  'Lucía Cárdenas', 'Héctor Zamora', 'Regina Fuentes', 'Tomás Aguirre', 'Camila Robles', 'Pablo Ibarra',
  'Ximena Duarte', 'Sergio Beltrán', 'Natalia Herrera', 'Iván Montes', 'Renata Solís', 'Óscar Villa'];
// Unidades que deben meses anteriores (para mostrar la lista de morosos).
const DELINQUENT = new Set(['A-204', 'B-301']);
const LATE_ONE = new Set(['B-102']);
const PENDING_PER_ROUND = 8;

export const demoCondo = () => q.one('SELECT * FROM condos WHERE is_demo = 1 ORDER BY id LIMIT 1');

function samplePay(chargeId, unitId, condoId, amount, when, concept) {
  q.run('UPDATE charges SET paid_cents = amount_cents, status = ?, paid_at = ? WHERE id = ?', 'paid', when, chargeId);
  q.run(`INSERT OR IGNORE INTO payments (transaction_id, condo_id, unit_id, charge_id, amount_cents, method, concept, date_paid)
    VALUES (?, ?, ?, ?, ?, 'SAMPLE', ?, ?)`, `sample-${chargeId}`, condoId, unitId, chargeId, amount, concept, when);
}

function insertCharge(unit, period, info, amount, isSample) {
  const concept = `Mant ${info.short} ${unit.label}`.slice(0, 40);
  const r = q.run(`INSERT OR IGNORE INTO charges (unit_id, period_id, amount_cents, concept, num_ref, is_sample)
    VALUES (?, ?, ?, ?, '0', ?)`, unit.id, period.id, amount, concept, isSample ? 1 : 0);
  if (!r.changes) return null;
  const id = Number(r.lastInsertRowid);
  q.run('UPDATE charges SET num_ref = ? WHERE id = ?', String(id % 10_000_000), id);
  return { id, concept };
}

function createPeriod(condo, key) {
  const info = periodInfo(key, condo.due_day);
  q.run('INSERT OR IGNORE INTO periods (condo_id, key, name, due_date) VALUES (?, ?, ?, ?)', condo.id, key, info.name, info.due_date);
  return { period: q.one('SELECT * FROM periods WHERE condo_id = ? AND key = ?', condo.id, key), info };
}

function dueTs(info, dayOffset) {
  return Math.floor(new Date(`${info.due_date}T12:00:00-06:00`).getTime() / 1000) - dayOffset * 86400;
}

/** Periodo "en curso": la mayoría pagado (ejemplo) y PENDING_PER_ROUND cargos reales por el monto demo. */
function seedLivePeriod(condo, key) {
  const { period, info } = createPeriod(condo, key);
  const units = q.all('SELECT * FROM units WHERE condo_id = ? ORDER BY sort', condo.id);
  const candidates = units.filter((u) => !DELINQUENT.has(u.label));
  const shuffled = [...candidates].sort(() => Math.random() - 0.5);
  const live = new Set(shuffled.slice(0, PENDING_PER_ROUND).map((u) => u.id));
  const demoCents = Math.max(1, Math.round(config.demoAmount * 100));
  units.forEach((u, i) => {
    if (DELINQUENT.has(u.label)) { insertCharge(u, period, info, FEE, true); return; }
    if (live.has(u.id)) { insertCharge(u, period, info, demoCents, false); return; }
    const ch = insertCharge(u, period, info, FEE, true);
    if (ch) samplePay(ch.id, u.id, condo.id, FEE, Math.min(dueTs(info, 9 - (i % 9)), Math.floor(Date.now() / 1000) - 3600 * (i + 1)), ch.concept);
  });
  return period;
}

export function seedDemo({ force = false } = {}) {
  const existing = demoCondo();
  if (existing && !force) return existing;
  return tx(() => {
    if (existing) q.run('DELETE FROM condos WHERE id = ?', existing.id);
    const r = q.run(`INSERT INTO condos (name, address, kind, default_fee_cents, due_day, is_demo)
      VALUES ('Torres Jacarandas', 'Ejemplo ficticio · CDMX', 'edificio', ?, 10, 1)`, FEE);
    const condo = q.one('SELECT * FROM condos WHERE id = ?', Number(r.lastInsertRowid));
    let i = 0;
    for (const tower of ['A', 'B']) {
      for (const floor of [1, 2, 3]) {
        for (const n of [1, 2, 3, 4]) {
          // Sin celulares: en el demo cada quien escribe el suyo para recibir la push.
          q.run('INSERT INTO units (condo_id, label, resident_name, phone, token, sort) VALUES (?, ?, ?, ?, ?, ?)',
            condo.id, `${tower}-${floor}0${n}`, NAMES[i], '', newToken(), i);
          i++;
        }
      }
    }
    const cur = currentPeriodKey();
    const prev = (k) => { let [yy, mm] = k.split('-').map(Number); mm -= 1; if (!mm) { mm = 12; yy -= 1; } return `${yy}-${String(mm).padStart(2, '0')}`; };
    const k1 = prev(cur), k2 = prev(k1);
    const units = q.all('SELECT * FROM units WHERE condo_id = ? ORDER BY sort', condo.id);
    for (const key of [k2, k1]) {
      const { period, info } = createPeriod(condo, key);
      units.forEach((u, idx) => {
        const ch = insertCharge(u, period, info, FEE, true);
        const unpaid = DELINQUENT.has(u.label) || (key === k1 && LATE_ONE.has(u.label));
        if (ch && !unpaid) samplePay(ch.id, u.id, condo.id, FEE, dueTs(info, (idx % 12) - 2), ch.concept);
      });
    }
    seedLivePeriod(condo, cur);
    return condo;
  });
}

/** Cargos reales pendientes del demo; si se acabaron, abre el siguiente mes. */
export function ensureDemoPool() {
  const condo = demoCondo() || seedDemo();
  const latest = q.one('SELECT * FROM periods WHERE condo_id = ? ORDER BY key DESC LIMIT 1', condo.id);
  const current = currentPeriodKey();
  // Si cambió el mes, el demo abre el mes en curso para que no se vea vencido.
  const behind = latest.key < current;
  const open = behind ? [] : q.all(`SELECT c.id, u.token FROM charges c JOIN units u ON u.id = c.unit_id
    WHERE c.period_id = ? AND c.status != 'paid' AND c.is_sample = 0`, latest.id);
  if (open.length) return { condo, open };
  const period = tx(() => seedLivePeriod(condo, behind ? current : nextPeriodKey(latest.key)));
  return {
    condo,
    open: q.all(`SELECT c.id, u.token FROM charges c JOIN units u ON u.id = c.unit_id
      WHERE c.period_id = ? AND c.status != 'paid' AND c.is_sample = 0`, period.id),
  };
}
