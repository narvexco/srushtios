/* Click Srushti — appointment domain service (shared by public API, chat engine and admin). */
'use strict';

const { db, tx, nowIso, getSetting, logAudit } = require('./db');
const slots = require('./slots');
const wa = require('./whatsapp');
const automation = require('./automation');

const STATUSES = ['new', 'confirmed', 'in_consult', 'visited', 'follow_up', 'closed', 'cancelled', 'no_show'];
const CONCERNS = ['hair', 'prp', 'other'];

function cleanPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
  return d;
}
function validPhone(raw) { return /^[6-9]\d{9}$/.test(cleanPhone(raw)); }
function cleanName(raw) { return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 80); }
function cleanConcern(raw) {
  const c = String(raw || '').trim().toLowerCase();
  if (/\bprp\b/.test(c)) return 'prp';
  if (/hair|baal|बाल|केस/.test(c)) return 'hair';
  return 'other';
}
function concernLabel(c) { return c === 'hair' ? 'Hair concern' : c === 'prp' ? 'PRP enquiry' : 'Something else'; }
function timeLabel(t) { return slots.fmt12(slots.parseHM(t)); }

function makeRef(date) {
  const compact = String(date || slots.istNow().date).replace(/-/g, '').slice(2);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 12; attempt++) {
    let tail = '';
    for (let i = 0; i < 4; i++) tail += alphabet[Math.floor(Math.random() * alphabet.length)];
    const ref = 'CS-' + compact + '-' + tail;
    if (!db.prepare('SELECT 1 AS x FROM appointments WHERE ref = ?').get(ref)) return ref;
  }
  return 'CS-' + compact + '-' + Date.now().toString(36).toUpperCase().slice(-5);
}

