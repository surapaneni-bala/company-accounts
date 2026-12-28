/* ---------- staff: employees, salaries, advances, leaving ---------- */
// An employee (kind W) earns their monthly wage on a 30-day month (calc.js). Every payment to them is an
// ordinary expense that names them (worker, pay = salary | advance | settlement), so the cash and bank
// balances stay right. The office manager's changes to an employee, marking someone as left and advances
// above the monthly limit all wait for an admin.
const ADVANCE_LIMIT_USD = 100; // ponytail: the owner's $100 a month; make it an admin setting when they want to change it
const PAY_REASON = { salary: m => `Salary ${monthName(m)}`, advance: () => 'Salary advance', settlement: () => 'Final settlement' };
const today = () => stamp().slice(0, 10);
const workerOf = id => S.workers.find(w => w.id === id);
const ledgerOf = (w, upTo = today(), extra = []) => workerLedger(w, [...S.expenses, ...extra], upTo, S.absences);
// the days someone did not work (recorded one by one, with their dates), newest first
const absencesOf = (id, month) => live(S.absences).filter(a => a.worker === id && (!month || a.date.startsWith(month))).sort((a, b) => b.date.localeCompare(a.date));
// "3, 7, 8 Oct" — the days of one month
const dayList = list => { const ds = list.map(a => a.date).sort(); return ds.length ? `${ds.map(d => +d.slice(8, 10)).join(', ')} ${MON[+ds[0].slice(5, 7) - 1]}` : ''; };
const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('') || '?';
// advances an admin approved that nobody has given yet
const approvedAdvances = id => S.changes.filter(c => c.action === 'advance' && c.target === id && c.status === 'approved' && !live(S.expenses).some(e => e.approval === c.id));
const owedLabel = l => (l.balance >= 0 ? 'to pay' : 'paid ahead');
const dayBefore = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10); };
const lastMonthEnd = () => dayBefore(today().slice(0, 8) + '01');
// what was there before the app: owed to them (+) or already paid (−)
const beforeText = (n, cur) => (n > 0 ? `${money(n, cur)} owed from before the app` : `${money(-n, cur)} paid before the app`);
// profile photos in the list: fetched once, then kept
const thumbs = new Map();
function loadThumbs() {
  $$('[data-photo]').forEach(async el => {
    const id = el.dataset.photo;
    try { if (!thumbs.has(id)) thumbs.set(id, URL.createObjectURL(await fileBlob(id))); el.innerHTML = avatarImg(fileMeta(id), thumbs.get(id)); } catch { /* offline: the initials stay */ }
  });
}

function viewStaff() {
  const ws = live(S.workers).sort((a, b) => a.name.localeCompare(b.name));
  const on = ws.filter(w => w.status !== 'left'), gone = ws.filter(w => w.status === 'left');
  return `${approvalsBanner()}<div class="sec-head"><h2 class="sec">Staff</h2><button class="btn small primary" data-act="addWorker">＋ Add employee</button></div>
    ${on.length ? `<div class="card list">${on.map(workerRow).join('')}</div>` : gone.length ? empty('Nobody working now', 'Everyone listed has left the company.') : empty('No employees yet', 'Add each person once: their job, wage, the day they started and a photo of their ID.')}
    ${gone.length ? `<details class="gone"><summary>Left the company (${gone.length})</summary><div class="card list">${gone.map(workerRow).join('')}</div></details>` : ''}`;
}
function workerRow(w) {
  const l = toPay(w), photo = latestFile(w.id, 'profile');
  return `<button class="row who" data-act="openWorker" data-id="${esc(w.id)}">
    <span class="dot avatar" ${photo ? `data-photo="${esc(photo.id)}"` : ''}>${photo && thumbs.has(photo.id) ? avatarImg(photo, thumbs.get(photo.id)) : esc(initials(w.name))}</span>
    <span class="main"><span class="t"><span class="tt">${esc(w.name)}</span>${waitingFor(w.id).length ? '<i class="tag warn">Waiting</i>' : ''}</span>
    <span class="s">${esc([w.job, `${money(w.wage, w.cur)} a month`].filter(Boolean).join(' · '))}</span>${l.adv ? `<span class="s adv-s">${salaryBefore(w, S.expenses).sum ? `Paid ahead: ${esc(money(l.adv.debt, w.cur))}` : `Advance: ${esc(money(l.adv.debt, w.cur))} left`}</span>` : ''}</span>
    <span class="amt${l.amount < 0 ? ' neg' : ''}">${money(l.amount, w.cur)}<small>${l.label}</small></span></button>`;
}

function workerDetail(id) {
  const w = workerOf(id);
  if (!w || w.deleted) return false;
  const l = ledgerOf(w), left = w.status === 'left', next = toPay(w);
  const pays = live(S.expenses).filter(e => e.worker === id).sort((a, b) => byAt(b, a));
  const facts = [['Job', w.job], ['Phone', w.phone], ['Monthly wage', money(w.wage, w.cur)], ['Started', fmtDate(w.start)], ['Salary cleared up to', w.clearedTo && fmtDate(w.clearedTo)], ['Left on', w.left && fmtDate(w.left)],
    ['ID number', w.idNo], ['Before the app', w.openingAmount ? beforeText(w.openingAmount, w.cur) : '']];
  const idPhoto = latestFile(id, 'idphoto'), photo = latestFile(id, 'profile');
  // every voucher and slip given to them, and their signed statements
  const payIds = new Set(pays.map(e => e.id));
  const docs = [...live(S.files), ...outbox.map(f => ({ ...f, pending: true }))].filter(f => (payIds.has(f.for) && ['voucher', 'slip'].includes(f.type)) || (f.for === id && f.type === 'statement'))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  openSheet(`${head(w.name, '', w.id)}
    <div class="wtop"><button type="button" class="wphoto" id="wPhoto" data-act="profilePhoto" data-id="${esc(id)}" aria-label="${photo ? 'Move or change' : 'Add'} the profile photo">${esc(initials(w.name))}</button>
      <div><div class="dbig ${next.amount < 0 ? 'out' : ''}" style="margin:0">${money(next.amount, l.cur)}</div><small class="muted">${next.adv ? next.long : l.balance >= 0 ? `still to pay ${esc(w.name)}` : 'paid more than earned so far'}${left ? ' · has left' : ''}</small></div></div>
    ${waitingNote(id)}
    ${approvedAdvances(id).map(c => `<div class="banner new"><span>✅ Advance of ${money(+c.after.amount, c.after.cur)} approved by ${esc(c.decidedBy)}.</span><button class="btn small" data-act="payWorker" data-pay="advance" data-id="${esc(id)}" data-approval="${esc(c.id)}">Give it</button></div>`).join('')}
    <div class="w-acts">${left
      ? `<button class="btn out" data-act="settle" data-id="${esc(id)}">${l.balance > 0.004 ? '💵 Pay final settlement' : '📑 Final settlement statement'}</button>`
      : `<button class="btn out" data-act="payWorker" data-pay="salary" data-id="${esc(id)}">💵 Pay salary</button><button class="btn ghost" data-act="payWorker" data-pay="advance" data-id="${esc(id)}">Give an advance</button>`}<button class="btn ghost" data-act="workerStatement" data-id="${esc(id)}">📄 Statement</button></div>
    ${next.adv ? advanceCard(w, next.adv) : ''}
    <div class="sec-head"><h3 class="subh">Details</h3>${canChange() ? `<button class="btn small ghost" data-act="editWorker" data-id="${esc(id)}">✏️ Edit 🔒</button>` : ''}</div>
    <dl class="facts">${facts.filter(f => f[1]).map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
    <div class="sec-head"><h3 class="subh">Payments (${pays.length})</h3></div>
    ${pays.length ? `<div class="card list inset">${pays.slice(0, 5).map(x => itemRow(x, 'E', true)).join('')}</div>${pays.length > 5 ? `<details class="more"><summary>${pays.length - 5} older</summary><div class="card list inset">${pays.slice(5).map(x => itemRow(x, 'E', true)).join('')}</div></details>` : ''}` : '<p class="muted">Nothing paid yet.</p>'}
    <div class="sec-head"><h3 class="subh">Days not worked (${absencesOf(id).length})</h3>${left ? '' : `<button class="btn small ghost" data-act="addAbsence" data-id="${esc(id)}">＋ Add</button>`}</div>
    ${absencesOf(id).length ? `<div class="card list inset">${absencesOf(id).slice(0, 40).map(a => `<button class="row" data-act="openAbsence" data-id="${esc(a.id)}"><span class="dot">📅</span><span class="main"><span class="t"><span class="tt">${esc(fmtDay(a.date))}</span>${waitingFor(a.id).length ? '<i class="tag warn">Delete asked</i>' : ''}</span><span class="s">${esc([a.note, a.by && 'recorded by ' + a.by].filter(Boolean).join(' · '))}</span></span></button>`).join('')}</div>` : '<p class="muted">None recorded.</p>'}
    <details class="more"><summary>Wage by month</summary>
    <div class="card list inset">${[...l.months].reverse().slice(0, 12).map(m => `<div class="mrow"><span>${monthName(m.month)}</span><span class="muted">${m.days} days${m.daysOff ? ` − ${m.daysOff} not worked` : ''}</span><b>${money(m.earned, l.cur)}</b></div>`).join('') || '<p class="muted pad">Starts on ' + esc(fmtDate(w.start)) + '.</p>'}</div>
    <p class="muted">Earned ${money(l.earned, l.cur)}${l.opening > 0 ? ` + ${money(l.opening, l.cur)} owed from before the app` : l.opening < 0 ? ` − ${money(-l.opening, l.cur)} paid before the app` : ''} − paid ${money(l.paid, l.cur)} = ${money(l.balance, l.cur)}.${next.adv && l.balance < 0 ? ' An advance counts as paid, so this stays below zero until it is paid back.' : ''}</p></details>
    ${l.unconverted.length ? `<p class="note">⚠️ ${plural(l.unconverted.length, 'payment')} in another currency without a rate ${l.unconverted.length === 1 ? 'is' : 'are'} not counted.</p>` : ''}
    ${filesList(docs, 'Slips and statements')}
    ${filesBlock(id)}
    <div class="sec-head"><h3 class="subh">Photo, ID and leaving</h3></div>
    <div class="w-more"><button type="button" class="btn ghost" data-act="profilePhoto" data-id="${esc(id)}">🙂 ${photo ? 'Adjust photo' : 'Add a photo'}</button>${idPhoto ? `<button class="btn ghost" data-act="showFile" data-id="${esc(idPhoto.id)}">🪪 ID photo</button>` : attachButton(id, '🪪 Add ID photo', 'idphoto')}
    ${mayCards() ? `<button class="btn ghost" data-act="card" data-w="${esc(id)}">💳 ID and visiting card</button>` : ''}
    ${left || !canChange() ? '' : `<button class="btn ghost" data-act="markLeft" data-id="${esc(id)}">🚪 Has left 🔒</button>`}
    ${can('delete') ? `<button class="btn danger" data-act="del" data-kind="W" data-id="${esc(id)}">🗑 Delete 🔒</button>`
      : can('suggest') && !waitingFor(id).length ? `<button class="btn danger" data-act="askDelete" data-kind="W" data-id="${esc(id)}">🗑 Ask to delete 🔒</button>` : ''}</div>`);
  askInto('W', w);
  comeBack(() => workerDetail(id));
  if (photo) { $('#wPhoto').dataset.photo = photo.id; loadThumbs(); }
}

