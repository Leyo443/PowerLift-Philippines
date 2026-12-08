/* Approvals, organizers, announcements, health form, suggestions, restoring, document checks and online payment. */
'use strict';

/* ---------- A dialog that asks for a reason (also used as the confirmation) ---------- */
let reasonHandler = null;
function reasonDialog({ eyebrow = 'PLEASE CONFIRM', title, sub = '', hint = 'Reason', placeholder = '', label, extra = '', onSubmit }) {
  reasonHandler = onSubmit;
  openModal('reason', () => `${modalHead(eyebrow, title, sub)}<form data-submit="reason-ok" novalidate><div class="form-grid">${extra}${field(hint, `<textarea id="why-text" rows="3" maxlength="300" placeholder="${esc(placeholder)}"></textarea>`, '', 'wide')}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">${esc(label)}</button></div></form>`);
}
A['reason-ok'] = () => {
  const reason = val('why-text');
  if (reason.length < 5) return void toast('Reason needed', 'Write a few words so it is clear why.', 'error');
  reasonHandler?.(reason);
};

/* ---------- Approvals ---------- */
const KIND_NAMES = { status: 'Status change', refund: 'Refund', reversal: 'Payment reversal', id: 'ID re-check' };
const waitingRequest = regId => D.requests.find(q => q.regId === regId && q.state === 'Pending');
const requestText = q => q.kind === 'status' ? `Change to ${q.newStatus}` : q.kind === 'id' ? 'Reopen the ID check' : `${peso(q.amount)} ${q.kind}`;
const approvalsWaiting = () => D.requests.filter(q => q.canApprove).length;
function approvalsView() {
  const open = D.requests.filter(q => q.state === 'Pending'), done = D.requests.filter(q => q.state !== 'Pending');
  const about = q => `<b>${esc(q.lifter)}</b>${q.event ? `<br><small class="muted">${esc(q.event)}</small>` : ''}`;
  const what = q => `<b>${esc(KIND_NAMES[q.kind])}</b><br><small class="muted">${esc(requestText(q))}</small>`;
  const trail = q => q.steps.map(s => `<small class="muted">${esc(s.decision)} by ${esc(s.by)} (${esc(s.level)}) · ${fmtTime(s.at)}${s.note ? ` · ${esc(s.note)}` : ''}</small>`).join('<br>');
  const openRows = open.map(q => `<tr><td>${fmtTime(q.at)}<br><small class="muted">by ${esc(q.by)}</small></td><td>${about(q)}</td><td>${what(q)}</td><td>${esc(q.reason)}</td>
    <td>${tag(`${q.steps.length} of ${q.needed} approved`, 'yellow')}<br><small class="muted">Waiting for the ${esc(q.waitingFor)}</small>${q.steps.length ? `<br>${trail(q)}` : ''}</td>
    <td class="row-actions">${q.canApprove ? btn('Not approve', 'ghost', `data-action="refuse-request" data-id="${q.id}"`) + btn('Approve', 'black', `data-action="approve-request" data-id="${q.id}"`) : '<small class="muted">Another person decides</small>'}</td></tr>`);
  const doneRows = done.map(q => `<tr><td>${fmtTime(q.at)}<br><small class="muted">by ${esc(q.by)}</small></td><td>${about(q)}</td><td>${what(q)}</td><td>${esc(q.reason)}</td><td>${tag(q.state === 'Approved' ? 'Approved' : 'Not approved', q.state === 'Approved' ? 'green' : 'red')}<br>${trail(q)}</td></tr>`);
  return {
    actions: open.length ? tag(`${open.length} waiting`, 'yellow') : '',
    body: `<div class="card"><p class="muted">Approved and rejected entries, verified IDs and recorded payments are locked. A change needs another person’s approval; nobody approves their own request. Refunds and reversals go up the levels: staff → manager → admin, a manager’s request goes to the admin, and the admin’s goes to a manager.</p></div>
      <h3 class="group-title">Waiting for approval</h3>${table(['Requested', 'Lifter', 'Request', 'Reason', 'Progress', 'Actions'], openRows, 'Nothing is waiting.')}
      <h3 class="group-title">History</h3>${table(['Requested', 'Lifter', 'Request', 'Reason', 'Decision'], doneRows, 'No decisions yet.')}`
  };
}
A['approve-request'] = el => {
  const q = D.requests.find(x => x.id === el.dataset.id);
  askFirst({ title: 'Approve this request?', text: `${KIND_NAMES[q.kind]} for ${q.lifter}: ${requestText(q)}. Reason: ${q.reason}`, label: 'Yes, approve',
    onYes: () => send('decide_request', { id: q.id, approve: true }, { done: 'Approval recorded' }) });
};
A['refuse-request'] = el => {
  const q = D.requests.find(x => x.id === el.dataset.id);
  reasonDialog({ eyebrow: 'NOT APPROVE', title: q.lifter, sub: `${KIND_NAMES[q.kind]}: ${requestText(q)}`, label: 'Do not approve',
    onSubmit: note => send('decide_request', { id: q.id, approve: false, note }, { done: 'Request not approved' }) });
};
function askStatusChange(regId) {
  const r = findReg(regId);
  const choices = ['Approved', 'Rejected', 'For verification', 'Cancelled'].filter(s => s !== r.status);
  reasonDialog({
    eyebrow: 'REQUEST CHANGE', title: r.name, sub: `${evName(r.eventId)} · now ${r.status}`, label: 'Send for approval',
    extra: field('New status', select('why-status', [['', 'Please select'], ...choices], ''), 'Another person has to approve it.', 'wide'),
    onSubmit: reason => val('why-status') ? send('request_approval', { kind: 'status', regId, newStatus: val('why-status'), reason }, { done: 'Sent for approval' }) : toast('Choose the new status', '', 'error')
  });
}
A['ask-change'] = el => askStatusChange(el.dataset.id);
const askMoney = (kind, regId) => {
  const r = findReg(regId);
  reasonDialog({ eyebrow: kind === 'refund' ? 'REQUEST REFUND' : 'REQUEST REVERSAL', title: `${peso(r.fee)} · ${r.name}`, label: 'Send for approval',
    sub: kind === 'refund' ? 'The money is returned to the lifter after approval.' : 'For a payment that was recorded by mistake.',
    onSubmit: reason => send('request_approval', { kind, regId, reason }, { done: 'Sent for approval' }) });
};
A['ask-refund'] = el => askMoney('refund', el.dataset.id);
A['ask-reversal'] = el => askMoney('reversal', el.dataset.id);
A['ask-recheck'] = el => {
  const u = D.users.find(x => x.id === el.dataset.id);
  reasonDialog({ eyebrow: 'REQUEST ID RE-CHECK', title: u.name, sub: 'A verified ID is locked until another person approves reopening it.', hint: 'Reason (the lifter will see this)', label: 'Send for approval',
    onSubmit: reason => send('request_approval', { kind: 'id', lifterId: u.id, reason }, { done: 'Sent for approval' }) });
};

