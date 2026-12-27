// Phone notifications in the real apps-script/Code.gs on fake Google services: the admin's set-up is checked with Google, phones
// register, only the person who must act hears about a thing, at any hour, told who and what (or nothing, for those who hide it
// from the lock screen), never money received, and phones that left are forgotten. Usage: node tools/test-push.js
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('./fake-gas');

const gas = loadGas(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'));
gas.setup();
const key = gas.props.KEY;
const post = body => JSON.parse(gas.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Test Builders', pass: { salt: 's', hash: 'h' } } }] });
const owner = post({ op: 'setup', key, setupCode: gas.props.SETUP_CODE, name: 'Owner', username: 'owner', newPassword: 'owner-pass' }).token;
post({ op: 'saveUser', token: owner, user: { name: 'Mary', username: 'mary', role: 'manager', password: 'mary-pass1' } });
post({ op: 'saveUser', token: owner, user: { name: 'Store One', username: 'store1', role: 'store', password: 'store-pass1' } });
const users = post({ op: 'users', token: owner }).users, id = n => users.find(u => u.username === n).id;
const mary = post({ op: 'login', username: 'mary', password: 'mary-pass1' }).token, store = post({ op: 'login', username: 'store1', password: 'store-pass1' }).token;
const sync = (tok, push = []) => post({ token: tok, since: 0, push, sees: 1 });
const sends = () => gas.fetches.filter(f => /messages:send$/.test(f.url)).map(f => JSON.parse(f.payload).message);
const fresh = () => { gas.fetches.length = 0; };
const stamp = () => new Date().toISOString().slice(0, 19);
let n = 0;
const rec = (k, uid, d) => { const rid = `${k}-T-${String(++n).padStart(4, '0')}`; return { id: rid, k, u: Date.now() + n, d: { id: rid, uid, createdAt: stamp(), ...d } }; };

/* ---------- the admin's set-up, checked with Google before it is kept ---------- */
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const web = { apiKey: 'AIzaSyTestTestTestTestTestTestTestTest12', authDomain: 'brookfield-1.firebaseapp.com', projectId: 'brookfield-1', storageBucket: 'brookfield-1.appspot.com', messagingSenderId: '123456789012', appId: '1:123456789012:web:abc123def456' };
const vapid = 'B' + 'x'.repeat(86);
const sa = { type: 'service_account', project_id: 'brookfield-1', client_email: 'firebase-adminsdk-x@brookfield-1.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), private_key_id: 'k1' };
const setup = (tok, o = {}) => post({ op: 'pushSetup', token: tok, web, vapid, key: JSON.stringify(sa), ...o });
assert.strictEqual(setup(mary).ok, false, 'only an admin sets it up');
assert.match(setup(owner, { web: { ...web, appId: '' } }).error, /firebaseConfig is not complete/);
assert.match(setup(owner, { vapid: 'short' }).error, /Web Push key/);
assert.match(setup(owner, { key: '{"type":"authorized_user"}' }).error, /service-account key/);
assert.match(setup(owner, { key: 'not json' }).error, /not the one Firebase downloads/);
assert.match(setup(owner, { key: JSON.stringify({ ...sa, project_id: 'other' }) }).error, /another Firebase project/);
const usual = gas.fetchReply.fn;
gas.fetchReply.fn = () => [400, { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }];
assert.match(setup(owner).error, /Google did not accept the key: Invalid JWT Signature/, 'a key Google refuses');
assert.ok(!gas.props.PUSH_KEY, 'is not kept');
gas.fetchReply.fn = usual;
fresh();
let r = setup(owner);
assert.deepStrictEqual([r.ok, r.push], [true, { web, vapid }], 'a key Google accepts is kept');
const [h, c, sig] = gas.fetches[0].payload.assertion.split('.'), claims = JSON.parse(Buffer.from(c, 'base64url'));
assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(sig, 'base64url')), 'the request to Google is signed with the key');
assert.deepStrictEqual([claims.iss, claims.scope, claims.aud, claims.exp - claims.iat], [sa.client_email, 'https://www.googleapis.com/auth/firebase.messaging', 'https://oauth2.googleapis.com/token', 3600]);
assert.deepStrictEqual(Object.keys(JSON.parse(gas.props.PUSH_KEY)).sort(), ['client_email', 'private_key', 'project_id'], 'only what sending needs is kept');
assert.deepStrictEqual(sync(mary).push, { web, vapid }, 'signed-in phones learn how to register');
assert.strictEqual(post({ key, since: 0, push: [] }).push, null, 'a phone with only the company code does not');

/* ---------- phones register ---------- */
assert.strictEqual(post({ op: 'pushToken', token: mary }).ok, false, 'a token is needed');
assert.strictEqual(post({ op: 'pushToken', token: mary, fcm: 'bad token!' }).ok, false, 'and it must look like one');
assert.strictEqual(post({ op: 'pushToken', fcm: 'tok-anyone-0000000000000' }).ok, false, 'only someone signed in registers');
['tok-mary-11111111111111111', 'tok-owner-2222222222222222'].forEach((t, i) => assert.ok(post({ op: 'pushToken', token: [mary, owner][i], fcm: t, device: 'Android' }).ok));
assert.ok(post({ op: 'pushToken', token: owner, fcm: 'tok-owner-2222222222222222', device: 'Android' }).ok, 'the same phone again: one row');
const tab = () => gas.ss.getSheetByName('_push').getRange(2, 1, gas.ss.getSheetByName('_push').getLastRow() - 1, 2).getValues();
assert.deepStrictEqual(tab().map(x => x[1]).sort(), [id('mary'), id('owner')].sort(), 'one row a phone, with its login');

/* ---------- who hears what ---------- */
const to = t => sends().filter(m => m.token === t).map(m => m.data);
fresh();
const pay = rec('E', id('owner'), { cur: 'USD', amount: 1250.5, paidTo: 'Sample Hardware', reason: 'Cement', at: '2026-11-01T10:00' });
const ask = rec('Q', id('owner'), { to: id('mary'), text: 'Which site was the $1,250.50 for?', about: { k: 'E', id: pay.id, what: 'Payment of $1,250.50 to Sample Hardware, 1 Nov 2026' } });
sync(owner, [pay, ask]);
assert.deepStrictEqual(to('tok-mary-11111111111111111'), [{ title: 'Owner has a question', body: 'Which site was the $1,250.50 for?\nAbout: Payment of $1,250.50 to Sample Hardware, 1 Nov 2026', tag: `q-${ask.id}`, url: `/?go=${encodeURIComponent(`thread:${ask.id}`)}` }], 'Mary hears who asked, what and about what; a tap opens that conversation');
assert.deepStrictEqual(to('tok-owner-2222222222222222'), [], 'the one who asked does not');
fresh();
sync(mary, [rec('Q', id('mary'), { re: ask.id, text: 'Gudele block 3' })]);
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [d.title, d.body]), [['Mary replied', 'Gudele block 3']], 'her answer reaches the admin who asked');
assert.deepStrictEqual(to('tok-mary-11111111111111111'), [], 'not Mary herself');
fresh();
const ch = rec('C', id('mary'), { kind: 'E', target: pay.id, before: { reason: 'Cement' }, after: { reason: 'Cement 42.5' }, text: 'Reason', by: 'Mary', at: '2026-11-03T10:00', status: 'waiting' });
sync(mary, [ch]);
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [d.title, d.body, d.tag]), [['Mary asks to change an entry', 'Sample Hardware · Reason', `approve-${ch.id}`]], 'a change waiting: the admins, with who, on what and what');
fresh();
const stored = sync(owner).pull.find(p => p.id === ch.id);
sync(owner, [{ ...stored, u: Date.now() + 999, d: { ...stored.d, status: 'approved', decidedBy: 'Owner', decidedAt: stamp() } }]);
assert.deepStrictEqual(to('tok-mary-11111111111111111').map(d => d.title), ['Owner approved your change'], 'the decision reaches the one who asked');
fresh();
sync(store, [rec('Q', id('store1'), { to: 'admins', text: 'The store roof leaks' })]);
assert.deepStrictEqual([to('tok-owner-2222222222222222').map(d => d.body), to('tok-mary-11111111111111111')], [['The store roof leaks'], []], 'staff asking the admins: the admins only');

