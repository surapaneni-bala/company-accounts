/* ---------- the look (owner, 23 Dec 2026: "very high end, professional, smooth") ---------- */
// One set of line icons instead of emoji, which look different on every phone. The screens go on writing the emoji they always
// did; what is about to be shown is read once and each known emoji becomes its icon (text boxes, lists to choose from, messages
// people typed and the PDFs keep theirs).
const ICON = {
  moon: '<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/>',
  back: '<path d="M14.8 5 7.8 12l7 7"/>',
  text: '<path d="M3 18.5 8 6l5 12.5M4.7 14.5h6.6M14.5 18.5l3-7.5 3 7.5M15.6 16h3.8"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.6"/><circle cx="12" cy="12" r="2.6"/><path d="M6 10v4M18 10v4"/>',
  bank: '<path d="M3.5 9.5 12 4l8.5 5.5zM5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 20h17"/>',
  bag: '<path d="M9 4h6l-1.6 3.4a7 7 0 0 1 5.1 6.8c0 3.6-2.6 5.8-6.5 5.8s-6.5-2.2-6.5-5.8a7 7 0 0 1 5.1-6.8z"/><path d="M14 11.6c-.5-.6-1.2-.9-2-.9-1.1 0-1.9.6-1.9 1.5 0 2 3.9 1 3.9 3 0 .9-.8 1.5-2 1.5-.8 0-1.6-.3-2.1-.9"/>',
  swap: '<path d="M4 8.5h14.5L15 5M20 15.5H5.5L9 19"/>',
  bell: '<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 15 6 10z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
  belloff: '<path d="M8.2 5.3A6 6 0 0 1 18 10c0 2.2.4 3.7.9 4.7M16 16.5H4S6 15 6 10c0-.6.1-1.2.3-1.8M10 20a2.2 2.2 0 0 0 4 0M4 4l16 16"/>',
  pen: '<path d="M4 20l1-4.2L16.2 4.6a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19zM14.5 6.5l3 3"/>',
  sign: '<path d="M3 17c2.5 0 3.5-9 6-9 2 0 .5 7 2.5 7 1.5 0 1.7-3 3.2-3 1.3 0 .8 2.5 2.3 2.5H21M3 21h18"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5"/>',
  doc: '<path d="M6 3.5h7.5L18 8v12.5H6zM13.5 3.5V8H18M9 12.5h6M9 16h6"/>',
  docs: '<path d="M8 3.5h7L19 7.5V17H8zM15 3.5v4h4M5 7v13.5h10.5"/>',
  receipt: '<path d="M6 3.5h12v17l-2.4-1.7-2.4 1.7L12 19.5l-1.2 1-2.4-1.7L6 20.5zM9 8h6M9 11.5h6M9 15h3"/>',
  list: '<path d="M8 4.5H6v16h12v-16h-2M9 3.5h6v3H9zM9 11h6M9 15h6"/>',
  scroll: '<path d="M4 12h3.5l2.5-7 4 14 2.5-7H20"/>',
  camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.3"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2.2"/><circle cx="9" cy="10" r="1.5"/><path d="M4 17l5-4 3.5 3 3-2.5L20 17"/>',
  clip: '<path d="M19 11.5 12 18.5a4.3 4.3 0 0 1-6.1-6.1l7.4-7.4a2.9 2.9 0 0 1 4.1 4.1l-7.3 7.3a1.4 1.4 0 0 1-2-2l6.6-6.6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.5 15.5 20 20"/>',
  warn: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.2"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.8-1.1 1.7M12 16.3v.2"/>',
  bulb: '<path d="M9 17.5a6.5 6.5 0 1 1 6 0v1H9zM10 21h4"/>',
  truck: '<path d="M2.5 6.5h11.5v10H2.5zM14 10h4l3 3.2v3.3h-7"/><circle cx="7" cy="17.5" r="1.9"/><circle cx="17" cy="17.5" r="1.9"/>',
  ship: '<path d="M4 13h16l-2 6H6zM7 13V8h10v5M10.5 8V4.5h3V8"/>',
  box: '<path d="M12 3.5 20 7.5v9l-8 4-8-4v-9zM4 7.5l8 4 8-4M12 11.5v9"/>',
  minus: '<path d="M5.5 12h13"/>', plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  loop: '<path d="M4.5 11a7.5 7.5 0 0 1 13-4.5L20 9M20 4.5V9h-4.5M19.5 13a7.5 7.5 0 0 1-13 4.5L4 15M4 19.5V15h4.5"/>',
  move: '<path d="M12 3.5v17M3.5 12h17M9.5 6 12 3.5 14.5 6M9.5 18l2.5 2.5 2.5-2.5M6 9.5 3.5 12 6 14.5M18 9.5l2.5 2.5-2.5 2.5"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2"/>',
  chat: '<path d="M4 5.5h16v11h-9L6.5 20v-3.5H4z"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.2"/><path d="m4 7.5 8 6 8-6"/>',
  cart: '<path d="M3 4.5h2.2l2.3 10.5h9.8L19.5 8H6.3"/><circle cx="9" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>',
  shop: '<path d="M4.5 10v10h15V10M3.5 9.5 5.5 4h13l2 5.5a2.7 2.7 0 0 1-5.6.5 2.9 2.9 0 0 1-5.8 0 2.7 2.7 0 0 1-5.6-.5zM10 20v-5h4v5"/>',
  people: '<circle cx="9" cy="8.3" r="3.3"/><path d="M2.8 19.5a6.2 6.2 0 0 1 12.4 0M15.8 5.3a3.3 3.3 0 0 1 0 6M17.8 14a5.7 5.7 0 0 1 3.4 5.5"/>',
  person: '<circle cx="12" cy="8.3" r="3.7"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/>',
  worker: '<path d="M6 11.5a6 6 0 0 1 12 0M4.5 11.5h15M12 5.5V8M8 11.5a4 4 0 0 0 8 0M4.8 20.5a7.2 7.2 0 0 1 14.4 0"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.4"/><path d="M11 18h2"/>',
  call: '<path d="M6 3.5h3l1.5 4.5-2 1.5a12 12 0 0 0 6 6l1.5-2 4.5 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4 5.7 2 2 0 0 1 6 3.5z"/>',
  tablet: '<rect x="4.5" y="3" width="15" height="18" rx="2.4"/><path d="M10.5 18h3"/>',
  computer: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M9 20h6M12 16v4"/>',
  out: '<path d="M7 17 16.5 7.5M8.5 7h8.5v8.5"/>', in: '<path d="M17 7 7.5 16.5M15.5 17H7V8.5"/>',
  send: '<path d="M12 19V6M6.5 11 12 5.5l5.5 5.5"/>', get: '<path d="M12 5v13M6.5 13l5.5 5.5 5.5-5.5"/>',
  id: '<rect x="3" y="5.5" width="18" height="13" rx="2.3"/><circle cx="8.5" cy="11" r="1.9"/><path d="M5.7 15.8a3 3 0 0 1 5.6 0M14 10h4M14 13.5h4"/>',
  plane: '<path d="m3.5 13 17-8-5 15-3.5-6zM12 14l3-3"/>',
  save: '<path d="M4.5 4.5h12l3 3v12h-15zM8 4.5v5h7v-5M8 19.5V14h8v5.5"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  unlock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.7-1.3"/>',
  key: '<circle cx="8" cy="15.5" r="4"/><path d="M11 12.5 19.5 4M16 7.5l2.5 2.5"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/>',
  tag: '<path d="M4 11.5V4h7.5l8.5 8.5-7.5 7.5z"/><circle cx="8.2" cy="8.2" r="1.2"/>',
  tool: '<path d="M14.5 7.5a4 4 0 0 1 5-3.8l-2.5 2.6.7 2 2 .7 2.3-2.5a4 4 0 0 1-5.3 4.7L8 19.5a2.1 2.1 0 0 1-3-3l8.2-8.2"/>',
  factory: '<path d="M3.5 20V10l5 3.5V10l5 3.5V6h3l1 14zM3.5 20h17"/>', door: '<path d="M6 20.5V4h9v16.5M3.5 20.5h17M12 12v1M15 6h3v14.5"/>',
  house: '<path d="m3.5 11.5 8.5-7 8.5 7M6 10v10h12V10M10 20v-5.5h4V20"/>', tower: '<path d="M5 20.5V4h9v16.5M14 9h5v11.5M3 20.5h18M8 8h3M8 12h3M8 16h3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>', chart: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>', down: '<path d="m4 7 6 6 3-3 7 7M20 12v5h-5"/>', up: '<path d="m4 17 6-6 3 3 7-7M20 12V7h-5"/>',
  cal: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>', print: '<path d="M7 9V4h10v5M7 16H4V9h16v7h-3M7 13.5h10V20H7z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.7M12 17.8v2.7M3.5 12h2.7M17.8 12h2.7M6 6l1.9 1.9M16.1 16.1 18 18M18 6l-1.9 1.9M7.9 16.1 6 18"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>', eyeoff: '<path d="M9.5 5.9A9.5 9.5 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.3 7.5A15.5 15.5 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9M4 4l16 16"/>',
  new: '<path d="M12 3.5 14 9.5l6.5 2-6.5 2.2L12 20l-2-6.3-6.5-2.2L10 9.5z"/>', tick: '<circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.3 2.5 2.5 5-5.3" pathLength="1"/>', no: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>', stop: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/>',
  brick: '<path d="M3.5 6h17v12h-17zM3.5 10h17M3.5 14h17M9 6v4M15 6v4M6.5 10v4M12 10v4M17.5 10v4M9 14v4M15 14v4"/>', tap: '<path d="M9 5h6M12 5v4M5 9h10a4 4 0 0 1 4 4v2h-4v-2H5zM17 18v1.5"/>', sofa: '<path d="M5.5 11V7h13v4M3.5 11.5h3v3h11v-3h3V18h-17zM6 18v2M18 18v2"/>', bolt: '<path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12z"/>', dish: '<path d="M4 6a12 12 0 0 0 13.5 13.5zM10.5 13 15 8.5M15 4.5A5 5 0 0 1 19.5 9M8 20h6"/>',
  face: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5M9 9v1.4M15 9v1.4M12.3 9v3.4h-.9M9.2 15a4.2 4.2 0 0 0 5.6 0"/>', del: '<path d="M9 5.5h11v13H9L3.5 12zM12 9.7l4.6 4.6M16.6 9.7 12 14.3"/>',
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM20 14v.5M14 20v-.5"/>', more: '<path d="M5.5 12h.1M12 12h.1M18.5 12h.1"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
};
const EMO = { '💵': 'cash', '🏦': 'bank', '💰': 'bag', '💲': 'bag', '💱': 'swap', '⇄': 'swap', '🔔': 'bell', '🔕': 'belloff', '✏': 'pen', '✎': 'pen', '📝': 'pen', '✍': 'sign', '🗑': 'trash', '📄': 'doc', '📑': 'docs', '🧾': 'receipt', '📋': 'list', '📜': 'scroll',
  '📷': 'camera', '🖼': 'image', '📎': 'clip', '🔗': 'link', '🔍': 'search', '🔎': 'search', '⚠': 'warn', '❓': 'help', '💡': 'bulb', '🚚': 'truck', '🚜': 'truck', '🚢': 'ship', '📦': 'box', '➖': 'minus', '＋': 'plus', '🔁': 'loop', '🔄': 'loop', '↩': 'undo', '💬': 'chat', '✉': 'mail', '🛒': 'cart',
  '🏪': 'shop', '👥': 'people', '👤': 'person', '🙋': 'person', '🙂': 'person', '👷': 'worker', '📲': 'phone', '📱': 'phone', '📞': 'call', '💻': 'computer', '📺': 'computer', '📤': 'send', '📥': 'get', '🪪': 'id', '✈': 'plane', '💾': 'save', '🔒': 'lock', '🔓': 'unlock', '🔑': 'key', '📍': 'pin', '🏷': 'tag', '🔧': 'tool', '🛠': 'tool',
  '🏭': 'factory', '🚪': 'door', '🏠': 'house', '🏢': 'tower', '🏗': 'tower', '⏳': 'clock', '📊': 'chart', '📈': 'up', '📉': 'down', '📅': 'cal', '🖨': 'print', '⚙': 'gear', '👁': 'eye', '🙈': 'eyeoff', '🆕': 'new', '🎉': 'new', '✅': 'tick', '❌': 'no', '🚫': 'stop', '⛔': 'stop', '📴': 'belloff', '🧱': 'brick', '🟫': 'brick', '🚿': 'tap', '🍳': 'sofa', '🛋': 'sofa', '⚡': 'bolt', '📡': 'dish', '☁': 'send', '☰': 'list' };
