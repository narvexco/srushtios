#!/usr/bin/env node
/* Build-time generator for the website content manager.
   - adds data-cms / data-cms-img hooks to static text + images in index.html (idempotent)
   - writes js/site-content-registry.js (every editable text + image with defaults)

   Run: node scripts/build-content-registry.js
   Re-run after editing static copy in index.html or adding i18n/config keys. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* ------------------------------------------------------------------ helpers */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', middot: '\u00b7', copy: '\u00a9', rarr: '\u2192', larr: '\u2190' };
function decode(s) {
  return String(s == null ? '' : s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return Object.prototype.hasOwnProperty.call(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : m;
  });
}
function plain(s) { return decode(String(s || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim(); }
function snippet(s, n) { s = plain(s); return s.length > (n || 64) ? s.slice(0, (n || 64) - 1).trimEnd() + '\u2026' : s; }
function parseAttrs(tag) {
  const out = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m; const inner = tag.replace(/^<\s*\/?\s*[a-zA-Z0-9-]+/, '').replace(/\/?>$/, '');
  while ((m = re.exec(inner))) out[m[1].toLowerCase()] = m[2] != null ? m[2] : m[3] != null ? m[3] : m[4] != null ? m[4] : '';
  return out;
}
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
const SKIP_TAGS = new Set(['script', 'style', 'svg', 'noscript', 'template', 'head', 'title', 'meta', 'link']);
const SKIP_IDS = new Set(['loaderCount', 'loaderLabel', 'year', 'clkTime', 'clkTimeGhost', 'clkTitle', 'clkDesc', 'filmCount', 'hsPhaseTitle', 'hsPhaseText', 'loaderPct']);
const GROUP_BY_ID = {
  top: 'Hero', story: 'Story film', evening: 'Evening at the clinic', visit: 'Six steps', prp: 'PRP', follicle: 'Hair follicle',
  'hair-science': 'Hair science', services: 'Services', clinic: 'The clinic', faq: 'FAQ', contact: 'Contact',
  doctorProfileDialog: 'Doctor profile', bookingDialog: 'Booking', chatPanel: 'Chat assistant', siteHeader: 'Header & navigation',
  siteFooter: 'Footer', loader: 'Loader', mobileMenu: 'Header & navigation', profileDialog: 'Doctor profile', chat: 'Chat assistant'
};
const PREFIX_GROUPS = [
  ['a11y', 'Accessibility'], ['nav', 'Navigation'], ['header', 'Header & navigation'], ['lang', 'Language'], ['theme', 'Theme'],
  ['sound', 'Ambient sound'], ['cta', 'Buttons & links'], ['hero', 'Hero'], ['loader', 'Loader'], ['film', 'Story film'],
  ['journey', 'Journey'], ['about', 'About'], ['evening', 'Evening at the clinic'], ['six', 'Six steps'], ['prp', 'PRP'],
  ['follicle', 'Hair follicle'], ['fol', 'Hair follicle'], ['hs', 'Hair science'], ['hair', 'Hair science'], ['services', 'Services'],
  ['svc', 'Services'], ['clinic', 'The clinic'], ['gallery', 'Gallery'], ['gal', 'Gallery'], ['faq', 'FAQ'], ['contact', 'Contact'],
  ['booking', 'Booking'], ['f.', 'Booking form'], ['pass', 'Booking pass'], ['msg', 'Booking message'], ['chat', 'Chat assistant'],
  ['profile', 'Doctor profile'], ['footer', 'Footer'], ['whatsapp', 'WhatsApp'], ['ph', 'Placeholders'], ['sound', 'Ambient sound']
];
function i18nGroup(key) {
  const k = String(key);
  for (const [p, g] of PREFIX_GROUPS) if (k === p || k.startsWith(p + '.') || (p.endsWith('.') && k.startsWith(p))) return g;
  return 'Translations · ' + (k.split('.')[0] || 'other');
}
function jsStr(raw) { try { return vm.runInNewContext('(' + raw + ')'); } catch (e) { return raw.replace(/^['"]|['"]$/g, ''); } }

/* ------------------------------------------------------------------ 1. static HTML scan */
const htmlPath = 'index.html';
let html = read(htmlPath);
const bodyOpen = /<body[^>]*>/i.exec(html);
const bodyClose = html.lastIndexOf('</body>');
const b0 = bodyOpen.index + bodyOpen[0].length;
const b1 = bodyClose;

function parse(start, end) {
  const toks = [];
  let i = start, rawMode = null;
  while (i < end) {
    if (rawMode) {
      const re = new RegExp('</' + rawMode + '\\s*>', 'ig'); re.lastIndex = i;
      const m = re.exec(html); if (!m || m.index >= end) { toks.push({ type: 'text', start: i, end: end, raw: html.slice(i, end), rawText: true }); i = end; break; }
      if (m.index > i) toks.push({ type: 'text', start: i, end: m.index, raw: html.slice(i, m.index), rawText: true });
      rawMode = null; i = m.index; continue;
    }
    const ch = html[i];
    if (ch === '<') {
      if (html.startsWith('<!--', i)) { const e = html.indexOf('-->', i + 4); const endPos = e < 0 ? end : e + 3; toks.push({ type: 'comment', start: i, end: endPos, raw: html.slice(i, endPos) }); i = endPos; continue; }
      if (html[i + 1] === '!' || html[i + 1] === '?') { const e = html.indexOf('>', i); const endPos = e < 0 ? end : e + 1; toks.push({ type: 'comment', start: i, end: endPos, raw: html.slice(i, endPos) }); i = endPos; continue; }
      const close = /^<\s*\/\s*([a-zA-Z0-9-]+)/.exec(html.slice(i, i + 80));
      if (close) { const e = html.indexOf('>', i); const endPos = e < 0 ? end : e + 1; toks.push({ type: 'close', name: close[1].toLowerCase(), start: i, end: endPos, raw: html.slice(i, endPos) }); i = endPos; continue; }
      const open = /^<\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(html.slice(i, i + 80));
      if (open) {
        /* find the tag end, respecting quoted attribute values and inline <script> oddities */
        let j = i + 1, q = null;
        while (j < end) { const c = html[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') { j++; break; } j++; }
        const raw = html.slice(i, j); const name = open[1].toLowerCase();
        toks.push({ type: 'open', name, start: i, end: j, raw, attrs: parseAttrs(raw), selfClose: /\/\s*>$/.test(raw) });
        if (RAW.has(name) && !/\/\s*>$/.test(raw)) rawMode = name;
        i = j; continue;
      }
    }
    const next = html.indexOf('<', i + 1);
    const endPos = next < 0 || next > end ? end : next;
    toks.push({ type: 'text', start: i, end: endPos, raw: html.slice(i, endPos) });
    i = endPos;
  }
  return toks;
}

const toks = parse(b0, b1);
const root = { name: '#root', attrs: {}, children: [], textRuns: [], parent: null, skip: false };
const stack = [root];
for (const t of toks) {
  if (t.type === 'open') {
    const node = { name: t.name, attrs: t.attrs, start: t.start, tagEnd: t.end, raw: t.raw, children: [], textRuns: [], parent: stack[stack.length - 1], skip: false };
    stack[stack.length - 1].children.push(node);
    if (!VOID.has(t.name) && !t.selfClose) stack.push(node);
    t.node = node;
  } else if (t.type === 'close') {
    for (let k = stack.length - 1; k > 0; k--) { if (stack[k].name === t.name) { stack.length = k; break; } }
  } else if (t.type === 'text') {
    const p = stack[stack.length - 1];
    if (p && p !== root) p.textRuns.push(t);
  }
}

function markSkip(node, inherited) {
  const a = node.attrs || {};
  const id = a.id || '';
  const cls = a.class || '';
  const hasI18n = Object.keys(a).some((k) => k === 'data-i18n' || k === 'data-i18n-html' || k === 'data-i18n-aria' || k === 'data-i18n-ph' || k === 'data-i18n-placeholder');
  const blocked = !!inherited.blocked || node.name === '#root' ? false : false;
  node.blocked = node.name === '#root' ? false : (!!inherited.blocked || SKIP_TAGS.has(node.name) || Object.prototype.hasOwnProperty.call(a, 'data-cms-ignore'));
  node.skip = node.name === '#root' ? false : (!!inherited.skip || node.blocked || hasI18n || SKIP_IDS.has(id) || /(^|\s)clk-static(\s|$)/.test(cls) || a['aria-hidden'] === 'true');
  for (const c of node.children) markSkip(c, node);
}
markSkip(root, false);

function ownerGroup(node) {
  let cur = node;
  while (cur) {
    const id = cur.attrs && cur.attrs.id;
    if (id && GROUP_BY_ID[id]) return GROUP_BY_ID[id];
    cur = cur.parent;
  }
  /* fall back to nearest heading in the document order: search previous [data-i18n] in ancestors' text */
  cur = node;
  while (cur) {
    if (cur.attrs && cur.attrs.class) {
      const cls = cur.attrs.class;
      if (/\bsix\b/.test(cls)) return 'Six steps';
      if (/\bfilm-/.test(cls)) return 'Story film';
      if (/\bclk-/.test(cls)) return 'Evening at the clinic';
      if (/site-header|mobile-menu/.test(cls)) return 'Header & navigation';
      if (/^loader/.test(cls)) return 'Loader';
    }
    cur = cur.parent;
  }
  return 'Page copy';
}

const edits = []; /* {at, text} */
const fields = [];
/* Continue numbering after any keys already present so re-runs are idempotent. */
let htmlCount = 0, imgCount = 0;
(function scanExisting(node) {
  const a = node.attrs || {};
  if (a['data-cms'] && /^html-(\d+)$/.test(a['data-cms'])) htmlCount = Math.max(htmlCount, parseInt(a['data-cms'].slice(5), 10));
  if (a['data-cms-img'] && /^img-(\d+)$/.test(a['data-cms-img'])) imgCount = Math.max(imgCount, parseInt(a['data-cms-img'].slice(4), 10));
  for (const c of node.children || []) scanExisting(c);
})(root);
function htmlField(key, node, run) {
  const text = plain(run.raw);
  const group = ownerGroup(node);
  const label = snippet(text, 72) || (node.attrs['aria-label'] || node.name);
  fields.push({ key, type: 'text', group, label, def: text });
  return key;
}
function walk(node) {
  if (node.blocked) return;
  /* Images (editable even inside aria-hidden / decorative containers) */
  if (node.name === 'img') {
    const attrs = node.attrs;
    const src = decode(attrs.src || '');
    if (src) {
      const existing = attrs['data-cms-img'] && /^img-\d+$/.test(attrs['data-cms-img']) ? attrs['data-cms-img'] : '';
      const key = existing || ('img-' + (++imgCount));
      const group = ownerGroup(node.parent || node);
      const alt = decode(attrs.alt || '');
      const fname = src.split('/').pop();
      const label = snippet(alt, 60) || ('Image · ' + fname);
      if (!existing) {
        /* insert data-cms-img before > or /> */
        const tag = node.raw;
        const selfClose = /\/\s*>$/.test(tag);
        const insertAt = node.start + tag.length - (selfClose ? 2 : 1);
        edits.push({ at: insertAt, text: ' data-cms-img="' + key + '"' });
      }
      fields.push({ key, type: 'image', group, label, def: src, altKey: key + '.alt' });
      fields.push({ key: key + '.alt', type: 'text', group, label: 'Alt text · ' + (snippet(alt, 48) || fname), def: alt });
    }
  }
  /* Static texts */
  if (!node.skip && node.name !== 'img' && node.name !== '#root') {
    const runs = node.textRuns.filter((r) => /\p{L}/u.test(decode(r.raw)));
    if (runs.length) {
      const textOnly = node.children.length === 0 && runs.length === 1;
      if (textOnly) {
        const run = runs[0];
        if (node.textRuns.length === 1 && run.raw.trim() === run.raw) {
          const existing = node.attrs['data-cms'] && /^html-\d+$/.test(node.attrs['data-cms']) ? node.attrs['data-cms'] : '';
          if (existing) {
            htmlField(existing, node, run);
          } else {
            const key = 'html-' + (++htmlCount);
            htmlField(key, node, run);
            const tag = node.raw;
            const insertAt = node.start + tag.length - 1;
            edits.push({ at: insertAt, text: ' data-cms="' + key + '"' });
          }
          run.claimed = true;
        }
      }
    }
  }
  for (const c of node.children) walk(c);
}
walk(root);
/* mixed-content text runs: wrap unclaimed runs in a span */
function wrapMixed(node) {
  if (node.blocked) return;
  if (!node.skip) for (const r of node.textRuns) {
    if (r.claimed) continue;
    if (!/\p{L}/u.test(decode(r.raw))) continue;
    const key = 'html-' + (++htmlCount);
    const text = plain(r.raw);
    fields.push({ key, type: 'text', group: ownerGroup(node), label: snippet(text, 72) || node.name, def: text });
    const lead = (r.raw.match(/^\s*/) || [''])[0];
    const trail = (r.raw.match(/\s*$/) || [''])[0];
    const core = r.raw.slice(lead.length, r.raw.length - trail.length);
    edits.push({ at: r.start, text: lead + '<span data-cms="' + key + '">' + core + '</span>' + trail, length: r.end - r.start });
  }
  for (const c of node.children) wrapMixed(c);
}
wrapMixed(root);
/* drop edits inside skipped wrappers (mixed text inside aria-hidden was skipped before) */
edits.sort((a, b) => b.at - a.at);
for (const e of edits) {
  if (e.length) html = html.slice(0, e.at) + e.text + html.slice(e.at + e.length);
  else html = html.slice(0, e.at) + e.text + html.slice(e.at);
}
if (edits.length) fs.writeFileSync(path.join(ROOT, htmlPath), html, 'utf8');

/* ------------------------------------------------------------------ 2. i18n dictionaries */
const ctxI18n = {
  window: {}, document: { documentElement: {}, querySelectorAll: () => [], dispatchEvent() {}, addEventListener() {} },
  localStorage: { getItem() { return null; }, setItem() {} }, CustomEvent: function () {}, console
};
ctxI18n.window = ctxI18n;
vm.runInNewContext(read('js/i18n.js'), ctxI18n, { timeout: 1000 });
vm.runInNewContext(read('js/i18n-extra.js'), ctxI18n, { timeout: 1000 });
const dicts = ctxI18n.window.CS.i18n.dicts();
const LANGS = ['en', 'hi', 'mr'];
const allKeys = [];
for (const l of LANGS) for (const k of Object.keys(dicts[l] || {})) if (allKeys.indexOf(k) < 0) allKeys.push(k);
for (const k of allKeys) {
  const group = i18nGroup(k);
  for (const l of LANGS) {
    const v = dicts[l] && dicts[l][k] != null ? dicts[l][k] : '';
    if (l !== 'en' && v === '') continue; /* skip untranslated cells to keep the list meaningful */
    fields.push({ key: 'i18n:' + l + ':' + k, type: 'i18n', lang: l, group, label: k, def: String(v) });
  }
}

/* ------------------------------------------------------------------ 3. config.js content */
const ctxCfg = {}; ctxCfg.window = ctxCfg;
vm.runInNewContext(read('js/config.js'), ctxCfg, { timeout: 1000 });
const cfg = ctxCfg.window.CS_CONFIG || {};
function cfgText(p, label, group, type) {
  const parts = p.split('.'); let cur = cfg;
  for (const x of parts) cur = cur == null ? undefined : cur[x];
  const def = cur == null ? '' : String(cur);
  const v = plain(def);
  if (v.startsWith('[[') || v === '') return; /* unfilled placeholders stay visible but aren't useful content */
  fields.push({ key: 'cfg.' + p, type: type || 'text', path: p, group, label, def });
}
function cfgImage(p, label, group) {
  const parts = p.split('.'); let cur = cfg;
  for (const x of parts) cur = cur == null ? undefined : cur[x];
  fields.push({ key: 'cfg.' + p, type: 'image', path: p, group, label, def: cur ? String(cur) : '' });
}
const G_CLINIC = 'Clinic details & contact';
cfgText('clinic.name', 'Clinic name', G_CLINIC);
cfgText('clinic.doctor', 'Doctor name', G_CLINIC);
cfgText('clinic.credentials', 'Doctor credentials', G_CLINIC);
cfgText('clinic.role', 'Doctor role line', G_CLINIC);
cfgText('clinic.domain', 'Website domain (SEO)', G_CLINIC);
cfgText('clinic.whatsapp', 'WhatsApp number (digits, with country code)', G_CLINIC);
cfgText('clinic.phone', 'Phone number', G_CLINIC);
cfgText('clinic.email', 'Email', G_CLINIC);
cfgText('clinic.address', 'Clinic address', G_CLINIC, 'longtext');
cfgText('clinic.timings', 'OPD timings', G_CLINIC);
cfgText('clinic.mapUrl', 'Google Maps link', G_CLINIC);
cfgText('clinic.instagram', 'Instagram handle', G_CLINIC);
cfgText('clinic.instagramUrl', 'Instagram link', G_CLINIC);

const G_BRAND = 'Brand & portrait';
cfgImage('assets.cutout', 'Hero portrait image', G_BRAND);
if ((cfg.assets || {}).doctorPhoto && cfg.assets.doctorPhoto !== cfg.assets.cutout) cfgImage('assets.doctorPhoto', 'Doctor profile photo', G_BRAND);
const G_CLINIC_IMG = 'Clinic images';
cfgImage('assets.floorPlan', 'Real floor plan image (optional — replaces the illustrative 3D model)', G_CLINIC_IMG);
cfgImage('assets.holoModel', 'Illustrative 3D clinic model image', G_CLINIC_IMG);
cfgImage('assets.follicleImage', 'Illustrative follicle image (fallback)', G_CLINIC_IMG);
(cfg.assets && cfg.assets.gallery || []).forEach((g, i) => {
  cfgImage('assets.gallery.' + i + '.src', 'Gallery image ' + (i + 1) + ' (' + ((cfg.copy && cfg.copy.gallery && cfg.copy.gallery[i] && cfg.copy.gallery[i].label) || 'clinic') + ')', G_CLINIC_IMG);
  cfgText('assets.gallery.' + i + '.alt', 'Gallery image ' + (i + 1) + ' alt text', G_CLINIC_IMG);
});

const G_ABOUT = 'About & journey';
cfgText('copy.about.story', 'About story', G_ABOUT, 'longtext');
cfgText('copy.about.approach', 'Care approach', G_ABOUT, 'longtext');
(cfg.copy && cfg.copy.journey || []).forEach((j, i) => {
  cfgText('copy.journey.' + i + '.value', 'Journey entry ' + (i + 1), G_ABOUT);
  cfgText('copy.journey.' + i + '.meta', 'Journey entry ' + (i + 1) + ' detail', G_ABOUT);
});
const G_PRP = 'PRP steps';
(cfg.copy && cfg.copy.prp || []).forEach((p, i) => cfgText('copy.prp.' + i + '.caption', 'PRP step ' + (i + 1) + ' description', G_PRP, 'longtext'));
const G_SVC = 'Services';
(cfg.copy && cfg.copy.services || []).forEach((s, i) => {
  cfgText('copy.services.' + i + '.name', 'Service ' + (i + 1) + ' name', G_SVC);
  cfgText('copy.services.' + i + '.summary', 'Service ' + (i + 1) + ' summary', G_SVC, 'longtext');
  cfgImage('copy.services.' + i + '.image', 'Service ' + (i + 1) + ' image', G_SVC);
  cfgText('copy.services.' + i + '.imageAlt', 'Service ' + (i + 1) + ' image alt text', G_SVC);
});
const G_GAL = 'Clinic gallery';
(cfg.copy && cfg.copy.gallery || []).forEach((g, i) => {
  cfgText('copy.gallery.' + i + '.label', 'Gallery tile ' + (i + 1) + ' label', G_GAL);
  cfgText('copy.gallery.' + i + '.placeholder', 'Gallery tile ' + (i + 1) + ' placeholder', G_GAL);
});
const G_FAQ = 'FAQ';
(cfg.copy && cfg.copy.faq || []).forEach((f, i) => {
  cfgText('copy.faq.' + i + '.q', 'FAQ ' + (i + 1) + ' question', G_FAQ);
  cfgText('copy.faq.' + i + '.a', 'FAQ ' + (i + 1) + ' answer', G_FAQ, 'longtext');
});
const LABELS = {
  meetDoctor: 'Label · Meet the doctor chip', illustrative: 'Label · Illustrative stock photo tag',
  illustrativeVisual: 'Label · Illustrative visual tag', illustrativeNotClinic: 'Label · Not Srushti Clinic tag',
  reviewsEyebrow: 'Label · Reviews eyebrow', reviewsTitle: 'Label · Reviews heading'
};
Object.keys(LABELS).forEach((l) => cfgText('copy.labels.' + l, LABELS[l], G_SVC));

/* ------------------------------------------------------------------ 4. special dynamic content */
/* Evening clock stages (js/cinema.js CLOCK array) */
const cinema = read('js/cinema.js');
const clockMatch = /var CLOCK = (\[[\s\S]*?\n  \]);/.exec(cinema);
let clockDefaults = [];
if (clockMatch) { try { clockDefaults = vm.runInNewContext('(' + clockMatch[1] + ')', {}, { timeout: 1000 }); } catch (e) { console.error('clock parse failed', e.message); } }
clockDefaults.forEach((c, i) => {
  fields.push({ key: 'clock.' + i + '.title', type: 'text', group: 'Evening at the clinic', label: 'Stage ' + (i + 1) + ' (' + c.time + ') title', def: String(c.title || '') });
  fields.push({ key: 'clock.' + i + '.desc', type: 'longtext', group: 'Evening at the clinic', label: 'Stage ' + (i + 1) + ' (' + c.time + ') description', def: String(c.desc || '') });
});
/* Hair growth cycle tabs (inline data in index.html) */
const hsKeys = ['anagen', 'catagen', 'telogen'];
const HS_NAMES = { anagen: 'Anagen (growth)', catagen: 'Catagen (transition)', telogen: 'Telogen (rest)' };
hsKeys.forEach((k) => {
  const re = new RegExp(k + ":\\s*\\{\\s*w:\\s*'[^']*',\\s*title:\\s*('(?:[^'\\\\]|\\\\.)*'),\\s*text:\\s*('(?:[^'\\\\]|\\\\.)*')");
  const m = re.exec(html);
  if (!m) return;
  fields.push({ key: 'hs.' + k + '.title', type: 'text', group: 'Hair growth cycle', label: HS_NAMES[k] + ' title', def: jsStr(m[1]) });
  fields.push({ key: 'hs.' + k + '.text', type: 'longtext', group: 'Hair growth cycle', label: HS_NAMES[k] + ' description', def: jsStr(m[2]) });
});
/* SEO / social meta */
function headMeta(pattern) { const m = pattern.exec(html); return m ? decode(m[1]).trim() : ''; }
fields.push({ key: 'seo.title', type: 'text', group: 'SEO & social sharing', label: 'Browser tab title', def: headMeta(/<title>([\s\S]*?)<\/title>/i) });
fields.push({ key: 'seo.description', type: 'longtext', group: 'SEO & social sharing', label: 'Search description', def: headMeta(/<meta\s+name="description"\s+content="([^"]*)"/i) });
fields.push({ key: 'seo.ogTitle', type: 'text', group: 'SEO & social sharing', label: 'Social share title', def: headMeta(/<meta\s+property="og:title"\s+content="([^"]*)"/i) });
fields.push({ key: 'seo.ogDescription', type: 'longtext', group: 'SEO & social sharing', label: 'Social share description', def: headMeta(/<meta\s+property="og:description"\s+content="([^"]*)"/i) });

/* ------------------------------------------------------------------ 5. write registry */
const groups = [];
for (const f of fields) if (groups.indexOf(f.group) < 0) groups.push(f.group);
const out = '/* AUTO-GENERATED by scripts/build-content-registry.js — do not edit by hand. */\n' +
  'window.CS_CONTENT_REGISTRY = ' + JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), groups, fields }, null, 0) + ';\n';
fs.writeFileSync(path.join(ROOT, 'js', 'site-content-registry.js'), out, 'utf8');
console.log('Registry written: ' + fields.length + ' fields, ' + groups.length + ' groups (' + htmlCount + ' static texts, ' + imgCount + ' images).');
const counts = {};
for (const f of fields) counts[f.type] = (counts[f.type] || 0) + 1;
console.log(counts);
