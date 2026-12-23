/* ---------- daily wages (owner, 23 Dec 2026): the people on site paid from one list, always in SSP ---------- */
// The people are those paid day wages lately (calc.js isWage), with their work and what they got last. Tick who worked, change an
// amount if it was more or less, save once: each person still gets their own payment in the books, tied together by a batch.
const CREW_DAYS = 45;
function crew() {
  const m = new Map(), since = plusDays(today(), -CREW_DAYS);
  accountsE().filter(e => isWage(e) && e.cur === 'SSP' && e.at >= since).sort(byAt).forEach(e => { const k = payKey(e.paidTo), d = e.at.slice(0, 10); m.set(k, { key: k, name: e.paidTo, job: e.reason, amount: e.amount, loc: e.location || '', last: d, days: new Set((m.get(k) || {}).days).add(d) }); });
  return [...m.values()].sort((a, b) => b.last.localeCompare(a.last) || b.days.size - a.days.size);
}
// the last day anyone was paid before this one, and who
function teamBefore(date) {
  const people = crew(), day = people.flatMap(p => [...p.days]).filter(d => d < date).sort().pop();
  return { day, team: people.filter(p => p.days.has(day)) };
}
const paidOn = (name, date) => accountsE().filter(e => !e.worker && !e.advance && payKey(e.paidTo) === payKey(name) && e.at.slice(0, 10) === date); // not a salary, not an advance
const crewRow = p => `<div class="crew"><label class="crew-t"><input type="checkbox" name="on" ${p.on ? 'checked' : ''} aria-label="${esc(p.name || 'This person')} worked"><span class="ava">${esc(initials(p.name || '+'))}</span></label>
    <span class="crew-w">${p.name ? `<b>${esc(p.name)}</b><input type="hidden" name="who" value="${esc(p.name)}">` : '<input name="who" placeholder="Name" autocomplete="off" maxlength="80" aria-label="Name">'}<input name="job" class="crew-job" value="${esc(p.job || 'Daily work helper')}" autocomplete="off" maxlength="120" aria-label="Work done"></span>
    <span class="tag crew-paid" hidden></span><span class="crew-a"><small>SSP</small><input name="amt" inputmode="numeric" value="${p.amount ? plain(p.amount) : ''}" placeholder="0" autocomplete="off" aria-label="Amount"></span></div>`;