fresh();
const dayCount = gas.props.PUSH_COUNT; // this check leaves the day's counts as they were
sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: 'These three?', about: [{ k: 'E', id: pay.id, what: 'a' }, { k: 'E', id: 'E-T-9998', what: 'b' }, { k: 'I', id: 'I-T-9999', what: 'c' }] })]);
assert.deepStrictEqual(to('tok-mary-11111111111111111').map(d => d.body), ['These three?\nAbout: a and 2 more'], 'several transactions: the first, and how many more');
fresh();
sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: 'For which project?', about: { k: 'R', id: 'R-T-1', what: 'Received $90,000 from Sample Client' } })]);
assert.deepStrictEqual(to('tok-mary-11111111111111111').map(d => d.body), ['For which project?\nAbout: Money received'], 'money received is never told to an office manager');
fresh();
sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: 'Change the dates', fix: 'date', about: [{ k: 'E', id: pay.id, what: 'a' }, { k: 'E', id: 'E-T-9998', what: 'b' }] })]);
assert.deepStrictEqual(to('tok-mary-11111111111111111').map(d => [d.title, d.body]), [['Owner asked you to fix 2 entries', 'Wrong date: a and 1 more']], 'a fix says what is wrong with what');
// a task (owner, 27 Dec 2026): to the person it is given to; what they report, to the admin who gave it; each morning, their own late ones
fresh();
const job = rec('N', id('owner'), { t: 'Buy the pump', status: 'tobuy', who: id('mary'), whoN: 'Mary', due: '2026-11-02' });
sync(owner, [job]);
assert.deepStrictEqual([to('tok-mary-11111111111111111').map(d => [d.title, d.body, d.url]), to('tok-owner-2222222222222222')], [[['Owner gave you a task', 'Buy the pump\nBy 2 November 2026', `/?go=${encodeURIComponent('task:' + job.id)}`]], []]);
fresh();
sync(owner, [{ ...job, u: Date.now(), d: { ...job.d, next: 'Call them' } }]);
assert.strictEqual(sends().length, 0, 'an edit that leaves it with her says nothing');
sync(mary, [rec('H', id('mary'), { task: job.id, text: 'They have none left', said: 'stuck' })]);
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [d.title, d.body]), [['Mary is stuck on a task', 'Buy the pump: They have none left']]);
fresh();
gas.morningPush_();
assert.ok(/^Good morning: 1 thing/.test(to('tok-mary-11111111111111111')[0].title) && /Buy the pump/.test(to('tok-mary-11111111111111111')[0].body), 'her morning names only her late task');
sync(owner, [{ ...job, u: Date.now() + 5, d: { ...job.d, deleted: stamp() } }]);
gas.props.PUSH_COUNT = dayCount;

