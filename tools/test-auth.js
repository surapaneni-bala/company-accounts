// Logins and roles: runs the real apps-script/Code.gs on fake Google services.
// Usage: node tools/test-auth.js
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('./fake-gas');

const code = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');
const gas = loadGas(code);
gas.setup();
const key = gas.props.KEY;
const post = body => JSON.parse(gas.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
const get = () => JSON.parse(gas.doGet().getContent());
const tab = name => gas.ss.getSheetByName(name);

// the company as it is today: settings with the company password (hashed the way the app does it)
const appHash = (salt, pw) => crypto.createHash('sha256').update(salt + '|' + pw).digest('hex');
const settings = { id: 'settings', k: 'S', u: 1, d: { company: 'Test Builders', pass: { salt: 'abc', hash: appHash('abc', 'company-pw') } } };
const exp = (id, u, extra = {}) => ({ id, k: 'E', u, d: { id, cur: 'USD', amount: 50, paidTo: 'Shop', reason: 'Nails', location: '', project: '', mode: 'Cash', at: '2026-10-08T09:00', by: 'Someone', createdAt: '2026-10-08T09:00:00', ...extra } });
const old = exp('E-OLD-0001', 2);
const income = { id: 'R-OLD-0001', k: 'R', u: 3, d: { id: 'R-OLD-0001', cur: 'USD', amount: 900, project: '', mode: 'Bank', note: '', at: '2026-10-08T10:00', by: 'Owner', createdAt: '2026-10-08T10:00:00' } };
let res = post({ key, since: 0, push: [settings, old, income] });
assert.ok(res.ok, res.error);

/* ---------- before logins: everything works exactly as before ---------- */
assert.deepStrictEqual([get().version, get().logins, get().required], [34, false, false]);
res = post({ key, since: 0, push: [] });
assert.strictEqual(res.pull.length, 3, 'company code still gives everything');
assert.deepStrictEqual([res.logins, res.me, res.refused], [false, null, []]);
assert.strictEqual(post({ op: 'login', username: 'owner', password: 'whatever1' }).ok, false, 'no logins yet');

/* ---------- the owner sets up logins with a one-time code that only appears inside the Google Sheet ---------- */
const setupCode = gas.props.SETUP_CODE;
assert.match(setupCode, /^[0-9A-F]{8}$/, 'a sync without logins prepares the setup code');
const readMe = () => tab('Read me').grid.map(r => r[0]).join('\n');
assert.ok(readMe().includes(setupCode), 'it is written in the Read me tab, which only the sheet owner can open');
assert.ok(!JSON.stringify(post({ key, since: 0, push: [] })).includes(setupCode) && !JSON.stringify(get()).includes(setupCode), 'and is never sent to phones');
const setup = (code, extra = {}) => post({ op: 'setup', key, setupCode: code, name: 'Owner', username: 'Owner', newPassword: 'owner-pass', ...extra });
// someone with only the company code changes the company password, then tries to become the first admin
post({ key, since: 0, push: [{ ...settings, u: 1.5, d: { ...settings.d, pass: { salt: 'x', hash: appHash('x', 'attacker') } } }] });
assert.strictEqual(post({ op: 'setup', key, password: 'attacker', name: 'Eve', username: 'eve', newPassword: 'eve-pass1' }).ok, false, 'the company password is not enough');
assert.strictEqual(setup('WRONG123').ok, false, 'wrong setup code');
assert.strictEqual(post({ op: 'setup', key: 'WRONGKEY', setupCode, name: 'Owner', username: 'owner', newPassword: 'owner-pass' }).ok, false, 'wrong company code');
assert.strictEqual(setup(setupCode, { newPassword: 'short7c' }).ok, false, 'passwords need 8 characters');
res = setup(setupCode.toLowerCase());
assert.ok(res.ok, res.error);
assert.ok(!gas.props.SETUP_CODE && !readMe().includes(setupCode), 'the setup code is used up');
assert.deepStrictEqual([res.me.username, res.me.role, res.me.name], ['owner', 'admin', 'Owner']);
assert.ok(res.me.lastLogin > 0, 'setting up counts as signing in');
const ownerTok = res.token;
assert.match(ownerTok, /^[0-9a-f]{64}$/);
assert.strictEqual(setup(setupCode, { username: 'other' }).ok, false, 'setup only works once');
assert.strictEqual(get().logins, true);
assert.strictEqual(post({ key, since: 0, push: [] }).logins, true, 'phones without a login learn that logins exist');
const ownerId = res.me.id;

// passwords and tokens are stored only as hashes, in hidden tabs
assert.ok(tab('_users').hidden && tab('_sessions').hidden);
const sheetText = JSON.stringify(gas.dump());
assert.ok(!sheetText.includes('owner-pass') && !sheetText.includes(ownerTok), 'no plain passwords or tokens in the sheet');

/* ---------- admins add logins ---------- */
const saveUser = (tok, user) => post({ op: 'saveUser', token: tok, user });
res = saveUser(ownerTok, { name: 'Managing Director', username: 'md', role: 'admin', password: 'md-pass1' });
assert.ok(res.ok, res.error);
assert.ok(saveUser(ownerTok, { name: 'Mary', username: 'mary', role: 'manager', password: 'mary-pass' }).ok);
res = saveUser(ownerTok, { name: 'Store Keeper', username: 'store1', role: 'store', password: 'store-pass' });
assert.ok(res.ok, res.error);
assert.deepStrictEqual(res.users.map(u => u.username).sort(), ['mary', 'md', 'owner', 'store1']);
assert.ok(res.users.every(u => !('hash' in u) && !('salt' in u)), 'password hashes never leave the sheet');
assert.strictEqual(saveUser(ownerTok, { name: 'X', username: 'Mary', role: 'store', password: 'xxxxxxxx' }).ok, false, 'usernames are unique (any case)');
assert.strictEqual(saveUser(ownerTok, { name: 'X', username: 'x y', role: 'store', password: 'xxxxxxxx' }).ok, false, 'no spaces in usernames');
assert.strictEqual(saveUser(ownerTok, { name: 'X', username: 'boss', role: 'king', password: 'xxxxxxxx' }).ok, false, 'unknown role');
assert.strictEqual(saveUser(ownerTok, { name: 'X', username: 'newbie', role: 'store' }).ok, false, 'a new login needs a password');

const login = (username, password) => post({ op: 'login', username, password, device: 'TEST' });
const maryTok = login('mary', 'mary-pass').token;
const storeRes = login(' STORE1 ', 'store-pass');
assert.ok(storeRes.ok, 'usernames ignore case and spaces');
const storeTok = storeRes.token, storeId = storeRes.me.id;
const mdTok = login('md', 'md-pass1').token;
const mdId = post({ op: 'users', token: ownerTok }).users.find(u => u.username === 'md').id;
assert.ok(maryTok && mdTok);
assert.strictEqual(saveUser(maryTok, { name: 'Y', username: 'yy', role: 'admin', password: 'yyyyyyyy' }).ok, false, 'only admins give logins');
assert.strictEqual(saveUser(storeTok, { name: 'Y', username: 'yy', role: 'admin', password: 'yyyyyyyy' }).ok, false);
assert.ok(saveUser(mdTok, { name: 'Driver Test', username: 'driver', role: 'store', password: 'drive-pass' }).ok, 'the second admin can give logins too');
assert.strictEqual(post({ op: 'users', token: maryTok }).ok, false, 'only admins see the login list');

/* ---------- wrong passwords lock the login for a while ---------- */
const WRONG = 'Wrong username or password. After 5 wrong tries, wait 15 minutes.';
assert.strictEqual(login('mary', 'nope').error, WRONG);
assert.strictEqual(login('nobody', 'nope').error, WRONG, 'same message for unknown names');
for (let i = 0; i < 4; i++) login('mary', 'nope');
res = login('mary', 'mary-pass');
assert.deepStrictEqual([res.ok, res.error], [false, WRONG], 'locked after 5 wrong tries — and the message gives nothing away');
// an admin resetting the password unlocks it
const maryId = post({ op: 'users', token: ownerTok }).users.find(u => u.username === 'mary').id;
assert.ok(saveUser(ownerTok, { id: maryId, password: 'mary-new1' }).ok);
assert.strictEqual(post({ token: maryTok, since: 0, push: [] }).code, 'LOGIN', 'a reset signs the person out everywhere');
let mary2 = login('mary', 'mary-new1').token;
assert.ok(mary2);

/* ---------- store keeper: own entries only, no company money ---------- */
const mine = exp('E-SK1-0001', 10, { uid: storeId, by: 'Store Keeper' });
const logMine = { id: 'L-SK1-a', k: 'L', u: 10, d: { lid: 'L-SK1-a', at: '2026-10-08T11:00:00', action: 'Note', id: 'E-SK1-0001', text: 'x', by: 'Store Keeper', uid: storeId } };
res = post({ token: storeTok, since: 0, push: [mine, logMine] });
assert.ok(res.ok, res.error);
assert.deepStrictEqual(res.refused, []);
assert.deepStrictEqual(res.pull.map(p => p.id).sort(), ['E-SK1-0001', 'L-SK1-a', 'settings'], 'only own entries + the company name');
assert.deepStrictEqual(res.pull.find(p => p.k === 'S').d, { company: 'Test Builders' }, 'no company password');
assert.strictEqual(res.me.role, 'store');
res = post({ token: storeTok, since: 0, push: [
  exp('E-SK1-0002', 11, { uid: ownerId }),                 // pretending to be someone else
  { ...old, u: 12, d: { ...old.d, amount: 1 } },            // changing someone else's entry
  { ...settings, u: 13, d: { ...settings.d, company: 'Hacked' } },
  { ...income, u: 14, d: { ...income.d, uid: storeId } },   // money received is not theirs to add
  { ...mine, u: 15, d: { ...mine.d, deleted: '2026-10-08T12:00:00' } }, // deleting
] });
assert.deepStrictEqual(res.refused.sort(), ['E-OLD-0001', 'E-SK1-0002', 'R-OLD-0001', 'settings', 'E-SK1-0001'].sort());
res = post({ key, since: 0, push: [] });
assert.strictEqual(res.pull.find(p => p.id === 'E-OLD-0001').d.amount, 50, 'nothing refused was saved');
assert.strictEqual(res.pull.find(p => p.k === 'S').d.company, 'Test Builders');
assert.deepStrictEqual(post({ token: storeTok, since: 0, push: [{ ...mine, u: 16, d: { ...mine.d, amount: 55 } }] }).refused, ['E-SK1-0001'], 'corrections go through the office');

/* ---------- what the security review found (8 Oct 2026): each one must stay closed ---------- */
const sk = (id, u, extra = {}) => exp(id, u, { uid: storeId, ...extra });
// a record without a date (or with junk fields) is refused, so it can't break the tabs on every later change
res = post({ token: storeTok, since: 0, push: [{ id: 'E-SK1-BAD', k: 'E', u: 50, d: { id: 'E-SK1-BAD', uid: storeId } }, { ...sk('E-SK1-BAD2', 50), d: { ...sk('E-SK1-BAD2', 50).d, amount: '5' } }] });
assert.deepStrictEqual(res.refused.sort(), ['E-SK1-BAD', 'E-SK1-BAD2']);
assert.ok(post({ key, since: 0, push: [exp('E-OLD-0002', 51)] }).ok, 'the sheet keeps working');
// a record never changes kind (an expense turned into a log line would drop out of the totals)
assert.deepStrictEqual(post({ token: storeTok, since: 0, push: [{ id: 'E-SK1-0001', k: 'L', u: 52, d: { lid: 'E-SK1-0001', text: 'x', at: '2026-10-08T12:00:00', uid: storeId } }] }).refused, ['E-SK1-0001']);
// ids like "constructor" can't crash the merge
assert.deepStrictEqual(post({ token: storeTok, since: 0, push: [sk('constructor', 53, { id: 'constructor' }), sk('__proto__', 53, { id: '__proto__' })] }).ok, true);
// non-admins can't sign entries as someone else
post({ token: storeTok, since: 0, push: [sk('E-SK1-0010', 54, { by: 'Owner' })] });
assert.strictEqual(post({ key, since: 0, push: [] }).pull.find(p => p.id === 'E-SK1-0010').d.by, 'Store Keeper', 'author comes from the login');
// a copy stamped far in the future can't block an admin's later correction
post({ token: storeTok, since: 0, push: [sk('E-SK1-0011', 9e15)] });
post({ token: ownerTok, since: 0, push: [{ ...sk('E-SK1-0011', Date.now() + 1000), d: { ...sk('E-SK1-0011', 0).d, amount: 1 } }] });
assert.strictEqual(post({ key, since: 0, push: [] }).pull.find(p => p.id === 'E-SK1-0011').d.amount, 1);
// at most 200 records at once, and no giant records, from non-admins
res = post({ token: storeTok, since: 0, push: Array.from({ length: 205 }, (_, i) => sk('E-SK1-M' + i, 60)) });
assert.strictEqual(res.refused.length, 5, 'only the first 200 are taken; the app sends the rest next time');
assert.deepStrictEqual(post({ token: storeTok, since: 0, push: [sk('E-SK1-BIG', 61, { reason: 'x'.repeat(6000) })] }).refused, ['E-SK1-BIG']);

/* ---------- record ids are plain letters, digits and dashes (they end up inside the app's pages) ---------- */
const evil = 'E-X"><img src=x onerror=alert(1)>';
res = post({ token: storeTok, since: 0, push: [exp(evil, 40, { uid: storeId }), { ...exp('E-SK1-0009', 41, { uid: storeId }), d: { ...exp('E-SK1-0009', 41, { uid: storeId }).d, id: 'E-OTHER-1' } }] });
assert.deepStrictEqual(res.refused.sort(), ['E-SK1-0009', evil].sort(), 'odd ids, or an id that differs inside the record, are refused');
assert.ok(!post({ key, since: 0, push: [] }).pull.some(p => p.id === evil || p.id === 'E-SK1-0009'), 'and never stored');

/* ---------- office manager: runs staff and salaries but never sees the company's money; her edits wait for approval ---------- */
post({ token: ownerTok, since: 0, push: [{ id: 'P-OW1-0001', k: 'P', u: 19, d: { id: 'P-OW1-0001', name: 'Warehouse', value: 1000, valueCur: 'USD' } }] });
res = post({ token: mary2, since: 0, push: [] });
const everything = post({ key, since: 0, push: [] }).pull;
const notHers = e => e && e.k === 'E' && e.d.uid !== maryId && !e.d.worker && !e.d.regular; // her expenses are her own (12 Oct 2026)
const byId = new Map(everything.map(p => [p.id, p]));
const money = p => ['R', 'T'].includes(p.k) || (p.k === 'C' && ['R', 'T'].includes(p.d.kind)) || (p.k === 'F' && /^[RT]-/.test(p.d.for)) || (p.k === 'L' && p.d.uid !== maryId)
  || notHers(p) || (p.k === 'F' && notHers(byId.get(p.d.for))) || (p.k === 'C' && notHers(byId.get(p.d.target)));
assert.ok(everything.some(notHers), 'there are expenses others entered');
assert.deepStrictEqual(res.pull.map(p => p.id).sort(), everything.filter(p => !money(p)).map(p => p.id).sort(), 'she sees every record except the money and the expenses others entered');
assert.ok(everything.some(p => p.k === 'R') && !res.pull.some(p => p.k === 'R' || p.k === 'T'), 'no money received, no cash/bank moves');
assert.deepStrictEqual(res.pull.filter(p => p.k === 'P').map(p => [p.d.name, p.d.value, p.d.valueCur]), [['Warehouse', undefined, undefined]], 'projects by name only, without their value');
assert.strictEqual(res.sheet, '', 'and no link to the Google Sheet (it shows every balance)');
assert.deepStrictEqual(post({ token: mary2, since: 0, push: [{ ...income, u: 30, id: 'R-AG1-0001', d: { ...income.d, id: 'R-AG1-0001', uid: maryId } }] }).refused, ['R-AG1-0001'], 'nor can she record money received');
assert.ok(!res.pull.find(p => p.k === 'S').d.pass, 'no company password for non-admins');
res = post({ token: mary2, since: 0, push: [{ ...old, u: 20, d: { ...old.d, amount: 60, editedBy: 'Mary' } }, { ...income, u: 21, d: { ...income.d, deleted: 'x' } }] });
assert.deepStrictEqual(res.refused.sort(), ['E-OLD-0001', 'R-OLD-0001'], 'no direct edits, no deletes');
const ask = { id: 'C-AG1-0001', k: 'C', u: 22, d: { id: 'C-AG1-0001', kind: 'E', target: 'E-OLD-0001', before: { amount: 50 }, after: { amount: 60 }, text: 'Amount: $50 → $60', by: 'Mary', at: '2026-10-08T12:00', createdAt: '2026-10-08T12:00:00', status: 'waiting', uid: maryId } };
const maryNew = exp('E-AG1-0001', 23, { uid: maryId, by: 'Mary' });
res = post({ token: mary2, since: 0, push: [ask, maryNew] });
assert.deepStrictEqual(res.refused, [], 'she asks for the change and adds new entries directly');
assert.deepStrictEqual(post({ token: mary2, since: 0, push: [maryNew] }).refused, [], 'sending the same entry twice (a lost reply) is not an edit');
res = post({ token: mary2, since: 0, push: [{ ...ask, u: 24, d: { ...ask.d, status: 'approved' } }, { id: 'C-AG1-0002', k: 'C', u: 25, d: { ...ask.d, id: 'C-AG1-0002', status: 'approved' } }] });
assert.deepStrictEqual(res.refused.sort(), ['C-AG1-0001', 'C-AG1-0002'], 'only admins approve');
assert.strictEqual(post({ key, since: 0, push: [] }).pull.find(p => p.id === 'E-OLD-0001').d.amount, 50, 'the entry keeps its old amount until approved');
// a change request may only touch the fields an edit can change, and must point at an existing entry of its kind
res = post({ token: mary2, since: 0, push: [
  { id: 'C-AG1-0003', k: 'C', u: 26, d: { ...ask.d, id: 'C-AG1-0003', after: { amount: 0, deleted: 'x', id: 'E-OTHER' } } },
  { id: 'C-AG1-0004', k: 'C', u: 26, d: { ...ask.d, id: 'C-AG1-0004', target: 'E-NOPE-0001' } },
  { id: 'C-AG1-0005', k: 'C', u: 26, d: { ...ask.d, id: 'C-AG1-0005', kind: 'R' } },
  { id: 'C-AG1-0006', k: 'C', u: 26, d: { ...ask.d, id: 'C-AG1-0006', text: undefined } },
] });
assert.deepStrictEqual(res.refused.sort(), ['C-AG1-0003', 'C-AG1-0004', 'C-AG1-0005', 'C-AG1-0006']);
res = post({ token: storeTok, since: 0, push: [{ ...ask, id: 'C-SK1-0001', u: 26, d: { ...ask.d, id: 'C-SK1-0001', uid: storeId } }] });
assert.deepStrictEqual(res.refused, ['C-SK1-0001'], 'store keepers do not ask for changes');
assert.ok(!res.pull.some(p => p.k === 'C'), "store keepers don't see change requests");

/* ---------- the office manager's expenses are her own (owner, 12 Oct 2026) ---------- */
// an admin's expense and its voucher: not for her; an admin's salary payment to an employee: yes (the Employees screens
// count every payment); her own: yes; the store keeper's: no
const adminExp = exp('E-OW1-0700', 40, { uid: ownerId, by: 'Owner' }), adminPay = exp('E-OW1-0701', 40, { uid: ownerId, by: 'Owner', worker: 'W-OW1-0001', pay: 'advance' });
const storeExp = exp('E-SK1-0700', 40, { uid: storeId, by: 'Store' }), hers = exp('E-AG1-0700', 41, { uid: maryId, by: 'Mary' });
const vUp = post({ op: 'upload', token: ownerTok, name: 'PV.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1.4 v').toString('base64') });
const voucher = { id: 'F-OW1-0700', k: 'F', u: 40, d: { id: 'F-OW1-0700', for: 'E-OW1-0700', type: 'voucher', fileId: vUp.fileId, name: 'PV.pdf', mime: 'application/pdf', uid: ownerId } };
assert.deepStrictEqual(post({ token: ownerTok, since: 0, push: [adminExp, adminPay, voucher] }).refused, []);
assert.deepStrictEqual(post({ token: storeTok, since: 0, push: [storeExp] }).refused, []);
assert.deepStrictEqual(post({ token: mary2, since: 0, push: [hers] }).refused, []);
const maryIds = post({ token: mary2, since: 0, push: [] }).pull.map(p => p.id);
assert.deepStrictEqual(['E-OW1-0700', 'F-OW1-0700', 'E-OW1-0701', 'E-SK1-0700', 'E-AG1-0700'].map(id => maryIds.includes(id)), [false, false, true, false, true], "not an admin's expense or its voucher, nor the store keeper's; an admin's salary payment and her own: yes");
assert.strictEqual(post({ op: 'file', token: mary2, id: 'F-OW1-0700' }).ok, false, "nor can she fetch the admin's voucher");
assert.strictEqual(post({ op: 'file', token: ownerTok, id: 'F-OW1-0700' }).ok, true, 'an admin can');
assert.ok(post({ token: mdTok, since: 0, push: [] }).pull.some(p => p.id === 'E-SK1-0700'), 'admins still see everything');

