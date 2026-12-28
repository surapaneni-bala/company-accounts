// The visiting card and the ID card (src/cards), drawn in Node for people with short, long, accented and missing details: every
// line inside the safe area, none over another, none on the big logo or the roof, no white in the logo, sizes right.
// Usage: node tools/test-cards.js            BREAK=1 node tools/test-cards.js   plants a fault, which has to be found
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ctx = vm.createContext({ console, window: {}, atob, Blob, Response, crypto: globalThis.crypto });
const src = f => fs.readFileSync(path.join(__dirname, '../src/cards', f + '.js'), 'utf8');
vm.runInContext(`${['data', 'engine', 'designs', 'pdf'].map(src).join('\n')}\nthis.api = { capOf, FONTS, SANS, BOLD, line, roofAt, house, lostWords };`, ctx);
const { draw, svg, cannot } = ctx.window.CardKit, { house, line } = ctx.api;

const COS = { full: { phone: '+211 900 000 000', web: 'example.com', where: ['Sample Street, Sample Area', 'Juba, South Sudan'] }, bare: { phone: '', web: '', where: [] } };
const FULL = { phone: '+211 900 000 000, +211 911 111 111', whatsapp: '+91 90000 00000', email: 'a.very.long.address@example-company.com', idNo: 'BE-0147', blood: 'AB+', sos: '+211 900 000 001', issued: '2027-01-04', valid: '2028-12-31', photo: { src: 'data:,', w: 1200, h: 1600, zoom: 1.2, x: .5, y: .44 } };
const NAMES = [['Li', 'Cook'], ['Achol Deng', 'Site Engineer'], ['Emmanuel Lado Wani Gismalla', 'Senior Procurement and Logistics Manager'], ['Nyankiir', ''], ['José Ñuñez Çelik', 'Électricien'], ['Christopher-Alexander Mawien Bartholomew', 'Quantity Surveyor and Contracts Administrator'], ['Majok A', 'Driver']];
// a line of lettering as a box in millimetres
const nums = d => (d.match(/-?\d*\.?\d+/g) || []).map(Number);
const boxOf = o => { const n = nums(o.d), x = n.filter((_, i) => !(i % 2)), y = n.filter((_, i) => i % 2); return { t: o.words, l: Math.min(...x), r: Math.max(...x), a: Math.min(...y), b: Math.max(...y) }; };
const SIZE = { visit: [85, 55], id: [54, 85.6] };

function faults(kind, card, side) {
  const [W, H] = SIZE[kind], bad = [], L = card.items.filter(o => o.words).map(boxOf);
  if (card.w !== W || card.h !== H) bad.push('wrong size');
  for (const a of L) {
    if (a.l < 3.9 || a.r > W - 3.9 || a.a < 3.4 || a.b > H - 3.4) bad.push(`"${a.t}" too near the edge`);
    for (const b of L) if (a !== b && a.t < b.t && a.l < b.r - .1 && b.l < a.r - .1 && a.a < b.b - .15 && b.a < a.b - .15) bad.push(`"${a.t}" over "${b.t}"`);
    if (kind === 'visit' && side === 'front' && a.r > (a.b < 35.7 ? 56.5 : 62.9 - (a.b - 26.3) / 1.99) - 1.2) bad.push(`"${a.t}" touches the big logo`);
  }
  card.items.forEach((o, i) => { if (o.logo && !(['navy', 'orange'].includes(o.ink) && ['navy', 'orange'].includes(card.items[i + 1].ink))) bad.push('white on the logo'); });
  if (kind === 'visit' && side === 'back') { const r = house(0, 9.5, 85); for (const a of L) if (a.a < r.iy + (a.r - r.ix) * (r.ey - r.iy) / (r.rx - r.ix) + .8) bad.push(`"${a.t}" on the roof`); }
  if (/NaN|undefined|Infinity/.test(JSON.stringify(card.items.map(o => [o.d, o.x, o.y, o.w, o.h, o.clip])))) bad.push('a shape without a number');
  if (!/^<svg /.test(svg(card))) bad.push('no picture');
  return bad;
}
let drawn = 0; const found = [];
for (const [name, job] of NAMES) for (const more of [FULL, {}]) for (const [co, details] of Object.entries(COS)) for (const kind of ['visit', 'id']) draw(kind, { ...more, name, job }, details).forEach((card, i) => {
  const side = i ? 'back' : 'front';
  if (process.env.BREAK && kind === 'visit' && !i) card.items.push(line(ctx.api.SANS, 'planted fault', 40, 44, 9, 'navy'));
  drawn++; faults(kind, card, side).forEach(x => found.push(`${kind} ${side}, ${name}, ${more === FULL ? 'all' : 'few'} details, company ${co}: ${x}`));
});
assert.deepStrictEqual(found.slice(0, 5), [], `${found.length} faults`);
// what is typed is what is printed
const words = (kind, i, p, co = COS.full) => draw(kind, p, co)[i].items.filter(o => o.words).map(o => o.words).join(' ');
assert.match(words('id', 0, { ...FULL, name: 'Achol Deng', job: 'Mason' }), /Achol Deng Mason Employee no\. BE-0147 Blood group AB\+ Valid until 31 Dec 2028/);
assert.match(words('id', 1, { ...FULL, name: 'Achol Deng' }), /If you find this card, please return it to Sample Street, Sample Area, Juba, South Sudan, or call us: \+211 900 000 000/);
assert.ok(!/find this card|call/.test(words('id', 1, { name: 'Achol Deng' }, COS.bare)), 'no company phone or address: nothing half said');
assert.strictEqual(cannot('José O+').length, 0); assert.strictEqual(cannot('Li 李').join(), '李', 'letters that cannot be printed are named');
console.log(`Cards: all checks passed (${drawn} sides)`);
