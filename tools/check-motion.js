// The small movements: a card that was answered and a task that was ticked leave their list, the place just linked shows its tick, and pages
// come in quicker on a computer. None of it may hold anything up, open what was closed, or move for those who asked for less motion.
// Made-up data, on this computer only. Usage: node tools/build.js && node tools/check-motion.js [folder for pictures]   (Chrome on port 9333)
'use strict';
const assert = require('assert'), path = require('path'), { startSite, openWindow, pause } = require('./browser-kit');
const ok = what => console.log(`  ok  ${what}`), back = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), shots = process.argv[2];
const ASKED = 12, PAYMENTS = 600, SLOWER = 6; // a processor six times slower than this computer's: about a cheap phone
(async () => {
  setTimeout(() => { console.error('Took more than 60 seconds: stopped'); process.exit(1); }, 60e3).unref();
  const site = await startSite(), key = site.gas.props.KEY, rec = (k, d) => ({ id: d.id, k, u: 1, d });
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } },
    ...Array.from({ length: PAYMENTS }, (_, n) => rec('E', { id: `E-A-${n}`, cur: 'USD', amount: 100 + n, paidTo: `Sample ${n}`, reason: 'Truck cost', location: 'Site A', mode: 'Bank', at: `${back(20 + (n % 300))}T10:00`, by: 'Sample Manager' })),
    ...Array.from({ length: ASKED }, (_, n) => rec('C', { id: `C-A-${n}`, kind: 'E', target: `E-A-${n + 50}`, before: { amount: 150 + n }, after: { amount: 900 + n }, text: 'Amount', at: `${back(1)}T10:${10 + n}`, by: `Person ${n % 3}`, status: 'waiting' })),
    ...Array.from({ length: 8 }, (_, n) => rec('N', { id: `N-A-${n}`, t: `Sample task ${n}`, kind: 'work', status: 'tobuy', by: 'Sample Admin', createdAt: `${back(3)}T10:00:0${n}` })),
    rec('M', { id: 'M-A-1', name: 'Sample item 1', unit: 'pcs', cat: 'Steel', markup: 10, price: 5 }),
    rec('Y', { id: 'Y-A-1', date: back(15), ref: 'INV-1', from: 'Sample Steel', origin: 'Uganda', gcur: 'USD', lines: [{ m: 'M-A-1', qty: 10, amt: 100, kg: 100 }], costs: Array.from({ length: 6 }, (_, i) => ({ t: 'other', what: `Cost ${i}`, amt: 100 + i, cur: 'USD', split: 'value' })), lc: [600], createdAt: `${back(15)}T10:00:00` })] });
  site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: 'admin-pass1' });
  const signIn = async (width, calm) => {
    const w = await openWindow(`${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`, { width });
    await w.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }] });
    await w.run(() => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = 'admin-pass1'; f.requestSubmit(); });
    const code = async () => { for (const d of '1234') await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); };
    await w.until("pin && pin.mode === 'new'"); await code(); await w.until("pin.mode === 'confirm'"); await code(); await w.until('!pin'); await w.run('closeAll(), syncNow()');
    await w.until(`S.receipts.length === 1 && S.expenses.length === ${PAYMENTS} && S.changes.length === ${ASKED}`); await w.run('unlockedUntil = Date.now() + 6e5'); await pause(500); return w; // the code was given: approving asks for it
  };
  // one approval as a person does it: what is on the screen just before, right after the press, and when it is over
  const approve = (w, nth) => w.run(async i => {
    const cards = () => [...document.querySelectorAll('#sheet .ask-card')], idOf = c => c.querySelector('[data-act=decide]').dataset.id, wait = ms => new Promise(r => setTimeout(r, ms));
    const card = cards()[i], id = idOf(card), n = cards().length, d = document.querySelector('#sheet'), btn = card.querySelector('[data-act=decide][data-ok="1"]'); btn.scrollIntoView({ block: 'center' }); const top = d.scrollTop;
    btn.click(); for (let k = 0; k < 200 && S.changes.find(c => c.id === id).status === 'waiting'; k++) { const yes = document.querySelector('dialog.askbox[open] button[value=ok]:not([disabled])'); if (yes) yes.click(); await wait(10); }
    const mid = { kept: S.changes.find(c => c.id === id).status, leaving: card.classList.contains('leaves'), still: cards().length };
    let moved = 0; for (let k = 0; k < 40; k++) { await wait(12); moved = Math.max(moved, cards().filter(c => c.getAnimations().length).length); }
    return { n, mid, end: cards().length, there: cards().some(c => idOf(c) === id), moved, top: Math.round(Math.abs(d.scrollTop - Math.min(top, d.scrollHeight - d.clientHeight))) };
  }, nth);

  await Promise.all([
    (async () => { /* ---------- a computer ---------- */
      const w = await signIn(1440, false); await w.run('approvalsSheet()'); await pause(500);
      const a = await approve(w, 5); assert.deepStrictEqual({ ...a, moved: a.moved > 0 }, { n: ASKED, mid: { kept: 'approved', leaving: true, still: ASKED }, end: ASKED - 1, there: false, moved: true, top: 0 }); ok('an approved card slides out, the rest move up, the list stays where it was; the approval itself is kept at once');
      // closed while the card is leaving: the list must not come back
      await w.run(async () => { const c = document.querySelector('#sheet .ask-card'), id = c.querySelector('[data-act=decide]').dataset.id; decide(id, true); for (let k = 0; k < 400 && !c.classList.contains('leaves'); k++) { const y = document.querySelector('dialog.askbox[open] button[value=ok]:not([disabled])'); if (y) y.click(); await new Promise(r => setTimeout(r, 4)); } closeAll(); });
      await pause(500); assert.strictEqual(await w.run("document.querySelector('#sheet').open"), false); ok('closed meanwhile: it stays closed');
      const two = await w.run(async () => { approvalsSheet(); await new Promise(r => setTimeout(r, 450)); const before = waiting().length, yes = setInterval(() => { const y = document.querySelector('dialog.askbox[open] button[value=ok]:not([disabled])'); if (y) y.click(); }, 5), ids = [...document.querySelectorAll('#sheet [data-act=decide][data-ok="1"]')].slice(0, 3).map(b => b.dataset.id); for (const id of ids) { document.querySelector(`#sheet [data-act=decide][data-ok="1"][data-id="${id}"]`).click(); for (let k = 0; k < 200 && S.changes.find(c => c.id === id).status === "waiting"; k++) await new Promise(r => setTimeout(r, 8)); } await new Promise(r => setTimeout(r, 700)); clearInterval(yes); return [before - waiting().length, document.querySelectorAll('#sheet .ask-card').length === waiting().length, document.querySelectorAll('.leaves').length]; });
      assert.deepStrictEqual(two, [3, true, 0]); ok('three approved one right after the other: all three are kept and gone from the list');

      await w.run("closeAll(), receiptDetail('Y-A-1')"); await pause(500);
      const link = await w.run(async () => { const row = i => document.querySelector(`#sheet [data-act=linkPay][data-w="${i}"]`).closest('.cost-row'); row(2).querySelector('.pay-hint').click(); await new Promise(r => setTimeout(r)); const r = row(2), names = document.getAnimations().map(a => a.animationName).filter(Boolean); return [r.classList.contains('linked'), !!r.querySelector('.state.ok'), names.includes('ticked'), names.includes('wash'), document.querySelectorAll('.cost-row.linked').length, S.receipts[0].costs[2].pay]; });
      assert.deepStrictEqual(link, [true, true, true, true, 1, 'E-A-2']); if (shots) { await w.run("receiptDetail('Y-A-1'); document.querySelector('#sheet .cost-row:nth-child(4)').scrollIntoView({ block: 'center' }); pageOf('Y-A-1', '2'); document.getAnimations().filter(a => ['ticked', 'wash'].includes(a.animationName)).forEach(a => { a.pause(); a.currentTime = 220; })"); await w.shot(path.join(shots, 'linked.png')); console.log(JSON.stringify(await w.run("(() => { const r = document.querySelector('#sheet').getBoundingClientRect(); return [document.elementsFromPoint(r.left + 3, r.bottom - 3).map(x => x.tagName + '#' + x.id + '.' + x.className), getComputedStyle(document.querySelector('#toast')).cssText.slice(0, 0), [...document.querySelectorAll('.toast')].map(t => [t.parentElement.id || t.parentElement.tagName, JSON.stringify(t.getBoundingClientRect())])]; })()"))); } ok('a linked payment: the tick shows on that cost, and only there');

      const page = await w.run(async () => { closeAll(); document.querySelector('[data-act=tab][data-tab=hist], [data-tab=hist]').click(); await new Promise(r => setTimeout(r)); const a = document.getAnimations().filter(x => x.animationName === 'enter'); return a.length ? a[0].effect.getTiming().duration : 0; });
      assert.strictEqual(page, 160); ok('pages come in within 0.16 s on a computer (0.34 s before)');
      await w.run("document.querySelector('[data-tab=tasks], [data-act=tasks]').click()"); await w.until("document.querySelectorAll('.tk-row:not(.done)').length === 8");
      const task = await w.run(async () => { const b = document.querySelector('.tk-row:not(.done) .ck'), id = b.dataset.id, row = b.closest('.tk-row'); b.click(); await new Promise(r => setTimeout(r, 90)); const ticked = b.classList.contains('on'); await new Promise(r => setTimeout(r, 200)); const left = row.classList.contains('leaves'); await new Promise(r => setTimeout(r, 400)); return [ticked, left, needOf(id).status, document.querySelectorAll('.tk-row:not(.done)').length]; });
      assert.deepStrictEqual(task, [true, true, 'received', 7]); ok('a ticked task: the tick, then it leaves the list'); assert.deepStrictEqual(w.errors, []); await w.close();
    })(),
    (async () => { /* ---------- a cheap phone ---------- */
      const w = await signIn(390, false); await w.call('Emulation.setCPUThrottlingRate', { rate: SLOWER }); await w.run('approvalsSheet()'); await pause(900);
      const frames = await w.run(async () => {
        const gaps = []; let last = performance.now(), on = true; const f = t => { gaps.push(Math.round(t - last)); last = t; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); await new Promise(r => setTimeout(r, 300)); gaps.length = 0;
        const redraw = [], real = approvalsSheet; const t0 = performance.now(); real(); void document.body.offsetHeight; redraw.push(Math.round(performance.now() - t0)); await new Promise(r => setTimeout(r, 300)); gaps.length = 0;
        leaves(document.querySelector('#sheet .ask-card'), '#sheet .ask-card, #sheet .price-card', () => { gaps.push('drawn'); real(); }); await new Promise(r => setTimeout(r, 600)); on = false; return { gaps, redraw: redraw[0] };
      });
      const g = frames.gaps, n = g.indexOf('drawn'), moving = [...g.slice(0, n), ...g.slice(n + 2)].slice(0, 24).sort((a, b) => a - b);
      console.log(`  a phone ${SLOWER} times slower: the list itself is drawn in ${frames.redraw} ms; frames while moving, ms: ${g.join(' ')}`);
      assert.ok(moving[Math.floor(moving.length * 0.9)] <= 34, `nine of ten frames within 34 ms: ${moving}`); ok('the movement stays smooth on a slow phone');
      const width = await w.run(async () => { const c = document.querySelector('#sheet .ask-card'), d = document.querySelector('#sheet'); leaves(c, '#sheet .ask-card', () => approvalsSheet()); await new Promise(r => setTimeout(r, 120)); return [d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth - innerWidth]; }); assert.deepStrictEqual(width, [0, 0]); ok('nothing gets wider than the screen while it moves'); assert.deepStrictEqual(w.errors, []); await w.close();
    })(),
    (async () => { /* ---------- less motion ---------- */
      const w = await signIn(1280, true); await w.run('approvalsSheet()'); await pause(300);
      const a = await approve(w, 1); assert.deepStrictEqual([a.mid.leaving, a.there, a.moved, a.end], [false, false, 0, a.n - 1]); ok('less motion asked for: the card is gone at once, nothing moves'); assert.deepStrictEqual(w.errors, []); await w.close();
    })(),
  ]);
  console.log('Small movements: all checks passed'); process.exit(0);
})().catch(e => { console.error(e.stack || e); process.exit(1); });
