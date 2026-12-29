/* ---------- notifications (owner, 3 Nov 2026): one place for everything that needs someone — accounts, approvals, reviews, the
   warehouse, papers, questions — without spamming anyone ---------- */
// Worked out on the phone from what it already holds, never stored: a line goes once what it is about is dealt with, by anyone.
// "Needs you" lines are counted on the 🔔 and the app's icon; "new" lines (a decision on what you asked) count until the 🔔 is
// opened; "good to know" lines are never counted. Things of a kind come as one line ("3 deliveries not confirmed"), never one
// each. "Not now" hides a line on this phone for a week; it comes back if it is still true.
const SNOOZE_DAYS = 7, DECIDED_DAYS = 7;
const myUid = () => (signedIn() ? session.user.id : '');
const perUser = (o, v) => ({ ...(o || {}), [myUid() || '-']: v }); // what this phone keeps for the one signed in
const seenAt = () => (S.bellSeen || {})[myUid() || '-'] || '';
const reviewedAt = () => (S.reviewed || {})[myUid() || '-'] || '';
const snoozed = key => ((S.snooze || {})[key] || '') >= today();
// one line: title (short), sub (one detail), what a tap opens (act, data), go = that in a word, at = when (may be missing),
// how: need (counted) · new (a decision on what I asked, not seen yet) · info; tone: its tile's colour. text = both in one line
const notice = (key, icon, title, sub, act, data = {}, x = {}) => ({ key, icon, title, sub, text: sub ? `${title}: ${sub}` : title, act, data, how: 'need', go: 'Open', at: '', ...x, tone: x.tone ?? { new: '', info: 'quiet' }[x.how] ?? 'hot' });
const newest = (l, f = 'createdAt') => l.reduce((m, r) => (String(r[f] || '') > m ? String(r[f]) : m), '');
const fromWho = l => `From ${someNames([...new Set(l.map(r => firstName(r.by || 'someone')))])}`;
const quote = (t, n = 90) => `“${t.length > n ? `${t.slice(0, n).trim()}…` : t}”`;
const INFO = { how: 'info' };

