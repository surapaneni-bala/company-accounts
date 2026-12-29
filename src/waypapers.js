/* ---------- a truck's costs from its papers (owner, 29 Dec 2026: will it detect the customs bill and the association fee by itself?) ---------- */
// The customs bill, the freight association's bill, a bank slip or a seller's invoice is read (slipread.js, readTruckPaper), its payment is
// looked for in Accounts, and all of it is shown first: nothing is kept before the person saves. What cannot be read is still kept as a paper.
const MAX_PAPERS = 12, PAID_AFTER = 45, PAID_BEFORE = 5; // a bill is paid within these days of its date
const paperButton = (id, label, sub) => `<label class="slip-pick"><span class="ntile in">${ico('receipt')}</span><span><b>${label}</b><small>${sub}</small></span><input type="file" class="file-in" accept="image/*,application/pdf" multiple data-way="${esc(id)}"></label>`;
// a truck's or a delivery's own papers, and those on the payments linked to it
const papersOf = r => [r.id, ...new Set(slotsOf(r).flatMap(w => slotOf(r, w).ids))].flatMap(id => filesFor(id)).filter(f => f.type !== 'profile');
const costGuess = text => ([['port', /association/i], ['duty', /customs? duty|customs|\bduty\b/i], ['clearing', /clear/i], ['port', /border|permit/i], ['handling', /offload|loading/i]].find(([, re]) => re.test(text)) || ['freight'])[0];
const splitOf = t => (COST_TYPES.find(([k]) => k === t) || [])[2] || 'value';

