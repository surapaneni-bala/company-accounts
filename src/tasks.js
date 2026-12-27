/* ---------- tasks (owner, 27 Dec 2026): what has to be done, who does it, what happened — with its quote and its bank slip ---------- */
// A task is an item of the buying list (kind N) that was given a kind: 'buy' (a plant, a machine) or 'work' (anything else). It has a
// place (project → division), the person it is given to (who, a login), the next step and its day. What happened is said in reports
// (kind H, src/sync.js), which nobody changes afterwards: the diary is the quotes, the order, the payments and the reports in one line
// of time. The price paid is never typed here: it is the payments in Accounts that name the task (need). The sheet (script v30)
// gives a person their own tasks without the prices, and tells their phone. Things with no kind stay on the shopping list (buying.js).
const TASKS_SCRIPT = 30, TASK_CLOSED = ['received', 'dropped'];
const isTask = n => !!(n && n.kind), taskOpen = n => !TASK_CLOSED.includes(n.status);
const tasks = () => live(S.needs).filter(isTask);
const taskAdmin = () => can('settings');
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
// what I have to do: given to me and still open, and what I gave that waits for my look or my help
const needsMe = n => taskOpen(n) && (givenToMe(n) ? taskNow(n).said !== 'done' || taskAdmin() : taskAdmin() && n.uid === myUid() && ['done', 'stuck'].includes(taskNow(n).said));

/* ---------- its papers and its money (admins) ---------- */
const taskPays = id => live(S.expenses).filter(e => e.need === id).sort(byAt);
const isKept = f => !f.removed && !f.replaced && !f.cancelled;
// the bank slips: put on the task itself, or attached to its payments in Accounts
const taskPapers = (n, what) => [...filesFor(n.id).filter(f => f.paper === what), ...(what === 'slip' && !n.stub ? taskPays(n.id).flatMap(e => filesFor(e.id).filter(f => ['receipt', 'attachment', 'photo'].includes(f.type))) : [])].filter(isKept);
function taskMissing(n) {
  if (n.stub || n.kind !== 'buy' || n.status === 'dropped') return [];
  return [((n.quotes || []).length || n.order) && !taskPapers(n, 'quote').length && 'quote', taskPays(n.id).length && !taskPapers(n, 'slip').length && 'slip'].filter(Boolean);
}
function taskMoney(n) {
  const o = n.order, total = o ? inUsd(needTotal(n), o) : null, pays = taskPays(n.id), paid = usdAbout(pays, rateNow());
  return { total, paid, left: total === null || paid === null ? null : Math.round((total - paid) * 100) / 100, pays };
}

