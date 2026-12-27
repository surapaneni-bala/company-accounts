/* ---------- invoices and quotations (admins; office managers sell from stock, 2 Nov 2026) ---------- */
// An invoice or a quotation (kind I) goes to a client (kind K). Its lines are quantity × unit price, and tax is a
// percentage typed on it — none until someone types one (the tax line is "built but hidden"). The sheet numbers invoices
// in one unbroken series, so making one needs the internet; quotations are numbered by the phone (QT-…) and work offline.
// Once made it is never edited: a mistake is cancelled (kept, stamped) and a copy made. Payments are Money received
// entries that name it (invoice), so what each client owes is always worked out, never typed (calc.js invoiceState).
// someone else's sale reaches an office manager as a stub (only the stock it took, for the warehouse): never shown as an invoice
const invOf = id => S.invoices.find(x => x.id === id && !x.deleted && !x.stub);
const invs = () => live(S.invoices).filter(x => !x.stub);
const seesPaid = () => can('money'); // what was paid and is owed comes from money received: admins only
const clientOf = id => S.clients.find(x => x.id === id && !x.deleted);
const invState = inv => invoiceState(inv, S.credits, today());
const madeFrom = id => invs().find(x => x.from === id && !x.cancelled); // the invoice made from a quotation
const lineAmount = it => Math.round(it.qty * it.price * 100) / 100;
const plusDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const waChat = phone => `https://wa.me/${String(phone).replace(/\D/g, '')}`;
// what invoices still ask for: all of them, or one client's ({ amount, cur } per invoice, for sumText)
const owedBy = clientId => invs().filter(x => sells(x) && (!clientId || x.client === clientId)).map(x => ({ cur: x.cur, amount: invState(x).due })).filter(x => x.amount);
// where an invoice or a quotation stands, in words with an icon; what was paid is told to admins only
function invStateTag(inv) {
  if (inv.cancelled) return stateTag('', 'no', 'Cancelled');
  if (inv.ok === 'waiting') return stateTag('warn', 'clock', 'Price waiting for an admin');
  if (inv.ok === 'rejected') return stateTag('bad', 'no', 'Price refused');
  if (inv.type === 'quote') return madeFrom(inv.id) ? stateTag('ok', 'tick', `Invoiced as ${madeFrom(inv.id).no}`) : inv.due && inv.due < today() ? stateTag('', 'clock', `Expired on ${fmtDate(inv.due)}`) : stateTag('', 'doc', inv.due ? `Open until ${fmtDate(inv.due)}` : 'Open');
  if (!seesPaid()) return '';
  const { state, due } = invState(inv), owed = money(due, inv.cur), by = inv.due ? fmtDate(inv.due) : '';
  return { paid: () => stateTag('ok', 'tick', 'Paid'), overdue: () => stateTag('bad', 'warn', `Overdue since ${by}, ${owed} owed`), part: () => stateTag('warn', 'clock', `Part paid, ${owed} owed${by ? ` by ${by}` : ''}`), unpaid: () => stateTag('', 'clock', `Not paid yet${by ? `, due ${by}` : ''}`) }[state]();
}
function invRow(x, own) { // own: on the client's own page the number is the title, not their name again
  const k = clientOf(x.client);
  return `<button class="row" data-act="openInvoice" data-id="${esc(x.id)}"><span class="ntile ${x.type === 'quote' || x.cancelled ? 'quiet' : ''}">${ico(x.type === 'quote' ? 'doc' : 'receipt')}</span>
    <span class="main"><span class="t"><span class="tt">${esc(own ? x.no : k ? k.name : '—')}</span></span><span class="s">${esc(own ? '' : `${x.no} · `)}${esc(fmtDay(x.date))}${invStateTag(x)}</span></span>
    <span class="amt${x.cancelled ? ' struck' : ''}">${money(invState(x).total, x.cur)}</span></button>`;
}
const invList = (list, none, own) => (list.length ? `<div class="card list inset">${list.map(x => invRow(x, own)).join('')}</div>` : `<p class="muted">${none}</p>`);
// the first things to do with invoices: one to make, a quotation, the clients
const salesActions = (client = '') => `<button class="btn primary" data-act="newInvoice" data-type="invoice" data-client="${esc(client)}">${ico('plus')} New invoice</button>
    <div class="two gap"><button class="btn ghost" data-act="newInvoice" data-type="quote" data-client="${esc(client)}">${ico('doc')} Quotation</button>`;

function salesSheet() {
  const all = invs().sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no)), clients = `<button class="btn ghost" data-act="clients">${ico('people')} Clients</button></div>`;
  if (!seesPaid()) return mySalesSheet(all, clients);
  const open = all.filter(x => x.type === 'invoice' && ['unpaid', 'part', 'overdue'].includes(invState(x).state)).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  const quotes = all.filter(x => x.type === 'quote' && !x.cancelled && !madeFrom(x.id)), late = open.filter(x => invState(x).state === 'overdue').length;
  const done = all.filter(x => !open.includes(x) && !quotes.includes(x)).slice(0, 50), owed = owedBy();
  openSheet(`${head('Invoices and quotations', 'in')}
    <div class="it-top"><span class="muted">Owed by clients</span>${figures(owed)}${late ? stateTag('bad', 'warn', `${late} overdue`) : ''}</div>
    ${salesActions()}${clients}
    <h3 class="subh">Waiting for payment (${open.length})</h3>${invList(open, 'Nothing is owed.')}
    <h3 class="subh">Open quotations (${quotes.length})</h3>${invList(quotes, 'None.')}
    ${done.length ? `<details class="gone"><summary>Paid, cancelled and invoiced (${done.length})</summary>${invList(done, '')}</details>` : ''}`);
  comeBack(salesSheet);
}
// amounts as the page's figure, one line a currency (the two are never added together)
const figures = list => sumText(list).split(' · ').map(t => `<div class="dbig">${esc(t)}</div>`).join('');

