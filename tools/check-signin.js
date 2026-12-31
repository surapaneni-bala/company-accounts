// Signing in and staying signed in, in a real browser: the built app (docs/) against the real apps-script/Code.gs on fake Google
// services, with a private window for each phone or computer. Everything here is made-up test data on this computer only.
// Usage: node tools/build.js && node tools/check-signin.js [qr|update|password|find|lock|half|cards|touch|libs …]   (Chrome on port 9333, see tools/layout-check.js)
// touch runs by itself: Chrome makes a Touch ID key only in the window in front, and the other checks open windows of their own
'use strict';
const assert = require('assert');
const { startSite, openWindow, pause } = require('./browser-kit');
const { loadGas } = require('./fake-gas');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const PW = { admin: 'admin-pass1', mary: 'mary-pass1' }, CODE = '1234';
const said = [], ok = what => { said.push(what); console.log(`  ok  ${what}`); };

async function company() {
  const site = await startSite(), key = site.gas.props.KEY, now = Date.now(), at = '2026-11-03T09:00';
  const rec = (k, id, d) => ({ id, k, u: now, d: { id, at, createdAt: `${at}:00`, by: 'Sample Admin', ...d } });
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: now, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } },
    rec('E', 'E-AAA-0001', { cur: 'USD', amount: 60, paidTo: 'Sample Shop', reason: 'Sample nails', location: 'Sample Town', project: '', mode: 'Cash' }),
    rec('R', 'R-AAA-0001', { cur: 'USD', amount: 4321, note: 'Sample installment', project: '', mode: 'Bank' })] });
  site.owner = site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: PW.admin }).token;
  const users = site.post({ op: 'saveUser', token: site.owner, user: { name: 'Mary Sample', username: 'mary', role: 'manager', password: PW.mary } }).users;
  site.mary = users.find(u => u.username === 'mary').id;
  site.invite = `${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`;
  return site;
}
const typeCode = async (w, code = CODE) => { for (const d of code) await w.run(d1 => document.querySelector(`#lock [data-pin="${d1}"]`).click(), d); };
const chooseCode = async w => { await w.until("pin && pin.mode === 'new'"); await typeCode(w); await w.until("pin.mode === 'confirm'"); await typeCode(w); await w.until('!pin'); await w.run('closeAll()'); };
const fill = (w, form, values) => w.run((f, v) => { const el = document.querySelector(`form[data-form=${f}]`); Object.entries(v).forEach(([k, x]) => { el.elements[k].value = x; }); el.requestSubmit(); }, form, values);
async function phone(site, who = 'mary') { // a phone that joined with the invite link
  const w = await openWindow(site.invite, { agent: IPHONE });
  await fill(w, 'join', { username: who, password: PW[who] });
  await chooseCode(w);
  return w;
}
const unlockApp = async w => { await w.until("pin && pin.mode === 'check'"); await typeCode(w); await w.until('!pin'); };
const clean = w => assert.deepStrictEqual(w.errors.filter(e => !/play\(\)/.test(e)), [], 'no errors on the page');

