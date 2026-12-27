/* ---------- approvals an admin can understand (owner, 15 Nov 2026) ---------- */
// A request that only names the boxes it changes is approved without being understood: a new "salary cleared up to" date marks salary
// as paid with no payment, an advance typed in the wrong money looks like any other. Each request says, worked out from the entry
// itself and the books as they stand: what changes (now → would become), what that means in money, and what to check when it is
// unusual. A decision can be undone for 14 days, and an admin can read what everyone did, day by day.
const NO_VALUE = ['rate', 'clearedTo', 'openingAmount', 'left', 'value']; // empty = the box is not there at all
const UNDO_DAYS = 14, MANY_MONTHS = 3; // an advance above 3 months of wage is called out
const KIND_NAME = { E: 'payment', R: 'money received', T: 'cash ↔ bank move', P: 'project', W: 'employee', A: 'day not worked' };
// SSP for 1 dollar today: what was typed on this phone since it last synced, else the company's newest (it knows all that was sent)
let rateMemo = {};
const rateNow = () => {
  if (rateMemo.of !== S) {
    const unsent = new Set(S.dirty), added = l => live(l).filter(x => unsent.has(x.id) && !(x.id in (S.base || {})) && !x.manualDate);
    const typed = unsent.size ? [...added(S.expenses), ...added(S.credits), ...added(S.exchanges).map(x => ({ ...x, rate: xRate(x) }))].filter(x => x.rate > 0).sort(byAt).pop() : null;
    rateMemo = { of: S, rate: (typed && typed.rate) || (S.link && S.link.rate) || S.lastRate || (live(S.expenses).filter(e => e.rate > 0).pop() || {}).rate || 0 };
  }
  return rateMemo.rate;
};
const firstName = n => String(n || 'them').trim().split(/\s+/)[0];
const owedWord = (v, cur) => (v < 0 ? `paid ${money(-v, cur)} ahead` : money(v, cur)); // what is owed, or how far ahead they were paid

