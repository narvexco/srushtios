/* Click Srushti — website content overrides (Admin → Settings → Website content).
   Text and image overrides are validated against the generated registry
   (js/site-content-registry.js) and stored in the site_content table. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { db, nowIso, logAudit, ROOT } = require('./db');

const REGISTRY_FILE = path.join(ROOT, 'js', 'site-content-registry.js');
const CONTENT_DIR = path.join(ROOT, 'assets', 'content');
const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_TEXT = 4000;
const MAX_LONG = 12000;

let cache = { mtimeMs: 0, map: null };

function registryMap() {
  let st;
  try { st = fs.statSync(REGISTRY_FILE); } catch (e) { return new Map(); }
  if (cache.map && cache.mtimeMs === st.mtimeMs) return cache.map;
  try {
    const ctx = {};
    ctx.window = ctx;
    vm.runInNewContext(fs.readFileSync(REGISTRY_FILE, 'utf8'), ctx, { timeout: 2000 });
    const reg = ctx.CS_CONTENT_REGISTRY || {};
    const map = new Map();
    (reg.fields || []).forEach((f) => { if (f && typeof f.key === 'string') map.set(f.key, f); });
    cache = { mtimeMs: st.mtimeMs, map };
    return map;
  } catch (e) {
    console.error('[content registry]', e && e.message || e);
    return new Map();
  }
}

function all() {
  const rows = db.prepare('SELECT key, value FROM site_content ORDER BY key').all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function publicPayload() {
  const content = all();
  return { ok: true, content: content, count: Object.keys(content).length };
}

function cleanString(value, max, multiline) {
  let s = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
  if (!multiline) s = s.replace(/[\r\n]+/g, ' ');
  s = s.replace(/\u0000/g, '');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)) return null;
  if (s.length > max) return null;
  return s;
}

function validImagePath(src) {
  return /^(?:assets|public)\/[A-Za-z0-9._/-]+$/.test(src) && src.indexOf('..') === -1 && src.indexOf('//') === -1;
}

/* body: { changes: { key: value|null|'' } } — empty value removes the override (falls back to built-in copy). */
function save(body, actor, ip) {
  const changes = body && body.changes && typeof body.changes === 'object' && !Array.isArray(body.changes) ? body.changes : null;
  if (!changes) return { ok: false, error: 'Send { changes: { key: value } }.' };
  const map = registryMap();
  const keys = Object.keys(changes);
  if (!keys.length) return { ok: false, error: 'No changes to save.' };
  if (keys.length > 200) return { ok: false, error: 'Too many changes in one request (max 200).' };
  const ops = [];
  for (const key of keys) {
    const field = map.get(key);
    if (!field) return { ok: false, error: 'Unknown content field: ' + key.slice(0, 80) };
    const raw = changes[key];
    if (raw === null || raw === undefined || raw === '') { ops.push({ key, value: null }); continue; }
    if (typeof raw !== 'string') return { ok: false, error: 'Value for ' + key + ' must be text.' };
    if (field.type === 'image') {
      const src = raw.trim();
      if (src === '') { ops.push({ key, value: null }); continue; }
      if (!validImagePath(src)) return { ok: false, error: 'Image path for ' + key + ' must be a local file under assets/ or public/.' };
      ops.push({ key, value: src });
      continue;
    }
    const max = field.type === 'longtext' ? MAX_LONG : MAX_TEXT;
    const value = cleanString(raw, max, field.type === 'longtext');
    if (value === null) return { ok: false, error: 'Text for ' + key + ' is too long or contains unsupported characters.' };
    if (/^\[\[.*\]\]$/.test(value.trim())) return { ok: false, error: 'Replace the [[placeholder]] in ' + key + ' with real copy before saving.' };
    ops.push({ key, value: value === '' ? null : value });
  }
  const now = nowIso();
  const del = db.prepare('DELETE FROM site_content WHERE key = ?');
  const put = db.prepare('INSERT INTO site_content(key, value, updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at');
  let n = 0;
  for (const op of ops) {
    if (op.value === null) del.run(op.key);
    else put.run(op.key, op.value, now);
    n++;
  }
  logAudit(actor || 'admin', 'site_content.update', 'site_content', '', ops.map((o) => o.key + (o.value === null ? ' (reset)' : '')).join(', ').slice(0, 400), ip);
  return { ok: true, changed: n };
}

/* Upload a website image. Magic-byte validated, stored under assets/content/. */
function saveImage(mime, buffer, actor, ip) {
  const extByMime = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  const ext = extByMime[mime];
  if (!ext) return { ok: false, status: 415, error: 'Choose a PNG, JPG or WebP image.' };
  if (!buffer || !buffer.length) return { ok: false, status: 400, error: 'Empty upload.' };
  if (buffer.length > MAX_IMAGE) return { ok: false, status: 413, error: 'Image must be 8 MB or smaller.' };
  const valid = mime === 'image/png' ? buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : mime === 'image/jpeg' ? buffer.length > 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[buffer.length - 2] === 255 && buffer[buffer.length - 1] === 217
    : buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) return { ok: false, status: 415, error: 'The uploaded file does not match its image type.' };
  fs.mkdirSync(CONTENT_DIR, { recursive: true });
  const filename = 'cms-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(CONTENT_DIR, filename), buffer, { flag: 'wx' });
  logAudit(actor || 'admin', 'site_content.image', 'site_content', filename, mime + ' · ' + buffer.length + ' bytes', ip);
  return { ok: true, url: 'assets/content/' + filename };
}

module.exports = { registryMap, all, publicPayload, save, saveImage };
