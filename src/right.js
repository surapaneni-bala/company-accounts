/* ---------- the right money (owner, 23 Dec 2026) ---------- */
// A payment form that stays on dollars from the payment before saves pounds as dollars. So a new payment starts with no money
// chosen: the app chooses what such payments are usually made in (calc.js moneyHabits) and says so, or the person taps one. Before
// saving, a payment that looks like the other money (curDoubt), a large one, or one the cash or bank does not have is asked about
// once. What is already in the books and looks wrong is listed, to put right in one tap.
const BIG_USD = 5000, STAFF_USD = 1000, WRONG_DAYS = 90; // asked about before saving: an admin's payment from BIG_USD, anyone else's in dollars from STAFF_USD
const CUR_WORD = { USD: 'dollars', SSP: 'pounds' };
let habitMemo = {};
const habits = () => { if (habitMemo.of !== S.expenses) habitMemo = { of: S.expenses, h: moneyHabits(S.expenses, rateNow()) }; return habitMemo.h; };
const doubtOf = e => curDoubt(e, habits(), rateNow());
// SSP for 1 dollar on a day: what was typed on the payment nearest to it
function rateOn(date) {
  const days = x => Math.abs(Date.parse(x.at.slice(0, 10)) - Date.parse(date));
  const near = live(S.expenses).filter(e => e.cur === 'SSP' && e.rate > 0).sort((a, b) => days(a) - days(b))[0];
  return (near && near.rate) || rateNow();
}
const aboutAs = (amount, cur, rate) => (rate > 0 ? (cur !== 'SSP' ? money(Math.round(amount * rate), 'SSP') : amount / rate < 0.01 ? 'less than 1 cent' : money(Math.round(amount / rate * 100) / 100, 'USD')) : '');
const inWords = (amount, cur) => amountInWords(amount, cur).replace(/ only$/, '');
// payments in the other money: the same numbers, pounds with their own day's rate
const inMoney = (recs, to) => recs.map(r => ({ ...r, cur: to, rate: to === 'SSP' ? r.rate || rateOn(r.at.slice(0, 10)) : undefined }));
// what several payments of one money are worth in the other
const aboutSum = recs => { const l = recs.map(r => ({ ...r, rate: r.rate || rateOn(r.at.slice(0, 10)) })), usd = l.every(r => r.cur === 'USD');
  return l.every(r => r.rate > 0) ? aboutAs(l.reduce((t, r) => t + (usd ? r.amount * r.rate : r.amount / r.rate), 0), recs[0].cur, 1) : ''; };