function notices() {
  const out = [], admin = can('edit'), uid = myUid(), me = myName();
  const add = (...a) => out.push(notice(...a));
  threadNotices(add, uid);
  taskNotices(add, uid);
  if (admin) adminNotices(add);
  decidedNotices(add, uid, me);
  if (can('staff')) staffNotices(add);
  if (can('staff') && (live(S.stock).length || seesCost())) stockNotices(add, admin, uid);
  const mine = admin ? [] : [...waiting(), ...priceWaits()].filter(c => c.by === me), [m] = mine;
  if (m) add('mine', 'clock', `${plural(mine.length, 'change')} of yours waiting for an admin`, m.target ? tellAsk(m).t.replace(/^.*? wants to /, 'You asked to ') : `The price on ${m.no}`, !m.target ? 'openInvoice' : m.kind === 'W' ? 'openWorker' : 'open', { id: m.target || m.id, kind: m.kind || '' }, { ...INFO, at: newest(mine) });
  companyNotices(add);
  if (admin) { const l = toReview().map(([, r]) => r); if (l.length) add('review', 'list', `${plural(l.length, 'new entry', 'new entries')} to look at`, fromWho(l), 'review', {}, { ...INFO, go: 'Review', at: newest(l) }); }
  return out.map(n => ({ ...n, hidden: snoozed(n.key) }));
}
// questions: each one waiting for an answer from me; and what the other side marked sorted since I last looked
function threadNotices(add, uid) {
  threads().forEach(t => {
    const { q, last } = t, who = firstName(last.by || 'Someone'), n = aboutsOf(q).length, data = { id: q.id }, at = String(last.createdAt || ''), about = aboutText(q);
    if (waitsOnMe(t) && q.fix && q.to === uid && t.msgs.length === 1) add(`q:${q.id}`, 'tool', `${who} asks you to fix ${n === 1 ? 'an entry' : `${n} entries`}`, `${FIXES[q.fix][0]}. ${n - fixLeft(t)} of ${n} done`, 'thread', data, { go: 'Fix', at });
    else if (waitsOnMe(t)) add(`q:${q.id}`, 'chat', t.msgs.length === 1 ? `${who} has a question` : `${who} replied`, quote(last.text) + (t.msgs.length === 1 && about ? ` About: ${about}` : ''), 'thread', data, { go: 'Answer', at });
    else if (allFixed(t) && !t.done && q.uid === uid) add(`qf:${q.id}`, 'tick', `${firstName(toName(t))} fixed ${n === 1 ? 'the entry' : `all ${n} entries`}`, `${FIXES[q.fix][0]}. Look, then mark it as sorted`, 'thread', data, { go: 'Check', at });
    else if (t.done && last.uid !== uid && at > seenAt() && isMine(t)) add(`qd:${q.id}`, 'tick', `${who} marked it as sorted`, quote(q.text), 'thread', data, { how: 'new', at });
  });
}
function adminNotices(add) {
  const ch = waiting(), pr = priceWaits(), dbl = doubles(), look = can('delete') ? lookalikeExpenses() : [], wrong = wrongMoney();
  if (ch.length) add('approvals', 'sign', ch.length === 1 ? 'A change to approve' : `${ch.length} changes to approve`, ch.length === 1 ? tellAsk(ch[0]).t : fromWho(ch), 'approvals', {}, { go: 'Approve', at: newest(ch) });
  if (pr.length) add('prices', 'tag', pr.length === 1 ? 'A price below the list to approve' : `${pr.length} prices below the list to approve`, `${firstName(pr[0].by)}, on ${pr[0].no}${pr.length > 1 ? ` and ${pr.length - 1} more` : ''}`, 'approvals', {}, { go: 'Approve', at: newest(pr) });
  if (wrong.length) add('curcheck', 'swap', wrong.every(x => x.d.other === 'SSP') ? `${plural(wrong.length, 'payment')} look${wrong.length === 1 ? 's' : ''} entered in dollars instead of pounds` : `${plural(wrong.length, 'payment')} may be in the wrong money`, `${wrongSum(wrong)}, ${someNames([...new Set(wrong.map(x => x.e.paidTo))], 2)}`, 'wrongMoney', {}, { go: 'Check', tone: 'warn', at: newest(wrong.map(x => x.e)) });
  if (dbl.length) add('doubles', 'docs', dbl.length === 1 ? 'A payment may be entered twice' : `${dbl.length} payments may be entered twice`, `${money(dbl[0].a.amount, dbl[0].a.cur)} to ${dbl[0].a.paidTo}${dbl.length > 1 ? ` and ${dbl.length - 1} more` : ''}`, 'doubles', {}, { go: 'Check', tone: 'warn', at: newest(dbl.flatMap(x => [x.a, x.b])) });
  if (look.length) add('lookalike', 'bank', look.length === 1 ? 'A payment looks like a move to or from the bank' : `${look.length} payments look like moves to or from the bank`, `${money(look[0].amount, look[0].cur)} to ${look[0].paidTo}, ${fmtDate(look[0].at.slice(0, 10))}. It counts as spent now`, 'open', { kind: 'E', id: look[0].id }, { go: 'Check', tone: 'warn' });
}
// what I asked for, decided in the last days: new until the 🔔 was opened, then kept a while under "For information"
function decidedNotices(add, uid, me) {
  const since = plusDays(today(), -DECIDED_DAYS), seen = seenAt(), x = at => ({ how: at > seen ? 'new' : 'info', old: at <= seen, at });
  (S.changes || []).filter(c => c.by === me && c.status !== 'waiting' && String(c.decidedAt || '') >= since).forEach(c => {
    const r = targetOf(c), [act, data] = r && ['E', 'R', 'T'].includes(c.kind) ? ['open', { kind: c.kind, id: c.target }] : r && c.kind === 'W' ? ['openWorker', { id: c.target }] : ['tab', { tab: 'home' }];
    add(`ch:${c.id}`, c.status === 'approved' ? 'tick' : 'no', `${firstName(c.decidedBy || 'An admin')} ${c.status === 'approved' ? 'approved' : 'refused'} your change`, `${c.why ? `${quote(c.why)} ` : ''}You asked to ${askWish(c)}`, act, data, x(String(c.decidedAt)));
  });
  live(S.invoices).filter(i => i.uid === uid && !i.stub && ['approved', 'rejected'].includes(i.ok) && String(i.okAt || '') >= since && i.okBy !== me)
    .forEach(i => add(`ok:${i.id}`, i.ok === 'approved' ? 'tick' : 'no', `${firstName(i.okBy || 'An admin')} ${i.ok === 'approved' ? 'approved' : 'refused'} your price`, `On ${i.no}${i.why ? `. ${quote(i.why)}` : ''}`, 'openInvoice', { id: i.id }, x(String(i.okAt))));
}
// whoever runs staff: invoices past their due date (only for who may see what was paid), regular payments, papers
function staffNotices(add) {
  const over = seesPaid() ? invs().filter(x => x.type === 'invoice' && invState(x).state === 'overdue') : [], [o] = over;
  if (o) add('overdue', 'receipt', over.length === 1 ? `${o.no} is not paid yet` : `${over.length} invoices are not paid yet`, over.length === 1 ? `${(clientOf(o.client) || {}).name || 'The client'} owes ${money(invState(o).due, o.cur)}, due ${fmtDate(o.due)}` : `Past their due date: ${someNames(over.map(x => (clientOf(x.client) || {}).name || x.no), 2)}`, over.length === 1 ? 'openInvoice' : 'sales', over.length === 1 ? { id: o.id } : {});
  const due = dueList().filter(([, d]) => isDueSoon(d)), late = due.filter(([, d]) => daysTo(d.next) < 0), soon = due.filter(([, d]) => daysTo(d.next) >= 0);
  const pay = ([g]) => `${money(g.amount, g.cur)} to ${g.paidTo}`, one = l => (l.length === 1 ? ['payRegular', { id: l[0][0].id }] : ['regulars', {}]);
  if (late.length) add('reglate', 'loop', late.length > 1 ? `${late.length} regular payments are late` : `${late[0][0].name} is ${late[0][1].late > 1 ? `${late[0][1].late} payments late` : 'late'}`, late.length > 1 ? someNames(late.map(([g]) => g.name)) : `${pay(late[0])}, due ${fmtDate(late[0][1].next)}`, ...one(late), { go: 'Pay' });
  if (soon.length) add('regdue', 'cal', soon.length > 1 ? `${soon.length} regular payments due this week` : `${soon[0][0].name} is due ${daysTo(soon[0][1].next) < 2 ? ['today', 'tomorrow'][daysTo(soon[0][1].next)] : `on ${fmtDate(soon[0][1].next)}`}`, soon.length > 1 ? someNames(soon.map(([g]) => g.name)) : pay(soon[0]), ...one(soon), { ...INFO, go: 'Pay' });
  const docs = live(S.docs).filter(v => docState(v).soon), bad = docs.filter(v => daysTo(v.expires) <= 7), later = docs.filter(v => daysTo(v.expires) > 7);
  const paper = (key, l, title, x) => l.length && add(key, 'doc', l.length === 1 ? l[0].title : title, l.length === 1 ? docState(l[0]).text : someNames(l.map(v => v.title), 2), ...(l.length === 1 ? ['openDoc', { id: l[0].id }] : ['docs', {}]), x);
  paper('docs', bad, `${bad.length} papers have expired or expire this week`, {});
  paper('docsoon', later, `${later.length} papers to renew soon`, INFO);
}
// the company's own set-up, and this phone: changes another phone overtook, files not uploaded, a newer app, an older sheet script
function companyNotices(add) {
  const brand = can('settings') && S.link ? brandMissing() : [], saved = S.lastBackup ? Math.floor((Date.now() - new Date(S.lastBackup).getTime()) / 864e5) : null, lost = S.lost || [], files = typeof outbox === 'undefined' ? [] : outbox;
  if (brand.length) add('brand', 'image', `${brand.map(t => BRAND_WORD[t]).join(' and ').replace(/^./, c => c.toUpperCase())} missing`, `Vouchers, receipts and slips print without ${brand.length > 1 ? 'them' : 'it'}`, brand[0], {}, { go: 'Add' });
  if (can('backup') && !S.link && (S.expenses.length || S.credits.length) && (saved === null || saved >= BACKUP_NAG_DAYS)) add('backup', 'save', saved === null ? 'No backup saved yet' : `The last backup is ${saved} days old`, 'Everything is only on this phone', 'backup', {}, { go: 'Save' });
  if (lost.length) add('lost', 'warn', `${plural(lost.length, 'change')} of yours ${lost.length === 1 ? 'was' : 'were'} not saved`, 'Someone changed the same entry first. See it on Accounts', 'tab', { tab: 'home' }, { go: 'See', tone: 'warn', at: newest(lost, 'at') });
  if (files.length) add('uploads', 'send', `${plural(files.length, 'file')} on this ${thisDevice()} not uploaded yet`, uploadWhy(), 'tab', { tab: 'sheet' }, { go: 'See' });
  if (newerVersion) add('update', 'new', 'A new version of the app is ready', 'It takes a few seconds and nothing is lost', 'updateApp', {}, { ...INFO, go: 'Update' });
  if (can('settings') && S.link && (S.link.v || 2) < NEWEST_SCRIPT) add('script', 'gear', 'The Google Sheet script can be updated', `It runs version ${S.link.v || 2}; version ${NEWEST_SCRIPT} is ready`, 'howUpdate', {}, { how: (S.link.v || 2) < NEEDED_SCRIPT ? 'need' : 'info', go: 'Show how' });
}
// the warehouse: sold and not sent, deliveries not confirmed, short or without proof, below zero, imports that do not tally
function stockNotices(add, admin, uid) {
  const b = book(), items = live(S.stock), dns = live(S.deliveries), old = plusDays(today(), -2);
  const goods = (key, icon, l, one, many, sub, x = {}) => l.length && add(key, icon, l.length === 1 ? one(l[0]) : `${l.length} ${many}`, sub(l), ...(l.length === 1 && l[0].no && l[0].lines ? ['openDelivery', { id: l[0].id }] : ['stockOutList', {}]), x);
  const toWhom = l => (l.length === 1 ? `To ${l[0].to}, sent ${fmtDate(l[0].date)}` : someNames(l.map(d => d.to), 2));
  const toGo = live(S.invoices).filter(x => !x.stub && (admin || x.uid === uid) && sells(x) && toSend(x, S.deliveries).length);
  if (toGo.length) add('tosend', 'box', toGo.length === 1 ? `${toGo[0].no} is not sent yet` : `${toGo.length} sales are not sent yet`, toGo.length === 1 ? 'Make the delivery note' : `${someNames(toGo.map(x => x.no), 2)}: make the delivery notes`, 'stockOutList');
  goods('dnlate', 'truck', dns.filter(d => d.status === 'out' && d.date <= old && (admin || d.uid === uid)), d => `${d.no} is not confirmed yet`, 'deliveries are not confirmed yet', toWhom);
  if (!admin) return;
  const week = plusDays(today(), -7), month = plusDays(today(), -30);
  const short = dns.filter(d => dnState(d) === 'short' && d.recv.at.slice(0, 10) >= week);
  goods('dnshort', 'truck', short, d => `${d.no} arrived with less than was sent`, 'deliveries arrived short this week', toWhom, { go: 'Check', tone: 'warn', at: newest(short.map(d => d.recv), 'at') });
  goods('dnproof', 'truck', dns.filter(d => d.status === 'done' && d.recv.at.slice(0, 10) >= month && !S.files.some(f => f.for === d.id && f.proof && !f.deleted)), d => `${d.no} has no signed slip`, 'deliveries have no signed slip', toWhom);
  const some = l => someNames(l.map(m => m.name), 2), below = items.filter(m => b[m.id] && b[m.id].qty < -1e-9), tally = live(S.receipts).filter(y => !y.stub && untallied(y));
  if (below.length) add('below', 'box', `${plural(below.length, 'item')} below zero in stock`, `${some(below)}: count again, or record what came in`, 'stock', {}, { go: 'Check', tone: 'warn' });
  if (tally.length) add('tally', 'ship', `${tally.length === 1 ? 'An import has' : `${tally.length} imports have`} costs that do not match Accounts`, someNames(tally.map(y => y.ref || fmtDate(y.date)), 2), 'stockIn', {}, { go: 'Check' });
  const low = items.filter(m => m.min > 0 && (b[m.id] ? b[m.id].qty : 0) <= m.min && !(b[m.id] && b[m.id].qty < 0)), check = pricesToCheck();
  if (low.length) add('low', 'down', `${plural(low.length, 'item')} running low`, some(low), 'stock', {}, INFO);
  const ask = toAskAbout(), way = openLoads(), late = way.filter(isLate), rest = restPays();
  if (ask.length) add('wayask', 'truck', ask.length === 1 ? 'Are goods coming for a payment?' : `Are goods coming for ${ask.length} payments?`, ask.length === 1 ? `${money(ask[0].amount, ask[0].cur)} to ${ask[0].paidTo}` : `Large payments to ${someNames([...new Set(ask.map(e => e.paidTo))], 2)}`, ...(ask.length === 1 ? ['wayAsk', { id: ask[0].id }] : ['stockWay', {}]), { go: 'Answer', at: newest(ask) });
  if (late.length) add('waylate', 'truck', late.length === 1 ? `${late[0].to} is late` : `${late.length} trucks are late`, late.length === 1 ? `It was expected on ${fmtDate(late[0].eta)}` : someNames(late.map(r => r.to), 2), ...(late.length === 1 ? ['openLoad', { id: late[0].id }] : ['stockWay', {}]), { go: 'Check', tone: 'warn' });
  if (rest.length) add('wayrest', 'link', rest.length === 1 ? 'Part of a payment is not used yet' : `Part of ${rest.length} payments is not used yet`, rest.length === 1 ? `${money(rest[0].free, rest[0].e.cur)} of what ${rest[0].e.paidTo} was paid` : someNames([...new Set(rest.map(x => x.e.paidTo))], 2), 'stockWay', {}, INFO);
  if (check.length) add('pricecheck', 'tag', `${plural(check.length, 'selling price')} to check`, `New landed costs: ${some(check)}`, 'prices', {}, { ...INFO, go: 'Check' });
}
// what others entered since an admin last checked: payments, money received, invoices, stock moves, deliveries, employees
const REVIEW_KINDS = { E: 'expenses', R: 'credits', I: 'invoices', O: 'stockOut', D: 'deliveries', W: 'workers' };
function toReview() {
  const since = reviewedAt(), uid = myUid(), me = myName();
  return Object.entries(REVIEW_KINDS).flatMap(([k, key]) => live(S[key] || []).filter(r => !r.stub && String(r.createdAt || '') > since && (uid ? r.uid && r.uid !== uid : r.by && r.by !== me)).map(r => [k, r]))
    .sort((a, b) => String(b[1].createdAt).localeCompare(String(a[1].createdAt)));
}
const OPEN_ACT = { I: 'openInvoice', O: 'openOut', D: 'openDelivery', W: 'openWorker', Y: 'openReceipt', J: 'openLoad' };
const entryRow = (k, r) => (k === 'E' || k === 'R' ? itemRow(r, k, true)
  : `<button class="row" data-act="${OPEN_ACT[k]}" data-id="${esc(r.id)}"><span class="dot">${{ I: '🧾', O: '−', D: '🚚', W: '👷' }[k]}</span><span class="main"><span class="t"><span class="tt">${esc(whatIs(k, r))}</span></span><span class="s">${esc([r.by && `by ${r.by}`, fmtAbs(r.createdAt)].filter(Boolean).join(' · '))}</span></span></button>`);
