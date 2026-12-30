/* ---------- payments in Accounts linked to what they paid for: a delivery's goods and costs, a truck on its way (owner, 3 Nov + 29 Dec 2026) ---------- */
// The payments were usually entered in Accounts when they were made: they are linked here, never entered twice. A place (the goods, or
// one cost) may have several, and what they add up to must tally with what is typed there. One payment may also be used in several
// places ("deduct this amount from this payment so I can link the balance to another one"): cut = how much of it counts in a place, in
// the payment's own money; without a cut, all that the other places leave. A difference that is right as it is (a bank charge, a
// discount) is settled with its reason: gap = { d: the difference, why }, void once the difference is another one.
// a cost's payments: pay = the first (the one the sheet's list shows, and all an older record has), pays = all of them when more than one
const paysOf = c => c.pays || (c.pay ? [c.pay] : []);
const cutFor = (ids, cut) => { const l = Object.entries(cut || {}).filter(([k]) => ids.includes(k)); return l.length ? { cut: Object.fromEntries(l) } : {}; };
const withPays = (c, ids, cut = c.cut) => { const { pay: _p, pays: _ps, cut: _c, ...rest } = c; return { ...rest, ...(ids.length ? { pay: ids[0] } : {}), ...(ids.length > 1 ? { pays: ids } : {}), ...cutFor(ids, cut) }; };
const expenseOf = id => S.expenses.find(e => e.id === id && !e.deleted);
const goodsAmt = g => g.lines.reduce((t, l) => t + Math.round(l.amt * 100), 0) / 100;
// what holds payments: goods received, and the trucks still on their way (way.js; once arrived, their goods received hold them)
const holderOf = id => receiptOf(id) || loadOf(id);
const holders = () => [...live(S.receipts).filter(y => !y.stub), ...openLoads()].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id));
const holderName = r => (r.load ? r.to : r.ref || fmtDate(r.date));
// its places: 'g' = the goods, '0', '1'… = its costs; on a truck 'g0', 'g1'… = each seller's goods
const slotsOf = r => [...(r.load ? r.goods.map((_, i) => `g${i}`) : ['g']), ...(r.costs || []).map((_, i) => String(i))];
const goodsAt = (r, w) => (w === 'g' ? r : r.goods[+w.slice(1)]);
function slotOf(r, w) {
  if (w[0] === 'g') { const g = goodsAt(r, w); return g && { goods: true, amt: g.lines.length ? goodsAmt(g) : g.amt || 0, cur: g.gcur || 'USD', rate: g.grate, ids: g.gpay || [], cut: g.gcut || {}, gap: g.ggap, name: r.load ? `the goods from ${sellerOf(g) || 'the seller'}` : 'the goods' }; }
  const c = (r.costs || [])[+w];
  return c && { amt: c.amt, cur: c.cur, rate: c.rate, ids: paysOf(c), cut: c.cut || {}, gap: c.gap, name: COST_NAME[c.t] || c.t };
}
const slotName = (r, w) => slotOf(r, w).name;
function putSlot(r, w, { ids, cut, gap }) {
  const s = slotOf(r, w), l = ids || s.ids, k = cut || s.cut, g = gap === undefined ? s.gap : gap;
  if (w[0] !== 'g') return { ...r, costs: r.costs.map((c, i) => { if (i !== +w) return c; const { gap: _g, ...rest } = withPays(c, l, k); return { ...rest, ...(g ? { gap: g } : {}) }; }) };
  const { gpay: _p, gcut: _c, ggap: _g, ...rest } = goodsAt(r, w), kept = cutFor(l, k).cut, now = { ...rest, ...(l.length ? { gpay: l } : {}), ...(kept ? { gcut: kept } : {}), ...(g ? { ggap: g } : {}) };
  return w === 'g' ? now : { ...r, goods: r.goods.map((x, i) => (i === +w.slice(1) ? now : x)) };
}
// every linked payment → the places that use it, with how much of it counts in each: [{ r, w, cut, part }]
let linkMemo = [];
function linkedTo() {
  const from = [S.receipts, S.trips, S.expenses]; // worked out once until one of them changes (every change makes a new list)
  if (linkMemo[0] && from.every((x, i) => x === linkMemo[0][i])) return linkMemo[1];
  const m = new Map();
  holders().forEach(r => slotsOf(r).forEach(w => { const s = slotOf(r, w); s.ids.forEach(id => m.set(id, [...(m.get(id) || []), { r, w, cut: s.cut[id] }])); }));
  m.forEach((uses, id) => { const parts = payParts((expenseOf(id) || { amount: 0 }).amount, uses.map(u => u.cut)); uses.forEach((u, i) => { u.part = parts[i]; }); });
  linkMemo = [from, m];
  return m;
}
const round2 = n => Math.round(n * 100) / 100;
const freeOf = (e, uses) => round2(e.amount - uses.reduce((t, u) => t + u.part, 0)); // what no place uses yet
// a place's payments as they count there: amount = that part, whole = all that was paid
const paysAt = (r, w, links = linkedTo()) => slotOf(r, w).ids.flatMap(id => { const e = expenseOf(id), u = (links.get(id) || []).find(x => x.r.id === r.id && x.w === w); return e && u ? [{ ...e, amount: u.part, whole: e.amount }] : []; });
function tallyAt(r, w, links) {
  const s = slotOf(r, w), t = tally(s.amt, s.cur, s.rate, paysAt(r, w, links));
  return !t.err && !t.ok && s.gap && Math.abs(s.gap.d - t.diff) < 0.005 ? { ...t, ok: true, gap: s.gap } : t;
}
const untallied = (r, links = linkedTo()) => slotsOf(r).filter(w => !tallyAt(r, w, links).ok).length;
const payLine = e => `${fmtDate(e.at.slice(0, 10))} · ${money(e.whole || e.amount, e.cur)} · ${e.paidTo}`;
// a linked payment: how much of it counts here when it is not all, and what that comes to when it was paid in another currency
const payOne = (r, w, e, cur, rate) => { const part = e.whole - e.amount > 0.004, conv = e.cur !== cur ? inCur(e, cur, rate) : null, says = [part && `${money(e.amount, e.cur)} of it counts here`, conv !== null && `≈ ${cost(round2(conv), cur)}`].filter(Boolean).join(' ');
  const at = `data-id="${esc(r.id)}" data-w="${w}" data-e="${esc(e.id)}"`;
  return `<div class="pay-one"><button type="button" class="link" data-act="open" data-kind="E" data-id="${esc(e.id)}">${ico('cash')} <span>${esc(payLine(e))}${says ? `<small>${esc(says)}</small>` : ''}</span></button><span class="pay-acts"><button type="button" class="link quiet" data-act="partPay" ${at}>Split</button><button type="button" class="link quiet" data-act="unlinkPay" ${at}>Unlink</button></span></div>`; };
