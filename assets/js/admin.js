/* Admin console: sidebar layout and every admin page. */
'use strict';

const ADMIN_NAV = [
  ['Overview', [['overview', 'Overview', 'grid']]],
  ['Competition', [['events', 'Events', 'calendar'], ['registrations', 'Registrations', 'clipboard'], ['verification', 'Verification', 'shield'], ['approvals', 'Approvals', 'check'], ['results', 'Results', 'trophy'], ['announcements', 'Announcements', 'bell']]],
  ['Records', [['lifters', 'Lifters', 'users'], ['payments', 'Payments', 'card'], ['organizers', 'Organizers', 'user'], ['champions', 'Champions', 'star']]],
  ['Content', [['news', 'News', 'news']]],
  ['System', [['reports', 'Reports', 'chart'], ['logs', 'Activity Logs', 'activity'], ['archive', 'Archive', 'archive']]]
];
const ADMIN_TITLES = {
  overview: 'A clear view of your meets, entries and payments.',
  events: 'Create meets, edit them and watch the slots.',
  registrations: 'Every lifter entry appears here automatically.',
  verification: 'Review new entries and confirm their category.',
  results: 'Encode the lifts, then publish them to the public Results page.',
  lifters: 'Lifter accounts and their competition history.',
  payments: 'Check payment references and print receipts.',
  champions: 'Champion photos and history shown to the public.',
  news: 'Posts shown on the Home and News pages.',
  reports: 'Totals, charts, exports and a printable summary.',
  logs: 'The latest 200 actions: who did what, and when.',
  archive: 'Removed records. They no longer show on the website, and can be restored.',
  approvals: 'Changes that need another person’s approval.',
  announcements: 'Updates sent to lifters.',
  organizers: 'Accounts that manage competitions.',
  settings: 'Your password, contact links and backups.'
};

/* ---------- Archive: what was removed ---------- */
const ARCHIVE_PARTS = { users__lifter: 'Account', registrations: 'Meet entries', results: 'Results', evidence: 'Evidence', identity_files: 'Proof of identity',
  past_competitions: 'Past competitions', lifter_records: 'Verified results', events: 'Event', news: 'News post', champions: 'Champion', past_results: 'Outside result' };
const ARCHIVE_LABELS = { birthdate: 'Birthday', phone: 'Mobile number', zip: 'ZIP code', created_at: 'Created', only_category: 'Category', only_division: 'Category', reg_start: 'Registration opens',
  reg_end: 'Registration closes', capacity: 'Slots', original_name: 'File', meet_name: 'Meet', meet_date: 'Date', age_division: 'Division', weight_class: 'Weight class',
  past_total: 'Competitions before joining', declared_at: 'Confirmed as true', competed_before: 'Marked as competed' };
// Internal columns that mean nothing to a reader.
const ARCHIVE_SKIP = /(^id$|_id$|^photo$|^stored_name$|^mime$|^size$|_hash$|_token$|^profile_done$|^history_done$|^requested$|^id_status$|^id_note$|^status$|^paid_via$|^published$)/;
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
function archiveParts(item) {
  return Object.entries(item.records).filter(([table]) => ARCHIVE_PARTS[table]).map(([table, rows]) => `<h4>${ARCHIVE_PARTS[table]}${rows.length > 1 ? ` (${rows.length})` : ''}</h4>${rows.map(row =>
    `<div class="detail-grid archive-grid">${Object.entries(row).filter(([k, v]) => !ARCHIVE_SKIP.test(k) && v !== null && v !== '').map(([k, v]) => `<div><small>${ARCHIVE_LABELS[k] || capital(k.replace(/_/g, ' '))}</small><b>${esc(v)}</b></div>`).join('')}</div>`).join('')}`).join('');
}
function archiveView() {
  const rows = (D.archive || []).map(a => `<tr><td>${fmtTime(a.at)}</td><td>${esc(capital(a.kind))}</td><td><b>${esc(a.name)}</b></td><td>${esc(a.by)}</td><td>${a.files.length || '—'}</td>
    <td class="row-actions">${btn('View', 'ghost', `data-action="view-archive" data-id="${a.id}"`)}</td></tr>`);
  return { body: removedTable() + (rows.length ? `<h3 class="group-title">Earlier copies and replaced photos</h3>${table(['Removed on', 'What', 'Name', 'Removed by', 'Files', 'Actions'], rows, '')}` : '') };
}
A['view-archive'] = el => {
  const id = el.dataset.id;
  openModal('archive', () => {
    const a = D.archive.find(x => x.id === id);
    return `${modalHead('ARCHIVED', a.name, `${capital(a.kind)} · removed ${fmtTime(a.at)} by ${a.by}`)}<div class="modal-scroll">
      ${a.files.length ? `<h4>Files</h4><p class="id-files">${a.files.map((f, i) => `<a href="api.php?action=archive_file&id=${a.id}&n=${i}" target="_blank" rel="noopener">File ${i + 1} (${esc(f.split('.').pop().toUpperCase())})</a>`).join(' · ')}</p>` : ''}
      ${archiveParts(a) || '<p class="muted">Only the files were kept for this one.</p>'}
      <p class="muted">Also saved on the computer in data\\archive\\${esc(a.folder)}</p></div>
      <div class="modal-actions">${btn('Close', 'black', 'data-action="close-modal"')}</div>`;
  }, true);
};

const pending = () => D.registrations.filter(r => r.status === 'For verification' || r.status === 'Evidence needed');
const approved = () => D.registrations.filter(r => r.status === 'Approved');
/* The events this person manages: all of them for the admin. */
const myEvents = () => isOrganizer() ? D.events.filter(e => e.organizerId === D.user.id) : D.events;
const verifiedFees = () => D.registrations.filter(r => r.paymentVerified && isActive(r)).reduce((s, r) => s + r.fee, 0);

function adminShell() {
  const tab = UI.route.tab;
  // Settings is opened from the round menu at the top, so it has no sidebar entry.
  const label = ADMIN_NAV.flatMap(g => g[1]).find(x => x[0] === tab)?.[1] || 'Settings';
  const badge = { verification: pending().length + idQueue().length, approvals: approvalsWaiting() };
  // Organizers see only the pages for their own events.
  const nav = ADMIN_NAV.map(([group, items]) => [group, items.filter(([key]) => !isOrganizer() || ORGANIZER_TABS.includes(key))]).filter(([, items]) => items.length);
  const side = `<aside class="sidebar ${UI.mobileMenu ? 'open' : ''}">${brand()}
    <nav>${nav.map(([group, items]) => `<p>${group}</p>${items.map(([key, name, icon]) => `<a class="${tab === key ? 'active' : ''}" href="#/admin/${key}">${I(icon, 17)}<span>${name}</span>${badge[key] ? `<em>${badge[key]}</em>` : ''}</a>`).join('')}`).join('')}</nav>
    </aside>`;
  const views = {
    overview: overviewView, events: eventsView, registrations: registrationsView, verification: verificationView, results: resultsView,
    lifters: liftersView, payments: paymentsView, champions: championsView, news: newsView, reports: reportsView, logs: logsView, archive: archiveView, settings: settingsView,
    approvals: approvalsView, announcements: announcementsView, organizers: organizersView
  };
  const view = views[tab]();
  return `<div class="admin">${side}${UI.mobileMenu ? '<button type="button" class="side-scrim" data-action="menu" aria-label="Close menu"></button>' : ''}
    <main class="admin-main"><div class="admin-topbar"><button type="button" class="btn btn-ghost side-toggle" data-action="menu">${I('menu')} Menu</button><div class="account-tools">${notifBell()}${userMenu()}</div></div>
      <div class="admin-heading"><div><p class="eyebrow">${isAdmin() ? 'ADMIN' : `ORGANIZER (${LEVEL_LABELS[myLevel()].toUpperCase()})`} CONSOLE · ${fmtDate(D.today).toUpperCase()}</p><h1>${label}</h1><p>${ADMIN_TITLES[tab]}</p></div><div class="button-row">${view.actions || ''}</div></div>
      ${view.body}</main></div>`;
}

