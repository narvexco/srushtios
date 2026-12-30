/* Click Srushti — consent-gated before/after photos and authentic patient reviews.
   Private case photos live under DATA_DIR/private/cases (never in public web folders)
   and are only served through authenticated Admin routes, or through the public
   case-image route when the record is explicitly cleared for website publication. */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, nowIso, logAudit, getSetting, setSetting, DATA_DIR } = require('./db');

const PRIVATE_CASE_DIR = path.join(DATA_DIR, 'private', 'cases');
const MAX_IMAGE = 8 * 1024 * 1024;
const EXT_BY_MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const GOOGLE_LINK = /^https:\/\/(?:g\.page|maps\.app\.goo\.gl|search\.google\.com|www\.google\.com|google\.com|maps\.google\.com)\/[^\s]+$/i;

function flag(v) { return v === true || v === 1 || v === '1' || v === 'true' || v === 'on' || v === 'yes'; }
function has(o, k) { return Object.prototype.hasOwnProperty.call(o || {}, k); }
function cleanText(v, max, multiline) {
  let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n');
  if (!multiline) s = s.replace(/[\r\n]+/g, ' ');
  s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (s.length > max) return null;
  return s;
}
function isDateStr(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
function istToday() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}
function validImage(mime, buffer) {
  if (!buffer || !buffer.length) return false;
  if (mime === 'image/png') return buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === 'image/jpeg') return buffer.length > 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[buffer.length - 2] === 255 && buffer[buffer.length - 1] === 217;
  if (mime === 'image/webp') return buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  return false;
}
function fileExists(row, column) {
  const name = row && row[column];
  if (!name || name !== path.basename(name)) return false;
  try { return fs.statSync(path.join(PRIVATE_CASE_DIR, name)).isFile(); } catch (_) { return false; }
}
function hasImage(row) { return !!(row && (row.before_file || row.after_file)); }

/* Website publication needs documented consent for public use plus an explicit
   acknowledgement when the patient is identifiable. Private records are kept out
   of every public route. */
function isPublicCase(row) {
  if (!row || row.visibility !== 'published') return false;
  if (Number(row.consent_documented) !== 1 || row.consent_scope !== 'public') return false;
  if (!row.consent_ref || !isDateStr(row.consent_date)) return false;
  if (Number(row.identifiable) === 1 && Number(row.identifiable_ack) !== 1) return false;
  return hasImage(row);
}

