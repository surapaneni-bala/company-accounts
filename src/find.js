/* ---------- find anything (owner, 23 Dec 2026: "easier to use"): one box for every record and every screen; ⌘K on a computer ---------- */
const FIND_EACH = 6;
const PAGES = () => [['Add expense', 'addExpense', 'minus', 'pay payment'], ['Daily wages', 'wages', 'worker', 'day work labour'], can('money') && ['Money received', 'addCredit', 'plus', 'income'], can('money') && ['Move money', 'addMove', 'swap', 'cash bank transfer'], can('money') && ['Change USD to SSP', 'addExchange', 'loop', 'exchange rate dollars pounds'],
  ['Add many payments', 'addBulk', 'list', 'bulk'], ['Notifications', 'bell', 'bell', ''], ['Notification settings', 'notifySettings', 'gear', 'sound lock screen'], signedIn() && ['Change my password', 'changePw', 'key', 'password'], signedIn() && ['Linked devices', 'devices', 'computer', 'qr scan computer sign in'], signedIn() && ['My account', 'account', 'person', 'password code face id'],
  can('staff') && ['Employees', 'tab', 'people', 'staff salary', { tab: 'staff' }], can('staff') && ['Invoices and quotations', 'sales', 'receipt', 'sales'], can('staff') && ['Warehouse', 'stock', 'box', 'stock items'], can('staff') && ['Documents', 'docs', 'doc', 'licence'], can('staff') && ['Regular payments', 'regulars', 'loop', 'rent'],
  ['History', 'tab', 'clock', 'all payments', { tab: 'hist' }], can('projects') && ['Projects', 'tab', 'tower', '', { tab: 'proj' }], ['Company bank details', 'banks', 'bank', 'account number'], mayCards() && ['ID and visiting cards', 'cards', 'id', 'business card staff badge print'], seesTasks() && ['Tasks', 'tasks', 'list', 'to do reminder buying'], can('settings') && ['New task', 'newTask', 'plus', 'give assign'], can('settings') && ['Suppliers', 'suppliers', 'factory', 'factories contacts'], can('edit') && ['Approvals', 'approvals', 'tick', 'changes'], can('edit') && ['What everyone did', 'activity', 'clock', 'log', { days: 7 }],
  can('money') && ['SSP', 'ssp', 'swap', 'dollars changed pounds'], can('logins') && signedIn() && ['Logins', 'users', 'people', 'who may sign in username'], can('phones') && S.link && ['Add a phone', 'invite', 'phone', 'invite link'], (can('staff') || can('settings')) && ['Check a paper', 'checkPaperSheet', 'search', 'genuine voucher receipt code'],
  !isInstalled() && [`Install on this ${thisDevice()}`, 'installApp', 'get', 'desktop app home screen dock'], ['Text size', 'textSize', 'text', 'font bigger larger letters'], ['Appearance', 'look', 'moon', 'dark mode light night colours theme'], ['Check for an update', 'updateApp', 'loop', 'new version'], ['Settings', 'tab', 'gear', 'google sheet backup sync', { tab: 'sheet' }]].filter(p => p && ACTIONS[p[1]]);
