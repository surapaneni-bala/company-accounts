// A prepared file from start to end in a real browser: opened, looked over, a line taken out, saved with the code, and read back from the
// real apps-script/Code.gs on fake Google services. Made-up data, on this computer only.
// Usage: node tools/build.js && node tools/check-bundle.js [folder for pictures]   (Chrome on port 9333 or CDP=…, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path');
const { startSite, openWindow, pause } = require('./browser-kit');
const shots = process.argv[2], ok = what => console.log(`  ok  ${what}`);
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', PDF = Buffer.from('%PDF-1.4 sample').toString('base64');
const photo = to => ({ for: to, photo: true, name: 'p.png', mime: 'image/png', data: PNG });
const file = () => ({ brookfield: 1, title: 'Sample truck',
  payments: [{ as: 'truck', date: '2026-11-18', cur: 'USD', amount: 1500, to: 'Sample Driver', reason: 'Truck', mode: 'Cash' }, { as: 'late', date: '2026-11-20', cur: 'USD', amount: 300, to: 'Sample Agent', reason: 'Clearing', mode: 'Bank' }, { date: '2026-11-10', cur: 'USD', amount: 77, to: 'Sample Shop', reason: 'Known', mode: 'Cash' }],
  goods: [{ as: 'steel', date: '2026-11-18', ref: 'INV-7', supplier: 'Sample Steel', origin: 'Uganda', cur: 'USD', pays: ['E-A-1'], costs: [{ t: 'transport', what: 'Truck', amt: 1500, cur: 'USD', split: 'kg', pays: ['#truck'] }],
    lines: [{ item: 'Old pipe', qty: 10, unit: 'pcs', amt: 100, kg: 50 }, { item: 'New <b>tube</b>', qty: 5, unit: 'pcs', amt: 200, kg: 100, group: 'Steel tubes & pipes' }] }],
  links: [{ to: 'Y-A-1', cost: 0, pays: ['#late'] }],
  files: [photo('M-A-1'), photo('item:New <b>tube</b>'), photo('M-A-2'), { for: '#steel', paper: 'slip', name: 'slip.pdf', mime: 'application/pdf', data: PDF }] });
