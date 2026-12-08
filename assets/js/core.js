/* Powerlift Philippines - shared state, helpers, dialogs, routing and rendering. */
'use strict';

/* ---------- State (loaded from the PHP backend) ---------- */
let D = JSON.parse(document.getElementById('boot').textContent);
const UI = {
  route: { page: 'home', tab: '', id: '' },
  mobileMenu: false,
  eventFilter: 'All', eventSearch: '',
  adminSearch: '', regStatus: 'All', regEvent: 'All',
  lifterSearch: '', lifterCategory: 'All',
  paymentFilter: 'All',
  chartMode: 'entries',
  verifyId: '', resultsEvent: '', resultsAdminEvent: '',
  restore: null, editProfile: false, showPassword: false, verified: false
};
/* The meet a lifter was registering for. Kept in this tab (sessionStorage) so a refresh in the middle of the steps
   (health form, proof of identity) does not lose it. */
let pendingMemory = '';
Object.defineProperty(UI, 'pendingEvent', {
  get() { try { return sessionStorage.getItem('pl-pending-event') || ''; } catch { return pendingMemory; } },
  set(id) {
    pendingMemory = id || '';
    try { if (id) sessionStorage.setItem('pl-pending-event', id); else sessionStorage.removeItem('pl-pending-event'); } catch { /* storage blocked: kept for this visit only */ }
  }
});
const STATUSES = ['For verification', 'Approved', 'Rejected', 'Evidence needed'];
/* Code 39 barcode: n = thin, w = wide, bars and spaces take turns. A cashier's scanner types the text. */
const CODE39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn',
  N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '*': 'nwnnwnwnn' };
function barcodeSvg(text) {
  let x = 10, bars = ''; // 10 units of quiet space on each side
  for (const ch of `*${text}*`) {
    const pattern = CODE39[ch];
    if (!pattern) return '';
    [...pattern].forEach((width, i) => {
      const size = width === 'w' ? 3 : 1;
      if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${size}" height="50"/>`;
      x += size;
    });
    x += 1;
  }
  return `<svg class="barcode" viewBox="0 0 ${x + 9} 50" preserveAspectRatio="none" shape-rendering="crispEdges" fill="#000" role="img" aria-label="Barcode">${bars}</svg>`;
}
const EVIDENCE = [
  ['Government-issued ID', 'A valid ID showing your full name and birthdate (PhilID, passport, driver’s license).'],
  ['Meet history proof', 'Certificate, result sheet or meet link for the previous meets you declared.'],
  ['Proof of payment', 'The receipt or acknowledgement you got when you paid.'],
  ['Medical clearance', 'A note or certificate from a doctor saying you are fit to compete in powerlifting.']
];
const MEDICAL_CLEARANCE = 3; // its place in EVIDENCE: asked for by default when the health form needs attention
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/* ---------- Helpers ---------- */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const peso = n => '₱' + Number(n || 0).toLocaleString('en-PH');
const kg = n => Number(n) > 0 ? Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 }) : '—';
const toDate = iso => new Date(String(iso).slice(0, 10) + 'T00:00:00');
const fmtDate = iso => iso ? toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
const fmtShort = iso => iso ? toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fmtTime = s => s ? fmtShort(s) + ', ' + String(s).slice(11, 16) : '—';
const initials = n => String(n).split(' ').filter(Boolean).map(x => x[0]).join('').slice(0, 2).toUpperCase();
const isAdmin = () => D.user?.role === 'admin';
const isOrganizer = () => D.user?.role === 'organizer';
const isStaff = () => isAdmin() || isOrganizer(); // both use the console
/* Access level: 1 organizer staff, 2 organizer manager, 3 admin. The server checks the same. */
const myLevel = () => isAdmin() ? 3 : isOrganizer() ? D.user.level : 0;
const lifter = () => D.user?.role === 'lifter' ? D.user : null;

