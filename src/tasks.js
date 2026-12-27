/* ---------- tasks (owner, 27 Dec 2026): what has to be done, ticked off; who does it, what happened ---------- */
// A page, not a pop-up: the list to tick off, and one task beside it (a wide screen) or in its place (a phone, an iPad held
// upright), drawn by taskpage.js. A task is a record of kind N: 'work', or something to buy (its kind, and what an item of the old
// shopping list with no kind is). It has a place (project → division), the person it is given to (who, a login), the next step and
// its day. What happened is said in reports (kind H), which nobody changes afterwards. The price paid is never typed here: it is
// the payments in Accounts that name the task (need, tasklink.js). The sheet (script v30) gives a person their own tasks without
// the prices, and tells their phone.
const TASKS_SCRIPT = 30, TASK_CLOSED = ['received', 'dropped'];
const isBuy = n => n.kind !== 'work', taskOpen = n => !TASK_CLOSED.includes(n.status);
const tasks = () => live(S.needs);
const taskAdmin = () => can('settings'), seesTasks = () => taskAdmin() || tasks().length > 0;
const givenToMe = n => (n.who || '') === myUid();
const taskPlace = n => (n.project && S.projects.some(p => p.id === n.project) ? projName(n.project) : n.pn || '');
const PAPER_NAME = { quote: 'Factory quote', slip: 'Payment slip' };
const SAID = { going: ['Still working on it', 'loop'], stuck: ['Stuck, needs help', 'warn'], done: ['Finished', 'tick'], back: ['Not finished yet', 'undo'] };

// where a task stands: its last report, and its next step and day — a report's own when it came after the task's were last set
// (the sheet's taskNow_ is the same rule)
function taskNow(n) {
  const list = live(S.reports).filter(h => h.task === n.id).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const last = f => list.filter(f).pop(), fresh = k => last(h => h[k] && String(h.createdAt) >= String(n.dueAt || ''));
  return { list, last: list[list.length - 1], said: (last(h => h.said) || {}).said || '', saidBy: last(h => h.said), due: (fresh('due') || n).due || '', next: (fresh('next') || n).next || '' };
}
// the price that runs out first, while no factory is chosen
const quoteEnds = n => (n.order ? undefined : (n.quotes || []).filter(q => q.till && q.till >= today()).sort((a, b) => a.till.localeCompare(b.till))[0]);
// how pressing it is: rank (smaller = first), a few words, and whether it needs someone now
function taskState(n) {
  const now = taskNow(n), left = now.due ? daysTo(now.due) : null, q = taskAdmin() && quoteEnds(n), ends = q ? daysTo(q.till) : null;
  if (!taskOpen(n)) return { rank: 99, label: n.status === 'dropped' ? 'Not doing it' : 'Done' };
  if (now.said === 'done') return taskAdmin() ? { rank: 0, label: 'To check', hot: true } : { rank: 90, label: 'Being checked' };
  if (now.said === 'stuck') return { rank: 1, label: 'Stuck', hot: true };
  if (left !== null && left < 0) return { rank: 1, label: `${plural(-left, 'day')} late`, hot: true };
  if (ends !== null && ends <= 3) return { rank: 2, label: ends ? `Price ends ${dayMonth(q.till)}` : 'Price ends today', hot: true };
  if (left === 0) return { rank: 2, label: 'Today', hot: true };
  return left === null ? { rank: 50, label: '' } : { rank: 3 + Math.min(left, 40), label: left === 1 ? 'Tomorrow' : dayMonth(now.due) };
}
const byPressing = (a, b) => taskState(a).rank - taskState(b).rank || (taskNow(a).due || '9').localeCompare(taskNow(b).due || '9') || a.t.localeCompare(b.t);
// what I have to do: given to me (or to nobody yet) and still open, and what I gave that waits for my look or my help
const needsMe = n => taskOpen(n) && (givenToMe(n) || (!n.who && taskAdmin()) ? taskNow(n).said !== 'done' || taskAdmin() : taskAdmin() && n.uid === myUid() && ['done', 'stuck'].includes(taskNow(n).said));