const stats = items => `<div class="stat-grid">${items.map(([name, value, note, tone]) => `<div><span>${name}</span><b>${value}</b><small class="${tone || ''}">${note}</small></div>`).join('')}</div>`;
const table = (head, rows, none) => rows.length
  ? `<div class="card flush table-scroll"><table class="table"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  : `<div class="card">${empty(none)}</div>`;
const person = (name, sub) => `<div class="person"><i class="initial">${esc(initials(name))}</i><div><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`;
const searchBox = (id, value, handler, placeholder) => `<label class="search-box">${I('search')}<input id="${id}" data-input="${handler}" value="${esc(value)}" placeholder="${placeholder}" aria-label="${placeholder}"></label>`;
const redraw = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };

/* ---------- Bar chart (one series, with a hover value and a table in Reports) ---------- */
function lastMonths(n) {
  const now = toDate(D.today);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: MONTHS[d.getMonth()], year: d.getFullYear() };
  });
}
function monthly(mode) {
  return lastMonths(12).map(m => {
    const list = D.registrations.filter(r => isActive(r) && r.createdAt.startsWith(m.key));
    return { ...m, value: mode === 'fees' ? list.filter(r => r.paymentVerified).reduce((s, r) => s + r.fee, 0) : list.length };
  });
}
function chart(mode) {
  const data = monthly(mode);
  const top = Math.max(1, ...data.map(d => d.value));
  const max = mode === 'fees' ? Math.ceil(top / 1000) * 1000 : Math.ceil(top / 4) * 4;
  const show = v => mode === 'fees' ? peso(v) : String(v);
  return `<div class="chart" role="img" aria-label="${mode === 'fees' ? 'Verified fees' : 'Entries'} per month for the last 12 months">
    <div class="y-axis">${[max, max / 2, 0].map(v => `<span>${show(v)}</span>`).join('')}</div>
    <div class="bars">${data.map(d => `<div class="bar" tabindex="0" data-tip="${esc(`${d.label} ${d.year}: ${show(d.value)}`)}"><i style="height:${d.value / max * 100}%"></i><span>${d.label}</span></div>`).join('')}</div></div>`;
}

/* ---------- Overview ---------- */
function overviewView() {
  const open = myEvents().filter(canRegister);
  const evidence = D.registrations.filter(r => r.status === 'Evidence needed').length;
  const forReview = D.registrations.filter(r => r.status === 'For verification').length;
  const month = D.today.slice(0, 7);
  const noResults = myEvents().filter(e => isPast(e) && !e.cancelled && approved().some(r => r.eventId === e.id) && !D.results.some(x => x.eventId === e.id && x.published));
  // [title, what it means, count, page, colour when there is something]. "Waiting for the lifter" is for information only.
  const needs = [
    ['Entries to review', 'New entries to approve, reject or ask more files for.', forReview, 'verification', 'red'],
    ['Requests to approve', 'Refunds and changes to locked records that need your OK.', approvalsWaiting(), 'approvals', 'red'],
    ['Unpaid entries', 'No payment confirmed yet. Confirm venue payments here.', D.registrations.filter(r => isActive(r) && !r.paymentVerified).length, 'payments', 'yellow'],
    ['Results to post', 'Finished meets with approved lifters but no results yet.', noResults.length, 'results', 'yellow'],
    ['Meets almost full', 'Meets with 3 slots or fewer left, or already full.', myEvents().filter(e => !isPast(e) && !e.cancelled && left(e) <= 3).length, 'events', 'yellow'],
    ['Waiting for the lifter', 'You asked for more files. The entry returns to review once they send them.', evidence, 'verification', 'gray']
  ];
  const todo = needs.filter(([, , n, , tone]) => n > 0 && tone !== 'gray').length;
  const quick = [['events', 'Create event', 'Add a new meet'], ['verification', 'Review entries', 'Approve or ask for evidence'], ['results', 'Enter results', 'Encode and publish lifts'],
    isAdmin() ? ['champions', 'Add champion', 'Update the Hall of Champions'] : ['announcements', 'Announcements', 'Update your lifters']];
  return {
    body: stats([
      ['Total entries', D.registrations.length, `${D.users.length} lifter(s)${isOrganizer() ? ' in your events' : ''}`],
      ['Pending review', pending().length, pending().length ? 'Needs a decision' : 'All clear', pending().length ? 'yellow-text' : ''],
      ['Approved entries', approved().length, 'Cleared to compete'],
      ['Verified fees', peso(verifiedFees()), 'Checked payments'],
      ['Open meets', open.length, `${open.reduce((s, e) => s + left(e), 0)} slots remaining`],
      ['New lifters', D.users.filter(u => u.createdAt.startsWith(month)).length, 'Joined this month']
    ]) + `<div class="split">
      <section class="card"><div class="card-head"><div><h3>Performance</h3><p class="muted">${UI.chartMode === 'fees' ? 'Verified fees by entry month' : 'Active entries by month'}, last 12 months</p></div>
        <div class="filter-pills">${[['entries', 'Entries'], ['fees', 'Fees']].map(([k, n]) => `<button type="button" class="${UI.chartMode === k ? 'active' : ''}" data-action="chart-mode" data-id="${k}">${n}</button>`).join('')}</div></div>${chart(UI.chartMode)}</section>
      <section class="card"><div class="card-head"><div><h3>Needs action</h3><p class="muted">${todo ? `${todo} thing${todo > 1 ? 's' : ''} to do. Click a line to open it.` : 'All clear. Nothing needs you right now.'}</p></div></div><div class="action-list">${needs.map(([name, what, n, to, tone]) => `<a href="#/admin/${to}" class="${n ? '' : 'none'}"><span><b>${name}</b><small>${what}</small></span><em class="count ${n ? tone : ''}">${n}</em>${I('arrow', 15)}</a>`).join('')}</div></section></div>
      <section class="card"><div class="card-head"><h3>Quick access</h3></div><div class="quick">${quick.map(([to, name, note]) => `<a href="#/admin/${to}"><span><b>${name}</b><small>${note}</small></span>${I('arrow', 16)}</a>`).join('')}</div></section>`
  };
}
A['chart-mode'] = el => { UI.chartMode = el.dataset.id; render(); };

/* ---------- Photos (events, news, champions) ---------- */
const photoField = (id, current, label, hint) => `${field(current ? `Replace ${label}` : `${label[0].toUpperCase() + label.slice(1)} (optional)`, `<input id="${id}" type="file" accept="image/jpeg,image/png,image/webp">`, `${hint} JPG, PNG or WEBP up to 3 MB.`, 'wide')}
  ${current ? `<div class="photo-current wide"><img src="${esc(current)}" alt="Current ${label}"><label class="check"><input type="checkbox" id="${id}-remove"> Remove this ${label}</label></div>` : ''}`;
/* Puts the text fields and the chosen photo in one upload. Returns null when the photo is too big. */
function withPhoto(values, inputId) {
  const file = $('#' + inputId)?.files[0];
  if (file && file.size > 3 * 1024 * 1024) { toast('Photo too large', 'Please use a photo under 3 MB.', 'error'); return null; }
  const fd = new FormData();
  Object.entries(values).forEach(([k, v]) => fd.append(k, v));
  if (file) fd.append('photo', file);
  if ($('#' + inputId + '-remove')?.checked) fd.append('removePhoto', '1');
  return fd;
}
const thumb = path => path ? `<img class="thumb" src="${esc(path)}" alt="">` : '<span class="thumb none" aria-hidden="true"></span>';

/* ---------- Events ---------- */
/* Who may take the slots. Choosing Male or Female simply gives the other group no slots. */
const SLOT_MODES = [['both', 'Male & Female'], ['male', 'Male'], ['female', 'Female'], ['shared', 'Shared Slots']];
const SLOT_HELP = {
  '': 'Choose who can join. The slot boxes then show under Slots.',
  both: 'Male and female lifters, each with their own number of slots.',
  male: 'Male lifters can register.',
  female: 'Female lifters can register.',
  shared: 'Male and female lifters share one total. First come, first served.'
};
const slotMode = e => !e ? '' : !bySex(e) ? 'shared' : e.femaleSlots === 0 ? 'male' : e.maleSlots === 0 ? 'female' : 'both';
const eventInputs = (p, e) => [
  formSection(1, 'Event details', '', `
    ${field('Event name', input(p + '-name', e?.name || '', 'placeholder="e.g. Visayas Open" maxlength="120"'), '', 'wide')}
    ${field('Venue', input(p + '-place', e?.place || '', 'placeholder="Venue name and street" maxlength="160" autocomplete="off"'), '', 'wide')}
    ${field('Province', select(p + '-province', [['', 'Choose province'], ...D.places.provinces], e?.province || '', `data-change="eventProvince" data-prefix="${p}"`))}
    <label class="field"><span>City / municipality</span><div id="${p}-city-box" data-province="${esc(e?.province || '')}" data-city="${esc(e?.city || '')}">${eventCity(p, e?.province || '', e?.city || '')}</div></label>
    ${isAdmin() ? field('Organizer', select(p + '-organizer', [['', 'Managed by the admin'], ...D.organizers.filter(o => o.status === 'active' || o.id === e?.organizerId).map(o => [o.id, `${o.name} (${LEVEL_LABELS[o.level]})`])], e?.organizerId || ''), 'The organizer manages this event’s entries, payments and results.', 'wide') : ''}
    ${field('Meet date', input(p + '-date', e?.date || '', `type="date" ${e ? '' : `min="${D.today}"`}`))}
    ${field('Registration fee (₱)', withUnit(input(p + '-fee', commas(e ? e.fee : 1500), 'type="text" inputmode="numeric" data-input="money" data-max="50000" maxlength="6"'), '₱', true), 'Put 0 if free.')}`),
  formSection(2, 'Registration period', 'Leave blank to open right away and stay open until the meet.', `
    ${field('Opens', input(p + '-start', e?.regStart || '', 'type="date"'))}
    ${field('Closes', input(p + '-end', e?.regEnd || '', 'type="date"'))}`),
  formSection(3, 'Who can join', '', `
    ${field('Lifters', select(p + '-mode', [['', 'Please select'], ...SLOT_MODES], slotMode(e), `data-slots="${p}" data-input="slotCount"`), `<span id="${p}-mode-help"></span>`, 'wide')}
    ${field('Category', select(p + '-category', [['', 'Please select'], ['all', 'All categories'], ...LEVELS, ...DIVISIONS], e ? e.category || e.division || 'all' : '', 'data-input="slotCount"'), `<span id="${p}-category-help"></span>`, 'wide')}`),
  formSection(4, 'Slots', 'Registration closes automatically when the slots are full.', `
    <p class="muted wide for-none">Choose the lifters under “Who can join” first.</p>
    ${field('Male slots', input(p + '-male', e?.maleSlots || '', 'type="number" min="1" max="1000" step="1" placeholder="e.g. 8" data-input="slotCount"'), '', 'for-male')}
    ${field('Female slots', input(p + '-female', e?.femaleSlots || '', 'type="number" min="1" max="1000" step="1" placeholder="e.g. 8" data-input="slotCount"'), '', 'for-female')}
    ${field('Number of slots', input(p + '-cap', e && !bySex(e) ? e.capacity : '', 'type="number" min="1" max="2000" step="1" placeholder="e.g. 40" data-input="slotCount"'), 'Anyone can take these, male or female.', 'for-shared wide')}
    ${field('Total slots', input(p + '-total', '0', 'readonly tabindex="-1"'), '', 'for-auto')}`),
  formSection(5, 'Poster', '', photoField(p + '-photo', e?.photo, 'poster', 'Shown on the Home and Events pages.'))
].join('');

/* Explains the choices, shows the slot boxes that apply and adds up the total. */
function syncSlots() {
  $$('select[data-slots]').forEach(who => {
    const p = who.dataset.slots, mode = who.value, form = who.closest('form'), category = val(p + '-category');
    $('#' + p + '-mode-help').textContent = SLOT_HELP[mode];
    $('#' + p + '-category-help').textContent = !category ? 'Choose who can compete.' : category === 'all' ? 'Any category can join.' : `${category}: ${DIVISIONS.includes(category) ? `${category} lifters who have competed before` : levelRule(category)}.`;
    $('.for-none', form).hidden = !!mode;
    $('.for-male', form).hidden = !(mode === 'both' || mode === 'male');
    $('.for-female', form).hidden = !(mode === 'both' || mode === 'female');
    $('.for-shared', form).hidden = mode !== 'shared';
    $('.for-auto', form).hidden = !mode || mode === 'shared';
    $('#' + p + '-total').value = (mode !== 'female' ? Number(val(p + '-male')) || 0 : 0) + (mode !== 'male' ? Number(val(p + '-female')) || 0 : 0);
  });
}
hooks.push(syncSlots);
T.slotCount = () => syncSlots();

const eventValues = p => {
  const mode = val(p + '-mode');
  const maleSlots = mode === 'shared' ? '' : mode === 'female' ? '0' : val(p + '-male');
  const femaleSlots = mode === 'shared' ? '' : mode === 'male' ? '0' : val(p + '-female');
  return {
    name: val(p + '-name'), place: val(p + '-place'), province: val(p + '-province'), city: val(p + '-city'), organizerId: val(p + '-organizer'), date: val(p + '-date'), regStart: val(p + '-start'), regEnd: val(p + '-end'),
    mode, maleSlots, femaleSlots, category: val(p + '-category') === 'all' ? '' : val(p + '-category'),
    capacity: mode === 'shared' ? Math.floor(Number(val(p + '-cap'))) : Number(maleSlots) + Number(femaleSlots),
    fee: val(p + '-fee') === '' ? -1 : Number(val(p + '-fee').replace(/,/g, ''))
  };
};
/* Says what is still missing, or '' when the event can be saved. */
function eventProblem(v) {
  if (!v.name || !v.place || !v.date) return 'Fill in the event name, venue and meet date.';
  if (!(v.fee >= 0)) return 'Enter the registration fee (0 if free).';
  if ((v.mode === 'both' || v.mode === 'male') && !(Number(v.maleSlots) >= 1)) return 'Enter the male slots.';
  if ((v.mode === 'both' || v.mode === 'female') && !(Number(v.femaleSlots) >= 1)) return 'Enter the female slots.';
  if (v.mode === 'shared' && !(v.capacity >= 1)) return 'Enter the number of slots.';
  return '';
}

function eventsView() {
  const manager = myLevel() >= 2;
  const rows = [...myEvents()].sort((a, b) => b.date.localeCompare(a.date)).map(e => {
    const [status, tone] = evStatus(e);
    const actions = btn('Slot map', 'ghost', `data-action="slot-map" data-id="${e.id}"`)
      + (manager && !e.cancelled ? btn('Edit', 'ghost', `data-action="edit-event" data-id="${e.id}"`) + (isPast(e) ? '' : btn('Cancel event', 'ghost', `data-action="cancel-event" data-id="${e.id}"`)) : '')
      + (manager && !e.entries ? btn('Remove', 'danger', `data-action="delete-event" data-id="${e.id}"`) : '');
    return `<tr><td><div class="thumb-cell">${thumb(e.photo)}<b>${esc(e.name)}</b></div>${e.division || e.category ? `<small class="muted">${esc([e.division, e.category].filter(Boolean).join(' · '))} only</small>` : ''}${sexOnly(e) ? `<br><small class="muted">${sexOnly(e)} only</small>` : ''}${isAdmin() && e.organizer ? `<br><small class="muted">Organizer: ${esc(e.organizer)}</small>` : ''}</td><td>${fmtShort(e.date)}${windowText(e) ? `<br><small class="muted">${windowText(e)}</small>` : ''}</td><td>${esc(e.place)}${e.city ? `<br><small class="muted">${esc(`${e.city}, ${e.province}`)}</small>` : ''}</td><td>${bySex(e) ? [['Male', e.maleTaken, e.maleSlots], ['Female', e.femaleTaken, e.femaleSlots]].filter(x => x[2] > 0 || x[1] > 0).map(([s, n, size]) => `${s} ${n}/${size}`).join('<br>') : `${e.taken} / ${e.capacity}`}</td><td>${tag(status, tone)}${e.cancelled ? `<br><small class="muted">${esc(e.cancelReason)}</small>` : ''}</td><td>${peso(e.fee)}</td>
      <td class="row-actions">${actions}</td></tr>`;
  });
  return {
    actions: manager ? btn(`${I('plus')} Create event`, 'red', 'data-action="new-event"') : '',
    body: table(['Event', 'Date', 'Venue', 'Registered', 'Status', 'Fee', 'Actions'], rows, isOrganizer() ? 'No events are assigned to you yet.' : 'No events yet.')
  };
}
/* Adding something starts with a button; the form then opens in a dialog. */
const addDialog = (id, submit, eyebrow, title, sub, fields, label) => openModal(id, () => `${modalHead(eyebrow, title, sub)}<form data-submit="${submit}" novalidate><div class="form-grid">${fields()}</div>
  <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">${label}</button></div></form>`, true);
