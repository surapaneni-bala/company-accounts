// Tasks in the real apps-script/Code.gs on fake Google services (owner, 27 Dec 2026): an admin gives a task to a person; that person
// receives it (never its prices, quotes or bank slips), reports what happened and adds papers; nobody else on the staff sees it;
// nobody changes a report; phones, the morning email and the sheet's tab say what is due; and Claude's own sign-in on the Mac reads
// the records and writes tasks, nothing else. Usage: node tools/test-tasks.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('./fake-gas');

const gas = loadGas(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'));
gas.setup();
const key = gas.props.KEY;
const post = body => JSON.parse(gas.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Test Builders', pass: { salt: 's', hash: 'h' } } }] });
const owner = post({ op: 'setup', key, setupCode: gas.props.SETUP_CODE, name: 'Owner', username: 'owner', newPassword: 'owner-pass' }).token;
const add = (name, username, role) => post({ op: 'saveUser', token: owner, user: { name, username, role, password: `${username}-pass1` } });
add('Mary', 'mary', 'manager'); add('Rita', 'rita', 'manager'); add('Store One', 'store1', 'store');
const users = post({ op: 'users', token: owner }).users, id = n => users.find(u => u.username === n).id;
const login = n => post({ op: 'login', username: n, password: `${n}-pass1` }).token, mary = login('mary'), rita = login('rita'), store = login('store1');
const sync = (tok, push = [], since = 0) => post({ token: tok, since, push, sees: 1 });
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), at = (n = 0) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 19);
let u = Date.now() - 1e6;
const task = (tid, d) => ({ id: tid, k: 'N', u: ++u, d: { id: tid, t: 'Buy the RO plant', cat: 'Machines', status: 'tobuy', uid: id('owner'), createdAt: at(-3), ...d } });
const said = (hid, who, d) => ({ id: hid, k: 'H', u: ++u, d: { id: hid, uid: id(who), createdAt: at(), ...d } });
const png = Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64');
const upload = tok => post({ op: 'upload', token: tok, name: 'x.png', mime: 'image/png', data: png }).fileId;
const file = (fid, who, tid, fileId, x = {}) => ({ id: fid, k: 'F', u: ++u, d: { id: fid, uid: id(who), for: tid, type: 'attachment', fileId, name: 'x.png', mime: 'image/png', createdAt: at(), ...x } });
const has = (tok, rid, since) => sync(tok, [], since).pull.find(p => p.id === rid);

/* ---------- a task given to Mary ---------- */
const plant = { who: id('mary'), whoN: 'Mary', due: day(0), next: 'Ask for the revised quote', div: 'Water bottling', kind: 'buy', target: 9000, cur: 'USD', eta: day(60),
  quotes: [{ id: 'q1', sup: 'U-OW1-0001', price: 9622, cur: 'USD', till: day(2) }], order: { sup: 'U-OW1-0001', price: 9622, cur: 'USD', qty: 1, date: day(-1) } };
assert.deepStrictEqual(sync(owner, [task('N-OW1-0001', plant), task('N-OW1-0002', { t: 'Secret plan', quotes: plant.quotes, due: day(-2), status: 'tobuy' })]).refused, [], 'an admin gives a task to a person');
assert.deepStrictEqual(sync(owner, [task('N-OW1-0003', { due: 'soon' }), task('N-OW1-0004', { who: '<b>' }), task('N-OW1-0005', { kind: 'other' }), task('N-OW1-0006', { quotes: [{ ...plant.quotes[0], till: 'x' }] })]).refused.length, 4, 'a date is a date, a person is a login');
const hers = has(mary, 'N-OW1-0001').d;
assert.deepStrictEqual([hers.t, hers.next, hers.due, hers.div], ['Buy the RO plant', 'Ask for the revised quote', day(0), 'Water bottling'], 'Mary receives her task');
['quotes', 'order', 'target', 'cur'].forEach(k => assert.ok(!(k in hers), `never its ${k}`));
assert.ok(!has(mary, 'N-OW1-0002'), 'nor a task that is not hers');
[rita, store].forEach(t => assert.ok(!sync(t).pull.some(p => p.k === 'N'), 'nobody else on the staff receives it'));

