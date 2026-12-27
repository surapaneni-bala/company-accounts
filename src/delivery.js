/* ---------- delivery notes (owner, 2 Nov 2026): every load leaves on one, and comes back signed ---------- */
// Made when the goods leave (for a sale, or goods used on a project's site): what is on the vehicle, who takes it, the vehicle,
// what the client pays for delivery and what it costs us, a photo of the load. Its PDF goes with the driver (printed or on
// WhatsApp). Once there, who received what is added — most drivers have no app: they bring back (or send on WhatsApp) a photo of
// the slip the receiver signed and of the goods delivered; or the receiver signs on the phone. Nothing on the note changes after
// it is made (the sheet allows only its receipt to be added), it can never carry more than was sold, and the receiver signs for
// what arrived — less than was sent shows as SHORT to the admins.
const deliveryOf = id => S.deliveries.find(x => x.id === id && !x.deleted);
const dnState = d => (d.status === 'out' ? 'out' : receivedOf(d).short ? 'short' : 'done');
const dnStateTag = d => ({ out: () => stateTag('warn', 'truck', 'On the way'), short: () => stateTag('bad', 'warn', 'Less arrived than was sent'), done: () => stateTag('ok', 'tick', 'Received') })[dnState(d)]();
function deliveryRow(d, own) { // own: on the page of the sale it belongs to, its number is the title, not the client again
  const who = d.how === 'collect' ? `collected by ${d.driver || '?'}` : [d.driver, d.vehicle].filter(Boolean).join(', ');
  return `<button class="row" data-act="openDelivery" data-id="${esc(d.id)}"><span class="ntile ${d.status === 'out' ? 'warn' : 'quiet'}">${ico('truck')}</span>
    <span class="main"><span class="t"><span class="tt">${esc(own ? d.no : d.to)}</span></span><span class="s">${esc([own ? '' : d.no, fmtDay(d.date), who].filter(Boolean).join(' · '))}${dnStateTag(d)}</span></span></button>`;
}
// what the note is for: a sale (its client, address, delivery charge) or goods used on a project (its site)
function deliveryFor({ inv, out }) {
  if (inv) {
    const x = invOf(inv), k = x && clientOf(x.client);
    if (!x || !sells(x)) return null;
    const charge = x.items.filter(it => it.dlv).reduce((t, it) => t + lineAmount(it), 0);
    return { inv, title: `${x.no} · ${k ? k.name : ''}`, to: k ? k.name : '', phone: k ? k.phone || '' : '', addr: x.addr || '', how: x.dl === 'collect' ? 'collect' : 'deliver', lines: toSend(x, S.deliveries), charge, cur: x.cur };
  }
  const o = S.stockOut.find(y => y.id === out && !y.deleted);
  return o ? { out, title: `${OUT_KIND[o.kind][0]} · ${o.project ? projName(o.project) : o.to || fmtDate(o.date)}`, to: o.project ? projName(o.project) : o.to || '', addr: '', how: 'deliver', lines: o.lines.map(l => ({ m: l.m, qty: Math.abs(l.qty) })), charge: 0, cur: 'USD' } : null;
}
function deliveryForm(b) {
  const src = deliveryFor({ inv: b.dataset ? b.dataset.inv : b.inv, out: b.dataset ? b.dataset.out : b.out });
  if (!src) return toast(`Not found on this ${thisDevice()}`);
  if (!src.lines.length) return toast('Everything on it has a delivery note already ✓');
  openSheet(`${head('New delivery note', 'out', src.title)}
    <form data-form="delivery" data-inv="${esc(src.inv || '')}" data-out="${esc(src.out || '')}">
      <div class="fld"><span>How does it go?</span><div class="segs pair"><label><input type="radio" name="how" value="deliver" ${src.how === 'deliver' ? 'checked' : ''}><span>We deliver</span></label><label><input type="radio" name="how" value="collect" ${src.how === 'collect' ? 'checked' : ''}><span>They collect</span></label></div></div>
      <h3 class="subh">What goes now</h3>
      <div class="card list inset">${src.lines.map(l => { const m = itemOf(l.m) || { name: l.m, unit: '' }; return `<label class="count-row"><span><b>${esc(m.name)}</b><small class="muted">up to ${plain(l.qty)} ${esc(m.unit)}</small></span><input name="q-${esc(l.m)}" data-max="${l.qty}" inputmode="decimal" value="${l.qty}" autocomplete="off" aria-label="How many ${esc(m.name)}"></label>`; }).join('')}</div>
      <h3 class="subh">Where to</h3>
      ${textField('to', 'Client or site', '', src.to)}
      ${textField('addr', 'Address', 'e.g. Gudele block 3, near the church', src.addr, false)}
      <h3 class="subh">Who takes it</h3>
      <label class="fld"><span class="who-label">Driver</span><input name="driver" required maxlength="80" placeholder="Name" autocomplete="off"></label>
      <div class="two"><label class="fld"><span>Their phone</span><input name="phone" type="tel" maxlength="30" autocomplete="off"></label><label class="fld"><span>Vehicle number</span><input name="vehicle" maxlength="30" placeholder="SSD 123 A" autocomplete="off"></label></div>
      <label class="fld"><span>Leaves on</span><input type="date" name="date" value="${today()}" min="${plusDays(today(), -7)}" max="${today()}" required></label>
      <label class="fld"><span>Photo of the load <em>(optional)</em></span><input type="file" name="loadphoto" accept="image/*"></label>
      ${src.charge ? `<p class="muted">The client pays ${money(src.charge, src.cur)} for delivery, on the invoice.</p>` : src.inv ? '<p class="muted">No delivery charge on the invoice.</p>' : ''}
      <details class="more deliver-only"><summary>What the delivery costs us</summary>
        ${curChips(defCur(), 'Paid in')}${rateField(defCur())}
        <div class="two"><label class="fld"><span>Cost <em>(optional)</em></span><div class="amt-in"><b class="cur-sym">${SYM[defCur()].trim()}</b><input name="cost" inputmode="decimal" placeholder="0" autocomplete="off"></div><small class="amt-preview"></small></label>
        <label class="fld"><span>In Accounts</span><select name="pay"><option value="">Not in Accounts</option><option value="cash">Add it: paid in cash</option><option value="bank">Add it: paid from the bank</option></select></label></div></details>
      ${textField('note', 'Note', '', '', false)}
      <div class="foot"><p class="err"></p>
      <button class="btn primary">Make the delivery note</button></div>
    </form>`);
  refreshDelivery($('#sheet form'));
}
function refreshDelivery(f) {
  const how = f.elements.how.value;
  $('.deliver-only', f).hidden = how !== 'deliver';
  $('.who-label', f).textContent = how === 'deliver' ? 'Driver' : 'Who collects it';
}
async function saveDelivery(f) {
  const v = Object.fromEntries(new FormData(f)), src = deliveryFor({ inv: f.dataset.inv, out: f.dataset.out });
  if (!src) return formErr(f, null, 'What this note is for was cancelled or deleted on another phone.');
  const left = m => (src.lines.find(l => l.m === m) || { qty: 0 }).qty; // as it is now: another phone may have sent some since this opened
  const lines = $$('input[data-max]', f).map(i => ({ m: i.name.slice(2), qty: parseNum(i.value || '0'), max: left(i.name.slice(2)), el: i }));
  const bad = lines.find(l => l.qty === null || l.qty < 0 || l.qty > l.max + 1e-9);
  if (bad) { bad.el.focus(); return formErr(f, null, `Up to ${plain(bad.max)} ${(itemOf(bad.m) || {}).name || ''}: no more than ${src.inv ? 'was sold and is not yet sent' : 'left the stock'}.`); }
  const go = lines.filter(l => l.qty > 0);
  if (!go.length) return formErr(f, null, 'Type how many of at least one item go.');
  const driver = clean(v.driver), how = v.how === 'collect' ? 'collect' : 'deliver';
  if (!driver) return formErr(f, 'driver', how === 'deliver' ? 'Who delivers it?' : 'Who collects it?');
  if (!clean(v.to)) return formErr(f, 'to', 'Who or where is it for?');
  if (!DATE_RE.test(v.date) || v.date > today() || v.date < plusDays(today(), -7)) return formErr(f, 'date', 'The day it leaves: today, or up to a week back');
  let costCur = formCur(f), costAmt = how === 'deliver' && String(v.cost || '').trim() ? parseAmount(v.cost) : null, rate = costAmt ? rateFrom(f, costCur) : undefined;
  if (how === 'deliver' && String(v.cost || '').trim() && (costAmt === null || rate === null)) $('details.more', f).open = true; // what is wrong must be seen
  if (how === 'deliver' && String(v.cost || '').trim() && costAmt === null) return formErr(f, 'cost', 'Type what the delivery costs, like 15, or leave it empty');
  if (costAmt && rate === null) return formErr(f, 'rate', RATE_ERR);
  if (costAmt && ['cash', 'bank'].includes(v.pay)) { // dollars or pounds? (right.js)
    const right = await rightMoney([{ cur: costCur, amount: costAmt, rate, paidTo: driver, reason: `the delivery to ${clean(v.to)}`, at: `${v.date}T12:00`, mode: v.pay === 'bank' ? 'Bank' : 'Cash' }]);
    if (!right) return;
    [{ cur: costCur, rate }] = right;
  }
  const by = myName() || S.lastBy || '', [[id], s1] = nextIds('D', 1, S.seq), [[no], seq] = nextIds('DN', 1, s1);
  let pay = '';
  update({ seq });
  if (costAmt && ['cash', 'bank'].includes(v.pay)) {
    const [[eid], s2] = nextIds('E', 1, S.seq);
    update({ expenses: [...S.expenses, { id: eid, cur: costCur, amount: costAmt, ...(rate ? { rate } : {}), paidTo: driver, reason: `Delivery ${no} to ${clean(v.to)}`, location: clean(v.addr), project: '', mode: v.pay === 'bank' ? 'Bank' : 'Cash', at: `${v.date}T12:00`, manualDate: true, dn: id, by, createdAt: stampSec(), batch: null }], seq: s2 });
    pay = eid;
  }
  const d = { id, no, date: v.date, ...(src.inv ? { inv: src.inv } : { out: src.out }), to: clean(v.to), addr: clean(v.addr), how, driver, phone: clean(v.phone), vehicle: clean(v.vehicle).toUpperCase(),
    ...(src.charge ? { charge: src.charge, cur: src.cur } : {}), ...(costAmt ? { cost: costAmt, cur: src.charge ? src.cur : costCur } : {}), ...(pay ? { pay } : {}),
    lines: go.map(l => ({ m: l.m, qty: l.qty })), status: 'out', check: newCheck(), note: clean(v.note), by, createdAt: stampSec() };
  if (d.cost && d.charge && costCur !== src.cur) d.costCur = costCur; // the cost was paid in the other currency (shown as typed)
  update({ deliveries: [...S.deliveries, d], log: logWith([['Delivery', id, `${no} to ${d.to}: ${go.map(l => `${plain(l.qty)} ${(itemOf(l.m) || {}).name || ''}`).join(', ')} · ${how === 'deliver' ? `delivered by ${driver}${d.vehicle ? ` (${d.vehicle})` : ''}` : `collected by ${driver}`}`]], by) });
  const photo = f.elements.loadphoto.files[0];
  if (photo) { try { const p = await prepareFile(photo); await keepFile({ for: id, type: 'photo', name: `${no} loaded.jpg`, mime: p.mime }, p.data); } catch (e) { await say(`The photo: ${e.message}`); } }
  await deliveryPdf(d);
}
function deliverySpec(d) {
  const x = d.inv && invOf(d.inv), o = d.out && S.stockOut.find(y => y.id === d.out), collect = d.how === 'collect';
  return { title: 'DELIVERY NOTE', no: d.no, date: fmtDate(d.date), check: d.check, stampDate: d.date.split('-').reverse().join('-'), ref: d.id,
    info: [[collect ? 'Collected by' : 'Deliver to', collect ? d.driver : d.to], [collect ? 'For' : 'Address', collect ? d.to : d.addr || '—'], [x ? 'Invoice' : 'For', x ? `${x.no} of ${fmtDate(x.date)}` : o && o.project ? projName(o.project) : '—'],
      [collect ? 'Their phone' : 'Driver', collect ? d.phone || '—' : `${d.driver}${d.phone ? ` · ${d.phone}` : ''}`], ...(collect ? [] : [['Vehicle', d.vehicle || '—']])],
    sections: [{ title: 'Goods', cols: [{ h: 'Item', w: 460, wrap: true }, { h: 'Sent', w: 170, right: true }, { h: 'Unit', w: 140 }, { h: 'Received', w: 290 }],
      rows: d.lines.map(l => { const m = itemOf(l.m) || { name: l.m, unit: '' }; return [`${m.name}${m.code ? ` (${m.code})` : ''}`, plain(l.qty), m.unit, '']; }) }],
    summary: [], verdict: null,
    notes: [['Delivery', [collect ? 'Collected from the warehouse by the person named above.' : `Delivered by the company${d.charge ? ` · delivery charged ${slipMoney(d.charge, d.cur)} on the invoice` : ''}.`]],
      ['To the receiver', ['Check every item before you sign. If anything is missing or damaged, write how many you received above, then sign with your name, phone, the date and the time.', 'Receiver\'s name: ____________________   Phone: ______________   Date & time: ______________']],
      ...(d.note ? [['Note', [d.note]]] : [])],
    approvals: true, signLabels: ['Dispatched by', collect ? 'Collected by' : 'Delivered by', 'Received by (signature)'], preparedBy: d.by || '', checkedBy: d.driver };
}
async function deliveryPdf(d) {
  toast('Making the delivery note…');
  try {
    const blob = await renderStatement(deliverySpec(d)), name = `${d.no} ${fileSafe(d.to)}.pdf`;
    await keepFile({ for: d.id, type: 'delivery', no: d.no, name, mime: 'application/pdf', check: d.check }, await blob.arrayBuffer());
    readySheet('DELIVERY NOTE', d.no, blob, name);
  } catch (e) { await say(`The PDF could not be made: ${e.message}\n\nOpen the delivery note to try again.`); deliveryDetail(d.id); }
}
function deliveryDetail(id) {
  const d = deliveryOf(id);
  if (!d) return false;
  const st = dnState(d), rec = receivedOf(d), x = d.inv && invOf(d.inv), pdf = filesFor(id).filter(f => f.type === 'delivery' && !f.removed).shift(), collect = d.how === 'collect';
  const get = st === 'out' && can('staff'), paper = pdf ? `data-act="showFile" data-id="${esc(pdf.id)}">${ico('send')} ${st === 'out' ? `Send to the ${collect ? 'collector' : 'driver'}` : 'Open or send'}` : `data-act="remakeDelivery" data-id="${esc(id)}">${ico('doc')} Make the PDF`;
  const wa = d.phone ? `<a class="btn ghost" href="${esc(waChat(d.phone))}" target="_blank" rel="noopener">${ico('chat')} WhatsApp</a>` : '';
  const step = (tone, icon, title, ...more) => `<li class="${tone}"><span class="ntile ${tone === 'next' ? 'quiet' : tone}">${ico(icon)}</span><div><b>${esc(title)}</b>${more.filter(Boolean).map(t => `<small>${esc(t)}</small>`).join('')}</div></li>`;
  openSheet(`${head(d.to, 'in', `Delivery note ${d.no}`)}
    <ol class="dn-line card">
      ${step('', 'doc', 'Note made', `${fmtAbs(String(d.createdAt || d.date).slice(0, 16))}${d.by ? ` by ${d.by}` : ''}`)}
      ${step('', 'truck', collect ? `Collected by ${d.driver}` : `Left with ${d.driver}`, [fmtDay(d.date), d.vehicle, d.phone].filter(Boolean).join(' · '))}
      ${st === 'out' ? step('next', 'clock', 'Not received yet', 'When it arrives, add who received it and the signed note.') : step(st === 'short' ? 'warn' : 'in', st === 'short' ? 'warn' : 'tick', `${st === 'short' ? 'Less arrived, received' : 'Received'} by ${d.recv.name}`, [fmtAbs(d.recv.at), d.recv.phone].filter(Boolean).join(' · '), d.recv.note)}
    </ol>
    ${get ? `<button class="btn primary" data-act="receiveDelivery" data-id="${esc(id)}">${ico('pen')} Record the receipt</button>` : ''}
    <div class="two gap"><button class="btn ghost" ${paper}</button>${wa}</div>
    <h3 class="subh">Goods</h3>
    <div class="card list inset">${rec.lines.map(l => { const m = itemOf(l.m) || { name: l.m, unit: '' }, less = l.got !== null && l.got < l.sent; return `<div class="lc-row"><span>${esc(m.name)}</span><b>${plain(l.got === null ? l.sent : l.got)} ${esc(m.unit)}</b>${l.got === null ? '' : less ? stateTag('bad', 'minus', `${plain(Math.round((l.sent - l.got) * 1e6) / 1e6)} fewer than the ${plain(l.sent)} sent`) : stateTag('ok', 'tick', 'All of them arrived')}</div>`; }).join('')}</div>
    ${facts([['For', x ? '' : d.out ? 'Goods used on a project' : ''], ['Address', d.addr], ['Client pays for delivery', d.charge ? money(d.charge, d.cur) : ''], ['Delivery costs us', d.cost ? money(d.cost, d.costCur || d.cur) : ''], ['Note', d.note]])}
    ${x || (d.recv && d.recv.geo) ? `<div class="two gap">${x ? `<button class="btn ghost" data-act="openInvoice" data-id="${esc(x.id)}">${ico('receipt')} ${esc(x.no)}</button>` : ''}
      ${d.recv && d.recv.geo ? `<a class="btn ghost" href="https://maps.google.com/?q=${d.recv.geo.lat},${d.recv.geo.lng}" target="_blank" rel="noopener">${ico('pin')} Where it was signed</a>` : ''}</div>` : ''}
    ${filesList(filesFor(id), 'Papers and photos')}
    <div class="two gap">${attachButton(id, `${ico('camera')} Add a photo`)}${can('delete') ? `<button class="btn danger" data-act="deleteDelivery" data-id="${esc(id)}">${ico('trash')} Delete</button>` : ''}</div>`);
  askInto('D', d);
  comeBack(() => deliveryDetail(id));
}
async function remakeDelivery(id) { const d = deliveryOf(id); if (d) await deliveryPdf(d); }
async function deleteDelivery(id) {
  const d = deliveryOf(id);
  if (!d || !await unlock('Enter the password to delete a delivery note.')) return;
  const by = await confirmBy(`Delete delivery note ${d.no}? The goods on it count as not yet sent. It stays in Drive (folder CHANGES) and in the Change Log.`);
  if (!by) return;
  const now = deliveryOf(id);
  if (!now || now.status !== d.status) { await say(now ? `${d.no} was received meanwhile. Look at it again before you delete it.` : `${d.no} was deleted already.`); return now ? deliveryDetail(id) : outList(); }
  update({ deliveries: S.deliveries.map(x => (x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x)), log: logWith([['Deleted', id, `Delivery note ${d.no} to ${d.to}`]], by) });
  toast('Deleted ✓'); closeAll(); outList();
}