A['new-event'] = () => addDialog('event', 'create-event', 'NEW EVENT', 'Create an event', 'A news post is published automatically when you create an event.', () => eventInputs('ev'), 'Create event');
A['create-event'] = () => {
  const v = eventValues('ev');
  if (missing([['ev-name', 'Type the event name.'], ['ev-place', 'Type the venue.'], ['ev-province', 'Choose the province.'], ['ev-city', 'Choose the city.'], ['ev-date', 'Choose the meet date.'], ['ev-fee', 'Enter the fee (0 if free).'], ['ev-mode', 'Choose who can join.'], ['ev-category', 'Choose a category.']])) return;
  if (eventProblem(v)) return toast('One more thing', eventProblem(v), 'error');
  const fd = withPhoto(v, 'ev-photo');
  if (fd) askFirst({ title: 'Create this event?', text: `${v.name} on ${fmtDate(v.date)}. A news post is published too.`, label: 'Yes, create it',
    onYes: () => send('create_event', fd, { form: true, done: 'Event created', detail: 'A news post was published automatically.' }) });
};
A['edit-event'] = el => {
  const id = el.dataset.id;
  openModal('event', () => `${modalHead('EDIT EVENT', findEvent(id).name)}<form data-submit="update-event" data-id="${id}" novalidate><div class="form-grid">${eventInputs('ed', findEvent(id))}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">Save changes</button></div></form>`, true);
};
A['update-event'] = form => {
  const v = eventValues('ed');
  if (missing([['ed-name', 'Type the event name.'], ['ed-place', 'Type the venue.'], ['ed-province', 'Choose the province.'], ['ed-city', 'Choose the city.'], ['ed-date', 'Choose the meet date.'], ['ed-fee', 'Enter the fee (0 if free).'], ['ed-mode', 'Choose who can join.'], ['ed-category', 'Choose a category.']])) return;
  if (eventProblem(v)) return toast('One more thing', eventProblem(v), 'error');
  const fd = withPhoto({ ...v, id: form.dataset.id }, 'ed-photo');
  if (fd) send('update_event', fd, { form: true }).then(reply => reply && toast('Event updated',
    { updated: 'Its news post was updated too.', kept: 'Its news post was edited by hand, so that part was left as it is.' }[reply.news] || ''));
};
A['delete-event'] = el => {
  const e = findEvent(el.dataset.id);
  if (e.entries) return toast('Cannot remove this event', 'It has entries. Cancel it instead.', 'error');
  reasonDialog({ eyebrow: 'REMOVE EVENT', title: e.name, sub: 'The event and its news post are hidden. The admin can restore them from the Archive.', hint: 'Reason for removing', label: 'Remove event',
    onSubmit: reason => send('delete_event', { id: e.id, reason }, { done: 'Event removed' }) });
};
A['cancel-event'] = el => {
  const e = findEvent(el.dataset.id);
  reasonDialog({ eyebrow: 'CANCEL EVENT', title: e.name, sub: `${e.entries} entry record(s). The lifters are told the reason. Cancelling cannot be undone.`, hint: 'Reason (lifters will see this)', label: 'Cancel this event',
    onSubmit: reason => send('cancel_event', { id: e.id, reason }, { done: 'Event cancelled', detail: 'The lifters were notified.' }) });
};
function slotMap(id) {
  const e = findEvent(id);
  const list = D.registrations.filter(r => r.eventId === id && isActive(r)).sort((a, b) => Number(a.id) - Number(b.id));
  const tone = s => ({ Approved: 'approved', 'For verification': 'pending', 'Evidence needed': 'evidence' }[s]);
  const cells = (entries, size) => `<div class="slot-grid">${Array.from({ length: Math.max(size, entries.length) }, (_, i) => {
    const r = entries[i], n = String(i + 1).padStart(2, '0');
    return r ? `<button type="button" class="slot ${tone(r.status)}" data-action="view-entry" data-id="${r.id}"><b>Slot ${n}</b><span>${esc(r.name)}</span><small>${esc(r.status)}</small></button>`
      : `<div class="slot"><b>Slot ${n}</b><span>Available</span><small>Open</small></div>`;
  }).join('')}</div>`;
  const grid = bySex(e)
    ? ['Male', 'Female'].filter(sex => (sex === 'Male' ? e.maleSlots : e.femaleSlots) > 0 || list.some(r => r.sex === sex)).map(sex => { const group = list.filter(r => r.sex === sex), size = sex === 'Male' ? e.maleSlots : e.femaleSlots; return `<h4 class="slot-title">${sex} · ${group.length} of ${size}</h4>${cells(group, size)}`; }).join('')
    : cells(list, e.capacity);
  return `${modalHead('SLOT MAP', e.name, `${list.length} of ${e.capacity} slots taken`)}<div class="legend"><span><i class="approved"></i>Approved</span><span><i class="pending"></i>For verification</span><span><i class="evidence"></i>Evidence needed</span><span><i></i>Available</span></div>${grid}<div class="modal-actions">${btn('Close', 'black', 'data-action="close-modal"')}</div>`;
}
A['slot-map'] = el => { const id = el.dataset.id; openModal('slots', () => slotMap(id), true); };

/* ---------- Entry details (used by several pages) ---------- */
function entryDetails(r) {
  const standing = D.users.find(u => u.id === r.userId)?.standing;
  const items = [['Category', r.category], ['Best verified total', standing?.total ? `${kg(standing.total)} kg · ${scoreText(standing.gl)} GL points` : 'None on file'], ['Meets competed before this entry', r.experience], ['Sex / division', `${r.sex || '—'} · ${r.ageDivision || '—'}`], ['Birthdate', fmtDate(r.birthdate)],
    ['Bodyweight / class', `${kg(r.weight)} kg · ${r.weightClass}`], ['Equipment', r.equipment], ['Payment', `${r.paymentMethod} · ${r.paymentReference || r.payCode || 'no reference yet'} · ${peso(r.fee)}`], ['Payment check', r.paymentVerified ? 'Verified' : 'Not yet verified'],
    ['Emergency contact', `${r.emergencyName} · ${r.emergencyPhone}`], ['Submitted', fmtTime(r.createdAt)], ['ID check', ID_STATES[D.users.find(u => u.id === r.userId)?.idStatus || ''][0]]];
  return `<div class="detail-grid">${items.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
    ${healthBlock(D.users.find(u => u.id === r.userId)?.medical)}
    <div class="evidence"><h4>Submitted evidence</h4>${r.evidence.length ? r.evidence.map(x => `<div><span><b>${esc(x.label)}</b> · ${esc(x.name)}</span><a class="btn btn-ghost" href="api.php?action=evidence&id=${x.id}" target="_blank" rel="noopener">View file</a></div>`).join('') : '<div><span>No evidence submitted yet.</span></div>'}</div>`;
}
A['view-entry'] = el => {
  const id = el.dataset.id;
  openModal('view', () => { const r = findReg(id); return `${modalHead('ENTRY', r.name, `${r.email} · ${evName(r.eventId)}`)}<div class="modal-scroll">${tag(r.status, statusTone(r.status))}${r.note ? `<p class="muted">Note: ${esc(r.note)}</p>` : ''}${entryDetails(r)}</div><div class="modal-actions">${btn('Close', 'black', 'data-action="close-modal"')}</div>`; }, true);
};

/* ---------- Status changes (rejecting needs a reason; approved and rejected entries are then locked) ---------- */
function setStatus(id, status) {
  if (status === 'Rejected') return rejectDialog(id);
  const r = findReg(id);
  const go = () => send('set_status', { id, status }, { done: 'Status updated', detail: `${r.name}: ${status}` });
  if (status !== 'Approved') return void go();
  confirmDialog({ title: `Approve ${r.name}?`, text: `${evName(r.eventId)}, as ${r.category}. After approving, a change needs another person’s approval.`, label: 'Yes, approve', onConfirm: go });
}
function rejectDialog(id) {
  openModal('reject', () => `${modalHead('REJECT ENTRY', findReg(id).name, evName(findReg(id).eventId))}<form data-submit="reject-entry" data-id="${id}" novalidate><div class="form-grid">${field('Reason (the lifter will see this)', '<textarea id="reject-reason" maxlength="500" rows="4" placeholder="e.g. The payment reference could not be found."></textarea>', '', 'wide')}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">Reject entry</button></div></form>`);
}
A['reject-entry'] = form => {
  const note = val('reject-reason');
  if (!note) return toast('Reason needed', 'Write why the entry is rejected.', 'error');
  send('set_status', { id: form.dataset.id, status: 'Rejected', note }, { done: 'Entry rejected', detail: 'The lifter can see the reason.' });
};