const ico = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ''}</svg>`;
const EMO_RE = new RegExp(`(${Object.keys(EMO).join('|')})\\uFE0F?`, 'u');
function iconizeText(t) {
  const el = t.parentElement;
  if (!el || !EMO_RE.test(t.data) || el.closest('textarea, option, title, script, style, svg, [data-raw]')) return;
  const box = document.createElement('span');
  box.innerHTML = t.data.split(EMO_RE).map(p => (EMO[p] ? ico(EMO[p], p === '🔒' ? 'dim' : '') : esc(p))).join('');
  t.replaceWith(...box.childNodes);
}
function iconize(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
  while (w.nextNode()) if (EMO_RE.test(w.currentNode.data)) found.push(w.currentNode);
  found.forEach(iconizeText);
}
iconize(document.body);
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => (n.nodeType === 1 ? iconize(n) : n.nodeType === 3 && iconizeText(n))))).observe(document.body, { childList: true, subtree: true });

/* the app's own questions, instead of the browser's "app.b-e-p-l.com says…": one at a time, drawn over anything open */
let asking = Promise.resolve();
// text: its first paragraph is the title. → true / false, or null when closed without an answer; with a box to type in (value): the text, or null when cancelled
// choices: [answer, words, a small line, class] each, full width under each other, the likely one first → its answer. For questions about
// money: none is chosen by Enter, and for a moment none can be pressed, so a second Enter or tap on Save never answers unread.
const HOLD_MS = 700;
function askBox({ text, ok = 'Continue', cancel = 'Cancel', danger = false, value, html = '', choices }) {
  const one = () => new Promise(done => {
    const d = document.createElement('dialog'), [title, ...rest] = String(text).split(/\n\n+/), long = title.length > 90, typed = value !== undefined;
    d.className = 'askbox';
    d.innerHTML = `<form method="dialog"><h2 class="${long ? 'long' : ''}" tabindex="-1">${esc(title)}</h2>${rest.map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}${html}
      ${typed ? `<input name="v" value="${esc(value)}" autocomplete="off" maxlength="300">` : ''}
      ${choices ? `<div class="askbox-c" inert>${choices.map(([, t, sub, cls = 'ghost'], i) => `<button type="button" class="btn ${cls}" data-c="${i}">${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`).join('')}</div></form>` : `<div class="askbox-b">${cancel ? `<button type="button" class="btn ghost" data-no>${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'out' : 'primary'}" value="ok">${esc(ok)}</button></div></form>`}`;
    document.body.append(d);
    let picked = null;
    $$('[data-c]', d).forEach(b => b.addEventListener('click', () => { picked = choices[b.dataset.c][0]; d.close('c'); }));
    if (choices) setTimeout(() => { $('.askbox-c', d).inert = false; }, HOLD_MS);
    $('[data-no]', d)?.addEventListener('click', () => d.close('no'));
    d.addEventListener('close', () => { const yes = d.returnValue === 'ok', v = typed && $('[name=v]', d).value; d.remove(); done(choices ? picked : typed ? (yes ? v : null) : yes || (d.returnValue === 'no' ? false : null)); });
    if (danger && /^Delete/.test(ok)) holdButton($('[value=ok]', d));
    d.showModal(); lockOnTop();
    (typed ? $('[name=v]', d) : choices ? $('h2', d) : $('.askbox-b .btn:last-child', d)).focus();
    if (typed) $('[name=v]', d).select();
  });
  const turn = asking.then(one);
  asking = turn.catch(() => {});
  return turn;
}
const sure = (text, ok, danger) => askBox({ text, ok, danger });
const say = text => askBox({ text, ok: 'OK', cancel: '' });
const askText = (text, value = '', ok = 'Save') => askBox({ text, value, ok });