function reviewSheet() {
  const list = toReview();
  openSheet(`${head('New entries to check', '', list.length ? `${list.length} since you last checked` : '')}
    ${list.length ? `<p class="hint">Open one to look at it. If something is wrong, ask about it there: whoever entered it gets your question.</p>
      <div class="card list inset">${list.slice(0, 100).map(([k, r]) => entryRow(k, r)).join('')}</div>` : `<div class="nempty"><span class="ntile">${ico('tick')}</span><b>Nothing new</b><p>What the others enter shows here until you have looked at it.</p></div>`}
    <button class="btn ghost" data-act="activity" data-days="7" style="margin-top:12px">What everyone did</button>
    ${list.length ? `<div class="foot"><button class="btn primary" data-act="reviewDone">${ico('tick')} I have checked these</button></div>` : ''}`);
  comeBack(reviewSheet);
}
function reviewDone() { update({ reviewed: perUser(S.reviewed, stampSec()) }); toast('Checked ✓'); bellSheet(); }

/* the 🔔 */
const bellCount = list => list.filter(n => !n.hidden && n.how === 'need').length;
let bellWas = -1;
function paintBell() {
  const chip = $('#bellChip');
  if (!chip) { if (mustSignIn() && bellWas !== 0) { bellWas = 0; clearShown(); if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); } return; } // signed out: nothing of it stays on the lock screen
  const list = notices(), n = bellCount(list), fresh = list.some(x => !x.hidden && x.how === 'new');
  chip.hidden = false;
  chip.innerHTML = `${ico('bell')}${n ? `<b>${n > 99 ? '99+' : n}</b>` : fresh ? '<b class="dot-new"></b>' : ''}`;
  chip.setAttribute('aria-label', n ? `Notifications: ${n} need${n === 1 ? 's' : ''} you` : fresh ? 'Notifications: something new' : 'Notifications');
  remember(needing());
  if (S.link && S.link.push && notifyState() === 'granted') pushRegister(); // at most once a week, quietly
  if (n === bellWas) return;
  bellWas = n;
  try { // the number on the app's icon; kept where the service worker finds it, to count on from (sw.js)
    if (n && navigator.setAppBadge) navigator.setAppBadge(n).catch(() => {}); else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    if ('caches' in window && !IS_PRACTICE) caches.open('bell').then(c => c.put('count', new Response(String(n)))).catch(() => {});
  } catch (e) { /* a number on the icon is a nicety */ }
}
// "5 min ago", "3 h ago", "Yesterday", "20 Oct"
const ago = at => { const m = (Date.now() - Date.parse(at)) / 6e4, d = at.slice(0, 10); return m < 1 ? 'Now' : m < 60 ? `${Math.floor(m)} min ago` : d === today() ? `${Math.floor(m / 60)} h ago` : d === plusDays(today(), -1) ? 'Yesterday' : fmtDate(d).replace(` ${today().slice(0, 4)}`, ''); };
const noticeRow = n => `<div class="nrow ${n.how}"><button class="nmain" data-act="${n.act}" ${Object.entries(n.data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}><span class="ntile ${n.tone}">${ico(n.icon)}</span><span class="ntx" data-raw><b>${esc(n.title)}</b>${n.sub ? `<span>${esc(n.sub)}</span>` : ''}<small><i>${n.go}</i>${n.at ? `<time>${esc(ago(n.at))}</time>` : ''}</small></span></button>${n.how === 'new' || n.old ? '' : `<button class="nmore" data-act="noticeMenu" data-key="${esc(n.key)}" aria-label="Not now: ${esc(n.title)}">${ico('more')}</button>`}</div>`;
// word: one plain sentence at the top (a notification led to something that is gone)
function bellSheet(word = '') {
  const all = notices(), shown = all.filter(n => !n.hidden), hidden = all.length - shown.length, talk = n => /^q[fd]?:/.test(n.key), n = bellCount(all), at = onSheet('#bellIn') ? $('#sheet').scrollTop : 0;
  const part = (title, l) => (l.length ? `<h3 class="subh">${title}</h3><div class="card list inset nlist">${l.map(noticeRow).join('')}</div>` : '');
  const link = (act, icon, title, sub = '', more = '') => `<button class="row" data-act="${act}" ${more}><span class="ntile">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${title}</span></span>${sub ? `<span class="s">${sub}</span>` : ''}</span></button>`;
  const open = threads().filter(t => isMine(t) && !t.done).length;
  openSheet(`${head('Notifications', '', n ? `${n} need${n === 1 ? 's' : ''} you` : '').replace('<button type="button" class="close"', `${signedIn() ? `<button type="button" class="nset" data-act="notifySettings" aria-label="Notification settings">${ico('gear')}</button>` : ''}$&`)}
    <div id="bellIn">${word ? `<p class="note" role="status">${esc(word)}</p>` : ''}
    ${part('Needs you', shown.filter(x => x.how === 'need' && !talk(x)))}${part('Questions', shown.filter(talk))}${part('For information', shown.filter(x => x.how !== 'need' && !talk(x)).sort((a, b) => (b.how === 'new') - (a.how === 'new') || !!a.old - !!b.old))}
    ${shown.length ? '' : `<div class="nempty"><span class="ntile">${ico('tick')}</span><b>Nothing needs you</b><p>Questions, approvals and payments to check show here.</p></div>`}
    ${canAsk() || can('edit') ? `<h3 class="subh">More</h3><div class="card list inset">${canAsk() ? link('messages', 'chat', 'Messages', open ? `${open} open` : 'None open') + link('askNew', 'pen', can('edit') ? 'Ask someone a question' : 'Ask the admins') : ''}${can('edit') ? link('activity', 'scroll', 'What everyone did', 'The last 7 days', 'data-days="7"') : ''}</div>` : ''}
    ${hidden ? `<button class="btn ghost" data-act="unsnooze" style="margin-top:14px">Show ${hidden} hidden for now</button>` : ''}</div>`);
  $('#sheet').scrollTop = at;
  update({ bellSeen: perUser(S.bellSeen, stampSec()) }); // what was new has been shown
  paintBell();
  clearShown();
  comeBack(bellSheet0);
}
const bellSheet0 = () => bellSheet(); // the way back to it says nothing twice
// notifications still standing on the phone go once the app has shown what they said (all, or those of one conversation)
function clearShown(tag) {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.getRegistration().then(r => (r && r.getNotifications ? r.getNotifications(tag ? { tag } : {}) : [])).then(l => l.forEach(n => n.close())).catch(() => {});
}
async function noticeMenu(key) {
  const n = notices().find(x => x.key === key);
  if (n && await askBox({ text: `Not now?\n\n${n.title}. It is hidden on this ${thisDevice()} for a week, then it comes back if it is still so.`, ok: 'Hide for a week', cancel: 'Keep it' })) snooze(key);
}
function snooze(key) { update({ snooze: { ...Object.fromEntries(Object.entries(S.snooze || {}).filter(([, d]) => d >= today())), [key]: plusDays(today(), SNOOZE_DAYS) } }); hidDone(); toast('Hidden for a week ✓', ['Undo', () => { const { [key]: _k, ...rest } = S.snooze; update({ snooze: rest }); hidDone(); }]); }
function unsnooze() { update({ snooze: {} }); bellSheet(); }
const hidDone = () => { if (onSheet('#bellIn')) bellSheet(); render(); };
/* turning notifications on (owner, 3 Nov 2026: "ask everyone to turn on notifications"): a phone asks only after a tap, so one
   card asks everyone signed in, once; after "Not now" it stays in the 🔔's settings. Blocked: only the phone's settings undo it. */
