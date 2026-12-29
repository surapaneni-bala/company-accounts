/* ---------- the warehouse (owner, 2 Nov 2026): stock items, goods received with their landed cost, goods out, counts ---------- */
// Everything is worked out from the records, never typed twice: what is on hand and at what average landed cost (calc.js
// stockBook), what an import cost (landedCost), what a sale still has to send (toSend). Admins see costs, values and profit;
// an office manager sees quantities and selling prices, records goods used and counts, and sells from stock (invoices.js).
const STOCK_UNITS = ['pcs', 'bars', 'bags', 'boxes', 'cartons', 'sets', 'rolls', 'sheets', 'lengths', 'm', 'm²', 'm³', 'kg', 'tons', 'litres', 'pairs'];
// what an import's costs are for; each is spread over the lines by weight, value or quantity (the first is the usual way)
const COST_TYPES = [['freight', 'Freight / shipping', 'kg'], ['duty', 'Customs duty', 'value'], ['tax', 'Taxes at import (VAT…)', 'value'], ['clearing', 'Clearing agent', 'value'],
  ['port', 'Port / border charges', 'kg'], ['transport', 'Transport to the warehouse', 'kg'], ['handling', 'Loading / offloading', 'kg'], ['insurance', 'Insurance', 'value'], ['bank', 'Bank / transfer charges', 'value'], ['other', 'Other', 'value']];
