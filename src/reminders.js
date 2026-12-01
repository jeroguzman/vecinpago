// Recordatorios automáticos: vuelve a mandar la push CoDi a las unidades que no han pagado.
import { q } from './db.js';
import { sendPush, mxNow } from './billing.js';

export const MAX_PER_CHARGE = 6;        // tope de recordatorios automáticos por cuota
export const AFTER_LIMIT_DAYS = 30;     // después de un mes vencido ya no se insiste
export const SEND_FROM_HOUR = 9;        // ventana de envío, hora del centro
export const SEND_TO_HOUR = 20;

const dayNumber = (iso) => Math.round(Date.UTC(...iso.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0))) / 86400000);
const isoFromNumber = (n) => new Date(n * 86400000).toISOString().slice(0, 10);

/** Qué recordatorio toca en `day` para una cuota que vence en `dueDate` (o null). */
export function reminderKind(dueDate, day, cfg) {
  const diff = dayNumber(dueDate) - dayNumber(day); // días que faltan para vencer
  if (cfg.remind_before_days > 0 && diff === cfg.remind_before_days) return 'before';
  if (cfg.remind_on_due && diff === 0) return 'due';
  const late = -diff;
  if (cfg.remind_after_days > 0 && late > 0 && late <= AFTER_LIMIT_DAYS && late % cfg.remind_after_days === 0) return 'after';
  return null;
}

/** Siguiente día (desde `fromDay`, inclusive) en que tocaría un recordatorio. */
export function nextReminderDay(dueDate, fromDay, cfg) {
  const start = dayNumber(fromDay);
  for (let i = 0; i <= 45; i++) {
    const d = isoFromNumber(start + i);
    if (reminderKind(dueDate, d, cfg)) return d;
  }
  return null;
}

const PENDING_SQL = `
  SELECT c.id, c.last_reminder_day, c.last_push_at, c.reminder_count, p.due_date, u.condo_id,
         k.remind_before_days, k.remind_on_due, k.remind_after_days
  FROM charges c
  JOIN units u ON u.id = c.unit_id
  JOIN periods p ON p.id = c.period_id
  JOIN condos k ON k.id = u.condo_id
  WHERE c.status != 'paid' AND c.is_sample = 0 AND k.sample = 0 AND k.reminders_on = 1
    AND u.active = 1 AND length(u.phone) = 10 AND c.reminder_count < ${MAX_PER_CHARGE}`;

/** Envía los recordatorios que tocan hoy. Devuelve cuántos se mandaron y cuáles fallaron. */
export async function runReminders(now = new Date()) {
  const { day, hour } = mxNow(now);
  const result = { day, sent: 0, failed: 0, skipped: false };
  if (hour < SEND_FROM_HOUR || hour >= SEND_TO_HOUR) return { ...result, skipped: true };

  for (const c of q.all(PENDING_SQL)) {
    if (c.last_reminder_day === day) continue;
    const kind = reminderKind(c.due_date, day, c);
    if (!kind) continue;
    // Si la administración ya le mandó el cobro hace menos de 12 horas, no se repite.
    if (c.last_push_at && Math.floor(now.getTime() / 1000) - c.last_push_at < 12 * 3600) continue;

    let ok = 1, error = null;
    try {
      await sendPush(c.id);
      result.sent++;
    } catch (e) {
      ok = 0; error = e.message; result.failed++;
    }
    q.run('UPDATE charges SET last_reminder_day = ?, reminder_count = reminder_count + 1 WHERE id = ?', day, c.id);
    q.run('INSERT INTO reminder_log (charge_id, kind, day, ok, error) VALUES (?, ?, ?, ?, ?)', c.id, kind, day, ok, error);
    if (error && /CALL_LIMIT_REACHED|límite/i.test(error)) break; // se sigue en la siguiente vuelta
  }
  return result;
}

/** Resumen para el tablero: próximo día de envío y a cuántas unidades. */
export function reminderOutlook(condo, now = new Date()) {
  if (!condo.reminders_on || condo.sample) return null;
  const { day } = mxNow(now);
  const rows = q.all(`${PENDING_SQL} AND u.condo_id = ?`, condo.id);
  let next = null, count = 0;
  for (const r of rows) {
    const from = r.last_reminder_day === day ? isoFromNumber(dayNumber(day) + 1) : day;
    const d = nextReminderDay(r.due_date, from, r);
    if (!d) continue;
    if (!next || d < next) { next = d; count = 1; } else if (d === next) count++;
  }
  const recent = q.all(`SELECT l.*, u.label AS unit_label FROM reminder_log l JOIN charges c ON c.id = l.charge_id
    JOIN units u ON u.id = c.unit_id WHERE u.condo_id = ? ORDER BY l.id DESC LIMIT 5`, condo.id);
  return { next, count, recent };
}

export function startReminders() {
  const tick = () => runReminders().then((r) => {
    if (r.sent || r.failed) console.log(`[recordatorios] ${r.day}: ${r.sent} enviados, ${r.failed} con error`);
  }).catch((e) => console.error('[recordatorios]', e.message));
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 15 * 60_000).unref();
}
