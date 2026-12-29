/* ---------- a prepared file: pictures, papers, goods received and payments, looked over once and saved together ---------- */
// Owner, 29 Dec 2026: "do this in one push for all bulk uploads and bulk input in one go then reviewing". Claude (or anyone) prepares a
// .json file; an admin opens it here, sees every line, takes out what is wrong and saves the rest with their own code. The file only
// adds: it can change or delete nothing that is in the app, and nothing of it is kept until Save.
// { "brookfield": 1, "title": "…",
//   "payments": [{ "as": "truck", "date", "cur": "USD|SSP", "rate", "amount", "to", "reason", "mode": "Cash|Bank" }],
//   "goods": [{ "as": "steel", "date", "ref", "supplier", "origin", "cur", "rate", "note", "pays": ["E-… or #truck"],
//               "lines": [{ "item", "qty", "unit", "amt", "kg", "group" }], "costs": [{ "t", "what", "amt", "cur", "rate", "split", "pays": […] }] }],
//   "links": [{ "to": "Y-…", "cost": 0 (which cost, or "goods"), "pays": ["E-… or #truck"] }],   payments for goods already in the app
//   "files": [{ "for": "M-… | Y-… | E-… | N-… | #truck | item:its name", "photo": true | "paper": "quote|slip", "name", "mime", "data": base64 }] }
const BUNDLE_MAX = 100 * 1024 * 1024, BUNDLE_MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
let bundle = null; // the file being looked over: { title, lines: [{ kind, name, info, warn, on, src, blob? }] }
const bundleText = (v, n) => clean(v === undefined || v === null ? '' : String(v)).slice(0, n);
const bundleNum = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const itemNamed = name => live(S.stock).find(m => m.name.toLowerCase() === clean(name).toLowerCase());
const recordOf = id => itemOf(id) || receiptOf(id) || S.expenses.find(e => e.id === id && !e.deleted) || needOf(id);