/* ---------- its papers and its money (admins) ---------- */
const taskPays = id => live(S.expenses).filter(e => e.need === id).sort(byAt);
const isKept = f => !f.removed && !f.replaced && !f.cancelled;
// the bank slips: put on the task itself, or attached to its payments in Accounts
const taskPapers = (n, what) => [...filesFor(n.id).filter(f => f.paper === what), ...(what === 'slip' && !n.stub ? taskPays(n.id).flatMap(e => filesFor(e.id).filter(f => ['receipt', 'attachment', 'photo'].includes(f.type))) : [])].filter(isKept);
function taskMissing(n) {
  if (n.stub || !isBuy(n) || n.status === 'dropped') return [];
  return [((n.quotes || []).length || n.order) && !taskPapers(n, 'quote').length && 'quote', taskPays(n.id).length && !taskPapers(n, 'slip').length && 'slip'].filter(Boolean);
}
function taskMoney(n) {
  const o = n.order, total = o ? inUsd(needTotal(n), o) : null, pays = taskPays(n.id), paid = usdAbout(pays, rateNow());
  return { total, paid, left: total === null || paid === null ? null : Math.round((total - paid) * 100) / 100, pays };
}
// a purchase, step by step: each one ticks itself off by what is written on the task. What was paid is left out for whoever may not see it
function buySteps(n) {
  const got = n.status === 'received', gone = got || n.status === 'shipped', chosen = gone || !!n.order || ['ordered', 'inspected'].includes(n.status), m = n.stub ? null : taskMoney(n);
  return [{ k: 'quotes', t: 'Get the quotes', done: chosen || (n.quotes || []).length > 0 }, { k: 'choose', t: 'Choose the factory', done: chosen },
    m && { k: 'pay', t: m.pays.length && m.left > 0 ? 'Pay the rest' : 'Pay', done: m.pays.length > 0 && m.left !== null && m.left <= 0 },
    { k: 'ship', t: gone ? 'On the way' : 'Wait for it to be sent', done: gone }, { k: 'got', t: got ? 'Received' : 'Receive it', done: got }].filter(Boolean);
}
const stepNow = (n, l = buySteps(n)) => (taskOpen(n) ? l.find(s => !s.done) : undefined);

/* ---------- the page ---------- */
let taskView = { view: 'me', project: '', q: '', id: '', y: 0 };
const taskWide = () => isDesk() && !isRail(); // room for the list and a task side by side
const TASK_TABS = { me: ['To do', needsMe], all: ['Everyone', () => true] };
function goTasks() {
  const y = render.tab === 'tasks' && taskView.id ? taskView.y : 0; // back from a task: the list where it was
  closeAll(); tab = 'tasks'; taskView = { ...taskView, id: '', y: 0 };
  render(); scrollTo(0, y);
}
function goTask(id) {
  if (!needOf(id)) return false;
  const here = render.tab === 'tasks', same = here && taskView.id === id;
  if (here && !taskView.id) taskView.y = scrollY;
  closeAll(); tab = 'tasks'; taskView = { ...taskView, id };
  render();
  if (!same && !taskWide()) scrollTo(0, 0);
}
const needDetail = goTask;
function viewTasks() {
  const wide = taskWide(), list = tasksShown(), open = list.filter(taskOpen);
  if (taskView.id && !needOf(taskView.id)) taskView = { ...taskView, id: '' }; // deleted, or given to somebody else meanwhile
  const n = needOf(taskView.id) || (wide && (open[0] || list[0]));
  if (n && !wide) return `<div class="tk-page">${isDesk() ? `<button class="chip tk-back" data-act="tasks">‹ All tasks</button>` : ''}${taskPage(n)}</div>`;
  return `<div class="tk-page ${wide ? 'wide' : ''}"><div class="tk-side">${taskList(list, wide && n ? n.id : '')}</div>${wide && n ? `<div class="tk-pane" tabindex="-1" aria-label="The task">${taskPage(n)}</div>` : ''}</div>`;
}
// Drawn again after a sync or a tick: what was typed and not sent yet, the folds that were open and the task's own scroll stay.
// What is typed about a task waits for it, also when another page is opened meanwhile.
const taskDrafts = new Map();
let taskKept = {};
function keepTasks() {
  const p = $('#main .tk-page'), f = p && $('form[data-form=report]', p), pane = p && $('.tk-pane', p);
  if (!p) return;
  if (f) { const v = Object.fromEntries(new FormData(f)); if (v.text.trim() || v.next.trim() || v.due) taskDrafts.set(f.dataset.id, v); else taskDrafts.delete(f.dataset.id); }
  taskKept = { quick: ($('form[data-form=taskQuick] [name=t]', p) || {}).value || '', open: $$('details[data-k][open]', p).map(d => d.dataset.k), id: pane ? $('.tk-one', p).dataset.id : '', top: pane ? pane.scrollTop : 0 };
}
function tasksDrawn() {
  const p = $('#main .tk-page'), f = $('form[data-form=report]', p), v = f && taskDrafts.get(f.dataset.id), q = $('form[data-form=taskQuick] [name=t]', p), pane = $('.tk-pane', p);
  if (v) { ['text', 'next', 'due'].forEach(k => { f.elements[k].value = v[k]; }); const r = $$('[name=said]', f).find(x => x.value === v.said); if (r) r.checked = true; if (v.next || v.due) $('details', f).open = true; }
  if (q && taskKept.quick) q.value = taskKept.quick;
  $$('details[data-k]', p).forEach(d => { if ((taskKept.open || []).includes(d.dataset.k)) d.open = true; });
  if (pane && taskKept.id === $('.tk-one', p).dataset.id) pane.scrollTop = taskKept.top;
  taskKept = {};
  paintThumbs();
}

