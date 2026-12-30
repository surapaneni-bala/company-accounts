/* The same shapes as a PDF for a printing press: every colour in CMYK inks (Coated FOGRA39), 3 mm bleed, crop marks, lettering as outlines.
   One page per side; no transparency and no fonts, so nothing can change on the way to the plate. */
const LUT = Uint8Array.from(atob(COLOUR.lut), c => c.charCodeAt(0));
// a photo's RGB -> CMYK, between the points of the measured table
function toInks(px, n) {
  const g = COLOUR.n, out = new Uint8Array(n * 4), at = (r, gg, b) => (r * g * g + gg * g + b) * 4, k = (g - 1) / 255;
  for (let i = 0; i < n; i++) { const R = px[i * 4] * k, G = px[i * 4 + 1] * k, B = px[i * 4 + 2] * k, r = Math.min(g - 2, R | 0), q = Math.min(g - 2, G | 0), b = Math.min(g - 2, B | 0), x = R - r, y = G - q, z = B - b;
    for (let c = 0; c < 4; c++) { let v = 0; for (let m = 0; m < 8; m++) v += LUT[at(r + (m >> 2), q + (m >> 1 & 1), b + (m & 1)) + c] * (m >> 2 ? x : 1 - x) * (m >> 1 & 1 ? y : 1 - y) * (m & 1 ? z : 1 - z); out[i * 4 + c] = Math.round(v); } }
  return out;
}
const squeeze = async u => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('The photo could not be read.')); i.src = src; });
// "M x y L x y C .. Q .. Z" -> PDF drawing words
function pdfPath(d) {
  let x = 0, y = 0, out = ''; const f = (...a) => a.map(v => +v.toFixed(3)).join(' ');
  for (const [, c, rest] of d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) { const n = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (c === 'Z') out += 'h '; else if (c === 'M' || c === 'L') { for (let i = 0; i < n.length; i += 2) { [x, y] = [n[i], n[i + 1]]; out += `${f(x, y)} ${c === 'M' && !i ? 'm' : 'l'} `; } }
    else if (c === 'C') for (let i = 0; i < n.length; i += 6) { out += `${f(...n.slice(i, i + 6))} c `; [x, y] = [n[i + 4], n[i + 5]]; }
    else for (let i = 0; i < n.length; i += 4) { const [a, b, e, g] = n.slice(i, i + 4); out += `${f(x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, e + (a - e) * 2 / 3, g + (b - g) * 2 / 3, e, g)} c `; [x, y] = [e, g]; } }
  return out;
}
const inks = (card, c) => inkOf(c)[0].map(v => v / 100).join(' ');
async function pressPdf(cards, title, { dpi = 400 } = {}) {
  const enc = new TextEncoder(), parts = [], at = [0]; let size = 0; const add = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); size += u.length; };
  const obj = []; const make = (head, body) => obj.push([head, body]); // object numbers start at 1
  add(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 226, 227, 207, 211, 10]));
  make('', ''); make('', ''); const pages = [], edge = BLEED + 6, mm = 1 / PT;
  for (const card of cards) {
    const W = card.w + 2 * edge, H = card.h + 2 * edge; let body = `q ${mm.toFixed(6)} 0 0 ${(-mm).toFixed(6)} ${(edge * mm).toFixed(4)} ${((card.h + edge) * mm).toFixed(4)} cm\nq ${pdfPath(rect(-BLEED, -BLEED, card.w + 2 * BLEED, card.h + 2 * BLEED))}W n 1 J 1 j\n`; const pics = [];
    for (const o of card.items) {
      if (!o.img) { body += o.line ? `${inks(card, o.ink)} K ${o.line} w ${pdfPath(o.d)}S\n` : `${inks(card, o.ink)} k ${pdfPath(o.d)}f\n`; continue; }
      const im = await loadImg(o.img.src), box = { x: Math.max(o.x, -BLEED), y: Math.max(o.y, -BLEED) }; box.w = Math.min(o.x + o.w, card.w + BLEED) - box.x; box.h = Math.min(o.y + o.h, card.h + BLEED) - box.y;
      const s = im.naturalWidth / o.w, d = Math.min(s, dpi / 25.4), w = Math.max(1, Math.round(box.w * d)), h = Math.max(1, Math.round(box.h * d)), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(im, (box.x - o.x) * s, (box.y - o.y) * s, box.w * s, box.h * s, 0, 0, w, h);
      const z = await squeeze(toInks(g.getImageData(0, 0, w, h).data, w * h)); make(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceCMYK /BitsPerComponent 8 /Filter /FlateDecode`, z); pics.push(obj.length);
      body += `q ${pdfPath(o.clip)}W n ${N(box.w)} 0 0 ${N(-box.h)} ${N(box.x)} ${N(box.y + box.h)} cm /P${obj.length} Do Q\n`;
    }
    const t = [[0, 0], [card.w, 0], [0, card.h], [card.w, card.h]].map(([x, y]) => { const a = x ? 1 : -1, b = y ? 1 : -1; return `M${x + a * (BLEED + 1)} ${y}L${x + a * edge} ${y}M${x} ${y + b * (BLEED + 1)}L${x} ${y + b * edge}`; }).join('');
    body += `Q 1 1 1 1 K .088 w ${pdfPath(t)}S Q`; make('/Filter /FlateDecode', await squeeze(enc.encode(body))); const stream = obj.length, b = (...a) => a.map(v => (v * mm).toFixed(4)).join(' ');
    make(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${b(W, H)}] /BleedBox [${b(edge - BLEED, edge - BLEED, W - edge + BLEED, H - edge + BLEED)}] /TrimBox [${b(edge, edge, W - edge, H - edge)}] /Resources << /XObject << ${pics.map(n => `/P${n} ${n} 0 R`).join(' ')} >> >> /Contents ${stream} 0 R`, null); pages.push(obj.length);
  }
  const str = s => '<FEFF' + [...String(s)].flatMap(c => c.length > 1 ? [c.charCodeAt(0), c.charCodeAt(1)] : [c.charCodeAt(0)]).map(v => v.toString(16).padStart(4, '0')).join('') + '>';
  obj[0] = ['/Type /Catalog /Pages 2 0 R /OutputIntents [<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (FOGRA39) /RegistryName (http://www.color.org) /Info (Coated FOGRA39) >>]', null]; obj[1] = [`/Type /Pages /Count ${pages.length} /Kids [${pages.map(n => n + ' 0 R').join(' ')}]`, null];
  make(`/Title ${str(title)} /Creator (Brookfield cards) /Trapped /False`, null);
  obj.forEach(([head, body], i) => { at[i + 1] = size; if (body == null) add(`${i + 1} 0 obj\n<< ${head} >>\nendobj\n`); else { add(`${i + 1} 0 obj\n<< ${head} /Length ${body.length} >>\nstream\n`); add(body); add('\nendstream\nendobj\n'); } });
  const start = size, id = [...crypto.getRandomValues(new Uint8Array(16))].map(v => v.toString(16).padStart(2, '0')).join('');
  add(`xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info ${obj.length} 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
// front and back in one small picture for WhatsApp or email
async function sharePicture(cards, { wide: px = 1500 } = {}) {
  const tall = cards[0].h > cards[0].w, pad = 5, W = tall ? cards.length * (cards[0].w + pad) + pad : cards[0].w + 2 * pad, H = tall ? cards[0].h + 2 * pad : cards.length * (cards[0].h + pad) + pad, k = px / Math.max(W, H), c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const g = c.getContext('2d'); g.fillStyle = '#E9EAF0'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
  for (let i = 0; i < cards.length; i++) { const w = cards[i].w * k, h = cards[i].h * k, x = (tall ? pad + i * (cards[0].w + pad) : pad) * k, y = (tall ? pad : pad + i * (cards[0].h + pad)) * k, im = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(cards[i]).replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${w}" height="${h}"`)));
    g.save(); g.shadowColor = 'rgba(28,31,80,.28)'; g.shadowBlur = 2.4 * k; g.shadowOffsetY = .9 * k; g.beginPath(); g.roundRect(x, y, w, h, (cards[0].w === ID.w ? 3.18 : .6) * k); g.fillStyle = '#fff'; g.fill(); g.restore(); g.save(); g.beginPath(); g.roundRect(x, y, w, h, (cards[0].w === ID.w ? 3.18 : .6) * k); g.clip(); g.drawImage(im, x, y, w, h); g.restore(); }
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', .84));
}
window.CardKit = { draw: (kind, p, co) => Object.values(cards[kind](p, { name: 'Brookfield Enterprises Limited', ...co })), svg, place, cannot, loadImg, pressPdf, sharePicture };
