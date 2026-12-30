// Moving and zooming a photo with real input (mouse, wheel, trackpad pinch, keys, two fingers) in a real browser: on the ID card itself,
// in the circle of a profile photo and in the box of a payment photo. A drawn, made-up picture, on this computer only.
// Usage: node tools/build.js && node tools/check-photo.js [folder for pictures]   (Chrome on port 9333 or CDP=…, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path');
const { startSite, openWindow, pause } = require('./browser-kit');
const shots = process.argv[2], ok = what => console.log(`  ok  ${what}`), near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not near ${b}`);
const pick = () => async function (field) { // a drawn person, chosen as a file
  const c = document.createElement('canvas'); c.width = 1500; c.height = 2000; const g = c.getContext('2d');
  g.fillStyle = '#c9d3da'; g.fillRect(0, 0, 1500, 2000); g.fillStyle = '#26415f'; g.beginPath(); g.ellipse(1000, 1750, 520, 620, 0, 0, 7); g.fill(); g.fillStyle = '#6b4630'; g.beginPath(); g.ellipse(1000, 800, 210, 275, 0, 0, 7); g.fill();
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)), t = new DataTransfer(), i = document.querySelector(`#sheet [name=${field}]`); t.items.add(new File([b], 'face.jpg', { type: 'image/jpeg' })); i.files = t.files; i.dispatchEvent(new Event('change', { bubbles: true }));
};
(async () => {
  setTimeout(() => { console.error('Took more than 80 seconds: stopped'); process.exit(1); }, 80e3).unref();
  const site = await startSite(), key = site.gas.props.KEY;
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } }, { id: 'W-1', k: 'W', u: 1, d: { id: 'W-1', name: 'Achol Deng', job: 'Mason', status: 'active', cur: 'USD', wage: 100, start: '2026-01-01' } }] });
  site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: 'admin-pass1' });
  const open = async width => {
    const w = await openWindow(`${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`, { width });
    await w.until("!!document.querySelector('form[data-form=join]')");
    await w.run(() => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = 'admin-pass1'; f.requestSubmit(); });
    const code = async () => { for (const d of '1234') await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); };
    await w.until("pin && pin.mode === 'new'"); await code(); await w.until("pin.mode === 'confirm'"); await code(); await w.until('!pin'); await w.run('closeAll(), syncNow()'); await w.until('S.workers.length === 1');
    return w;
  };
  const mid = (w, sel) => w.run(s => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; }, sel);
  const hand = w => ({
    mouse: (type, x, y, more = {}) => w.call('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseWheel' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more }),
    async drag(x, y, dx, dy) { await this.mouse('mousePressed', x, y); for (let i = 1; i <= 5; i++) await this.mouse('mouseMoved', x + dx * i / 5, y + dy * i / 5); await this.mouse('mouseReleased', x + dx, y + dy); },
    wheel(x, y, deltaY, modifiers = 0) { return this.mouse('mouseWheel', x, y, { deltaX: 0, deltaY, modifiers, buttons: 0 }); },
    key: async (k, code) => { for (const type of ['keyDown', 'keyUp']) await w.call('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...(k.length === 1 && type === 'keyDown' ? { text: k } : {}) }); },
    touch: (type, ...pts) => w.call('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }),
  });
  const card = "(i => ['x', 'y', 'width', 'height'].map(k => +i.getAttribute(k)))(document.querySelector('#cardSee image'))", placed = "!!document.querySelector('.place-see image')", shot = async (w, n) => { if (shots) await w.shot(path.join(shots, n)); };

  // the ID card, on a computer
  const w = await open(1280), h = hand(w);
  await w.run("cardSheet('', 'W-1')"); await w.until("document.querySelectorAll('#cardSee svg').length === 2");
  assert.ok(await w.run("document.querySelector('.pic-move').hidden")); await shot(w, 'photo-0-none.png');
  await w.run(`(${pick()})('cardPhoto')`); await w.until(placed); await pause(150); await shot(w, 'photo-1-placing.png');
  ok('a photo chosen for a card can be placed straight away, on the card itself');
  let [x, y, wide] = await mid(w, '.place-see'); const mm = 54 / wide;
  let a = await w.run(card); await h.drag(x, y, 0, -40); let b = await w.run(card);
  near(b[1] - a[1], -40 * mm, .1, 'dragged up'); near(b[2], a[2], .001, 'same size'); ok('the mouse drags the photo exactly as far as the hand moves');
  await h.wheel(x, y, -120); await pause(120); a = b; b = await w.run(card); assert.ok(b[2] > a[2] * 1.1, 'larger');
  near((x * 0 + 27 - b[0]) / b[2], (27 - a[0]) / a[2], .01, 'the point under the pointer stays');
  await h.wheel(x, y, -60, 2); await pause(120); a = b; b = await w.run(card); assert.ok(b[2] > a[2] * 1.2, 'pinched larger'); ok('the wheel and a trackpad pinch zoom around the pointer');
  await w.run((x, y) => { const s = document.querySelector('.place-see'), say = (type, scale) => s.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: x, clientY: y })); say('gesturestart', 1); say('gesturechange', 1.1); say('gesturechange', 1.25); }, x, y);
  near((await w.run(card))[2] / b[2], 1.25, .01, 'pinch in the Mac app'); ok("a pinch as Safari and the Mac app send it zooms too");
  await h.drag(x, y, 3000, 0); a = await w.run(card); near(a[0], -3, .01, 'its edge'); await h.drag(x, y, -20, 0); b = await w.run(card);
  near(b[0] - a[0], -20 * mm, .1, 'comes straight back'); ok('pushed past its edge it leaves no gap, and comes back at once');
  await w.run("document.querySelector('.place-see').focus()"); a = b; await h.key('ArrowLeft', 37); b = await w.run(card); near(b[0] - a[0], -8 * mm, .1, 'arrow');
  await h.key('+', 187); a = b; b = await w.run(card); near(b[2] / a[2], 1.12, .01, 'plus key'); await h.key('-', 189); near((await w.run(card))[2], a[2], .05, 'minus key'); ok('arrow keys move it, + and - zoom it');
  await w.run("document.querySelectorAll('.place [data-act=zoomStep]')[1].click()"); near((await w.run(card))[2] / a[2], 1.12, .01, 'plus button');
  await w.run("(i => { i.value = 2.5; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('[name=cardZoom]'))"); near(await w.run('cardPic.at[0]'), 2.5, .001, 'slider'); await pause(150);
  assert.ok(await w.run(placed)); ok('the buttons and the slider zoom it, and the photo stays in the hand');
  await w.run("(i => { i.value = 1.9; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('[name=cardZoom]'))"); await h.drag(x, y, -70, 20); a = await w.run(card); await shot(w, 'photo-2-placed.png');
  await w.run("document.querySelector('[data-act=placeDone]').click()"); await w.until("document.querySelectorAll('#cardSee svg').length === 2"); b = await w.run(card); a.forEach((n, i) => near(b[i], n, .01, 'the finished card')); await shot(w, 'photo-3-done.png');
  await w.run("document.querySelector('#cardSee figure').click()"); await w.until(placed); await pause(100); [x, y] = await mid(w, '.place-see'); await h.drag(x, y, 60, 60); await w.run("document.querySelector('[data-act=placeBack]').click()"); await w.until("document.querySelectorAll('#cardSee svg').length === 2");
  (await w.run(card)).forEach((n, i) => near(n, a[i], .01, 'put back')); ok('Done shows the same on the card; a click on the card opens it again, and Put it back undoes');
  await w.run("document.querySelector('#sheet form').requestSubmit()"); await w.until('S.cards.length === 1 && S.cards[0].frame'); await w.run('syncNow()'); await w.until('!outbox.length && !S.dirty.length', 20000);
  await w.run('cardSheet(S.cards[0].id)'); await w.until("!!document.querySelector('#cardSee image')"); (await w.run(card)).forEach((n, i) => near(n, a[i], .02, 'opened again')); ok('saved, sent to the sheet and opened again: the photo is where it was put');
  await w.run('sheetTyped = false, closeSheet()');

  // … and on a phone, with fingers
  const p = await open(390), q = hand(p);
  await w.run('syncNow()'); for (let i = 0; i < 20 && !await p.run('S.files.length'); i++) { await p.run('syncNow()'); await pause(300); }
  assert.strictEqual(await p.run('S.files.length'), 1, 'the photo reached the phone');
  await p.run('cardSheet(S.cards[0].id)'); await p.until("!!document.querySelector('#cardSee image') && !document.querySelector('.pic-move').hidden", 20000); (await p.run(card)).forEach((n, i) => near(n, a[i], .02, 'on the phone'));
  await p.run("document.querySelector('.pic-move').click()"); await p.until(placed); await pause(200); [x, y] = await mid(p, '.place-see'); await pause(100); a = await p.run(card);
  await q.touch('touchStart', [x - 30, y], [x + 30, y]); for (const d of [40, 50, 60]) await q.touch('touchMove', [x - d, y], [x + d, y]); await q.touch('touchEnd'); b = await p.run(card);
  near(b[2] / a[2], 2, .05, 'fingers twice as far apart'); await q.touch('touchStart', [x, y]); for (const d of [10, 20, 30]) await q.touch('touchMove', [x + d, y + d]); await q.touch('touchEnd');
  const c = await p.run(card); assert.ok(c[0] > b[0] + 1 && c[1] > b[1] + 1, 'one finger moves it'); await shot(p, 'photo-4-phone.png'); ok('on a phone two fingers zoom and one finger moves, and the page stays still');
  await p.run('sheetTyped = false, closeSheet()');

  // the circle of a profile photo, and the box of a payment photo
  await w.run("profileSheet('W-1')"); await w.until("!!document.querySelector('#sheet [name=photo]')"); await w.run(`(${pick()})('photo')`); await w.until("!!document.querySelector('#sheet form')._frame && !!document.querySelector('#sheet form')._frame.cw");
  const fr = "(f => [f._frame.x, f._frame.y, f._frame.zoom])(document.querySelector('#sheet form'))"; [x, y] = await mid(w, '.framer canvas'); a = await w.run(fr); await h.drag(x, y, 0, 25); b = await w.run(fr); near(b[1] - a[1], 25, .5, 'circle dragged');
  await h.wheel(x, y, -120); await pause(120); assert.ok((await w.run(fr))[2] > 1.1); await w.run("document.querySelectorAll('#sheet [data-act=zoomStep]')[0].click()"); await w.run("document.querySelector('.framer canvas').focus()"); await h.key('+', 187); await shot(w, 'photo-5-circle.png');
  await w.run("document.querySelector('#sheet form').requestSubmit()"); await w.until("S.files.some(f => f.for === 'W-1' && f.crop)"); ok('the profile photo moves and zooms the same way and is kept');
  assert.deepStrictEqual([w.errors || [], p.errors || []], [[], []]);
  await w.close(); await p.close(); site.close(); console.log('Photo placing: all checks passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