/* ---------- at any hour (owner, 9 Nov 2026: "24/7"); at most 6 a day ---------- */
const keepCount = gas.props.PUSH_COUNT; // the night checks leave the day's counts as they were
fresh();
gas.clock.hour = 22;
sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: 'Late question' })]);
assert.strictEqual(sends().length, 1, 'sent at 10 pm');
gas.clock.hour = 3;
sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: 'Night question' })]);
assert.strictEqual(sends().length, 2, 'and at 3 am');
gas.clock.hour = 10;
gas.props.PUSH_COUNT = '{}';
fresh();
for (let i = 0; i < 8; i += 1) sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: `Question ${i}` })]);
assert.strictEqual(to('tok-mary-11111111111111111').length, 8, 'a busy day: every question arrives');

/* ---------- large payments, several at once, and what each person chose (owner, 23 Dec 2026) ---------- */
post({ op: 'saveUser', token: owner, user: { name: 'Second', username: 'second', role: 'admin', password: 'second-pass' } });
const second = post({ op: 'login', username: 'second', password: 'second-pass' }).token, secondPhone = 'tok-second-4444444444444444';
assert.ok(post({ op: 'pushToken', token: second, fcm: secondPhone, device: 'iPhone' }).ok);
const big = (o = {}) => rec('E', post({ op: 'users', token: owner }).users.find(u => u.username === 'second').id, { cur: 'USD', amount: 45000, paidTo: 'Sample Worker', reason: 'Day work', at: '2026-11-01T10:00', by: 'Second', ...o });
fresh();
const bigOne = big();
sync(second, [bigOne, big({ amount: 4999 }), big({ cur: 'SSP', amount: 45000, rate: 7800 })]);
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [d.title, d.body, d.url]), [['Large payment: $45,000', 'Sample Worker · Day work · entered by Second', `/?go=${encodeURIComponent(`E:${bigOne.id}`)}`]], 'a payment worth $5,000 or more: the other admins, not SSP 45,000');
assert.deepStrictEqual([to(secondPhone), to('tok-mary-11111111111111111')], [[], []], 'not the one who entered it, nor office managers');
fresh();
sync(second, [big(), big({ amount: 60000 }), big({ amount: 90000 }), big({ amount: 45000 })]);
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [d.title, d.body]), [['4 large payments: about $240,000', 'Entered by Second: Sample Worker $45,000, Sample Worker $60,000, Sample Worker $90,000…']], 'several day wages in dollars would be one alert, not eight');
fresh();
sync(mary, [1, 2, 3].map(i => rec('C', id('mary'), { kind: 'E', target: pay.id, before: { reason: 'Cement' }, after: { reason: `Cement ${i}` }, text: `Reason: Cement → Cement ${i}`, by: 'Mary', at: '2026-11-03T10:00', status: 'waiting' })));
assert.deepStrictEqual(to(secondPhone).map(d => d.title), ['Mary sent 3 changes to approve'], 'several changes sent together: one notification');
assert.deepStrictEqual(post({ op: 'pushPrefs', token: owner, off: ['money', 'nonsense'], hide: true }).prefs, { off: ['money'], hide: true }, 'each person chooses');
fresh();
sync(second, [big()]);
assert.deepStrictEqual(to('tok-owner-2222222222222222'), [], 'a kind switched off is not sent');
sync(mary, [rec('Q', id('mary'), { to: 'admins', text: 'Pay Sample Worker $300?' })]);
assert.deepStrictEqual([to('tok-owner-2222222222222222'), to(secondPhone)].map(l => l.map(d => [d.title, d.body])), [[['A question or an answer', 'Open Brookfield to see it.']], [['Mary has a question', 'Pay Sample Worker $300?']]], 'details hidden from the lock screen for the one who chose so');
assert.deepStrictEqual([post({ op: 'pushStatus', token: owner }).prefs, post({ op: 'pushStatus', token: mary }).prefs], [{ off: ['money'], hide: true }, {}], 'and the app shows each their own choice');
post({ op: 'pushPrefs', token: owner, off: [], hide: false });