// the file, read and checked as strictly as a form: { title, payments, goods, files }, or an error that says where
function readBundle(text) {
  let o;
  try { o = JSON.parse(text); } catch { throw new Error('This is not a prepared file for the app.'); }
  if (!o || o.brookfield !== 1) throw new Error('This is not a prepared file for the app.');
  const all = k => (o[k] === undefined ? [] : Array.isArray(o[k]) && o[k].every(x => x && typeof x === 'object') ? o[k] : bad(`"${k}" is not a list`)), names = new Set();
  const bad = why => { throw new Error(`The prepared file has a mistake, so nothing of it was taken: ${why}.`); };
  const day = (v, at) => (DATE_RE.test(v || '') && v <= today() ? v : bad(`${at} has no proper day`));
  const as = (v, at) => { if (v === undefined) return ''; if (!/^[\w-]{1,40}$/.test(v) || names.has(v)) bad(`${at} has a wrong or repeated name`); names.add(v); return v; };
  const cash = (x, curs, at) => { const cur = curs.includes(x.cur || 'USD') ? x.cur || 'USD' : bad(`${at} is in ${bundleText(x.cur, 10)}`), rate = cur === 'USD' ? undefined : bundleNum(x.rate) || bad(`${at} has no rate`); return { cur, rate }; };
  const payments = all('payments').map((p, i) => { const at = `payment ${i + 1}`;
    return { as: as(p.as, at), date: day(p.date, at), ...cash(p, CURS, at), amount: bundleNum(p.amount) || bad(`${at} has no amount`), to: bundleText(p.to, 120) || bad(`${at} does not say who was paid`), reason: bundleText(p.reason, 300) || bad(`${at} has no reason`), mode: ['Cash', 'Bank'].includes(p.mode) ? p.mode : bad(`${at} is neither Cash nor Bank`) }; });
  const paid = new Set(), pays = (v, at) => (v === undefined ? [] : Array.isArray(v) ? v : bad(`${at} has wrong payments`)).map(id => {
    if (paid.has(id)) bad(`${at} uses a payment twice`);
    paid.add(id);
    return /^#/.test(id) ? (payments.some(p => p.as && `#${p.as}` === id) ? id : bad(`${at} names a payment that is not in the file`)) : S.expenses.some(e => e.id === id && !e.deleted) ? id : bad(`${at} names a payment that is not in Accounts`); });
  const goods = all('goods').map((g, i) => { const at = `delivery ${i + 1}`, m = cash(g, BUY_CURS, at);
    const lines = (Array.isArray(g.lines) && g.lines.length ? g.lines : bad(`${at} has no goods`)).map((l, j) => ({ item: bundleText(l.item, 160) || bad(`${at}, line ${j + 1} has no item`), qty: bundleNum(l.qty) || bad(`${at}, line ${j + 1} does not say how many`), unit: bundleText(l.unit, 20) || 'pcs', amt: bundleNum(l.amt ?? 0) ?? bad(`${at}, line ${j + 1} has a wrong amount`), kg: bundleNum(l.kg ?? 0) ?? bad(`${at}, line ${j + 1} has a wrong weight`), group: bundleText(l.group, 60) }));
    const costs = (g.costs === undefined ? [] : Array.isArray(g.costs) ? g.costs : bad(`${at} has wrong costs`)).map((c, j) => { const w = `${at}, cost ${j + 1}`; return { t: COST_NAME[c.t] ? c.t : bad(`${w} is of no known kind`), what: bundleText(c.what, 120), amt: bundleNum(c.amt) || bad(`${w} has no amount`), ...cash(c, BUY_CURS, w), split: SPLIT_NAME[c.split] ? c.split : bad(`${w} does not say how it is spread`), pays: pays(c.pays, w) }; });
    const r = landedCost({ gcur: m.cur, grate: m.rate, lines, costs });
    if (r.err) bad(`${at} needs ${r.err}`);
    return { as: as(g.as, at), date: day(g.date, at), ref: bundleText(g.ref, 60), supplier: bundleText(g.supplier, 80), origin: bundleText(g.origin, 40), note: bundleText(g.note, 500), ...m, lines, costs, pays: pays(g.pays, at), lc: r.lines.map(l => l.unit), total: r.total }; });
  const links = all('links').map((k, i) => { const at = `link ${i + 1}`, y = receiptOf(k.to) || bad(`${at} is for goods that are not in the app`);
    if (k.cost !== 'goods' && !y.costs[k.cost]) bad(`${at} is for a cost that is not there`);
    const l = { to: k.to, cost: k.cost, pays: pays(k.pays, at), key: slotKey(y, k.cost === 'goods' ? 'g' : k.cost) };
    return l.pays.length ? l : bad(`${at} has no payment`); });
  const inFile = goods.flatMap(g => g.lines.map(l => l.item.toLowerCase()));
  const files = all('files').map((f, i) => { const at = `picture or paper ${i + 1}`, to = String(f.for || '');
    if (!BUNDLE_MIME[f.mime] || (f.photo && f.mime === 'application/pdf')) bad(`${at} is not a photo or a PDF`);
    if (f.paper !== undefined && !PAPER_NAME[f.paper]) bad(`${at} is of no known kind`);
    if (/^#/.test(to) ? !names.has(to.slice(1)) : /^item:/.test(to) ? !itemNamed(to.slice(5)) && !inFile.includes(clean(to.slice(5)).toLowerCase()) : !recordOf(to)) bad(`${at} belongs to something that is not in the app (${bundleText(to, 60)})`);
    let bytes; try { bytes = fromB64(String(f.data || '')); } catch { bad(`${at} is damaged`); }
    if (!bytes.length || bytes.length > MAX_FILE) bad(`${at} is empty or bigger than 8 MB`);
    return { to, type: f.photo ? 'photo' : 'attachment', paper: f.paper || '', name: bundleText(f.name, 120) || `file.${BUNDLE_MIME[f.mime]}`, mime: f.mime, blob: new Blob([bytes], { type: f.mime }) }; });
  if (!payments.length && !goods.length && !links.length && !files.length) bad('there is nothing in it');
  return { title: bundleText(o.title, 120) || 'Prepared file', payments, goods, links, files };
}

const nameOfRecord = id => { const m = itemOf(id), y = receiptOf(id), e = S.expenses.find(x => x.id === id), n = needOf(id); return m ? m.name : y ? `Goods received ${y.ref || fmtDate(y.date)}` : e ? `${e.paidTo}, ${money(e.amount, e.cur)}` : n ? n.t : id; };
// the payment or delivery of the file that is in the app already (the file opened again): its papers and links go to that one
function bundleKnown({ payments, goods }) {
  const same = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase(), out = {};
  payments.forEach(p => { const e = live(S.expenses).find(x => x.cur === p.cur && x.amount === p.amount && x.at.slice(0, 10) === p.date && same(x.paidTo, p.to)); if (p.as && e) out[`#${p.as}`] = e.id; });
  goods.forEach(g => { const y = g.ref && live(S.receipts).find(x => same(x.ref, g.ref) && x.date === g.date); if (g.as && y) out[`#${g.as}`] = y.id; });
  return out;
}
// each line as it is shown: what looks to be in the app already starts unticked, and says so
function bundleLines({ payments, goods, links, files }, known) {
  const held = linkedTo(), named = Object.fromEntries([...payments.map(p => [`#${p.as}`, p.to]), ...goods.map(g => [`#${g.as}`, `Goods received ${g.ref || g.date}`])]);
  const taken = ids => ids.some(id => held.has(known[id] || id)) ? 'One of its payments is linked to goods already' : '';
  return [
    ...payments.map(p => ({ kind: 'payments', src: p, name: p.to, info: [p.reason, fmtDate(p.date), p.mode].join(' · '), amt: money(p.amount, p.cur), warn: live(S.expenses).some(e => e.cur === p.cur && e.amount === p.amount && e.at.slice(0, 10) === p.date) ? 'The same amount on the same day is in Accounts already' : '' })),
    ...goods.map(g => ({ kind: 'goods', src: g, name: [g.supplier, g.ref].filter(Boolean).join(' · ') || 'Goods received', info: `${g.lines.length} item${g.lines.length === 1 ? '' : 's'} · ${fmtDate(g.date)}`, amt: money(g.total / 100, 'USD'), more: g.lines.map(l => `${plain(l.qty)} ${l.unit} ${l.item}`),
      warn: (g.ref && live(S.receipts).some(y => (y.ref || '').toLowerCase() === g.ref.toLowerCase()) ? 'Goods with this invoice number are in the warehouse already' : '') || taken([...g.pays, ...g.costs.flatMap(c => c.pays)]) })),
    ...links.map(k => { const y = receiptOf(k.to), c = y.costs[k.cost]; return { kind: 'links', src: k, name: `${c ? c.what || COST_NAME[c.t] : 'The goods'}, ${y.ref || fmtDate(y.date)}`, info: `Paid by: ${k.pays.map(id => (named[id] ? `${named[id]} (new)` : nameOfRecord(id))).join('; ')}`, amt: c ? cost(c.amt, c.cur) : cost(goodsAmt(y), y.gcur || 'USD'), warn: taken(k.pays) }; }),
    ...files.map(f => { const m = /^item:/.test(f.to) ? itemNamed(f.to.slice(5)) : null, id = m ? m.id : known[f.to] || f.to, has = filesFor(id).filter(x => !isOldVersion(x));
      return { kind: f.type === 'photo' ? 'photos' : 'papers', src: f, blob: f.blob, name: /^item:/.test(f.to) ? clean(f.to.slice(5)) : named[f.to] || nameOfRecord(id), info: f.type === 'photo' ? '' : f.name,
        warn: f.type === 'photo' ? (has.some(x => x.type === 'photo') ? 'Has a photo' : '') : has.some(x => x.name === f.name) ? 'This paper is there already' : '' }; }),
  ].map(l => ({ ...l, on: !l.warn }));
}
const BUNDLE_KINDS = [['payments', 'Payments for Accounts'], ['goods', 'Goods received'], ['links', 'Payments to link'], ['papers', 'Papers'], ['photos', 'Pictures']];
const bundleButton = () => `<label class="row"><span class="dot">${ico('get')}</span><span class="main"><span class="t"><span class="tt">Bring in a prepared file</span></span><span class="s">Pictures, papers, goods and payments in one go; you look it over first</span></span><input type="file" class="file-in" accept=".json,application/json" data-bundle></label>`;
async function bundlePicked(input) {
  const file = input.files[0];
  input.value = '';
  if (!file || !seesCost()) return;
  try {
    if (file.size > BUNDLE_MAX) throw new Error('This file is bigger than 100 MB. Ask for it in two parts.');
    const b = readBundle(await file.text());
    const known = bundleKnown(b);
    bundle = { title: b.title, known, lines: bundleLines(b, known) };
  } catch (e) { return say(e.message); }
  bundleSheet();
}
function bundleSheet() {
  const pics = [], tick = (l, i) => `<input type="checkbox" name="l${i}" ${l.on ? 'checked' : ''} aria-label="Save ${esc(l.name)}">`, warn = l => (l.warn ? stateTag('warn', 'warn', l.warn) : '');
  const row = ([l, i]) => `<div class="bn-row"><label>${tick(l, i)}<span class="bn-main"><b>${esc(l.name)}</b><small class="muted">${esc(l.info)}</small>${warn(l)}</span>${l.amt ? `<span class="bn-amt">${l.amt}</span>` : ''}</label>${l.more ? `<details><summary>See the items</summary><ul>${l.more.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}</div>`;
  const card = ([l, i]) => { pics.push(URL.createObjectURL(l.blob)); return `<label class="bn-pic">${tick(l, i)}<img src="${pics[pics.length - 1]}" alt="" loading="lazy"><span>${esc(l.name)}</span>${warn(l)}</label>`; };
  const lines = bundle.lines.map((l, i) => [l, i]);
  openSheet(`${head('Look it over', 'get', bundle.title)}
    <p class="hint">Nothing is saved yet. Take the tick off anything that is wrong. What seems to be in the app already has no tick.</p>
    <form data-form="bundle">${BUNDLE_KINDS.map(([k, title]) => { const of = lines.filter(([l]) => l.kind === k); return of.length ? `<h3 class="subh">${title} (${of.length})</h3><div class="${k === 'photos' ? 'bn-pics' : 'card bn-list'}">${of.map(k === 'photos' ? card : row).join('')}</div>` : ''; }).join('')}
      <div class="foot"><p class="err"></p><button class="btn primary"></button></div></form>`);
  $$('.bn-pic img').forEach(im => im.addEventListener('load', () => URL.revokeObjectURL(im.src), { once: true }));
  bundleCount($('#sheet form'));
}
const bundleTicked = f => bundle.lines.filter((l, i) => f.elements[`l${i}`].checked);
function bundleCount(f) { const n = bundleTicked(f).length, b = $('.foot button', f); b.disabled = !n; b.textContent = n ? `Save ${n === bundle.lines.length ? (n === 1 ? 'it' : `all ${n}`) : `these ${n}`}` : 'Nothing is ticked'; }
async function saveBundle(f) {
  if (!bundle || !seesCost()) return;
  const mine = bundle, lines = bundleTicked(f), of = k => lines.filter(l => l.kind === k).map(l => l.src);
  // a paper or a cost may hang on a payment or a delivery that had its tick taken off
  const gone = mine.lines.filter(l => !lines.includes(l) && l.src.as && !mine.known[`#${l.src.as}`]).map(l => `#${l.src.as}`), lost = lines.find(l => [l.src.to, ...(l.src.pays || []), ...(l.src.costs || []).flatMap(c => c.pays)].some(x => gone.includes(x)));
  if (lost) return formErr(f, null, `"${lost.name}" belongs to something you took the tick off. Tick that again, or take the tick off both.`);
  if (!await unlock(`Enter the password to save ${lines.length === 1 ? 'it' : `these ${lines.length}`}.`) || bundle !== mine) return;
  const held = linkedTo(), clash = of('goods').flatMap(g => [...g.pays, ...g.costs.flatMap(c => c.pays)]).concat(of('links').flatMap(k => k.pays)).find(id => !/^#/.test(id) && (held.has(id) || !S.expenses.some(e => e.id === id && !e.deleted)));
  if (clash || of('links').some(k => { const y = receiptOf(k.to); return !y || slotKey(y, k.cost === 'goods' ? 'g' : k.cost) !== k.key; })) return formErr(f, null, 'A payment or the goods it is for were changed on another phone meanwhile. Open the prepared file again.');
  bundle = null; // a second tap saves nothing twice
  $('.foot button', f).disabled = true;
  const by = myName() || S.lastBy || '', ids = { ...mine.known };
  of('payments').forEach(p => {
    const [[id], seq] = nextIds('E', 1, S.seq);
    update({ seq, expenses: [...S.expenses, { id, cur: p.cur, amount: p.amount, rate: p.rate, paidTo: p.to, reason: p.reason, location: '', project: '', mode: p.mode, at: `${p.date}T12:00`, manualDate: true, by, createdAt: stampSec(), batch: null }] });
    if (p.as) ids[`#${p.as}`] = id;
  });
  of('goods').forEach(g => { const id = bundleGoods(g, by, ids); if (g.as) ids[`#${g.as}`] = id; });
  of('links').forEach(k => { // as pickPay does, several at once
    const pays = k.pays.map(x => ids[x] || x), at = stampSec(), y = receiptOf(k.to);
    update({ expenses: S.expenses.map(e => (pays.includes(e.id) ? { ...e, imp: k.to } : e)),
      receipts: S.receipts.map(r => (r.id !== k.to ? r : { ...r, ...(k.cost === 'goods' ? { gpay: [...(r.gpay || []), ...pays] } : { costs: r.costs.map((c, j) => (j === k.cost ? withPays(c, [...paysOf(c), ...pays]) : c)) }), editedAt: at, editedBy: by })),
      log: logWith([['Linked', k.to, `${slotName(y, k.cost === 'goods' ? 'g' : k.cost)} of ${y.ref || y.date} ↔ ${pays.map(nameOfRecord).join('; ')}`]], by) });
  });
  render();
  let bad = 0;
  const files = lines.filter(l => l.blob).map(l => l.src);
  for (const x of files) {
    try {
      const p = await prepareFile(new File([x.blob], x.name, { type: x.mime })), to = /^item:/.test(x.to) ? (itemNamed(x.to.slice(5)) || {}).id : ids[x.to] || x.to;
      if (!to) throw new Error('its item is not there');
      await keepFile({ for: to, type: x.type, name: p.name, mime: p.mime, ...(p.mime === 'application/pdf' && /^E-/.test(to) ? slipFacts(await pdfSlip(p)) : {}), ...(x.paper ? { paper: x.paper } : {}) }, p.data);
    } catch { bad++; }
  }
  update({ log: logWith([['Brought in', '—', `Prepared file "${mine.title}": ${BUNDLE_KINDS.map(([k, t]) => [t.toLowerCase(), of(k).length]).filter(([, n]) => n).map(([t, n]) => `${n} ${t}`).join(', ')}`]], by) });
  closeAll(); render();
  toast(`${lines.length - bad} saved ✓`);
  if (bad) say(`${bad} picture${bad === 1 ? '' : 's'} or papers could not be kept on this ${thisDevice()}. Open the prepared file again: the ones that are missing have a tick.`);
}
// one delivery, kept as the form keeps it (saveReceive): new items first, then the import, then its payments remember it
function bundleGoods(g, by, ids) {
  const of = l => l.map(x => ids[x] || x), lines = g.lines.map(l => { const m = itemNamed(l.item); return { m: m ? m.id : newItem({ name: l.item, unit: l.unit, cat: l.group || guessCat(l.item), markup: DEFAULT_MARKUP }, by), qty: l.qty, amt: l.amt, ...(l.kg ? { kg: l.kg } : {}) }; });
  const costs = g.costs.map(c => withPays({ t: c.t, ...(c.what ? { what: c.what } : {}), amt: c.amt, cur: c.cur, ...(c.rate ? { rate: c.rate } : {}), split: c.split }, of(c.pays)));
  const sup = live(S.suppliers).find(u => u.name.toLowerCase() === g.supplier.toLowerCase()), [[id], seq] = nextIds('Y', 1, S.seq), gpay = of(g.pays), paid = new Set([...gpay, ...costs.flatMap(paysOf)]);
  update({ seq, expenses: S.expenses.map(e => (paid.has(e.id) ? { ...e, imp: id } : e)),
    receipts: [...S.receipts, { id, date: g.date, ref: g.ref, ...(sup ? { sup: sup.id } : { from: g.supplier }), origin: g.origin, gcur: g.cur, ...(g.rate ? { grate: g.rate } : {}), lines, costs, ...(gpay.length ? { gpay } : {}), lc: g.lc, note: g.note, by, createdAt: stampSec() }],
    log: logWith([['Received', id, `Goods received ${g.ref || g.date}: ${lines.length} line${lines.length === 1 ? '' : 's'} · landed ${money(g.total / 100, 'USD')}`]], by) });
  firstPrices(lines.map(l => l.m), by);
  return id;
}
