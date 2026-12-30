/* Click Srushti — local database layer (Node built-in SQLite, zero dependencies).
   All timestamps are ISO strings in IST (Asia/Kolkata, UTC+5:30). */
'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const vm = require('vm');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.CS_DATA_DIR ? path.resolve(process.env.CS_DATA_DIR) : path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'clinic.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

/* ------------------------------------------------------------------ schema */
db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'doctor',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  opt_in INTEGER NOT NULL DEFAULT 1,
  stopped INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT UNIQUE NOT NULL,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  concern TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  request_type TEXT NOT NULL DEFAULT 'appointment',
  availability TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  source TEXT NOT NULL DEFAULT 'web',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appt_date ON appointments(date, time);
CREATE INDEX IF NOT EXISTS idx_appt_status ON appointments(status);
CREATE TABLE IF NOT EXISTS sittings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  appointment_id INTEGER REFERENCES appointments(id),
  sitting_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS slot_blocks (
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (date, time)
);
CREATE TABLE IF NOT EXISTS holidays (
  date TEXT PRIMARY KEY,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  appointment_id INTEGER,
  version TEXT NOT NULL,
  text TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  appointment_id INTEGER,
  role TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_msg_session ON messages(session_id, id);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER,
  kind TEXT NOT NULL,
  template_params TEXT NOT NULL DEFAULT '[]',
  recipient TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  wa_link TEXT NOT NULL DEFAULT '',
  wa_message_id TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL DEFAULT 'utility',
  body TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  edited INTEGER NOT NULL DEFAULT 0,
  meta_status TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_content (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS case_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  procedure TEXT NOT NULL DEFAULT '',
  patient_label TEXT NOT NULL DEFAULT 'Anonymous',
  notes TEXT NOT NULL DEFAULT '',
  consent_documented INTEGER NOT NULL DEFAULT 1,
  consent_ref TEXT NOT NULL DEFAULT '',
  consent_date TEXT NOT NULL DEFAULT '',
  consent_scope TEXT NOT NULL DEFAULT 'record',
  identifiable INTEGER NOT NULL DEFAULT 1,
  identifiable_ack INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'private',
  before_file TEXT NOT NULL DEFAULT '',
  after_file TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author TEXT NOT NULL,
  rating INTEGER NOT NULL DEFAULT 5,
  body TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Patient feedback',
  reviewed_on TEXT NOT NULL DEFAULT '',
  permission_on_file INTEGER NOT NULL DEFAULT 0,
  permission_ref TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
`);

/* Flexible public requests store the patient's availability without reserving a slot. */
const appointmentColumns = db.prepare('PRAGMA table_info(appointments)').all().map((row) => row.name);
if (appointmentColumns.indexOf('request_type') === -1) {
  db.exec("ALTER TABLE appointments ADD COLUMN request_type TEXT NOT NULL DEFAULT 'appointment'");
}
if (appointmentColumns.indexOf('availability') === -1) {
  db.exec("ALTER TABLE appointments ADD COLUMN availability TEXT NOT NULL DEFAULT ''");
}
db.exec(`
DROP INDEX IF EXISTS idx_active_slot;
CREATE UNIQUE INDEX idx_active_slot ON appointments(date, time)
  WHERE request_type = 'appointment' AND status IN ('new', 'confirmed', 'in_consult', 'visited', 'follow_up', 'no_show');
`);

/* Templates edited from the CRM are never overwritten by the built-in seed on restart. */
const templateColumns = db.prepare('PRAGMA table_info(templates)').all().map((row) => row.name);
if (templateColumns.indexOf('edited') === -1) {
  db.exec('ALTER TABLE templates ADD COLUMN edited INTEGER NOT NULL DEFAULT 0');
}
if (templateColumns.indexOf('meta_status') === -1) {
  db.exec("ALTER TABLE templates ADD COLUMN meta_status TEXT NOT NULL DEFAULT ''");
}

/* Upgrade databases created before template parameters were retained for manual sends. */
const notificationColumns = db.prepare('PRAGMA table_info(notifications)').all().map((row) => row.name);
if (notificationColumns.indexOf('template_params') === -1) {
  db.exec("ALTER TABLE notifications ADD COLUMN template_params TEXT NOT NULL DEFAULT '[]'");
}

/* ------------------------------------------------------------------ helpers */
function nowIso() { return new Date().toISOString(); }
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; }
  catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
}

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}
function settingsMap() {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}

/* ------------------------------------------------------------------ config (reads js/config.js — single source of truth) */
let _cfgCache = null, _cfgMtime = 0;
function siteConfig() {
  try {
    const file = path.join(ROOT, 'js', 'config.js');
    const st = fs.statSync(file);
    if (_cfgCache && st.mtimeMs === _cfgMtime) return _cfgCache;
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { timeout: 1000 });
    _cfgCache = sandbox.window.CS_CONFIG || {};
    _cfgMtime = st.mtimeMs;
  } catch (e) { /* keep previous or empty */ }
  return _cfgCache || {};
}

/* ------------------------------------------------------------------ seed */
const DEFAULTS = {
  opd_start: '18:00',
  opd_end: '22:00',
  slot_minutes: '30',
  working_days: '',
  schedule_configured: '0',
  max_days_ahead: '30',
  lead_minutes: '30',
  notify_doctor: '1',
  doctor_whatsapp: '918421441704',
  doctor_template_approved: '0'
};
for (const k of Object.keys(DEFAULTS)) {
  if (db.prepare('SELECT 1 AS x FROM settings WHERE key = ?').get(k) === undefined) setSetting(k, DEFAULTS[k]);
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + hash;
}
function verifyPassword(pw, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const test = crypto.scryptSync(String(pw), parts[1], 64);
  const want = Buffer.from(parts[2], 'hex');
  return want.length === test.length && crypto.timingSafeEqual(want, test);
}

const DEFAULT_ADMIN_USER = process.env.ADMIN_USER || 'anuragr';
const initialCredentials = [];
function newAdminPassword() { return crypto.randomBytes(24).toString('base64url'); }
const staffCount = db.prepare('SELECT COUNT(*) AS c FROM staff').get().c;
if (staffCount === 0) {
  const firstPassword = process.env.ADMIN_PASSWORD || newAdminPassword();
  db.prepare('INSERT INTO staff(username, password_hash, display_name, role, created_at) VALUES(?,?,?,?,?)')
    .run(DEFAULT_ADMIN_USER, hashPassword(firstPassword), 'Dr. Sejal More', 'doctor', nowIso());
  if (!process.env.ADMIN_PASSWORD) initialCredentials.push({ username: DEFAULT_ADMIN_USER, password: firstPassword });
} else {
  /* Rotate the historical hard-coded password once. Existing custom passwords are untouched. */
  const legacy = db.prepare('SELECT id, username, password_hash FROM staff').all()
    .filter((row) => verifyPassword('ClickSrushti@2026', row.password_hash));
  for (const row of legacy) {
    const replacement = process.env.ADMIN_PASSWORD || newAdminPassword();
    db.prepare('UPDATE staff SET password_hash = ? WHERE id = ?').run(hashPassword(replacement), row.id);
    db.prepare('DELETE FROM admin_sessions WHERE staff_id = ?').run(row.id);
    initialCredentials.push({ username: row.username, password: replacement });
  }
}

/* seed WhatsApp template drafts (not submitted to Meta; approved stays 0) */
const TEMPLATES = [
  ['appointment_received', 'utility', 'Hello {{1}}, your appointment request {{2}} for {{3}} at Srushti Clinic is received. Your slot is NOT confirmed until the clinic replies here.'],
  ['consultation_request_received', 'utility', 'Hello {{1}}, we received consultation request {{2}}. Your availability: {{3}}. The clinic will contact you with an appointment time.'],
  ['appointment_confirmed', 'utility', 'Hello {{1}}, your appointment at Srushti Clinic is CONFIRMED for {{2}} at {{3}}. Ref {{4}}. Reply RESCHEDULE or CANCEL if needed.'],
  ['appointment_reminder_24h', 'utility', 'Reminder: your appointment at Srushti Clinic is tomorrow, {{1}} at {{2}}. Ref {{3}}.'],
  ['appointment_reminder_2h', 'utility', 'Reminder: your appointment at Srushti Clinic is in about 2 hours ({{1}}, {{2}}). Ref {{3}}.'],
  ['appointment_rescheduled', 'utility', 'Hello {{1}}, your appointment {{2}} has been moved to {{3}} at {{4}} (subject to clinic confirmation).'],
  ['appointment_cancelled', 'utility', 'Hello {{1}}, your appointment {{2}} for {{3}} at {{4}} has been cancelled. Message us to book a new slot.'],
  ['aftercare_general', 'utility', 'Hello {{1}}, gentle aftercare advice for today: keep the area clean and avoid touching it. Contact the clinic on WhatsApp if you notice anything unusual.'],
  ['next_sitting_reminder', 'utility', 'Hello {{1}}, it is time to plan your next sitting ({{2}}). Reply BOOK to choose a slot.'],
  ['feedback_request', 'utility', 'Hello {{1}}, thank you for visiting Srushti Clinic. We would value your feedback. Reply with your experience — we only publish reviews with your written permission.'],
  ['doctor_new_booking', 'utility', 'New appointment request {{1}} from {{2}} (+91 {{3}}). Concern: {{4}}. Requested availability or time: {{5}}. Source: {{6}}. Please review and confirm in the clinic desk.']
];
for (const [name, cat, body] of TEMPLATES) {
  db.prepare('INSERT INTO templates(name, category, body, approved, updated_at) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET category = excluded.category, body = excluded.body, updated_at = excluded.updated_at WHERE templates.approved = 0 AND templates.edited = 0')
    .run(name, cat, body, 0, nowIso());
}

function logAudit(actor, action, entity, entityId, detail, ip) {
  try {
    db.prepare('INSERT INTO audit_log(actor, action, entity, entity_id, detail, ip, created_at) VALUES(?,?,?,?,?,?,?)')
      .run(String(actor || 'system'), String(action), String(entity || ''), String(entityId || ''), String(detail || '').slice(0, 500), String(ip || ''), nowIso());
  } catch (e) { /* audit must never break the request */ }
}

module.exports = {
  db, tx, nowIso, getSetting, setSetting, settingsMap, siteConfig, DEFAULTS,
  hashPassword, verifyPassword, logAudit,
  adminSeed: { username: DEFAULT_ADMIN_USER, initialCredentials },
  ROOT, DATA_DIR
};
