// A task from start to end in a real browser: the owner on a computer gives it, the office manager reports on a phone, the owner
// closes it — the built app (docs/) against the real apps-script/Code.gs on fake Google services. Made-up data, on this computer only.
// Usage: node tools/build.js && node tools/check-tasks.js [folder for pictures]   (Chrome on port 9333, see tools/layout-check.js)
'use strict';
const assert = require('assert'), path = require('path');
const { startSite, openWindow } = require('./browser-kit');
const PW = { admin: 'admin-pass1', mary: 'mary-pass1' }, shots = process.argv[2];
const said = [], ok = what => { said.push(what); console.log(`  ok  ${what}`); };
const typeCode = async w => { for (const d of '1234') await w.run(x => document.querySelector(`#lock [data-pin="${x}"]`).click(), d); };
const fill = (w, form, values) => w.run((f, v) => { const el = document.querySelector(`form[data-form=${f}]`); Object.entries(v).forEach(([k, x]) => { const i = el.elements[k]; if (i.type === 'checkbox') i.checked = x; else i.value = x; }); el.requestSubmit(); }, form, values);
const press = (w, act) => w.run(a => { const b = document.querySelector(`#sheet [data-act="${a}"]`) || document.querySelector(`[data-act="${a}"]`); if (!b) throw new Error(`no button ${a}`); b.click(); }, act);
const sync = w => w.run('syncNow()'), sheet = w => w.run("document.querySelector('#sheet').innerText"), pic = (w, n) => shots && w.shot(path.join(shots, `${n}.png`));
async function join(site, who, x) {
  const w = await openWindow(site.invite, x);
  await fill(w, 'join', { username: who, password: PW[who] });
  await w.until("pin && pin.mode === 'new'"); await typeCode(w); await w.until("pin.mode === 'confirm'"); await typeCode(w); await w.until('!pin'); await w.run('closeAll()');
  return w;
}
(async () => {
  setTimeout(() => { console.error('Took more than 80 seconds: stopped'); process.exit(1); }, 80e3).unref();
  const site = await startSite(), key = site.gas.props.KEY;
  site.post({ key, since: 0, push: [{ id: 'settings', k: 'S', u: 1, d: { company: 'Sample Company', pass: { salt: 'a', hash: 'b' } } }, { id: 'P-A-1', k: 'P', u: 1, d: { id: 'P-A-1', name: 'Sample Park' } }] });
  const owner = site.post({ op: 'setup', key, setupCode: site.gas.props.SETUP_CODE, name: 'Sample Admin', username: 'admin', newPassword: PW.admin }).token;
  site.post({ op: 'saveUser', token: owner, user: { name: 'Mary Sample', username: 'mary', role: 'manager', password: PW.mary } });
  site.invite = `${site.url}#join=${Buffer.from(JSON.stringify({ u: `${site.url}exec` })).toString('base64url')}`;
  const [mac, phone] = await Promise.all([join(site, 'admin', { width: 1280 }), join(site, 'mary', { agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' })]);
  assert.strictEqual(await phone.run("!!document.querySelector('.go-tile[data-act=tasks]')"), false);

  await press(mac, 'tasks'); await press(mac, 'newTask');
  await mac.until("document.querySelector('form[data-form=task] [name=who]')?.options.length === 2"); // the logins came
  const mary = await mac.run("[...document.querySelector('form[data-form=task] [name=who]').options].find(o => /Mary/.test(o.text)).value");
  await fill(mac, 'task', { t: 'Buy the sample plant', who: mary, project: 'P-A-1', div: 'Water', next: 'Ask two factories', due: await mac.run('today()'), priv: true });
  await mac.until("/Given to Mary Sample/.test(document.querySelector('#sheet').innerText)");
  const id = await mac.run('tasks()[0].id');
  await press(mac, 'addQuote');
  await mac.run(() => { const f = document.querySelector('form[data-form=quote]'), d = new DataTransfer(); d.items.add(new File(['%PDF-1.4 sample'], 'their quote.pdf', { type: 'application/pdf' })); f.elements.paper.files = d.files; f.elements.sup.value = '__new'; f.elements.supName.value = 'Sample Factory'; f.elements.price.value = '9000'; f.elements.till.value = plusDays(today(), 2); f.requestSubmit(); });
  await mac.until("/holds until/.test(document.querySelector('#sheet').innerText) && !!document.querySelector('.paper.has')");
  ok('the owner makes a task, gives it to a person, and adds a quote with its paper and its last day');
  await sync(mac); await sync(mac); await sync(phone);

  assert.deepStrictEqual(await phone.run('[tasks().length, tasks()[0].stub, tasks()[0].quotes === undefined, S.files.length, S.suppliers.length]'), [1, true, true, 0, 0]);
  ok('it reaches her phone without the price, the supplier or the quote');
  assert.match(await phone.run("bellSheet(), document.querySelector('#sheet').innerText"), /Today: Buy the sample plant\s+Ask two factories/);
  await phone.run("closeAll(), tab = 'menu', render()"); await pic(phone, 'phone-home');
  await phone.run("document.querySelector('.go-tile[data-act=tasks]').click()"); await pic(phone, 'phone-tasks');
  assert.match(await sheet(phone), /Now 1\s+Buy the sample plant/);
  assert.strictEqual(await phone.run("!!document.querySelector('#sheet [data-act=newTask]')"), false);
  await press(phone, 'openNeed');
  assert.ok(!/9,?000|Sample Factory|Papers|Edit|Delete/.test(await sheet(phone)));
  ok('she is reminded on the 🔔 and the home screen, and opens it');
  await phone.run("document.querySelector('form[data-form=report] [name=said][value=done]').click()");
  await fill(phone, 'report', { text: 'Both factories answered.' });
  await phone.until("/Being checked/.test(document.querySelector('#sheet').innerText)"); await pic(phone, 'phone-reported');
  await sync(phone); await sync(mac);

  await mac.run(i => needDetail(i), id);
  assert.match(await sheet(mac), /Mary says it is finished\s+Both factories answered\./); await pic(mac, 'mac-to-check');
  mac.run(i => { taskBack(i); }, id); await mac.until("!!document.querySelector('.askbox')");
  await mac.run("document.querySelector('.askbox input, .askbox textarea').value = 'Ask for the pump photos', document.querySelector('.askbox [value=ok]').click()");
  await mac.until("taskNow(tasks()[0]).said === 'back'"); await sync(mac); await sync(phone);
  assert.match(await phone.run("bellSheet(), document.querySelector('#sheet').innerText"), /Not finished yet: Buy the sample plant\s+“Ask for the pump photos”/);
  ok('she reports it finished; the owner sends it back with what is missing, and she is told');

  await mac.run(i => needDetail(i), id); await press(mac, 'orderNeed');
  await mac.run(() => { const f = document.querySelector('form[data-form=order]'); f.elements.eta.value = plusDays(today(), 60); if (f.elements.pay) f.elements.pay.checked = false; f.requestSubmit(); });
  await mac.until("/Factory\\s+Sample Factory\\s+Price\\s+\\$9,000/.test(document.querySelector('#sheet').innerText)");
  await press(mac, 'payTask');
  assert.deepStrictEqual(await mac.run("(f => [f.elements.need.value === tasks()[0].id, f.elements.paidTo.value, new FormData(f).get('mode')])(document.querySelector('form[data-form=expense]'))"), [true, 'Sample Factory', 'Bank']);
  mac.run(() => { unlock = async () => true; const f = document.querySelector('form[data-form=expense]'); f.elements.amount.value = '2700'; f.requestSubmit(); });
  for (let i = 0; i < 40 && !await mac.run('S.expenses.length'); i++) await mac.run("document.querySelector('.askbox [value=ok]')?.click()").then(() => new Promise(r => setTimeout(r, 150)));
  await mac.until("/Paid\\s+\\$2,700\\s+Left to pay\\s+\\$6,300/.test(document.querySelector('#sheet').innerText)");
  assert.match(await sheet(mac), /Payment slip\s+Still to add/); assert.strictEqual(await mac.run('S.expenses[0].need'), id); await pic(mac, 'mac-paid');
  ok('decided and paid from the task: the payment is in Accounts, what is left shows, and the bank slip is asked for');
  await mac.run(() => { const i = document.querySelector('.paper.need [data-paper=slip]'), d = new DataTransfer(); d.items.add(new File(['%PDF-1.4 slip'], 'slip.pdf', { type: 'application/pdf' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await mac.until("document.querySelectorAll('.paper.has').length === 2");
  await sync(mac); await sync(mac); await sync(phone);
  assert.deepStrictEqual(await phone.run('[S.files.length, S.expenses.length]'), [0, 0]);
  ok('both papers open with one tap; neither they nor the payment reach her phone');
  await mac.run(i => needStep(i, 'received'), id); await sync(mac); await sync(phone);
  assert.deepStrictEqual([await phone.run("tasks().filter(taskOpen).length"), await mac.run('taskCount()'), await mac.run("S.log.filter(l => /sample plant/.test(l.text)).length")], [0, 0, 0]);
  ok('closed, it leaves both to-do lists; a private task left no line in the Change Log');
  await mac.run(i => { const n = needOf(i); update({ needs: S.needs.map(x => (x.id === i ? { ...n, who: myUid(), whoN: 'Sample Admin' } : x)) }); }, id); await sync(mac); await sync(phone);
  assert.deepStrictEqual(await phone.run('[S.needs.length, S.reports.length]'), [0, 0]);
  ok('given to somebody else, it leaves her phone');

  await phone.run('textSizeSheet(), document.querySelector("[name=size][value=\\"1.3\\"]").click()');
  const big = await phone.run("[getComputedStyle(document.body).fontSize, getComputedStyle(document.querySelector('#sheet [name=size]')).fontSize]");
  await phone.go(site.url); await phone.until("!!pin");
  assert.deepStrictEqual([big[0], await phone.run("getComputedStyle(document.body).fontSize"), await mac.run("getComputedStyle(document.body).fontSize")], ['22.1px', '22.1px', '17px']);
  ok('larger letters stay after the app is opened again, on that device only');
  assert.deepStrictEqual([mac.errors, phone.errors], [[], []], 'no errors on the page');
  console.log(`Tasks: ${said.length} checks passed`); await mac.close(); await phone.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
