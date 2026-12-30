/* ---------- moving and zooming a photo with the hand (owner, 30 Dec 2026: "a very easy zoom and moving process") ---------- */
// The same everywhere a photo is placed: one finger or the mouse moves it; two fingers, the wheel, a trackpad pinch, − and ＋ or the
// slider zoom it; with the keyboard the arrows move it and + and - zoom. move(dx, dy) and zoom(times, x, y) are in screen pixels;
// wheel: false leaves an ordinary scroll to the page (a photo in the middle of a long form).
const ZOOM_STEP = 1.12, KEY_STEP = 8;
function panZoom(el, { move, zoom, wheel = true }) {
  if (el._hands) return; // another photo in the same box
  el._hands = true;
  const pts = new Map(), hold = () => { const [a, b] = [...pts.values()]; return b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1]) || 1] : [a[0], a[1], 1]; };
  el.onpointerdown = e => {
    if (e.button > 0) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* a finger that already left */ }
    pts.set(e.pointerId, [e.clientX, e.clientY]); el.classList.add('held');
  };
  el.onpointermove = e => {
    if (!pts.has(e.pointerId)) return;
    const was = hold(); pts.set(e.pointerId, [e.clientX, e.clientY]);
    const now = hold();
    move(now[0] - was[0], now[1] - was[1]);
    if (now[2] !== was[2]) zoom(now[2] / was[2], now[0], now[1]);
  };
  el.onpointerup = el.onpointercancel = e => { pts.delete(e.pointerId); el.classList.toggle('held', pts.size > 0); };
  el.onwheel = e => { // a trackpad pinch arrives as a wheel with ctrlKey (Chrome, Edge, Firefox)
    if (!wheel && !e.ctrlKey) return;
    e.preventDefault();
    const d = Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 16 : e.deltaY));
    zoom(Math.exp(-d * (e.ctrlKey ? .012 : .003)), e.clientX, e.clientY);
  };
  let g = 1; // … and as a gesture in Safari and the Mac app; fingers on a phone are counted above already
  el.addEventListener('gesturestart', e => { e.preventDefault(); g = 1; });
  el.addEventListener('gesturechange', e => { e.preventDefault(); if (!pts.size) { zoom(e.scale / g, e.clientX, e.clientY); g = e.scale; } });
  el.ondragstart = () => false;
  el.tabIndex = 0;
  el.onkeydown = e => {
    const to = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], z = { '+': 1, '=': 1, '-': -1 }[e.key];
    if (!to && !z || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (to) move(to[0] * KEY_STEP, to[1] * KEY_STEP); else zoom(ZOOM_STEP ** z);
  };
}
const zoomTools = (name, max, more = '') => `<div class="framer-tools" ${more}><button type="button" data-act="zoomStep" data-by="-1" aria-label="Smaller">${ico('minus')}</button><input type="range" name="${name}" min="1" max="${max}" step="0.01" value="1" aria-label="Zoom the photo"><button type="button" data-act="zoomStep" data-by="1" aria-label="Larger">${ico('plus')}</button></div>`;
function zoomStep(b) {
  const f = b.closest('form'), k = ZOOM_STEP ** +b.dataset.by;
  if (f.dataset.form === 'card') shiftCardPic(f, 0, 0, k); else if (f._frame) zoomFramer(f, f._frame.zoom * k);
}

