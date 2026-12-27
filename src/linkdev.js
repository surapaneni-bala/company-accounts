/* ---------- signing in a computer with the phone, like WhatsApp Web (owner, 23 Dec 2026), and where I am signed in ---------- */
// The computer makes a secret and shows a QR code with only its fingerprint. The phone that is signed in scans it, is told which
// browser is asking, and confirms with the code; the Google Sheet then gives the computer that holds the secret a sign-in of its
// own, once (Code.gs linkWait, linkAsk, linkOk). Nothing goes through anyone else's service. The computer has to know the
// company's sheet: it does once it has been used before, or when it is opened with the invite link (that address is never in
// the app's public code, nor in the QR code).
const LINK_SCRIPT = 29, QR_FOR_MS = 120e3, QR_SEEN_MS = 240e3, QR_ASK_MS = 2500, QR_CODES = 5; // a page left open stops asking after five codes
// checked against the files on 23 Dec 2026; the browser refuses anything else (integrity)
const LIB_QR = ['https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', 'sha256-GK45n4EYK8nekW6cd7GV3yDMWNby1VpisIWimfG/F4A='];
const LIB_SCAN = ['https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', 'sha256-vEDIoVGWI2sjFNsIVvcsoLSZgM1UE7jIUqc0n1/uCFk='];
const LINK_RE = /#link=([\w-]{43})(?![\w-])/;
const rest = ms => new Promise(r => setTimeout(r, ms));
const linkHash = (location.hash.match(LINK_RE) || [])[1] || ''; // the app itself was opened from a QR code (the phone's own camera)
function browserName() {
  const u = navigator.userAgent, on = /iPhone/.test(u) ? 'iPhone' : isIPad ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'computer';
  return `${isInstalled() ? 'Brookfield app' : /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser'} on ${on}`;
}
const oldScript = () => (S.link.v || 2) < LINK_SCRIPT;

/* the computer: the code beside the username and password */
const qrPanel = () => (isPhone() && !isIPad ? '' : `<aside class="qr-side"><h2>Sign in with your phone</h2><div id="qrBox" class="qr-box"></div>
  <ol class="qr-steps"><li>Open <b>Brookfield</b> on your phone</li><li>Tap your initials, then <b>Linked devices</b></li><li>Tap <b>Link a computer or iPad</b> and point the phone at this code</li></ol></aside>`);
const qrSay = (box, html) => { box.innerHTML = `<div class="qr-msg">${html}</div>`; };
const qrMore = (box, text) => qrSay(box, `<p>${text}</p><button type="button" class="btn small primary" data-act="qrAgain">Show a new code</button>`);
// over the code: it cannot be scanned right now, or a phone is looking at it
function qrOver(box, html) { $('.qr-over', box)?.remove(); if (html) box.insertAdjacentHTML('beforeend', `<div class="qr-msg qr-over">${html}</div>`); }
let qrTurn = 0; // only the newest code on the page is asked about
async function qrStart() {
  const box = $('#qrBox'), turn = ++qrTurn, gone = () => turn !== qrTurn || !box.isConnected;
  if (!box) return;
  const link = S && S.link ? S.link : parseInvite($('form[data-form=join]').elements.invite.value);
  if (!link) return qrSay(box, `${ico('link')}<p><b>First time on this ${thisDevice()}?</b> ${isIPad ? 'Paste your invite link in the box' : 'Open your invite link here'} once, and the code appears.</p><p class="muted qr-first">To send it from your phone: tap your initials, then <b>Linked devices</b>.</p>`);
  qrSay(box, '<span class="spin" role="status" aria-label="Getting the code"></span>');
  try { if (!window.qrcode) await loadScript(...LIB_QR); } catch { return gone() || qrMore(box, 'No internet. The code shows when it is back.'); }
  const dev = S ? S.dev : newDev(), device = `${dev} ${browserName()}`;
  for (let n = 0; n < QR_CODES && !gone(); n++) {
    const secret = bytesB64u(rndBytes(32)), code = bytesB64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
    let until = 0, seen = false; // the code is shown once the sheet knows about it, so a quick scan never comes too early
    while (!gone() && (!until || Date.now() < until)) {
      if (document.hidden) { await rest(500); continue; } // nobody is looking
      let res;
      try { res = await callServer(link, { op: 'linkWait', secret, device }); }
      catch (e) {
        if (gone()) return;
        if (e.code === 'LOGIN') return qrSay(box, `${ico('phone')}<p>Signing in with the phone starts once an admin has updated the Google Sheet script (version ${LINK_SCRIPT}).</p>`);
        if (e.code === 'LINK') return qrMore(box, esc(e.message));
        qrOver(box, `<p>${e.offline ? 'No internet.' : 'The company sheet does not answer.'} Trying again…</p>`); // a hiccup: the code goes on
        await rest(QR_ASK_MS); continue;
      }
      if (gone()) return;
      if (res.token) { qrSay(box, `${ico('tick')}<p><b>${esc(res.me.name)}</b><br>Signing in…</p>`); return cameIn(res, S ? {} : { link, dev }); }
      if (!until) { until = Date.now() + QR_FOR_MS; qrPaint(box, code); }
      if (res.seen && !seen) { seen = true; until = Date.now() + QR_SEEN_MS; }
      qrOver(box, seen ? `${ico('phone')}<p><b>Now say yes on your phone</b></p>` : '');
      await rest(QR_ASK_MS);
    }
  }
  if (!gone()) qrMore(box, 'The code has run out.');
}
function qrPaint(box, code) {
  const qr = qrcode(0, 'M');
  qr.addData(`${appUrl()}#link=${code}`); qr.make();
  const n = qr.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  box.innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="The code to scan with your phone" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}