/* ---------- the evening ---------- */
assert.deepStrictEqual(gas.triggers.filter(t => t.fn === 'eveningPush').map(t => [t.hour, t.zone]), [[19, 'Africa/Juba']], 'one evening trigger, by Juba time, made when an admin\'s phone registered');
const juba = new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
sync(owner, [rec('E', id('owner'), { cur: 'SSP', amount: 35000, rate: 7800, paidTo: 'Sample Helper', reason: 'Day work', at: `${juba}T09:00` }), rec('E', id('owner'), { cur: 'USD', amount: 120.5, paidTo: 'Sample Hardware', reason: 'Nails', at: `${juba}T10:00` })]);
fresh();
gas.eveningPush();
assert.deepStrictEqual([to('tok-owner-2222222222222222').map(d => [d.title, d.body]), to('tok-mary-11111111111111111')], [[['Today: $120.50 and SSP 35,000 spent', '2 payments. Largest: $120.50 to Sample Hardware for Nails.']], []], 'admins get the day in one line; never office managers');

/* ---------- a test from Settings; phones that left ---------- */
fresh();
assert.deepStrictEqual(post({ op: 'pushTest', token: mary }), { ok: true, sent: 1, phones: 1 }, 'a test reaches her phone even past the day\'s limit');
assert.match(post({ op: 'pushTest', token: store }).error, /^No phone of yours is registered yet/, 'someone with no phone registered is told so');
const usual2 = gas.fetchReply.fn;
gas.fetchReply.fn = req => (/messages:send$/.test(req.url) ? [403, { error: { code: 403, message: 'Firebase Cloud Messaging API has not been used in project 123 before or it is disabled.', status: 'PERMISSION_DENIED' } }] : usual2(req));
assert.deepStrictEqual(post({ op: 'pushTest', token: mary }), { ok: false, error: 'Google did not deliver it: Firebase Cloud Messaging API has not been used in project 123 before or it is disabled.' }, 'Google refusing is reported in its own words, not as "no phone registered" (owner, 9 Nov 2026)');
assert.ok(tab().some(x => x[0] === 'tok-mary-11111111111111111'), 'and her phone is kept: it was Google, not the phone');
gas.fetchReply.fn = usual2;
let st = post({ op: 'pushStatus', token: mary });
assert.deepStrictEqual([st.set, st.mine.map(m => m.device), st.all], [true, ['Android'], undefined], 'the status: on, her phones, not the company count (admins only)');
st = post({ op: 'pushStatus', token: owner });
assert.deepStrictEqual([st.mine.length, st.all], [1, 3], 'an admin sees how many phones the company has');
assert.strictEqual(post({ op: 'pushStatus', fcm: 'x' }).ok, false, 'only someone signed in asks');
post({ op: 'pushToken', token: owner, fcm: 'gone-owner-333333333333333', device: 'Old phone' });
fresh();
post({ op: 'pushTest', token: owner });
assert.ok(!tab().some(x => String(x[0]).startsWith('gone')), 'a phone Google no longer knows is forgotten');
assert.ok(tab().some(x => x[0] === 'tok-owner-2222222222222222'), 'the others stay');