/* Validate + create a REQUEST (status "new"). Never creates a confirmed booking. */
async function createAppointment(input) {
  const name = cleanName(input.name);
  const phone = cleanPhone(input.phone);
  const concern = cleanConcern(input.concern);
  const requestType = input.requestType === 'availability' ? 'availability' : 'appointment';
  const availability = String(input.availability || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const receivedAt = slots.istNow();
  const date = requestType === 'availability' ? receivedAt.date : String(input.date || '').trim();
  const time = requestType === 'availability' ? receivedAt.clock : String(input.time || '').trim();
  const language = ['en', 'hi', 'mr'].indexOf(input.lang) !== -1 ? input.lang : 'en';
  const source = ['web', 'chat', 'whatsapp', 'admin'].indexOf(input.source) !== -1 ? input.source : 'web';

  if (name.length < 2) return { ok: false, code: 'name', message: 'Please enter your full name.' };
  if (!validPhone(phone)) return { ok: false, code: 'phone', message: 'Enter a valid 10-digit Indian mobile number.' };
  if (input.consent !== true) return { ok: false, code: 'consent', message: 'Please confirm the patient agreed to be contacted about this request.' };
  if (requestType === 'availability' && availability.length < 8) {
    return { ok: false, code: 'availability', message: 'Tell the clinic when you are generally available.' };
  }
  if (requestType === 'appointment' && !slots.isDateStr(date)) return { ok: false, code: 'date', message: 'Please choose a valid date.' };
  if (requestType === 'appointment' && !/^\d{2}:\d{2}$/.test(time)) return { ok: false, code: 'time', message: 'Please choose a time slot.' };

  const check = requestType === 'appointment' ? slots.isSlotBookable(date, time) : { ok: true, slot: null };
  if (!check.ok) {
    const messages = {
      taken: 'Sorry, that slot was just taken. Please choose another time.',
      past: 'That time has already passed. Please choose a later slot.',
      blocked: 'That slot is not open. Please choose another time.',
      closed: 'The clinic is closed on that date. Please choose another day.',
      bad_slot: 'That time is not an OPD slot. Please choose from the available times.'
    };
    return { ok: false, code: check.code, message: messages[check.code] || 'That slot is not available.', info: check.info };
  }

  /* When the clinic turns on WhatsApp auto-confirm and Cloud API + approved template are ready,
     a booking request becomes a confirmed appointment immediately. */
  const autoConfirm = requestType === 'appointment' && wa.autoConfirmReady();
  const initialStatus = autoConfirm ? 'confirmed' : 'new';

  let result;
  try {
    result = tx(() => {
      let patient = db.prepare('SELECT * FROM patients WHERE phone = ?').get(phone);
      const now = nowIso();
      if (!patient) {
        const r = db.prepare('INSERT INTO patients(name, phone, opt_in, created_at, updated_at) VALUES(?,?,1,?,?)').run(name, phone, now, now);
        patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(Number(r.lastInsertRowid));
      } else if (patient.name !== name) {
        db.prepare('UPDATE patients SET name = ?, updated_at = ? WHERE id = ?').run(name, now, patient.id);
      }
      const ref = makeRef(date);
      const r = db.prepare(
        'INSERT INTO appointments(ref, patient_id, name, phone, concern, date, time, request_type, availability, status, source, notes, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(ref, patient.id, name, phone, concern, date, time, requestType, availability, initialStatus, source, String(input.notes || '').slice(0, 500), now, now);
      const apptId = Number(r.lastInsertRowid);
      db.prepare('INSERT INTO consents(patient_id, appointment_id, version, text, ip, created_at) VALUES(?,?,?,?,?,?)')
        .run(patient.id, apptId, 'v1', 'Patient agreed to be contacted about this request and accepted the privacy policy.', String(input.ip || '').slice(0, 64), now);
      logAudit(input.actor || 'public', requestType === 'availability' ? 'consultation.request' : 'appointment.create', 'appointment', ref,
        JSON.stringify(requestType === 'availability' ? { availability, concern, source } : { date, time, concern, source }), input.ip);
      return { appt: db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId), patient };
    });
  } catch (e) {
    if (String(e && e.message || '').indexOf('UNIQUE') !== -1) {
      return { ok: false, code: 'taken', message: 'Sorry, that slot was just taken. Please choose another time.' };
    }
    throw e;
  }

  const a = result.appt;
  void automation.publish('appointment.created', { appointment: automation.appointmentData(a) });
  const prettyDate = requestType === 'availability' ? '' : slots.prettyDate(date, 'en-IN');
  const prettyTime = requestType === 'availability' ? '' : timeLabel(time);
  const pretty = requestType === 'availability' ? availability : prettyDate + ' at ' + prettyTime;
  const notifications = [];
  if (autoConfirm) {
    logAudit(input.actor || 'public', 'appointment.auto_confirm', 'appointment', a.ref, 'WhatsApp auto-confirm', input.ip);
    notifications.push(await wa.notify({
      appointmentId: a.id, template: 'appointment_confirmed', recipient: phone,
      params: [a.name, prettyDate, prettyTime, a.ref]
    }));
  } else {
    /* patient acknowledgement (never says confirmed) */
    notifications.push(await wa.notify({
      appointmentId: a.id, template: requestType === 'availability' ? 'consultation_request_received' : 'appointment_received', recipient: phone,
      params: [a.name, a.ref, pretty]
    }));
  }
  /* Doctor alert is queued for review and sent through Cloud API once its approved template and recipient are configured. */
  const doctorNotify = getSetting('notify_doctor', '1') !== '0';
  if (doctorNotify) {
    const preferred = requestType === 'availability' ? availability : pretty;
    notifications.push(await wa.notify({
      appointmentId: a.id, template: 'doctor_new_booking', recipient: 'clinic',
      params: [a.ref, a.name, a.phone, concernLabel(a.concern), preferred, a.source],
      body: 'New appointment request ' + a.ref + ' from ' + a.name + ' (+91 ' + a.phone + '). Concern: ' + concernLabel(a.concern) + '. Requested availability or time: ' + preferred + '. Source: ' + a.source + '. Please review and confirm in the clinic desk.'
    }));
  }
  return { ok: true, appointment: a, patient: result.patient, notifications, slot: check.slot };
}

function getByRef(ref) {
  return db.prepare('SELECT * FROM appointments WHERE ref = ?').get(String(ref || '').trim().toUpperCase()) || null;
}
function getById(id) {
  return db.prepare('SELECT * FROM appointments WHERE id = ?').get(Number(id)) || null;
}

function listAppointments(filter) {
  filter = filter || {};
  let sql = 'SELECT a.*, p.visits AS patient_visits FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id WHERE 1=1';
  const args = [];
  if (filter.status && STATUSES.indexOf(filter.status) !== -1) { sql += ' AND a.status = ?'; args.push(filter.status); }
  if (filter.date && slots.isDateStr(filter.date)) { sql += ' AND a.date = ?'; args.push(filter.date); }
  if (filter.from) { sql += ' AND a.date >= ?'; args.push(filter.from); }
  if (filter.q) {
    sql += ' AND (a.name LIKE ? OR a.phone LIKE ? OR a.ref LIKE ? OR a.availability LIKE ?)';
    const q = '%' + String(filter.q).slice(0, 40) + '%';
    args.push(q, q, q, q);
  }
  sql += ' ORDER BY a.date DESC, a.time DESC';
  if (!filter.all) {
    const limit = Math.min(500, Math.max(1, parseInt(filter.limit, 10) || 200));
    sql += ' LIMIT ' + limit;
  }
  return db.prepare(sql).all(...args);
}

function stats() {
  const today = slots.istNow().date;
  const one = (sql, ...args) => { const r = db.prepare(sql).get(...args); return r ? r.c : 0; };
  const totalSlots = (() => { const d = slots.dayInfo(today, { skipNext: true }); return d.closed ? 0 : d.slots.length; })();
  const ago = (() => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 30); return d.toISOString().slice(0, 10); })();
  return {
    today,
    todayTotal: one('SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND status != ?', today, 'cancelled'),
    todayNew: one("SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND status = 'new'", today),
    todayConfirmed: one("SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND request_type = 'appointment' AND status = 'confirmed'", today),
    todayVisited: one("SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND request_type = 'appointment' AND status = 'visited'", today),
    todayInConsult: one("SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND request_type = 'appointment' AND status = 'in_consult'", today),
    todayWaiting: one("SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND request_type = 'appointment' AND status IN ('confirmed','in_consult')", today),
    noShow30: one("SELECT COUNT(*) AS c FROM appointments WHERE request_type = 'appointment' AND status = 'no_show' AND date >= ? AND date <= ?", ago, today),
    total30: one("SELECT COUNT(*) AS c FROM appointments WHERE request_type = 'appointment' AND status NOT IN ('cancelled') AND date >= ? AND date <= ?", ago, today),
    todayFollowUp: one("SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND request_type = 'appointment' AND status = 'follow_up'", today),
    todayFree: one('SELECT COUNT(*) AS c FROM appointments WHERE 1=0') || (() => { const d = slots.dayInfo(today, { skipNext: true }); return d.closed ? 0 : d.slots.filter((s) => s.available).length; })(),
    todayCapacity: totalSlots,
    newAll: one("SELECT COUNT(*) AS c FROM appointments WHERE status = 'new'"),
    upcoming: one("SELECT COUNT(*) AS c FROM appointments WHERE date >= ? AND request_type = 'appointment' AND status IN ('new','confirmed')", today),
    patients: one('SELECT COUNT(*) AS c FROM patients'),
    outboxQueued: one("SELECT COUNT(*) AS c FROM notifications WHERE status = 'queued'"),
    chatToday: one("SELECT COUNT(DISTINCT session_id) AS c FROM messages WHERE role = 'user' AND created_at >= ?", today + 'T00:00:00'),
    delivered: one("SELECT COUNT(*) AS c FROM notifications WHERE status = 'sent'")
  };
}