/* ---------- what else an office manager may see (owner, 1 Nov 2026): projects, places, people, or every payment ---------- */
const forP = exp('E-OW1-0710', 50, { uid: ownerId, project: 'P-OW1-0001' }), atJuba = exp('E-OW1-0711', 50, { uid: ownerId, location: '  juba   TOWN ' });
const vUp2 = post({ op: 'upload', token: ownerTok, name: 'PV2.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1.4 w').toString('base64') });
const voucher2 = { id: 'F-OW1-0710', k: 'F', u: 50, d: { id: 'F-OW1-0710', for: 'E-OW1-0710', type: 'voucher', fileId: vUp2.fileId, name: 'PV2.pdf', mime: 'application/pdf', uid: ownerId } };
assert.deepStrictEqual(post({ token: ownerTok, since: 0, push: [forP, atJuba, voucher2] }).refused, []);
let maryTok3 = login('mary', 'mary-new1').token;
const sees = (tok, ids, app = { sees: 1 }) => { const got = post({ token: tok, since: 0, push: [], ...app }).pull.map(p => p.id); return ids.map(id => got.includes(id)); };
const IDS = ['E-OW1-0710', 'F-OW1-0710', 'E-OW1-0711', 'E-SK1-0700', 'E-OW1-0700', 'R-OLD-0001'];
assert.deepStrictEqual(sees(maryTok3, IDS), [false, false, false, false, false, false], 'nothing given yet: only her own');
res = saveUser(ownerTok, { id: maryId, sees: { p: ['P-OW1-0001'] } });
assert.deepStrictEqual(res.users.find(u => u.id === maryId).sees, { all: false, p: ['P-OW1-0001'], l: [], u: [] }, 'kept with her login');
assert.strictEqual(post({ token: maryTok3, since: 0, push: [] }).code, 'LOGIN', 'a change in what she may see signs her out, so her phone reloads');
maryTok3 = login('mary', 'mary-new1').token;
assert.deepStrictEqual(sees(maryTok3, IDS), [true, true, false, false, false, false], "a project: its payments and their vouchers; not other places, people, or money received");
assert.deepStrictEqual(sees(maryTok3, IDS, {}), [false, false, false, false, false, false], 'an older app (it does not say sees: 1) is not sent them: it would drop them and fetch again for ever');
// moved to another project: her phone is told to forget its copy (only the id)
const seqNow = post({ token: maryTok3, since: 0, push: [], sees: 1 }).seq;
assert.deepStrictEqual(post({ token: ownerTok, since: 0, push: [{ ...forP, u: 60, d: { ...forP.d, project: 'P-OW1-0002' } }] }).refused, []);
res = post({ token: maryTok3, since: seqNow, push: [], sees: 1 });
assert.deepStrictEqual([res.forget, res.pull.some(p => p.id === 'E-OW1-0710')], [['E-OW1-0710'], false], 'moved out of what she may see: forgotten, not sent');
assert.deepStrictEqual(post({ token: ownerTok, since: seqNow, push: [] }).forget, [], 'admins forget nothing');
assert.deepStrictEqual(post({ token: ownerTok, since: 0, push: [{ ...forP, u: 61 }] }).refused, []); // back to P-1 for what follows
assert.strictEqual(post({ op: 'file', token: maryTok3, id: 'F-OW1-0710' }).ok, true, 'and she can open the voucher');
assert.deepStrictEqual(login('mary', 'mary-new1').me.sees.p, ['P-OW1-0001'], 'her phone is told what she was given');
saveUser(ownerTok, { id: maryId, sees: { l: ['Juba Town'], u: [storeId] } }); maryTok3 = login('mary', 'mary-new1').token;
assert.deepStrictEqual(sees(maryTok3, IDS), [false, false, true, true, false, false], 'a place however it was typed, and what the store keeper entered');
saveUser(ownerTok, { id: maryId, sees: { all: true } }); maryTok3 = login('mary', 'mary-new1').token;
assert.deepStrictEqual(sees(maryTok3, IDS), [true, true, true, true, true, false], 'every payment, but never money received');
assert.ok(!post({ token: maryTok3, since: 0, push: [], sees: 1 }).pull.some(p => ['R', 'T', 'X'].includes(p.k)), 'nor moves or changes: no balance can be worked out');
assert.strictEqual(post({ token: maryTok3, since: 0, push: [{ ...forP, u: 51, d: { ...forP.d, amount: 1 } }] }).refused[0], 'E-OW1-0710', 'seeing is not changing: her edits still wait for an admin');
res = saveUser(ownerTok, { id: maryId, sees: { all: 'yes', p: ['<b>x</b>', 7], l: [5, 'x'.repeat(61)], u: [{}] } });
assert.strictEqual(res.users.find(u => u.id === maryId).sees, null, 'a damaged grant gives nothing');
assert.strictEqual(saveUser(ownerTok, { id: storeId, sees: { all: true } }).users.find(u => u.id === storeId).sees, null, 'only an office manager is given more');
maryTok3 = login('mary', 'mary-new1').token;
assert.deepStrictEqual(sees(maryTok3, IDS), [false, false, false, false, false, false], 'taken back: only her own again');
assert.strictEqual(saveUser(maryTok3, { id: maryId, sees: { all: true } }).ok, false, 'she cannot give herself more');
mary2 = maryTok3; // her old sign-ins ended with each change