/* ---------- Registrations ---------- */
function filteredEntries() {
  const q = UI.adminSearch.toLowerCase();
  return D.registrations.filter(r => (UI.regStatus === 'All' || r.status === UI.regStatus) && (UI.regEvent === 'All' || r.eventId === UI.regEvent) && (r.name + ' ' + r.email + ' ' + evName(r.eventId)).toLowerCase().includes(q)).reverse();
}
function registrationsTable() {
  const rows = filteredEntries().map(r => `<tr><td>${person(r.name, r.email)}</td><td>${esc(evName(r.eventId))}</td><td>${esc(r.category)} · ${esc(r.weightClass)} · ${esc(r.equipment)}</td><td>${peso(r.fee)}</td><td>${tag(r.status, statusTone(r.status))}</td>
    <td class="row-actions">${r.status === 'Cancelled' ? '' : waitingRequest(r.id) ? tag('Change waiting for approval', 'yellow') : ['Approved', 'Rejected'].includes(r.status) ? btn('Request change', 'ghost', `data-action="ask-change" data-id="${r.id}"`) : select('status-' + r.id, STATUSES, r.status, `data-change="regStatusChange" data-id="${r.id}" aria-label="Change status for ${esc(r.name)}"`)}${btn('View', 'ghost', `data-action="view-entry" data-id="${r.id}"`)}</td></tr>`);
  return table(['Lifter', 'Event', 'Category', 'Fee', 'Status', 'Decision'], rows, D.registrations.length ? 'No entries match these filters.' : 'No registrations yet. Entries appear here as soon as lifters register.');
}
function registrationsView() {
  return {
    actions: btn(`${I('download')} Export CSV`, 'ghost', 'data-action="export-entries"'),
    body: `<div class="toolbar">${searchBox('admin-search', UI.adminSearch, 'adminSearch', 'Search lifter or meet')}<div class="button-row">
      ${select('filter-status', [['All', 'All status'], ...STATUSES, 'Cancelled'], UI.regStatus, 'data-change="regStatusFilter" aria-label="Filter by status"')}
      ${select('filter-event', [['All', 'All events'], ...myEvents().map(e => [e.id, e.name])], UI.regEvent, 'data-change="regEventFilter" aria-label="Filter by event"')}</div></div>
      <div id="reg-table">${registrationsTable()}</div>`
  };
}
T.adminSearch = el => { UI.adminSearch = el.value; redraw('reg-table', registrationsTable()); };
C.regStatusFilter = el => { UI.regStatus = el.value; redraw('reg-table', registrationsTable()); };
C.regEventFilter = el => { UI.regEvent = el.value; redraw('reg-table', registrationsTable()); };
C.regStatusChange = el => {
  const id = el.dataset.id, status = el.value;
  drafts.delete(el.id);
  el.value = findReg(id).status; // show the saved value until the server accepts the change
  setStatus(id, status);
};
const entryRows = () => [
  ['Lifter', 'Email', 'Event', 'Sex', 'Division', 'Category', 'Previous meets', 'Bodyweight', 'Weight class', 'Equipment', 'Fee', 'Payment method', 'Payment reference', 'Payment verified', 'Status'],
  ...D.registrations.map(r => [r.name, r.email, evName(r.eventId), r.sex, r.ageDivision, r.category, r.experience, r.weight, r.weightClass, r.equipment, r.fee, r.paymentMethod, r.paymentReference, r.paymentVerified ? 'Yes' : 'No', r.status])];
const exportEntries = () => downloadCSV('powerlift-registrations.csv', entryRows());
A['export-entries'] = exportEntries;

/* ---------- Verification ---------- */
/* Lifters whose proof of identity is waiting to be checked. */
const idQueue = () => isAdmin() ? D.users.filter(u => u.idStatus === 'review' && u.status === 'active') : []; // identity checks are the admin's
const pastText = u => u.pastMeets?.length ? (u.pastTotal > u.pastMeets.length ? `${u.pastTotal} in all, latest: ` : '') + u.pastMeets.map(m => `${m.name} (${fmtShort(m.date)}, ${m.division})`).join('; ') : u.historyDone ? 'none' : 'not answered';
function identityChecks() {
  const list = idQueue();
  if (!list.length) return '';
  return `<div class="card id-checks"><p class="eyebrow">ID CHECKS · ${list.length}</p>${list.map(u => `<div class="id-row">${person(u.name, `${u.sex} · born ${fmtDate(u.birthdate)}`)}<p class="id-files"><span class="id-files-label">Proof sent (click to view):</span>${idLinks(u.idFiles)}</p><div class="button-row">${btn('Not accepted', 'ghost', `data-action="id-reject" data-id="${u.id}"`)}${btn('Verify', 'black', `data-action="id-verify" data-id="${u.id}"`)}</div><p class="muted id-history">Past competitions: ${esc(pastText(u))}</p>${documentChecks(u)}</div>`).join('')}</div>`;
}
A['id-verify'] = el => {
  const u = D.users.find(x => x.id === el.dataset.id);
  const flagged = docProblems(u).length;
  confirmDialog({ title: `Is ${u.name}’s proof correct?`, text: `Check that the files show ${u.name}, born ${fmtDate(u.birthdate)}, ${u.sex}${!u.pastMeets?.length ? '' : u.idFiles?.some(f => f.label === ID_LABELS[2]) ? ', and prove the past competitions listed. Then add their official lifts under Lifters, View profile' : '. No proof of past competitions was sent (it is optional)'}.${flagged ? ` The automatic check found ${flagged} thing${flagged > 1 ? 's' : ''} to look at.` : ''}`, label: 'Yes, verify',
    onConfirm: () => send('check_identity', { id: u.id, ok: true }, { done: 'ID verified' }) });
};
A['id-reject'] = el => {
  const u = D.users.find(x => x.id === el.dataset.id);
  openModal('id-reject', () => `${modalHead('PROOF NOT ACCEPTED', u.name, 'The lifter can then correct their details and send proof again.')}
    <form data-submit="id-reject-send" data-id="${u.id}" novalidate><div class="form-grid">${field('Reason (the lifter will see this)', '<textarea id="id-reason" maxlength="200" rows="3" placeholder="e.g. The photo is blurred."></textarea>', '', 'wide')}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">Send back</button></div></form>`);
};
A['id-reject-send'] = form => {
  const reason = val('id-reason');
  if (!reason) return toast('Reason needed', 'Write the reason so the lifter knows why.', 'error');
  send('check_identity', { id: form.dataset.id, ok: false, reason }, { done: 'Sent back to the lifter' });
};

/* Who checks what, so it is clear who is responsible. */
const WHO_VERIFIES = '<div class="card"><p class="muted"><b>Who verifies:</b> the system works out the category from the records · the admin checks identity and outside results · the event’s organizer (or the admin) approves each entry.</p></div>';
function verificationView() {
  const queue = pending(), ids = identityChecks();
  if (!queue.length) return { body: WHO_VERIFIES + (ids || `<div class="card">${empty('Nothing to verify right now.')}</div>`) };
  const r = queue.find(x => x.id === UI.verifyId) || queue[0];
  UI.verifyId = r.id;
  const needsClearance = !!D.users.find(u => u.id === r.userId)?.medical?.answers?.length; // something ticked on the health form
  return {
    actions: tag(`${queue.length} pending`, 'yellow'),
    body: `${WHO_VERIFIES}${ids}<div class="verification-grid"><div class="queue card"><p class="eyebrow">QUEUE · ${queue.length} ITEM(S)</p>${queue.map(x => `<button type="button" class="${x.id === r.id ? 'active' : ''}" data-action="verify-pick" data-id="${x.id}"><span class="initial">${esc(initials(x.name))}</span><div><b>${esc(x.name)}</b><small>${esc(x.status)}${x.evidence.length ? ` · ${x.evidence.length} file(s)` : ''}</small></div>${I('chevron')}</button>`).join('')}</div>
      <div class="review card"><div class="review-head"><div class="initial big">${esc(initials(r.name))}</div><div><h3>${esc(r.name)}</h3><p>${esc(r.email)} · ${esc(evName(r.eventId))}</p></div>${tag(r.status, statusTone(r.status))}</div>
        ${entryDetails(r)}
        <div class="decision"><h4>Request evidence from the lifter</h4><div class="req-list">${EVIDENCE.map(([t], i) => `<label><input type="checkbox" id="req-${r.id}-${i}" data-req="${i}" ${i !== MEDICAL_CLEARANCE || needsClearance ? 'checked' : ''}> ${t}</label>`).join('')}</div>
          <textarea id="note-${r.id}" placeholder="Note to the lifter (optional)" maxlength="500">${esc(r.note)}</textarea>
          <div>${btn('Request more evidence', 'ghost', `data-action="request-evidence" data-id="${r.id}"`)}${btn('Reject', 'red', `data-action="reject" data-id="${r.id}"`)}${btn(`Approve as ${esc(r.category)}`, 'black', `data-action="approve" data-id="${r.id}"`)}</div></div></div></div>`
  };
}
A['verify-pick'] = el => { UI.verifyId = el.dataset.id; render(); };
A.approve = el => setStatus(el.dataset.id, 'Approved');
A.reject = el => rejectDialog(el.dataset.id);
A['request-evidence'] = el => {
  const requested = $$('[data-req]:checked').map(x => Number(x.dataset.req));
  if (!requested.length) return toast('Nothing ticked', 'Tick at least one item to request.', 'error');
  const id = el.dataset.id, note = val('note-' + id);
  confirmDialog({ title: 'Ask for more evidence?', text: `${findReg(id).name} is asked for ${requested.length} item(s).`, label: 'Yes, ask',
    onConfirm: () => send('request_evidence', { id, requested, note }, { done: 'Evidence requested', detail: 'The lifter can upload files from their dashboard.' }) });
};