// Where an advance stands, in the wage's money: debt = still to pay back, of = what it was (the newest advances that make up what is
// left: given), month and due = the next salary, before anything comes off it, plan = month by month until it is paid back (calc.js
// advancePlan), done = that month's salary is paid already. extra and repay: an advance, or a plan, being typed. null: no advance.
function advanceOf(w, extra = 0, repay = repayOf(w.id)) {
  const m = w.status === 'left' ? '' : payMonth(w);
  if (!m) return null;
  const d = dueFor(w, m, '', m === today().slice(0, 7)), mine = live(S.expenses).filter(e => e.worker === w.id);
  const done = !cents(d.pay) && mine.some(e => e.pay === 'salary' && e.month === m), debt = cents(done ? d.left : d.debt) + cents(extra);
  if (debt <= 0) return null;
  const month = done ? nextMonth(m) : m, due = done ? cents(w.wage) : cents(d.pay) + cents(d.back), given = [];
  let of = cents(extra);
  for (const e of mine.filter(x => x.pay === 'advance').sort(byAt).reverse()) { if (of >= debt) break; of += inWage(e, w.cur) || 0; given.push(e); }
  return { month, done: done ? m : '', debt: debt / 100, of: Math.max(of, debt) / 100, given, due: due / 100, repay,
    plan: advancePlan(month, debt, due, cents(w.wage), cents(repay)).map(x => ({ month: x.month, off: x.off / 100, gets: x.gets / 100, left: x.left / 100 })) };
}
// what to pay someone next. While an advance is being paid back: the month's salary less what comes off it (their plain balance would
// read "minus hundreds", as an advance counts as paid)
function toPay(w) {
  const l = ledgerOf(w), adv = advanceOf(w);
  if (!adv) return { amount: l.balance, label: owedLabel(l) };
  return adv.done ? { amount: 0, label: `${monthName(adv.done).slice(0, 3)} paid`, long: `${monthName(adv.done)} is paid`, adv }
    : { amount: adv.plan[0].gets, label: `for ${monthName(adv.month).slice(0, 3)}`, long: `to pay for ${monthName(adv.month)}`, adv };
}
// the plan in one or two sentences; stuck = they would get nothing for a while, or it never ends
function planSays(a, w) {
  const M = n => money(n, w.cur), n = a.plan.length, last = a.plan[n - 1], none = a.plan.filter(x => !x.gets).length;
  if (last.left > 0) return { text: w.wage ? 'It would take more than 10 years. Take more off each month.' : 'Their wage is 0, so nothing can come off it.', stuck: true };
  if (none > 1) return { text: `No salary until it is paid back, in ${monthName(last.month)}.${a.repay ? '' : ' Choose “A little each month” so they still get paid.'}`, stuck: true };
  if (n === 1) return { text: `Paid back in full with the ${monthName(last.month)} salary.` };
  return { text: `${a.repay ? `${M(Math.min(a.repay, w.wage))} comes off each month` : 'It comes off the next salaries'} until ${monthName(last.month)}: ${n} months. Then the full salary again.` };
}
// the next salary as a sum (salary − advance = they get), what follows, and every month for who wants to see it
function planHtml(a, w) {
  const M = n => esc(money(n, w.cur)), now = a.plan[0], says = planSays(a, w);
  return `<div class="eq"><span><small>${monthName(a.month).split(' ')[0]} salary</small><b>${M(a.due)}</b></span><i>−</i><span><small>For advance</small><b>${M(now.off)}</b></span><i>=</i><span class="eq-get"><small>They get</small><b>${M(now.gets)}</b></span></div>
    <p class="plan-says${says.stuck ? ' stuck' : ''}">${esc(says.text)}</p>
    ${a.plan.length > 1 && !(a.plan[a.plan.length - 1].left > 0) ? `<details class="more"><summary>Month by month</summary><div class="card list inset plan-list"><div class="plan-r plan-h"><span>Month</span><span>Comes off</span><span>They get</span><span>Left</span></div>${a.plan.map(x => `<div class="plan-r"><span>${monthName(x.month).replace(/^(...)\S*/, '$1')}</span><span>${M(x.off)}</span><b>${M(x.gets)}</b><span>${M(x.left)}</span></div>`).join('')}</div></details>` : ''}`;
}
const givenRow = e => `<button class="ask-entry" data-act="open" data-kind="E" data-id="${esc(e.id)}"><span>Given ${esc(fmtDate(e.at.slice(0, 10)))}</span><b>${esc(money(e.amount, e.cur))}</b></button>`;
// on the employee's page: what is left, the next salary, when it ends, and the way to change it
function advanceCard(w, a) {
  const M = n => esc(money(n, w.cur)), back = a.of - a.debt, early = salaryBefore(w, S.expenses);
  if (early.sum) return `<section class="card adv" aria-label="Paid ahead"><div class="adv-h"><h3>Paid ahead</h3></div>
    <p class="adv-left"><b>${M(a.debt)}</b> more than the wage counted so far</p>
    <p class="plan-says stuck">${a.given.length ? 'This is not all an advance' : 'This is not an advance'}. ${M(early.sum)} was salary for ${esc(joinAnd(early.months.map(monthName)))}, but ${esc(w.name)}'s wage is counted only from ${esc(fmtDate(countsFrom(w)))}. If that date is wrong, correct it and this goes away.</p>
    ${canChange() ? `<button class="btn ghost" data-act="editWorker" data-id="${esc(w.id)}" style="margin-top:12px">Correct the date</button>` : ''}
    ${a.given.map(givenRow).join('')}</section>`;
  return `<section class="card adv" aria-label="Advance"><div class="adv-h"><h3>Advance</h3>${can('edit') ? `<button class="btn small ghost" data-act="repayForm" data-id="${esc(w.id)}">Change</button>` : ''}</div>
    <p class="adv-left"><b>${M(a.debt)}</b> left to pay back${cents(back) ? ` of ${M(a.of)}` : ''}</p>
    ${cents(back) ? `<div class="adv-bar" role="img" aria-label="${M(back)} of ${M(a.of)} is paid back"><i style="width:${Math.max(2, Math.round(back / a.of * 100))}%"></i></div>` : ''}
    ${planHtml(a, w)}
    ${a.given.map(givenRow).join('')}</section>`;
}
async function repayForm(id) {
  const w = workerOf(id), a = w && advanceOf(w);
  if (!a || !await unlock('Enter the password to change how the advance is paid back.')) return;
  openSheet(`${head('Paying back the advance', 'out', `${w.name} · ${money(a.debt, w.cur)} left`)}
    <form data-form="repay" data-id="${esc(id)}">
      ${repayField(w, repayOf(id))}
      <div class="foot"><p class="err"></p><button class="btn out">Save</button></div>
    </form>`);
  refreshBack($('#sheet form'));
}
// kept on their latest advance, or on the employee when it was given before the app (it does not touch what was paid or signed)
function saveRepay(f) {
  const w = workerOf(f.dataset.id), a = latestAdvance(f.dataset.id), repay = repayFrom(f);
  if (!w) return closeSheet();
  if (repay === null) return formErr(f, 'repay', REPAY_ERR);
  const by = myName() || S.lastBy || '', key = a ? 'expenses' : 'workers', target = a || w;
  update({ [key]: S[key].map(x => (x.id === target.id ? { ...x, repay, editedAt: stampSec(), editedBy: by } : x)),
    log: logWith([['Edited', target.id, `${w.name}'s advance: ${repay ? `taken back at ${money(repay, w.cur)} a month` : 'all of it from the next salary'}`]], by) });
  toast('Saved ✓');
  workerDetail(w.id);
}