/* Update status / notes / reschedule with side-effect notifications. */
async function updateAppointment(id, patch, actor, ip) {
  const cur = getById(id);
  if (!cur) return { ok: false, code: 'not_found', message: 'Appointment not found.' };
  patch = patch || {};
  const out = { ok: true, appointment: cur, notifications: [] };
  const now = nowIso();
  let newDate = cur.date, newTime = cur.time;
  let status = cur.status;
  if (patch.status != null) {
    status = String(patch.status);
    if (STATUSES.indexOf(status) === -1) return { ok: false, code: 'status', message: 'Unknown status.' };
  }
  if (patch.date != null || patch.time != null) {
    newDate = String(patch.date || cur.date); newTime = String(patch.time || cur.time);
  }
  const moved = newDate !== cur.date || newTime !== cur.time;
  const statusChanged = status !== cur.status;
  const convertingAvailability = cur.request_type === 'availability' && status === 'confirmed';
  const noteValue = patch.notes == null ? cur.notes : String(patch.notes).slice(0, 1000);
  const notesChanged = noteValue !== cur.notes;

  /* Validate the complete change before applying any part of it. */
  if (moved || convertingAvailability) {
    if (cur.status === 'cancelled') return { ok: false, code: 'cancelled', message: 'Cancelled appointments cannot be rescheduled.' };
    const check = slots.isSlotBookable(newDate, newTime);
    if (!check.ok) return { ok: false, code: check.code === 'taken' ? 'taken' : 'slot', message: 'That new slot is not available.' };
  }

  try {
    tx(() => {
      if (moved || convertingAvailability) {
        db.prepare("UPDATE appointments SET date = ?, time = ?, request_type = 'appointment', updated_at = ? WHERE id = ?").run(newDate, newTime, now, cur.id);
        logAudit(actor, moved ? 'appointment.reschedule' : 'appointment.book_from_availability', 'appointment', cur.ref,
          JSON.stringify({ from: cur.date + ' ' + cur.time, to: newDate + ' ' + newTime }), ip);
      }
      if (statusChanged) {
        db.prepare('UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?').run(status, now, cur.id);
        logAudit(actor, 'appointment.status', 'appointment', cur.ref, cur.status + ' -> ' + status, ip);
        if (status === 'visited') {
          db.prepare('UPDATE patients SET visits = visits + 1, updated_at = ? WHERE id = ?').run(now, cur.patient_id);
          if (patch.recordSitting) {
            db.prepare('INSERT INTO sittings(patient_id, appointment_id, sitting_date, notes, created_at) VALUES(?,?,?,?,?)')
              .run(cur.patient_id, cur.id, newDate, String(patch.sittingNotes || '').slice(0, 300), now);
          }
        }
      }
      if (notesChanged) {
        db.prepare('UPDATE appointments SET notes = ?, updated_at = ? WHERE id = ?').run(noteValue, now, cur.id);
        logAudit(actor, 'appointment.notes', 'appointment', cur.ref, '', ip);
      }
    });
  } catch (e) {
    if (String(e && e.message || '').indexOf('UNIQUE') !== -1) return { ok: false, code: 'taken', message: 'That new slot is already taken.' };
    throw e;
  }

  if (cur.request_type === 'appointment' && (moved || (statusChanged && status !== 'confirmed'))) {
    db.prepare("DELETE FROM notifications WHERE appointment_id = ? AND status = 'queued' AND kind IN ('appointment_reminder_24h','appointment_reminder_2h')").run(cur.id);
  }

  if (moved && cur.request_type !== 'availability') out.notifications.push(await wa.notify({ appointmentId: cur.id, template: 'appointment_rescheduled', recipient: cur.phone, params: [cur.name, cur.ref, slots.prettyDate(newDate, 'en-IN'), timeLabel(newTime)] }));
  if (statusChanged && status === 'confirmed') {
    out.notifications.push(await wa.notify({ appointmentId: cur.id, template: 'appointment_confirmed', recipient: cur.phone, params: [cur.name, slots.prettyDate(newDate, 'en-IN'), timeLabel(newTime), cur.ref] }));
  } else if (statusChanged && status === 'cancelled') {
    out.notifications.push(await wa.notify({ appointmentId: cur.id, template: 'appointment_cancelled', recipient: cur.phone, params: [cur.name, cur.ref, slots.prettyDate(newDate, 'en-IN'), timeLabel(newTime)] }));
  } else if (statusChanged && status === 'follow_up' && patch.sendFollowUp) {
    out.notifications.push(await wa.notify({ appointmentId: cur.id, template: 'next_sitting_reminder', recipient: cur.phone, params: [cur.name, String(patch.followUpNote || 'as advised by the doctor').slice(0, 80)] }));
  }
  out.appointment = getById(cur.id);
  if (moved || statusChanged) {
    void automation.publish('appointment.updated', {
      previous: { date: cur.date, time: cur.time, requestType: cur.request_type, status: cur.status },
      appointment: automation.appointmentData(out.appointment)
    });
  }
  return out;
}

/* Admin-created booking (walk-in / phone call): immediately confirmed if requested */
async function createByStaff(input, actor, ip) {
  if (!input || input.consent !== true) return { ok: false, code: 'consent', message: 'Record the patient’s consent before saving this booking.' };
  const res = await createAppointment({
    name: input.name, phone: input.phone, concern: input.concern, date: input.date, time: input.time,
    source: 'admin', notes: input.notes, actor: 'staff:' + actor, ip: ip, lang: 'en', consent: true
  });
  if (!res.ok) return res;
  if (input.confirm) {
    const upd = await updateAppointment(res.appointment.id, { status: 'confirmed' }, actor, ip);
    res.appointment = upd.appointment;
    res.notifications = res.notifications.concat(upd.notifications || []);
  }
  return res;
}

module.exports = {
  STATUSES, CONCERNS, cleanPhone, validPhone, cleanName, cleanConcern, concernLabel, timeLabel,
  createAppointment, getByRef, getById, listAppointments, stats, updateAppointment, createByStaff
};