/* ---------- visiting and ID cards: admins, and only the logins an admin allows ---------- */
{
  const card = (id, u, uid, extra = {}) => ({ id, k: 'Z', u, d: { id, name: 'Achol Deng', job: 'Mason', phone: '+211 900 000 000', no: 'BE-0001', blood: 'O+', issued: '2026-12-28', valid: '2027-12-31', frame: [1.2, .5, .4], uid, ...extra } });
  const has = (tok, id) => post({ token: tok, since: 0, push: [], sees: 1 }).pull.some(p => p.id === id), refused = (tok, ...push) => post({ token: tok, since: 0, push, sees: 1 }).refused;
  assert.deepStrictEqual(refused(ownerTok, card('Z-OW1-0001', 60, ownerId), card('Z-OW1-0002', 60, ownerId, { name: ' ' }), card('Z-OW1-0003', 60, ownerId, { valid: 'soon' }), card('Z-OW1-0004', 60, ownerId, { frame: ['x', 1, 1] }), card('Z-OW1-0005', 60, ownerId, { job: 'x'.repeat(81) })).sort(),
    ['Z-OW1-0002', 'Z-OW1-0003', 'Z-OW1-0004', 'Z-OW1-0005'], 'an admin makes a card; a name, real days and a frame of numbers');
  const give = (username, role) => saveUser(ownerTok, { name: username, username, role, password: 'cards-pass1' }).users.find(u => u.username === username).id, inTok = u => login(u, 'cards-pass1').token;
  const mgrId = give('cardmanager', 'manager'), keepId = give('cardkeeper', 'store');
  let mTok = inTok('cardmanager'), sTok = inTok('cardkeeper');
  assert.deepStrictEqual([has(ownerTok, 'Z-OW1-0001'), has(mTok, 'Z-OW1-0001'), has(sTok, 'Z-OW1-0001')], [true, false, false], 'nobody else receives cards until an admin allows it');
  assert.deepStrictEqual(refused(mTok, card('Z-AG1-0001', 61, mgrId)), ['Z-AG1-0001'], 'nor makes one');
  assert.strictEqual(saveUser(mTok, { id: mgrId, cards: true }).ok, false, 'nor allows it to themselves');
  let list = saveUser(ownerTok, { id: mgrId, cards: true }).users;
  assert.deepStrictEqual([list.find(u => u.id === mgrId).cards, list.find(u => u.id === keepId).cards], [true, false], 'given to one login');
  assert.strictEqual(post({ token: mTok, since: 0, push: [] }).code, 'LOGIN', 'they sign in again, so their phone fetches the cards');
  mTok = inTok('cardmanager');
  assert.ok(post({ token: mTok, since: 0, push: [] }).me.cards && has(mTok, 'Z-OW1-0001'), 'now they receive them');
  assert.deepStrictEqual(refused(mTok, card('Z-AG1-0001', 62, mgrId, { made: { id: '2026-12-28' } }), card('Z-OW1-0001', Date.now(), ownerId, { job: 'Foreman' })), [], 'and make them, and correct one somebody else made');
  assert.strictEqual(post({ token: ownerTok, since: 0, push: [] }).pull.find(p => p.id === 'Z-OW1-0001').d.job, 'Foreman');
  assert.deepStrictEqual(refused(mTok, card('Z-OW1-0001', Date.now() + 1, ownerId, { deleted: '2026-12-28T10:00:00' }), card('Z-AG1-0002', 63, ownerId)).sort(), ['Z-AG1-0002', 'Z-OW1-0001'], 'but delete none, nor sign one as somebody else');
  assert.strictEqual(saveUser(ownerTok, { id: mgrId, name: 'Card Manager' }).users.find(u => u.id === mgrId).cards, true, 'another change to the login keeps it');
  // a photo kept with a card: the same people only
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const up = post({ op: 'upload', token: mTok, name: 'face.png', mime: 'image/png', data: png, key: 'F-AG1-0900' });
  assert.ok(up.ok, up.error);
  const pic = (id, type) => ({ id, k: 'F', u: 64, d: { id, for: 'Z-OW1-0001', type, name: 'face.png', mime: 'image/png', fileId: up.fileId, uid: mgrId, createdAt: '2026-12-28T10:00:00' } });
  assert.deepStrictEqual(refused(mTok, pic('F-AG1-0900', 'profile'), pic('F-AG1-0901', 'letterhead')), ['F-AG1-0901'], 'a photo for the card, nothing else');
  assert.deepStrictEqual([has(ownerTok, 'F-AG1-0900'), has(mTok, 'F-AG1-0900'), has(sTok, 'F-AG1-0900')], [true, true, false], 'the photo follows the card');
  assert.strictEqual(post({ op: 'file', token: sTok, id: 'F-AG1-0900' }).ok, false, 'nor opens it by its number');
  saveUser(ownerTok, { id: keepId, cards: true }); sTok = inTok('cardkeeper');
  assert.ok(has(sTok, 'Z-OW1-0001') && !post({ token: sTok, since: 0, push: [] }).pull.some(p => p.k === 'W'), 'a store keeper may be allowed too, and still sees no employees');
  saveUser(ownerTok, { id: mgrId, cards: false }); saveUser(ownerTok, { id: keepId, cards: false });
  assert.strictEqual(post({ token: mTok, since: 0, push: [] }).code, 'LOGIN', 'taken away: signed out, so the phone drops them');
  mTok = inTok('cardmanager');
  assert.ok(!has(mTok, 'Z-OW1-0001'), 'and they come no more');
}