/* ---------- Payment history ---------- */
const TX_NAMES = { payment: ['Payment', 'green'], refund: ['Refund', 'orange'], reversal: ['Reversal', 'red'] };
function transactionsTable() {
  const rows = D.transactions.map(t => `<tr><td>${fmtTime(t.at)}</td><td>${tag(...TX_NAMES[t.kind])}</td><td><b>${esc(t.lifter)}</b><br><small class="muted">${esc(t.event)}</small></td><td>${esc(t.method)}</td><td><code>${esc(t.reference || '—')}</code></td><td><b>${peso(t.amount)}</b></td><td>${esc(t.by)}</td></tr>`);
  return `<h3 class="group-title">Payment records</h3>${table(['Time', 'Type', 'Lifter', 'Method', 'Reference', 'Amount', 'Recorded by'], rows, 'No payments recorded yet.')}`;
}

/* ---------- Organizer accounts (admin) ---------- */
const LEVEL_LABELS = { 1: 'Staff', 2: 'Manager' };
function organizersView() {
  const rows = D.organizers.map(o => `<tr><td>${person(o.name, o.email)}</td><td>${LEVEL_LABELS[o.level]}</td><td>${o.events}</td><td>${tag(o.status === 'active' ? 'Active' : 'Turned off', o.status === 'active' ? 'green' : 'gray')}</td>
    <td class="row-actions">${btn('Edit', 'ghost', `data-action="edit-organizer" data-id="${o.id}"`)}${btn('Reset password', 'ghost', `data-action="organizer-password" data-id="${o.id}"`)}${btn(o.status === 'active' ? 'Turn off' : 'Turn on', o.status === 'active' ? 'danger' : 'ghost', `data-action="organizer-toggle" data-id="${o.id}"`)}</td></tr>`);
  return {
    actions: btn(`${I('plus')} Add organizer`, 'red', 'data-action="edit-organizer" data-id=""'),
    body: `<div class="card"><p class="muted">Organizers sign in on the same page and manage only the events assigned to them. Staff: entries, evidence, venue payments and draft results. Manager: also creates, edits and cancels their events, publishes results, sends announcements and approves requests. Identity checks stay with the admin.</p></div>${table(['Organizer', 'Level', 'Events', 'Account', 'Actions'], rows, 'No organizers yet.')}`
  };
}
const showTempPassword = (name, email, password) => openModal('temp', () => `${modalHead('TEMPORARY PASSWORD', name, email)}<p class="modal-text">Shown only once. Ask them to change it in Settings after signing in.</p><p class="temp-password">${esc(password)}</p><div class="modal-actions">${btn('Done', 'black', 'data-action="close-modal"')}</div>`);
A['edit-organizer'] = el => {
  const o = D.organizers.find(x => x.id === el.dataset.id);
  openModal('organizer', () => `${modalHead(o ? 'EDIT ORGANIZER' : 'NEW ORGANIZER', o ? o.name : 'Add an organizer')}<form data-submit="save-organizer" data-id="${o?.id || ''}" novalidate><div class="form-grid">
    ${field('Name', input('org-name', o?.name || '', 'maxlength="80" placeholder="Person or club name"'), '', 'wide')}
    ${field('Email', input('org-email', o?.email || '', 'type="email" maxlength="120" autocomplete="off"'), '', 'wide')}
    ${field('Access level', select('org-level', [['', 'Please select'], ['1', 'Staff'], ['2', 'Manager']], o ? String(o.level) : ''), 'Managers can approve requests and manage events.', 'wide')}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">${o ? 'Save changes' : 'Add organizer'}</button></div></form>`);
};
A['save-organizer'] = form => {
  if (missing([['org-name', 'Type the name.'], ['org-email', 'Type the email.'], ['org-level', 'Choose the access level.']])) return;
  const body = { id: form.dataset.id, name: val('org-name'), email: val('org-email'), level: val('org-level') };
  askFirst({ title: body.id ? 'Save these changes?' : 'Add this organizer?', text: `${body.name} (${body.email}), ${LEVEL_LABELS[body.level]}.`, label: 'Yes, save',
    onYes: async () => {
      const reply = await send('save_organizer', body, { done: body.id ? 'Organizer updated' : 'Organizer added' });
      if (reply?.temporaryPassword) showTempPassword(body.name, body.email, reply.temporaryPassword);
    } });
};
A['organizer-password'] = el => {
  const o = D.organizers.find(x => x.id === el.dataset.id);
  confirmDialog({ title: `Reset ${o.name}’s password?`, text: 'A temporary password is created and the old one stops working.', label: 'Reset password',
    onConfirm: async () => { const reply = await send('reset_organizer_password', { id: o.id }); if (reply) showTempPassword(o.name, o.email, reply.temporaryPassword); } });
};
A['organizer-toggle'] = el => {
  const o = D.organizers.find(x => x.id === el.dataset.id), active = o.status !== 'active';
  confirmDialog({ title: `Turn ${active ? 'on' : 'off'} ${o.name}’s account?`, text: active ? 'They can sign in again.' : 'They are signed out and cannot sign in. Their events stay.', label: active ? 'Turn on' : 'Turn off',
    onConfirm: () => send('organizer_status', { id: o.id, active }, { done: 'Account updated' }) });
};