/* ---------- the morning ---------- */
fresh();
gas.morningEmail();
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [/^Good morning: \d+ things? to see to$/.test(d.title), d.body.length > 5, d.tag]), [[true, true, 'morning']], 'admins get one morning line: how many things, and the first');
assert.deepStrictEqual(to('tok-mary-11111111111111111'), [], 'office managers do not');

/* ---------- a phone that was signed out hears nothing more (security review, 23 Dec 2026) ---------- */
// every way of signing out ends the session, and a phone is only told anything while the session that registered it stands
gas.props.PUSH_COUNT = '{}';
const signIn = (username, password, device) => post({ op: 'login', username, password, device }).token;
const register = (token, fcm, device) => assert.ok(post({ op: 'pushToken', token, fcm, device }).ok);
const hears = (fcm, who = 'mary') => { fresh(); sync(owner, [rec('Q', id('owner'), { to: id(who), text: 'Are you there?' })]); return to(fcm).length; };
const lost = 'tok-lost-55555555555555555', lostTok = signIn('mary', 'mary-pass1', 'Lost phone');
register(lostTok, lost, 'Lost phone');
assert.strictEqual(hears(lost), 1, 'signed in: it is told');
const away = post({ op: 'devices', token: mary }).devices.find(d => d.device === 'Lost phone');
assert.ok(post({ op: 'endDevice', token: mary, id: away.id }).ok);
assert.deepStrictEqual([hears(lost), to('tok-mary-11111111111111111').length], [0, 1], 'signed out from the list: silent, her other phone still told');
assert.deepStrictEqual(post({ op: 'pushStatus', token: mary }).mine.map(m => [m.device, m.here]), [['Android', true]], 'and it is off her list of phones');
const left = 'tok-left-66666666666666666', leftTok = signIn('mary', 'mary-pass1', 'Shared phone');
register(leftTok, left, 'Shared phone');
post({ op: 'logout', token: leftTok });
assert.strictEqual(hears(left), 0, 'signed out on the phone itself: silent');
assert.strictEqual(post({ op: 'pushTest', token: mary }).phones, 1, 'a test does not reach it either');
const aged = 'tok-aged-77777777777777777', agedTok = signIn('mary', 'mary-pass1', 'Old phone');
register(agedTok, aged, 'Old phone');
const sessions = gas.ss.getSheetByName('_sessions'), seenCol = sessions.grid[0].indexOf('seen'), devCol = sessions.grid[0].indexOf('device');
sessions.grid.find(g => g[devCol] === 'Old phone')[seenCol] = String(Date.now() - 400 * 864e5);
assert.strictEqual(hears(aged), 0, 'a sign-in that ended by age: silent');
const viaCol = sessions.grid[0].indexOf('via'), pc = 'tok-pc-101010101010101010', pcTok = signIn('mary', 'mary-pass1', 'Desk computer');
register(pcTok, pc, 'Desk computer');
const pcRow = sessions.grid.find(g => g[devCol] === 'Desk computer');
pcRow[viaCol] = 'qr'; pcRow[seenCol] = String(Date.now() - 29 * 864e5);
assert.strictEqual(hears(pc), 1, 'a computer linked with the phone, last used 29 days ago: still told');
pcRow[seenCol] = String(Date.now() - 31 * 864e5);
assert.strictEqual(hears(pc), 0, 'after 30 days its sign-in has ended: silent');
// phones registered before script 29 have no session on their row: told for eight days, by when the app has registered them again
const push = gas.ss.getSheetByName('_push'), oldRow = (fcm, days) => push.grid.push([fcm, id('mary'), 'Before 29', String(Date.now() - 60 * 864e5), String(Date.now() - days * 864e5)]);
oldRow('tok-before-8888888888888888', 7); oldRow('tok-before-9999999999999999', 9);
push.grid[0].length = 5; // the header as version 28 wrote it
assert.deepStrictEqual([hears('tok-before-8888888888888888'), hears('tok-before-9999999999999999')], [1, 0], 'a row without a session: while it is fresh');
register(mary, 'tok-mary-11111111111111111', 'Android');
assert.strictEqual(hears('tok-before-8888888888888888'), 1, 'another phone registering does not lose it');
assert.ok(push.grid[0].includes('sess'), 'the new column is added');
const mPhone = post({ op: 'users', token: owner }).users.find(u => u.username === 'mary');
post({ op: 'saveUser', token: owner, user: { ...mPhone, password: 'mary-pass2' } });
assert.deepStrictEqual([hears('tok-mary-11111111111111111'), hears('tok-before-8888888888888888')], [0, 0], 'a password an admin reset: every phone of hers is silent, also the old rows');
const mary2 = signIn('mary', 'mary-pass2', 'Android');
register(mary2, 'tok-mary-11111111111111111', 'Android');
assert.strictEqual(hears('tok-mary-11111111111111111'), 1, 'signed in again on the same phone: told again');
assert.strictEqual(push.grid.slice(1).filter(g => ['tok-lost', 'tok-left', 'tok-aged'].some(x => String(g[0]).startsWith(x))).length, 0, 'the dead rows are gone');