/* ---------- an advance taken back a little each month: the plan is kept on it ---------- */
const plan = exp('E-OW1-0720', 52, { uid: ownerId, worker: 'W-OW1-0001', pay: 'advance', repay: 100 }), allAtOnce = exp('E-OW1-0723', 52, { uid: ownerId, worker: 'W-OW1-0001', pay: 'advance', repay: 0 });
assert.deepStrictEqual(post({ token: ownerTok, since: 0, push: [plan, allAtOnce, exp('E-OW1-0721', 52, { uid: ownerId, worker: 'W-OW1-0001', pay: 'advance', repay: 'all' }), exp('E-OW1-0722', 52, { uid: ownerId, worker: 'W-OW1-0001', pay: 'advance', repay: -5 })] }).refused.sort(),
  ['E-OW1-0721', 'E-OW1-0722'], 'a plan is an amount, 0 meaning all of it at once');

/* ---------- admins: everything ---------- */
res = post({ token: mdTok, since: 0, push: [
  { ...old, u: 29, d: { ...old.d, amount: 60, editedBy: 'Mary (approved by MD)' } },
  { ...ask, u: 29, d: { ...ask.d, status: 'approved', decidedBy: 'MD' } },
  { ...income, u: 30, d: { ...income.d, deleted: '2026-10-08T13:00:00', deletedBy: 'MD' } },
] });
assert.deepStrictEqual(res.refused, []);
assert.strictEqual(res.pull.find(p => p.id === 'E-OLD-0001').d.amount, 60, 'approved: the change is applied');
assert.ok(res.pull.find(p => p.k === 'S').d.pass.hash, 'admins get the full settings');