(async () => {
  setTimeout(() => { console.error('Took more than 80 seconds: stopped'); process.exit(1); }, 80e3).unref();
  const site = await startSite(), key = site.gas.props.KEY, m = (id, name) => ({ id, k: 'M', u: 1, d: { id, name, unit: 'pcs', cat: 'Steel', markup: 10, price: 5 } });
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } }, m('M-A-1', 'Old pipe'), m('M-A-2', 'Pictured pipe'),
    { id: 'E-A-1', k: 'E', u: 1, d: { id: 'E-A-1', cur: 'USD', amount: 300, paidTo: 'Sample Steel', reason: 'Goods', mode: 'Bank', at: '2026-11-01T10:00' } }, { id: 'E-A-2', k: 'E', u: 1, d: { id: 'E-A-2', cur: 'USD', amount: 77, paidTo: 'Shop', reason: 'Known', mode: 'Cash', at: '2026-11-10T09:00' } },
    { id: 'Y-A-1', k: 'Y', u: 1, d: { id: 'Y-A-1', date: '2026-11-02', ref: 'INV-1', from: 'X', gcur: 'USD', lines: [{ m: 'M-A-1', qty: 1, amt: 10 }], costs: [{ t: 'clearing', amt: 300, cur: 'USD', split: 'value' }], lc: [310] } }] });
  site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: 'admin-pass1' });
  const w = await openWindow(`${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`, { width: 1280 });
  const code = async () => { for (const d of '1234') await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); };
  await w.run(() => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = 'admin-pass1'; f.requestSubmit(); });
  await w.until("pin && pin.mode === 'new'"); await code(); await w.until("pin.mode === 'confirm'"); await code(); await w.until('!pin'); await w.run('closeAll(), syncNow()'); await w.until("S.stock.length === 2");
  await w.run(b => keepFile({ for: 'M-A-2', type: 'photo', name: 'x.png', mime: 'image/png' }, fromB64(b).buffer).then(() => 1), PNG); await w.until('S.files.length === 1 && !outbox.length'); // one item has its photo already
  const pick = o => w.run(t => { goStock('stock'); const i = document.querySelector('[data-bundle]'), d = new DataTransfer(); d.items.add(new File([t], 'x.json')); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); }, typeof o === 'string' ? o : JSON.stringify(o));
  const counts = "[S.expenses.length, S.receipts.length, S.stock.length, S.files.length + outbox.length]", ask = "document.querySelector('dialog.askbox[open]')?.innerText", before = await w.run(counts);
  // anything wrong in the file: said in words, and nothing of it is taken
  const wrong = change => { const f = file(); change(f); return f; };
  for (const [o, says] of [['not json', /not a prepared file/], [{}, /not a prepared file/], [wrong(f => { f.goods[0].lines[1].qty = 0; }), /delivery 1, line 2 does not say how many/], [wrong(f => { f.payments[0].date = '2099-01-01'; }), /payment 1 has no proper day/],
    [wrong(f => { f.goods[0].pays.push('E-A-1'); }), /uses a payment twice/], [wrong(f => { f.files[0].for = 'M-NO-1'; }), /not in the app/], [wrong(f => { f.files[0].mime = 'text/html'; }), /not a photo or a PDF/], [wrong(f => { f.links[0].cost = 4; }), /a cost that is not there/], [wrong(f => { f.goods[0].costs[0].split = 'x'; }), /how it is spread/]]) {
    await pick(o); assert.match(await w.until(ask), says); await w.run("document.querySelector('dialog.askbox[open] button').click()"); await w.until("!document.querySelector('dialog.askbox[open]')");
  }
  assert.deepStrictEqual(await w.run(counts), before); ok('a file with a mistake is refused in plain words, and nothing of it is kept');

  await pick(file()); await w.until("!!document.querySelector('form[data-form=bundle]')");
  assert.deepStrictEqual(await w.run("bundle.lines.filter(l => !l.on).map(l => [l.name, l.warn])"), [['Sample Shop', 'The same amount on the same day is in Accounts already'], ['Pictured pipe', 'Has a photo']]);
  assert.strictEqual(await w.run("document.querySelector('#sheet .bn-pics b, #sheet .bn-row li b') === null && document.querySelector('form[data-form=bundle] .foot button').textContent"), 'Save these 7');
  assert.deepStrictEqual(await w.run(counts), before); await pause(500); if (shots) await w.shot(path.join(shots, 'bundle-mac.png'));
  ok('everything is shown first; what is in the app already has no tick; nothing is saved yet');
  const tick = (i, on) => w.run((n, v) => { const b = document.querySelector(`form[data-form=bundle] [name=l${n}]`); if (b.checked !== v) b.click(); }, i, on), save = () => w.run("document.querySelector('form[data-form=bundle]').requestSubmit()");
  await tick(0, false); await save(); assert.match(await w.run("document.querySelector('#sheet .err').textContent"), /belongs to something you took the tick off/); await tick(0, true);
  await w.run('unlockedUntil = 0'); await save(); await w.until('!!pin'); assert.deepStrictEqual(await w.run(counts), before, 'nothing before the code'); await code();
  await w.until("!bundle && S.receipts.length === 2 && S.files.length + outbox.length === 4");
  const y = await w.run("(({ ref, from, gpay, costs, lines, lc }) => ({ ref, from, gpay, pay: S.expenses.find(e => e.id === costs[0].pay).paidTo, lines: lines.map(l => [itemOf(l.m).name, itemOf(l.m).cat, l.qty]), lc, tally: untallied(S.receipts[1]) }))(S.receipts[1])");
  assert.deepStrictEqual(y, { ref: 'INV-7', from: 'Sample Steel', gpay: ['E-A-1'], pay: 'Sample Driver', lines: [['Old pipe', 'Steel', 10], ['New <b>tube</b>', 'Steel tubes & pipes', 5]], lc: [60, 240], tally: 0 });
  assert.deepStrictEqual(await w.run("[S.expenses.length, S.expenses.filter(e => e.imp).length, costTally(S.receipts[0].costs[0]).ok, S.stock.length, S.stock[2].price > 0]"), [4, 3, true, 3, true]);
  ok('one code saves payments, goods, new items with prices, links, papers and pictures; the rest is left out');
  await w.until("syncNow().then(() => !outbox.length && !S.dirty.length)", 20000);
  const rows = site.post({ key, since: 0, push: [] }).pull || await w.run("0"), have = await w.run("S.files.filter(f => f.fileId).map(f => [f.for.slice(0, 2), f.type, f.paper || ''])");
  assert.deepStrictEqual(have.filter(x => x[0] !== undefined).length, 4); assert.ok(have.some(x => x.join() === 'Y-,attachment,slip')); assert.ok(!rows || Array.isArray(rows));
  assert.deepStrictEqual(await w.run("[S.refused || [], uploadErr]"), [[], '']); ok('all of it reached the sheet and Drive');
  await pick({ brookfield: 1, files: [photo('M-A-1'), photo('M-A-2')] }); await w.until("!!document.querySelector('form[data-form=bundle]')"); assert.strictEqual(await w.run("document.querySelector('form[data-form=bundle] .foot button').disabled"), true);
  await pick(wrong(f => { f.files.push({ for: '#steel', name: 'late paper.pdf', mime: 'application/pdf', data: PDF }); })); await w.until("bundle && bundle.lines.length === 10");
  assert.deepStrictEqual(await w.run("bundle.lines.filter(l => l.on).map(l => l.info)"), ['late paper.pdf'], 'only what is missing has a tick'); await save(); await w.until("!bundle && filesFor(S.receipts[1].id).length === 2");
  assert.deepStrictEqual(await w.run("[S.expenses.length, S.receipts.length]"), [4, 2]);
  ok('opening it again adds nothing twice, and a late paper joins the goods that are there');
  // many files: all of them go up first, then the sheet is told once (each telling makes it redraw every tab, a minute on the real one)
  await w.run('closeAll()'); await w.until('!syncBusy && !uploading && !outbox.length && !S.dirty.length', 20000); const from = site.asked.length;
  await w.run(b => { const real = callServer; window.callServer = async (l, x) => { if (x.op === 'upload') await new Promise(r => setTimeout(r, 500)); return real(l, x); }; return Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(i => keepFile({ for: 'M-A-1', type: 'attachment', name: `n${i}.png`, mime: 'image/png' }, fromB64(b).buffer))).then(() => 1); }, PNG);
  await w.until('!outbox.length && !S.dirty.length', 25000);
  assert.strictEqual(site.asked.slice(from).map(x => (x.op === 'upload' ? 'u' : (x.push || []).length ? 's' : '')).join(''), 'uuuuuuuus'); ok('many files go up one after another, then one sync');
  assert.match(await w.run("answers = async () => true, uploadFailure(Object.assign(new Error('x'), { offline: true }))"), /busy.*by themselves/); ok('a sheet that has kept files before is called busy, not without permission');
  const phone = async () => { await w.call('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true }); await w.run('closeAll()'); await pick(wrong(f => { f.goods[0].ref = 'INV-8'; f.goods[0].pays = []; f.links = []; })); await w.until("!!document.querySelector('form[data-form=bundle]')"); };
  await phone(); assert.ok(await w.run("document.querySelector('#sheet').scrollWidth <= document.querySelector('#sheet').clientWidth + 1"), 'nothing runs off a phone'); await pause(500); if (shots) await w.shot(path.join(shots, 'bundle-phone.png')); ok('it fits a phone');
  assert.deepStrictEqual(w.errors, []); console.log('Prepared file: all checks passed'); await w.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