/* ---------- Results entry ---------- */
/* Results from meets held elsewhere, entered by hand. */
function outsideInputs() {
  const lift = (id, example) => withUnit(input(id, '', `type="number" min="15" max="600" step="0.5" inputmode="decimal" data-input="outTotal" placeholder="${example}"`), 'kg');
  return [
    formSection(1, 'Meet', '', `
      ${field('Meet name', input('out-meet', '', 'placeholder="Name of the meet" maxlength="150"'), '', 'wide')}
      ${field('Venue / city (optional)', input('out-place', '', 'maxlength="160" autocomplete="off"'))}
      ${field('Date', input('out-date', '', `type="date" max="${D.today}"`))}`),
    formSection(2, 'Lifter', '', `
      ${field('Lifter', input('out-lifter', '', 'placeholder="Full name" maxlength="100"'))}
      ${field('Division (optional)', input('out-division', '', 'placeholder="e.g. Classic Open" maxlength="80"'))}`),
    formSection(3, 'Lifts', 'Each lift is up to 600 kg. The total is added automatically.', `
      <div class="lift-boxes wide">${field('Squat', lift('out-squat', '200'))}${field('Bench press', lift('out-bench', '130'))}${field('Deadlift', lift('out-deadlift', '240'))}</div>
      ${field('Total', withUnit(input('out-total', '', 'type="number" min="50" max="1800" step="0.5"'), 'kg'), 'Type it only if a lift is unknown.')}
      ${field('Remarks (optional)', input('out-note', '', 'placeholder="e.g. National record" maxlength="150"'))}`),
    formSection(4, 'Meet photo', '', photoField('out-photo', '', 'photo', 'Banner for this meet; adding it once per meet is enough.'))
  ].join('');
}
function outsideResultsCard() {
  const rows = D.pastResults.map(r => `<tr><td><b>${esc(r.lifter)}</b></td><td>${esc(r.meet)}<br><small class="muted">${fmtShort(r.date)}</small></td><td>${kg(r.squat)} / ${kg(r.bench)} / ${kg(r.deadlift)}</td><td>${kg(r.total)}</td><td class="row-actions">${btn('Remove', 'danger', `data-action="delete-outside" data-id="${r.id}"`)}</td></tr>`);
  return `<div class="card">${heading('', 'Results from outside meets', btn(`${I('plus')} Add result`, 'red', 'data-action="new-outside"'))}<p class="muted">For international or earlier meets. No lifter account is needed. Shown on the public Results page.</p></div>
    ${table(['Lifter', 'Meet', 'Squat / Bench / Deadlift', 'Total', 'Actions'], rows, 'No outside results yet.')}`;
}
A['new-outside'] = () => addDialog('outside', 'save-outside', 'NEW RESULT', 'Add a result from an outside meet', '', outsideInputs, 'Add result');
/* The total is the sum once all three lifts are in; it can be typed only when a lift is unknown. */
function syncOutsideTotal() {
  const total = $('#out-total');
  if (!total) return;
  const lifts = ['out-squat', 'out-bench', 'out-deadlift'].map(id => Number(val(id)));
  const all = lifts.every(x => x > 0);
  total.readOnly = all;
  if (all) { total.value = lifts.reduce((a, b) => a + b, 0); drafts.set('out-total', total.value); }
}
T.outTotal = syncOutsideTotal;
hooks.push(syncOutsideTotal);
A['save-outside'] = () => {
  const body = Object.fromEntries(['meet', 'place', 'date', 'lifter', 'division', 'note', 'squat', 'bench', 'deadlift', 'total'].map(k => [k, val('out-' + k)]));
  if (missing([['out-meet', 'Type the meet name.'], ['out-date', 'Choose the date of the meet.'], ['out-lifter', 'Type the lifter’s name.']])) return;
  if (!body.total && !(body.squat && body.bench && body.deadlift)) return void missing([['out-squat', 'Enter the squat, bench and deadlift, or the total.'], ['out-bench', 'Enter the bench press.'], ['out-deadlift', 'Enter the deadlift.']]);
  const fd = withPhoto(body, 'out-photo');
  if (fd) askFirst({ title: 'Add this result?', text: `${body.lifter}, ${body.meet}. It will show on the public Results page.`, label: 'Yes, add it',
    onYes: () => send('save_past_result', fd, { form: true, done: 'Result added' }) });
};
A['delete-outside'] = el => {
  const r = D.pastResults.find(x => x.id === el.dataset.id);
  confirmDialog({ title: 'Remove this result?', text: `${r.lifter} - ${r.meet}. It can be restored from the Archive.`, label: 'Remove', onConfirm: () => send('delete_past_result', { id: r.id }, { done: 'Result removed' }) });
};
/* Results can be typed in once registration has closed, or on the day of the meet. */
const resultsOpen = e => e.date <= D.today || (!!e.regEnd && D.today > e.regEnd);
function resultsView() {
  const events = myEvents().filter(e => !e.cancelled && approved().some(r => r.eventId === e.id)).sort((a, b) => b.date.localeCompare(a.date));
  const outside = isAdmin() ? outsideResultsCard() : '';
  if (!events.length) return { body: `<div class="card">${empty('Approve at least one entry first. Its meet will then appear here.')}</div>` + outside };
  const e = events.find(x => x.id === UI.resultsAdminEvent) || events.find(x => x.date <= D.today) || events[0];
  UI.resultsAdminEvent = e.id;
  const saved = new Map(D.results.filter(x => x.eventId === e.id).map(x => [x.regId, x]));
  const published = [...saved.values()].some(x => x.published);
  const future = e.date > D.today;
  // The sheet stays hidden until the button is pressed.
  const ready = resultsOpen(e), open = ready && UI.openResults === e.id, openLabel = saved.size ? 'Edit results' : 'Add results';
  const num = (r, key, value, label) => `<input class="lift" id="${key}-${r.id}" type="number" min="0" max="${key === 'bw' ? 350 : 600}" step="${key === 'bw' ? 0.01 : 0.5}" inputmode="decimal" value="${value || ''}" data-input="liftTotal" data-id="${r.id}" aria-label="${label} for ${esc(r.name)}">`;
  const rows = approved().filter(r => r.eventId === e.id).sort((a, b) => a.sex.localeCompare(b.sex) || parseFloat(a.weightClass) - parseFloat(b.weightClass) || a.name.localeCompare(b.name)).map(r => {
    const s = saved.get(r.id);
    return `<tr data-result="${r.id}"><td>${person(r.name, `${r.sex || '—'} · ${r.equipment} · ${r.category}`)}</td><td>${num(r, 'bw', s ? s.bodyweight : r.weight, 'Weigh-in bodyweight')}</td><td>${esc(s ? s.weightClass : r.weightClass)}</td>
      <td>${num(r, 'sq', s?.squat, 'Squat')}</td><td>${num(r, 'bp', s?.bench, 'Bench press')}</td><td>${num(r, 'dl', s?.deadlift, 'Deadlift')}</td><td><b id="total-${r.id}">${s?.total ? kg(s.total) : '—'}</b></td><td>${s?.place || '—'}</td><td>${scoreText(s?.dots)}</td><td>${scoreText(s?.gl)}</td></tr>`;
  });
  return {
    actions: `${tag(published ? 'Published' : saved.size ? 'Draft' : 'Not encoded', published ? 'green' : saved.size ? 'yellow' : 'gray')}`,
    body: `<div class="toolbar">${field('Meet', select('result-meet', events.map(x => [x.id, `${x.name} (${fmtShort(x.date)})`]), e.id, 'data-change="resultMeet"'))}
      <div class="button-row">${saved.size ? btn('Print sheet', 'ghost', 'data-action="print-sheet"') + btn(`${I('download')} CSV`, 'ghost', 'data-action="export-results"') : ''}${open
        ? btn('Close', 'ghost', 'data-action="results-toggle"') + (published && myLevel() < 2 ? '' : btn(published ? 'Unpublish (keep as draft)' : 'Save draft', 'ghost', 'data-action="save-results" data-publish="0"')) + (myLevel() < 2 ? '' : btn(published ? 'Update published results' : 'Publish results', 'red', `data-action="save-results" data-publish="1" ${future ? 'disabled' : ''}`))
        : ready ? btn(`${I('plus')} ${openLabel}`, 'red', `data-action="results-toggle" data-id="${e.id}"`) : ''}</div></div>
      ${!ready ? `<div class="card">${empty(`Registration is not finished yet. Results can be added ${e.regEnd && e.regEnd < e.date ? `after it closes on ${fmtDate(e.regEnd)}` : `on the day of the meet, ${fmtDate(e.date)}`}.`)}</div>`
        : !open ? `<div class="card">${empty(`${rows.length} approved lifter${rows.length === 1 ? '' : 's'}. Press “${openLabel}” to open the sheet.`)}</div>`
        : `${future ? '<p class="muted">Publishing opens on the day of the meet.</p>' : ''}
      ${table(['Lifter', 'Weigh-in (kg)', 'Class', 'Squat', 'Bench', 'Deadlift', 'Total', 'Place', 'DOTS', 'GL points'], rows, 'No approved entries.')}
      <p class="muted">Enter each lifter’s best successful lift. A lifter with a missing lift gets no total. Class, place and scores update when you save. Publishing also updates each lifter’s records and category for later meets.</p>`}
      ${outside}`
  };
}
C.resultMeet = el => { UI.resultsAdminEvent = el.value; UI.openResults = ''; drafts.clear(); render(); };
A['results-toggle'] = el => { UI.openResults = el.dataset.id || ''; render(); };
T.liftTotal = el => {
  const id = el.dataset.id, lifts = ['sq', 'bp', 'dl'].map(k => Number(val(`${k}-${id}`)));
  $('#total-' + id).textContent = lifts.every(x => x > 0) ? kg(lifts.reduce((a, b) => a + b, 0)) : '—';
};
A['save-results'] = el => {
  const publish = el.dataset.publish === '1';
  const rows = $$('[data-result]').map(tr => { const id = tr.dataset.result; return { regId: id, bodyweight: val('bw-' + id), squat: val('sq-' + id), bench: val('bp-' + id), deadlift: val('dl-' + id) }; });
  const eventId = UI.resultsAdminEvent;
  const save = () => send('save_results', { eventId, rows, publish }, { done: publish ? 'Results published' : 'Draft saved', detail: publish ? 'They are now on the public Results page.' : 'Only the admin can see them.' });
  if (!publish) return void save();
  askFirst({ title: 'Publish these results?', text: `The results of ${evName(eventId)} will show on the public Results page.`, label: 'Yes, publish', onYes: save });
};
A['export-results'] = () => downloadCSV('powerlift-results.csv', resultRows(UI.resultsAdminEvent));
A['print-sheet'] = () => {
  const e = findEvent(UI.resultsAdminEvent);
  printHtml(`<h1>${esc(e.name)}</h1><p>${esc(e.place)} · ${fmtDate(e.date)}</p>${resultsTable(D.results.filter(r => r.eventId === e.id))}`);
};

/* ---------- Lifters ---------- */
const entriesOf = userId => D.registrations.filter(r => r.userId === userId);
const accountState = u => u.status === 'deletion' ? [`Deletion in ${u.daysLeft} day${u.daysLeft === 1 ? '' : 's'}`, 'red']
  : u.status === 'deactivated' ? ['Deactivated', 'gray'] : u.profileDone ? ['Active', 'green'] : ['Profile not set up', 'yellow'];