/* ---------- the last admin can never be removed ---------- */
assert.ok(saveUser(ownerTok, { id: mdId, active: false }).ok, 'one admin can disable another');
assert.strictEqual(post({ token: mdTok, since: 0, push: [] }).code, 'LOGIN', 'disabled: signed out at the next sync');
assert.strictEqual(login('md', 'md-pass1').ok, false, 'disabled: cannot sign in');
assert.strictEqual(saveUser(ownerTok, { id: ownerId, role: 'manager' }).ok, false, 'cannot demote the last admin');
assert.strictEqual(saveUser(ownerTok, { id: ownerId, active: false }).ok, false, 'cannot disable the last admin');
assert.ok(saveUser(ownerTok, { id: mdId, active: true }).ok);

/* ---------- own password: wrong guesses count towards the lock too ---------- */
assert.strictEqual(post({ op: 'password', token: storeTok, old: 'bad', password: 'store-new1' }).ok, false);
const driverTok = login('driver', 'drive-pass').token;
for (let i = 0; i < 5; i++) post({ op: 'password', token: driverTok, old: 'guess' + i, password: 'whatever1' });
assert.strictEqual(post({ op: 'password', token: driverTok, old: 'drive-pass', password: 'whatever1' }).ok, false, 'locked after 5 wrong guesses');
assert.strictEqual(login('driver', 'drive-pass').ok, false);
// at most 10 signed-in devices per person
for (let i = 0; i < 12; i++) login('md', 'md-pass1');
assert.ok(tab('_sessions').grid.filter((r, i) => i > 0 && r[1] === mdId).length <= 10);
assert.ok(post({ op: 'password', token: storeTok, old: 'store-pass', password: 'store-new1' }).ok);
assert.strictEqual(login('store1', 'store-pass').ok, false);
assert.ok(login('store1', 'store-new1').ok);

