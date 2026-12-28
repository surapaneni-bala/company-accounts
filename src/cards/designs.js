/* The visiting card (85 x 55 mm) and the ID card (54 x 85.6 mm, bank card size), each { front, back }.
   p = the person, co = the company; anything left empty closes up. Chosen by the owner on 28 Dec 2026: the visiting card's front and the
   ID card are fixed; no white anywhere on the logo: its own navy and orange, or one of the two. */
const SANS = 'InstrumentSans-Regular', BOLD = 'InstrumentSans-Bold', VC = { w: 85, h: 55 }, ID = { w: 54, h: 85.6 };
const paper = (c, ink) => ({ d: rect(-BLEED, -BLEED, c.w + 2 * BLEED, c.h + 2 * BLEED), ink });
const day = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? `${+m[3]} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m[2] - 1]} ${m[1]}` : s || ''; };
const stack = (f, rows, x, y, step, pt, ink, o) => rows.filter(Boolean).map((r, i) => line(f, r, x, y + i * step, pt, ink, o));
const wrap = (f, s, w, pt) => known(FONTS[f], s).split(' ').reduce((l, x) => { const t = l.length ? l[l.length - 1] + ' ' + x : x; if (l.length && wide(f, t, pt) <= w) l[l.length - 1] = t; else l.push(x); return l; }, []);
// facts on one row with a pane of the logo's window between them
const ROW_GAP = 3.1, rowWide = (parts, pt) => parts.reduce((a, t, i) => a + (i ? ROW_GAP : 0) + wide(SANS, t, pt), 0);
const row = (parts, x, y, pt, ink, dot = 'orange') => parts.flatMap((t, i) => { const at = x + rowWide(parts.slice(0, i), pt) + (i ? ROW_GAP : 0); return [i && { d: rect(at - ROW_GAP / 2 - .35, y - capOf(SANS, pt) / 2 - .35, .7, .7), ink: dot }, line(SANS, t, at, y, pt, ink)]; }).filter(Boolean);
const rowFit = (parts, w, max, min) => { for (let p = max; p > min; p -= .25) if (rowWide(parts, p) <= w) return p; return min; };
// a small label over a fact
const fact = (k, v, x, y, w, a, b, pt = 8) => v ? [line(BOLD, k, x, y, 5.5, a, { track: 10 }), line(BOLD, v, x, y + 3.7, fit(BOLD, v, w, pt, 5), b)] : [];

// several facts side by side with equal gaps
function cols(list, x, y, w, a, b, pt) { const l = list.filter(f => f[1]), size = l.map(([k, v]) => Math.max(wide(BOLD, k, 5.5, 10), wide(BOLD, v, fit(BOLD, v, 17, pt, 5)))), gap = Math.min(7, (w - size.reduce((s, t) => s + t, 0)) / Math.max(1, l.length - 1)); return l.flatMap(([k, v], i) => { const o = fact(k, v, x, y, 17, a, b, pt); x += size[i] + gap; return o; }); }

/* the logo's own roof: it falls 0.6 to the right and 1.99 to the left; r = half point, in = the underside's top, pil = the post */
const ROOF = { R: .5965, L: 1.99, in: [.0167, .218], pil: [-.2195, .0086, .317, .657] }, SPAN = ROOF.L / (ROOF.L + ROOF.R); // SPAN = the part of a house's width right of its top
function roofAt(ax, ay, run) { const h = run * ROOF.R; return { ax, ay, h, ix: ax + ROOF.in[0] * h, iy: ay + ROOF.in[1] * h, lx: ax - h / ROOF.L, rx: ax + run, ey: ay + h }; }
const house = (x, y, w) => roofAt(x + w * (1 - SPAN), y, w * SPAN); // a roof exactly w wide, from its left end x
const band = r => poly([[r.lx, r.ey], [r.ax, r.ay], [r.rx, r.ey], [r.ix, r.iy]]);
const post = (r, to) => { const [a, b, t, u] = ROOF.pil; return poly([[r.ax + b * r.h, r.ay + t * r.h], [r.ax + b * r.h, to], [r.ax + a * r.h, to], [r.ax + a * r.h, r.ay + u * r.h]]); };
// the roof with its neighbours to the left and right (they start in the bleed: cards side by side make a street), and the space under it down to y = to
const street = (r, w, to) => { const all = [-1, 0, 1].map(k => ({ ...r, ax: r.ax + k * w, ix: r.ix + k * w, lx: r.lx + k * w, rx: r.rx + k * w })); return { all, room: poly([...all.flatMap(k => [[k.lx, k.ey], [k.ax, k.ay + k.h * .04]]), [2 * w, r.ey], [2 * w, to], [-w, to]]) }; };

/* the town at night: rows of the same roof, the nearer the lighter, and one house lit for this person */
function town(c, y0, cols, rows, name) {
  const s = c.w / cols, h = s * SPAN * ROOF.R, step = h * .86, out = [], rnd = dice(name), at = (r, k) => house((k + (r % 2 ? .5 : 0)) * s, y0 + r * step, s), spots = [];
  for (let r = 1; r < rows; r++) for (let k = 0; k < cols; k++) { const o = at(r, k); if (o.lx > 4 && o.rx < c.w - 4 && o.ey + h * .5 < c.h - 3) spots.push(r + ' ' + k); }
  const home = spots[Math.floor(rnd() * spots.length)], win = o => panes(o.ax + .13 * h, o.ay + .56 * h, .25 * h, .33 * h, .045 * h);
  for (let r = 0; r < rows; r++) {
    const ink = ['far', 'mid', 'near'][Math.min(2, Math.floor(r * 3 / rows))], all = []; for (let k = -1; k <= cols; k++) all.push([at(r, k), r + ' ' + k === home]);
    out.push({ d: all.map(([o]) => poly([[o.lx, o.ey], [o.ax, o.ay], [o.rx, o.ey], [o.rx, o.ey + 2 * h], [o.lx, o.ey + 2 * h]])).join(''), ink: 'deep' }, { d: all.filter(a => !a[1]).map(([o]) => band(o) + win(o)).join(''), ink });
    for (const [o, on] of all) if (on) out.push({ d: band(o) + post(o, o.ay + 1.5 * h), ink: 'orange' }, { d: win(o), ink: 'glow' });
  }
  return out;
}

