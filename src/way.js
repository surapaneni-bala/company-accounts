/* ---------- goods on the way: a truck or container with the goods of one or several sellers (owner, 29 Dec 2026) ---------- */
// "When a large payment is done to Uganda or a Chinese factory it should suggest a slot in the warehouse, and that payment might be
// combined in a truck with other items." A truck (load: a trips record, J) holds each seller's goods, with their own invoice and
// payments, and the costs of the whole truck, typed once. None of it is stock until it arrived: then the goods are counted and become
// one "goods received" for each seller, with its share of every cost (by weight or by value) and its payments (paylinks.js).
const WAY_LIMIT = 1000, WAY_DAYS = 90; // asked about from this many US dollars on, for payments of the last days
const WAY_STAGES = [['paid', 'Paid'], ['loaded', 'Loaded'], ['border', 'At the border'], ['arrived', 'Arrived']];
const WAY_WORDS = /\b(uganda\w*|kampala|kenya\w*|mombasa|nairobi|china|chinese|guangzhou|foshan|yiwu|shenzhen|shanghai|qingdao|tianjin|dubai|nimule|elegu|factory|container|consignment|shipment|shipping|freight|customs?|e[- ]?permit|border|clearing|import(?:s|ed)?|trailer)\b/i;
const WAY_NOT = /\b(travel\w*|trips?|flights?|expenses?|salary|wages?|loan|rent|hire|hiring|visa|hotel)\b/i; // money for people and journeys, wherever they went
const WAY_COST = /\b(freight|shipping|transport\w*|trailer|truck\w*|customs?|clearance|clearing|border|e[- ]?permit|offload\w*)\b/i;
const loadOf = id => S.trips.find(j => j.id === id && j.load && !j.deleted);
const loads = () => S.trips.filter(j => j.load && !j.deleted);
const openLoads = () => loads().filter(j => !j.got && !j.stub);
const sellerOf = g => (g.sup && (live(S.suppliers).find(u => u.id === g.sup) || {}).name) || g.from || '';
const lineName = l => (l.m ? (itemOf(l.m) || { name: 'An item no longer in the list' }).name : l.t), lineUnit = l => (l.m ? (itemOf(l.m) || {}).unit : l.unit) || 'pcs';
const goodsTotal = g => (g.lines.length ? goodsAmt(g) : g.amt || 0);
const goodsUsd = g => toUsd(goodsTotal(g), g.gcur || 'USD', g.grate) || 0;
const loadUsd = r => round2(r.goods.reduce((t, g) => t + goodsUsd(g), 0) + r.costs.reduce((t, c) => t + (toUsd(c.amt, c.cur, c.rate) || 0), 0));
const isLate = r => !!r.eta && r.eta < today() && !r.got;
const goodsWhat = g => g.what || (g.lines.length ? `${plain(g.lines[0].qty)} ${lineUnit(g.lines[0])} ${lineName(g.lines[0])}${g.lines.length > 1 ? ` and ${g.lines.length - 1} more` : ''}` : 'What it is, not typed yet');

/* ---------- which payments to ask about ---------- */
// a seller the company knows: a supplier abroad, or one whose goods were received or are on their way. Its first telling word is enough
const PLACE_WORDS = /^(the|and|for|ltd|south|sudan|juba|uganda|kampala|china|kenya|east|africa|united|general|trading|company|limited|enterprises?|group|international|building|construction|steel|hardware|metal|supplies|factory|machinery)$/i;
const tellingWord = name => String(name || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).find(w => w.length > 2 && !PLACE_WORDS.test(w));
function sellerWords() {
  const names = [...live(S.suppliers).filter(u => u.country && !/south sudan/i.test(u.country)).map(u => u.name), ...live(S.receipts).filter(y => !y.stub && y.origin && !/south sudan/i.test(y.origin)).map(sellerOf), ...loads().filter(r => !r.stub).flatMap(r => r.goods.map(sellerOf))];
  return new Set(names.map(tellingWord).filter(Boolean));
}
function mayBeGoods(e, words = sellerWords()) {
  const usd = toUsd(e.amount, e.cur, e.rate || rateNow());
  if (!(usd >= WAY_LIMIT) || e.deleted || e.worker || e.regular || e.imp || e.dn || e.way || e.from || e.at.slice(0, 10) < plusDays(today(), -WAY_DAYS)) return false;
  const text = [e.paidTo, e.reason, e.location, e.note].filter(Boolean).join(' ');
  return !WAY_NOT.test(text) && (WAY_WORDS.test(text) || text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w => words.has(w)));
}
const toAskAbout = () => { const words = sellerWords(); return seesCost() ? live(S.expenses).filter(e => mayBeGoods(e, words)).sort((a, b) => byAt(b, a)) : []; };
// asked once a large payment is saved, and from the warehouse and the 🔔 until it is answered (an office manager's payment: by an admin)
function wayAsk(eid) {
  const e = expenseOf(eid);
  if (!e || !seesCost()) return false;
  const row = (act, icon, t, s, tone = '', id = '') => `<button class="row go" data-act="${act}" data-e="${esc(eid)}" data-id="${esc(id)}"><span class="ntile ${tone}">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${esc(t)}</span></span>${s ? `<span class="s">${esc(s)}</span>` : ''}</span></button>`;
  const open = openLoads(), cost1 = WAY_COST.test(`${e.paidTo} ${e.reason}`);
  const goods = [row('wayGoods', 'ship', 'Yes, on a new truck', 'Opens a slot for these goods; others can join them later', cost1 ? '' : 'in'),
    ...open.map(r => row('wayGoods', 'truck', `Yes, together with: ${r.to}`, [r.goods.map(sellerOf).filter(Boolean).join(', '), r.eta && `expected ${fmtDate(r.eta)}`].filter(Boolean).join(' · '), '', r.id))];
  const paid = row('placePay', 'link', 'It pays for goods or costs already in the app', 'A deposit’s balance, an invoice, a cost that does not tally yet', '', eid);
  const border = row('wayCost', 'swap', 'It is a truck, customs or border cost', 'Typed once for the whole truck, and shared over its goods', cost1 ? 'in' : '');
  openSheet(`${head('Are goods coming for this?', 'stock', `${money(e.amount, e.cur)} to ${e.paidTo}`)}
    <p class="muted ln-hint">${esc([e.reason, fmtDate(e.at.slice(0, 10)), e.by && `by ${e.by}`].filter(Boolean).join(' · '))}</p>
    <div class="card list inset">${(cost1 ? [border, ...goods, paid] : [...goods, paid, border]).join('')}</div>
    <div class="card list inset gap">${row('wayNo', 'no', 'No, nothing is coming for this', 'It is not asked again', 'quiet')}</div>
    <p class="center gap"><button class="link" data-act="closeSheet">Ask me later</button></p>`);
}
function wayNo(eid) {
  const e = expenseOf(eid);
  if (!e || !seesCost()) return;
  update({ expenses: S.expenses.map(x => (x.id === eid ? { ...x, way: 'no' } : x)) });
  closeAll(); render();
  toast('It is not asked again', ['Undo', () => { update({ expenses: S.expenses.map(x => { if (x.id !== eid) return x; const { way, ...rest } = x; return rest; }) }); render(); }]);
}