/* ---------- nobody can flood or silence a phone, nor write on it at length ---------- */
gas.props.PUSH_COUNT = '{}';
fresh();
sync(mary2, Array.from({ length: 60 }, (_, i) => rec('Q', id('mary'), { to: 'admins', text: `Question ${i + 1}` })));
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [d.title, d.url]), [['Mary sent you 60 messages', '/?go=bell']], '60 questions in one sync: one notification');
assert.match(to('tok-owner-2222222222222222')[0].body, /^Question 1 · Question 2 · /);
const threadA = rec('Q', id('owner'), { to: id('mary'), text: 'Two answers, please' });
sync(owner, [threadA]);
fresh();
sync(mary2, [rec('Q', id('mary'), { re: threadA.id, text: 'First' }), rec('Q', id('mary'), { re: threadA.id, text: 'Second' })]);
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => [d.title, d.body, d.url]), [['Mary sent you 2 messages', 'First · Second', `/?go=${encodeURIComponent(`thread:${threadA.id}`)}`]], 'all in one conversation: it opens that one');
for (let i = 0; i < 70; i += 1) sync(mary2, [rec('Q', id('mary'), { to: 'admins', text: `Again ${i}` })]);
fresh();
sync(store, [rec('Q', id('store1'), { to: 'admins', text: 'The gate is open' })]);
assert.deepStrictEqual(to('tok-owner-2222222222222222').map(d => d.body), ['The gate is open'], 'one login past its limit does not silence the others');
gas.props.PUSH_COUNT = '{}';
const asked = [[{ k: 'T', id: 'T-T-1', what: 'Cash to Bank $90,000' }], [{ k: 'E', id: pay.id, what: 'Sample payment' }, { k: 'X', id: 'X-T-1', what: '$70,000 changed to SSP' }], [{ k: 'R', id: 'R-T-1', what: 'Received $90,000 from Sample Client' }, { k: 'T', id: 'T-T-1', what: 'Cash to Bank $90,000' }]];
assert.deepStrictEqual(asked.map(about => { fresh(); sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: 'What is this?', about })]); return to('tok-mary-11111111111111111').map(d => d.body)[0]; }),
  ['What is this?\nAbout: Cash and bank', 'What is this?\nAbout: Dollars and pounds and 1 more', 'What is this?\nAbout: Money received and 1 more'], 'moves of money are named without their amount, wherever they stand in the list');
const abouts = tok => sync(tok).pull.filter(p => p.k === 'Q').map(p => JSON.stringify(p.d.about)).join(' ');
assert.ok(/Cash and bank/.test(abouts(mary2)) && /Sample payment/.test(abouts(mary2)) && !/90,000|70,000/.test(abouts(mary2)), 'nor does her phone hold the amount in the conversation');
assert.ok(/90,000/.test(abouts(owner)), 'an admin still sees it');