const findEvent = id => D.events.find(e => e.id === String(id));
const findReg = id => D.registrations.find(r => r.id === String(id));
const evName = id => findEvent(id)?.name || 'Removed event';
const isPast = e => e.date < D.today;
const left = e => Math.max(0, e.capacity - (e.taken || 0));
/* Meets may split slots by sex, open registration on set dates and allow only one category. */
const bySex = e => e.maleSlots !== null && e.maleSlots !== undefined;
const sexLeft = (e, sex) => bySex(e) ? Math.max(0, Math.min(left(e), sex === 'Male' ? e.maleSlots - e.maleTaken : e.femaleSlots - e.femaleTaken)) : left(e);
const fmtDay = iso => toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const regState = e => e.cancelled ? 'cancelled' : isPast(e) ? 'past' : left(e) === 0 ? 'full' : e.regStart && D.today < e.regStart ? 'soon' : e.regEnd && D.today > e.regEnd ? 'closed' : 'open';
const evStatus = e => {
  const state = regState(e);
  if (state !== 'open') return { cancelled: ['Cancelled', 'red'], past: ['Completed', 'gray'], full: ['Full', 'red'], soon: ['Opens soon', 'yellow'], closed: ['Registration closed', 'red'] }[state];
  return left(e) <= 3 ? ['Almost full', 'yellow'] : ['Open', 'green'];
};
const canRegister = e => regState(e) === 'open';
const sexOnly = e => !bySex(e) ? '' : e.femaleSlots === 0 ? 'Male' : e.maleSlots === 0 ? 'Female' : '';
const restrictions = e => [sexOnly(e) && `${sexOnly(e)} only`, e.division && `${e.division} only`, e.category && `${e.category} only`].filter(Boolean);
const slotText = e => bySex(e) && !sexOnly(e) ? `Male ${sexLeft(e, 'Male')} · Female ${sexLeft(e, 'Female')} left` : `${left(e)} slot${left(e) === 1 ? '' : 's'} left`;
const windowText = e => e.regStart && e.regEnd ? `Registration ${fmtDay(e.regStart)} – ${fmtDay(e.regEnd)}` : e.regStart ? `Registration opens ${fmtDay(e.regStart)}` : e.regEnd ? `Registration until ${fmtDay(e.regEnd)}` : '';
const statusTone = s => ({ Approved: 'green', Rejected: 'red', Cancelled: 'gray', 'Evidence needed': 'orange' }[s] || 'yellow');
const isActive = r => r.status !== 'Rejected' && r.status !== 'Cancelled';
const newestFirst = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id));

/* Same rules as the server (lib.php). The server is the source of truth. */
function ageDivision(birthdate, meetDate) {
  if (!birthdate || !meetDate) return '';
  const age = Number(meetDate.slice(0, 4)) - Number(birthdate.slice(0, 4));
  if (!(age >= 14 && age <= 100)) return '';
  return age <= 18 ? 'Sub-Junior' : age <= 23 ? 'Junior' : age <= 39 ? 'Open' : age <= 49 ? 'Masters 1' : age <= 59 ? 'Masters 2' : age <= 69 ? 'Masters 3' : 'Masters 4';
}
function weightClass(weight, sex, division) {
  const n = Number(weight);
  if (!(n > 0) || !sex) return '';
  const limits = sex === 'Female' ? [47, 52, 57, 63, 69, 76, 84] : [59, 66, 74, 83, 93, 105, 120];
  if (division === 'Sub-Junior' || division === 'Junior') limits.unshift(sex === 'Female' ? 43 : 53);
  const t = limits.find(x => Math.round(n * 100) / 100 <= x);
  return t ? t + ' kg' : limits.at(-1) + '+ kg';
}
/* Competition division = sex, age and bodyweight. Category = verified official lifts (IPF GL points), worked out by the server. */
const LEVELS = ['Novice', 'Intermediate', 'Advanced'];
const DIVISIONS = ['Sub-Junior', 'Junior', 'Open', 'Masters'];
const PAST_DIVISIONS = ['Novice', ...DIVISIONS]; // what a lifter entered in an earlier meet
const levelRule = level => level === 'Advanced' ? `${D.levels.Advanced} GL points and up`
  : level === 'Intermediate' ? `${D.levels.Intermediate} to under ${D.levels.Advanced} GL points` : 'first-time competitors only';
