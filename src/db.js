import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

fs.mkdirSync(path.dirname(path.resolve(config.dbPath)), { recursive: true });

export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS condos (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT DEFAULT '',
  kind TEXT DEFAULT 'condominio',          -- condominio | privada | edificio
  default_fee_cents INTEGER NOT NULL DEFAULT 0,
  due_day INTEGER NOT NULL DEFAULT 10,     -- día del mes en que vence la cuota
  bank_account_id TEXT,                    -- ULID de pey (POST /bank-account)
  bank_status TEXT,                        -- PENDING | PROCESSING | ACTIVE | ERROR
  bank_alias TEXT,
  bank_clabe_last4 TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,      -- el que se muestra en /demo (solo uno a la vez)
  sample INTEGER NOT NULL DEFAULT 0,       -- condominio de ejemplo con datos ficticios
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY,
  condo_id INTEGER NOT NULL REFERENCES condos(id) ON DELETE CASCADE,
  label TEXT NOT NULL,                     -- "Torre A · 302", "Casa 14"
  resident_name TEXT DEFAULT '',
  phone TEXT DEFAULT '',                   -- 10 dígitos, celular ligado a CoDi
  fee_cents INTEGER,                       -- NULL = usa la cuota del condominio
  token TEXT NOT NULL UNIQUE,              -- link privado del residente
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (condo_id, label)
);

CREATE TABLE IF NOT EXISTS periods (
  id INTEGER PRIMARY KEY,
  condo_id INTEGER NOT NULL REFERENCES condos(id) ON DELETE CASCADE,
  key TEXT NOT NULL,                       -- "2026-12"
  name TEXT NOT NULL,                      -- "Diciembre 2026"
  due_date TEXT NOT NULL,                  -- ISO yyyy-mm-dd
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (condo_id, key)
);

CREATE TABLE IF NOT EXISTS charges (
  id INTEGER PRIMARY KEY,
  unit_id INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  period_id INTEGER NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL,
  paid_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | partial | paid
  concept TEXT NOT NULL,
  num_ref TEXT NOT NULL,
  qr_id TEXT,                              -- IDC de Banxico
  qr_string TEXT,
  last_push_at INTEGER,
  last_push_tx TEXT,
  push_count INTEGER NOT NULL DEFAULT 0,
  is_sample INTEGER NOT NULL DEFAULT 0,    -- datos de ejemplo del demo (no hubo cobro real)
  qr_seen_at INTEGER,                      -- última vez que el residente vio el QR (para conciliar)
  paid_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (unit_id, period_id)
);
CREATE INDEX IF NOT EXISTS charges_qr ON charges(qr_id);
CREATE INDEX IF NOT EXISTS charges_push ON charges(last_push_tx);

CREATE TABLE IF NOT EXISTS push_requests (
  transaction_id TEXT PRIMARY KEY,         -- transactionId devuelto por POST /codi/pn
  charge_id INTEGER NOT NULL REFERENCES charges(id) ON DELETE CASCADE,
  codi_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS charge_qrs (
  qr_id TEXT PRIMARY KEY,                  -- IDC de Banxico de cada QR emitido para el cargo
  charge_id INTEGER NOT NULL REFERENCES charges(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  transaction_id TEXT NOT NULL UNIQUE,     -- idempotencia: un pago = una transacción de pey
  condo_id INTEGER REFERENCES condos(id) ON DELETE CASCADE,
  unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  charge_id INTEGER REFERENCES charges(id) ON DELETE SET NULL,
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL,                    -- CODI_QR | CODI_PN | SAMPLE
  tracking_key TEXT,                       -- clave de rastreo SPEI
  num_ref TEXT,
  concept TEXT,
  date_paid INTEGER NOT NULL,
  raw TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,                     -- header webhook-id (Standard Webhooks)
  type TEXT,
  body TEXT,
  result TEXT,
  received_at INTEGER NOT NULL DEFAULT (unixepoch())
);
`);

// Migraciones para bases creadas con versiones anteriores.
const condoCols = db.prepare('PRAGMA table_info(condos)').all().map((c) => c.name);
if (!condoCols.includes('sample')) {
  db.exec('ALTER TABLE condos ADD COLUMN sample INTEGER NOT NULL DEFAULT 0');
  // Hasta ahora el único demo era el condominio de ejemplo.
  db.exec('UPDATE condos SET sample = 1 WHERE is_demo = 1');
}

export const newToken = () => crypto.randomBytes(12).toString('base64url');

/** Ejecuta fn dentro de una transacción. */
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const q = {
  one: (sql, ...args) => db.prepare(sql).get(...args),
  all: (sql, ...args) => db.prepare(sql).all(...args),
  run: (sql, ...args) => db.prepare(sql).run(...args),
};