function liftersTable() {
  const q = UI.lifterSearch.toLowerCase();
  const rows = D.users.map(u => ({ u, list: entriesOf(u.id) }))
    .filter(({ u }) => (u.name + ' ' + u.email).toLowerCase().includes(q) && (UI.lifterCategory === 'All' || u.standing.category === UI.lifterCategory)
      && ((UI.lifterAccount || 'All') === 'All' || u.status === UI.lifterAccount))
    .map(({ u, list }) => {
      const last = list.at(-1);
      return `<tr><td>${person(u.name, u.email)}</td><td>${tag(...accountState(u))}</td><td>${esc(u.standing.category)}</td><td>${last ? esc(last.weightClass) : '—'}</td><td>${list.length}</td><td>${last ? tag(last.status, statusTone(last.status)) : tag('No entry', 'gray')}</td>
        <td class="row-actions">${btn('View profile', 'ghost', `data-action="view-lifter" data-id="${u.id}"`)}</td></tr>`;
    });
  return table(['Lifter', 'Account', 'Category', 'Weight class', 'Entries', 'Latest status', 'Actions'], rows, D.users.length ? 'No lifters match these filters.' : 'No lifter accounts yet.');
}
function liftersView() {
  return {
    actions: btn(`${I('download')} Export CSV`, 'ghost', 'data-action="export-lifters"'),
    body: `<div class="toolbar">${searchBox('lifter-search', UI.lifterSearch, 'lifterSearch', 'Search name or email')}<div class="button-row">${select('filter-account', [['All', 'All accounts'], ['active', 'Active'], ['deactivated', 'Deactivated'], ['deletion', 'Pending deletion']], UI.lifterAccount || 'All', 'data-change="lifterAccount" aria-label="Filter by account status"')}${select('filter-category', [['All', 'All categories'], ...LEVELS, ...DIVISIONS], UI.lifterCategory, 'data-change="lifterCategory" aria-label="Filter by category"')}</div></div><div id="lifter-table">${liftersTable()}</div>`
  };
}
T.lifterSearch = el => { UI.lifterSearch = el.value; redraw('lifter-table', liftersTable()); };
C.lifterCategory = el => { UI.lifterCategory = el.value; redraw('lifter-table', liftersTable()); };
C.lifterAccount = el => { UI.lifterAccount = el.value; redraw('lifter-table', liftersTable()); };
const lifterRows = () => [['Name', 'Email', 'Joined', 'Entries', 'Account', 'Reason for leaving', 'Sex', 'Birthday', 'Mobile', 'Province', 'City', 'Barangay', 'ZIP code', 'Team', 'Category', 'Squat record', 'Bench record', 'Deadlift record', 'Best total', 'Best GL points', 'Best DOTS'], ...D.users.map(u => [u.name, u.email, u.createdAt.slice(0, 10), entriesOf(u.id).length, accountState(u)[0], u.closeReason, u.sex, u.birthdate, u.phone, u.province, u.city, u.barangay, u.zip, u.team, u.standing.category, u.standing.squat, u.standing.bench, u.standing.deadlift, u.standing.total, u.standing.gl, u.standing.dots])];
const exportLifters = () => downloadCSV('powerlift-lifters.csv', lifterRows());
A['export-lifters'] = exportLifters;

function lifterProfile(id) {
  const u = D.users.find(x => x.id === id), list = [...entriesOf(id)].reverse();
  const details = [['Sex', u.sex || '—'], ['Birthday', u.birthdate ? fmtDate(u.birthdate) : '—'], ['Mobile number', u.phone || '—'], ['Address', `${[u.barangay, u.city, u.province].filter(Boolean).join(', ')} ${u.zip || ''}`.trim() || '—'], ['Team / gym', u.team || '—'], ['ID check', ID_STATES[u.idStatus || ''][0] + (u.idStatus === 'rejected' ? `: ${u.idNote}` : '')], ['Confirmed as true', u.declaredAt ? fmtTime(u.declaredAt) : 'Not yet'], ['Competition record', u.meetsCompeted ? `Competed: ${u.meetsCompeted} meet${u.meetsCompeted > 1 ? 's' : ''} here` : u.pastMeets?.length ? `Competed before: ${u.pastTotal || u.pastMeets.length} time(s), listed by lifter` : u.historyDone ? 'No earlier competitions' : 'Not answered yet'],['Emergency contact', u.emergencyName ? `${u.emergencyName} (${u.emergencyRelation || '—'}) · ${u.emergencyPhone}` : '—']];
  return `${modalHead('LIFTER PROFILE', u.name, `${u.email} · joined ${fmtShort(u.createdAt)}`)}<div class="modal-scroll">
    <div class="profile-head">${avatar(u, 'large')}<div>${tag(...accountState(u))}${u.status !== 'active' ? `<p class="muted">${u.status === 'deletion' ? 'Asked to delete' : 'Deactivated'} on ${fmtTime(u.closedAt)}</p><p class="muted">Reason: <b>${esc(u.closeReason || 'Not given')}</b></p>` : ''}</div></div>
    <div class="detail-grid">${details.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
    ${healthBlock(u.medical)}
    ${u.idFiles?.length ? `<p class="id-files"><span class="id-files-label">Proof sent (click to view):</span>${idLinks(u.idFiles)}</p>${documentChecks(u)}` : ''}
    ${u.pastMeets?.length ? `<p class="id-files">Past competitions: ${esc(pastText(u))}</p>` : ''}
    <h4>Official records</h4>${standingGrid(u.standing)}
    <h4>Verified outside results</h4>${recordsTable(u)}
    <p>${btn(`${I('plus')} Add verified result`, 'ghost', `data-action="new-record" data-id="${id}" ${u.profileDone ? '' : 'disabled'}`)}</p>
    <h4>Meet history</h4>${list.length ? `<div class="table-scroll"><table class="table"><thead><tr><th>Meet</th><th>Class</th><th>Status</th><th>Total</th><th>Place</th></tr></thead><tbody>${list.map(r => { const x = D.results.find(s => s.regId === r.id); return `<tr><td>${esc(evName(r.eventId))}</td><td>${esc(r.weightClass)}</td><td>${tag(r.status, statusTone(r.status))}</td><td>${x?.total ? kg(x.total) : '—'}</td><td>${x?.place || '—'}</td></tr>`; }).join('')}</tbody></table></div>` : empty('No entries yet.')}</div>
    <div class="modal-actions">${u.idStatus === 'verified' ? (D.requests.some(q => q.kind === 'id' && q.state === 'Pending' && q.lifter === u.name) ? tag('ID re-check waiting for approval', 'yellow') : btn('Request ID re-check', 'ghost', `data-action="ask-recheck" data-id="${id}"`)) : ''}${btn(u.status === 'deletion' ? 'Delete account' : 'Remove account', 'danger', `data-action="delete-lifter" data-id="${id}"`)}${u.status !== 'active' ? btn('Reactivate', 'ghost', `data-action="restore-lifter" data-id="${id}"`) : ''}${btn('Reset password', 'ghost', `data-action="reset-password" data-id="${id}"`)}${btn('Close', 'black', 'data-action="close-modal"')}</div>`;
}
A['view-lifter'] = el => { const id = el.dataset.id; openModal('lifter', () => lifterProfile(id), true); };
/* Outside meet results the organizer has checked. Results published here are counted by themselves. */
const recordsTable = u => u.standing.outside.length ? `<div class="table-scroll"><table class="table"><thead><tr><th>Meet</th><th>Bodyweight</th><th>Squat</th><th>Bench</th><th>Deadlift</th><th>Total</th><th>GL points</th><th>Actions</th></tr></thead><tbody>${u.standing.outside.map(x =>
  `<tr><td>${esc(x.meet)}<br><small class="muted">${fmtShort(x.date)} · ${esc(x.equipment)}</small></td><td>${kg(x.bodyweight)}</td><td>${kg(x.squat)}</td><td>${kg(x.bench)}</td><td>${kg(x.deadlift)}</td><td><b>${kg(x.total)}</b></td><td>${scoreText(x.gl)}</td><td>${btn('Remove', 'danger', `data-action="delete-record" data-id="${x.id}" data-lifter="${u.id}"`)}</td></tr>`).join('')}</tbody></table></div>` : empty('No outside meet results recorded.');
const showLifter = id => openModal('lifter', () => lifterProfile(id), true);
function recordInputs() {
  const lift = (id, example) => withUnit(input(id, '', `type="number" min="15" max="600" step="0.5" inputmode="decimal" placeholder="${example}"`), 'kg');
  return formSection(1, 'Meet', '', `
      ${field('Meet name', input('rec-meet', '', 'placeholder="Name of the meet" maxlength="100"'), '', 'wide')}
      ${field('Date', input('rec-date', '', `type="date" max="${D.today}"`))}
      ${field('Equipment', select('rec-equipment', [['', 'Please select'], 'Raw', 'Equipped'], ''))}
      ${field('Bodyweight at that meet', withUnit(input('rec-bw', '', 'type="number" min="25" max="350" step="0.01" inputmode="decimal" placeholder="e.g. 74.5"'), 'kg'))}`)
    + formSection(2, 'Best successful lifts', 'Copy them from the official result sheet.', `
      <div class="lift-boxes wide">${field('Squat', lift('rec-squat', '180'))}${field('Bench press', lift('rec-bench', '120'))}${field('Deadlift', lift('rec-deadlift', '200'))}</div>`);
}
A['new-record'] = el => {
  const id = el.dataset.id, name = D.users.find(x => x.id === id).name;
  openModal('record', () => `${modalHead('VERIFIED RESULT', name, 'Add it only after checking the lifter’s proof.')}<form data-submit="save-record" data-id="${id}" novalidate><div class="form-grid">${recordInputs()}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', `data-action="view-lifter" data-id="${id}"`)}<button type="submit" class="btn btn-red">Add result</button></div></form>`, true);
};
A['save-record'] = form => {
  const lifterId = form.dataset.id;
  if (missing([['rec-meet', 'Type the meet name.'], ['rec-date', 'Choose the date of the meet.'], ['rec-equipment', 'Choose Raw or Equipped.'], ['rec-bw', 'Enter the bodyweight at that meet.'], ['rec-squat', 'Enter the squat.'], ['rec-bench', 'Enter the bench press.'], ['rec-deadlift', 'Enter the deadlift.']])) return;
  const body = { lifterId, meet: val('rec-meet'), date: val('rec-date'), equipment: val('rec-equipment'), bodyweight: val('rec-bw'), squat: val('rec-squat'), bench: val('rec-bench'), deadlift: val('rec-deadlift') };
  askFirst({ title: 'Add this result?', text: `${body.meet}: ${Number(body.squat) + Number(body.bench) + Number(body.deadlift)} kg total. It can change the lifter’s category.`, label: 'Yes, add it',
    onYes: async () => { if (await send('add_record', body, { done: 'Result added' })) showLifter(lifterId); } });
};
A['delete-record'] = el => {
  const id = el.dataset.id, lifterId = el.dataset.lifter;
  const x = D.users.find(u => u.id === lifterId).standing.outside.find(r => r.id === id);
  confirmDialog({ title: 'Remove this result?', text: `${x.meet}, ${x.total} kg total. It can be restored from the Archive, and the lifter’s category may change.`, label: 'Remove',
    onConfirm: async () => { if (await send('delete_record', { id }, { done: 'Result removed' })) showLifter(lifterId); } });
};
A['restore-lifter'] = el => {
  const u = D.users.find(x => x.id === el.dataset.id);
  confirmDialog({ title: `Reactivate ${u.name}’s account?`, text: u.status === 'deletion' ? 'The scheduled deletion is cancelled.' : 'The lifter can use the account again.', label: 'Reactivate', onConfirm: () => send('admin_restore_lifter', { id: u.id }, { done: 'Account reactivated' }) });
};
A['reset-password'] = el => {
  const u = D.users.find(x => x.id === el.dataset.id);
  confirmDialog({
    title: `Reset ${u.name}’s password?`, text: 'A temporary password is created and the old one stops working. Give it to the lifter privately.', label: 'Reset password',
    onConfirm: async () => {
      const reply = await send('reset_lifter_password', { id: u.id });
      if (reply) openModal('temp', () => `${modalHead('TEMPORARY PASSWORD', u.name, u.email)}<p class="modal-text">Shown only once. Ask the lifter to change it after signing in.</p><p class="temp-password">${esc(reply.temporaryPassword)}</p><div class="modal-actions">${btn('Done', 'black', 'data-action="close-modal"')}</div>`);
    }
  });
};
A['delete-lifter'] = el => {
  const u = D.users.find(x => x.id === el.dataset.id);
  const erase = u.status === 'deletion';
  confirmDialog({
    title: `${erase ? 'Delete' : 'Remove'} ${u.name}’s account?`, text: erase
      ? `${u.name} asked to delete their account, so it is erased for good and no copy is kept.`
      : 'The account can no longer sign in and upcoming entries are cancelled. Records are kept and it can be restored from the Archive.', label: erase ? 'Delete account' : 'Remove account',
    onConfirm: () => send('delete_lifter', { id: u.id }, { done: erase ? 'Account deleted' : 'Account removed' })
  });
};

