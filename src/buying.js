/* ---------- a purchase: its quotes, its order, its way here (admins only) ---------- */
// The money side of a task that buys something (tasks.js draws the page): suppliers' quotes, the one chosen, its details line by
// line (which become its inspection checklist, suppliers.js), when it left and arrived. Prices are in any currency (CNY, UGX…);
// what was paid is a payment in Accounts that names the task (need, tasklink.js). The shopping list and trips were taken out
// (owner, 27 Dec 2026: "remove the trips section and shopping section"); every item is a task now, and trips recorded before
// stay in the sheet.
const BUY_STATES = ['idea', 'tobuy', 'ordered', 'inspected', 'shipped', 'received', 'dropped'];
const BUY_STATE = { idea: ['💡', 'Idea', ''], tobuy: ['🛒', 'To buy', 'warn'], ordered: ['🧾', 'Ordered', 'warn'], inspected: ['🔍', 'Inspected', ''], shipped: ['🚢', 'On the way', 'warn'], received: ['✅', 'Received', ''], dropped: ['✖', 'Dropped', 'bad'] };
const PRI = { 1: 'Urgent', 2: 'Normal', 3: 'Some day' };
const BUY_CURS = ['USD', 'CNY', 'UGX', 'KES', 'AED', 'INR', 'EUR', 'SSP'];
const BUY_SYM = { USD: '$', CNY: '¥', EUR: '€', INR: '₹' };
const cost = (n, cur) => `${BUY_SYM[cur] || `${cur} `}${plain(n)}`;
const BUY_UNITS = ['pcs', 'sets', 'pairs', 'm', 'm²', 'm³', 'kg', 'tonnes', 'boxes', 'cartons', 'bags', 'rolls', 'litres'];
const AREAS = ['Living room', 'Master bedroom', 'Bedroom', 'Kitchen', 'Dining', 'Bathroom', 'Toilet', 'Corridor', 'Balcony', 'Outdoor', 'Office', 'Reception', 'Store', 'Whole building'];
const WHERES = ['China', 'Uganda', 'Kenya', 'Dubai', 'India', 'Turkey', 'Juba', 'Anywhere'];

const needOf = id => S.needs.find(x => x.id === id && !x.deleted);
const supOf = id => S.suppliers.find(x => x.id === id && !x.deleted);
const catOf = name => BUY_CATS.find(c => c[0] === name);
// every category: the usual ones, then any typed on an item
const catNames = () => [...new Set([...BUY_CATS.map(c => c[0]), ...live(S.needs).map(n => n.cat).filter(Boolean)])];
const needTotal = n => (n.order ? Math.round(n.order.qty * n.order.price * 100) / 100 : 0);
const bestQuote = n => (n.quotes || []).filter(q => supOf(q.sup)).sort((a, b) => a.price - b.price)[0];
const qtyText = n => (n.qty ? `${plain(n.qty)} ${n.unit || ''}`.trim() : '');
function newNeed(rec) {
  const [[id], seq] = nextIds('N', 1, S.seq), by = myName() || S.lastBy || '', n = { id, ...rec, steps: { [rec.status]: today(), ...(rec.steps || {}) }, by, createdAt: stampSec() };
  update({ needs: [...S.needs, n], seq, log: rec.priv ? S.log : logWith([['Added', id, `Task: ${rec.t}${rec.whoN ? `, given to ${rec.whoN}` : ''}`]], by) });
  return n;
}

