// A payment filled in from its slip, in a real browser: the bank's PDF, the same slip again, a mobile money screenshot, a payment
// that was typed in before — the built app (docs/) against the real apps-script/Code.gs on fake Google services. Made-up slips only.
// Usage: node tools/build.js && node tools/check-slip.js [folder for pictures]   (Chrome on port 9333, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path');
const { startSite, openWindow, pause } = require('./browser-kit'), { advice, receipt, pdf, MOBILE } = require('./sample-slips');
const PW = 'admin-pass1', shots = process.argv[2], said = [], ok = what => { said.push(what); console.log(`  ok  ${what}`); };
const JPG = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z';
const sync = w => w.run('syncNow()'), sheet = w => w.run("document.querySelector('#sheet').innerText"), pic = (w, n) => shots && w.shot(path.join(shots, `${n}.png`));
const form = w => w.run("(f => ({ ...Object.fromEntries(new FormData(f)), said: f.querySelector('.slip-in').innerText }))(document.querySelector('form[data-form=expense]'))");
async function join(site, x) {
  const w = await openWindow(site.invite, x);
  await w.run(p => { const f = document.querySelector('form[data-form=join]'); f.elements.username.value = 'admin'; f.elements.password.value = p; f.requestSubmit(); }, PW);
  const code = async () => { for (const d of '1234') await w.run(k => document.querySelector(`#lock [data-pin="${k}"]`).click(), d); };
  await w.until("pin && pin.mode === 'new'"); await code(); await w.until("pin.mode === 'confirm'"); await code(); await w.until('!pin'); await w.run('closeAll()');
  return w;
}
const choose = async (w, buf, name, type) => {
  await w.run((b, n, t) => { const i = document.querySelector('[data-slip]'), d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: t })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); }, Buffer.isBuffer(buf) ? buf.toString('base64') : buf, name, type);
  await w.until("!!document.querySelector('.askbox') || !!document.querySelector('.slip-got')");
};
const save = async (w, more = {}) => {
  const n = await w.run('S.expenses.length');
  await w.run(v => { const f = document.querySelector('form[data-form=expense]'); if (!formCur(f)) setCur(f, 'USD'); Object.entries(v).forEach(([k, x]) => { f.elements[k].value = x; f.elements[k].dispatchEvent(new Event('input', { bubbles: true })); }); f.requestSubmit(); }, more);
  for (let i = 0; i < 40 && await w.run('S.expenses.length') === n; i++) { await w.run("document.querySelector('.askbox .btn:not(.ghost)')?.click()"); await pause(120); }
  await w.until("!document.querySelector('form[data-form=expense]') || !document.querySelector('#sheet').open");
};
(async () => {
  setTimeout(() => { console.error('Took more than 80 seconds: stopped'); process.exit(1); }, 80e3).unref();
  const site = await startSite(), key = site.gas.props.KEY, was = site.gas.fetchReply.fn; let words = MOBILE;
  site.gas.fetchReply.fn = r => (/upload\/drive/.test(r.url) ? [200, { id: 'doc1' }] : /export/.test(r.url) ? [200, words] : r.method === 'delete' ? [204, ''] : was(r));
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } }, { id: 'P-A-1', k: 'P', u: 1, d: { id: 'P-A-1', name: 'Sample Park' } }] });
  site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: PW });
  site.invite = `${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`;
  const [mac, phone] = await Promise.all([join(site, { width: 1280 }), join(site, {})]);
  const day = n => mac.run(k => plusDays(today(), k), n), dmy = d => d.split('-').reverse().join('/'), d5 = await day(-5), d9 = await day(-9);

  await mac.run('expenseForm()'); await pic(mac, 'mac-empty');
  const slip = advice({ date: dmy(d5) });
  await choose(mac, slip, 'advice.pdf', 'application/pdf'); await pic(mac, 'mac-bank');
  let v = await form(mac);
  assert.deepStrictEqual([v.paidTo, v.reason, v.cur, v.amount, v.mode, v.at], ['Sample Steel Works Ltd', 'payment of sample freight', 'USD', '2458', 'Bank', `${d5}T12:00`]);
  assert.strictEqual(site.gas.fetches.length, 0);
  ok("the bank's PDF fills in who, why, how much, the day and the bank, on the device itself");
  await save(mac, { paidTo: 'Steel man', project: 'P-A-1', location: 'Juba' });
  const e1 = await mac.run('S.expenses[0]');
  assert.deepStrictEqual([e1.amount, e1.paidTo, e1.project, e1.at, e1.manualDate], [2458, 'Steel man', 'P-A-1', `${d5}T12:00`, true]);
  assert.match(await mac.run('S.log.map(l => l.text).join()'), /the day on its slip/);
  await mac.until("!outbox.length"); await sync(mac); await sync(phone);
  await phone.run(id => detail('E', id), e1.id);
  assert.match(await sheet(phone), /Bank or mobile reference\s+TB26102100000001[\s\S]*Papers \(1\)[\s\S]*Payment slip/); await pic(phone, 'phone-detail');
  const kept = await phone.run(async id => (await callServer(S.link, { op: 'file', id })).data, await phone.run('S.files.find(f => f.ref).id'));
  assert.ok(Buffer.from(kept, 'base64').equals(slip));
  ok('saved, the slip is on the payment and the other device opens the very same file');

  await phone.run('closeAll(), expenseForm()'); await choose(phone, slip, 'again.pdf', 'application/pdf'); await pic(phone, 'phone-twice');
  assert.match((await form(phone)).said, /already on a payment[\s\S]*Steel man/);
  phone.run("document.querySelector('form[data-form=expense]').requestSubmit()"); await phone.until("/already in the accounts/.test(document.querySelector('.askbox')?.innerText)");
  await phone.run("[...document.querySelectorAll('.askbox button')].find(b => b.value !== 'ok').click()"); await pause(300);
  assert.strictEqual(await phone.run('S.expenses.length'), 1);
  ok('the same slip again is noticed on another device, and not saved without a yes');

  await phone.run('sheetTyped = false, closeAll(), expenseForm()'); await choose(phone, advice({ date: dmy(d5), ref: 'TB9', amount: '75.50', why: '' }), 'next.pdf', 'application/pdf');
  v = await form(phone);
  assert.deepStrictEqual([v.paidTo, v.project, v.location, v.reason, v.amount], ['Steel man', 'P-A-1', 'Juba', '', '75.5']); assert.match(v.said, /name on the slip is Sample Steel Works Ltd[\s\S]*Not found on it: what it was for/);
  ok('the next slip to that name: his own name for them, the project and the place are filled in; what is missing is said');

  await phone.run('sheetTyped = false, closeAll(), expenseForm()'); await choose(phone, JPG, 'mtn.jpg', 'image/jpeg');
  v = await form(phone); assert.deepStrictEqual([v.paidTo, v.amount, v.mode, v.cur, v.at], ['Sample Person', '', 'Cash', 'USD', '2026-11-05T09:07']);
  await phone.run("(i => { i.value = '3700'; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('[name=fx]'))"); await pic(phone, 'phone-mobile');
  assert.strictEqual((await form(phone)).amount, '130'); assert.match((await form(phone)).said, /charge of UGX 1,000/);
  await save(phone, { reason: 'Sample transport' }); await phone.until('!outbox.length'); await sync(phone); await sync(mac);
  await mac.run("detail('E', S.expenses.find(e => e.amount === 130).id)"); assert.match(await sheet(mac), /Paid in\s+UGX 481,000, at 3,700 for \$1/); await pic(mac, 'mac-mobile');
  assert.strictEqual(site.gas.fetches.filter(r => r.method === 'delete').length, 1);
  ok('a mobile money screenshot in UGX becomes dollars at the rate given, and both are kept');

  await mac.run('closeAll(), expenseForm()'); await save(mac, { paidTo: 'Tiles', reason: 'Tiles', amount: '6693' });
  await mac.run('expenseForm()'); await choose(mac, receipt({ date: dmy(d9) }), 'r.pdf', 'application/pdf');
  assert.ok(!/in the accounts already/.test((await form(mac)).said), 'nine days apart: not the same payment');
  await mac.run('sheetTyped = false, closeAll(), expenseForm()'); await choose(mac, receipt({ date: dmy(await day(-1)) }), 'r.pdf', 'application/pdf'); await pic(mac, 'mac-maybe');
  assert.match((await form(mac)).said, /may be in the accounts already/);
  await mac.run("document.querySelector('[data-act=slipThere]').click()"); await mac.until("/TB26120900000002/.test(document.querySelector('#sheet').innerText)");
  assert.strictEqual(await mac.run('S.expenses.length'), 3);
  ok('a payment typed in before: the slip is put on it instead of counting the money twice');

  await mac.run('closeAll(), expenseForm()'); await choose(mac, pdf([[10, 10, 'Failed to get response from OF']]), 'swift.pdf', 'application/pdf');
  assert.match(await mac.run("document.querySelector('.askbox').innerText"), /This file is empty/); await mac.run("document.querySelector('.askbox [value=ok]').click()");
  assert.strictEqual(await mac.run("document.querySelector('form[data-form=expense]')._slip"), null); await mac.until("!document.querySelector('.askbox')");
  words = 'a holiday photo'; await choose(mac, JPG, 'photo.jpg', 'image/jpeg'); assert.match((await form(mac)).said, /Could not be read[\s\S]*still be kept/); await pic(mac, 'mac-unread');
  await save(mac, { paidTo: 'Shop', reason: 'Nails', amount: '12' }); await mac.until('!outbox.length');
  assert.strictEqual(await mac.run("filesFor(S.expenses.find(e => e.amount === 12).id).length"), 1);
  ok("the bank's empty file is refused; a photo that cannot be read is still kept with its payment");

  await mac.run('S.link = { ...S.link, v: 30 }, expenseForm()'); await choose(mac, JPG, 'mtn.jpg', 'image/jpeg'); assert.match((await form(mac)).said, /script is version 31/);
  await mac.run("document.querySelector('[data-act=slipOff]').click()"); await choose(mac, advice({ ref: 'TB77', state: 'x', status: 'Rejected by Bank' }), 'no.pdf', 'application/pdf'); assert.match((await form(mac)).said, /did not go through/);
  await mac.run("document.querySelector('[data-act=slipOff]').click()"); v = await form(mac); assert.deepStrictEqual([v.paidTo, v.amount, v.reason, v.at], ['', '', '', undefined]);
  ok('with the older sheet script PDFs still work and a photo says why not; Remove takes back what was filled in');
  assert.deepStrictEqual([mac.errors, phone.errors], [[], []], 'no errors on the page');
  console.log(`Slips: ${said.length} checks passed`); await mac.close(); await phone.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
