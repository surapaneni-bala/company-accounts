/* Cards: everything is drawn in millimetres as plain shapes, once, and shown on screen or written as a CMYK PDF from the same shapes.
   FONTS, LOGO, COLOUR come from data.js. tools/build.js joins the four files into docs/cards.js, which the app fetches when a card is made. */
const PT = 25.4 / 72, BLEED = 3;
const inkOf = name => COLOUR.ink[name];
const N = v => +v.toFixed(3);
// a path's numbers moved and scaled: x' = x*sx + dx, y' = y*sy + dy
const put = (d, sx, sy, dx, dy) => { let x = true; return d.replace(/-?\d*\.?\d+(?:e-?\d+)?/g, n => { const v = x ? n * sx + dx : n * sy + dy; x = !x; return N(v) + ' '; }); };
const poly = p => 'M' + p.map(q => N(q[0]) + ' ' + N(q[1])).join('L') + 'Z';
const rect = (x, y, w, h, r = 0) => { if (!r) return poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); const k = r * .4477, X = x + w, Y = y + h, f = (...a) => a.map(N).join(' ');
  return `M${f(x + r, y)}L${f(X - r, y)}C${f(X - k, y, X, y + k, X, y + r)}L${f(X, Y - r)}C${f(X, Y - k, X - k, Y, X - r, Y)}L${f(x + r, Y)}C${f(x + k, Y, x, Y - k, x, Y - r)}L${f(x, y + r)}C${f(x, y + k, x + k, y, x + r, y)}Z`; };

/* ---- lettering ---- */
const known = (F, s) => [...String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()].map(c => F.g[c] ? c : F.g[c.normalize('NFD')[0]] ? c.normalize('NFD')[0] : '').join('');
const wide = (f, s, pt, track = 0) => { const F = FONTS[f], t = [...known(F, s)]; return t.reduce((a, c, i) => a + F.g[c][0] + (i ? (F.k[t[i - 1] + c] || 0) + track : 0), 0) / 1000 * pt * PT; };
const capOf = (f, pt) => FONTS[f].cap / 1000 * pt * PT;
// one line with its baseline at y; track in thousandths of the size
function line(f, s, x, y, pt, ink, { track = 0, to = 'left' } = {}) {
  const F = FONTS[f], t = [...known(F, s)], k = pt * PT / 1000, w = wide(f, s, pt, track); let at = to === 'right' ? x - w : to === 'mid' ? x - w / 2 : x, d = '';
  t.forEach((c, i) => { if (i) at += ((F.k[t[i - 1] + c] || 0) + track) * k; d += put(F.g[c][1], k, k, at, y); at += F.g[c][0] * k; });
  return { d, ink, w, words: known(F, s) };
}
// the largest size from max down to min (half points) at which it fits
const fit = (f, s, w, max, min, track = 0) => { for (let p = max; p > min; p -= .25) if (wide(f, s, p, track) <= w) return p; return min; };
// A name on one line when it stays large enough (one = how much it may shrink for that), else on two. room(row, rows, size) = the
// width free there. Too long even then: middle names become initials.
function nameLines(f, name, room, max, min, { track = 0, one = .82 } = {}) {
  const words = known(FONTS[f], name).split(' ').filter(Boolean), ok = (rows, p) => rows.every((r, i) => wide(f, r, p, track) <= room(i, rows.length, p));
  if (one || words.length < 2) for (let p = max; p >= (words.length < 2 ? 4 : max * one); p -= .25) if (ok([words.join(' ')], p)) return { rows: [words.join(' ')], pt: p };
  for (let cut = 0; cut <= Math.max(0, words.length - 2); cut++) {
    const w = words.map((x, i) => i > 0 && i <= cut ? x[0] + '.' : x), ways = w.slice(1).map((_, i) => [w.slice(0, i + 1).join(' '), w.slice(i + 1).join(' ')]);
    for (let p = max; p >= min; p -= .25) { const good = ways.filter(r => ok(r, p)); if (good.length) return { pt: p, rows: good.sort((a, b) => Math.abs(wide(f, a[0], p) - wide(f, a[1], p)) - Math.abs(wide(f, b[0], p) - wide(f, b[1], p)))[0] }; }
  }
  const last = [words[0], words[words.length - 1]]; for (let p = min; p > 4; p -= .25) if (ok(last, p)) return { rows: last, pt: p };
  return { rows: last, pt: 4 };
}

/* ---- the brand ---- */
// the logo from its left edge x and top y, w wide; ink for the navy parts and for the orange ones
function logo(x, y, w, a = 'navy', b = 'orange') { const k = w / 1000, m = d => put(d, k, k, x, y); return [{ d: m(LOGO.mark.navy + LOGO.word.join('')), ink: a, logo: true }, { d: m(LOGO.mark.orange.join('')), ink: b }]; }
const logoH = w => w * LOGO.h / 1000;
// the logo's window: four panes
const panes = (x, y, w, h, gap) => { const a = (w - gap) / 2, b = (h - gap) / 2; return [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => rect(x + i * (a + gap), y + j * (b + gap), a, b)).join(''); };
// one repeatable stream of numbers per person, so a card always comes out the same
function dice(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return () => { h = Math.imul(h ^ h >>> 15, h | 1); h ^= h + Math.imul(h ^ h >>> 7, h | 61); return ((h ^ h >>> 14) >>> 0) / 4294967296; }; }
const phones = p => String(p.phone || '').split(/[,;\/\n]+/).map(t => t.trim()).filter(Boolean).slice(0, 2);

/* ---- on screen ---- */
let uid = 0;
function svg(card, { bleed = false } = {}) {
  const b = bleed ? BLEED : 0, id = 'k' + ++uid;
  const one = (o, i) => o.img ? `<clipPath id="${id}c${i}"><path d="${o.clip}"/></clipPath><g clip-path="url(#${id}c${i})"><image href="${o.img.src}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" preserveAspectRatio="none"/></g>`
    : o.line ? `<path d="${o.d}" fill="none" stroke="${inkOf(o.ink)[1]}" stroke-width="${o.line}" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="${o.d}" fill="${inkOf(o.ink)[1]}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${card.w + 2 * b} ${card.h + 2 * b}" width="${card.w + 2 * b}mm" height="${card.h + 2 * b}mm" role="img" aria-label="${card.say || 'Card'}">${card.items.map(one).join('')}</svg>`;
}
// a photo cut to fill a box: photo.x / photo.y = where the middle of the face is in the picture (0-1), at = how high it should sit in the box
// (it always fills the box, so the place wanted is moved in as far as that needs)
function place(im, [x, y, w, h], at) {
  const k = Math.max(w / im.w, h / im.h) * (im.zoom || 1), W = im.w * k, H = im.h * k, cx = im.x ?? .5, cy = im.y ?? .5;
  return { x: Math.min(x, Math.max(x + w - W, x + w / 2 - W * cx)), y: Math.min(y, Math.max(y + h - H, y + h * at - H * cy)), w: W, h: H };
}
function photo(p, x, y, w, h, clip, { at = .5 } = {}) {
  const im = p.photo; if (!im) return [];
  const box = [x, y, w, h], o = place(im, box, at);
  return [{ img: im, x: N(o.x), y: N(o.y), w: N(o.w), h: N(o.h), clip, box, at }];
}