/* the phone: scan, confirm, done */
const linkCodeIn = text => (String(text).match(LINK_RE) || [])[1] || '';
async function readerFor() {
  if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats().catch(() => [])).includes('qr_code')) { const d = new BarcodeDetector({ formats: ['qr_code'] }); return async c => ((await d.detect(c))[0] || {}).rawValue || ''; }
  if (!window.jsQR) await loadScript(...LIB_SCAN);
  return async c => { const i = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return (jsQR(i.data, i.width, i.height) || {}).data || ''; };
}
function toCanvas(src, w, h) { const k = Math.min(1, 900 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height); return c; }
let cam = null; // the camera while it runs; the lock turns it off (lockApp)
function scanStop() { if (cam) cam.getTracks().forEach(t => t.stop()); cam = null; }
async function scanSheet() {
  if (oldScript()) return say(`The Google Sheet needs its newest script first (version ${LINK_SCRIPT}).\n\nAn admin does this once: Settings, then Update the sheet script.`);
  openSheet(`${head('Link a computer or iPad', '', `Point this ${thisDevice()} at the code on the other screen`)}
    <div class="scan"><video playsinline muted></video><i></i></div><p class="err center" role="status"></p>
    <label class="btn ghost">${ico('camera')} Take a photo of the code<input type="file" accept="image/*" capture="environment" data-qrphoto hidden></label>
    <button class="btn ghost" data-act="linkScan" id="scanOn" hidden>${ico('camera')} Turn the camera on again</button>
    <p class="hint scan-hint">On the computer, open <b>${esc(new URL(appUrl()).host)}</b>. The code is beside the username and password.</p>`);
  const v = $('.scan video'), here1 = () => v.isConnected && $('#sheet').open, err = t => { if (here1()) $('#sheet .err').textContent = t; };
  scanStop();
  let read, mine;
  pickerAt = Date.now(); // the phone's own question about the camera is not "leaving the app"
  try { [mine, read] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), readerFor()]); }
  catch { return err(navigator.onLine ? `The camera is not allowed here. Take a photo of the code instead, or allow the camera for this app in the settings of your ${thisDevice()}.` : 'No internet.'); }
  finally { pickerDone(); }
  cam = mine;
  if (!here1() || locked()) return scanStop();
  v.srcObject = cam;
  v.play().catch(() => {}); // closed meanwhile
  while (here1() && cam === mine && !document.hidden) {
    await rest(180);
    if (!v.videoWidth || cam !== mine) continue;
    const text = await read(toCanvas(v, v.videoWidth, v.videoHeight)).catch(() => ''), code = linkCodeIn(text);
    if (cam !== mine) break; // locked while it was reading: nothing that was seen counts
    if (code) { scanStop(); navigator.vibrate?.(40); return linkComputer(code); }
    if (text) err('That is another QR code. Scan the one on the Brookfield sign-in page.');
  }
  if (cam === mine) scanStop();
  if (here1()) $('#scanOn').hidden = false;
}
async function scanPhoto(input) {
  const file = input.files[0]; input.value = '';
  if (!file) return;
  scanStop();
  $('#sheet .err').textContent = 'Reading the photo…';
  try { const bmp = await createImageBitmap(file), code = linkCodeIn(await (await readerFor())(toCanvas(bmp, bmp.width, bmp.height))); if (code) return linkComputer(code); } catch { /* said below */ }
  const p = $('#sheet .err'); if (p) p.textContent = 'No Brookfield code found in the photo. Hold the phone closer, straight in front of the screen.';
}
// a code was scanned, or the phone's own camera opened the app with it: which computer is asking, a clear question, then the code
async function linkComputer(code) {
  if (!signedIn() || locked()) return;
  let ask;
  try { ask = await callServer(S.link, { op: 'linkAsk', code }); }
  catch (e) { await say(e.offline ? 'No internet.' : e.code === 'LOGIN' && oldScript() ? `The Google Sheet needs its newest script first (version ${LINK_SCRIPT}).` : e.message); return $('.scan') && devicesSheet(); }
  const what = /iPad/.test(ask.device) ? 'iPad' : 'computer';
  const forClaude = / for Claude: /.test(ask.device);
  const yes = await askBox(forClaude ? { text: `Let Claude in, on your Mac?\n\nIt can read the accounts, employees, suppliers and tasks, and write tasks, notes, quotes and suppliers in your name.\n\nIt cannot enter or change a payment, an employee, a login or a setting, delete anything, or see passports and vault papers. You can sign it out here at any time.\n\nOnly if you just asked Claude to connect.`, ok: 'Yes, let it in' } : { text: `Sign in this ${what}?\n\n${ask.device} will be signed in as ${session.user.name} and see everything you see.\n\nOnly if you just opened Brookfield on ${what === 'iPad' ? 'an iPad' : 'a computer'} in front of you. Never scan a code someone sent you.`, ok: 'Yes, sign it in' });
  if (!yes || !await pinPrompt({ why: forClaude ? 'To let Claude in' : `To sign in ${ask.device}` })) return $('.scan') && !locked() && devicesSheet();
  try { await callServer(S.link, { op: 'linkOk', code }); } catch (e) { return say(e.offline ? 'No internet.' : e.message); }
  toast(forClaude ? 'Claude is signing in ✓' : `The ${what} is signing in ✓`);
  await devicesSheet();
  const shown = () => $$('#devList .dev-w').length, n = shown(); // the computer comes for its sign-in a moment later: the list fills by itself
  for (let i = 0; i < 5 && $('#devList') && shown() === n; i++) { await rest(QR_ASK_MS); await callServer(S.link, { op: 'devices' }).then(paintDevices, () => {}); }
}