/* ---------- the list ---------- */
let taskView = { view: 'me', project: '', q: '' };
const TASK_TABS = { me: ['To do', needsMe], all: ['Everyone', taskOpen], done: ['Done', n => !taskOpen(n)] };
function taskRow(n, grouped) {
  const st = taskState(n), now = taskNow(n), miss = taskAdmin() && taskOpen(n) ? taskMissing(n) : [], who = givenToMe(n) ? '' : n.whoN;
  const line = now.next && taskOpen(n) ? now.next : now.last ? now.last.text : n.notes || '';
  return `<button class="row tk ${st.hot ? 'hot' : ''}" data-act="openNeed" data-id="${esc(n.id)}"><span class="ntile ${st.hot ? 'hot' : taskOpen(n) ? '' : 'in'}">${ico(!taskOpen(n) ? 'tick' : n.kind === 'buy' ? 'cart' : 'list')}</span>
    <span class="main" data-raw><span class="t"><span class="tt">${esc(n.t)}</span></span>${line ? `<span class="s">${esc(line)}</span>` : ''}
    <small>${st.label ? `<i class="tag ${st.hot ? 'warn' : ''}">${esc(st.label)}</i>` : ''}${miss.length ? `<i class="tag warn">${miss.map(m => PAPER_NAME[m]).join(' and ')} to add</i>` : ''}<span>${esc((grouped ? [who || 'Me'] : [taskPlace(n), n.div, who]).filter(Boolean).join(' · '))}</span></small></span></button>`;
}
const taskCards = (l, grouped = false) => `<div class="card list">${l.map(n => taskRow(n, grouped)).join('')}</div>`;
const taskBlock = (t, l) => (l.length ? `<section class="tk-sec"><h3 class="subh">${esc(t)} <span class="count">${l.length}</span></h3>${taskCards(l)}</section>` : '');
// what I have to do, by when; everyone's, by project and division
function taskSections(list) {
  if (taskView.view === 'me') {
    const r = n => taskState(n).rank;
    return [['Now', n => r(n) <= 2], ['This week', n => r(n) > 2 && r(n) <= 10], ['Later', n => r(n) > 10 && r(n) < 50], ['No day set', n => r(n) >= 50]].map(([t, f]) => taskBlock(t, list.filter(f))).join('');
  }
  const places = [...new Set(list.map(taskPlace))].sort((a, b) => !a - !b || a.localeCompare(b));
  return places.map(p => { const l = list.filter(n => taskPlace(n) === p), divs = [...new Set(l.map(n => n.div || ''))].sort((a, b) => a.localeCompare(b));
    return `<section class="tk-sec"><h2 class="sec">${esc(p || 'No project')}</h2>${divs.map(d => `${d ? `<h3 class="subh">${esc(d)}</h3>` : ''}${taskCards(l.filter(n => (n.div || '') === d), true)}`).join('')}</section>`; }).join('');
}
function tasksSheet() {
  const admin = taskAdmin(), all = tasks(), tabs = admin ? ['me', 'all', 'done'] : ['me', 'done'], ps = [...new Map(all.filter(n => taskPlace(n)).map(n => [n.project, taskPlace(n)]))];
  if (!tabs.includes(taskView.view)) taskView = { ...taskView, view: 'me' };
  const at = n => !taskView.project || n.project === taskView.project, inTab = v => all.filter(n => TASK_TABS[v][1](n) && at(n)), q = taskView.q.toLowerCase();
  const list = inTab(taskView.view).filter(n => !q || [n.t, n.div, n.whoN, n.notes, taskPlace(n), ...(n.quotes || []).map(x => (supOf(x.sup) || {}).name)].join(' ').toLowerCase().includes(q)).sort(byPressing);
  const old = admin && S.link && (S.link.v || 2) < TASKS_SCRIPT;
  openSheet(`${head('Tasks')}
    ${admin ? buyNav('tasks') : ''}
    ${old ? `<p class="note warn">Tasks stay between the admins until the Google Sheet script is updated to version ${TASKS_SCRIPT}. <button class="link" data-act="howUpdate">Show how</button></p>` : ''}
    ${admin ? `<button class="btn primary" data-act="newTask">${ico('plus')} New task</button>` : ''}
    <form class="buy-filter tk-filter" data-form="taskFilter">
      <div class="segs" style="grid-template-columns:repeat(${tabs.length},minmax(0,1fr))" role="radiogroup" aria-label="Which tasks">${tabs.map(k => `<label><input type="radio" name="view" value="${k}" ${k === taskView.view ? 'checked' : ''}><span>${TASK_TABS[k][0]} <b>${inTab(k).length}</b></span></label>`).join('')}</div>
      ${ps.length > 1 || all.length > 12 || q ? `<div class="filter-row">${ps.length > 1 ? `<select name="project" aria-label="Project"><option value="">All projects</option>${ps.map(([id, t]) => `<option value="${esc(id)}" ${id === taskView.project ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}${all.length > 12 || q ? `<input name="q" type="search" placeholder="Search" value="${esc(taskView.q)}" autocomplete="off" aria-label="Search">` : ''}</div>` : ''}
    </form>
    ${list.length ? taskSections(list) : empty(taskView.view === 'done' ? 'Nothing finished yet' : taskView.view === 'me' ? 'Nothing for you to do' : 'No open tasks', taskView.view === 'me' && admin ? 'Tasks given to you, and those waiting for your look, show here.' : 'They show here as soon as there are any.')}`);
  comeBack(tasksSheet);
}
function filterTasks(f) {
  taskView = { view: f.elements.view.value || taskView.view, project: f.elements.project ? f.elements.project.value : '', q: f.elements.q ? f.elements.q.value.trim() : '' };
  const typing = f.elements.q && f.elements.q === document.activeElement;
  tasksSheet();
  if (typing) { const q = $('#sheet [name=q]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}

/* ---------- one task ---------- */
const TASK_STAGES = { buy: ['Getting quotes', 'Factory chosen', 'Paid', 'On the way', 'Received'], work: ['To do', 'Doing', 'To check', 'Done'] };
function taskStage(n) {
  if (n.status === 'received') return TASK_STAGES[n.kind].length - 1;
  if (n.kind === 'work') { const s = taskNow(n).said; return s === 'done' ? 2 : s ? 1 : 0; }
  return n.status === 'shipped' ? 3 : n.order || ['ordered', 'inspected'].includes(n.status) ? (!n.stub && taskPays(n.id).length ? 2 : 1) : 0;
}
const taskSteps = n => { const at = taskStage(n), l = TASK_STAGES[n.kind].map(t => (t === 'Paid' && at === 2 && taskMoney(n).left > 0 ? 'Part paid' : t)); return `<ol class="stepper" style="grid-template-columns:repeat(${l.length},minmax(0,1fr))" aria-label="Where it stands">${l.map((t, i) => `<li class="${i <= at ? 'on' : ''}${i === at ? ' now' : ''}"${i === at ? ' aria-current="step"' : ''}><span aria-hidden="true"></span>${t}</li>`).join('')}</ol>`; };
// the two papers every purchase must have, first and large: a tap opens it, or adds it
function paperSlot(n, what) {
  const l = taskPapers(n, what), f = l[l.length - 1], need = taskMissing(n).includes(what);
  return `<div class="paper ${f ? 'has' : need ? 'need' : ''}">${f ? `<button type="button" class="paper-open" data-act="showFile" data-id="${esc(f.id)}"><span class="ntile in">${ico(what === 'quote' ? 'doc' : 'bank')}</span><b>${PAPER_NAME[what]}</b><small>${f.pending ? 'Not uploaded yet' : `Open · ${esc(dayMonth(String(f.createdAt).slice(0, 10)))}${l.length > 1 ? ` · ${l.length} papers` : ''}`}</small></button>${attachButton(n.id, 'Add another', 'attachment', undefined, what).replace('btn ghost', 'link')}`
    : attachButton(n.id, `<span class="ntile ${need ? 'hot' : ''}">${ico(need ? 'warn' : 'clip')}</span><b>${PAPER_NAME[what]}</b><small>${need ? 'Still to add' : 'Photo or PDF'}</small>`, 'attachment', undefined, what).replace('btn ghost', 'paper-open')}</div>`;
}
// everything that happened, newest first
function taskDiary(n) {
  const day = d => `${d}T00:00:00`, out = [{ at: n.createdAt, by: n.by, icon: 'plus', t: n.whoN ? `Task made, given to ${n.whoN}` : 'Task made' }];
  taskNow(n).list.forEach(h => out.push({ at: h.createdAt, by: h.by, icon: h.said ? SAID[h.said][1] : 'chat', t: h.said ? SAID[h.said][0] : '', x: h.text, next: [h.next && `Next: ${h.next}`, h.due && `by ${dayMonth(h.due)}`].filter(Boolean).join(', '), chat: h.src === 'chat', hot: h.said === 'stuck' }));
  filesFor(n.id).filter(isKept).forEach(f => out.push({ at: f.createdAt, by: f.by, icon: 'clip', t: `${PAPER_NAME[f.paper] || 'Photo or paper'} added`, file: f.id }));
  if (!n.stub) {
    (n.quotes || []).forEach(q => out.push({ at: day(q.at || n.createdAt.slice(0, 10)), icon: 'tag', t: `Quote: ${cost(q.price, q.cur)} from ${(supOf(q.sup) || {}).name || 'a supplier'}` }));
    if (n.order) out.push({ at: day(n.order.date), icon: 'factory', t: `Decided: ${(supOf(n.order.sup) || {}).name || 'a supplier'}, ${cost(needTotal(n), n.order.cur)}` });
    taskPays(n.id).forEach(e => out.push({ at: `${e.at}:00`, by: e.by, icon: 'cash', t: `Paid ${money(e.amount, e.cur)} to ${e.paidTo}`, pay: e.id }));
  }
  [['inspected', 'search', 'Checked at the factory'], ['shipped', 'ship', 'On the way'], ['received', 'tick', n.kind === 'buy' ? 'Received' : 'Closed as finished'], ['dropped', 'no', 'Not doing it']].forEach(([s, icon, t]) => { if ((n.steps || {})[s]) out.push({ at: `${n.steps[s]}T23:59:00`, icon, t }); });
  const when = at => (/T(00:00|23:59):00$/.test(at) ? fmtDate(at.slice(0, 10)) : fmtAbs(at.slice(0, 16)));
  return out.filter(x => x.at).sort((a, b) => b.at.localeCompare(a.at)).map(x => `<li class="${x.hot ? 'hot' : ''}"><span class="ntile ${x.hot ? 'hot' : ''}">${ico(x.icon)}</span><div>${x.t ? `<b>${esc(x.t)}</b>` : ''}${x.x ? `<p class="pre">${esc(x.x)}</p>` : ''}${x.next ? `<p class="dy-next">${esc(x.next)}</p>` : ''}
    <small>${esc([when(x.at), x.by].filter(Boolean).join(' · '))}${x.chat ? ' · from a chat with Claude' : ''}${x.file ? ` · <button class="link" data-act="showFile" data-id="${esc(x.file)}">Open</button>` : ''}${x.pay ? ` · <button class="link" data-act="open" data-kind="E" data-id="${esc(x.pay)}">Open</button>` : ''}</small></div></li>`).join('');
}
// "What happened?": the person it is given to says how it went; an admin may write on any task
function reportForm(n) {
  const mine = givenToMe(n), now = taskNow(n);
  const pick = (v, t, on) => `<label><input type="radio" name="said" value="${v}" ${on ? 'checked' : ''}><span>${t}</span></label>`;
  return `<section class="dcard tk-say"><h3>${mine ? 'What happened?' : 'Write in the diary'}</h3>
    <form data-form="report" data-id="${esc(n.id)}">
      <textarea class="plain" name="text" rows="2" maxlength="2000" aria-label="What happened" placeholder="${n.kind === 'buy' ? 'e.g. They answered: new price on Monday.' : 'e.g. Papers handed in, they call us on Friday.'}"></textarea>
      <div class="chips">${mine ? pick('done', 'Finished') + pick('going', 'Not yet, working on it', true) + pick('stuck', 'Stuck') : pick('', 'Just a note', true) + pick('done', 'It is finished') + pick('stuck', 'Stuck')}</div>
      <details class="more tk-more"><summary>${now.next || now.due ? 'Change the next step or its day' : 'Set the next step and its day'}</summary>
        ${textField('next', 'Next step', 'e.g. Check the new quote', '', false)}
        <label class="fld"><span>By <em>(you are reminded that day)</em></span><input type="date" name="due" min="${today()}"></label></details>
      <p class="err"></p><button class="btn primary">${mine ? 'Send' : 'Add to the diary'}</button></form></section>`;
}
function taskDetail(id) {
  const n = needOf(id);
  if (!n) return false;
  const admin = taskAdmin(), now = taskNow(n), st = taskState(n), open = taskOpen(n), m = admin && n.kind === 'buy' ? taskMoney(n) : null, sup = n.order && supOf(n.order.sup);
  const b = (act, label, cls = 'ghost', x = '') => `<button class="btn ${cls}" data-act="${act}" data-id="${esc(id)}" ${x}>${label}</button>`, link = (act, label, x = '') => `<button class="link" data-act="${act}" data-id="${esc(id)}" ${x}>${label}</button>`;
  const usd = v => (v === null ? '' : money(v, 'USD')), other = filesFor(id).filter(f => !f.paper && isKept(f));
  openSheet(`${head(n.t, '', [taskPlace(n), n.div].filter(Boolean).join(' › '))}
    ${taskSteps(n)}
    <section class="tk-top ${st.hot ? 'hot' : ''}"><span class="ava">${esc(initials(n.whoN || '?'))}</span><div><b>${esc(givenToMe(n) ? 'Yours to do' : n.whoN ? `Given to ${n.whoN}` : 'Given to nobody yet')}</b>
      <span>${esc(!open ? st.label : now.said === 'done' && admin ? 'Look at it, then close it' : now.next || (n.kind === 'buy' && !n.order ? 'Get the quotes' : 'No next step written yet'))}</span></div>${st.label && open ? `<i class="tag ${st.hot ? 'warn' : ''}">${esc(st.label)}</i>` : ''}</section>
    ${n.notes ? `<p class="pre tk-notes">${esc(n.notes)}</p>` : ''}
    ${admin && open && now.said === 'done' ? `<section class="dcard tk-check"><h3>${esc(firstName(now.saidBy.by))} says it is finished</h3><p class="pre">${esc(now.saidBy.text)}</p><div class="two">${b('taskOk', `${ico('tick')} Yes, finished`, 'in')}${b('taskBack', 'Not finished yet')}</div></section>` : ''}
    ${m ? `<section class="dcard"><h3>Papers</h3><div class="papers">${paperSlot(n, 'quote')}${paperSlot(n, 'slip')}</div></section>
    <section class="dcard"><h3>${n.order ? 'Decided' : 'Quotes'} ${(n.quotes || []).length && !n.order ? `<span class="count">${n.quotes.length}</span>` : ''}${open && !n.order ? link('addQuote', '＋ Add a quote') : ''}</h3>
      ${n.order ? `${facts([['Factory', sup ? sup.name : 'A deleted supplier'], ['Price', `${cost(needTotal(n), n.order.cur)}${n.order.cur !== 'USD' && m.total ? ` (${usd(m.total)})` : ''}`, 'nb'], ['Paid', usd(m.paid) || sumText(m.pays), 'nb'], ['Left to pay', m.left === null ? '' : usd(Math.max(0, m.left)), 'nb'], ['Delivery', n.status === 'received' ? '' : n.eta ? `${fmtDate(n.eta)}${daysTo(n.eta) < 0 ? ' (late)' : ''}` : 'No day set'], ['Shipment', n.ship]])}
        ${open ? `${m.left === null || m.left > 0 ? b('payTask', `${ico('cash')} Record a payment`, 'primary') : ''}<p class="center">${n.status === 'shipped' ? '' : `${link('shipNeed', 'On the way')} · `}${link('needStep', 'It has arrived', 'data-to="received"')}</p>` : ''}`
      : (n.quotes || []).length ? `<div class="card list inset">${n.quotes.slice().sort((x, y) => x.price - y.price).map(q => quoteRow(n, q)).join('')}</div>` : `<p class="muted">Each factory’s price goes here. Choose one, and what is paid and still owed shows by itself.</p>${open ? `<p class="center">${link('orderNeed', 'Already decided? Choose the factory')}</p>` : ''}`}</section>` : ''}
    ${open && (admin || givenToMe(n)) ? reportForm(n) : ''}
    <section class="dcard"><h3>Diary</h3><ol class="diary">${taskDiary(n)}</ol></section>
    ${other.length ? filesList(other, 'Photos and other papers') : ''}
    ${admin || givenToMe(n) ? `<div class="two" style="margin-top:14px">${attachButton(id, `${ico('camera')} Add a photo or paper`)}${admin ? b('editTask', `${ico('pen')} Edit`) : ''}</div>` : ''}
    ${admin && n.whoN && !givenToMe(n) ? `<p class="muted center">${esc(firstName(n.whoN))} sees this task, its diary and plain photos. Not the prices, quotes or payment slips.</p>` : ''}
    ${admin ? `<details class="more-actions"><summary>More</summary><div class="two">${n.kind === 'buy' ? b('needFull', 'Sizes, details, trip') : ''}${open ? b('needStep', 'Not doing it', 'ghost', 'data-to="dropped"') : b('needStep', 'Open it again', 'ghost', 'data-to="tobuy"')}${b('delNeed', `${ico('trash')} Delete`, 'danger')}</div></details>` : ''}`);
  paintThumbs();
  comeBack(() => taskDetail(id));
}
function sayOn(n, rec) {
  const [[id], seq] = nextIds('H', 1, S.seq), by = myName() || S.lastBy || '';
  update({ reports: [...S.reports, { id, task: n.id, ...rec, by, createdAt: stampSec() }], seq });
}
function saveReport(f) {
  const n = needOf(f.dataset.id), v = Object.fromEntries(new FormData(f)), said = SAID[v.said] ? v.said : '', text = String(v.text || '').trim().slice(0, 2000) || (said === 'done' ? 'Finished.' : '');
  if (!n) return closeSheet();
  if (!text) return formErr(f, 'text', 'Write in a few words what happened');
  sayOn(n, { text, ...(said ? { said } : {}), ...(clean(v.next) ? { next: clean(v.next) } : {}), ...(DATE_RE.test(v.due) ? { due: v.due } : {}) });
  if (said === 'done' && taskAdmin()) return needStep(n.id, 'received'); // an admin's own word closes it
  toast(said === 'done' ? 'Sent: an admin looks at it' : 'Saved in the diary ✓');
  taskDetail(n.id);
}
async function taskBack(id) {
  const n = needOf(id), why = n && clean(await askText('What is still to do? They read it on their phone.', '', 'Send it back'));
  if (!why) return;
  sayOn(n, { text: why, said: 'back' });
  toast('Sent back');
  taskDetail(id);
}
// a payment for it, filled in: from the bank, to the factory chosen, for what is left
function payTask(id) {
  const n = needOf(id), m = n && taskMoney(n), sup = n && n.order && supOf(n.order.sup);
  if (n) expenseForm(null, { need: id, cur: 'USD', mode: 'Bank', paidTo: sup ? sup.name : '', reason: n.t, project: n.project || '', amount: m.left > 0 && m.pays.length ? m.left : '', location: '' });
}

/* ---------- a new task, or a change to one ---------- */
async function taskForm(old, preset = {}) {
  if (!usersCache.length && can('logins') && signedIn() && S.link) { try { usersCache = (await callServer(S.link, { op: 'users' })).users || []; } catch (e) { /* offline: the people this phone has seen */ } }
  const d = old || { t: '', kind: 'buy', who: myUid(), due: plusDays(today(), 7), next: '', project: taskView.project, div: '', notes: '', priv: true, ...preset }, now = old && isTask(old) ? taskNow(old) : d;
  const people = [{ id: myUid(), name: 'Me' }, ...peopleSeen()], kind = d.kind || 'buy';
  if (d.who && !people.some(p => p.id === d.who)) people.push({ id: d.who, name: d.whoN || 'Someone' });
  openSheet(`${head(old && isTask(old) ? 'Edit the task' : 'New task')}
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
      <div class="foot"><button class="btn primary">${old && isTask(old) ? 'Save changes' : 'Give the task'}</button></div>
    </form>`);
  comeBack(() => (old ? needDetail(old.id) : tasksSheet()));
}
function saveTask(f) {
  const v = Object.fromEntries(new FormData(f)), old = needOf(f.dataset.id), who = v.who || '', by = myName() || S.lastBy || '';
  if (!clean(v.t)) return formErr(f, 't', 'What has to be done?');
  if (v.due && !DATE_RE.test(v.due)) return formErr(f, 'due', 'Choose the day');
  const person = who === myUid() ? myName() || 'Me' : (peopleSeen().find(p => p.id === who) || old || {}).name || (old || {}).whoN || '';
  const rec = { t: clean(v.t), kind: v.kind === 'work' ? 'work' : 'buy', who, whoN: person, due: v.due || '', next: clean(v.next), project: v.project || '', pn: v.project ? projName(v.project) : '', div: clean(v.div), notes: String(v.notes || '').trim().slice(0, 2000), priv: !!v.priv, ...(old ? { eta: DATE_RE.test(v.eta) ? v.eta : '' } : {}) };
  const now = old && isTask(old) ? taskNow(old) : { due: '', next: '' }, moved = rec.due !== now.due || rec.next !== now.next ? { dueAt: stampSec() } : {};
  if (!old) { const n = newNeed({ ...rec, dueAt: stampSec(), cat: guessCat(rec.t), status: 'tobuy', pri: 2, where: 'Anywhere' }); toast(who === myUid() ? 'Task added ✓' : `Given to ${firstName(person)} ✓`); return taskDetail(n.id); }
  update({ needs: S.needs.map(n => (n.id === old.id ? { ...n, ...rec, ...moved, ...(n.status === 'idea' ? { status: 'tobuy' } : {}), editedAt: stampSec(), editedBy: by } : n)), log: rec.priv ? S.log : logWith([['Edited', old.id, `Task: ${rec.t}${rec.who !== old.who && person ? `, given to ${person}` : ''}`]], by) });
  toast('Saved ✓');
  taskDetail(old.id);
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