/* ---------- the page in the warehouse ---------- */
const stageAt = r => (r.got ? 3 : Math.max(0, WAY_STAGES.findIndex(([k]) => k === r.st)));
const track = r => { const at = stageAt(r); return `<span class="wy-track" role="img" aria-label="${WAY_STAGES[at][1]}">${WAY_STAGES.map((_, i) => `<i class="${i < at ? 'done' : i === at ? 'now' : ''}">${i === at ? ico(at === 3 ? 'tick' : 'truck') : ''}</i>`).join('')}</span>`; };
const etaText = r => (r.got ? `Arrived ${fmtDate(r.got.date)}` : !r.eta ? 'No day given yet' : isLate(r) ? `Late: expected ${fmtDate(r.eta)}` : `Expected ${fmtDate(r.eta)}`);
function loadCard(r) {
  const admin = seesCost() && !r.stub, sellers = [...new Set(r.goods.map(sellerOf).filter(Boolean))];
  return `<button class="wy-card" data-act="openLoad" data-id="${esc(r.id)}"><span class="wy-h"><b>${esc(r.to)}</b>${admin ? `<b class="wy-amt">${money(loadUsd(r), 'USD')}</b>` : ''}</span>${track(r)}
    <span class="wy-f">${stateTag(isLate(r) ? 'warn' : '', isLate(r) ? 'warn' : 'cal', `${WAY_STAGES[stageAt(r)][1]} · ${etaText(r)}`)}${admin && untallied(r) ? stateTag('warn', 'link', `${untallied(r)} to tally`) : ''}</span>
    <span class="wy-s">${r.goods.map(g => `<span><i>${esc(sellerOf(g) || 'Seller not typed')}</i>${esc(goodsWhat(g))}</span>`).join('') || '<span>No goods on it yet</span>'}</span>${sellers.length > 1 ? `<span class="wy-n">${sellers.length} sellers on one truck</span>` : ''}</button>`;
}
// payments with something left that no goods or cost uses yet (split on purpose): the money a buyer or seller still holds
function restPays() {
  return [...linkedTo()].flatMap(([id, uses]) => { const e = expenseOf(id), free = e ? freeOf(e, uses) : 0; return free > 0 && e.restOk !== free ? [{ e, free }] : []; }).sort((a, b) => byAt(b.e, a.e));
}
function wayBody() {
  const admin = seesCost(), open = loads().filter(r => !r.got).sort((a, b) => String(a.eta || '9').localeCompare(String(b.eta || '9')) || String(a.out).localeCompare(String(b.out))), ask = toAskAbout(), rest = admin ? restPays() : [], done = loads().filter(r => r.got).sort((a, b) => b.got.date.localeCompare(a.got.date)).slice(0, 8);
  const row = (act, id, icon, tone, t, s, amt) => `<button class="row go" data-act="${act}" data-id="${esc(id)}"><span class="ntile ${tone}">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${esc(t)}</span></span><span class="s">${esc(s)}</span></span><span class="amt">${amt}</span></button>`;
  return `${ask.length ? `<h3 class="subh">Are goods coming for ${ask.length === 1 ? 'this' : 'these'}?</h3><div class="card list inset">${ask.slice(0, 3).map(e => row('wayAsk', e.id, 'cash', 'in', e.paidTo, [e.reason, fmtDate(e.at.slice(0, 10))].filter(Boolean).join(' · '), money(e.amount, e.cur))).join('')}</div>${ask.length > 3 ? `<p class="muted ln-hint">And ${ask.length - 3} more, once these are answered.</p>` : ''}` : ''}
    ${open.length ? `${ask.length ? '<h3 class="subh">On the way</h3>' : ''}<div class="wy-list">${open.map(loadCard).join('')}</div>` : ask.length ? '' : empty('Nothing is on the way', admin ? 'After a large payment to a seller abroad the app asks if goods are coming. A slot can also be opened here at any time.' : 'Trucks and containers on their way show here once an admin has entered them.')}
    ${admin && S.expenses.length ? paperButton('', 'Read a truck’s papers', 'Customs bill, association fee, bank slips, invoices') : ''}
    ${rest.length ? `<h3 class="subh">Paid, not used for goods yet</h3><div class="card list inset">${rest.map(({ e, free }) => row('placePay', e.id, 'link', 'quiet', e.paidTo, `Left of ${money(e.amount, e.cur)}, ${fmtDate(e.at.slice(0, 10))}`, money(free, e.cur))).join('')}</div>` : ''}
    ${done.length ? `<details class="more"><summary>Arrived (${done.length})</summary><div class="card list inset">${done.map(r => row('openLoad', r.id, 'tick', 'quiet', r.to, etaText(r), r.stub ? '' : money(loadUsd(r), 'USD'))).join('')}</div></details>` : ''}`;
}