async function paperText(p) {
  const mine = p.mime === 'application/pdf' ? await pdfText(new Uint8Array(p.data)).catch(() => '') : '', own = { ...readTruckPaper(mine), text: mine };
  if (own.bills.length) return own;
  // the bank's page has its words in it, a government bill has not: that one is read as a picture, by the company's own Google Drive
  try { const text = await photoText(p), seen = readTruckPaper(text); return { ...seen, slip: own.slip || seen.slip, text }; }
  catch (e) { return { ...own, why: e.offline ? 'There is no internet to read it with.' : e.message }; }
}
// the payments a paper may be: the same money, in the right days, not used up elsewhere. The one with the bank's own number is certain
function paysFor(x, slip, links = linkedTo()) {
  const sure = slip && slip.ref && slipAlready(slip), day = x.at || '';
  if (sure && sure.sure) return [sure.e];
  return live(S.expenses).filter(e => !e.from && e.cur === x.cur && cents(e.amount) === cents(x.amount) && e.at.slice(0, 10) >= plusDays(day || today(), day ? -PAID_BEFORE : -WAY_DAYS) && (!day || e.at.slice(0, 10) <= plusDays(day, PAID_AFTER)))
    .map(e => ({ e, far: Math.abs(new Date(e.at.slice(0, 10)) - new Date(day || today())), truck: WAY_COST.test(`${e.paidTo} ${e.reason}`), free: freeOf(e, links.get(e.id) || []) > 0.004 })).sort((a, b) => b.free - a.free || b.truck - a.truck || a.far - b.far).slice(0, 6).map(c => c.e);
}
// an invoice without its slip: a seller we bought from before, named in it, and what was paid to that seller and is not used up
function sellerIn(text) {
  const words = new Set(String(text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u));
  return [...live(S.suppliers).map(u => u.name), ...live(S.receipts).filter(y => !y.stub).map(sellerOf), ...loads().filter(j => !j.stub).flatMap(j => j.goods.map(sellerOf))].find(n => { const own = n.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !/^(ltd|limited|the|and|co)$/.test(w)); return own.length && tellingWord(n) && own.every(w => words.has(w)); }) || '';
}
function paysTo(name) {
  const w = tellingWord(name), links = linkedTo();
  return w ? live(S.expenses).filter(e => !e.from && !e.worker && tellingWord(e.paidTo) === w && e.at.slice(0, 10) >= plusDays(today(), -WAY_DAYS) && freeOf(e, links.get(e.id) || []) > 0.004).sort((a, b) => byAt(b, a)).slice(0, 6) : [];
}
// one paper → what it adds: costs, a seller's goods, or only the paper
function paperRows(p, x) {
  const rows = x.bills.map(b => ({ kind: 'cost', bill: true, t: b.t, what: [b.what, b.ref].filter(Boolean).join(' '), amt: b.amount, cur: b.cur || 'USD', at: b.at, pays: paysFor({ ...b, cur: b.cur || 'USD' }, x.slip && x.slip.amount === b.amount ? x.slip : null) }));
  const s = x.slip && !x.bills.some(b => b.amount === x.slip.amount) ? { ...x.slip, at: x.slip.at.slice(0, 10) } : null, pays = s ? paysFor(s, x.slip) : [], e = pays[0], text = e ? `${e.paidTo} ${e.reason}` : s ? `${s.to} ${s.why}` : '';
  if (s && !e) rows.push({ kind: 'keep', what: `Bank slip: ${paidInText(s.amount, s.cur)} to ${s.to}`, note: 'This payment is not in Accounts yet. Enter it with Pay, and choose this same paper there.' });
  else if (s && WAY_COST.test(text) && !x.invoice) rows.push({ kind: 'cost', t: costGuess(text), what: clean(e.reason || e.paidTo).slice(0, 120), amt: e.amount, cur: e.cur, rate: e.rate, at: s.at, pays });
  else if (s || x.invoice) { const from = e ? e.paidTo : sellerIn(x.text); rows.push({ kind: 'goods', from, unsure: !e, ref: (x.invoice || {}).ref || '', amt: (x.invoice && (x.invoice.cur || (e && e.cur)) && x.invoice.amount) || 0, cur: (x.invoice || {}).cur || (e ? e.cur : 'USD'), pays: e ? pays : paysTo(from) }); }
  return (rows.length ? rows : [{ kind: 'keep', what: 'Not recognised', note: x.why || 'It is kept with the truck. Type its cost yourself, if it is one.' }]).map(r => ({ pays: [], ...r, p }));
}
// the same bill twice, or one that is on the truck already
function markKnown(rows, r) {
  const key = (t, amt, cur) => `${t}|${cents(amt)}|${cur}`, seen = r ? r.costs.map(c => ({ k: key(c.t, c.amt, c.cur), what: c.what })) : [], paid = new Set(r ? r.costs.flatMap(paysOf) : []), out = new Map();
  // the bills first: their slips, in files of their own, are then known
  [...rows].sort((a, b) => !!b.bill - !!a.bill).forEach(x => {
    if (x.kind !== 'cost') return out.set(x, x);
    const k = key(x.t, x.amt, x.cur), pays = x.pays.filter(e => !paid.has(e.id)), same = seen.filter(c => c.k === k), known = (x.pays[0] && paid.has(x.pays[0].id)) || same.some(c => c.what === x.what) || (same.length > 0 && !pays.length);
    if (known) return out.set(x, { ...x, kind: 'keep', what: `${COST_NAME[x.t]}, ${cost(x.amt, x.cur)}`, note: 'The same cost is on the truck already, or in another of these papers. Only the paper is kept.' });
    seen.push({ k, what: x.what }); if (pays[0]) paid.add(pays[0].id);
    out.set(x, { ...x, pays });
  });
  return rows.map(x => out.get(x));
}
let paperJob = null;
async function wayPapers(input) {
  const id = input.dataset.way, files = [...input.files].slice(0, MAX_PAPERS), more = input.files.length - files.length;
  input.value = '';
  if (!files.length || !seesCost()) return;
  const job = paperJob = { id }, head1 = () => head('What the papers say', 'stock', id ? loadOf(id).to : '');
  openSheet(`${head1()}<p class="slip-wait"><i class="spin" aria-hidden="true"></i><span>Reading ${plural(files.length, 'paper')}… This takes up to half a minute.</span></p>`);
  const read = await Promise.all(files.map(async file => { try { const p = await prepareFile(file); return { p, x: await paperText(p) }; } catch (e) { return { bad: `${file.name}: ${e.message}` }; } }));
  if (paperJob !== job || !$('.slip-wait', $('#sheet'))) return; // closed meanwhile
  const good = read.filter(x => x.p), plates = good.flatMap(x => (x.x.bills.length ? x.x.plates : [])), names = plates.filter((x, i, a) => a.indexOf(x) === i);
  const to = id || (openLoads().find(r => good.some(g => g.x.plates.some(n => r.to.replace(/[^A-Za-z0-9]/g, '').toUpperCase().includes(n)))) || {}).id || '', r = to ? loadOf(to) : null;
  Object.assign(job, { rows: markKnown(good.flatMap(x => paperRows(x.p, x.x)), r), files: good.map(x => x.p), seen: r ? JSON.stringify([r.costs, r.goods]) : '' });
  openSheet(`${head('What the papers say', 'stock', r ? r.to : 'For a truck on the way')}
    ${[...read.filter(x => x.bad).map(x => x.bad), ...(more > 0 ? [`Only ${MAX_PAPERS} papers at once: choose the other ${more} afterwards.`] : [])].map(t => `<p class="note warn">${esc(t)}</p>`).join('')}
    <form data-form="wayPapers" data-id="${esc(to)}">
      ${id ? '' : `<div class="two pp-for"><label class="fld"><span>For which truck</span><select name="load">${openLoads().map(x => `<option value="${esc(x.id)}" ${x.id === to ? 'selected' : ''}>${esc(x.to)}</option>`).join('')}<option value="" ${to ? '' : 'selected'}>A new truck</option></select></label>${textField('to', 'Its name', 'e.g. Truck 7', names.length ? `Truck ${names[0]}` : '', false)}</div>`}
      <div class="card list inset pp">${job.rows.map(foundRow).join('')}</div>
      <p class="muted ln-hint">Look over the amounts and the payments. Everything can be changed afterwards, and the papers are kept with the truck.</p>
      <div class="foot"><p class="err"></p><button class="btn primary" ${good.length ? '' : 'disabled'}>Save these</button></div></form>`);
  sheetTyped = true;
}
function foundRow(x, i) {
  const sel = (name, label, options) => `<label class="fld"><span>${label}</span><select name="${name}${i}">${options}</select></label>`, file = `<small class="muted">${esc(x.p.name)}</small>`;
  const links = linkedTo(), free = x.pays.filter(e => freeOf(e, links.get(e.id) || []) > 0.004), used = x.pays.length && !free.length ? links.get(x.pays[0].id)[0] : null;
  const pay = sel('pay', 'Its payment', `${free.map((e, k) => `<option value="${esc(e.id)}" ${k || x.unsure ? '' : 'selected'}>${esc(`${x.unsure ? `${money(e.amount, e.cur)}, ` : ''}${e.paidTo}, ${fmtDate(e.at.slice(0, 10))}`)}</option>`).join('')}<option value="" ${x.unsure ? 'selected' : ''}>${free.length ? (x.unsure ? 'Choose it' : 'None of these') : used ? `Used for ${esc(useName(used))} already` : 'Not found in Accounts'}</option>`);
  if (x.kind === 'keep') return `<div class="cost-row"><span>${esc(x.what)}${file}</span><b></b><p class="pp-note">${esc(x.note)}</p></div>`;
  if (x.kind === 'goods') return `<div class="cost-row"><span>Goods${x.ref ? `, invoice ${esc(x.ref)}` : ''}${file}</span><b>${x.amt ? esc(cost(x.amt, x.cur)) : ''}</b><div class="pp-in"><label class="fld"><span>Who sold them</span><input name="from${i}" value="${esc(x.from)}" maxlength="80" placeholder="Empty: only keep the paper" autocomplete="off"></label>${pay}</div>${x.amt ? '' : '<p class="pp-note">Type the invoice’s total and its items under Change: they cannot be read from the paper safely.</p>'}</div>`;
  return `<div class="cost-row"><span>${esc(x.what)}${file}</span><b>${esc(cost(x.amt, x.cur))}</b><div class="pp-in">${sel('t', 'What it is', `${COST_TYPES.map(([k, n]) => `<option value="${k}" ${k === x.t ? 'selected' : ''}>${n}</option>`).join('')}<option value="">Only keep the paper</option>`)}${pay}</div></div>`;
}
async function saveWayPapers(f) {
  const job = paperJob, el = f.elements;
  if (!job || !job.rows) return;
  const at = el.load ? el.load.value : f.dataset.id, was = at ? loadOf(at) : null;
  if (at && (!was || was.got || (at === f.dataset.id && JSON.stringify([was.costs, was.goods]) !== job.seen))) return formErr(f, null, 'This truck was changed on another phone while this was open. Close it and choose the papers again.');
  const picked = (at === f.dataset.id ? job.rows : markKnown(job.rows, was)).map((x, i) => ({ ...x, eid: el[`pay${i}`] ? el[`pay${i}`].value : '', t: el[`t${i}`] ? el[`t${i}`].value : '', from: el[`from${i}`] ? clean(el[`from${i}`].value) : '' })), twice = picked.map(x => x.eid).filter((e, i, a) => e && a.indexOf(e) !== i)[0];
  if (twice) { const e = expenseOf(twice); return formErr(f, null, `The payment of ${money(e.amount, e.cur)} to ${e.paidTo} is chosen for two papers. Let one of them go without a payment.`); }
  // of a bigger payment only this much; of one that is used elsewhere already, nothing without being asked: it is then linked by hand
  const links = linkedTo(), linkOf = (eid, amt, cur) => { const e = eid && expenseOf(eid), free = e ? freeOf(e, links.get(eid) || []) : 0; return !e || free < 0.005 ? [[], {}] : e.cur === cur && amt && e.amount > amt + 0.004 ? [[eid], { [eid]: Math.min(amt, free) }] : [[eid], {}]; };
  const costs = picked.filter(x => x.kind === 'cost' && x.t).map(x => { const [ids, cut] = linkOf(x.eid, x.amt, x.cur), rate = x.rate || (expenseOf(x.eid) || {}).rate || rateNow(); return withPays({ t: x.t, what: x.what, amt: x.amt, cur: x.cur, ...(x.cur !== 'USD' ? { rate } : {}), split: splitOf(x.t) }, ids, cut); });
  let goods = was ? was.goods : [];
  picked.filter(x => x.kind === 'goods' && x.from).forEach(x => {
    const word = tellingWord(x.from), i = goods.findIndex(g => word && tellingWord(sellerOf(g)) === word), [ids, cut] = linkOf(x.eid, x.amt, x.cur), old = i < 0 ? { from: x.from, origin: '', what: '', ref: '', gcur: x.cur, ...(x.cur !== 'USD' ? { grate: (expenseOf(x.eid) || {}).rate || rateNow() } : {}), note: '', lines: [] } : goods[i];
    const pays = [...new Set([...(old.gpay || []), ...ids])], now = { ...old, ref: old.ref || x.ref, ...(!old.lines.length && !old.amt && x.amt && (old.gcur || 'USD') === x.cur ? { amt: x.amt } : {}), ...(pays.length ? { gpay: pays } : {}), ...(Object.keys(cut).length ? { gcut: { ...(old.gcut || {}), ...cut } } : {}) };
    goods = i < 0 ? [...goods, now] : goods.map((g, k) => (k === i ? now : g));
  });
  const by = myName() || S.lastBy || '', id = at || newLoad({ to: clean(el.to.value).slice(0, 80) || 'Truck' }, by), r = loadOf(id), n = costs.length + (goods.length - r.goods.length);
  if (costs.length || (goods.length && goods !== r.goods)) keepLoad(id, x => ({ ...x, costs: [...x.costs, ...costs], goods }), ['Edited', id, `${r.to}, from its papers: ${[...costs.map(c => `${COST_NAME[c.t]} ${cost(c.amt, c.cur)}`), ...goods.slice(r.goods.length).map(sellerOf)].join(', ') || 'payments linked'}`]);
  rememberImp([...costs, ...goods.map(g => ({ pays: g.gpay || [] }))].flatMap(paysOf));
  paperJob = null; sheetTyped = false;
  const lost = [];
  for (const p of job.files) try { await keepFile({ for: id, type: 'attachment', name: p.name, mime: p.mime }, p.data); } catch (e) { lost.push(`${p.name}: ${e.message}`); }
  loadDetail(id); toast(n > 0 ? `${plural(n, 'thing')} added from the papers ✓` : 'The papers are kept ✓');
  if (lost.length) await say(`Saved, but not every paper could be kept:\n\n${lost.join('\n')}`);
}