// the boxes a request changes: what each says now and what it would say
function changeRows(c, r) {
  if (!r || c.action) return [];
  const next = { ...r, ...editPart(c) };
  if (c.kind === 'P') return changeLines(c, r).map(t => { const m = t.match(/^(.*?): (.*) → (.*)$/); return m ? { k: '', label: m[1], was: m[2], will: m[3] } : { k: '', label: t, was: '', will: '' }; });
  return Object.keys(LABELS).filter(k => k in next && !sameVal(k, r[k], next[k])).map(k => ({ k, label: LABELS[k], was: showVal(k, r), will: showVal(k, next) }));
}
// what the entry said when the request was approved (was); older approvals kept only what it said when it was asked (before)
const oldValues = c => ({ ...c.before, ...c.was });
// the same for a request already decided: from what it kept of before and after (the entry itself has moved on)
function decidedRows(c, r) {
  if (c.action || !r) return [];
  const after = editPart(c), was = oldValues(c);
  return Object.keys(after).filter(k => LABELS[k] && !sameVal(k, was[k], after[k])).map(k => ({ k, label: LABELS[k], was: showVal(k, { ...r, [k]: was[k] }), will: showVal(k, { ...r, ...after }) }));
}
// what approving would do, in money and plain words (means), and what to check first (warn)
function changeMeans(c, r) {
  const means = [], warn = [], who = firstName(c.by);
  let owed = null; // what the company owes an employee, before and after
  if (!r) return { means, warn, owed };
  const next = { ...r, ...editPart(c) }, changed = k => !sameVal(k, r[k], next[k]);
  if (c.kind === 'W' && c.action === 'advance') {
    const amt = +c.after.amount, cur = c.after.cur, rate = rateNow(), inWage = inCur({ amount: amt, cur, rate }, r.cur, rate), months = inWage !== null && r.wage > 0 ? inWage / r.wage : 0;
    if (months >= 1 && months <= MANY_MONTHS) means.push(`That is ${plain(Math.round(months * 10) / 10)} times their monthly wage.`);
    const a = inWage === null ? null : advanceOf(r, inWage, c.repay || 0);
    if (a) means.push(`${a.debt > inWage ? `With what they still owe, ${money(a.debt, r.cur)} to pay back. ` : ''}Their ${monthName(a.month)} salary would be ${money(a.plan[0].gets, r.cur)} instead of ${money(a.due, r.cur)}. ${planSays(a, r).text}`);
    if (months > MANY_MONTHS) warn.push(`That is ${plain(Math.round(months))} months of salary in one advance.`, cur === 'USD' && rate ? `If ${who} meant SSP ${plain(amt)}, that is only about ${money(Math.round(amt / rate * 100) / 100, 'USD')}. Reject this and ask for it again in SSP.` : 'Check the amount, and whether it is in dollars or pounds.');
  } else if (c.kind === 'W' && c.action === 'delete') {
    means.push(`${r.name} is removed from the employees. Payments already made to them stay in Accounts.`);
  } else if (c.kind === 'W') {
    const early = salaryBefore(next, S.expenses), a = ledgerOf(r).balance, b = ledgerOf(next).balance, drop = Math.round((a - b) * 100) / 100;
    if (cents(a) !== cents(b) || r.cur !== next.cur) owed = { label: 'Salary owed today', was: owedWord(a, r.cur), will: owedWord(b, next.cur) };
    if (changed('clearedTo') || changed('openingAmount')) {
      if (drop > 0) warn.push(`${money(drop, r.cur)} of salary would no longer be owed.`, ...(marksPaid(c) ? tellAsk(c).more : ['No salary payment was recorded with this.']));
      else if (drop < 0) warn.push(`${money(-drop, r.cur)} more salary would be owed to ${r.name}.`);
    }
    if (changed('wage')) means.push('The new wage counts for all the salary not yet paid, not only from today.');
    else if (changed('start') && drop > 0) warn.push(`${money(drop, r.cur)} of salary would no longer be owed: the days before ${fmtDate(next.start)} would not count as worked.`, ...(early.sum ? [`${money(early.sum, r.cur)} already paid as salary for ${joinAnd(early.months.map(monthName))} would show as paid ahead, and come off the next salaries.`, `If ${r.name} was only away, reject this and ask ${who} to use “Days not worked”.`] : [`Check the day ${r.name} really started.`]));
    if (changed('start')) means.push(`Salary would count from ${fmtDate(next.start)}.`);
    if (changed('status') || changed('left')) means.push(next.status === 'left' ? `${r.name} stops earning${next.left ? ` after ${fmtDate(next.left)}` : ''}.` : `${r.name} is working again and earns salary.`);
  } else if (c.kind === 'E' || c.kind === 'R') {
    const out = c.kind === 'E', w = r.worker && workerOf(r.worker);
    if (c.action === 'delete') {
      means.push(out ? `The payment is removed: ${money(r.amount, r.cur)} goes back into ${accountOf(r.mode)}.` : `The money received is removed: ${accountOf(r.mode)} goes down by ${money(r.amount, r.cur)}.`);
      if (w) warn.push(`It is ${w.name}'s ${r.pay || 'pay'}: without it, that ${money(r.amount, r.cur)} counts as not paid to them.`);
    } else {
      const odd = out && (changed('cur') || changed('amount')) && doubtOf(next); // it would look like the wrong money (right.js)
      if (odd) warn.push(`It would look like the wrong money. ${doubtWhy(next, odd)}`);
      if (changed('cur')) warn.push(`It changes from ${CUR_WORD[r.cur]} to ${CUR_WORD[next.cur]}.`);
      else if (changed('amount')) {
        const d = Math.round((next.amount - r.amount) * 100) / 100, up = d > 0;
        means.push(`${money(Math.abs(d), r.cur)} ${up ? 'more' : 'less'} ${out ? 'spent' : 'received'}: ${accountOf(next.mode)} goes ${up === out ? 'down' : 'up'} by that much.`);
        if (r.amount > 0 && (next.amount / r.amount >= 5 || next.amount / r.amount <= 0.2)) warn.push(`The amount becomes ${plain(Math.round(next.amount / r.amount * 10) / 10)} times what it was. Check it against the receipt.`);
      }
      if (signedPapers(r.id).length && signedFacts(c.kind, r) !== signedFacts(c.kind, next)) means.push(`Its signed ${out ? 'voucher' : 'receipt'} says ${money(r.amount, r.cur)}${out ? ` to ${r.paidTo}` : ''}, so it is cancelled. A new one is needed.`);
      if (changed('mode') && accountOf(r.mode) !== accountOf(next.mode)) means.push(`${accountOf(r.mode)} goes ${out ? 'up' : 'down'} and ${accountOf(next.mode)} goes ${out ? 'down' : 'up'} by ${money(next.amount, next.cur)}.`);
      if (changed('at')) {
        const days = Math.round((Date.parse(next.at.slice(0, 10)) - Date.parse(r.at.slice(0, 10))) / 864e5);
        if (r.at.slice(0, 7) !== next.at.slice(0, 7)) means.push(`It moves from ${monthName(r.at.slice(0, 7))} to ${monthName(next.at.slice(0, 7))}: each month's total changes.`);
        else if (days) means.push(`It moves ${plural(Math.abs(days), 'day')} ${days < 0 ? 'earlier' : 'later'}.`);
        if (Math.abs(days) > 31) warn.push(`The date moves ${plural(Math.abs(days), 'day')}. Check the year and the month.`);
      }
      if (changed('project')) means.push(`It counts for ${projName(next.project)} instead of ${projName(r.project)}.`);
      if (w && (changed('amount') || changed('cur'))) warn.push(`It is ${w.name}'s ${r.pay || 'pay'}: what they are still owed changes with it.`);
    }
  } else if (c.kind === 'T') {
    means.push(c.action === 'delete' ? `The move is removed: ${money(r.amount, r.cur)} goes back from ${r.to} to ${r.from}.` : 'Cash and Bank change by the difference; nothing is spent or received.');
  } else if (c.kind === 'A') {
    const w = workerOf(r.worker);
    if (w) means.push(c.action === 'delete' ? `The day counts as worked again: ${w.name} earns ${money(Math.round(w.wage / 30 * 100) / 100, w.cur)} more.` : 'The day not worked moves: it may fall in another month\'s salary.');
  } else if (c.kind === 'P' && c.action === 'delete') means.push('The project is removed. It must have no entries left.');
  return { means, warn, owed };
}