/* ---------- Mary reports; what is said stays said ---------- */
assert.deepStrictEqual(sync(mary, [said('H-MRY-0001', 'mary', { task: 'N-OW1-0001', text: 'They answered: new quote on Monday', said: 'going', next: 'Check the new quote', due: day(3) })]).refused, [], 'she reports on her task');
assert.strictEqual(has(owner, 'H-MRY-0001').d.by, 'Mary', 'signed by her login');
assert.deepStrictEqual(sync(mary, [{ ...said('H-MRY-0001', 'mary', { task: 'N-OW1-0001', text: 'I said nothing' }) }]).refused, ['H-MRY-0001'], 'she cannot change what she said');
assert.deepStrictEqual(sync(mary, [task('N-OW1-0001', { ...plant, due: day(30) })]).refused, ['N-OW1-0001'], 'nor the task itself');
assert.deepStrictEqual(sync(mary, [said('H-MRY-0002', 'mary', { task: 'N-OW1-0002', text: 'x' }), said('H-MRY-0003', 'mary', { task: 'N-NOPE-1', text: 'x' }), said('H-MRY-0004', 'owner', { task: 'N-OW1-0001', text: 'x' }), said('H-MRY-0005', 'mary', { task: 'N-OW1-0001', text: ' ' }), said('H-MRY-0006', 'mary', { task: 'N-OW1-0001', text: 'x', said: 'maybe' })]).refused.length, 5, 'only on her own task, in her own name, with words');
assert.deepStrictEqual(sync(rita, [said('H-RTA-0001', 'rita', { task: 'N-OW1-0001', text: 'Me too' })]).refused, ['H-RTA-0001'], "nobody reports on someone else's task");
assert.deepStrictEqual(sync(mary, [task('N-MRY-0001', { uid: id('mary'), who: id('mary') })]).refused, ['N-MRY-0001'], 'staff do not make tasks');
assert.ok(!has(rita, 'H-MRY-0001') && !has(store, 'H-MRY-0001'), 'the report goes to the admins and to her');

/* ---------- a payment saved before is linked to its task, and unlinked again ---------- */
const paid = x => ({ id: 'E-OW1-0001', k: 'E', u: ++u, d: { id: 'E-OW1-0001', cur: 'USD', amount: 3000, paidTo: 'Sample Factory', reason: 'Deposit', location: '', project: '', mode: 'Bank', at: `${day(-1)}T10:00`, by: 'Owner', createdAt: at(-1), batch: null, ...x } });
assert.deepStrictEqual(sync(owner, [paid()]).refused, []);
assert.deepStrictEqual(sync(owner, [paid({ need: 'N-OW1-0001' })]).refused, [], 'an admin says which task a saved payment is for');
assert.strictEqual(has(owner, 'E-OW1-0001').d.need, 'N-OW1-0001');
assert.deepStrictEqual(sync(owner, [paid({ need: '<b>' })]).refused, ['E-OW1-0001'], 'only a task can be named');
assert.deepStrictEqual(sync(owner, [paid()]).refused, []);
assert.ok(!('need' in has(owner, 'E-OW1-0001').d), 'unlinked, it stays in the accounts and names no task');
assert.ok(!has(mary, 'E-OW1-0001'), 'and never reaches the person doing the task');

/* ---------- papers: hers to add; quotes and bank slips are the admins' ---------- */
const qf = upload(owner), sf = upload(owner), df = upload(owner), mf = upload(mary), rf = upload(rita);
assert.deepStrictEqual(sync(owner, [file('F-OW1-0001', 'owner', 'N-OW1-0001', qf, { paper: 'quote' }), file('F-OW1-0002', 'owner', 'N-OW1-0001', sf, { paper: 'slip' }), file('F-OW1-0003', 'owner', 'N-OW1-0001', df)]).refused, []);
assert.deepStrictEqual(sync(mary, [file('F-MRY-0001', 'mary', 'N-OW1-0001', mf, { paper: 'quote' }), file('F-MRY-0002', 'mary', 'N-OW1-0002', mf)]).refused, ['F-MRY-0002'], 'she adds a paper to her task only');
assert.deepStrictEqual(sync(rita, [file('F-RTA-0001', 'rita', 'N-OW1-0001', rf)]).refused, ['F-RTA-0001']);
assert.deepStrictEqual(sync(mary).pull.filter(p => p.k === 'F').map(p => p.id).sort(), ['F-MRY-0001', 'F-OW1-0003'], "she sees her own papers and the plain ones, not the admins' quote or bank slip");
assert.ok(post({ op: 'file', token: mary, id: 'F-OW1-0003' }).ok && !post({ op: 'file', token: mary, id: 'F-OW1-0002' }).ok && !post({ op: 'file', token: rita, id: 'F-OW1-0003' }).ok, 'and can open only those');
assert.ok(post({ op: 'file', token: owner, id: 'F-MRY-0001' }).ok, 'an admin opens what she added');