// an office manager's invoices and quotations (what was paid is the admins'): those waiting for a price, then the rest
function mySalesSheet(all, clients) {
  const waitingP = all.filter(x => x.ok === 'waiting' && !x.cancelled), rest = all.filter(x => !waitingP.includes(x));
  openSheet(`${head('Invoices and quotations', 'in')}
    ${salesActions()}${clients}
    ${waitingP.length ? `<h3 class="subh">Price waiting for an admin (${waitingP.length})</h3>${invList(waitingP, '')}` : ''}
    <h3 class="subh">Invoices (${rest.filter(x => x.type === 'invoice').length})</h3>${invList(rest.filter(x => x.type === 'invoice').slice(0, 60), 'None yet.')}
    <h3 class="subh">Quotations (${rest.filter(x => x.type === 'quote').length})</h3>${invList(rest.filter(x => x.type === 'quote').slice(0, 40), 'None yet.')}`);
  comeBack(salesSheet);
}

/* ---------- clients ---------- */
function clientsSheet() {
  const ks = live(S.clients).sort((a, b) => a.name.localeCompare(b.name));
  openSheet(`${head('Clients', 'in')}
    <button class="btn primary" data-act="addClient">${ico('plus')} Add a client</button>
    <div class="gap">${ks.length ? `<div class="card list inset">${ks.map(k => { const o = owedBy(k.id); return `<button class="row" data-act="openClient" data-id="${esc(k.id)}"><span class="ava" aria-hidden="true">${esc(initials(k.name))}</span>
      <span class="main"><span class="t"><span class="tt">${esc(k.name)}</span></span><span class="s">${esc([k.phone, k.address].filter(Boolean).join(' · '))}</span></span>
      ${seesPaid() && o.length ? `<span class="amt">${sumText(o)}<small>owes</small></span>` : ''}</button>`; }).join('')}</div>`
      : empty('No clients yet', 'Add one here, or while making an invoice.')}</div>`);
  comeBack(clientsSheet);
}
function clientDetail(id) {
  const k = clientOf(id);
  if (!k) return false;
  const theirs = invs().filter(x => x.client === id).sort((a, b) => b.date.localeCompare(a.date)), o = owedBy(id);
  openSheet(`${head(k.name, 'in', 'Client')}
    ${seesPaid() ? `<div class="it-top">${o.length ? `<span class="muted">Owes</span>${figures(o)}` : stateTag('ok', 'tick', 'Owes nothing')}</div>` : ''}
    ${salesActions(id)}${k.phone ? `<a class="btn ghost" href="${esc(waChat(k.phone))}" target="_blank" rel="noopener">${ico('chat')} WhatsApp</a>` : ''}</div>
    ${facts([['Phone', k.phone], ['Address', k.address], ['Tax number (TIN)', k.tin], ['Note', k.note]])}
    <h3 class="subh">Invoices and quotations (${theirs.length})</h3>${invList(theirs, 'None yet.', true)}
    ${can('edit') ? `<div class="two gap"><button class="btn ghost" data-act="editClient" data-id="${esc(id)}">${ico('pen')} Edit</button>${theirs.length ? '' : `<button class="btn danger" data-act="delClient" data-id="${esc(id)}">${ico('trash')} Delete</button>`}</div>` : ''}`);
  comeBack(() => clientDetail(id));
}
function clientForm(old) {
  const d = old || {};
  openSheet(`${head(old ? 'Edit client' : 'New client', 'in', old?.id)}
    <form data-form="client" data-id="${esc(old?.id || '')}">
      ${textField('name', 'Name', 'Company or person', d.name)}
      <label class="fld"><span>Phone (WhatsApp) <em>(optional)</em></span><input name="phone" type="tel" value="${esc(d.phone)}" maxlength="30" autocomplete="off"></label>
      ${textField('address', 'Address', 'Town, street', d.address, false)}
      ${textField('tin', 'Tax number (TIN)', '', d.tin, false)}
      ${textField('note', 'Note', '', d.note, false)}
      <p class="err"></p>
      <button class="btn primary">${old ? 'Save changes' : 'Add the client'}</button>
    </form>`);
}
const clientFields = v => ({ name: clean(v.name), phone: clean(v.phone), address: clean(v.address), tin: clean(v.tin), note: clean(v.note) });
function newClient(rec) {
  const [[id], seq] = nextIds('K', 1, S.seq), by = myName() || S.lastBy || '';
  update({ clients: [...S.clients, { id, ...rec, by, createdAt: stampSec() }], seq, log: logWith([['Added', id, `Client: ${rec.name}`]], by) });
  return id;
}
function saveClient(f) {
  const old = clientOf(f.dataset.id), rec = clientFields(Object.fromEntries(new FormData(f)));
  if (!rec.name) return formErr(f, 'name', 'Type the client’s name');
  if (!old) { const id = newClient(rec); toast('Client added ✓'); return clientDetail(id); }
  const changes = diff(old, rec), by = myName() || S.lastBy || '';
  if (!changes.length) { closeSheet(); return toast('Nothing changed'); }
  update({ clients: S.clients.map(k => (k.id === old.id ? { ...k, ...rec, editedAt: stampSec(), editedBy: by } : k)), log: logWith([['Edited', old.id, changes.join(' ; ')]], by) });
  toast('Changes saved ✓'); closeSheet();
}
async function deleteClient(id) {
  const k = clientOf(id);
  if (!k || invs().some(x => x.client === id) || !await unlock('Enter the password to delete this client.')) return;
  const by = await confirmBy(`Delete the client "${k.name}"?`);
  if (!by) return;
  if (invs().some(x => x.client === id)) return say(`${k.name} has an invoice now, so they stay in the list.`);
  update({ clients: S.clients.map(x => (x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x)), log: logWith([['Deleted', id, `Client: ${k.name}`]], by) });
  toast('Deleted ✓'); closeAll(); clientsSheet();
}

