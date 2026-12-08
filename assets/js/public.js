/* Public pages, sign in, lifter dashboard and the entry form. */
'use strict';

/* ---------- Competition history (in the profile) ---------- */
const MAX_PAST = 999, PAST_ROWS = 7; // any count up to 3 digits; details only for the latest ones
/* How many past competitions the form says: '' while unanswered, '0' for a first-timer. */
const compCount = () => {
  if (val('pf-comp-any') === 'no') return '0';
  const n = Math.min(MAX_PAST, Math.floor(Number(val('pf-comp-count')) || 0));
  return val('pf-comp-any') === 'yes' && n > 0 ? String(n) : '';
};
/* One box per past competition, as many as the lifter says. */
function compRows(count, saved, off) {
  const rows = Array.from({ length: Math.min(Number(count) || 0, PAST_ROWS) }, (_, i) => {
    const m = saved[i] || {}, id = n => `pf-comp-${n}-${i}`, kept = (n, v) => drafts.get(id(n)) ?? v ?? '', fixed = off ? 'readonly' : '';
    return `<div class="comp-row"><b>Competition ${i + 1}</b>
      <div class="meet-search wide">${field('Meet / event name', input(id('name'), kept('name', m.name), `maxlength="100" data-input="meetSearch" placeholder="Search or type the meet" ${fixed}`))}<div class="meet-options" hidden></div></div>
      ${field('Date', input(id('date'), kept('date', m.date), `type="date" max="${D.today}" ${fixed}`))}
      ${field('Division', select(id('div'), [['', 'Please select'], ...PAST_DIVISIONS], kept('div', m.division), off ? 'disabled' : ''))}</div>`;
  }).join('');
  const note = count === '' ? '' : Number(count) ? 'You are not a Novice. Proof of your lifts is optional: send it with your ID and the organizer can record them.' : 'You start in Novice.';
  return (Number(count) > PAST_ROWS ? `<p class="muted">List only your latest ${PAST_ROWS} below.</p>` : '') + rows + (note ? `<p class="muted">${note}</p>` : '');
}

/* Meet search: the meets the site knows show as soon as the box is clicked and narrow with every letter.
   Picking one fills in its date too. A meet that is not listed is simply typed in full. */
const isMeetBox = el => el?.dataset?.input === 'meetSearch';
function showMeets(box) {
  if (box.readOnly) return;
  const list = box.closest('.meet-search').querySelector('.meet-options');
  const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (D.meets || []).filter(m => words.every(w => m.name.toLowerCase().includes(w))).slice(0, 30); // the list scrolls
  list.innerHTML = found.map(m => `<button type="button" data-action="pick-meet" data-name="${esc(m.name)}" data-date="${esc(m.date)}">${esc(m.name)}<small>${m.date ? fmtShort(m.date) : ''}</small></button>`).join('')
    || '<p>Not on the list. Type the full name.</p>';
  list.hidden = false;
}
const hideMeets = wrap => { wrap.querySelector('.meet-options').hidden = true; };
T.meetSearch = showMeets;
A['pick-meet'] = el => {
  const wrap = el.closest('.meet-search'), box = wrap.querySelector('input'), date = wrap.closest('.comp-row').querySelector('input[type="date"]');
  box.value = el.dataset.name;
  remember(box);
  if (el.dataset.date) { date.value = el.dataset.date; remember(date); }
  box.focus();
  hideMeets(wrap);
};
document.addEventListener('focusin', e => { if (isMeetBox(e.target)) showMeets(e.target); });
document.addEventListener('click', e => { if (isMeetBox(e.target)) showMeets(e.target); });
document.addEventListener('mousedown', e => { if (e.target.closest?.('.meet-options button')) e.preventDefault(); }); // the box keeps the cursor
document.addEventListener('focusout', e => {
  const wrap = e.target.closest?.('.meet-search');
  if (wrap) setTimeout(() => { if (!wrap.contains(document.activeElement)) hideMeets(wrap); }, 150);
});
document.addEventListener('keydown', e => {
  const wrap = e.target.closest?.('.meet-search');
  if (!wrap || !(e.key === 'Escape' || (e.key === 'Enter' && isMeetBox(e.target)))) return;
  e.preventDefault(); // Enter closes the list and must not send the whole form
  hideMeets(wrap);
});

/* ---------- Header and footer ---------- */
const brand = (cls = '') => `<a class="brand ${cls}" href="#/home" aria-label="Powerlift Philippines home"><span class="brand-mark"><span>PL</span></span><span class="brand-text">POWERLIFT<br><b>PHILIPPINES</b></span></a>`;
const themeButton = () => `<button type="button" class="icon-button" data-action="theme" aria-label="Switch between light and dark">${I(isDark() ? 'sun' : 'moon')}</button>`;