const ageGroup = division => division.startsWith('Masters') ? 'Masters' : division;
const scoreText = n => n > 0 ? n.toFixed(2) : '—'; // IPF GL points or DOTS
/* The signed-in lifter's category for one meet: age groups go by the age reached in the meet's year. Same rule as the server. */
const categoryFor = e => {
  const s = D.user?.standing;
  if (!s) return 'Novice';
  return s.level !== 'Novice' || !s.competed ? s.level : ageGroup(ageDivision(D.user.birthdate, e.date)) || s.category;
};
/* Why a meet is not for this lifter, as [title, detail] for a toast, or null when it is. */
const fitProblem = (e, category, division) => {
  const only = e.category || e.division;
  if (!only || (e.category ? category === only : ageGroup(division) === only && category !== 'Novice')) return null;
  const why = category === 'Novice' ? 'You are a Novice: you can join Novice meets and meets open to all categories.'
    : only === 'Novice' ? `Novice is for first-time competitors. Your category is ${category}.`
      : e.division && ageGroup(division) !== only ? `Your division is ${ageGroup(division)}.` : `Your category is ${category}.`;
  return ['You are not qualified', `This meet is for ${only} lifters only. ${why}`];
};
/* Meets a lifter can join (their category and a slot group for their sex): used for the Recommended list. */
const qualifiesFor = e => {
  const u = lifter();
  if (!u || !u.profileDone) return true;
  if (D.registrations.some(r => r.eventId === e.id)) return true;
  if (sexOnly(e) && sexOnly(e) !== u.sex) return false;
  const division = ageDivision(u.birthdate, e.date);
  return !!division && !fitProblem(e, categoryFor(e), division);
};

/* ---------- Password rules (the server checks the same ones) ---------- */
const PASSWORD_HINT = 'At least 8 characters, with an uppercase letter, a lowercase letter, a number and a special character.';
const PASSWORD_RULES = [[/.{8,}/su, 'at least 8 characters'], [/\p{Lu}/u, 'an uppercase letter'], [/\p{Ll}/u, 'a lowercase letter'], [/\d/, 'a number'], [/[^\p{L}\p{N}\s]/u, 'a special character']];
const passwordProblem = pw => {
  const need = PASSWORD_RULES.filter(([rule]) => !rule.test(pw)).map(([, what]) => what);
  return need.length ? `Password still needs ${need.join(', ')}.` : '';
};

/* ---------- Proof of identity ---------- */
const ID_LABELS = ['Birth certificate (PSA)', 'Valid government ID', 'Past competition proof'];
const ID_STATES = { '': ['Not sent', 'gray'], review: ['For checking', 'yellow'], verified: ['Verified', 'green'], rejected: ['Not accepted', 'red'] };
const idLocked = u => u.idStatus === 'review' || u.idStatus === 'verified';
/* Each ID file is a button-like chip (icon + View) so it is clear it opens. */
const idLinks = files => (files || []).map(f => `<a class="file-chip" href="api.php?action=identity&id=${esc(f.id)}" target="_blank" rel="noopener" title="Opens in a new tab">${I('eye', 15)}<span>${esc(f.label)}</span><small>View</small></a>`).join('');