/* ---------- Announcements ---------- */
const announcementList = list => list.map(a => `<article class="announce"><b>${esc(a.title)}</b><p>${esc(a.body)}</p><small class="muted">${a.event ? esc(a.event) : 'All lifters'} · ${esc(a.by)} · ${fmtTime(a.at)}</small></article>`).join('');
const announcementsCard = () => D.announcements.length ? `<section class="card info-card"><h3><i>${I('bell', 16)}</i>Announcements</h3>${announcementList(D.announcements.slice(0, 5))}</section>` : '';
function announcementsView() {
  return {
    actions: myLevel() >= 2 ? btn(`${I('plus')} New announcement`, 'red', 'data-action="new-announcement"') : '',
    body: `<div class="card">${announcementList(D.announcements) || empty('No announcements yet.')}</div>`
  };
}
A['new-announcement'] = () => {
  const events = D.events.filter(e => !isPast(e) && (isAdmin() || e.organizerId === D.user.id));
  openModal('announce', () => `${modalHead('ANNOUNCEMENT', 'Send an update', 'It appears on the lifter’s dashboard and under the bell.')}<form data-submit="send-announcement" novalidate><div class="form-grid">
    ${field('Send to', select('an-event', [['', 'Please select'], ...(isAdmin() ? [['0', 'All lifters']] : []), ...events.map(e => [e.id, `Lifters entered in ${e.name}`])], ''), '', 'wide')}
    ${field('Title', input('an-title', '', 'maxlength="120" placeholder="e.g. Weigh-in time moved"'), '', 'wide')}
    ${field('Message', '<textarea id="an-body" rows="4" maxlength="1000"></textarea>', '', 'wide')}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">Send</button></div></form>`, true);
};
A['send-announcement'] = () => {
  if (missing([['an-event', 'Choose who receives it.'], ['an-title', 'Type a title.'], ['an-body', 'Write the message.']])) return;
  const body = { eventId: val('an-event'), title: val('an-title'), body: val('an-body') };
  askFirst({ title: 'Send this announcement?', text: `“${body.title}” to ${body.eventId === '0' ? 'all lifters' : `the lifters entered in ${evName(body.eventId)}`}.`, label: 'Yes, send',
    onYes: async () => { const reply = await send('send_announcement', body); if (reply) toast('Announcement sent', `${reply.sent} lifter(s) notified.`); } });
};

/* ---------- Health form ---------- */
const healthYes = m => m.answers.map(k => D.healthQuestions[k]).filter(Boolean);
const healthText = m => !m ? 'Not filled in' : [healthYes(m).join('; ') || 'No conditions ticked', m.medications && `Medicines: ${m.medications}`, m.allergies && `Allergies: ${m.allergies}`, m.details && `Notes: ${m.details}`].filter(Boolean).join(' · ');
/* What the organizer reads before approving. */
const healthBlock = m => `<div class="health-block"><h4>Health form ${m ? tag(m.answers.length ? 'Needs attention' : 'No conditions', m.answers.length ? 'orange' : 'green') : tag('Not filled in', 'gray')}</h4>${m ? `<p>${esc(healthText(m))}</p>` : ''}</div>`;
function healthCard(u) {
  const m = u.medical;
  return `<section class="card info-card"><h3><i>${I('activity', 16)}</i>Health form ${tag(m ? 'Filled in' : 'Not filled in', m ? 'green' : 'gray')}</h3>
    <div class="option-row"><div><p>${m ? esc(healthText(m)) : 'Needed before you can register for a meet.'}</p>${m ? `<small class="muted">Updated ${fmtTime(m.updatedAt)}</small>` : ''}</div>${btn(m ? 'Update' : 'Fill in', m ? 'ghost' : 'red', 'data-action="health-edit"')}</div></section>`;
}
A['health-edit'] = () => {
  const m = D.user.medical || { answers: [], medications: '', allergies: '', details: '' };
  const none = !!D.user.medical && !m.answers.length; // a saved form with nothing ticked
  openModal('health', () => `${modalHead('HEALTH FORM', 'Your health', 'Only you, the admin and the organizer of a meet you enter can read it.')}<form data-submit="health-save" novalidate><div class="form-grid">
    <div class="wide health-list"><p>Tick everything that is true for you:</p>${Object.entries(D.healthQuestions).filter(([k]) => k !== 'pregnant' || D.user.sex !== 'Male').map(([k, q]) => `<label class="check"><input type="checkbox" id="hq-${k}" data-health="${k}" data-change="healthItem" ${m.answers.includes(k) ? 'checked' : ''} ${none ? 'disabled' : ''}><span>${esc(q)}</span></label>`).join('')}
      <label class="check health-none"><input type="checkbox" id="hq-none" data-change="healthNone" ${none ? 'checked' : ''}><span>None of these apply to me</span></label></div>
    ${field('Medicines you take (optional)', input('hq-meds', m.medications, 'maxlength="300"'), '', 'wide')}
    ${field('Allergies (optional)', input('hq-allergy', m.allergies, 'maxlength="300"'), '', 'wide')}
    ${field('Anything else the organizer should know (optional)', `<textarea id="hq-notes" rows="3" maxlength="600">${esc(m.details)}</textarea>`, '', 'wide')}
    <label class="check wide"><input type="checkbox" id="hq-confirm"><span>These answers are true. I will update them if my health changes.</span></label></div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">Save</button></div></form>`, true);
};
/* "None of these" clears and locks the list; ticking an item clears "None of these". */
C.healthNone = el => $$('[data-health]').forEach(x => { if (el.checked) x.checked = false; x.disabled = el.checked; });
C.healthItem = el => { if (el.checked) $('#hq-none').checked = false; };
A['health-save'] = () => {
  if (!$$('[data-health]:checked').length && !$('#hq-none').checked) {
    $('.health-none').scrollIntoView({ block: 'center', behavior: 'smooth' });
    return void toast('One more thing', 'Tick what is true for you, or tick “None of these apply to me”.', 'error');
  }
  if (!$('#hq-confirm').checked) return void toast('One more thing', 'Tick the box to confirm your answers.', 'error');
  const body = { answers: $$('[data-health]:checked').map(x => x.dataset.health), medications: val('hq-meds'), allergies: val('hq-allergy'), details: val('hq-notes'), confirm: true };
  askFirst({ title: 'Send your health form?', text: body.answers.length ? `${body.answers.length} item(s) ticked. The organizer may ask for a doctor’s clearance.` : 'You ticked “None of these apply to me”.', label: 'Yes, send',
    onYes: async () => { if (await send('save_medical', body, { done: 'Health form saved' })) continuePending(); } });
};

