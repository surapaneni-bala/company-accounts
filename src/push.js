/* ---------- phone notifications (owner, 3 Nov 2026): this phone registers with Firebase so the sheet can reach it ---------- */
// Once an admin has set it up (Settings → Phone notifications), the sheet gives signed-in phones the Firebase project's public
// web settings and Web Push key (S.link.push). A phone that allowed notifications loads Firebase's messaging library (only then,
// only online), gets its token and gives it to the sheet — again once a week, so the sheet knows the phone is still in use.
// The private key that sends them stays in the sheet. What a tapped notification opens: golink.js.
// From script version 29 the sheet ties a phone to its sign-in and stops telling one that signed out, so what is remembered here
// is kept with the sign-in too: a new sign-in, and the first look after that update, register again at once.
const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const PREFS_SCRIPT = 29;
const launch = { apk: new URLSearchParams(location.search).get('apk'), fromApp: document.referrer.startsWith('android-app://com.bepl.brookfield') };
const PUSH_RETRY_MS = 10 * 60e3;
let pushBusy = false, pushErr = '', pushTried = 0, launchSeen = false;
// integrity: the sha-256 of the file as it was when it was chosen: a library changed on its server since is not run
const loadScript = (src, integrity) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.integrity = integrity; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('no internet to load what this needs')); }; document.head.appendChild(s); });
const deviceName = () => (/iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? (S.apk ? 'Android app' : 'Android') : 'Computer');
async function pushRegister(force) {
  const p = S.link && S.link.push, kept = signedIn() && session.push, v = (S.link && S.link.v) || 2;
  if (!p || !signedIn() || pushBusy || notifyState() !== 'granted' || !('serviceWorker' in navigator) || !navigator.onLine) return false;
  if (!force && kept && kept.project === p.web.projectId && kept.at >= plusDays(today(), -7) && (kept.v >= PREFS_SCRIPT || v < PREFS_SCRIPT)) return true;
  if (!force && pushTried > Date.now() - PUSH_RETRY_MS) return false; // it did not work a moment ago: not at every drawing
  pushTried = Date.now();
  pushBusy = true;
  try {
    if (!window.firebase || !firebase.messaging) { await loadScript(`${FIREBASE_SDK}firebase-app-compat.js`, 'sha256-JKH9kKlCRkdjZmn1kBMgG6OF7/gqWPiMdqfUANTXETk='); await loadScript(`${FIREBASE_SDK}firebase-messaging-compat.js`, 'sha256-NVCoSBwvjzeff1EaBdAv96RB2Xlbn+FB7tUsoZnljjw='); }
    const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(p.web);
    const token = await app.messaging().getToken({ vapidKey: p.vapid, serviceWorkerRegistration: await navigator.serviceWorker.ready });
    if (!token) throw new Error('Firebase gave no token');
    const mine = session.token, res = await callServer(S.link, { op: 'pushToken', fcm: token, device: deviceName() });
    if (!signedIn() || session.token !== mine) return false; // signed out meanwhile
    if (!res.ok) throw new Error(res.error || 'the sheet did not take it');
    saveSession({ ...session, push: { project: p.web.projectId, at: today(), v } });
    pushErr = '';
    return true;
  } catch (e) {
    pushErr = e.message || String(e); // shown in the 🔔's settings, never lost in silence
    return false;
  } finally { pushBusy = false; }
}
// to every phone of this login; sent from here even when this one is not registered itself (a computer at the office)
async function pushTest() {
  await pushRegister(true);
  try {
    const res = await callServer(S.link, { op: 'pushTest' });
    if (res.ok) toast(`Test sent to ${plural(res.phones || res.sent, 'phone')} of yours ✓ It arrives in a few seconds`); else await say(`The test was not sent\n\n${res.error}${pushErr ? ` (This phone: ${pushErr})` : ''}`); // an error stays until read
  } catch (e) { await say(e.offline ? 'There is no internet\n\nTry the test again when you are online.' : e.message); }
}
// on the first drawing after the app opened: which Android app file opened it (S.apk: 1 = the first, made before notifications;
// 2 = the new one, which opens at /?apk=2)
function noteLaunch() {
  if (launchSeen) return;
  launchSeen = true;
  if (launch.apk === '2' && S.apk !== 2) update({ apk: 2 });
  else if (launch.fromApp && !launch.apk && !S.apk) update({ apk: 1 });
}

