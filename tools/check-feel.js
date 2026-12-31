// The look and the small movements of 31 Dec 2026: light and dark, gliding switches, rolling figures, the greeting, the menu that grows out
// of its button, a payment slid to the left, held down to delete, shapes while loading, the search, and a long pull that syncs.
// Real finger moves, made-up data, on this computer only.
// Usage: node tools/build.js && node tools/check-feel.js [folder for pictures]   (Chrome on port 9333, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path'), { startSite, openWindow, pause } = require('./browser-kit');
const ok = what => console.log(`  ok  ${what}`), back = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), shots = process.argv[2];
const SLOWER = 6, PAYMENTS = 400; // a processor six times slower than this computer's: about a cheap phone
(async () => {
  setTimeout(() => { console.error('Took more than 70 seconds: stopped'); process.exit(1); }, 70e3).unref();
  const site = await startSite(), key = site.gas.props.KEY, rec = (k, d) => ({ id: d.id, k, u: 1, d });
  const FILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } },
    ...Array.from({ length: PAYMENTS }, (_, n) => rec('E', { id: `E-A-${n}`, cur: 'USD', amount: 100 + n, paidTo: `Sample ${n}`, reason: 'Truck cost', location: 'Site A', mode: 'Bank', at: `${back(n % 200)}T10:00`, by: 'Sample Manager' })),
    rec('R', { id: 'R-A-1', cur: 'USD', amount: 250000, project: '', mode: 'Bank', at: `${back(30)}T10:00`, by: 'Sample Admin' })] });
  site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: 'admin-pass1' });
  const signIn = async (width, { calm = false, phone = width < 1024 } = {}) => {
    const w = await openWindow(`${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`, { width, phone });
    await w.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }] });
    await w.run(() => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = 'admin-pass1'; f.requestSubmit(); });
    await w.until("pin && pin.mode === 'new'"); for (const d of '12341234') { await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); await pause(20); } await w.until('!pin'); await w.run('closeAll(), syncNow()');
    await w.until(`S.expenses.length === ${PAYMENTS}`); await w.run('unlockedUntil = Date.now() + 6e5, showMoney = true'); await pause(400);
    w.touch = (type, x, y) => w.call('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
    w.drag = async ([x0, y0], [x1, y1], steps = 12, ms = 14) => { await w.touch('touchStart', x0, y0); for (let i = 1; i <= steps; i++) { await w.touch('touchMove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await pause(ms); } };
    w.mid = sel => w.run(s => { const b = [...document.querySelectorAll(s)].filter(x => x.getClientRects().length).pop(); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
    w.mouse = (type, [x, y], button = 'left') => w.call('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
    w.press = async (sel, button) => { const p = await w.mid(sel); await w.mouse('mouseMoved', p, 'none'); await w.mouse('mousePressed', p, button); await w.mouse('mouseReleased', p, button); return p; };
    w.tap = async p => { await w.touch('touchStart', ...p); await w.touch('touchEnd'); };
    w.page = async t => { await w.run(x => { tab = x; render(); scrollTo(0, 0); }, t); await pause(420); };
    w.pic = async n => shots && w.shot(path.join(shots, `feel-${n}.png`));
    return w;
  };
  const kept = async w => (await w.run("S.expenses.filter(e => !e.deleted).length"));

  const parts = await Promise.allSettled([
    (async () => { /* ---------- a phone: the long pull ---------- */
      const w = await signIn(390), state = () => w.run("[document.querySelector('.puller').className, document.querySelector('.puller span').textContent, document.querySelector('.app').style.transform]");
      await w.page('hist'); await w.run('window.__p = 0; pullSync = (f => (...a) => { window.__p++; return f(...a); })(pullSync)'); const syncs = () => w.run('window.__p'); // how often a pull asked for a sync: the app syncs by itself too
      await w.drag([200, 300], [204, 380]); let s = await state(); assert.ok(s[0] === 'puller on' && s[1] === 'Pull down to sync' && /translateY\([2-4]\d/.test(s[2]), s.join()); await w.touch('touchEnd'); await pause(500);
      assert.deepStrictEqual([(await state())[0], (await state())[2], await syncs()], ['puller', '', 0]); ok('a short pull: the page goes back to its place, nothing is asked of the sheet');
      site.wait = 700; await w.drag([200, 250], [204, 480]); s = await state(); assert.ok(/go/.test(s[0]) && s[1] === 'Let go to sync', s.join()); await w.pic('pull'); await w.touch('touchEnd'); await pause(300);
      s = await state(); assert.ok(/busy/.test(s[0]) && s[1] === 'Syncing…', s.join()); await w.pic('pull-busy'); await w.until("/done/.test(document.querySelector('.puller').className)", 6000); await pause(350); await w.pic('pull-done'); assert.strictEqual(await syncs(), 1);
      await w.until("document.querySelector('.puller').className === 'puller' && !document.querySelector('.app').style.transform", 3000); ok('a long pull syncs, says so with its tick, and the page goes back'); site.wait = 0;
      await w.run('scrollTo(0, 400)'); await pause(60); await w.drag([200, 300], [204, 560]); assert.strictEqual((await state())[0], 'puller'); await w.touch('touchEnd'); await pause(300);
      await w.run('scrollTo(0, 0)'); await pause(60); await w.drag([200, 200], [330, 260]); assert.strictEqual((await state())[0], 'puller'); await w.touch('touchEnd');
      await w.run("detail('E', 'E-A-3')"); await pause(480); await w.drag([200, 420], [204, 700]); assert.strictEqual((await state())[0], 'puller'); await w.touch('touchEnd'); await w.run('closeAll()'); await pause(480);
      assert.strictEqual(await syncs(), 1); ok('not from the middle of a page, not sideways, not over something that is open');
      site.reply = () => 'drop'; await w.drag([200, 250], [204, 480]); await w.touch('touchEnd'); await w.until("/No internet|Could not sync/.test(document.querySelector('.puller span').textContent)", 6000); site.reply = null; await w.until("document.querySelector('.puller').className === 'puller'", 4000); ok('without internet it says so and lets go');
      // History lays out only the days near the screen, yet going back finds the same payment at the same place
      const seen = () => w.run("(() => { const r = [...document.querySelectorAll('.row.item')].find(x => x.getBoundingClientRect().top > 120); return [r.dataset.id, Math.round(r.getBoundingClientRect().top)]; })()");
      await w.run("tab = 'menu'; render(); tab = 'hist'; render()"); assert.strictEqual(await w.run("getComputedStyle(document.querySelectorAll('.day + .list')[60]).contentVisibility"), 'auto'); await w.run('scrollTo(0, 9000)'); await pause(250); const was = await seen(), same = async () => { const now = await seen(); assert.strictEqual(now[0], was[0]); assert.ok(Math.abs(now[1] - was[1]) <= 1, `${now} for ${was}`); }; // a browser scrolls in whole pixels await w.run("tab = 'proj'; render()"); await pause(200); await w.run('goBack()'); await pause(250); await same(); await w.run('render()'); await pause(150); await same();
      await w.run("window.__s = S; S = { ...S, expenses: [...S.expenses, { ...S.expenses[0], id: 'E-A-NEW' }] }; render()"); await pause(150); await same(); await w.run('S = window.__s; render()'); ok('History opens quickly; going back, a sync and a new payment above leave the same payment at the same place');
      await w.run('scrollTo(0, 0)'); await w.drag([200, 600], [200, 300], 8, 12); await w.touch('touchEnd'); await pause(300); assert.ok(await w.run('scrollY') > 100); ok('the page still scrolls as before');
      assert.deepStrictEqual(w.errors, []); await w.close();
    })(),
    (async () => { /* ---------- a phone: a payment slid to the left, the menu, the figures ---------- */
      const w = await signIn(390), at = async i => w.run(k => { const r = document.querySelectorAll('.row.item')[k].getBoundingClientRect(); return [r.right - 40, r.y + r.height / 2]; }, i), open = () => w.run("[document.querySelectorAll('.swipe').length, swipe && swipe.x, [...document.querySelectorAll('.swipe button')].map(b => b.textContent).join()]");
      await w.page('hist'); let p = await at(1); await w.drag(p, [p[0] - 210, p[1] + 4]); await w.touch('touchEnd'); await pause(320);
      assert.deepStrictEqual(await open(), [1, 234, 'Edit,Ask,Delete']); await w.pic('swipe'); ok('a payment slid to the left shows Edit, Ask and Delete');
      const fit = await w.run("(() => { const b = document.querySelector('.swipe').getBoundingClientRect(), r = document.querySelectorAll('.row.item')[1].getBoundingClientRect(), l = document.querySelector('.row.item').closest('.list').getBoundingClientRect(); return [Math.round(b.right - l.right), Math.round(b.top - r.top), Math.round(b.height - r.height), Math.round(r.right - b.left)]; })()"); assert.deepStrictEqual(fit, [0, 0, 0, 0]);
      await w.tap(await at(3)); await pause(420); assert.deepStrictEqual([await open(), await w.run("document.querySelector('#sheet').open")].flat(), [0, null, '', true]); await w.run('closeAll()'); await pause(420);
      p = await at(1); await w.drag(p, [p[0] - 210, p[1]]); await w.touch('touchEnd'); await pause(300); await w.run('scrollTo(0, 60)'); await pause(120); assert.strictEqual((await open())[0], 0); await w.run('scrollTo(0, 0)'); await pause(80);
      p = await at(1); await w.drag(p, [p[0] - 40, p[1]], 10, 30); await w.touch('touchEnd'); await pause(320); assert.strictEqual((await open())[0], 0); p = await at(4); await w.drag(p, [p[0] - 60, p[1] - 160]); await w.touch('touchEnd'); await pause(300); assert.strictEqual((await open())[0], 0); ok('it closes by itself: scrolled, tapped elsewhere, not far enough');
      await w.run('scrollTo(0, 0)'); await pause(100); p = await at(1); await w.drag(p, [p[0] - 210, p[1]]); await w.touch('touchEnd'); await pause(300); await w.tap(await w.mid('.swipe .edit')); await w.until("document.querySelector('#sheet').open && /Edit/i.test(document.querySelector('#sheet h2').textContent)", 3000); await w.run('sheetTyped = false; closeAll()'); await pause(420); ok('Edit there opens the payment to change');
      const mine = await w.run("(() => { const was = session; session = { ...session, user: { ...session.user, role: 'manager' } }; const a = entryActs('E', 'E-A-1').map(x => x[2]); session = { ...session, user: { ...session.user, role: 'store' } }; const b = entryActs('E', 'E-A-1').map(x => x[2]); session = was; return [a, b]; })()"); assert.deepStrictEqual(mine, [['Edit', 'Ask', 'Ask to delete'], ['Ask']]); ok('an office manager gets "Ask to delete", a store keeper only Ask');

      await w.page('home'); await w.tap(await w.mid('[data-act=homeMore]')); await pause(60); assert.ok(await w.run("document.querySelector('.menu').getAnimations().length") >= 1); await pause(320); await w.pic('menu');
      const m = await w.run("(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return [r.left >= 11, r.right <= innerWidth - 11, r.top >= 11, r.bottom <= innerHeight - 11, document.querySelectorAll('.menu button').length]; })()"); assert.deepStrictEqual(m, [true, true, true, true, 6]);
      await w.tap([20, 60]); await pause(320); assert.deepStrictEqual(await w.run("[document.querySelectorAll('.menu').length, document.querySelector('#sheet').open]"), [0, false]); await w.tap(await w.mid('[data-act=homeMore]')); await pause(320); await w.tap(await w.mid('.menu [data-act=banks]')); await pause(500);
      assert.deepStrictEqual(await w.run("[document.querySelectorAll('.menu').length, document.querySelector('#sheet').open]"), [0, true]); await w.run('closeAll()'); await pause(420); ok('More opens a menu out of its button; beside it closes it, a line does what it says');

      const roll = await w.run(async () => { const f = () => document.querySelector('.purse .fig').textContent, was = f(); update({ expenses: [...S.expenses, { ...S.expenses[0], id: 'E-B-1', amount: 1234 }], log: S.log }); render(); const n = document.querySelectorAll('.purse .roll').length, shown = [...document.querySelectorAll('.purse .fig')].map(x => x.textContent.length); await new Promise(r => setTimeout(r, 520)); const now = f(); S = { ...S, expenses: S.expenses.filter(e => e.id !== 'E-B-1') }; render(); await new Promise(r => setTimeout(r, 520)); return [was !== now, n > 0, document.querySelectorAll('.roll').length, now === document.createElement('i').textContent + now, f() === was]; });
      assert.deepStrictEqual(roll, [true, true, 0, true, true]); await w.run("showMoney = false; render()"); assert.strictEqual(await w.run("document.querySelectorAll('.roll').length"), 0); await w.run('showMoney = true; render()'); assert.ok(await w.run("document.querySelectorAll('.purse .roll').length") > 3); await pause(120); await w.pic('figures'); await pause(420); assert.strictEqual(await w.run("document.querySelectorAll('.roll').length"), 0);
      ok('the figures roll to the new amount and are plain words again; hiding them is at once');
      assert.deepStrictEqual(w.errors, []); await w.close();
    })(),
    (async () => { /* ---------- a phone: deleting, loading, the search, the switches ---------- */
      const w = await signIn(390), n = await kept(w);
      await w.run("(() => { deleteRecord('E', 'E-A-7'); })()"); await w.until("document.querySelector('.askbox .hold')"); await pause(400); assert.strictEqual(await w.run("document.querySelector('.askbox .hold').textContent"), 'Hold to delete');
      let p = await w.mid('.askbox .hold'); await w.touch('touchStart', ...p); await pause(250); await w.touch('touchEnd'); await pause(300); assert.deepStrictEqual([await kept(w), await w.run("!!document.querySelector('.askbox[open]')")], [n, true]);
      await w.touch('touchStart', ...p); await pause(420); await w.pic('hold'); await pause(500); await w.touch('touchEnd'); await pause(500); assert.deepStrictEqual([await kept(w), await w.run("!!document.querySelector('.askbox[open]')")], [n - 1, false]); ok('Delete: a quick press does nothing, held down it deletes');
      await w.run("(() => { deleteRecord('E', 'E-A-8'); })()"); await w.until("document.querySelector('.askbox .hold')"); await w.run("document.querySelector('.askbox .hold').click()"); await pause(400); assert.strictEqual(await kept(w), n - 2); ok('a screen reader, which presses without a finger, is not made to hold');

      await w.run(() => { window.__real = fileBlob; S = { ...S, files: [{ id: 'F-A-1', for: 'E-A-1', type: 'attachment', name: 'slip.png', mime: 'image/png', createdAt: '2026-10-01T10:00:00' }] }; const c = document.createElement('canvas'); c.width = c.height = 40; window.__blob = new Promise(r => c.toBlob(r)); fileBlob = () => new Promise(r => setTimeout(() => r(window.__blob), window.__ms)); });
      await w.run("window.__ms = 900; detail('E', 'E-A-1'); setTimeout(() => showFile('F-A-1'), 0)"); await pause(400); assert.deepStrictEqual(await w.run("[!!document.querySelector('#sheet .skel .sk-pic'), document.querySelector('#sheet h2').textContent]"), [true, 'Opening…']); await w.pic('shape'); await w.until("document.querySelector('#sheet .viewimg')", 3000); assert.ok(await w.run("document.querySelector('#sheetIn').classList.contains('handoff')"));
      await w.run('goBack()'); await pause(120); assert.strictEqual(await w.run("document.querySelector('#sheet h2').textContent"), 'Payment'); await w.run("window.__ms = 0; showFile('F-A-1')"); await pause(60); assert.strictEqual(await w.run("!!document.querySelector('#sheet .viewimg') && !document.querySelector('.skel')"), true); await w.run('closeAll()'); await pause(420);
      await w.run("window.__ms = 700; detail('E', 'E-A-1'); setTimeout(() => showFile('F-A-1'), 0)"); await pause(300); await w.run('closeAll()'); await pause(800); assert.strictEqual(await w.run("document.querySelector('#sheet').open"), false); ok('a file from Drive shows its shape, then fades in; closed meanwhile it stays closed; one kept here opens at once');

      await w.page('menu'); await w.tap(await w.mid('.find-btn')); await w.until("document.querySelector('#findQ')"); await pause(40); assert.ok(await w.run("document.getAnimations().some(a => a.animationName === 'unroll')")); await pause(500); assert.strictEqual(await w.run('document.activeElement.id'), 'findQ'); await w.run('closeAll()'); await pause(420); ok('the search unrolls, and can be typed in at once');

      const gl = async (go, sel) => { await w.tap(await w.mid(go)); await pause(50); const a = await w.run(s => { const b = [...document.querySelectorAll(s)].filter(x => x.getClientRects().length).pop(); return b.getAnimations({ subtree: true }).filter(x => x.effect.pseudoElement === '::before').map(x => +x.effect.getTiming().duration); }, sel); await pause(340); return a; };
      await w.page('hist'); assert.deepStrictEqual(await gl('.seg [data-k=R]', '.seg button.on'), [280]); assert.deepStrictEqual(await gl('#tabs [data-tab=home]', '#tabs button.on'), [280]); await w.run('textSizeSheet()'); await pause(480); assert.deepStrictEqual(await gl('.segs label:last-child input', '.segs input:checked + span'), [280]); await w.run("document.querySelector('.segs input').click(); closeAll()"); await pause(420); ok('the chosen one glides: a page’s switch, the bar at the bottom, a form’s choice');
      assert.deepStrictEqual(w.errors, []); await w.close();
    })(),
    (async () => { /* ---------- a computer: light and dark, the greeting, the right click ---------- */
      const w = await signIn(1440); const hello = await w.run(async () => { tab = 'menu'; greeted = false; render(); const h = document.querySelector('.launch h1'), name = h.getAttribute('aria-label'), tall = h.offsetHeight, seen = new Set(); for (let i = 0; i < 12; i++) { await new Promise(r => setTimeout(r, 25)); seen.add(h.textContent); } await new Promise(r => setTimeout(r, 450)); return [name === h.textContent, seen.size > 4, h.offsetHeight === tall, h.getAttribute('style') || null, h.hasAttribute('aria-label')]; });
      assert.deepStrictEqual(hello, [true, true, true, null, false]); ok('the greeting is read out once, and is itself again');
      await w.run('lookSheet()'); await pause(400); await w.press('.looks label:nth-child(2) .look-pic'); await pause(160); await w.pic('wipe'); await pause(700);
      const paper = "getComputedStyle(document.body).backgroundColor", dark = await w.run(`[document.documentElement.dataset.look, ${paper}, document.querySelector('meta[name=theme-color]').content, localStorage.getItem('look')]`); assert.deepStrictEqual(dark, ['dark', 'rgb(14, 16, 32)', '#0E1020', 'dark']); await w.run('closeAll()'); await pause(300);
      await w.go(site.url); assert.strictEqual(await w.run('document.documentElement.dataset.look'), 'dark'); const early = await w.run("fetch(location.href).then(r => r.text()).then(t => t.indexOf(\"localStorage.getItem('look')\") < t.indexOf('<style'))"); assert.ok(early); ok('dark opens as a circle from where it was chosen, and is there before anything is drawn the next time');
      await w.until('pin'); for (const d of '1234') await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); await w.until('!pin'); await w.run('closeAll(); showMoney = true'); await w.page('home'); await w.pic('dark-computer');
      await w.run("localStorage.setItem('look', 'auto')"); await w.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }); await w.run('showLook()'); assert.strictEqual(await w.run('document.documentElement.dataset.look'), 'light'); await w.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await w.until("document.documentElement.dataset.look === 'dark'", 2000); await w.run("setLook('light')"); await pause(700); assert.strictEqual(await w.run(paper), 'rgb(244, 245, 249)'); ok('Automatic follows the device; back to light');
      await w.page('hist'); await w.press('.row.item[data-id=E-A-0]', 'right'); await pause(350); assert.strictEqual(await w.run("[...document.querySelectorAll('.menu b')].map(b => b.textContent).join()"), 'Open,Edit,Ask,Delete'); await w.pic('right-click'); await w.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await pause(300); assert.strictEqual(await w.run("document.querySelectorAll('.menu').length"), 0); ok('a right click on a payment: the same choices');
      const side = await w.run("(() => { const b = document.querySelector('.side-i.on'); return getComputedStyle(b, '::before').backgroundColor; })()"); assert.strictEqual(side, 'rgb(38, 40, 108)'); await w.press('#side [data-tab=staff]'); await pause(50); assert.strictEqual(await w.run("document.querySelector('.side-i.on').getAnimations({ subtree: true }).filter(a => a.effect.pseudoElement === '::before').length"), 1); ok('the side bar’s mark glides too');
      assert.deepStrictEqual(w.errors, []); await w.close();
    })(),
    (async () => { /* ---------- a cheap phone, and one that asked for less motion ---------- */
      const c = await signIn(390, { calm: true }); await c.page('home'); const still = await c.run(async () => { setLook('dark'); const l = document.documentElement.dataset.look; setLook('light'); const n = figsIn(document.querySelector('#main')); rollFigs(document.querySelector('#main'), n.map(() => '$1')); return [l, document.querySelectorAll('.roll').length]; }); assert.deepStrictEqual(still, ['dark', 0]);
      await c.tap(await c.mid('[data-act=homeMore]')); await pause(40); assert.strictEqual(await c.run("document.querySelector('.menu').getAnimations().length"), 0); await c.run("document.querySelector('.menu').close()"); assert.deepStrictEqual(c.errors, []); await c.close(); ok('less motion asked for: everything is simply there');
    })(),
  ]), failed = parts.filter(p => p.reason); // each part to its end, so that one run names every fault
  if (failed.length) { failed.forEach(p => console.error(p.reason.stack || p.reason)); process.exit(1); }
  { // by itself, so that nothing else slows it down
    const w = await signIn(390); await w.call('Emulation.setCPUThrottlingRate', { rate: SLOWER }); await w.page('hist');
    const watch = async (name, act, most = 34) => { await w.run(() => { window.__g = []; let last = 0; const f = t => { if (last) window.__g.push(Math.round(t - last)); last = t; if (window.__g) requestAnimationFrame(f); }; requestAnimationFrame(f); }); await pause(120); await w.run('window.__g.length = 0'); await act(); const g = await w.run('(() => { const g = window.__g; window.__g = null; return g; })()'), s = [...g].sort((a, b) => a - b), p90 = s[Math.floor(s.length * .9)]; console.log(`  ${name}: ${g.length} frames, nine of ten within ${p90} ms, the longest ${s[s.length - 1]} ms`); assert.ok(p90 <= most, `${name}: ${g.join(' ')}`); await pause(500); };
    const row = await w.run("(() => { const r = document.querySelectorAll('.row.item')[2].getBoundingClientRect(); return [r.right - 40, r.y + r.height / 2]; })()");
    await watch('sliding a payment', async () => { await w.drag(row, [row[0] - 210, row[1]], 24, 16); await w.touch('touchEnd'); await pause(300); }); await w.run('swipeShut(0)');
    await watch('pulling the page', async () => { await w.drag([200, 250], [200, 360], 24, 16); await w.touch('touchEnd'); await pause(320); });
    await watch('gliding', async () => { await w.tap(await w.mid('.seg [data-k=T]')); await pause(400); });
    await w.page('home'); await watch('rolling figures', async () => { await w.run("showMoney = false; render(); showMoney = true; render()"); await pause(480); }); await watch('the menu', async () => { await w.tap(await w.mid('[data-act=homeMore]')); await pause(320); });
    await w.close(); ok(`all of it stays smooth on a phone ${SLOWER} times slower`);
  }
  console.log('Look and feel: all checks passed'); process.exit(0);
})().catch(e => { console.error(e.stack || e); process.exit(1); });