/* ---------- the list ---------- */
function tasksShown() {
  if (!taskAdmin()) return tasks().sort(byPressing);
  const q = taskView.q.toLowerCase(), mine = n => needsMe(n) || (!taskOpen(n) && (givenToMe(n) || !n.who));
  return tasks().filter(n => (taskView.view === 'all' || mine(n)) && (!taskView.project || n.project === taskView.project)
    && (!q || [n.t, n.div, n.whoN, n.notes, taskPlace(n), ...(n.quotes || []).map(x => (supOf(x.sup) || {}).name)].join(' ').toLowerCase().includes(q))).sort(byPressing);
}
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.8 12.6 3.5 3.5 7-7.8"/></svg>';
// the circle to tick: an admin closes the task, whoever does it says it is finished; a closed one is opened again
function taskCircle(n, big = '') {
  const done = !taskOpen(n), sent = taskNow(n).said === 'done' && !done, may = taskAdmin() || (givenToMe(n) && !done && !sent);
  return `<button type="button" class="ck ${big} ${done ? (n.status === 'dropped' ? 'off' : 'on') : sent ? 'sent' : ''}" data-act="tickTask" data-id="${esc(n.id)}" ${may ? '' : 'disabled'} aria-label="${esc(`${done ? 'Open again' : 'Tick off'}: ${n.t}`)}">${TICK}</button>`;
}
function taskWay(n) {
  const l = buySteps(n), at = stepNow(n, l);
  return `<span class="tk-way"><span class="tk-bar" aria-hidden="true">${l.map(s => `<i class="${s.done ? 'on' : s === at ? 'now' : ''}"></i>`).join('')}</span>${at ? esc(at.t) : ''}</span>`;
}
function taskRow(n, sel, place) {
  const st = taskState(n), now = taskNow(n), open = taskOpen(n), miss = taskAdmin() && open ? taskMissing(n) : [], who = givenToMe(n) ? '' : n.whoN || 'Nobody yet';
  const side = [place && (n.div || taskPlace(n)), who, miss.length && `${miss.map(m => PAPER_NAME[m]).join(' and ')} to add`.toLowerCase().replace(/^./, c => c.toUpperCase())].filter(Boolean);
  return `<li class="tk-row ${open ? '' : 'done'} ${n.id === sel ? 'sel' : ''}">${taskCircle(n)}<button type="button" class="tk-go" data-act="openNeed" data-id="${esc(n.id)}" ${n.id === sel ? 'aria-current="true"' : ''} data-raw>
    <span class="tk-t">${esc(n.t)}</span>${open && st.label ? `<i class="tag ${st.hot ? 'hot' : ''}">${esc(st.label)}</i>` : ''}
    ${open && now.next ? `<span class="tk-n">${esc(now.next)}</span>` : ''}${open && isBuy(n) ? taskWay(n) : ''}${open && side.length ? `<small>${esc(side.join(' · '))}</small>` : ''}</button></li>`;
}
const taskRows = (l, sel, place) => `<ul class="card tk-list">${l.map(n => taskRow(n, sel, place)).join('')}</ul>`;
const doneFold = (k, l, sel, t = 'done') => (l.length ? `<details class="tk-fold" data-k="${esc(k)}"><summary>${l.length} ${t}</summary>${taskRows(l, sel)}</details>` : '');
// what needs someone now comes first; the rest by project and division, each with how much of it is ticked off
function taskGroups(list, sel) {
  const hot = list.filter(n => taskOpen(n) && taskState(n).rank <= 2), key = n => JSON.stringify([taskPlace(n), n.div || '']);
  const groups = [...new Set(list.map(key))].map(k => ({ k, at: JSON.parse(k), all: list.filter(n => key(n) === k) })).sort((a, b) => !a.at.join('') - !b.at.join('') || a.at[0].localeCompare(b.at[0]) || a.at[1].localeCompare(b.at[1]));
  const left = groups.filter(g => g.all.some(taskOpen)), over = groups.filter(g => !left.includes(g)).flatMap(g => g.all);
  return `${hot.length ? `<section class="tk-sec now"><h2 class="tk-h">Now <span>${hot.length}</span></h2>${taskRows(hot, sel, true)}</section>` : ''}
    ${left.map(({ k, at: [p, d], all }) => { const rest = all.filter(n => taskOpen(n) && !hot.includes(n)), done = all.filter(n => !taskOpen(n));
      return rest.length || done.length ? `<section class="tk-sec"><h2 class="tk-h">${esc(d || p || 'Everything else')}${d && p ? ` <small>${esc(p)}</small>` : ''}<span>${done.length} of ${all.length} done</span></h2>${rest.length ? taskRows(rest, sel) : done.length < all.length ? `<p class="muted">The other ${all.length - done.length === 1 ? 'one is' : `${all.length - done.length} are`} under Now.</p>` : ''}${doneFold(k, done, sel)}</section>` : ''; }).join('')}
    ${over.length ? `<section class="tk-sec">${doneFold('over', over, sel, 'finished')}</section>` : ''}`;
}
function taskList(list, sel) {
  const admin = taskAdmin(), all = tasks(), ps = [...new Map(all.filter(n => n.project && taskPlace(n)).map(n => [n.project, taskPlace(n)]))], q = taskView.q, count = v => all.filter(n => taskOpen(n) && TASK_TABS[v][1](n)).length;
  const old = admin && S.link && (S.link.v || 2) < TASKS_SCRIPT, search = all.length > 12 || q, mine = taskView.view === 'me';
  return `${old ? `<p class="note warn">Tasks stay between the admins until the Google Sheet script is updated to version ${TASKS_SCRIPT}. <button class="link" data-act="howUpdate">Show how</button></p>` : ''}
    ${admin ? `<form class="tk-quick" data-form="taskQuick"><span class="ck" aria-hidden="true">${ico('plus')}</span><input name="t" maxlength="160" autocomplete="off" placeholder="Add a task" aria-label="Add a task" enterkeyhint="done"><button class="btn small primary">Add</button><button type="button" class="btn small ghost" data-act="newTask">With details</button></form>
    <form class="tk-filter" data-form="taskFilter"><div class="segs pair" role="radiogroup" aria-label="Whose tasks">${Object.entries(TASK_TABS).map(([k, [t]]) => `<label><input type="radio" name="view" value="${k}" ${k === taskView.view ? 'checked' : ''}><span>${t} <b>${count(k)}</b></span></label>`).join('')}</div>
      ${ps.length > 1 || taskView.project ? `<select name="project" aria-label="Project"><option value="">All projects</option>${ps.map(([id, t]) => `<option value="${esc(id)}" ${id === taskView.project ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}${search ? searchBox('q', 'Search the tasks', q) : ''}</form>` : ''}
    ${list.length ? taskGroups(list, sel) : q || taskView.project ? empty('No task matches', 'Try another word, or all projects.') : mine ? empty('Nothing to do', admin ? 'Write a task in the box above. What you give to others is under Everyone.' : 'Tasks given to you show here.') : empty('No tasks yet', 'Write the first one in the box above.')}
    ${admin ? `<nav class="tk-more" aria-label="Also for buying"><button class="link" data-act="suppliers">${ico('factory')} Suppliers</button><button class="link" data-act="budgets">${ico('chart')} Budgets</button></nav>` : ''}`;
}
function filterTasks(f) {
  taskView = { ...taskView, view: f.elements.view.value || taskView.view, project: f.elements.project ? f.elements.project.value : '', q: f.elements.q ? f.elements.q.value.trimStart() : '' };
  const typing = f.elements.q && f.elements.q === document.activeElement;
  render();
  if (typing) { const q = $('.tk-filter [name=q]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}
const newTask = rec => newNeed({ ...rec, dueAt: stampSec(), cat: guessCat(rec.t), status: 'tobuy', pri: 2, where: 'Anywhere' });
// typed and entered: mine, for me alone; the rest (who, by when, where it belongs) is added on the task itself
function quickTask(f) {
  const t = clean(f.elements.t.value);
  if (!t) return f.elements.t.focus();
  newTask({ t, kind: /^(buy|order|purchase|get quotes?)\b/i.test(t) ? 'buy' : 'work', who: myUid(), whoN: myName() || 'Me', due: '', next: '', project: taskView.project, pn: taskView.project ? projName(taskView.project) : '', div: '', notes: '', priv: true });
  f.reset();
  toast('Task added ✓'); render();
  $('.tk-quick [name=t]').focus(); // ready for the next one
}

/* ---------- a new task, or a change to one ---------- */
async function taskForm(old) {
  const typed = !old && $('.tk-quick [name=t]'), preset = typed && clean(typed.value) ? { t: clean(typed.value) } : {}; // what was begun in the box on the page
  if (!usersCache.length && can('logins') && signedIn() && S.link) { try { usersCache = (await callServer(S.link, { op: 'users' })).users || []; } catch (e) { /* offline: the people this phone has seen */ } }
  const d = old || { t: '', kind: 'buy', who: myUid(), due: plusDays(today(), 7), next: '', project: taskView.project, div: '', notes: '', priv: true, ...preset }, now = old ? taskNow(old) : d;
  const people = [{ id: myUid(), name: 'Me' }, ...peopleSeen()], kind = isBuy(d) ? 'buy' : 'work';
  if (d.who && !people.some(p => p.id === d.who)) people.push({ id: d.who, name: d.whoN || 'Someone' });
  openSheet(`${head(old ? 'Edit the task' : 'New task')}
    <form data-form="task" data-id="${esc(old?.id || '')}">
      ${textField('t', 'What has to be done?', 'e.g. Buy the RO plant', d.t)}
      <div class="fld"><span>What kind?</span><div class="chips"><label><input type="radio" name="kind" value="buy" ${kind === 'buy' ? 'checked' : ''}><span>${ico('cart')} Buy something</span></label><label><input type="radio" name="kind" value="work" ${kind === 'work' ? 'checked' : ''}><span>${ico('list')} Other work</span></label></div></div>
      <div class="two"><label class="fld"><span>Who does it?</span><select name="who">${people.map(p => `<option value="${esc(p.id)}" ${p.id === (d.who ?? myUid()) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label class="fld"><span>By when?</span><input type="date" name="due" value="${esc(now.due || '')}"></label></div>
      ${projectSelect(d.project || '', true)}
      <label class="fld"><span>Division <em>(part of the project)</em></span><input name="div" value="${esc(d.div)}" list="dl-div" maxlength="60" autocomplete="off" placeholder="e.g. Water bottling"></label>${listFrom('dl-div', live(S.needs).map(n => n.div))}
      ${textField('next', 'Next step', 'e.g. Ask two more factories for a price', now.next || '', false)}
      <label class="fld"><span>Notes <em>(whoever does it reads them)</em></span><textarea class="plain" name="notes" rows="3" maxlength="2000">${esc(d.notes)}</textarea></label>
      <label class="fld eta-f" ${kind === 'buy' && old ? '' : 'hidden'}><span>Delivery expected</span><input type="date" name="eta" value="${esc(d.eta || '')}"></label>
      <label class="fld check"><input type="checkbox" name="priv" ${d.priv ? 'checked' : ''}> Private: in the app only I and whoever does it see it, not the other admins</label>
      <p class="err"></p>
      <div class="foot"><button class="btn primary">${old ? 'Save changes' : 'Give the task'}</button></div>
    </form>`);
}
function saveTask(f) {
  const v = Object.fromEntries(new FormData(f)), old = needOf(f.dataset.id), who = v.who || '', by = myName() || S.lastBy || '';
  if (!clean(v.t)) return formErr(f, 't', 'What has to be done?');
  if (v.due && !DATE_RE.test(v.due)) return formErr(f, 'due', 'Choose the day');
  const person = who === myUid() ? myName() || 'Me' : (peopleSeen().find(p => p.id === who) || old || {}).name || (old || {}).whoN || '';
  const rec = { t: clean(v.t), kind: v.kind === 'work' ? 'work' : 'buy', who, whoN: person, due: v.due || '', next: clean(v.next), project: v.project || '', pn: v.project ? projName(v.project) : '', div: clean(v.div), notes: String(v.notes || '').trim().slice(0, 2000), priv: !!v.priv, ...(old ? { eta: DATE_RE.test(v.eta) ? v.eta : '' } : {}) };
  const now = old ? taskNow(old) : { due: '', next: '' }, moved = rec.due !== now.due || rec.next !== now.next ? { dueAt: stampSec() } : {};
  if (!old) { const n = newTask(rec); taskKept.quick = ''; toast(who === myUid() ? 'Task added ✓' : `Given to ${firstName(person)} ✓`); return goTask(n.id); }
  update({ needs: S.needs.map(n => (n.id === old.id ? { ...n, ...rec, ...moved, ...(n.status === 'idea' ? { status: 'tobuy' } : {}), editedAt: stampSec(), editedBy: by } : n)), log: rec.priv ? S.log : logWith([['Edited', old.id, `Task: ${rec.t}${rec.who !== old.who && person ? `, given to ${person}` : ''}`]], by) });
  toast('Saved ✓');
  goTask(old.id);
}

/* ---------- reminders: the 🔔, the home screen and the side bar ---------- */
const taskCount = () => tasks().filter(n => needsMe(n) && taskState(n).hot).length;
function taskNotices(add, uid) {
  const mine = tasks().filter(taskOpen).map(n => ({ n, st: taskState(n), now: taskNow(n) })), data = n => ({ id: n.id });
  const out = [];
  mine.forEach(({ n, st, now }) => {
    const at = String((now.last || n).createdAt || ''), my = givenToMe(n), gave = taskAdmin() && n.uid === uid && !my;
    if (gave && ['done', 'stuck'].includes(now.said)) out.push([`task:${n.id}`, now.said === 'done' ? 'tick' : 'warn', `${firstName(now.saidBy.by)} ${now.said === 'done' ? 'finished' : 'is stuck on'}: ${n.t}`, quote(now.saidBy.text), 'openNeed', data(n), { go: now.said === 'done' ? 'Check' : 'Help', at }]);
    else if (my && now.said === 'back' && now.last.said === 'back') out.push([`task:${n.id}`, 'undo', `Not finished yet: ${n.t}`, quote(now.last.text), 'openNeed', data(n), { go: 'Open', at }]);
    else if (my && st.hot && now.said !== 'done') out.push([`task:${n.id}`, 'clock', `${st.label}: ${n.t}`, now.next || 'Say what happened', 'openNeed', data(n), { go: 'Open', at: `${today()}T00:00:00` }]);
    else if (my && n.uid !== uid && !now.list.some(h => h.uid === uid)) out.push([`task:${n.id}`, 'list', `${firstName(n.by || 'An admin')} gave you a task`, n.t, 'openNeed', data(n), { go: 'Open', at }]);
    else if (gave && st.hot) out.push([`task:${n.id}`, 'clock', `${st.label}: ${n.t}`, `Given to ${n.whoN}`, 'openNeed', data(n), { ...INFO, go: 'Open' }]);
  });
  const need = out.filter(x => x[6].how !== 'info'), few = need.length > 4 ? need.slice(0, 3) : need;
  few.forEach(x => add(...x));
  if (need.length > few.length) add('tasks', 'list', `${need.length - few.length} more tasks need you`, someNames(need.slice(3).map(x => needOf(x[5].id).t), 2), 'tasks', {}, { go: 'See' });
  out.filter(x => x[6].how === 'info').slice(0, 3).forEach(x => add(...x));
  const miss = taskAdmin() ? tasks().filter(n => (givenToMe(n) || n.uid === uid) && taskMissing(n).length) : [];
  if (miss.length) add('taskpapers', 'clip', miss.length === 1 ? `${taskMissing(miss[0]).map(m => PAPER_NAME[m]).join(' and ')} to add` : `${miss.length} tasks miss a quote or a payment slip`, someNames(miss.map(n => n.t), 2), ...(miss.length === 1 ? ['openNeed', data(miss[0])] : ['tasks', {}]), { ...INFO, go: 'Add' });
}