// dollars instead of pounds: the two full figures, not "SSP → USD"
const moneyRow = (c, r, rows) => (c.kind !== 'W' && rows.some(x => x.k === 'cur') ? [{ label: LABELS.amount, was: money(r.amount, r.cur), will: money({ ...r, ...editPart(c) }.amount, { ...r, ...editPart(c) }.cur) }, ...rows.filter(x => x.k !== 'cur' && x.k !== 'amount')] : rows);
const askRows = rows => (rows.length ? `<div class="ask-table">${rows.map(x => `<div class="ask-r"><span class="ask-l">${esc(x.label)}</span><span class="ask-was">${esc(x.was)}</span><i aria-label="becomes">→</i><b class="ask-will">${esc(x.will)}</b></div>`).join('')}</div>` : '');
const openAttrs = (k, id) => (['E', 'R', 'T'].includes(k) ? `data-act="open" data-kind="${k}" data-id="${esc(id)}"` : k === 'W' ? `data-act="openWorker" data-id="${esc(id)}"` : k === 'P' ? `data-act="openProject" data-id="${esc(id)}"` : '');
// what they want, in one sentence (plain.js); the boxes that change stand under it, so they are not read out as well
const askHead = (c, r, rows) => (rows.length && !marksPaid(c) ? `${firstName(c.by)} wants to ${changeWish(c.kind, r, [])}.` : tellAsk(c).t);
// the entry it is about: what the sentence does not say yet
const askAbout = (k, r) => (k === 'W' ? [r.job, `${money(r.wage, r.cur)} a month`] : r.at ? [fmtDate(r.at.slice(0, 10)), r.mode && accountOf(r.mode), r.project && projName(r.project), r.location, k !== 'E' && r.note] : []).filter(Boolean).join(' · ') || `See the ${KIND_NAME[k]}`;
// one request waiting for an admin
function changeCard(c) {
  const r = targetOf(c), gone = !r || r.deleted, rows = gone ? [] : changeRows(c, r), { means, warn, owed } = gone ? { means: [], warn: [] } : changeMeans(c, r);
  // the entry was changed by someone else after this request: show it so the admin looks first
  const moved = r && Object.keys(c.before || {}).some(f => !sameVal(f, r[f], c.before[f]));
  const open = r && openAttrs(c.kind, c.target), id = esc(c.id), alarm = gone ? ['This entry was deleted. The change can only be rejected.'] : !c.action && !rows.length ? ['It changes nothing: reject it.'] : [...warn, ...(moved ? ['The entry was changed after this was asked. Look at it first.'] : [])];
  const reject = `<button class="btn ghost" data-act="decide" data-id="${id}" data-ok="">Reject</button>`, ask = r && canAsk() && c.uid ? `<button class="btn ghost" data-act="ask" data-kind="${esc(c.kind)}" data-id="${esc(c.target)}" data-to="${esc(c.uid)}">Ask ${esc(firstName(c.by))}</button>` : '';
  const yes = alarm.length ? `<button class="link" data-act="decide" data-id="${id}" data-ok="1" ${gone ? 'disabled' : ''}>Approve anyway</button>` : `<button class="btn primary" data-act="decide" data-id="${id}" data-ok="1">Approve</button>`;
  return `<section class="card pad ask-card">
    <div class="ask-top"><span class="ava" aria-hidden="true">${esc(initials(c.by))}</span><span><b>${esc(c.by)}</b><small>${esc(fmtWhen(c.at))}</small></span></div>
    <h3 class="ask-title">${esc(askHead(c, r, rows))}</h3>
    ${r ? (open ? `<button type="button" class="ask-entry" ${open}>${esc(askAbout(c.kind, r))}</button>` : '') : `<p class="muted">${esc(c.target)}</p>`}
    ${askRows([...moneyRow(c, r, rows), ...(owed ? [owed] : [])])}
    ${means.length ? `<div class="ask-means">${means.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
    ${alarm.length ? `<div class="ask-warn"><span class="ntile warn">${ico('warn')}</span><div>${alarm.map(t => `<p>${esc(t)}</p>`).join('')}</div></div>` : ''}
    <div class="ask-btns">${reject}${ask}${yes}</div>
  </section>`;
}
// the requests of one person together; a word when they all change the same thing (four "cleared up to" at once)
function askGroups(list) {
  const who = [...new Set(list.map(c => c.by))];
  return who.map(by => {
    const mine = list.filter(c => c.by === by), keys = mine.map(c => (c.action || changeRows(c, targetOf(c)).map(x => x.label).join(' + ')));
    const same = mine.length > 1 && keys[0] && keys.every(k => k === keys[0]) && !mine[0].action;
    return `${same ? `<p class="note">All ${mine.length} from ${esc(firstName(by))} change the same thing: <b>${esc(keys[0])}</b>. Read one carefully, the rest are alike.</p>` : ''}${mine.map(changeCard).join('')}`;
  }).join('');
}

/* decided in the last days, with a way back */
const recentDecided = () => (S.changes || []).filter(c => c.status !== 'waiting' && String(c.decidedAt || '') >= plusDays(today(), -UNDO_DAYS)).sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt)));
// can it be undone as it stands? '' = yes; else why not
function undoBlock(c, r) {
  if (c.status !== 'approved') return 'Rejected: nothing changed.';
  if (c.undone) return `Undone by ${c.undoneBy || 'an admin'}, ${fmtAbs(c.undone)}.`;
  if (!r) return `The entry is no longer on this ${thisDevice()}.`;
  if (c.action === 'advance') return live(S.expenses).some(e => e.approval === c.id) ? 'The advance was given: change or delete that payment instead.' : '';
  if (c.action === 'delete') return r.deleted ? '' : 'It has been brought back already.';
  if (r.deleted) return 'The entry was deleted since.';
  if (c.kind === 'P' && 'value' in editPart(c) && !oldValues(c).value) return 'The project value before was not kept with the request: open the project and type it.';
  return Object.entries(editPart(c)).every(([k, v]) => sameVal(k, r[k], v)) ? '' : 'The entry was changed again since: open it to see how it stands.';
}
function decidedCard(c) {
  const r = targetOf(c), block = undoBlock(c, r), open = r && !r.deleted && openAttrs(c.kind, c.target);
  const state = c.undone ? 'Undone' : c.status === 'approved' ? 'Approved' : 'Rejected', on = c.status === 'approved' && !c.undone, said = `${firstName(c.by)} asked to ${r ? askWish(c) : 'change an entry'}.`;
  return `<section class="done-card"><span class="ntile ${on ? 'in' : 'quiet'}">${ico(on ? 'tick' : c.undone ? 'undo' : 'no')}</span><div>
    ${open ? `<button type="button" class="done-t" ${open}>${esc(said)}</button>` : `<p class="done-t">${esc(said)}</p>`}
    <small>${esc(`${state} by ${(c.undone && c.undoneBy) || c.decidedBy || 'an admin'}, ${fmtWhen(c.undone || c.decidedAt)}`)}</small>
    ${c.why ? `<small>Reason: ${esc(c.why)}</small>` : ''}${block && on ? `<small>${esc(block)}</small>` : ''}
    ${block ? '' : `<button class="btn small ghost" data-act="undoChange" data-id="${esc(c.id)}">${ico('undo')} Undo</button>`}</div></section>`;
}
async function undoChange(id) {
  const c = S.changes.find(x => x.id === id), r = c && targetOf(c);
  if (!c || undoBlock(c, r)) return approvalsSheet();
  const rows = decidedRows(c, r), what = c.action === 'delete' ? `Bring back: ${whatIs(c.kind, r)}` : c.action === 'advance' ? `Withdraw the approval of ${money(+c.after.amount, c.after.cur)} for ${r.name}` : rows.map(x => `${x.label}: ${x.will} → ${x.was}`).join(' ; ');
  if (!await unlock('Enter the password to undo an approved change.')) return;
  if (!await sure(`Undo this?\n\n${whatIs(c.kind, r)}\n${what}`, 'Undo it')) return;
  // looked at again: a sync may have changed it while the question was open
  const now = S.changes.find(x => x.id === id), block = now ? undoBlock(now, targetOf(now)) : `The request is no longer on this ${thisDevice()}.`;
  if (block) { await say(`Not undone.\n\n${block}`); return approvalsSheet(); }
  const me = myName() || S.lastBy || 'Admin', key = KIND_KEY[c.kind], at = stampSec(), by = `${me} (undid ${c.by}'s change)`, was = oldValues(c);
  const back = x => (c.action === 'delete' ? (({ deleted: _d, deletedBy: _b, ...rest }) => ({ ...rest, editedAt: at, editedBy: by }))(x)
    : { ...x, ...Object.fromEntries(Object.keys(editPart(c)).map(k => [k, was[k] === '' && NO_VALUE.includes(k) ? undefined : was[k]])), editedAt: at, editedBy: by });
  update({
    changes: S.changes.map(x => (x.id === id ? { ...x, ...(c.action === 'advance' ? { status: 'rejected', why: 'Approval withdrawn' } : {}), undone: at, undoneBy: me } : x)),
    ...(c.action === 'advance' ? {} : { [key]: S[key].map(x => (x.id === c.target ? back(x) : x)) }),
    log: logWith([['Undone', c.target, `${what} — ${c.by}'s change, approved by ${c.decidedBy || 'an admin'}`]], me),
  });
  revivePapers([c.target]);
  render(); approvalsSheet(); toast('Undone ✓ It is as it was before');
}

/* what everyone did, day by day, each thing in a plain sentence (plain.js) */
function activitySheet(days = 7) {
  openSheet(`${head('What everyone did', '', 'Newest first')}
    <div class="seg" role="tablist">${[2, 7, 30].map(d => `<button role="tab" data-act="activity" data-days="${d}" class="${d === days ? 'on' : ''}" aria-selected="${d === days}">${d} days</button>`).join('')}</div>
    ${activityHtml(days)}`);
  comeBack(() => activitySheet(days));
}
// the face shows once for what one person did in a row; a tap opens the entry, where this phone still has it
function activityHtml(days, max = 150) {
  const list = deeds(days, max), byDay = new Map();
  if (!list.length) return `<div class="nempty"><span class="ntile">${ico('people')}</span><b>Nothing yet</b><p>What the others enter, change or ask shows here.</p></div>`;
  list.forEach(x => { const d = String(x.at).slice(0, 10); byDay.set(d, [...(byDay.get(d) || []), x]); });
  return [...byDay].map(([d, l]) => `<h3 class="subh">${esc(fmtDay(d))}</h3><div class="tline">${l.map((x, i) => {
    const there = (S[KIND_KEY[x.k]] || []).some(r => r.id === x.id && !r.deleted && !r.stub), open = there && (openAttrs(x.k, x.id) || (OPEN_ACT[x.k] && `data-act="${OPEN_ACT[x.k]}" data-id="${esc(x.id)}"`)), same = i && l[i - 1].by === x.by;
    return `<${open ? `button type="button" ${open}` : 'div'} class="deed ${x.tone === 'warn' ? 'warn' : ''}">${same ? '<span class="deed-dot" aria-hidden="true"></span>' : `<span class="ava">${esc(initials(x.by))}</span>`}<span class="ntx" data-raw><span>${esc(x.t)}</span>${x.more.length ? `<small>${esc(x.more.join(' '))}</small>` : ''}</span><time>${esc(fmtTime(x.at))}</time></${open ? 'button' : 'div'}>`; }).join('')}</div>`).join('');
}
