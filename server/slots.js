/* Click Srushti — live slot engine (OPD 6:00 PM – 10:00 PM IST by default, admin-configurable).
   One active appointment per date+time is enforced by the DB, this module only reports availability. */
'use strict';

const { db, getSetting } = require('./db');

const IST_OFFSET_MIN = 330; /* UTC+5:30 */

function istNow() {
  const d = new Date(Date.now() + IST_OFFSET_MIN * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  const date = d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  return {
    date,
    weekday: d.getUTCDay(), /* 0 = Sunday */
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    clock: pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes())
  };
}

function parseHM(str) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || ''));
  if (!m) return 0;
  return (parseInt(m[1], 10) % 24) * 60 + parseInt(m[2], 10);
}
function pad2(n) { return String(n).padStart(2, '0'); }
function hm(min) { return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60); }

function isDateStr(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
}
function diffDays(a, b) { /* b - a in days */
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

function fmt12(min) {
  const h24 = Math.floor(min / 60) % 24, m = min % 60;
  const ap = h24 >= 12 ? 'PM' : 'AM';
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return h + ':' + pad2(m) + ' ' + ap;
}

function policy() {
  const start = getSetting('opd_start', '18:00');
  const end = getSetting('opd_end', '22:00');
  return {
    configured: getSetting('schedule_configured', '0') === '1',
    start, end, startMin: parseHM(start), endMin: parseHM(end),
    step: Math.max(10, parseInt(getSetting('slot_minutes', '30'), 10) || 30),
    workingDays: String(getSetting('working_days', '')).split(',').map((x) => parseInt(x, 10)).filter((n) => n >= 0 && n <= 6),
    maxDaysAhead: Math.min(90, Math.max(1, parseInt(getSetting('max_days_ahead', '30'), 10) || 30)),
    leadMinutes: Math.max(0, parseInt(getSetting('lead_minutes', '30'), 10) || 0)
  };
}

function slotTimes() {
  const p = policy();
  const out = [];
  for (let m = p.startMin; m + p.step <= p.endMin + 1 && m < p.endMin; m += p.step) out.push(hm(m));
  if (!out.length) out.push(p.start);
  return out;
}

const ACTIVE_STATUSES = ['new', 'confirmed', 'in_consult', 'visited', 'follow_up', 'no_show'];

function bookedMap(date) {
  const rows = db.prepare(
    "SELECT time, status, ref FROM appointments WHERE date = ? AND request_type = 'appointment' AND status IN ('new','confirmed','in_consult','visited','follow_up','no_show')"
  ).all(date);
  const map = {};
  for (const r of rows) map[r.time] = r;
  return map;
}
function blockedMap(date) {
  const map = {};
  for (const r of db.prepare('SELECT time, reason FROM slot_blocks WHERE date = ?').all(date)) map[r.time] = r.reason || 'Blocked';
  return map;
}
function holidayOf(date) {
  return db.prepare('SELECT date, reason FROM holidays WHERE date = ?').get(date) || null;
}

function dayInfo(dateStr, opts) {
  opts = opts || {};
  const p = policy();
  const now = istNow();
  const valid = isDateStr(dateStr);
  const out = {
    date: dateStr, valid, today: now.date, weekday: valid ? weekdayOf(dateStr) : null,
    policy: { configured: p.configured, start: p.start, end: p.end, startLabel: fmt12(p.startMin), endLabel: fmt12(p.endMin), step: p.step, workingDays: p.workingDays, maxDaysAhead: p.maxDaysAhead },
    closed: false, closedReason: '', slots: [], freeCount: 0, nextAvailableDate: null
  };
  if (!valid) { out.closed = true; out.closedReason = 'invalid'; return out; }

  const delta = diffDays(now.date, dateStr);
  if (!p.configured) { out.closed = true; out.closedReason = 'not_configured'; }
  else if (delta < 0) { out.closed = true; out.closedReason = 'past'; }
  else if (delta > p.maxDaysAhead) { out.closed = true; out.closedReason = 'far'; }
  else if (p.workingDays.indexOf(out.weekday) === -1) { out.closed = true; out.closedReason = 'weekly_off'; }
  else {
    const hol = holidayOf(dateStr);
    if (hol) { out.closed = true; out.closedReason = 'holiday'; out.holidayReason = hol.reason || ''; }
  }
  if (!out.closed) {
    const booked = bookedMap(dateStr), blocked = blockedMap(dateStr);
    for (const time of slotTimes()) {
      const t = parseHM(time);
      let status = 'free';
      if (delta === 0 && t < now.minutes + p.leadMinutes) status = 'past';
      else if (booked[time]) status = 'booked';
      else if (blocked[time]) status = 'blocked';
      const slot = { time, end: hm(t + p.step), label: fmt12(t), status, available: status === 'free' };
      out.slots.push(slot);
      if (slot.available) out.freeCount++;
    }
  }
  if (!opts.skipNext) out.nextAvailableDate = findNextAvailableDate(dateStr, 14);
  return out;
}

function findNextAvailableDate(fromDate, withinDays) {
  const start = fromDate || istNow().date;
  for (let i = 0; i <= (withinDays || 14); i++) {
    const d = addDays(start, i);
    const info = dayInfo(d, { skipNext: true });
    if (!info.closed && info.freeCount > 0) return d;
  }
  return null;
}

function isSlotBookable(dateStr, time) {
  const info = dayInfo(dateStr, { skipNext: true });
  if (info.closed) return { ok: false, code: 'closed', info };
  const slot = info.slots.find((s) => s.time === time);
  if (!slot) return { ok: false, code: 'bad_slot', info };
  if (!slot.available) return { ok: false, code: slot.status === 'booked' ? 'taken' : slot.status, info, slot };
  return { ok: true, info, slot };
}

/* Format a date like "Mon, 28 Dec" (en-IN) */
function prettyDate(dateStr, locale) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Intl.DateTimeFormat(locale || 'en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
  } catch (e) { return dateStr; }
}

module.exports = {
  istNow, parseHM, hm, isDateStr, weekdayOf, addDays, diffDays, fmt12, policy, slotTimes,
  dayInfo, findNextAvailableDate, isSlotBookable, prettyDate, ACTIVE_STATUSES
};