/* ---------- one truck ---------- */
// the costs goods from the same country usually had, and this truck has not yet
function costsMissing(r) {
  const from = new Set(r.goods.map(g => clean(g.origin || '').toLowerCase()).filter(Boolean)), past = live(S.receipts).filter(y => !y.stub && from.has(clean(y.origin || '').toLowerCase())).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6), has = new Set(r.costs.map(c => c.t));
  return COST_TYPES.map(([k]) => k).filter(k => !has.has(k) && past.length && past.filter(y => y.costs.some(c => c.t === k)).length * 2 >= past.length);
}
const costWords = l => l.map(k => COST_NAME[k][0].toLowerCase() + COST_NAME[k].slice(1)).join(', ');
function loadDetail(id) {
  const r = loadOf(id);
  if (!r) return false;
  const admin = seesCost() && !r.stub, at = stageAt(r), miss = admin && !r.got ? costsMissing(r) : [];
  const lines = g => (g.lines.length ? `<ul class="wy-lines">${g.lines.map(l => `<li><span>${esc(lineName(l))}</span><b>${plain(l.qty)} ${esc(lineUnit(l))}</b></li>`).join('')}</ul>` : '');
  const share = admin && !r.got && r.goods.length > 1 && r.costs.length ? shareLoad(r.goods.map(g => ({ kg: g.lines.reduce((t, l) => t + (l.kg || 0), 0), usd: goodsUsd(g) })), r.costs) : null;
  const carries = i => (share ? `<p class="muted wy-share">Its share of the truck’s costs: ${money(round2(share.reduce((t, s, j) => t + (toUsd(s.shares[i], r.costs[j].cur, r.costs[j].rate) || 0), 0)), 'USD')}</p>` : '');
  const acts = i => (r.got ? '' : `<div class="cost-acts"><button type="button" class="link" data-act="wayGoods" data-id="${esc(id)}" data-i="${i}">${ico('pen')} Change</button><button type="button" class="link" data-act="moveGoods" data-id="${esc(id)}" data-i="${i}">${ico('truck')} To another truck</button></div>`);
  const total = g => (goodsTotal(g) ? cost(goodsTotal(g), g.gcur || 'USD') : '—'), title = g => esc(sellerOf(g) || 'Seller not typed'), info = g => [g.what, g.origin, g.ref && `Invoice ${g.ref}`, g.note].filter(Boolean).join(' · ');
  const goods = r.goods.map((g, i) => (admin && !r.got ? costRow(r, `g${i}`, title(g), info(g), esc(total(g)), `${lines(g)}${carries(i)}${acts(i)}`) : `<div class="cost-row"><span>${title(g)}<small class="muted">${esc(admin ? info(g) : g.what || '')}</small></span><b>${admin ? esc(total(g)) : ''}</b><div class="cost-pays">${lines(g)}</div></div>`)).join('');
  const got = r.got && admin ? (r.got.ys || []).map(receiptOf).filter(Boolean) : [], count = lastCount(r);
  openSheet(`${head(r.to, 'stock', etaText(r))}
    <div class="wy-steps">${WAY_STAGES.map(([k, t], i) => `<${admin && !r.got ? `button type="button" data-act="loadStage" data-id="${esc(id)}" data-v="${k}"` : 'div'} class="${i < at ? 'done' : i === at ? 'now' : ''}"><i>${ico(i < at || r.got ? 'tick' : ['cash', 'box', 'swap', 'get'][i])}</i><b>${t}</b><small>${esc(k === 'arrived' ? (r.got ? dayMonth(r.got.date) : r.eta ? dayMonth(r.eta) : '') : (r.steps || {})[k] ? dayMonth(r.steps[k]) : '')}</small></${admin && !r.got ? 'button' : 'div'}>`).join('')}</div>
    ${admin ? `<div class="it-top"><div class="dbig">${money(loadUsd(r), 'USD')}</div><p class="muted">Goods and costs together${r.got ? '' : ', so far'}</p>${r.got ? '' : tallySum(r)}</div>` : ''}
    ${count && !r.got ? `<p class="note">${esc(count.by)} counted these goods on ${esc(fmtDate(count.createdAt.slice(0, 10)))}. The numbers are filled in when you tap It arrived.</p>` : ''}
    ${!r.got && admin ? `<button class="btn primary" data-act="arrive" data-id="${esc(id)}">${ico('get')} It arrived</button>` : !r.got && r.goods.some(g => g.lines.length) ? `<button class="btn primary" data-act="countLoad" data-id="${esc(id)}">${ico('list')} Count the goods</button>` : ''}
    ${got.length ? `<h3 class="subh">In stock as</h3><div class="card list inset">${got.map(y => `<button class="row go" data-act="openReceipt" data-id="${esc(y.id)}"><span class="ntile">${ico('ship')}</span><span class="main"><span class="t"><span class="tt">${esc(sellerOf(y) || 'Goods received')}</span></span><span class="s">${esc([y.ref, plural(y.lines.length, 'item')].filter(Boolean).join(' · '))}</span></span></button>`).join('')}</div>` : r.got && admin ? `<p class="note">Its goods received were deleted. <button class="link" data-act="reopenLoad" data-id="${esc(id)}">Put it back on the way</button></p>` : ''}
    <h3 class="subh">The goods on it</h3>
    ${goods ? `<div class="card list inset">${goods}</div>` : '<p class="muted">None yet.</p>'}
    ${admin && !r.got ? `<button class="btn small ghost" data-act="wayGoods" data-id="${esc(id)}">${ico('plus')} Another seller’s goods</button>` : ''}
    ${admin ? `<h3 class="subh">Costs of the whole truck</h3>
      ${r.costs.length ? `<div class="card list inset">${r.got ? r.costs.map(c => `<div class="cost-row"><span>${esc(COST_NAME[c.t] || c.t)}<small class="muted">${esc(c.what || '')}</small></span><b>${esc(cost(c.amt, c.cur))}</b></div>`).join('') : costRows(r)}</div>` : '<p class="muted">Truck, customs, clearing: typed once here, and shared over the goods when it arrives.</p>'}
      ${miss.length ? `<p class="note">Usually also paid, and not entered yet: ${esc(costWords(miss))}.</p>` : ''}
      ${r.got ? '' : `<button class="btn small ghost" data-act="wayCosts" data-id="${esc(id)}">${ico(r.costs.length ? 'pen' : 'plus')} ${r.costs.length ? 'Add or change the costs' : 'Add its costs'}</button>`}
      <h3 class="subh">Papers</h3>${filesList(papersOf(r))}${r.got ? attachButton(id, `${ico('clip')} Add a paper`) : paperButton(id, 'Add papers', 'Customs bill, association fee, bank slips, invoices: the app reads them')}
      ${r.got ? '' : `<div class="two gap"><button class="btn ghost" data-act="loadForm" data-id="${esc(id)}">${ico('pen')} Name and day</button><button class="btn danger" data-act="deleteLoad" data-id="${esc(id)}">${ico('trash')} Delete</button></div>`}` : ''}`);
  comeBack(() => loadDetail(id));
}
const loadPays = r => slotsOf(r).flatMap(w => slotOf(r, w).ids);
const keepLoad = (id, fn, log) => { const by = myName() || S.lastBy || ''; update({ trips: S.trips.map(x => (x.id === id ? { ...fn(x), editedAt: stampSec(), editedBy: by } : x)), ...(log ? { log: logWith([log], by) } : {}) }); };
function loadStage(id, st) {
  const r = loadOf(id);
  if (!r || r.got || !seesCost()) return;
  if (st === 'arrived') return arriveForm(id);
  if (r.st === st) return;
  const at = WAY_STAGES.findIndex(([k]) => k === st), steps = Object.fromEntries(Object.entries(r.steps || {}).filter(([k]) => WAY_STAGES.findIndex(([x]) => x === k) < at));
  keepLoad(id, x => ({ ...x, st, steps: { ...steps, [st]: (r.steps || {})[st] || today() } }), ['Edited', id, `${r.to}: ${WAY_STAGES[at][1].toLowerCase()}`]);
  loadDetail(id);
}
function newLoad(rec, by) {
  const [[id], seq] = nextIds('J', 1, S.seq);
  update({ seq, trips: [...S.trips, { id, load: 1, out: today(), who: [], st: 'paid', steps: { paid: today() }, goods: [], costs: [], ...rec, by, createdAt: stampSec() }], log: logWith([['Added', id, `On the way: ${rec.to}`]], by) });
  return id;
}
function loadForm(id) {
  const r = loadOf(id);
  if (!r || !seesCost()) return;
  openSheet(`${head('Name and day', 'stock', r.to)}<form data-form="load" data-id="${esc(id)}">${textField('to', 'Truck or container', 'e.g. Truck from Kampala, plate or container no.', r.to)}${dateField('eta', 'Expected on', r.eta, false)}${textField('note', 'Note', 'e.g. the driver’s phone', r.note || '', false)}<div class="foot"><p class="err"></p><button class="btn primary">Save</button></div></form>`);
}
function saveLoad(f) {
  const v = Object.fromEntries(new FormData(f)), r = loadOf(f.dataset.id), to = clean(v.to).slice(0, 80);
  if (!r) return closeSheet();
  if (!to) return formErr(f, 'to', 'Type a name for it');
  keepLoad(r.id, x => ({ ...x, to, eta: DATE_RE.test(v.eta) ? v.eta : undefined, note: clean(v.note) }), ['Edited', r.id, `On the way: ${to}${v.eta ? `, expected ${v.eta}` : ''}`]);
  toast('Saved ✓'); loadDetail(r.id);
}
async function deleteLoad(id) {
  const r = loadOf(id);
  if (!r || !await unlock('Enter the password to delete this.')) return;
  const by = await confirmBy(`Delete “${r.to}”?\n\nIts payments stay in Accounts and can be linked to something else.`), now = loadOf(id);
  if (!by || !now || now.got) return;
  const pays = loadPays(now);
  update({ trips: S.trips.map(x => (x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x)), log: logWith([['Deleted', id, `On the way: ${now.to}`]], by) });
  rememberImp(pays);
  closeAll(); goStock('way'); toast('Deleted ✓');
}