const habitSays = (e, d) => `${d.by === 'why' ? `Payments for “${e.reason}”` : d.by === 'who' ? `Payments to ${e.paidTo}` : 'Day wages'} are ${d.usual === null && d.like ? 'never this large' : `normally made in ${CUR_WORD[d.other]}${d.usual ? `, about ${money(d.usual, d.other)}` : ''}`}.`;
function doubtWhy(e, d) {
  const now = aboutAs(e.amount, e.cur, e.rate || rateNow());
  return d.by === 'tiny' ? `${money(e.amount, 'SSP')} is worth ${now.startsWith('less') ? '' : 'only about '}${now}.` : `${habitSays(e, d)} In ${CUR_WORD[e.cur]} this is about ${now}.`;
}
const askFigure = (sum, what, ...lines) => `<div class="ask-fig"><b>${esc(sum)}</b><span>${esc(what)}</span></div>${lines.filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('')}`;
const paidWhat = recs => (recs.length > 1 ? `in ${recs.length} payments` : `to ${recs[0].paidTo} for ${recs[0].reason}`);
// "Pounds, not dollars?" — or, to someone who is not an admin, "You are paying in US dollars. Is that right?" (staff). One form is one
// money, so the answer is for every payment on it → true: the other money, false: as typed, null: back to the form. The likely answer
// comes first. why: one more thing to say about the amount
function askMoney(recs, odd, staff, why) {
  const [a] = recs, [e, d] = odd[0] || [], many = recs.length > 1, to = a.cur === 'USD' ? 'SSP' : 'USD', other = inMoney(recs, to), was = sumText(recs), will = sumText(other), about = l => { const t = aboutSum(l); return t && !t.startsWith('less') ? `about ${t}` : t; };
  const mixed = d && other.some((r, i) => doubtOf(r) && !doubtOf(recs[i])), likely = d && !mixed && (to === 'SSP' || d.usual !== null); // a very small amount may only be typed short
  const swap = staff ? [true, 'No, it is SSP', [will, about(other)].filter(Boolean).join(', ')] : [true, will, about(other)], keep = staff ? [false, 'Yes, US dollars', was] : [false, `It really is ${was}`, about(recs)], back = [null, 'Go back'];
  const reason = d && `${many ? `${e.paidTo}, ${money(e.amount, e.cur)}: ` : ''}${d.by === 'tiny' ? doubtWhy(e, d) : habitSays(e, d)}`;
  return askBox({
    text: staff ? 'You are paying in US dollars. Is that right?' : likely ? (to === 'SSP' ? 'Pounds, not dollars?' : 'Dollars, not pounds?') : 'Is the amount right?',
    html: askFigure(was, paidWhat(recs), `${[inWords(total(recs), a.cur), about(recs)].filter(Boolean).join(', ')}.`, reason, why,
      mixed ? `Others on this list look right in ${CUR_WORD[a.cur]}. One list is one money: go back and save them as two.` : many && 'The answer is for all of them together.'),
    choices: d && !likely ? [[null, 'Go back and check', '', 'primary'], keep, swap] : d ? [[...swap, 'primary'], keep, back] : [[...keep, 'primary'], swap, back] });
}
// pounds without a rate (none in the books yet): asked for, as the form may not show the box
async function withRate(recs) {
  if (recs.every(r => r.cur !== 'SSP' || r.rate > 0)) return recs;
  const t = await askText('How many SSP make 1 US dollar?\n\nThe books have no rate yet.', '', 'Use this rate'), rate = t && parseAmount(t);
  if (t && !rate) await say(RATE_ERR);
  return rate ? recs.map(r => (r.cur === 'SSP' && !r.rate ? { ...r, rate } : r)) : null;
}
// payments about to be saved, in one money → the same, or all in the other money; null = go back to the form. was: the payment being
// edited; wages: from the daily wages sheet, always in pounds (it asks about the amount itself); why: see askMoney
async function rightMoney(recs, was, { wages = false, why = '' } = {}) {
  if (was && was.cur === recs[0].cur && was.amount === recs[0].amount) return recs;
  const odd = wages ? [] : recs.map(r => [r, doubtOf(r)]).filter(([, d]) => d), staff = !can('edit') && recs[0].cur === 'USD' && total(recs) >= STAFF_USD;
  let out = recs, kept = false;
  if (odd.length || staff) {
    const swap = await askMoney(recs, odd, staff, why);
    if (swap === null) return null;
    kept = !swap;
    out = swap ? inMoney(recs, recs[0].cur === 'USD' ? 'SSP' : 'USD') : recs.map(r => (doubtOf(r) ? { ...r, curOk: can('edit') ? 'admin' : 'user' } : r));
  }
  out = await withRate(out);
  if (!out || (was && was.cur === out[0].cur && was.amount >= out[0].amount)) return out;
  const usd = out.reduce((t, r) => t + (toUsd(r.amount, r.cur, r.rate) || 0), 0), [a] = out, from = accountOf(a.mode), sum = sumText(out);
  const had = can('money') && !was && !(signedIn() && !showMoney && !isUnlocked()) ? balances()[a.cur][from] : -1, left = minus(had, total(out)), short = had >= 0 && left < 0;
  if ((usd >= BIG_USD && !kept) || short) { // a figure just confirmed is not asked about again
    return await askBox({ text: `Is ${sum} right?`, html: askFigure(sum, paidWhat(out), `${inWords(total(out), a.cur)}, from ${from}.`, short && `The books have ${money(had, a.cur)} in ${from}. This takes it to ${money(left, a.cur)}.`),
      choices: [[true, 'Yes, it is right', '', 'primary'], [null, 'Go back']] }) ? out : null;
  }
  return out;
}