/* ---------- the profile photo, framed by hand in a circle ---------- */
// Owner, 23 Oct 2026: "adjust the profile photo of employees so that their face fits perfectly in the circle". The photo is
// kept whole, with the circle chosen (crop), so it can be moved again any time from the photo itself.
const profileField = (title, hint) => `<div class="fld photo-fld"><span>${title}</span>
  <label class="btn ghost">📷 Take or choose a photo<input type="file" name="photo" accept="image/*" hidden></label>
  <div class="framer round" hidden><canvas></canvas><i class="frame-guide"></i></div>
  <div class="framer-tools" hidden><b aria-hidden="true">−</b><input type="range" name="zoom" min="1" max="4" step="0.01" value="1" aria-label="Zoom the photo"><b aria-hidden="true">＋</b></div>
  <p class="muted framer-hint" hidden>${hint}</p>
  <p class="note reused-note" hidden>The photo as it is now: move or zoom it, or take another.</p></div>`;
const PROFILE_HINT = 'Move the photo with your finger and zoom in until the face fills the circle.';
async function profileSheet(id) {
  const w = workerOf(id), photo = latestFile(id, 'profile');
  if (!w) return;
  openSheet(`${head('Profile photo', '', w.name)}
    <form data-form="profile" data-id="${esc(id)}">
      ${profileField(photo ? 'Move it, zoom it, or take another' : 'A photo of their face', PROFILE_HINT)}
      <p class="err"></p>
      <button class="btn primary">Save the photo</button>
    </form>`); // × goes back to the employee (their page set where to go back to)
  if (!photo) return;
  const f = $('#sheet form');
  try { const blob = await fileBlob(photo.id); if (f.isConnected && !f._frame) await frameFile(f, blob, true, cropOf(photo)); }
  catch { if (f.isConnected && !f._frame) formErr(f, null, `The photo is not on this ${thisDevice()} yet (no internet?). Take a new one, or try again online.`); }
}
// the framed photo of a form, kept whole with its circle; false when no photo was framed
async function keepProfile(f, id) {
  const fr = f._frame;
  if (!fr || !fr.cw) return false;
  const p = await prepareFile(fr.file);
  await keepFile({ for: id, type: 'profile', name: p.name, mime: p.mime, crop: frameCrop(fr) }, p.data);
  return true;
}
async function saveProfile(f) {
  const id = f.dataset.id;
  if (!f._frame) return formErr(f, null, 'Take or choose a photo first.');
  const was = cropOf(latestFile(id, 'profile'));
  if (f._frame.reused && was && f._frame.cw && frameCrop(f._frame).every((n, i) => Math.abs(n - was[i]) < 0.002)) { workerDetail(id); return toast('Nothing changed'); } // not sent again for nothing
  try { await keepProfile(f, id); } catch (e) { return formErr(f, null, e.message); }
  workerDetail(id); toast('Profile photo saved ✓');
}