/* ---------- making one ---------- */
// a line may come from the warehouse: its item (m), name, unit and price (the list price in the invoice's money); how many are in
// stock shows under it. An office manager sells at the list price — her price box is locked — unless an admin allows her a
// discount (Logins); lower waits for an admin (the sheet checks it too).
const priceLocked = () => !can('edit') && !(myOff() > 0);
const stockPick = it => (live(S.stock).length ? `<select name="m" class="ipick" aria-label="From stock"><option value="">Typed, not from stock</option>${items().map(m => `<option value="${esc(m.id)}" ${m.id === it.m ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>` : '<span class="muted">Line</span>');
const listFor = (m, cur, rate) => (!m || !(m.price > 0) ? 0 : cur === 'USD' ? m.price : rate > 0 ? Math.round(m.price * rate) : 0);
const lineRow = (it = {}) => `<div class="iline"><div class="ln-top">${stockPick(it)}${delLine('delLine', 'line')}</div>
  <label><span>What it is</span><input name="t" placeholder="e.g. Cement 42.5, 50 kg bags" value="${esc(it.t)}" maxlength="200" autocomplete="off"></label>
  <div class="iline-n"><label><span>How many</span><input name="qty" inputmode="decimal" value="${esc(it.qty ?? '')}" autocomplete="off"></label><label><span>Unit</span><input name="unit" placeholder="bags" value="${esc(it.unit)}" maxlength="20" autocomplete="off"></label>
  <label><span>Price each</span><input name="price" inputmode="decimal" value="${esc(it.price ?? '')}" autocomplete="off" ${it.keep ? 'data-typed="1"' : ''} ${it.m && priceLocked() ? 'readonly title="The list price: an admin sets prices"' : ''}></label></div><small class="muted ihint"></small></div>`;
// a line picked from stock: its name, unit and list price; again whenever the money or the rate changes (unless a price was typed)
function pickStockLine(row, fresh) {
  const f = row.closest('form'), m = itemOf($('[name=m]', row).value), cur = formCur(f), rate = cur === 'SSP' ? parseAmount(f.elements.rate && f.elements.rate.value) : null;
  if (!m) return;
  if (fresh) { $('[name=t]', row).value = m.name; $('[name=unit]', row).value = m.unit; delete $('[name=price]', row).dataset.typed; }
  const list = listFor(m, cur, rate), price = $('[name=price]', row);
  price.readOnly = priceLocked();
  if (price.readOnly) delete price.dataset.typed; // locked: always the list price
  if (!price.dataset.typed) price.value = list || '';
}
// src: a quotation to invoice, or an earlier one to copy; client: made from a client's page
// pre: the shop's cart (lines from stock) or one stock item's id
function invoiceForm(type, src, client, pre) {
  const last = invs().filter(x => x.type === type).pop() || {}, ks = live(S.clients).sort((a, b) => a.name.localeCompare(b.name)), one = typeof pre === 'string' && itemOf(pre);
  const preLines = Array.isArray(pre) ? pre : one ? [{ m: one.id, t: one.name, unit: one.unit, price: one.price }] : null;
  const d = src ? { ...src } : { client: client || '', cur: 'USD', items: preLines || [{}], tax: last.tax || 0, notes: last.notes || '', bank: last.bank || '', project: '' };
  const dline = (d.items || []).find(it => it.dlv), lines = (d.items || []).filter(it => !it.dlv).map(it => (src ? { ...it, keep: true } : it)); // the delivery charge is asked on its own
  if (!src && !can('edit') && S.link && S.link.rate) d.rate = S.link.rate; // an office manager sells in SSP at the company's rate
  const fromQuote = src && src.type === 'quote' && type === 'invoice';
  openSheet(`${head(Array.isArray(pre) ? 'Check out' : type === 'quote' ? 'New quotation' : 'New invoice', 'in', fromQuote ? `From quotation ${src.no}` : Array.isArray(pre) ? `${pre.length} item${pre.length === 1 ? '' : 's'} from the basket` : '')}
    <form data-form="invoice" data-type="${type}" data-from="${esc(fromQuote ? src.id : '')}" data-cart="${Array.isArray(pre) ? '1' : ''}">
      <label class="fld"><span>Client</span><select name="client">${ks.length && !d.client ? '<option value="" selected disabled>Choose the client…</option>' : ''}${ks.map(k => `<option value="${esc(k.id)}" ${k.id === d.client ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}<option value="__new" ${ks.length ? '' : 'selected'}>A new client…</option></select></label>
      <div class="newk" ${ks.length ? 'hidden' : ''}>${textField('kname', 'New client’s name', 'Company or person', '', false)}<label class="fld"><span>Their phone (WhatsApp) <em>(optional)</em></span><input name="kphone" type="tel" maxlength="30" autocomplete="off"></label>
        ${textField('kaddr', 'Their address', 'Town, street', '', false)}${textField('ktin', 'Tax number (TIN)', '', '', false)}</div>
      <div class="two"><label class="fld"><span>Date</span><input type="date" name="date" value="${today()}" required></label>
        <label class="fld"><span>${type === 'quote' ? 'Valid until' : 'Pay by'}</span><input type="date" name="due" value="${plusDays(today(), type === 'quote' ? 30 : 14)}"></label></div>
      ${curChips(d.cur)}
      ${rateField(d.cur, d.rate).replace('<label class="fld ratef"', '<label class="fld ratef" data-stock-rate')}
      <h3 class="subh">Lines</h3>
      <div class="ilines">${(lines.length ? lines : [{}]).map(lineRow).join('')}</div><button type="button" class="btn small ghost" data-act="addLine">${ico('plus')} Another line</button>
      <div class="fld"><span>The goods</span><div class="segs pair"><label><input type="radio" name="dl" value="collect" ${d.dl === 'deliver' || dline ? '' : 'checked'}><span>They collect</span></label><label><input type="radio" name="dl" value="deliver" ${d.dl === 'deliver' || dline ? 'checked' : ''}><span>We deliver</span></label></div></div>
      <div class="dl-only">${textField('addr', 'Deliver to', 'e.g. Gudele block 3', d.addr || '', false)}
        <label class="fld"><span>Delivery charge <em>(empty: free delivery)</em></span><input name="dcharge" inputmode="decimal" value="${esc(dline ? dline.price : '')}" placeholder="0" autocomplete="off"></label></div>
      <details class="more"${d.tax || d.bank || d.project || d.notes ? ' open' : ''}><summary>Tax, bank details, project and notes</summary>
      <label class="fld"><span>Tax % <em>(empty: none)</em></span><input name="tax" inputmode="decimal" value="${d.tax || ''}" placeholder="e.g. 18" autocomplete="off"></label>
      <label class="fld"><span>Pay into <em>(printed on it)</em></span><select name="bank"><option value="">No bank details</option>${bankList().map(b => `<option value="${esc(b.id)}" ${b.id === d.bank ? 'selected' : ''}>${esc(`${b.bank} · ${b.cur} · ${b.number}`)}</option>`).join('')}</select></label>
      ${projectSelect(d.project || '', true)}
      <label class="fld"><span>Notes and terms <em>(optional)</em></span><textarea class="plain" name="notes" rows="3" maxlength="600" placeholder="e.g. Delivery to site included.">${esc(d.notes)}</textarea></label></details>
      ${brandNote()}${mySigField()}
      <div class="foot"><div class="btotal itotal"></div><p class="err"></p>
      <button class="btn primary">Make the ${type === 'quote' ? 'quotation' : 'invoice'}</button></div>
    </form>`);
  const f = $('#sheet form');
  if (!can('edit') && S.link && S.link.rate > 0) { f.elements.rate.value = S.link.rate; f.elements.rate.readOnly = true; }
  refreshInvoice(f);
  showMySigField();
}
// the lines typed, and which one is not complete; empty lines are skipped
function invoiceLines(f) {
  const rows = $$('.iline', f).map(el => ({ m: $('[name=m]', el) && itemOf($('[name=m]', el).value) ? $('[name=m]', el).value : '', t: clean($('[name=t]', el).value), q: $('[name=qty]', el).value.trim(), unit: clean($('[name=unit]', el).value), p: $('[name=price]', el).value.trim(), el }))
    .filter(r => r.m || r.t || r.q || r.p);
  const items = rows.map(r => ({ t: r.t, qty: parseAmount(r.q), unit: r.unit, price: parseAmount(r.p), ...(r.m ? { m: r.m } : {}) }));
  const bad = rows.find((r, i) => !items[i].t || items[i].qty === null || items[i].price === null);
  return { items, bad };
}
function refreshInvoice(f) {
  const { items, } = invoiceLines(f), tax = parseAmount(f.elements.tax.value) || 0, cur = formCur(f), dl = f.elements.dl.value, charge = dl === 'deliver' ? parseAmount(f.elements.dcharge.value) || 0 : 0;
  const ok = [...items.filter(it => it.t && it.qty && it.price), ...(charge > 0 ? [{ qty: 1, price: charge }] : [])];
  const t = invoiceTotals({ items: ok, tax });
  // from stock: how many are there, and how far below the list price it is (an office manager: 1 % at most, or an admin approves)
  const b = book(), rate = cur === 'SSP' ? parseAmount(f.elements.rate.value) : null, stockLines = $$('.iline', f).filter(el => $('[name=m]', el) && itemOf($('[name=m]', el).value));
  $$('.iline', f).forEach(el => {
    const m = $('[name=m]', el) && itemOf($('[name=m]', el).value), hint = $('.ihint', el);
    if (!m) { hint.textContent = ''; return; }
    const list = listFor(m, cur, rate), price = parseAmount($('[name=price]', el).value), qty = parseAmount($('[name=qty]', el).value), have = b[m.id] ? b[m.id].qty : 0, off = price !== null ? belowList(price, list) : 0;
    const over = off > myOff() + 1e-9;
    hint.innerHTML = `${qty > have ? stateTag('bad', 'warn', `Only ${plain(have)} ${m.unit} in stock`) : `${plain(have)} ${esc(m.unit)} in stock`} · ${priceLocked() ? 'list price' : list ? `list price ${money(list, cur)}` : cur === 'SSP' ? 'type the rate above for its price' : 'no list price yet'}${off ? `<br>${stateTag(over ? 'warn' : '', over ? 'clock' : 'down', `${plain(off)} % below the list price${over ? ': an admin must approve it' : ''}`)}` : ''}`;
  });
  const rateBox = $('[data-stock-rate]', f);
  rateBox.hidden = !(cur === 'SSP' && stockLines.length); $('input', rateBox).required = !rateBox.hidden;
  $('.dl-only', f).hidden = dl !== 'deliver';
  $('.itotal', f).innerHTML = `<span>Total${tax && ok.length ? `<small>${money(t.sub, cur)} + tax ${plain(tax)} %</small>` : ''}</span><b>${ok.length ? money(t.total, cur) : '—'}</b>`;
  $('.newk', f).hidden = f.elements.client.value !== '__new';
}
async function saveInvoice(f) {
  const type = f.dataset.type, v = Object.fromEntries(new FormData(f)), cur = formCur(f), { items, bad } = invoiceLines(f);
  const tax = v.tax.trim() ? parseAmount(v.tax) : 0, newName = clean(v.kname), dl = v.dl === 'deliver' ? 'deliver' : 'collect';
  if (v.client === '__new' ? !newName : !clientOf(v.client)) return formErr(f, v.client === '__new' ? 'kname' : 'client', 'Who is it for?');
  if (!items.length) return formErr(f, null, 'Add at least one line: what, quantity and unit price.');
  if (bad) { $('[name=t]', bad.el).focus(); return formErr(f, null, 'Each line needs what it is, a quantity and a unit price.'); }
  if (tax === null || tax > 100) f.elements.tax.closest('details').open = true;
  if (tax === null || tax > 100) return formErr(f, 'tax', 'Type the tax as a percentage, like 18 — or leave it empty');
  if (!DATE_RE.test(v.date)) return formErr(f, 'date', 'Choose the date');
  if (v.due && v.due < v.date) return formErr(f, 'due', 'It cannot be due before its date');
  const charge = dl === 'deliver' && String(v.dcharge || '').trim() ? parseAmount(v.dcharge) : 0;
  if (charge === null) return formErr(f, 'dcharge', 'Type the delivery charge, like 25 — or leave it empty for free delivery');
  // from stock: the list price as the item has it now (never what the form says), enough in stock, and the price rule
  const stockLines = items.filter(it => it.m), rate = cur === 'SSP' && stockLines.length ? parseAmount(v.rate) : null;
  if (stockLines.length && cur === 'SSP' && !(rate > 0)) return formErr(f, 'rate', RATE_ERR);
  stockLines.forEach(it => { it.list = listFor(itemOf(it.m), cur, rate); });
  const noPrice = stockLines.find(it => !(it.list > 0));
  if (noPrice) return formErr(f, null, `${itemOf(noPrice.m).name} has no selling price yet. An admin sets it in the Warehouse.`);
  const src = f.dataset.from && invOf(f.dataset.from), mine = signedIn() ? session.user.id : '';
  const usedQuote = src && invs().some(x => x.from === src.id && !x.cancelled && x.ok !== 'waiting' && x.ok !== 'rejected'), approvedQuote = src && src.type === 'quote' && src.ok === 'approved' && src.uid === mine && src.cur === cur && !usedQuote ? src : null;
  const quotedQty = m => (approvedQuote ? approvedQuote.items.filter(q => q.m === m).reduce((t, q) => t + q.qty, 0) : 0), soldQty = m => stockLines.filter(it => it.m === m).reduce((t, it) => t + it.qty, 0);
  const offOk = it => belowList(it.price, it.list) <= myOff() + 1e-9 || (approvedQuote && soldQty(it.m) <= quotedQty(it.m) + 1e-9 && approvedQuote.items.some(q => q.m === it.m) && it.price >= Math.max(...approvedQuote.items.filter(q => q.m === it.m).map(q => q.price)) - 1e-9);
  // what the questions below are answered on: prices, stock, the client, the quotation. A sync can change them while one is open
  const basis = () => { const b = book(); return JSON.stringify([v.client === '__new' || !!clientOf(v.client), f.dataset.from && (invOf(f.dataset.from) || {}).ok, !!(src && madeFrom(src.id)), stockLines.map(it => [listFor(itemOf(it.m), cur, rate), b[it.m] && b[it.m].qty])]); }, asked = basis();
  const typedLines = items.filter(it => !it.m), lowRate = !can('edit') && cur === 'SSP' && stockLines.length && S.link && S.link.rate > 0 && rate < S.link.rate * (1 - myOff() / 100) - 1e-9;
  const noRate = !can('edit') && cur === 'SSP' && stockLines.length > 0 && !(S.link && S.link.rate > 0); // the sheet has told this phone no company rate yet
  const needsApproval = !can('edit') && (stockLines.some(it => !offOk(it)) || typedLines.length > 0 || lowRate || noRate);
  if (type === 'invoice') {
    const b = book(), want = {};
    stockLines.forEach(it => { want[it.m] = (want[it.m] || 0) + it.qty; });
    const over = Object.entries(want).find(([m, q]) => q > (b[m] ? b[m].qty : 0) + 1e-9);
    if (over) { const m = itemOf(over[0]), have = b[m.id] ? b[m.id].qty : 0; if (!can('edit')) return formErr(f, null, `Only ${plain(have)} ${m.unit} of ${m.name} are in stock.`); if (!await sure(`Only ${plain(have)} ${m.unit} of ${m.name} are in stock, and this sells ${plain(over[1])}.\n\nMake it anyway?`, 'Make it anyway')) return; }
  }
  if (can('edit') && seesCost()) { // an admin selling below what it cost is asked first
    const b = book(), under = stockLines.find(it => b[it.m] && b[it.m].avg > 0 && toUsd(it.price, cur, rate) < b[it.m].avg - 0.005);
    if (under && !await sure(`${itemOf(under.m).name} sells here for less than it cost (${usd4(b[under.m].avg)} landed). Make it anyway?`, 'Make it anyway')) return;
  }
  const why = [...stockLines.filter(it => !offOk(it)).map(it => `${itemOf(it.m).name}: ${money(it.price, cur)} (list ${money(it.list, cur)}, ${plain(belowList(it.price, it.list))} % below)`),
    ...typedLines.map(it => `"${it.t}" is typed, not from stock`), ...(lowRate ? [`The rate ${plain(rate)} is below the company's ${plain(S.link.rate)}`] : []), ...(noRate ? [`No company SSP rate has reached this ${thisDevice()} yet`] : [])];
  if (needsApproval && !await sure(`An admin must approve this first:\n${why.join('\n')}\n\nSend it to an admin? It is made only when they approve.`, 'Send to an admin')) return;
  if (basis() !== asked) { refreshInvoice(f); return formErr(f, null, 'A price, the stock or the client changed while you were answering. Check the lines and make it again.'); }
  let no;
  $('.err', f).textContent = 'Making it…';
  if (needsApproval) { const [[q], seq] = nextIds(type === 'quote' ? 'QT' : 'REQ', 1, S.seq); update({ seq }); no = q; } // numbered when approved
  else if (type === 'invoice') { // the next number in the company's one series, from the sheet
    if (!S.link) return formErr(f, null, `Invoices are numbered by the Google Sheet. Connect this ${thisDevice()} to it first.`);
    try { no = (await callServer(S.link, { op: 'number' })).no; }
    catch (e) { return formErr(f, null, e.offline ? 'Making an invoice needs the internet: the Google Sheet gives it the next number, so numbers never repeat or skip.' : e.message); }
  } else { const [[q], seq] = nextIds('QT', 1, S.seq); update({ seq }); no = q; }
  const client = v.client === '__new' ? newClient({ name: newName, phone: clean(v.kphone), address: clean(v.kaddr), tin: clean(v.ktin), note: '' }) : v.client;
  if (f.dataset.cart) cart = {}; // sold: the shop's cart starts empty again
  const by = myName() || S.lastBy || '', [[id], seq] = nextIds('I', 1, S.seq), addr = dl === 'deliver' ? clean(v.addr) : '';
  const lines = [...items, ...(charge > 0 ? [{ t: `Delivery${addr ? ` to ${addr}` : ''}`, qty: 1, unit: 'trip', price: charge, dlv: true }] : [])];
  const inv = { id, type, no, client, date: v.date, due: v.due || '', cur, items: lines, tax: tax || 0, bank: bankOf(v.bank) ? v.bank : '', project: v.project || '', notes: String(v.notes || '').trim().slice(0, 600),
    ...(stockLines.length ? { dl, ...(addr ? { addr } : {}) } : {}), ...(rate ? { rate } : {}),
    ...(needsApproval ? { ok: 'waiting' } : approvedQuote && !can('edit') ? { ok: 'approved', okBy: approvedQuote.okBy } : {}),
    ...(f.dataset.from ? { from: f.dataset.from } : {}), check: newCheck(), by, createdAt: stampSec() };
  update({ invoices: [...S.invoices, inv], seq, log: logWith([['Made', id, `${type === 'quote' ? 'Quotation' : 'Invoice'} ${no} for ${(clientOf(client) || {}).name || ''}: ${money(invoiceTotals(inv).total, cur)}${needsApproval ? ' — price waiting for an admin' : ''}`]], by) });
  if (needsApproval) { toast('Sent to an admin ✓ It is made when they approve the price'); return invoiceDetail(id); }
  await makeInvoicePdf(inv, await approvalFrom(f));
}
// An admin approves an office manager's price below the list (the invoice then takes its number and its PDF is made), or refuses it
// (another admin may decide, or cancel it, while this phone asks for a code, a reason or a number: each looks again before it writes)
const priceWaiting = id => { const x = invOf(id); return x && x.ok === 'waiting' && !x.cancelled ? x : null; };
function decidedAlready(id) {
  const x = invOf(id);
  if (x) invoiceDetail(id);
  return say(!x ? 'This invoice is no longer there.' : x.cancelled ? `${x.no} was cancelled meanwhile.` : `${x.okBy || 'Another admin'} has already ${x.ok === 'rejected' ? 'refused' : 'approved'} this price.`);
}
let approving = ''; // a second tap while the sheet gives the number would take another number
async function approvePrice(id) {
  if (!priceWaiting(id) || !can('edit') || !await unlock('Enter the password to approve the price.')) return;
  let x = priceWaiting(id), no = x && x.no;
  if (!x) return decidedAlready(id);
  if (x.type === 'invoice') {
    if (approving === id) return;
    approving = id;
    try { no = (await callServer(S.link, { op: 'number' })).no; }
    catch (e) { return say(e.offline ? 'Approving an invoice needs the internet: the Google Sheet gives it its number.' : e.message); }
    finally { approving = ''; }
    x = priceWaiting(id);
    if (!x) return decidedAlready(id);
  }
  const by = myName() || S.lastBy || '', done = { ...x, no, ok: 'approved', okBy: by, okAt: stampSec() };
  update({ invoices: S.invoices.map(y => (y.id === id ? done : y)), log: logWith([['Approved', id, `Price on ${no} for ${(clientOf(x.client) || {}).name || ''} (asked by ${x.by})`]], by) });
  const sig = await mySignature();
  await makeInvoicePdf(done, sig ? { sig, name: myName(), date: fmtDate(today()) } : null);
}
async function refusePrice(id) {
  if (!priceWaiting(id) || !can('edit') || !await unlock('Enter the password to refuse the price.')) return;
  const why = clean(await askText('Why is the price refused?\n\nThey will see this.', 'Too far below the list price', 'Refuse'));
  if (!why) return;
  const x = priceWaiting(id);
  if (!x) return decidedAlready(id);
  const by = myName() || S.lastBy || '';
  update({ invoices: S.invoices.map(y => (y.id === id ? { ...y, ok: 'rejected', okBy: by, okAt: stampSec(), why } : y)), log: logWith([['Refused', id, `Price on ${x.no}: ${why}`]], by) });
  toast('Refused ✓'); invoiceDetail(id);
}
// the price requests an admin decides on (Changes to approve)
const priceWaits = () => invs().filter(x => x.ok === 'waiting' && !x.cancelled);
function priceCard(x) {
  const k = clientOf(x.client), t = invoiceTotals(x);
  return `<section class="card pad price-card"><h3>${x.type === 'quote' ? 'Quotation' : 'Invoice'} for ${esc(k ? k.name : '—')}</h3><div class="dbig">${money(t.total, x.cur)}</div>
    <ul>${x.items.filter(it => !it.dlv).map(it => { const list = it.m ? listFor(itemOf(it.m), x.cur, x.rate) : 0, off = belowList(it.price, list);
      return `<li><span>${esc(it.t)}</span><b>${plain(it.qty)} × ${money(it.price, x.cur)}</b>${it.m ? (off ? stateTag('warn', 'down', `${plain(off)} % below the list price of ${money(list, x.cur)}`) : `<small class="muted">${list ? `List price ${money(list, x.cur)}` : 'No list price'}</small>`) : stateTag('warn', 'pen', 'Typed, not from stock')}</li>`; }).join('')}</ul>
    ${x.cur === 'SSP' && x.rate ? `<p class="muted">At ${plain(x.rate)} SSP for 1 USD${S.link && S.link.rate ? ` (the company's newest: ${plain(S.link.rate)})` : ''}.</p>` : ''}
    <p class="muted">Asked by ${esc(x.by)}, ${esc(fmtAbs(String(x.createdAt).slice(0, 16)))}</p>
    <div class="two"><button class="btn ghost" data-act="refusePrice" data-id="${esc(x.id)}">Refuse</button><button class="btn primary" data-act="approvePrice" data-id="${esc(x.id)}">Approve</button></div></section>`;
}
// the PDF, kept with it (and sent up to Drive), then offered for sending
async function makeInvoicePdf(inv, approval) {
  toast('Making the PDF…');
  inv = invOf(inv.id) || inv;
  try {
    const blob = await renderStatement(invoiceSpec(inv, approval)), k = clientOf(inv.client), name = `${inv.no} ${fileSafe(k ? k.name : '')}.pdf`;
    await keepFile({ for: inv.id, type: inv.type, no: inv.no, name, mime: 'application/pdf', check: inv.check }, await blob.arrayBuffer());
    readySheet(inv.type === 'quote' ? 'QUOTATION' : 'INVOICE', inv.no, blob, name);
  } catch (e) { await say(`The PDF could not be made: ${e.message}\n\nOpen it from the list to try again.`); invoiceDetail(inv.id); }
}
function invoiceSpec(inv, approval) {
  const k = clientOf(inv.client) || {}, t = invoiceTotals(inv), isQ = inv.type === 'quote', b = bankOf(inv.bank);
  return { title: isQ ? 'QUOTATION' : 'INVOICE', no: inv.no, date: fmtDate(inv.date), check: inv.check, stampDate: inv.date.split('-').reverse().join('-'), ref: inv.id,
    info: [[isQ ? 'Quotation for' : 'Bill to', k.name || '—'], [isQ ? 'Valid until' : 'Pay by', inv.due ? fmtDate(inv.due) : '—'], ['Phone', k.phone || '—'], ['Address', k.address || '—'], ...(k.tin ? [['TIN', k.tin]] : [])],
    sections: [{ title: isQ ? 'Quoted' : 'Items', cols: [{ h: 'Description', w: 430, wrap: true }, { h: 'Qty', w: 110, right: true }, { h: 'Unit', w: 110 }, { h: 'Unit price', w: 190, right: true }, { h: 'Amount', w: 220, right: true }],
      rows: inv.items.map(it => [it.t, plain(it.qty), it.unit || '', slipMoney(it.price, inv.cur), slipMoney(lineAmount(it), inv.cur)]) }],
    summary: [...(t.tax ? [['Subtotal', slipMoney(t.sub, inv.cur)], [`Tax ${plain(inv.tax)}%`, slipMoney(t.tax, inv.cur)]] : []), [isQ ? 'Total' : 'Total due', slipMoney(t.total, inv.cur), true]],
    verdict: null,
    notes: [['Amount in words', [amountInWords(t.total, inv.cur)]], ...(inv.dl ? [['Delivery', [inv.dl === 'deliver' ? `Delivered by us${inv.addr ? ` to ${inv.addr}` : ''}, with a delivery note to sign.` : 'Collected by the client from our warehouse, with a delivery note to sign.']]] : []), ...(b ? [['Pay into', bankLines(b).map(([kk, vv]) => (kk ? `${kk}: ${vv}` : vv))]] : []), ...(inv.notes ? [['Notes', inv.notes.split('\n')]] : [])],
    approvals: true, preparedBy: inv.by || '', preparedSign: approval && approval.name === inv.by ? approval : null, approval };
}

/* ---------- one invoice or quotation ---------- */
function invoiceDetail(id) {
  const inv = invOf(id);
  if (!inv) return false;
  const k = clientOf(inv.client), st = invState(inv), t = invoiceTotals(inv), isQ = inv.type === 'quote', made = isQ && madeFrom(id), b = bankOf(inv.bank);
  const pdfFile = filesFor(id).filter(f => f.type === inv.type).pop(), pays = live(S.credits).filter(c => c.invoice === id).sort(byAt);
  const held = inv.ok === 'waiting' || inv.ok === 'rejected', send = !isQ && sells(inv) ? toSend(inv, S.deliveries) : [], dns = live(S.deliveries).filter(d => d.inv === id), asks = inv.ok === 'waiting' && !inv.cancelled;
  const more = inv.cancelled ? `On ${fmtAbs(String(inv.cancelled).slice(0, 16))}${inv.cancelledBy ? ` by ${inv.cancelledBy}` : ''}${inv.cancelReason ? `: ${inv.cancelReason}` : ''}.`
    : asks ? (can('edit') ? '' : 'An admin looks at its prices first. It is numbered and made when they approve.')
    : inv.ok === 'rejected' ? `${inv.okBy || 'An admin'} refused it${inv.why ? `: ${inv.why}` : ''}. Copy it as new with another price.` : '';
  const pdfBtn = kind => (pdfFile ? `<button class="btn ${kind}" data-act="showFile" data-id="${esc(pdfFile.id)}">${ico('send')} Open or send</button>` : `<button class="btn ${kind}" data-act="remakeInvoice" data-id="${esc(id)}">${ico('doc')} Make the PDF</button>`);
  const noteBtn = kind => `<button class="btn ${kind}" data-act="deliveryForm" data-inv="${esc(id)}">${ico('truck')} Make a delivery note</button>`;
  // the one thing to do next is first and navy: the money, the invoice of a quotation, the goods, else the paper itself
  const next = held || inv.cancelled ? '' : seesPaid() && !isQ && st.due ? 'pay' : isQ && !made ? 'invoice' : send.length ? 'note' : 'pdf';
  const first = { pay: `<button class="btn primary" data-act="payInvoice" data-id="${esc(id)}">${ico('cash')} Record a payment</button>`, invoice: `<button class="btn primary" data-act="quoteToInvoice" data-id="${esc(id)}">${ico('receipt')} Make the invoice</button>`, note: noteBtn('primary'), pdf: pdfBtn('primary') }[next] || '';
  const wa = k && k.phone ? `<a class="btn ghost" href="${esc(waChat(k.phone))}" target="_blank" rel="noopener">${ico('chat')} WhatsApp</a>` : '';
  openSheet(`${head(`${isQ ? 'Quotation' : 'Invoice'} ${inv.no}`, 'in', k ? k.name : '')}
    ${asks && can('edit') ? priceCard(inv) : `<div class="it-top"><div class="dbig">${money(t.total, inv.cur)}</div>${invStateTag(inv)}${more ? `<p class="muted">${esc(more)}</p>` : ''}</div>`}
    ${first}
    <div class="two gap">${held || next === 'pdf' ? '' : pdfBtn('ghost')}${wa}</div>
    ${facts([['Date', fmtDate(inv.date)], [isQ ? 'Valid until' : 'Pay by', inv.due && fmtDate(inv.due)], ['Pay into', b && `${b.bank} · ${b.number}`], ['Project', inv.project && projName(inv.project)], ['Made by', inv.by], ['Check code', inv.check]])}
    <h3 class="subh">Lines</h3><div class="card list inset">${inv.items.map(it => `<div class="mrow"><span>${esc(it.t)}</span><span class="muted">${plain(it.qty)} ${esc(it.unit || '')} × ${money(it.price, inv.cur)}</span><b>${money(lineAmount(it), inv.cur)}</b></div>`).join('')}
      ${t.tax ? `<div class="mrow"><span>Tax</span><span class="muted">${plain(inv.tax)} % of ${money(t.sub, inv.cur)}</span><b>${money(t.tax, inv.cur)}</b></div><div class="mrow total"><span>Total</span><span></span><b>${money(t.total, inv.cur)}</b></div>` : ''}</div>
    ${!isQ && sells(inv) && inv.items.some(it => it.m) ? `<h3 class="subh">Delivery</h3>
      <p class="ln-hint">${send.length ? stateTag('warn', 'truck', `Still to send: ${send.map(l => `${plain(l.qty)} ${(itemOf(l.m) || {}).unit || ''} ${(itemOf(l.m) || {}).name || ''}`).join(', ')}`) : stateTag('ok', 'tick', 'Everything has left on a delivery note')}<br><span class="muted">${inv.dl === 'deliver' ? `We deliver${inv.addr ? ` to ${esc(inv.addr)}` : ''}.` : 'They collect.'}</span></p>
      ${send.length && next !== 'note' ? noteBtn('ghost') : ''}${dns.length ? `<div class="card list inset gap">${dns.map(d => deliveryRow(d, true)).join('')}</div>` : ''}` : ''}
    ${isQ || !seesPaid() ? '' : `<h3 class="subh">Payments (${pays.length})</h3>${pays.length ? `<div class="card list inset">${pays.map(x => itemRow(x, 'R', true)).join('')}</div>` : '<p class="muted">Nothing received yet.</p>'}`}
    <div class="two gap"><button class="btn ghost" data-act="copyInvoice" data-id="${esc(id)}">${ico('plus')} Copy as new</button>${can('edit') && !inv.cancelled && !pays.length && !dns.length ? `<button class="btn danger" data-act="cancelInvoice" data-id="${esc(id)}">${ico('no')} Cancel it</button>` : ''}</div>`);
  askInto('I', inv);
  comeBack(() => invoiceDetail(id));
}
// what was owed when the payment form opened: another phone may record a payment, or cancel it, while the form is open
let payFrom = {};
function invoiceMoved(id) {
  const inv = invOf(id), due = inv && !inv.cancelled ? invState(inv).due : 0;
  if (!inv || inv.cancelled) return 'This invoice was cancelled meanwhile. If money came in, record it under Money received.';
  if (payFrom.id !== id || payFrom.due === due) return '';
  payFrom = { id, due };
  return due ? `Another payment for ${inv.no} was recorded meanwhile: ${money(due, inv.cur)} is still owed. Correct the amount, then save.` : `${inv.no} was paid meanwhile, so nothing is owed. Save only if more money came in.`;
}
function payInvoice(id) {
  const inv = invOf(id), st = inv && invState(inv), k = inv && clientOf(inv.client);
  if (!st || !st.due) return;
  payFrom = { id, due: st.due };
  creditForm(null, inv.project, { cur: inv.cur, amount: st.due, note: `${inv.no} — ${k ? k.name : ''}`, invoice: id, hint: `Payment for invoice ${inv.no}: ${money(st.due, inv.cur)} still owed. Change the amount if they paid part.` });
}
// why it cannot be cancelled (any more): looked at before asking, and again before writing; '' = it can
function whyNotCancel(id) {
  const inv = invOf(id);
  return !inv ? 'It is no longer there.' : inv.cancelled ? `${inv.no} is cancelled already.` : live(S.credits).some(c => c.invoice === id) ? `A payment for ${inv.no} was recorded, so it cannot be cancelled.`
    : live(S.deliveries).some(d => d.inv === id) ? `${inv.no} has a delivery note, so it cannot be cancelled.` : '';
}
async function cancelInvoice(id) {
  const inv = invOf(id);
  if (whyNotCancel(id) || !await unlock('Enter the password to cancel it.')) return;
  const why = clean(await askText(`Why is ${inv.no} cancelled?\n\nIt is printed on the stamped copy.`, 'Made by mistake', 'Next'));
  if (!why) return;
  const by = await confirmBy(`Cancel ${inv.no}? It is kept, stamped CANCELLED. Make a copy to send a corrected one.`, 'Yes, cancel it');
  if (!by) return;
  const stop = whyNotCancel(id);
  if (stop) { await say(stop); return invoiceDetail(id); }
  const at = stampSec();
  update({ invoices: S.invoices.map(x => (x.id === id ? { ...x, cancelled: at, cancelledBy: by, cancelReason: why } : x)), log: logWith([['Cancelled', id, `${inv.no}: ${why}`]], by) });
  const f = filesFor(id).filter(x => x.type === inv.type && !x.cancelled).pop();
  if (f) await patchFile(f, { cancelled: at, cancelledBy: by, cancelReason: why });
  toast('Cancelled ✓ — kept, stamped');
  invoiceDetail(id);
}
async function remakeInvoice(id) {
  const sig = await mySignature(), inv = invOf(id);
  if (inv) makeInvoicePdf(inv, sig ? { sig, name: myName(), date: fmtDate(today()) } : null);
}
