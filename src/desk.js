/* ---------- the desktop (owner, 15 Nov 2026: "very professional when open on desktop, extremely clear") ---------- */
// On a wide screen (1024px and more) the app is no longer a phone's column in the middle: a side bar lists every section, the
// page is wide, lists read as one-line rows, the overview shows what needs you and what everyone did beside the sections, and
// an entry opens as a panel on the right. A phone is drawn exactly as before: every rule here hangs on body.desk, which is
// set only while the screen is wide and the app is open (not on the welcome or sign-in screens).
// The iPad (owner, 24 Dec 2026): held sideways it is this layout with rows for a finger; held upright (720px and more, and not
// a phone lying on its side) the side bar is a slim one, an icon and a word a section, and the page keeps the width.
const DESK = matchMedia('(min-width: 1024px), (min-width: 720px) and (min-height: 560px)'), WIDE = matchMedia('(min-width: 1024px)');
const isDesk = () => DESK.matches, isRail = () => isDesk() && !WIDE.matches;
[DESK, WIDE].forEach(m => m.addEventListener('change', () => render())); // turned, or the window was made wide or narrow: drawn again for it
const RAIL_WORD = { 'Regular payments': 'Regular', 'What everyone did': 'Activity', 'ID and visiting cards': 'Cards' }; // a short word under its icon
const SIDE_ICON = {
  menu: '<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/>',
  home: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  hist: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  proj: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  staff: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5.5 5.5 0 0 1 3.5 6"/>',
  sales: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  stock: '<path d="M3 9l9-5 9 5v11H3z"/><path d="M7 20v-7h10v7M7 16h10"/>',
  docs: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  regulars: '<path d="M4 11a8 8 0 0 1 14-4.5L20 8V3M20 13a8 8 0 0 1-14 4.5L4 16v5"/>',
  ssp: '<path d="M4 7h13l-3-3M20 17H7l3 3"/>',
  tasks: '<path d="m3.5 6 1.7 1.7L8.5 4.5M3.5 13l1.7 1.7 3.3-3.2M12.5 6.5H21M12.5 13.5H21M12.5 20H21M4 20h3"/>',
  buying: '<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  approvals: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h10"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  cards: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><circle cx="8.6" cy="10.6" r="1.9"/><path d="M5.6 15.8a3 3 0 0 1 6 0M14.5 10h3.5M14.5 14h3.5"/>',
  sheet: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
};
// [label, action, tab (for a tab) or '', icon, badge]; a string is a heading
function sideItems() {
  const staff = can('staff'), waits = can('edit') ? waiting().length + priceWaits().length : 0;
  return [
    staff && ['Overview', 'tab', 'menu', 'menu'],
    seesTasks() && ['Tasks', 'tasks', 'tasks', 'tasks', taskCount()],
    'Accounts',
    ['Accounts', 'tab', 'home', 'home'], ['History', 'tab', 'hist', 'hist'], can('projects') && ['Projects', 'tab', 'proj', 'proj'],
    staff && 'Company',
    staff && ['Employees', 'tab', 'staff', 'staff'], staff && ['Invoices', 'sales', '', 'sales'], staff && ['Warehouse', 'stock', 'stock', 'stock'],
    staff && ['Documents', 'docs', '', 'docs'], staff && ['Regular payments', 'regulars', '', 'regulars'],
    !staff && mayCards() && 'Company', mayCards() && ['ID and visiting cards', 'cards', '', 'cards'],
    can('money') && ['SSP', 'ssp', '', 'ssp'],
    can('edit') && 'Checking',
    can('edit') && ['Approvals', 'approvals', '', 'approvals', waits], can('edit') && ['What everyone did', 'activity', '', 'activity'],
    'App',
    ['Settings', 'tab', 'sheet', 'sheet'],
  ].filter(Boolean);
}
function paintSide() {
  const el = $('#side');
  if (!el) return;
  el.hidden = !isDesk();
  if (!isDesk()) return;
  const rail = isRail(), at = $('nav', el)?.scrollTop || 0; // drawn again: the list stays where it was scrolled to
  el.innerHTML = `<img class="side-logo" alt="${esc(S.company)}" ${rail ? 'src="icon-192.png" width="192" height="192"' : 'src="logo-wide.png" width="441" height="180"'}>
    <button class="side-find" data-act="find">${ico('search')}<span>Search</span><kbd>${/Mac/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</kbd></button>
    <nav aria-label="Sections">${sideItems().map(it => (typeof it === 'string' ? `<div class="side-g">${it}</div>`
    : `<button class="side-i ${it[2] && it[2] === tab ? 'on' : ''}" data-act="${it[1]}" ${it[1] === 'tab' ? `data-tab="${it[2]}"` : ''} ${it[2] && it[2] === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${SIDE_ICON[it[3]]}</svg><span>${rail && RAIL_WORD[it[0]] || it[0]}</span>${it[4] ? `<b>${it[4]}</b>` : ''}</button>`)).join('')}</nav>
    ${signedIn() ? `<button class="side-me" data-act="account" aria-label="My account: ${esc(session.user.name)}"><span class="ava">${esc(initials(session.user.name))}</span><span><b>${esc(session.user.name)}</b><small>${esc({ admin: 'Admin', manager: 'Office manager', store: 'Store keeper' }[session.user.role] || '')}</small></span></button>` : ''}
    <div class="side-foot">Version ${APP_VERSION.slice(0, 7)}</div>`;
  $('nav', el).scrollTop = at;
  if (paintSide.tab !== tab) $('.side-i.on', el)?.scrollIntoView({ block: 'nearest' }); // a section opened from elsewhere is seen in the list
  paintSide.tab = tab;
}
// beside the sections on the overview: what needs you, and (admins) what everyone did
function deskPanels() {
  if (!isDesk()) return '';
  const list = notices().filter(n => !n.hidden && n.how !== 'info');
  return `<aside class="desk-panels">
    <section class="card pad"><div class="sec-head"><h2 class="sec">Needs you${list.length ? ` · ${list.length}` : ''}</h2><button class="btn small ghost" data-act="bell">All notifications →</button></div>
      ${list.length ? `<div class="nlist">${list.slice(0, 8).map(noticeRow).join('')}</div>` : '<p class="muted">All clear. ✓</p>'}</section>
    ${can('edit') ? `<section class="card pad"><div class="sec-head"><h2 class="sec">What everyone did</h2><button class="btn small ghost" data-act="activity" data-days="7">The last 7 days →</button></div>${activityHtml(2, 10)}</section>` : ''}
  </aside>`;
}