function workerForm(old) {
  const d = old || { cur: 'USD', start: today(), wage: '' };
  openSheet(`${head(old ? 'Edit employee' : 'New employee', '', old?.id)}
    <form data-form="worker" data-id="${esc(old?.id || '')}">
      ${textField('name', 'Full name', 'e.g. John Deng', d.name)}
      ${textField('job', 'Job', 'e.g. Mason, driver, guard', d.job)}
      <label class="fld"><span>Phone <em>(optional)</em></span><input name="phone" type="tel" value="${esc(d.phone)}" autocomplete="off" maxlength="30"></label>
      ${curChips(d.cur, 'Wage is paid in')}
      ${amountField(d.wage, d.cur, 'wage', 'Monthly wage')}
      <label class="fld"><span>Started work on</span><input type="date" name="start" value="${esc(d.start)}" max="${today()}" required></label>
      ${old ? paidBefore(old) : `
      <div class="oldpay" hidden>
        <div class="fld"><span>Has their salary been paid?</span><div class="curseg roles">
          <label class="opt-month"><input type="radio" name="cleared" value="month" checked><span><b>Yes, up to the end of last month</b><small class="lm"></small></span></label>
          <label><input type="radio" name="cleared" value="today"><span><b>Yes, up to today</b><small>Nothing is owed today</small></span></label>
          <label><input type="radio" name="cleared" value="part"><span><b>No, not fully</b><small>Type what has been paid since they started</small></span></label>
        </div></div>
        <label class="fld paidpart" hidden><span>Already paid since they started</span><div class="amt-in"><b class="cur-sym">${SYM[d.cur].trim()}</b><input name="paidSoFar" inputmode="decimal" placeholder="0" autocomplete="off"></div><small class="amt-preview"></small></label>
        <p class="note oldinfo"></p>
      </div>`}
      ${textField('idNo', 'National ID or passport number', '', d.idNo, false)}
      ${old ? '' : `<label class="fld"><span>Photo of the national ID or passport</span><input type="file" name="idphoto" accept="image/*,application/pdf" required></label>
      ${profileField('Profile photo <em>(optional — shown in the staff list)</em>', PROFILE_HINT)}`}
      ${byField()}${approvalNote(old)}
      <p class="err"></p>
      <button class="btn primary">${old ? saveLabel() : 'Add employee'}</button>
    </form>${datalists()}`);
  refreshOld($('#sheet form'));
}
// Where their salary starts to count (paid outside the app until then): an admin's to correct, and the office manager's to ask for in the
// first days (plain.js paidTillOpen; the sheet has the same rule). Never a way to record a salary: that is Pay salary
function paidBefore(w) {
  const till = can('edit') ? '' : paidTillOpen(w);
  if (!can('edit') && !till) return `<p class="note">Their salary counts from ${esc(fmtDate(w.clearedTo ? plusDays(w.clearedTo, 1) : w.start))}. Only an admin can change this.<br>Did you pay a salary? Tap <b>Pay salary</b> on ${esc(w.name)}'s page.</p>`;
  return `<fieldset class="paid-before"><legend>Paid before the app</legend><p class="hint">Only for wages paid outside the app. To record a salary paid now, use <b>Pay salary</b>: changing these makes no payment.${till ? `<br>You can correct this until ${esc(fmtDate(till))}. After that only an admin can.` : ''}</p>
      <label class="fld"><span>Salary cleared up to <em>(optional)</em></span><input type="date" name="clearedTo" value="${esc(w.clearedTo || '')}"></label>
      <label class="fld"><span>Before the app <em>(optional — owed to them, or put − for what was already paid)</em></span><input name="openingAmount" inputmode="decimal" value="${esc(w.openingAmount || '')}" placeholder="0" autocomplete="off"></label></fieldset>`;
}
// Started on an old date: was the salary paid up to the end of last month, up to today, or only partly?
function refreshOld(f) {
  const box = $('.oldpay', f);
  if (!box) return;
  const start = f.elements.start.value, t = today(), monthEnd = lastMonthEnd();
  box.hidden = !(DATE_RE.test(start) && start < t);
  if (box.hidden) return;
  const canMonth = start <= monthEnd;
  $('.opt-month', f).hidden = !canMonth;
  if (!canMonth && f.elements.cleared.value === 'month') $('[name=cleared][value=part]', f).checked = true; // started this month: usually not paid yet
  $('.lm', f).textContent = `${monthName(monthEnd.slice(0, 7))} and before are paid; wages count from 1 ${MONTHS[+t.slice(5, 7) - 1]}`;
  const choice = f.elements.cleared.value, wage = parseAmount(f.elements.wage.value) || 0, cur = formCur(f);
  $('.paidpart', f).hidden = choice !== 'part';
  const w = { id: 'new', wage, cur, start, status: 'active', ...(choice === 'month' ? { clearedTo: monthEnd } : choice === 'today' ? { clearedTo: t } : {}) };
  const earned = workerLedger(w, [], t).earned, paid = choice === 'part' ? parseAmount(f.elements.paidSoFar.value) || 0 : 0;
  $('.oldinfo', f).innerHTML = !wage ? 'Type the monthly wage to see what is owed.'
    : choice === 'part' ? `Earned since ${fmtDate(start)}: <b>${money(earned, cur)}</b><br>Already paid: <b>${money(paid, cur)}</b><br>Still to pay now: <b>${money(minus(earned, paid), cur)}</b>`
    : choice === 'month' ? `Still to pay now (this month so far): <b>${money(earned, cur)}</b>` : 'Nothing is owed today. Wages count again from tomorrow.';
}
async function saveWorker(f) {
  const v = Object.fromEntries(new FormData(f));
  const old = workerOf(f.dataset.id);
  const wage = parseAmount(v.wage), opening = String(v.openingAmount || '').replace(/[,\s$]/g, '');
  const rec = { name: clean(v.name), job: clean(v.job), phone: clean(v.phone), wage, cur: formCur(f), start: v.start, idNo: clean(v.idNo) };
  if (!rec.name) return formErr(f, 'name', 'Type their name');
  if (!rec.job) return formErr(f, 'job', 'Type their job');
  if (wage === null) return formErr(f, 'wage', 'Type the monthly wage, like 300');
  if (!DATE_RE.test(rec.start) || rec.start > today()) return formErr(f, 'start', 'Pick the day they started');
  if (old && rec.start > old.start) { // later than months already paid: those salaries would turn into an advance
    const early = salaryBefore({ ...old, start: rec.start }, S.expenses), months = joinAnd(early.months.map(monthName));
    if (early.sum > salaryBefore(old, S.expenses).sum) {
      if (!can('edit')) return formErr(f, 'start', `${old.name} was already paid for ${months}, so they started before this day. Were they away? Put the old date back and use “Days not worked” on their page.`);
      if (!await sure(`${old.name} was already paid ${money(early.sum, old.cur)} for ${months}.\n\nIf they start on ${fmtDate(rec.start)}, that salary will show as money paid ahead, to be taken off their next salaries.\n\nIf they were only away, press Cancel and use "Days not worked" on their page.`, 'Change the date anyway', true)) return;
    }
  }
  if (old && f.elements.clearedTo) { // shown to an admin, and to the office manager in the first days (paidBefore)
    if (!can('edit') && !paidTillOpen(old)) return formErr(f, 'clearedTo', 'Only an admin can change this now. Close the form and open it again for the rest.');
    rec.openingAmount = opening ? Math.round(Number(opening) * 100) / 100 : old.openingAmount === undefined ? undefined : 0; // an empty box that was empty is no change
    rec.clearedTo = DATE_RE.test(v.clearedTo || '') ? v.clearedTo : can('edit') ? undefined : ''; // '' travels with a request, undefined does not
    if (opening && !Number.isFinite(rec.openingAmount)) return formErr(f, 'openingAmount', 'Type a number, like 150 or −50');
    const was = ledgerOf(old).balance, now = ledgerOf({ ...old, ...rec }).balance;
    if ((!sameVal('clearedTo', old.clearedTo, rec.clearedTo) || !sameVal('openingAmount', old.openingAmount, rec.openingAmount)) && cents(now) < cents(was)
      && !await sure(`This marks ${money(Math.round((was - now) * 100) / 100, old.cur)} of ${old.name}'s salary as paid, with NO payment recorded in Accounts.\n\nIf the salary was paid now, press Cancel and use "Pay salary" instead.\n\nChange it anyway?`, 'Change it anyway', true)) return;
  } else if (!old) {
    if (!f.elements.idphoto.files[0]) return formErr(f, 'idphoto', 'Add a photo of their national ID or passport');
    const choice = $('.oldpay', f).hidden ? '' : v.cleared;
    if (choice === 'month') rec.clearedTo = lastMonthEnd();
    if (choice === 'today') rec.clearedTo = today();
    if (choice === 'part') {
      const paid = String(v.paidSoFar || '').trim() ? parseAmount(v.paidSoFar) : 0;
      if (paid === null) return formErr(f, 'paidSoFar', 'Type what has been paid, like 200 — or 0');
      if (paid) Object.assign(rec, { openingAmount: -paid, openingNote: 'Paid before the app' });
    }
  }
  const by = clean(v.by);
  if (!by) return formErr(f, 'by', 'Type your name');
  if (old) {
    const changes = diff(old, rec);
    if (!changes.length) { closeSheet(); return toast('Nothing changed'); }
    if (!can('edit')) return requestChange('W', old, rec, changes, by);
    update({ workers: S.workers.map(x => x.id === old.id ? { ...x, ...rec, editedAt: stampSec(), editedBy: by } : x), log: logWith([['Edited', old.id, changes.join(' ; ')]], by), lastBy: by });
    closeSheet(); render(); return toast('Changes saved ✓');
  }
  const [[id], seq] = nextIds('W', 1, S.seq);
  const extra = [rec.clearedTo && `salary cleared up to ${fmtDate(rec.clearedTo)}`, rec.openingAmount && beforeText(rec.openingAmount, rec.cur)].filter(Boolean).join(' · ');
  update({ workers: [...S.workers, { id, ...rec, status: 'active', by, createdAt: stampSec() }], seq, lastBy: by,
    log: logWith([['Employee', id, `${rec.name} added · ${rec.job} · ${money(wage, rec.cur)} a month from ${fmtDate(rec.start)}${extra ? ' · ' + extra : ''}`]], by) });
  try { const file = f.elements.idphoto.files[0], p = file && await prepareFile(file); if (p) await keepFile({ for: id, type: 'idphoto', name: p.name, mime: p.mime }, p.data); }
  catch (e) { await say(`${FILE_NAME.idphoto}: ${e.message}`); }
  try { await keepProfile(f, id); } catch (e) { await say(`${FILE_NAME.profile}: ${e.message}`); }
  render(); workerDetail(id); toast(`${rec.name} added ✓`);
}