/* ---------- given to somebody else: it leaves her phone, and arrives whole on the other's ---------- */
let seq = sync(mary).seq; const seqR = sync(rita).seq;
sync(owner, [task('N-OW1-0001', { ...plant, who: id('rita'), whoN: 'Rita' })]);
let r = sync(mary, [], seq);
assert.ok(r.forget.includes('N-OW1-0001') && !r.pull.some(p => p.id === 'N-OW1-0001'), 'her phone is told to forget it');
r = sync(rita, [], seqR);
assert.deepStrictEqual(['N-OW1-0001', 'H-MRY-0001', 'F-OW1-0003'].map(i => r.pull.some(p => p.id === i)), [true, true, true], 'what was said and added before comes with it');
assert.ok(!r.pull.some(p => p.id === 'F-OW1-0002'), 'still no bank slip');
assert.deepStrictEqual(sync(mary, [said('H-MRY-0009', 'mary', { task: 'N-OW1-0001', text: 'x' })]).refused, ['H-MRY-0009'], 'she no longer reports on it');

/* ---------- the morning email and the tab ---------- */
post({ op: 'alerts', token: owner, email: 'owner@example.com' });
gas.mails.length = 0; gas.morningEmail(true);
const body = gas.mails[0].body;
assert.ok(/TASK LATE: Secret plan/.test(body), 'a task past its day is chased');
assert.ok(/QUOTE RUNS OUT .*Secret plan/.test(body), 'a price that runs out before anyone decided');
assert.ok(!/RO plant/.test(body), 'a task whose report moved the day is not (due in 3 days, and its factory is chosen)');
sync(rita, [said('H-RTA-0002', 'rita', { task: 'N-OW1-0001', text: 'It is here', said: 'done' })]);
gas.mails.length = 0; gas.morningEmail(true);
assert.ok(/TO CHECK: Rita finished "Buy the RO plant"/.test(gas.mails[0].body), 'a finished task waits for an admin to look');
const sh = gas.ss.getSheetByName('Buying list'), rows = sh.getRange(1, 1, sh.getLastRow(), 45).getValues(), line = rows.find(x => x[0] === 'N-OW1-0001');
assert.ok(line && line.includes('Rita') && line.some(c => /It is here/.test(String(c))) && line.includes('Water bottling'), "the list's tab: who, where it belongs and the last report");

