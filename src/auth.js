/* ---------- logins ---------- */
// Each person signs in with their own username and password. The Google Sheet checks it and decides
// what they receive and may change; the app only hides what they can't use. Until the sheet has
// logins (or for a phone that hasn't signed in yet) everything works as before, with the company password.
// The sign-in lives in its own storage slot, so it never ends up in a backup file.
const SESSION_KEY = KEY + '-login';
const ROLES = { admin: 'Admin', manager: 'Office manager', store: 'Store keeper' };
const ROLE_HELP = { admin: 'Everything, including giving logins', manager: 'Staff and salaries · their own payments, and any you choose below · sells from stock at the list price (or the discount you allow) · no company money · edits wait for an admin', store: 'Adds expenses · sees only their own, no company money' };
const RIGHTS = {
  admin: ['add', 'edit', 'delete', 'date', 'money', 'projects', 'settings', 'import', 'backup', 'restore', 'logins', 'phones', 'staff'],
  manager: ['add', 'suggest', 'date', 'backup', 'staff'], // suggest = edits and deletes wait for an admin's approval; no money (balances)
  store: ['add'],
};

// { token, user: { id, name, username, role }, check: { salt, hash } } — or { out: true, why } once signed out
let session = loadSession();
let usersCache = [];
let asWho = null; // on the sign-in page: null = the last person who signed in here, '' = someone else, or the username chosen
function loadSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } }
function saveSession(s) {
  session = s;
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) { say('⚠️ Could not save the sign-in: ' + e.message); }
  if (s.token) rememberHere(s.user);
}
// Who signed in on this device before: names only, never passwords, so the next sign-in asks for the password alone
// (owner, 23 Dec 2026). A slot of its own: a sign-in that ended keeps it.
const WHO_KEY = KEY + '-who', WHO_MAX = 4;
function knownHere() { try { return JSON.parse(localStorage.getItem(WHO_KEY)).filter(p => typeof p.u === 'string' && typeof p.n === 'string'); } catch { return []; } }
function rememberHere(u) {
  try { localStorage.setItem(WHO_KEY, JSON.stringify([{ u: u.username, n: u.name }, ...knownHere().filter(p => p.u !== u.username)].slice(0, WHO_MAX))); } catch { /* the username is typed next time */ }
}
const signedIn = () => !!(session && session.token);
const myName = () => (signedIn() ? session.user.name : '');
const can = what => !signedIn() || RIGHTS[session.user.role].includes(what);
const mustSignIn = () => !!(S && S.link && session && session.out);
const signInBanner = () => (S.link?.logins && !signedIn() ? `<div class="banner new"><span>👤 Everyone can now have their own login. Sign in with yours.</span><button class="btn small" data-act="signIn">Sign in</button></div>` : '');