// Days not worked: one day, or several days in a row; each comes off that month's wage at wage ÷ 30.
function absenceForm(id) {
  const w = workerOf(id);
  openSheet(`${head('Days not worked', 'out', w.name)}
    <form data-form="absence" data-id="${esc(id)}">
      <label class="fld"><span>Day not worked</span><input type="date" name="from" value="${today()}" min="${esc(w.start)}" max="${today()}" required></label>
      <label class="fld"><span>Until <em>(optional — for several days in a row)</em></span><input type="date" name="to" min="${esc(w.start)}" max="${today()}"></label>
      ${textField('note', 'Reason', 'e.g. Sick, absent, leave', '', false)}
      <p class="muted">Each day takes ${money(Math.round(w.wage / 30 * 100) / 100, w.cur)} off that month's wage.</p>
      ${byField()}
      <p class="err"></p>
      <button class="btn out">Save</button>
    </form>${datalists()}`);
}
// the dates from one day to another (both included)
function datesBetween(a, b) { const out = []; for (let d = a; d <= b && out.length < 62; d = dayAfter(d)) out.push(d); return out; }
// Record days not worked for someone; days already recorded are skipped. Returns how many were added, or an error.
function addAbsences(w, from, to, note, by) {
  if (!DATE_RE.test(from) || from < w.start || from > today()) return 'Pick a day between their start and today';
  if (to && (!DATE_RE.test(to) || to < from || to > today())) return 'The last day must be after the first, and not after today';
  const days = datesBetween(from, to || from);
  if (days.length > 31) return 'At most 31 days at once';
  if (w.left && days.some(d => d > w.left)) return `They left on ${fmtDate(w.left)}`;
  if (w.clearedTo && from <= w.clearedTo) return `Their salary is cleared up to ${fmtDate(w.clearedTo)}: days before that don't change the pay`;
  const have = new Set(absencesOf(w.id).map(a => a.date)), fresh = days.filter(d => !have.has(d));
  if (!fresh.length) return 'Already recorded';
  const [ids, seq] = nextIds('A', fresh.length, S.seq), at = stampSec();
  const span = fresh.length === 1 ? fmtDate(fresh[0]) : `${fmtDate(fresh[0])} – ${fmtDate(fresh[fresh.length - 1])} (${fresh.length} days)`;
  update({ absences: [...S.absences, ...fresh.map((date, i) => ({ id: ids[i], worker: w.id, date, note, by, createdAt: at }))], seq, lastBy: by,
    log: logWith([['Days not worked', w.id, `${w.name}: ${span}${note ? ' · ' + note : ''}`]], by) });
  return fresh.length;
}
function saveAbsence(f) {
  const w = workerOf(f.dataset.id), v = Object.fromEntries(new FormData(f)), by = clean(v.by);
  if (!by) return formErr(f, 'by', 'Type your name');
  const n = addAbsences(w, v.from, v.to, clean(v.note), by);
  if (typeof n === 'string') return formErr(f, 'from', n);
  closeSheet(); render(); toast(`✓ ${n} day${n === 1 ? '' : 's'} not worked recorded for ${w.name}`);
}
function absenceSheet(id) {
  const a = S.absences.find(x => x.id === id), w = a && workerOf(a.worker);
  if (!a) return;
  openSheet(`${head('Day not worked', 'out', w ? w.name : a.worker)}
    <div class="dbig out">${esc(fmtDay(a.date))}</div>
    ${waitingNote(id)}
    <dl class="facts">${[['Reason', a.note], ['Recorded by', a.by], ['Recorded', a.createdAt && fmtAbs(String(a.createdAt).slice(0, 16))], ['Comes off', w && `${money(Math.round(w.wage / 30 * 100) / 100, w.cur)} from ${monthName(a.date.slice(0, 7))}`]].filter(x => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${can('delete') ? `<button class="btn danger" data-act="del" data-kind="A" data-id="${esc(id)}">🗑 Delete — they did work 🔒</button>` : can('suggest') && !waitingFor(id).length ? `<button class="btn danger" data-act="askDelete" data-kind="A" data-id="${esc(id)}">🗑 Ask to delete 🔒</button>` : ''}`);
}

// Someone leaves: an admin records it (the office manager asks), then their final settlement is paid.
function leftForm(id) {
  const w = workerOf(id);
  openSheet(`${head(`${w.name} has left`, 'out', w.id)}
    <form data-form="left" data-id="${esc(id)}">
      <label class="fld"><span>Last day of work</span><input type="date" name="left" value="${today()}" required></label>
      <p class="muted">Their wage is counted up to this day. Then pay the final settlement.</p>
      ${byField()}${can('edit') ? '' : '<p class="note">An admin approves this first.</p>'}
      <p class="err"></p>
      <button class="btn out">${can('edit') ? 'Save' : 'Send for approval'}</button>
    </form>${datalists()}`);
}
function saveLeft(f) {
  const w = workerOf(f.dataset.id), left = f.elements.left.value, by = clean(f.elements.by.value);
  if (!DATE_RE.test(left) || left < w.start) return formErr(f, 'left', 'Pick a day on or after they started');
  if (!by) return formErr(f, 'by', 'Type your name');
  const rec = { status: 'left', left }, changes = [`Status: Working → Left on ${fmtDate(left)}`];
  if (!can('edit')) return requestChange('W', w, rec, changes, by);
  update({ workers: S.workers.map(x => x.id === w.id ? { ...x, ...rec, editedAt: stampSec(), editedBy: by } : x), log: logWith([['Left', w.id, `${w.name} left on ${fmtDate(left)}`]], by), lastBy: by });
  render(); settleWorker(w.id);
}
// Someone who left: still owed something → pay it (that slip is the full final statement); nothing owed → the signed statement.
function settleWorker(id) {
  if (ledgerOf(workerOf(id)).balance > 0.004) return payForm(id, 'settlement');
  finalSheet(id);
}
function finalSheet(id) {
  const w = workerOf(id), l = ledgerOf(w);
  openSheet(`${head('Final settlement', 'in', w.name)}
    <p class="note">${l.balance < -0.004 ? `${esc(w.name)} was paid ${money(-l.balance, l.cur)} more than they earned. The statement shows it as owed by them.` : `Every wage is paid. ${esc(w.name)} signs that they received everything up to ${fmtDate(w.left || today())}.`}</p>
    <form data-form="final" data-id="${esc(id)}">
      ${sigField(w.name)}
      ${photoField(w.name)}
      ${brandNote()}${mySigField()}
      ${checkedField()}
      <p class="err"></p>
      <button class="btn in">Make the final settlement (PDF)</button>
    </form>`);
  sigPad($('#sheet canvas.sig'));
  showMySigField();
}
async function saveFinal(f) {
  const w = workerOf(f.dataset.id), cv = $('canvas.sig', f);
  if (!cv.dataset.ink) return formErr(f, null, 'Please ask them to sign in the box first.');
  const btn = $('button.btn', f);
  btn.disabled = true; $('.err', f).textContent = 'Making the PDF…';
  try {
    const spec = workerStatementSpec(w, { final: true, no: statementNo(), sig: cv, photo: framedPhoto(f) }), mine = await approvalFrom(f);
    const st = { ...spec, approval: mine, preparedSign: mine && spec.preparedBy === mine.name ? mine : null, checkedBy: checkedFrom(f), check: newCheck() };
    const blob = await renderStatement(st), name = `${st.no} ${fileSafe(w.name)} final settlement.pdf`;
    await keepFile({ for: w.id, type: 'statement', no: st.no, name, mime: 'application/pdf', check: st.check }, await blob.arrayBuffer());
    await keepTakenPhoto(f, w.id, st.no);
    update({ log: logWith([['Final settlement', w.id, `${w.name}: final settlement statement ${st.no} signed`]]) });
    readySheet(st.title, st.no, blob, name);
  } catch (e) { btn.disabled = false; formErr(f, null, e.message); }
}
// Everything about one employee: wages month by month, every payment with its voucher number, and the balance.
// docs = voucher numbers not saved yet (the settlement slip being made right now)
function workerStatementSpec(w, { final = false, no, sig = null, photo = null, date = today(), docs = {} } = {}) {
  const l = ledgerOf(w), M = n => slipMoney(n, w.cur), end = w.status === 'left' && w.left ? w.left : today();
  const pays = live(S.expenses).filter(e => e.worker === w.id).sort(byAt);
  const settled = Math.abs(l.balance) < 0.005;
  return {
    title: final ? 'FINAL SETTLEMENT' : 'STATEMENT OF ACCOUNT', no, date: fmtDate(date), stampDate: date.split('-').reverse().join('-'),
    info: [['Employee', `${w.name}${w.job ? ` · ${w.job}` : ''}`], ['Employee no.', w.id], ['Started', fmtDate(w.start)], [w.status === 'left' ? 'Last day of work' : 'Up to', fmtDate(end)],
      ['Monthly wage', `${M(w.wage)} (30-day month)`], w.clearedTo ? ['Salary cleared up to', fmtDate(w.clearedTo)] : ['ID / passport no.', w.idNo || '—']],
    sections: [
      { title: 'Wages earned', cols: [{ h: 'Month', w: 330 }, { h: 'Days worked', w: 480 }, { h: 'Earned', w: 250, right: true }],
        rows: l.months.map(m => { const offs = dayList(absencesOf(w.id, m.month)); return [monthName(m.month), `${m.days - m.daysOff} of ${m.days}${m.daysOff ? ` (${m.daysOff} not worked${offs ? `: ${offs}` : ''})` : ''}`, M(m.earned)]; }), total: ['Total earned', M(l.earned)] },
      { title: 'Payments', cols: [{ h: 'Date', w: 170 }, { h: 'Voucher / ref', w: 200 }, { h: 'Details', w: 440 }, { h: 'Paid', w: 250, right: true }],
        rows: pays.map(e => { const c = inWage(e, w.cur); return [fmtDate(e.at.slice(0, 10)), docs[e.id] || docNo(e.id) || e.id, `${e.reason}${e.cur !== w.cur ? ` · ${slipMoney(e.amount, e.cur)}${e.rate ? ` at ${plain(e.rate)}` : ''}` : ''}`, c === null ? 'no rate' : M(c / 100)]; }),
        total: ['Total paid', M(l.paid)] },
    ],
    // the tables already total what was earned and paid: here only what is outside them, and the balance
    summary: [...(l.opening ? [[l.opening > 0 ? 'Owed from before the app' : 'Paid before the app', M(Math.abs(l.opening))]] : []),
      [l.balance >= 0 ? 'Balance due to the employee' : 'Paid ahead (owed by the employee)', M(Math.abs(l.balance)), true]],
    verdict: settled ? { text: final ? 'FULLY SETTLED — ALL WAGES PAID' : 'FULLY PAID UP TO DATE', good: true } : l.balance > 0 ? { text: `BALANCE DUE ${M(l.balance)}`, good: false } : { text: `OWED BY THE EMPLOYEE ${M(-l.balance)}`, good: false },
    sign: final ? { label: 'Received in full and final settlement', name: w.name, sig, photo } : null,
    preparedBy: myName() || S.lastBy || '', ref: w.id,
  };
}
function workerStatement(id) { const w = workerOf(id), st = workerStatementSpec(w, { no: statementNo() }); shareStatement(st, `${st.no} ${fileSafe(w.name)}.pdf`); }

