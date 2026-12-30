/* Click Srushti — Srushti Assistant brain (server side, no external AI keys needed).
   • Checks LIVE free slots from SQLite (OPD 6–10 PM, one booking per slot).
   • Books a REQUEST (never "confirmed") and notifies the clinic (outbox / WhatsApp Cloud API).
   • Answers only approved topics: slots, booking, timings, location hand-off, contact.
   • Refuses medical advice / unconfirmed pricing and forwards the question to the clinic. */
'use strict';

const crypto = require('crypto');
const { db, nowIso, siteConfig } = require('./db');
const slots = require('./slots');
const appts = require('./appointments');
const wa = require('./whatsapp');

const MAX_MSG = 400;

/* ---------- tiny trilingual phrase helper ---------- */
function L(lang, en, hi, mr) { return lang === 'hi' ? hi : lang === 'mr' ? mr : en; }
function normLang(l) { return l === 'hi' || l === 'mr' ? l : 'en'; }
function prettyDate(dateStr, lang) {
  return slots.prettyDate(dateStr, lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN');
}
const REASON = {
  en: { holiday: 'a clinic holiday', weekly_off: 'a weekly off', past: 'already passed', far: 'more than a month away', invalid: 'not a valid date' },
  hi: { holiday: 'क्लिनिक की छुट्टी', weekly_off: 'साप्ताहिक अवकाश', past: 'बीत चुकी है', far: 'एक महीने से आगे', invalid: 'मान्य तारीख नहीं' },
  mr: { holiday: 'क्लिनिकची सुट्टी', weekly_off: 'साप्ताहिक सुट्टी', past: 'उलटून गेली आहे', far: 'महिन्यापेक्षा पुढे', invalid: 'वैध तारीख नाही' }
};

/* ---------- date / time parsing ---------- */
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const WEEKDAYS = [
  /sunday|ravivar|रविवार|रवि/i, /monday|somvar|सोमवार|सोम/i, /tuesday|mangalvar|मंगळवार|मंगलवार|मंगळ/i,
  /wednesday|budhvar|बुधवार|बुध/i, /thursday|guruvar|गुरुवार|गुरूवार|गुरु/i, /friday|shukravar|शुक्रवार|शुक्र/i, /saturday|shanivar|शनिवार|शनि/i
];

function parseDate(text, lang) {
  const s = String(text || '').toLowerCase();
  const now = slots.istNow();
  const [cy, cm, cd] = now.date.split('-').map(Number);
  let m;
  if ((m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s))) {
    return slots.isDateStr(m[1] + '-' + m[2] + '-' + m[3]) ? m[1] + '-' + m[2] + '-' + m[3] : null;
  }
  if ((m = /\b(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\b/.exec(s))) {
    const d = parseInt(m[1], 10), mo = parseInt(m[2], 10);
    let y = m[3] ? parseInt(m[3], 10) : cy; if (y < 100) y += 2000;
    let cand = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    if (!slots.isDateStr(cand)) return null;
    if (!m[3] && cand < now.date) { y += 1; cand = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
    return cand;
  }
  if ((m = /\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s*)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/.exec(s)) ||
      (m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s))) {
    let d, mo;
    if (/^\d/.test(m[1])) { d = parseInt(m[1], 10); mo = MONTHS[m[2].slice(0, 3)]; }
    else { mo = MONTHS[m[1].slice(0, 3)]; d = parseInt(m[2], 10); }
    if (!d || !mo || d > 31) return null;
    let cand = cy + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    if (!slots.isDateStr(cand)) return null;
    if (cand < now.date) cand = (cy + 1) + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    return slots.isDateStr(cand) ? cand : null;
  }
  if (/\b(today|aaj|आज|आजच|आजचा)\b|आज/.test(s)) return now.date;
  if (/\b(tomorrow|kal|कल|उद्या|उद्या)\b|उद्या|कल\b/.test(s)) return slots.addDays(now.date, 1);
  if (/\b(day after|parso|परसों|परवा)\b|परसों|परवा/.test(s)) return slots.addDays(now.date, 2);
  for (let i = 0; i < 7; i++) {
    if (WEEKDAYS[i].test(s)) {
      const delta = (i - now.weekday + 7) % 7;
      return slots.addDays(now.date, delta === 0 ? 0 : delta);
    }
  }
  return null;
}