/* ---------- Icons and small building blocks ---------- */
const ICONS = {
  arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 21h14"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  moon: '<path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5a9 9 0 1 0 12 12Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5a6 6 0 0 1 3.5 5.5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.500 7-10V6Z"/><path d="m9 12 2 2 4-4"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 21h8M9 21l1-4h4l1 4"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  star: '<path d="m12 3 2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100-4.400-4.300 6.100-.9Z"/>',
  news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2ZM17 9h3v8a2 2 0 0 1-3 2M7 9h7M7 13h7"/>',
  chart: '<path d="M4 20V4M4 20h16M8 20v-6M13 20V9M18 20v-9"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  logout: '<path d="M10 4H5v16h5M15 8l4 4-4 4M9 12h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V4m0 0-4 4m4-4 4 4"/><path d="M5 20h14"/>'
};
const I = (name, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/* attrs is trusted markup written by this app; any dynamic value inside it must already be escaped. */
const btn = (label, variant = 'black', attrs = '') => `<button type="button" class="btn btn-${variant}" ${attrs}>${label}</button>`;
const tag = (label, tone = 'green') => `<span class="tag tag-${tone}"><span class="tag-dot"></span>${esc(label)}</span>`;
const empty = text => `<div class="empty">${esc(text)}</div>`;
const field = (label, control, hint = '', cls = '') => `<label class="field ${cls}"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ''}</label>`;
/* A file box that matches the forms: click it or drop a file on it. The input inside keeps its own id and data attributes. */
const filePick = ({ input, title, hint = '', badge = '', had = '' }) => `<label class="file-pick wide">${input}<i class="file-pick-icon">${I('upload', 20)}</i>
  <span class="file-pick-text"><b>${title}${badge}</b><small data-hint="${esc(hint)}">${hint}</small>${had}</span><span class="file-pick-btn">Choose file</span><button type="button" class="file-pick-remove" data-action="clear-file" aria-label="Remove this file">Remove</button></label>`;
const fileSize = n => n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;
/* The browser's own suggestion pop-ups are off: they float over the form while scrolling. */
const input = (id, value = '', attrs = '') => `<input id="${id}" value="${esc(value)}" ${/autocomplete=|type="(password|email)"/.test(attrs) ? '' : 'autocomplete="off" '}${attrs}>`;
const select = (id, options, value, attrs = '') => `<select id="${id}" ${attrs}>${options.map(o => {
  const [v, label] = Array.isArray(o) ? o : [o, o];
  return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;
}).join('')}</select>`;
const val = id => ($('#' + id)?.value || '').trim();
/* A box with its unit shown inside it: withUnit(input, 'kg') or withUnit(input, '₱', true). */
const withUnit = (control, unit, before = false) => `<div class="with-unit ${before ? 'before' : ''}">${control}<em aria-hidden="true">${unit}</em></div>`;
const formSection = (n, title, hint, body) => `<fieldset class="form-section wide"><legend><i>${n}</i>${title}</legend>${hint ? `<p>${hint}</p>` : ''}<div class="section-grid">${body}</div></fieldset>`;
/* Shows what is missing: message, red border and cursor on the first empty box. */
function missing(pairs) {
  const found = pairs.find(([id]) => !val(id));
  if (!found) return false;
  const el = $('#' + found[0]);
  el.classList.add('invalid');
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.focus({ preventScroll: true });
  el.addEventListener('input', () => el.classList.remove('invalid'), { once: true });
  el.addEventListener('change', () => el.classList.remove('invalid'), { once: true });
  toast('One more thing', found[1], 'error');
  return true;
}

/* ---------- Server ---------- */
async function api(action, body, isForm) {
  const opt = { method: body === undefined ? 'GET' : 'POST', headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    opt.headers['X-CSRF-Token'] = D.csrf;
    if (isForm) opt.body = body;
    else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  }
  let res, data;
  try { res = await fetch('api.php?action=' + action, opt); } catch { throw new Error('Cannot reach the server. Make sure Apache and MySQL are running.'); }
  try { data = await res.json(); } catch { throw new Error('The server returned an unexpected response.'); }
  if (!res.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
async function reload() { D = await api('bootstrap'); }

let busy = false;
/* Runs one write, reloads the data, closes the dialog and redraws. Returns the server reply, or null when it failed. */
async function send(action, body, { form = false, done = '', detail = '', keepModal = false } = {}) {
  if (busy) return null;
  busy = true;
  document.body.classList.add('busy');
  try {
    const reply = await api(action, body, form);
    await reload();
    if (!keepModal) modal = null;
    drafts.clear();
    render();
    if (done) toast(done, detail);
    return reply;
  } catch (e) {
    toast('Could not complete that', e.message, 'error');
    return null;
  } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
}

/* ---------- Toast ---------- */
let toastTimer;
function toast(title, detail = '', tone = 'ok') {
  $('.toast')?.remove();
  document.body.insertAdjacentHTML('beforeend', `<div class="toast ${tone === 'error' ? 'toast-error' : ''}" role="status"><span>${I(tone === 'error' ? 'close' : 'check')}</span><div><b>${esc(title)}</b><small>${esc(detail)}</small></div><button type="button" data-action="close-toast" aria-label="Dismiss">${I('close', 16)}</button></div>`);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('.toast')?.remove(), tone === 'error' ? 6000 : 3500);
}

/* ---------- Actions: data-action="name" on click, data-change on change, data-input on typing ---------- */
const A = {}, C = {}, T = {};
A['close-toast'] = () => $('.toast')?.remove();
/* Shows the chosen file in its box, and warns right away when it is over the size limit (data-max, in MB). */
C.pickFile = el => {
  const box = el.closest('.file-pick'), f = el.files[0], max = Number(el.dataset.max) || 0, big = !!f && max > 0 && f.size > max * 1048576;
  const note = box.querySelector('small');
  box.classList.toggle('has-file', !!f && !big);
  box.classList.toggle('too-big', big);
  note.textContent = !f ? note.dataset.hint : big ? `${f.name} is ${fileSize(f.size)}. The limit is ${max} MB.` : `${f.name} · ${fileSize(f.size)}`;
  box.querySelector('.file-pick-btn').textContent = f ? 'Change' : 'Choose file';
  box.querySelector('.file-pick-icon').innerHTML = I(f && !big ? 'check' : 'upload', 20);
};
/* Remove: empties the box again, for a wrong file or an optional one the lifter no longer wants to send. */
A['clear-file'] = el => {
  const input = el.closest('.file-pick').querySelector('input[type=file]');
  input.value = '';
  C.pickFile(input);
  input.focus();
};

/* ---------- Dialogs ---------- */
let modal = null; // { id, body: () => html, wide }
function openModal(id, body, wide = false) { modal = { id, body, wide }; drafts.clear(); render(); $('.modal input:not([type=hidden]), .modal select, .modal textarea, .modal button')?.focus(); }
function closeModal() { modal = null; drafts.clear(); render(); }
const modalHead = (eyebrow, title, sub = '') => `<div class="modal-head"><div><p class="eyebrow">${esc(eyebrow)}</p><h2>${esc(title)}</h2>${sub ? `<span>${esc(sub)}</span>` : ''}</div><button type="button" class="round" data-action="close-modal" aria-label="Close">${I('close')}</button></div>`;
function modalHtml() {
  if (!modal) return '';
  return `<div class="modal-backdrop"><div class="modal ${modal.wide ? 'wide' : 'narrow'}" role="dialog" aria-modal="true">${modal.body()}</div></div>`;
}
A['close-modal'] = () => closeModal();

let confirmHandler = null;
function confirmDialog({ eyebrow = 'PLEASE CONFIRM', title, text, label = 'Confirm', cancel = 'Cancel', onConfirm }) {
  confirmHandler = onConfirm;
  openModal('confirm', () => `${modalHead(eyebrow, title)}<p class="modal-text">${esc(text)}</p><div class="modal-actions">${btn(esc(cancel), 'ghost', 'data-action="close-modal"')}${btn(esc(label), 'red', 'data-action="confirm-ok"')}</div>`);
}
A['confirm-ok'] = () => { const f = confirmHandler; confirmHandler = null; closeModal(); f?.(); };

/* "Are you sure?" laid on top of an open form, so "No" keeps everything that was typed. */
let askHandler = null;
function askFirst({ title, text, label, onYes }) {
  if ($('.ask')) return;
  askHandler = onYes;
  $('#app').insertAdjacentHTML('beforeend', `<div class="modal-backdrop ask"><div class="modal narrow confirm" role="alertdialog" aria-modal="true">
    <div class="modal-head"><div><p class="eyebrow">PLEASE CONFIRM</p><h2>${esc(title)}</h2></div></div><p class="modal-text">${esc(text)}</p>
    <div class="modal-actions">${btn('No, go back', 'ghost', 'data-action="ask-no"')}${btn(esc(label), 'red', 'data-action="ask-yes"')}</div></div></div>`);
  $('.ask [data-action="ask-no"]').focus();
}
A['ask-no'] = () => { askHandler = null; $('.ask')?.remove(); };
A['ask-yes'] = () => { const f = askHandler; A['ask-no'](); f?.(); };

/* ---------- Theme ---------- */
function themeChoice() { try { return localStorage.getItem('pl-theme'); } catch { return null; } }
/* Until a choice is saved, the admin console is dark and the public pages are light. */
function isDark() { const t = themeChoice() || memoryTheme; return t ? t === 'dark' : UI.route.page === 'admin'; }
let memoryTheme = null;
A.theme = () => {
  const next = isDark() ? 'light' : 'dark';
  memoryTheme = next;
  try { localStorage.setItem('pl-theme', next); } catch { /* storage blocked: keep it for this visit */ }
  render();
};

/* ---------- Keeping what was typed when the page redraws ---------- */
const drafts = new Map();
function remember(el) {
  if (!el.id || el.type === 'file') return;
  drafts.set(el.id, el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value);
}
function restoreDrafts() {
  drafts.forEach((value, id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (typeof value === 'boolean') el.checked = value; else el.value = value;
  });
}

/* ---------- Routing (#/page/tab/id) ---------- */
const ADMIN_TABS = ['overview', 'events', 'registrations', 'verification', 'approvals', 'results', 'announcements', 'lifters', 'payments', 'organizers', 'champions', 'news', 'reports', 'logs', 'archive', 'settings'];
const ORGANIZER_TABS = ['overview', 'events', 'registrations', 'verification', 'approvals', 'results', 'announcements', 'payments', 'reports', 'settings'];
const PAGES = ['home', 'events', 'results', 'news', 'login', 'register', 'account', 'setup', 'restore', 'change', 'admin', 'about', 'rules', 'contact', 'privacy', 'terms', 'safeguarding', 'wallet'];
function parseHash() {
  const [page = '', second = ''] = location.hash.replace(/^#\/?/, '').split('/');
  const p = PAGES.includes(page) ? page : 'home';
  if (p === 'admin') return { page: p, tab: ADMIN_TABS.includes(second) ? second : 'overview', id: '' };
  return { page: p, tab: '', id: second };
}
function go(path) {
  if (location.hash === '#/' + path) { applyRoute(); return; }
  location.hash = '/' + path;
}
let lastView = '';
function applyRoute() {
  const r = parseHash();
  if ((r.page === 'login' || (r.page === 'register' && !r.id)) && D.user) return location.replace(isStaff() ? '#/admin/overview' : '#/home');
  if (r.page === 'admin' && !isStaff()) return location.replace('#/login');
  if (r.page === 'admin' && isOrganizer() && !ORGANIZER_TABS.includes(r.tab)) return location.replace('#/admin/overview');
  if ((r.page === 'account' || r.page === 'setup') && !lifter()) return location.replace(isStaff() ? '#/admin/overview' : '#/login');
  // New accounts fill up their information first; only the policy pages can be read before that.
  if (lifter() && !D.user.profileDone && !['setup', 'change', 'about', 'rules', 'contact', 'privacy', 'terms', 'safeguarding', 'wallet'].includes(r.page)) return location.replace('#/setup');
  if (r.page === 'setup' && D.user.profileDone) return location.replace('#/home');
  if (r.page === 'restore' && !UI.restore) return location.replace('#/login');
  UI.route = r;
  if (r.page !== 'login') UI.verified = false;
  UI.mobileMenu = false;
  const view = r.page + r.tab + r.id; // Sign in and Register count as different pages: nothing carries over
  if (view !== lastView) { drafts.clear(); modal = null; lastView = view; UI.editProfile = false; UI.showPassword = false; UI.openResults = ''; window.scrollTo(0, 0); }
  render();
}

/* ---------- Rendering ---------- */
function render() {
  const focused = document.activeElement;
  const focusId = focused?.id, caret = focused && 'selectionStart' in focused ? focused.selectionStart : null;
  const scroll = $('.modal-backdrop')?.scrollTop || 0;
  const body = UI.route.page === 'admin' && isStaff() ? adminShell() : publicShell();
  const toastEl = $('.toast');
  $('#app')?.remove();
  document.body.insertAdjacentHTML('afterbegin', `<div id="app" class="app ${isDark() ? 'dark' : ''}">${body}${modalHtml()}</div>`);
  if (toastEl) document.body.appendChild(toastEl);
  restoreDrafts();
  afterRender();
  if ($('.modal-backdrop')) $('.modal-backdrop').scrollTop = scroll;
  const again = focusId && document.getElementById(focusId);
  if (again) {
    again.focus({ preventScroll: true });
    if (caret !== null && again.setSelectionRange) { try { again.setSelectionRange(caret, caret); } catch { /* number/date inputs */ } }
  }
  document.body.classList.toggle('modal-open', !!modal);
}
const hooks = []; // pages add work to run after each draw (for example, live form previews)
function afterRender() { hooks.forEach(f => f()); }

/* ---------- CSV and printing ---------- */
function downloadFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadCSV(name, rows) {
  // Text starting with = + - @ would run as a formula in Excel, so it gets a leading apostrophe.
  const cell = v => {
    let s = String(v ?? '');
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  // The byte-order mark makes Excel read ñ and ₱ correctly.
  downloadFile(name, '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
}
function printHtml(html) {
  $('#print-root')?.remove();
  document.body.insertAdjacentHTML('beforeend', `<div id="print-root">${html}</div>`);
  window.addEventListener('afterprint', () => $('#print-root')?.remove(), { once: true });
  window.print();
}

/* ---------- Number boxes accept only sensible values ---------- */
document.addEventListener('keydown', e => {
  if (e.target.type !== 'number') return;
  const whole = !String(e.target.step || '1').includes('.');
  if (['e', 'E', '+', '-'].includes(e.key) || (whole && e.key === '.')) e.preventDefault();
});
document.addEventListener('focusin', e => { if (e.target.type === 'number') e.target.dataset.last = e.target.value; });
document.addEventListener('input', e => {
  const el = e.target;
  if (el.type !== 'number' || el.value === '') return; // '' also means "still typing"
  const decimals = (String(el.step || '1').split('.')[1] || '').length;
  const max = el.max === '' ? 1000000 : Number(el.max);
  const digits = String(Math.floor(max)).length;
  const shape = new RegExp(decimals ? `^\\d{0,${digits}}(\\.\\d{0,${decimals}})?$` : `^\\d{0,${digits}}$`);
  if (!shape.test(el.value) || Number(el.value) > max) el.value = el.dataset.last || ''; // keep what was valid
  else el.dataset.last = el.value;
}, true); // runs before the value is remembered or used

/* When leaving a number box: nothing below its minimum, and snapped to its step (for example 0.5 kg). */
document.addEventListener('change', e => {
  const el = e.target;
  if (el.type !== 'number' || el.value === '') return;
  const min = el.min === '' ? 0 : Number(el.min), step = Number(el.step) || 1;
  if (Number(el.value) < min) {
    el.value = '';
    toast('Number too small', `The smallest value here is ${min}.`, 'error');
  } else {
    el.value = String(Math.round(Math.round(Number(el.value) / step) * step * 100) / 100);
  }
  el.dispatchEvent(new Event('input', { bubbles: true })); // keep totals and previews in step
}, true);
/* Peso boxes show a comma while typing: 3,000 and 30,000. */
const commas = v => v === '' || v == null ? '' : Number(v).toLocaleString('en-US');
T.money = el => {
  const digitsBefore = el.value.slice(0, el.selectionStart).replace(/\D/g, '').length;
  let digits = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (Number(digits) > Number(el.dataset.max)) digits = el.dataset.last ?? el.defaultValue.replace(/\D/g, ''); // keep what was valid
  el.dataset.last = digits;
  el.value = commas(digits);
  let at = 0; // leave the cursor after the same digit
  for (let seen = 0; at < el.value.length && seen < digitsBefore; at++) if (/\d/.test(el.value[at])) seen++;
  el.setSelectionRange(at, at);
  remember(el);
};
/* Scrolling over a focused number box must not change it. */
document.addEventListener('wheel', e => { if (e.target.type === 'number' && document.activeElement === e.target) e.target.blur(); }, { passive: true });

/* ---------- Event wiring ---------- */
document.addEventListener('click', e => {
  if (e.target.classList?.contains('modal-backdrop') && modal && !$('.modal form')) return closeModal();
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  e.preventDefault();
  A[el.dataset.action]?.(el, e);
});
document.addEventListener('change', e => {
  remember(e.target);
  const name = e.target.dataset?.change;
  if (name) C[name]?.(e.target, e);
});
document.addEventListener('input', e => {
  remember(e.target);
  const name = e.target.dataset?.input;
  if (name) T[name]?.(e.target, e);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const name = e.target.dataset.submit;
  if (name) A[name]?.(e.target, e);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('.ask')) return A['ask-no']();
  if (modal) closeModal();
  else if (UI.mobileMenu) { UI.mobileMenu = false; render(); }
});
window.addEventListener('hashchange', applyRoute);
document.addEventListener('DOMContentLoaded', applyRoute); // runs after every script has loaded