/* ---------- one item: every detail ---------- */
// A detail line: what (colour), its value (beige velvet) and, if wanted, a photo of it (the swatch) — picked, taken or
// pasted (owner, 17 Oct 2026). The photo is kept with the item; the line holds its file id. A photo picked on the form waits
// in specPics (by the row's key) until the item is saved.
let specPics = {};
const specKey = () => `k${Math.random().toString(36).slice(2, 9)}`;
const specPicBox = (fid, key) => `<label class="spec-pic" title="A photo of this detail">${fid ? `<img alt="" data-thumb="${esc(fid)}">` : specPics[key] ? `<img alt="" src="${specPics[key].url}">` : '📷'}<input type="file" accept="image/*" hidden data-specpic aria-label="Add a photo of this detail"></label>`;
const specRow = ([k, v, fid] = ['', '', ''], key = specKey()) => `<div class="spec-row" data-key="${key}"><input name="sk" placeholder="e.g. Colour" value="${esc(k)}" maxlength="60" autocomplete="off" aria-label="Detail"><input name="sv" placeholder="e.g. Beige, velvet" value="${esc(v)}" maxlength="200" autocomplete="off" aria-label="Value">${specPicBox(fid || '', key)}<input type="hidden" name="sf" value="${esc(fid || '')}"><button type="button" class="x" data-act="delSpec" aria-label="Remove this detail">×</button></div>`;
// a photo for a detail line: from the picker or pasted; shown at once, saved with the item
async function specPicked(row, file) {
  if (!row || !file) return;
  try {
    const p = await prepareFile(file);
    specPics = { ...specPics, [row.dataset.key]: { ...p, url: URL.createObjectURL(file) } };
    row.querySelector('[name=sf]').value = '';
    row.querySelector('.spec-pic').outerHTML = specPicBox('', row.dataset.key);
  } catch (e) { await say(e.message); }
}
const specChips = cat => `<div class="spec-sugg">${((catOf(cat) || BUY_CATS[BUY_CATS.length - 1])[3]).map(k => `<button type="button" class="chip-btn" data-act="addSpec" data-k="${esc(k)}">＋ ${esc(k)}</button>`).join('')}</div>`;
const listFrom = (id, values) => `<datalist id="${id}">${[...new Set(values.filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
function needForm(old) {
  if (!old) return;
  specPics = {}; // photos picked on a form left without saving are forgotten
  const d = { cat: 'Other', pri: 2, unit: 'pcs', ...old }, cats = catNames(), all = live(S.needs);
  const subs = [...((catOf(d.cat) || [])[1] || []), ...all.filter(n => n.cat === d.cat).map(n => n.sub)];
  const more = !!(d.notes || d.area || d.sub || d.link || d.target || (d.tags || []).length || d.pri !== 2 || (d.where && d.where !== 'Anywhere'));
  openSheet(`${head('Sizes and details', '', d.t)}
    <form data-form="need" data-id="${esc(old.id)}" data-cat-set="1">
      ${textField('t', 'What is it?', 'e.g. Sofa, L-shape', d.t)}
      <div class="two"><label class="fld"><span>How many <em>(optional)</em></span><input name="qty" inputmode="decimal" value="${esc(d.qty ?? '')}" autocomplete="off"></label>
        <label class="fld"><span>Unit</span><input name="unit" value="${esc(d.unit)}" list="dl-unit" maxlength="20" autocomplete="off"></label></div>${listFrom('dl-unit', [...BUY_UNITS, ...all.map(n => n.unit)])}
      ${projectSelect(d.project || '', true)}
      <label class="fld"><span>Category</span><select name="cat">${cats.map(c => `<option ${c === d.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">＋ New category…</option></select></label>
      <label class="fld newcat" hidden><span>New category</span><input name="newCat" placeholder="e.g. Hotel equipment, Water bottling" maxlength="60" autocomplete="off"></label>
      <div class="fld"><span>Details <em>(colour, sizes, seating… each one is a line to check when it arrives)</em></span>
        <div class="specs">${(d.specs && d.specs.length ? d.specs : [['', '']]).map(x => specRow(x)).join('')}</div>${specChips(d.cat)}
        <button type="button" class="btn small ghost" data-act="addSpec">＋ Another detail</button></div>
      <details class="more" ${more ? 'open' : ''}><summary>More: notes, room, where to buy, price, link, tags</summary>
        <label class="fld"><span>Notes <em>(anything to remember)</em></span><textarea class="plain" name="notes" rows="3" maxlength="2000" placeholder="e.g. Same fabric as the sample in the office; must fit through a 90 cm door.">${esc(d.notes)}</textarea></label>
        <label class="fld"><span>Room / area</span><input name="area" value="${esc(d.area)}" list="dl-area" maxlength="60" autocomplete="off" placeholder="e.g. Master bedroom"></label>${listFrom('dl-area', [...AREAS, ...all.map(n => n.area)])}
        <label class="fld"><span>Where to buy it</span><input name="where" value="${esc(d.where)}" list="dl-where" maxlength="60" autocomplete="off"></label>${listFrom('dl-where', [...WHERES, ...all.map(n => n.where)])}
        <div class="two"><label class="fld"><span>Target price, each</span><input name="target" inputmode="decimal" value="${esc(d.target ?? '')}" autocomplete="off"></label>
          <label class="fld"><span>In</span>${curSelect(d.cur || 'USD', 'tcur')}</label></div>
        <label class="fld"><span>Link <em>(a product page)</em></span><input name="link" type="url" value="${esc(d.link)}" maxlength="500" autocomplete="off" placeholder="https://"></label>
        <div class="fld"><span>How soon?</span><div class="chips">${Object.entries(PRI).map(([k, t]) => `<label><input type="radio" name="pri" value="${k}" ${+k === (d.pri || 2) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
        <label class="fld"><span>Sub-category</span><input name="sub" value="${esc(d.sub)}" list="dl-sub" maxlength="60" autocomplete="off" placeholder="e.g. Sofas & seating"></label>${listFrom('dl-sub', subs)}
        <label class="fld"><span>Tags <em>(words to find it by, with commas)</em></span><input name="tags" value="${esc((d.tags || []).join(', '))}" maxlength="200" autocomplete="off" placeholder="e.g. villa, gift"></label>
      </details>
      <p class="err"></p>
      <button class="btn out">Save changes</button>
    </form>`);
}
// the lines as typed: each with its photo's file id, or waiting for its photo to be kept (key)
const specsFrom = f => $$('.spec-row', f).map(r => ({ k: clean($('[name=sk]', r).value), v: clean($('[name=sv]', r).value), fid: $('[name=sf]', r).value, key: r.dataset.key }))
  .filter(x => x.k || x.v || x.fid || specPics[x.key]).map(x => ({ ...x, k: x.k || (x.v ? 'Detail' : 'Photo') }));
const specList = rows => rows.map(x => (x.fid ? [x.k, x.v, x.fid] : [x.k, x.v]));
const tagsFrom = v => [...new Set(String(v || '').split(',').map(t => clean(t).replace(/^#/, '')).filter(Boolean))].slice(0, 20);
// the fields that changed, by name (the Change Log)
const NEED_LABELS = { t: 'Item', cat: 'Category', sub: 'Sub-category', project: 'Project', area: 'Area', qty: 'Quantity', unit: 'Unit', specs: 'Details', notes: 'Notes', link: 'Link', target: 'Target price', cur: 'Currency', where: 'Where', pri: 'Priority', tags: 'Tags' };
const changedOf = (a, b, labels) => Object.keys(labels).filter(k => k in b && JSON.stringify(a[k] ?? '') !== JSON.stringify(b[k] ?? '')).map(k => labels[k]);
async function saveNeed(f) {
  const v = Object.fromEntries(new FormData(f)), old = needOf(f.dataset.id), rows = specsFrom(f);
  const cat = v.cat === '__new' ? clean(v.newCat) : v.cat, qty = v.qty.trim() ? parseAmount(v.qty) : undefined, target = v.target.trim() ? parseAmount(v.target) : undefined;
  if (!clean(v.t)) return formErr(f, 't', 'What is it?');
  if (!cat) return formErr(f, 'newCat', 'Type the new category');
  if (qty === null) return formErr(f, 'qty', 'Type a quantity, like 4 — or leave it empty');
  if (target === null) return formErr(f, 'target', 'Type a price, like 250 — or leave it empty');
  if (v.link && !/^https?:\/\//i.test(v.link.trim())) return formErr(f, 'link', 'A link starts with https://');
  const rec = { t: clean(v.t), cat, sub: clean(v.sub), project: v.project || '', area: clean(v.area), qty, unit: clean(v.unit), specs: specList(rows), notes: String(v.notes || '').trim().slice(0, 2000),
    link: String(v.link || '').trim(), target, cur: BUY_CURS.includes(v.tcur) ? v.tcur : 'USD', where: clean(v.where) || 'Anywhere', pri: +v.pri || 2, tags: tagsFrom(v.tags) };
  const pending = rows.filter(x => specPics[x.key]), by = myName() || S.lastBy || '';
  if (!old) return closeSheet();
  const id = old.id;
  {
    const changes = changedOf(old, rec, NEED_LABELS);
    if (!changes.length && !pending.length) { closeSheet(); return toast('Nothing changed'); }
    if (changes.length) update({ needs: S.needs.map(n => (n.id === old.id ? { ...n, ...rec, editedAt: stampSec(), editedBy: by } : n)), log: logWith([['Edited', old.id, `${rec.t}: ${changes.join(', ')} changed`]], by) });
    toast('Changes saved ✓');
  }
  // the photos picked on the form: kept with the item, each line then holds its file
  if (pending.length) {
    const failed = [];
    for (const x of pending) {
      const p = specPics[x.key];
      try { x.fid = await keepFile({ for: id, type: 'attachment', name: p.name, mime: p.mime, note: `${x.k}${x.v ? `: ${x.v}` : ''}` }, p.data); } catch (e) { failed.push(`${x.k}: ${e.message}`); }
    }
    specPics = {};
    update({ needs: S.needs.map(n => (n.id === id ? { ...n, specs: specList(rows), editedAt: stampSec(), editedBy: by } : n)) });
    if (failed.length) await say(`The item is saved, but ${failed.length === 1 ? 'a photo' : 'some photos'} could not be kept on this ${thisDevice()}:\n${failed.join('\n')}\n\nOpen the item and add ${failed.length === 1 ? 'it' : 'them'} again.`);
  }
  needDetail(id);
}

// the item's photos as pictures (product photos, the sample, the factory's own); a PDF stays a row
const isPic = f => f.mime && f.mime.startsWith('image/');
const photoStrip = id => { const ps = filesFor(id).filter(f => isPic(f) && !f.removed && !f.replaced); return ps.length ? `<div class="thumbs">${ps.map(f => `<button type="button" data-act="showFile" data-id="${esc(f.id)}" aria-label="Open the photo"><img alt="" data-thumb="${esc(f.id)}"></button>`).join('')}</div>` : ''; };
// each photo read once per opening of the app (ponytail: kept until the app closes; a size limit if lists grow very long)
const thumbUrls = new Map();
function paintThumbs() {
  $$('#sheet img[data-thumb], .tk-page img[data-thumb]').forEach(img => {
    const id = img.dataset.thumb; img.removeAttribute('data-thumb');
    if (!thumbUrls.has(id)) thumbUrls.set(id, fileBlob(id).then(b => URL.createObjectURL(b)));
    thumbUrls.get(id).then(u => { img.src = u; }).catch(() => { thumbUrls.delete(id); img.alt = `Not on this ${thisDevice()} yet`; });
  });
}
const facts = rows => { const said = rows.filter(r => r[1]); return said.length ? `<dl class="facts">${said.map(([a, b, cls]) => `<div><dt>${a}</dt><dd${cls ? ` class="${cls}"` : ''}>${esc(b)}</dd></div>`).join('')}</dl>` : ''; }; // nb: a figure, kept on one line
const dayMonth = d => fmtDate(d).replace(/ \d{4}$/, '');
const EXTRA = 'Extra / no project'; // bought beyond what the projects need, or for no project
async function deleteNeed(id) {
  const n = needOf(id);
  if (!n || !await unlock('Enter the password to delete this item.')) return;
  const by = await confirmBy(`Delete "${n.t}" ?${live(S.expenses).some(e => e.need === id) ? '\n\nWhat was paid for it stays in the accounts.' : ''}`);
  if (!by) return;
  update({ needs: S.needs.map(x => (x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x)), log: logWith([['Deleted', id, `Task: ${n.t}`]], by) });
  toast('Deleted ✓'); goTasks();
}
const supPick = (cur, label = 'Supplier') => { const us = live(S.suppliers).sort((a, b) => a.name.localeCompare(b.name)); return `<label class="fld"><span>${label}</span><select name="sup">${us.map(u => `<option value="${esc(u.id)}" ${u.id === cur ? 'selected' : ''}>${esc(u.name)}${u.city ? ` — ${esc(u.city)}` : ''}</option>`).join('')}<option value="__new" ${us.length ? '' : 'selected'}>＋ New supplier…</option></select></label>
  <div class="newsup" ${us.length ? 'hidden' : ''}>${textField('supName', 'Supplier or factory name', 'e.g. Factory One, Foshan', '', false)}<label class="fld"><span>Their phone / WhatsApp <em>(optional)</em></span><input name="supPhone" type="tel" maxlength="30" autocomplete="off"></label></div>`; };
// the supplier chosen, or a new one made from its name
function supFrom(f) {
  const v = f.elements.sup.value;
  if (v !== '__new') return supOf(v) ? v : '';
  const name = clean(f.elements.supName.value);
  return name ? newSupplier({ name, kind: 'factory', phone: clean(f.elements.supPhone.value), city: '', country: '' }) : '';
}
// prices abroad: any currency; never named "cur", which belongs to the payment fields (USD / SSP, their symbol and preview)
const curSelect = (cur, name = 'pcur') => `<select name="${name}" aria-label="Currency">${BUY_CURS.map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select>`;
function quoteForm(id) {
  const n = needOf(id);
  if (!n) return;
  openSheet(`${head('Add a quote', 'out', n.t)}
    <form data-form="quote" data-id="${esc(id)}">
      ${supPick('')}
      <div class="fld"><span>Price per ${esc(n.unit || 'unit')}</span><div class="price-in"><input name="price" inputmode="decimal" required autocomplete="off">${curSelect(n.cur || 'USD')}</div></div>
      <div class="two"><label class="fld"><span>Minimum order <em>(optional)</em></span><input name="moq" maxlength="40" autocomplete="off" placeholder="e.g. 10 pcs"></label>
        <label class="fld"><span>Ready in <em>(optional)</em></span><input name="lead" maxlength="40" autocomplete="off" placeholder="e.g. 25 days"></label></div>
      <label class="fld"><span>The price holds until <em>(you are reminded before)</em></span><input type="date" name="till" min="${today()}"></label>
      <label class="fld"><span>Their quote <em>(photo or PDF)</em></span><input type="file" name="paper" accept="image/*,application/pdf"></label>
      ${textField('note', 'Note', 'e.g. Includes cushions; price before discount', '', false)}
      <p class="err"></p>
      <button class="btn out">Save the quote</button>
    </form>`);
}
const newQid = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
async function saveQuote(f) {
  const n = needOf(f.dataset.id), v = Object.fromEntries(new FormData(f)), price = parseAmount(v.price), file = f.elements.paper.files[0];
  if (!n) return closeSheet();
  if (price === null) return formErr(f, 'price', 'Type their price, like 250');
  let paper = null;
  if (file) { try { paper = await prepareFile(file); } catch (e) { return formErr(f, 'paper', e.message); } }
  const sup = supFrom(f);
  if (!sup) return formErr(f, f.elements.sup.value === '__new' ? 'supName' : 'sup', 'Which supplier?');
  const by = myName() || S.lastBy || '';
  const q = { id: newQid(), sup, price, cur: BUY_CURS.includes(v.pcur) ? v.pcur : 'USD', moq: clean(v.moq), lead: clean(v.lead), note: clean(v.note), at: today(), ...(DATE_RE.test(v.till) ? { till: v.till } : {}) };
  update({ needs: S.needs.map(x => (x.id === n.id ? { ...x, quotes: [...(x.quotes || []), q], editedAt: stampSec(), editedBy: by } : x)), log: logWith([['Edited', n.id, `${n.t}: quote ${cost(price, q.cur)} from ${supOf(sup).name}`]], by) });
  if (paper) { try { await keepFile({ for: n.id, type: 'attachment', paper: 'quote', name: paper.name, mime: paper.mime, note: supOf(sup).name }, paper.data); } catch (e) { await say(`The quote is saved, but its paper could not be kept: ${e.message}`); } }
  toast('Quote saved ✓');
  needDetail(n.id);
}
async function deleteQuote(id, qid) {
  const n = needOf(id), q = n && (n.quotes || []).find(x => x.id === qid);
  if (!q || !await sure(`Remove the quote of ${cost(q.price, q.cur)}?`, 'Remove', true)) return;
  const by = myName() || S.lastBy || '';
  update({ needs: S.needs.map(x => (x.id === id ? { ...x, quotes: x.quotes.filter(y => y.id !== qid), editedAt: stampSec(), editedBy: by } : x)), log: logWith([['Edited', id, `${n.t}: quote ${cost(q.price, q.cur)} removed`]], by) });
  needDetail(id);
}
/* ---------- ordering: from one supplier, at a price; the payment offered filled in ---------- */
function orderForm(id, qid) {
  const n = needOf(id);
  if (!n) return;
  const q = (n.quotes || []).find(x => x.id === qid) || n.order || bestQuote(n); // a change starts from what was decided
  openSheet(`${head('The factory chosen', '', n.t)}
    <form data-form="order" data-id="${esc(id)}" data-need="${esc(n.project ? n.qty ?? '' : '')}" data-cur="${esc(q ? q.cur : n.cur || 'USD')}">
      ${supPick(q ? q.sup : '', 'From')}
      <div class="fld"><span>Price per ${esc(n.unit || 'unit')}</span><div class="price-in"><input name="price" inputmode="decimal" value="${esc(q ? q.price : n.target ?? '')}" required autocomplete="off">${curSelect(q ? q.cur : n.cur || 'USD')}</div></div>
      <label class="fld rate-f" ${(q ? q.cur : n.cur || 'USD') === 'USD' ? 'hidden' : ''}><span>1 US dollar = how many <b class="rate-cur">${esc(q ? q.cur : n.cur || 'USD')}</b>? <em>(budgets are kept in dollars)</em></span><input name="orate" inputmode="decimal" value="${esc(lastRate(q ? q.cur : n.cur || 'USD'))}" autocomplete="off"></label>
      <label class="fld"><span>How many bought</span><input name="qty" inputmode="decimal" value="${esc(n.qty ?? 1)}" required autocomplete="off"></label>
      ${n.qty ? `<p class="muted">Fewer than ${esc(qtyText(n))}? The rest stays as a task of its own. More? The extra is counted apart below.</p>` : ''}
      ${live(S.projects).length ? `<div class="fld"><span>Who is it for? <em>(what is left over is extra: stock, or another use later)</em></span>
        <div class="allocs">${allocRow(n.project, n.project ? n.qty ?? '' : '', true)}</div><button type="button" class="btn small ghost" data-act="addAlloc">＋ Another project</button></div>` : ''}
      <p class="note order-sum"></p>
      <label class="fld"><span>Decided on</span><input type="date" name="date" value="${esc(n.order ? n.order.date : today())}" max="${today()}" required></label>
      <label class="fld"><span>Delivery expected <em>(optional)</em></span><input type="date" name="eta" value="${esc(n.eta || '')}"></label>
      ${textField('note', 'Note', 'e.g. 30% deposit paid, balance before loading', '', false)}
      <label class="fld check"><input type="checkbox" name="pay" checked> 💵 Also add what was paid now as a payment (Accounts)</label>
      <div class="payf"><input type="hidden" name="cur" value="USD">${amountField('', 'USD', 'paid', 'Paid now, in US dollars', false)}${accountChips('Cash', 'Paid from')}<p class="muted">Leave it empty if nothing was paid yet. Is it in Accounts already? Leave it empty, then link that payment on the task.</p></div>
      <p class="err"></p>
      <button class="btn out">Save the order</button>
    </form>`);
  refreshOrder($('#sheet form'));
}
// one project's share of an order
const allocRow = (p = '', q = '', auto = false) => `<div class="alloc-row"${auto ? ' data-auto="1"' : ''}><select name="ap" aria-label="Project"><option value="">— a project —</option>${live(S.projects).map(x => `<option value="${esc(x.id)}" ${x.id === p ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
  <input name="aq" inputmode="decimal" value="${esc(q)}" placeholder="How many" autocomplete="off" aria-label="How many for it"><button type="button" class="x" data-act="delAlloc" aria-label="Remove">×</button></div>`;
// the last rate typed for a currency, to start from
const lastRate = cur => (cur === 'USD' ? '' : (live(S.needs).filter(n => n.order && n.order.cur === cur && n.order.rate).sort((a, b) => b.order.date.localeCompare(a.order.date))[0] || { order: {} }).order.rate || '');
// each project's share as typed (same project twice: added up; a project with no number takes what is left); bad: a number
// that is not one, or a number with no project chosen (those pieces would quietly become extra)
function allocsFrom(f) {
  const out = new Map(), qty = parseAmount(f.elements.qty.value) || 0, all = $$('.alloc-row', f).map(r => ({ r, p: $('[name=ap]', r).value, raw: $('[name=aq]', r).value.trim() }));
  const rows = all.filter(x => live(S.projects).some(p => p.id === x.p));
  let bad = all.find(x => x.raw && !rows.includes(x)) ? all.find(x => x.raw && !rows.includes(x)).r : null;
  rows.filter(x => x.raw).forEach(x => { const q = parseAmount(x.raw); if (q === null) bad = x.r; else if (q > 0) out.set(x.p, round3((out.get(x.p) || 0) + q)); });
  const rest = round3(qty - [...out.values()].reduce((t, q) => t + q, 0)), open = rows.find(x => !x.raw);
  if (open && rest > 0) out.set(open.p, round3((out.get(open.p) || 0) + rest));
  return { alloc: [...out].map(([p, q]) => ({ p, q })), bad };
}
// as it is typed: who gets how many, the extra, and what each costs. The share filled in at the start follows "how many
// bought" (up to what the project needs) until it is typed in; another currency starts from its own last rate.
function refreshOrder(f, field) {
  const cur = f.elements.pcur.value, price = parseAmount(f.elements.price.value), qty = parseAmount(f.elements.qty.value);
  if (field && field.name === 'aq') field.closest('.alloc-row').removeAttribute('data-auto');
  const auto = $('.alloc-row[data-auto] [name=aq]', f), need = parseAmount(f.dataset.need);
  if (field && field.name === 'qty' && auto && need && qty) auto.value = plain(Math.min(need, qty)).replace(/,/g, '');
  if (f.dataset.cur !== cur) { f.dataset.cur = cur; f.elements.orate.value = lastRate(cur); }
  const rate = parseAmount(f.elements.orate.value);
  $('.rate-f', f).hidden = cur === 'USD'; $('.rate-cur', f).textContent = cur;
  const el = $('.order-sum', f);
  if (!price || !qty) { el.textContent = 'Type the price and how many to see what it costs.'; return; }
  const { alloc } = allocsFrom(f), o = { price, qty, cur, rate, alloc }, used = alloc.reduce((t, a) => t + a.q, 0), usd = x => (cur !== 'USD' && rate ? ` ≈ ${money(Math.round(x / rate * 100) / 100, 'USD')}` : '');
  if (used > qty + 1e-9) { el.innerHTML = `<b>More shared out (${esc(plain(used))}) than bought (${esc(plain(qty))}).</b>`; return; }
  el.innerHTML = `${orderShares(o, '').map(sh => `${esc(sh.p ? projName(sh.p) : EXTRA)}: ${esc(plain(sh.q))} × ${esc(cost(price, cur))} = <b>${esc(cost(sh.cost, cur))}</b>${esc(usd(sh.cost))}`).join('<br>')}<br>Total: <b>${esc(cost(Math.round(qty * price * 100) / 100, cur))}</b>${esc(usd(qty * price))}`;
}
function saveOrder(f) {
  const n = needOf(f.dataset.id), v = Object.fromEntries(new FormData(f)), price = parseAmount(v.price), qty = parseAmount(v.qty);
  if (!n) return closeSheet();
  if (price === null) return formErr(f, 'price', 'Type the price per unit, like 880');
  if (!qty) return formErr(f, 'qty', 'Type how many, like 2');
  if (!DATE_RE.test(v.date)) return formErr(f, 'date', 'Choose the date');
  const paid = v.pay && v.paid.trim() ? parseAmount(v.paid) : 0, cur0 = BUY_CURS.includes(v.pcur) ? v.pcur : 'USD', rate = cur0 !== 'USD' && v.orate.trim() ? parseAmount(v.orate) : undefined;
  if (paid === null) return formErr(f, 'paid', 'Type what was paid in dollars, like 500 — or leave it empty');
  if (cur0 !== 'USD' && !rate) return formErr(f, 'orate', `Type how many ${cur0} make one dollar, like 7.1: budgets are kept in dollars`);
  const { alloc, bad: badShare } = allocsFrom(f);
  if (badShare) { $('[name=aq]', badShare).focus(); return formErr(f, null, 'For each project: choose it and type how many, like 10'); }
  if (alloc.reduce((t, a) => t + a.q, 0) > qty + 1e-9) return formErr(f, null, `More shared out than the ${plain(qty)} bought.`);
  const sup = supFrom(f);
  if (!sup) return formErr(f, f.elements.sup.value === '__new' ? 'supName' : 'sup', 'Who was it ordered from?');
  const by = myName() || S.lastBy || '', at = stampSec(), cur = BUY_CURS.includes(v.pcur) ? v.pcur : 'USD';
  const order = { sup, price, cur, qty, date: v.date, note: clean(v.note), ...(rate ? { rate } : {}), ...(alloc.length ? { alloc } : {}) };
  let ids = S.seq, rest = null, pay = null;
  if (n.qty && qty < n.qty) { // part of it: the rest stays to buy, with every detail
    const [[rid], s1] = nextIds('N', 1, ids); ids = s1;
    rest = { ...n, id: rid, qty: Math.round((n.qty - qty) * 1000) / 1000, status: 'tobuy', steps: { tobuy: today() }, from: n.id, by, createdAt: at };
    ['order', 'insp', 'ship', 'editedAt', 'editedBy', 'u', 'uid'].forEach(k => delete rest[k]);
  }
  if (paid) {
    const [[eid], s2] = nextIds('E', 1, ids); ids = s2;
    pay = { id: eid, cur: 'USD', amount: paid, paidTo: supOf(sup).name, reason: `${n.t} — ${plain(qty)} ${n.unit || ''}`.trim(), location: '', project: n.project || '', mode: v.mode === 'Bank' ? 'Bank' : 'Cash',
      at: `${v.date}T${stamp().slice(11, 16)}`, manualDate: v.date !== today(), need: n.id, by, createdAt: at, batch: null };
  }
  const lines = [['Edited', n.id, `${n.t}: ordered ${plain(qty)} × ${cost(price, cur)} from ${supOf(sup).name}`], ...(rest ? [['Added', rest.id, `Task: the rest of ${n.t} (${plain(rest.qty)})`]] : []), ...(pay ? [['Added', pay.id, describe('E', pay)]] : [])];
  update({ needs: [...S.needs.map(x => (x.id === n.id ? { ...x, status: ['inspected', 'shipped'].includes(x.status) ? x.status : 'ordered', qty, order, ...(DATE_RE.test(v.eta) ? { eta: v.eta } : {}), steps: { ...(x.steps || {}), ordered: v.date }, editedAt: at, editedBy: by } : x)), ...(rest ? [rest] : [])],
    ...(pay ? { expenses: [...S.expenses, pay] } : {}), seq: ids, log: logWith(lines, by), lastBy: by });
  toast(pay ? 'Order saved ✓ — and the payment' : 'Order saved ✓');
  needDetail(n.id);
}
// loaded into a container or a truck: which shipment (the same words group them)
function shipForm(id) {
  const n = needOf(id), ships = [...new Set(live(S.needs).map(x => x.ship).filter(Boolean))];
  if (!n) return;
  openSheet(`${head('Loaded / on the way', 'out', n.t)}
    <form data-form="ship" data-id="${esc(id)}">
      <label class="fld"><span>Shipment <em>(container or truck: the same name for everything in it)</em></span><input name="ship" value="${esc(n.ship || ships[ships.length - 1] || '')}" list="dl-ship" maxlength="80" autocomplete="off" placeholder="e.g. Container 1 — MSKU 123456 7"></label>${listFrom('dl-ship', ships)}
      <label class="fld"><span>Loaded on</span><input type="date" name="date" value="${today()}" max="${today()}" required></label>
      <p class="err"></p>
      <button class="btn out">On the way</button>
    </form>`);
}
function saveShip(f) {
  const n = needOf(f.dataset.id), ship = clean(f.elements.ship.value), date = f.elements.date.value;
  if (!n) return closeSheet();
  if (!DATE_RE.test(date)) return formErr(f, 'date', 'Choose the date');
  const by = myName() || S.lastBy || '';
  update({ needs: S.needs.map(x => (x.id === n.id ? { ...x, status: 'shipped', ship, steps: { ...(x.steps || {}), shipped: date }, editedAt: stampSec(), editedBy: by } : x)), log: logWith([['Edited', n.id, `${n.t}: on the way${ship ? ` (${ship})` : ''}`]], by) });
  toast('On the way ✓');
  needDetail(n.id);
}
/* ---------- budgets: what each project may spend on buying, and what its orders cost so far ---------- */
// In dollars (an order in yuan counts at the rate typed on it). Extra — bought beyond what a project needed — is its own
// line, so a project's cost is only what is for it (owner, 17 Oct 2026: "10 toilets for the project, 15 bought").
const usdText = t => [t.usd ? money(t.usd, 'USD') : '', ...Object.entries(t.unrated).map(([c, v]) => `${cost(v, c)} (no rate)`)].filter(Boolean).join(' + ') || money(0, 'USD');
function budgetsSheet() {
  const by = spendByProject(live(S.needs)), ps = live(S.projects), extra = by[''];
  openSheet(`${head('Budgets & spending', 'out')}
    <p class="hint">What each project may spend on buying, in dollars, and what its orders come to. Bought beyond what a project needed counts as <b>extra</b>.</p>
    <form data-form="budgets">
      ${ps.length ? ps.map(p => { const t = by[p.id] || { usd: 0, unrated: {}, items: 0 }, left = p.buyBudget ? Math.round((p.buyBudget - t.usd) * 100) / 100 : null;
        return `<section class="card pad" style="margin-bottom:12px"><b>${esc(p.name)}</b>
          <p class="muted">${t.items} order line${t.items === 1 ? '' : 's'} · spent <b>${esc(usdText(t))}</b>${left === null ? '' : ` · <b class="${left < 0 ? 'out-c' : ''}">${left < 0 ? `${esc(money(-left, 'USD'))} over` : `${esc(money(left, 'USD'))} left`}</b>${Object.keys(t.unrated).length ? ' (not counting the orders with no dollar rate)' : ''}`}</p>
          <label class="fld"><span>Buying budget, in US dollars <em>(optional)</em></span><input name="b|${esc(p.id)}" inputmode="decimal" value="${esc(p.buyBudget ?? '')}" autocomplete="off"></label></section>`; }).join('')
        : empty('No projects yet', 'Add a project in Accounts first.')}
      <div class="note">${EXTRA} (bought beyond what projects need): <b>${esc(extra ? usdText(extra) : money(0, 'USD'))}</b></div>
      <p class="err"></p>
      ${ps.length ? '<button class="btn out" style="margin-top:12px">Save the budgets 🔒</button>' : ''}
    </form>`);
  comeBack(budgetsSheet);
}
async function saveBudgets(f) {
  const changes = [];
  for (const p of live(S.projects)) {
    const raw = (f.elements[`b|${p.id}`]?.value || '').trim(), b = raw ? parseAmount(raw) : undefined;
    if (b === null) return formErr(f, `b|${p.id}`, 'Type the budget in dollars, like 50000 — or leave it empty');
    if ((p.buyBudget ?? undefined) !== b) changes.push([p.id, b]);
  }
  if (!changes.length) return toast('Nothing changed');
  if (!await unlock('Enter the password to change the budgets.')) return;
  const by = myName() || S.lastBy || '', to = new Map(changes);
  update({ projects: S.projects.map(p => (to.has(p.id) ? { ...p, buyBudget: to.get(p.id), editedAt: stampSec(), editedBy: by } : p)),
    log: logWith(changes.map(([id, b]) => ['Edited', id, `Buying budget of ${projName(id)}: ${b === undefined ? 'none' : money(b, 'USD')}`]), by) });
  toast('Budgets saved ✓');
  budgetsSheet();
}