/* where I am signed in */
const devName = d => (d.claude ? 'Claude on the Mac' : / on /.test(d.device) ? d.device.replace(/^[A-Z0-9]{3} /, '') : `Phone or computer ${d.device}`);
const seenDay = ms => fmtDay(stamp(new Date(ms)).slice(0, 10));
const devRow = d => `<div class="dev"><span class="ntile">${ico(deviceIcon(d.device))}</span>
  <span class="dev-w"><b>${esc(d.here ? browserName() : devName(d))}</b><small>${d.here ? `This ${thisDevice()}` : `Last used ${esc(seenDay(d.seen).replace(/^(Today|Yesterday)$/, w => w.toLowerCase()))}`}</small></span>${d.here ? '' : `<button class="btn small ghost" data-act="endDevice" data-id="${esc(d.id)}" data-name="${esc(devName(d))}">Sign out</button>`}</div>`;
async function devicesSheet(byLink = false) {
  openSheet(`${head('Linked devices', '', 'Where you are signed in')}
    ${byLink === true ? '<p class="note">To sign in the computer in front of you, tap <b>Link a computer or iPad</b> and scan its code here. If someone sent you a code or a link, do not use it.</p>' : ''}
    ${isPhone() ? `<button class="btn primary" data-act="linkScan">${ico('qr')} Link a computer or iPad</button>` : `<p class="note">${ico('phone')} To sign in another computer, open Linked devices on your phone and scan the code that computer shows.</p>`}
    <div class="group" id="devList"><div class="dev"><span class="spin" role="status" aria-label="Loading"></span></div></div>
    <p class="hint under">Lost one? Sign it out here, and ask an admin to give you a new password too.</p>
    ${isPhone() ? '<br>' + setGroup('', [['send', 'First time on that computer?', 'Send it the link. Opened there, it shows the code', 'sendLink']]) : ''}`);
  comeBack(devicesSheet);
  try { paintDevices(await callServer(S.link, { op: 'devices' })); }
  catch (e) { const l = $('#devList'); if (l) l.innerHTML = `<p class="dev muted">${e.offline ? 'No internet. The list shows when it is back.' : oldScript() ? `The list starts once the Google Sheet has script version ${LINK_SCRIPT}.` : esc(e.message)}</p>`; }
}
const paintDevices = res => { const l = $('#devList'); if (l) l.innerHTML = [...res.devices].sort((a, b) => b.here - a.here).map(devRow).join(''); };
async function endDevice(b) {
  if (!await sure(`Sign out ${b.dataset.name}?\n\nThe company records leave it the next time it is online. It comes back with the password, or a new scan.`, 'Sign out', true)) return;
  try { paintDevices(await callServer(S.link, { op: 'endDevice', id: b.dataset.id })); toast('Signed out ✓'); } catch (e) { say(e.offline ? 'No internet.' : e.message); }
}
async function sendLink() {
  const text = `Open this on the computer, then scan the code it shows with Brookfield on your phone: ${inviteLink()}`;
  if (navigator.share) { pickerAt = Date.now(); return navigator.share({ text }).catch(() => {}).finally(pickerDone); } // the share sheet takes over the screen
  try { await navigator.clipboard.writeText(text); toast('Link copied ✓'); } catch { say(text); }
}