const COST_NAME = Object.fromEntries(COST_TYPES.map(([k, n]) => [k, n]));
const SPLIT_NAME = { kg: 'by weight', value: 'by value', qty: 'by quantity' };
const OUT_KIND = { use: ['Used', 'Used on a project or site'], damage: ['Damaged / lost', 'Broken, spoilt, stolen or missing'], return: ['Returned', 'Sent back to the supplier'], count: ['Stock count', 'The difference a count found'] };
const DEFAULT_MARKUP = 10;
const itemOf = id => S.stock.find(x => x.id === id && !x.deleted);
const receiptOf = id => S.receipts.find(x => x.id === id && !x.deleted);
const items = () => live(S.stock).sort((a, b) => String(a.cat || '').localeCompare(String(b.cat || '')) || a.name.localeCompare(b.name));
const book = () => stockBook(S.receipts, S.stockOut, S.invoices);
const usd4 = n => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
// what one sells for, also in SSP at the last rate typed (a manager selling in SSP sees both)
const priceText = m => (m.price > 0 ? `${money(m.price, 'USD')}${S.lastRate ? ` ≈ ${money(Math.round(m.price * S.lastRate), 'SSP')}` : ''}` : 'no price yet');
const nw = t => `<span class="nw">${t}</span>`; // a price stays on one line
const seesCost = () => can('money');
const itemOptions = (sel, extra = '') => `<option value="">Choose…</option>${items().map(m => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}${m.code ? ` (${esc(m.code)})` : ''}</option>`).join('')}${extra}`;
// the sheet script must be new enough to keep these records (they stay on this phone until then)
const stockScriptNote = () => (S.link && (S.link.v || 2) < 23 ? `<p class="note">The warehouse needs the Google Sheet script version 23 (this sheet runs ${S.link.v || 2}). Until then what you enter stays on this ${thisDevice()}. ${can('settings') ? '<button class="link" data-act="howUpdate">Show me how</button>' : 'Tell the owner.'}</p>` : '');

// on the menu tile: deliveries arrived short (admins), loads not confirmed for two days, items running low
function stockBadge() {
  if (!live(S.stock).length) return '';
  const b = book(), low = live(S.stock).filter(m => m.min > 0 && (b[m.id] ? b[m.id].qty : 0) <= m.min).length;
  const late = live(S.deliveries).filter(d => d.status === 'out' && d.date <= plusDays(today(), -2)).length, short = can('edit') ? live(S.deliveries).filter(d => dnState(d) === 'short' && d.recv.at.slice(0, 10) >= plusDays(today(), -7)).length : 0;
  return short ? `${short} arrived short` : late ? `${late} not confirmed` : low ? `${low} running low` : '';
}

/* ---------- selling, like a shop (owner, 2 Nov 2026): find it, see its price and stock, add how many, check out ---------- */
let cart = {}; // item id → how many; kept while the app is open, emptied once the invoice is made
let shopQ = '', shopCat = ''; // what is looked for, or the category (or the basket itself) shown
const IN_BASKET = 'In the basket';
const cartLines = () => Object.entries(cart).filter(([m, q]) => itemOf(m) && q > 0);
const cartTotal = () => cartLines().reduce((t, [m, q]) => t + Math.round(q * (itemOf(m).price || 0) * 100), 0) / 100;
function shopSheet() {
  if (!live(S.stock).length) return toast('Nothing is in the warehouse yet');
  openSheet(`${head('Sell from stock', 'in')}
    <form data-form="shopFind">${searchBox('q', 'Item or code', shopQ)}</form>
    <div id="shopList">${shopRows()}</div>
    <div class="cart-bar" id="cartBar">${cartBar()}</div>`);
  comeBack(shopSheet); loadThumbs();
}
function showShop(q, cat) {
  shopQ = q; shopCat = cat;
  $('#shopList').innerHTML = shopRows(); loadThumbs();
}
function shopRows() {
  const b = book(), words = shopQ.trim().toLowerCase().split(/\s+/).filter(Boolean), all = items(), cats = [...new Set(all.map(catOfItem))].sort((x, y) => (x === 'Other') - (y === 'Other') || x.localeCompare(y));
  const inCat = m => !shopCat || (shopCat === IN_BASKET ? cart[m.id] > 0 : catOfItem(m) === shopCat); // words search everything, whatever category is open
  const list = all.filter(m => (words.length ? words.every(w => [m.name, m.code, m.cat].some(v => String(v || '').toLowerCase().includes(w))) : inCat(m)));
  const chip = (v, t) => `<button type="button" data-act="shopCat" data-v="${esc(v)}" aria-pressed="${v === shopCat}">${esc(t)}</button>`;
  return `${!words.length && (cats.length > 1 || shopCat) ? `<div class="cat-row">${chip('', 'All')}${shopCat === IN_BASKET ? chip(IN_BASKET, IN_BASKET) : ''}${cats.map(c => chip(c, c)).join('')}</div>` : ''}
    ${list.length ? `<div class="card list inset">${list.slice(0, 60).map(m => { const have = b[m.id] ? b[m.id].qty : 0, n = cart[m.id] || 0, pic = latestFile(m.id, 'photo');
    return `<div class="shop-row${n ? ' in-cart' : ''}"><span class="wh-pic" ${pic ? `data-photo="${esc(pic.id)}"` : ''}>${catIcon(catOfItem(m))}</span><span class="wh-name">${esc(m.name)}</span>${levelHtml(m, have)}
      <span class="shop-what">${m.price > 0 ? `<span><b>${money(m.price, 'USD')}</b>${S.lastRate ? ` <small>${nw(`≈ ${money(Math.round(m.price * S.lastRate), 'SSP')}`)}</small>` : ''}</span>` : '<span class="muted">No price yet</span>'}</span>
      <span class="stepper-q"><button type="button" data-act="cartStep" data-id="${esc(m.id)}" data-d="-1" aria-label="One less ${esc(m.name)}" ${n ? '' : 'disabled'}>${ico('minus')}</button><input data-cart="${esc(m.id)}" inputmode="decimal" value="${n || ''}" placeholder="0" aria-label="How many ${esc(m.name)}"><button type="button" data-act="cartStep" data-id="${esc(m.id)}" data-d="1" aria-label="One more ${esc(m.name)}" ${m.price > 0 ? '' : 'disabled'}>${ico('plus')}</button></span></div>`; }).join('')}</div>${list.length > 60 ? `<p class="muted center">${list.length - 60} more: search for them by name or code.</p>` : ''}`
    : empty(words.length ? 'Nothing matches' : 'The basket is empty', words.length ? 'Try fewer words, or only the code.' : 'Add items with the + beside them.')}`;
}
const cartBar = () => { const n = cartLines().length; return n ? `<button type="button" class="cart-sum" data-act="shopCat" data-v="${IN_BASKET}"><b>${money(cartTotal(), 'USD')}</b><small>${n} item${n === 1 ? '' : 's'} in the basket</small></button><button class="btn primary" data-act="checkout">Check out</button>` : `<span class="muted">${ico('cart')} The basket is empty</span>`; };
function cartSet(id, n) {
  const m = itemOf(id), have = (book()[id] || { qty: 0 }).qty;
  if (!m) return;
  n = Math.max(0, Math.round((Number.isFinite(n) ? n : 0) * 1e6) / 1e6);
  if (n > have && n > (cart[id] || 0)) toast(`Only ${plain(have)} ${m.unit} in stock`);
  cart = { ...cart, [id]: n };
  if (!n) { const { [id]: _, ...rest } = cart; cart = rest; }
  $('#cartBar').innerHTML = cartBar();
  const row = $(`[data-cart="${id}"]`);
  if (row && document.activeElement !== row) row.value = n || '';
  if (row) { row.closest('.shop-row').classList.toggle('in-cart', !!n); $('[data-d="-1"]', row.closest('.shop-row')).disabled = !n; }
}
function checkout(type = 'invoice') {
  const lines = cartLines().map(([m, qty]) => { const it = itemOf(m); return { m, t: it.name, unit: it.unit, qty, price: it.price }; });
  if (!lines.length) return toast('The basket is empty');
  invoiceForm(type, null, '', lines);
}

/* ---------- the Warehouse window (owner, 3 Nov 2026: "its own window, like Accounts"): numbers, sections, category tiles ---------- */
let stockQ = '', stockCat = '', stockTab = 'stock', stockMonth = today().slice(0, 7);
// an item's category: the one an admin gave it, else the one its name says (rebar → Structure & civil), like the buying list
const catOfItem = m => m.cat || guessCat(m.name);
Object.assign(ICON, { // the warehouse's own, for its categories (ui.js has the rest)
  beam: '<path d="M6 4.5h12v3.2h-4.2v8.6H18v3.2H6v-3.2h4.2V7.7H6z"/>',
  tiles: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7zM4 8.5 8.5 4M13 17.5l4.5-4.5"/>',
  pot: '<path d="M5 10.5h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2.8 12.8H5M19 12.8h2.2M9.5 7.6c-.8-1.2.8-1.8 0-3.1M14.5 7.6c-.8-1.2.8-1.8 0-3.1"/>',
  plug: '<path d="M9 3.5V8M15 3.5V8M6.5 8h11v3a5.5 5.5 0 0 1-11 0zM12 16.5v4"/>',
});
const CAT_ICON = { 'Structure & civil': 'brick', Finishes: 'tiles', 'Doors & windows': 'door', Lighting: 'bulb', 'Electrical & solar': 'bolt', 'Home automation & security': 'dish', 'Plumbing & sanitary': 'tap',
  Kitchen: 'pot', 'Electronics & appliances': 'plug', 'Furniture & décor': 'sofa', 'Machinery & vehicles': 'truck', 'Tools & hardware': 'tool', 'Office & IT': 'computer', 'Goods for trading': 'tag', Steel: 'beam', Other: 'box' };
const catIcon = c => ico(CAT_ICON[c] || 'box');
// how much of an item there is, said the same on its card, its page and in the shop: never by colour alone
const isLow = (m, q) => m.min > 0 && q <= m.min;
const stockLevel = (m, q) => (q < 0 ? ['bad', 'warn', `${plain(-q)} ${m.unit} below zero`] : !q ? ['bad', 'no', 'None left'] : isLow(m, q) ? ['warn', 'down', `Low: ${plain(q)} ${m.unit}`] : ['', '', `${plain(q)} ${m.unit}`]);
const stateTag = (tone, icon, text) => `<span class="state ${tone}">${icon ? ico(icon) : ''}${esc(text)}</span>`; // a state in this area: an icon and words, its colour only as a third sign
const levelHtml = (m, q) => stateTag(...stockLevel(m, q));
const RUNNING_LOW = 'Running low'; // opened from the strip like a category: every item at or under its reorder level
function goStock(section, cat) {
  closeAll(); tab = 'stock';
  if (section) stockTab = section;
  if (cat !== undefined) stockCat = cat;
  render(); scrollTo(0, 0);
}
const stockSheet = () => goStock('stock');
function viewStock() {
  const admin = seesCost(), b = book(), list = items(), q = m => (b[m.id] ? b[m.id].qty : 0), check = admin ? pricesToCheck().length : 0;
  const low = list.filter(m => isLow(m, q(m))).length, toSendN = Object.keys(awaitingDelivery(S.invoices, S.deliveries)).length, onWay = live(S.deliveries).filter(d => d.status === 'out').length;
  const atCost = list.reduce((t, m) => t + Math.max(0, b[m.id] ? b[m.id].value : 0), 0), atPrice = list.reduce((t, m) => t + Math.round(Math.max(0, q(m)) * (m.price || 0) * 100), 0);
  // a number is quiet until something is to be done about it; then it is marked, and opens what it counts
  const cell = (n, label, act, v = '') => `<${n && act ? `button type="button" data-act="${act}" data-v="${v}"` : 'div'} class="wh-n${n && act ? ' hot' : ''}"><b>${plain(n)}</b><span>${label}</span></${n && act ? 'button' : 'div'}>`;
  const act = (a, icon, label, kind = 'ghost') => `<button class="btn ${kind}" data-act="${a}">${ico(icon)}<span>${label}</span></button>`, count = `${plain(list.length)} item${list.length === 1 ? '' : 's'}`;
  if (stockTab === 'report' && !admin) stockTab = 'stock';
  const top = `<section class="wh-top${admin && list.length ? '' : ' plain'}">
      ${admin && list.length ? `<div class="balance wh-worth"><span class="lbl">Stock worth, at landed cost</span><b class="big">${money(atCost / 100, 'USD')}</b><span class="wh-sub">${count} · ${nw(`${money(atPrice / 100, 'USD')} at selling prices`)}</span></div>` : ''}
      ${list.length ? `<div class="wh-strip" aria-label="What needs doing">${admin ? '' : cell(list.length, `item${list.length === 1 ? '' : 's'}`)}${cell(low, 'low', 'stockCat', RUNNING_LOW)}${cell(toSendN, 'to send', 'stockOutList')}${cell(onWay, 'on the way', 'stockOutList')}${admin ? cell(check, 'prices to check', 'prices') : ''}</div>
      <div class="wh-actions">${act('sellStock', 'cart', 'Sell from stock', 'primary')}${admin ? act('receiveForm', 'get', 'Goods received') : ''}${act('outForm', 'send', 'Goods out')}${act('countSheet', 'list', 'Count')}</div>`
    : admin ? `<div class="wh-actions">${act('receiveForm', 'get', 'Goods received', 'primary')}</div>` : ''}
    </section>`;
  const first = { stock: stockCat ? '' : top, in: admin ? act('receiveForm', 'get', 'Goods received', 'primary wh-first') : '', out: list.length ? act('outForm', 'send', 'Goods out', 'primary wh-first') : '', report: '' };
  return `<div class="banners">${approvalsBanner()}</div>${stockScriptNote()}
    <div class="seg wh-seg" role="tablist" aria-label="Warehouse">${[['stock', 'Stock'], ['in', 'Received'], ['out', 'Out'], ...(admin ? [['report', 'Report']] : [])]
      .map(([v, t]) => `<button type="button" role="tab" data-act="stockTab" data-v="${v}" class="${stockTab === v ? 'on' : ''}" aria-selected="${stockTab === v}">${t}</button>`).join('')}</div>
    ${first[stockTab]}${{ stock: stockBody, in: receivedBody, out: outBody, report: reportBody }[stockTab]()}`;
}
// Stock: the categories as tiles (with a photo of one of their items); a tile opens its items as cards; the search finds any item
const searchBox = (name, label, value = '', more = '') => `<label class="find-box">${ico('search')}<input name="${name}" type="search" placeholder="${label}" value="${esc(value)}" autocomplete="off" autocapitalize="off" enterkeyhint="search" aria-label="${label}" ${more}></label>`;
const toolRow = (act, icon, title, text) => `<button class="row" data-act="${act}"><span class="dot">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${title}</span></span><span class="s">${text}</span></span></button>`;
function stockBody() {
  const list = items(), b = book();
  if (!list.length) return empty('Nothing in the warehouse yet', seesCost() ? 'Enter an import when it arrives: its items are made as you type them, each in its category.<br><button class="link" data-act="itemForm">Or add one item by itself</button>' : 'Items appear here once an admin enters the first goods.');
  return `<form data-form="stockFilter">${searchBox('q', 'Item, code or shelf', stockQ)}</form>
    <div id="stockList">${stockResults(list, b)}</div>
    <h2 class="subh">Lists and prices</h2>
    <div class="card list wh-tools">${seesCost() ? toolRow('itemForm', 'plus', 'New stock item', 'Before any of it has arrived') + toolRow('prices', 'tag', 'Selling prices', 'Set them, and see which to raise') + bundleButton() : ''}${toolRow('stockPdf', 'doc', 'Stock list', 'PDF to send or print')}${toolRow('countPdf', 'print', 'Count sheet', 'PDF to fill in by hand')}</div>`;
}
function stockResults(list, b) {
  const words = stockQ.trim().toLowerCase().split(/\s+/).filter(Boolean), qty = m => (b[m.id] ? b[m.id].qty : 0), some = n => `${n} item${n === 1 ? '' : 's'}`;
  if (words.length) {
    const found = list.filter(m => words.every(w => [m.name, m.code, m.bin, catOfItem(m)].some(v => String(v || '').toLowerCase().includes(w))));
    return found.length ? `<p class="muted wh-found">${found.length} found</p>${itemCards(found, b)}` : empty('Nothing matches', 'Try fewer words, or only the code.');
  }
  const cats = [...new Set(list.map(catOfItem))].sort((x, y) => (x === 'Other') - (y === 'Other') || x.localeCompare(y));
  if (stockCat && (stockCat === RUNNING_LOW || cats.includes(stockCat))) {
    const inCat = list.filter(m => (stockCat === RUNNING_LOW ? isLow(m, qty(m)) : catOfItem(m) === stockCat));
    return `<div class="wh-cat-head"><button type="button" class="chip" data-act="stockCat" data-v="">‹ All categories</button><h2 class="sec">${esc(stockCat)}</h2><span class="muted">${some(inCat.length)}</span></div>${itemCards(inCat, b)}`;
  }
  return `<div class="wh-cats">${cats.map(c => {
    const inCat = list.filter(m => catOfItem(m) === c), pic = inCat.map(m => latestFile(m.id, 'photo')).find(Boolean), low = inCat.filter(m => isLow(m, qty(m))).length;
    return `<button type="button" class="wh-cat" data-act="stockCat" data-v="${esc(c)}"><span class="wh-pic" ${pic ? `data-photo="${esc(pic.id)}"` : ''}>${catIcon(c)}</span>
      <span class="wh-name">${esc(c)}</span><small>${some(inCat.length)}${low ? ` · <span class="warn-c nw">${ico('down')} ${low} low</span>` : ''}</small></button>`;
  }).join('')}</div>`;
}
function itemCards(list, b) {
  return `<div class="wh-items">${list.map(m => {
    const pic = latestFile(m.id, 'photo');
    return `<button type="button" class="wh-item" data-act="openItem" data-id="${esc(m.id)}"><span class="wh-pic" ${pic ? `data-photo="${esc(pic.id)}"` : ''}>${catIcon(catOfItem(m))}</span>
      <span class="wh-name">${esc(m.name)}</span><span class="wh-price">${m.price > 0 ? `<b>${money(m.price, 'USD')}</b>` : '<span class="muted">No price yet</span>'}</span>${levelHtml(m, b[m.id] ? b[m.id].qty : 0)}</button>`;
  }).join('')}</div>`;
}
function filterStock(f) { stockQ = f.elements.q.value; $('#stockList').innerHTML = stockResults(items(), book()); loadThumbs(); }

/* ---------- one item: how many, its price, its cost (admins), every move ---------- */
function itemDetail(id) {
  const m = itemOf(id);
  if (!m) return false;
  const s = book()[id] || { qty: 0, avg: 0, value: 0, moves: [], sold: 0, revenue: 0, cogs: 0 }, admin = seesCost(), wait = awaitingDelivery(S.invoices, S.deliveries)[id] || 0;
  const markup = m.markup === undefined ? DEFAULT_MARKUP : m.markup, suggest = s.avg ? suggestPrice(s.avg, markup) : 0;
  const what = mv => mv.kind === 'in' ? 'Received' : mv.kind === 'sale' ? `Sold${(invOf(mv.ref) || {}).no ? ' · ' + invOf(mv.ref).no : ''}` : (OUT_KIND[mv.kind] || [mv.kind])[0];
  const pic = latestFile(id, 'photo'), [tone, icon] = stockLevel(m, s.qty);
  openSheet(`${head(m.name, 'stock', [m.code, catOfItem(m)].filter(Boolean).join(' · '))}
    ${pic ? `<div class="wh-pic it-pic" data-photo="${esc(pic.id)}"></div>` : ''}
    <div class="it-top"><div class="dbig">${plain(s.qty)} <small>${esc(m.unit)}</small></div>${tone ? stateTag(tone, icon, s.qty < 0 ? 'Below zero: more went out than came in' : s.qty ? `Low: reorder at ${plain(m.min)}` : 'None left') : ''}
      ${wait ? stateTag('warn', 'truck', `${plain(wait)} sold, still to be sent`) : ''}</div>
    ${facts([['Sells for, each', priceText(m), 'nb'], ...(admin && s.avg ? [['Average landed cost, each', usd4(s.avg), 'nb'], [`With ${plain(markup)} % on top, rounded up`, money(suggest, 'USD'), 'nb'], ['Worth at landed cost', money(s.value / 100, 'USD'), 'nb']] : [])])}
    ${admin && suggest && suggest > (m.price || 0) + 0.004 ? `<div class="note warn act-note"><span>${ico('warn')} The price is below the landed cost + ${plain(markup)} %.</span><button class="btn small ghost" data-act="setPrice" data-id="${esc(id)}" data-price="${suggest}">Sell for ${money(suggest, 'USD')}</button></div>` : ''}
    <button class="btn primary" data-act="sellStock" data-id="${esc(id)}">${ico('cart')} Sell</button>
    <div class="two gap"><button class="btn ghost" data-act="outForm" data-id="${esc(id)}">${ico('send')} Goods out</button>${admin ? `<button class="btn ghost" data-act="itemForm" data-id="${esc(id)}">${ico('pen')} Edit</button>` : ''}</div>
    ${facts([['Shelf / place', m.bin], ['Unit', m.unit], ['Reorder at', m.min ? `${plain(m.min)} ${m.unit}` : ''], ['Sold so far', s.sold ? `${plain(s.sold)} ${m.unit}` : ''],
      ...(admin && s.sold ? [['Earned on them', `${money((s.revenue - s.cogs) / 100, 'USD')} (${money(s.revenue / 100, 'USD')} for goods that cost ${money(s.cogs / 100, 'USD')})`]] : []), ['Note', m.note]])}
    <h3 class="subh">Every move (${s.moves.length})</h3>
    ${s.moves.length ? `<div class="card list inset">${[...s.moves].reverse().slice(0, 80).map(mv => `<button class="mrow" data-act="openMove" data-kind="${mv.kind}" data-id="${esc(mv.ref)}">
      <span>${esc(what(mv))}</span><span class="muted">${esc(fmtDate(mv.date))} · ${admin ? usd4(mv.kind === 'in' ? mv.cost : mv.avg) + ' each · ' : ''}left ${plain(mv.bal)}</span><b class="${mv.qty < 0 ? '' : 'in-c'}">${mv.qty > 0 ? '+' : '−'}${plain(Math.abs(mv.qty))}</b></button>`).join('')}</div>` : '<p class="muted">Nothing has come in or gone out yet.</p>'}
    <h3 class="subh">Photo</h3>
    <div class="two">${attachButton(id, `${ico('camera')} ${pic ? 'Another photo' : 'Add a photo'}`, 'photo', 'image/*')}
      <a class="btn ghost" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(m.name)}" target="_blank" rel="noopener">${ico('search')} Find online</a></div>
    <p class="muted center">Online: press on a picture you like and save it, then come back and tap Add a photo.</p>
    ${filesBlock(id)}`);
  comeBack(() => itemDetail(id));
  loadThumbs();
}
function openMove(b) {
  const k = b.dataset.kind, id = b.dataset.id;
  if (k === 'in') return receiptDetail(id);
  if (k === 'sale') return invoiceDetail(id) === false ? toast(`That sale is not on this ${thisDevice()}`) : null;
  return outDetail(id);
}

async function itemForm(id) {
  if (!seesCost() || !await unlock(id ? 'Enter the password to change this item.' : 'Enter the password to add a stock item.')) return;
  const old = id && itemOf(id);
  const d = old || { unit: 'pcs', markup: DEFAULT_MARKUP };
  openSheet(`${head(old ? 'Edit stock item' : 'New stock item', 'stock', old ? old.id : '')}
    <form data-form="item" data-id="${esc(old ? old.id : '')}">
      ${textField('name', 'What it is', 'e.g. Rebar 12 mm × 12 m', d.name)}
      <div class="two"><label class="fld"><span>Unit</span><input name="unit" list="dl-unit" value="${esc(d.unit)}" maxlength="20" required autocomplete="off"></label>
        <label class="fld"><span>Code <em>(optional)</em></span><input name="code" value="${esc(d.code || '')}" maxlength="30" placeholder="e.g. RB12" autocomplete="off"></label></div>
      <label class="fld"><span>Category</span><input name="cat" list="dl-cat" value="${esc(d.cat || '')}" maxlength="60" placeholder="e.g. Steel" autocomplete="off"></label>
      <div class="two"><label class="fld"><span>Shelf / place <em>(optional)</em></span><input name="bin" value="${esc(d.bin || '')}" maxlength="40" placeholder="e.g. Yard A" autocomplete="off"></label>
        <label class="fld"><span>Reorder at <em>(optional)</em></span><input name="min" inputmode="decimal" value="${esc(d.min || '')}" placeholder="e.g. 50" autocomplete="off"></label></div>
      <label class="fld"><span>Sells for, each, in US dollars</span><input name="price" inputmode="decimal" value="${esc(d.price || '')}" placeholder="${suggestFor(d) || 'set when goods come in'}" autocomplete="off">
        <small class="muted under">Only admins set it; it never changes by itself.${suggestFor(d) ? ` Landed cost ${usd4(book()[d.id].avg)} + markup, rounded up: <button type="button" class="link" data-act="useSuggest" data-price="${suggestFor(d)}">use ${money(suggestFor(d), 'USD')}</button>` : ''}</small></label>
      <label class="fld"><span>Markup for the suggested price, % <em>(only admins see it)</em></span><input name="markup" inputmode="decimal" value="${esc(d.markup === undefined ? DEFAULT_MARKUP : d.markup)}" autocomplete="off"></label>
      ${textField('note', 'Note', '', d.note || '', false)}
      <p class="err"></p>
      <button class="btn primary">${old ? 'Save changes' : 'Add the item'}</button>
    </form>${stockLists()}`);
}
// the price an admin is offered for an item: its average landed cost + markup, rounded up (calc.js suggestPrice); 0 before any cost
const suggestFor = m => { const s = m && m.id && book()[m.id]; return s && s.avg > 0 ? suggestPrice(s.avg, m.markup === undefined ? DEFAULT_MARKUP : m.markup) : 0; };
const stockLists = () => `<datalist id="dl-unit">${STOCK_UNITS.map(u => `<option value="${esc(u)}">`).join('')}</datalist><datalist id="dl-cat">${[...new Set([...live(S.stock).map(m => m.cat).filter(Boolean), ...BUY_CATS.map(c => c[0])])].map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
function itemFields(v) {
  const markup = String(v.markup ?? '').trim() === '' ? DEFAULT_MARKUP : parseNum(v.markup), min = String(v.min || '').trim() ? parseNum(v.min) : 0;
  const rec = { name: clean(v.name), unit: clean(v.unit) || 'pcs', code: clean(v.code), cat: clean(v.cat), bin: clean(v.bin), min, markup, note: clean(v.note) };
  return { rec, price: String(v.price || '').trim() ? parseAmount(v.price) : undefined };
}
function saveItem(f) {
  const old = itemOf(f.dataset.id), { rec, price } = itemFields(Object.fromEntries(new FormData(f)));
  if (!rec.name) return formErr(f, 'name', 'Type what it is');
  if (rec.markup === null || rec.markup > 1000) return formErr(f, 'markup', 'Type the markup as a percentage, like 10');
  if (rec.min === null) return formErr(f, 'min', 'Type how few should make you reorder, like 50 — or leave it empty');
  if (price === null) return formErr(f, 'price', 'Type what one sells for, like 13.50 — or leave it empty until goods come in');
  const clash = live(S.stock).find(m => m.id !== (old && old.id) && (m.name.toLowerCase() === rec.name.toLowerCase() || (rec.code && m.code && m.code.toLowerCase() === rec.code.toLowerCase())));
  if (clash) return formErr(f, clash.name.toLowerCase() === rec.name.toLowerCase() ? 'name' : 'code', `${clash.name} already has this ${clash.name.toLowerCase() === rec.name.toLowerCase() ? 'name' : 'code'}`);
  const by = myName() || S.lastBy || '';
  const full = { ...rec, ...(price !== undefined ? { price } : old && old.price ? { price: old.price } : {}) };
  if (old) {
    const { price: _p, fixed: _f, ...rest } = old, moved = old.price > 0 && Math.abs((full.price || 0) - old.price) >= 0.005;
    update({ stock: S.stock.map(x => (x.id === old.id ? { ...rest, ...full, ...(moved ? { prev: { price: old.price, until: today() } } : {}), editedAt: stampSec(), editedBy: by } : x)), log: logWith([['Edited', old.id, `Stock item ${rec.name}${(full.price || 0) !== (old.price || 0) ? `: sells for ${money(full.price || 0, 'USD')} (was ${money(old.price || 0, 'USD')})` : ''}`]], by) });
    toast('Saved ✓'); return itemDetail(old.id);
  }
  const id = newItem(full, by);
  toast(`${rec.name} added ✓`); itemDetail(id);
}
function newItem(rec, by) {
  const [[id], seq] = nextIds('M', 1, S.seq);
  update({ stock: [...S.stock, { id, ...rec, by, createdAt: stampSec() }], seq, log: logWith([['Added', id, `Stock item: ${rec.name} (${rec.unit})`]], by) });
  return id;
}
// Prices are an admin's (owner, 3 Nov 2026): set by hand and never changed by themselves, so a price says nothing of what the item
// cost. An item's first goods give it its first price — the suggestion (landed cost + markup, rounded up) — so it can be sold
// at once; after that, a cost that rises puts it on the admins' "prices to check".
function firstPrices(ids, by) {
  const named = [];
  const stock = S.stock.map(m => {
    if (!ids.includes(m.id) || m.price > 0) return m;
    const p = suggestFor(m);
    if (!p) return m;
    named.push(`${m.name}: ${money(p, 'USD')}`);
    return { ...m, price: p };
  });
  if (named.length) update({ stock, log: logWith([['Prices', '—', `First selling prices: ${named.join('; ')}`]], by) });
}
// items whose price is now below their landed cost + markup (a dearer import came in): for the admins to look at
const pricesToCheck = () => live(S.stock).filter(m => m.price > 0 && suggestFor(m) > m.price + 0.004);
async function setPrice(id, price, all, back) {
  const wanted = () => (all ? pricesToCheck().map(m => [m, suggestFor(m)]) : [[itemOf(id), +price]]), seen = l => JSON.stringify(l.map(([m, p]) => [m && m.id, m && m.price, p]));
  let list = wanted();
  const was = seen(list);
  if (!seesCost() || !list.length || !list.every(([m, p]) => m && p > 0) || !await unlock('Enter the password to change selling prices.')) return;
  list = wanted();
  if (seen(list) !== was) { await say('A price changed on another phone meanwhile. Look at the prices again.'); return pricesSheet(); }
  const by = myName() || S.lastBy || '', to = new Map(list.map(([m, p]) => [m.id, p]));
  update({ stock: S.stock.map(m => (to.has(m.id) ? { ...m, price: to.get(m.id), ...(m.price > 0 ? { prev: { price: m.price, until: today() } } : {}), editedAt: stampSec(), editedBy: by } : m)),
    log: logWith([['Prices', '—', `Selling prices set: ${list.map(([m, p]) => `${m.name} ${money(p, 'USD')} (was ${money(m.price || 0, 'USD')})`).join('; ')}`]], by) });
  toast('Price set ✓');
  if (all || back === 'prices') pricesSheet(); else itemDetail(id);
}
function pricesSheet() {
  if (!seesCost()) return;
  const check = pricesToCheck(), rest = items().filter(m => !check.includes(m));
  const row = m => { const s = book()[m.id] || { avg: 0 }, sug = suggestFor(m); return `<div class="pr-row"><span class="wh-name">${esc(m.name)}</span><b>${m.price ? money(m.price, 'USD') : '—'}</b>
    <small class="muted">${s.avg ? `Landed ${usd4(s.avg)}, + ${plain(m.markup === undefined ? DEFAULT_MARKUP : m.markup)} % is ${money(sug, 'USD')}` : 'No cost yet'}</small>${sug && Math.abs(sug - (m.price || 0)) > 0.004 ? `<button class="btn small ghost" data-act="setPrice" data-back="prices" data-id="${esc(m.id)}" data-price="${sug}">Set ${money(sug, 'USD')}</button>` : ''}</div>`; };
  openSheet(`${head('Selling prices', 'stock', 'Set by admins; they never change by themselves')}
    ${check.length ? `<h3 class="subh">To check: the cost went up (${check.length})</h3><div class="card list inset">${check.map(row).join('')}</div><button class="btn primary gap" data-act="setAllPrices">Set ${check.length === 1 ? 'it' : `all ${check.length}`} to the suggestion</button>` : `<p>${stateTag('ok', 'tick', 'Every price is at or above its landed cost + markup')}</p>`}
    <h3 class="subh">${check.length ? 'The other prices' : 'All prices'}</h3>${rest.length ? `<div class="card list inset">${rest.map(row).join('')}</div>` : `<p class="muted">${check.length ? 'None.' : 'None yet.'}</p>`}
    <p class="muted gap">Office managers see only the price. The suggestion is the landed cost plus the item's markup, rounded up to a clean price, so the markup does not show through.</p>`);
  comeBack(pricesSheet);
}

/* ---------- goods received: an import, every cost in its currency, the landed cost of one ---------- */
const delLine = (act, what) => `<button type="button" class="x" data-act="${act}" aria-label="Remove this ${what}">×</button>`;
const recvLine = (l = {}) => `<div class="rline" data-cat="${esc(l.cat || '')}"><div class="ln-top"><select name="m" aria-label="Item">${itemOptions(l.m, `<option value="__new" ${l.m === '__new' ? 'selected' : ''}>A new item…</option>`)}</select>${delLine('delRecvLine', 'line')}</div>
  <div class="rnew" ${l.m === '__new' ? '' : 'hidden'}><label><span>New item</span><input name="nname" placeholder="e.g. Rebar 12 mm × 12 m" value="${esc(l.nname || '')}" maxlength="160" autocomplete="off"></label><label><span>Unit</span><input name="nunit" list="dl-unit" value="${esc(l.nunit || 'pcs')}" maxlength="20" autocomplete="off"></label></div>
  <div class="rnums"><label><span>How many</span><input name="qty" inputmode="decimal" value="${esc(l.qty ?? '')}" autocomplete="off"></label>
    <label><span>Line total</span><input name="amt" inputmode="decimal" value="${esc(l.amt ?? '')}" autocomplete="off"></label>
    <label><span>Weight<span class="wu"></span></span><input name="kg" inputmode="decimal" value="${esc(l.w ?? '')}" autocomplete="off"></label></div>
  <small class="muted rhint"></small></div>`;
const costLine = (c = {}) => `<div class="cline"><div class="ln-top"><select name="ct" aria-label="What the cost was for">${COST_TYPES.map(([k, n]) => `<option value="${k}" ${k === (c.t || 'freight') ? 'selected' : ''}>${n}</option>`).join('')}</select>${delLine('delCostLine', 'cost')}</div>
  <div class="cnums"><label><span>Amount</span><input name="camt" inputmode="decimal" value="${esc(c.amt ?? '')}" autocomplete="off"></label>
    <label><span>In</span><select name="ccur">${BUY_CURS.map(k => `<option ${k === (c.cur || 'USD') ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    <label ${(c.cur || 'USD') === 'USD' ? 'hidden' : ''}><span>1 USD =</span><input name="crate" inputmode="decimal" value="${esc(c.rate || '')}" autocomplete="off" aria-label="How many made 1 US dollar that day"></label></div>
  <small class="muted chint"></small>
  <label><span>Detail (optional)</span><input name="cwhat" placeholder="e.g. truck Kampala to Juba" value="${esc(c.what || '')}" maxlength="120" autocomplete="off"></label>
  <div class="ln-two"><label><span>Spread over the goods</span><select name="csplit">${Object.entries(SPLIT_NAME).map(([k, n]) => `<option value="${k}" ${k === (c.split || 'kg') ? 'selected' : ''}>${n[0].toUpperCase()}${n.slice(1)}</option>`).join('')}</select></label>
    <label><span>Its payment</span><select name="cpay">${paysOf(c).length > 1 ? `<option value="__kept" selected>${paysOf(c).length} payments linked (change them on the import's page)</option>` : ''}${payOptions(paysOf(c).length > 1 ? '' : c.pay)}</select></label></div>
  <input type="hidden" name="ckept" value="${esc(paysOf(c).join(' '))}"></div>`;
// a cost's payment in Accounts: not there, add it now (cash or bank), or one already entered (so nothing is typed twice)
function payOptions(sel) {
  const recent = live(S.expenses).filter(e => !e.worker && !e.regular && e.at >= plusDays(today(), -150)).sort((a, b) => byAt(b, a)).slice(0, 60), kept = sel && S.expenses.find(e => e.id === sel && !e.deleted);
  if (kept && !recent.includes(kept)) recent.unshift(kept);
  return `<option value="">Not in Accounts</option><option value="cash" ${sel === 'cash' ? 'selected' : ''}>Add to Accounts: paid in cash</option><option value="bank" ${sel === 'bank' ? 'selected' : ''}>Add to Accounts: paid from the bank</option>
    ${recent.length ? `<optgroup label="Already in Accounts">${recent.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(`${fmtDate(e.at.slice(0, 10))} · ${money(e.amount, e.cur)} · ${e.paidTo}`)}</option>`).join('')}</optgroup>` : ''}`;
}
async function receiveForm(id) {
  if (!seesCost() || !await unlock(id ? 'Enter the password to change goods received.' : 'Enter the password to enter goods received.')) return;
  const old = id && receiptOf(id);
  const sups = live(S.suppliers).map(u => u.name), d = old || { date: today(), gcur: 'USD', lines: [{}], costs: [{ t: 'freight' }] }, ton = !old || (old.lines.every(l => !l.kg || l.kg >= 100));
  const lines = d.lines.map(l => ({ ...l, w: l.kg ? (ton ? l.kg / 1000 : l.kg) : '' }));
  openSheet(`${head(old ? 'Change goods received' : 'Goods received', 'stock', old ? old.ref || old.id : 'An import, a delivery from a supplier')}
    ${stockScriptNote()}
    <form data-form="receive" data-id="${esc(old ? old.id : '')}" data-seen="${esc(old ? receiptSeen(old) : '')}">
      <div class="two"><label class="fld"><span>Arrived on</span><input type="date" name="date" value="${esc(d.date)}" max="${today()}" required></label>
        <label class="fld"><span>Invoice / container no.</span><input name="ref" value="${esc(d.ref || '')}" maxlength="60" placeholder="e.g. PI-2026-118" autocomplete="off"></label></div>
      <div class="two"><label class="fld"><span>Supplier</span><input name="from" list="dl-sup" value="${esc(d.sup ? (live(S.suppliers).find(u => u.id === d.sup) || {}).name || d.from || '' : d.from || '')}" maxlength="80" placeholder="Who sold it" autocomplete="off"></label>
        <label class="fld"><span>From <em>(country)</em></span><input name="origin" value="${esc(d.origin || '')}" maxlength="40" placeholder="e.g. Uganda" autocomplete="off"></label></div>
      <datalist id="dl-sup">${sups.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="two"><label class="fld"><span>Invoiced in</span><select name="gcur">${BUY_CURS.map(k => `<option ${k === (d.gcur || 'USD') ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="fld grate" ${(d.gcur || 'USD') === 'USD' ? 'hidden' : ''}><span>How many made 1 US dollar</span><input name="grate" inputmode="decimal" value="${esc(d.grate || '')}" autocomplete="off"></label></div>
      <h3 class="subh">What came in</h3>
      <p class="muted ln-hint">Each line as on their invoice. The weight is only needed for costs spread by weight.</p>
      <div class="fld wu-pick"><span>Weights in</span><div class="segs"><label><input type="radio" name="wu" value="t" ${ton ? 'checked' : ''}><span>Tons</span></label><label><input type="radio" name="wu" value="kg" ${ton ? '' : 'checked'}><span>kg</span></label></div></div>
      <div class="rlines">${lines.map(recvLine).join('')}</div>
      <button type="button" class="btn small ghost" data-act="addRecvLine">${ico('plus')} Another line</button>
      <details class="more"><summary>Paste a list</summary>
        <label class="fld"><span>One item a line: item, how many, unit, line total, weight, group</span><textarea class="plain rpaste" rows="5" placeholder="Binding wire 1.8 mm | 10 | rolls | 254 | 0.25" spellcheck="false" autocomplete="off"></textarea></label>
        <p class="muted ln-hint">Copy the columns from Excel in this order, or put | between them. The last three may be left out.</p>
        <button type="button" class="btn small" data-act="pasteRecv">Fill the lines</button></details>
      <h3 class="subh">Every other cost</h3>
      <p class="muted ln-hint">Freight, duty, clearing… each in the money it was paid in, at that day's rate. If its payment is in Accounts already, leave “Not in Accounts” and link it afterwards on the import's page: it searches every payment.</p>
      <div class="clines">${d.costs.map(costLine).join('')}</div>
      <button type="button" class="btn small ghost" data-act="addCostLine">${ico('plus')} Another cost</button>
      <h3 class="subh">What one costs, landed</h3>
      <div class="lc-out"></div>
      ${textField('note', 'Note', '', d.note || '', false)}
      <div class="foot"><div class="btotal"><span>Landed</span><b class="lc-total">—</b></div><p class="err"></p>
      <button class="btn primary">${old ? 'Save the changes' : 'Put the goods in stock'}</button></div>
    </form>${stockLists()}`);
  refreshReceive($('#sheet form'));
}
// what the form says, as an import (y) for landedCost; bad = the first line or cost not filled in, with why
function readReceive(f) {
  const v = Object.fromEntries(new FormData(f)), wu = v.wu === 'kg' ? 1 : 1000, gcur = BUY_CURS.includes(v.gcur) ? v.gcur : 'USD';
  const rows = $$('.rline', f).map(el => ({ el, cat: el.dataset.cat, m: $('[name=m]', el).value, nname: clean($('[name=nname]', el).value), nunit: clean($('[name=nunit]', el).value) || 'pcs',
    qty: parseNum($('[name=qty]', el).value), amt: parseNum($('[name=amt]', el).value), kgText: $('[name=kg]', el).value.trim() }))
    .filter(r => r.m || r.nname || r.qty || r.amt);
  rows.forEach(r => { const w = r.kgText ? parseNum(r.kgText) : 0; r.kg = w === null ? null : Math.round(w * wu * 1000) / 1000; });
  const costs = $$('.cline', f).map(el => ({ el, t: $('[name=ct]', el).value, what: clean($('[name=cwhat]', el).value), amtText: $('[name=camt]', el).value.trim(), cur: $('[name=ccur]', el).value,
    rate: parseNum($('[name=crate]', el).value) || undefined, split: $('[name=csplit]', el).value, pay: $('[name=cpay]', el).value, kept: $('[name=ckept]', el).value.split(' ').filter(Boolean) }))
    .filter(c => c.amtText);
  costs.forEach(c => { c.amt = parseNum(c.amtText); });
  const y = { gcur, grate: gcur === 'USD' ? undefined : parseNum(v.grate) || undefined, lines: rows.map(r => ({ m: r.m, qty: r.qty, amt: r.amt, kg: r.kg || 0 })),
    costs: costs.map(c => ({ t: c.t, amt: c.amt, cur: c.cur, rate: c.cur === 'USD' ? undefined : c.rate, split: c.split })) };
  const badLine = rows.find(r => !(r.m && r.m !== '__new' ? itemOf(r.m) : r.nname) || !(r.qty > 0) || r.amt === null || r.kg === null);
  const badCost = costs.find(c => c.amt === null || (c.cur !== 'USD' && !(c.rate > 0)));
  return { v, rows, costs, y, badLine, badCost };
}
// a pasted list becomes lines of the form, after the ones filled in already; nothing is put in when a line cannot be read
function pasteReceive(f) {
  const box = $('.rpaste', f), { rows, bad } = pastedLines(box.value);
  if (bad.length || !rows.length) { box.focus(); return formErr(f, null, bad.length ? `Line ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? '…' : ''} of the list cannot be read. Each needs the item, then how many, with | or a tab between them.` : 'Paste the list first.'); }
  $$('.rline', f).forEach(el => { if (!$$('select, [name=nname], [name=qty], [name=amt], [name=kg]', el).some(x => x.value.trim())) el.remove(); });
  const known = new Map(live(S.stock).map(m => [m.name.toLowerCase(), m.id]));
  $('.rlines', f).insertAdjacentHTML('beforeend', rows.map(r => recvLine({ ...r, m: known.get(r.nname.toLowerCase()) || '__new' })).join(''));
  box.value = ''; box.closest('details').open = false; formErr(f, null, '');
  refreshReceive(f); toast(`${rows.length} line${rows.length === 1 ? '' : 's'} filled in`);
}
function refreshReceive(f) {
  $$('.rline', f).forEach(el => { $('.rnew', el).hidden = $('[name=m]', el).value !== '__new'; });
  $$('.cline', f).forEach(el => { $('[name=crate]', el).parentNode.hidden = $('[name=ccur]', el).value === 'USD'; });
  $$('.wu', f).forEach(el => { el.textContent = f.elements.wu.value === 'kg' ? ', kg' : ', tons'; });
  $('.grate', f).hidden = f.elements.gcur.value === 'USD';
  const { rows, costs, y } = readReceive(f), out = $('.lc-out', f), cur = y.gcur, total = t => { $('.lc-total', f).textContent = t; };
  total('—');
  rows.forEach(r => { const h = $('.rhint', r.el); h.textContent = r.qty > 0 && r.amt > 0 ? `${cost(Math.round(r.amt / r.qty * 1e4) / 1e4, cur)} each as invoiced${r.kg ? ` · ${plain(Math.round(r.kg / r.qty * 1000) / 1000)} kg each` : ''}` : ''; });
  costs.forEach(c => { const h = $('.chint', c.el), usd = c.amt === null ? null : toUsd(c.amt, c.cur, c.rate); h.textContent = c.cur !== 'USD' && usd !== null ? `= ${money(Math.round(usd * 100) / 100, 'USD')}` : c.cur !== 'USD' && c.amt ? `Type how many ${c.cur} made 1 US dollar that day` : ''; });
  const ready = rows.length && rows.every(r => r.qty > 0 && r.amt !== null && r.kg !== null) && costs.every(c => c.amt !== null);
  if (!ready) { out.innerHTML = '<p class="muted">Shown once each line says how many and what it cost, and each cost has its amount.</p>'; return; }
  const r = landedCost(y);
  if (r.err) { out.innerHTML = `<p class="note warn">To spread ${r.cost !== undefined ? `the ${esc((COST_NAME[costs[r.cost].t] || '').toLowerCase())} cost` : 'the costs'}, type ${esc(r.err)}.</p>`; return; }
  const name = (row) => (row.m && row.m !== '__new' ? (itemOf(row.m) || {}).name : row.nname) || '—';
  const markupOf = row => { const m = row.m && itemOf(row.m); return m && m.markup !== undefined ? m.markup : DEFAULT_MARKUP; };
  const sellsFor = (row, unit) => { const m = row.m && itemOf(row.m), sug = suggestPrice(unit, markupOf(row));
    return m && m.price > 0 ? `Sells for <b>${money(m.price, 'USD')}</b>${sug > m.price + 0.004 ? `<span class="warn-c">, below the suggested ${money(sug, 'USD')}</span>` : ''}` : `Will sell for <b>${money(sug, 'USD')}</b> (+${plain(markupOf(row))} %, rounded up)`; };
  total(money(r.total / 100, 'USD'));
  out.innerHTML = `<div class="card list inset">${r.lines.map((l, i) => `<div class="lc-row"><span>${esc(name(rows[i]))}</span><b>${usd4(l.unit)}</b><span class="muted">${plain(rows[i].qty)}: goods ${money(l.goods / 100, 'USD')} + costs ${money(l.extra / 100, 'USD')} = ${money(l.total / 100, 'USD')}<br>${sellsFor(rows[i], l.unit)}</span></div>`).join('')}</div>
    <p class="muted gap">Goods ${money(r.goods / 100, 'USD')} + costs ${money(r.extra / 100, 'USD')}${r.kg ? ` · ${plain(Math.round(r.kg) / 1000)} tons · ${usd4(Math.round(r.total / r.kg * 1e4) / 1e6)} a kg` : ''}${r.goods ? ` · the costs add ${plain(Math.round(r.extra / r.goods * 1000) / 10)} % to the goods` : ''}.</p>`;
}
// an import as the form was filled from it: its lines, costs and linked payments
const receiptSeen = y => JSON.stringify([y.date, y.ref, y.lines, y.costs, y.gpay]);
function saveReceive(f) {
  const old = receiptOf(f.dataset.id), { v, rows, costs, y, badLine, badCost } = readReceive(f);
  if (f.dataset.id && (!old || receiptSeen(old) !== f.dataset.seen)) return formErr(f, null, `These goods received were ${old ? 'changed' : 'deleted'} on another phone while this was open. Close it${old ? ' and open it again' : ''}: saving now would undo that.`);
  if (!DATE_RE.test(v.date) || v.date > today()) return formErr(f, 'date', 'Choose the day it arrived');
  if (!rows.length) return formErr(f, null, 'Add at least one line: the item, how many and what the line cost.');
  if (badLine) { $('input,select', badLine.el).focus(); return formErr(f, null, !(badLine.m && badLine.m !== '__new') && !badLine.nname ? 'Choose the item on each line (or type the new one).' : 'Each line needs how many came (above 0), what the line cost and, if typed, a weight in numbers.'); }
  if (y.gcur !== 'USD' && !(y.grate > 0)) return formErr(f, 'grate', `Type how many ${y.gcur} made 1 US dollar`);
  if (badCost) { $('[name=camt]', badCost.el).focus(); return formErr(f, null, badCost.amt === null ? 'Type each cost as a number.' : `Type how many ${badCost.cur} made 1 US dollar the day that cost was paid.`); }
  const links = linkedTo(), taken = costs.map(c => links.get(c.pay)).find(r => r && r.id !== f.dataset.id);
  if (taken) return formErr(f, null, `A payment chosen here is linked to ${taken.ref || fmtDate(taken.date)} already. Choose "Not in Accounts" here, then link it from this import's page: it can be moved there.`);
  const badPay = costs.find(c => ['cash', 'bank'].includes(c.pay) && !CURS.includes(c.cur));
  if (badPay) return formErr(f, null, `A cost in ${badPay.cur} cannot go into Accounts (it keeps US dollars and SSP). Choose "Not in Accounts" for it.`);
  const r = landedCost(y);
  if (r.err) return formErr(f, null, `To spread the costs, type ${r.err}.`);
  const by = myName() || S.lastBy || '';
  // new items first (each line points at its item), then the import, then the payments it made in Accounts
  rows.forEach(row => { if (row.m === '__new') { const same = live(S.stock).find(m => m.name.toLowerCase() === row.nname.toLowerCase()); row.m = same ? same.id : newItem({ name: row.nname, unit: row.nunit, cat: row.cat || guessCat(row.nname), markup: DEFAULT_MARKUP }, by); } });
  const sup = live(S.suppliers).find(u => u.name.toLowerCase() === clean(v.from).toLowerCase());
  let id = old && old.id;
  if (!old) { const [[nid], seq] = nextIds('Y', 1, S.seq); update({ seq }); id = nid; }
  const payIds = [];
  const outCosts = costs.map(c => {
    let pay = c.pay && !['cash', 'bank', '__kept'].includes(c.pay) ? c.pay : '';
    if (['cash', 'bank'].includes(c.pay)) {
      const [[eid], s2] = nextIds('E', 1, S.seq);
      const e = { id: eid, cur: c.cur, amount: c.amt, rate: c.cur === 'SSP' ? c.rate : undefined, paidTo: c.what || COST_NAME[c.t], reason: `${COST_NAME[c.t]} — goods received ${clean(v.ref) || v.date}`, location: '', project: '', mode: c.pay === 'bank' ? 'Bank' : 'Cash', at: `${v.date}T12:00`, manualDate: true, imp: id, by, createdAt: stampSec(), batch: null };
      update({ expenses: [...S.expenses, e], seq: s2 });
      payIds.push(eid); pay = eid;
    }
    return withPays({ t: c.t, ...(c.what ? { what: c.what } : {}), amt: c.amt, cur: c.cur, ...(c.cur !== 'USD' ? { rate: c.rate } : {}), split: c.split }, c.pay === '__kept' ? c.kept : pay ? [pay] : []);
  });
  const rec = { date: v.date, ref: clean(v.ref), ...(sup ? { sup: sup.id } : { from: clean(v.from) }), origin: clean(v.origin), gcur: y.gcur, ...(y.gcur !== 'USD' ? { grate: y.grate } : {}),
    lines: rows.map(row => ({ m: row.m, qty: row.qty, amt: row.amt, ...(row.kg ? { kg: row.kg } : {}) })), costs: outCosts, lc: r.lines.map(l => l.unit), note: clean(v.note) };
  const text = `${rows.length} line${rows.length === 1 ? '' : 's'} · landed ${money(r.total / 100, 'USD')}${payIds.length ? ` · ${payIds.length} cost${payIds.length === 1 ? '' : 's'} added to Accounts` : ''}`;
  // the payments the form linked remember the import; the ones it let go forget it
  const before = new Set(old ? old.costs.flatMap(paysOf) : []), after = new Set(outCosts.flatMap(paysOf));
  update({ expenses: S.expenses.map(e => (after.has(e.id) && e.imp !== id ? { ...e, imp: id } : before.has(e.id) && !after.has(e.id) && e.imp === id ? (({ imp, ...rest }) => rest)(e) : e)) });
  const differ = outCosts.filter(c => paysOf(c).length && !costTally(c).ok);
  const gap = differ.length && `These costs do not tally with Accounts:\n${differ.map(c => { const t = costTally(c); return `${COST_NAME[c.t]}: ${cost(c.amt, c.cur)} here, ${t.err ? 'a payment without its rate' : cost(t.paid, c.cur)} in Accounts`; }).join('\n')}\n\nCorrect the payment in Accounts, or link the rest on the import's page.`;
  if (old) update({ receipts: S.receipts.map(x => { if (x.id !== old.id) return x; const { sup: _s, from: _f, ...base } = x; return { ...base, ...rec, editedAt: stampSec(), editedBy: by }; }), log: logWith([['Edited', id, `Goods received ${rec.ref || rec.date}: ${text}`]], by) });
  else update({ receipts: [...S.receipts, { id, ...rec, by, createdAt: stampSec() }], log: logWith([['Received', id, `Goods received ${rec.ref || rec.date}: ${text}`]], by) });
  firstPrices(rec.lines.map(l => l.m), by);
  toast(old ? 'Saved ✓' : 'In stock ✓');
  receiptDetail(id);
  if (gap) say(gap); // told once it is saved: a phone that closes here loses nothing
}
function receiptDetail(id) {
  const y = receiptOf(id);
  if (!y) return false;
  const admin = seesCost() && !y.stub, r = admin ? landedCost(y) : null, sup = y.sup && live(S.suppliers).find(u => u.id === y.sup);
  openSheet(`${head('Goods received', 'stock', `Arrived on ${fmtDate(y.date)}`)}
    ${r && !r.err ? `<div class="it-top"><div class="dbig">${money(r.total / 100, 'USD')}</div><p class="muted">Landed: goods ${money(r.goods / 100, 'USD')} + costs ${money(r.extra / 100, 'USD')}${r.kg ? ` · ${nw(`${usd4(Math.round(r.total / r.kg * 1e4) / 1e6)} a kg`)}` : ''}</p>${tallySum(y)}</div>` : ''}
    ${facts([['Supplier', sup ? sup.name : y.from], ['From', y.origin], ['Invoice / container', y.ref], ...(admin ? [['Invoiced in', y.gcur === 'USD' ? 'US dollars' : `${y.gcur}, ${plain(y.grate)} for 1 USD`]] : []), ['Entered by', y.by], ['Note', admin ? y.note : '']])}
    <h3 class="subh">What came in</h3>
    <div class="card list inset">${y.lines.map((l, i) => { const m = itemOf(l.m) || { name: 'An item no longer in the list', unit: '' }; return `<button class="mrow" data-act="openItem" data-id="${esc(l.m)}">
      <span>${esc(m.name)}</span>${admin ? `<span class="muted">${usd4(y.lc[i])} each${r && !r.err ? `, ${money(r.lines[i].total / 100, 'USD')} in all` : ''}</span>` : ''}<b>${plain(l.qty)} ${esc(m.unit)}</b></button>`; }).join('')}</div>
    ${admin ? `<h3 class="subh">Costs and their payments</h3>
      <div class="card list inset">${goodsPays(y)}${y.costs.map((c, i) => costRow(y, i, `${esc(COST_NAME[c.t] || c.t)}${c.what ? `: ${esc(c.what)}` : ''}`, `Spread ${SPLIT_NAME[c.split]}${c.cur === 'USD' ? '' : ` · ${cost(c.amt, c.cur)} at ${plain(c.rate)}`}`,
        money(Math.round(toUsd(c.amt, c.cur, c.rate) * 100) / 100, 'USD'), linkedPays(paysOf(c)), tally(c.amt, c.cur, c.rate, linkedPays(paysOf(c))), c.cur, c.rate)).join('')}</div>
      <h3 class="subh">Papers</h3>
      ${filesBlock(id)}
      ${attachButton(id, `${ico('clip')} Add their invoice, packing list, customs papers…`)}
      <div class="two gap"><button class="btn ghost" data-act="landedPdf" data-id="${esc(id)}">${ico('doc')} Landed cost PDF</button><button class="btn ghost" data-act="receiveForm" data-id="${esc(id)}">${ico('pen')} Change</button></div>
      <button class="btn danger gap" data-act="deleteReceipt" data-id="${esc(id)}">${ico('trash')} Delete</button>` : ''}`);
  askInto('Y', y);
  comeBack(() => receiptDetail(id));
}
/* ---------- an import's payments in Accounts: linked (or changed) any time, from every payment, searched (owner, 3 Nov 2026) ---------- */
// The payments were usually entered in Accounts when they were made: they are linked here, never entered twice. A cost or the goods
// may have several (paid in parts, or entered in Accounts in parts), and what they add up to must tally with what is typed here. A
// payment is linked in one place only; it says on its own page what it was for (imp).
// a cost's payments: pay = the first (the one the sheet's list shows, and all an older record has), pays = all of them when more than one
const paysOf = c => c.pays || (c.pay ? [c.pay] : []);
const withPays = (c, ids) => { const { pay: _p, pays: _ps, ...rest } = c; return { ...rest, ...(ids.length ? { pay: ids[0] } : {}), ...(ids.length > 1 ? { pays: ids } : {}) }; };
const linkedTo = () => { const m = new Map(); live(S.receipts).forEach(r => { (r.costs || []).forEach(k => paysOf(k).forEach(e => m.set(e, r))); (r.gpay || []).forEach(e => m.set(e, r)); }); return m; };
// an import without one payment, wherever it was linked on it
const dropPay = (r, eid, more) => ({ ...r, costs: r.costs.map(k => (paysOf(k).includes(eid) ? withPays(k, paysOf(k).filter(x => x !== eid)) : k)), ...(r.gpay ? { gpay: r.gpay.filter(x => x !== eid) } : {}), ...more });
const heldAt = (r, eid) => ((r.gpay || []).includes(eid) ? 'g' : String(r.costs.findIndex(k => paysOf(k).includes(eid)))); // where on it a payment is linked
const linkedPays = ids => ids.map(x => S.expenses.find(e => e.id === x && !e.deleted)).filter(Boolean);
const goodsAmt = y => y.lines.reduce((t, l) => t + Math.round(l.amt * 100), 0) / 100;
const costTally = c => tally(c.amt, c.cur, c.rate, linkedPays(paysOf(c)));
const goodsTally = y => tally(goodsAmt(y), y.gcur || 'USD', y.grate, linkedPays(y.gpay || []));
const untallied = y => y.costs.filter(c => !costTally(c).ok).length + (goodsTally(y).ok ? 0 : 1);
const slotName = (y, w) => (w === 'g' ? 'the goods' : COST_NAME[y.costs[+w].t] || y.costs[+w].t);
const payLine = e => `${fmtDate(e.at.slice(0, 10))} · ${money(e.amount, e.cur)} · ${e.paidTo}`;
// a linked payment, with what it comes to in the cost's currency when it was paid in another (SSP for a cost typed in dollars)
const payOne = (id, w, e, cur, rate) => `<span class="pay-one"><button type="button" class="link" data-act="open" data-kind="E" data-id="${esc(e.id)}">${ico('cash')} ${esc(payLine(e))}${e.cur !== cur && inCur(e, cur, rate) !== null ? ` ≈ ${esc(cost(inCur(e, cur, rate), cur))}` : ''}</button><button type="button" class="link quiet" data-act="unlinkPay" data-id="${esc(id)}" data-w="${w}" data-e="${esc(e.id)}">Unlink</button></span>`;
function tallyNote(t, cur, goods) {
  if (t.err) return stateTag('warn', 'warn', 'A payment in SSP has no rate, so it cannot be compared');
  if (t.ok) return stateTag('ok', 'tick', `Tallies with Accounts${t.about ? ' (at the rates on the entries)' : ''}`);
  const d = cost(Math.abs(t.diff), cur), left = t.diff < 0;
  return stateTag('warn', left ? 'link' : 'warn', `${d} ${left ? (goods ? 'still to pay or link' : 'still to link') : `more than ${goods ? 'invoiced' : 'this cost'}`}${t.paid ? ` (${t.about ? '≈ ' : ''}${cost(t.paid, cur)} in Accounts)` : ''}`);
}
function tallySum(y) {
  const n = untallied(y), all = y.costs.length + 1;
  return n ? stateTag('warn', 'link', `${n} of ${all} still to tally with Accounts`) : stateTag('ok', 'tick', 'Everything tallies with Accounts');
}
// the goods, or one cost: what it was, what it came to, its payments in Accounts and whether they add up to it
const costRow = (y, w, name, detail, amt, pays, t, cur, rate) => `<div class="cost-row"><span>${name}<small class="muted">${esc(detail)}</small></span><b>${amt}</b>
  <div class="cost-pays">${pays.map(e => payOne(y.id, w, e, cur, rate)).join('')}${tallyNote(t, cur, w === 'g')}<button type="button" class="link" data-act="linkPay" data-id="${esc(y.id)}" data-w="${w}">${ico('plus')} Link ${pays.length ? 'another' : 'a'} payment</button></div></div>`;
const goodsPays = y => costRow(y, 'g', 'The goods', 'Their invoice', esc(cost(goodsAmt(y), y.gcur || 'USD')), linkedPays(y.gpay || []), goodsTally(y), y.gcur || 'USD', y.grate);
// what is still to link: the cost (or the goods) less what is linked, in its own currency; 0 once it tallies or is over
function leftToLink(y, w) {
  const t = w === 'g' ? goodsTally(y) : costTally(y.costs[+w]);
  return { amt: t.err || t.diff >= 0 ? 0 : -t.diff, cur: w === 'g' ? y.gcur || 'USD' : y.costs[+w].cur, rate: w === 'g' ? y.grate : y.costs[+w].rate };
}
// the cost a picker was opened for, as it was: costs have no number of their own, and another phone may change the import meanwhile
let pickFor = '';
const slotKey = (y, w) => { const c = w === 'g' ? { t: 'g', amt: goodsAmt(y) } : y.costs[+w]; return c ? JSON.stringify([c.t, c.what, c.amt, c.cur]) : 'gone'; };
function payPicker(id, which) {
  const y = receiptOf(id);
  if (!y || !seesCost()) return;
  pickFor = slotKey(y, which);
  const c = which === 'g' ? null : y.costs[+which], left = leftToLink(y, which);
  openSheet(`${head('Link a payment', 'stock', c ? `${COST_NAME[c.t] || c.t} · ${cost(c.amt, c.cur)}` : `Goods · ${y.ref || fmtDate(y.date)} · ${cost(goodsAmt(y), y.gcur || 'USD')}`)}
    ${left.amt ? `<div class="it-top"><div class="dbig">${esc(cost(left.amt, left.cur))}</div><p class="muted">Still to link. Link as many payments as it took.</p></div>` : ''}
    <form data-form="payFind" data-id="${esc(id)}" data-w="${esc(which)}">${searchBox('q', 'Amount, name, reason or date')}</form>
    <p class="muted ln-hint">Every payment in Accounts, the likely ones first: ${left.amt ? 'the amount still to link, ' : ''}near ${esc(fmtDate(y.date))}. A payment made in SSP counts at the rate on its entry.</p>
    <div id="payList">${payRows(id, which, '')}</div>`);
  comeBack(() => receiptDetail(id));
}
function payRows(id, which, q) {
  const y = receiptOf(id), left = leftToLink(y, which), links = linkedTo(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const days = e => Math.abs(Date.parse(e.at.slice(0, 10)) - Date.parse(y.date)) / 864e5;
  // likely: what is still to link, in its currency, or the same in another at the payment's rate (to 1 %, as the tally)
  const conv = e => inCur(e, left.cur, left.rate), near = (e, by) => left.amt > 0 && conv(e) !== null && Math.abs(conv(e) - left.amt) <= by;
  const same = e => near(e, e.cur === left.cur ? 0.005 : Math.max(1, left.amt / 100)), close = e => near(e, left.amt * 0.02);
  const score = e => (same(e) ? 0 : close(e) ? 1 : 2) * 1000 + Math.min(days(e), 999);
  const hay = e => [e.paidTo, e.reason, e.location, e.note, String(e.amount), plain(e.amount), e.cur, ...(e.cur !== left.cur && conv(e) !== null ? [String(Math.round(conv(e))), plain(Math.round(conv(e) * 100) / 100)] : []), e.at.slice(0, 10), fmtDate(e.at.slice(0, 10)), accountOf(e.mode), e.by].join(' ').toLowerCase();
  const list = live(S.expenses).filter(e => !e.worker && words.every(w => hay(e).includes(w))).sort((a, b) => (words.length ? byAt(b, a) : score(a) - score(b))).slice(0, 80);
  if (!list.length) return empty('No payment matches', 'Try fewer words, or only the amount.');
  return `<div class="card list inset">${list.map(e => { const other = links.get(e.id);
    return `<button class="row out" data-act="pickPay" data-id="${esc(id)}" data-w="${esc(which)}" data-e="${esc(e.id)}"><span class="ntile ${same(e) ? 'in' : 'quiet'}">${ico('cash')}</span>
      <span class="main"><span class="t"><span class="tt">${esc(e.paidTo)}</span>${same(e) ? '<i class="tag">The amount still to link</i>' : ''}${other ? `<i class="tag warn">${other.id === id ? 'Linked on this import' : `Linked to ${esc(other.ref || other.date)}`}</i>` : ''}</span>
      <span class="s">${esc([e.reason, fmtDate(e.at.slice(0, 10)), accountOf(e.mode), e.by && 'by ' + e.by].filter(Boolean).join(' · '))}</span></span><span class="amt">${money(e.amount, e.cur)}${e.cur !== left.cur && conv(e) !== null ? `<small class="conv">≈ ${esc(cost(conv(e), left.cur))}</small>` : ''}</span></button>`; }).join('')}</div>`;
}
async function pickPay(id, which, eid) {
  if (!seesCost()) return;
  // everything the link depends on, as it is now: looked at again after the question
  const look = () => { const y = receiptOf(id), e = S.expenses.find(x => x.id === eid && !x.deleted), other = linkedTo().get(eid); return { y, e, other, was: other && heldAt(other, eid), ok: y && e && slotKey(y, which) === pickFor }; };
  let { y, e, other, was, ok } = look();
  if (ok && other && other.id === id && was === String(which)) return toast('Already linked here');
  if (ok && other) {
    if (!await sure(`This payment is linked to ${other.id === id ? slotName(y, was) : other.ref || other.date} already. Move it here?`, 'Move it here')) return;
    const now = look();
    ok = now.ok && now.other && now.other.id === other.id && now.was === was;
    ({ y, e, other } = now);
  }
  if (!ok) { await say('This import or the payment was changed on another phone meanwhile. Look at it again, then link it.'); return receiptDetail(id) === false ? closeSheet() : null; }
  const by = myName() || S.lastBy || '', at = stampSec();
  // a payment is linked in one place: it leaves the import (or the cost) that held it, then joins this one
  const add = r => ({ ...(which === 'g' ? { ...r, gpay: [...(r.gpay || []), eid] } : { ...r, costs: r.costs.map((k, j) => (j === +which ? withPays(k, [...paysOf(k), eid]) : k)) }), editedAt: at, editedBy: by });
  const receipts = S.receipts.map(r => { const x = other && r.id === other.id ? dropPay(r, eid, { editedAt: at, editedBy: by }) : r; return x.id === id ? add(x) : x; });
  update({ receipts, expenses: S.expenses.map(x => (x.id === eid ? { ...x, imp: id } : x)),
    log: logWith([['Linked', id, `${slotName(y, which)} of ${y.ref || y.date} ↔ payment ${payLine(e)}`]], by) });
  toast('Linked ✓'); receiptDetail(id);
}
function unlinkPay(id, eid) {
  const y = receiptOf(id), which = y && heldAt(y, eid);
  if (!y || !seesCost()) return;
  if (which === '-1') return receiptDetail(id); // unlinked on another phone already
  const by = myName() || S.lastBy || '';
  update({ receipts: S.receipts.map(r => (r.id === id ? dropPay(r, eid, { editedAt: stampSec(), editedBy: by }) : r)),
    expenses: S.expenses.map(x => (x.id === eid ? (({ imp, ...rest }) => rest)(x) : x)), log: logWith([['Unlinked', id, `Payment ${eid} from ${slotName(y, which)} of ${y.ref || y.date}`]], by) });
  toast('Unlinked'); receiptDetail(id);
}
// on a payment's own page: what it paid for in the warehouse (admins)
function stockLinks(r) {
  if (!seesCost()) return '';
  const y = r.imp && receiptOf(r.imp), d = r.dn && deliveryOf(r.dn);
  return `${y ? `<button class="btn ghost" data-act="openReceipt" data-id="${esc(y.id)}" style="margin-bottom:10px">${ico('ship')} Paid for goods received ${esc(y.ref || fmtDate(y.date))}</button>` : ''}${d ? `<button class="btn ghost" data-act="openDelivery" data-id="${esc(d.id)}" style="margin-bottom:10px">${ico('truck')} Delivery note ${esc(d.no)}</button>` : ''}`;
}
async function deleteReceipt(id) {
  if (!receiptOf(id) || !await unlock('Enter the password to delete goods received.')) return;
  const look = () => { const y = receiptOf(id), b = book(); return { y, short: y ? y.lines.filter(l => (b[l.m] ? b[l.m].qty : 0) - l.qty < 0).map(l => (itemOf(l.m) || {}).name) : [] }; }, { y, short } = look();
  if (!y) return;
  const by = await confirmBy(`Delete these goods received${y.ref ? ` (${y.ref})` : ''}?${short.length ? `\n\nWithout them there would be fewer than nothing of: ${short.join(', ')} — they were sold or used.` : ''}\n\nPayments it added to Accounts stay (delete them there if they are wrong).`);
  if (!by) return;
  const now = look();
  if (!now.y || now.short.join() !== short.join()) { await say(now.y ? 'The stock changed on another phone meanwhile. Look at these goods again before you delete them.' : 'These goods received were deleted already.'); return now.y ? receiptDetail(id) : stockSheet(); }
  update({ receipts: S.receipts.map(x => (x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x)), log: logWith([['Deleted', id, `Goods received ${y.ref || y.date}`]], by) });

  toast('Deleted ✓'); closeAll(); stockSheet();
}
const receivedList = () => goStock('in');
function receivedBody() {
  const ys = live(S.receipts).sort((a, b) => b.date.localeCompare(a.date)), admin = seesCost();
  return ys.length ? `<div class="card list">${ys.map(y => { const r = admin && !y.stub ? landedCost(y) : null; return `<button class="row" data-act="openReceipt" data-id="${esc(y.id)}"><span class="ntile">${ico('ship')}</span>
      <span class="main"><span class="t"><span class="tt">${esc(y.ref || 'Goods received')}</span></span><span class="s">${esc([fmtDay(y.date), (y.sup && (live(S.suppliers).find(u => u.id === y.sup) || {}).name) || y.from, `${y.lines.length} item${y.lines.length === 1 ? '' : 's'}`].filter(Boolean).join(' · '))}${r ? (untallied(y) ? stateTag('warn', 'link', `${untallied(y)} still to tally`) : stateTag('ok', 'tick', 'Tallies')) : ''}</span></span>
      ${r && !r.err ? `<span class="amt">${money(r.total / 100, 'USD')}<small>landed</small></span>` : ''}</button>`; }).join('')}</div>` : empty('Nothing received yet', admin ? 'Each import or delivery from a supplier is entered here, with all its costs.' : 'Goods from a supplier show here once an admin has entered them.');
}

/* ---------- goods out: used, damaged, returned ---------- */
const outLine = (l = {}) => `<div class="oline"><div class="ln-top"><select name="m" aria-label="Item">${itemOptions(l.m)}</select>${delLine('delOutLine', 'item')}</div><label class="ln-qty"><span>How many</span><input name="qty" inputmode="decimal" value="${esc(l.qty ?? '')}" autocomplete="off"><small class="muted ohint"></small></label></div>`;
function outForm(itemId) {
  if (!live(S.stock).length) return toast('Nothing is in the warehouse yet');
  openSheet(`${head('Goods out', 'out', 'Used, damaged or returned')}
    <form data-form="stockOut">
      <div class="fld"><span>What happened?</span><div class="segs">${['use', 'damage', 'return'].map((k, i) => `<label><input type="radio" name="kind" value="${k}" ${i ? '' : 'checked'}><span>${OUT_KIND[k][0].split(' /')[0]}</span></label>`).join('')}</div><small class="muted under kind-hint"></small></div>
      <div class="olines">${outLine({ m: itemId })}</div>
      <button type="button" class="btn small ghost" data-act="addOutLine">${ico('plus')} Another item</button>
      <div class="use-only">${projectSelect('', true)}</div>
      ${textField('to', 'Taken by / sent to', 'e.g. Site foreman Juma', '', false)}
      <label class="fld"><span>On</span><input type="date" name="date" value="${today()}" max="${today()}" required></label>
      ${textField('note', 'Why / note', 'e.g. For the slab of the second floor', '', false)}
      <div class="foot"><p class="err"></p><button class="btn primary">Take them out of stock</button></div>
    </form>`);
  refreshOut($('#sheet form'));
}
function refreshOut(f) {
  const b = book();
  $$('.oline', f).forEach(el => { const m = itemOf($('[name=m]', el).value); $('.ohint', el).textContent = m ? `${plain(b[m.id] ? b[m.id].qty : 0)} ${m.unit} in stock` : ''; });
  $('.use-only', f).hidden = f.elements.kind.value !== 'use';
  $('.kind-hint', f).textContent = OUT_KIND[f.elements.kind.value][1];
}
async function saveStockOut(f) {
  const v = Object.fromEntries(new FormData(f)), b = book(), kind = v.kind;
  const lines = $$('.oline', f).map(el => ({ m: $('[name=m]', el).value, qty: parseNum($('[name=qty]', el).value), el })).filter(l => l.m || l.qty);
  if (!lines.length) return formErr(f, null, 'Choose an item and how many.');
  const bad = lines.find(l => !itemOf(l.m) || !(l.qty > 0));
  if (bad) { $('select', bad.el).focus(); return formErr(f, null, 'Each line needs its item and how many (above 0).'); }
  const want = {};
  lines.forEach(l => { want[l.m] = (want[l.m] || 0) + l.qty; });
  const over = Object.entries(want).find(([m, q]) => q > (b[m] ? b[m].qty : 0) + 1e-9);
  if (!DATE_RE.test(v.date) || v.date > today()) return formErr(f, 'date', 'Choose the day');
  if (kind === 'use' && !v.project && !clean(v.to)) return formErr(f, 'to', 'Say which project, or who took them');
  if (over) { const m = itemOf(over[0]); if (!can('edit')) return formErr(f, null, `Only ${plain(b[m.id] ? b[m.id].qty : 0)} ${m.unit} of ${m.name} are in stock.`); if (!await sure(`Only ${plain(b[m.id] ? b[m.id].qty : 0)} ${m.unit} of ${m.name} are in stock. Take ${plain(over[1])} out anyway?`, 'Take them out')) return; }
  const by = myName() || S.lastBy || '', [[id], seq] = nextIds('O', 1, S.seq);
  const rec = { id, date: v.date, kind, lines: Object.entries(want).map(([m, qty]) => ({ m, qty })), project: kind === 'use' ? v.project || '' : '', to: clean(v.to), note: clean(v.note), by, createdAt: stampSec() };
  update({ stockOut: [...S.stockOut, rec], seq, log: logWith([['Goods out', id, `${OUT_KIND[kind][0]}: ${rec.lines.map(l => `${plain(l.qty)} ${itemOf(l.m).unit} ${itemOf(l.m).name}`).join(', ')}${rec.project ? ` — ${projName(rec.project)}` : ''}${rec.to ? ` — ${rec.to}` : ''}`]], by) });
  toast('Out of stock ✓');
  outDetail(id);
}
function outDetail(id) {
  const o = S.stockOut.find(x => x.id === id && !x.deleted);
  if (!o) return false;
  const b = book(), dn = live(S.deliveries).find(d => d.out === id);
  openSheet(`${head(OUT_KIND[o.kind][0], o.kind === 'count' ? 'stock' : 'out', fmtDate(o.date))}
    <div class="card list inset">${o.lines.map(l => { const m = itemOf(l.m) || { name: l.m, unit: '' }, val = seesCost() && b[l.m] ? Math.round(Math.abs(l.qty) * ((b[l.m].moves.find(mv => mv.ref === id && mv.m === l.m) || {}).avg || 0) * 100) / 100 : null;
      return `<div class="mrow"><span>${esc(m.name)}</span><span class="muted">${l.counted !== undefined ? `counted ${plain(l.counted)} · ` : ''}${val !== null ? money(val, 'USD') + ' at cost' : ''}</span><b class="${o.kind === 'count' ? (l.qty > 0 ? 'in-c' : 'out-c') : ''}">${o.kind === 'count' && l.qty > 0 ? '+' : '−'}${plain(Math.abs(l.qty))} ${esc(m.unit)}</b></div>`; }).join('')}</div>
    ${facts([['Project', o.project && projName(o.project)], [o.kind === 'count' ? 'Counted by' : 'Taken by / sent to', o.to], ['Note', o.note], ['Recorded by', o.by]])}
    ${o.kind === 'use' ? (dn ? `<button class="btn ghost" data-act="openDelivery" data-id="${esc(dn.id)}">${ico('truck')} Delivery note ${esc(dn.no)}</button>` : `<button class="btn primary" data-act="deliveryForm" data-out="${esc(id)}">${ico('truck')} Make a delivery note to the site</button>`) : ''}
    <div class="gap">${attachButton(id, `${ico('camera')} Add a photo`)}</div>
    ${filesBlock(id)}
    ${can('delete') ? `<button class="btn danger gap" data-act="deleteOut" data-id="${esc(id)}">${ico('trash')} Delete</button>` : ''}`);
  askInto('O', o);
  comeBack(() => outDetail(id));
}
async function deleteOut(id) {
  const o = S.stockOut.find(x => x.id === id && !x.deleted);
  if (!o || !await unlock('Enter the password to delete it.')) return;
  const by = await confirmBy(`Delete this record (${OUT_KIND[o.kind][0]}, ${fmtDate(o.date)})? The goods count as in stock again.`);
  if (!by) return;
  if (!S.stockOut.some(x => x.id === id && !x.deleted)) { await say('This record was deleted already.'); return stockSheet(); }
  update({ stockOut: S.stockOut.map(x => (x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x)), log: logWith([['Deleted', id, `Goods out (${OUT_KIND[o.kind][0]}) ${o.date}`]], by) });
  toast('Deleted ✓'); closeAll(); stockSheet();
}
const outList = () => goStock('out');
function outBody() {
  const outs = live(S.stockOut).sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 60);
  const dns = live(S.deliveries).sort((a, b) => b.date.localeCompare(a.date)), onWay = dns.filter(d => d.status === 'out');
  const toGo = live(S.invoices).filter(x => !x.stub && sells(x) && toSend(x, S.deliveries).length);
  const row = (act, data, icon, title, state, sub) => `<button class="row" data-act="${act}" ${data}><span class="ntile ${state ? 'warn' : 'quiet'}">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${esc(title)}</span></span><span class="s">${esc(sub.filter(Boolean).join(' · '))}${state}</span></span></button>`;
  const what = lines => lines.map(l => `${plain(Math.abs(l.qty))} ${(itemOf(l.m) || {}).unit || ''} ${(itemOf(l.m) || {}).name || ''}`).join(', '), part = (title, html) => (html ? `<h2 class="subh">${title}</h2><div class="card list">${html}</div>` : '');
  return `${part(`Sold, still to be sent (${toGo.length})`, toGo.map(x => row('deliveryForm', `data-inv="${esc(x.id)}"`, 'box', x.no, stateTag('warn', 'truck', 'Make its delivery note'), [(clientOf(x.client) || {}).name, what(toSend(x, S.deliveries))])).join(''))}
    ${part(`On the way (${onWay.length})`, onWay.map(d => deliveryRow(d)).join(''))}
    ${part(`Delivery notes (${dns.length - onWay.length})`, dns.filter(d => d.status !== 'out').slice(0, 40).map(d => deliveryRow(d)).join(''))}
    ${part('Used, damaged, returned, counted', outs.map(o => row('openOut', `data-id="${esc(o.id)}"`, { use: 'tool', damage: 'warn', return: 'undo', count: 'list' }[o.kind], OUT_KIND[o.kind][0], '', [fmtDay(o.date), o.project && projName(o.project), o.to, what(o.lines), o.by && 'by ' + o.by])).join(''))}
    ${toGo.length || dns.length || outs.length ? '' : empty('Nothing has gone out yet', 'Sales to send, delivery notes, goods used and counts show here.')}`;
}

/* ---------- the stock count: what should be on the shelves, what is ---------- */
// should be there = on hand + sold but not yet sent (still on the shelf); the differences found go in or out at the average cost
const shouldBe = () => { const b = book(), wait = awaitingDelivery(S.invoices, S.deliveries); return id => Math.round(((b[id] ? b[id].qty : 0) + (wait[id] || 0)) * 1e6) / 1e6; };
function countSheet() {
  const onShelf = shouldBe(), list = items(), blind = !can('edit');
  if (!list.length) return toast('Nothing is in the warehouse yet');
  openSheet(`${head('Count the stock', 'stock', fmtDate(today()))}
    <p class="muted ln-hint">Type what is on the shelves; leave an item empty if you did not count it.${blind ? ' Count every item: what the records say is shown to the admins with your count.' : ' Sold goods not yet sent are still here, so “should be” has them in it.'}</p>
    <form data-form="count">
      ${[...new Set(list.map(m => m.cat || 'Other'))].map(g => `<h3 class="subh">${esc(g)}</h3><div class="card list inset">${list.filter(m => (m.cat || 'Other') === g).map(m => {
        const should = onShelf(m.id);
        return `<label class="count-row"><span><b>${esc(m.name)}</b><small class="muted">${blind ? esc(m.unit) : `<span class="should">should be ${plain(should)}</span> ${esc(m.unit)}`}${m.bin ? ` · ${esc(m.bin)}` : ''}</small>${blind ? '' : '<span class="diff"></span>'}</span><input name="c-${esc(m.id)}" data-should="${should}" inputmode="decimal" placeholder="${blind ? '' : plain(should)}" autocomplete="off" aria-label="Counted ${esc(m.name)}"></label>`;
      }).join('')}</div>`).join('')}
      ${textField('to', 'Counted by', 'Who counted', myName() || S.lastBy || '', true)}
      <div class="foot"><p class="count-sum">Nothing counted yet</p><p class="err"></p><button class="btn primary">Save the count</button></div>
    </form>`);
}
function countDiffs(f) {
  return $$('input[data-should]', f).filter(i => i.value.trim()).map(i => ({ m: i.name.slice(2), counted: parseNum(i.value), should: +i.dataset.should, el: i }));
}
const COUNT_EPS = 1e-6; // a difference smaller than this is the same count
function refreshCount(f) {
  const rows = countDiffs(f), off = r => (r && r.counted !== null && Math.abs(r.counted - r.should) > COUNT_EPS ? Math.round((r.counted - r.should) * 1e6) / 1e6 : 0), diff = rows.filter(off), done = rows.length ? `${rows.length} item${rows.length === 1 ? '' : 's'} counted` : 'Nothing counted yet';
  $('.count-sum', f).textContent = !rows.length || !can('edit') ? done : diff.length ? `${done}, ${diff.length} different` : `${done}, all as expected`;
  if (!can('edit')) return; // what the records say is not shown to who counts
  $$('.count-row', f).forEach(el => { const r = rows.find(x => x.el === $('input', el)), d = off(r); $('.diff', el).innerHTML = d ? stateTag(d > 0 ? 'warn' : 'bad', d > 0 ? 'plus' : 'minus', `${plain(Math.abs(d))} ${d > 0 ? 'more than' : 'fewer than'} expected`) : r && r.counted !== null ? stateTag('ok', 'tick', 'As expected') : ''; });
}
// goods that moved (a delivery, goods used, an import) while they were being counted: their number is the new one, and they are
// counted again — else the movement would be taken out, or put in, twice
function movedInCount(f, rows) {
  const onShelf = shouldBe(), moved = rows.filter(r => Math.abs(onShelf(r.m) - r.should) > COUNT_EPS);
  moved.forEach(r => { const n = onShelf(r.m); r.el.dataset.should = n; r.el.value = ''; if (can('edit')) { r.el.placeholder = plain(n); $('.should', r.el.closest('.count-row')).textContent = `should be ${plain(n)}`; } });
  if (!moved.length) return false;
  refreshCount(f); moved[0].el.focus();
  formErr(f, null, `The stock moved while you were counting: ${moved.map(r => (itemOf(r.m) || {}).name).join(', ')}. Count ${moved.length === 1 ? 'it' : 'them'} again, then save.`);
  return true;
}
async function saveCount(f) {
  const rows = countDiffs(f), bad = rows.find(r => r.counted === null || r.counted < 0), who = clean(f.elements.to.value);
  if (!rows.length) return formErr(f, null, 'Type what you counted of at least one item.');
  if (bad) { bad.el.focus(); return formErr(f, null, 'Type each count as a number (0 or more).'); }
  if (!who) return formErr(f, 'to', 'Who counted?');
  if (movedInCount(f, rows)) return;
  const diff = rows.filter(r => Math.abs(r.counted - r.should) > COUNT_EPS), by = myName() || S.lastBy || '';
  if (!diff.length) { update({ log: logWith([['Counted', '—', `Stock count by ${who}: ${rows.length} item${rows.length === 1 ? '' : 's'}, all as expected`]], by) }); toast(can('edit') ? 'Everything matches ✓' : 'Count saved ✓'); return stockSheet(); }
  if (!await sure(can('edit') ? `${diff.length} item${diff.length === 1 ? '' : 's'} differ:\n${diff.map(r => `${(itemOf(r.m) || {}).name}: should be ${plain(r.should)}, counted ${plain(r.counted)}`).join('\n')}\n\nThe stock is corrected to what was counted.` : `Save your count of ${rows.length} item${rows.length === 1 ? '' : 's'}? The admins see it with what the records say.`, 'Save the count')) return;
  if (movedInCount(f, rows)) return;
  const [[id], seq] = nextIds('O', 1, S.seq);
  const rec = { id, date: today(), kind: 'count', lines: diff.map(r => ({ m: r.m, qty: Math.round((r.counted - r.should) * 1e6) / 1e6, counted: r.counted })), to: who, note: `${rows.length} counted, ${diff.length} different`, by, createdAt: stampSec() };
  update({ stockOut: [...S.stockOut, rec], seq, log: logWith([['Counted', id, `Stock count by ${who}: ${diff.map(r => `${(itemOf(r.m) || {}).name} ${r.counted > r.should ? '+' : '−'}${plain(Math.abs(Math.round((r.counted - r.should) * 1e6) / 1e6))}`).join(', ')}`]], by) });
  toast('Count saved ✓');
  if (can('edit')) outDetail(id); else stockSheet();
}

/* ---------- the report (admins): what was sold and earned, used on projects, lost; what the stock is worth ---------- */
function stockReport(month) { if (month !== undefined) stockMonth = month; goStock('report'); }
function reportBody() {
  const month = stockMonth, b = book(), list = items(), inMonth = mv => !month || mv.date.slice(0, 7) === month;
  const per = list.map(m => {
    const mv = (b[m.id] ? b[m.id].moves : []).filter(inMonth), sum = (k, f) => mv.filter(x => x.kind === k).reduce((t, x) => t + f(x), 0);
    const sold = -sum('sale', x => x.qty), cogs = -sum('sale', x => x.val), rev = sum('sale', x => x.usd || 0), used = -sum('use', x => x.qty), usedV = -sum('use', x => x.val);
    const lost = mv.filter(x => ['damage', 'return', 'count'].includes(x.kind)).reduce((t, x) => t - x.val, 0);
    return { m, sold, cogs, rev, used, usedV, lost };
  });
  const tot = k => per.reduce((t, p) => t + p[k], 0), months = [...new Set(Object.values(b).flatMap(s => s.moves.map(x => x.date.slice(0, 7))))].sort().reverse();
  const byProject = {};
  Object.values(b).forEach(s => s.moves.filter(x => x.kind === 'use' && inMonth(x)).forEach(x => { byProject[x.project || ''] = (byProject[x.project || ''] || 0) - x.val; }));
  return `<form data-form="stockMonth"><label class="fld"><span>Period</span><select name="month"><option value="">Since the start</option>${[...new Set([today().slice(0, 7), ...months])].map(x => `<option value="${x}" ${x === month ? 'selected' : ''}>${monthName(x)}</option>`).join('')}</select></label></form>
    <section class="card pad rep-top"><small>Profit on what was sold</small><div class="dbig ${tot('rev') >= tot('cogs') ? 'in' : 'out-c'}">${money((tot('rev') - tot('cogs')) / 100, 'USD')}</div>
      <p class="muted">Sold for ${nw(money(tot('rev') / 100, 'USD'))}, cost ${nw(money(tot('cogs') / 100, 'USD'))}</p></section>
    <h2 class="subh">Sold</h2>
    ${per.some(p => p.sold) ? `<div class="card list">${per.filter(p => p.sold).map(p => `<button class="mrow" data-act="openItem" data-id="${esc(p.m.id)}"><span>${esc(p.m.name)}</span><span class="muted">${plain(p.sold)} ${esc(p.m.unit)}, cost ${money(p.cogs / 100, 'USD')}${p.rev ? `, ${Math.round((p.rev - p.cogs) / p.rev * 1000) / 10} % margin` : ''}</span><b>${money(p.rev / 100, 'USD')}</b></button>`).join('')}</div>` : '<p class="muted">Nothing sold.</p>'}
    <h2 class="subh">Used on projects, at cost</h2>
    ${Object.keys(byProject).length ? `<div class="card list">${Object.entries(byProject).map(([p, v]) => `<div class="mrow"><span>${esc(projName(p))}</span><span></span><b>${money(v / 100, 'USD')}</b></div>`).join('')}</div>` : '<p class="muted">Nothing used.</p>'}
    <h2 class="subh">Damaged, returned, counted short, at cost</h2>
    ${per.some(p => p.lost) ? `<div class="card list">${per.filter(p => p.lost).map(p => `<div class="mrow"><span>${esc(p.m.name)}</span><span></span><b class="${p.lost > 0 ? 'out-c' : 'in-c'}">${p.lost > 0 ? '−' : '+'}${money(Math.abs(p.lost) / 100, 'USD')}</b></div>`).join('')}</div>` : '<p class="muted">Nothing lost.</p>'}
    <button class="btn ghost gap" data-act="stockPdf">${ico('doc')} Stock list with costs (PDF)</button>`;
}

/* ---------- papers: the stock list, a count sheet to print, an import's landed cost ---------- */
const stockDoc = (title, no, extra = {}) => ({ title, no, date: fmtDate(today()), stampDate: today().split('-').reverse().join('-'), ref: no, info: [['Company', S.company || ''], ['Date', fmtDate(today())]], summary: [], noStamp: true, ...extra });
async function shareDoc(spec, name) {
  toast('Making the PDF…');
  try { const blob = await renderStatement(spec); shown = { blob, name }; readySheet(spec.title, spec.no, blob, name); } catch (e) { await say(`The PDF could not be made: ${e.message}`); }
}
function stockPdf() {
  const b = book(), list = items(), admin = seesCost();
  const cols = admin ? [{ h: 'Item', w: 360, wrap: true }, { h: 'On hand', w: 150, right: true }, { h: 'Cost each', w: 170, right: true }, { h: 'Value', w: 190, right: true }, { h: 'Sells for', w: 190, right: true }]
    : [{ h: 'Item', w: 480, wrap: true }, { h: 'Shelf', w: 170 }, { h: 'On hand', w: 190, right: true }, { h: 'Sells for', w: 220, right: true }];
  const groups = [...new Set(list.map(m => m.cat || 'Other'))];
  const value = list.reduce((t, m) => t + Math.max(0, b[m.id] ? b[m.id].value : 0), 0);
  shareDoc(stockDoc('STOCK LIST', `STOCK ${today()}`, {
    sections: groups.map(g => ({ title: g, cols, rows: list.filter(m => (m.cat || 'Other') === g).map(m => { const s = b[m.id] || { qty: 0, avg: 0, value: 0 };
      return admin ? [`${m.name}${m.code ? ` (${m.code})` : ''}`, `${plain(s.qty)} ${m.unit}`, usd4(s.avg), slipMoney(s.value / 100, 'USD'), slipMoney(m.price || 0, 'USD')] : [`${m.name}${m.code ? ` (${m.code})` : ''}`, m.bin || '', `${plain(s.qty)} ${m.unit}`, slipMoney(m.price || 0, 'USD')]; }) })),
    summary: admin ? [['Stock at landed cost', slipMoney(value / 100, 'USD'), true]] : [] }), `Stock list ${today()}.pdf`);
}
function countPdf() {
  const b = book(), wait = awaitingDelivery(S.invoices, S.deliveries), list = items();
  shareDoc(stockDoc('STOCK COUNT SHEET', `COUNT ${today()}`, {
    info: [['Company', S.company || ''], ['Date', fmtDate(today())], ['Counted by', ''], ['Checked by', '']],
    sections: [...new Set(list.map(m => m.cat || 'Other'))].map(g => ({ title: g, cols: [{ h: 'Item', w: 420, wrap: true }, { h: 'Shelf', w: 160 }, { h: 'Should be', w: 160, right: true }, { h: 'Counted', w: 160, right: true }, { h: 'Diff.', w: 160, right: true }],
      rows: list.filter(m => (m.cat || 'Other') === g).map(m => [`${m.name}${m.code ? ` (${m.code})` : ''}`, m.bin || '', can('edit') ? `${plain(Math.round(((b[m.id] ? b[m.id].qty : 0) + (wait[m.id] || 0)) * 1e6) / 1e6)} ${m.unit}` : m.unit, '', '']) })),
    approvals: true, signLabels: ['Counted by', 'Checked by', 'Approved by'] }), `Stock count sheet ${today()}.pdf`);
}
function landedPdf(id) {
  const y = receiptOf(id);
  if (!y || !seesCost()) return;
  const r = landedCost(y), sup = y.sup && live(S.suppliers).find(u => u.id === y.sup);
  if (r.err) return toast(`Cannot work it out: ${r.err}`);
  shareDoc({ title: 'LANDED COST', no: y.ref || y.id, date: fmtDate(y.date), stampDate: y.date.split('-').reverse().join('-'), ref: y.id, noStamp: true,
    info: [['Supplier', (sup && sup.name) || y.from || '—'], ['Arrived on', fmtDate(y.date)], ['Their invoice / container', y.ref || '—'], ['Invoiced in', y.gcur === 'USD' ? 'US dollars' : `${y.gcur} at ${plain(y.grate)} for 1 USD`]],
    sections: [{ title: 'Goods', cols: [{ h: 'Item', w: 300, wrap: true }, { h: 'Qty', w: 110, right: true }, { h: 'Goods', w: 160, right: true }, { h: 'Costs', w: 160, right: true }, { h: 'Landed', w: 160, right: true }, { h: 'Each', w: 170, right: true }],
      rows: y.lines.map((l, i) => [(itemOf(l.m) || {}).name || l.m, plain(l.qty), slipMoney(r.lines[i].goods / 100, 'USD'), slipMoney(r.lines[i].extra / 100, 'USD'), slipMoney(r.lines[i].total / 100, 'USD'), usd4(r.lines[i].unit)]) },
    { title: 'Costs', sub: 'Each in the money it was paid in, at that day\'s rate, spread over the goods as shown', cols: [{ h: 'Cost', w: 330, wrap: true }, { h: 'Paid', w: 230, right: true }, { h: 'Rate', w: 120, right: true }, { h: 'US dollars', w: 190, right: true }, { h: 'Spread', w: 190 }],
      rows: y.costs.map(c => [`${COST_NAME[c.t] || c.t}${c.what ? ` — ${c.what}` : ''}`, cost(c.amt, c.cur), c.cur === 'USD' ? '' : plain(c.rate), slipMoney(Math.round(toUsd(c.amt, c.cur, c.rate) * 100) / 100, 'USD'), SPLIT_NAME[c.split]]) }],
    summary: [['Goods', slipMoney(r.goods / 100, 'USD')], ['Costs', slipMoney(r.extra / 100, 'USD')], ['Landed', slipMoney(r.total / 100, 'USD'), true], ...(r.kg ? [['A kg', usd4(Math.round(r.total / r.kg * 1e4) / 1e6)]] : [])],
    approvals: true, preparedBy: y.by || '' }, `Landed cost ${fileSafe(y.ref || y.date)}.pdf`);
}