/* ---------- what staff paid employees: the admins, in plain words (owner, 23 Dec 2026) ---------- */
gas.props.PUSH_COUNT = '{}';
const second2 = () => to(secondPhone).map(d => [d.title, d.body, d.url]);
const wage = (tok, uid, list) => { fresh(); const rs = list.map(o => rec('E', uid, { cur: 'USD', amount: 400, paidTo: 'Sample Worker', reason: 'Salary', at: '2026-11-01T10:00', worker: 'W-T-1', pay: 'salary', month: '2026-10', ...o })); sync(tok, rs); return rs; };
const [one] = wage(mary2, id('mary'), [{}]);
assert.deepStrictEqual(second2(), [['Mary paid Sample Worker’s salary', 'October 2026 · $400', `/?go=${encodeURIComponent(`E:${one.id}`)}`]], 'a salary: who paid whom, for which month, how much');
assert.deepStrictEqual([to('tok-owner-2222222222222222').length, to('tok-mary-11111111111111111').length], [1, 0], 'both admins, not the one who paid');
wage(mary2, id('mary'), [{ pay: 'advance', month: undefined, cur: 'SSP', amount: 50000, rate: 7800 }]);
assert.deepStrictEqual(second2().map(x => x.slice(0, 2)), [['Mary gave Sample Worker an advance', 'SSP 50,000 · comes off the next salary']]);
wage(mary2, id('mary'), [{ pay: 'advance', month: undefined, repay: 50 }]);
assert.strictEqual(second2()[0][1], '$400 · comes off the salary a little each month', 'an advance with a plan says so');
wage(mary2, id('mary'), [{ pay: 'settlement', month: undefined }]);
assert.deepStrictEqual(second2().map(x => x.slice(0, 2)), [['Mary paid Sample Worker’s final settlement', '$400']]);
wage(mary2, id('mary'), [{}, { paidTo: 'Sample Helper', amount: 300 }, { paidTo: 'Sample Driver', cur: 'SSP', amount: 900000, rate: 7800 }]);
assert.deepStrictEqual(second2(), [['Mary paid 3 salaries', 'Sample Worker $400, Sample Helper $300, Sample Driver SSP 900,000', '/?go=review']], 'several: one notification');
wage(mary2, id('mary'), [{}, { pay: 'advance', month: undefined }]);
assert.strictEqual(second2()[0][0], 'Mary made 2 payments to employees');
wage(owner, id('owner'), [{}]);
assert.deepStrictEqual(sends(), [], 'an admin paying a salary tells nobody');
fresh();
const worker = rec('W', id('mary'), { name: 'Sample Person', phone: '', job: 'Mason', site: '', wage: 400, cur: 'USD', start: '2026-09-01', idNo: '', status: 'active', by: 'Mary' });
sync(mary2, [worker]);
fresh();
sync(mary2, [rec('C', id('mary'), { kind: 'W', target: worker.id, before: {}, after: { clearedTo: '2026-10-30' }, text: 'Salary cleared up to', by: 'Mary', at: '2026-11-03T10:00', status: 'waiting' })]);
assert.deepStrictEqual(second2(), [['Mary wants to mark a salary as paid', 'Sample Person, up to 30 October 2026. No payment was recorded.', '/?go=approvals']], 'a clearing request says what it is, and that no money was recorded');

const bag = rec('M', id('owner'), { name: 'Sample cement', unit: 'bag', price: 12 });
sync(owner, [bag]);
fresh();
sync(mary2, [1, 2, 3].map(q => rec('O', id('mary'), { kind: 'damage', date: '2026-11-03', lines: [{ m: bag.id, qty: q }], by: 'Mary' })));
assert.deepStrictEqual(second2(), [['3 warehouse entries to look at', 'Goods damaged or lost · Goods damaged or lost · Goods damaged or lost', '/?go=review']], 'three goods records: one notification');

/* ---------- a long invoice number cannot write a message ---------- */
const client = rec('K', id('mary'), { name: 'Sample Client', phone: '', by: 'Mary' });
fresh();
const inv = rec('I', id('mary'), { type: 'quote', no: `QT-${'9'.repeat(6000)}`, client: client.id, date: '2026-11-03', cur: 'USD', items: [{ t: 'Sample item', qty: 1, price: 5 }], ok: 'waiting', by: 'Mary' });
sync(mary2, [client, inv]);
assert.deepStrictEqual(second2().map(x => x.slice(0, 2)), [['Mary asks for a lower price', `On QT-${'9'.repeat(26)}…. It waits for your approval.`]]);
assert.ok(sends().every(m => JSON.stringify(m).length < 4000), 'far under what Google takes');