/* ---------- Payments ---------- */
const duplicateRefs = () => {
  const count = {};
  D.registrations.filter(r => isActive(r) && r.paymentReference).forEach(r => { const k = r.paymentReference.trim().toLowerCase(); count[k] = (count[k] || 0) + 1; });
  return r => isActive(r) && !!r.paymentReference && count[r.paymentReference.trim().toLowerCase()] > 1;
};
/* A recorded payment is locked: undoing it takes a refund or reversal that others approve. */
function paymentActions(r) {
  if (waitingRequest(r.id)) return tag('Waiting for approval', 'yellow');
  if (r.paymentVerified) return btn('Receipt', 'ghost', `data-action="receipt" data-id="${r.id}"`) + btn('Refund', 'ghost', `data-action="ask-refund" data-id="${r.id}"`) + btn('Reverse', 'ghost', `data-action="ask-reversal" data-id="${r.id}"`);
  if (findEvent(r.eventId)?.cancelled) return tag('Event cancelled', 'gray'); // no money is taken for it
  return (r.onlineStarted && D.online.ready ? btn('Check online', 'ghost', `data-action="check-online" data-id="${r.id}"`) : '') + (isActive(r) ? btn('Verify', 'ghost', `data-action="verify-payment" data-id="${r.id}"`) : '');
}
function paymentsTable() {
  const dup = duplicateRefs();
  const rows = D.registrations.filter(r => UI.paymentFilter === 'All' || (UI.paymentFilter === 'Verified') === r.paymentVerified).reverse().map(r => `<tr><td>${fmtShort(r.createdAt)}</td><td>${person(r.name)}</td><td>${esc(evName(r.eventId))}</td><td>${esc(r.paymentVerified ? paidMethod(r) : r.paymentMethod)}</td>
    <td><code>${esc(r.paymentReference || r.payCode || '—')}</code>${dup(r) ? `<br>${tag('Used more than once', 'red')}` : ''}</td><td><b>${peso(r.fee)}</b></td><td>${r.paymentVerified ? tag(r.paidVia === 'paymongo' ? 'Paid online' : ['gcash', 'maya', 'card'].includes(r.paidVia) ? 'Paid online (practice)' : 'Verified') : r.refunded ? tag('Refunded', 'orange') : tag('Unverified', 'yellow')}${isActive(r) ? '' : `<br>${tag('Entry ' + r.status.toLowerCase(), 'gray')}`}</td>
    <td class="row-actions">${paymentActions(r)}</td></tr>`);
  return table(['Date', 'Lifter', 'Event', 'Method', 'Reference', 'Amount', 'Status', 'Actions'], rows, 'No payments to show.');
}
function paymentsView() {
  const waiting = D.registrations.filter(r => isActive(r) && !r.paymentVerified);
  return {
    actions: btn(`${I('download')} Export CSV`, 'ghost', 'data-action="export-payments"'),
    body: `<form class="card cashier" data-submit="cashier" novalidate><h3>Cashier: pay at venue</h3><div class="cashier-row"><input id="cashier-code" placeholder="Type or scan the code" autocomplete="off" maxlength="12"><button type="submit" class="btn btn-red">Confirm payment</button></div></form>`
      + stats([['Verified fees', peso(verifiedFees()), 'Active entries'], ['Waiting for payment', waiting.length, peso(waiting.reduce((s, r) => s + r.fee, 0))]])
      + `<div class="toolbar"><div class="filter-pills">${['All', 'Unverified', 'Verified'].map(x => `<button type="button" class="${UI.paymentFilter === x ? 'active' : ''}" data-action="payment-filter" data-id="${x}">${x}</button>`).join('')}</div></div>${paymentsTable()}${transactionsTable()}`
  };
}
A['payment-filter'] = el => { UI.paymentFilter = el.dataset.id; render(); };
/* The cashier types or scans the lifter's code; after "Yes" the payment is confirmed. */
A.cashier = () => {
  let code = val('cashier-code').toUpperCase().replace(/\s+/g, '');
  if (!code) return void missing([['cashier-code', 'Type or scan the payment code.']]);
  if (!code.startsWith('PL-')) code = 'PL-' + code.replace(/^PL/, '');
  const r = D.registrations.find(x => x.payCode === code && x.paymentMethod === 'Pay at venue');
  if (!r) return toast('Code not found', 'Check the code on the lifter’s screen.', 'error');
  if (!isActive(r)) return toast('Entry closed', `This entry is ${r.status.toLowerCase()}.`, 'error');
  if (r.paymentVerified) return toast('Already paid', `${r.name} paid on ${fmtTime(r.paymentVerifiedAt)}.`, 'error');
  askFirst({ title: `Received ${peso(r.fee)}?`, text: `${r.name}, ${evName(r.eventId)}. Confirm only after you get the money.`, label: 'Yes, received',
    onYes: () => send('confirm_venue_payment', { code }, { done: 'Payment confirmed', detail: r.name }) });
};
A['verify-payment'] = el => {
  const r = findReg(el.dataset.id);
  confirmDialog({ title: `Record ${peso(r.fee)} as paid?`, text: `${r.name}, ${evName(r.eventId)}. A recorded payment can only be undone through a refund or reversal request.`, label: 'Yes, record it',
    onConfirm: () => send('set_payment', { id: r.id, verified: true }, { done: 'Payment verified', detail: r.name }) });
};
const paymentRows = () => [['Date', 'Lifter', 'Email', 'Event', 'Method', 'Reference', 'Amount', 'Verified', 'Entry status'],
  ...D.registrations.map(r => [r.createdAt.slice(0, 10), r.name, r.email, evName(r.eventId), r.paymentMethod, r.paymentReference, r.fee, r.paymentVerified ? 'Yes' : 'No', r.status])];