/* ---------- Where a meet is, and suggestions ---------- */
const eventWhere = e => [e.place, e.city && !e.place.toLowerCase().includes(e.city.toLowerCase()) ? e.city : '', e.province && !e.place.toLowerCase().includes(e.province.toLowerCase()) ? e.province : ''].filter(Boolean).join(', ');
/* Region and island group of each province, to tell a lifter how far a meet is from their address. */
const REGION_OF = {};
[['NCR', 'Luzon', 'Metro Manila'], ['CAR', 'Luzon', 'Abra|Apayao|Benguet|Ifugao|Kalinga|Mountain Province'],
  ['I', 'Luzon', 'Ilocos Norte|Ilocos Sur|La Union|Pangasinan'], ['II', 'Luzon', 'Batanes|Cagayan|Isabela|Nueva Vizcaya|Quirino'],
  ['III', 'Luzon', 'Aurora|Bataan|Bulacan|Nueva Ecija|Pampanga|Tarlac|Zambales'], ['IV-A', 'Luzon', 'Batangas|Cavite|Laguna|Quezon|Rizal'],
  ['MIMAROPA', 'Luzon', 'Marinduque|Occidental Mindoro|Oriental Mindoro|Palawan|Romblon'], ['V', 'Luzon', 'Albay|Camarines Norte|Camarines Sur|Catanduanes|Masbate|Sorsogon'],
  ['VI', 'Visayas', 'Aklan|Antique|Capiz|Guimaras|Iloilo|Negros Occidental'], ['VII', 'Visayas', 'Bohol|Cebu|Negros Oriental|Siquijor'],
  ['VIII', 'Visayas', 'Biliran|Eastern Samar|Leyte|Northern Samar|Samar|Southern Leyte'], ['IX', 'Mindanao', 'Zamboanga del Norte|Zamboanga del Sur|Zamboanga Sibugay'],
  ['X', 'Mindanao', 'Bukidnon|Camiguin|Lanao del Norte|Misamis Occidental|Misamis Oriental'], ['XI', 'Mindanao', 'Davao de Oro|Davao del Norte|Davao del Sur|Davao Occidental|Davao Oriental'],
  ['XII', 'Mindanao', 'Cotabato|Sarangani|South Cotabato|Sultan Kudarat'], ['XIII', 'Mindanao', 'Agusan del Norte|Agusan del Sur|Dinagat Islands|Surigao del Norte|Surigao del Sur'],
  ['BARMM', 'Mindanao', 'Basilan|Lanao del Sur|Maguindanao|Sulu|Tawi-Tawi'],
].forEach(([region, group, list]) => list.split('|').forEach(p => { REGION_OF[p] = [region, group]; }));
const NEAR_REGIONS = { NCR: ['III', 'IV-A'], III: ['NCR'], 'IV-A': ['NCR'] }; // Metro Manila and the provinces around it
/* How near a meet is to the lifter's address: 5 same city, 4 same province, 3 same or next region,
   2 same island group, 1 another island group, 0 unknown. */
const nearness = e => {
  const u = lifter();
  if (!u || !u.province || !e.province) return 0;
  if (e.province === u.province) return e.city === u.city ? 5 : 4;
  const [mine, myGroup] = REGION_OF[u.province] || [], [theirs, group] = REGION_OF[e.province] || [];
  if (!mine || !theirs) return 0;
  if (mine === theirs || (NEAR_REGIONS[mine] || []).includes(theirs)) return 3;
  return group === myGroup ? 2 : 1;
};
/* Each distance has its own colour: green in your city, then blue, yellow, orange and red the farther the venue is. */
const NEAR = { 5: ['In your city', 'green'], 4: ['In your province', 'blue'], 3: ['Near you', 'yellow'], 2: ['Far from you', 'orange'], 1: ['Very far', 'red'] };
const nearText = e => (NEAR[nearness(e)] || [''])[0];
const nearTag = e => NEAR[nearness(e)] ? tag(...NEAR[nearness(e)]) : '';
/* A reminder for a meet far from the lifter's address. */
const travelNote = e => {
  const n = nearness(e), u = lifter();
  if (n !== 1 && n !== 2) return '';
  const from = `${u.city}, ${u.province}`;
  return n === 2 ? `Far from ${from}. Plan your travel and where to stay before you register.`
    : `In ${REGION_OF[e.province][1]}, far from ${from}. You may need a flight or a ferry, so book your travel early.`;
};
function recommendedBlock() {
  const u = lifter();
  if (!u || !u.profileDone) return '';
  const list = D.events.filter(e => canRegister(e) && qualifiesFor(e) && !D.registrations.some(r => r.eventId === e.id && isActive(r)))
    .sort((a, b) => nearness(b) - nearness(a) || a.date.localeCompare(b.date)).slice(0, 3);
  if (!list.length) return '';
  return `<section class="rec"><p class="eyebrow">RECOMMENDED FOR YOU</p><div class="rec-grid">${list.map(e => `<article class="card rec-card">${nearTag(e) || tag('You qualify', 'gray')}
    <h3>${esc(e.name)}</h3><p class="muted">${fmtDate(e.date)} · ${esc(eventWhere(e))}</p>${travelNote(e) ? `<p class="travel-note">${esc(travelNote(e))}</p>` : ''}<p class="muted">${esc(e.category || e.division ? `For ${e.category || e.division} lifters` : 'Open to all categories')} · ${peso(e.fee)}</p>${btn(`Register ${I('arrow', 16)}`, 'red', `data-action="register-event" data-id="${e.id}"`)}</article>`).join('')}</div></section>`;
}