function findAll(q) {
  const page = ([t, act, ic, , data]) => ({ t, s: '', ic, act: 'goPage', data: { ...data, page: act } });
  const words = clean(q).toLowerCase().replace(/(\d),(?=\d)/g, '$1').split(' ').filter(Boolean);
  if (!words.length) return [['Go to', PAGES().slice(0, 8).map(page)]];
  const hit = (...parts) => { const t = parts.join(' ').toLowerCase(); return words.every(w => t.includes(w)); }, newest = (a, b) => byAt(b, a);
  const some = (list, text, row) => list.filter(r => !r.stub && hit(...text(r))).slice(0, FIND_EACH).map(row);
  const of = (key, sort) => { const l = (key === 'expenses' ? accountsE() : live(S[key] || [])); return sort ? l.sort(sort) : l; };
  const amt = r => `${r.amount} ${r.cur}`, day = at => fmtDate(String(at).slice(0, 10));
  return [
    ['Go to', PAGES().filter(p => hit(p[0], p[3])).slice(0, FIND_EACH).map(page)],
    can('staff') && ['Employees', some(of('workers'), w => [w.name, w.job, w.phone], w => ({ t: w.name, s: w.job || '', ic: 'person', act: 'openWorker', data: { id: w.id } }))],
    ['Payments', some(of('expenses', newest), e => [e.paidTo, e.reason, e.location, e.project && projName(e.project), e.by, amt(e), day(e.at)], e => ({ t: e.paidTo, s: `${day(e.at)} · ${e.reason}`, a: money(e.amount, e.cur), ic: 'minus', act: 'open', data: { kind: 'E', id: e.id } }))],
    can('money') && ['Money received', some(of('credits', newest), r => [r.note, r.project && projName(r.project), amt(r), day(r.at)], r => ({ t: r.note || (r.project ? projName(r.project) : 'Money received'), s: day(r.at), a: money(r.amount, r.cur), ic: 'plus', act: 'open', data: { kind: 'R', id: r.id } }))],
    can('staff') && ['Invoices', some(of('invoices'), x => [x.no, (clientOf(x.client) || {}).name, x.title], x => ({ t: x.no, s: (clientOf(x.client) || {}).name || '', ic: 'receipt', act: 'openInvoice', data: { id: x.id } }))],
    can('projects') && ['Projects', some(of('projects'), p => [p.name], p => ({ t: p.name, s: '', ic: 'tower', act: 'openProject', data: { id: p.id } }))],
    can('staff') && ['Warehouse', some(of('stock'), m => [m.name, m.cat], m => ({ t: m.name, s: m.cat || '', ic: 'box', act: 'openItem', data: { id: m.id } }))],
    can('staff') && ['On the way', some(loads(), r => [r.to, ...r.goods.flatMap(g => [sellerOf(g), g.what, g.ref, ...g.lines.map(lineName)])], r => ({ t: r.to, s: etaText(r), ic: 'truck', act: 'openLoad', data: { id: r.id } }))],
    can('staff') && ['Clients', some(of('clients'), c => [c.name, c.phone, c.email], c => ({ t: c.name, s: c.phone || '', ic: 'people', act: 'openClient', data: { id: c.id } }))],
    can('staff') && ['Documents', some(of('docs').filter(v => docKinds().includes(v.kind)), v => [v.title, v.docNo, v.owner], v => ({ t: v.title, s: v.expires ? `Expires ${fmtDate(v.expires)}` : '', ic: 'doc', act: 'openDoc', data: { id: v.id } }))],
    ['Tasks', some(of('needs'), n => [n.t, n.div, n.whoN, taskPlace(n), n.notes], n => ({ t: n.t, s: [taskPlace(n), n.div, taskState(n).label].filter(Boolean).join(' · '), ic: 'list', act: 'openNeed', data: { id: n.id } }))],
    can('settings') && ['Suppliers', some(of('suppliers'), s => [s.name, s.city, s.phone], s => ({ t: s.name, s: s.city || '', ic: 'shop', act: 'openSupplier', data: { id: s.id } }))],
  ].filter(g => g && g[1].length);
}
const brief = t => (t.length > 72 ? `${t.slice(0, 70).trimEnd()}…` : t);
const findRow = r => `<button class="hit" data-act="${r.act}" ${Object.entries(r.data || {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}><span class="ntile">${ico(r.ic)}</span><span class="hit-w"><b>${esc(r.t)}</b>${r.s ? `<small>${esc(brief(r.s))}</small>` : ''}</span>${r.a ? `<span class="hit-a">${esc(r.a)}</span>` : ''}</button>`;
const findHtml = q => { const g = findAll(q); return g.length ? g.map(([t, l]) => `<h3 class="subh">${t}</h3><div class="hits">${l.map(findRow).join('')}</div>`).join('') : `<p class="muted center" style="padding:28px 0">Nothing found for “${esc(q)}”. Try a name, an amount or a date like “3 Nov”.</p>`; };
async function findSheet() {
  if (!await mayLeave()) return; // a half-filled form is never replaced without asking
  openSheet(`<div class="find-top"><label class="find-in">${ico('search')}<input id="findQ" type="search" placeholder="Name or amount" aria-label="Search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" autofocus></label><button type="button" class="close" data-act="close" aria-label="Close">×</button></div><div id="findRes">${findHtml('')}</div>`);
}
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && S && !mustSignIn() && !pin && !$('.askbox') && !$('#pw').open) { e.preventDefault(); return findSheet(); }
  const inFind = $('#findRes') && $('#sheet').open;
  if (!inFind || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
  const all = $$('.hit', $('#findRes')), at = all.indexOf(document.activeElement);
  if (e.key === 'Enter') { if (at < 0 && all[0] && e.target.id === 'findQ') { e.preventDefault(); all[0].click(); } return; }
  e.preventDefault(); (e.key === 'ArrowDown' ? all[at + 1] || all[0] : at <= 0 ? $('#findQ') : all[at - 1])?.focus();
});