const exportPayments = () => downloadCSV('powerlift-payments.csv', paymentRows());
/* One file with all three lists, so the browser does not have to allow several downloads. */
A['export-all'] = () => downloadCSV('powerlift-all.csv', [['REGISTRATIONS'], ...entryRows(), [], ['PAYMENTS'], ...paymentRows(), [], ['LIFTERS'], ...lifterRows()]);
function showExports(open) {
  const list = $('#export-list');
  if (!list) return;
  list.hidden = !open;
  $('[data-action="exports-toggle"]').setAttribute('aria-expanded', String(open));
  if (open) list.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
A['exports-toggle'] = () => showExports($('#export-list').hidden);
document.addEventListener('click', e => { if (!e.target.closest('.drop') || e.target.closest('.drop-list button')) showExports(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') showExports(false); });
A['export-payments'] = exportPayments;
A.receipt = el => {
  const r = findReg(el.dataset.id);
  printHtml(`<h1>Powerlift Philippines</h1><p>Acknowledgement of payment</p><table class="table"><tbody>${receiptRows(r).map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table><p class="muted">This acknowledgement is not a BIR official receipt.</p>`);
};

/* ---------- Champions ---------- */
/* This year back to 1980, newest first; an older saved year stays selectable. */
function yearChoices(saved) {
  const now = Number(D.today.slice(0, 4));
  const years = Array.from({ length: now - 1979 }, (_, i) => String(now - i));
  return saved && !years.includes(String(saved)) ? [...years, String(saved)] : years;
}
const championInputs = c => [
  formSection(1, 'Athlete', '', `
    ${field('Full name', input('ch-name', c?.name || '', 'placeholder="Full name" maxlength="100"'), '', 'wide')}
    ${photoField('ch-photo', c?.photo, 'photo', 'Initials are shown when there is none.')}`),
  formSection(2, 'Achievement', '', `
    ${field('Meet / title won', input('ch-meet', c?.meet || '', 'placeholder="Name of the meet" maxlength="150"'), '', 'wide')}
    ${field('Year', select('ch-year', [['', 'Please select'], ...yearChoices(c?.year)], c?.year || ''))}
    ${field('Category / class', input('ch-cat', c?.category || '', 'placeholder="e.g. Junior 66 kg" maxlength="80"'))}
    ${field('Total (optional)', withUnit(input('ch-total', c?.total || '', 'type="number" min="50" max="1800" step="0.5" inputmode="decimal" placeholder="e.g. 570"'), 'kg'), '50 to 1800 kg.')}
    ${field('History note (optional)', input('ch-note', c?.note || '', 'placeholder="e.g. 3× national champion" maxlength="150"'))}`)
].join('');
function championsView() {
  const rows = [...D.champions].sort((a, b) => Number(b.year) - Number(a.year)).map(c => `<tr><td>${person(c.name, c.category)}</td><td>${esc(c.meet)} · ${esc(c.year)}</td><td>${c.total ? esc(c.total) + ' kg' : '—'}</td>
    <td class="row-actions">${btn('Edit', 'ghost', `data-action="edit-champion" data-id="${c.id}"`)}${btn('Remove', 'danger', `data-action="delete-champion" data-id="${c.id}"`)}</td></tr>`);
  return {
    actions: btn('Team photo', 'ghost', 'data-action="team-photo"') + btn(`${I('plus')} Add champion`, 'red', 'data-action="new-champion"'),
    body: table(['Champion', 'Meet', 'Total', 'Actions'], rows, 'No champions added yet.')
  };
}
A['new-champion'] = () => addDialog('champion', 'save-champion', 'NEW CHAMPION', 'Add a champion', 'Shown with their photo on the Results page and Home.', () => championInputs(), 'Add champion');
A['team-photo'] = () => addDialog('banner', 'save-banner', 'TEAM PHOTO', 'Team photo', 'The wide photo shown above the champions.', () => photoField('banner-photo', D.settings.champions_photo, 'photo', 'A wide group photo fits best.'), 'Save team photo');
A['save-banner'] = () => {
  const fd = withPhoto({}, 'banner-photo');
  if (!fd) return;
  if (!fd.has('photo') && !fd.has('removePhoto')) return toast('No photo chosen', 'Choose a photo first.', 'error');
  send('save_champions_photo', fd, { form: true, done: 'Team photo saved' });
};
A['edit-champion'] = el => {
  const id = el.dataset.id;
  openModal('champion', () => { const c = D.champions.find(x => x.id === id); return `${modalHead('EDIT CHAMPION', c.name)}<form data-submit="save-champion" data-id="${id}" novalidate><div class="form-grid">${championInputs(c)}</div><div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">Save changes</button></div></form>`; }, true);
};
A['save-champion'] = form => {
  const id = form.dataset.id || '';
  const values = { name: val('ch-name'), meet: val('ch-meet'), year: val('ch-year'), category: val('ch-cat'), total: val('ch-total'), note: val('ch-note') };
  if (missing([['ch-name', 'Type the champion’s name.'], ['ch-meet', 'Type the meet they won.'], ['ch-year', 'Choose the year.']])) return;
  const fd = withPhoto(id ? { ...values, id } : values, 'ch-photo');
  if (!fd) return;
  const save = () => send('save_champion', fd, { form: true, done: id ? 'Champion updated' : 'Champion added', detail: 'Shown on the Results page and Home.' });
  if (id) return void save();
  askFirst({ title: 'Add this champion?', text: `${values.name}, ${values.meet} ${values.year}. It will show on the public site.`, label: 'Yes, add', onYes: save });
};
A['delete-champion'] = el => {
  const c = D.champions.find(x => x.id === el.dataset.id);
  confirmDialog({ title: `Remove ${c.name}?`, text: 'The champion profile is hidden from the website. It can be restored from the Archive.', label: 'Remove', onConfirm: () => send('delete_champion', { id: c.id }, { done: 'Champion removed' }) });
};

/* ---------- News ---------- */
function newsView() {
  const rows = newestFirst(D.news).map(n => `<tr><td><div class="thumb-cell">${thumb(n.photo)}<b>${esc(n.title)}</b></div></td><td>${esc(n.tag)}</td><td>${fmtShort(n.date)}</td><td class="row-actions">${btn('Edit', 'ghost', `data-action="edit-news" data-id="${n.id}"`)}${btn('Remove', 'danger', `data-action="delete-news" data-id="${n.id}"`)}</td></tr>`);
  return { actions: btn(`${I('plus')} Write a post`, 'red', 'data-action="edit-news" data-id=""'), body: table(['Title', 'Tag', 'Date', 'Actions'], rows, 'No news yet.') };
}
A['edit-news'] = el => {
  const id = el.dataset.id;
  openModal('news', () => {
    const n = D.news.find(x => x.id === id);
    return `${modalHead(n ? 'EDIT POST' : 'NEW POST', n ? n.title : 'Write a post')}<form data-submit="save-news" data-id="${id}" novalidate><div class="form-grid">
      ${field('Title', input('news-title', n?.title || '', 'maxlength="200"'), '', 'wide')}${field('Tag', input('news-tag', n?.tag || 'Federation', 'maxlength="40"'))}${field('Date', input('news-date', n?.date || D.today, 'type="date"'))}
      ${field('Story', `<textarea id="news-body" rows="9" maxlength="5000">${esc(n?.body || '')}</textarea>`, '', 'wide')}
      ${photoField('news-photo', n?.photo, 'photo', 'Shown on the Home and News pages. Without one, the home page barbell photo is used.')}</div>
      <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">${n ? 'Save changes' : 'Publish'}</button></div></form>`;
  }, true);
};
A['save-news'] = form => {
  const body = { id: form.dataset.id, title: val('news-title'), tag: val('news-tag'), date: val('news-date'), body: val('news-body') };
  if (missing([['news-title', 'Type the title.'], ['news-tag', 'Type a tag.'], ['news-date', 'Choose the date.'], ['news-body', 'Write the story.']])) return;
  const fd = withPhoto(body, 'news-photo');
  if (!fd) return;
  const save = () => send('save_news', fd, { form: true, done: body.id ? 'Post updated' : 'Post published' });
  if (body.id) return void save();
  askFirst({ title: 'Publish this post?', text: `“${body.title}” will show on the public News page.`, label: 'Yes, publish', onYes: save });
};
A['delete-news'] = el => {
  const n = D.news.find(x => x.id === el.dataset.id);
  confirmDialog({ title: 'Remove this post?', text: `${n.title}. It can be restored from the Archive.`, label: 'Remove', onConfirm: () => send('delete_news', { id: n.id }, { done: 'Post removed' }) });
};

/* ---------- Reports ---------- */
function breakdown(title, key) {
  const count = {};
  D.registrations.filter(isActive).forEach(r => { const k = key(r) || '—'; count[k] = (count[k] || 0) + 1; });
  const rows = Object.entries(count).sort((a, b) => b[1] - a[1]);
  return `<section class="card"><h3>${title}</h3>${rows.length ? `<table class="table"><tbody>${rows.map(([k, n]) => `<tr><td>${esc(k)}</td><td class="num"><b>${n}</b></td></tr>`).join('')}</tbody></table>` : empty('No entries yet.')}</section>`;
}
function eventSummary() {
  return myEvents().map(e => {
    const list = D.registrations.filter(r => r.eventId === e.id);
    return [e.name, fmtShort(e.date), `${e.taken} / ${e.capacity}`, list.filter(r => r.status === 'Approved').length, peso(list.filter(r => r.paymentVerified && isActive(r)).reduce((s, r) => s + r.fee, 0))];
  });
}
const summaryTable = () => `<table class="table"><thead><tr><th>Event</th><th>Date</th><th>Slots taken</th><th>Approved</th><th>Verified fees</th></tr></thead><tbody>${eventSummary().map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
function reportsView() {
  const months = monthly('entries'), fees = monthly('fees');
  return {
    actions: btn('Print summary', 'red', 'data-action="print-report"'),
    body: stats([['Verified fees', peso(verifiedFees()), 'All meets'], ['Active entries', D.registrations.filter(isActive).length, `${D.registrations.length} total submitted`], ['Approved', approved().length, 'Cleared to compete'], ['Lifter accounts', D.users.length, 'Registered']])
      + `<section class="card"><div class="card-head"><div><h3>Entries by month</h3><p class="muted">Last 12 months</p></div></div>${chart('entries')}
        <details><summary>Show as a table</summary><div class="table-scroll"><table class="table"><thead><tr><th>Month</th><th>Entries</th><th>Verified fees</th></tr></thead><tbody>${months.map((m, i) => `<tr><td>${m.label} ${m.year}</td><td>${m.value}</td><td>${peso(fees[i].value)}</td></tr>`).join('')}</tbody></table></div></details></section>
      <section class="card table-scroll"><h3>By event</h3>${summaryTable()}</section>
      <div class="thirds">${breakdown('By category', r => r.category)}${breakdown('By weight class', r => r.sex ? `${r.sex === 'Female' ? 'Women' : 'Men'} ${r.weightClass}` : r.weightClass)}${breakdown('By equipment', r => r.equipment)}</div>
      <section class="card setting-row compact"><div><h3>Exports</h3></div><div class="drop"><button type="button" class="btn btn-black" data-action="exports-toggle" aria-expanded="false">${I('download')} Export ▾</button><div class="drop-list" id="export-list" hidden>${[['export-entries', 'Registrations'], ['export-payments', 'Payments'], ['export-lifters', 'Lifters'], ['export-all', 'Download all']].map(([action, name]) => `<button type="button" class="${action === 'export-all' ? 'all' : ''}" data-action="${action}">${I('download', 15)} ${name}</button>`).join('')}</div></div></section>`
  };
}
A['print-report'] = () => printHtml(`<h1>Powerlift Philippines</h1><p>Summary as of ${fmtDate(D.today)}</p><p>Active entries: ${D.registrations.filter(isActive).length} · Approved: ${approved().length} · Verified fees: ${peso(verifiedFees())} · Lifter accounts: ${D.users.length}</p>${summaryTable()}`);

/* ---------- Activity logs ---------- */
function logsView() {
  return { body: table(['Time', 'Action', 'Details', 'By'], D.logs.map(l => `<tr><td>${fmtTime(l.at)}</td><td><b>${esc(l.action)}</b></td><td>${esc(l.details)}</td><td>${esc(l.actor)}</td></tr>`), 'No activity recorded yet.') };
}

/* ---------- Settings ---------- */
const SETTING_GROUPS = [
  ['Contact and social links', 'Shown on the Contact page and in the footer. Social links must start with https://', [['contact_email', 'Contact email'], ['contact_phone', 'Contact phone'], ['facebook', 'Facebook link'], ['instagram', 'Instagram link'], ['youtube', 'YouTube link']]]
];
function settingsView() {
  const forms = SETTING_GROUPS.map(([title, note, fields], g) => `<form class="card create-event" data-submit="save-settings" data-group="${g}" novalidate><h3>${title}</h3><p class="muted">${note}</p><div class="create-grid">${fields.map(([k, label]) => field(label, input('set-' + k, D.settings[k], 'maxlength="500"'))).join('')}</div><button type="submit" class="btn btn-red">Save</button></form>`).join('');
  return {
    body: `${isAdmin() ? forms : ''}
      <section class="card setting-row compact"><div><h3>Password</h3></div>${UI.showPassword ? btn('Close', 'ghost', 'data-action="password-toggle"') : btn('Change password', 'black', 'data-action="password-toggle"')}${UI.showPassword ? `<div class="setting-body">${passwordForm()}</div>` : ''}</section>
      ${isAdmin() ? `<section class="card create-event"><h3>Online payment</h3><p>${D.online.ready ? tag(D.online.test ? 'PayMongo · test mode' : 'PayMongo', D.online.test ? 'yellow' : 'green') : tag('Practice mode', 'yellow')}</p><p class="muted">${D.online.ready ? 'Lifters see “Pay online” on unpaid entries and pay on PayMongo’s page.' : 'Lifters can try GCash, Maya or card payments, but no real money moves. Add your PayMongo secret key to config.php to take real payments.'}</p></section>
      <section class="card create-event"><h3>Database backup</h3><p class="muted">Downloads every table as an .sql file. It holds personal data, so keep it private. Uploaded evidence and photos are in the data and uploads folders; copy those separately.</p>${btn(`${I('download')} Download backup`, 'black', 'data-action="backup"')}</section>` : ''}`
  };
}
A['save-settings'] = form => {
  const body = {};
  SETTING_GROUPS[form.dataset.group][2].forEach(([k]) => { body[k] = val('set-' + k); });
  send('save_settings', body, { done: 'Settings saved' });
};
A.backup = async () => {
  try {
    const res = await fetch('api.php?action=backup', { method: 'POST', headers: { 'X-CSRF-Token': D.csrf }, credentials: 'same-origin' });
    if (!res.ok) throw new Error((await res.json()).error);
    downloadFile(`powerlift-backup-${D.today}.sql`, await res.blob(), 'application/sql');
    toast('Backup downloaded', 'Keep the file somewhere private.');
  } catch (e) { toast('Backup failed', e.message, 'error'); }
};
