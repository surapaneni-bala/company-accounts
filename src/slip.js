/* ---------- a payment filled in from its slip (owner, 27 Dec 2026) ---------- */
// In the Pay form: choose the bank's PDF, a mobile money screenshot or a photo of a receipt. What it says is filled in, the person
// checks and saves, and the paper stays on the payment. What was read is kept on the FILE (ref = the bank's or operator's number,
// payee = the name on the slip, paidIn = the money it was really paid in): the same slip twice is noticed on any phone, and a name
// the bank writes in its own way is known the next time.
const READS_PHOTOS = 31, SAME_DAYS = 3; // the sheet script that reads pictures; the same money this close is probably the same payment
const paidOf = f => S.expenses.find(e => e.id === f.for && !e.deleted);
const slipFiles = () => [...live(S.files), ...outbox].filter(f => (f.ref || f.payee || f.paidIn) && !f.removed && paidOf(f)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
const slipFacts = s => (s && s.kind ? { ...(s.kind === 'paper' ? {} : { paper: 'slip' }), ...(s.ref ? { ref: s.ref } : {}), ...(s.to ? { payee: s.to } : {}), ...(CURS.includes(s.cur) || !s.cur ? {} : { paidIn: { cur: s.cur, amount: s.amount, ...(s.fx ? { rate: s.fx } : {}) } }) } : {});
const paidInText = (n, cur) => (CURS.includes(cur) ? money(n, cur) : `${cur} ${plain(n)}`.trim());
const pdfSlip = async p => { try { return readSlip(await pdfText(new Uint8Array(p.data))); } catch { return null; } }; // none in it, or a browser that cannot open it

const slipPick = (title = 'Fill from a slip or receipt', sub = 'The bank’s PDF, a screenshot or a photo') => `<label class="slip-pick"><span class="ntile in">${ico('receipt')}</span><span><b>${title}</b><small>${sub}</small></span><input type="file" class="file-in" accept="image/*,application/pdf" data-slip></label>`;
const slipField = () => `<div class="slip-in" aria-live="polite">${slipPick()}</div>`;

// the payment this slip is already on, or (sure: false) one of the same money and days that has no other slip
function slipAlready(s) {
  const files = slipFiles(), f = s.ref && files.find(x => x.ref === s.ref);
  if (f) return { e: paidOf(f), sure: true };
  const day = s.at.slice(0, 10), e = day && live(S.expenses).find(x => !x.from && x.cur === s.cur && cents(x.amount) === cents(s.amount) && x.at.slice(0, 10) >= plusDays(day, -SAME_DAYS) && x.at.slice(0, 10) <= plusDays(day, SAME_DAYS) && !files.some(y => y.for === x.id && y.ref));
  return e ? { e, sure: false } : null;
}

async function slipPicked(input) {
  const f = input.form, file = input.files[0], box = $('.slip-in', f), el = f.elements;
  input.value = '';
  if (!file) return;
  let p;
  try { p = await prepareFile(file); } catch (e) { return say(e.message); }
  const was = Object.fromEntries(['paidTo', 'reason', 'amount', 'location'].map(k => [k, el[k].value])), mine = f._slip = { p, s: null };
  sheetTyped = true; // closing now asks first
  box.innerHTML = `<p class="slip-wait"><i class="spin" aria-hidden="true"></i>Reading ${esc(p.name)}…</p>`;
  let s = p.mime === 'application/pdf' ? await pdfSlip(p) : null, why = '';
  if (!s) try { s = readSlip(await photoText(p)); } catch (e) { why = e.offline ? 'There is no internet to read it with.' : e.message; }
  if (!f.isConnected || f._slip !== mine) return; // closed, saved or another one chosen meanwhile
  if (s && s.state === 'blank') { f._slip = null; box.innerHTML = slipPick(); return say('This file is empty. The bank put only an error message in it, not your payment. Download the slip from the bank again.'); }
  mine.s = s;
  if (s) fillSlip(f, s, was);
  box.innerHTML = slipSaid(f, p, s, why);
  if (s && !CURS.includes(s.cur) && s.cur) refreshFx(f);
  const empty = ['fx', 'amount', 'paidTo', 'reason'].map(k => el[k]).find(x => x && !x.value);
  if (empty && !isPhone()) empty.focus();
}
// a picture (or a scanned PDF) is read by the company's own Google Drive, through the sheet
async function photoText(p) {
  if (!S.link) throw new Error('Pictures are read by the company’s Google Sheet, and this device is not connected to it.');
  if ((S.link.v || 2) < READS_PHOTOS) throw new Error(`Pictures can be read once the Google Sheet script is version ${READS_PHOTOS}. The bank’s own PDFs are read already.`);
  return (await callServer(S.link, { op: 'read', mime: p.mime, data: toB64(p.data) })).text;
}
// never over something typed while it was being read
function fillSlip(f, s, was) {
  const el = f.elements, put = (k, v) => { if (v && el[k].value === was[k] && (k === 'amount' || !was[k] || el[k].dataset.slip)) { el[k].value = v; el[k].dataset.slip = '1'; el[k].classList.remove('bad'); } };
  const seen = s.to && slipFiles().find(x => payKey(x.payee) === payKey(s.to)), last = seen ? paidOf(seen) : s.to && lastPaid(s.to);
  put('paidTo', last ? last.paidTo : s.to); put('reason', s.why.slice(0, 160));
  if (last && !el.need) { put('location', last.location); if ([...(el.project.options || [])].some(o => o.value === (last.project || ''))) el.project.value = last.project || ''; }
  const known = CURS.includes(s.cur);
  if (s.cur) { f.dataset.curSet = '1'; setCur(f, known ? s.cur : 'USD'); }
  f.dataset.typed = '1'; // a regular payment's amount no longer follows its periods
  if (known || !s.cur) put('amount', String(s.amount)); else if (el.amount.value === was.amount) el.amount.value = '';
  if (s.kind !== 'paper') $(`[name=mode][value=${s.kind === 'bank' ? 'Bank' : 'Cash'}]`, f).checked = true;
  slipDate(f, s); refreshAmount(el.amount); refreshHabit(f);
}
// The slip's own day, shown and not typed: any other day still asks for the password. The time is the app's when it was today.
function slipDate(f, s) {
  const fld = ($('.when', f) || f.elements.at).closest('.fld'), old = s && s.at && s.at.slice(0, 10) < today() && can('date');
  fld.outerHTML = old ? `<div class="fld"><span>Date &amp; time</span><div class="when"><div><b>${fmtWhen(s.at)}</b><small>The day on the slip</small></div><button type="button" class="btn small ghost" data-act="unlockDate">🔒 Change</button></div><input type="hidden" name="at" value="${esc(s.at)}"></div>` : whenField('', false);
}
// what was read, what to look at, and what the slip does not say
function slipSaid(f, p, s, why) {
  const top = (title, tone, icon) => `<div class="slip-top"><span class="ntile ${tone}">${ico(icon)}</span><span><b>${title}</b><small>${esc(p.name)}</small></span><button type="button" class="link" data-act="slipOff">Remove</button></div>`;
  if (!s) return `<div class="slip-got">${top('Could not be read', 'warn', 'warn')}<p>${esc(why || 'No payment was found on it.')} It will still be kept with this payment: fill in the rest yourself.</p></div>`;
  const dup = slipAlready(s), foreign = s.cur && !CURS.includes(s.cur), l = [], add = (t, warn) => l.push(`<li${warn ? ' class="warn"' : ''}>${esc(t)}</li>`);
  if (s.state === 'failed') add('The slip says this payment did not go through. Check with the bank before you save it.', true);
  if (s.state === 'waiting') add('The bank was still working on this payment when the slip was made.', true);
  if (s.odd) add('The amounts on it do not add up. Check the amount.', true);
  if (s.charge) add(`The amount includes the charge of ${paidInText(s.charge, s.cur)}.`);
  if (s.to && payKey(s.to) !== payKey(f.elements.paidTo.value)) add(`The name on the slip is ${s.to}.`);
  if (s.kind === 'mobile') add('Mobile money is counted as Cash. Change “Paid from” if it came from the bank.');
  if (s.at && s.at.slice(0, 10) < today() && !can('date')) add(`The slip is from ${fmtDate(s.at.slice(0, 10))}. This payment gets today’s date.`);
  const not = [[!s.to, 'who was paid'], [!s.why && !f.elements.reason.value, 'what it was for'], [!s.cur, 'dollars or pounds'], [!s.at, 'the date']].filter(x => x[0]).map(x => x[1]);
  if (not.length) add(`Not found on it: ${not.join(', ')}.`);
  return `<div class="slip-got">${top('Filled in from the slip', 'in', 'tick')}
    ${dup ? `<div class="slip-dup"><p><b>${dup.sure ? 'This slip is already on a payment' : 'This may be in the accounts already'}</b>${esc(money(dup.e.amount, dup.e.cur))} to ${esc(dup.e.paidTo)}, ${fmtDate(dup.e.at.slice(0, 10))}</p>
      <div class="slip-btns">${dup.sure ? '' : `<button type="button" class="btn small primary" data-act="slipThere" data-id="${esc(dup.e.id)}">Add the slip</button>`}${f.elements.need && dup.e.need !== f.elements.need.value ? `<button type="button" class="btn small ${dup.sure ? 'primary' : 'ghost'}" data-act="slipTask" data-id="${esc(dup.e.id)}">Link that payment to this task</button>` : ''}<button type="button" class="btn small ghost" data-act="slipSee" data-id="${esc(dup.e.id)}">Open it</button></div></div>` : ''}
    ${foreign ? `<label class="fld"><span>${esc(paidInText(s.amount, s.cur))} was paid. How many ${esc(s.cur)} make 1 US dollar?</span><input name="fx" inputmode="decimal" autocomplete="off" required placeholder="The rate you got" value="${esc((slipFiles().map(x => x.paidIn).find(x => x && x.cur === s.cur && x.rate) || {}).rate || '')}"><small class="amt-preview"></small></label>` : ''}
    ${l.length ? `<ul>${l.join('')}</ul>` : ''}<p>Check it, then save. The slip stays with the payment.</p></div>`;
}
// UGX, KES …: the books are in dollars and SSP, so the amount is worked out at the rate given, and the slip's own is kept
function refreshFx(f) {
  const { s } = f._slip || {}, fx = f.elements.fx && parseAmount(f.elements.fx.value);
  if (!s || !f.elements.fx) return;
  s.fx = fx || 0;
  setCur(f, 'USD');
  f.elements.amount.value = fx ? String(Math.round(s.amount / fx * 100) / 100) : '';
  refreshAmount(f.elements.amount);
  $('.slip-in .amt-preview', f).textContent = fx ? `${paidInText(s.amount, s.cur)} = ${money(s.amount / fx, 'USD')}` : '';
}
function slipOff(b) {
  const f = b.closest('form');
  ['paidTo', 'reason', 'amount', 'location'].forEach(k => { const i = f.elements[k]; if (i.dataset.slip || (k === 'amount' && f.elements.fx)) { i.value = ''; delete i.dataset.slip; } });
  f._slip = null; slipDate(f, null); $('.slip-in', f).innerHTML = slipPick(); refreshAmount(f.elements.amount); refreshHabit(f);
}
// the paper goes up with its payment; the payment is saved whatever happens to the paper
async function keepSlip(f, id) {
  const { p, s } = f._slip || {};
  if (!p) return;
  f._slip = null;
  try { await keepFile({ for: id, type: 'attachment', name: p.name, mime: p.mime, ...slipFacts(s) }, p.data); }
  catch (e) { await say(`The payment is saved, but its paper could not be kept: ${e.message} Open the payment and attach it again.`); }
}
async function slipThere(b) {
  const f = b.closest('form');
  await keepSlip(f, b.dataset.id);
  closeAll(); render(); detail('E', b.dataset.id); toast('The slip is on this payment ✓');
}
// recorded in Accounts before its task was thought of: that payment is the task's, and nothing is counted twice
async function slipTask(b) {
  const f = b.closest('form'), id = f.elements.need.value, s = (f._slip || {}).s, d = s && slipAlready(s);
  if (d && !d.sure) await keepSlip(f, b.dataset.id);
  return linkTask(b.dataset.id, id);
}
async function slipSee(b) { if (await mayLeave()) { closeAll(); detail('E', b.dataset.id); } }
// the same slip saved a second time: asked, never done quietly
async function slipTwice(f) {
  const d = f._slip && f._slip.s && slipAlready(f._slip.s);
  return !d || !d.sure || !!await sure(`This slip is already in the accounts\n\n${money(d.e.amount, d.e.cur)} to ${d.e.paidTo}, ${fmtDate(d.e.at.slice(0, 10))}. Saving counts the money a second time.`, 'Save it again', true);
}
// what the slips of a payment say, for its details
const slipRows = id => { const l = slipFiles().filter(f => f.for === id), i = (l.find(f => f.paidIn) || {}).paidIn; return [['Bank or mobile reference', [...new Set(l.map(f => f.ref).filter(Boolean))].join(', ')], ['Paid in', i && `${paidInText(i.amount, i.cur)}${i.rate ? `, at ${plain(i.rate)} for $1` : ''}`]]; };