/* ---------- a seller's goods ---------- */
// what is known already fills the form: the payment, and the order or the quote of the task it was for
function goodsFrom(e) {
  const n = e && needOf(e.need), q = n && (n.order || ((n.quotes || []).length === 1 ? n.quotes[0] : null)), sup = q && live(S.suppliers).find(u => u.id === q.sup), known = sup || live(S.suppliers).find(u => tellingWord(u.name) && e && `${e.paidTo} ${e.reason}`.toLowerCase().includes(tellingWord(u.name)));
  const past = known ? null : live(S.receipts).filter(y => !y.stub && e && sameName(sellerOf(y), e.paidTo)).pop(), qty = q && (q.qty || n.qty), amt = q && q.price > 0 && qty > 0 ? round2(q.price * qty) : 0;
  return { from: known ? known.name : e ? e.paidTo : '', origin: (known && known.country) || (past && past.origin) || ((e && `${e.paidTo} ${e.reason}`.match(/\b(uganda|china|kenya)\b/i)) || [''])[0].replace(/^./, c => c.toUpperCase()), gcur: (q && q.cur) || 'USD', grate: q && q.rate, what: n ? n.t : '', need: n ? n.id : '',
    lines: q && amt ? [{ t: n.t, unit: n.unit || 'pcs', qty, amt }] : [] };
}
async function goodsForm(loadId, i, eid) {
  const r = loadId ? loadOf(loadId) : null, old = r && i !== '' && i !== undefined ? r.goods[+i] : null, e = eid && expenseOf(eid);
  if ((loadId && !r) || !seesCost()) return;
  const d = old || goodsFrom(e), ton = d.lines.every(l => !l.kg || l.kg >= 100), rows = d.lines.map(l => ({ ...l, w: l.kg ? (ton ? l.kg / 1000 : l.kg) : '', ...(l.m ? {} : { m: '__new', nname: l.t, nunit: l.unit }) }));
  openSheet(`${head(old ? 'Change the goods' : 'Goods on the way', 'stock', old ? r.to : e ? `${money(e.amount, e.cur)} to ${e.paidTo}` : 'Paid for, not here yet')}
    <form data-form="wayGoods" data-id="${esc(loadId || '')}" data-i="${old ? +i : ''}" data-e="${esc(eid || '')}" data-need="${esc(d.need || '')}" data-seen="${esc(old ? slotKey(r, `g${+i}`) : '')}">
      ${old || loadId ? '' : `<div class="two">${textField('to', 'Truck', 'e.g. Truck 7', '', false)}${dateField('eta', 'Expected', '', false)}</div>`}
      <div class="two"><label class="fld"><span>Who sold them</span><input name="from" list="dl-sup" value="${esc(sellerOf(d))}" maxlength="80" autocomplete="off" required></label>
        <label class="fld"><span>From <em>(country)</em></span><input name="origin" value="${esc(d.origin || '')}" maxlength="40" placeholder="e.g. Uganda" autocomplete="off"></label></div>
      <datalist id="dl-sup">${live(S.suppliers).map(u => `<option value="${esc(u.name)}">`).join('')}</datalist>
      <div class="two"><label class="fld"><span>What it is</span><input name="what" value="${esc(d.what || '')}" maxlength="120" placeholder="e.g. Steel for the warehouse" autocomplete="off"></label>
        <label class="fld"><span>Invoice no.</span><input name="ref" value="${esc(d.ref || '')}" maxlength="60" autocomplete="off"></label></div>
      <div class="two"><label class="fld"><span>Invoiced in</span><select name="gcur">${BUY_CURS.map(k => `<option ${k === (d.gcur || 'USD') ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="fld grate" ${(d.gcur || 'USD') === 'USD' ? 'hidden' : ''}><span>How many made 1 US dollar</span><input name="grate" inputmode="decimal" value="${esc(d.grate || '')}" autocomplete="off"></label></div>
      <label class="fld way-amt"><span>What their whole invoice comes to</span><input name="amt" inputmode="decimal" value="${esc(d.lines.length ? '' : d.amt || '')}" placeholder="Leave empty if you do not know it yet" autocomplete="off"></label>
      <details class="more" ${rows.length ? 'open' : ''}><summary>The items, one by one</summary>
        <p class="muted ln-hint">Can wait until it arrives. The weight is needed to share the truck’s cost by weight.</p>
        <div class="fld wu-pick"><span>Weights in</span><div class="segs"><label><input type="radio" name="wu" value="t" ${ton ? 'checked' : ''}><span>Tons</span></label><label><input type="radio" name="wu" value="kg" ${ton ? '' : 'checked'}><span>kg</span></label></div></div>
        <div class="rlines">${(rows.length ? rows : [{}]).map(recvLine).join('')}</div>
        <button type="button" class="btn small ghost" data-act="addRecvLine">${ico('plus')} Another line</button>
        <details class="more"><summary>Paste a list</summary><label class="fld"><span>One item a line: item, how many, unit, line total, weight, group</span><textarea class="plain rpaste" rows="5" placeholder="Binding wire 1.8 mm | 10 | rolls | 254 | 0.25" spellcheck="false" autocomplete="off"></textarea></label><button type="button" class="btn small" data-act="pasteRecv">Fill the lines</button></details></details>
      ${textField('note', 'Note', '', d.note || '', false)}
      <div class="foot"><div class="btotal"><span>Their invoice</span><b class="way-total">—</b></div><p class="err"></p><button class="btn primary">${old ? 'Save the changes' : 'Keep it as on the way'}</button></div>
    </form>${old ? `<p class="center gap"><button class="link quiet" data-act="dropGoods" data-id="${esc(loadId)}" data-i="${+i}">Take these goods off the truck</button></p>` : ''}${stockLists()}`);
  refreshReceive($('#sheet form'));
}
function wayTotal(f, y) {
  const total = $('.way-total', f), typed = $('.way-amt', f);
  if (!total) return;
  typed.hidden = y.lines.length > 0;
  const n = y.lines.length ? (y.lines.every(l => l.amt !== null) ? goodsAmt(y) : null) : parseNum(f.elements.amt.value);
  total.textContent = n ? cost(n, y.gcur) : '—';
}
function saveGoods(f) {
  const { v, rows, y, badLine } = readReceive(f), loadId = f.dataset.id, i = f.dataset.i, r = loadId ? loadOf(loadId) : null, old = i !== '' && r ? r.goods[+i] : null, from = clean(v.from).slice(0, 80);
  if ((loadId && (!r || r.got)) || (i !== '' && (!old || slotKey(r, `g${i}`) !== f.dataset.seen))) return formErr(f, null, 'This was changed on another phone while it was open. Close it and open it again.');
  if (!from) return formErr(f, 'from', 'Who sold them?');
  if (badLine) { badLine.el.closest('details').open = true; $('input,select', badLine.el).focus(); return formErr(f, null, 'Each line needs its item, how many, and numbers for what it cost and its weight.'); }
  if (y.gcur !== 'USD' && !(y.grate > 0)) return formErr(f, 'grate', `Type how many ${y.gcur} made 1 US dollar`);
  const amt = v.amt && !rows.length ? parseNum(v.amt) : 0;
  if (amt === null) return formErr(f, 'amt', 'Type the amount as a number');
  const sup = live(S.suppliers).find(u => u.name.toLowerCase() === from.toLowerCase()), by = myName() || S.lastBy || '', { sup: _s, from: _f, amt: _a, grate: _g, need: _n, ...keep } = old || {};
  const g = { ...keep, from, ...(sup ? { sup: sup.id } : {}), origin: clean(v.origin), what: clean(v.what).slice(0, 120), ref: clean(v.ref), gcur: y.gcur, ...(y.gcur !== 'USD' ? { grate: y.grate } : {}), ...(amt ? { amt } : {}), note: clean(v.note), ...(f.dataset.need ? { need: f.dataset.need } : {}),
    lines: rows.map(l => ({ ...(l.m && l.m !== '__new' ? { m: l.m } : { t: l.nname.slice(0, 160), unit: l.nunit.slice(0, 20), ...(l.cat ? { cat: l.cat } : {}) }), qty: l.qty, amt: l.amt, ...(l.kg ? { kg: l.kg } : {}) })) };
  let id = loadId, w = i;
  if (!id) { id = newLoad({ to: clean(v.to).slice(0, 80) || `Goods from ${from}`, ...(DATE_RE.test(v.eta) ? { eta: v.eta } : {}), goods: [g] }, by); w = 0; }
  else { w = old ? +i : r.goods.length; keepLoad(id, x => ({ ...x, goods: old ? x.goods.map((z, j) => (j === +i ? g : z)) : [...x.goods, g] }), ['Edited', id, `${r.to}: goods from ${from}${goodsTotal(g) ? `, ${cost(goodsTotal(g), g.gcur)}` : ''}`]); }
  toast(old ? 'Saved ✓' : 'On the way ✓');
  loadDetail(id);
  const eid = f.dataset.e;
  if (eid && !old) return pickPlace(id, `g${w}`, eid); // its payment, linked at once; a bigger one is asked how much of it is for these goods
}
async function dropGoods(id, i) {
  const r = loadOf(id), key = r && slotKey(r, `g${i}`);
  if (!r || r.got || key === 'gone' || !await sure(`Take the goods from ${sellerOf(r.goods[i]) || 'this seller'} off “${r.to}”?\n\nTheir payments stay in Accounts and can be linked to something else.`, 'Take them off', true)) return;
  const now = loadOf(id);
  if (!now || slotKey(now, `g${i}`) !== key) return loadDetail(id);
  const pays = now.goods[i].gpay || [];
  keepLoad(id, x => ({ ...x, goods: x.goods.filter((_, j) => j !== i) }), ['Edited', id, `${now.to}: goods from ${sellerOf(now.goods[i])} taken off`]);
  rememberImp(pays); loadDetail(id); toast('Taken off ✓');
}
// two sellers' goods go on one truck after all, or one order is split off: the goods move with their payments. The last goods of a
// truck take its costs and papers along, and the empty slot goes
async function moveGoods(id, i) {
  const r = loadOf(id), key = r && slotKey(r, `g${i}`);
  if (!r || r.got || key === 'gone' || !seesCost()) return;
  const others = openLoads().filter(x => x.id !== id), alone = r.goods.length === 1;
  if (alone && !others.length) return say('There is no other truck on the way yet.\n\nOpen a slot for the other goods first, or tap “Another seller’s goods” here.');
  const to = await askBox({ text: `Where do the goods from ${sellerOf(r.goods[i]) || 'this seller'} go?`, choices: [...others.map(x => [x.id, x.to, [x.goods.map(sellerOf).filter(Boolean).join(', '), etaText(x)].filter(Boolean).join(' · ')]), ...(alone ? [] : [['new', 'On a truck of their own', '']]), [null, 'Go back']] });
  const now = loadOf(id);
  if (!to) return;
  if (!now || now.got || slotKey(now, `g${i}`) !== key || (to !== 'new' && (!loadOf(to) || loadOf(to).got))) return say('This was changed on another phone meanwhile. Look at it again.');
  const by = myName() || S.lastBy || '', g = now.goods[i], pays = loadPays(now), last = now.goods.length === 1, target = to === 'new' ? newLoad({ to: `Goods from ${sellerOf(g) || 'a seller'}` }, by) : to, at = { editedAt: stampSec(), editedBy: by };
  update({ trips: S.trips.map(x => (x.id === target ? { ...x, goods: [...x.goods, g], ...(last ? { costs: [...x.costs, ...now.costs] } : {}), ...at } : x.id !== id ? x : last ? { ...x, goods: [], costs: [], deleted: stampSec(), deletedBy: by } : { ...x, goods: x.goods.filter((_, j) => j !== i), ...at })),
    ...(last && S.files.some(z => z.for === id) ? { files: S.files.map(z => (z.for === id ? { ...z, for: target } : z)) } : {}), log: logWith([['Edited', target, `Goods from ${sellerOf(g)} moved from ${now.to}`]], by) });
  rememberImp(pays); loadDetail(target); toast('Moved ✓');
}

/* ---------- the costs of the whole truck ---------- */
function costsForm(id, eid) {
  const r = loadOf(id), e = eid && expenseOf(eid);
  if (!r || r.got || !seesCost()) return;
  const guess = e && costGuess(`${e.paidTo} ${e.reason}`);
  const add = e ? [{ t: guess, what: clean(e.reason || e.paidTo).slice(0, 120), amt: e.amount, cur: e.cur, rate: e.rate, split: splitOf(guess), pay: e.id }] : r.costs.length ? [] : [{ t: 'freight' }];
  openSheet(`${head('Costs of the whole truck', 'stock', r.to)}
    <form data-form="wayCosts" data-id="${esc(id)}" data-seen="${esc(JSON.stringify(r.costs))}">
      <p class="muted ln-hint">Each cost once, for everything on it. When it arrives the app shares it over the sellers’ goods.</p>
      <div class="clines">${[...r.costs, ...add].map(costLine).join('')}</div>
      <button type="button" class="btn small ghost" data-act="addCostLine">${ico('plus')} Another cost</button>
      <div class="foot"><p class="err"></p><button class="btn primary">Save the costs</button></div></form>`);
  refreshReceive($('#sheet form'));
}
function saveCosts(f) {
  const { costs, badCost } = readReceive(f), r = loadOf(f.dataset.id);
  if (!r || r.got || JSON.stringify(r.costs) !== f.dataset.seen) return formErr(f, null, 'This was changed on another phone while it was open. Close it and open it again.');
  if (badCost) { $('[name=camt]', badCost.el).focus(); return formErr(f, null, badCost.amt === null ? 'Type each cost as a number.' : `Type how many ${badCost.cur} made 1 US dollar the day that cost was paid.`); }
  const why = costPayErr(costs, r.id);
  if (why) return formErr(f, null, why);
  const by = myName() || S.lastBy || '', out = costsKept(costs, r.id, r.to, today(), by).costs;
  keepLoad(r.id, x => ({ ...x, costs: out }), ['Edited', r.id, `${r.to}: ${out.map(c => `${COST_NAME[c.t]} ${cost(c.amt, c.cur)}`).join(', ') || 'no costs'}`]);
  rememberImp([...r.costs, ...out].flatMap(paysOf));
  toast('Saved ✓'); loadDetail(r.id);
}
// a truck, customs or border payment: for which truck?
async function wayCost(eid) {
  const open = openLoads(), e = expenseOf(eid);
  if (!e || !seesCost()) return;
  if (!open.length) { if (await sure('No truck is on the way in the app yet.\n\nWas this for goods that arrived already? Then link it to their cost. Or open a slot for the truck first.', 'Link it to goods')) placePicker(eid); return; }
  const id = open.length === 1 ? open[0].id : await askBox({ text: 'Which truck was it for?', choices: [...open.map(x => [x.id, x.to, x.goods.map(sellerOf).filter(Boolean).join(', ')]), ['there', 'Goods that arrived already', ''], [null, 'Go back']] });
  if (id === 'there') return placePicker(eid);
  if (id) costsForm(id, eid);
}

/* ---------- it arrived: count, then into stock ---------- */
// an office manager's count comes as a message to the admins (Q, count): nothing is stock until an admin says it arrived
const lastCount = r => live(S.questions || []).filter(q => q.count && q.count.load === r.id && q.count.n.length === r.goods.length && q.count.n.every((a, i) => a.length === r.goods[i].lines.length)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
const countRows = (r, value) => r.goods.map((g, i) => (g.lines.length ? `<h3 class="subh">${esc(sellerOf(g) || 'Goods')}</h3><div class="card list inset">${g.lines.map((l, j) => `<label class="count-row"><span><b>${esc(lineName(l))}</b><small class="muted">${plain(l.qty)} ${esc(lineUnit(l))} were bought</small></span><input name="n${i}_${j}" inputmode="decimal" value="${esc(value(l, i, j))}" placeholder="0" autocomplete="off" aria-label="${esc(lineName(l))}: how many came"></label>`).join('')}</div>` : '')).join('');
const readCount = (f, r) => r.goods.map((g, i) => g.lines.map((_, j) => { const t = f.elements[`n${i}_${j}`].value.trim(), n = t ? parseNum(t) : 0; return n === null || n < 0 ? null : n; }));
function countLoad(id) {
  const r = loadOf(id);
  if (!r || r.got) return;
  openSheet(`${head('Count the goods', 'stock', r.to)}<p class="hint">Type how many really came. An admin sees it and puts them in stock.</p><form data-form="countLoad" data-id="${esc(id)}">${countRows(r, () => '')}${textField('note', 'Anything broken or missing?', '', '', false)}<div class="foot"><p class="err"></p><button class="btn primary">Send the count</button></div></form>`);
}
function sendCount(f) {
  const r = loadOf(f.dataset.id), n = r && !r.got && readCount(f, r);
  if (!n) return closeSheet();
  if (n.flat().includes(null)) return formErr(f, null, 'Type each count as a number.');
  if (!n.flat().some(x => x > 0)) return formErr(f, null, 'Type how many came.');
  const off = r.goods.flatMap((g, i) => g.lines.map((l, j) => (n[i][j] === l.qty ? '' : `${plain(n[i][j])} of ${plain(l.qty)} ${lineName(l)}`))).filter(Boolean), note = clean(f.elements.note.value);
  newMsg({ to: 'admins', text: `I counted the goods of ${r.to}. ${off.length ? `Not as bought: ${off.join('; ')}.` : 'Everything came.'}${note ? ` ${note}` : ''}`.slice(0, 1900), about: { k: 'J', id: r.id, what: `On the way: ${r.to}`.slice(0, 200) }, count: { load: r.id, n } });
  closeAll(); render(); toast('Sent to the admins ✓');
}
async function arriveForm(id) {
  const r = loadOf(id), bare = r && r.goods.findIndex(g => !g.lines.length);
  if (!r || r.got || !seesCost()) return;
  if (!r.goods.length) return say('No goods are on it yet.\n\nTap “Another seller’s goods” first.');
  if (bare >= 0) { if (await sure(`What did ${sellerOf(r.goods[bare]) || 'the seller'} send?\n\nType the items first: how many of each, and what each line cost.`, 'Type the items')) { await goodsForm(id, bare); const d = $('#sheet form details'); if (d) d.open = true; } return; }
  const c = lastCount(r);
  openSheet(`${head('It arrived', 'stock', r.to)}<form data-form="arrive" data-id="${esc(id)}" data-seen="${esc(JSON.stringify([r.goods, r.costs]))}">
      ${dateField('date', 'Arrived on', today(), true)}
      <p class="muted ln-hint">${c ? `Filled in from ${esc(c.by)}’s count. ` : ''}Change a number if fewer came.</p>${countRows(r, (l, i, j) => (c ? c.count.n[i][j] : l.qty))}
      <fieldset class="fld way-short" hidden><legend>What is missing</legend><div class="segs"><label><input type="radio" name="short" value="later" checked><span>Comes later</span></label><label><input type="radio" name="short" value="gone"><span>Will not come</span></label></div><small class="muted">Comes later: it stays on the way, with its share of the invoice. Will not come: what arrived carries the cost.</small></fieldset>
      ${costsMissing(r).length ? `<p class="note">Not entered yet: ${esc(costWords(costsMissing(r)))}. You can also add it afterwards, on the goods received.</p>` : ''}
      <div class="foot"><p class="err"></p><button class="btn primary">Put the goods in stock</button></div></form>`);
  arriveCheck($('#sheet form'));
}
function arriveCheck(f) { const r = loadOf(f.dataset.id); if (r) $('.way-short', f).hidden = !readCount(f, r).some((a, i) => a.some((n, j) => n !== null && n < r.goods[i].lines[j].qty)); }
// what came, divided: per seller its goods received (lines, its share of each cost, its payments) and what is still to come
function arrival(r, n, later) {
  const part = (l, q) => { const amt = round2(l.amt * q / l.qty); return { now: { ...l, qty: q, amt, ...(l.kg ? { kg: Math.round(l.kg * q / l.qty * 1000) / 1000 } : {}) }, rest: { ...l, qty: round2(l.qty - q), amt: round2(l.amt - amt), ...(l.kg ? { kg: Math.round((l.kg - l.kg * q / l.qty) * 1000) / 1000 } : {}) } }; };
  const all = r.goods.map((g, i) => {
    const now = [], rest = [];
    g.lines.forEach((l, j) => { const q = n[i][j]; if (q >= l.qty) now.push({ ...l, qty: q }); else if (later) { const p = part(l, q); if (q) now.push(p.now); rest.push(p.rest); } else if (q) now.push({ ...l, qty: q, of: l.qty }); });
    const pays = paysAt(r, `g${i}`), dealt = rest.length && now.length ? dealPays(g.gcur || 'USD', [goodsAmt({ lines: now }), goodsAmt({ lines: rest })], pays) : null, { gpay, gcut, ggap, ...bare } = g;
    const as = (lines, k) => ({ ...bare, lines, ...(dealt ? (Object.keys(dealt[k]).length ? { gpay: Object.keys(dealt[k]), gcut: dealt[k] } : {}) : { ...(gpay ? { gpay } : {}), ...(gcut ? { gcut } : {}), ...(ggap ? { ggap } : {}) }) });
    return { now: now.length ? as(now, 0) : null, rest: rest.length ? as(rest, 1) : null };
  });
  const here = all.map(x => x.now).filter(Boolean), kg = g => g.lines.reduce((t, l) => t + (l.kg || 0), 0), shares = shareLoad(here.map(g => ({ kg: kg(g), usd: goodsUsd(g) })), r.costs);
  const costs = here.map(() => []);
  r.costs.forEach((c, k) => {
    const s = shares[k].shares, dealt = dealPays(c.cur, s, paysAt(r, String(k))), last = s.reduce((l, x, i) => (x > 0 ? i : l), 0), { gap, ...bare } = c;
    here.forEach((g, i) => { if (!(s[i] > 0)) return; const split = c.split === 'kg' && g.lines.every(l => l.kg > 0) ? 'kg' : goodsUsd(g) > 0 ? (c.split === 'qty' ? 'qty' : 'value') : 'qty';
      costs[i].push(here.length === 1 ? { ...c, split } : withPays({ ...bare, amt: s[i], split, ...(gap && i === last ? { gap } : {}) }, Object.keys(dealt[i]), dealt[i])); });
  });
  return { here: here.map((g, i) => ({ ...g, costs: costs[i] })), rest: all.map(x => x.rest).filter(Boolean) };
}
async function saveArrival(f) {
  const v = Object.fromEntries(new FormData(f)), look = () => { const r = loadOf(f.dataset.id); return r && !r.got && JSON.stringify([r.goods, r.costs]) === f.dataset.seen ? r : null; }, n = look() && readCount(f, look());
  if (!n) return formErr(f, null, 'This was changed on another phone while it was open. Close it and open it again.');
  if (!DATE_RE.test(v.date) || v.date > today()) return formErr(f, 'date', 'Choose the day it arrived');
  if (n.flat().includes(null)) return formErr(f, null, 'Type each count as a number.');
  if (!n.flat().some(x => x > 0)) return formErr(f, null, 'Type how many came.');
  const { here, rest } = arrival(look(), n, v.short !== 'gone'), bad = here.map(g => landedCost(g)).find(x => x.err);
  if (bad) return formErr(f, null, `To work out what one costs, type ${bad.err}.`);
  if (here.some(g => g.lines.length > 100)) return formErr(f, null, 'One seller has more than 100 lines. Split its goods over two trucks first.');
  if (!await unlock('Enter the password to put the goods in stock.')) return;
  const r = look();
  if (!r) return formErr(f, null, 'This was changed on another phone meanwhile. Close it and open it again.');
  const by = myName() || S.lastBy || '', at = stampSec(), pays = loadPays(r);
  here.forEach(g => { g.lines = g.lines.map(({ t, unit, cat, ...l }) => { if (l.m) return l; const same = itemNamed(t); return { ...l, m: same ? same.id : newItem({ name: t, unit: unit || 'pcs', cat: cat || guessCat(t), markup: DEFAULT_MARKUP }, by) }; }); });
  const [ids, seq] = nextIds('Y', here.length, S.seq);
  const ys = here.map(({ amt, need, what, ...g }, i) => ({ id: ids[i], ...g, date: v.date, ref: g.ref || what || r.to, lc: landedCost(g).lines.map(l => l.unit), truck: r.id, by, createdAt: at }));
  const done = new Set(here.map(g => g.need).filter(x => x && !rest.some(g => g.need === x)));
  update({ seq, receipts: [...S.receipts, ...ys], trips: S.trips.map(x => (x.id === r.id ? { ...x, st: 'arrived', steps: { ...(x.steps || {}), arrived: v.date }, got: { date: v.date, ys: ids, by }, editedAt: at, editedBy: by } : x)),
    ...(done.size ? { needs: S.needs.map(x => (done.has(x.id) && !x.deleted && x.status !== 'received' ? { ...x, status: 'received', steps: { ...(x.steps || {}), received: v.date }, editedAt: at, editedBy: by } : x)) } : {}),
    log: logWith(ys.map(y => ['Received', y.id, `Goods received ${y.ref}: ${plural(y.lines.length, 'line')} · landed ${money(landedCost(y).total / 100, 'USD')} · on ${r.to}`]), by) });
  if (rest.length) newLoad({ to: `The rest of ${r.to}`.slice(0, 80), goods: rest }, by);
  rememberImp(pays); firstPrices(ys.flatMap(y => y.lines.map(l => l.m)), by);
  toast(rest.length ? 'In stock. What is missing stays on the way ✓' : 'In stock ✓');
  if (ys.length === 1) receiptDetail(ys[0].id); else loadDetail(r.id);
}
function reopenLoad(id) {
  const r = loadOf(id);
  if (!r || !r.got || !seesCost() || (r.got.ys || []).some(receiptOf)) return loadDetail(id);
  keepLoad(id, x => { const { got, ...rest } = x; return { ...rest, st: 'border' }; }, ['Edited', id, `${r.to}: back on the way`]);
  rememberImp(loadPays(r)); loadDetail(id);
}