/* ---------- require logins: the company code stops working ---------- */
assert.strictEqual(post({ op: 'require', token: mary2, on: true }).ok, false, 'only admins');
assert.ok(post({ op: 'require', token: ownerTok, on: true }).ok);
assert.strictEqual(get().required, true);
res = post({ key, since: 0, push: [] });
assert.deepStrictEqual([res.ok, res.code], [false, 'LOGIN'], 'old invite links stop working');
assert.ok(post({ token: ownerTok, since: 0, push: [] }).ok, 'signed-in phones keep syncing');
assert.ok(post({ op: 'require', token: ownerTok, on: false }).ok);
assert.ok(post({ key, since: 0, push: [] }).ok, 'switching it off brings the company code back');

/* ---------- a computer signed in by scanning its QR code (owner, 23 Dec 2026) ---------- */
const rows = () => tab('_sessions').grid.slice(1).filter(r => r[0]);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const rowOf = token => tab('_sessions').grid.find(r => r[0] === sha(token));
const newCode = () => { const secret = crypto.randomBytes(32).toString('base64url'); return { secret, code: crypto.createHash('sha256').update(secret).digest('base64url') }; };
const waitFor = (secret, device = 'ABC Chrome on Mac') => post({ op: 'linkWait', secret, device });
const sayYes = (token, code) => post({ op: 'linkOk', token, code });
const WAIT = { ok: true, wait: true }, SEEN = { ok: true, wait: true, seen: true };
const linkPc = (token, device) => { const c = newCode(); waitFor(c.secret, device); assert.ok(sayYes(token, c.code).ok); return waitFor(c.secret, device); };
{
  const { secret, code } = newCode();
  assert.strictEqual(sayYes(mary2, code).ok, false, 'a code no computer is waiting with');
  assert.deepStrictEqual(waitFor(secret), WAIT, 'the computer waits until the code is scanned');
  assert.strictEqual(sayYes(undefined, code).code, 'LOGIN', 'only a phone that is signed in can say yes');
  assert.strictEqual(post({ op: 'linkAsk', code }).code, 'LOGIN');
  assert.strictEqual(sayYes(mary2, 'https://example.com').ok, false, 'another QR code is not taken');
  assert.deepStrictEqual(post({ op: 'linkAsk', token: mary2, code }), { ok: true, device: 'Chrome on Mac' }, 'the phone is told which browser is asking');
  assert.deepStrictEqual(waitFor(secret), SEEN, 'and the computer that a phone is looking');
  assert.ok(sayYes(mary2, code).ok);
  assert.strictEqual(sayYes(ownerTok, code).ok, false, 'a code one person said yes to cannot be taken over by another');
  assert.deepStrictEqual(waitFor(code), WAIT, 'what the QR code shows (a photo of it) signs nobody in');
  for (const bad of [undefined, null, 7, [secret], { secret }, '', 'x', `${secret}!`, 'a'.repeat(4000)]) assert.deepStrictEqual(waitFor(bad), WAIT, 'only a real secret is looked at');
  const got = waitFor(secret);
  assert.deepStrictEqual([got.ok, got.me.username], [true, 'mary'], 'the computer that made it is signed in as the person who scanned it');
  assert.deepStrictEqual(waitFor(secret), WAIT, 'once');
  assert.ok(post({ token: got.token, since: 0, push: [] }).ok, 'and it syncs');
  const mine = post({ op: 'devices', token: mary2 }).devices, pc = mine.find(d => d.device === 'ABC Chrome on Mac');
  assert.ok(pc && pc.qr && !pc.here && mine.filter(d => d.here).length === 1 && !JSON.stringify(mine).includes(got.token), 'the phone lists where it is signed in, never the sign-ins themselves');
  // a computer that was let in by a phone lets no other computer in
  const other = newCode(); waitFor(other.secret);
  assert.strictEqual(sayYes(got.token, other.code).ok, false, 'a linked computer cannot link another');
  assert.deepStrictEqual(waitFor(other.secret), WAIT);
  assert.strictEqual(post({ op: 'endDevice', token: ownerTok, id: pc.id }).ok, false, "nobody signs out someone else's computer");
  assert.ok(!post({ op: 'endDevice', token: mary2, id: pc.id }).devices.some(d => d.id === pc.id));
  assert.strictEqual(post({ token: got.token, since: 0, push: [] }).code, 'LOGIN', 'signed out from the phone');
  // two minutes later the yes is gone
  const late = newCode(); waitFor(late.secret);
  assert.ok(sayYes(mary2, late.code).ok);
  Object.keys(gas.cache).filter(k => k.startsWith('LINK_')).forEach(k => delete gas.cache[k]);
  assert.deepStrictEqual(waitFor(late.secret), WAIT, 'a yes is good for two minutes only');
  // a made-up name is not shown to anybody
  const odd = newCode(); waitFor(odd.secret, 'ABC the office: press Yes to get your salary');
  assert.strictEqual(post({ op: 'linkAsk', token: mary2, code: odd.code }).device, 'An unknown browser');
}
// a yes ends with the sign-in that gave it: signed out, or a new password from an admin, before the computer came for it
for (const end of [t => post({ op: 'logout', token: t }), () => saveUser(ownerTok, { id: mdId, password: 'md-pass1' })]) {
  const phone = login('md', 'md-pass1').token, c = newCode();
  waitFor(c.secret); assert.ok(sayYes(phone, c.code).ok);
  assert.ok(end(phone).ok);
  const before = rows().length, got = waitFor(c.secret);
  assert.deepStrictEqual([got.ok, got.token, rows().length], [false, undefined, before], 'the phone was signed out in between: no sign-in');
}
// the person's phones hear about it; a failure there never costs the sign-in
{
  const phone = login('md', 'md-pass1').token, usual = gas.fetchReply.fn;
  gas.props.PUSH_KEY = JSON.stringify({ project_id: 'p', client_email: 'a@b', private_key: crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey });
  assert.ok(post({ op: 'pushToken', token: phone, fcm: 'tok-md-3333333333333333', device: 'iPhone' }).ok);
  const sent = () => gas.fetches.filter(f => /messages:send$/.test(f.url)).map(f => JSON.parse(f.payload).message.data);
  const n = sent().length;
  const got = linkPc(phone, 'QQQ Edge on Windows'), told = sent().slice(n);
  assert.deepStrictEqual([got.ok, told.length, told[0].title, told[0].body], [true, 1, 'A computer was signed in to your account', 'Edge on Windows. Not you? Open Linked devices and sign it out.']);
  assert.ok(!JSON.stringify(told).includes(got.token));
  gas.fetchReply.fn = () => { throw new Error('Google is down'); };
  delete gas.cache.PUSH_AT;
  assert.ok(linkPc(phone, 'QQR Edge on Windows').token, 'signed in although the phones could not be told');
  gas.fetchReply.fn = usual; delete gas.props.PUSH_KEY;
}