function publicCaseView(row) {
  return {
    id: row.id,
    title: row.title,
    procedure: row.procedure || '',
    patientLabel: row.patient_label || 'Anonymous',
    hasBefore: fileExists(row, 'before_file'),
    hasAfter: fileExists(row, 'after_file'),
    updatedAt: row.updated_at
  };
}
function adminCaseView(row) {
  return {
    id: row.id,
    title: row.title,
    procedure: row.procedure || '',
    patientLabel: row.patient_label || 'Anonymous',
    notes: row.notes || '',
    consentDocumented: Number(row.consent_documented) === 1,
    consentRef: row.consent_ref || '',
    consentDate: row.consent_date || '',
    consentScope: row.consent_scope || 'record',
    identifiable: Number(row.identifiable) === 1,
    identifiableAck: Number(row.identifiable_ack) === 1,
    visibility: row.visibility || 'private',
    publiclyVisible: isPublicCase(row),
    hasBefore: fileExists(row, 'before_file'),
    hasAfter: fileExists(row, 'after_file'),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/* ------------------------------------------------------------------ before/after cases */
function listPublicCases() {
  return db.prepare('SELECT * FROM case_photos ORDER BY updated_at DESC, id DESC').all()
    .filter(isPublicCase).map(publicCaseView);
}
function listAdminCases() {
  return db.prepare('SELECT * FROM case_photos ORDER BY id DESC').all().map(adminCaseView);
}
function getCaseRow(id) { return db.prepare('SELECT * FROM case_photos WHERE id = ?').get(id); }

function readCaseInput(body, existing) {
  const merged = existing ? Object.assign({}, existing) : {
    title: '', procedure: '', patient_label: 'Anonymous', notes: '',
    consent_documented: 1, consent_ref: '', consent_date: '', consent_scope: 'record',
    identifiable: 1, identifiable_ack: 0, visibility: 'private',
    before_file: '', after_file: ''
  };
  const src = body || {};
  if (!existing || has(src, 'title')) {
    const v = cleanText(src.title, 120, false);
    if (v === null || v.length < 2) return { error: 'Add a short case title (2–120 characters).' };
    merged.title = v;
  }
  if (!existing || has(src, 'procedure')) {
    const v = cleanText(src.procedure, 120, false);
    if (v === null) return { error: 'Procedure label is too long.' };
    merged.procedure = v;
  }
  if (!existing || has(src, 'patientLabel')) {
    const v = cleanText(has(src, 'patientLabel') ? src.patientLabel : '', 60, false);
    if (v === null) return { error: 'Patient label is too long.' };
    merged.patient_label = v || 'Anonymous';
  }
  if (!existing || has(src, 'notes')) {
    const v = cleanText(src.notes, 600, true);
    if (v === null) return { error: 'Internal notes are too long.' };
    merged.notes = v;
  }

  /* Written consent is mandatory before any photo can be added or kept. */
  if (!existing) {
    if (!flag(src.consentDocumented)) return { error: 'Record written patient consent before adding before/after photos.' };
  } else if (has(src, 'consentDocumented') && !flag(src.consentDocumented)) {
    return { error: 'Consent cannot be removed while photos exist. Delete the record instead.' };
  }
  merged.consent_documented = 1;
  if (!existing || has(src, 'consentRef')) {
    const v = cleanText(src.consentRef, 160, false);
    if (v === null || !v) return { error: 'Add the consent form or message reference on file.' };
    merged.consent_ref = v;
  }
  if (!existing || has(src, 'consentDate')) {
    const v = String(src.consentDate || '').trim();
    if (!isDateStr(v)) return { error: 'Use a valid consent date (YYYY-MM-DD).' };
    if (v > istToday()) return { error: 'Consent date cannot be in the future.' };
    merged.consent_date = v;
  }
  if (!existing || has(src, 'consentScope')) {
    const v = String(src.consentScope || '').trim();
    if (v !== 'record' && v !== 'public') return { error: 'Choose the documented consent scope.' };
    merged.consent_scope = v;
  }
  if (!existing) merged.identifiable = has(src, 'identifiable') ? (flag(src.identifiable) ? 1 : 0) : 1;
  else if (has(src, 'identifiable')) merged.identifiable = flag(src.identifiable) ? 1 : 0;
  if (!existing || has(src, 'visibility')) {
    const v = String(src.visibility || 'private').trim();
    if (v !== 'private' && v !== 'published') return { error: 'Visibility must be private or published.' };
    merged.visibility = v;
  }
  return { row: merged };
}

function publishRule(body, merged, existing) {
  if (merged.visibility !== 'published') return null;
  if (!hasImage(merged)) return 'Upload at least one before/after photo before publishing.';
  if (merged.consent_scope !== 'public') return 'Written consent must explicitly cover website publication before this case can be published.';
  if (Number(merged.identifiable) === 1) {
    const alreadyAck = !!(existing && existing.visibility === 'published' && Number(existing.identifiable_ack) === 1 && Number(existing.identifiable) === 1);
    if (!alreadyAck && !flag(body && body.confirmIdentifiable)) {
      return 'These photos show an identifiable patient. Confirm the written consent covers public website use before publishing.';
    }
    merged.identifiable_ack = 1;
  } else {
    merged.identifiable_ack = 0;
  }
  return null;
}

function createCase(body, actor, ip) {
  const parsed = readCaseInput(body, null);
  if (parsed.error) return { ok: false, status: 422, error: parsed.error };
  const row = parsed.row;
  /* New cases always start private; photos must be uploaded before publication. */
  row.visibility = 'private';
  row.identifiable_ack = 0;
  const now = nowIso();
  const r = db.prepare(`INSERT INTO case_photos
    (title, procedure, patient_label, notes, consent_documented, consent_ref, consent_date, consent_scope,
     identifiable, identifiable_ack, visibility, before_file, after_file, created_at, updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    row.title, row.procedure, row.patient_label, row.notes, 1, row.consent_ref, row.consent_date, row.consent_scope,
    row.identifiable, 0, 'private', '', '', now, now
  );
  const id = Number(r.lastInsertRowid);
  logAudit(actor, 'case.create', 'case_photo', String(id), 'consent ref recorded: ' + row.consent_ref.slice(0, 80), ip);
  return { ok: true, case: adminCaseView(getCaseRow(id)) };
}

function updateCase(id, body, actor, ip) {
  const existing = getCaseRow(id);
  if (!existing) return { ok: false, status: 404, error: 'Case photo record not found.' };
  const parsed = readCaseInput(body, existing);
  if (parsed.error) return { ok: false, status: 422, error: parsed.error };
  const row = parsed.row;
  if (row.visibility === 'published' && existing.consent_scope !== 'public' && row.consent_scope !== 'public') {
    return { ok: false, status: 422, error: 'Written consent must explicitly cover website publication before publishing.' };
  }
  const rule = publishRule(body, row, existing);
  if (rule) return { ok: false, status: 422, error: rule };
  const now = nowIso();
  db.prepare(`UPDATE case_photos SET title=?, procedure=?, patient_label=?, notes=?, consent_ref=?, consent_date=?,
    consent_scope=?, identifiable=?, identifiable_ack=?, visibility=?, updated_at=? WHERE id=?`).run(
    row.title, row.procedure, row.patient_label, row.notes, row.consent_ref, row.consent_date,
    row.consent_scope, row.identifiable, row.identifiable_ack ? 1 : 0, row.visibility, now, id
  );
  logAudit(actor, row.visibility === 'published' && existing.visibility !== 'published' ? 'case.publish' : 'case.update', 'case_photo', String(id),
    'visibility=' + row.visibility + ' scope=' + row.consent_scope, ip);
  return { ok: true, case: adminCaseView(getCaseRow(id)) };
}

function removeFile(name) {
  if (!name || name !== path.basename(name)) return;
  try { fs.unlinkSync(path.join(PRIVATE_CASE_DIR, name)); } catch (_) {}
}
function deleteCase(id, actor, ip) {
  const row = getCaseRow(id);
  if (!row) return { ok: false, status: 404, error: 'Case photo record not found.' };
  db.prepare('DELETE FROM case_photos WHERE id = ?').run(id);
  removeFile(row.before_file);
  removeFile(row.after_file);
  logAudit(actor, 'case.delete', 'case_photo', String(id), 'record and private files removed', ip);
  return { ok: true };
}

function saveCaseImage(id, kind, mime, buffer, actor, ip) {
  if (kind !== 'before' && kind !== 'after') return { ok: false, status: 400, error: 'Photo side must be before or after.' };
  const row = getCaseRow(id);
  if (!row) return { ok: false, status: 404, error: 'Case photo record not found.' };
  const ext = EXT_BY_MIME[mime];
  if (!ext) return { ok: false, status: 415, error: 'Choose a PNG, JPG or WebP image.' };
  if (!buffer || !buffer.length) return { ok: false, status: 400, error: 'Empty upload.' };
  if (buffer.length > MAX_IMAGE) return { ok: false, status: 413, error: 'Image must be 8 MB or smaller.' };
  if (!validImage(mime, buffer)) return { ok: false, status: 415, error: 'The uploaded file does not match its image type.' };
  fs.mkdirSync(PRIVATE_CASE_DIR, { recursive: true });
  const filename = 'case-' + id + '-' + kind + '-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(PRIVATE_CASE_DIR, filename), buffer, { flag: 'wx', mode: 0o600 });
  const col = kind + '_file';
  const old = row[col];
  db.prepare('UPDATE case_photos SET ' + col + ' = ?, updated_at = ? WHERE id = ?').run(filename, nowIso(), id);
  if (old && old !== filename) removeFile(old);
  logAudit(actor, 'case.photo', 'case_photo', String(id), kind + ' ' + mime + ' ' + buffer.length + ' bytes (private storage)', ip);
  return { ok: true, case: adminCaseView(getCaseRow(id)) };
}

function getCaseImage(id, kind, admin) {
  if (kind !== 'before' && kind !== 'after') return null;
  const row = getCaseRow(id);
  if (!row) return null;
  if (!admin && !isPublicCase(row)) return null;
  const name = kind === 'before' ? row.before_file : row.after_file;
  if (!name || name !== path.basename(name)) return null;
  const ext = path.extname(name).slice(1).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) return null;
  try {
    const buffer = fs.readFileSync(path.join(PRIVATE_CASE_DIR, name));
    return { buffer: buffer, mime: mime };
  } catch (_) { return null; }
}

/* ------------------------------------------------------------------ reviews */
function publicReviewView(row) {
  return {
    id: row.id,
    author: row.author,
    rating: row.rating,
    body: row.body,
    source: row.source || '',
    reviewedOn: row.reviewed_on || ''
  };
}
function adminReviewView(row) {
  return {
    id: row.id,
    author: row.author,
    rating: row.rating,
    body: row.body,
    source: row.source || '',
    reviewedOn: row.reviewed_on || '',
    permissionOnFile: Number(row.permission_on_file) === 1,
    permissionRef: row.permission_ref || '',
    visibility: row.visibility || 'pending',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function reviewIsPublic(row) {
  return !!(row && row.visibility === 'published' && Number(row.permission_on_file) === 1 && row.permission_ref);
}
function listPublicReviews() {
  return db.prepare('SELECT * FROM reviews ORDER BY reviewed_on DESC, id DESC').all().filter(reviewIsPublic).map(publicReviewView);
}
function listAdminReviews() {
  return db.prepare('SELECT * FROM reviews ORDER BY id DESC').all().map(adminReviewView);
}
function getReviewRow(id) { return db.prepare('SELECT * FROM reviews WHERE id = ?').get(id); }

function readReviewInput(body, existing) {
  const merged = existing ? Object.assign({}, existing) : {
    author: '', rating: 5, body: '', source: 'Patient feedback', reviewed_on: '',
    permission_on_file: 0, permission_ref: '', visibility: 'pending'
  };
  const src = body || {};
  if (!existing || has(src, 'author')) {
    const v = cleanText(src.author, 80, false);
    if (v === null || v.length < 2) return { error: 'Add the patient name or initials as they agreed to be shown (2–80 characters).' };
    merged.author = v;
  }
  if (!existing || has(src, 'rating')) {
    const n = Number(src.rating);
    if (!Number.isInteger(n) || n < 1 || n > 5) return { error: 'Rating must be a whole number from 1 to 5.' };
    merged.rating = n;
  }
  if (!existing || has(src, 'body')) {
    const v = cleanText(src.body, 1200, true);
    if (v === null || v.length < 2) return { error: 'Add the patient’s review text (2–1200 characters).' };
    merged.body = v;
  }
  if (!existing || has(src, 'source')) {
    const v = cleanText(src.source || 'Patient feedback', 60, false);
    if (v === null || !v) return { error: 'Add where the review came from.' };
    merged.source = v;
  }
  if (!existing || has(src, 'reviewedOn')) {
    const v = String(src.reviewedOn || '').trim();
    if (v && !isDateStr(v)) return { error: 'Use a valid review date (YYYY-MM-DD).' };
    if (v && v > istToday()) return { error: 'Review date cannot be in the future.' };
    merged.reviewed_on = v;
  }
  if (!existing) {
    if (!flag(src.permissionOnFile)) return { error: 'Confirm the patient’s written permission is on file before saving a review.' };
  } else if (has(src, 'permissionOnFile') && !flag(src.permissionOnFile)) {
    return { error: 'Permission must remain on file for a saved review. Delete the review if permission was withdrawn.' };
  }
  merged.permission_on_file = 1;
  if (!existing || has(src, 'permissionRef')) {
    const v = cleanText(src.permissionRef, 160, false);
    if (v === null || !v) return { error: 'Add the permission reference on file (e.g. signed form or message date).' };
    merged.permission_ref = v;
  }
  if (!existing || has(src, 'visibility')) {
    const v = String(src.visibility || 'pending').trim();
    if (['pending', 'published', 'hidden'].indexOf(v) === -1) return { error: 'Review visibility must be pending, published or hidden.' };
    merged.visibility = v;
  }
  return { row: merged };
}

function createReview(body, actor, ip) {
  const parsed = readReviewInput(body, null);
  if (parsed.error) return { ok: false, status: 422, error: parsed.error };
  const row = parsed.row;
  const now = nowIso();
  const r = db.prepare(`INSERT INTO reviews
    (author, rating, body, source, reviewed_on, permission_on_file, permission_ref, visibility, created_at, updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(
    row.author, row.rating, row.body, row.source, row.reviewed_on, 1, row.permission_ref, row.visibility, now, now
  );
  const id = Number(r.lastInsertRowid);
  logAudit(actor, row.visibility === 'published' ? 'review.create_published' : 'review.create', 'review', String(id), 'permission ref recorded', ip);
  return { ok: true, review: adminReviewView(getReviewRow(id)) };
}
function updateReview(id, body, actor, ip) {
  const existing = getReviewRow(id);
  if (!existing) return { ok: false, status: 404, error: 'Review not found.' };
  const parsed = readReviewInput(body, existing);
  if (parsed.error) return { ok: false, status: 422, error: parsed.error };
  const row = parsed.row;
  db.prepare(`UPDATE reviews SET author=?, rating=?, body=?, source=?, reviewed_on=?, permission_on_file=?, permission_ref=?, visibility=?, updated_at=? WHERE id=?`)
    .run(row.author, row.rating, row.body, row.source, row.reviewed_on, 1, row.permission_ref, row.visibility, nowIso(), id);
  logAudit(actor, 'review.update', 'review', String(id), 'visibility=' + row.visibility, ip);
  return { ok: true, review: adminReviewView(getReviewRow(id)) };
}
function deleteReview(id, actor, ip) {
  const row = getReviewRow(id);
  if (!row) return { ok: false, status: 404, error: 'Review not found.' };
  db.prepare('DELETE FROM reviews WHERE id = ?').run(id);
  logAudit(actor, 'review.delete', 'review', String(id), 'removed', ip);
  return { ok: true };
}

/* ------------------------------------------------------------------ Google review link */
function googleReviewUrl() {
  const v = String(getSetting('google_review_url', '') || '').trim();
  return GOOGLE_LINK.test(v) ? v : '';
}
function saveGoogleReviewUrl(value, actor, ip) {
  const v = String(value == null ? '' : value).trim();
  if (v && (v.length > 500 || !GOOGLE_LINK.test(v))) {
    return { ok: false, status: 422, error: 'Use the official Google review link (g.page, search.google.com/local/writereview or Google Maps).' };
  }
  setSetting('google_review_url', v);
  logAudit(actor, 'review.google_link', 'settings', '', v ? '[configured]' : '[cleared]', ip);
  return { ok: true, googleReviewUrl: v };
}

module.exports = {
  PRIVATE_CASE_DIR,
  listPublicCases, listAdminCases, createCase, updateCase, deleteCase, saveCaseImage, getCaseImage,
  listPublicReviews, listAdminReviews, createReview, updateReview, deleteReview,
  googleReviewUrl, saveGoogleReviewUrl
};