/* a sheet pulled down by its top closes, like any sheet on a phone; what was typed is never lost without asking */
let sheetTyped = false; // a search box (name=q) is not something to save
document.addEventListener('input', e => { if (e.isTrusted && e.target.name !== 'q' && e.target.closest('#sheet form[data-form]')) sheetTyped = true; });
const mayLeave = async () => !sheetTyped || !$('#sheet form[data-form]') || !!await askBox({ text: 'Leave without saving?\n\nWhat you typed here is not saved yet.', ok: 'Leave', cancel: 'Keep writing', danger: true });
async function leaveSheet() {
  if (!await mayLeave()) return;
  sheetTyped = false; closeSheet();
}
{
  const d = $('#sheet'); let from = null;
  d.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && e.clientX > EDGE && innerWidth <= 640 && e.target.closest('.sh-head') && !e.target.closest('button, a, input')) from = { y: e.clientY, t: e.timeStamp }; });
  d.addEventListener('pointermove', e => { if (!from) return; const y = Math.max(0, e.clientY - from.y); d.classList.add('pull'); d.style.transform = `translateY(${y}px)`; });
  const up = e => { if (!from) return; const y = e.clientY - from.y, fast = y / Math.max(1, e.timeStamp - from.t) > .6; from = null; d.classList.remove('pull'); d.style.transform = ''; if (e.type === 'pointerup' && (y > 130 || (fast && y > 30))) leaveSheet(); };
  d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
  d.addEventListener('cancel', e => { if (e.target === d && (sheetTyped || sheetSteps() > 1)) { e.preventDefault(); goBack(); } }); // Esc, and Android's back: one step
}