/* ---------- Claude on the owner's Mac: reads the records, writes tasks ---------- */
const crypto = require('crypto'), secret = 'S'.repeat(43), code = crypto.createHash('sha256').update(secret).digest('base64url');
const wait = x => post({ op: 'linkWait', secret, device: 'K7Q Browser on Mac', ...x });
assert.ok(wait({ scope: 'claude' }).wait);
assert.match(post({ op: 'linkAsk', token: owner, code }).device, /for Claude: reads the records, writes tasks only/, 'the phone says what it lets in');
assert.strictEqual(post({ op: 'linkOk', token: mary, code }).ok, false, 'only an admin lets it in');
assert.ok(post({ op: 'linkOk', token: owner, code }).ok);
const chat = wait({}).token; // asking again without the word does not widen it
const pay = (n, x = {}) => ({ id: `E-OW1-000${n}`, k: 'E', u: ++u, d: { id: `E-OW1-000${n}`, cur: 'USD', amount: 1, paidTo: 'x', reason: 'x', at: '2026-12-01T10:00', uid: id('owner'), ...x } });
const vf = upload(owner), vault = [{ id: 'V-OW1-0001', k: 'V', u: ++u, d: { id: 'V-OW1-0001', title: 'Passport', kind: 'personal' } }, file('F-OW1-0010', 'owner', 'V-OW1-0001', vf, { type: 'document' })];
assert.deepStrictEqual(sync(owner, [pay(1), ...vault, { id: 'P-OW1-0001', k: 'P', u: ++u, d: { id: 'P-OW1-0001', name: 'Villa', value: 250000, valueCur: 'USD' } }]).refused, []);
r = sync(chat);
assert.ok(['N-OW1-0001', 'H-MRY-0001', 'F-OW1-0002', 'E-OW1-0001', 'P-OW1-0001'].every(i => r.pull.some(p => p.id === i)), 'it reads tasks, reports, papers and payments');
assert.ok(!r.pull.some(p => p.k === 'V' || p.id === 'F-OW1-0010'), 'not the vault nor its scans');
assert.deepStrictEqual([r.pull.find(p => p.k === 'S').d, r.sheet, r.me.role], [{ company: 'Test Builders' }, '', 'claude'], 'nor the company password or the way to the sheet');
const now2 = has(owner, 'N-OW1-0002').d;
assert.deepStrictEqual(sync(chat, [task('N-OW1-0010', { t: 'From a chat' }), said('H-OW1-0010', 'owner', { task: 'N-OW1-0010', text: 'Quote arrived', src: 'chat' }), { id: 'U-OW1-0009', k: 'U', u: ++u, d: { id: 'U-OW1-0009', name: 'New factory', uid: id('owner') } }]).refused, [], 'it writes tasks, reports and suppliers');
assert.deepStrictEqual(sync(chat, [{ id: 'N-OW1-0002', k: 'N', u: Date.now(), d: { ...now2, next: 'Ask for the inspection' } }]).refused, [], 'and brings a task up to date');
assert.strictEqual(has(owner, 'N-OW1-0002').d.next, 'Ask for the inspection');
assert.deepStrictEqual(sync(chat, [pay(1, { amount: 5 }), pay(2), { id: 'N-OW1-0002', k: 'N', u: Date.now() + 5, d: { ...now2, deleted: at() } }, { id: 'P-OW1-0002', k: 'P', u: ++u, d: { id: 'P-OW1-0002', name: 'New' } }, { id: 'settings', k: 'S', u: Date.now(), d: { company: 'x' } }, { id: 'W-OW1-0001', k: 'W', u: ++u, d: { id: 'W-OW1-0001', name: 'x', uid: id('owner') } }]).refused.sort(),
  ['E-OW1-0001', 'E-OW1-0002', 'N-OW1-0002', 'P-OW1-0002', 'W-OW1-0001', 'settings'], 'it touches no payment, project, setting or employee, and deletes nothing');
['users', 'saveUser', 'require', 'alerts', 'number', 'password', 'checkPassword', 'devices', 'endDevice', 'linkOk', 'linkAsk', 'original', 'pushToken', 'pushPrefs', 'pushSetup', 'pushTest', 'pushStatus'].forEach(op =>
  assert.strictEqual(post({ op, token: chat, code, id: 'F-OW1-0003', user: {}, email: 'x@example.com' }).ok, false, `nor may it ${op}`));
assert.ok(post({ op: 'file', token: chat, id: 'F-OW1-0002' }).ok && !post({ op: 'file', token: chat, id: 'F-OW1-0010' }).ok, 'it opens a bank slip, never a passport');
const cf = upload(chat);
assert.deepStrictEqual(sync(chat, [file('F-OW1-0020', 'owner', 'N-OW1-0010', cf, { paper: 'quote' }), file('F-OW1-0021', 'owner', 'settings', cf, { type: 'stamp' })]).refused, ['F-OW1-0021'], "it files a quote on a task, never the company's stamp");

/* ---------- a private task: the admin who made it and the person it is given to ---------- */
add('Partner', 'partner', 'admin');
const partner = login('partner');
const seqP = sync(partner).seq;
assert.ok(has(partner, 'N-OW1-0002'), 'another admin sees the ordinary ones');
sync(owner, [task('N-OW1-0030', { t: 'Quiet task', priv: true, who: id('mary'), whoN: 'Mary', due: day(-1) }), { id: 'N-OW1-0002', k: 'N', u: Date.now(), d: { ...now2, priv: true } }]);
r = sync(partner, [], seqP);
assert.ok(!r.pull.some(p => p.id === 'N-OW1-0030') && r.forget.includes('N-OW1-0002'), 'a private one never reaches him, and one made private leaves his phone');
assert.deepStrictEqual(sync(partner, [{ id: 'N-OW1-0030', k: 'N', u: Date.now() + 9, d: { id: 'N-OW1-0030', t: 'Mine now', status: 'tobuy' } }]).refused, ['N-OW1-0030'], 'nor can he write over it');
assert.ok(has(mary, 'N-OW1-0030') && has(owner, 'N-OW1-0030'));
gas.mails.length = 0; gas.morningEmail(true);
assert.ok(/2 private tasks to see to/.test(gas.mails[0].body) && !/Quiet task|Secret plan/.test(gas.mails[0].body), 'the email counts them without naming them');

console.log('Tasks: all checks passed');