/* ---------- the receipt: who received what, the signed slip, the goods delivered ---------- */
// the note may have been received, or deleted, on another phone while the receiver signs or the photos are kept
const receivedAlready = d => { const x = deliveryOf(d.id); return x && x.status === 'out' ? '' : x ? `${x.no} was recorded as received by ${x.recv ? x.recv.name : 'someone'} on another phone already. Nothing was changed.` : `${d.no} was deleted on another phone.`; };
function receiveDelivery(id) {
  const d = deliveryOf(id);
  if (!d || d.status !== 'out') return;
  openSheet(`${head('Record the receipt', 'in', `${d.no} · ${d.to}`)}
    <form data-form="dnReceipt" data-id="${esc(id)}">
      <h3 class="subh">How many arrived</h3>
      <div class="card list inset">${d.lines.map(l => { const m = itemOf(l.m) || { name: l.m, unit: '' }; return `<label class="count-row"><span><b>${esc(m.name)}</b><small class="muted">${plain(l.qty)} ${esc(m.unit)} sent</small><span class="diff"></span></span><input name="g-${esc(l.m)}" data-sent="${l.qty}" inputmode="decimal" value="${l.qty}" autocomplete="off" aria-label="How many ${esc(m.name)} arrived"></label>`; }).join('')}</div>
      <label class="fld gap"><span class="rnote-label"></span><input name="rnote" placeholder="e.g. 5 bars bent, left with the client" autocomplete="off" maxlength="200"></label>
      <h3 class="subh">Who received it</h3>
      ${textField('rname', 'Name', 'As the receiver wrote it', '')}
      <label class="fld"><span>Their phone <em>(optional)</em></span><input name="rphone" type="tel" maxlength="30" autocomplete="off"></label>
      <div class="two"><label class="fld"><span>Received on</span><input type="date" name="rdate" value="${today()}" min="${esc(d.date)}" max="${today()}" required></label><label class="fld"><span>At</span><input type="time" name="rtime" value="${stamp().slice(11, 16)}" required></label></div>
      <h3 class="subh">The proof</h3>
      <div class="fld"><span>The receiver signs</span><div class="segs pair"><label><input type="radio" name="sigby" value="paper" checked><span>On the paper</span></label><label><input type="radio" name="sigby" value="phone"><span>On this ${thisDevice()}</span></label></div></div>
      <label class="fld sig-paper"><span>Photo of the signed note <em>(${esc(d.no)} must show)</em></span><input type="file" name="slip" accept="image/*,application/pdf"></label>
      <div class="sig-phone" hidden>${sigField('the receiver')}</div>
      <label class="fld"><span>Photo of the goods ${d.how === 'deliver' ? 'at the client' : 'collected <em>(optional)</em>'}</span><input type="file" name="goods" accept="image/*"></label>
      <button type="button" class="btn small ghost" data-act="addGeo">${ico('pin')} Add this place</button><input type="hidden" name="geo"> <small class="muted geo-out">Only if you are at the site.</small>
      <div class="foot gap"><p class="err"></p>
      <button class="btn primary">Save the receipt</button></div>
    </form>`);
  refreshDnReceipt($('#sheet form'));
  sigPad($('#sheet canvas.sig'));
}
function refreshDnReceipt(f) {
  const phone = f.elements.sigby.value === 'phone';
  $('.sig-paper', f).hidden = phone; $('.sig-phone', f).hidden = !phone;
  if (phone && !$('canvas.sig', f).dataset.ink) sigPad($('canvas.sig', f)); // typing a number must not wipe the signature
  const less = $$('.count-row', f).filter(el => { const i = $('input', el), q = parseNum(i.value || '0'), n = q === null ? 0 : Math.round((i.dataset.sent - q) * 1e6) / 1e6; $('.diff', el).innerHTML = n > 0 ? stateTag('bad', 'minus', `${plain(n)} fewer than sent`) : n < 0 ? stateTag('bad', 'warn', 'More than was sent') : ''; return n > 0; }).length;
  $('.rnote-label', f).innerHTML = less ? 'What happened to the rest?' : 'Note <em>(optional)</em>';
}
function addGeo(b) {
  const f = b.closest('form'), out = $('.geo-out', f);
  if (!navigator.geolocation) return (out.textContent = `This ${thisDevice()} cannot give its place.`);
  out.textContent = 'Finding where you are…';
  navigator.geolocation.getCurrentPosition(p => { f.elements.geo.value = JSON.stringify({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5, acc: Math.round(p.coords.accuracy) }); out.textContent = `Added, to within ${Math.round(p.coords.accuracy)} m.`; },
    e => { out.textContent = e.code === 1 ? `Not allowed on this ${thisDevice()}. You can save without it.` : 'Not found. You can save without it.'; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}
async function saveDnReceipt(f) {
  const d = deliveryOf(f.dataset.id), v = Object.fromEntries(new FormData(f));
  if (!d || d.status !== 'out') return closeSheet();
  const name = clean(v.rname), lines = $$('input[data-sent]', f).map(i => ({ m: i.name.slice(2), qty: parseNum(i.value || '0'), sent: +i.dataset.sent, el: i }));
  if (!name) return formErr(f, 'rname', 'Who received it? (the name on the slip)');
  const bad = lines.find(l => l.qty === null || l.qty < 0 || l.qty > l.sent + 1e-9);
  if (bad) { bad.el.focus(); return formErr(f, null, 'How many arrived: from 0 up to what was sent.'); }
  if (!DATE_RE.test(v.rdate) || !/^\d\d:\d\d$/.test(v.rtime) || v.rdate < d.date || v.rdate > today()) return formErr(f, 'rdate', `The day it arrived: from ${fmtDate(d.date)} to today`);
  const onPhone = v.sigby === 'phone', cv = $('canvas.sig', f), slip = f.elements.slip.files[0], goods = f.elements.goods.files[0];
  if (!onPhone && !slip) return formErr(f, 'slip', `Add the photo of the signed delivery note (its number ${d.no} must show).`);
  if (onPhone && !cv.dataset.ink) return formErr(f, null, 'The receiver signs in the box first.');
  if (d.how === 'deliver' && !goods) return formErr(f, 'goods', 'Add the photo of the goods at the client: it proves they arrived.');
  const short = lines.some(l => l.qty < l.sent);
  if (short && !clean(v.rnote)) return formErr(f, 'rnote', 'Less arrived than was sent: write what happened.');
  if (short && !await sure(`Less arrived than was sent:\n${lines.filter(l => l.qty < l.sent).map(l => `${(itemOf(l.m) || {}).name}: sent ${plain(l.sent)}, received ${plain(l.qty)}`).join('\n')}\n\nThe admins are told. Save it like this?`, 'Save as short')) return;
  if (receivedAlready(d)) { await say(receivedAlready(d)); return deliveryDetail(d.id) === false ? closeSheet() : null; }
  let geo = null;
  try { geo = v.geo ? JSON.parse(v.geo) : null; } catch { geo = null; }
  const recv = { name, ...(clean(v.rphone) ? { phone: clean(v.rphone) } : {}), at: `${v.rdate}T${v.rtime}`, lines: lines.map(l => ({ m: l.m, qty: l.qty })), how: onPhone ? 'phone' : 'paper', ...(clean(v.rnote) ? { note: clean(v.rnote) } : {}), ...(geo ? { geo } : {}) };
  const btn = $('button.btn.primary', f); btn.disabled = true; $('.err', f).textContent = 'Saving…';
  try {
    // the proof first (it must not be lost if the phone closes): the signed slip's photo, or a PDF signed here; then the goods
    if (onPhone) {
      const done = { ...d, status: 'done', recv };
      const spec = { ...deliverySpec(done), title: 'DELIVERY NOTE — RECEIVED', sections: [{ ...deliverySpec(done).sections[0], rows: d.lines.map(l => { const m = itemOf(l.m) || { name: l.m, unit: '' }, got = recv.lines.find(g => g.m === l.m); return [m.name, plain(l.qty), m.unit, plain(got ? got.qty : 0)]; }) }],
        notes: [['Received', [`By ${name}${recv.phone ? ` (${recv.phone})` : ''} on ${fmtAbs(recv.at)}${geo ? ` · at ${geo.lat}, ${geo.lng} (±${geo.acc} m)` : ''}.`, ...(recv.note ? [recv.note] : [])]]],
        sign: { label: 'Received by', sig: cv, name } };
      const blob = await renderStatement(spec);
      await keepFile({ for: d.id, type: 'delivery', proof: true, no: d.no, name: `${d.no} received ${fileSafe(name)}.pdf`, mime: 'application/pdf', check: d.check }, await blob.arrayBuffer());
    } else {
      const p = await prepareFile(slip);
      await keepFile({ for: d.id, type: 'delivery', proof: true, no: d.no, name: `${d.no} signed slip${p.mime === 'application/pdf' ? '.pdf' : '.jpg'}`, mime: p.mime }, p.data);
    }
    if (goods) { const p = await prepareFile(goods); await keepFile({ for: d.id, type: 'photo', name: `${d.no} delivered.jpg`, mime: p.mime }, p.data); }
  } catch (e) { btn.disabled = false; return formErr(f, null, e.message); }
  if (receivedAlready(d)) { await say(receivedAlready(d)); return deliveryDetail(d.id) === false ? closeSheet() : null; }
  const by = myName() || S.lastBy || '';
  update({ deliveries: S.deliveries.map(x => (x.id === d.id ? { ...x, status: 'done', recv } : x)),
    log: logWith([['Delivered', d.id, `${d.no} received by ${name} on ${fmtAbs(recv.at)}${short ? ' — SHORT: ' + lines.filter(l => l.qty < l.sent).map(l => `${(itemOf(l.m) || {}).name} ${plain(l.qty)} of ${plain(l.sent)}`).join(', ') : ''}`]], by) });
  toast(short ? 'Saved. The admins are told that less arrived.' : 'Received ✓');
  deliveryDetail(d.id);
}