// already paid for that day: marked, and left out of the sum (the tick stays, for another day)
function markPaid(el, date) {
  const who = payKey($('[name=who]', el).value), done = who && paidOn(who, date).find(isWage);
  el.classList.toggle('done', !!done); $('[name=on]', el).disabled = !!done; $('.crew-a', el).hidden = !!done;
  const tag = $('.crew-paid', el); tag.hidden = !done; tag.textContent = done ? `Paid ${money(done.amount, done.cur)}` : '';
}
const wagesForm = () => $('#sheet').open && $('#sheet form[data-form=wages]');
function wagesSheet(date) {
  if (wagesForm()) return wageDay(wagesForm(), date || today()); // another day: what was ticked and typed stays
  const people = crew(), near = people.filter(p => p.last >= plusDays(today(), -10)), rest = people.filter(p => !near.includes(p)), loc = (people[0] || {}).loc || S.lastLoc || '';
  const day = (d, t) => `<button type="button" data-act="wageDay" data-d="${d}">${t}</button>`;
  openSheet(`${head('Daily wages', 'out', 'Tick who worked. Each one is saved as their own payment.')}
    <form data-form="wages">
      <div class="seg two-seg">${day(today(), 'Today')}${day(plusDays(today(), -1), 'Yesterday')}<label class="seg-date"><span></span><input type="date" name="other" max="${today()}" aria-label="Another day"></label></div>
      <div class="w-same"></div>
      ${signedIn() && !can('money') ? '<p class="hint">Wages entered by an admin are not listed here.</p>' : ''}
      <div class="crews">${near.map(crewRow).join('')}${near.length ? '' : crewRow({ on: true }).repeat(3)}</div>
      ${rest.length ? `<details class="more"><summary>${plural(rest.length, 'more person', 'more people')} from before</summary><div class="crews">${rest.map(crewRow).join('')}</div></details>` : ''}
      <button type="button" class="btn small ghost" data-act="wageAdd">＋ Add a person</button>
      <div class="shared">${textField('location', 'Place', 'Which site?', loc, false)}${projectSelect(S.lastExpProject || '', true)}${rateField('SSP')}${accountChips('Cash', 'Paid from')}${byField()}</div>
      <div class="foot"><div class="btotal"><span class="w-n">Nobody ticked</span><b class="w-sum"></b></div><p class="err"></p><button class="btn out">Save wages</button></div>
    </form>`);
  wageDay($('#sheet form'), date || today());
}
function wageDay(f, date) {
  const usual = [today(), plusDays(today(), -1)].includes(date), { day, team } = teamBefore(date);
  f.dataset.date = date; f.elements.other.value = date; $('.err', f).textContent = '';
  $$('[data-act=wageDay]', f).forEach(b => b.classList.toggle('on', b.dataset.d === date));
  $('.seg-date', f).classList.toggle('on', !usual); $('.seg-date span', f).textContent = usual ? 'Other day' : fmtDate(date);
  $('.w-same', f).innerHTML = team.length > 1 ? `<button type="button" class="btn small ghost" data-act="wageSame" data-d="${day}">${ico('people')} Same people as ${fmtDay(day)} (${team.length})</button>` : '';
  $$('.crew', f).forEach(el => markPaid(el, date));
  refreshWages(f);
}
const wageRows = f => $$('.crew:not(.done)', f).map(el => ({ el, on: $('[name=on]', el).checked, paidTo: clean($('[name=who]', el).value), reason: clean($('[name=job]', el).value), amount: parseAmount($('[name=amt]', el).value) }));
function refreshWages(f, t) {
  if (t && ['amt', 'who'].includes(t.name) && t.value) $('[name=on]', t.closest('.crew')).checked = true; // typing a name or an amount means this person worked
  if (t && t.name === 'who') markPaid(t.closest('.crew'), f.dataset.date);
  const l = wageRows(f).filter(r => r.on), sum = l.reduce((n, r) => n + cents(r.amount || 0), 0) / 100, rate = parseAmount(f.elements.rate.value);
  $$('.crew', f).forEach(el => el.classList.toggle('on', $('[name=on]', el).checked && !el.classList.contains('done')));
  $('.w-n', f).textContent = l.length ? plural(l.length, 'person', 'people') : 'Nobody ticked';
  $('.w-sum', f).innerHTML = l.length ? `${esc(money(sum, 'SSP'))}${rate ? `<small>about ${esc(aboutAs(sum, 'SSP', rate))}</small>` : ''}` : '';
}
function wageSame(b) {
  const f = b.closest('form'), who = new Set(teamBefore(f.dataset.date).team.map(p => p.key));
  $$('.crew:not(.done)', f).forEach(el => { if (who.has(payKey($('[name=who]', el).value))) $('[name=on]', el).checked = true; });
  refreshWages(f);
}
function wageAdd(b) { const f = b.closest('form'); $('.crews', f).insertAdjacentHTML('beforeend', crewRow({ on: true })); $('.crews', f).lastElementChild.querySelector('[name=who]').focus(); refreshWages(f); }
// an amount worth almost nothing: typed without its zeros? → true: it is right, false: back to the list, on that amount
async function amountMeant(r, rate, usual) {
  const meant = withZeros(r.amount, usual, rate), about = n => aboutAs(n, 'SSP', rate);
  const pick = await askBox({ text: `${meant ? `Did you mean ${money(meant, 'SSP')}?` : 'Is the amount right?'}\n\n${money(r.amount, 'SSP')} for ${r.paidTo} is ${about(r.amount)}.`,
    choices: [...(meant ? [['fix', money(meant, 'SSP'), `about ${about(meant)}`, 'primary']] : []), ['back', 'Go back', '', meant ? '' : 'primary'], ['keep', `It really is ${money(r.amount, 'SSP')}`]] });
  if (pick === 'keep') return true;
  const box = $('[name=amt]', r.el);
  if (pick === 'fix') { box.value = plain(meant); refreshWages(box.form, box); }
  box.focus(); box.select();
  return false;
}
// people the books already have a payment to on that day are asked about by name → the payments to save, or null to go back.
// asked: who was asked about already (it is looked at again just before saving, as a sync may bring a payment meanwhile)
async function notTwice(recs, date, asked) {
  for (;;) {
    const twice = recs.filter(r => !asked.has(payKey(r.paidTo)) && paidOn(r.paidTo, date).length), one = twice.length === 1;
    if (!twice.length) return recs;
    const said = r => `${r.paidTo} already has ${sumText(paidOn(r.paidTo, date))} on that day.`;
    const again = await askBox({ text: `${one ? said(twice[0]) : `${twice.length} people are already paid for that day.`}\n\n${one ? 'Pay again?' : `${twice.map(said).join('\n')}\n\nPay them again?`}`,
      choices: [[false, one ? 'Leave them out' : `Leave the ${twice.length} out`, '', 'primary'], [true, `Pay ${one ? twice[0].paidTo : 'them'} again`], [null, 'Go back']] });
    if (again === null) return null;
    twice.forEach(r => asked.add(payKey(r.paidTo)));
    if (!again) recs = recs.filter(r => !twice.includes(r));
  }
}
async function saveWages(f) {
  const rows = wageRows(f).filter(r => r.on), date = f.dataset.date, v = Object.fromEntries(new FormData(f)), rate = parseAmount(v.rate), by = clean(v.by);
  if (!rows.length) return formErr(f, null, 'Tick who worked.');
  const bad = rows.find(r => !r.paidTo || !r.reason || r.amount === null);
  if (bad) { const el = $(!bad.paidTo ? '[name=who]' : bad.amount === null ? '[name=amt]' : '[name=job]', bad.el); el.classList.add('bad'); el.focus(); return formErr(f, null, `${bad.paidTo || 'Each person'} needs a name, the work and an amount.`); }
  const twice = rows.find((r, i) => rows.some((x, j) => j < i && payKey(x.paidTo) === payKey(r.paidTo)));
  if (twice) return formErr(f, null, `${twice.paidTo} is on the list twice.`);
  if (rate === null) return formErr(f, 'rate', RATE_ERR);
  if (!by) return formErr(f, 'by', 'Type your name');
  const past = date !== today();
  if (past && !await unlock('Enter the password to use an earlier day.')) return;
  const people = crew(), all = people.filter(p => p.amount / rate >= TINY_USD).map(p => p.amount), sure = new Set();
  for (const r of rows.filter(x => x.amount / rate < TINY_USD)) {
    const own = people.find(p => p.key === payKey(r.paidTo) && p.amount / rate >= TINY_USD);
    if (!await amountMeant(r, rate, own ? own.amount : all.length ? middle(all) : 0)) return;
    sure.add(r);
  }
  const at = `${date}T${stamp().slice(11)}`, asked = new Set();
  let recs = rows.map(r => ({ cur: 'SSP', amount: r.amount, rate, paidTo: r.paidTo, reason: r.reason, location: clean(v.location), project: v.project || '', mode: v.mode || 'Cash', at, manualDate: past, ...(sure.has(r) ? { curOk: can('edit') ? 'admin' : 'user' } : {}) }));
  recs = await notTwice(recs, date, asked);
  if (recs && recs.length) recs = await rightMoney(recs, null, { wages: true });
  if (recs) recs = await notTwice(recs, date, asked);
  if (!recs) return;
  if (!recs.length) { wageDay(f, date); return formErr(f, null, 'Everyone ticked is already paid for that day.'); }
  let seq = S.seq, batch, ids;
  [[batch], seq] = nextIds(WAGE_BATCH, 1, seq); [ids, seq] = nextIds('E', recs.length, seq);
  const made = recs.map((r, i) => ({ id: ids[i], ...r, by, createdAt: stampSec(), batch })), out = rows.length - made.length;
  update({ expenses: [...S.expenses, ...made], seq, lastLoc: clean(v.location), lastExpProject: v.project || '', lastBy: by, lastRate: rate,
    log: past ? logWith([['Old date', batch, `${plural(made.length, 'day wage')} (${ids[0]} to ${ids[ids.length - 1]}) added with date ${fmtAbs(at)} (password used), total ${sumText(made)}`]], by) : S.log });
  closeSheet(); render(); toast(`${plural(made.length, 'wage')} saved ✓ ${sumText(made)}${out ? ` · ${out} left out` : ''}`);
}