/* the payment form: who and what for first, so the app knows the usual money */
const payeesOften = () => {
  const m = new Map(), since = plusDays(today(), -60), me = myUid();
  live(S.expenses).filter(e => !e.worker && !e.regular && e.at >= since && (!me || e.uid === me)).forEach(e => { const k = payKey(e.paidTo), x = m.get(k) || { n: 0, at: '' }; m.set(k, { n: x.n + 1, name: e.at >= x.at ? e.paidTo : x.name, at: e.at > x.at ? e.at : x.at }); });
  return [...m.values()].filter(x => x.n > 1).sort((a, b) => b.n - a.n || b.at.localeCompare(a.at)).slice(0, 8).map(x => x.name);
};
const payeeChips = () => { const l = payeesOften(); return l.length ? `<div class="quick" aria-label="Paid often">${l.map(n => `<button type="button" data-act="payee" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''; };
const lastPaid = (who, why) => live(S.expenses).filter(e => !e.worker && payKey(e.paidTo) === payKey(who) && (!why || payKey(e.reason) === payKey(why))).sort((a, b) => byAt(b, a))[0];
// a payee chosen from the row of names: the rest is filled in as last time (never the amount: it is offered, not assumed)
function fillPayee(b) {
  const f = b.closest('form'), e = lastPaid(b.dataset.n), el = f.elements;
  el.paidTo.value = b.dataset.n;
  if (e) {
    if (!el.reason.value) el.reason.value = e.reason;
    if (e.location) el.location.value = e.location;
    if (el.project && [...(el.project.options || [])].some(o => o.value === (e.project || ''))) el.project.value = e.project || '';
  }
  refreshHabit(f); el.amount.focus();
}
function setCur(f, cur) {
  const r = $(`input[name=cur][value="${cur}"]`, f);
  if (r) { r.checked = true; return r.dispatchEvent(new Event('change', { bubbles: true })); }
  $$('input[name=cur]', f).forEach(x => (x.checked = false)); $$('.cur-sym', f).forEach(x => (x.textContent = '')); $$('.ratef', f).forEach(l => { l.hidden = true; $('input', l).required = false; }); $$('.amt-in input', f).forEach(refreshAmount);
}
document.addEventListener('click', e => { if (e.isTrusted && e.target.name === 'cur' && e.target.form) e.target.form.dataset.curSet = '1'; }); // tapping the one the app chose is choosing it
// what such payments are usually made in: chosen unless the person has chosen, with the last amount one tap away
function refreshHabit(f) {
  const out = $('.cur-hint', f), who = f.elements.paidTo.value, why = f.elements.reason.value;
  if (!out || f.dataset.id) return;
  const h = habits(), g = [[h.why.get(payKey(why)), `“${clean(why)}”`], [h.who.get(payKey(who)), clean(who)], [WAGE_RE.test(why) ? h.wage : null, 'Day wages']].find(([x]) => x && x.length >= HABIT_MIN);
  const ssp = g ? g[0].filter(x => x.cur === 'SSP').length / g[0].length : .5, cur = ssp >= .85 ? 'SSP' : ssp <= .15 ? 'USD' : '', now = formCur(f);
  if (now && now !== f.dataset.curAuto) f.dataset.curSet = '1'; // the person's, or the one the form was opened with: the app leaves it
  if (!f.dataset.curSet && now !== cur) setCur(f, f.dataset.curAuto = cur); // the app's own choice goes when it no longer fits
  const last = (who || why) && (lastPaid(who, why) || (who && lastPaid(who)));
  out.innerHTML = `${cur ? `${esc(g[1])} ${g[1] === 'Day wages' ? 'are' : 'is'} usually paid in <b>${cur}</b>.` : ''}${last ? ` <button type="button" class="use-last" data-act="useLast" data-a="${last.amount}" data-c="${last.cur}">Last time ${esc(money(last.amount, last.cur))}</button>` : ''}`;
}
function useLast(b) {
  const f = b.closest('form');
  f.dataset.curSet = '1'; setCur(f, b.dataset.c);
  f.elements.amount.value = b.dataset.a; refreshAmount(f.elements.amount);
}