const CHECKS = {
  /* Google now and then answers "ok" with nothing in it (28 Dec 2026): what was sent has to stay queued and go again */
  async half() {
    const site = await company(), ph = await phone(site), pay = "S.expenses.push({ id: 'E-TST-0001', cur: 'USD', amount: 25, paidTo: 'Sample Shop', reason: 'Sample paint', location: 'Sample Town', project: '', mode: 'Cash', at: '2026-11-04T09:00', by: 'Mary Sample', uid: session.user.id, createdAt: '2026-11-04T09:00:00', u: Date.now() }); S = { ...S, dirty: [...S.dirty, 'E-TST-0001'] }; save()";
    const onSheet = () => site.post({ token: site.owner, since: 0, push: [] }).pull.some(p => p.id === 'E-TST-0001');
    await ph.until("sync.state === 'ok'");
    site.reply = asked => asked.push && JSON.parse(site.gas.doGet().getContent());
    await ph.run(pay); await ph.run('syncNow()');
    assert.deepStrictEqual([await ph.run("S.dirty.includes('E-TST-0001')"), onSheet()], [true, false], 'the payment is not on the sheet, so it has to wait on the phone');
    ok('an answer with nothing in it: the payment stays queued on the phone, not called saved');
    site.reply = null; await ph.run('syncNow()'); await ph.until("!S.dirty.length && sync.state === 'ok'");
    assert.ok(onSheet()); ok('the next answer is whole: the payment is on the sheet, once');
    clean(ph); await ph.close(); site.close();
  },

  /* visiting and ID cards: only admins and the logins an admin allows; made, downloaded, and there on the other phone */
  async cards() {
    const site = await company(), admin = await phone(site, 'admin');
    let mary = await phone(site);
    const sees = w => w.run("tab = 'menu'; render(); [mayCards(), !!document.querySelector('[data-act=cards]'), cardsSheet() !== false]");
    assert.deepStrictEqual(await sees(mary), [false, false, false]);
    assert.deepStrictEqual(await sees(admin), [true, true, true]);
    await admin.run('closeAll()');
    ok('an admin finds the cards; an office manager does not, until she is allowed');

    await admin.run(async id => { usersCache = (await callServer(S.link, { op: 'users' })).users; userForm(id); const f = document.querySelector('form[data-form=user]'); f.elements.cards.checked = true; f.requestSubmit(); }, site.mary);
    await admin.until(`(usersCache.find(u => u.id === '${site.mary}') || {}).cards === true`);
    await mary.run('syncNow()'); await mary.until('mustSignIn()');
    await mary.close();
    mary = await phone(site);
    assert.deepStrictEqual(await sees(mary), [true, true, true]);
    ok('an admin ticks one box on her login: she signs in again and has the cards');

    // a card for somebody who is not an employee, with a photo; both files are caught instead of saved
    await mary.run(() => { window.got = []; download = async (blob, name) => { const b = new Uint8Array(await blob.arrayBuffer()); got.push({ name, type: blob.type, size: b.length, head: String.fromCharCode(...b.slice(0, 5)), text: new TextDecoder('latin1').decode(b) }); }; cardSheet(); });
    await mary.until("document.querySelectorAll('#cardSee svg').length === 2");
    const press = out => mary.run(o => document.querySelector(`[data-act=cardOut][data-out=${o}]`).click(), out), err = () => mary.run("document.querySelector('#sheet form .err').textContent");
    await press('press'); await mary.until("/name/.test(document.querySelector('#sheet form .err').textContent)");
    await mary.run(() => { const f = document.querySelector('#sheet form'); f.elements.name.value = 'Achol Deng 李'; f.elements.job.value = 'Mason'; f.elements.blood.value = 'O+'; f.elements.name.dispatchEvent(new Event('input', { bubbles: true })); });
    await mary.until("/left out: 李/.test(document.querySelector('#cardSee').innerText)");
    await press('press'); await mary.until("/photo/.test(document.querySelector('#sheet form .err').textContent)");
    assert.strictEqual(await mary.run('S.cards.length + got.length'), 0);
    ok('no name or no photo: nothing is made, and it says why; letters that cannot be printed are named');

    await mary.run(async () => {
      const f = document.querySelector('#sheet form'), c = document.createElement('canvas'); c.width = 1200; c.height = 1600; const g = c.getContext('2d'); g.fillStyle = '#8ab'; g.fillRect(0, 0, 1200, 1600); g.fillStyle = '#742'; g.beginPath(); g.arc(600, 700, 300, 0, 7); g.fill();
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)), t = new DataTransfer(); t.items.add(new File([blob], 'face.jpg', { type: 'image/jpeg' }));
      f.elements.name.value = 'Achol Deng'; f.elements.cardPhoto.files = t.files; f.elements.cardPhoto.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await mary.until("!!cardPic && !!document.querySelector('#cardSee image')");
    await press('press'); await mary.until('got.length === 1', 20000); await mary.until("!document.querySelector('.card-out .btn').disabled");
    await press('share'); await mary.until('got.length === 2', 20000);
    const files = await mary.run('got.map(({ text, ...x }) => ({ ...x, pages: (text.match(/TrimBox/g) || []).length, cmyk: /DeviceCMYK/.test(text), rgb: /DeviceRGB/.test(text) }))');
    assert.deepStrictEqual([files[0].name, files[0].head, files[0].pages, files[0].cmyk, files[0].rgb], ['Achol-Deng-ID-card-print-CMYK.pdf', '%PDF-', 2, true, false]);
    assert.ok(files[1].name === 'Achol-Deng-ID-card.jpg' && files[1].type === 'image/jpeg' && files[1].size < 4e5, JSON.stringify(files[1].size));
    const kept = await mary.run('S.cards.map(c => [c.name, c.job, c.no, c.blood, !!c.made.id, !!c.made.visit])');
    assert.deepStrictEqual(kept, [['Achol Deng', 'Mason', 'BE-0001', 'O+', true, false]]);
    ok(`one ID card: a two-page CMYK PDF for the printer, a ${Math.round(files[1].size / 1024)} KB picture to share, and it is remembered`);

    await mary.run('syncNow()'); await mary.until("!outbox.length && !S.dirty.length && S.files.some(f => /^Z-/.test(f.for))", 20000);
    await admin.run('syncNow()'); await admin.until('S.cards.length === 1 && S.files.length === 1', 20000);
    await admin.run('cardSheet(S.cards[0].id)'); await admin.until("!!document.querySelector('#cardSee image')");
    assert.deepStrictEqual(await admin.run("[document.querySelector('#sheet form').elements.no.value, nextCardNo()]"), ['BE-0001', 'BE-0002']);
    await admin.run("document.querySelector('[data-act=cardView][data-k=visit]').click()"); await admin.until("document.querySelector('.card-pair.visit svg')");
    await admin.run(() => { const f = document.querySelector('#sheet form'); f.elements.phone.value = '+211 900 000 000'; f.requestSubmit(); }); await admin.until("S.cards[0].phone === '+211 900 000 000'");
    await admin.run('syncNow()'); await admin.until('!S.dirty.length'); await mary.run('closeAll(); syncNow()'); await mary.until("S.cards[0].phone === '+211 900 000 000'");
    ok('the admin opens the same card with its photo, adds a phone number, and it reaches the office manager');

    assert.ok(await mary.run("caches.match('cards.js', { ignoreSearch: true }).then(r => !!r)"));
    ok('the card designs are kept for use without internet');
    await admin.run(async id => { userForm(id); const f = document.querySelector('form[data-form=user]'); f.elements.cards.checked = false; f.requestSubmit(); }, site.mary);
    await admin.until(`(usersCache.find(u => u.id === '${site.mary}') || {}).cards === false`);
    await mary.run('syncNow()'); await mary.until('mustSignIn()'); await fill(mary, 'signin', { username: 'mary', password: PW.mary }); await mary.until('signedIn()'); await mary.until("sync.state === 'ok'");
    assert.deepStrictEqual(await mary.run('[mayCards(), S.cards.length, S.files.length]'), [false, 0, 0]);
    ok('the box unticked: the cards and their photos are gone from her phone');
    clean(admin); clean(mary);
    await admin.close(); await mary.close(); site.close();
  },

  /* a phone lets a computer in */
  async qr() {
    const site = await company(), ph = await phone(site), pc = await openWindow(site.invite, { width: 1280 });
    await pc.until("!!document.querySelector('#qrBox svg path')");
    assert.strictEqual(await ph.run("!!document.querySelector('#qrBox')"), false);
    ok('a computer opened with the invite link shows a QR code beside the password; a phone does not');
    // what the camera would read: the picture on the computer, through the app's own reader
    const png = await pc.run(async () => {
      const s = document.querySelector('#qrBox svg').cloneNode(true); s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); s.setAttribute('width', 600); s.setAttribute('height', 600);
      const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(s)); await i.decode();
      const c = document.createElement('canvas'); c.width = c.height = 760; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 760, 760); g.drawImage(i, 80, 80); return c.toDataURL();
    });
    const read = await ph.run(async src => { delete window.BarcodeDetector; const i = new Image(); i.src = src; await i.decode(); return (await readerFor())(toCanvas(i, 760, 760)); }, png);
    assert.match(read, /^http:\/\/127\.0\.0\.1:\d+\/#link=[\w-]{43}$/);
    assert.ok(!/exec|join/.test(read));
    ok('the code holds the app address and a fingerprint, never the address of the company sheet');
    const code = read.split('#link=')[1];
    // locked: a scanned code does nothing
    assert.deepStrictEqual(await ph.run(async c => { lockApp(); const n = document.querySelectorAll('.askbox').length; await linkComputer(c); return [n, document.querySelectorAll('.askbox').length, !!pin]; }, code), [0, 0, true]);
    await typeCode(ph); await ph.until('!pin');
    ok('a code that is scanned while the app is locked does nothing');
    ph.run(c => { linkComputer(c); }, code);
    const question = await ph.until("document.querySelector('.askbox')?.innerText");
    assert.match(question, /Chrome on Mac will be signed in as Mary Sample/); assert.match(question, /Only if you just opened Brookfield on a computer in front of you\. Never scan a code someone sent you\./);
    ok('the phone says which browser is asking, and warns');
    assert.match(await pc.until("document.querySelector('.qr-over')?.innerText"), /say yes on your phone/);
    await ph.run("document.querySelector('.askbox [value=ok]').click()");
    await ph.until("pin && pin.mode === 'check' && !pin.mandatory"); assert.strictEqual(await pc.run('signedIn()'), false);
    await typeCode(ph);
    await pc.until("signedIn() && pin && pin.mode === 'new'");
    ok('after the code on the phone the computer is signed in, and chooses a code of its own');
    await chooseCode(pc);
    assert.deepStrictEqual(await pc.run('[session.user.name, session.check, S.company, S.expenses.length, S.credits.length]'), ['Mary Sample', null, 'Sample Company', 0, 0]);
    await ph.until("document.querySelectorAll('#devList .dev-w').length === 2");
    assert.match(await ph.run("document.querySelector('#devList').innerText"), /Safari on iPhone\s+This phone[\s\S]*Chrome on Mac\s+Last used today/);
    ok('the phone lists itself and the computer, with names people can read');
    // the computer never saw the password: checked online the first time, then by itself
    const pass = async (w, pw) => { await w.run(p => { document.querySelector('#lkPw').value = p; document.querySelector('#lkPwForm').requestSubmit(); }, pw); };
    await pc.run('void lockApp()'); await pc.run("pinKey('pass')");
    site.reply = () => 'drop'; await pass(pc, PW.mary); assert.match(await pc.until("pin.err"), /No internet/);
    site.reply = null; await pass(pc, 'wrong-pass'); assert.match(await pc.until("pin.err && !pin.busy && /wrong/i.test(pin.err) && pin.err"), /wrong/);
    await pass(pc, PW.mary); await pc.until('!pin'); assert.ok(await pc.run('!!session.check'));
    site.reply = () => 'drop'; await pc.run('void lockApp()'); await pc.run("pinKey('pass')"); await pass(pc, PW.mary); await pc.until('!pin'); site.reply = null;
    ok('"Use my password" on that computer: checked online once, plain words offline, then works offline');
    // changing the password there
    await pc.run('passwordSheet()'); await fill(pc, 'password', { old: PW.mary, pw: 'mary-pass2', pw2: 'mary-pass2' });
    await pc.until("!document.querySelector('#sheet').open"); assert.ok(site.post({ op: 'login', username: 'mary', password: 'mary-pass2' }).ok);
    await ph.run('syncNow()'); await ph.until('!signedIn()');
    ok('changing the password works on a computer signed in by QR, and signs the other devices out');
    // sign out from the phone
    await fill(ph, 'signin', { password: 'mary-pass2' }); await chooseCode(ph);
    await ph.run('void devicesSheet()'); await ph.until("!!document.querySelector('[data-act=endDevice]')");
    await ph.run("document.querySelector('[data-act=endDevice][data-name=\"Chrome on Mac\"]').click()"); await ph.until("!!document.querySelector('.askbox')"); await ph.run("document.querySelector('.askbox [value=ok]').click()");
    await ph.until("!document.querySelector('#devList').innerText.includes('Chrome on Mac')"); await pc.run('void lockApp()'); await pc.run('syncNow()'); await pc.until('!signedIn()');
    assert.deepStrictEqual(await pc.run("[document.querySelector('#lock').open, !!document.querySelector('form[data-form=signin]'), document.querySelector('h1').innerText]"), [false, true, 'Welcome back, Mary']);
    ok('signed out from the phone: the computer goes back to the sign-in page, even when it was locked');
    await pc.until("!!document.querySelector('#qrBox svg path')");
    ok('and shows a new code by itself: it knows the company sheet now');
    clean(ph); clean(pc); await ph.close(); await pc.close(); site.close();
  },
  /* the code on the computer: no internet, a busy sheet, an old script, a page left open, a computer that is new */
  async code() {
    const site = await company(), pc = await openWindow(site.url, { width: 1280 });
    assert.match(await pc.until("document.querySelector('.qr-msg')?.innerText"), /First time on this computer/);
    ok('a computer that does not know the company says what to do, in one step');
    await pc.run(v => { const i = document.querySelector('[name=invite]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, site.invite);
    await pc.until("!!document.querySelector('#qrBox svg path')");
    ok('pasting the invite link brings the code');
    assert.ok(site.asked.filter(q => q.op === 'linkWait').every(q => !q.key && !q.token)); assert.ok(site.asked.some(q => q.op === 'linkWait'));
    site.reply = () => 'drop'; assert.match(await pc.until("document.querySelector('.qr-over')?.innerText"), /No internet/);
    site.reply = () => '<html>Service unavailable</html>'; await pc.until("/does not answer/.test(document.querySelector('.qr-over')?.innerText)");
    site.reply = () => ({ ok: false, error: 'The Google Sheet is busy. It will retry by itself.' }); await pause(3000);
    assert.ok(await pc.run("!!document.querySelector('#qrBox svg')"));
    site.reply = null; await pc.until("!document.querySelector('.qr-over')");
    ok('no internet, an error page and a busy sheet: it says so and goes on by itself');
    const first = await pc.run("document.querySelector('#qrBox path').getAttribute('d')");
    await pc.run("(() => { const real = Date.now, t = real() + 130e3; Date.now = () => real() + 130e3; })()");
    await pc.until(`document.querySelector('#qrBox path') && document.querySelector('#qrBox path').getAttribute('d') !== ${JSON.stringify(first)}`);
    ok('the code changes by itself every two minutes');
    const n = site.asked.length; await pc.run("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })"); await pause(600); const n1 = site.asked.length; await pause(4000);
    assert.strictEqual(site.asked.length, n1, `stops while hidden (${n1 - n} on the way)`);
    ok('nothing is asked while the page is hidden');
    await pc.run('delete document.hidden');
    const old = loadGas(require('child_process').execFileSync('git', ['show', '2274c46:apps-script/Code.gs'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 1e8 })); old.setup();
    site.reply = q => JSON.parse(old.doPost({ postData: { contents: JSON.stringify(q) } }).getContent());
    assert.match(await pc.until("/version/.test(document.querySelector('.qr-msg')?.innerText) && document.querySelector('.qr-msg').innerText"), /starts once an admin has updated the Google Sheet script/);
    ok('with the old sheet script (version 27) it says so instead of an error');
    clean(pc); await pc.close(); site.close();
  },
  /* the phone's camera, a photo, and the phone's own camera app; what the lock does to them */
  async scan() {
    const site = await company(), pc = await openWindow(site.invite, { width: 1280 }), ph = await phone(site);
    await pc.until("!!document.querySelector('#qrBox svg path')");
    const [path, size] = await pc.run("[document.querySelector('#qrBox path').getAttribute('d'), document.querySelector('#qrBox svg').viewBox.baseVal.width]");
    // a camera that sees the computer's screen
    await ph.run((d, n) => {
      window.screenSeen = document.createElement('canvas'); screenSeen.width = 640; screenSeen.height = 480;
      window.look = () => { const g = screenSeen.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#ddd'; g.fillRect(0, 0, 640, 480); if (!window.away) { g.fillStyle = '#fff'; g.fillRect(150, 70, 340, 340); g.translate(170, 90); g.scale(300 / n, 300 / n); g.fillStyle = '#14172c'; g.fill(new Path2D(d)); } };
      setInterval(look, 50); window.streams = [];
      navigator.mediaDevices.getUserMedia = async () => { const s = screenSeen.captureStream(20); streams.push(s); return s; };
      window.away = true;
    }, path, size);
    const cameraOn = () => ph.run("streams.at(-1).getTracks().some(t => t.readyState === 'live')");
    const click = sel => ph.run(s => document.querySelector(s).click(), sel);
    await ph.run('accountSheet()'); await click('#sheet [data-act=devices]'); await ph.until("!!document.querySelector('[data-act=linkScan]') && !!document.querySelector('#devList .dev-w')");
    ok('Linked devices opens from the account sheet');
    await click('[data-act=linkScan]'); await ph.until('!!cam'); assert.ok(await cameraOn());
    await pause(1300); assert.strictEqual(await ph.run('pickerAt'), 0);
    ok('the camera question is over: leaving the app now locks it as always');
    await ph.run('void lockApp()'); assert.strictEqual(await cameraOn(), false); await ph.run('away = false'); await pause(700);
    assert.deepStrictEqual(await ph.run("[!!cam, document.querySelectorAll('.askbox').length]"), [false, 0]);
    ok('the lock turns the camera off, and nothing is scanned under it');
    await typeCode(ph); await ph.until('!pin'); await click('#scanOn');
    assert.match(await ph.until("document.querySelector('.askbox')?.innerText"), /Chrome on Mac will be signed in as Mary Sample/); assert.strictEqual(await cameraOn(), false);
    ok('pointed at the computer: the question comes, the camera is off');
    await click('.askbox [data-no]'); await ph.until("!!document.querySelector('#devList')"); assert.strictEqual(await pc.run('signedIn()'), false);
    ok('"Cancel" signs nobody in');
    // a photo of the code
    await ph.run("away = true"); await click('[data-act=linkScan]'); await ph.until('!!cam'); await ph.run('away = false; look(); scanStop()');
    await ph.run(async () => { const b = await new Promise(r => screenSeen.toBlob(r, 'image/png')), dt = new DataTransfer(), i = document.querySelector('[data-qrphoto]'); dt.items.add(new File([b], 'code.png', { type: 'image/png' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); });
    assert.match(await ph.until("document.querySelector('.askbox')?.innerText"), /Chrome on Mac/); await click('.askbox [data-no]');
    ok('a photo of the code works too');
    // the phone's own camera opened the app
    const code = (site.asked.filter(q => q.op === 'linkAsk').at(-1) || {}).code;
    await ph.go(`${site.url}?x=1#link=${code}`); assert.deepStrictEqual(await ph.run("[!!pin, document.querySelectorAll('.askbox').length, location.hash]"), [true, 0, '']);
    const asks = site.asked.filter(q => q.op === 'linkAsk').length;
    await typeCode(ph); assert.match(await ph.until("document.querySelector('#sheet .note')?.innerText"), /If someone sent you a code or a link, do not use it/); assert.deepStrictEqual([await ph.run("document.querySelectorAll('.askbox').length"), site.asked.filter(q => q.op === 'linkAsk').length], [0, asks]);
    ok('a code that came as a link asks nothing: it shows where to scan');
    const stranger = await openWindow(`${site.url}#link=${code}`, { agent: IPHONE }); assert.match(await stranger.run("document.querySelector('.gate').innerText"), /That code signs in a computer/);
    ok('and where nobody is signed in, it says where to scan it');
    // sending the link: the share sheet takes over only then
    await ph.run("navigator.share = async d => { window.shared = [d.text, pickerAt > 0]; }"); await ph.run('devicesSheet()'); await click('[data-act=sendLink]'); await pause(1300);
    const [text, over] = await ph.run('shared'); assert.ok(over && text.includes('#join=') && !text.includes('"k"')); assert.strictEqual(await ph.run('pickerAt'), 0);
    ok('"Send the link to my computer" shares the invite link, which signs nobody in by itself');
    clean(ph); clean(pc); clean(stranger); for (const w of [ph, pc, stranger]) await w.close(); site.close();
  },
  /* installing on a desktop, and the icon's own menu */
  async install() {
    const site = await company(), pc = await openWindow(site.invite, { width: 1280 });
    await fill(pc, 'join', { username: 'admin', password: PW.admin }); await chooseCode(pc);
    const slot = "document.querySelector('#installSlot').innerText";
    assert.strictEqual(await pc.run(slot), ''); await pc.run("accountSheet()"); await pc.run("document.querySelector('#sheet [data-act=installApp]').click()");
    assert.match(await pc.until("/Install Brookfield/.test(document.querySelector('#sheet').innerText) && document.querySelector('#sheet').innerText"), /Install page as app[\s\S]*On another phone or computer/);
    ok('no offer from the browser: the steps for this browser, reached from the account sheet');
    const offer = () => pc.run(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); dispatchEvent(e); closeAll(); });
    await offer(); assert.match(await pc.run(slot), /Install Brookfield on this computer/); await pc.run("document.querySelector('[data-act=dropInstall]').click()"); assert.strictEqual(await pc.run(slot), '');
    await pc.go(site.url); await unlockApp(pc); await offer(); assert.strictEqual(await pc.run(slot), '');
    ok('Chrome offers it: said once, put away with ×, and it does not come back');
    await pc.run("tab = 'sheet'; render(); document.querySelector('#main [data-act=installApp]').click()"); assert.strictEqual(await pc.until('window.prompted'), true);
    ok("Settings opens the browser's own install box");
    const menu = JSON.parse(await pc.run("fetch('manifest.webmanifest').then(r => r.text())")).shortcuts;
    for (const [i, title] of ['Pay', 'Daily wages', 'Notifications'].entries()) { await pc.go(new URL(menu[i].url, site.url).href); assert.strictEqual(await pc.run("document.querySelector('#sheet').open"), false); await unlockApp(pc); await pc.until(`document.querySelector('#sheet').open && document.querySelector('#sheet h2').innerText.includes('${title}')`); }
    ok("the icon's menu opens Add expense, Daily wages and Notifications, each after the code");
    clean(pc); await pc.close(); site.close();
  },
  /* search */
  async find() {
    const site = await company();
    site.post({ op: 'saveUser', token: site.owner, user: { id: site.mary, role: 'manager', sees: { all: true, p: [], l: [], u: [] } } });
    const mary = await phone(site), boss = await openWindow(site.invite, { width: 1280 });
    await fill(boss, 'join', { username: 'admin', password: PW.admin }); await chooseCode(boss);
    const key = (w, k, mods = 0) => w.call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, modifiers: mods, windowsVirtualKeyCode: { ArrowDown: 40, ArrowUp: 38, Enter: 13, k: 75 }[k] }).then(() => w.call('Input.dispatchKeyEvent', { type: 'keyUp', key: k }));
    const type = async (w, t) => { await w.run("document.querySelector('#findQ').value = ''"); await w.call('Input.insertText', { text: t }); await pause(80); };
    const found = w => w.run("document.querySelector('#findRes').innerText");
    await key(boss, 'k', 4); await boss.until("document.activeElement.id === 'findQ'");
    await type(boss, 'installment'); assert.match(await found(boss), /Money received\s+Sample installment[\s\S]*4,321/); await type(boss, '4321'); assert.match(await found(boss), /4,321/);
    ok('⌘K: an admin finds money received, by its note and its amount');
    await mary.run('findSheet()'); await mary.until("!!document.querySelector('#findQ')");
    await type(mary, 'nails'); assert.match(await found(mary), /Sample Shop/);
    for (const q of ['installment', '4321', '4,321', 'money received', 'move money', 'ssp', 'approvals', 'logins']) { await type(mary, q); assert.match(await found(mary), /^Nothing found/, q); }
    await type(mary, ''); assert.ok(!/received|balance|SSP/i.test(await found(mary)));
    ok('an office manager finds payments, never money received, balances or admin pages, nor that they exist');
    await type(boss, 'sample shop'); await key(boss, 'ArrowDown'); assert.ok(await boss.run("document.activeElement.classList.contains('hit')")); await key(boss, 'ArrowUp'); assert.strictEqual(await boss.run('document.activeElement.id'), 'findQ');
    await key(boss, 'Enter'); await boss.until("/Pay/.test(document.querySelector('#sheet h2')?.innerText)");
    ok('arrow keys go through the results, Enter opens the first');
    await boss.run('expenseForm()'); await boss.run("document.querySelector('[name=paidTo]').focus()"); await boss.call('Input.insertText', { text: 'Half typed' });
    await key(boss, 'k', 4); assert.match(await boss.until("document.querySelector('.askbox')?.innerText"), /Leave without saving/); await boss.run("document.querySelector('.askbox [data-no]').click()"); await pause(150);
    assert.strictEqual(await boss.run("document.querySelector('[name=paidTo]')?.value"), 'Half typed');
    await key(boss, 'k', 4); await boss.until("!!document.querySelector('.askbox')"); await boss.run("document.querySelector('.askbox [value=ok]').click()"); await boss.until("!!document.querySelector('#findQ')");
    ok('over a half-filled form it asks first, and "Keep writing" keeps the form');
    // every page it offers opens something, for both roles
    for (const w of [boss, mary]) {
      const pages = await w.run('PAGES().map(p => p[0])');
      for (const [i, name] of pages.entries()) {
        if (/^(Install|Check for)/.test(name)) continue;
        await w.run('closeAll()'); await w.run('document.querySelectorAll(".askbox").forEach(d => d.close())'); await w.run('unlockedUntil = Date.now() + 6e4; findSheet()');
        await w.run(n => { document.querySelector('#findRes').innerHTML = PAGES().slice(n, n + 1).map(([t, act, ic, , data]) => findRow({ t, ic, act: 'goPage', data: { ...data, page: act } })).join(''); document.querySelector('.hit').click(); }, i);
        await pause(60);
        assert.ok(await w.run("!document.querySelector('#findQ') || !document.querySelector('#sheet').open"), name);
      }
    }
    ok('every screen it offers opens');
    clean(mary); clean(boss); await mary.close(); await boss.close(); site.close();
  },
  /* an update never signs anyone out, and does not ask for the code twice */
  async update() {
    const site = await company(), w = await phone(site);
    await w.until('!!navigator.serviceWorker.controller');
    const token = await w.run('session.token'), here = v => w.until(`APP_VERSION === '${v}' && ${w.ready}`);
    const now = () => w.run(t => [signedIn() && session.token === t, !!pin], token);
    site.next = 'aaaaaaaaaa';
    w.run('updateApp()').catch(() => {}); await here('aaaaaaaaaa'); await pause(700);
    assert.deepStrictEqual(await now(), [true, false]); assert.strictEqual(await w.run('sessionStorage.length'), 0);
    ok('"Update now": still signed in, and the code is not asked again');
    await w.go(site.url); await pause(300); assert.deepStrictEqual(await now(), [true, true]);
    ok('the next time the app is opened, it asks as always');
    await w.until('!!navigator.serviceWorker.controller'); await typeCode(w, '12');
    site.next = 'bbbbbbbbbb'; await w.run('navigator.serviceWorker.getRegistration().then(r => r.update())'); await pause(1500);
    assert.deepStrictEqual(await w.run('[APP_VERSION, pin.typed]'), ['aaaaaaaaaa', '12']);
    await typeCode(w, '34'); await here('bbbbbbbbbb'); await pause(700);
    assert.deepStrictEqual(await now(), [true, false]);
    ok('an update that arrives while the code is typed waits for it, and the code is asked once');
    // the mark cannot be used to get past the lock
    await w.run("void lockApp()"); await w.run('markUpdate()'); assert.strictEqual(await w.run('sessionStorage.length'), 0);
    ok('a locked app makes no mark');
    await typeCode(w); await w.until('!pin'); await w.run("sessionStorage.setItem(FRESH_KEY, Date.now() - 61e3)"); await w.go(site.url); await pause(300);
    assert.deepStrictEqual([await now(), await w.run('sessionStorage.length')], [[true, true], 0]);
    ok('a mark older than a minute is worth nothing');
    await typeCode(w); await w.until('!pin');
    for (const [what, r] of [['no connection', () => 'drop'], ['an error page', () => '<html>502</html>'], ['a busy sheet', () => ({ ok: false, error: 'busy' })], ['a wrong answer', () => ({ ok: false, error: 'x', code: 'OTHER' })]]) {
      site.reply = r; await w.run('syncNow()'); assert.deepStrictEqual(await now(), [true, false], what);
    }
    site.reply = null; await w.run('syncNow()'); assert.strictEqual(await w.run('sync.state'), 'ok');
    ok('no connection, an error page, a busy sheet: never signed out');
    clean(w); await w.close(); site.close();
  },
  /* opening without internet (31 Dec 2026: an Android phone could not): the kept copy is there, and nothing may lose it */
  async offline() {
    const site = await company(), ANDROID = 'Mozilla/5.0 (Linux; Android 14; Sample) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    const join = async (who = 'mary') => { const w = await openWindow(site.invite, { agent: ANDROID }); await fill(w, 'join', { username: who, password: PW[who] }); await chooseCode(w); return w; };
    const files = w => w.run("caches.keys().then(async l => (await Promise.all(l.filter(k => k.startsWith('accounts-')).map(async k => (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname)))).flat().sort())");
    const opens = async (w, at = '?apk=2') => { site.cut = () => true; await w.call('Page.navigate', { url: site.url + at }); await w.until("typeof lockApp === 'function' && pin && pin.mode === 'check'"); };
    const kept = async w => { await w.run('accountSheet()'); return w.until("!/Checking/.test(document.querySelector('#keptSub').textContent) && document.querySelector('#keptSub').textContent"); };
    let w = await join('admin'); await w.until("!!navigator.serviceWorker.controller && sync.state === 'ok'"); const had = await w.run('[S.company, S.expenses.length]'); assert.strictEqual(had[1], 1); assert.strictEqual((await files(w)).length, 11); assert.match(await kept(w), /^Ready: the app opens on this phone without internet/); await w.run('closeAll()');
    for (const at of ['?apk=2', '', '?do=expense']) await opens(w, at);
    await typeCode(w); await w.until('!pin'); await w.until("sync.state === 'offline'"); assert.deepStrictEqual(await w.run('[S.company, S.expenses.length]'), had);
    ok('no internet at all: the app opens from the Android app, the icon and its menu, with the code and the records');
    site.cut = null; await w.go(site.url); await unlockApp(w); site.next = 'aaaaaaaaaa'; site.cut = p => p !== '/version.json'; // it goes while the new version comes in
    w.run('updateApp()').catch(() => {}); assert.match(await w.until("document.querySelector('.askbox')?.innerText"), /has not arrived yet[\s\S]*stays as it is/); await w.run("document.querySelector('.askbox button').click()");
    await opens(w); ok('the internet goes during "Update now": it says so, and the app that was there still opens');
    site.cut = null; await w.go(site.url); await unlockApp(w); await w.until("APP_VERSION === 'aaaaaaaaaa'"); await opens(w); await w.close(); ok('with internet again the new version comes by itself, and opens without internet');
    site.next = ''; site.cut = p => /cards|logo/.test(p); w = await join(); await w.until('!!navigator.serviceWorker.controller', 20000); assert.strictEqual((await files(w)).length, 7);
    await opens(w); site.cut = null; await typeCode(w); await w.until('!pin'); await w.run("dispatchEvent(new Event('online'))"); await w.until("caches.match('cards.js', { ignoreSearch: true }).then(r => !!r)"); assert.strictEqual((await files(w)).length, 11);
    await w.close(); ok('files that do not get through no longer cost the whole copy: the app opens, and they come later');
    site.cut = p => p === '/sw.js'; w = await join(); assert.match(await kept(w), /^Not ready yet/); site.cut = null; await w.run("dispatchEvent(new Event('online'))"); await w.until('!!navigator.serviceWorker.controller'); assert.match(await kept(w), /^Ready/);
    await opens(w); clean(w); await w.close(); site.close(); ok('nothing got through at first: My account says it is not ready, it is asked for again when the internet is back, and then opens');
  },
  /* passwords */
  async password() {
    const site = await company(), w = await openWindow(site.invite, { width: 1280 });
    await w.run('window.kept = []; window.PasswordCredential = class { constructor(o) { Object.assign(this, o); } }; navigator.credentials.store = async c => { kept.push([c.id, c.name, c.password.length]); }; navigator.credentials.preventSilentAccess = async () => { kept.push("quiet"); };');
    await fill(w, 'join', { username: 'mary', password: 'wrong-pass' });
    assert.match(await w.until("/wrong/i.test(document.querySelector('.err').innerText) && document.querySelector('.err').innerText"), /wrong/i);
    assert.deepStrictEqual([await w.run('kept'), await w.run('localStorage.length')], [[], 0]);
    ok('a wrong password: said in place, nothing kept');
    await fill(w, 'join', { password: PW.mary }); await chooseCode(w);
    assert.deepStrictEqual(await w.run('kept'), [['mary', 'Mary Sample', PW.mary.length]]);
    ok('after signing in, the browser is asked to keep the password for that username');
    await w.run('syncNow()'); await w.run('void signOut()'); await w.until("!!document.querySelector('.askbox')"); await w.run("document.querySelector('.askbox [value=ok]').click()"); await w.until('!signedIn()');
    const page = await w.run(() => { const f = document.querySelector('form[data-form=signin]'), u = f.elements.username, p = f.elements.password; return { h1: document.querySelector('h1').innerText, user: u.value, ua: u.autocomplete, pa: p.autocomplete, focus: document.activeElement === p, stored: JSON.stringify(localStorage) }; });
    assert.deepStrictEqual([page.h1, page.user, page.ua, page.pa, page.focus], ['Welcome back, Mary', 'mary', 'username', 'current-password', true]);
    assert.ok(!page.stored.includes(PW.mary)); assert.strictEqual((await w.run('kept')).at(-1), 'quiet');
    ok('signed out: greeted by name, only the password to type, which is stored nowhere by the app');
    await w.run("document.querySelector('[data-act=showPw]').click()"); assert.strictEqual(await w.run("document.querySelector('[name=password]').type"), 'text');
    await w.run("document.querySelector('[data-act=asWho]').click()"); assert.strictEqual(await w.run("document.querySelector('[name=username]').value"), '');
    await fill(w, 'signin', { username: 'admin', password: PW.admin }); await chooseCode(w); assert.strictEqual(await w.run('myName()'), 'Sample Admin');
    ok('"Not you?" lets somebody else sign in');
    await w.run('passwordSheet()');
    assert.deepStrictEqual(await w.run("(() => { const f = document.querySelector('form[data-form=password]'); return [f.elements.username.value, f.elements.username.autocomplete, f.elements.old.autocomplete, f.elements.pw.autocomplete, f.elements.pw2.autocomplete]; })()"), ['admin', 'username', 'current-password', 'new-password', 'new-password']);
    ok('changing a password names the account it belongs to');
    clean(w); await w.close(); site.close();
  },
  /* nothing opens the lock but the code */
  async lock() {
    const site = await company(), w = await phone(site, 'admin');
    await w.go(`${site.url}?bell=1`); await w.until('!!pin'); await pause(800);
    const top = () => w.run("!!document.elementFromPoint(195, 700).closest('#lock')");
    assert.ok(await top()); await w.run("void say('Sample question')"); await pause(100).then(() => 0); assert.ok(await top());
    ok('a tapped notification and a question open under the lock, not over it');
    assert.deepStrictEqual(await w.run("(async () => { const r = await pinPrompt({ why: 'other' }); pinKey('cancel'); return [r, pin.mandatory, document.querySelector('#lock').open, await unlock('x')]; })()"), [false, true, true, false]);
    ok('no other prompt takes the place of the lock');
    clean(w); await w.close(); site.close();
  },
  /* Touch ID on a computer, with a pretend fingerprint reader */
  async touch() {
    const site = await company(), here = site.url.replace('127.0.0.1', 'localhost'); // a key is made for a name, not for a number
    const w = await openWindow(`${here}#join=${Buffer.from(JSON.stringify({ u: `${here}exec` })).toString('base64url')}`, { width: 1280 });
    await w.call('WebAuthn.enable');
    const reader = async () => (await w.call('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, hasResidentKey: true, isUserVerified: true, automaticPresenceSimulation: true } })).result.authenticatorId;
    const sheet = () => w.run("document.querySelector('#sheet').open ? document.querySelector('#sheetIn').innerText : ''"), lock = () => w.run('void lockApp()');
    // Chrome makes a key only in the window in front, and the other checks' windows take that place: then say OK and press again
    const turnOn = async () => {
      const was = await w.run('session.quick.cred');
      for (let i = 0; i < 20; i++) {
        await w.call('Page.bringToFront'); await pause(150);
        await w.run("document.querySelector('#sheet [data-act=bioOn]').click()");
        if (await w.until(`document.querySelector('.askbox') ? 'no' : session.quick.cred !== ${JSON.stringify(was)} ? 'yes' : ''`) === 'yes') return;
        await w.run("document.querySelector('.askbox [value=ok], .askbox button').click()"); await w.until("!document.querySelector('.askbox')");
      }
    };
    const old = await reader();
    await fill(w, 'join', { username: 'admin', password: PW.admin });
    await w.until("pin && pin.mode === 'new'"); await typeCode(w); await w.until("pin.mode === 'confirm'"); await typeCode(w); await w.until('!pin');
    await w.until("document.querySelector('#sheet').open"); assert.match(await sheet(), /Use Touch ID[\s\S]*with your finger/); assert.ok(!/Face ID/.test(await sheet()));
    await w.run('closeAll()'); await lock(); await unlockApp(w); await pause(400); assert.strictEqual(await sheet(), '');
    ok('a Mac offers Touch ID after the code is chosen, and does not ask again after "Not now"');
    await w.run('void saveSession({ ...session, quick: { ...session.quick, asked: Date.now() - 31 * 864e5 } })');
    await lock(); await unlockApp(w); await w.until("document.querySelector('#sheet').open");
    await turnOn(); await w.until("!!session.quick.cred && !document.querySelector('#sheet').open");
    await lock(); await w.until('!pin'); assert.strictEqual(await sheet(), '');
    ok('a month later it asks once more; turned on, the app opens with the finger alone');
    await w.call('WebAuthn.removeVirtualAuthenticator', { authenticatorId: old }); await reader(); // a new Mac: the sign-in came along, the key did not
    const was = await w.run('session.quick.cred');
    await lock(); await w.until('pin && pin.bioFailed'); await unlockApp(w); await w.until("document.querySelector('#sheet').open"); assert.match(await sheet(), /Set up Touch ID again\?/);
    await turnOn(); await w.until(`session.quick.cred !== '${was}' && !document.querySelector('#sheet').open`);
    await lock(); await w.until('!pin');
    ok('on a new Mac without the old key the code opens the app, Touch ID is set up again, and works');
    await w.run('accountSheet()'); await w.until("!!document.querySelector('#bioEnd .switch')"); assert.match(await sheet(), /Touch ID\s+Opens the app with your finger/);
    await w.run("document.querySelector('#bioEnd .switch').click()"); await w.until("document.querySelector('#bioSub')?.textContent === 'Off'");
    ok('My account shows it as Touch ID, and turns it off');
    // an iPad that can't make a key (Keychain off, or no face set up): the app says what to check, not only that it failed
    await w.call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); // a Mac with a touch screen is how an iPad names itself
    await w.call('Page.reload'); await w.until("typeof pin !== 'undefined' && !!pin"); await unlockApp(w); await w.until('!pin'); await w.run('closeAll()');
    await w.call('WebAuthn.disable'); await w.call('WebAuthn.enable');
    await w.call('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, hasResidentKey: true, isUserVerified: false, automaticPresenceSimulation: true } });
    await w.run('void (PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false)'); // what the owner's iPad answered
    await w.run('accountSheet()'); await w.until("!!document.querySelector('#bioEnd .switch')"); assert.match(await sheet(), /Face ID \/ Touch ID\s+Off\. The iPad may ask/);
    await w.run("document.querySelector('#bioEnd .switch').click()"); await w.until("!!document.querySelector('.askbox')");
    assert.match(await w.run("document.querySelector('.askbox').innerText"), /could not be turned on\. In the iPad’s Settings, check[\s\S]*Keychain[\s\S]*AutoFill[\s\S]*code still works/);
    ok('an iPad that says "not available" still has the switch; when it cannot be turned on, the app says what to check');
    clean(w); await w.close(); site.close();
  },
  /* the libraries from outside: the real files, held to their hashes */
  async libs() {
    const site = await company(), w = await openWindow(site.url, { width: 1280 });
    const load = (src, sha) => w.run((s, h) => loadScript(s, h).then(() => 'runs', () => 'refused'), src, sha);
    const [qr, scan] = await w.run('[LIB_QR, LIB_SCAN]');
    const text = require('fs').readFileSync(require('path').join(__dirname, '../src/push.js'), 'utf8'), sdk = text.match(/FIREBASE_SDK = '([^']+)'/)[1];
    const fire = [...text.matchAll(/FIREBASE_SDK\}([\w-]+\.js)`, '(sha256-[^']+)'/g)].map(m => [sdk + m[1], m[2]]);
    assert.strictEqual(fire.length, 2);
    for (const [src, sha] of [qr, scan, ...fire]) {
      assert.strictEqual(await load(src, sha.replace(/-.{4}/, '-AAAA')), 'refused', src); assert.strictEqual(await load(src, sha), 'runs', src);
      ok(`${src.split('/').pop()} runs with its hash and is refused with another`);
    }
    assert.deepStrictEqual(await w.run('[typeof qrcode, typeof jsQR, typeof firebase.messaging]'), ['function', 'function', 'function']);
    await w.close(); site.close();
  },
};
(async () => {
  const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CHECKS);
  setTimeout(() => { console.error('Took more than 55 seconds: stopped'); process.exit(1); }, 55e3 * want.length).unref();
  for (const name of want) { console.log(name); await CHECKS[name](); }
  console.log(`Signing in: ${said.length} checks passed`); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