/* paying an employee: salary for a month, an advance, or the final settlement */
function monthsOf(w) {
  const out = [], last = today().slice(0, 7);
  for (let m = w.start.slice(0, 7); m <= last && out.length < 240; m = nextMonth(m)) out.push(m);
  return out.reverse().slice(0, 24);
}
// the month most likely being paid: last month if it hasn't had a salary yet, otherwise this month
function payMonth(w) {
  const ms = monthsOf(w), paid = new Set(live(S.expenses).filter(e => e.worker === w.id && e.pay === 'salary').map(e => e.month));
  return ms.find((m, i) => i === 1 && !paid.has(m)) || ms[0];
}
// what is still owed for work up to the end of that month (the days not worked recorded for it are already off)
function owedFor(w, month) {
  return ledgerOf(w, month ? [today(), `${month}-31`].sort()[0] : today());
}
// An advance taken back a little each month (owner, 1 Nov 2026): the most that comes off one month's salary, set when the advance is
// given (0: all of it from the next salary, as before). The latest advance that says decides, for all they still owe; a new
// advance starts with the plan already there, so an advance typed in a hurry never changes it by itself.
const latestAdvance = id => live(S.expenses).filter(e => e.worker === id && e.pay === 'advance').sort(byAt).pop();
const repayOf = id => { const a = live(S.expenses).filter(e => e.worker === id && e.pay === 'advance' && Number.isFinite(e.repay) && e.repay >= 0).sort(byAt).pop(); return (a || workerOf(id) || {}).repay || 0; }; // on the employee: an advance from before the app
// the plan to keep on a new advance: what was typed, or 0 when the box was emptied while there was a plan (nothing when there never was)
const planFields = (id, repay) => (repay || repayOf(id) ? { repay } : {});
// a month's salary with the plan applied (calc.js salaryDue), in the wage's money: pay, debt (advance owed as the month starts),
// back (what comes off it now), left (owed after paying `pay`), repay; skip = a payment left out (a slip shows what was due before it);
// whole = the whole month, as if worked to its end (what is due when the month in progress ends)
function dueFor(w, month, skip = '', whole = false) {
  const all = live(S.expenses).filter(e => e.worker === w.id && e.id !== skip), at = whole ? `${month}-31` : [today(), `${month}-31`].sort()[0];
  const owed = upTo => cents(workerLedger(w, all, upTo, S.absences).balance);
  const paidMonth = all.filter(e => e.pay === 'salary' && e.month === month).reduce((t, e) => t + (inWage(e, w.cur) || 0), 0);
  const repay = repayOf(w.id), d = salaryDue(owed(at), owed(dayBefore(`${month}-01`)), paidMonth, cents(repay));
  return { pay: d.pay / 100, debt: d.debt / 100, back: d.back / 100, left: d.left / 100, repay };
}
// an amount in the wage's money, whatever the payment itself is made in
const wageIn = (name, cur, val, label) => `<label class="fld wage-fld"><span>${label}</span><span class="wage-in"><b>${cur === 'USD' ? '$' : esc(cur)}</b><input name="${name}" inputmode="decimal" placeholder="0" value="${val ? esc(plain(val)) : ''}" autocomplete="off"></span></label>`;
// How an advance is paid back: all from the next salary, or a little each month; what that means shows underneath as it is typed.
// w = the employee (null: not chosen yet)
const repayField = (w, val = '') => `<div class="fld back"><span>How is it paid back?</span>
  <div class="segs pair"><label><input type="radio" name="backHow" value="once" ${val ? '' : 'checked'}><span>From next salary</span></label><label><input type="radio" name="backHow" value="month" ${val ? 'checked' : ''}><span>A little each month</span></label></div>
  <div class="back-m" ${val ? '' : 'hidden'}>${wageIn('repay', w ? w.cur : 'USD', val, 'Taken off each month')}</div><div class="back-plan"></div></div>`;
