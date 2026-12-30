// Going back on every device: the slide from the left edge on an iPhone and an iPad, the back of Android and of a computer's browser,
// two fingers on the trackpad in the Mac app. Made-up data, on this computer only.
// Usage: node tools/build.js && node tools/check-back.js [folder for pictures]   (Chrome on port 9333, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path'), { startSite, openWindow, pause } = require('./browser-kit');
const ok = what => console.log(`  ok  ${what}`), back = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), shots = process.argv[2];
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', IPAD = IPHONE.replace('iPhone; CPU iPhone OS', 'iPad; CPU OS');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
(async () => {
  setTimeout(() => { console.error('Took more than 60 seconds: stopped'); process.exit(1); }, 60e3).unref();
  const site = await startSite(), key = site.gas.props.KEY, rec = (k, d) => ({ id: d.id, k, u: 1, d });
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } },
    ...Array.from({ length: 60 }, (_, n) => rec('E', { id: `E-A-${n}`, cur: 'USD', amount: 100 + n, paidTo: `Sample ${n}`, reason: 'Truck cost', location: 'Site A', mode: 'Bank', at: `${back(n)}T10:00`, by: 'Sample Manager' })),
    ...Array.from({ length: 3 }, (_, n) => rec('N', { id: `N-A-${n}`, t: `Sample task ${n}`, kind: 'work', status: 'tobuy', by: 'Sample Admin', createdAt: `${back(3)}T10:00:0${n}` }))] });
  site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: 'admin-pass1' });
  const signIn = async (width, agent) => {
    const w = await openWindow(`${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`, { width, agent, phone: !!agent });
    await w.run(() => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = 'admin-pass1'; f.requestSubmit(); });
    await w.until("pin && pin.mode === 'new'"); for (const d of '12341234') { await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); await pause(20); } await w.until('!pin'); await w.run('closeAll(), syncNow()'); await w.until('S.expenses.length === 60 && !syncBusy'); await pause(450);
    w.touch = (type, x, y) => w.call('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
    w.slide = async (x0, x1, y1 = 400, steps = 8, ms = 16) => { await w.touch('touchStart', x0, 400); for (let i = 1; i <= steps; i++) { await w.touch('touchMove', x0 + (x1 - x0) * i / steps, 400 + (y1 - 400) * i / steps); await pause(ms); } };
    w.swipe = async (...a) => { await w.slide(...a); await w.touch('touchEnd'); await pause(480); };
    w.press = async sel => { const p = await w.run(s => { const b = [...document.querySelectorAll(s)].find(x => x.getClientRects().length); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel); for (const type of ['mousePressed', 'mouseReleased']) await w.call('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'left', clickCount: 1 }); await pause(420); };
    w.at = () => w.run("[tab, document.querySelector('#sheet').open ? (document.querySelector('#sheet h2') || {}).innerText : '', trail.length]");
    return w;
  };
  const clean = async w => { assert.deepStrictEqual(await w.run("[document.querySelectorAll('.slides, .back-hint.on').length, document.querySelector('#main').style.transform, document.querySelector('#sheet').style.transform, slide]"), [0, '', '', null], 'nothing is left standing aside'); assert.deepStrictEqual(w.errors, []); await w.close(); };

  const fingers = async (width, agent, name) => {
    const w = await signIn(width, agent), start = await w.run('history.length');
    await w.run("tab = 'home'; render()"); await w.run("tab = 'hist'; render(); scrollTo(0, 300)"); await pause(80); await w.run("detail('E', 'E-A-3')"); await pause(480);
    const [, title] = await w.at(); assert.ok(title);
    await w.slide(6, 250); await w.until("document.querySelector('#sheet').style.transform === 'translateX(244px)'", 1500); if (shots) await w.shot(path.join(shots, `back-${name}-sheet.png`)); await w.touch('touchEnd'); await pause(480);
    assert.deepStrictEqual(await w.at(), ['hist', '', 2]); ok(`${name}: what is open follows the finger and goes; the page behind it stays`);
    await w.swipe(6, 60, 402, 8, 60); assert.deepStrictEqual((await w.at())[0], 'hist'); await w.swipe(8, 60, 700); assert.strictEqual((await w.at())[0], 'hist'); await w.swipe(120, 380); assert.strictEqual((await w.at())[0], 'hist'); ok(`${name}: let go early, scrolling, or not from the edge: nothing happens`);
    await w.run('scrollTo(0, 0)'); await w.slide(6, Math.round(width * .5)); await w.until(`slide && slide.x >= ${Math.round(width * .5) - 6}`, 1500); if (shots) await w.shot(path.join(shots, `back-${name}-page.png`)); assert.deepStrictEqual(await w.run("[document.querySelector('.back-hint').innerText.trim(), document.querySelector('.back-hint').classList.contains('go'), document.documentElement.scrollWidth <= innerWidth]"), ['Accounts', true, true]); await w.touch('touchEnd'); await pause(480);
    assert.deepStrictEqual(await w.at(), ['home', '', 1]); await w.swipe(6, 300, 400, 4, 8); assert.deepStrictEqual(await w.at(), ['menu', '', 0]); await w.swipe(6, 300); assert.deepStrictEqual(await w.at(), ['menu', '', 0]); ok(`${name}: page by page back to the overview, and no further`);
    // a sheet opened from another one; something typed; a question on top
    await w.run('messagesSheet()'); await w.run("askForm('', '')"); await pause(420); await w.swipe(6, 300); const [, m] = await w.at(); assert.strictEqual(m, 'Messages'); ok(`${name}: back to the list it was opened from`); await w.swipe(6, 300); assert.strictEqual((await w.at())[1], '');
    await w.run('messagesSheet()'); await w.run('approvalsSheet()'); await w.run("detail('E', 'E-A-3')"); await w.run('approvalsSheet()'); await w.run('approvalsSheet()'); assert.strictEqual(await w.run('sheetSteps()'), 2, 'one drawn again is not one more'); await w.swipe(6, 300); assert.strictEqual((await w.at())[1], 'Messages'); await w.press('#sheet [data-act=close]'); assert.strictEqual((await w.at())[1], '');
    await w.run("expenseForm()"); await pause(420); await w.run("sheetTyped = true"); await w.swipe(6, 300); assert.deepStrictEqual(await w.run("[!!document.querySelector('dialog.askbox[open]'), document.querySelector('#sheet').open, document.querySelector('#sheet').style.transform]"), [true, true, '']); await w.swipe(6, 300); assert.ok(await w.run("!!document.querySelector('dialog.askbox[open]')"), 'the question stays'); await w.run("document.querySelector('dialog.askbox [data-no]').click()"); await pause(300); assert.strictEqual(await w.run("document.querySelector('#sheet').open && !!document.querySelector('#sheet form[data-form]')"), true); ok(`${name}: a half-filled form asks first`);
    await w.run('sheetTyped = false; closeAll()');
    if (name === 'iPad') { // two fingers on its trackpad, and in the Mac app: one slide, however long it rolls on, is one step
      const roll = async (dx, dy, n) => { for (let i = 0; i < n; i++) { await w.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 400, deltaX: dx, deltaY: dy }); await pause(12); } await pause(420); };
      await w.run("tab = 'home'; render(); tab = 'hist'; render()"); await roll(0, 60, 6); await roll(60, 0, 8); assert.strictEqual((await w.at())[0], 'hist'); await roll(-60, 0, 14); assert.strictEqual((await w.at())[0], 'home'); await roll(-60, 0, 6); assert.strictEqual((await w.at())[0], 'menu'); ok('two fingers on a trackpad: one slide is one step');
    }
    assert.strictEqual(await w.run('history.length'), start); await clean(w);
  };
  const history = async (width, agent, name) => {
    const w = await signIn(width, agent), goBack = async () => { await w.run('history.back()'); await pause(480); }, places = () => w.run('[places, backSteps(), history.state && history.state.n || 0]');
    await w.press('#main [data-tab=home], .side [data-tab=home], #main [data-act=tab]'); const first = (await w.at())[0]; assert.notStrictEqual(first, 'menu'); await w.run("tab = 'hist'; render()"); await w.run("detail('E', 'E-A-3')"); await pause(480);
    assert.deepStrictEqual(await places(), [first === 'hist' ? 2 : 3, first === 'hist' ? 2 : 3, first === 'hist' ? 2 : 3]); await goBack(); assert.deepStrictEqual((await w.at()).slice(0, 2), ['hist', '']); ok(`${name}: its back closes what is open, not the app`);
    await w.run("detail('E', 'E-A-3')"); await pause(300); await w.press('#sheet [data-act=close]'); await pause(300); const p = await places(); assert.ok(p[0] === p[1] && p[1] === p[2], `closed by its ×, the places follow: ${p}`); while ((await w.at())[0] !== 'menu') await goBack(); assert.deepStrictEqual(await places(), [0, 0, 0]); ok(`${name}: page by page to the overview`);
    await w.run('expenseForm()'); await pause(300); await w.run('sheetTyped = true'); await goBack(); assert.ok(await w.run("!!document.querySelector('dialog.askbox[open]')")); await w.run("document.querySelector('dialog.askbox [data-no]').click()"); await pause(300); assert.deepStrictEqual([await w.run("document.querySelector('#sheet').open"), await places()], [true, [1, 1, 1]]); ok(`${name}: a half-filled form asks first, and can be kept`);
    await w.run("sheetTyped = false; closeAll(); tab = 'stock'; render()"); await pause(300); const doc = await w.run('BACK_ID'); await w.run('unwindBack()'); assert.deepStrictEqual([await w.run('history.state && history.state.n || 0'), await w.run('BACK_ID')], [0, doc]); ok(`${name}: before an update nothing of the old version is left to go back to`);
    await clean(w);
  };
  await Promise.all([fingers(390, IPHONE, 'iPhone'), fingers(1180, IPAD, 'iPad'), history(390, ANDROID, 'Android'), history(1440, '', 'computer'),
    (async () => { // the lists that slide sideways still do
      const w = await signIn(390, ANDROID); await w.run(() => { const d = document.createElement('div'); d.className = 'cat-row'; d.id = 'wide'; d.innerHTML = Array.from({ length: 30 }, (_, i) => `<button class="chip">Sample ${i}</button>`).join(''); document.querySelector('#main').prepend(d); scrollTo(0, 0); });
      const y = await w.run("document.querySelector('#wide').getBoundingClientRect().y + 15"); await w.call('Input.synthesizeScrollGesture', { x: 200, y, xDistance: -150, yDistance: 0, gestureSourceType: 'touch' }); assert.ok(await w.run("document.querySelector('#wide').scrollLeft") > 60); ok('lists that slide sideways still do'); await clean(w);
    })()]);
  console.log('Going back: all checks passed'); process.exit(0);
})().catch(e => { console.error(e.stack || e); process.exit(1); });