/* notification settings: is it on here, what this login wants to hear, and on which phones (owner, 23 Dec 2026) */
// what each kind is, for an admin and for the others (who are only told of questions and decisions); names as in Code.gs PUSH_KINDS
const PUSH_WORDS = { ask: ['Questions', 'Someone asks you something or replies', 'chat'], ok: ['Approvals', 'Someone waits for your yes', 'sign'], money: ['Payments', 'Large payments, salaries and possible mistakes', 'cash'],
  stock: ['Warehouse', 'Deliveries and goods that need a look', 'box'], day: ['Evening summary', 'What was paid today, in one message', 'cal'] };
const pushKinds = () => Object.entries(PUSH_WORDS).filter(([k]) => can('edit') || k === 'ask' || k === 'ok').map(([k, w]) => [k, k === 'ok' && !can('edit') ? ['Decisions', 'Your change or price was approved or refused', 'sign'] : w]);
const swRow = (title, sub, icon, attrs, on, off) => `<label class="row sw-row ${off ? 'off' : ''}"><span class="ntile">${ico(icon)}</span><span class="main"><span class="t">${title}</span><span class="s">${sub}</span></span><input type="checkbox" role="switch" class="sw" ${attrs} ${on ? 'checked' : ''} ${off ? 'disabled' : ''}></label>`;
let prefs = null, prefsKept = null; // what the switches show; what the sheet has
// this phone, in plain words: [icon, tone, title, what it means, button]
function phoneState() {
  const st = notifyState(), set = S.link && S.link.push, ios = /iPhone|iPad/.test(navigator.userAgent), here = /iPhone|iPad|Android/.test(navigator.userAgent) ? 'phone' : 'computer';
  if (st === 'none') return ['belloff', 'quiet', `Not possible here yet`, ios ? 'First put the app on the Home Screen: tap Share, then Add to Home Screen. Open it there and come back.' : 'This browser cannot show notifications. Open the app in Chrome.', ''];
  if (st === 'denied') return ['belloff', 'warn', `Blocked on this ${here}`, ios ? 'Allow them in Settings, Notifications, Brookfield.' : here === 'phone' ? 'Hold the app’s icon, tap App info, then Notifications, and allow them.' : 'Click the sign left of the web address, then allow notifications.', ''];
  if (st === 'default') return ['belloff', 'hot', `Off on this ${here}`, 'Turn them on to be told when the app is closed or the screen is locked.', '<button class="btn primary" data-act="notifyOn">Turn on notifications</button>'];
  if (!set) return ['bell', 'quiet', `Allowed on this ${here}`, can('settings') ? 'One more step for the whole company: connect the app to Firebase.' : 'An admin still has to set them up for the company.', can('settings') ? '<button class="btn primary" data-act="pushSheet">Set up for the company</button>' : ''];
  if (!session.push) return ['bell', 'warn', `This ${here} is not registered yet`, pushErr ? `It did not work: ${pushErr}` : 'This happens by itself when there is internet.', '<button class="btn ghost" data-act="notifyOn">Try again</button>'];
  return ['bell', '', `On for this ${here}`, 'They arrive at any hour, also when the screen is locked.', ''];
}
async function notifySettings() {
  if (!signedIn()) return bellSheet();
  const [icon, tone, title, sub, btn] = phoneState(), top = onSheet('#notifySet') ? $('#sheet').scrollTop : 0;
  openSheet(`${head('Notification settings')}<div id="notifySet">
    <div class="nstate"><span class="ntile ${tone}">${ico(icon)}</span><span class="ntx"><b>${title}</b><span>${esc(sub)}</span></span>${btn}</div>
    <div id="notifyKinds">${kindsHtml()}</div>
    <h3 class="subh">While the app is open</h3>
    <div class="card list inset">${swRow('Soft sound', 'When something new slides in from the top', 'bell', 'data-act="setChime"', S.chime)}</div>
    ${S.link && S.link.push ? '<button class="btn ghost" data-act="pushTest" style="margin-top:16px">Send a test</button>' : ''}
    <div id="notifyPhones"></div>
    ${can('settings') ? `<h3 class="subh">For the company</h3><div class="card list inset"><button class="row" data-act="pushSheet"><span class="ntile">${ico('gear')}</span><span class="main"><span class="t">Connection to Firebase</span><span class="s">${S.link && S.link.push ? 'Connected' : 'Not set up yet'}</span></span></button></div>` : ''}</div>`);
  $('#sheet').scrollTop = top;
  comeBack(notifySettings);
  if (!(S.link && S.link.push) || (S.link.v || 2) < 26) return;
  const st = await callServer(S.link, { op: 'pushStatus' }).catch(e => ({ error: e.offline ? 'no internet' : e.message }));
  if (!onSheet('#notifySet')) return; // closed meanwhile
  if (st.ok && st.prefs) prefs = prefsKept = { off: st.prefs.off || [], hide: !!st.prefs.hide };
  $('#notifyKinds').innerHTML = kindsHtml(st.ok ? '' : `Your choices could not be read (${st.error || 'no answer'}). Open this again when you are online.`);
  if (st.ok) $('#notifyPhones').innerHTML = phonesHtml(st);
}
// the switches: they work once the sheet has said what is chosen (from script version 29), and never pretend to save before
function kindsHtml(err = '') {
  if (!(S.link && S.link.push)) return '';
  const old = (S.link.v || 2) < PREFS_SCRIPT, p = !old && prefs, wait = !old && !p && !err;
  return `<h3 class="subh">Tell me about</h3>
    ${old ? `<p class="note">You can choose here once the Google Sheet script is updated to version ${PREFS_SCRIPT}. Until then everything is sent.</p>` : err ? `<p class="note warn" role="alert">${esc(err)}</p>` : ''}
    <div class="card list inset" ${wait ? 'aria-busy="true"' : ''}>${pushKinds().map(([k, [t, sub, icon]]) => swRow(t, sub, icon, `data-act="pushKind" data-kind="${k}"`, !p || !p.off.includes(k), !p)).join('')}</div>
    <h3 class="subh">On the lock screen</h3>
    <div class="card list inset">${swRow('Hide details', 'Shows only that something came, not who or how much', 'eyeoff', 'data-act="pushHide"', p && p.hide, !p)}</div>`;
}
const phonesHtml = st => { const l = st.mine || [];
  return `<h3 class="subh">Where you receive them</h3>${l.length ? `<div class="card list inset">${l.map(m => `<div class="row"><span class="ntile quiet">${ico(/omputer/.test(m.device) ? 'computer' : 'phone')}</span><span class="main"><span class="t"><span class="tt">${esc(m.device || 'Phone')}</span>${m.here ? '<i class="tag">This one</i>' : ''}</span><span class="s">Since ${esc(fmtDate(new Date(m.since).toISOString().slice(0, 10)))}</span></span></div>`).join('')}</div>`
    : '<p class="muted">None of your phones yet. Open the app on your phone, tap the bell, then the gear, and turn notifications on.</p>'}${st.all === undefined ? '' : `<p class="hint">${plural(st.all, 'phone')} and computers in the whole company.</p>`}`; };