// The phone's own check of a login password (for "unlock" without internet): PBKDF2 with many rounds,
// so a copy taken from the phone is slow to crack.
async function slowHash(pw, salt) {
  const enc = new TextEncoder(), key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 200000 }, key, 256);
  return [...new Uint8Array(bits)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// only the entries this phone hasn't sent yet (they must never be lost)
const onlyUnsent = () => { const d = new Set(S.dirty); return Object.fromEntries(Object.keys(SYNC_KEYS).map(key => [key, S[key].filter(r => d.has(recId(key, r)))])); };

async function pwCheck(pw) { const salt = randHex(); return { salt, hash: await slowHash(pw, salt) }; }
// Is this the signed-in person's password? The device knows by itself once it was typed here. A computer let in by a phone has
// never seen it: the Google Sheet checks it the first time (throws: no internet, or the sheet's own words).
async function passwordOk(pw) {
  const c = session.check;
  if (c) return await slowHash(pw, c.salt) === c.hash;
  await callServer(S.link, { op: 'checkPassword', password: pw });
  saveSession({ ...session, check: await pwCheck(pw) });
  return true;
}
const passwordErr = e => (e.offline ? `No internet. Your password is checked online the first time on this ${thisDevice()}.` : e.message);

// Signed in: remember who, and a check of the password so "unlock" works offline (none when a phone let this computer in).
// The company code is removed from this phone, so a closed login can't fall back to it.
async function signedInAs(res, password) {
  saveSession({ token: res.token, user: res.me, check: password ? await pwCheck(password) : null });
  // reload the company settings as this person may see them (only admins get the company password);
  // a store keeper sees only their own entries: drop everything else this phone held (it's all on the sheet)
  const clear = { settingsU: 0, ...(res.me.role === 'admin' ? {} : { pass: null }), ...(res.me.role === 'store' ? onlyUnsent() : {}) };
  if (res.me.role === 'store') dropFileCopies();
  S = { ...S, ...clear, link: { ...S.link, k: '', since: 0, logins: true }, lastBy: res.me.name };
  save();
  navigator.storage?.persist?.().catch(() => {}); // or the browser may clear the app's storage, and the sign-in, when the device is full
  if (password && window.PasswordCredential) { // Chrome and Android: offer to keep it in the person's password manager (iPhones and Safari offer it by themselves)
    try { navigator.credentials.store(new PasswordCredential({ id: res.me.username, name: res.me.name, password })).catch(() => {}); } catch { /* not offered here */ }
  }
}
// The one way in, for a typed password, an invite link (link: a device that has no company yet) and a phone that said yes
// (no password: this computer never sees it).
async function cameIn(res, { password = '', link = null, dev = '' } = {}) {
  if (link) S = { v: 2, company: '', pass: null, ...noRecords(), kindsSeen: KINDS_SEEN, seq: {}, dev, dirty: [], settingsU: 0, createdAt: stampSec(), lastBackup: null, link: { u: link.u, k: '', since: 0, sheet: '', logins: true } };
  await signedInAs(res, password);
  history.replaceState(null, '', location.pathname); // the invite is used
  if (!link) update({ log: logWith([['Signed in', '—', `${res.me.name} signed in on this ${thisDevice()} (${S.dev})${password ? '' : ', with their phone'}`]], res.me.name) });
  asWho = null; tab = 'menu';
  if (link) await syncNow(); else { closeSheet(); syncNow(); }
  render(); toast(`Welcome, ${res.me.name} ✓`);
  lockApp(); // a new sign-in chooses its 4-digit code first
}
const thisDevice = () => (isIPad ? 'iPad' : isPhone() ? 'phone' : 'computer');
const deviceIcon = (name = thisDevice()) => (/iPad/.test(name) ? 'tablet' : /computer|Computer| on (Mac|Windows)/.test(name) ? 'computer' : 'phone');
// The sheet ended this sign-in (password reset, login disabled, or logins now required).
function signedOutByServer(why) {
  saveSession({ out: true, why });
  if (pin) pinDone(false); // the code pad of a sign-in that ended would never open again
  // nothing stays on a phone that lost access — except changes it hasn't sent yet
  S = { ...S, ...onlyUnsent(), pass: null, link: { ...S.link, since: 0 } }; // signing in again brings back what this login may see
  dropFileCopies();
  save(); closeAll(); render();
}
async function signOut() {
  const n = S.dirty.length + outbox.length;
  if (n) return say(`This ${thisDevice()} has ${n} change${n === 1 ? '' : 's'} or file${n === 1 ? '' : 's'} not sent to the Google Sheet yet.\n\nConnect to the internet and wait until it says "Up to date", then sign out.`);
  if (!await sure(`Sign out of this ${thisDevice()}?\n\nThe company records leave this ${thisDevice()}. They come back when someone signs in.`, 'Sign out', true)) return;
  const token = session.token;
  saveSession({ out: true }); // the sign-in screen shows at once, so nothing new can be added meanwhile
  closeAll(); render(); dropFileCopies();
  navigator.credentials?.preventSilentAccess?.().catch(() => {}); // the browser never signs the next person in by itself
  try { await callServer(S.link, { op: 'logout', token }); } catch { /* already signed out on the sheet: fine */ }
  if (!S.dirty.length) { S = { ...S, ...noRecords(), link: { ...S.link, since: 0 } }; save(); } // never drop anything unsent
  render();
}

// The form a password manager knows (iPhone, Google, Chrome): the username is always in it, also when it is already known here.
const pwField = (name, label, auto, extra = '') => `<label class="fld pwf"><span>${label}</span><input type="password" name="${name}" id="${name === 'password' ? auto : `pw-${name}`}" required autocomplete="${auto}" ${extra}><button type="button" data-act="showPw" aria-label="Show the password" aria-pressed="false">${ico('eye')}</button></label>`;
const userHidden = u => `<input class="vh" name="username" type="text" value="${esc(u)}" autocomplete="username" readonly tabindex="-1" aria-hidden="true">`;
function showPw(b) {
  const i = $('input', b.closest('.pwf')), show = i.type === 'password';
  i.type = show ? 'text' : 'password'; b.innerHTML = ico(show ? 'eyeoff' : 'eye');
  b.setAttribute('aria-pressed', show); b.setAttribute('aria-label', show ? 'Hide the password' : 'Show the password');
}
// Chrome and Android: choose a password saved on this device. It only fills the boxes: signing in stays a tap of the person.
async function fillPw(b) {
  const f = b.closest('form'), c = await navigator.credentials.get({ password: true, mediation: 'required' }).catch(() => null);
  if (!c || !c.password) return toast('No saved password here yet. After you sign in, choose Save when the browser asks');
  f.elements.username.value = c.id; f.elements.password.value = c.password; $('.btn.primary', f).focus();
}
const personHere = () => { const l = knownHere(); return asWho === null ? l[0] : l.find(p => p.u === asWho); };
function signInFields(autofocus = true) {
  const p = personHere(), others = p ? [] : knownHere();
  return `${p ? `<div class="who-row"><span class="ava">${esc(initials(p.n))}</span><span><b>${esc(p.n)}</b><small>${esc(p.u)}</small></span><button type="button" class="link" data-act="asWho" data-u="">Not you?</button></div>${userHidden(p.u)}`
    : `${others.length ? `<div class="who-pick">${others.map(o => `<button type="button" data-act="asWho" data-u="${esc(o.u)}"><span class="ava">${esc(initials(o.n))}</span>${esc(o.n)}</button>`).join('')}</div>` : ''}
    <label class="fld"><span>Username</span><input name="username" id="username" required autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="30" ${autofocus ? 'autofocus' : ''}></label>`}
  ${pwField('password', 'Password', 'current-password', p && autofocus ? 'autofocus' : '')}
  ${window.PasswordCredential ? `<button type="button" class="link fill-pw" data-act="fillPw">${ico('key')} Use a saved password</button>` : ''}`;
}
const linkHint = () => (linkHash ? `<p class="note">${ico('qr')} That code signs in a computer. Open <b>Brookfield</b> where you are already signed in (from your home screen), tap your initials, then <b>Linked devices</b>, and scan it there.</p>` : '');
function viewSignIn() {
  const n = S.dirty.length, p = personHere();
  return `${moveBanner()}<section class="gate card"><div class="gate-main">${WIDE_LOGO}
    <h1>${p ? `Welcome back, ${esc(p.n.split(' ')[0])}` : 'Sign in'}</h1>
    ${session.why ? `<p class="note">${esc(session.why)}</p>` : ''}${linkHint()}
    <form data-form="signin" method="post">${signInFields()}
      <p class="err" role="alert"></p>
      <button class="btn primary">Sign in</button>
    </form>
    ${n ? `<p class="muted">${n} change${n === 1 ? '' : 's'} on this ${thisDevice()} ${n === 1 ? 'is' : 'are'} waiting. ${n === 1 ? 'It is' : 'They are'} sent after you sign in.</p>` : ''}
    <p class="muted">Forgot your password? Ask an admin to give you a new one.</p>
  </div>${qrPanel()}</section>`;
}
function signInSheet() {
  openSheet(`${head('Sign in')}
    <p class="hint">Use the username and password an admin gave you.</p>
    <form data-form="signin" method="post">${signInFields()}<p class="err" role="alert"></p><button class="btn primary">Sign in</button></form>`);
}
async function doSignIn(f) {
  const v = Object.fromEntries(new FormData(f));
  $('.err', f).textContent = 'Signing in…';
  let res;
  try { res = await callServer(S.link, { op: 'login', username: v.username, password: v.password }); }
  catch (e) { return formErr(f, e.offline ? null : 'password', e.offline ? 'No internet. Signing in needs internet.' : e.message); }
  await cameIn(res, { password: v.password });
}

/* the owner's first login, proven with a one-time setup code that only appears inside the Google Sheet */
function setupLoginsSheet() {
  openSheet(`${head('Set up logins')}
    <p class="hint">You become the first admin. Then you give logins to the Managing Director and your staff. Phones that haven't signed in keep working until you choose <b>Require logins</b>.</p>
    <form data-form="setupLogins">
      <label class="fld"><span>Setup code <em>(open your Google Sheet → <b>Read me</b> tab → at the bottom)</em></span><input name="code" required maxlength="12" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" autofocus></label>
      <label class="fld"><span>Your name</span><input name="name" required maxlength="60" value="${esc(S.lastBy || '')}" autocomplete="name"></label>
      <label class="fld"><span>Choose a username <em>(what you type to sign in)</em></span><input name="username" required maxlength="30" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="e.g. john"></label>
      ${pwField('pw', 'Your new password', 'new-password', 'minlength="8" placeholder="At least 8 characters"')}
      ${pwField('pw2', 'Type it again', 'new-password', 'minlength="8"')}
      <p class="err"></p>
      <button class="btn primary">Set up logins</button>
    </form>`);
}
async function doSetupLogins(f) {
  const v = Object.fromEntries(new FormData(f));
  if (v.pw !== v.pw2) return formErr(f, 'pw2', "The two passwords don't match.");
  $('.err', f).textContent = 'Setting up…';
  let res;
  try { res = await callServer(S.link, { op: 'setup', key: S.link.k, setupCode: v.code, name: clean(v.name), username: v.username, newPassword: v.pw }); }
  catch (e) { return formErr(f, null, e.offline ? 'No internet. This needs internet.' : e.message); }
  if (!res.token) return formErr(f, null, 'The Google Sheet script is too old for logins. Update it to version 3 first (see Settings).');
  await signedInAs(res, v.pw);
  update({ log: logWith([['Logins', '—', `Logins set up. ${res.me.name} (${res.me.username}) is the first admin.`]], res.me.name) });
  render(); toast('Logins are ready ✓ Now give the others theirs.');
  syncNow();
  usersSheet(); lockApp();
}

/* admins: give, change and close logins */
async function usersSheet() {
  openSheet(`${head('Logins')}<p class="muted">Loading…</p>`);
  let res;
  try { res = await callServer(S.link, { op: 'users' }); }
  catch (e) { return openSheet(`${head('Logins')}<p class="err">${esc(e.offline ? 'No internet. Managing logins needs internet.' : e.message)}</p>`); }
  usersCache = res.users;
  const active = res.users.filter(u => u.active).length;
  openSheet(`${head('Logins', '', `${active} active`)}
    <button class="btn primary" data-act="userForm">＋ Give someone a login</button>
    <div class="card list inset" style="margin-top:14px">${res.users.map(userRow).join('')}</div>
    <h3 class="subh">Old invite links</h3>
    <p class="muted">${res.required ? '🔒 Only signed-in people can use the app. Old invite links and the company code no longer work.' : 'Phones that joined with an old invite link still work without a login. When everyone has signed in with their own login, switch this on.'}</p>
    <button class="btn ${res.required ? 'ghost' : 'out'}" data-act="requireLogins" data-on="${res.required ? '' : '1'}">${res.required ? 'Allow old invite links again' : 'Require logins for everyone'}</button>`);
}
const lastSeen = u => (u.lastLogin ? ` · signed in ${fmtAbs(stamp(new Date(u.lastLogin)))}` : ' · not signed in yet');
const userRow = u => `<button class="row" data-act="userForm" data-id="${esc(u.id)}">
  <span class="dot">${u.active ? '👤' : '⛔'}</span>
  <span class="main"><span class="t"><span class="tt">${esc(u.name)}</span>${u.active ? '' : '<i class="tag warn">Blocked</i>'}${session.user.id === u.id ? '<i class="tag">You</i>' : ''}</span>
  <span class="s">${esc(u.username)} · ${ROLES[u.role]}${u.sees ? ` · also sees ${esc(seesText(u.sees))}` : ''}${u.off ? ` · may sell up to ${plain(u.off)} % below the list` : ''}${u.cards ? ' · makes ID and visiting cards' : ''}${lastSeen(u)}</span></span></button>`;
// how far below the list price this phone's login may sell from stock without an admin (admins: any price)
const myOff = () => (can('edit') ? Infinity : signedIn() && session.user.off > 0 ? session.user.off : 0);
// the discount an admin allows an office manager (owner, 3 Nov 2026): none unless given; the sheet holds her to it
const offField = u => `<label class="fld off-fld" ${u && u.role === 'manager' ? '' : 'hidden'}><span>May sell below the list price <em>(optional — up to this %, e.g. 2; empty: the list price only, a lower price waits for you)</em></span>
  <input name="off" inputmode="decimal" value="${u && u.off ? esc(u.off) : ''}" placeholder="0" autocomplete="off" ${(S.link && S.link.v || 0) < 23 ? 'disabled' : ''}></label>`;
// What else an office manager may see (owner, 1 Nov 2026), in words: "every payment" or "Villa project, Juba, what a colleague enters"
const tidyPlace = s => String(s || '').trim().replace(/\s+/g, ' ');
const placeName = key => tidyPlace((live(S.expenses).find(e => placeKey(e.location) === key) || { location: key }).location);
function seesText(s) {
  if (s.all) return 'every payment';
  const who = id => (usersCache.find(u => u.id === id) || { name: 'someone' }).name;
  return [...(s.p || []).map(projName), ...(s.l || []).map(placeName), ...(s.u || []).map(id => `what ${who(id)} enters`)].join(', ');
}
// the choice in the login form: every payment, or the projects, places and people ticked
function seesField(u) {
  const s = (u && u.sees) || {}, on = (list, v) => (list || []).includes(v) ? 'checked' : '';
  // what was given stays offered even when nothing uses it now (a deleted project, a place no longer typed): saving the login
  // for something else never takes it away by itself
  const places = [...new Map([...(s.l || []).map(k => [k, placeName(k)]), ...live(S.expenses).filter(e => placeKey(e.location)).map(e => [placeKey(e.location), tidyPlace(e.location)])]).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const projects = [...live(S.projects), ...(s.p || []).filter(id => !live(S.projects).some(p => p.id === id)).map(id => ({ id, name: projName(id) }))];
  const people = [...usersCache.filter(x => !u || x.id !== u.id), ...(s.u || []).filter(id => !usersCache.some(x => x.id === id)).map(id => ({ id, name: 'A login that no longer exists' }))];
  const box = (name, v, label, list) => `<label class="fld check"><input type="checkbox" name="${name}" value="${esc(v)}" ${on(list, v)}><span>${esc(label)}</span></label>`;
  const old = (S.link && S.link.v || 0) < 22;
  return `<fieldset class="fld sees" ${u && u.role === 'manager' ? '' : 'hidden'} ${old ? 'disabled' : ''}><span>What else may they see in Accounts? <em>(their own payments always; never money received or balances)</em></span>
    ${old ? `<p class="note">This needs the Google Sheet script version 22 (the sheet runs ${S.link ? S.link.v || 2 : '—'}). See Settings.</p>` : ''}
    <label class="fld check"><input type="checkbox" name="seeAll" ${s.all ? 'checked' : ''}><span><b>Every payment</b></span></label>
    ${projects.length ? `<p class="muted see-h">Or the payments for these projects</p>${projects.map(p => box('seeP', p.id, p.name, s.p)).join('')}` : ''}
    ${places.length ? `<p class="muted see-h">At these places</p>${places.map(([k, label]) => box('seeL', k, label, s.l)).join('')}` : ''}
    ${people.length ? `<p class="muted see-h">Entered by</p>${people.map(x => box('seeU', x.id, x.name, s.u)).join('')}` : ''}
  </fieldset>`;
}
function userForm(id) {
  const u = usersCache.find(x => x.id === id);
  const role = u ? u.role : 'store';
  openSheet(`${head(u ? u.name : 'New login', '', u ? u.username : '')}
    <form data-form="user" data-id="${esc(u?.id || '')}">
      <label class="fld"><span>Name</span><input name="name" required maxlength="60" value="${esc(u?.name)}" placeholder="e.g. Mary" ${u ? '' : 'autofocus'}></label>
      <label class="fld"><span>Username <em>(what they type to sign in)</em></span><input name="username" required maxlength="30" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(u?.username)}" placeholder="e.g. mary"></label>
      <div class="fld"><span>What may they do?</span><div class="curseg roles">${Object.keys(ROLES).map(r => `<label><input type="radio" name="role" value="${esc(r)}" ${r === role ? 'checked' : ''}><span><b>${ROLES[r]}</b><small>${ROLE_HELP[r]}</small></span></label>`).join('')}</div></div>
      ${seesField(u)}
      ${offField(u)}
      <label class="fld check cards-fld" ${role === 'admin' ? 'hidden' : ''}><input type="checkbox" name="cards" ${u && u.cards ? 'checked' : ''} ${(S.link && S.link.v || 0) < CARDS_SCRIPT ? 'disabled' : ''}><span>May make ID cards and visiting cards${(S.link && S.link.v || 0) < CARDS_SCRIPT ? ` <em>(needs the Google Sheet script version ${CARDS_SCRIPT})</em>` : ''}</span></label>
      <label class="fld"><span>${u ? 'New password <em>(leave empty to keep theirs)</em>' : 'Password'}</span><input name="password" ${u ? '' : 'required'} minlength="8" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="At least 8 characters"></label>
      ${u ? `<label class="fld check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> Login is open <em>(untick to block this person)</em></label>` : ''}
      <p class="err"></p>
      <button class="btn primary">${u ? 'Save changes' : 'Create login'}</button>
    </form>
    <p class="center"><button class="link" data-act="users">← All logins</button></p>`);
}
async function saveUserForm(f) {
  const v = Object.fromEntries(new FormData(f));
  const id = f.dataset.id;
  const fd = new FormData(f), was = usersCache.find(x => x.id === id);
  const sees = v.role !== 'manager' ? null : v.seeAll ? { all: true, p: [], l: [], u: [] } : { all: false, p: fd.getAll('seeP'), l: fd.getAll('seeL'), u: fd.getAll('seeU') };
  const none = !sees || (!sees.all && !sees.p.length && !sees.l.length && !sees.u.length);
  const user = { name: clean(v.name), username: clean(v.username).toLowerCase(), role: v.role, ...(id ? { id, active: !!v.active } : {}), ...(v.password ? { password: v.password } : {}), ...((S.link.v || 0) >= 22 ? { sees: none ? null : sees } : {}) };
  const off = v.role === 'manager' && String(v.off || '').trim() ? parseNum(v.off) : 0;
  if (off === null || off > 50) return formErr(f, 'off', 'Type the most below the list price as a %, from 0 to 50 — or leave it empty');
  if ((S.link.v || 0) >= 23) user.off = off;
  if ((S.link.v || 0) >= CARDS_SCRIPT) user.cards = v.role !== 'admin' && !!v.cards;
  const cardsChanged = 'cards' in user && !!was && !!was.cards !== user.cards;
  const seesChanged = ((S.link.v || 0) >= 22 && was && JSON.stringify(was.sees || null) !== JSON.stringify(none ? null : sees)) || ((S.link.v || 0) >= 23 && was && (was.off || 0) !== off);
  $('.err', f).textContent = 'Saving…';
  try { usersCache = (await callServer(S.link, { op: 'saveUser', user })).users; }
  catch (e) { return formErr(f, null, e.offline ? 'No internet. Managing logins needs internet.' : e.message); }
  const now = usersCache.find(x => x.username === user.username);
  const what = [id ? 'Login changed' : 'Login given', `${user.name} (${user.username}) · ${ROLES[user.role]}`, id && !user.active && 'blocked', id && v.password && 'new password',
    (seesChanged || (!id && now && now.sees)) && (now && now.sees ? `also sees ${seesText(now.sees)}` : 'sees only their own payments'),
    seesChanged && now && now.role === 'manager' && (now.off ? `may sell up to ${plain(now.off)} % below the list` : 'sells at the list price only'),
    (cardsChanged || (!id && user.cards)) && (user.cards ? 'may make ID and visiting cards' : 'may no longer make cards')].filter(Boolean).join(' · ');
  update({ log: logWith([['Logins', id || '—', what]]) });
  toast(!id ? `Login created ✓ Tell ${user.name}: username "${user.username}" and the password` : seesChanged || cardsChanged ? `Saved ✓ ${user.name} signs in again to see the change` : 'Saved ✓');
  if (id === session.user.id && (user.role !== session.user.role || v.password)) return syncNow(); // own role or password changed: sign in again
  usersSheet();
}
async function requireLogins(on) {
  if (on && !await sure('Require logins for everyone?\n\nPhones that have not signed in stop syncing until they sign in. Old invite links and the company code stop working.\n\nOnly do this when everyone has their own login.', 'Require logins')) return;
  try { await callServer(S.link, { op: 'require', on: !!on }); }
  catch (e) { return say(e.offline ? 'No internet.' : e.message); }
  update({ log: logWith([['Logins', '—', on ? 'Logins required for everyone — old invite links stopped' : 'Old invite links allowed again']]) });
  toast(on ? 'Done 🔒 Only signed-in people can use the app now' : 'Old invite links work again');
  usersSheet();
}

/* my login */
function accountSheet() {
  const u = session.user, q = session.quick;
  openSheet(`${head(u.name, '', `${u.username} · ${ROLES[u.role]}`)}
    ${setGroup('Opening the app', [
      ['lock', '4-digit code', q ? 'Asked every time you open the app' : 'Not set yet', 'changeCode'],
      [`<span class="ntile">${ico('face')}</span>`, BIO, '<span id="bioSub">Checking…</span>', '', '<span id="bioEnd"></span>'],
      ['key', 'Password', 'Change your password', 'changePw']])}
    ${setGroup('Devices', [
      ['computer', 'Linked devices', isPhone() ? 'Sign in a computer or iPad, or sign one out' : 'Where you are signed in', 'devices'],
      !isInstalled() && ['get', `Install on this ${thisDevice()}`, isPhone() ? 'Opens from your home screen' : 'Opens in its own window', 'installApp'],
      ['save', 'Without internet', '<span id="keptSub">Checking…</span>']])}
    <button class="btn danger" data-act="signOut" style="margin-top:28px">Sign out of this ${thisDevice()}</button>`);
  here = accountSheet;
  keptHere().catch(() => false).then(yes => { if ($('#keptSub')) $('#keptSub').textContent = yes ? `Ready: the app opens on this ${thisDevice()} without internet` : 'Not ready yet. Keep the app open for a minute with good internet, then look here again'; });
  bioAvailable().then(ok => {
    if (!$('#bioSub')) return;
    const on = !!(session.quick && session.quick.cred);
    $('#bioSub').textContent = on ? `Opens the app with your ${BIO === 'Touch ID' ? 'finger' : 'face or finger'}` : !ok && !BIO_HELP ? `This ${thisDevice()} does not offer it to apps` : !session.quick ? 'Choose a 4-digit code first' : ok ? 'Off' : `Off. The ${thisDevice()} may ask you to set it up first`;
    if ((ok || BIO_HELP) && session.quick) $('#bioEnd').innerHTML = `<button class="switch" role="switch" aria-checked="${on}" aria-label="${BIO}" data-act="${on ? 'bioOff' : 'bioOn'}"></button>`;
  });
}
function passwordSheet() {
  openSheet(`${head('Change password')}
    <form data-form="password" method="post">${userHidden(session.user.username)}
      ${pwField('old', 'Current password', 'current-password', 'autofocus')}
      ${pwField('pw', 'New password', 'new-password', 'minlength="8" placeholder="At least 8 characters"')}
      ${pwField('pw2', 'New password again', 'new-password', 'minlength="8"')}
      <p class="hint">Your other phones and computers are signed out. This one stays.</p>
      <p class="err" role="alert"></p>
      <button class="btn primary">Change password</button>
    </form>`);
}
async function doChangePassword(f) {
  const v = Object.fromEntries(new FormData(f));
  if (v.pw !== v.pw2) return formErr(f, 'pw2', "The two new passwords don't match.");
  $('.err', f).textContent = 'Saving…';
  try { await callServer(S.link, { op: 'password', old: v.old, password: v.pw }); }
  catch (e) { return formErr(f, e.offline ? null : 'old', e.offline ? 'No internet. Changing your password needs internet.' : e.message); }
  saveSession({ ...session, check: await pwCheck(v.pw) });
  closeSheet(); toast('Password changed ✓');
}

// on the settings page while nobody is signed in here (signed in: the person's own row is there)
function loginsCard() {
  if (!S.link) return '';
  return setGroup('Logins', [S.link.logins ? ['person', 'Sign in', 'With the username and password an admin gave you', 'signIn']
    : (S.link.v || 2) < 3 ? ['people', 'Logins', 'Needs the newest Google Sheet script. Show me how', 'howUpdate']
      : ['people', 'Set up logins', 'Each person gets their own, and you decide what they see', 'setupLogins']]);
}

/* ---------- edits waiting for approval ---------- */
// An office manager's edit doesn't change the entry: it becomes a change request (kind C) that an admin
// approves or rejects. Until then the entry and every total keep the old values.
const canChange = () => can('edit') || can('suggest');
const saveLabel = () => (can('edit') ? 'Save changes' : 'Send for approval');
const approvalNote = old => (old && !can('edit') ? '<p class="note">An admin approves this change first. Until then the entry and the totals stay as they are.</p>' : '');
const waiting = () => (S.changes || []).filter(c => c.status === 'waiting');
const waitingFor = id => waiting().filter(c => c.target === id);
const recordsOf = kind => S[KIND_KEY[kind]] || [];
const targetOf = c => recordsOf(c.kind).find(x => x.id === c.target);
// the fields an edit may change, per kind (the Google Sheet checks the same list)
const EDITABLE = {
  E: ['cur', 'amount', 'paidTo', 'reason', 'location', 'project', 'mode', 'at', 'manualDate', 'rate'],
  R: ['cur', 'amount', 'project', 'mode', 'note', 'at', 'manualDate', 'rate'],
  T: ['cur', 'amount', 'from', 'to', 'note', 'at', 'manualDate'],
  P: ['name', 'value', 'valueCur'],
  W: ['name', 'phone', 'job', 'site', 'wage', 'cur', 'start', 'idNo', 'status', 'left', 'openingAmount', 'openingNote', 'clearedTo'],
  A: ['date', 'note'],
};
const editPart = c => (c.action ? {} : Object.fromEntries(Object.entries(c.after || {}).filter(([f]) => (EDITABLE[c.kind] || []).includes(f)
  && !(c.kind === 'P' && f !== 'name' && !c.after.value && !(c.before || {}).value)))); // an office manager never sees a project's value: her empty box is no change
// (records without a date and amount are named by what they are: a sync error must never fail on them)
const NAMED = { G: r => `Regular payment: ${r.name}`, B: r => `Bank account: ${r.bank}`, V: r => `Document: ${r.title}`, K: r => `Client: ${r.name}`, I: r => `${r.type === 'quote' ? 'Quotation' : 'Invoice'} ${r.no}`,
  N: r => `Task: ${r.t}`, H: r => `Report: ${r.text.slice(0, 60)}`, U: r => `Supplier: ${r.name}`, J: r => `${r.load ? 'On the way' : 'Trip'}: ${r.to}`, X: r => `Change to SSP: ${money(r.usd, 'USD')} → ${money(r.ssp, 'SSP')}`,
  M: r => `Stock item: ${r.name}`, Y: r => `Goods received ${r.date}${r.ref ? ' · ' + r.ref : ''}`, O: r => `Goods out ${r.date} · ${(OUT_KIND[r.kind] || [r.kind])[0]}`, D: r => `Delivery note ${r.no}`, Z: r => `Cards: ${r.name}` };
const whatIs = (kind, r) => (kind === 'P' ? `Project "${r.name}"` : kind === 'W' ? `Employee ${r.name}`
  : kind === 'A' ? `Day not worked: ${(workerOf(r.worker) || {}).name || r.worker}, ${fmtDate(r.date)}${r.note ? ` (${r.note})` : ''}` : NAMED[kind] ? NAMED[kind](r) : describe(kind, r));
// what approving would really change, worked out from the entry itself — never from the text sent with the request
function changeLines(c, r) {
  if (!r) return [];
  if (c.action === 'delete') return [`Delete it: ${whatIs(c.kind, r)}`];
  if (c.action === 'advance') return [`Give an advance of ${money(+c.after.amount, c.after.cur)} — more than the $${ADVANCE_LIMIT_USD} a month limit`];
  const next = { ...r, ...editPart(c) };
  if (c.kind !== 'P') return diff(r, next);
  const vc = x => x.valueCur || 'USD';
  return [r.name !== next.name && `Name: ${r.name} → ${next.name}`,
    (Number(r.value || 0) !== Number(next.value || 0) || vc(r) !== vc(next)) && `Project value: ${money(+r.value || 0, vc(r))} → ${money(+next.value || 0, vc(next))}`].filter(Boolean);
}
const waitingNote = id => waitingFor(id).map(c => `<p class="note">✏️ <b>Change waiting for approval</b> — ${esc(changeLines(c, targetOf(c)).join(' ; ') || 'no real change')} · asked by ${esc(c.by)}, ${esc(fmtAbs(c.at))}</p>`).join('');

function requestChange(kind, old, rec, changes, by) {
  const [[id], seq] = nextIds('C', 1, S.seq);
  const before = Object.fromEntries(Object.keys(rec).map(f => [f, old[f] ?? '']));
  update({
    changes: [...S.changes, { id, kind, target: old.id, before, after: rec, text: changes.join(' ; '), by, at: stamp(), createdAt: stampSec(), status: 'waiting' }], seq,
    log: logWith([['Change asked', old.id, `${changes.join(' ; ')} — waiting for an admin`]], by), lastBy: by,
  });
  closeSheet(); render(); toast('Sent for approval ✓ It changes when an admin approves it.');
}
function approvalsBanner() {
  const n = waiting().length + priceWaits().length;
  if (!n) return '';
  if (can('edit')) return `<div class="banner"><span>✏️ ${n} change${n === 1 ? '' : 's'} or price${n === 1 ? '' : 's'} waiting for your approval.</span><button class="btn small" data-act="approvals">Review</button></div>`;
  const mine = waiting().filter(c => c.by === myName()).length + priceWaits().filter(x => x.by === myName()).length;
  return mine ? `<div class="banner new"><span>✏️ ${mine} of your changes or prices ${mine === 1 ? 'is' : 'are'} waiting for an admin to approve.</span></div>` : '';
}
function approvalsSheet() {
  const list = waiting().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))), prices = can('edit') ? priceWaits() : [], done = can('edit') ? recentDecided() : [];
  openSheet(`${head('To approve', '', list.length + prices.length ? `${list.length + prices.length} waiting` : '')}
    ${prices.length ? `<h3 class="subh" style="margin-top:0">Prices below the list (${prices.length})</h3>${prices.map(priceCard).join('')}` : ''}
    ${list.length ? askGroups(list) : prices.length ? '' : `<div class="empty"><span class="ntile quiet">${ico('tick')}</span><strong>Nothing is waiting</strong></div>`}
    ${done.length ? `<details class="more" ${list.length + prices.length ? '' : 'open'}><summary>Decided in the last ${UNDO_DAYS} days (${done.length})</summary><div class="card done-list">${done.map(decidedCard).join('')}</div></details>` : ''}`);
  $$('#sheet [data-act=decide][data-ok="1"]').forEach(b => (b._shown = targetOf(S.changes.find(c => c.id === b.dataset.id)))); // what the card says, for decide
  comeBack(approvalsSheet);
}
// why a request cannot be applied as things stand ('' = it can)
const cantApply = (c, r) => (!r || r.deleted || !VALID[c.kind]({ ...r, ...editPart(c) }) ? "This change can't be applied: the entry is gone or the new values aren't valid. Reject it instead."
  : c.action === 'delete' && c.kind === 'P' && [...live(S.expenses), ...live(S.credits)].some(x => x.project === c.target) ? 'This project still has entries. Move or delete them first, or reject this.' : '');
const sameRecord = (a, b) => JSON.stringify({ ...a, u: 0 }) === JSON.stringify({ ...b, u: 0 }); // but for the time a sync puts on it
async function decide(id, ok) {
  if (!await unlock('Enter the password to approve or reject changes.')) return;
  const asked = S.changes.find(x => x.id === id), entry = asked && targetOf(asked), card = $('#sheet').open && $(`#sheet [data-act=decide][data-ok="1"][data-id="${id}"]`), shown = (card && card._shown) || entry;
  if (!asked || asked.status !== 'waiting') return approvalsSheet();
  if (ok && cantApply(asked, entry)) return say(cantApply(asked, entry));
  // what is unusual is read once more before it is approved; a rejection can say why (the one who asked sees it)
  const risks = ok ? changeMeans(asked, entry).warn : [];
  if (risks.length && !await sure(`Approve this anyway?\n\n${risks.join('\n\n')}`, 'Approve anyway', true)) return;
  const why = ok ? '' : await askText(`Why are you rejecting it?\n\n${firstName(asked.by)} will see this. You can leave it empty.`, '', 'Reject');
  if (why === null) return;
  // read again: a sync may have brought another admin's decision, or a newer edit of the entry, while the card or the question was open
  const c = S.changes.find(x => x.id === id), r = c && targetOf(c), me = myName() || S.lastBy || 'Admin', key = KIND_KEY[asked.kind];
  const stop = !c ? 'This request is no longer there.' : c.status !== 'waiting' ? `${c.decidedBy || 'Another admin'} already ${c.status} this a moment ago.` : ok && !sameRecord(r, shown) ? 'This entry was changed a moment ago. Look at the request again: it shows the new values.' : ok ? cantApply(c, r) : '';
  if (stop) { await say(`Nothing was ${ok ? 'approved' : 'rejected'}.\n\n${stop}`); return approvalsSheet(); }
  // what it said until now, for Undo — not a project's value, which the office manager who asked may not see
  const next = { ...r, ...editPart(c) }, was = Object.fromEntries(Object.keys(editPart(c)).filter(k => c.kind !== 'P' || k === 'name').map(k => [k, r[k] ?? '']));
  const what = changeLines(c, r).join(' ; ') || 'no real change';
  const patch = {
    changes: S.changes.map(x => (x.id === id ? { ...x, status: ok ? 'approved' : 'rejected', decidedBy: me, decidedAt: stampSec(), ...(ok && !c.action ? { was } : {}), ...(clean(why) ? { why: clean(why).slice(0, 300) } : {}) } : x)),
    log: logWith([[ok ? 'Approved' : 'Rejected', c.target, `${what} — asked by ${c.by}${clean(why) ? ` — because: ${clean(why).slice(0, 300)}` : ''}`]], me),
  };
  // an approved advance changes nothing yet: whoever hands over the money then records it against this approval
  if (ok && c.action === 'delete') patch[key] = S[key].map(x => (x.id === c.target ? { ...x, deleted: stampSec(), deletedBy: `${c.by} (approved by ${me})` } : x));
  if (ok && !c.action) patch[key] = S[key].map(x => (x.id === c.target ? { ...next, editedAt: stampSec(), editedBy: `${c.by} (approved by ${me})` } : x));
  update(patch);
  // the card that was answered, if it is still on the screen; closed meanwhile, the list is not opened again
  const row = $('#sheet').open && $(`#sheet [data-act=decide][data-id="${id}"]`), gone = row && row.closest('.ask-card');
  render(); leaves(gone, '#sheet .ask-card, #sheet .price-card', () => { if (!gone || ($('#sheet').open && gone.isConnected)) approvalsSheet(); }); toast(!ok ? 'Rejected — the entry stays as it was' : c.action === 'delete' ? 'Approved ✓ The entry is deleted' : c.action === 'advance' ? 'Approved ✓ The advance can be given now' : 'Approved ✓ The entry is changed');
}
// An office manager's delete waits for an admin, like her edits.
async function askDelete(k, id) {
  if (!await unlock('Enter the password to ask for this entry to be deleted.')) return;
  const r = S[KIND_KEY[k]].find(x => x.id === id);
  if (!await sure(`Ask an admin to delete this?\n\n${whatIs(k, r)}\n\nIt stays as it is until an admin approves.`, 'Ask to delete', true)) return;
  const by = myName() || S.lastBy || '';
  const [[cid], seq] = nextIds('C', 1, S.seq), text = `Delete: ${whatIs(k, r)}`;
  update({
    changes: [...S.changes, { id: cid, kind: k, target: id, action: 'delete', before: {}, after: {}, text, by, at: stamp(), createdAt: stampSec(), status: 'waiting' }], seq,
    log: logWith([['Delete asked', id, `${text} — waiting for an admin`]], by),
  });
  closeSheet(); render(); toast('Sent for approval ✓ It is deleted when an admin approves.');
}

/* ---------- the 4-digit code: opening the app, showing balances, unlocking edits ---------- */
// The code and the Face ID key live only in this phone's sign-in slot (never in backups). The code is checked like
// the password (slow hash); after 5 wrong codes only the password works. Face ID is a key made on this phone for this
// address; the phone's own check (the "user verified" flag) is what counts. iPhone home-screen apps sometimes fumble
// Face ID, so the code always works too. The key never leaves the device it was made on: a sign-in copied to a new Mac brings
// only the key's number, so Touch ID fails there until it is set up again (owner, 25 Dec 2026) — offerBio asks.
const PIN_LEN = 4, QUICK_TRIES = 5;
const quick = () => (signedIn() && session.quick && session.quick.len === PIN_LEN && session.quick.tries < QUICK_TRIES ? session.quick : null);
const rndBytes = n => crypto.getRandomValues(new Uint8Array(n));
const bytesB64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const BIO = !isIPad && !isPhone() && /Mac/.test(navigator.userAgent) ? 'Touch ID' : 'Face ID / Touch ID'; // a Mac has no Face ID
// Apple keeps the key in iCloud Keychain. An iPhone or iPad without it says "not available", and some iPadOS versions say so by
// mistake, so the switch stays there to try, and a failure names what to check (owner's iPad, 26 Dec 2026)
const BIO_HELP = isIPad || /iPhone/.test(navigator.userAgent) ? ` In the ${thisDevice()}’s Settings, check three things. 1: Face ID or Touch ID is set up. 2: Under your name → iCloud, Passwords (Keychain) is on. 3: Under General → AutoFill & Passwords, AutoFill is on and Passwords is ticked. Then try again.` : '';
const BIO_ASK_DAYS = 30;
let bioAsk = null; // the question the device is asking now: taken away once the app opened another way
async function bioAvailable() {
  try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
async function bioCheck() {
  const q = session && session.quick;
  if (!q || !q.cred) return false;
  if (bioAsk) bioAsk.abort();
  bioAsk = new AbortController();
  try {
    const a = await navigator.credentials.get({ signal: bioAsk.signal, publicKey: { challenge: rndBytes(32), allowCredentials: [{ type: 'public-key', id: b64uBytes(q.cred), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    return !!(new Uint8Array(a.response.authenticatorData)[32] & 4); // the phone checked the face or finger, not just a tap
  } catch { return false; }
}
// Face ID is turned on from a tap (phones only allow it then); some phones never answer, so give up after a minute.
async function bioOn() {
  try {
    const make = navigator.credentials.create({ publicKey: {
      challenge: rndBytes(32), rp: { name: 'Brookfield' }, user: { id: rndBytes(16), name: session.user.username, displayName: session.user.name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } });
    const c = await Promise.race([make, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 65000))]);
    saveSession({ ...session, quick: { ...session.quick, cred: bytesB64u(c.rawId), asked: 0 } });
    toast(`${BIO} is on ✓`);
    if (!here) return closeSheet(); // turned on from the offer: done
  } catch { say(`${BIO} could not be turned on.${BIO_HELP} Your 4-digit code still works.`); }
  reopenHere();
}
function bioOff() { saveSession({ ...session, quick: { ...session.quick, cred: null } }); toast(`${BIO} is off`); reopenHere(); }

// The pad. mode: 'check' (type the code), 'new' then 'confirm' (choose a code), 'pass' (the password instead).
// mandatory = it can't be closed (opening the app). Resolves true once unlocked or a code is chosen.
let pin = null;
const locked = () => !!(pin && pin.mandatory);
// whatever opens while the app is locked (a notification, an answer that comes late) opens under the lock, never over it
function lockOnTop() { const d = $('#lock'); if (locked() && d.open) { d.close(); d.showModal(); } }
function pinPrompt({ why, mode = 'check', mandatory = false }) {
  if (locked()) return Promise.resolve(false); // nothing takes the place of the lock: a prompt with a Cancel would open the app
  if (pin) pin.resolve(false); // a newer prompt replaces an older one
  return new Promise(resolve => {
    pin = { why, mode: mode === 'check' && !quick() ? 'pass' : mode, mandatory, typed: '', first: '', err: '', busy: false, resolve };
    const d = $('#lock');
    if (!d.open) d.showModal();
    pinDraw();
    if (pin.mode === 'check' && quick().cred) bioTry(false); // straight to Face ID; the pad is right there if it fails
  });
}
function pinDraw() {
  const p = pin, q = quick(), face = p.mode === 'check' && q && q.cred, kind = [p.mode, p.why, p.mandatory, face].join('|'), box = $('#lockIn');
  if (box.dataset.kind !== kind) {
    box.dataset.kind = kind;
    const title = { check: 'Enter your code', new: 'Choose a 4-digit code', confirm: 'Type the code again', pass: 'Enter your password' }[p.mode];
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-pin="${n}">${n}</button>`).join('');
    box.innerHTML = `${WIDE_LOGO}<h2>${title}</h2><p class="lk-why">${esc(p.why)}</p>
    ${p.mode === 'pass' ? `<form id="lkPwForm" method="post">${userHidden(signedIn() ? session.user.username : '')}<label class="fld pwf"><input type="password" id="lkPw" name="password" autocomplete="current-password" placeholder="Your password" aria-label="Your password" required><button type="button" data-act="showPw" aria-label="Show the password" aria-pressed="false">${ico('eye')}</button></label><p class="err" role="alert"></p><button class="btn primary">Unlock</button></form>`
      : `<div class="dots" role="img">${'<i></i>'.repeat(PIN_LEN)}</div>
      <p class="err" role="alert"></p>
      <div class="keypad">${keys}${face ? `<button type="button" class="ghostkey" data-pin="bio" aria-label="Use ${BIO}" title="Use ${BIO}">${ico('face')}</button>` : '<span></span>'}<button type="button" data-pin="0">0</button><button type="button" class="ghostkey" data-pin="del" aria-label="Delete the last number">${ico('del')}</button></div>`}
    <div class="lk-foot">${p.mode === 'check' ? '<button type="button" class="link" data-pin="pass">Use my password</button>' : ''}${p.mode === 'pass' && q ? '<button type="button" class="link" data-pin="code">Use my code</button>' : ''}${p.mandatory ? '' : '<button type="button" class="link" data-pin="cancel">Cancel</button>'}</div>
    ${p.mode === 'pass' ? '<p class="muted">Forgot it? Ask an admin to give you a new one.</p>' : ''}`;
    if (p.mode !== 'pass') box.focus(); // read out from the top; the keyboard's numbers work too
  }
  $('.err', box).textContent = p.busy ? 'Checking…' : p.err;
  if (p.mode === 'pass') return $('#lkPw').select();
  const dots = $('.dots', box);
  dots.setAttribute('aria-label', `${p.typed.length} of ${PIN_LEN} numbers typed`);
  $$('i', dots).forEach((d, i) => d.classList.toggle('on', i < p.typed.length));
  dots.classList.remove('shake'); if (p.err && !p.typed) { void dots.offsetWidth; dots.classList.add('shake'); }
}
function pinDone(ok) {
  const p = pin;
  if (bioAsk) { bioAsk.abort(); bioAsk = null; }
  pin = null; $('#lockIn').dataset.kind = $('#lockIn').innerHTML = ''; // nothing typed stays behind
  if (ok && session.quick && session.quick.tries) saveSession({ ...session, quick: { ...session.quick, tries: 0 } });
  $('#lock').close();
  p.resolve(ok);
}
async function bioTry(say) {
  const p = pin, ok = await bioCheck();
  if (pin !== p) return; // answered another way, or the app locked meanwhile
  if (ok) return pinDone(true);
  p.bioFailed = say || /Chrome\//.test(navigator.userAgent); // Safari may refuse to ask without a tap: that says nothing about the key
  if (say) { pin.err = `${BIO} did not work. Type your code.`; pinDraw(); }
}
async function pinKey(k) {
  const p = pin;
  if (!p || p.busy) return;
  if (k === 'cancel') return p.mandatory ? undefined : pinDone(false);
  if (k === 'bio') return bioTry(true);
  if (k === 'pass' || k === 'code') { p.mode = k === 'pass' ? 'pass' : 'check'; p.err = ''; p.typed = ''; return pinDraw(); }
  if (k === 'del') { p.typed = p.typed.slice(0, -1); return pinDraw(); }
  if (p.typed.length >= PIN_LEN) return;
  p.typed += k; p.err = '';
  pinDraw();
  if (p.typed.length < PIN_LEN) return;
  if (p.mode === 'new') { p.first = p.typed; p.typed = ''; p.mode = 'confirm'; return pinDraw(); }
  if (p.mode === 'confirm') {
    if (p.typed !== p.first) { p.mode = 'new'; p.typed = ''; p.err = "The two codes didn't match. Choose again."; return pinDraw(); }
    p.busy = true; pinDraw();
    const salt = randHex();
    saveSession({ ...session, quick: { salt, hash: await slowHash(p.typed, salt), len: PIN_LEN, cred: (session.quick && session.quick.cred) || null, tries: 0 } });
    return pinDone(true);
  }
  // check: let the dots fill, then the slow check
  p.busy = true; pinDraw();
  const q = session.quick, good = await slowHash(p.typed, q.salt) === q.hash;
  if (pin !== p) return;
  p.busy = false;
  if (good) return pinDone(true);
  const tries = (q.tries || 0) + 1;
  saveSession({ ...session, quick: { ...q, tries } });
  p.typed = '';
  if (tries >= QUICK_TRIES) { p.mode = 'pass'; p.err = 'Too many wrong codes. Type your password.'; }
  else p.err = `Wrong code. ${QUICK_TRIES - tries} ${QUICK_TRIES - tries === 1 ? 'try' : 'tries'} left.`;
  pinDraw();
}
async function pinPassword(e) {
  e.preventDefault();
  const p = pin, pw = $('#lkPw').value;
  if (!p || p.busy) return;
  p.busy = true; pinDraw();
  const err = await passwordOk(pw).then(ok => (ok ? '' : 'Wrong password. Try again.'), passwordErr);
  if (pin !== p) return;
  if (!err) return pinDone(true);
  p.busy = false; p.err = err; pinDraw();
}

// Every time the app is opened or comes back, it asks for the code (or Face ID). A new sign-in chooses the code first.
// Resolves true once the app is open.
let showMoney = false; // the balances on Accounts home, shown after the code was given; hidden again when the app locks
async function lockApp() {
  if (!signedIn() || mustSignIn() || locked()) return false;
  showMoney = false; unlockedUntil = 0; scanStop();
  if (!quick() && !(session.quick && session.quick.len === PIN_LEN)) {
    const chosen = await pinPrompt({ mode: 'new', mandatory: true, why: `You type it (or use ${BIO}) every time you open the app.` });
    if (chosen) { render(); offerBio(); }
    return chosen;
  }
  const asked = pinPrompt({ mandatory: true, why: session.user.name }), p = pin, open = await asked;
  if (open) { render(); offerBio(p.bioFailed); }
  return open;
}
// Offered after the code was typed: never turned on here, or on but it did not open the app (again: true).
// Asked once, then left alone for BIO_ASK_DAYS; the switch in My account is always there.
async function offerBio(again = false) {
  const q = session.quick;
  if (!q || (q.cred && !again) || Date.now() - (q.asked || 0) < BIO_ASK_DAYS * 864e5 || !(await bioAvailable())) return;
  if ($('#sheet').open || locked() || !session.quick) return; // something else was opened meanwhile: ask next time
  saveSession({ ...session, quick: { ...session.quick, asked: Date.now() } });
  openSheet(`${head(again ? `Set up ${BIO} again?` : `Use ${BIO}`)}
    <p class="hint">${again ? `${BIO} did not open the app this time. If that keeps happening, set it up again: each ${thisDevice()} needs its own set-up.` : `Open the app with your ${BIO === 'Touch ID' ? 'finger' : 'face or finger'} instead of typing the code.`} The code still works.</p>
    <button class="btn primary" data-act="bioOn">${again ? 'Set up' : 'Turn on'} ${BIO}</button>
    <button class="btn ghost" data-act="close" style="margin-top:10px">Not now</button>`);
}
async function changeCode() {
  const ok = quick() ? await pinPrompt({ why: 'First your current code' }) : await unlock('Enter your password to choose a new code.', true);
  if (ok && await pinPrompt({ mode: 'new', why: `You type it (or use ${BIO}) every time you open the app.` })) { toast('New code saved ✓'); reopenHere(); }
}