/* the photo on an ID card, placed on the card itself, as large as the sheet allows and in the shape that is printed */
const CARD_ZOOM = 5, CARD_LOW = 57; // the most it can be enlarged; how many mm of the card's front are shown while placing it
let placing = null; // { was: where it was, box, at (from the drawing) }
function placeCardPic(f) {
  if (!cardPic) return;
  placing = { was: cardPic.at }; f.dataset.placing = '1';
  drawCards(f).then(() => { const s = $('.place-see', f); if (s) { s.focus({ preventScroll: true }); $('#sheet').scrollTop = 0; } });
}
function endPlacing(f, back) {
  if (placing && back && cardPic) cardPic.at = placing.was;
  placing = null; delete f.dataset.placing;
  drawCards(f);
}
function drawPlacing(f, K, see) {
  const front = cardPair(K, f)[0], o = front.items.find(x => x.img), [x, y, w, h] = o.box, cx = x + w / 2, cy = y + h * o.at;
  Object.assign(placing, { box: o.box, at: o.at, wide: front.w, K });
  const face = (ink, line) => `<ellipse cx="${cx}" cy="${cy}" rx="9.6" ry="12.6" fill="none" stroke="${ink}" stroke-width="${line}" stroke-dasharray="1.6 1.1" pointer-events="none"/>`;
  see.innerHTML = `<div class="place"><div class="place-see" role="group" aria-label="The photo on the card. Drag it, or use the arrow keys, to move it. Plus and minus zoom.">${K.svg({ ...front, say: 'ID card, front' }).replace('</svg>', `${face('rgba(24,28,66,.45)', .75)}${face('#fff', .4)}</svg>`)}</div>
    ${zoomTools('cardZoom', CARD_ZOOM)}
    <p class="muted place-hint">Drag the photo until the face fills the outline. Pinch or scroll to zoom. The outline is not printed.</p>
    <p class="note place-soft">Enlarged this much, the photo may print soft. Use a larger one if you have it.</p>
    <div class="place-btns"><button type="button" class="btn ghost" data-act="placeBack">${ico('undo')} Put it back</button><button type="button" class="btn primary" data-act="placeDone">Done</button></div></div>`;
  const s = $('.place-see > svg', see);
  s.setAttribute('viewBox', `0 0 ${front.w} ${CARD_LOW}`); s.removeAttribute('width'); s.removeAttribute('height');
  const mm = () => front.w / s.getBoundingClientRect().width;
  panZoom($('.place-see', see), {
    move: (dx, dy) => shiftCardPic(f, dx * mm(), dy * mm()),
    zoom: (k, px, py) => { const r = s.getBoundingClientRect(); shiftCardPic(f, 0, 0, k, px === undefined ? undefined : (px - r.left) * mm(), px === undefined ? undefined : (py - r.top) * mm()); },
  });
  shiftCardPic(f, 0, 0);
}
// moved by so many mm of the card, enlarged k times around a point of it (or the outline's middle). The drawing says where the photo
// may be (it always fills its place), and that is what is kept: a push against the edge leaves nothing to be pulled back later.
function shiftCardPic(f, dx, dy, k = 1, px, py) {
  if (!placing || !placing.box || !cardPic) return;
  const { box: [x, y, w, h], at, K } = placing, mx = x + w / 2, my = y + h * at, [z, cx, cy] = cardPic.at;
  const put = (zoom, a, b) => K.place({ ...cardPic, zoom, x: a, y: b }, placing.box, at), p = put(z, cx, cy), to = Math.min(CARD_ZOOM, Math.max(1, z * k)), r = to / z;
  px = px ?? mx; py = py ?? my;
  const q = put(to, (mx - (px - (px - p.x) * r + dx)) / (p.w * r), (my - (py - (py - p.y) * r + dy)) / (p.h * r));
  cardPic.at = [to, (mx - q.x) / q.w, (my - q.y) / q.h];
  if (dx || dy || k !== 1) sheetTyped = true; // closing now asks first
  const im = $('.place-see image', f);
  im.setAttribute('x', q.x); im.setAttribute('y', q.y); im.setAttribute('width', q.w); im.setAttribute('height', q.h);
  f.elements.cardZoom.value = to;
  $('.place-soft', f).hidden = !cardPicSoft();
}
const cardPicSoft = () => Math.min(cardPic.w / 60, cardPic.h / 50) / cardPic.at[0] * 25.4 < 200; // under 200 dots an inch
