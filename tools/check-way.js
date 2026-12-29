// Payments divided over several costs, and a truck from its payment to the warehouse, in a real browser with the real apps-script/Code.gs
// on fake Google services. Made-up data, on this computer only.
// Usage: node tools/build.js && node tools/check-way.js [folder for pictures]   (Chrome on port 9333 or CDP=…, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path');
const { startSite, openWindow, pause } = require('./browser-kit'), { advice } = require('./sample-slips');
const shots = process.argv[2], ok = what => console.log(`  ok  ${what}`);
const back = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
(async () => {
  setTimeout(() => { console.error('Took more than 60 seconds: stopped'); process.exit(1); }, 60e3).unref();
  const site = await startSite(), key = site.gas.props.KEY, m = (id, name) => ({ id, k: 'M', u: 1, d: { id, name, unit: 'pcs', cat: 'Steel', markup: 10, price: 5 } });
  const e = (n, amount, paidTo, reason, x = {}) => ({ id: `E-A-${n}`, k: 'E', u: 1, d: { id: `E-A-${n}`, cur: 'USD', amount, paidTo, reason, mode: 'Bank', at: `${back(20)}T10:00`, ...x } });
  const y = (n, ref, amt, costs = []) => ({ id: `Y-A-${n}`, k: 'Y', u: 1, d: { id: `Y-A-${n}`, date: back(15), ref, from: 'Sample Steel', origin: 'Uganda', gcur: 'USD', lines: [{ m: 'M-A-1', qty: 10, amt, kg: 100 }], costs, lc: [amt / 10], createdAt: `${back(15)}T0${n}:00:00` } });
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } }, m('M-A-1', 'Old pipe'),
    e(1, 31152, 'Sample Steel', 'Steel'), e(2, 700, 'Sample Agent', 'Clearing'), e(3, 4500000, 'Sample Driver', 'Truck', { cur: 'SSP', rate: 4500 }), e(4, 1012, 'Sample Bank', 'Tax'),
    y(1, 'INV-1', 26182.78, [{ t: 'clearing', amt: 500, cur: 'USD', split: 'value' }, { t: 'freight', amt: 600, cur: 'USD', split: 'kg' }, { t: 'tax', amt: 1000, cur: 'USD', split: 'value' }]), y(2, 'INV-2', 4969.22)] });
  site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: 'admin-pass1' });
  const w = await openWindow(`${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`, { width: 1280 });
  const code = async () => { for (const d of '1234') await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); };
  await w.run(() => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = 'admin-pass1'; f.requestSubmit(); });
  await w.until("pin && pin.mode === 'new'"); await code(); await w.until("pin.mode === 'confirm'"); await code(); await w.until('!pin'); await w.run('closeAll(), syncNow()'); await w.until('S.receipts.length === 2');
  const wait = w.until; w.until = (x, ms = 6000) => wait(x, ms).catch(async e => { throw new Error(`${e.message}\nwaited for: ${x}\non screen: ${await w.run("(document.querySelector('dialog.askbox[open]') || document.querySelector('#sheet')).innerText.slice(0, 700)")}`); });
  const box = "document.querySelector('dialog.askbox[open]')", ask = `${box}?.innerText`;
  const choose = async t => { await w.until(`!!${box} && !${box}.querySelector('.askbox-c[inert]')`); await w.run(x => { const b = [...document.querySelectorAll('dialog.askbox[open] button')].find(z => z.textContent.includes(x)); if (!b) throw new Error(`no "${x}" in: ${document.querySelector('dialog.askbox[open]').innerText}`); b.click(); }, t); await w.until(`!${box}`); };
  const type = async v => { await w.until(`!!${box}?.querySelector('[name=v]')`); await w.run(x => { const d = document.querySelector('dialog.askbox[open]'); d.querySelector('[name=v]').value = x; d.querySelector('.askbox-b .btn:last-child').click(); }, v); };
  const link = (id, at, eid) => w.run((a, b, c) => { payPicker(a, b); document.querySelector(`#payList [data-e="${c}"]`).click(); }, id, at, eid);
  const parts = id => w.run(x => (linkedTo().get(x) || []).map(u => [holderName(u.r), u.w, u.part]), id), tallies = (id, at) => w.run((a, b) => tallyAt(holderOf(a), b).ok, id, at);

  /* ---------- one payment for two deliveries ---------- */
  await link('Y-A-1', 'g', 'E-A-1'); assert.match(await w.until(ask), /more than the goods still need/); await pause(500); if (shots) await w.shot(path.join(shots, 'way-split.png')); await choose('Use $26,182.78 here');
  await w.until("S.receipts[0].gpay"); assert.deepStrictEqual(await parts('E-A-1'), [['INV-1', 'g', 26182.78]]); assert.strictEqual(await tallies('Y-A-1', 'g'), true);
  await w.run("detail('E', 'E-A-1')"); assert.match(await w.run("document.querySelector('#sheet').innerText"), /Link the rest of it[\s\S]*\$4,969\.22/); await pause(300); if (shots) await w.shot(path.join(shots, 'way-payment.png'));
  await w.run("document.querySelector('#sheet [data-act=placePay]').click()"); assert.match(await w.run("document.querySelector('#sheet .list').innerText"), /The same amount[\s\S]*INV-2/); await w.run("document.querySelector('#sheet [data-act=pickPlace]').click()");
  await w.until("S.receipts[1].gpay"); assert.deepStrictEqual(await parts('E-A-1'), [['INV-1', 'g', 26182.78], ['INV-2', 'g', 4969.22]]); assert.strictEqual(await tallies('Y-A-2', 'g'), true);
  ok('a payment bigger than the goods: only what they need is used, and the rest is linked to the next delivery');

  /* ---------- linked whole before, a bit more, a bit less ---------- */
  await w.run("update({ receipts: S.receipts.map(r => r.id === 'Y-A-1' ? { ...r, costs: r.costs.map((c, i) => i === 0 ? { ...c, pay: 'E-A-2' } : c) } : r) }), receiptDetail('Y-A-1')"); // as the app before this kept it
  assert.match(await w.run("document.querySelector('#sheet').innerText"), /\$200 more than this cost/); await w.run("document.querySelector('#sheet [data-act=settleGap]').click()"); await choose('Free the extra $200');
  await w.until("S.receipts[0].costs[0].cut"); assert.deepStrictEqual(await parts('E-A-2'), [['INV-1', '0', 500]]); assert.strictEqual(await w.run("restPays().map(x => x.free).join()"), '200');
  await link('Y-A-1', '1', 'E-A-2'); await w.until("S.receipts[0].costs[1].pay"); assert.deepStrictEqual(await parts('E-A-2'), [['INV-1', '0', 500], ['INV-1', '1', 200]]); // the 200 left goes to the next cost without a question
  await link('Y-A-1', '1', 'E-A-3'); assert.match(await w.until(ask), /Use SSP 1,800,000 here/); await choose('Use SSP 1,800,000 here'); await w.until("(S.receipts[0].costs[1].pays || []).length === 2"); assert.strictEqual(await tallies('Y-A-1', '1'), true);
  await link('Y-A-1', '2', 'E-A-4'); await choose('Use all of it, $1,012'); await w.until("S.receipts[0].costs[2].pay"); assert.strictEqual(await tallies('Y-A-1', '2'), false);
  await w.run("receiptDetail('Y-A-1'), document.querySelector('#sheet [data-act=settleGap]').click()"); await choose('Bank or transfer charge'); await w.until("S.receipts[0].costs[2].gap"); assert.strictEqual(await w.run('untallied(S.receipts[0])'), 0);
  assert.match(await w.run("document.querySelector('#sheet').innerText"), /Settled: \$12 more was paid\. Bank or transfer charge/); await pause(300); if (shots) await w.shot(path.join(shots, 'way-tally.png'));
  await w.run("partPay('Y-A-1', 'g', 'E-A-1'), 1"); await type('30000'); assert.match(await w.until(`${ask}?.includes('Only') && ${ask}`), /Only \$26,182\.78 of this payment is left/); await w.run(`${box}.querySelector('.btn').click()`); await type('26000'); await w.until("S.receipts[0].gcut['E-A-1'] === 26000"); assert.strictEqual(await tallies('Y-A-1', 'g'), false);
  await w.run("partPay('Y-A-1', 'g', 'E-A-1'), 1"); await type('26182.78'); await w.until("S.receipts[0].gcut['E-A-1'] === 26182.78");
  await w.run("unlockedUntil = Date.now() + 6e5, void receiveForm('Y-A-1')"); await w.until("!!document.querySelector('form[data-form=receive]')"); await w.run("(f => { f.elements.note.value = 'x'; f.requestSubmit(); })(document.querySelector('form[data-form=receive]'))"); await w.until("S.receipts[0].note === 'x'");
  assert.strictEqual(await w.run('untallied(S.receipts[0]) + untallied(S.receipts[1])'), 0, 'changing the delivery in its form keeps every share and the settled difference');
  ok('an extra is freed and used for the next cost, pounds for a dollar cost too; a bank charge is settled; a share is typed by hand');

  /* ---------- a large payment opens a truck, a second seller joins, costs once, arrival ---------- */
  const pay = (to, reason, amount) => w.run((a, b, c) => { closeAll(); expenseForm(); const f = document.querySelector('form[data-form=expense]'); f.elements.paidTo.value = a; f.elements.reason.value = b; f.elements.amount.value = c; const u = f.querySelector('[name=cur][value=USD]'); if (u) u.checked = true; f.requestSubmit(); }, to, reason, amount);
  await pay('Sample Tiles Uganda', 'Floor tiles', '3000');
  await choose('Yes, it is right'); await w.until("!!document.querySelector('#sheet [data-act=wayNo]')");
  assert.match(await w.run("document.querySelector('#sheet').innerText"), /Are goods coming for this\?/); await pause(300); if (shots) await w.shot(path.join(shots, 'way-ask.png'));
  await w.run("document.querySelector('#sheet [data-act=wayGoods]').click()"); await w.until("!!document.querySelector('form[data-form=wayGoods]')");
  await w.run(() => { const f = document.querySelector('form[data-form=wayGoods]'); f.elements.to.value = 'Truck 7'; f.elements.what.value = 'Tiles'; f.querySelector('.rpaste').value = 'Floor tile | 100 | boxes | 2000 | 3\nTile glue | 50 | bags | 500 | 1'; pasteReceive(f); f.requestSubmit(); });
  await choose('Use $2,500 here'); await w.until("openLoads().length === 1 && openLoads()[0].goods[0].gpay");
  assert.strictEqual(await w.run('S.receipts.length + S.stock.length'), 3, 'nothing is stock yet'); ok('a large payment asks if goods are coming; the slot keeps them, and the 500 paid too much stays free');
  await w.run(() => { const id = openLoads()[0].id; void goodsForm(id, ''); }); await w.until("!!document.querySelector('form[data-form=wayGoods]')");
  await w.run(() => { const f = document.querySelector('form[data-form=wayGoods]'); f.elements.from.value = 'Sample Pipes'; f.elements.origin.value = 'Uganda'; f.querySelector('.rpaste').value = 'Old pipe | 40 | pcs | 1000 | 4'; pasteReceive(f); f.requestSubmit(); }); await w.until("openLoads()[0].goods.length === 2");
  await pay('Sample Haulage', 'Truck from Kampala and customs', '1600'); await w.until("!!document.querySelector('#sheet [data-act=wayCost]')"); await w.run("document.querySelector('#sheet [data-act=wayCost]').click()"); await w.until("!!document.querySelector('form[data-form=wayCosts]')");
  await w.run(() => { const f = document.querySelector('form[data-form=wayCosts]'); f.querySelector('[name=ct]').value = 'freight'; f.querySelector('[name=csplit]').value = 'kg'; f.requestSubmit(); }); await w.until("openLoads()[0].costs.length === 1 && openLoads()[0].costs[0].pay");
  await w.run('loadDetail(openLoads()[0].id)'); await pause(300); if (shots) await w.shot(path.join(shots, 'way-truck.png')); await w.run("goStock('way')"); await pause(300); if (shots) await w.shot(path.join(shots, 'way-page.png'));
  await w.run('void arriveForm(openLoads()[0].id)'); await w.until("!!document.querySelector('form[data-form=arrive]')"); await w.run(() => { const f = document.querySelector('form[data-form=arrive]'); f.elements.n0_0.value = '60'; f.elements.n0_0.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.strictEqual(await w.run("document.querySelector('.way-short').hidden"), false); await pause(200); if (shots) await w.shot(path.join(shots, 'way-arrive.png'));
  await w.run("unlockedUntil = 0, document.querySelector('form[data-form=arrive]').requestSubmit()"); await w.until('!!pin'); assert.strictEqual(await w.run('S.receipts.length'), 2, 'nothing before the code'); await code(); await w.until('S.receipts.length === 4');
  const got = await w.run(() => S.receipts.slice(2).map(y => ({ from: sellerOf(y), lines: y.lines.map(l => [itemOf(l.m).name, l.qty, l.amt]), cost: y.costs.map(c => c.amt), goods: tallyAt(y, 'g').diff, costs: y.costs.every((_, i) => tallyAt(y, String(i)).ok) })));
  assert.deepStrictEqual(got, [{ from: 'Sample Tiles Uganda', lines: [['Floor tile', 60, 1200], ['Tile glue', 50, 500]], cost: [658.82 + 0], goods: 0, costs: true }, { from: 'Sample Pipes', lines: [['Old pipe', 40, 1000]], cost: [941.18], goods: -1000, costs: true }]);
  const rest = await w.run(() => openLoads().map(r => ({ to: r.to, lines: r.goods[0].lines.map(l => [l.t, l.qty, l.amt]), paid: tallyAt(r, 'g0').diff, book: book()[itemNamed('Floor tile').id].qty })));
  assert.deepStrictEqual(rest, [{ to: 'The rest of Truck 7', lines: [['Floor tile', 40, 800]], paid: 0, book: 60 }]);
  assert.strictEqual(await w.run('[...linkedTo()].every(([id, u]) => { const e = expenseOf(id); return u.reduce((t, x) => t + x.part, 0) <= e.amount + 0.001 && u.some(x => x.r.id === e.imp); })'), true);
  ok('it arrives: one delivery for each seller with its share of the truck, payments and all; what is missing stays on the way');

  /* ---------- what is not goods, goods to another truck, an arrival undone, all of a payment moved ---------- */
  assert.deepStrictEqual(await w.run(() => [['Someone', 'Uganda travel expenses'], ['Someone', 'Custom duty E permit'], ['Local shop', 'Cement'], ['Sample Pipes', 'Balance']].map(([paidTo, reason]) => mayBeGoods({ cur: 'USD', amount: 2000, paidTo, reason, at: stamp() }))), [false, true, false, true]);
  await w.run(() => { S = { ...S }; newLoad({ to: 'Truck 8', goods: [{ from: 'Sample Glass', gcur: 'USD', lines: [], amt: 900 }] }, 'x'); void moveGoods(openLoads().find(r => /^The rest/.test(r.to)).id, 0); }); await choose('Truck 8');
  await w.until("openLoads().length === 1"); assert.deepStrictEqual(await w.run("[openLoads()[0].to, openLoads()[0].goods.map(sellerOf), tallyAt(openLoads()[0], 'g1').ok, (id => linkedTo().get(id).some(u => u.r.id === expenseOf(id).imp))(openLoads()[0].goods[1].gpay[0])]"), ['Truck 8', ['Sample Glass', 'Sample Tiles Uganda'], true, true]);
  const t7 = await w.run("loads().find(r => r.to === 'Truck 7').id"); assert.strictEqual(await w.run(x => { reopenLoad(x); return !!loadOf(x).got; }, t7), true, 'not while its goods are in stock');
  await w.run(x => { update({ receipts: S.receipts.map(r => (r.truck === x ? { ...r, deleted: stampSec() } : r)) }); reopenLoad(x); }, t7); assert.deepStrictEqual(await w.run(x => [!!loadOf(x).got, loadOf(x).st, loadOf(x).goods.length, tallyAt(loadOf(x), '0').ok, expenseOf(loadOf(x).costs[0].pay).imp === x], t7), [false, 'border', 2, true, true]);
  await link('Y-A-2', 'g', 'E-A-4'); await choose('Move all of it here'); await w.until("(S.receipts[1].gpay || []).length === 2"); assert.deepStrictEqual(await parts('E-A-4'), [['INV-2', 'g', 1012]]); assert.deepStrictEqual(await w.run("[S.receipts[0].costs[2].pay, expenseOf('E-A-4').imp]"), [null, 'Y-A-2']);
  await w.run("unlinkPay('Y-A-2', 'g', 'E-A-4'), unlinkPay('Y-A-2', 'g', 'E-A-1')"); assert.deepStrictEqual(await w.run("[expenseOf('E-A-4').imp || '', expenseOf('E-A-1').imp, S.receipts[1].gpay || []]"), ['', 'Y-A-1', []]);
  ok('travel money is not asked about; goods change truck with their payments; an arrival can be undone; a payment moves whole and is let go');
  await w.until("syncNow().then(() => !S.dirty.length)", 20000); assert.deepStrictEqual(await w.run('S.refused || []'), []); ok('the sheet took all of it');
  /* ---------- a truck's papers are read, looked over, and become its costs ---------- */
  const long = n => new Date(Date.now() - n * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), day = n => back(n).split('-').reverse().join('/');
  const customs = `TAX INVOICE PAYMENT\nREFERENCE NUMBER: SMPQRST\nTOTAL TAX USD 5584.00\nDATE DECLARED: ${long(9)}\nVEHICLE REG NO AAA111BCCC222D\nCUSTOMS DIVISION`, fee = `Invoice\nBILL REFERENCE NO:\nSMPFEEX\nDATE:\n${long(9)}\n1 Administrative fee 630\nTotal USD: 1000\nSouth Sudan freight Forwarders Association | AAA111B`;
  const papers = { 'customs.pdf': customs, 'both.pdf': `${fee}\n${customs}`, 'invoice.pdf': 'SAMPLE MARBLE LTD\nInvoice No. SM-118\nTotal Amount: USD 8,000.00', 'unknown.pdf': 'a photo of a road' };
  await w.run((texts, slip, at) => {
    const e = (n, amount, paidTo, reason, day) => ({ id: `E-P-${n}`, cur: 'USD', amount, paidTo, reason, mode: 'Bank', at: `${day}T10:00`, createdAt: stampSec() });
    update({ expenses: [...S.expenses, e(1, 5584, 'Sample Clearing', 'Custom duty truck', at[8]), e(2, 1000, 'Sample Clearing', 'Association fee', at[8]), e(3, 1000, 'Someone Else', 'Fuel', at[9]), e(4, 9000, 'Sample Marble', 'Marble', at[20]), e(5, 5584, 'Old Truck', 'Customs', at[90])] });
    window.__texts = texts; photoText = async p => { if (!(p.name in window.__texts)) throw Object.assign(new Error('No internet'), { offline: true }); return window.__texts[p.name]; };
    window.__give = (id, names) => { closeAll(); id ? loadDetail(id) : goStock('way'); const i = document.querySelector(`[data-way="${id}"]`), d = new DataTransfer(); names.forEach(n => d.items.add(new File([n === 'slip.pdf' ? Uint8Array.from(atob(slip), c => c.charCodeAt(0)) : 'x'], n, { type: 'application/pdf' }))); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); };
    newLoad({ to: 'Truck AAA 111B' }, 'x');
  }, papers, advice({ to: 'SAMPLE MARBLE LTD', amount: '9,000.00', date: day(20) }).toString('base64'), { 8: back(8), 9: back(9), 20: back(20), 90: back(90) });
  const give = async (id, names) => { await w.run((a, b) => window.__give(a, b), id, names); await w.until("!!document.querySelector('form[data-form=wayPapers]')"); }, sheet = "document.querySelector('#sheet').innerText";
  await give('', ['both.pdf', 'customs.pdf', 'invoice.pdf', 'unknown.pdf', 'gone.pdf']); await pause(300); if (shots) await w.shot(path.join(shots, 'way-papers.png'));
  const seen = await w.run(() => { const f = document.querySelector('form[data-form=wayPapers]'); return { truck: loadOf(f.elements.load.value).to, rows: paperJob.rows.map((x, i) => [x.kind, x.t || '', x.amt || 0, f.elements[`pay${i}`] ? f.elements[`pay${i}`].value : '-']) }; });
  assert.deepStrictEqual(seen, { truck: 'Truck AAA 111B', rows: [['cost', 'duty', 5584, 'E-P-1'], ['cost', 'port', 1000, 'E-P-2'], ['keep', 'duty', 5584, '-'], ['goods', '', 8000, ''], ['keep', '', 0, '-'], ['keep', '', 0, '-']] }, 'the truck by its number plate, each bill with its own payment, the same bill only once');
  assert.match(await w.run(sheet), /on the truck already, or in another of these papers[\s\S]*Not recognised[\s\S]*no internet/); assert.strictEqual(await w.run('loads().at(-1).costs.length'), 0, 'nothing is kept before it is saved');
  await w.run(() => { const f = document.querySelector('form[data-form=wayPapers]'); f.elements.from3.value = 'Sample Marble'; f.requestSubmit(); }); await w.until("loads().at(-1).costs.length === 2 && filesFor(loads().at(-1).id).length === 5"); const tp = await w.run('loads().at(-1).id');
  assert.deepStrictEqual(await w.run(x => { const r = loadOf(x); return [r.costs.map(c => [c.t, c.what, c.amt, c.split, c.pay]), r.goods.map(g => [g.from, g.ref, g.amt, g.gpay || 0]), r.costs.every((_, i) => tallyAt(r, String(i)).ok), expenseOf('E-P-1').imp === x]; }, tp), [[['duty', 'Customs bill SMPQRST', 5584, 'value', 'E-P-1'], ['port', 'Freight association bill SMPFEEX', 1000, 'kg', 'E-P-2']], [['Sample Marble', 'SM-118', 8000, 0]], true, true]);
  await pause(300); if (shots) await w.shot(path.join(shots, 'way-papers-kept.png'));
  await give(tp, ['customs.pdf', 'slip.pdf']); assert.deepStrictEqual(await w.run(() => paperJob.rows.map((x, i) => [x.kind, (document.querySelector(`[name=pay${i}]`) || {}).value || ''])), [['keep', ''], ['goods', 'E-P-4']], "a bill given again is known, a seller's slip finds its payment");
  await w.run("document.querySelector('form[data-form=wayPapers]').requestSubmit()"); await w.until("(loads().at(-1).goods[0].gpay || []).length === 1 && filesFor(loads().at(-1).id).length === 7 && !document.querySelector('form[data-form=wayPapers]')"); assert.deepStrictEqual(await w.run(x => { const r = loadOf(x); return [r.goods.length, r.costs.length, r.goods[0].amt, tallyAt(r, 'g0').diff]; }, tp), [1, 2, 8000, 1000], 'the same seller, not a second time');
  await w.run(x => { const g = loadOf(x).goods[0]; unlinkPay(x, 'g0', g.gpay[0]); }, tp); await give(tp, ['invoice.pdf']);
  assert.deepStrictEqual(await w.run(() => { const f = document.querySelector('form[data-form=wayPapers]'); return [f.elements.from0.value, f.elements.pay0.value, f.elements.pay0.options[0].value]; }), ['Sample Marble', '', 'E-P-4'], "an invoice alone: the seller by name, that seller's payments to choose from, none chosen for the person"); await w.run('sheetTyped = false, closeAll()');
  await w.until("syncNow().then(() => !S.dirty.length)", 20000); assert.deepStrictEqual(await w.run('S.refused || []'), []);
  ok('papers: the customs and association bills find their payments and become costs; twice the same is noticed; unread papers are kept');

  /* ---------- an office manager counts a truck in; the admin finds the count filled in ---------- */
  await w.run(x => { const was = S; const mine = { ...session }; session = { ...session, user: { ...session.user, role: 'manager', name: 'Sample Manager' } }; S = { ...S, trips: S.trips.map(({ costs, ...j }) => ({ ...j, stub: true })) };
    goStock('way'); window.__page = document.querySelector('#main').innerText; loadDetail(x); window.__truck = document.querySelector('#sheet').innerText; countLoad(x); const f = document.querySelector('form[data-form=countLoad]'); f.elements.n0_0.value = '99'; f.elements.n0_1.value = '50'; f.elements.n1_0.value = '40'; f.requestSubmit(); const q = S.questions.at(-1); session = mine; S = { ...was, questions: [...(was.questions || []), q] }; }, t7);
  assert.doesNotMatch(await w.run('__page + __truck'), /\$|tally|cost/i, 'no amount, cost or payment on her pages'); assert.match(await w.run('S.questions.at(-1).text'), /Not as bought: 99 of 100 Floor tile\./);
  await w.run(x => { loadDetail(x); }, t7); assert.match(await w.run("document.querySelector('#sheet').innerText"), /Sample Manager counted these goods/); await w.run(x => void arriveForm(x), t7); await w.until("!!document.querySelector('form[data-form=arrive]')"); assert.strictEqual(await w.run("document.querySelector('form[data-form=arrive]').elements.n0_0.value"), '99'); ok('an office manager counts without seeing an amount, and the count fills in the arrival');
  await w.call('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 2, mobile: true }); await w.run("closeAll(), goStock('way')"); await pause(300); if (shots) await w.shot(path.join(shots, 'way-phone.png'));
  assert.deepStrictEqual(w.errors, []); console.log('Goods on the way: all checks passed'); await w.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