/* already in the books */
let wrongMemo = {};
function wrongMoney() {
  const who = (session && session.user && session.user.id) || '';
  if (wrongMemo.of !== S.expenses || wrongMemo.ch !== S.changes || wrongMemo.who !== who) {
    const since = plusDays(today(), -WRONG_DAYS), list = accountsE().filter(e => e.at >= since && e.curOk !== 'admin' && !(e.curOk && !can('edit')) && !waitingFor(e.id).length && !e.worker);
    wrongMemo = { who, of: S.expenses, ch: S.changes, list: list.map(e => ({ e, d: doubtOf(e) })).filter(x => x.d) };
  }
  return wrongMemo.list;
}
const wrongSum = l => sumText(l.map(x => x.e));
const wrongLine = () => { const l = wrongMoney(); return l.length ? `<button class="bal-warn" data-act="wrongMoney">${ico('warn')}<span>${esc(wrongSum(l))} of this looks entered in the wrong money</span><b>Check</b></button>` : ''; };
const shownMoney = (id, m) => { const e = S.expenses.find(x => x.id === id); return !!e && !e.deleted && money(e.amount, e.cur) === m; }; // still as it was on the screen
const signedPapers = id => filesFor(id).filter(f => SIGNED_TYPES.includes(f.type) && !f.cancelled);
// after an Undo the signed papers the change cancelled are good again (one already stamped in Drive: by the button on the payment)
const revivePapers = ids => ids.map(uncancellable).filter(f => f && !f.stamped && !outbox.some(o => o.id === f.id)).forEach(f => patchFile(f, { cancelled: undefined, cancelledBy: undefined, was: undefined }));
function wrongSheet() {
  const all = wrongMoney();
  if (!all.length) return closeSheet();
  const to = all[0].d.other, l = all.filter(x => x.d.other === to), one = l.length === 1, signed = can('edit') ? l.filter(x => signedPapers(x.e.id).length).length : 0;
  openSheet(`${head('Dollars or pounds?', '', `${plural(l.length, 'payment')} to check`)}
    <p class="hint">${esc(doubtWhy(l[0].e, l[0].d))} Untick any that ${one ? 'is' : 'are'} right as ${one ? 'it is' : 'they are'}.</p>
    <form data-form="wrongMoney" data-to="${to}"><div class="card list inset">${l.map(({ e }) => `<label class="fix-cur"><input type="checkbox" name="id" value="${esc(e.id)}" data-m="${esc(money(e.amount, e.cur))}" checked><span class="fix-w"><b>${esc(e.paidTo)}</b><small>${esc([e.reason, fmtDay(e.at.slice(0, 10)), e.by && `by ${e.by}`].filter(Boolean).join(' · '))}</small></span>
      <span class="fix-a"><s>${esc(money(e.amount, e.cur))}</s><b>${esc(money(e.amount, to))}</b></span></label>`).join('')}</div>
      ${signed ? `<p class="note">${signed === 1 ? (one ? 'It has' : 'One has') : `${signed} have`} a signed voucher. The voucher says the old amount, so it is cancelled: make a new one from the payment.</p>` : ''}
      <p class="err"></p><button class="btn primary">${can('edit') ? 'Change' : 'Ask an admin to change'} ${one ? 'it' : 'the ticked ones'} to ${to}</button>
      ${can('edit') ? `<button type="button" class="btn ghost" data-act="moneyRight" style="margin-top:10px">${one ? 'It is right as it is' : 'All of them are right as they are'}</button>` : ''}</form>`);
  comeBack(wrongSheet);
}
// the payments on the screen as [id, money shown], or null (and the list again) when one of them was changed by someone since
async function stillShown(l) {
  if (l.every(([id, m]) => shownMoney(id, m))) return true;
  await say('One of these was changed a moment ago, on another phone.\n\nHere is the list as it is now.'); wrongMemo = {}; wrongSheet();
  return false;
}
const listed = (sel, f) => $$(sel, f).map(x => [x.value, x.dataset.m]);
async function saveWrongMoney(f) {
  const l = listed('[name=id]:checked', f), ids = l.map(([id]) => id), to = f.dataset.to;
  if (!ids.length) return formErr(f, null, 'Tick at least one.');
  if ((can('edit') && !await unlock('Enter the password to correct these payments.')) || !await stillShown(l)) return;
  const by = myName() || S.lastBy || '', at = stampSec(), was = S.expenses.filter(e => ids.includes(e.id)), fixed = e => ({ cur: to, rate: to === 'SSP' ? rateOn(e.at.slice(0, 10)) : undefined });
  if (!can('edit')) {
    let seq = S.seq; const reqs = was.map(e => { let i; [[i], seq] = nextIds('C', 1, seq); const after = { ...Object.fromEntries(EDITABLE.E.map(k => [k, e[k]]).filter(([, v]) => v !== undefined)), ...fixed(e) }; return { id: i, kind: 'E', target: e.id, before: { ...Object.fromEntries(Object.keys(after).map(k => [k, e[k] ?? ''])) }, after, text: diff(e, { ...e, ...fixed(e) }).join(' ; '), by, at: stamp(), createdAt: at, status: 'waiting' }; });
    update({ changes: [...S.changes, ...reqs], seq, log: logWith(reqs.map(c => ['Change asked', c.target, `${c.text} — waiting for an admin`]), by) });
    wrongMemo = {}; closeSheet(); render(); return toast('Sent for approval ✓');
  }
  // next: an entry → what it becomes, or null to leave it
  const put = next => {
    const now = new Map(S.expenses.map(e => [e.id, ids.includes(e.id) && next(e)]).filter(([, n]) => n));
    update({ expenses: S.expenses.map(e => (now.has(e.id) ? { ...e, ...now.get(e.id), editedAt: stampSec(), editedBy: by } : e)), log: logWith(S.expenses.filter(e => now.has(e.id)).map(e => ['Edited', e.id, diff(e, { ...e, ...now.get(e.id) }).join(' ; ')]), by) });
    wrongMemo = {}; render();
  };
  put(fixed);
  closeAll();
  toast(`${plural(ids.length, 'payment')} changed to ${to} ✓`, ['Undo', () => { put(e => { const o = was.find(x => x.id === e.id); return e.cur === to && e.amount === o.amount ? { cur: o.cur, rate: o.rate } : null; }); revivePapers(ids); toast('Undone'); }]);
}
async function moneyRight() {
  const l = listed('#sheet form [name=id]');
  if (!l.length || !await unlock('Enter the password to mark these payments as right.') || !await stillShown(l)) return;
  const ids = new Set(l.map(([id]) => id));
  update({ expenses: S.expenses.map(e => (ids.has(e.id) ? { ...e, curOk: 'admin' } : e)), log: logWith([['Checked', '—', `${plural(ids.size, 'payment')} checked: the money is right`]], myName()) });
  wrongMemo = {}; closeAll(); render(); toast('Marked as right ✓');
}