/* ---------- the password typed again on a device that has none stored ---------- */
{
  const t = login('md', 'md-pass1').token, check = password => post({ op: 'checkPassword', token: t, password });
  assert.deepStrictEqual(check('md-pass1'), { ok: true });
  assert.strictEqual(post({ op: 'checkPassword', password: 'md-pass1' }).code, 'LOGIN');
  for (let i = 0; i < 5; i++) assert.strictEqual(check('guess' + i).ok, false);
  assert.strictEqual(check('md-pass1').ok, false, 'guesses count towards the same lock');
  const users = tab('_users').grid, lock = users[0].indexOf('lockUntil');
  users.find(r => r[0] === mdId)[lock] = '0';
  assert.ok(check('md-pass1').ok);
}

/* ---------- how many devices, and for how long ---------- */
{
  saveUser(ownerTok, { id: mdId, password: 'md-pass1' }); // starts with none
  const phone = post({ op: 'login', username: 'md', password: 'md-pass1', device: 'AAA Safari on iPhone' }).token;
  rowOf(phone)[3] = String(Date.now() - 20 * 864e5); // the phone has not been used for 20 days
  const pcs = [];
  for (let i = 0; i < 12; i++) { const c = newCode(), dev = `PC${i % 10} Chrome on Mac`; waitFor(c.secret, dev); const p2 = i ? pcs[0].by : login('md', 'md-pass1').token; sayYes(p2, c.code); pcs.push({ by: p2, ...waitFor(c.secret, dev) }); rowOf(pcs[i].token)[3] = String(Date.now() - (60 - i) * 1000); }
  const theirs = rows().filter(r => r[1] === mdId);
  assert.ok(theirs.length <= 10 && rowOf(phone), 'computers never push out a phone');
  assert.ok(rowOf(pcs[11].token) && !rowOf(pcs[0].token), 'the computer unused the longest goes');
  for (let i = 0; i < 12; i++) post({ op: 'login', username: 'md', password: 'md-pass1', device: `B${i % 10}A Safari on iPhone` });
  assert.ok(rows().filter(r => r[1] === mdId).length <= 10);
}
// rows written before the column "via" (a sheet that ran an older script) stay signed in, and count as normal sign-ins
{
  const grid = tab('_sessions').grid, t = login('md', 'md-pass1').token;
  grid.forEach(r => { r.length = 5; });
  assert.strictEqual(grid[0].join(), 'token,uid,createdAt,seen,device');
  assert.ok(post({ token: t, since: 0, push: [] }).ok && post({ token: ownerTok, since: 0, push: [] }).ok, 'still signed in after the script is updated');
  const n = rows().length;
  assert.ok(linkPc(t, 'NEW Chrome on Windows').token, 'and may let a computer in');
  assert.deepStrictEqual([rows().length, tab('_sessions').grid[0][5]], [n + 1, 'via']);
  assert.ok(post({ token: t, since: 0, push: [] }).ok && post({ token: ownerTok, since: 0, push: [] }).ok, 'and after the table was written again');
}

/* ---------- sign out, and sessions unused for a long time end: 180 days, a computer let in by a phone 30 ---------- */
assert.ok(post({ op: 'logout', token: mary2 }).ok);
assert.strictEqual(post({ token: mary2, since: 0, push: [] }).code, 'LOGIN');
{
  const unused = (token, days) => { rowOf(token)[3] = String(Date.now() - days * 864e5); return post({ token, since: 0, push: [] }); };
  const pc = linkPc(ownerTok).token;
  assert.ok(unused(pc, 29).ok && unused(ownerTok, 31).ok && unused(ownerTok, 179).ok, 'using it starts the count again');
  assert.strictEqual(unused(pc, 31).code, 'LOGIN');
  assert.strictEqual(unused(ownerTok, 181).code, 'LOGIN', 'expired after 180 days unused');
}

// a company name that looks like a formula stays plain text in the readable tabs
post({ key, since: 0, push: [{ ...settings, u: Date.now(), d: { ...settings.d, company: '=IMPORTXML("http://x","//a")' } }] });
assert.strictEqual(tab('Summary').grid[0][0], '\'=IMPORTXML("http://x","//a")');

console.log('Logins: all checks passed');