const notifyState = () => (typeof Notification === 'undefined' ? 'none' : Notification.permission); // none · default · granted · denied
function notifyBanner() {
  if (!signedIn() || S.apk === 1 || notifyState() !== 'default' || ((S.notifyAsk || {})[myUid()] || '') >= today()) return ''; // the first Android app file: the download banner instead
  return `<div class="banner new nask"><span class="ntile">${ico('bell')}</span><span class="ntx"><b>Turn on notifications</b><span>${can('edit') ? 'Approvals, questions and large payments' : 'Questions and answers'} reach you when the app is closed.</span></span><span class="nask-b"><button class="btn small" data-act="notifyOn">Turn on</button><button class="btn small ghost" data-act="notifyLater">Not now</button></span></div>`;
}
async function notifyOn() {
  try { await Notification.requestPermission(); } catch (e) { /* an old phone: nothing to ask */ }
  if (notifyState() === 'granted') await pushRegister(true);
  toast(notifyState() === 'granted' ? 'Notifications are on ✓' : notifyState() === 'denied' ? 'Notifications are blocked. Allow them for this app in the phone’s settings.' : 'Not turned on');
  render();
  if (onSheet('#notifySet')) notifySettings();
}
function notifyLater() { update({ notifyAsk: perUser(S.notifyAsk, '9999-12-31') }); render(); toast('You can turn them on later in the settings of the bell'); }