// a switch moves at once; if the sheet does not take it, it moves back and says so
async function savePrefs(next) {
  prefs = next;
  const res = await callServer(S.link, { op: 'pushPrefs', ...next }).catch(e => ({ error: e.offline ? 'there is no internet' : e.message }));
  if (res.ok) { prefsKept = { off: (res.prefs || next).off || [], hide: !!(res.prefs || next).hide }; return; }
  if (prefs !== next) return; // changed again meanwhile: that answer decides
  prefs = prefsKept;
  if ($('#notifyKinds')) $('#notifyKinds').innerHTML = kindsHtml();
  toast(`Not saved: ${res.error || 'no answer from the Google Sheet'}`);
}
const pushKind = b => prefs && savePrefs({ ...prefs, off: b.checked ? prefs.off.filter(k => k !== b.dataset.kind) : [...prefs.off, b.dataset.kind] });
const pushHide = b => prefs && savePrefs({ ...prefs, hide: b.checked });
const setChime = b => { update({ chime: b.checked }); if (b.checked) chime(); };

/* the admin's set-up: the three things from the Firebase console, checked by the sheet with Google before they are kept */
async function pushSheet() {
  if (!await unlock('Enter the password to set up phone notifications.')) return;
  const p = S.link && S.link.push, old = (S.link.v || 2) < 25;
  openSheet(`${head('Phone notifications', '', p ? `On · Firebase project ${p.web.projectId}` : 'Not set up yet')}
    ${old ? `<p class="note">First update the Google Sheet script to version 25 (see Settings), then come back.</p>` : ''}
    ${p ? `<p class="muted">✓ Questions, approvals and alerts reach the phones of everyone who allowed notifications. Change the set-up below only if you made a new Firebase project.</p><button class="btn ghost" data-act="notifySettings">Your notification settings</button>` : ''}
    <form data-form="pushSetup" style="margin-top:14px">
      <label class="fld"><span>1. The firebaseConfig <em>(Firebase → Project settings → General → Your apps)</em></span><textarea name="cfg" rows="5" required placeholder="const firebaseConfig = { apiKey: &quot;…&quot;, … };" autocomplete="off" spellcheck="false"></textarea></label>
      <label class="fld"><span>2. The Web Push key <em>(Cloud Messaging → Web Push certificates)</em></span><input name="vapid" required autocomplete="off" spellcheck="false" placeholder="B…"></label>
      <label class="fld"><span>3. The key file <em>(Service accounts → Generate new private key — the .json file)</em></span><input type="file" name="key" accept=".json,application/json" required></label>
      <p class="hint">The key file goes only to your Google Sheet and stays there. Once it says it is on, delete the file from your computer.</p>
      <p class="err"></p>
      <button class="btn primary" ${old ? 'disabled' : ''}>Check and switch on</button>
    </form>`);
  if (p && (S.link.v || 2) >= 26) pushStatusInto();
}
// what the sheet knows: this login's registered phones, and how many in all (owner, 9 Nov 2026)
async function pushStatusInto() {
  let st;
  try { st = await callServer(S.link, { op: 'pushStatus' }); } catch (e) { return; } // offline: the screen works without it
  const box = $('#sheet form[data-form=pushSetup]');
  if (!st || !st.ok || !box) return;
  const mine = st.mine || [];
  box.insertAdjacentHTML('beforebegin', `<p class="note" style="margin-top:12px">${mine.length ? `📲 Your registered ${mine.length === 1 ? 'phone' : 'phones'}: ${esc(mine.map(m => `${m.device || 'phone'} (since ${fmtDate(new Date(m.since).toISOString().slice(0, 10))})`).join(', '))}.` : '📲 <b>None of your phones is registered yet.</b> On your phone: open the app, tap the bell, then the gear, and turn notifications on.'}
    ${st.all !== undefined ? ` Phones registered in the company: <b>${st.all}</b>.` : ''}</p>`);
}
async function savePushSetup(f) {
  const web = Object.fromEntries([...f.elements.cfg.value.matchAll(/(\w+)\s*:\s*["']([^"']+)["']/g)].map(m => [m[1], m[2]]));
  const file = f.elements.key.files[0];
  if (!web.apiKey || !web.projectId || !web.appId || !web.messagingSenderId) return formErr(f, 'cfg', 'Paste everything from "const firebaseConfig" to the closing };');
  if (!file) return formErr(f, 'key', 'Choose the .json key file you downloaded.');
  if (file.size > 20000) return formErr(f, 'key', 'That is not the key file (it is too big).');
  const btn = $('button.primary', f);
  btn.disabled = true; btn.textContent = 'Checking with Google…';
  try {
    const res = await callServer(S.link, { op: 'pushSetup', web, vapid: f.elements.vapid.value.trim(), key: await file.text() });
    if (!res.ok) return formErr(f, null, res.error);
    update({ link: { ...S.link, push: res.push } });
    toast('Phone notifications are on ✓');
    if (notifyState() === 'default') await notifyOn(); else await pushRegister(true);
    pushSheet();
  } catch (e) { formErr(f, null, e.offline ? 'No internet. Setting this up needs internet.' : e.message); }
  finally { btn.disabled = false; btn.textContent = 'Check and switch on'; }
}

// phones with the first Android app file are told to download the new one
const apkBanner = () => (S.apk === 1 ? `<div class="banner new"><span>📦 <b>A new Brookfield app is ready.</b> Download it and tap <b>Update</b> — nothing is lost, and notifications can then reach this phone.</span><a class="btn small" href="/brookfield.apk" download="Brookfield.apk">Download</a></div>` : '');
