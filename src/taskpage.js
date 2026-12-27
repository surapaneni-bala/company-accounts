/* ---------- one task: its steps to tick off, what happened, its diary ---------- */
// A purchase is five steps from the top down, and everything about it stands under the step it belongs to: the quotes and their
// papers, the factory chosen, what was paid with its slips, the shipment. A step ticks itself off when what it needs is there, and
// the one to do now is open with its button. Other work has its next step only.
const paperChip = f => `<button type="button" class="tk-paper" data-act="showFile" data-id="${esc(f.id)}">${ico(f.paper === 'quote' ? 'doc' : 'bank')}<span>${esc(f.note || PAPER_NAME[f.paper] || 'Payment slip')}<small>${f.pending ? 'Not uploaded yet' : esc(dayMonth(String(f.createdAt).slice(0, 10)))}</small></span></button>`;
function paperRow(n, what) {
  const l = taskPapers(n, what), need = taskMissing(n).includes(what);
  return `<div class="tk-papers">${l.map(paperChip).join('')}${attachButton(n.id, `${ico('clip')}<span>${l.length ? 'Attach another' : what === 'quote' ? 'Attach the quote paper' : 'Attach the payment slip'}</span>`, 'attachment', undefined, what).replace('btn ghost', `tk-paper add ${need ? 'need' : ''}`)}</div>`;
}
function quoteLine(n, q) {
  const u = supOf(q.sup), o = n.order, chosen = o && o.sup === q.sup && o.price === q.price && o.cur === q.cur, ends = q.till && !o && q.till >= today() ? daysTo(q.till) : null;
  return `<li class="tk-quote ${chosen ? 'on' : ''}"><div><b>${esc(u ? u.name : 'A deleted supplier')}</b><span class="nb">${esc(cost(q.price, q.cur))}</span>
    <small>${esc([q.at && dayMonth(q.at), q.moq && `minimum ${q.moq}`, q.lead && `ready in ${q.lead}`, q.note].filter(Boolean).join(' · '))}</small>${q.till && !o ? `<i class="tag ${ends !== null && ends <= 3 ? 'hot' : ''}">${ends === null ? `Price ended ${esc(dayMonth(q.till))}` : `Price holds until ${esc(dayMonth(q.till))}`}</i>` : ''}${chosen ? '<i class="tag in">Chosen</i>' : ''}</div>
    ${o || !taskOpen(n) ? '' : `<div class="tk-qa">${u ? `<button class="btn small ghost" data-act="orderNeed" data-id="${esc(n.id)}" data-q="${esc(q.id)}">Choose</button>` : ''}<button class="link" data-act="delQuote" data-id="${esc(n.id)}" data-q="${esc(q.id)}">Remove</button></div>`}</li>`;
}
function taskSteps(n) {
  const l = buySteps(n), at = stepNow(n, l), open = taskOpen(n), o = n.order, m = n.stub ? null : taskMoney(n), qs = (n.quotes || []).slice().sort((a, b) => a.price - b.price), sup = o && supOf(o.sup), usd = v => money(v, 'USD');
  const now = k => at && at.k === k, btn = (act, t, k, x = '') => `<button class="btn small ${now(k) ? 'primary' : 'ghost'}" data-act="${act}" data-id="${esc(n.id)}" ${x}>${t}</button>`, acts = (...b) => (b.some(Boolean) ? `<div class="tk-acts">${b.filter(Boolean).join('')}</div>` : '');
  const quotes = qs.length ? `<ul class="tk-lines">${qs.map(q => quoteLine(n, q)).join('')}</ul>` : '';
  const side = { quotes: qs.length ? plural(qs.length, 'quote') : '', choose: o ? cost(needTotal(n), o.cur) : '', pay: m && m.pays.length ? (m.paid === null ? sumText(m.pays) : `${usd(m.paid)} paid`) : '', ship: n.ship && n.steps && n.steps.shipped ? dayMonth(n.steps.shipped) : '', got: n.steps && n.steps.received && n.status === 'received' ? dayMonth(n.steps.received) : '' };
  const body = n.stub ? {} : {
    quotes: `${o && quotes ? `<details class="tk-fold" data-k="quotes"><summary>See ${qs.length === 1 ? 'the quote' : 'the quotes'}</summary>${quotes}</details>` : quotes}${paperRow(n, 'quote')}${open && !o ? acts(btn('addQuote', `${ico('plus')} Write a quote`, 'quotes')) : ''}`,
    choose: o ? `<p class="tk-big">${esc(sup ? sup.name : 'A deleted supplier')}</p><p class="muted">${esc([o.cur !== 'USD' && m.total !== null && `${cost(needTotal(n), o.cur)} is ${usd(m.total)}`, o.qty !== 1 && `${plain(o.qty)} ${n.unit || ''}`.trim(), `decided ${dayMonth(o.date)}`, o.note].filter(Boolean).join(' · ').replace(/^./, x => x.toUpperCase()))}</p>${acts(sup && `<button class="link" data-act="openSupplier" data-id="${esc(o.sup)}">Contacts</button>`, open && `<button class="link" data-act="orderNeed" data-id="${esc(n.id)}">Change</button>`)}`
      : now('choose') ? `<p class="muted">Choose one of the quotes above, or:</p>${acts(btn('orderNeed', 'Write the factory and price', 'choose'))}` : '',
    pay: o || m.pays.length ? `${m.total !== null && m.paid !== null ? `<div class="tk-meter" role="img" aria-label="${esc(`${usd(m.paid)} paid of ${usd(m.total)}`)}"><i style="transform:scaleX(${Math.min(1, m.total ? m.paid / m.total : 0).toFixed(3)})"></i></div><p class="tk-left"><span>Price <b>${usd(m.total)}</b></span><span>${m.left < 0 ? 'Paid over' : 'Left to pay'} <b>${usd(Math.abs(m.left))}</b></span></p>` : ''}
      ${m.pays.length ? `<ul class="tk-lines">${m.pays.map(e => `<li class="tk-pay"><button type="button" data-act="open" data-kind="E" data-id="${esc(e.id)}"><b>${esc(e.paidTo)}</b><span class="nb">${esc(money(e.amount, e.cur))}</span><small>${esc([dayMonth(e.at.slice(0, 10)), accountOf(e.mode), e.reason].filter(Boolean).join(' · '))}</small></button><button class="link" data-act="unlinkTask" data-id="${esc(e.id)}">Unlink</button></li>`).join('')}</ul>${paperRow(n, 'slip')}` : ''}
      ${acts((m.left === null || m.left > 0) && open && btn('payTask', `${ico('cash')} Record a payment`, 'pay'), `<button class="btn small ghost" data-act="linkTask" data-id="${esc(n.id)}">${ico('link')} Link one already in Accounts</button>`)}` : '',
    ship: `${o && n.status !== 'received' ? `<p class="muted">${n.eta ? `Delivery expected <b>${esc(fmtDate(n.eta))}</b>${daysTo(n.eta) < 0 ? ', now late' : ''}` : 'No delivery day yet'}${open ? ` <button class="link" data-act="editTask" data-id="${esc(n.id)}">${n.eta ? 'Change' : 'Set it'}</button>` : ''}</p>` : ''}${n.ship ? `<p>${esc(n.ship)}</p>` : ''}${open && o && n.status !== 'shipped' ? acts(btn('shipNeed', `${ico('ship')} It is on the way`, 'ship'), sup && `<button class="link" data-act="inspect" data-id="${esc(o.sup)}">Check it at the factory</button>`) : ''}`,
    got: open && o ? acts(btn('needStep', `${ico('tick')} It has arrived`, 'got', 'data-to="received"')) : '',
  };
  return `<ol class="tk-steps" aria-label="The steps">${l.map((s, i) => `<li class="${s.done ? 'on' : now(s.k) ? 'now' : ''}"${now(s.k) ? ' aria-current="step"' : ''}><span class="tk-dot">${s.done ? TICK : i + 1}</span><div class="tk-st"><h3>${esc(s.t)}${s.done ? '<span class="vh"> (done)</span>' : ''}${side[s.k] ? `<span class="nb">${esc(side[s.k])}</span>` : ''}</h3>${body[s.k] || ''}</div></li>`).join('')}</ol>`;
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
  [['inspected', 'search', 'Checked at the factory'], ['shipped', 'ship', 'On the way'], ['received', 'tick', isBuy(n) ? 'Received' : 'Closed as finished'], ['dropped', 'no', 'Not doing it']].forEach(([s, icon, t]) => { if ((n.steps || {})[s]) out.push({ at: `${n.steps[s]}T23:59:00`, icon, t }); });
  const when = at => (/T(00:00|23:59):00$/.test(at) ? fmtDate(at.slice(0, 10)) : fmtAbs(at.slice(0, 16)));
  return out.filter(x => x.at).sort((a, b) => b.at.localeCompare(a.at)).map(x => `<li class="${x.hot ? 'hot' : ''}"><span class="ntile ${x.hot ? 'hot' : ''}">${ico(x.icon)}</span><div>${x.t ? `<b>${esc(x.t)}</b>` : ''}${x.x ? `<p class="pre">${esc(x.x)}</p>` : ''}${x.next ? `<p class="dy-next">${esc(x.next)}</p>` : ''}
    <small>${esc([when(x.at), x.by].filter(Boolean).join(' · '))}${x.chat ? ' · from a chat with Claude' : ''}${x.file ? ` · <button class="link" data-act="showFile" data-id="${esc(x.file)}">Open</button>` : ''}${x.pay ? ` · <button class="link" data-act="open" data-kind="E" data-id="${esc(x.pay)}">Open</button>` : ''}</small></div></li>`).join('');
}
// "What happened?": the person it is given to says how it went; an admin may write on any task
function reportForm(n) {
  const mine = givenToMe(n), now = taskNow(n);
  const pick = (v, t, on) => `<label><input type="radio" name="said" value="${v}" ${on ? 'checked' : ''}><span>${t}</span></label>`;
  return `<section class="tk-part tk-say"><h3>${mine ? 'What happened?' : 'Write in the diary'}</h3>
    <form data-form="report" data-id="${esc(n.id)}">
      <textarea class="plain" name="text" rows="2" maxlength="2000" aria-label="What happened" placeholder="${isBuy(n) ? 'e.g. They answered: new price on Monday.' : 'e.g. Papers handed in, they call us on Friday.'}"></textarea>
      <div class="chips">${mine ? pick('done', 'Finished') + pick('going', 'Not yet, working on it', true) + pick('stuck', 'Stuck') : pick('', 'Just a note', true) + pick('done', 'It is finished') + pick('stuck', 'Stuck')}</div>
      <details class="more tk-more"><summary>${now.next || now.due ? 'Change the next step or its day' : 'Set the next step and its day'}</summary>
        ${textField('next', 'Next step', 'e.g. Check the new quote', '', false)}
        <label class="fld"><span>By <em>(you are reminded that day)</em></span><input type="date" name="due" min="${today()}"></label></details>
      <p class="err"></p><button class="btn small primary">${mine ? 'Send' : 'Add to the diary'}</button></form></section>`;
}
function taskPage(n) {
  const id = n.id, admin = taskAdmin(), mine = givenToMe(n), now = taskNow(n), st = taskState(n), open = taskOpen(n), other = filesFor(id).filter(f => !f.paper && isKept(f)), pics = other.filter(isPic), rest = other.filter(f => !isPic(f));
  const link = (act, label, x = '') => `<button class="link" data-act="${act}" data-id="${esc(id)}" ${x}>${label}</button>`, checks = admin && open && now.said === 'done', place = [taskPlace(n), n.div].filter(Boolean).join(' › ');
  return `<article class="tk-one ${open ? '' : 'done'}" data-id="${esc(id)}">
    <header class="tk-head">${taskCircle(n, 'big')}<div><h2 data-raw>${esc(n.t)}</h2><p>${esc([place, mine ? 'Yours to do' : n.whoN ? `Given to ${n.whoN}` : 'Given to nobody yet'].filter(Boolean).join(' · '))}</p></div>${admin ? `<button class="tk-edit" data-act="editTask" data-id="${esc(id)}" aria-label="Edit the task" title="Edit">${ico('pen')}</button>` : ''}</header>
    ${checks ? `<section class="tk-now check"><b>${esc(firstName(now.saidBy.by))} says it is finished</b><p class="pre">${esc(now.saidBy.text)}</p><div class="tk-acts"><button class="btn small in" data-act="needStep" data-to="received" data-id="${esc(id)}">${ico('tick')} Yes, finished</button><button class="btn small ghost" data-act="taskBack" data-id="${esc(id)}">Not finished yet</button></div></section>`
      : open ? `<section class="tk-now ${st.hot ? 'hot' : ''}"><div><small>Next step</small>${st.label ? `<i class="tag ${st.hot ? 'hot' : ''}">${esc(st.label)}</i>` : ''}</div><p>${now.next ? esc(now.next) : admin ? link('editTask', 'Write the next step and its day') : 'Not written yet'}</p></section>`
      : `<section class="tk-now over"><p>${n.status === 'dropped' ? 'Not doing it' : 'Finished'}${(n.steps || {})[n.status] ? `, ${esc(fmtDate(n.steps[n.status]))}` : ''}</p>${admin ? link('needStep', 'Open it again', 'data-to="tobuy"') : ''}</section>`}
    ${n.notes ? `<p class="pre tk-notes">${esc(n.notes)}</p>` : ''}
    ${isBuy(n) ? taskSteps(n) : ''}
    ${open && (admin || mine) ? reportForm(n) : ''}
    <section class="tk-part"><h3>Diary</h3><ol class="diary">${taskDiary(n)}</ol></section>
    ${other.length || admin || mine ? `<section class="tk-part"><h3>Photos and other papers</h3>${pics.length ? `<div class="thumbs">${pics.map(f => `<button type="button" data-act="showFile" data-id="${esc(f.id)}" aria-label="Open the photo"><img alt="" data-thumb="${esc(f.id)}"></button>`).join('')}</div>` : ''}<div class="tk-papers">${rest.map(f => paperChip({ ...f, note: f.name })).join('')}${admin || mine ? attachButton(id, `${ico('camera')}<span>Add a photo or paper</span>`).replace('btn ghost', 'tk-paper add') : ''}</div></section>` : ''}
    ${admin && isBuy(n) ? `<details class="tk-fold tk-part" data-k="specs"><summary>Sizes and details${(n.specs || []).length ? ` (${n.specs.length})` : ''}</summary>${(n.specs || []).length ? `<dl class="facts">${n.specs.map(([k, v, fid]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}${fid ? `<button type="button" class="spec-thumb" data-act="showFile" data-id="${esc(fid)}" aria-label="Open the photo of ${esc(k)}"><img alt="" data-thumb="${esc(fid)}"></button>` : ''}</dd></div>`).join('')}</dl>` : '<p class="muted">Colour, sizes, material. Each becomes a line to check at the factory.</p>'}${link('editNeed', (n.specs || []).length ? 'Change them' : 'Add them')}</details>` : ''}
    ${admin && n.whoN && !mine ? `<p class="muted tk-foot">${esc(firstName(n.whoN))} sees this task, its diary and plain photos. Not the prices, quotes or payment slips.</p>` : ''}
    ${admin ? `<div class="tk-end">${open ? link('needStep', 'Not doing it', 'data-to="dropped"') : ''}${link('delNeed', 'Delete the task')}</div>` : ''}</article>`;
}

/* ---------- ticking off ---------- */
// The circle: ticked by an admin the task is closed (and Undo puts it back as it was); ticked by whoever does it, an admin is asked to look
async function tickTask(b) {
  const n = needOf(b.dataset.id);
  if (!n) return render();
  if (!taskAdmin()) {
    if (!givenToMe(n) || !taskOpen(n) || !await sure(`Is it finished?\n\n${n.t}\n\nAn admin is asked to look at it.`, 'Yes, finished')) return;
    sayOn(n, { text: 'Finished.', said: 'done' }); toast('Sent: an admin looks at it');
    return render();
  }
  const open = taskOpen(n), row = b.closest('.tk-row');
  if (!open || !row) return needStep(n.id, open ? 'received' : 'tobuy');
  row.classList.add('done'); b.classList.add('on'); // seen ticked, then it goes to the done ones
  setTimeout(() => needStep(n.id, 'received'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380);
}
function needStep(id, to) {
  const n = needOf(id), by = myName() || S.lastBy || '';
  if (!n || !BUY_STATES.includes(to) || n.status === to) return render();
  const again = to === 'tobuy' && !taskOpen(n), { received, dropped, ...was } = n.steps || {}, next = again ? (was.shipped ? 'shipped' : n.order ? 'ordered' : 'tobuy') : to;
  const steps = again ? was : { ...(n.steps || {}), [next]: today() };
  const set = (rec, what) => update({ needs: S.needs.map(x => (x.id === id ? { ...x, ...rec, editedAt: stampSec(), editedBy: by } : x)), log: logWith([['Edited', id, `${n.t}: ${what}`]], by) });
  set({ status: next, steps }, `${BUY_STATE[n.status][1]} → ${BUY_STATE[next][1]}`);
  if (again && taskNow(n).said === 'done') sayOn(n, { text: 'Opened again.', said: 'back' });
  render();
  if (again) return toast('Opened again ✓');
  toast(to === 'received' ? 'Done ✓' : to === 'dropped' ? 'Not doing it' : `${BUY_STATE[to][1]} ✓`, ['Undo', () => { const x = needOf(id); if (x && x.status === next) { set({ status: n.status, steps: n.steps || {} }, 'ticked by mistake, put back'); render(); toast('Put back ✓'); } }]);
}
function sayOn(n, rec) {
  const [[id], seq] = nextIds('H', 1, S.seq), by = myName() || S.lastBy || '';
  update({ reports: [...S.reports, { id, task: n.id, ...rec, by, createdAt: stampSec() }], seq });
}
function saveReport(f) {
  const n = needOf(f.dataset.id), v = Object.fromEntries(new FormData(f)), said = SAID[v.said] ? v.said : '', text = String(v.text || '').trim().slice(0, 2000) || (said === 'done' ? 'Finished.' : '');
  if (!n) return render();
  if (!text) return formErr(f, 'text', 'Write in a few words what happened');
  sayOn(n, { text, ...(said ? { said } : {}), ...(clean(v.next) ? { next: clean(v.next) } : {}), ...(DATE_RE.test(v.due) ? { due: v.due } : {}) });
  f.reset(); taskDrafts.delete(n.id);
  if (said === 'done' && taskAdmin()) return needStep(n.id, 'received'); // an admin's own word closes it
  toast(said === 'done' ? 'Sent: an admin looks at it' : 'Saved in the diary ✓');
  render();
}
async function taskBack(id) {
  const n = needOf(id), why = n && clean(await askText('What is still to do? They read it on their phone.', '', 'Send it back'));
  if (!why) return;
  sayOn(n, { text: why, said: 'back' });
  toast('Sent back'); render();
}
// a payment for it, filled in: from the bank, to the factory chosen, for what is left
function payTask(id) {
  const n = needOf(id), m = n && taskMoney(n), sup = n && n.order && supOf(n.order.sup);
  if (n) expenseForm(null, { need: id, cur: 'USD', mode: 'Bank', paidTo: sup ? sup.name : '', reason: n.t, project: n.project || '', amount: m.left > 0 && m.pays.length ? m.left : '', location: '' });
}