/* Click the round picture for your pages, the theme and log out. The admin's circle shows initials. */
function userMenu() {
  const u = D.user;
  const links = isStaff()
    ? [['#/admin/overview', 'grid', 'Overview'], ['#/admin/settings', 'settings', 'Settings'], ...(UI.route.page === 'admin' ? [['#/home', 'arrow', 'View public site']] : [])]
    : [['#/account/profile', 'user', 'My profile'], ['#/account', 'grid', 'Dashboard'], ['#/account/settings', 'settings', 'Settings']];
  const page = UI.route.page; // the page being viewed is highlighted in the menu
  const here = page === 'admin' ? `#/admin/${UI.route.tab}` : page === 'account' ? `#/account${['profile', 'settings'].includes(UI.route.id) ? `/${UI.route.id}` : ''}` : '';
  return `<div class="user-menu">
    <button type="button" class="user-button" data-action="user-menu" aria-expanded="false" aria-label="Open my account menu">${avatar(u)}<span class="user-name">${esc(u.name.split(' ')[0] || 'Account')}</span></button>
    <div class="user-panel" id="user-panel" hidden>
      <div class="user-head">${avatar(u)}<div><b>${esc(u.name || 'New lifter')}</b><small>${esc(u.email)}</small></div></div>
      ${links.map(([href, icon, name]) => `<a href="${href}" ${href === here ? 'class="active" aria-current="page"' : ''}>${I(icon, 16)} ${name}</a>`).join('')}
      <button type="button" data-action="theme">${I(isDark() ? 'sun' : 'moon', 16)} ${isDark() ? 'Light mode' : 'Dark mode'}</button>
      <button type="button" data-action="logout">${I('logout', 16)} Log out</button>
    </div></div>`;
}
function closeUserMenu() {
  const panel = $('#user-panel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  $('[data-action="user-menu"]').setAttribute('aria-expanded', 'false');
}
A['user-menu'] = el => {
  const panel = $('#user-panel');
  panel.hidden = !panel.hidden;
  el.setAttribute('aria-expanded', String(!panel.hidden));
};
document.addEventListener('click', e => { if (!e.target.closest('.user-menu') || e.target.closest('.user-panel a, .user-panel button')) closeUserMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeUserMenu(); });

/* The bell beside the picture: what happened, for lifters and for the admin. */
function notifBell(open = false) {
  const list = D.notifications || [], unread = list.filter(n => !n.read).length;
  return `<div class="notif" id="notif">
    <button type="button" class="icon-button" data-action="notif" aria-expanded="${open}" aria-label="Notifications${unread ? `, ${unread} unread` : ''}">${I('bell')}${unread ? `<span class="notif-count">${unread > 9 ? '9+' : unread}</span>` : ''}</button>
    <div class="notif-panel" id="notif-panel" ${open ? '' : 'hidden'}>
      <div class="notif-head"><b>Notifications</b>${unread ? '<button type="button" data-action="notif-all">Mark all as read</button>' : ''}</div>
      <div class="notif-list">${list.map(n => `<button type="button" class="notif-item ${n.read ? '' : 'new'}" data-action="notif-open" data-id="${esc(n.id)}"><b>${esc(n.title)}</b><span>${esc(n.body)}</span><small>${fmtTime(n.at)}</small></button>`).join('') || '<p class="notif-none">Nothing yet</p>'}</div>
    </div></div>`;
}
function redrawBell() {
  const bell = $('#notif');
  if (!bell) return;
  const open = !$('#notif-panel').hidden, scroll = $('.notif-list').scrollTop;
  bell.outerHTML = notifBell(open);
  $('.notif-list').scrollTop = scroll;
}
function closeBell() {
  const panel = $('#notif-panel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  $('[data-action="notif"]').setAttribute('aria-expanded', 'false');
}
/* Asks the server every so often, and redraws only the bell so nothing typed on the page is lost. */
async function checkNotices() {
  if (!D.user || document.hidden || busy) return;
  const who = () => D.user ? D.user.role + D.user.id : '', asked = who();
  try {
    const { notifications } = await api('notifications');
    if (who() !== asked || JSON.stringify(notifications) === JSON.stringify(D.notifications)) return;
    D.notifications = notifications;
    redrawBell();
  } catch { /* offline or signed out: the next round tries again */ }
}
setInterval(checkNotices, 15000);
document.addEventListener('visibilitychange', checkNotices);
const readNotices = body => api('read_notifications', body).catch(() => { /* it stays unread */ });
A.notif = el => {
  const panel = $('#notif-panel');
  panel.hidden = !panel.hidden;
  el.setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden) checkNotices();
};
A['notif-all'] = () => {
  D.notifications.forEach(n => { n.read = true; });
  redrawBell();
  readNotices({ all: 1 });
};
A['notif-open'] = async el => {
  const notice = D.notifications.find(n => n.id === el.dataset.id);
  if (!notice) return;
  closeBell();
  notice.read = true;
  redrawBell();
  await readNotices({ id: notice.id });
  try { await reload(); } catch (e) { return toast('Could not open that', e.message, 'error'); }
  go(notice.link || 'home'); // fresh data, so the page shows what the notice is about
};
document.addEventListener('click', e => { if (!e.target.closest('.notif')) closeBell(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeBell(); });

function header() {
  const page = UI.route.page;
  const extra = D.user ? '' : '<a class="nav-extra" href="#/login">Sign in</a>';
  const actions = D.user ? `${notifBell()}${userMenu()}` : `${themeButton()}<a class="btn btn-ghost signin" href="#/login">Sign in</a>`;
  return `<header class="site-header"><div class="header-inner">${brand()}
    <nav class="main-nav ${UI.mobileMenu ? 'mobile-open' : ''}">${[['Home', 'home'], ['Events', 'events'], ['Results', 'results'], ['News', 'news']]
      .map(([n, p]) => `<a class="${page === p ? 'active' : ''}" href="#/${p}">${n}</a>`).join('')}${extra}</nav>
    <div class="header-actions">${actions}
      ${btn(`${I('menu')} Menu`, 'ghost menu-button', `data-action="menu" aria-expanded="${UI.mobileMenu}"`)}
    </div></div></header>`;
}
A.menu = () => { UI.mobileMenu = !UI.mobileMenu; render(); };
/* A short loading screen while signing in or out; "then" runs when it ends. */
const LOADING_MS = 2300;
async function withLoader(message, then) {
  if ($('.page-loader:not(.leaving)')) return;
  const screen = document.createElement('div');
  screen.className = `page-loader ${isDark() ? 'dark' : ''}`;
  screen.setAttribute('role', 'status');
  screen.innerHTML = `<div class="brand-mark large"><span>PL</span></div><div class="spinner"></div><p>${esc(message)}</p>`;
  document.body.appendChild(screen);
  document.activeElement?.blur(); // so Enter cannot press the button underneath again
  await new Promise(done => setTimeout(done, LOADING_MS));
  try { await then(); } finally {
    setTimeout(() => { // the next page draws first, then the screen fades away
      screen.classList.add('leaving');
      setTimeout(() => screen.remove(), 500);
    }, 150);
  }
}

A.logout = () => confirmDialog({
  eyebrow: 'LOG OUT', title: 'Log out of your account?', text: 'You will need to sign in again to continue.', label: 'Yes, log out', cancel: 'No, stay',
  onConfirm: () => withLoader('Logging you out…', async () => {
    try { await api('logout', {}); await reload(); } catch (e) { return toast('Could not log out', e.message, 'error'); }
    UI.pendingEvent = '';
    go('home');
    toast('Logged out', 'You have been signed out.');
  })
});

function footer() {
  const s = D.settings;
  const social = [['Facebook', s.facebook], ['Instagram', s.instagram], ['YouTube', s.youtube]].filter(x => x[1]);
  const link = (href, label) => `<a href="${href}">${label}</a>`;
  return `<footer><div class="container footer-inner">
    <div>${brand('light')}<p>Building stronger athletes and a stronger community.</p></div>
    <div><b>Explore</b>${link('#/events', 'Events')}${link('#/results', 'Results')}${link('#/news', 'News')}</div>
    <div><b>Federation</b>${link('#/about', 'About us')}${link('#/rules', 'Rules')}${link('#/contact', 'Contact')}</div>
    <div><b>${social.length ? 'Follow' : 'Policies'}</b>${social.length
      ? social.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('')
      : link('#/privacy', 'Privacy') + link('#/terms', 'Terms') + link('#/safeguarding', 'Athlete safeguarding')}</div>
  </div><div class="container copyright">© ${D.today.slice(0, 4)} Powerlift Philippines. All rights reserved.<span>${link('#/privacy', 'Privacy')} · ${link('#/terms', 'Terms')} · ${link('#/safeguarding', 'Athlete safeguarding')}</span></div></footer>`;
}

function publicShell() {
  if (UI.route.page === 'wallet') return walletPage(); // the practice wallet looks like a phone app: no site header
  const pages = {
    home: homePage, events: eventsPage, results: resultsPage, news: newsPage, login: authPage, register: authPage, account: accountPage,
    about: infoPage, rules: infoPage, contact: infoPage, privacy: infoPage, terms: infoPage, safeguarding: infoPage,
    setup: setupPage, restore: restorePage, change: changePage
  };
  return header() + (pages[UI.route.page] || homePage)() + (['login', 'register', 'account', 'setup', 'restore', 'change'].includes(UI.route.page) ? '' : footer());
}
const heading = (eyebrow, title, action = '') => `<div class="section-heading"><div>${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h2>${title}</h2></div>${action}</div>`;
const intro = (eyebrow, title, text) => `<div class="page-intro"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${text}</p></div>`;

/* ---------- Events ---------- */
function eventRow(e) {
  const d = toDate(e.date), [status, tone] = evStatus(e), state = regState(e);
  const mine = lifter() && D.registrations.find(r => r.eventId === e.id && isActive(r));
  const slots = state === 'past' ? 'Meet finished' : state === 'full' ? 'All slots taken' : state === 'closed' ? 'Registration closed' : slotText(e);
  const note = state === 'past' || state === 'cancelled' ? '' : [windowText(e), ...restrictions(e), e.organizer && `By ${e.organizer}`].filter(Boolean).join(' · ');
  const action = state === 'cancelled' ? '<button class="btn btn-ghost" disabled>Cancelled</button>' : state === 'past'
    ? `<a class="btn btn-ghost" href="#/results">Results ${I('arrow', 16)}</a>`
    : mine ? `<a class="btn btn-ghost" href="#/account">Registered ${I('check', 16)}</a>`
      : state === 'soon' ? `<button class="btn btn-ghost" disabled>Opens ${fmtDay(e.regStart)}</button>`
        : state !== 'open' ? `<button class="btn btn-ghost" disabled>Closed</button>`
          : btn(`Register ${I('arrow', 16)}`, 'red', `data-action="register-event" data-id="${e.id}"`);
  const lead = e.photo
    ? `<div class="event-thumb"><img src="${esc(e.photo)}" alt="${esc(e.name)} poster" loading="lazy"><div class="thumb-date"><b>${String(d.getDate()).padStart(2, '0')}</b> ${MONTHS[d.getMonth()]}</div></div>`
    : `<div class="date-block"><span>${MONTHS[d.getMonth()]}</span><strong>${String(d.getDate()).padStart(2, '0')}</strong><em>${d.getFullYear()}</em></div>`;
  return `<div class="event-row">${lead}
    <div class="event-info">${tag(status, tone)}${nearTag(e) && !isPast(e) ? ` ${nearTag(e)}` : ''}<h3>${esc(e.name)}</h3><p>${I('pin', 15)}${esc(eventWhere(e))}</p>${note ? `<p class="event-note">${I('calendar', 15)}${esc(note)}</p>` : ''}${travelNote(e) && !isPast(e) && !e.cancelled ? `<p class="travel-note">${esc(travelNote(e))}</p>` : ''}${e.cancelled ? `<p class="reason">Cancelled: ${esc(e.cancelReason)}</p>` : ''}</div>
    <div class="event-slots"><span>${state === 'cancelled' ? 'No registration' : slots}</span>${e.fee || canRegister(e) ? `<small>Registration · ${peso(e.fee)}</small>` : ''}</div>${action}</div>`;
}
/* Upcoming meets: everyone sees all of them; Register tells a lifter when a meet is not for them. */
const upcoming = () => D.events.filter(e => !isPast(e) && !e.cancelled).sort((a, b) => a.date.localeCompare(b.date));
const completed = () => D.events.filter(isPast).sort((a, b) => b.date.localeCompare(a.date));
/* How well a meet suits the signed-in lifter: their entries, then open meets for their own category or division, then open meets for all, then the rest. */
const forYouRank = e => {
  if (D.registrations.some(r => r.eventId === e.id && isActive(r))) return 4;
  if (isPast(e) || !canRegister(e)) return 0;
  if (!qualifiesFor(e)) return 1;
  return e.category || e.division ? 3 : 2;
};
/* Same date order, but a lifter sees the meets that suit them first (the sort keeps the date order inside each group). */
const forYouFirst = list => lifter()?.profileDone ? [...list].sort((a, b) => isPast(a) - isPast(b) || forYouRank(b) - forYouRank(a)) : list;
/* A cancelled meet stays listed for the lifters who entered it. */
const cancelledMine = () => D.events.filter(e => e.cancelled && !isPast(e) && (!lifter() || D.registrations.some(r => r.eventId === e.id)));

function eventListHtml() {
  const q = UI.eventSearch.toLowerCase(), province = UI.eventProvince || 'All';
  const rows = [...upcoming(), ...cancelledMine(), ...completed()].filter(e => {
    const f = UI.eventFilter;
    const match = f === 'All' || (f === 'Open' && canRegister(e)) || (f === 'Full' && !isPast(e) && !e.cancelled && left(e) === 0) || (f === 'Completed' && isPast(e));
    return match && (province === 'All' || e.province === province) && (e.name + ' ' + eventWhere(e)).toLowerCase().includes(q);
  });
  const sorted = UI.eventSort === 'near' ? rows.sort((a, b) => isPast(a) - isPast(b) || nearness(b) - nearness(a)) : UI.eventSort === 'date' ? rows : forYouFirst(rows);
  return sorted.map(eventRow).join('') || empty('No meets match these filters.');
}
function eventsPage() {
  const provinces = [...new Set(D.events.map(e => e.province).filter(Boolean))].sort();
  return `<main class="page-main container">${intro('MEET CALENDAR', 'Find your next meet.', 'Register online and arrive ready to lift. Registration closes automatically once all slots are taken or the meet is over.')}
    ${recommendedBlock()}
    ${lifter()?.profileDone ? `<p class="muted">Meets for your category are listed first. Your category: <b>${esc(D.user.standing.category)}</b>.</p>` : ''}
    <div class="toolbar"><label class="search-box">${I('search')}<input id="event-search" data-input="eventSearch" value="${esc(UI.eventSearch)}" placeholder="Search events or cities" aria-label="Search events or cities"></label>
    <div class="button-row">${select('event-province', [['All', 'All provinces'], ...provinces], UI.eventProvince || 'All', 'data-change="eventProvinceFilter" aria-label="Filter by province"')}${lifter()?.profileDone ? select('event-sort', [['fit', 'For you first'], ['date', 'Soonest first'], ['near', 'Nearest first']], UI.eventSort || 'fit', 'data-change="eventSortBy" aria-label="Sort meets"') : ''}</div>
    <div class="filter-pills">${['All', 'Open', 'Full', 'Completed'].map(x => `<button type="button" class="${UI.eventFilter === x ? 'active' : ''}" data-action="event-filter" data-id="${x}">${x}</button>`).join('')}</div></div>
    <div class="event-list" id="event-list">${eventListHtml()}</div></main>`;
}
T.eventSearch = el => { UI.eventSearch = el.value; $('#event-list').innerHTML = eventListHtml(); };
C.eventProvinceFilter = el => { UI.eventProvince = el.value; $('#event-list').innerHTML = eventListHtml(); };
C.eventSortBy = el => { UI.eventSort = el.value; $('#event-list').innerHTML = eventListHtml(); };
A['event-filter'] = el => { UI.eventFilter = el.dataset.id; render(); };

/* ---------- Home ---------- */
/* A post without its own photo shows the same barbell picture as the home page. */
const NEWS_COVER = 'https://images.unsplash.com/photo-1672344048213-76b6e77304bd?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=80&w=1000';
const newsImage = n => esc(n.photo || NEWS_COVER);
function newsCards(list) {
  return list.map((n, i) => `<article class="news-card news-${i % 3} has-photo"><img class="news-bg" src="${newsImage(n)}" alt="" loading="lazy"><span>${esc(n.tag.toUpperCase())}</span><h3>${esc(n.title)}</h3><p>${esc(excerpt(n.body))}</p><a href="#/news/${n.id}">Read story ${I('arrow', 16)}</a></article>`).join('');
}
const excerpt = (text, max = 140) => text.length > max ? text.slice(0, max).trimEnd() + '…' : text;

let heroPlayed = false; // the entrance animation runs once, not on every redraw
function homePage() {
  const list = upcoming(), next = list.find(e => left(e) > 0) || list[0];
  const intro = heroPlayed ? '' : 'intro';
  heroPlayed = true;
  const days = next ? Math.round((toDate(next.date) - toDate(D.today)) / 864e5) : 0;
  const when = days <= 0 ? 'TODAY' : days === 1 ? 'TOMORROW' : `IN ${days} DAYS`;
  const card = next
    ? `<div class="meet-card"><span class="live-pill"><i class="${{ open: '', soon: 'soon' }[regState(next)] ?? 'off'}"></i> ${{ open: 'ENTRIES OPEN', soon: next.regStart && `OPENS ${fmtDay(next.regStart).toUpperCase()}`, full: 'FULL', closed: 'REGISTRATION CLOSED' }[regState(next)]}</span><p>NEXT MEET · ${when}</p><h3>${esc(next.name)}</h3>
        <div class="meet-meta"><span>${I('calendar')}${fmtDate(next.date)}</span><span>${I('pin')}${esc(next.place)}</span>${restrictions(next).map(r => `<span>${I('shield')}${esc(r)}</span>`).join('')}${windowText(next) ? `<span>${I('clipboard')}${windowText(next)}</span>` : ''}</div>
        ${regState(next) === 'open' ? `<button type="button" data-action="register-event" data-id="${next.id}">${slotText(next)} ${I('arrow', 16)}</button>` : `<button disabled>${regState(next) === 'soon' ? (bySex(next) && !sexOnly(next) ? `Male ${next.maleSlots} · Female ${next.femaleSlots} slots` : `${next.capacity} slots`) : regState(next) === 'full' ? 'No spots remaining' : 'Registration closed'}</button>`}</div>`
    : `<div class="meet-card"><span class="live-pill"><i class="soon"></i> COMING SOON</span><p>NEXT MEET</p><h3>New meets will be announced soon.</h3>
        <span class="meet-note">The next schedule will appear here.</span><a class="meet-link" href="#/events">View all events ${I('arrow', 16)}</a></div>`;
  return `<main>
    <section class="hero ${intro}"><div class="hero-grid container"><div class="hero-copy"><div class="hero-kicker"><span></span> Official national platform</div><h1>Lift. Register.<br><em>Compete.</em></h1>
      <p>Your home for powerlifting meets in the Philippines. Find events, register online, and track your official results.</p>
      <div class="hero-actions"><a class="btn btn-red" href="#/events">Find a meet ${I('arrow')}</a><a class="btn btn-ghost" href="#/results">View results</a></div>
      <div class="hero-proof"><div><b>${D.stats.lifters}</b><span>Registered lifters</span></div><div><b>${list.length}</b><span>Upcoming meets</span></div><div><b>${D.stats.entries}</b><span>Active entries</span></div></div></div>
      <div class="hero-visual"><div class="photo-credit">Photo by Paweł Bulwan</div>${card}</div></div></section>
    <section class="section container">${heading('EVENTS', 'Your next platform awaits.', `<a class="btn btn-ghost" href="#/events">View all events ${I('arrow')}</a>`)}
      <div class="event-list">${[...forYouFirst(list), ...completed()].slice(0, 5).map(eventRow).join('') || empty('No meets yet. Check back soon.')}</div></section>
    <section class="soft-section"><div class="container">${heading('LATEST', 'From the community.', `<a class="btn btn-ghost" href="#/news">All news ${I('arrow')}</a>`)}
      <div class="news-grid">${newsCards(newestFirst(D.news).slice(0, 3)) || empty('No news yet.')}</div></div></section>
    ${championsSection(true)}${recentResultsStrip()}</main>`;
}

/* ---------- Champions ---------- */
function championsSection(onHome) {
  const list = [...D.champions].sort((a, b) => Number(b.year) - Number(a.year));
  if (onHome && !list.length) return '';
  const cards = list.slice(0, onHome ? 4 : 99).map((c, i) => `<article class="champ-card"><div class="champ-photo ${c.photo ? '' : 'plain tone-' + (i % 3)}">${c.photo ? `<img src="${esc(c.photo)}" alt="${esc(c.name)}" loading="lazy">` : `<span>${esc(initials(c.name))}</span>`}<i class="champ-medal">${I('trophy', 18)}</i></div>
    <div class="champ-info"><small>${esc(c.year)} · ${esc(c.category)}</small><h3>${esc(c.name)}</h3><p>${esc(c.meet)}</p>${c.total ? `<b>${esc(c.total)} kg total</b>` : ''}${c.note ? `<em>${esc(c.note)}</em>` : ''}</div></article>`).join('');
  const body = `${heading('HALL OF CHAMPIONS', 'Champions of the platform.', onHome ? `<a class="btn btn-ghost" href="#/results">All results ${I('arrow')}</a>` : '')}${D.settings.champions_photo && list.length ? `<figure class="champ-banner"><img src="${esc(D.settings.champions_photo)}" alt="Philippine team" loading="lazy"><figcaption><b>Team Philippines</b><span>${esc(list[0].meet)}</span></figcaption></figure>` : ''}<div class="champ-grid">${cards || empty('Champion profiles will appear here once the admin adds them.')}</div>`;
  return onHome ? `<section class="section container">${body}</section>` : `<section class="champ-section">${body}</section>`;
}

/* ---------- Results (published by the admin) ---------- */
/* Division first (sex, age, bodyweight), then the category. */
const groupName = r => [r.sex === 'Female' ? 'Women' : 'Men', r.equipment, r.ageDivision || '—', r.weightClass,
  r.category === ageGroup(r.ageDivision || '') ? '' : r.category].filter(Boolean).join(' · '); // an age-group category is already shown by the division
const resultEvents = () => completedOrToday().filter(e => D.results.some(r => r.eventId === e.id && r.published));
const completedOrToday = () => D.events.filter(e => e.date <= D.today).sort((a, b) => b.date.localeCompare(a.date));
function groupsOf(rows) {
  const groups = new Map();
  rows.forEach(r => { const k = groupName(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  return groups;
}
const podium = rows => rows.filter(r => r.place >= 1 && r.place <= 3);

function recentResultsStrip() {
  const e = resultEvents()[0];
  if (!e) return '';
  const biggest = [...groupsOf(D.results.filter(r => r.eventId === e.id && r.published)).values()].sort((a, b) => podium(b).length - podium(a).length)[0];
  const cls = ['', 'first', 'second', 'third'];
  return `<section class="results-strip container"><div><p class="eyebrow">RECENT RESULTS</p><h2>${esc(e.name)}</h2><p class="muted">${esc(groupName(biggest[0]))}</p><a class="btn btn-black" href="#/results">Explore results ${I('arrow')}</a></div>
    <div class="mini-podium">${[2, 1, 3].map(n => { const r = biggest.find(x => x.place === n); return r ? `<div class="podium ${cls[n]}"><span>${n}</span><b>${esc(r.name)}</b><small>${kg(r.total)} kg</small></div>` : ''; }).join('')}</div></section>`;
}

function resultsTable(rows) {
  return [...groupsOf(rows)].map(([name, list]) => `<h3 class="group-title">${esc(name)}</h3>
    <div class="table-scroll"><table class="table"><thead><tr><th>Place</th><th>Lifter</th><th>Bodyweight</th><th>Squat</th><th>Bench</th><th>Deadlift</th><th>Total</th><th>DOTS</th><th>GL points</th></tr></thead>
    <tbody>${list.map(r => `<tr><td><b>${r.place || '—'}</b></td><td>${esc(r.name)}</td><td>${kg(r.bodyweight)}</td><td>${kg(r.squat)}</td><td>${kg(r.bench)}</td><td>${kg(r.deadlift)}</td><td><b>${r.total ? kg(r.total) : 'No total'}</b></td><td>${scoreText(r.dots)}</td><td>${scoreText(r.gl)}</td></tr>`).join('')}</tbody></table></div>`).join('');
}
function resultsPage() {
  const events = resultEvents();
  let body = D.pastResults.length ? '' : `<div class="card">${empty('No official results have been published yet.')}</div>`;
  if (events.length) {
    const e = events.find(x => x.id === UI.resultsEvent) || events[0];
    UI.resultsEvent = e.id;
    const rows = D.results.filter(r => r.eventId === e.id && r.published);
    const top = [...groupsOf(rows).values()].sort((a, b) => podium(b).length - podium(a).length)[0];
    body = `<div class="result-selectors"><label>Meet ${select('results-event', events.map(x => [x.id, `${x.name} (${fmtShort(x.date)})`]), e.id, 'data-change="resultsEvent"')}</label></div>
      <section class="results-panel"><div class="results-title"><div>${tag('Final')}<h2>${esc(e.name)}</h2><p>${esc(e.place)} · ${fmtDate(e.date)}</p></div>
        <div class="button-row">${btn(`${I('download')} Download`, 'ghost', 'data-action="download-results"')}${btn('Print', 'ghost', 'data-action="print-results"')}</div></div>
        <p class="podium-label">${esc(groupName(top[0]))}</p>
        <div class="large-podium">${[1, 2, 3].map(n => { const r = top.find(x => x.place === n); return r ? `<div class="place place-${n}"><span>${n}</span><div class="avatar">${esc(initials(r.name))}</div><h3>${esc(r.name)}</h3><p>${kg(r.total)} kg</p><small>${r.gl.toFixed(2)} GL points</small></div>` : ''; }).join('')}</div>
        <div class="result-table">${resultsTable(rows)}</div></section>`;
  }
  return `<main class="page-main container">${intro('OFFICIAL RESULTS', 'The numbers are in.', 'Results published by the organizer after each meet. Places are ranked within sex, equipment, division, weight class and category.')}${body}${outsideResults()}${championsSection(false)}</main>`;
}
/* Results from meets held elsewhere, grouped by meet. */
function outsideResults() {
  const meets = new Map();
  D.pastResults.forEach(r => { const k = r.meet + '|' + r.date; if (!meets.has(k)) meets.set(k, []); meets.get(k).push(r); });
  return [...meets.values()].map(rows => {
    const photo = rows.find(r => r.photo)?.photo;
    const title = `${tag('Final')}<h2>${esc(rows[0].meet)}</h2><p>${[rows[0].place && esc(rows[0].place), fmtDate(rows[0].date)].filter(Boolean).join(' · ')}</p>`;
    const cards = rows.map(r => `<article class="lift-card">
      <div class="lift-head"><div class="avatar">${esc(initials(r.lifter))}</div><div><h3>${esc(r.lifter)}</h3><small>${esc(r.division)}</small></div></div>
      <div class="lift-total"><b>${kg(r.total)}</b><span>kg total</span></div>
      <div class="lift-trio">${[['Squat', r.squat], ['Bench', r.bench], ['Deadlift', r.deadlift]].map(([k, v]) => `<div><small>${k}</small><b>${kg(v)}</b></div>`).join('')}</div>
      ${r.note ? `<p class="lift-note">${I('trophy', 15)}<span>${esc(r.note)}</span></p>` : ''}</article>`).join('');
    return `<section class="results-panel outside">${photo
      ? `<div class="meet-banner"><img src="${esc(photo)}" alt="${esc(rows[0].meet)}"><div class="meet-banner-text">${title}</div></div>`
      : `<div class="results-title"><div>${title}</div></div>`}<div class="lift-cards">${cards}</div></section>`;
  }).join('');
}
C.resultsEvent = el => { UI.resultsEvent = el.value; drafts.clear(); render(); };
const resultRows = eventId => [['Group', 'Place', 'Lifter', 'Bodyweight', 'Squat', 'Bench', 'Deadlift', 'Total', 'DOTS', 'GL points'],
  ...D.results.filter(r => r.eventId === eventId).map(r => [groupName(r), r.place || '', r.name, r.bodyweight, r.squat, r.bench, r.deadlift, r.total, r.dots, r.gl])];
A['download-results'] = () => downloadCSV('powerlift-results.csv', resultRows(UI.resultsEvent));
A['print-results'] = () => {
  const e = findEvent(UI.resultsEvent);
  printHtml(`<h1>${esc(e.name)}</h1><p>${esc(e.place)} · ${fmtDate(e.date)}</p>${resultsTable(D.results.filter(r => r.eventId === e.id && r.published))}`);
};

/* ---------- News ---------- */
function newsPage() {
  const all = newestFirst(D.news);
  const story = UI.route.id && all.find(n => n.id === UI.route.id);
  if (story) {
    return `<main class="page-main container prose"><a class="back" href="#/news">← All news</a><p class="eyebrow">${esc(story.tag.toUpperCase())} · ${fmtDate(story.date).toUpperCase()}</p><h1>${esc(story.title)}</h1><img class="article-photo" src="${newsImage(story)}" alt="">${story.body.split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</main>`;
  }
  const [first, ...rest] = all;
  return `<main class="page-main container">${intro('NEWS & STORIES', 'Beyond the platform.', 'Federation updates, athlete stories, and everything Philippine powerlifting.')}
    ${first ? `<div class="feature-story"><div class="feature-image"><img src="${newsImage(first)}" alt=""></div><div><span>FEATURED · ${fmtDate(first.date).toUpperCase()}</span><h2>${esc(first.title)}</h2><p>${esc(excerpt(first.body, 240))}</p><a class="btn btn-black" href="#/news/${first.id}">Read the story ${I('arrow')}</a></div></div>` : empty('No news yet.')}
    <div class="story-list">${rest.map(n => `<article><img class="story-photo" src="${newsImage(n)}" alt="" loading="lazy"><span>${fmtDate(n.date).toUpperCase()} · ${esc(n.tag.toUpperCase())}</span><h3>${esc(n.title)}</h3><p>${esc(excerpt(n.body))}</p><a href="#/news/${n.id}">Read story ${I('arrow', 16)}</a></article>`).join('')}</div></main>`;
}

/* ---------- Information and policy pages ---------- */
const contactLines = () => {
  const s = D.settings;
  const lines = [s.contact_email && `Email: ${esc(s.contact_email)}`, s.contact_phone && `Phone: ${esc(s.contact_phone)}`].filter(Boolean);
  return lines.length ? `<p>${lines.join('<br>')}</p>` : '<p>Contact details have not been posted yet.</p>';
};
const draftNote = '<p class="draft-note">Draft wording. The organizer should review it (ideally with a legal adviser) before launch.</p>';
const INFO = {
  about: () => ['About us', `<p>Powerlift Philippines is an online home for powerlifting meets: find an event, register, send your requirements and see the official results.</p><p>Every entry is checked by the organizer before it is approved.</p><p class="muted">ZIP code data: <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a> (CC BY 4.0).</p>`],
  rules: () => ['Competition rules', `
    <h3>Competition division</h3><p>Lifters compete by sex, division (Sub-Junior, Junior, Open or Masters 1 to 4) and weight class. The website sets the division from the lifter’s checked records.</p>
    <h3>Categories</h3><p>Never set by appearance, bodyweight or years of gym training. They come from your competition history and your official results.</p>
    <p>${LEVELS.map(level => `${level}: ${levelRule(level)}.`).join('<br>')}<br>Sub-Junior, Junior, Open and Masters: your division, once you have competed.</p>
    <p>Once you have competed (listed in your profile, or a result on file) you are no longer a Novice. Intermediate and Advanced are measured by the GL points of your best verified total, using the Raw or Equipped formula it was lifted under; the cut-offs are set by the organizer.</p>
    <p>A Novice can join Novice meets and meets open to all categories. A meet limited to a division (Sub-Junior, Junior, Open or Masters) is for lifters of that division who have competed before.</p>
    <h3>Reference</h3><p>The weight classes, divisions and GL points formula follow those published by the International Powerlifting Federation (IPF), used as a reference only. Powerlift Philippines is not affiliated with or endorsed by the IPF.</p>
    <h3>Weight classes (kg)</h3><p>Men: 59, 66, 74, 83, 93, 105, 120, 120+ (53 for Sub-Junior and Junior only).<br>Women: 47, 52, 57, 63, 69, 76, 84, 84+ (43 for Sub-Junior and Junior only).</p>
    <h3>Entries</h3><p>One active entry per lifter per meet. Registration closes when all slots are taken or the meet date has passed. Before registering, send your birth certificate or a valid ID and fill in the health form (in My profile). Lifters see only the meets they qualify for.</p>
    <h3>Who verifies eligibility</h3><p>The system works out the category and division from the records. The admin checks identity and outside results. The organizer of the meet (or the admin) checks and approves each entry, and may ask for more evidence.</p>
    <h3>Changes after a decision</h3><p>An approved or rejected entry, a verified ID and a recorded payment cannot be changed directly: another person has to approve the change. Refunds and payment reversals need approval at higher access levels. Cancelling an approved entry also needs approval.</p>
    <h3>Cancelled meets</h3><p>A cancelled or removed meet always has a reason, and the entered lifters are told.</p>
    <h3>Results</h3><p>Total is the best squat, bench press and deadlift added together. Places are ranked within sex, equipment, division, weight class and category; for equal totals the lighter lifter ranks first.</p>`],
  contact: () => ['Contact', `${contactLines()}`],
  privacy: () => ['Privacy notice', `${draftNote}
    <h3>Health information</h3><p>The health form (conditions, medicines, allergies and notes) is used only to assess whether you can compete safely. Only you, the admin and the organizer of a meet you enter can read it.</p>
    <h3>Online payment</h3><p>If you pay online, you pay on PayMongo’s page; we keep the payment reference and amount, not your card or wallet details.</p>
    <h3>What we collect</h3><p>Name, email, password (stored only in hashed form), health form, profile photo (optional), mobile number, address (province, city, barangay, ZIP code), team, emergency contact and relationship, sex, birthdate, bodyweight, competition experience and past competitions (meet, date, division), the bodyweight and lifts of outside meets the organizer verified, emergency contact, payment method and reference, your proof of identity (birth certificate or government ID, and past competition proof), and the files you upload as evidence (such as a government ID, meet history proof and proof of payment). We email you a one-time link when you create your account or change your email or password. If you deactivate or delete your account, we also keep the reason you give.</p>
    <h3>Why we collect it</h3><p>To process your entry, confirm eligibility, assign your category and weight class, check payment, reach your emergency contact when needed, and publish competition results.</p>
    <h3>Who can see it</h3><p>Administrators, and the organizer of a meet you enter (your entry, contact and health details and the evidence for that entry). Your ID documents and profile photo can be opened only by you and an administrator; the text in ID documents is read on this server to help the check. Published results show your name, sex, division, category, weight class, bodyweight, lifts and scores.</p>
    <h3>How long we keep it</h3><p>As long as it is needed for competition records and legal requirements. You can deactivate your account, or delete it in Settings: a deleted account is removed for good after 30 days, with its entries, files and results, unless you sign in again and keep it. Records that the organizer or admin removes are hidden, not erased, so they can be restored.</p>
    <h3>Your rights</h3><p>Under the Data Privacy Act of 2012 (Republic Act No. 10173) you may be informed, access and correct your data, object, ask for erasure or blocking, receive a copy, claim damages, and file a complaint with the National Privacy Commission.</p>
    <h3>Contact</h3>${contactLines()}`],
  terms: () => ['Terms', `${draftNote}
    <p>Give true and complete information. An entry is confirmed only after the organizer approves it. False information or false documents may lead to rejection or removal of results.</p>
    <p>Lifters under 18 need the consent of a parent or guardian before registering.</p>
    <p>For refunds and cancellations, contact the organizer before paying.</p>${contactLines()}`],
  safeguarding: () => ['Athlete safeguarding', `${draftNote}
    <p>Every lifter, coach, official and spectator should be treated with respect. Harassment, abuse, discrimination and unsafe conduct are not accepted.</p>
    <p>Adults working with lifters under 18 should never be alone with them without a parent, guardian or another responsible adult aware.</p>
    <p>Report a concern to the organizer. In an emergency, contact the venue staff or emergency services first.</p>${contactLines()}`]
};
function infoPage() {
  const [title, body] = INFO[UI.route.page]();
  return `<main class="page-main container prose"><p class="eyebrow">POWERLIFT PHILIPPINES</p><h1>${title}</h1>${body}</main>`;
}
const WAIVER = 'I understand that powerlifting carries a risk of injury. I confirm that I am fit to compete, that the information I gave is accurate, and that I will follow the competition rules and the instructions of officials. If I am under 18, my parent or guardian agrees to this entry.';
A['show-privacy'] = () => openModal('privacy', () => `${modalHead('PLEASE READ', 'Privacy notice')}<div class="modal-scroll prose">${INFO.privacy()[1]}</div><div class="modal-actions">${btn('Close', 'black', 'data-action="close-modal"')}</div>`, true);

/* ---------- Sign in / create account ---------- */
const passwordInput = (id, placeholder, autocomplete, extra = '') => `<div class="password-input"><input id="${id}" type="password" placeholder="${placeholder}" autocomplete="${autocomplete}" ${extra} required><button type="button" data-action="show-password" data-id="${id}" aria-label="Show or hide password">${I('eye')}</button></div>`;
A['show-password'] = el => { const i = $('#' + el.dataset.id); if (i) i.type = i.type === 'password' ? 'text' : 'password'; };

/* Sign-in and register boxes stay empty until they are clicked, so the browser cannot fill them by itself. */
const BLANK = 'readonly data-unlock';
const unlock = e => {
  if (e.target.dataset?.unlock === undefined) return;
  // On Sign in both boxes open together, so picking a saved account fills the email and the password.
  const form = e.target.form;
  (form?.dataset.submit === 'signin' ? [...form.querySelectorAll('[data-unlock]')] : [e.target]).forEach(box => box.removeAttribute('readonly'));
};
document.addEventListener('pointerdown', unlock, true);
document.addEventListener('focusin', unlock);

/* The email's link opens in a new tab. If the "Verify your email" tab is still open in this browser, the password
   form opens there instead. The two tabs talk only to each other, so the link never leaves this browser. */
const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('powerlift-link') : null;
function offerToWaitingTab(link) {
  if (!tabs || link.purpose !== 'register') return Promise.resolve(false);
  return new Promise(done => {
    const answer = taken => { clearTimeout(timer); tabs.removeEventListener('message', listen); done(taken); };
    const listen = e => { if (e.data?.taken === link.token) answer(true); };
    const timer = setTimeout(() => answer(false), 900); // nobody is waiting: show the form here
    tabs.addEventListener('message', listen);
    tabs.postMessage({ opened: link.token, email: link.email });
  });
}
/* Runs once this tab is on screen, so the person sees it change. */
function whenSeen(fn) {
  if (!document.hidden) return fn();
  const title = document.title;
  document.title = '✓ Email verified · Powerlift';
  document.addEventListener('visibilitychange', function seen() {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', seen);
    document.title = title;
    fn();
  });
}
tabs?.addEventListener('message', e => {
  const { opened, email } = e.data || {};
  if (!opened || UI.route.page !== 'register' || UI.route.id || UI.linkSent?.email !== email) return;
  tabs.postMessage({ taken: opened });
  UI.linkSent = null;
  UI.link = { token: opened, state: 'ok', purpose: 'register', email };
  whenSeen(() => withLoader('Email verified…', () => go('register/' + opened)));
});
/* After the password: Sign in, with the message that the email is verified. */
function showVerified() {
  UI.link = null;
  UI.linkSent = null;
  if (D.user) { location.replace('#/home'); return toast('Email verified', 'Log out first to sign in to your new account.'); }
  UI.verified = true;
  location.replace('#/login'); // replace: the Back button must not return to the used link
}
A['close-tab'] = () => {
  window.close();
  setTimeout(() => toast('Close this tab', 'Press Ctrl+W, then go back to your first tab.'), 400);
};
A['continue-here'] = () => { UI.link = { ...UI.link, state: 'ok' }; render(); };

/* What an emailed link is for. Asked once per link, then the page redraws. */
function linkState(token) {
  if (UI.link?.token !== token) {
    UI.link = { token, state: 'loading' };
    api('check_link', { token })
      .then(r => ({ token, state: 'ok', ...r }), e => ({ token, state: 'bad', message: e.message }))
      .then(async link => {
        if (link.state === 'ok' && await offerToWaitingTab(link)) link = { ...link, state: 'moved' };
        if (UI.link?.token === token) { UI.link = link; render(); }
      });
  }
  return UI.link;
}
const authCard = (submit, eyebrow, title, body) => `<main class="auth-page"><form class="auth-card" data-submit="${submit}" novalidate>
  <div class="brand-mark large"><span>PL</span></div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${body}</form></main>`;
const authTabs = reg => `<div class="role-tabs"><a class="${reg ? '' : 'active'}" href="#/login">Sign in</a><a class="${reg ? 'active' : ''}" href="#/register">Register</a></div>`;
const authError = '<p class="auth-error" id="auth-error" role="alert"></p>';
const haveAccount = '<p class="auth-footer">Already have an account? <a href="#/login">Sign in</a></p>';

function authPage() {
  if (UI.route.page === 'register') return UI.route.id ? registerPage(UI.route.id) : registerStart();
  // A new account arrives here after its password is set: the heading says so, with no message box.
  return authCard('signin', UI.verified ? 'ACCOUNT CREATED' : 'WELCOME BACK', 'Sign in to your account', `${UI.verified ? `<p class="auth-status" role="status">${tag('Email verified')}</p>` : ''}${authTabs(false)}
    ${field('Email address', `<input type="email" id="login-email" placeholder="Enter your email" autocomplete="username" ${BLANK} required>`)}
    ${field('Password', passwordInput('login-password', 'Enter your password', 'current-password', BLANK))}
    ${authError}<button type="submit" class="btn btn-black">Sign in ${I('arrow')}</button>
    <p class="auth-footer"><button type="button" class="link" data-action="forgot">Forgot your password?</button></p>
    <p class="auth-footer">New to Powerlift Philippines? <a href="#/register">Create an account</a></p>`);
}
/* Step 1: only the email. A verification link is sent to it. */
function registerStart() {
  const sent = UI.linkSent;
  if (sent) return authCard('send-register-link', 'JOIN THE PLATFORM', 'Verify your email', `
    <p class="muted">We sent a verification link to <b>${esc(sent.email)}</b>. Click it within ${Number(sent.minutes)} minutes to verify your email address.</p>
    <div class="auth-wait" role="status"><span class="spinner"></span><small>Waiting for you to click the link. This page continues by itself.</small></div>
    ${sent.saved ? '<p class="notice">Email sending is not set up yet, so the link was saved in the <b>data\\outbox</b> folder.</p>' : ''}
    ${authError}<button type="submit" class="btn btn-ghost">Send again</button>
    <p class="auth-footer"><button type="button" class="link" data-action="other-email">Use another email</button></p>`);
  return authCard('send-register-link', 'JOIN THE PLATFORM', 'Create your lifter account', `${authTabs(true)}
    ${field('Email address', `<input type="email" id="reg-email" placeholder="you@example.com" autocomplete="off" ${BLANK} required>`, 'We will send you a link to verify your email.')}
    ${authError}<button type="submit" class="btn btn-black">Send verification link ${I('arrow')}</button>${haveAccount}`);
}
/* Step 2: opened from the link, so the email is verified. Now the password. */
function registerPage(token) {
  const link = linkState(token);
  if (link.state === 'loading') return authCard('signup', 'JOIN THE PLATFORM', 'One moment', '<p class="muted">Verifying your email…</p>');
  if (link.state === 'moved') return authCard('signup', 'JOIN THE PLATFORM', 'Email verified', `
    <p class="muted">Go back to the tab where you started to create your password.</p>
    <button type="button" class="btn btn-black" data-action="close-tab">Close this tab</button>
    <p class="auth-footer"><button type="button" class="link" data-action="continue-here">Continue here instead</button></p>`);
  if (link.state === 'bad' || link.purpose !== 'register') return authCard('signup', 'JOIN THE PLATFORM', 'This link does not work', `
    <p class="muted">${esc(link.message || 'Ask for a new one.')}</p><a class="btn btn-black" href="#/register">Get a new link</a>${haveAccount}`);
  return authCard('signup', 'EMAIL VERIFIED', 'Create your password', `
    ${field('Email address', `<input type="email" id="reg-email" value="${esc(link.email)}" readonly>`, 'Verified. This email cannot be changed here.')}
    ${field('Password', passwordInput('reg-password', 'Create a password', 'new-password', BLANK), PASSWORD_HINT)}
    ${field('Confirm password', passwordInput('reg-confirm', 'Type it again', 'new-password', BLANK))}
    <label class="check"><input type="checkbox" id="reg-consent"><span>I have read the <button type="button" class="link" data-action="show-privacy">privacy notice</button> and agree to it.</span></label>
    ${authError}<button type="submit" class="btn btn-black">Create account ${I('arrow')}</button>${haveAccount}`);
}
A['send-register-link'] = async () => {
  const email = (val('reg-email') || UI.linkSent?.email || '').toLowerCase();
  const showError = m => { const p = $('#auth-error'); if (p) p.textContent = m; };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return showError('Enter a valid email address.');
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  showError('');
  try {
    const reply = await api('request_register', { email });
    UI.linkSent = { email, saved: reply.saved, minutes: reply.minutes };
    drafts.clear();
    render();
    toast('Verification link sent', `Check ${email}.`);
  } catch (e) { showError(e.message); } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
};
A.signup = async () => {
  const body = { token: UI.route.id, password: $('#reg-password').value, confirm: $('#reg-confirm').value, consent: $('#reg-consent').checked };
  const showError = m => { const p = $('#auth-error'); if (p) p.textContent = m; };
  const problem = !body.password ? 'Please fill in all fields.'
    : passwordProblem(body.password)
      || (body.password !== body.confirm ? 'The two passwords do not match.' : !body.consent ? 'Please read and accept the privacy notice.' : '');
  if (problem) return showError(problem);
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  showError('');
  try {
    await api('register', body);
    drafts.clear();
    showVerified();
  } catch (e) { showError(e.message); } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
};
A['other-email'] = () => { UI.linkSent = null; drafts.clear(); render(); };

/* ---------- Change email or password: opened from the emailed link ---------- */
function changePage() {
  const link = UI.route.id ? linkState(UI.route.id) : { state: 'bad' };
  if (link.state === 'loading') return authCard('finish-change', 'ACCOUNT', 'One moment', '<p class="muted">Checking your link…</p>');
  if (link.state === 'bad' || !['email', 'password'].includes(link.purpose)) return authCard('finish-change', 'ACCOUNT', 'This link does not work', `
    <p class="muted">${esc(link.message || 'Ask for a new one in Settings.')}</p><a class="btn btn-black" href="#/${D.user ? 'account/settings' : 'login'}">${D.user ? 'Go to Settings' : 'Sign in'}</a>`);
  const email = link.purpose === 'email';
  return authCard('finish-change', 'ACCOUNT', email ? 'Change your email' : 'Change your password', `
    <p class="muted">Account: <b>${esc(link.email)}</b></p>
    ${email
      ? field('New email address', '<input type="email" id="new-email" placeholder="you@example.com" autocomplete="off" required>') + field('Type the new email again', '<input type="email" id="new-email-again" autocomplete="off" required>')
      : field('New password', passwordInput('new-password', 'Create a password', 'new-password'), PASSWORD_HINT) + field('Confirm new password', passwordInput('new-password-again', 'Type it again', 'new-password'))}
    ${authError}<button type="submit" class="btn btn-black">${email ? 'Save new email' : 'Save new password'}</button>
    <p class="auth-footer">After saving, you sign in again.</p>`);
}
A['finish-change'] = () => {
  const link = UI.link;
  if (!link || link.state !== 'ok') return;
  const email = link.purpose === 'email';
  const showError = m => { const p = $('#auth-error'); if (p) p.textContent = m; };
  const first = email ? val('new-email').toLowerCase() : $('#new-password').value;
  const again = email ? val('new-email-again').toLowerCase() : $('#new-password-again').value;
  const problem = !first || !again ? 'Fill in both boxes.'
    : email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(first) ? 'Enter a valid email address.'
      : !email && passwordProblem(first) ? passwordProblem(first)
        : first !== again ? (email ? 'The two emails do not match.' : 'The two passwords do not match.') : '';
  if (problem) return showError(problem);
  showError('');
  askFirst({
    title: email ? 'Change your email?' : 'Change your password?',
    text: email ? `You will sign in with ${first} from now on.` : 'Your old password stops working right away.',
    label: 'Yes, change it',
    onYes: async () => {
      const body = email ? { token: link.token, email: first, confirm: again } : { token: link.token, password: first, confirm: again };
      try { await api('finish_change', body); await reload(); } catch (e) { return showError(e.message); }
      UI.link = null;
      drafts.clear();
      await withLoader('Signing you out…', () => {
        go('login');
        toast(email ? 'Email changed' : 'Password changed', `Sign in with your new ${email ? 'email' : 'password'}.`);
      });
    }
  });
};

A.forgot = () => openModal('forgot', () => `${modalHead('PASSWORD HELP', 'Forgot your password?')}<div class="modal-text">Ask the organizer to reset it. They will give you a temporary password; sign in with it, then change it in Settings.${contactLines()}</div><div class="modal-actions">${btn('Close', 'black', 'data-action="close-modal"')}</div>`);

async function authenticate(action, body) {
  if (busy) return;
  const showError = m => { const p = $('#auth-error'); if (p) p.textContent = m; };
  showError('');
  let reply;
  try { reply = await api(action, body); await reload(); } catch (e) { return showError(e.message); }
  drafts.clear();
  if (reply.restore) { UI.restore = reply.restore; return go('restore'); }
  await withLoader('Signing you in…',
    () => enterAccount('Welcome back', reply.reactivated ? 'Your account is active again.' : 'You are now signed in.'));
}
/* Where a signed-in user lands: profile setup first, then the meet they wanted, or the home page. */
function enterAccount(title, detail) {
  if (isStaff()) { go('admin/overview'); return toast(isAdmin() ? 'Signed in as admin' : 'Signed in as organizer', 'You are now signed in.'); }
  if (!D.user.profileDone) { go('setup'); return toast('Signed in', 'Fill up your information to continue.'); }
  const pending = UI.pendingEvent;
  UI.pendingEvent = '';
  if (pending) {
    history.replaceState(null, '', '#/events');
    applyRoute();
    return openRegister(pending);
  }
  go('home');
  toast(title, detail);
}
A.signin = () => {
  const email = val('login-email'), password = $('#login-password').value;
  if (!email || !password) return void ($('#auth-error').textContent = 'Enter your email and password.');
  authenticate('login', { email, password });
};
/* ---------- Change password (lifters and admin) ---------- */
function passwordForm() {
  return `<form data-submit="change-password" novalidate><div class="create-grid">
    ${field('Current password', passwordInput('pw-current', 'Current password', 'current-password'), '', 'wide')}
    ${field('New password', passwordInput('pw-new', 'Create a password', 'new-password'), PASSWORD_HINT)}
    ${field('Confirm new password', passwordInput('pw-confirm', 'Type it again', 'new-password'))}</div>
    <button type="submit" class="btn btn-black">Change password</button></form>`;
}
A['change-password'] = () => {
  const body = { current: $('#pw-current').value, password: $('#pw-new').value, confirm: $('#pw-confirm').value };
  if (!body.current || !body.password) return toast('Missing details', 'Fill in all three password fields.', 'error');
  if (passwordProblem(body.password)) return toast('Weak password', passwordProblem(body.password), 'error');
  if (body.password !== body.confirm) return toast('Passwords do not match', 'Type the new password again.', 'error');
  askFirst({
    title: 'Are you sure you want to change your password?', text: 'Your old password stops working right away. Use the new one the next time you sign in.',
    label: 'Yes, change it',
    onYes: async () => {
      if (await send('change_password', body, { done: 'Password changed', detail: 'Use the new password next time you sign in.' })) { UI.showPassword = false; render(); }
    }
  });
};

/* ---------- Lifter dashboard ---------- */
function evidencePanel(r) {
  const got = r.evidence || [];
  if (r.status !== 'Evidence needed') return got.length ? `<div class="evidence-box slim"><small>Evidence sent: ${got.map(x => `<a href="api.php?action=evidence&id=${x.id}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join(', ')}</small></div>` : '';
  const requested = (r.requested || [0, 1, 2]).filter(i => EVIDENCE[i]);
  return `<div class="evidence-box"><b>The admin needs more evidence for this entry</b><p>${r.note ? `Admin note: “${esc(r.note)}”. ` : ''}Attach every file below (photo or PDF, up to 2 MB each), then send them together.</p>
    ${requested.map(i => { const [title, hint] = EVIDENCE[i]; const had = got.find(x => x.label === title); return filePick({ title, hint, had: had ? `<em>Sent before: ${esc(had.name)}</em>` : '',
      input: `<input type="file" data-ev="${r.id}" data-index="${i}" accept="image/*,application/pdf" data-max="2" data-change="pickFile">` }); }).join('')}
    ${btn(`Send evidence ${I('arrow', 16)}`, 'red', `data-action="send-evidence" data-id="${r.id}"`)}</div>`;
}
A['send-evidence'] = el => {
  const inputs = $$(`input[data-ev="${el.dataset.id}"]`);
  if (inputs.some(i => !i.files[0])) return toast('Files missing', 'Attach every requested file, then send.', 'error');
  const big = inputs.map(i => i.files[0]).find(f => f.size > 2 * 1024 * 1024);
  if (big) return toast('File too large', `${big.name} is over 2 MB.`, 'error');
  const fd = new FormData();
  fd.append('id', el.dataset.id);
  inputs.forEach(i => fd.append('ev' + i.dataset.index, i.files[0]));
  send('upload_evidence', fd, { form: true, done: 'Evidence sent', detail: 'The admin will review it.' });
};

function myEntry(r) {
  const e = findEvent(r.eventId), d = e ? toDate(e.date) : null;
  const open = e && !isPast(e) && !e.cancelled;
  const asked = waitingRequest(r.id);
  const editable = open && ['For verification', 'Evidence needed'].includes(r.status);
  const cancellable = open && isActive(r) && !asked;
  return `<div class="registration-card mine"><div class="date-block"><span>${d ? MONTHS[d.getMonth()] : '—'}</span><strong>${d ? String(d.getDate()).padStart(2, '0') : '—'}</strong><em>${d ? d.getFullYear() : ''}</em></div>
    <div>${tag(r.status, statusTone(r.status))}${e?.cancelled ? ` ${tag('Event cancelled', 'red')}` : ''}${asked ? ` ${tag(asked.newStatus === 'Cancelled' ? 'Cancellation waiting for approval' : 'Change waiting for approval', 'yellow')}` : ''}<h3>${esc(evName(r.eventId))}</h3><p><b>${esc(r.category)}</b> · ${esc(r.ageDivision || '—')} · ${esc(r.weightClass)} · ${esc(r.equipment)}</p>
      ${e?.cancelled ? `<p class="reason">Reason: ${esc(e.cancelReason)}</p>` : ''}${r.status === 'Rejected' && r.note ? `<p class="reason">Reason: ${esc(r.note)}</p>` : ''}</div>
    <div class="payment"><small>${esc(r.paymentVerified ? paidMethod(r) : r.paymentMethod)}</small><b>${r.paymentVerified ? 'Paid' : r.refunded ? 'Refunded' : 'Not yet paid'}</b>${r.paymentReference ? `<small>${esc(r.paymentReference)}</small>` : ''}
      ${r.paymentVerified ? btn('Receipt', 'ghost', `data-action="my-receipt" data-id="${r.id}"`) : open && isActive(r) ? `${canPayOnline(r) ? btn('Pay online', 'red', `data-action="pay-online" data-id="${r.id}"`) : ''}${btn('Show code', canPayOnline(r) ? 'ghost' : 'red', `data-action="pay-entry" data-id="${r.id}"`)}${r.onlineStarted && D.online.ready ? btn('Check payment', 'ghost', `data-action="check-online" data-id="${r.id}"`) : ''}` : ''}</div>
    ${editable || cancellable ? `<div class="button-row">${editable ? btn('Edit entry', 'ghost', `data-action="edit-entry" data-id="${r.id}"`) : ''}${cancellable ? btn('Cancel entry', 'ghost', `data-action="cancel-entry" data-id="${r.id}"`) : ''}</div>` : ''}</div>${evidencePanel(r)}`;
}
/* ---------- Profile ---------- */
const avatar = (u, size = '') => u.hasPhoto
  ? `<img class="avatar-photo ${size}" src="api.php?action=avatar&id=${u.id}&v=${u.photoVersion}" alt="Profile photo of ${esc(u.name)}">`
  : `<span class="avatar-photo initials ${size}" aria-hidden="true">${esc(initials(u.name || u.email))}</span>`;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const RELATIONS = ['Mother', 'Father', 'Guardian', 'Spouse', 'Sibling', 'Relative', 'Friend', 'Coach'];
const two = n => String(n).padStart(2, '0');
const numberRange = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from < to ? from + i : from - i);
/* City list for the chosen province; a plain box where no list is available yet. */
function cityControl(province, city) {
  if (!province) return '<select id="pf-city" disabled><option value="">Choose a province first</option></select>';
  const list = D.places.cities[province];
  return list ? select('pf-city', [['', 'Choose city / municipality'], ...list], city, 'data-change="profileCity"')
    : input('pf-city', city, 'placeholder="Type your city or municipality" maxlength="100"');
}
/* The ZIP code comes from the chosen city. Cities with several are listed by area. */
function zipControl(province, city, zip) {
  if (!province || !city) return input('pf-zip', '', 'readonly placeholder="Choose your city first"');
  const known = D.places.zips?.[province]?.[city];
  if (typeof known === 'string') return input('pf-zip', known, 'readonly');
  if (known) {
    const chosen = known.some(([code]) => code === zip) ? zip : province === 'Metro Manila' ? '' : known[0][0];
    return select('pf-zip', [['', 'Choose your area'], ...known.map(([code, area]) => [code, `${code} · ${area}`])], chosen);
  }
  return input('pf-zip', zip, 'inputmode="numeric" maxlength="4" placeholder="4-digit ZIP code" data-input="digitsOnly"');
}
/* There are 42,000 barangays, so only the chosen province's file is fetched, when it is needed. */
const BARANGAYS = {}, barangayRequests = new Set();
const barangayFile = province => `assets/barangays/${province.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;
function barangayControl(province, city, barangay) {
  if (!province || !city) return '<select id="pf-barangay" disabled><option value="">Choose your city first</option></select>';
  if (!BARANGAYS[province]) { // keeps the saved value while the list is on its way
    loadBarangays(province);
    return `<select id="pf-barangay" disabled><option value="${esc(barangay || '')}">${esc(barangay || 'Loading…')}</option></select>`;
  }
  return select('pf-barangay', [['', 'Choose barangay (optional)'], ...(BARANGAYS[province][city] || [])], barangay || '');
}
async function loadBarangays(province) {
  if (barangayRequests.has(province)) return;
  barangayRequests.add(province);
  try {
    const reply = await fetch(barangayFile(province));
    if (!reply.ok) throw new Error(reply.status);
    BARANGAYS[province] = await reply.json();
  } catch {
    return toast('Barangay list did not load', 'Check your connection, then choose your city again.', 'error');
  } finally {
    barangayRequests.delete(province);
  }
  const box = $('#pf-brgy-box');
  if (box && val('pf-province') === province && val('pf-city')) box.innerHTML = barangayControl(province, val('pf-city'), val('pf-barangay') || drafts.get('pf-barangay') || '');
}

function profileFields(u) {
  const [year = '', month = '', day = ''] = (u.birthdate || '').split('-');
  const thisYear = Number(D.today.slice(0, 4));
  const parts = u.name.split(' ');
  const first = u.firstName ?? (parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0]);
  const last = parts.length > 1 ? parts.at(-1) : '';
  // Once proof of identity is sent, the details it proves can no longer be changed here.
  const locked = idLocked(u), off = locked ? 'disabled' : '', fixed = locked ? 'readonly' : '';
  const pastCount = u.historyDone ? String(u.pastTotal || (u.pastMeets || []).length) : '', pastLocked = locked && u.historyDone;
  return [
    formSection(1, 'Profile photo', '', `<div class="photo-pick wide">${avatar(u, 'large')}<div>
      ${field(u.hasPhoto ? 'Change photo (optional)' : 'Add photo (optional)', '<input id="pf-photo" type="file" accept="image/jpeg,image/png,image/webp" data-change="previewAvatar">', 'JPG, PNG or WEBP up to 3 MB. Only you and the organizer can see it.')}
      ${u.hasPhoto ? '<label class="check"><input type="checkbox" id="pf-photo-remove"><span>Remove my photo</span></label>' : ''}</div></div>`),
    formSection(2, 'About you', '', `
      ${field('First name', input('pf-first', first, `maxlength="50" data-input="lettersOnly" ${fixed}`))}
      ${field('Last name', input('pf-last', last, `maxlength="50" data-input="lettersOnly" ${fixed}`))}
      <div class="field wide"><span>Birthday</span><div class="birthday">
        ${select('pf-month', [['', 'Month'], ...MONTH_NAMES.map((n, i) => [two(i + 1), n])], month, `data-change="birthday" aria-label="Birth month" ${off}`)}
        ${select('pf-day', [['', 'Day'], ...numberRange(1, 31).map(n => [two(n), n])], day, `data-change="birthday" aria-label="Birth day" ${off}`)}
        ${select('pf-year', [['', 'Year'], ...numberRange(thisYear - 10, thisYear - 90).map(String)], year, `data-change="birthday" aria-label="Birth year" ${off}`)}
      </div></div>
      <div class="field wide"><span>Sex</span><div class="seg two">${['Male', 'Female'].map(s => `<button type="button" data-action="pick-sex" data-id="${s}" ${off}>${s}</button>`).join('')}</div><input type="hidden" id="pf-sex" value="${esc(u.sex)}"><small>${locked ? 'Name, birthday and sex are locked: you sent proof of identity.' : 'Used for your weight class.'}</small></div>
      ${field('Mobile number', input('pf-phone', u.phone, 'type="tel" inputmode="numeric" data-input="mobile" placeholder="09171234567" maxlength="16"'), '11 digits starting with 09.', 'wide')}`),
    formSection(3, 'Address', '', `
      ${field('Province', select('pf-province', [['', 'Choose province'], ...D.places.provinces], u.province, 'data-change="province"'))}
      <label class="field"><span>City / municipality</span><div id="pf-city-box" data-province="${esc(u.province)}">${cityControl(u.province, u.city)}</div></label>
      <label class="field"><span>Barangay (optional)</span><div id="pf-brgy-box" data-where="${esc(`${u.province || ''}|${u.city || ''}`)}">${barangayControl(u.province, u.city, u.barangay)}</div></label>
      <label class="field"><span>ZIP code</span><div id="pf-zip-box" data-where="${esc(`${u.province || ''}|${u.city || ''}`)}">${zipControl(u.province, u.city, u.zip)}</div><small>Filled in from your city.</small></label>
      ${field('Team / gym (optional)', input('pf-team', u.team, 'maxlength="100" placeholder="Leave blank if none"'))}`),
    formSection(4, 'Emergency contact', 'Someone we can call if you get hurt.', `
      ${field('Name', input('pf-em-name', u.emergencyName, 'maxlength="80" data-input="lettersOnly"'))}
      ${field('Relationship', select('pf-em-relation', [['', 'Please select'], ...RELATIONS], u.emergencyRelation))}
      ${field('Their mobile number', input('pf-em-phone', u.emergencyPhone, 'type="tel" inputmode="numeric" data-input="mobile" placeholder="09181234567" maxlength="16"'), '11 digits starting with 09.', 'wide')}`),
    formSection(5, 'Competition history', '', `
      ${field('Have you competed in powerlifting before?', select('pf-comp-any', [['', 'Please select'], ['no', 'No, this will be my first time'], ['yes', 'Yes']], pastCount === '' ? '' : Number(pastCount) ? 'yes' : 'no', `data-change="compCount" ${pastLocked ? 'disabled' : ''}`), '', 'wide')}
      <div class="wide" id="pf-comp-count-box" ${Number(pastCount) ? '' : 'hidden'}>${field('How many times?', input('pf-comp-count', Number(pastCount) ? pastCount : '', `type="text" inputmode="numeric" maxlength="3" data-input="compCount" placeholder="e.g. 2" ${pastLocked ? 'readonly' : ''}`), 'Count meets outside this website. Never competed? Choose “No” above.')}</div>
      <div id="pf-comp-rows" data-count="${pastCount}" data-locked="${pastLocked ? 1 : ''}">${compRows(pastCount, u.pastMeets || [], pastLocked)}</div>`),
    `<div class="wide declare"><p class="notice">The organizer checks your details against your documents. False information can get your entry rejected or your account removed.</p>
      <label class="check"><input type="checkbox" id="pf-declare"><span>I confirm that everything I entered is true and correct.</span></label></div>`
  ].join('');
}
T.lettersOnly = el => { const clean = el.value.replace(/[^\p{L} .'\-]/gu, ''); if (clean !== el.value) el.value = clean; };
const keepOnly = (el, clean) => { if (clean !== el.value) { el.value = clean; remember(el); } };
T.digitsOnly = el => keepOnly(el, el.value.replace(/\D/g, ''));
/* Mobile numbers stop at 11 digits; spaces or +63 in a pasted number are tidied. */
T.mobile = el => keepOnly(el, el.value.replace(/\D/g, '').replace(/^63/, '0').slice(0, 11));
C.province = el => {
  const box = $('#pf-city-box');
  if (!box) return;
  drafts.delete('pf-city');
  drafts.delete('pf-zip');
  drafts.delete('pf-barangay');
  box.dataset.province = el.value;
  box.innerHTML = cityControl(el.value, '');
  syncProfile();
};
C.profileCity = () => { drafts.delete('pf-zip'); drafts.delete('pf-barangay'); syncProfile(); };
A['pick-sex'] = el => { const hidden = $('#pf-sex'); hidden.value = el.dataset.id; drafts.set('pf-sex', hidden.value); syncProfile(); };
const birthdayValue = () => val('pf-year') && val('pf-month') && val('pf-day') ? `${val('pf-year')}-${val('pf-month')}-${val('pf-day')}` : '';
/* Keeps the day list, the age, the sex buttons, the city and barangay lists and the ZIP code in step with what is chosen. */
function syncProfile() {
  if (!$('#pf-sex')) return;
  const comps = $('#pf-comp-rows');
  if (comps) {
    $('#pf-comp-count-box').hidden = val('pf-comp-any') !== 'yes';
    if (comps.dataset.count !== compCount()) {
      comps.dataset.count = compCount();
      comps.innerHTML = compRows(compCount(), D.user.pastMeets || [], !!comps.dataset.locked);
    }
  }
  $$('[data-action="pick-sex"]').forEach(b => { const on = b.dataset.id === val('pf-sex'); b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
  const days = val('pf-month') ? new Date(Number(val('pf-year') || 2000), Number(val('pf-month')), 0).getDate() : 31;
  const day = $('#pf-day');
  [...day.options].forEach(o => { o.hidden = o.disabled = Number(o.value) > days; });
  if (Number(day.value) > days) { day.value = ''; drafts.delete('pf-day'); }
  const box = $('#pf-city-box');
  if (box.dataset.province !== val('pf-province')) { // the page was redrawn: rebuild the list for the chosen province
    box.dataset.province = val('pf-province');
    box.innerHTML = cityControl(val('pf-province'), drafts.get('pf-city') || '');
  }
  const zipBox = $('#pf-zip-box'), where = `${val('pf-province')}|${val('pf-city')}`;
  if (zipBox.dataset.where !== where) {
    zipBox.dataset.where = where;
    zipBox.innerHTML = zipControl(val('pf-province'), val('pf-city'), drafts.get('pf-zip') || '');
  }
  const brgyBox = $('#pf-brgy-box');
  if (brgyBox.dataset.where !== where) {
    brgyBox.dataset.where = where;
    brgyBox.innerHTML = barangayControl(val('pf-province'), val('pf-city'), drafts.get('pf-barangay') || '');
  } else if (val('pf-province') && val('pf-city') && !BARANGAYS[val('pf-province')]) {
    loadBarangays(val('pf-province')); // try again after a failed download
  }
}
C.birthday = syncProfile;
C.compCount = syncProfile;
/* How many times: digits only and never starting with 0, since a first-timer chooses "No". */
T.compCount = el => { keepOnly(el, el.value.replace(/\D/g, '').replace(/^0+/, '')); syncProfile(); };
hooks.push(syncProfile);
C.previewAvatar = el => {
  const file = el.files[0], box = el.closest('.photo-pick')?.querySelector('.avatar-photo');
  if (!file || !box) return;
  if (file.size > 3 * 1024 * 1024) { el.value = ''; return toast('Photo too large', 'Please use a photo under 3 MB.', 'error'); }
  const reader = new FileReader(); // data: address, which the page security rules allow
  reader.onload = () => { box.outerHTML = `<img class="avatar-photo large" src="${reader.result}" alt="Chosen photo">`; };
  reader.readAsDataURL(file);
};
const VALID_NAME = /^\p{L}[\p{L} .'\-]+$/u;
const VALID_MOBILE = /^09\d{9}$/;
/* Red border, scroll and message for a value that is filled in but not acceptable. */
function reject(id, message) {
  const el = $('#' + id);
  const target = el?.type === 'hidden' ? el.previousElementSibling : el;
  target?.classList.add('invalid');
  target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  target?.focus?.({ preventScroll: true });
  setTimeout(() => target?.classList.remove('invalid'), 3500);
  toast('Please check this', message, 'error');
  return true;
}
A['save-profile'] = async form => {
  if (missing([['pf-first', 'Type your first name.'], ['pf-last', 'Type your last name.'], ['pf-month', 'Choose your birth month.'], ['pf-day', 'Choose your birth day.'], ['pf-year', 'Choose your birth year.']])) return;
  if (!val('pf-sex')) return void reject('pf-sex', 'Choose Male or Female.');
  if (missing([['pf-phone', 'Enter your mobile number.'], ['pf-province', 'Choose your province.'], ['pf-city', 'Choose your city or municipality.'], ['pf-zip', 'Choose your area for the ZIP code.'], ['pf-em-name', 'Enter an emergency contact.'], ['pf-em-relation', 'Choose your relationship to them.'], ['pf-em-phone', 'Enter their mobile number.']])) return;
  for (const [id, label] of [['pf-first', 'first name'], ['pf-last', 'last name'], ['pf-em-name', 'emergency contact name']]) {
    if (!VALID_NAME.test(val(id))) return void reject(id, `Use a real ${label}: letters only.`);
  }
  if (!VALID_MOBILE.test(val('pf-phone'))) return void reject('pf-phone', 'It must be 11 digits starting with 09.');
  if (!VALID_MOBILE.test(val('pf-em-phone'))) return void reject('pf-em-phone', 'It must be 11 digits starting with 09.');
  if (val('pf-phone') === val('pf-em-phone')) return void reject('pf-em-phone', 'Use someone else’s number, not your own.');
  if (missing([['pf-comp-any', 'Tell us if you have competed before.']])) return;
  if (val('pf-comp-any') === 'yes' && missing([['pf-comp-count', 'Type how many times you have competed.']])) return;
  if (compCount() === '') return void reject('pf-comp-count', `Type a number from 1 to ${MAX_PAST}.`);
  const comps = Array.from({ length: Math.min(Number(compCount()), PAST_ROWS) }, (_, i) => [`pf-comp-name-${i}`, `pf-comp-date-${i}`, `pf-comp-div-${i}`]);
  for (const [name, date, division] of comps) {
    if (missing([[name, 'Enter the meet name.'], [date, 'Choose the date of that meet.'], [division, 'Choose the division.']])) return;
    if (val(date) > D.today) return void reject(date, 'That date has not happened yet.');
  }
  const fd = new FormData();
  if (!$('#pf-declare').checked) return void reject('pf-declare', 'Tick the box to confirm your information is true.');
  fd.append('declare', '1');
  fd.append('pastCount', compCount());
  comps.forEach(([name, date, division], i) => { fd.append('pastName' + i, val(name)); fd.append('pastDate' + i, val(date)); fd.append('pastDivision' + i, val(division)); });
  for (const [key, id] of [['firstName', 'pf-first'], ['lastName', 'pf-last'], ['sex', 'pf-sex'], ['phone', 'pf-phone'], ['province', 'pf-province'], ['city', 'pf-city'], ['zip', 'pf-zip'], ['barangay', 'pf-barangay'], ['team', 'pf-team'], ['emergencyName', 'pf-em-name'], ['emergencyRelation', 'pf-em-relation'], ['emergencyPhone', 'pf-em-phone']]) fd.append(key, val(id));
  fd.append('birthdate', birthdayValue());
  const file = $('#pf-photo')?.files[0];
  if (file) fd.append('photo', file);
  if ($('#pf-photo-remove')?.checked) fd.append('removePhoto', '1');
  const setup = form.dataset.setup === '1';
  const reply = await send('save_profile', fd, { form: true, done: setup ? '' : 'Profile saved' });
  if (!reply) return;
  if (setup) return enterAccount('Profile completed', 'Send your ID in My profile before you register for a meet.');
  UI.editProfile = false;
  render();
  continuePending();
};

function setupPage() {
  const u = D.user;
  return `<main class="dashboard container narrow"><p class="eyebrow">LAST STEP</p><h1>Complete your lifter profile</h1><p class="muted">Fill in your information to open your dashboard. It is also filled into your meet registrations.</p>
    <form class="card profile-form" data-submit="save-profile" data-setup="1" novalidate>${profileFields(u)}
      <div class="button-row">${btn('Log out', 'ghost', 'data-action="logout"')}<button type="submit" class="btn btn-red">Finish setup ${I('arrow')}</button></div></form></main>`;
}

function accountPage() {
  const tab = ['profile', 'settings'].includes(UI.route.id) ? UI.route.id : '';
  const view = { '': dashboardView, profile: profileView, settings: settingsAccountView }[tab];
  return `<main class="dashboard container">${view()}</main>`;
}

function dashboardView() {
  const u = lifter();
  const mine = [...D.registrations].reverse();
  const register = `<a class="btn btn-red" href="#/events">Register for a meet</a>`;
  return `<div class="dash-header"><div><p class="eyebrow">LIFTER DASHBOARD</p><h1>Welcome, ${esc(u.name.split(' ')[0])}.</h1><p>Your category comes from your competition history and official results.</p></div></div>
    ${announcementsCard()}
    ${standingCard(u.standing)}
    <section class="card info-card"><h3><i>${I('clipboard', 16)}</i>My registrations${mine.length ? register : ''}</h3>
      ${mine.map(myEntry).join('') || `<div class="dash-empty">${I('calendar', 30)}<b>No registrations yet</b><p>Your meet entries show up here after you register.</p>${register}</div>`}</section>
    ${D.myResults.length ? `<section class="card info-card"><h3><i>${I('trophy', 16)}</i>My results</h3><div class="table-scroll"><table class="table"><thead><tr><th>Meet</th><th>Class</th><th>Squat</th><th>Bench</th><th>Deadlift</th><th>Total</th><th>Place</th></tr></thead><tbody>${D.myResults.map(r => `<tr><td>${esc(evName(r.eventId))}</td><td>${esc(r.weightClass)}</td><td>${kg(r.squat)}</td><td>${kg(r.bench)}</td><td>${kg(r.deadlift)}</td><td><b>${r.total ? kg(r.total) : 'No total'}</b></td><td>${r.place || '—'}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
}

/* The verified records behind the category: best lifts, best total and best scores. Also used by the admin. */
function standingGrid(s) {
  const rows = [['Category', s.category], ['Squat record', s.squat ? `${kg(s.squat)} kg` : '—'], ['Bench press record', s.bench ? `${kg(s.bench)} kg` : '—'],
    ['Deadlift record', s.deadlift ? `${kg(s.deadlift)} kg` : '—'], ['Best total', s.total ? `${kg(s.total)} kg` : '—'], ['Best GL points', scoreText(s.gl)], ['Best DOTS score', scoreText(s.dots)]];
  return `<div class="detail-grid">${rows.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>`;
}
const standingCard = s => s ? `<section class="card info-card"><h3><i>${I('chart', 16)}</i>My official records</h3>${standingGrid(s)}</section>` : '';

/* Read-only until "Edit info" is pressed. */
function profileView() {
  const u = lifter();
  if (UI.editProfile) {
    return `<form class="card profile-form" data-submit="save-profile" novalidate><h2>Edit info</h2>${profileFields(u)}
      <div class="button-row">${btn('Cancel', 'ghost', 'data-action="profile-cancel"')}<button type="submit" class="btn btn-red">Save changes</button></div></form>`;
  }
  const group = (icon, title, rows) => `<section class="card info-card"><h3><i>${I(icon, 16)}</i>${title}</h3><div class="detail-grid">${rows.map(([k, v]) => `<div><small>${k}</small><b>${esc(v || '—')}</b></div>`).join('')}</div></section>`;
  return `<div class="profile-layout">
    <aside class="card profile-side">${avatar(u, 'large')}<p class="eyebrow">MY PROFILE</p><h2>${esc(u.name)}</h2><p class="muted">${esc(u.email)}</p>
      <div class="profile-chips">${[u.sex, u.team].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('')}</div>
      <div class="profile-actions">${btn('Edit info', 'black', 'data-action="profile-edit"')}<label class="btn btn-ghost">${u.hasPhoto ? 'Change photo' : 'Upload photo'}<input type="file" accept="image/jpeg,image/png,image/webp" data-change="quickPhoto" hidden></label></div></aside>
    <div class="profile-info">
      ${identityCard(u)}
      ${healthCard(u)}
      ${historyCard(u)}
      ${group('user', 'Personal information', [['Birthday', u.birthdate ? fmtDate(u.birthdate) : ''], ['Sex', u.sex], ['Mobile number', u.phone], ['Team / gym', u.team]])}
      ${group('pin', 'Address', [['Barangay', u.barangay], ['City / municipality', u.city], ['Province', u.province], ['ZIP code', u.zip]])}
      ${group('shield', 'Emergency contact', [['Name', u.emergencyName], ['Relationship', u.emergencyRelation], ['Mobile number', u.emergencyPhone]])}
    </div></div>`;
}
function historyCard(u) {
  const list = u.pastMeets || [];
  const body = !u.historyDone ? `<div class="option-row"><div><p>Not answered yet. Needed before you can register.</p></div>${btn('Answer now', 'red', 'data-action="profile-edit"')}</div>`
    : list.length ? `${u.pastTotal > list.length ? `<p class="muted">${u.pastTotal} competitions in all. Latest ${list.length} shown.</p>` : ''}<div class="comp-list">${list.map(m => `<div><b>${esc(m.name)}</b><small>${fmtDate(m.date)} · ${esc(m.division)}</small></div>`).join('')}</div>`
    : '<p class="muted">No competitions yet.</p>';
  return `<section class="card info-card"><h3><i>${I('trophy', 16)}</i>Competition history</h3>${body}</section>`;
}
/* Birth certificate or valid ID, checked by the organizer. Needed before registering. */
function identityCard(u) {
  const state = u.idStatus || '', files = u.idFiles || [];
  const text = { '': u.historyDone ? 'Needed before you can register for a meet.' : 'Answer your competition history first, then send proof.', review: 'The organizer is checking it.', verified: 'Checked by the organizer.', rejected: `Not accepted: ${u.idNote}` }[state];
  return `<section class="card info-card"><h3><i>${I('shield', 16)}</i>Proof of identity ${tag(...ID_STATES[state])}</h3>
    <div class="option-row"><div><p>${esc(text)}</p>${files.length ? `<p class="id-files">${idLinks(files)}</p>` : ''}</div>
    ${state === 'verified' ? '' : btn(state === 'review' ? 'Add or replace' : 'Upload proof', state === 'review' ? 'ghost' : 'red', `data-action="id-upload" ${u.historyDone ? '' : 'disabled'}`)}</div></section>`;
}
A['id-upload'] = () => openModal('identity', () => {
  const sent = D.user.idFiles || [];
  const pick = (i, hint, badge = '') => filePick({ title: ID_LABELS[i], hint, badge,
    input: `<input id="id-file-${i}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-max="5" data-change="pickFile">`,
    had: sent.some(f => f.label === ID_LABELS[i]) ? '<em>Already sent. Choose a file only to replace it.</em>' : '' });
  return `${modalHead('PROOF OF IDENTITY', 'Send your proof', 'Photo or PDF, up to 5 MB each. Only you and the organizer can see them.')}
  <form data-submit="send-identity" novalidate><div class="form-grid file-grid">
    <p class="wide file-intro">${I('shield', 16)}<span>Send your <b>birth certificate</b> or a <b>valid ID</b>. After sending, your name, birthday and sex are locked.</span></p>
    ${pick(0, 'PSA copy. Every line must be readable.')}
    <div class="wide file-or">OR</div>
    ${pick(1, 'PhilID, passport or driver’s license. Not expired.')}
    ${pick(2, 'Result sheet, certificate or meet photo. It helps the organizer check your past results.', '<span class="file-badge">Optional</span>')}
  </div>
  <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">Send proof</button></div></form>`;
});
A['send-identity'] = () => {
  const files = ID_LABELS.map((_, i) => $('#id-file-' + i).files[0]);
  if (!files.some(Boolean)) return toast('Nothing attached', 'Choose a file first.', 'error');
  if (D.user.idStatus !== 'review' && !files[0] && !files[1]) return toast('One more thing', 'Attach your birth certificate or a valid ID.', 'error');
  const big = files.find(f => f && f.size > 5 * 1024 * 1024);
  if (big) return toast('File too large', `${big.name} is over 5 MB.`, 'error');
  const fd = new FormData();
  files.forEach((f, i) => f && fd.append('id' + i, f));
  const u = D.user;
  askFirst({ title: 'Send your proof?', text: `Check first: ${u.name}, born ${fmtDate(u.birthdate)}, ${u.sex}. These are locked after sending.`, label: 'Yes, send',
    onYes: async () => { if (await send('upload_identity', fd, { form: true, done: 'Proof sent', detail: 'The organizer will check it.' })) continuePending(); } });
};

C.quickPhoto = el => {
  const file = el.files[0];
  if (!file) return;
  if (file.size > 3 * 1024 * 1024) { el.value = ''; return toast('Photo too large', 'Please use a photo under 3 MB.', 'error'); }
  const fd = new FormData();
  fd.append('photo', file);
  send('update_photo', fd, { form: true, done: 'Profile picture updated' });
};
A['profile-edit'] = () => { UI.editProfile = true; drafts.clear(); render(); window.scrollTo(0, 0); };
A['profile-cancel'] = () => { UI.editProfile = false; drafts.clear(); render(); };

function settingsAccountView() {
  const u = lifter();
  const option = (title, text, button, cls = '') => `<div class="option-row ${cls}"><div><b>${title}</b>${text ? `<p>${text}</p>` : ''}</div>${button}</div>`;
  return `<div class="profile-layout">
    <aside class="card profile-side settings-side">${avatar(u, 'large')}<p class="eyebrow">ACCOUNT SETTINGS</p><h2>${esc(u.name)}</h2><p class="muted">${esc(u.email)}</p></aside>
    <div class="profile-info">
      <section class="card info-card"><h3><i>${I('shield', 16)}</i>Security</h3>
        ${option('Email', esc(u.email), btn('Change email', 'ghost', 'data-action="request-change" data-id="email"'))}
        ${option('Password', 'We email you a link to change it.', btn('Change password', 'black', 'data-action="request-change" data-id="password"'))}</section>
      <section class="card info-card"><h3><i>${I('user', 16)}</i>Your account</h3>
        ${option('Deactivate account', 'Hides your account for a while. Sign in again any time to turn it back on. Your records and entries stay.', btn('Deactivate', 'ghost', 'data-action="close-account" data-id="deactivate"'))}
        ${option('Delete account', 'You have 30 days to change your mind: just sign in. After that your account, entries, files and results are removed for good. Upcoming entries are cancelled right away.', btn('Delete account', 'danger', 'data-action="close-account" data-id="delete"'), 'danger')}</section>
    </div></div>`;
}
A['password-toggle'] = () => { UI.showPassword = !UI.showPassword; drafts.clear(); render(); };
A['request-change'] = el => {
  const what = el.dataset.id === 'email' ? 'email' : 'password';
  confirmDialog({
    title: `Change your ${what}?`, text: `We will send a verification link to ${D.user.email}. Open it to continue.`, label: 'Send link',
    onConfirm: async () => {
      const reply = await send('request_change', { what });
      if (reply) toast('Check your email', reply.saved ? 'Email sending is not set up yet: the link was saved in data\\outbox.' : `The link was sent to ${D.user.email}.`);
    }
  });
};
const CLOSE_REASONS = ['Taking a break from competing', 'Injury or health reasons', 'Moving to another gym or federation', 'Privacy concerns', 'I have another account', 'The website is hard to use', 'Other'];
C.closeReason = el => {
  const other = el.value === 'Other';
  $('#close-other-box').hidden = !other;
  if (other) $('#close-other').focus();
};
A['close-account'] = el => {
  const del = el.dataset.id === 'delete';
  openModal('close-account', () => `${modalHead(del ? 'DELETE ACCOUNT' : 'DEACTIVATE ACCOUNT', del ? 'Delete your account?' : 'Deactivate your account?')}
    <form data-submit="confirm-close" data-kind="${el.dataset.id}" novalidate><p class="modal-text">${del ? 'It will be removed for good in 30 days. Sign in before then to keep it. Your upcoming entries are cancelled now.' : 'You will be signed out. Sign in again whenever you want it back.'}</p>
    <div class="form-grid">${field(del ? 'Why are you deleting your account?' : 'Why are you deactivating your account?', select('close-reason', [['', 'Please select'], ...CLOSE_REASONS], '', 'data-change="closeReason"'), '', 'wide')}
      <div class="wide" id="close-other-box" ${drafts.get('close-reason') === 'Other' ? '' : 'hidden'}>${field('Your reason', '<textarea id="close-other" rows="3" maxlength="200" placeholder="Type your reason"></textarea>')}</div>
      ${field('Type your password to confirm', passwordInput('close-password', 'Your password', 'current-password'), '', 'wide')}</div>
    <div class="modal-actions">${btn('Cancel', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">${del ? 'Delete in 30 days' : 'Deactivate'}</button></div></form>`);
};
A['confirm-close'] = async form => {
  const del = form.dataset.kind === 'delete';
  const password = $('#close-password').value, reason = val('close-reason'), other = val('close-other');
  if (missing([['close-reason', 'Choose a reason.']])) return;
  if (reason === 'Other' && other.length < 5) return void reject('close-other', 'Tell us your reason in a few words.');
  if (!password) return void missing([['close-password', 'Type your password to confirm.']]);
  try { await api(del ? 'delete_account' : 'deactivate_account', { password, reason, other }); await reload(); } catch (e) { return toast('Could not complete that', e.message, 'error'); }
  modal = null; drafts.clear();
  go('login');
  toast(del ? 'Deletion scheduled' : 'Account deactivated', del ? 'Sign in within 30 days to keep your account.' : 'Sign in any time to turn it back on.');
};

/* Shown after signing in to a deactivated account or one waiting to be deleted. */
function restorePage() {
  const r = UI.restore, del = r.status === 'deletion';
  return `<main class="auth-page"><div class="auth-card"><div class="brand-mark large"><span>PL</span></div><p class="eyebrow">${del ? 'DELETION PENDING' : 'ACCOUNT DEACTIVATED'}</p><h1>Welcome back, ${esc(r.name.split(' ')[0])}.</h1>
    <p class="muted">${del ? `Your account will be deleted in <b>${r.days} day${r.days === 1 ? '' : 's'}</b>.` : 'Your account is deactivated.'} Do you want to use it again?</p>
    ${btn(del ? 'Keep my account' : 'Reactivate my account', 'red', 'data-action="restore-account"')}
    <p class="auth-footer"><a href="#/login">No, go back</a></p></div></main>`;
}
A['restore-account'] = async () => {
  try { await api('restore_account', {}); await reload(); } catch (e) { return toast('Could not restore', e.message, 'error'); }
  withLoader('Signing you in…', () => {
    UI.restore = null;
    enterAccount('Account restored', 'Good to have you back.');
  });
};
A['cancel-entry'] = el => {
  const r = findReg(el.dataset.id);
  if (r.status === 'Approved') { // already approved: the organizer has to approve the cancellation
    return reasonDialog({ eyebrow: 'CANCEL ENTRY', title: evName(r.eventId), sub: 'Your entry is approved, so the organizer has to approve the cancellation. For a refund, contact the organizer.', hint: 'Why are you cancelling?', label: 'Send request',
      onSubmit: reason => send('cancel_registration', { id: r.id, reason }, { done: 'Sent for approval' }) });
  }
  confirmDialog({
    title: 'Cancel this entry?', text: `Your slot for ${evName(r.eventId)} will be released. For payments already made, contact the organizer.`, label: 'Cancel entry', cancel: 'Keep it',
    onConfirm: () => send('cancel_registration', { id: r.id }, { done: 'Entry cancelled' })
  });
};

/* ---------- Paying at the venue ---------- */
function paymentChoice(fee, r) {
  const amount = `<div class="pay-box wide"><b>Registration fee ${peso(fee)}</b></div>`;
  if (r?.paymentVerified) return `${amount}<p class="notice wide">Already paid.</p><input type="hidden" id="reg-method" value="${esc(r.paymentMethod)}">`;
  return `${amount}<p class="notice wide">${D.online.ready || D.online.practice ? '<b>Pay online or at the venue.</b> After registering, choose Pay online (e-wallet or card), or show your code to the cashier.' : '<b>Pay at the venue (cash).</b> You get a code to show the cashier at the venue.'}</p><input type="hidden" id="reg-method" value="Pay at venue">`;
}
function paymentModal(r) {
  if (!r) return '';
  return `${modalHead('PAYMENT', peso(r.fee), evName(r.eventId))}<div class="pay-modal"><p>Show this to the cashier at the venue.</p><div class="pay-code">${esc(r.payCode)}</div>${barcodeSvg(r.payCode)}<p class="muted">Your payment is confirmed once the cashier enters this code.</p></div><div class="modal-actions">${btn('Close', 'ghost', 'data-action="close-modal"')}${canPayOnline(r) ? btn('Pay online instead', 'red', `data-action="pay-online" data-id="${r.id}"`) : ''}</div>`;
}
function openPayment(id) {
  const r = findReg(id);
  if (!r) return;
  if (r.paymentVerified) return openReceipt(id);
  openModal('pay', () => paymentModal(findReg(id)));
}
const receiptRows = r => [['Receipt no.', 'PL-' + r.id.padStart(5, '0')], ['Received from', r.name], ['For', `Registration - ${evName(r.eventId)}`],
  ['Method', paidMethod(r)], ['Reference', r.paymentReference || '—'], ['Paid on', fmtTime(r.paymentVerifiedAt)], ['Amount', peso(r.fee)]];
function openReceipt(id) {
  openModal('receipt', () => {
    const r = findReg(id);
    if (!r) return '';
    return `${modalHead('RECEIPT', 'Your receipt')}
      <div class="pay-modal"><table class="receipt"><tbody>${receiptRows(r).map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>
      <div class="modal-actions">${btn('Print', 'ghost', `data-action="receipt" data-id="${r.id}"`)}${btn('Done', 'black', 'data-action="close-modal"')}</div>`;
  });
}
A['pay-entry'] = el => openPayment(el.dataset.id);
A['my-receipt'] = el => openReceipt(el.dataset.id);

/* ---------- Entry form (new and edit) ---------- */
function entryForm(e, r) {
  const editing = !!r;
  // A new entry starts from the lifter's last one, so they only change what is different now (bodyweight, equipment).
  const last = editing ? null : D.registrations.filter(x => x.userId === D.user?.id).sort((a, b) => Number(b.id) - Number(a.id))[0];
  const from = r || last;
  const lastNote = last ? `Filled in from your last entry (${esc(evName(last.eventId))}). Change anything that is different now, like your bodyweight.` : '';
  return `${modalHead(editing ? 'EDIT ENTRY' : 'MEET REGISTRATION', e.name, `${fmtDate(e.date)} · ${e.place}`)}
    <form data-submit="submit-entry" data-event="${e.id}" data-reg="${r?.id || ''}" novalidate>
    ${!editing && travelNote(e) ? `<p class="notice travel-note">${esc(travelNote(e))}</p>` : ''}
    ${restrictions(e).length ? `<p class="notice entry-rule">This meet is for ${esc([sexOnly(e).toLowerCase(), e.division, e.category].filter(Boolean).join(' '))} lifters only${e.category ? ` (${e.category}: ${levelRule(e.category)})` : ''}.</p>` : ''}
    <div class="class-preview" id="entry-preview" aria-live="polite"></div>
    <div class="form-grid">
      ${formSection(1, 'About you', lastNote, `
        <div class="from-profile wide"><div><small>From your profile</small><b>${esc(D.user?.sex || '')} · born ${fmtDate(D.user?.birthdate)}</b></div>
          <input type="hidden" id="reg-sex" value="${esc(D.user?.sex || '')}"><input type="hidden" id="reg-birth" value="${esc(D.user?.birthdate || '')}"></div>
        ${field('Bodyweight', withUnit(input('reg-weight', from?.weight || '', 'type="number" min="25" max="350" step="0.01" inputmode="decimal" data-input="entryPreview" placeholder="e.g. 74.5"'), 'kg'), last ? `Last entry: ${last.weight} kg. Weigh yourself again if it changed.` : '')}
        ${field('Equipment', select('reg-equipment', [['', 'Please select'], 'Raw', 'Equipped'], from?.equipment || ''))}
        ${editing ? '' : field('Category', input('reg-category', categoryFor(e), 'readonly'), D.user?.standing && D.user.standing.level !== 'Novice' ? `From your best verified total: ${scoreText(D.user.standing.gl)} GL points.` : D.user?.standing?.competed ? 'You have competed before, so you join your division.' : 'Novice is for first-time competitors.')}`)}
      ${formSection(2, 'Payment', '', paymentChoice(editing ? r.fee : e.fee, r))}
      ${formSection(3, 'Emergency contact', '', `
        ${field('Name', input('reg-em-name', r?.emergencyName || D.user?.emergencyName || last?.emergencyName || '', 'placeholder="Full name" maxlength="100"'))}
        ${field('Contact number', input('reg-em-phone', r?.emergencyPhone || D.user?.emergencyPhone || last?.emergencyPhone || '', 'type="tel" inputmode="numeric" data-input="mobile" placeholder="09181234567" maxlength="16"'))}`)}
    </div>
    ${editing ? '' : `<label class="waiver"><input type="checkbox" id="reg-waiver"><span><b>I agree to the athlete waiver.</b><small>${WAIVER}</small></span></label>`}
    <div class="modal-actions">${btn('Close', 'ghost', 'data-action="close-modal"')}<button type="submit" class="btn btn-red">${editing ? 'Save changes' : 'Submit registration'} ${I('arrow')}</button></div></form>`;
}
function entryPreview() {
  const form = $('form[data-submit="submit-entry"]');
  if (!form) return;
  const e = findEvent(form.dataset.event), r = form.dataset.reg && findReg(form.dataset.reg);
  const division = ageDivision(val('reg-birth'), e.date);
  const cls = division ? weightClass(val('reg-weight'), val('reg-sex'), division) : '';
  const own = categoryFor(e);
  const category = r ? r.category : division && fitProblem(e, own, division) ? '' : own;
  $('#entry-preview').innerHTML = [['Weight class', cls || '—'], ['Division', division || '—'], ['Category', category || 'Not qualified']]
    .map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('');
}
C.entryPreview = T.entryPreview = entryPreview;
T.phoneOnly = el => { el.value = el.value.replace(/[^0-9+ ()-]/g, ''); };
hooks.push(entryPreview);

function openRegister(id) {
  const e = findEvent(id);
  if (!e) return;
  if (!canRegister(e)) {
    const why = { cancelled: 'This meet was cancelled.', past: 'This meet is already over.', full: 'All slots for this meet are taken.', soon: e.regStart && `Registration opens on ${fmtDate(e.regStart)}.`, closed: 'The registration period has ended.' }[regState(e)];
    return toast(regState(e) === 'soon' ? 'Not open yet' : 'Registration closed', why, 'error');
  }
  if (isStaff()) return toast('Lifter account required', 'Admin and organizer accounts cannot register for meets.', 'error');
  if (!lifter()) {
    UI.pendingEvent = id;
    go('register');
    return toast('Create an account first', 'Register or sign in to enter this meet.');
  }
  if (!D.user.profileDone) { UI.pendingEvent = id; go('setup'); return toast('Profile first', 'Set up your profile, then you can register.'); }
  if (!D.user.historyDone) { UI.pendingEvent = id; goNow('account/profile'); return toast('One more thing', 'Answer your competition history first, then register.', 'error'); }
  if (D.registrations.some(r => r.eventId === id && isActive(r))) return toast('Already registered', 'You already have an entry for this meet.', 'error');
  if (sexOnly(e) && sexOnly(e) !== D.user.sex) return toast(`${sexOnly(e)} lifters only`, 'This meet is not open for your group.', 'error');
  if (sexLeft(e, D.user.sex) === 0) return toast('No slot left', `All ${D.user.sex.toLowerCase()} slots are taken.`, 'error');
  const unfit = fitProblem(e, categoryFor(e), ageDivision(D.user.birthdate, e.date));
  if (unfit) return toast(...unfit, 'error');
  // First entry: the health form and the proof of identity open one after the other, then this meet's entry form.
  const step = !D.user.medical ? 'health-edit' : !idLocked(D.user) ? 'id-upload' : '';
  if (step) {
    UI.pendingEvent = id;
    const left = (D.user.medical ? 0 : 1) + (idLocked(D.user) ? 0 : 1);
    if (UI.route.page !== 'account') goNow('account/profile');
    A[step]();
    return toast(left > 1 ? 'Two steps before you register' : 'One step before you register',
      `${step === 'health-edit' ? 'Fill in the health form' : 'Send your proof of identity'}. You go back to ${e.name} right after.`);
  }
  UI.pendingEvent = '';
  if (UI.route.page === 'account') goNow('events');
  openModal('entry', () => entryForm(findEvent(id)), true);
}
A['register-event'] = el => openRegister(el.dataset.id);
/* Changes the page at once (no wait for the hash event), so a dialog opened right after stays open. */
function goNow(path) {
  if (location.hash !== '#/' + path) history.pushState(null, '', '#/' + path);
  applyRoute();
}
/* After a step the lifter had to finish first (history, health form, proof), carry on with the meet they chose. */
function continuePending() {
  const id = UI.pendingEvent;
  UI.pendingEvent = '';
  if (id && lifter() && findEvent(id)) openRegister(id);
}
/* A refresh in the middle of those steps opens the step that is left (or the entry form), so the lifter carries on. */
document.addEventListener('DOMContentLoaded', () => { if (UI.pendingEvent && lifter()?.profileDone && UI.route.page === 'account') continuePending(); });
A['edit-entry'] = el => {
  const id = el.dataset.id;
  openModal('entry', () => entryForm(findEvent(findReg(id).eventId), findReg(id)), true);
};
A['submit-entry'] = async form => {
  const regId = form.dataset.reg;
  const body = {
    sex: val('reg-sex'), birthdate: val('reg-birth'), weight: Number(val('reg-weight')), equipment: val('reg-equipment'),
    paymentMethod: val('reg-method'), emergencyName: val('reg-em-name'), emergencyPhone: val('reg-em-phone')
  };
  if (missing([['reg-sex', 'Choose your sex (for the weight class).'], ['reg-birth', 'Choose your birthdate.'], ['reg-weight', 'Enter your bodyweight.'], ['reg-equipment', 'Choose Raw or Equipped.'], ['reg-method', 'Choose how you will pay.'], ['reg-em-name', 'Enter an emergency contact.'], ['reg-em-phone', 'Enter the contact number.']])) return;
  if (!VALID_MOBILE.test(val('reg-em-phone'))) return void reject('reg-em-phone', 'It must be 11 digits starting with 09.');
  if (regId) {
    return void askFirst({ title: 'Save these changes?', text: `${body.weight} kg, ${body.equipment}.`, label: 'Yes, save',
      onYes: () => send('update_registration', { ...body, id: regId }, { done: 'Entry updated' }) });
  }
  if (!$('#reg-waiver').checked) return toast('Waiver needed', 'Tick the athlete waiver to continue.', 'error');
  const meet = findEvent(form.dataset.event);
  const unfit = fitProblem(meet, categoryFor(meet), ageDivision(val('reg-birth'), meet.date));
  if (unfit) return toast(...unfit, 'error');
  const eventId = form.dataset.event;
  askFirst({ title: 'Submit your registration?', text: `${meet.name}: ${body.weight} kg, ${body.equipment}, as ${categoryFor(meet)}. Fee ${peso(meet.fee)}.`, label: 'Yes, submit',
    onYes: async () => {
      const reply = await send('create_registration', { ...body, eventId, waiver: true });
      if (!reply) { // someone may have taken the last slot: show the current numbers
        try { await reload(); render(); } catch { /* the error message is already showing */ }
        return;
      }
      const mine = findReg(String(reply.id));
      if (!mine) return;
      toast(`Registered as ${mine.category}`, `${mine.weightClass} · ${mine.equipment}. Now settle the payment.`);
      openPayment(mine.id);
    } });
};