// the plan typed in a form: 0 = all from the next salary, null when no amount is typed for each month
const repayFrom = f => { if (!f.elements.backHow || f.elements.backHow.value !== 'month') return 0; const n = parseAmount(f.elements.repay.value); return n && n > 0 ? n : null; };
const REPAY_ERR = 'Type how much comes off each month, like 100';
// in the three forms that hold it: a new advance, a payment linked as one, and a change of the plan
function refreshBack(f, t) {
  const link = f.dataset.form === 'empAdvance', w = workerOf(link ? f.elements.worker.value : f.dataset.id), box = $('.back-m', f), month = f.elements.backHow.value === 'month';
  box.hidden = !month;
  if (month && t && t.name === 'backHow') f.elements.repay.focus();
  if (w) $('.wage-in b', box).textContent = w.cur === 'USD' ? '$' : w.cur;
  const r = link ? S.expenses.find(x => x.id === f.dataset.id) : f.dataset.form === 'pay' ? { cur: formCur(f), amount: parseAmount(f.elements.amount.value) || 0, rate: rateFrom(f, formCur(f)) } : null;
  const extra = r && w ? (inWage(r, w.cur) || 0) / 100 : 0, repay = repayFrom(f), a = w && repay !== null && (extra || !r) && advanceOf(w, extra, repay);
  $('.back-plan', f).innerHTML = a ? planHtml(a, w) : '';
}
// the salary of a month before anything comes off for an advance, and that advance
const beforeBack = d => (cents(d.pay) + cents(d.back)) / 100;
// what the form says will be paid, in the wage's money; null when nothing (or no rate) is typed
function typedInWage(f, w) { const amount = parseAmount(f.elements.amount.value), c = amount === null ? null : inWage({ cur: formCur(f), amount, rate: rateFrom(f, formCur(f)) }, w.cur); return c === null ? null : c / 100; }
function payInfo(f) {
  const w = workerOf(f.dataset.id), pay = f.dataset.pay, M = n => esc(money(n, w.cur));
  if (pay === 'advance') {
    const used = advancesUsd(live(S.expenses).filter(e => e.worker === w.id), today().slice(0, 7)), old = advanceOf(w);
    return `${old ? `${esc(w.name)} still has <b>${M(old.debt)}</b> to pay back from before.<br>` : ''}Given this month: <b>${money(used, 'USD')}</b>. Above ${money(ADVANCE_LIMIT_USD, 'USD')} a month an admin decides.`;
  }
  const month = f.elements.month ? f.elements.month.value : '', l = owedFor(w, month);
  if (!month) return `Still to pay ${esc(w.name)}: <b>${M(l.balance)}</b>`;
  const m = l.months.find(x => x.month === month) || { days: 0, daysOff: 0, earned: 0 }, offs = absencesOf(w.id, month), d = dueFor(w, month), due = beforeBack(d), typed = typedInWage(f, w);
  const other = minus(due, m.earned), off = d.debt ? offNow(f, d) : 0, rest = minus(minus(due, off), typed === null ? minus(due, off) : typed);
  const row = (t, v, sub = '', cls = '') => `<div class="${cls}"><dt>${t}${sub ? `<small>${sub}</small>` : ''}</dt><dd>${v}</dd></div>`;
  return `<dl class="pay-sum">${row(`Salary for ${monthName(month)}`, M(m.earned), `${m.days - m.daysOff} of ${m.days} days${offs.length ? `, not worked: ${esc(dayList(offs))}` : ''}${month === today().slice(0, 7) ? ', up to today' : ''}`)}
    ${cents(other) > 0 ? row('Earlier months still unpaid', `+ ${M(other)}`) : cents(other) < 0 ? row('Already paid', `− ${M(-other)}`) : ''}
    ${d.debt ? row('For the advance', `− ${M(off)}`, `${M(minus(d.debt, off))} left after this`) : ''}
    ${row('To pay', M(minus(due, off)), '', 'pay-tot')}
    ${cents(rest) > 0 ? row('Still to pay after this', M(rest), '', 'pay-rest') : cents(rest) < 0 ? row('More than is due', M(-rest), 'It becomes an advance and comes off the next salary', 'pay-rest') : ''}</dl>`;
}
// what comes off for the advance now: what the box says, never more than is owed or than the salary gives
const offNow = (f, d) => Math.min(d.debt, beforeBack(d), Math.max(0, parseAmount(f.elements.back.value) || 0));
function payForm(id, pay, approval) {
  const w = workerOf(id), appr = approval && approvedAdvances(id).find(c => c.id === approval);
  const month = pay === 'salary' ? payMonth(w) : '';
  const suggested = appr ? +appr.after.amount : pay === 'advance' ? '' : pay === 'salary' ? dueFor(w, month).pay : Math.max(0, owedFor(w, month).balance);
  const cur = appr ? appr.after.cur : w.cur;
  const title = { salary: 'Pay salary', advance: 'Give an advance', settlement: 'Final settlement' }[pay];
  openSheet(`${head(title, 'out', w.name)}
    <form data-form="pay" data-id="${esc(id)}" data-pay="${pay}" data-approval="${esc(appr ? appr.id : '')}">
      ${pay === 'salary' ? `<label class="fld"><span>For the month of</span><select name="month">${monthsOf(w).map(m => `<option value="${m}" ${m === month ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>
      <div class="fld"><span>Days not worked that month <em>(${money(Math.round(w.wage / 30 * 100) / 100, w.cur)} a day comes off)</em></span>
        <div class="addoff"><input type="date" name="offDate" min="${esc(w.start)}" max="${today()}" aria-label="Day not worked"><button type="button" class="btn small ghost" data-act="addOffHere">＋ Add this day</button></div></div>` : ''}
      ${pay === 'salary' ? `<div class="back-now" hidden>${wageIn('back', w.cur, '', 'Take off for the advance this month')}<small class="back-hint muted"></small></div>` : ''}
      <div class="note payinfo"></div>
      ${appr ? `<input type="hidden" name="cur" value="${esc(cur)}"><p class="muted">Approved by ${esc(appr.decidedBy)}: ${money(+appr.after.amount, cur)}</p>` : curChips(cur, 'Paid in')}
      ${amountField(suggested, cur)}
      ${rateField(cur)}
      ${pay === 'advance' ? repayField(w, appr && appr.repay !== undefined ? appr.repay : repayOf(w.id)) : ''}
      ${accountChips(S.lastMode || 'Cash', 'Paid from')}
      ${byField()}
      <p class="err"></p>
      <button class="btn out">Save, then sign the slip</button>
    </form>${datalists()}`);
  refreshPay($('#sheet form'));
}
function refreshPay(f, t) {
  const w = workerOf(f.dataset.id), by = t ? t.name : 'month';
  if (f.dataset.pay === 'salary') {
    const d = dueFor(w, f.elements.month.value), box = f.elements.back, amt = f.elements.amount;
    $('.back-now', f).hidden = !d.debt;
    $('.back-hint', f).textContent = d.debt ? `${d.repay ? `${money(d.repay, w.cur)} a month was agreed. ` : ''}Type 0 to take nothing off this month.` : '';
    if (by === 'month' || by === 'offDate') box.value = d.back ? plain(d.back) : '';
    if (by === 'back') delete f.dataset.typed;
    if (by === 'amount') { const v = typedInWage(f, w); if (d.debt && v !== null && cents(v) > cents(minus(beforeBack(d), offNow(f, d)))) box.value = plain(Math.max(0, minus(beforeBack(d), v))) || '0'; } // paying more: less comes off
    if (!f.dataset.typed && ['month', 'offDate', 'back', 'cur', 'rate'].includes(by)) { // the amount follows until they type their own, in the money it is paid in
      const cur = formCur(f), rate = rateFrom(f, cur), v = inCur({ cur: w.cur, amount: minus(beforeBack(d), offNow(f, d)), rate: rate || rateNow() }, cur, rate);
      amt.value = v ? Math.round(v * (cur === 'SSP' ? 1 : 100)) / (cur === 'SSP' ? 1 : 100) : '';
      refreshAmount(amt);
    }
  }
  $('.payinfo', f).innerHTML = payInfo(f);
  if (f.elements.backHow) refreshBack(f, t);
}
// a day not worked added straight from the salary screen
function addOffHere(b) {
  const f = b.closest('form'), w = workerOf(f.dataset.id), d = f.elements.offDate.value;
  const by = clean(f.elements.by.value) || myName() || S.lastBy || '';
  const n = addAbsences(w, d, '', '', by);
  if (typeof n === 'string') return formErr(f, 'offDate', n);
  if (d.slice(0, 7) !== f.elements.month.value) toast(`Recorded for ${monthName(d.slice(0, 7))} — another month`);
  f.elements.offDate.value = '';
  $('.err', f).textContent = '';
  refreshPay(f, f.elements.offDate);
}
// an advance of several months of wages is often typed in the wrong money: said before it is saved ('' = ordinary)
function manyMonths(w, amount, cur, rate) {
  const inWage = inCur({ amount, cur, rate: rate || rateNow() }, w.cur, rate || rateNow()), months = inWage !== null && w.wage > 0 ? inWage / w.wage : 0;
  return months > MANY_MONTHS ? { months, says: `${money(amount, cur)} is ${plain(Math.round(months))} months of ${w.name}'s salary (${money(w.wage, w.cur)} a month).` } : null;
}
async function savePay(f) {
  const w = workerOf(f.dataset.id), pay = f.dataset.pay, v = Object.fromEntries(new FormData(f)), month = pay === 'salary' ? v.month : '';
  let amount = parseAmount(v.amount), cur = formCur(f), rate = rateFrom(f, cur), many = pay === 'advance' && !f.dataset.approval && amount && manyMonths(w, amount, cur, rate);
  if (amount === null) return formErr(f, 'amount', 'Type the amount paid, like 250');
  if (rate === null) return formErr(f, 'rate', RATE_ERR);
  const repay = pay === 'advance' ? repayFrom(f) : 0;
  if (repay === null) return formErr(f, 'repay', REPAY_ERR);
  const by = clean(v.by);
  if (!by) return formErr(f, 'by', 'Type your name');
  if (!can('edit')) { // dollars or pounds? asked here as on every other payment (right.js)
    const typed = cur, right = await rightMoney([{ cur, amount, rate, paidTo: w.name, reason: PAY_REASON[pay](month), at: stamp(), mode: v.mode, worker: w.id }], null, { why: many ? many.says : '' });
    if (!right) return;
    [{ cur, amount, rate }] = right;
    if (cur !== typed) { many = many && manyMonths(w, amount, cur, rate); if (!f.dataset.approval) { setCur(f, cur); f.elements.rate.value = rate; } }
    else if (many && many.months <= 12) many = null; // said and answered in that question
  }
  const appr = f.dataset.approval && approvedAdvances(w.id).find(c => c.id === f.dataset.approval);
  if (pay === 'advance' && !appr) {
    const other = cur === 'USD' ? 'SSP' : 'USD';
    if (many && many.months > 12 && !can('edit')) return formErr(f, 'amount', `${many.says} If you meant ${other} ${plain(amount)}, change "Paid in" to ${other}. An advance this large is given by an admin.`);
    if (many && !await sure(`${many.says}\n\nIf you meant ${other} ${plain(amount)}, press Cancel and change "Paid in" to ${other}.\n\nIs ${money(amount, cur)} right?`, 'The amount is right')) return;
    const used = advancesUsd(live(S.expenses).filter(e => e.worker === w.id), today().slice(0, 7));
    const usd = cur === 'USD' ? amount : amount / rate;
    if (cents(used + usd) > cents(ADVANCE_LIMIT_USD)) {
      if (!can('edit')) return askAdvance(w, amount, cur, by, repay);
      if (!await sure(`This is more than the ${money(ADVANCE_LIMIT_USD, 'USD')} a month limit (${money(used, 'USD')} given this month already).\n\nGive it anyway?`, 'Give it anyway')) return;
    }
  }
  if (appr && (cur !== appr.after.cur || amount > +appr.after.amount)) return formErr(f, 'amount', cur !== appr.after.cur ? `The admin approved ${money(+appr.after.amount, appr.after.cur)}. If it should be in ${cur}, ask again for it in ${cur}.` : `The admin approved ${money(+appr.after.amount, appr.after.cur)} — not more.`);
  const now = pay === 'salary' && dueFor(w, month), owes = now && now.debt ? now : null;
  const rec = { cur, amount, rate, paidTo: w.name, reason: PAY_REASON[pay](month), location: '', project: '', mode: v.mode || 'Cash', ...dateFrom({}),
    worker: w.id, pay, ...(month ? { month } : {}), ...(appr ? { approval: appr.id } : {}), ...(pay === 'advance' ? planFields(w.id, repay) : {}), ...(owes ? { back: offNow(f, owes) } : {}) }; // back: what came off for an advance (the slip says it)
  const [[id], seq] = nextIds('E', 1, S.seq);
  update({ expenses: [...S.expenses, { id, ...rec, by, createdAt: stampSec(), batch: null }], seq, lastBy: by, lastMode: rec.mode, ...(rate ? { lastRate: rate } : {}) });
  render(); toast(`Saved ✓ ${money(amount, cur)} to ${w.name}`);
  slipSheet('E', id);
}
// above the monthly limit, the office manager asks an admin first
function askAdvance(w, amount, cur, by, repay = 0) {
  const [[id], seq] = nextIds('C', 1, S.seq);
  const text = `Advance of ${money(amount, cur)} to ${w.name} — more than the ${money(ADVANCE_LIMIT_USD, 'USD')} a month limit${repay ? ` · taken back at ${money(repay, w.cur)} a month` : ''}`;
  update({ // the plan rides beside the request (after holds only the amount: what the sheet checks)
    changes: [...S.changes, { id, kind: 'W', target: w.id, action: 'advance', before: {}, after: { amount, cur }, ...planFields(w.id, repay), text, by, at: stamp(), createdAt: stampSec(), status: 'waiting' }], seq,
    log: logWith([['Advance asked', w.id, `${text} — waiting for an admin`]], by), lastBy: by,
  });
  closeSheet(); render(); toast('Sent to an admin ✓ You can give it once they approve.');
}

// What a salary slip shows: how the amount due was reached, from the payment and the employee's account.
function payslipSpec(r) {
  const w = workerOf(r.worker) || { id: r.worker || '', name: r.paidTo, wage: 0, cur: r.cur, start: r.at.slice(0, 10) };
  const M = n => slipMoney(n, w.cur), round2 = n => Math.round(n * 100) / 100, lines = [];
  const paidNow = inWage(r, w.cur); // this payment in the wage's currency (cents), or null without a rate
  // the account up to the end of the month paid (salary), the last day (settlement) or today (advance), this payment included
  const end = r.pay === 'salary' && r.month ? [today(), `${r.month}-31`].sort()[0] : r.pay === 'settlement' && w.left ? w.left : today();
  const upTo = ledgerOf(w, end), due = paidNow === null ? null : round2(upTo.balance + paidNow / 100);
  const after = { t: upTo.balance >= 0 ? 'Balance after this payment' : 'Paid ahead after this payment', v: M(Math.abs(upTo.balance)), muted: true };
  if (r.pay === 'salary' && r.month) {
    const m = upTo.months.find(x => x.month === r.month) || { days: 0, daysOff: 0, earned: 0 };
    lines.push({ t: 'Monthly wage (30-day month)', v: M(w.wage) });
    if (m.days < 30) lines.push({ t: `Pay for ${m.days} days (wage ÷ 30 × ${m.days})`, v: M(round2(w.wage * m.days / 30)) });
    const offs = dayList(absencesOf(w.id, r.month));
    if (m.daysOff) lines.push({ t: `Less ${m.daysOff} day${m.daysOff === 1 ? '' : 's'} not worked${offs ? `: ${offs}` : ''}`, v: `−${M(round2(w.wage * m.days / 30) - m.earned)}` });
    lines.push({ t: `Earned for ${monthName(r.month)}`, v: M(m.earned), strong: true });
    // an advance being paid back: what was due before this payment, and what came off for it
    const plan = due === null ? null : dueFor(w, r.month, r.id), whole = plan ? beforeBack(plan) : 0;
    const back = plan && plan.debt ? Math.min(plan.debt, r.back === undefined ? plan.back : r.back, Math.max(0, minus(whole, paidNow / 100))) : 0, owing = back ? { due: minus(whole, back), back } : null;
    if (owing) lines.push({ t: 'Less for the advance', v: `−${M(owing.back)}` });
    const shown = owing ? owing.due : due, other = shown === null ? 0 : round2(shown - m.earned + (owing ? owing.back : 0));
    if (other) lines.push({ t: other > 0 ? 'Earlier months still unpaid' : 'Less advances and earlier payments', v: `${other > 0 ? '+' : '−'}${M(Math.abs(other))}` });
    if (shown !== null) lines.push({ t: `Total due to end of ${MON[+r.month.slice(5, 7) - 1]} ${r.month.slice(0, 4)}`, v: M(shown), strong: true });
  } else if (r.pay === 'advance') {
    lines.push({ t: 'Advance on salary', v: slipMoney(r.amount, r.cur) });
    if (r.repay > 0) lines.push({ t: 'Taken back from salary', v: `${M(r.repay)} a month` });
  }
  else if (due !== null) lines.push({ t: `Total due up to the last day of work${w.left ? `, ${fmtDate(w.left)}` : ''}`, v: M(due), strong: true });
  lines.push(r.pay === 'salary' && upTo.balance < 0 && live(S.expenses).some(e => e.worker === w.id && e.pay === 'advance') ? { ...after, t: 'Advance left to pay back after this payment' } : after); // a month's salary settled: what is left is the advance
  const salary = r.pay === 'salary';
  return { title: SLIP_TITLE[r.pay] || SLIP_TITLE.voucher, party: ['Employee', `${w.name}${w.job ? ` · ${w.job}` : ''}`], when: [salary ? 'Pay period' : 'Date', salary ? monthName(r.month) : slipDay(r)],
    forLabel: salary ? 'Pay details' : 'Being payment for', lines,
    extra: [...(salary ? [['Paid on', slipDay(r)]] : []), ['Paid from', accountOf(r.mode)], ...rateRow(r), ['Employee no.', w.id]], signLabel: 'Received by', signName: w.name };
}
