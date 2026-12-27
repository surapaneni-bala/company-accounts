/* ---------- a payment already in Accounts, linked to the task it was for (owner, 27 Dec 2026: "yes, build it") ---------- */
// A payment names its task (need): what is recorded from a task has it from the start, any other is linked here, from the task
// ("Link one already in Accounts") or from the payment's own page. One payment, one task; unlinking changes nothing in the money.
const taskLinkable = e => !e.worker && !e.deleted;
const sameName = (a, b) => { const w = t => new Set(clean(t).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 3 && !/^(company|limited|trading|machinery|factory|industry|supplies)$/.test(x))), x = w(a); return [...w(b)].some(y => x.has(y)); };
function linkTaskSheet(id) {
  const n = needOf(id), o = n && n.order, m = n && taskMoney(n);
  if (!n || !taskAdmin()) return;
  openSheet(`${head('Link a payment', '', n.t)}
    <p class="muted">${o && m.left > 0 ? `${esc(money(m.left, 'USD'))} is still to pay. ` : ''}Tap the payment that was for this task. The likely ones come first.</p>
    <form data-form="taskPayFind" data-id="${esc(id)}">${searchBox('q', 'Amount, name, reason or date')}</form>
    <div id="taskPays">${taskPayRows(id, '')}</div>`);
}
function taskPayRows(id, q) {
  const n = needOf(id), words = q.toLowerCase().split(/\s+/).filter(Boolean), names = n ? [n.order, ...(n.quotes || [])].map(x => x && (supOf(x.sup) || {}).name).filter(Boolean).join(' ') : '';
  const likely = e => sameName(names, `${e.paidTo} ${e.reason}`) || sameName(n.t, e.reason), hay = e => [e.paidTo, e.reason, e.location, String(e.amount), plain(e.amount), e.cur, e.at.slice(0, 10), fmtDate(e.at.slice(0, 10)), accountOf(e.mode)].join(' ').toLowerCase();
  const list = !n ? [] : S.expenses.filter(e => taskLinkable(e) && e.need !== id && words.every(w => hay(e).includes(w))).map(e => ({ e, r: words.length ? 0 : (likely(e) ? 0 : 1) + (e.need ? 2 : 0) })).sort((a, b) => a.r - b.r || byAt(b.e, a.e)).slice(0, 60);
  if (!list.length) return empty('No payment matches', 'Try fewer words, or only the amount.');
  return `<div class="card list inset">${list.map(({ e, r }) => { const t = e.need && needOf(e.need);
    return `<button class="row" data-act="pickTaskPay" data-id="${esc(e.id)}" data-task="${esc(id)}"><span class="ntile ${!r && !words.length ? 'in' : 'quiet'}">${ico('cash')}</span><span class="main"><span class="t"><span class="tt">${esc(e.paidTo)}</span>${e.need ? `<i class="tag warn">${t ? `For: ${esc(t.t)}` : 'For another task'}</i>` : ''}</span><span class="s">${esc([e.reason, fmtDate(e.at.slice(0, 10)), accountOf(e.mode)].filter(Boolean).join(' · '))}</span></span><span class="amt">${esc(money(e.amount, e.cur))}</span></button>`; }).join('')}</div>`;
}
// it is looked at again after the question: another phone may have changed the payment or the task meanwhile
async function linkTask(eid, id) {
  const look = () => S.expenses.find(e => e.id === eid && taskLinkable(e)), e = look(), n = needOf(id);
  if (!taskAdmin()) return;
  if (e && n && e.need && e.need !== id) {
    const t = needOf(e.need);
    if (!await sure(`This payment is already linked to ${t ? `\u201c${t.t}\u201d` : 'another task'}. Move it to \u201c${n.t}\u201d?`, 'Move it')) return;
  }
  const now = look();
  if (!now || !needOf(id) || now.need !== (e || {}).need) return say('This payment or the task was changed on another device meanwhile. Look at it again.');
  setTask(eid, id);
  goTask(id); toast('Linked ✓');
}
function setTask(eid, id) {
  const by = myName() || S.lastBy || '', e = S.expenses.find(x => x.id === eid), at = { editedAt: stampSec(), editedBy: by }, was = e.need;
  update({ expenses: S.expenses.map(x => { if (x.id !== eid) return x; const { need, ...rest } = x; return { ...rest, ...(id ? { need: id } : {}), ...at }; }),
    log: logWith([[id ? 'Linked' : 'Unlinked', id || was, `Payment ${money(e.amount, e.cur)} to ${e.paidTo} (${eid}) ${id ? 'to' : 'from'} the task ${(needOf(id || was) || {}).t || ''}`]], by) });
}
function unlinkTask(eid) {
  const e = S.expenses.find(x => x.id === eid && !x.deleted), id = e && e.need;
  if (!id || !taskAdmin()) return render();
  setTask(eid, '');
  closeAll(); render();
  toast('Unlinked. It stays in Accounts', ['Undo', () => { const x = S.expenses.find(y => y.id === eid && !y.deleted); if (x && !x.need && needOf(id)) { setTask(eid, id); render(); } }]);
}
// on a payment's own page: the task it was for, or a way to say so
function taskLinks(r) {
  if (!taskAdmin() || !taskLinkable(r)) return '';
  const n = r.need && needOf(r.need), line = (act, id, icon, t, s, more = '') => `<div class="card list inset ent-list"><button class="row go" data-act="${act}" data-id="${esc(id)}"><span class="ntile quiet">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${esc(t)}</span></span>${s ? `<span class="s">${s}</span>` : ''}</span></button>${more}</div>`;
  if (n) return `${line('openNeed', n.id, 'list', n.t, 'The task it was for')}<p class="center tk-unlink"><button class="link" data-act="unlinkTask" data-id="${esc(r.id)}">Unlink it from this task</button></p>`;
  return r.need || !tasks().some(isBuy) ? '' : line('taskOfPay', r.id, 'link', 'Link to a task', '');
}
function taskOfPay(eid) {
  const e = S.expenses.find(x => x.id === eid && taskLinkable(x));
  if (!e) return;
  const like = n => sameName([n.order, ...(n.quotes || [])].map(x => x && (supOf(x.sup) || {}).name).filter(Boolean).join(' '), `${e.paidTo} ${e.reason}`) || sameName(n.t, e.reason);
  const l = tasks().filter(n => isBuy(n) && n.status !== 'dropped').map(n => ({ n, r: like(n) ? 0 : taskOpen(n) ? 1 : 2 })).sort((a, b) => a.r - b.r || a.n.t.localeCompare(b.n.t));
  openSheet(`${head('Which task was it for?', '', `${money(e.amount, e.cur)} to ${e.paidTo}`)}
    <div class="card list inset">${l.map(({ n, r }) => `<button class="row" data-act="pickTaskPay" data-id="${esc(eid)}" data-task="${esc(n.id)}"><span class="ntile ${r ? 'quiet' : 'in'}">${ico(taskOpen(n) ? 'list' : 'tick')}</span><span class="main"><span class="t"><span class="tt">${esc(n.t)}</span></span><span class="s">${esc([taskPlace(n), n.div, n.order && (supOf(n.order.sup) || {}).name, !taskOpen(n) && 'Done'].filter(Boolean).join(' · '))}</span></span></button>`).join('')}</div>`);
}