/* City box of the event form: a list where one is known. */
const eventCity = (p, province, city) => {
  const list = province ? D.places.cities[province] : null;
  return !province ? `<select id="${p}-city" disabled><option value="">Choose a province first</option></select>`
    : list ? select(`${p}-city`, [['', 'Choose city / municipality'], ...list], city) : input(`${p}-city`, city, 'maxlength="100" placeholder="City or municipality"');
};
C.eventProvince = el => {
  const p = el.dataset.prefix;
  drafts.delete(`${p}-city`);
  $(`#${p}-city-box`).innerHTML = eventCity(p, el.value, '');
};
hooks.push(() => { // after a redraw, the city list follows the chosen province
  $$('select[data-change="eventProvince"]').forEach(s => {
    const p = s.dataset.prefix, box = $(`#${p}-city-box`);
    if (box.dataset.province !== s.value) { box.dataset.province = s.value; box.innerHTML = eventCity(p, s.value, drafts.get(`${p}-city`) ?? box.dataset.city ?? ''); }
  });
});

/* ---------- Restoring removed records ---------- */
function removedTable() {
  const rows = D.removed.map(x => `<tr><td>${fmtTime(x.at)}</td><td>${esc(x.kind)}</td><td><b>${esc(x.name)}</b>${x.reason ? `<br><small class="muted">Reason: ${esc(x.reason)}</small>` : ''}</td><td>${esc(x.by)}</td>
    <td class="row-actions">${btn('Restore', 'ghost', `data-action="restore-removed" data-table="${x.table}" data-id="${x.id}"`)}</td></tr>`);
  return `<h3 class="group-title">Removed records (can be restored)</h3>${table(['Removed on', 'What', 'Name', 'Removed by', 'Actions'], rows, 'Nothing is waiting to be restored.')}`;
}
A['restore-removed'] = el => {
  const x = D.removed.find(r => r.table === el.dataset.table && r.id === el.dataset.id);
  askFirst({ title: 'Restore this record?', text: `${x.kind}: ${x.name} shows on the website again.`, label: 'Yes, restore',
    onYes: () => send('restore_removed', { table: x.table, id: x.id }, { done: 'Record restored' }) });
};