function parseTime(text) {
  const s = String(text || '').toLowerCase();
  let h = null, mi = 0, explicit = false;
  let m = /(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm)?/.exec(s);
  if (m) { h = parseInt(m[1], 10); mi = parseInt(m[2], 10); explicit = true; if (m[3] === 'pm') { if (h < 12) h += 12; } else if (m[3] === 'am') { if (h === 12) h = 0; } }
  if (h == null) {
    m = /(\d{1,2})\s*(am|pm|o'?clock|baje|baj|वाजता|वाजले|वागता)/.exec(s);
    if (m) { h = parseInt(m[1], 10); explicit = true; if (m[2] === 'pm' && h < 12) h += 12; if (m[2] === 'am' && h === 12) h = 0; }
  }
  if (h == null) {
    m = /\b(\d{1,2})\b/.exec(s.replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\b\d{1,2}[\/\-.]\d{1,2}\b/g, ' '));
    if (m) { h = parseInt(m[1], 10); explicit = true; }
  }
  if (h == null || isNaN(h) || mi > 59) return null;
  /* OPD is evening: 1–10 without am/pm are read as PM (6 → 18:00, 8:30 → 20:30) */
  if (h >= 1 && h <= 10) h += 12;
  if (h > 23) return null;
  return { time: String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0'), h: h, explicit: explicit };
}

/* ---------- slot formatting ---------- */
function slotListText(info, lang) {
  const free = info.slots.filter((x) => x.available).map((x) => x.label);
  return free.join(', ');
}
function dayLine(dateStr, lang) {
  const info = slots.dayInfo(dateStr, { skipNext: true });
  const label = prettyDate(dateStr, lang) + (dateStr === slots.istNow().date ? L(lang, ' (today)', ' (आज)', ' (आज)') : '');
  if (info.closed) return { date: dateStr, label: label, free: 0, text: label + ' — ' + L(lang, 'closed', 'बंद', 'बंद') };
  const free = info.slots.filter((x) => x.available);
  if (!free.length) return { date: dateStr, label: label, free: 0, text: label + ' — ' + L(lang, 'no free slots', 'कोई स्लॉट खाली नहीं', 'कोणताही स्लॉट मोकळा नाही') };
  return { date: dateStr, label: label, free: free.length, text: label + ' — ' + free.map((x) => x.label).join(', ') };
}
function upcomingSlotLines(lang, count) {
  const now = slots.istNow();
  const lines = [];
  for (let i = 0; i < 10 && lines.length < (count || 2); i++) {
    const d = slots.addDays(now.date, i);
    const info = slots.dayInfo(d, { skipNext: true });
    if (!info.closed && info.freeCount > 0) lines.push(dayLine(d, lang));
  }
  return lines;
}

/* ---------- state ---------- */
function loadSession(sessionId) {
  if (sessionId) {
    const row = db.prepare('SELECT * FROM chat_sessions WHERE id = ?').get(sessionId);
    if (row) { try { return { id: sessionId, state: JSON.parse(row.state || '{}') }; } catch (e) { return { id: sessionId, state: {} }; } }
  }
  const id = sessionId || ('web-' + crypto.randomBytes(8).toString('hex'));
  db.prepare('INSERT INTO chat_sessions(id, state, created_at, updated_at) VALUES(?,?,?,?)').run(id, '{}', nowIso(), nowIso());
  return { id, state: {} };
}
function saveSession(id, state) {
  db.prepare('UPDATE chat_sessions SET state = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(state || {}), nowIso(), id);
}
function logMsg(sessionId, role, body, apptId) {
  db.prepare('INSERT INTO messages(session_id, appointment_id, role, body, created_at) VALUES(?,?,?,?,?)')
    .run(sessionId, apptId || null, role, String(body).slice(0, 1000), nowIso());
}

/* ---------- intents ---------- */
const RX = {
  book: /\b(book|booking|appoint|appointment|reserve|schedule|slot\s*book|बुक|अपॉइंट|अपॉइंटमेंट|बुकिंग|तारीख|वेळ बुक)\b|बुक|अपॉइंट|आपॉइंट/i,
  slots: /\b(available|availability|free|slots?|vacant|openings?|kitni jagah|khali|khali hai|seats?)\b|उपलब्ध|रिक्त|खाली|मोकळ|जागा|स्लॉट/i,
  timings: /\b(timings?|time|hours?|open|close|closing|opd|what time|kab tak|kab se|kitne baje)\b|समय|टाइम|कब|कितने बजे|वेळ|कधी|किती वाजता|उघड|बंद/i,
  location: /\b(where|location|address|map|direction|directions|reach|how to come|clinic address)\b|पता|पत्ता|कहाँ|कुठे|ठिकाण|नकाशा|मॅप/i,
  profile: /\b(doctor profile|about (the )?doctor|doctor'?s (degree|qualification|experience|speciali[sz]ation)|qualifications?|experience|speciali[sz]ation|degree|who is (the )?doctor|dr\.? sejal)\b|डॉक्टर की (जानकारी|डिग्री|योग्यता)|डॉक्टरचा (परिचय|अनुभव|पदवी)/i,
  human: /\b(talk|call|whatsapp|contact|phone|number|human|staff|person|someone|reception|dr\.?|doctor se|baat)\b|संपर्क|फोन|बात|बोल|नंबर|डॉक्टर|बोला|फोन नंबर/i,
  reschedule: /\b(reschedul\w*|cancel\w*|postpone|change (my |the )?appointment|prepone|shift)\b|रद्द|बदल|कॅन्सल|पुन्हा वेळ|मुलभूत बदल/i,
  medical: /\b(hair\s*fall|hairfall|hair\s*loss|hair\s*thin\w*|bald\w*|dandruff|itch\w*|scalp|alopecia|patch\w*|medicine|tablet|tablets|dose|dosage|side[\s-]*effects?|pregnan\w*|safe|breastfeed\w*|cure|result\w*|treat\w*|therapy|transplant|minoxidil|finasteride|biotin|oil|shampoo|serum|injection|growth|regrow\w*|dos|don'?t|dont)\b|गर्भ|दवा|गोळी|इलाज|परिणाम|ट्रीटमेंट|केस झड़|बाल झड़|डैंड्रफ|खुजली|साइड इफेक्ट|औषध|गर्भवती/i,
  price: /\b(cost|price|prices|fees?|charge\w*|rate|package|how much|kitna|kitne paise|kharcha)\b|कीमत|किंमत|फीस|शुल्क|कितने पैसे|किती पैसे|किती रुपये|खर्च|रेट/i,
  prp: /\b(prp|platelet|plasma)\b/i,
  greet: /^(hi+|hello+|hey+|namaste|namaskar|good (morning|evening|afternoon))\b|नमस्ते|नमस्कार|हॅलो|हाय|हैलो/i,
  thanks: /\b(thanks?|thank you|thanx|dhanyavad|shukriya)\b|धन्यवाद|आभार|शुक्रिया/i,
  restart: /\b(cancel|stop|reset|start over|never ?mind|quit|exit)\b|रद्द करो|बंद करो|रद्द|थांब|रद्द करा/i,
  yes: /^(yes|yeah|yep|ok|okay|sure|haan|ha|ji|thik|theek|हाँ|हां|जी|हो|होय)\b/i,
  no: /^(no|nope|nahi|nahin|नहीं|नको)\b/i
};

function isQuestionLike(s) {
  return /\?|\b(what|why|how|when|where|which|kaise|kya|kyun|kab|kahan|क्या|कैसे|कब|कहाँ|कुठे|कसे|का|कधी)\b/i.test(s);
}

/* ---------- reply builders ---------- */
function waInfo() {
  const cfg = siteConfig();
  const c = cfg.clinic || {};
  const digits = wa.toWaNumber(c.whatsapp || '918421441704');
  const phone = c.phone || ('+91 ' + digits.slice(-10, -5) + ' ' + digits.slice(-5));
  return { digits, phone: phone, wa: 'https://wa.me/' + digits };
}
function actionSet(list) { return list; }

function bookStartReply(lang, extra) {
  const text = L(lang,
    'Tell us when you are generally available. The clinic will check the diary and choose an open consultation time. Tap “Request a consultation” to send your availability.',
    'आप आम तौर पर कब उपलब्ध हैं, यह बताएं। क्लिनिक डायरी देखकर खाली परामर्श समय चुनेगा। अपना समय भेजने के लिए “परामर्श का अनुरोध करें” दबाएं।',
    'तुम्ही साधारणपणे कधी उपलब्ध आहात ते सांगा. क्लिनिक डायरी पाहून मोकळा सल्ला वेळ निवडेल. तुमची वेळ पाठवण्यासाठी “सल्ला विनंती करा” दाबा.');
  return { text: extra ? text + '\n\n' + extra : text, actions: ['form', 'human', 'whatsapp'] };
}

function availabilityReply(text, lang) {
  if (!slots.policy().configured) {
    return {
      text: L(lang,
        'The clinic’s online calendar is being set up. Please contact the clinic on WhatsApp to check available dates and times.',
        'क्लिनिक का ऑनलाइन कैलेंडर सेट किया जा रहा है। उपलब्ध तारीख और समय जानने के लिए कृपया क्लिनिक को WhatsApp करें।',
        'क्लिनिकचे ऑनलाइन कॅलेंडर सेट केले जात आहे. उपलब्ध तारीख आणि वेळ जाणून घेण्यासाठी कृपया क्लिनिकला WhatsApp करा.'),
      actions: ['human', 'whatsapp']
    };
  }
  const now = slots.istNow();
  const parsed = parseDate(text, lang);
  if (parsed) {
    const info = slots.dayInfo(parsed, { skipNext: true });
    const line = dayLine(parsed, lang);
    if (info.closed) {
      const next = slots.findNextAvailableDate(parsed, 10) || slots.findNextAvailableDate(now.date, 10);
      const nextTxt = next ? '\n' + L(lang, 'Next available:', 'अगली उपलब्ध तारीख:', 'पुढील उपलब्ध तारीख:') + ' ' + dayLine(next, lang).text : '';
      return {
        text: L(lang, 'The clinic is closed on ' + line.label + '.', 'क्लिनिक ' + line.label + ' को बंद है।', 'क्लिनिक ' + line.label + ' रोजी बंद आहे.') + nextTxt + '\n\n' + L(lang, 'Reply BOOK to request a slot.', 'स्लॉट का अनुरोध करने के लिए BOOK लिखें।', 'स्लॉटची विनंती करण्यासाठी BOOK लिहा.'),
        actions: ['book', 'human']
      };
    }
    if (!info.freeCount) {
      const next = slots.findNextAvailableDate(slots.addDays(parsed, 1), 10);
      return {
        text: line.text + '\n' + (next ? L(lang, 'Next available:', 'अगली उपलब्ध तारीख:', 'पुढील उपलब्ध तारीख:') + ' ' + dayLine(next, lang).text : '') + '\n\n' + L(lang, 'Reply BOOK to request a slot.', 'स्लॉट का अनुरोध करने के लिए BOOK लिखें।', 'स्लॉटची विनंती करण्यासाठी BOOK लिहा.'),
        actions: ['book', 'human']
      };
    }
    return {
      text: L(lang, 'Free slots on ', 'खाली स्लॉट — ', 'मोकळे स्लॉट — ') + line.text + '\n\n' + L(lang, 'Reply BOOK (or tap the button) and I will reserve one for you — the clinic confirms every appointment.', 'BOOK लिखें (या बटन दबाएँ) और मैं आपके लिए एक स्लॉट का अनुरोध भेज दूँगा — हर अपॉइंटमेंट की पुष्टि क्लिनिक करता है।', 'BOOK लिहा (किंवा बटण दाबा) आणि मी तुमच्यासाठी एक स्लॉटची विनंती पाठवतो — प्रत्येक अपॉइंटमेंट क्लिनिक निश्चित करते.'),
      actions: ['book', 'timings', 'human']
    };
  }
  const lines = upcomingSlotLines(lang, 3);
  const head = L(lang, 'Here are the live free slots:', 'ये रहे लाइव खाली स्लॉट:', 'हे लाइव्ह मोकळे स्लॉट आहेत:');
  return {
    text: head + '\n' + (lines.length ? lines.map((l) => '• ' + l.text).join('\n') : '• ' + L(lang, 'None in the next 10 days.', 'अगले 10 दिनों में कोई नहीं।', 'पुढील 10 दिवसांत काही नाही.')) + '\n\n' + L(lang, 'Reply BOOK to request one, or send a date like 28 Dec.', 'अनुरोध के लिए BOOK लिखें, या 28 Dec जैसी तारीख भेजें।', 'विनंतीसाठी BOOK लिहा, किंवा 28 Dec अशी तारीख पाठवा.'),
    actions: ['book', 'human']
  };
}

function timingsReply(lang) {
  const p = slots.policy();
  const start = slots.fmt12(p.startMin), end = slots.fmt12(p.endMin);
  const lines = upcomingSlotLines(lang, 1);
  if (!p.configured) {
    return {
      text: L(lang,
        'OPD timings: ' + start + ' – ' + end + ' (evening). Online booking days are still being set up; please contact the clinic to check availability.',
        'OPD समय: ' + start + ' – ' + end + ' (शाम)। ऑनलाइन बुकिंग के दिन सेट किए जा रहे हैं; उपलब्धता जानने के लिए कृपया क्लिनिक से संपर्क करें।',
        'OPD वेळ: ' + start + ' – ' + end + ' (संध्याकाळ). ऑनलाइन बुकिंगचे दिवस सेट केले जात आहेत; उपलब्धता जाणून घेण्यासाठी कृपया क्लिनिकशी संपर्क साधा.'),
      actions: ['human', 'whatsapp']
    };
  }
  return {
    text: L(lang,
      'OPD timings: ' + start + ' – ' + end + ' (evening). The doctor sees patients until the last patient is attended. Online slots are every ' + p.step + ' minutes' + (lines[0] ? '.\n\nNext free slots — ' + lines[0].text : '.'),
      'OPD समय: ' + start + ' – ' + end + ' (शाम)। डॉक्टर तब तक मरीज़ देखती हैं जब तक आखिरी मरीज़ आता है। ऑनलाइन स्लॉट हर ' + p.step + ' मिनट पर हैं' + (lines[0] ? '।\n\nअगले खाली स्लॉट — ' + lines[0].text : '।'),
      'OPD वेळ: ' + start + ' – ' + end + ' (संध्याकाळ). शेवटचा रुग्ण येईपर्यंत डॉक्टर रुग्ण पाहतात. ऑनलाइन स्लॉट दर ' + p.step + ' मिनिटांनी आहेत' + (lines[0] ? '.\n\nपुढील मोकळे स्लॉट — ' + lines[0].text : '.')) + '\n\n' + L(lang, 'Reply BOOK to request a slot.', 'स्लॉट का अनुरोध करने के लिए BOOK लिखें।', 'स्लॉटची विनंती करण्यासाठी BOOK लिहा.'),
    actions: ['book', 'slots', 'human']
  };
}

function locationReply(lang) {
  const cfg = siteConfig();
  const addr = cfg.clinic && cfg.clinic.address ? String(cfg.clinic.address) : '';
  const real = addr && !/\[\[/.test(addr);
  return {
    text: real ? L(lang, 'Clinic address: ' + addr, 'क्लिनिक का पता: ' + addr, 'क्लिनिकचा पत्ता: ' + addr)
      : L(lang, 'The full clinic address and location pin are shared on WhatsApp by the clinic. Tap "WhatsApp clinic" below and the team will send you the exact location and directions.',
        'क्लिनिक का पूरा पता और लोकेशन पिन क्लिनिक WhatsApp पर भेजता है। नीचे "WhatsApp क्लिनिक" दबाएँ, टीम आपको सही लोकेशन और रास्ता भेज देगी।',
        'क्लिनिकचा पूर्ण पत्ता आणि लोकेशन पिन क्लिनिक WhatsApp वर पाठवते. खाली "WhatsApp क्लिनिक" दाबा, टीम तुम्हाला नेमके ठिकाण आणि रस्ता पाठवेल.'),
    actions: ['whatsapp', 'human', 'book']
  };
}
function humanReply(lang) {
  const w = waInfo();
  return {
    text: L(lang, 'You can reach the clinic directly on WhatsApp or call ' + w.phone + '. The clinic replies during OPD hours.',
      'आप क्लिनिक से सीधे WhatsApp पर या ' + w.phone + ' पर कॉल करके बात कर सकते हैं। क्लिनिक OPD समय में जवाब देता है।',
      'तुम्ही क्लिनिकशी थेट WhatsApp वर किंवा ' + w.phone + ' वर कॉल करून बोलू शकता. क्लिनिक OPD वेळेत उत्तर देते.'),
    actions: ['whatsapp', 'call', 'book']
  };
}
function profileReply(lang) {
  const cfg = siteConfig();
  const c = cfg.clinic || {};
  const settings = Object.fromEntries(db.prepare("SELECT key, value FROM settings WHERE key LIKE 'doctor_profile_%'").all().map((r) => [r.key, r.value]));
  const lines = [];
  const name = settings.doctor_profile_name || c.doctor || 'Dr. Sejal More';
  const fields = [
    ['Degree', settings.doctor_profile_degree || c.credentials || ''],
    ['Specialisation', settings.doctor_profile_specialization || ''],
    ['Experience', settings.doctor_profile_experience || ''],
    ['Qualifications', settings.doctor_profile_qualifications || ''],
    ['Areas of focus', settings.doctor_profile_focus_areas || ''],
    ['Care approach', settings.doctor_profile_approach || '']
  ];
  for (const [label, value] of fields) if (value) lines.push(label + ': ' + value);
  const intro = L(lang, 'I’m the clinic assistant, not the doctor. Here is the profile information the clinic has published for ' + name + ':',
    'मैं क्लिनिक असिस्टेंट हूँ, डॉक्टर नहीं। क्लिनिक ने ' + name + ' के बारे में ये जानकारी प्रकाशित की है:',
    'मी क्लिनिक असिस्टंट आहे, डॉक्टर नाही. क्लिनिकने ' + name + ' यांच्याबद्दल ही माहिती दिली आहे:');
  const detail = lines.length ? '\n' + lines.join('\n') : L(lang, '\nThe clinic has not added more verified profile details yet.', '\nक्लिनिक ने अभी और सत्यापित जानकारी नहीं जोड़ी है।', '\nक्लिनिकने अजून अधिक पडताळलेली माहिती दिलेली नाही.');
  return { text: intro + detail + L(lang, '\n\nTap “Meet the doctor” on the portrait for the full profile. For medical advice, please contact the clinic directly.', '\n\nपूरी जानकारी के लिए फोटो पर “Meet the doctor” दबाएँ। चिकित्सा सलाह के लिए क्लिनिक से सीधे बात करें।', '\n\nसंपूर्ण माहितीसाठी फोटोवरील “Meet the doctor” दाबा. वैद्यकीय सल्ल्यासाठी क्लिनिकशी थेट संपर्क करा.'), actions: ['human', 'book'] };
}
function fallbackReply(lang) {
  return {
    text: L(lang, 'I can help with appointment requests, live free slots, OPD timings and reaching the clinic. I cannot give medical advice. For anything else, please message the clinic on WhatsApp.',
      'मैं अपॉइंटमेंट अनुरोध, लाइव खाली स्लॉट, OPD समय और क्लिनिक से संपर्क में मदद कर सकता हूँ। मैं मेडिकल सलाह नहीं दे सकता। बाकी किसी भी बात के लिए क्लिनिक को WhatsApp पर संदेश भेजें।',
      'मी अपॉइंटमेंट विनंती, लाइव्ह मोकळे स्लॉट, OPD वेळ आणि क्लिनिकशी संपर्कात मदत करू शकतो. मी वैद्यकीय सल्ला देऊ शकत नाही. इतर कशासाठीही क्लिनिकला WhatsApp वर संदेश पाठवा.'),
    actions: ['book', 'timings', 'whatsapp']
  };
}

/* ---------- booking flow ---------- */
function concernFromText(s) {
  if (/\bprp\b|platelet|plasma/i.test(s)) return 'prp';
  if (/\bhair|baal|बाल|केस/i.test(s)) return 'hair';
  return 'other';
}

async function finishChatBooking(session, state, draft, lang, meta) {
  const res = await appts.createAppointment({
    name: draft.name, phone: draft.phone, concern: draft.concern || 'other', date: draft.date, time: draft.time,
    source: 'chat', lang: lang, notes: 'Requested via Srushti Assistant chat', ip: meta && meta.ip, consent: true
  });
  if (!res.ok) {
    if (res.code === 'taken' || res.code === 'past' || res.code === 'blocked' || res.code === 'closed') {
      state.step = 'date'; draft.date = null; draft.time = null;
      const again = upcomingSlotLines(lang, 1);
      return { text: res.message + '\n' + L(lang, 'Let us pick again. Reply with a date.', 'फिर से चुनते हैं। कोई तारीख लिखें।', 'पुन्हा निवडूया. तारीख लिहा.') + (again[0] ? '\n• ' + again[0].text : ''), actions: ['human'] };
    }
    return { text: res.message || L(lang, 'Something went wrong. Please message the clinic on WhatsApp.', 'कुछ गड़बड़ हो गई। कृपया क्लिनिक को WhatsApp पर संदेश भेजें।', 'काहीतरी चूक झाली. कृपया क्लिनिकला WhatsApp वर संदेश पाठवा.'), actions: ['human'] };
  }
  const a = res.appointment;
  const w = waInfo();
  const msg = L(lang, 'Hello Srushti Clinic, this is ' + a.name + '. My appointment request reference is ' + a.ref + ' for ' + prettyDate(a.date, lang) + ' at ' + appts.timeLabel(a.time) + '.',
    'नमस्ते Srushti Clinic, मैं ' + a.name + '। मेरा अपॉइंटमेंट अनुरोध संदर्भ ' + a.ref + ' है, ' + prettyDate(a.date, lang) + ' को ' + appts.timeLabel(a.time) + ' के लिए।',
    'नमस्कार Srushti Clinic, मी ' + a.name + '. माझा अपॉइंटमेंट विनंती संदर्भ ' + a.ref + ' आहे, ' + prettyDate(a.date, lang) + ' रोजी ' + appts.timeLabel(a.time) + ' साठी.');
  state.flow = null; state.step = null; state.draft = null;
  state.lastRef = a.ref; state.phone = a.phone; state.name = a.name;
  return {
    appt: a,
    text: L(lang,
      'Request received ✅\nRef: ' + a.ref + '\n' + a.name + ' · ' + prettyDate(a.date, lang) + ' at ' + appts.timeLabel(a.time) + '\n\nThis is a REQUEST — the slot is NOT confirmed yet. Your request is saved in the clinic booking desk. The clinic will reply on WhatsApp (' + w.phone + '). You can also message the clinic now using the WhatsApp button below.',
      'अनुरोध मिल गया ✅\nरेफ़: ' + a.ref + '\n' + a.name + ' · ' + prettyDate(a.date, lang) + ' को ' + appts.timeLabel(a.time) + '\n\nयह केवल एक अनुरोध है — स्लॉट अभी कन्फर्म नहीं हुआ है। आपका अनुरोध क्लिनिक की बुकिंग डेस्क में सेव है। क्लिनिक WhatsApp (' + w.phone + ') पर जवाब देगा। नीचे WhatsApp बटन से अभी क्लिनिक को संदेश भेज सकते हैं।',
      'विनंती मिळाली ✅\nसंदर्भ: ' + a.ref + '\n' + a.name + ' · ' + prettyDate(a.date, lang) + ' रोजी ' + appts.timeLabel(a.time) + '\n\nही फक्त एक विनंती आहे — स्लॉट अद्याप निश्चित नाही. तुमची विनंती क्लिनिकच्या बुकिंग डेस्कमध्ये जतन झाली आहे. क्लिनिक WhatsApp (' + w.phone + ') वर उत्तर देईल. खालील WhatsApp बटणाने आत्ताच क्लिनिकला संदेश पाठवू शकता.'),
    actions: ['whatsapp', 'book'], waText: msg
  };
}

async function flowStep(session, state, text, lang, meta) {
  const draft = state.draft = state.draft || {};
  const step = state.step;

  if (step === 'date') {
    if (!slots.policy().configured) {
      state.flow = null; state.step = null; state.draft = null;
      return { text: L(lang,
        'The clinic’s online calendar is being set up. Please contact the clinic on WhatsApp to request a time.',
        'क्लिनिक का ऑनलाइन कैलेंडर सेट किया जा रहा है। समय का अनुरोध करने के लिए कृपया क्लिनिक को WhatsApp करें।',
        'क्लिनिकचे ऑनलाइन कॅलेंडर सेट केले जात आहे. वेळेची विनंती करण्यासाठी कृपया क्लिनिकला WhatsApp करा.'), actions: ['human', 'whatsapp'] };
    }
    const date = parseDate(text, lang);
    if (!date) {
      return { text: L(lang, 'I did not catch the date. Please reply "today", "tomorrow" or a date like 28 Dec (or type cancel).',
        'तारीख समझ नहीं आई। कृपया "आज", "कल" या 28 Dec जैसी तारीख लिखें (या रद्द करने के लिए cancel लिखें)।',
        'तारीख समजली नाही. कृपया "आज", "उद्या" किंवा 28 Dec अशी तारीख लिहा (किंवा रद्द करण्यासाठी cancel लिहा).'), actions: ['human'] };
    }
    const info = slots.dayInfo(date, { skipNext: true });
    if (info.closed) {
      const r = REASON[lang][info.closedReason] || info.closedReason;
      const next = slots.findNextAvailableDate(info.closedReason === 'past' || info.closedReason === 'invalid' ? slots.istNow().date : slots.addDays(date, 1), 12);
      return {
        text: prettyDate(date, lang) + L(lang, ' is not available (' + r + '). ', ' उपलब्ध नहीं है (' + r + ')। ', ' उपलब्ध नाही (' + r + '). ') +
          (next ? L(lang, 'Next available day: ', 'अगला उपलब्ध दिन: ', 'पुढील उपलब्ध दिवस: ') + dayLine(next, lang).text : L(lang, 'No free slots in the next 12 days; please message the clinic.', 'अगले 12 दिनों में स्लॉट नहीं हैं; कृपया क्लिनिक को संदेश भेजें।', 'पुढील 12 दिवसांत स्लॉट नाहीत; कृपया क्लिनिकला संदेश पाठवा.')) +
          '\n' + L(lang, 'Reply with another date.', 'दूसरी तारीख लिखें।', 'दुसरी तारीख लिहा.'),
        actions: ['human']
      };
    }
    if (!info.freeCount) {
      const next = slots.findNextAvailableDate(slots.addDays(date, 1), 12);
      return {
        text: prettyDate(date, lang) + L(lang, ' is fully booked. ', ' पूरी तरह बुक है। ', ' पूर्णपणे बुक आहे. ') + (next ? L(lang, 'Next available: ', 'अगला उपलब्ध दिन: ', 'पुढील उपलब्ध: ') + dayLine(next, lang).text + '.' : L(lang, 'No free slots in the next 12 days.', 'अगले 12 दिनों में स्लॉट नहीं हैं।', 'पुढील 12 दिवसांत स्लॉट नाहीत.')) + '\n' + L(lang, 'Reply with another date.', 'दूसरी तारीख लिखें।', 'दुसरी तारीख लिहा.'),
        actions: ['human']
      };
    }
    draft.date = date;
    state.step = 'slot';
    return {
      text: prettyDate(date, lang) + L(lang, ' — free slots: ', ' — खाली स्लॉट: ', ' — मोकळे स्लॉट: ') + slotListText(info, lang) + '\n\n' + L(lang, 'Which time would you like? Reply with a time, e.g. ' + (info.slots.find((x) => x.available) || {}).label + '.',
        'आपको कौन सा समय चाहिए? समय लिखें, जैसे ' + (info.slots.find((x) => x.available) || {}).label + '।',
        'तुम्हाला कोणती वेळ हवी आहे? वेळ लिहा, उदा. ' + (info.slots.find((x) => x.available) || {}).label + '.'),
      actions: ['human']
    };
  }

  if (step === 'slot') {
    const parsed = parseTime(text);
    const info = slots.dayInfo(draft.date, { skipNext: true });
    const free = info.slots.filter((x) => x.available);
    let chosen = null;
    if (parsed) chosen = info.slots.find((x) => x.time === parsed.time);
    if (!chosen) {
      return { text: L(lang, 'Please pick one of the free times: ' + slotListText(info, lang) + '.',
        'कृपया इनमें से कोई खाली समय चुनें: ' + slotListText(info, lang) + '।',
        'कृपया यापैकी मोकळी वेळ निवडा: ' + slotListText(info, lang) + '.'), actions: ['human'] };
    }
    if (!chosen.available) {
      return { text: chosen.label + L(lang, ' is already taken. Free times: ', ' पहले से बुक है। खाली समय: ', ' आधीच बुक आहे. मोकळ्या वेळा: ') + slotListText(info, lang) + '.' };
    }
    draft.time = chosen.time;
    draft.timeLabel = chosen.label;
    state.step = 'name';
    return { text: chosen.label + L(lang, ' on ' + prettyDate(draft.date, lang) + ' — noted. What is your full name?',
      ' (' + prettyDate(draft.date, lang) + ') — नोट कर लिया। आपका पूरा नाम क्या है?',
      ' (' + prettyDate(draft.date, lang) + ') — नोंदवले. तुमचे पूर्ण नाव काय आहे?'), actions: [] };
  }

  if (step === 'name') {
    if (isQuestionLike(text) && text.length < 30) {
      /* let questions through without losing the draft */
      if (RX.timings.test(text)) return timingsReply(lang);
      if (RX.location.test(text)) return locationReply(lang);
      if (RX.price.test(text) || RX.medical.test(text)) return await medicalReply(text, lang, draft.name, draft.phone, session.id);
    }
    const name = appts.cleanName(text.replace(/\b(my name is|i am|i'm|naam|name)\b/gi, ' '));
    if (name.length < 2) {
      return { text: L(lang, 'Please type your full name so the clinic can address you.', 'कृपया अपना पूरा नाम लिखें ताकि क्लिनिक आपको संबोधित कर सके।', 'कृपया तुमचे पूर्ण नाव लिहा जेणेकरून क्लिनिक तुम्हाला संबोधू शकेल.'), actions: [] };
    }
    draft.name = name.slice(0, 80);
    state.step = 'phone';
    return { text: L(lang, 'Thanks, ' + draft.name.split(' ')[0] + '. What is your 10-digit mobile number? I will use it only for this appointment request.',
      'धन्यवाद, ' + draft.name.split(' ')[0] + '। आपका 10 अंकों का मोबाइल नंबर क्या है? मैं इसका उपयोग केवल इस अपॉइंटमेंट अनुरोध के लिए करूँगा।',
      'धन्यवाद, ' + draft.name.split(' ')[0] + '. तुमचा 10 अंकी मोबाइल नंबर काय आहे? मी तो केवळ या अपॉइंटमेंट विनंतीसाठी वापरेन.'), actions: [] };
  }

  if (step === 'phone') {
    const phone = appts.cleanPhone(text);
    if (!appts.validPhone(phone)) {
      return { text: L(lang, 'That does not look like a 10-digit Indian mobile number. Please type it again (or type cancel).',
        'यह 10 अंकों का भारतीय मोबाइल नंबर नहीं लगता। कृपया दोबारा लिखें (या cancel लिखें)।',
        'हा 10 अंकी भारतीय मोबाइल नंबर वाटत नाही. कृपया पुन्हा लिहा (किंवा cancel लिहा).'), actions: [] };
    }
    draft.phone = phone;
    state.step = 'consent';
    return { text: L(lang,
      'Please type YES if you agree that the clinic may use these details to reply about this appointment request. Type NO to cancel.',
      'यदि आप सहमत हैं कि क्लिनिक इन विवरणों का उपयोग इस अपॉइंटमेंट अनुरोध के जवाब के लिए कर सकता है, तो YES लिखें। रद्द करने के लिए NO लिखें।',
      'या अपॉइंटमेंट विनंतीबद्दल उत्तर देण्यासाठी क्लिनिक हे तपशील वापरू शकते यास तुमची संमती असल्यास YES लिहा. रद्द करण्यासाठी NO लिहा.'), actions: [] };
  }

  if (step === 'consent') {
    if (RX.yes.test(text.toLowerCase())) return finishChatBooking(session, state, draft, lang, meta);
    if (RX.no.test(text.toLowerCase())) {
      state.flow = null; state.step = null; state.draft = null;
      return { text: L(lang, 'I have not sent an appointment request. You can contact the clinic directly if you need help.', 'मैंने अपॉइंटमेंट अनुरोध नहीं भेजा है। मदद के लिए आप सीधे क्लिनिक से संपर्क कर सकते हैं।', 'मी अपॉइंटमेंट विनंती पाठवलेली नाही. मदतीसाठी तुम्ही थेट क्लिनिकशी संपर्क साधू शकता.'), actions: ['human'] };
    }
    return { text: L(lang, 'Please reply YES to agree to this appointment request, or NO to cancel it.', 'इस अपॉइंटमेंट अनुरोध के लिए सहमत हों तो YES लिखें, या रद्द करने के लिए NO लिखें।', 'या अपॉइंटमेंट विनंतीस संमती असल्यास YES लिहा, किंवा रद्द करण्यासाठी NO लिहा.'), actions: [] };
  }
  return null;
}

async function medicalReply(text, lang, name, phone, sessionId) {
  const w = waInfo();
  const who = (name ? name + (phone ? ' (+91 ' + phone + ')' : '') : (phone ? '+91 ' + phone : 'anonymous website visitor'));
  /* pass the question to the clinic once per distinct question (dedupe via notification body lookup in last 24h) */
  const body = 'Chat question from ' + who + ': "' + String(text).slice(0, 240) + '" — assistant did not give medical advice. Reply on WhatsApp.';
  const recent = db.prepare("SELECT 1 AS x FROM notifications WHERE kind = 'chat_question' AND body = ? AND created_at >= ?").get(body, new Date(Date.now() - 86400000).toISOString());
  if (!recent) {
    await wa.notify({ template: 'chat_question', recipient: 'clinic', waLink: false, body: body });
  }
  return {
    text: L(lang, 'I cannot give medical advice, treatment guidance or confirmed prices — only the doctor can. I have shared your question with the clinic; the team will reply to you on WhatsApp (' + w.phone + '). For a proper assessment you can also request an OPD appointment.',
      'मैं मेडिकल सलाह, इलाज या पक्की कीमत नहीं बता सकता — यह केवल डॉक्टर बता सकती हैं। आपका सवाल क्लिनिक को भेज दिया गया है; टीम आपको WhatsApp (' + w.phone + ') पर जवाब देगी। ठीक से जाँच के लिए OPD अपॉइंटमेंट भी माँग सकते हैं।',
      'मी वैद्यकीय सल्ला, उपचार मार्गदर्शन किंवा निश्चित किंमत सांगू शकत नाही — ते फक्त डॉक्टर सांगू शकतात. तुमचा प्रश्न क्लिनिकला पाठवला आहे; टीम तुम्हाला WhatsApp (' + w.phone + ') वर उत्तर देईल. योग्य तपासणीसाठी OPD अपॉइंटमेंटही मागू शकता.'),
    actions: ['whatsapp', 'book']
  };
}

/* ---------- main entry ---------- */
async function handleChat(input) {
  const lang = normLang(input && input.lang);
  const rawText = String((input && input.message) || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, MAX_MSG);
  const sess = loadSession(input && input.sessionId);
  const state = sess.state || {};
  const ip = (input && input.ip) || '';
  const out = { sessionId: sess.id, replies: [], state: {} };
  if (!rawText) {
    out.replies.push({ text: L(lang, 'Please type a message.', 'कृपया एक संदेश लिखें।', 'कृपया संदेश लिहा.'), actions: [] });
    return out;
  }
  if (!(input && input.skipUserLog)) logMsg(sess.id, 'user', rawText, null);
  if (input && input.lang) state.lang = lang;
  if (input && input.channel === 'whatsapp') {
    state.channel = 'whatsapp';
    state.phone = appts.cleanPhone(input.phone || state.phone || '');
  }
  const text = rawText;
  const s = text.toLowerCase();

  let reply = null;
  if (input && input.channel === 'whatsapp' && /^(stop|unsubscribe|रोकें|बंद)$/i.test(s)) {
    state.doNotReply = true;
    state.waFlow = null;
    reply = { text: L(lang, 'Automatic replies are paused for this number. Reply START if you want them again.', 'इस नंबर के लिए ऑटोमेटिक जवाब रोक दिए गए हैं। फिर शुरू करने के लिए START लिखें।', 'या नंबरसाठी स्वयंचलित उत्तरे थांबवली आहेत. पुन्हा सुरू करण्यासाठी START लिहा.'), actions: [] };
  } else if (input && input.channel === 'whatsapp' && state.doNotReply && /^start$/i.test(s)) {
    state.doNotReply = false;
    reply = { text: L(lang, 'Automatic replies are back on. I am the clinic assistant; ask about timings or send BOOK for a consultation request.', 'ऑटोमेटिक जवाब फिर शुरू हैं। मैं क्लिनिक असिस्टेंट हूँ; समय पूछें या परामर्श अनुरोध के लिए BOOK लिखें।', 'स्वयंचलित उत्तरे पुन्हा सुरू आहेत. मी क्लिनिक असिस्टंट आहे; वेळ विचारा किंवा सल्ला विनंतीसाठी BOOK लिहा.'), actions: ['human'] };
  } else if (input && input.channel === 'whatsapp' && state.doNotReply) {
    reply = null;
  } else if (input && input.channel === 'whatsapp' && state.waFlow) {
    if (RX.restart.test(s) && !RX.book.test(s)) {
      state.waFlow = null;
      reply = { text: L(lang, 'No consultation request was sent. You can ask about clinic timings or send BOOK to start a request.', 'कोई परामर्श अनुरोध नहीं भेजा गया। समय पूछें या अनुरोध शुरू करने के लिए BOOK लिखें।', 'सल्ला विनंती पाठवली नाही. वेळ विचारा किंवा विनंती सुरू करण्यासाठी BOOK लिहा.'), actions: ['human'] };
    } else if (state.waFlow === 'availability') {
      if (rawText.length < 8) reply = { text: L(lang, 'Please share a little more about the days and times that work for you. Type CANCEL to stop.', 'कृपया अपने सुविधाजनक दिन और समय थोड़ा विस्तार से बताएं। रोकने के लिए CANCEL लिखें।', 'तुम्हाला सोयीचे दिवस आणि वेळ थोडी अधिक स्पष्ट सांगा. थांबण्यासाठी CANCEL लिहा.'), actions: [] };
      else {
        state.waAvailability = rawText.slice(0, 500);
        state.waConcern = appts.cleanConcern(rawText);
        state.waFlow = 'name';
        reply = { text: L(lang, 'Thanks. What name should I put on the request?', 'धन्यवाद। अनुरोध में कौन सा नाम लिखूँ?', 'धन्यवाद. विनंतीवर कोणते नाव लिहू?'), actions: [] };
      }
    } else if (state.waFlow === 'name') {
      const name = appts.cleanName(rawText);
      if (name.length < 2) reply = { text: L(lang, 'Please type your name, or CANCEL to stop.', 'कृपया अपना नाम लिखें, या रोकने के लिए CANCEL लिखें।', 'कृपया तुमचे नाव लिहा, किंवा थांबण्यासाठी CANCEL लिहा.'), actions: [] };
      else {
        state.waName = name;
        state.waFlow = 'consent';
        reply = { text: L(lang, 'Please reply YES to let the clinic use these details to contact you about this consultation request. Reply NO to stop.', 'क्लिनिक को इस परामर्श अनुरोध के बारे में संपर्क करने की अनुमति देने के लिए YES लिखें। रोकने के लिए NO लिखें।', 'या सल्ला विनंतीबद्दल क्लिनिकने संपर्क करावा यासाठी YES लिहा. थांबण्यासाठी NO लिहा.'), actions: [] };
      }
    } else if (state.waFlow === 'consent') {
      if (RX.yes.test(s)) {
        const created = await appts.createAppointment({ name: state.waName, phone: state.phone, concern: state.waConcern, requestType: 'availability', availability: state.waAvailability, source: 'whatsapp', lang: lang, consent: true, actor: 'whatsapp', ip: input.ip || '' });
        if (created.ok) {
          const a = created.appointment;
          state.waFlow = null; state.waAvailability = ''; state.waName = ''; state.lastRef = a.ref;
          reply = { text: L(lang, 'Your consultation request is with the clinic. Reference: ' + a.ref + '. The clinic will check its diary and contact you. This is not a confirmed appointment.', 'आपकी परामर्श विनती क्लिनिक तक पहुँच गई है। संदर्भ: ' + a.ref + '। क्लिनिक समय देखकर आपसे संपर्क करेगा। यह पक्का अपॉइंटमेंट नहीं है।', 'तुमची सल्ला विनंती क्लिनिककडे गेली आहे. संदर्भ: ' + a.ref + '. क्लिनिक वेळ तपासून तुमच्याशी संपर्क करेल. ही निश्चित अपॉइंटमेंट नाही.'), actions: ['human'] };
        } else reply = { text: created.message || L(lang, 'I could not submit that request. Please contact the clinic directly.', 'अनुरोध भेजा नहीं जा सका। कृपया क्लिनिक से सीधे संपर्क करें।', 'विनंती पाठवता आली नाही. कृपया क्लिनिकशी थेट संपर्क करा.'), actions: ['human'] };
      } else if (RX.no.test(s)) {
        state.waFlow = null;
        reply = { text: L(lang, 'Okay, I have not sent a consultation request.', 'ठीक है, मैंने परामर्श अनुरोध नहीं भेजा।', 'ठीक आहे, मी सल्ला विनंती पाठवलेली नाही.'), actions: ['human'] };
      } else reply = { text: L(lang, 'Please reply YES to send the request or NO to cancel.', 'अनुरोध भेजने के लिए YES या रद्द करने के लिए NO लिखें।', 'विनंती पाठवण्यासाठी YES किंवा रद्द करण्यासाठी NO लिहा.'), actions: [] };
    }
  } else if (input && input.channel === 'whatsapp' && RX.book.test(s) && !RX.slots.test(s)) {
    state.waFlow = 'availability';
    state.waConcern = appts.cleanConcern(rawText);
    reply = { text: L(lang, 'I can send the clinic a consultation request. When are you generally available? For example, weekdays after 6:30 PM or Saturday evening. Type CANCEL to stop.', 'मैं क्लिनिक को परामर्श अनुरोध भेज सकता हूँ। आप आम तौर पर कब उपलब्ध हैं? जैसे सप्ताह के दिनों में शाम 6:30 के बाद या शनिवार शाम। रोकने के लिए CANCEL लिखें।', 'मी क्लिनिकला सल्ला विनंती पाठवू शकतो. तुम्ही साधारणपणे कधी उपलब्ध आहात? उदाहरणार्थ, आठवड्याच्या दिवशी संध्याकाळी 6:30 नंतर किंवा शनिवारी संध्याकाळी. थांबण्यासाठी CANCEL लिहा.'), actions: [] };
  }
  if (input && input.channel === 'whatsapp' && state.doNotReply && !reply) {
    saveSession(sess.id, state);
    out.state = { flow: state.flow || null, step: state.step || null, draft: state.draft || null };
    return out;
  }
  const inFlow = state.flow === 'book' && state.step;

  if (reply) {
    /* WhatsApp conversations use a short availability request flow and explicit contact consent. */
  } else if (state.flow === 'book' && RX.restart.test(s) && !RX.book.test(s)) {
    state.flow = null; state.step = null; state.draft = null;
    reply = { text: L(lang, 'No problem — I have cancelled that booking draft. Ask me anything about slots, timings or the clinic.', 'कोई बात नहीं — मैंने वह बुकिंग ड्राफ्ट रद्द कर दिया। स्लॉट, समय या क्लिनिक के बारे में कुछ भी पूछें।', 'काही हरकत नाही — मी तो बुकिंग मसुदा रद्द केला. स्लॉट, वेळ किंवा क्लिनिकबद्दल काहीही विचारा.'), actions: ['book', 'slots', 'human'] };
  } else if (inFlow) {
    state.flow = null; state.step = null; state.draft = null;
    reply = bookStartReply(lang);
  } else if (RX.reschedule.test(s)) {
    reply = await rescheduleReply(lang, state, sess.id);
  } else if (RX.book.test(s) && !RX.slots.test(s)) {
    state.flow = null; state.step = null; state.draft = null;
    reply = bookStartReply(lang);
  } else if (RX.slots.test(s) || (RX.timings.test(s) && /\b(free|available|today|tomorrow|aaj|kal|आज|कल|उद्या)\b/i.test(s))) {
    if (RX.medical.test(s) && !parseDate(text, lang)) reply = await medicalReply(text, lang, state.name, state.phone, sess.id);
    else reply = availabilityReply(text, lang);
  } else if (RX.book.test(s) && RX.price.test(s)) {
    reply = await medicalReply(text, lang, state.name, state.phone, sess.id);
  } else if (RX.price.test(s)) {
    reply = await medicalReply(text, lang, state.name, state.phone, sess.id);
  } else if (RX.medical.test(s) || RX.prp.test(s)) {
    reply = await medicalReply(text, lang, state.name, state.phone, sess.id);
  } else if (RX.timings.test(s)) {
    reply = timingsReply(lang);
  } else if (RX.location.test(s)) {
    reply = locationReply(lang);
  } else if (RX.profile.test(s)) {
    reply = profileReply(lang);
  } else if (RX.human.test(s)) {
    reply = humanReply(lang);
  } else if (RX.thanks.test(s)) {
    reply = { text: L(lang, 'You are welcome. Take care!', 'आपका स्वागत है। अपना ख्याल रखें!', 'तुमचे स्वागत आहे. काळजी घ्या!'), actions: ['book', 'human'] };
  } else if (RX.greet.test(s)) {
    reply = { text: L(lang, 'Hello! I am the Srushti Assistant. I can check live free OPD slots, send a booking request to the clinic, and share clinic timings. What would you like to do?', 'नमस्ते! मैं सृष्टि असिस्टेंट हूँ। मैं लाइव खाली OPD स्लॉट देख सकता हूँ, क्लिनिक को बुकिंग अनुरोध भेज सकता हूँ और क्लिनिक का समय बता सकता हूँ। आप क्या करना चाहेंगे?', 'नमस्कार! मी सृष्टी असिस्टंट आहे. मी लाइव्ह मोकळे OPD स्लॉट पाहू शकतो, क्लिनिकला बुकिंग विनंती पाठवू शकतो आणि क्लिनिकची वेळ सांगू शकतो. तुम्हाला काय करायचे आहे?'), actions: ['book', 'slots', 'timings', 'human'] };
  } else {
    reply = fallbackReply(lang);
  }

  saveSession(sess.id, state);
  reply = reply || fallbackReply(lang);
  out.replies.push({ text: reply.text, actions: reply.actions || [], waText: reply.waText || '' });
  out.state = { flow: state.flow || null, step: state.step || null, draft: state.draft || null };
  if (reply.appt) out.appointment = { ref: reply.appt.ref, date: reply.appt.date, time: reply.appt.time, label: appts.timeLabel(reply.appt.time), status: reply.appt.status };
  logMsg(sess.id, 'bot', reply.text, reply.appt ? reply.appt.id : null);
  return out;
}

async function rescheduleReply(lang, state, sessionId) {
  const w = waInfo();
  const ref = state.lastRef || null;
  const who = state.name || state.phone ? (state.name || 'Patient') + (state.phone ? ' (+91 ' + state.phone + ')' : '') : 'a website visitor';
  const body = 'Chat request: ' + who + (ref ? ' (ref ' + ref + ')' : '') + ' wants to reschedule or cancel an appointment. Please reply on WhatsApp.';
  await wa.notify({ template: 'chat_reschedule', recipient: 'clinic', waLink: false, body: body });
  return {
    text: L(lang, 'To reschedule or cancel, please message the clinic on WhatsApp with your reference number — the team will move or release the slot and confirm it there. I have also notified the clinic that you asked.',
      'समय बदलने या रद्द करने के लिए कृपया अपने रेफ़रेंस नंबर के साथ क्लिनिक को WhatsApp पर संदेश भेजें — टीम स्लॉट बदलकर या खाली करके वहीं पुष्टि करेगी। मैंने क्लिनिक को भी सूचित कर दिया है।',
      'वेळ बदलण्यासाठी किंवा रद्द करण्यासाठी कृपया तुमच्या संदर्भ क्रमांकासह क्लिनिकला WhatsApp वर संदेश पाठवा — टीम स्लॉट बदलून किंवा मोकळा करून तिथेच निश्चित करेल. मी क्लिनिकला कळवले आहे.'),
    actions: ['whatsapp', 'human']
  };
}

function listSessions(limit) {
  return db.prepare(
    'SELECT s.id, s.created_at, s.updated_at, s.state, (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS msg_count, ' +
    '(SELECT body FROM messages m WHERE m.session_id = s.id ORDER BY m.id DESC LIMIT 1) AS last_body, ' +
    '(SELECT role FROM messages m WHERE m.session_id = s.id ORDER BY m.id DESC LIMIT 1) AS last_role ' +
    'FROM chat_sessions s ORDER BY s.updated_at DESC LIMIT ?'
  ).all(Math.min(200, Math.max(1, parseInt(limit, 10) || 60)));
}
function getMessages(sessionId) {
  return db.prepare('SELECT id, role, body, appointment_id, created_at FROM messages WHERE session_id = ? ORDER BY id ASC LIMIT 300').all(String(sessionId || ''));
}

module.exports = { handleChat, listSessions, getMessages, parseDate, parseTime };