const GAP_WHY = { fee: 'Bank or transfer charge', off: 'Discount from the seller', price: 'The price changed', other: 'Another reason' };
function tallyNote(t, cur, goods) {
  if (t.err) return stateTag('warn', 'warn', 'A payment in SSP has no rate, so it cannot be compared');
  const d = cost(Math.abs(t.diff), cur), left = t.diff < 0;
  if (t.gap) return stateTag('ok', 'tick', `Settled: ${d} ${left ? 'less' : 'more'} was paid. ${t.gap.note || GAP_WHY[t.gap.why] || ''}`);
  if (t.ok) return stateTag('ok', 'tick', `Tallies with Accounts${t.about ? ' (at the rates on the entries)' : ''}`);
  return stateTag('warn', left ? 'link' : 'warn', `${d} ${left ? (goods ? 'still to pay or link' : 'still to link') : `more than ${goods ? 'invoiced' : 'this cost'}`}${t.paid ? ` (${t.about ? '≈ ' : ''}${cost(t.paid, cur)} in Accounts)` : ''}`);
}
function tallySum(r) {
  const n = untallied(r), all = slotsOf(r).length;
  return n ? stateTag('warn', 'link', `${n} of ${all} still to tally with Accounts`) : stateTag('ok', 'tick', 'Everything tallies with Accounts');
}
// the goods, or one cost: what it was, what it came to, its payments in Accounts and whether they add up to it
function costRow(r, w, name, detail, amt, more = '') {
  const s = slotOf(r, w), links = linkedTo(), pays = paysAt(r, w, links), t = tallyAt(r, w, links), at = `data-id="${esc(r.id)}" data-w="${w}"`, hint = seesCost() && !r.got && !t.ok && !t.err ? likelyPay(r, w, links) : null, open = s.goods && !s.amt; // a truck's goods whose invoice is not typed yet
  return `<div class="cost-row"><span>${name}<small class="muted">${esc(detail)}</small></span><b>${amt}</b>
  <div class="cost-pays">${pays.map(e => payOne(r, w, e, s.cur, s.rate)).join('')}${open ? stateTag('', 'pen', 'Type their invoice to see what is left to pay') : tallyNote(t, s.cur, s.goods)}
    ${hint ? `<button type="button" class="pay-hint" data-act="quickPay" ${at} data-e="${esc(hint.id)}">${ico('link')}<span><b>Link ${esc(money(hint.amount, hint.cur))}</b><small>${esc([hint.paidTo, fmtDate(hint.at.slice(0, 10))].join(', '))}</small></span></button>` : ''}
    <div class="cost-acts"><button type="button" class="link" data-act="linkPay" ${at}>${ico('plus')} Link ${pays.length ? 'another' : 'a'} payment</button>${t.gap ? `<button type="button" class="link quiet" data-act="unsettle" ${at}>Undo the settling</button>` : pays.length && !t.ok && !t.err && !open ? `<button type="button" class="link" data-act="settleGap" ${at}>${ico('swap')} Sort out the ${t.diff > 0 ? 'extra' : 'difference'}</button>` : ''}</div>${more}</div></div>`;
}
const goodsPays = y => costRow(y, 'g', 'The goods', 'Their invoice', esc(cost(goodsAmt(y), y.gcur || 'USD')));
const costRows = r => r.costs.map((c, i) => costRow(r, String(i), `${esc(COST_NAME[c.t] || c.t)}${c.what ? `: ${esc(c.what)}` : ''}`, `Spread ${SPLIT_NAME[c.split]}${c.cur === 'USD' ? '' : ` · ${cost(c.amt, c.cur)} at ${plain(c.rate)}`}`, money(round2(toUsd(c.amt, c.cur, c.rate)), 'USD'))).join('');
// what is still to link: the cost (or the goods) less what is linked, in its own currency; 0 once it tallies or is over
function leftToLink(r, w, links) {
  const s = slotOf(r, w), t = tallyAt(r, w, links);
  return { amt: t.err || t.ok || t.diff >= 0 ? 0 : -t.diff, cur: s.cur, rate: s.rate };
}
// the place a picker was opened for, as it was: costs have no number of their own, and another phone may change the record meanwhile
let pickFor = '';
const slotKey = (r, w) => { const s = r && slotOf(r, w), c = s && !s.goods ? r.costs[+w] : null; return !s ? 'gone' : JSON.stringify(c ? [c.t, c.what, c.amt, c.cur] : ['g', s.amt, s.cur, r.load ? s.name : '']); };
// the page again, where it was left: linking goes on with the next cost
let pickTop = 0;
// w = the place that was just linked or settled: it shows for a moment, with its tick
function pageOf(id, w) {
  const d = $('#sheet'), top = !d.open ? 0 : $('#payList', d) ? pickTop : $(`[data-w][data-id="${id}"]`, d) ? d.scrollTop : 0;
  if (receiptOf(id)) receiptDetail(id); else loadDetail(id);
  d.scrollTop = top;
  const b = w !== undefined && $(`#sheet [data-act=linkPay][data-w="${w}"]`);
  if (b) b.closest('.cost-row').classList.add('linked');
}
function payPicker(id, which) {
  const r = holderOf(id), s = r && slotOf(r, which);
  if (!s || !seesCost()) return;
  pickFor = slotKey(r, which);
  if (!$('#payList')) pickTop = $('#sheet').open ? $('#sheet').scrollTop : 0;
  const left = leftToLink(r, which);
  openSheet(`${head('Link a payment', 'stock', [s.goods ? (r.load ? s.name.replace(/^the g/, 'G') : `Goods · ${holderName(r)}`) : s.name, s.amt && cost(s.amt, s.cur)].filter(Boolean).join(' · '))}
    ${left.amt ? `<div class="it-top"><div class="dbig">${esc(cost(left.amt, left.cur))}</div><p class="muted">Still to link. Link as many payments as it took; of a bigger payment only this much is used, and the rest stays free for something else.</p></div>` : ''}
    <form data-form="payFind" data-id="${esc(id)}" data-w="${esc(which)}">${searchBox('q', 'Amount, name, reason or date')}</form>
    <p class="muted ln-hint">Every payment in Accounts, the likely ones first. A payment made in SSP counts at the rate on its entry.</p>
    <div id="payList">${payRows(id, which, '')}</div>`);
  comeBack(() => pageOf(id));
}
// how much more than a place needs is linked to it from this payment, in the payment's money: that much can go elsewhere
function overAt(u, e, links) {
  const t = tallyAt(u.r, u.w, links), s = slotOf(u.r, u.w);
  return !s.amt || t.err || t.ok || t.diff <= 0 ? 0 : Math.min(u.part, inPayCur(t.diff, s.cur, s.rate, e) || 0);
}
const spareOf = (e, uses, links) => round2(freeOf(e, uses) + uses.reduce((t, u) => t + overAt(u, e, links), 0));
const useName = u => (u.r.load || u.w !== 'g' ? `${slotName(u.r, u.w)}, ${holderName(u.r)}` : `goods received ${holderName(u.r)}`);
// how likely each payment is the one for a place
function payRank(r, which, links) {
  const left = leftToLink(r, which, links), day = r.date || r.out;
  const days = e => Math.abs(Date.parse(e.at.slice(0, 10)) - Date.parse(day)) / 864e5;
  // likely: what is still to link, in its currency, or the same in another at the payment's rate (to 1 %, as the tally)
  const spare = new Map(), can = e => { if (!spare.has(e)) { const uses = links.get(e.id) || []; spare.set(e, { ...e, amount: uses.length ? spareOf(e, uses, links) : e.amount }); } return spare.get(e); };
  const conv = e => inCur(can(e), left.cur, left.rate), near = (e, by) => left.amt > 0 && conv(e) !== null && Math.abs(conv(e) - left.amt) <= by;
  const same = e => near(e, e.cur === left.cur ? 0.005 : Math.max(1, left.amt / 100)), close = e => near(e, left.amt * 0.02);
  return { left, can, conv, same, days, score: e => (same(e) ? 0 : close(e) ? 1 : can(e).amount > 0 ? 2 : 3) * 1000 + Math.min(days(e), 999) };
}
// the one payment that is just what a place still needs, near its day: offered on the page itself, one press
const LIKELY_DAYS = 45;
function likelyPay(r, which, links) {
  const k = payRank(r, which, links);
  return k.left.amt ? live(S.expenses).filter(e => !e.worker && !e.from && k.same(e) && k.days(e) <= LIKELY_DAYS).sort((a, b) => k.days(a) - k.days(b))[0] : undefined;
}
function quickPay(id, w, eid) { const r = holderOf(id); if (!r || !slotOf(r, w)) return closeSheet(); pickFor = slotKey(r, w); return pickPay(id, w, eid); }
function payRows(id, which, q) {
  const r = holderOf(id), links = linkedTo();
  if (!r || !slotOf(r, which)) return '';
  const { left, can, conv, same, score } = payRank(r, which, links), words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = e => [e.paidTo, e.reason, e.location, e.note, String(e.amount), plain(e.amount), e.cur, ...(e.cur !== left.cur && conv(e) !== null ? [String(Math.round(conv(e))), plain(round2(conv(e)))] : []), e.at.slice(0, 10), fmtDate(e.at.slice(0, 10)), accountOf(e.mode), e.by].join(' ').toLowerCase();
  const list = live(S.expenses).filter(e => !e.worker && words.every(w => hay(e).includes(w))).sort((a, b) => (words.length ? byAt(b, a) : score(a) - score(b))).slice(0, 80);
  if (!list.length) return empty('No payment matches', 'Try fewer words, or only the amount.');
  return `<div class="card list inset">${list.map(e => { const uses = links.get(e.id) || [], free = can(e).amount, here = uses.some(u => u.r.id === id && u.w === which);
    return `<button class="row out" data-act="pickPay" data-id="${esc(id)}" data-w="${esc(which)}" data-e="${esc(e.id)}"><span class="ntile ${same(e) ? 'in' : 'quiet'}">${ico('cash')}</span>
      <span class="main"><span class="t"><span class="tt">${esc(e.paidTo)}</span>${same(e) ? '<i class="tag">The amount still to link</i>' : ''}${uses.length ? (here ? '<i class="tag warn">Linked here</i>' : free > 0 ? `<i class="tag">${esc(money(free, e.cur))} of it is free</i>` : '<i class="tag warn">Used already</i>') : ''}</span>
      <span class="s">${esc([uses.length && !here && `Used for ${useName(uses[0])}`, e.reason, fmtDate(e.at.slice(0, 10)), accountOf(e.mode), e.by && 'by ' + e.by].filter(Boolean).join(' · '))}</span></span><span class="amt">${money(e.amount, e.cur)}${e.cur !== left.cur && conv(e) !== null && free > 0 ? `<small class="conv">≈ ${esc(cost(round2(conv(e)), left.cur))}</small>` : ''}</span></button>`; }).join('')}</div>`;
}
// how much of the payment is to count here: asked only when that is not plain. → { here, all?, move? } or null (nothing is changed)
async function howMuch(r, w, e, uses, links) {
  const left = leftToLink(r, w, links), known = slotOf(r, w).amt > 0, m = n => money(n, e.cur), name = slotName(r, w), free = freeOf(e, uses), more = spareOf(e, uses, links);
  const need = !known || tallyAt(r, w, links).err ? null : left.amt ? inPayCur(left.amt, left.cur, left.rate, e) : 0, slack = need === null ? 0 : Math.max(0.005, e.cur === left.cur ? 0 : need / 100);
  const enough = need === null || more - need <= slack;
  if (enough && more > 0 && (!uses.length || free === more)) return { here: more };
  const from = uses.map(u => `${useName(u)}: ${m(u.part)}${overAt(u, e, links) ? `, which is ${m(overAt(u, e, links))} more than it came to` : ''}`).join('\n');
  const pick = await askBox({ text: `${uses.length ? `This payment of ${m(e.amount)} is used already` : `This payment is more than ${name} still need${/^the goods/.test(name) ? '' : 's'}`}\n\n${uses.length ? from : `Paid: ${m(e.amount)}\nStill to link here: ${m(need)}`}`, choices: [
    ...(need && more - need > slack ? [['need', `Use ${m(need)} here`, `${m(round2(more - need))} stays free to link to something else`, 'primary']] : []),
    ...(more > 0 ? [['all', `Use ${uses.length ? 'what is left' : 'all of it'}, ${m(more)}`, need !== null && more - need > slack ? `${m(round2(more - need))} more than is needed here` : '', enough ? 'primary' : 'ghost']] : []),
    ['part', 'Type how much of it is for this', more > 0 ? '' : 'The rest stays where it is'],
    ...(uses.length ? [['move', 'Move all of it here', `Nothing of it stays with ${uses.length > 1 ? 'the others' : useName(uses[0])}`]] : []), [null, 'Go back']] });
  if (!pick) return null;
  if (pick === 'part') { const n = await typePart(e, need && need < e.amount ? need : more || ''); return n === null ? null : { here: n }; }
  return { here: pick === 'need' ? need : pick === 'move' ? e.amount : more, move: pick === 'move' };
}
async function typePart(e, value, max = e.amount) {
  for (let v = value; ;) {
    const t = await askText(`How much of this payment is for this?\n\n${payLine(e)}\n\nType it in ${e.cur === 'USD' ? 'dollars' : 'SSP'}, as it was paid. The rest can be linked to something else.`, v === '' ? '' : String(v), 'Use this much');
    if (t === null || t === undefined || t === false) return null;
    const n = parseNum(t);
    if (n > 0 && round2(n) <= max) return round2(n);
    await say(n > max ? `Only ${money(max, e.cur)} of this payment is left for this.` : 'Type an amount above 0.');
    v = t;
  }
}
// the records with these changed, kept with who changed them; then each payment remembers what it was for (imp: goods received or a truck)
function keepLinks(edits, payIds, log, by) {
  const at = { editedAt: stampSec(), editedBy: by }, put = r => (edits.has(r.id) ? { ...edits.get(r.id), ...at } : r), kinds = [['receipts', S.receipts], ['trips', S.trips]].filter(([, l]) => l.some(r => edits.has(r.id)));
  update({ ...Object.fromEntries(kinds.map(([k, l]) => [k, l.map(put)])), log: logWith([log], by) });
  rememberImp(payIds);
}
function rememberImp(ids) {
  const links = linkedTo(), was = new Set(ids);
  if (S.expenses.some(e => was.has(e.id) && e.imp !== ((links.get(e.id) || [])[0] || { r: {} }).r.id)) update({ expenses: S.expenses.map(e => { if (!was.has(e.id)) return e; const uses = links.get(e.id) || [], keep = uses.some(u => u.r.id === e.imp); if (keep || (!uses.length && !e.imp)) return e; const { imp, ...rest } = e; return uses.length ? { ...rest, imp: uses[0].r.id } : rest; }) });
}
async function pickPay(id, which, eid) {
  if (!seesCost()) return;
  // everything the link depends on, as it is now: looked at again after the question
  const look = () => { const links = linkedTo(), r = holderOf(id), e = expenseOf(eid), uses = links.get(eid) || [], ok = !!r && !!e && slotKey(r, which) === pickFor; return { links, r, e, uses, ok, key: ok ? JSON.stringify([e.amount, e.cur, e.rate, leftToLink(r, which, links), uses.map(u => [u.r.id, u.w, u.part, overAt(u, e, links)])]) : '' }; };
  const was = look();
  if (was.ok && was.uses.some(u => u.r.id === id && u.w === which)) return partPay(id, which, eid);
  const plan = was.ok && await howMuch(was.r, which, was.e, was.uses, was.links);
  if (was.ok && !plan) return;
  const now = look();
  // changed meanwhile: the cost may stand in another line now, or need another amount. It is looked at anew, asking only if there is something to ask
  if (now.ok && now.key !== was.key) return pickPay(id, which, eid);
  if (!now.ok) {
    const at = now.r && now.e ? slotsOf(now.r).find(w => slotKey(now.r, w) === pickFor) : undefined;
    if (at !== undefined) return pickPay(id, at, eid);
    if (!now.r) return closeSheet();
    pageOf(id); return toast('This cost was changed. Choose its payment again.');
  }
  const { r, e, uses, links } = now, edits = new Map(), cur = x => edits.get(x.id) || x;
  // the other places give up what is more than they need, and what else was typed for here; or all of it
  let take = plan.move ? Infinity : round2(plan.here - spareOf(e, uses, links));
  uses.forEach(u => {
    const s = slotOf(cur(u.r), u.w), mine = round2(u.part - overAt(u, e, links)), gives = Math.max(0, Math.min(mine, take)), part = round2(mine - gives);
    take -= gives;
    if (part !== u.part || u.cut === undefined) edits.set(u.r.id, putSlot(cur(u.r), u.w, part > 0 ? { ids: s.ids, cut: { ...s.cut, [eid]: part } } : { ids: s.ids.filter(x => x !== eid) }));
  });
  const s = slotOf(cur(r), which);
  edits.set(id, putSlot(cur(r), which, { ids: [...s.ids, eid], cut: plan.here < e.amount ? { ...s.cut, [eid]: plan.here } : s.cut }));
  keepLinks(edits, [eid], ['Linked', id, `${s.name} of ${holderName(r)} ↔ ${plan.here < e.amount ? `${money(plan.here, e.cur)} of ` : ''}payment ${payLine(e)}`], myName() || S.lastBy || '');
  const rest = freeOf(e, linkedTo().get(eid) || []);
  toast(rest > 0 ? `Linked ✓ ${money(rest, e.cur)} of it is free` : 'Linked ✓'); pageOf(id, which);
}
// how much of a linked payment counts here: the rest goes to the other places without an amount of their own, or stays free
async function partPay(id, w, eid) {
  const look = () => { const r = holderOf(id), uses = linkedTo().get(eid) || [], u = uses.find(x => x.r.id === id && x.w === w), e = expenseOf(eid); return { r, e, uses, u, key: JSON.stringify([e && e.amount, uses.map(x => [x.r.id, x.w, x.cut])]) }; }, was = look();
  if (!was.u || !was.e || !seesCost()) return pageOf(id);
  const others = was.uses.filter(x => x !== was.u), max = round2(was.e.amount - others.reduce((t, x) => t + (x.cut === undefined ? 0 : x.part), 0)), n = await typePart(was.e, was.u.part, max);
  if (n === null || n === was.u.part) return;
  const { r, e, key } = look();
  if (key !== was.key) return partPay(id, w, eid); // changed meanwhile: asked again, with what is left now
  const s = slotOf(r, w), { [eid]: _was, ...cut } = s.cut;
  keepLinks(new Map([[id, putSlot(r, w, { cut: n < e.amount ? { ...cut, [eid]: n } : cut })]]), [eid], ['Linked', id, `${money(n, e.cur)} of payment ${payLine(e)} counts for ${s.name} of ${holderName(r)}`], myName() || S.lastBy || '');
  const rest = freeOf(e, linkedTo().get(eid) || []);
  toast(rest > 0 ? `${money(rest, e.cur)} of it is free now` : 'Saved ✓'); pageOf(id, w);
}
function unlinkPay(id, w, eid) {
  const r = holderOf(id), s = r && slotOf(r, w);
  if (!r || !seesCost()) return;
  if (!s || !s.ids.includes(eid)) return pageOf(id); // unlinked on another phone already
  keepLinks(new Map([[id, putSlot(r, w, { ids: s.ids.filter(x => x !== eid) })]]), [eid], ['Unlinked', id, `Payment ${eid} from ${s.name} of ${holderName(r)}`], myName() || S.lastBy || '');
  toast('Unlinked'); pageOf(id);
}
// paid a bit more, or less, than it came to: the extra is freed for something else, or the difference is right and says why
async function settleGap(id, w) {
  const look = () => { const r = holderOf(id), links = linkedTo(), t = r && slotOf(r, w) ? tallyAt(r, w, links) : { ok: true }; return { r, t, pays: r && slotOf(r, w) ? paysAt(r, w, links) : [], key: JSON.stringify([slotKey(r, w), t.diff]) }; }, was = look();
  if (was.t.ok || was.t.err || !seesCost()) return pageOf(id);
  const s = slotOf(was.r, w), d = cost(Math.abs(was.t.diff), s.cur), over = was.t.diff > 0, goods = s.goods;
  const why = await askBox({ text: `${d} ${over ? 'more' : 'less'} was paid than ${goods ? 'their invoice' : 'this cost'}\n\n${goods ? 'Their invoice' : s.name}: ${cost(s.amt, s.cur)}\nLinked from Accounts: ${was.t.about ? '≈ ' : ''}${cost(was.t.paid, s.cur)}`, choices: [
    over ? ['free', `Free the extra ${d}`, 'It can then be linked to something else', 'primary'] : ['link', 'Link another payment', 'For what is still missing', 'primary'],
    ['fee', GAP_WHY.fee, 'The difference is right as it is'], ...(goods && !over ? [['off', GAP_WHY.off, 'Nothing more is owed']] : goods ? [['price', GAP_WHY.price, 'More was paid than was invoiced']] : []), ['other', `${GAP_WHY.other}…`], [null, 'Go back']] });
  if (!why) return;
  if (why === 'link') return payPicker(id, w);
  const note = why === 'other' ? clean(await askText('Why is the difference right?', '', 'Settle it') || '').slice(0, 120) : '';
  if (why === 'other' && !note) return;
  const now = look(), by = myName() || S.lastBy || '';
  if (now.key !== was.key) return holderOf(id) ? settleGap(id, w) : closeSheet(); // changed meanwhile: asked again, with the difference as it is now
  if (why !== 'free') {
    keepLinks(new Map([[id, putSlot(now.r, w, { gap: { d: now.t.diff, why, ...(note ? { note } : {}), by, at: today() } })]]), [], ['Settled', id, `${s.name} of ${holderName(now.r)}: ${d} ${over ? 'more' : 'less'} paid. ${note || GAP_WHY[why]}`], by);
    toast('Settled ✓'); return pageOf(id, w);
  }
  // the newest payment gives its extra back first
  let extra = now.t.diff; const cut = { ...s.cut }, freed = [];
  [...now.pays].sort((a, b) => byAt(b, a)).forEach(p => { const x = extra > 0 ? Math.min(p.amount, inPayCur(extra, s.cur, s.rate, p) || 0) : 0; if (!x) return; extra = round2(extra - inCur({ ...p, amount: x }, s.cur, s.rate)); cut[p.id] = round2(p.amount - x); freed.push([p, x]); });
  const ids = s.ids.filter(x => cut[x] !== 0);
  keepLinks(new Map([[id, putSlot(now.r, w, { ids, cut })]]), freed.map(([p]) => p.id), ['Linked', id, `${s.name} of ${holderName(now.r)}: ${freed.map(([p, x]) => `${money(x, p.cur)} of payment ${payLine(p)} is free again`).join('; ')}`], by);
  toast(`${freed.map(([p, x]) => money(x, p.cur)).join(' and ')} is free ✓`); pageOf(id);
}
function unsettle(id, w) {
  const r = holderOf(id), s = r && slotOf(r, w);
  if (!s || !seesCost()) return;
  if (s.gap) keepLinks(new Map([[id, putSlot(r, w, { gap: null })]]), [], ['Settled', id, `Undone: ${s.name} of ${holderName(r)}`], myName() || S.lastBy || '');
  pageOf(id);
}
// on a payment's own page (admins): each place it was used for, with its share, and what is left of it to link
function stockLinks(r) {
  if (!seesCost()) return '';
  const links = linkedTo(), uses = links.get(r.id) || [], free = uses.length ? freeOf(r, uses) : 0, d = r.dn && deliveryOf(r.dn);
  const row = (act, id, icon, tone, t, s, amt = '') => `<button class="row go" data-act="${act}" data-id="${esc(id)}"><span class="ntile ${tone}">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${esc(t)}</span></span>${s ? `<span class="s">${esc(s)}</span>` : ''}</span>${amt ? `<span class="amt">${amt}</span>` : ''}</button>`;
  const rows = [...uses.map(u => row(u.r.load ? 'openLoad' : 'openReceipt', u.r.id, u.r.load ? 'truck' : 'ship', 'quiet', u.r.load ? u.r.to : `Goods received ${holderName(u.r)}`, `For ${u.w === 'g' ? 'the goods' : slotName(u.r, u.w)}`, uses.length > 1 || free > 0 ? money(u.part, r.cur) : '')),
    ...(free > 0 && r.restOk !== free ? [row('placePay', r.id, 'link', 'in', 'Link the rest of it', 'Not used for anything yet', money(free, r.cur))] : []),
    ...(!uses.length && !r.worker && !r.regular && !d && !r.deleted && holders().length ? [row('placePay', r.id, 'link', 'quiet', 'Link to goods or a truck', '')] : [])];
  return `${rows.length ? `<div class="card list inset ent-list">${rows.join('')}</div>` : ''}${free > 0 && r.restOk !== free ? `<p class="center tk-unlink"><button class="link" data-act="restOk" data-id="${esc(r.id)}">Nothing more to link</button></p>` : ''}${d ? `<button class="btn ghost" data-act="openDelivery" data-id="${esc(d.id)}" style="margin-bottom:10px">${ico('truck')} Delivery note ${esc(d.no)}</button>` : ''}`;
}
// from a payment: which goods or cost was it for? The places still to tally, the ones that come nearest to what is left of it first
function placePicker(eid) {
  const e = expenseOf(eid), links = linkedTo();
  if (!e || !seesCost()) return;
  const uses = links.get(eid) || [], free = uses.length ? spareOf(e, uses, links) : e.amount, part = { ...e, amount: free };
  const list = holders().flatMap(r => slotsOf(r).map(w => ({ r, w, s: slotOf(r, w), left: leftToLink(r, w, links) }))).filter(x => (x.left.amt > 0 || (x.s.goods && !x.s.amt)) && !uses.some(u => u.r.id === x.r.id && u.w === x.w))
    .map(x => { const v = inCur(part, x.left.cur, x.left.rate); return { ...x, off: x.left.amt && v !== null ? Math.abs(v - x.left.amt) / Math.max(v, x.left.amt) : 1 }; }).sort((a, b) => a.off - b.off || String(b.r.date || b.r.out).localeCompare(String(a.r.date || a.r.out)));
  openSheet(`${head('What was it for?', 'stock', `${uses.length ? `${money(free, e.cur)} left of the payment` : money(e.amount, e.cur)} to ${e.paidTo}`)}
    ${list.length ? `<p class="muted ln-hint">Goods and costs that do not tally yet, the nearest amount first.</p><div class="card list inset">${list.map(({ r, w, s, left, off }) => `<button class="row" data-act="pickPlace" data-id="${esc(r.id)}" data-w="${w}" data-e="${esc(eid)}"><span class="ntile ${off < 0.01 ? 'in' : 'quiet'}">${ico(r.load ? 'truck' : 'ship')}</span><span class="main"><span class="t"><span class="tt">${esc(s.name[0].toUpperCase() + s.name.slice(1))}</span>${off < 0.01 ? '<i class="tag">The same amount</i>' : ''}</span><span class="s">${esc([holderName(r), r.load ? 'on the way' : (r.sup && (live(S.suppliers).find(u => u.id === r.sup) || {}).name) || r.from].filter(Boolean).join(' · '))}</span></span><span class="amt">${left.amt ? `${esc(cost(left.amt, left.cur))}<small>to link</small>` : ''}</span></button>`).join('')}</div>` : empty('Everything tallies already', 'Open the goods received or the truck it was for, and link it there.')}`);
  comeBack(() => detail('E', eid));
}
function pickPlace(id, w, eid) { const r = holderOf(id); if (!r) return placePicker(eid); pickFor = slotKey(r, w); return pickPay(id, w, eid); }
function restOk(eid) {
  const e = expenseOf(eid), free = e && freeOf(e, linkedTo().get(eid) || []);
  if (!e || !seesCost()) return;
  update({ expenses: S.expenses.map(x => (x.id === eid ? { ...x, restOk: free } : x)) });
  detail('E', eid); toast('Left as it is ✓');
}