/* ---------- a closed login gets nothing ---------- */
const m = post({ op: 'users', token: owner }).users.find(u => u.username === 'mary');
post({ op: 'saveUser', token: owner, user: { ...m, active: false } });
fresh();
gas.props.PUSH_COUNT = '{}';
sync(owner, [rec('Q', id('owner'), { to: id('mary'), text: 'Still there?' })]);
assert.deepStrictEqual(to('tok-mary-11111111111111111'), [], "a closed login's phone hears nothing");

/* ---------- the phone's side: what a tapped notification may open, and what the service worker shows (src/golink.js, src/sw.js) ---------- */
const vm = require('vm'), srcOf = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const page = vm.createContext({ URLSearchParams });
vm.runInContext(`${srcOf('golink.js').match(/^const GO_RE = .*$/m)[0]}\n${srcOf('golink.js').match(/^const goFrom = .*$/m)[0]}\nglobalThis.goFrom = goFrom;`, page);
['approvals', 'review', 'today', 'bell', 'thread:Q-OW1-0001', 'E:E-OW1-0001', 'I:I-1', 'D:D-1', 'O:O-1'].forEach(t => assert.strictEqual(page.goFrom(`?go=${encodeURIComponent(t)}`), t));
['javascript:alert(1)', 'E:<script>', 'E:E-1" onclick="x', 'undoChange:C-1', 'decide:C-1', 'W:W-1', 'E:', 'thread:', '', 'E:E-1\n', '//evil.invalid', `E:${'9'.repeat(81)}`].forEach(t => assert.strictEqual(page.goFrom(`?go=${encodeURIComponent(t)}`), 'bell', `only the bell for ${t}`));
assert.strictEqual(page.goFrom('?bell=1'), 'bell');
assert.strictEqual(page.goFrom('?v=abc&apk=2'), '', 'any other address asks for nothing');
const phone = (wins = [], shown = []) => {
  const on = {}, did = { shown: [], opened: [], waits: [] }, self = { addEventListener: (k, f) => { on[k] = f; }, navigator: {}, registration: { scope: 'https://app.example/', getNotifications: async () => shown, showNotification: async (title, o) => { did.shown.push({ title, ...o }); } }, clients: { matchAll: async () => wins, openWindow: async u => { did.opened.push(u); } } };
  vm.runInContext(srcOf('sw.js'), vm.createContext({ self, URL, Promise, Date, caches: {}, Request: class {}, Response: class {}, fetch: async () => ({}) }));
  return { did, fire: async (k, e) => { let w; on[k]({ ...e, waitUntil: x => { w = x; } }); await w; } };
};
const win = focused => { const w = { url: 'https://app.example/', focused, got: [], front: 0, postMessage: m => w.got.push(m), focus: async () => { w.front++; } }; return w; };
(async () => {
  const msg = { title: 'Mary asks', body: 'Which site?', tag: 'thread:Q-1', url: '/?go=thread%3AQ-1' }, push = { data: { json: () => ({ data: msg }) } };
  let p = phone(); await p.fire('push', push);
  assert.ok(p.did.shown[0].renotify && !p.did.shown[0].silent && p.did.shown[0].tag === 'thread:Q-1' && p.did.shown[0].badge === 'badge.png', 'a new one sounds');
  p = phone([], [{ title: msg.title, body: msg.body }]); await p.fire('push', push);
  assert.ok(!p.did.shown[0].renotify && p.did.shown[0].silent, 'the same words again make no sound');
  const open = win(true); p = phone([open]); await p.fire('push', push);
  assert.ok(p.did.shown[0].silent && open.got[0].sync, 'the open app is told to fetch it, without a sound');
  const tap = url => ({ notification: { data: { url }, close() {} } }), back = win(false);
  p = phone([back]); await p.fire('notificationclick', tap(msg.url));
  assert.deepStrictEqual([JSON.stringify(back.got), back.front, p.did.opened.length], ['[{"go":"?go=thread%3AQ-1"}]', 1, 0], 'a tap goes to the open app');
  p = phone(); await p.fire('notificationclick', tap('https://evil.invalid/?go=review'));
  assert.deepStrictEqual(p.did.opened, ['https://app.example/?go=review'], 'never to another address');
  console.log('Phone notifications: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