/* the logo's mark, h high, from x, y */
const mark = (x, y, h, a, b) => { const k = h / LOGO.h, m = d => put(d, k, k, x, y); return [{ d: m(LOGO.mark.navy), ink: a }, { d: m(LOGO.mark.orange.join('')), ink: b }]; };
const reach = p => [...phones(p), p.whatsapp && 'WhatsApp ' + p.whatsapp, p.email].filter(Boolean), home = co => [co.web, ...co.where].filter(Boolean);
/* the back: the logo's house, as wide as the card */
const houseBack = co => { const r = house(0, 9.5, VC.w), a = street(r, VC.w, VC.h + 5), f = home(co), pt = rowFit(f, 57.5, 7, 5); return [paper(VC, 'white'), { d: a.room, ink: 'navy' }, { d: a.all.map(k => band(k) + post(k, VC.h + 5)).join(''), ink: 'orange' }, { d: panes(r.ax + .13 * r.h, r.ay + .46 * r.h, .2 * r.h, .265 * r.h, .037 * r.h), ink: 'orange' },
    logo(43, 4.2, 37, 'navy', 'orange'), row(f, 80 - rowWide(f, pt), 50.6, pt, 'white')]; };
// the words on the back of the ID, as far as the company's details are known
const lostWords = co => { const back = co.where.length ? `return it to ${co.where.join(', ')}` : ''; return `Property of ${co.name}.${back || co.phone ? ` If you find this card, please ${back}${co.phone ? `${back ? ', or ' : ''}call us:` : '.'}` : ''}`; };
const cards = {
  visit(p, co) {
    const x = 6.5, list = reach(p), n = nameLines(BOLD, p.name, () => 46, 18, 8, { track: -16, one: 0 }), step = n.pt * PT * 1.02, last = 14.5 + (n.rows.length - 1) * step;
    return { front: { ...VC, items: [paper(VC, 'white'), ...mark(48.5, -13, 84, 'navy', 'orange'), ...stack(BOLD, n.rows, x - .3, 14.5, step, n.pt, 'navy', { track: -16 }), p.job && line(SANS, p.job, x, last + 4.8, fit(SANS, p.job, 44, 9, 5.5), 'orange'),
      ...stack(SANS, list, x, 49.6 - (list.length - 1) * 3.55, 3.55, Math.min(...list.map(t => fit(SANS, t, 43, 7.5, 5))), 'navy')].filter(Boolean) }, back: { ...VC, items: houseBack(co).flat() } };
  },
  id(p, co) {
    const r = house(0, 5.4, ID.w), foot = 57, all = street(r, ID.w, foot), x = 5, w = ID.w - 2 * x;
    const n = nameLines(BOLD, p.name, (i, of, pt) => of > 1 && pt > 13 ? 0 : w, 16, 9, { track: -14, one: .72 }), step = n.pt * PT * 1.04, two = n.rows.length > 1, lost = wrap(SANS, lostWords(co), w, 6.75), top = p.sos ? 20.6 : 15, sx = p.issued ? x + 19 : x, y = two ? 62.6 : 64.6, last = y + (n.rows.length - 1) * step;
    return { front: { ...ID, items: [paper(ID, 'white'), { d: rect(-3, foot - 1, 60, 33), ink: 'white' }, { d: all.room, ink: 'mist' }, ...photo(p, -3, 7, 60, foot - 7, all.room, { at: .63 }), { d: all.all.map(band).join(''), ink: 'orange' }, ...logo(ID.w - 5 - 22, 3.4, 22, 'navy', 'orange'),
      ...stack(BOLD, n.rows, x - .25, y, step, n.pt, 'navy', { track: -14 }), p.job && line(SANS, p.job, x, last + 4.4, fit(SANS, p.job, w, 8.5, 5.5), 'navy'),
      ...cols([['Employee no.', p.idNo], ['Blood group', p.blood], ['Valid until', day(p.valid)]], x, 77.2, w, 'orange', 'navy', 7.5)].filter(Boolean) },
    back: { ...ID, items: [paper(ID, 'deep'), ...town(ID, 54, 4, 6, p.name), ...fact('In an emergency, call', p.sos, x, 9, w, 'amber', 'white', 11), ...stack(SANS, lost, x, top, 2.95, 6.75, 'white'), line(BOLD, co.phone, x, top + lost.length * 2.95 + 1.2, 8, 'white'),
      ...fact('Issued', day(p.issued), x, 41.4, 16, 'amber', 'white', 8), { d: rect(sx, 38.8, x + w - sx, 7.4, .6), ink: 'white' }, line(BOLD, 'Authorised signature', sx, 49, 5.5, 'amber', { track: 10 })] } };
  } };

/* what the app uses: draw('id' | 'visit', person, company) -> [front, back]; cannot(text) = its letters the lettering does not have */
const cannot = s => [...String(s || '').normalize('NFC')].filter(c => /\S/.test(c) && !known(FONTS[SANS], c));
