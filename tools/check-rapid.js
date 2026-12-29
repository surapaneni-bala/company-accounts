// Payments linked quickly one after the other while the company's sheet answers slowly, as it does (4 s and more): every link must stay,
// nothing may be taken for another phone's change, and each press must show at once. Made-up data, on this computer only.
// Usage: node tools/build.js && node tools/check-rapid.js [an older Code.gs] [folder for pictures]   (Chrome on port 9333 or CDP=…, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path'), { startSite, openWindow, pause } = require('./browser-kit');
const ok = what => console.log(`  ok  ${what}`), back = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const COSTS = 14, SLOW_MS = 4400, PAYMENTS = 600; // what the owner's sheet took on 29 Dec 2026, only to answer
(async () => {
  setTimeout(() => { console.error('Took more than 60 seconds: stopped'); process.exit(1); }, 60e3).unref();
  const site = await startSite(process.argv[2] || undefined), shots = process.argv[3], key = site.gas.props.KEY, rec = (k, d) => ({ id: d.id, k, u: 1, d });
  const pay = (n, amount) => rec('E', { id: `E-A-${n}`, cur: 'USD', amount, paidTo: `Sample ${n}`, reason: 'Truck cost', mode: 'Bank', at: `${back(20 + (n % 300))}T10:00` });
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } }, ...Array.from({ length: 66 }, (_, i) => rec('M', { id: `M-A-${i}`, name: `Sample item ${i}`, unit: 'pcs', cat: 'Steel', markup: 10, price: 5 })),
    ...Array.from({ length: PAYMENTS }, (_, n) => pay(n, n < COSTS ? 100 + n : 5000 + n)),
    rec('Y', { id: 'Y-A-1', date: back(15), ref: 'INV-1', from: 'Sample Steel', origin: 'Uganda', gcur: 'USD', lines: Array.from({ length: 60 }, (_, i) => ({ m: `M-A-${i}`, qty: 10, amt: 100, kg: 100 })), costs: Array.from({ length: COSTS }, (_, i) => ({ t: 'other', what: `Cost ${i}`, amt: 100 + i, cur: 'USD', split: 'value' })), lc: Array(60).fill(10), createdAt: `${back(15)}T10:00:00` })] });
  const admin = site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: 'admin-pass1' });
  const w = await openWindow(`${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`, { width: 1280 });
  const code = async () => { for (const d of '1234') await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); };
  await w.run(() => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = 'admin-pass1'; f.requestSubmit(); });
  await w.until("pin && pin.mode === 'new'"); await code(); await w.until("pin.mode === 'confirm'"); await code(); await w.until('!pin'); await w.run('closeAll(), syncNow()'); await w.until('S.receipts.length === 1 && S.expenses.length === ' + PAYMENTS);

  // a cost, its payment, the next cost, its payment …, while the sheet is always still busy with the one before
  site.wait = SLOW_MS; const took = [];
  for (let i = 0; i < COSTS; i++) {
    took.push(await w.run(async n => { const t = performance.now(), press = q => { const b = document.querySelector(q); if (!b) throw new Error(`not there: ${q}\n${(document.querySelector('dialog.askbox[open]') || document.querySelector('#sheet')).innerText.slice(0, 400)}`); b.click(); };
      if (!n) receiptDetail('Y-A-1'); press(`#sheet [data-act=linkPay][data-w="${n}"]`); const a = performance.now(); press(`#payList [data-e="E-A-${n}"]`); await 0; await new Promise(r => setTimeout(r)); void document.body.offsetHeight; return [Math.round(a - t), Math.round(performance.now() - a)]; }, i));
    await pause(i % 3 === 2 ? 2300 : 500); // a sync starts after 2 s without a change: the next links are made while it runs
  }
  console.log(`  open the list / link, ms: ${took.map(t => t.join('/')).join(' ')}`);
  await w.until("!S.dirty.length && !syncBusy", 30000);
  const kept = await w.run('receiptOf("Y-A-1").costs.map(c => c.pay || "")'), want = Array.from({ length: COSTS }, (_, i) => `E-A-${i}`);
  assert.deepStrictEqual([kept, await w.run('(S.lost || []).map(l => l.what)')], [want, []], 'every link stays, and none is called another phone\'s');
  ok(`${COSTS} payments linked within ${Math.round(COSTS * 1.1)} seconds, with a slow sheet: all of them stay`);
  site.wait = 0; const settled = () => w.until('!S.dirty.length && !syncBusy', 15000), costs = q => w.run(`receiptOf("Y-A-1").costs.map(c => ${q})`);

  /* ---------- the sheet kept it, but its answer never came; changed again meanwhile ---------- */
  let cut = 1; site.reply = asked => { if (!cut || !(asked.push || []).length) return null; cut--; site.post(asked); return '<html>Sorry, unable to open the file at this time.'; };
  await w.run("unlinkPay('Y-A-1', '0', 'E-A-0'), syncNow()"); await w.until('!syncBusy'); assert.strictEqual(cut, 0); assert.ok(await w.run('S.dirty.length') > 0, 'not known to be kept');
  await w.run("unlinkPay('Y-A-1', '1', 'E-A-1'), syncNow()"); await settled(); site.reply = null;
  assert.deepStrictEqual([(await costs('c.pay || ""')).slice(0, 3), await w.run('(S.lost || []).length')], [['', '', 'E-A-2'], 0]); ok('an answer that got lost: the next change is taken as our own');

  /* ---------- a real change of another phone is still never written over ---------- */
  const theirs = site.post({ token: admin.token, since: 0, push: [] }).pull.find(p => p.id === 'Y-A-1');
  await w.run('clearTimeout(syncTimer)'); site.post({ token: admin.token, since: 0, push: [{ id: 'Y-A-1', k: 'Y', u: Date.now(), b: theirs.u, d: { ...theirs.d, note: 'From the other phone' } }] });
  await w.run("unlinkPay('Y-A-1', '2', 'E-A-2'), syncNow()"); await settled();
  assert.deepStrictEqual(await w.run('[receiptOf("Y-A-1").note, receiptOf("Y-A-1").costs[2].pay, S.lost.length]'), ['From the other phone', 'E-A-2', 1]); await w.run('S = { ...S, lost: [] }'); ok('another phone changed it first: theirs stays, and this one is told');

  /* ---------- one press on the page itself, which stays where it is ---------- */
  await w.run("receiptDetail('Y-A-1')"); const press = await w.run(async () => { const d = document.querySelector('#sheet'), b = document.querySelector('#sheet .pay-hint[data-w="1"]'); b.scrollIntoView({ block: 'center' }); const top = d.scrollTop, words = b.innerText; window.__hints = document.querySelectorAll('.pay-hint').length; b.click(); await new Promise(r => setTimeout(r, 50)); return { words, hints: window.__hints, moved: Math.abs(d.scrollTop - top), pay: receiptOf('Y-A-1').costs[1].pay, box: !!document.querySelector('dialog.askbox[open]') }; });
  assert.deepStrictEqual({ ...press, words: press.words.replace(/\s+/g, ' ').slice(0, 19) }, { words: 'Link $101 Sample 1,', hints: 2, moved: 0, pay: 'E-A-1', box: false }); if (shots) { await w.run("document.querySelector('#sheet .toast')?.remove()"); await w.shot(path.join(shots, 'rapid.png')); }
  await settled(); ok('the matching payment is offered on the cost: one press links it, and the page stays where it was');
  assert.deepStrictEqual(w.errors, []); console.log('Rapid linking: all checks passed'); await w.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