/* ---------- something dealt with leaves its list (owner, 30 Dec 2026) ---------- */
// It slides out, the list is drawn again (then), and what stood under it moves up. Only transform and opacity, only what is on the
// screen; at once for those who asked their phone for less motion. `then` always runs. sel = the cards or rows of that list
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, LEAVE_MS = 180, MOVE_UP_MS = 240;
function leaves(el, sel, then) {
  if (!el || calm()) return then();
  const places = () => $$(sel).filter(x => x !== el).map(x => { const r = x.getBoundingClientRect(), last = $$('[data-id]', x).pop(); return { x, id: last && last.dataset.id, top: r.top, seen: r.height > 0 && r.top < innerHeight && r.bottom > 0 }; });
  el.inert = true; el.classList.add('leaves');
  setTimeout(() => {
    const d = el.closest('dialog'), at = d && d.scrollTop, was = new Map(places().map(p => [p.id, p.top]));
    then();
    if (d) d.scrollTop = at; // the list stays where it was
    places().filter(p => p.seen && was.has(p.id) && Math.abs(was.get(p.id) - p.top) > 1)
      .forEach(p => p.x.animate([{ transform: `translateY(${was.get(p.id) - p.top}px)` }, { transform: 'none' }], { duration: MOVE_UP_MS, easing: 'cubic-bezier(.32,.72,0,1)' }));
  }, LEAVE_MS);
}