/* ---------- Text read from ID documents ---------- */
/* What the automatic checks found on a lifter's ID files, as "File: problem" lines. */
const docProblems = u => (u.documents || []).filter(d => d.checks).flatMap(d => d.checks.filter(c => !c.ok).map(c => `${d.label}: ${c.note}`));
/* One overall result, the problems, and every check per file. They only point out what to look at. */
function documentChecks(u) {
  if (!u.documents?.length) return '';
  const checked = u.documents.filter(d => d.checks), problems = docProblems(u);
  const verdict = !checked.length ? tag('Not checked yet', 'gray') : problems.length ? tag('Check carefully', 'orange') : tag('Looks fine', 'green');
  return `<div class="doc-checks"><div class="doc-verdict"><b>Automatic check</b> ${verdict}</div>
    ${problems.length ? `<ul class="doc-problems">${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    <details><summary>Details per file</summary>${u.documents.map(d => `<div class="doc-file"><b>${esc(d.label)}</b>
      <div class="doc-tags">${d.checks ? d.checks.map(c => tag(c.note, c.ok ? 'green' : 'orange')).join(' ') : tag('Not read yet', 'gray')}</div>
      ${d.text ? `<details><summary>Text read from the file</summary><pre>${esc(d.text)}</pre></details>` : ''}</div>`).join('')}</details>
    <p class="muted">The checks run on this computer: text reading (OCR), name and birthday, document type, picture quality, editing programs, expiry, and the same ID on another account. They point out what to look at; open the files and decide yourself.</p>
    ${D.ocr ? btn(checked.length < u.documents.length ? 'Check documents' : 'Check again', 'ghost', `data-action="read-docs" data-id="${u.id}"`) : ''}</div>`;
}
A['read-docs'] = el => send('read_documents', { id: el.dataset.id }, { done: 'Documents checked', keepModal: true });

/* ---------- Online payment: PayMongo once its key is set, otherwise practice payments (GCash, Maya, card) ---------- */
const PAID_VIA = { paymongo: 'PayMongo (online)', venue: 'Cash at venue', gcash: 'GCash (practice)', maya: 'Maya (practice)', card: 'Card (practice)' };
const paidMethod = r => PAID_VIA[r.paidVia] || r.paymentMethod;
const canPayOnline = r => (D.online.ready || D.online.practice) && !r.paymentVerified && isActive(r) && r.fee > 0 && !findEvent(r.eventId)?.cancelled;
A['pay-online'] = el => {
  const r = findReg(el.dataset.id);
  if (!D.online.ready) return openPractice(r.id);
  askFirst({ title: `Pay ${peso(r.fee)} online?`, text: `You go to PayMongo’s secure page for ${evName(r.eventId)}.${D.online.test ? ' Test mode: no real money moves.' : ''}`, label: 'Yes, continue',
    onYes: async () => {
      try { const reply = await api('paymongo_checkout', { id: r.id }); location.href = reply.url; } catch (e) { toast('Could not start the payment', e.message, 'error'); }
    } });
};
A['check-online'] = async el => {
  const reply = await send('paymongo_check', { id: el.dataset.id });
  if (reply) toast(reply.paid ? 'Payment received' : 'Not paid yet', reply.paid ? 'Thank you.' : 'PayMongo has not received this payment.', reply.paid ? 'ok' : 'error');
};
const checkedOnline = new Set();
hooks.push(() => { // coming back from PayMongo: ask once whether the payment went through
  if (!lifter() || UI.route.page !== 'account' || !D.online.ready) return;
  D.registrations.filter(r => r.onlineStarted && !checkedOnline.has(r.id)).forEach(r => {
    checkedOnline.add(r.id);
    api('paymongo_check', { id: r.id }).then(async x => { if (x.paid) { await reload(); render(); toast('Payment received', evName(r.eventId)); } }).catch(() => { /* the button can check again */ });
  });
});

/* ---------- Practice payment: the same steps as the group's Juviru project. No real money moves ---------- */
// E-wallet: choose GCash or Maya. A computer shows a QR code for the phone (or opens the wallet in a new tab);
// a phone opens the wallet itself. This page asks the server "paid yet?" every 3 seconds, so there is no "I've paid" button.
// Card: the details are checked in this browser and never sent; only the last 4 digits go to the server.
const APP_NAMES = { gcash: 'GCash', maya: 'Maya' };
const PAY = { id: '', kind: '', app: '', start: null, run: 0, timer: null, tab: null, error: '' };
const isPhone = () => /Android|iPhone|iPod|Windows Phone|Mobile/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const walletUrl = token => location.origin + location.pathname + location.search + '#/wallet/' + token;
const keepValue = (el, value) => { el.value = value; remember(el); };
const stopPayCheck = () => { clearInterval(PAY.timer); PAY.timer = null; };
const PHONE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/></svg>';

function openPractice(id) {
  stopPayCheck();
  PAY.run++;
  Object.assign(PAY, { id, kind: '', app: '', start: null, tab: null, error: '' });
  openModal('online-pay', practiceModal);
}
function practiceModal() {
  const r = findReg(PAY.id);
  if (!r) return '';
  const phone = isPhone();
  const tile = (action, id, title, note, cls = '', mark = '') => `<button type="button" class="pay-tile ${cls} ${PAY.app === id ? 'selected' : ''}" data-action="${action}" data-id="${id}">${mark ? `<span class="pay-mark" aria-hidden="true">${mark}</span>` : ''}<span class="pay-tile-text"><b>${title}</b><small>${note}</small></span></button>`;
  const choose = PAY.kind ? '' : `<div class="pay-step"><h4 class="pay-q">How would you like to pay?</h4><div class="pay-tiles">${tile('pp-kind', 'cashless', 'E-wallet', 'GCash or Maya')}${tile('pp-kind', 'card', 'Card', 'Debit or credit')}</div></div>`;
  const apps = PAY.kind !== 'cashless' ? '' : `<div class="pay-step" id="pay-apps" data-app="${PAY.app}">${PAY.app ? '' : '<h4 class="pay-q">Choose your app</h4>'}
    <div class="pay-tiles ${PAY.app ? 'compact' : ''}">${tile('pp-app', 'gcash', 'GCash', phone ? 'Opens the app' : 'Scan the QR', 'pay-gcash', 'G')}${tile('pp-app', 'maya', 'Maya', phone ? 'Opens the app' : 'Scan the QR', 'pay-maya', 'm')}</div>
    ${PAY.app ? payWait(r) : ''}</div>`;
  const card = PAY.kind !== 'card' ? '' : `<div class="pay-step"><div class="pay-q-row"><h4 class="pay-q">Card details</h4><button type="button" class="link pay-sample" data-action="pp-sample">Use sample card</button></div>
    <div class="pay-fields">${field('Card number (16 digits)', input('pp-number', '', 'inputmode="numeric" maxlength="19" placeholder="0000 0000 0000 0000" data-input="ppNumber"'), '', 'wide')}
      ${field('Name on card', input('pp-name', '', 'maxlength="40" placeholder="JUAN DELA CRUZ" data-input="ppName"'), '', 'wide')}
      ${field('Expiry (MM/YY)', input('pp-expiry', '', 'inputmode="numeric" maxlength="5" placeholder="MM/YY" data-input="ppExpiry"'))}
      ${field('CVV', input('pp-cvv', '', 'type="password" autocomplete="off" inputmode="numeric" maxlength="4" placeholder="123" data-input="ppCvv"'))}</div></div>`;
  return `${modalHead('ONLINE PAYMENT', evName(r.eventId), `Entry ${r.payCode}`)}<div class="pay-stage">
    <p class="pay-amount-label">Amount to pay</p><p class="pay-amount">${peso(r.fee)}</p>
    ${choose}${apps}${card}<p class="pay-error" role="alert">${esc(PAY.error)}</p>
    ${PAY.kind === 'card' ? `<button type="button" class="btn btn-red pay-confirm" id="pp-pay" data-action="pp-card-pay">Pay ${peso(r.fee)}</button>` : ''}
    ${PAY.kind ? '<button type="button" class="link pay-back" data-action="pp-back">← Change payment method</button>' : ''}
    <p class="pay-practice">Practice payment · no real money is charged</p></div>`;
}
function payWait(r) {
  const app = APP_NAMES[PAY.app];
  if (!PAY.start) return `<div class="pay-wait"><p class="pay-waiting" role="status"><span class="pay-spinner" aria-hidden="true"></span>Getting your payment ready…</p></div>`;
  const elsewhere = PAY.tab && !PAY.tab.closed;
  return `<div class="pay-wait"><div class="pay-qr">${window.qrSVG ? qrSVG(PAY.start.qr, 176) : ''}</div>
    <p class="pay-waiting" role="status"><span class="pay-spinner" aria-hidden="true"></span>${elsewhere ? 'Finish paying in the other tab. This page updates by itself…' : 'Waiting for your payment…'}</p>
    <p class="pay-qr-hint">Open ${app}, tap Scan QR and scan this code to pay ${peso(r.fee)}. This page updates by itself when it is paid.</p>
    <div class="pay-alt"><p class="pay-or"><span>or</span></p>
      <a class="pay-alt-btn" href="${esc(walletUrl(PAY.start.token))}" data-action="pp-this-device">${PHONE_ICON}<span class="pay-alt-text"><b>Can’t scan the QR code?</b><small>Continue with ${app} on this device</small></span><span class="pay-alt-arrow" aria-hidden="true">→</span></a></div>
    ${PAY.start.reachable ? '' : '<p class="pay-tip">Tip: a phone can’t open “localhost”. To scan the QR with a phone, open this site on the computer with its network address (for example http://192.168.1.5/powerlift/).</p>'}</div>`;
}
A['pp-kind'] = el => { stopPayCheck(); PAY.run++; Object.assign(PAY, { kind: el.dataset.id, app: '', start: null, error: '' }); render(); };
A['pp-back'] = () => {
  stopPayCheck();
  PAY.run++;
  Object.assign(PAY, PAY.kind === 'cashless' && PAY.app ? { app: '', start: null } : { kind: '', app: '', start: null }, { error: '' });
  render();
};
/* GCash or Maya: the server makes the wallet link, then this page waits for the payment. */
A['pp-app'] = async el => {
  const app = el.dataset.id;
  if (PAY.app === app && PAY.start) return;
  stopPayCheck();
  const run = ++PAY.run;
  Object.assign(PAY, { app, start: null, error: '' });
  render();
  try {
    const start = await api('practice_wallet_start', { id: PAY.id, app });
    if (run !== PAY.run) return;
    PAY.start = start;
    if (isPhone()) { location.hash = '/wallet/' + start.token; return; } // a phone goes straight to the wallet
    render();
    PAY.timer = setInterval(() => checkPractice(run), 3000);
  } catch (e) {
    if (run !== PAY.run) return;
    Object.assign(PAY, { app: '', error: e.message });
    render();
  }
};
/* "Can't scan the QR code?": the wallet opens in a new tab and this one keeps waiting. */
A['pp-this-device'] = el => {
  let tab = null;
  try { tab = window.open(el.getAttribute('href'), 'powerliftPay'); } catch { tab = null; }
  if (!tab) { location.hash = '/wallet/' + PAY.start.token; return; } // pop-ups blocked: pay in this tab instead
  PAY.tab = tab;
  render();
};
async function checkPractice(run) {
  if (run !== PAY.run || modal?.id !== 'online-pay') return stopPayCheck();
  let reply;
  try { reply = await api('practice_status', { id: PAY.id }); } catch { return; } // a hiccup: ask again in 3 seconds
  if (run === PAY.run && reply.paid) finishPractice();
}
/* Only when the server says it is paid: the receipt. */
async function finishPractice() {
  const id = PAY.id;
  stopPayCheck();
  PAY.run++;
  try { if (PAY.tab && !PAY.tab.closed) PAY.tab.close(); } catch { /* the wallet tab says "you can close this tab" */ }
  PAY.tab = null;
  try { await reload(); } catch { /* the receipt below still shows what is known */ }
  modal = null;
  drafts.clear();
  if (UI.route.page !== 'account') { history.replaceState(null, '', '#/account'); applyRoute(); } else render();
  const r = findReg(id);
  if (!r) return;
  toast('Payment received', `${evName(r.eventId)} · ${paidMethod(r)}`);
  openReceipt(id);
}
const payHeard = token => { if (PAY.start && token === PAY.start.token && modal?.id === 'online-pay') checkPractice(PAY.run); };
try { new BroadcastChannel('powerlift-pay').onmessage = e => payHeard(e.data?.token); } catch { /* old browser: the 3-second check still finds it */ }
window.addEventListener('storage', e => { if (e.key === 'powerliftPayDone') payHeard(String(e.newValue).split(':')[0]); });

/* Card: typed details are tidied while typing and checked here; they are never sent. */
T.ppNumber = el => keepValue(el, el.value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim());
T.ppExpiry = el => { const d = el.value.replace(/\D/g, '').slice(0, 4); keepValue(el, d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d); };
T.ppName = el => keepValue(el, el.value.toUpperCase().replace(/[^\p{L} .'\-]/gu, ''));
T.ppCvv = el => keepValue(el, el.value.replace(/\D/g, '').slice(0, 4));
/* "Use sample card": a card that passes every check, with an expiry 4 years ahead. */
A['pp-sample'] = () => {
  const year = String((Number(D.today.slice(0, 4)) + 4) % 100).padStart(2, '0');
  [['pp-number', '4242 4242 4242 4242'], ['pp-name', (D.user?.name || 'Juan Dela Cruz').toUpperCase()], ['pp-expiry', `12/${year}`], ['pp-cvv', '123']]
    .forEach(([id, value]) => { const el = $('#' + id); if (el) keepValue(el, value); });
  PAY.error = '';
  $('.pay-error').textContent = '';
  $('#pp-pay')?.focus();
};
const luhn = digits => /^\d{16}$/.test(digits) && [...digits].reverse().reduce((sum, d, i) => { let n = Number(d); if (i % 2) { n *= 2; if (n > 9) n -= 9; } return sum + n; }, 0) % 10 === 0;
A['pp-card-pay'] = () => {
  const r = findReg(PAY.id), id = PAY.id;
  const digits = val('pp-number').replace(/\D/g, ''), expiry = val('pp-expiry').match(/^(\d\d)\/(\d\d)$/);
  const [year, month] = D.today.split('-').map(Number);
  const badExpiry = !expiry || +expiry[1] < 1 || +expiry[1] > 12 || 2000 + +expiry[2] < year || (2000 + +expiry[2] === year && +expiry[1] < month);
  const problem = digits.length !== 16 ? ['pp-number', 'A card number has 16 digits.']
    : !luhn(digits) ? ['pp-number', 'That card number doesn’t look right. Please check it.']
      : val('pp-name').length < 2 ? ['pp-name', 'Type the name on the card.']
        : badExpiry ? ['pp-expiry', 'Enter a valid expiry date (MM/YY) that is not in the past.']
          : !/^\d{3,4}$/.test(val('pp-cvv')) ? ['pp-cvv', 'Enter the 3 or 4 digit CVV.'] : null;
  if (problem) return void reject(...problem);
  const last4 = digits.slice(-4);
  askFirst({ title: `Pay ${peso(r.fee)} by card?`, text: `Card ending ${last4}, for ${evName(r.eventId)}. Practice payment: no real money is charged.`, label: 'Yes, pay',
    onYes: async () => {
      try { await api('practice_card_pay', { id, last4 }); } catch (e) { PAY.error = e.message; return render(); }
      finishPractice();
    } });
};

/* ---------- The practice wallet page (#/wallet/<link>): stands in for the GCash or Maya app ---------- */
// Colours only, as in the Juviru project: the official logos are not used.
const WALLET = { token: '', state: 'loading', info: null, error: '', note: '', busy: false };
const CHECK_MARK = '<svg class="wallet-check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25"/><path d="M14 27l8 8 16-16"/></svg>';
async function loadWallet(token) {
  try { WALLET.info = await api('wallet_info&t=' + encodeURIComponent(token)); WALLET.state = WALLET.info.state; }
  catch (e) { Object.assign(WALLET, { state: 'bad', error: e.message }); }
  if (WALLET.token === token && UI.route.page === 'wallet') render();
}
function walletPage() {
  const token = UI.route.id;
  if (WALLET.token !== token) { Object.assign(WALLET, { token, state: 'loading', info: null, error: '', note: '', busy: false }); loadWallet(token); }
  const w = WALLET.info, amount = w ? peso(w.amount) : '', back = lifter() ? '#/account' : '#/home';
  const backLink = label => `<a class="wallet-pay wallet-link" href="${back}">${label}</a>`;
  const body = {
    loading: '<p class="wallet-note">Loading…</p>',
    ready: `<p class="wallet-to">Pay to</p><p class="wallet-merchant">Powerlift Philippines</p><p class="wallet-amount">${amount}</p>
      <p class="wallet-order">${esc(w?.event)}<br>Entry <b>${esc(w?.code)}</b></p><p class="wallet-error" role="alert">${esc(WALLET.error)}</p>
      <button type="button" class="wallet-pay" data-action="wallet-pay" ${WALLET.busy ? 'disabled' : ''}>${WALLET.busy ? 'Processing…' : `Pay ${amount}`}</button>
      <a class="wallet-cancel" href="${back}">Cancel</a>`,
    paid: `${CHECK_MARK}<h1>Payment successful</h1><p class="wallet-amount">${amount}</p><p class="wallet-order">Entry <b>${esc(w?.code)}</b></p>
      <p class="wallet-note">${esc(WALLET.note || 'You can go back to Powerlift Philippines.')}</p>${backLink('Back to Powerlift Philippines')}`,
    closed: `<h1>This entry can’t be paid</h1><p class="wallet-note">The entry or its event is closed. Go back to Powerlift Philippines.</p>${backLink('Back to Powerlift Philippines')}`,
    bad: `<h1>This link doesn’t work</h1><p class="wallet-note">${esc(WALLET.error)}</p>${backLink('Back to Powerlift Philippines')}`
  }[WALLET.state];
  return `<main class="wallet" data-app="${esc(w?.app || '')}"><header class="wallet-top"><span class="wallet-app">${esc(w?.appName || 'Wallet')}</span><span class="wallet-sub">Pay</span></header>
    <section class="wallet-card">${body}</section><p class="wallet-foot">Practice wallet · no real money is charged</p></main>`;
}
A['wallet-pay'] = () => {
  const w = WALLET.info;
  askFirst({ title: `Pay ${peso(w.amount)} with ${w.appName}?`, text: `${w.event}, entry ${w.code}. Practice payment: no real money is charged.`, label: 'Yes, pay',
    onYes: async () => {
      Object.assign(WALLET, { busy: true, error: '' });
      render();
      try {
        await api('wallet_pay', { token: WALLET.token });
        WALLET.info = await api('wallet_info&t=' + WALLET.token); // the screen only says "successful" when the database does
        WALLET.state = WALLET.info.state;
      } catch (e) { WALLET.error = e.message; }
      WALLET.busy = false;
      if (WALLET.state === 'paid') walletDone(); else render();
    } });
};
function walletDone() {
  try { new BroadcastChannel('powerlift-pay').postMessage({ token: WALLET.token }); } catch { /* the 3-second check still finds it */ }
  try { localStorage.setItem('powerliftPayDone', `${WALLET.token}:${Date.now()}`); } catch { /* private mode */ }
  if (PAY.start?.token === WALLET.token) { // started in this same tab (a phone): back to the dashboard and the receipt
    WALLET.note = 'Taking you back to Powerlift Philippines…';
    render();
    setTimeout(finishPractice, 1500);
    return;
  }
  if (window.opener) { // the "Can't scan?" tab: the first tab is already waiting
    WALLET.note = 'Payment received. Closing this tab…';
    render();
    setTimeout(() => {
      try { window.close(); } catch { /* not allowed */ }
      setTimeout(() => { WALLET.note = 'Payment received. You can close this tab and go back to Powerlift Philippines.'; render(); }, 500);
    }, 1200);
    return;
  }
  render();
}