/* ---------- reading a payment slip (owner, 27 Dec 2026) ---------- */
// The bank's PDF is read on this device: its words with their places on the page, so a label and its value stay together. A photo or
// a screenshot is turned into words by the sheet's own Google Drive (Code.gs, readPaper_). readSlip then finds what a payment needs;
// what is not clearly there stays empty, for the person to fill in. No network, no page: tools/test-slip.js runs this in Node.

const latin = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return s; };
const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const PDF_ESC = { n: '\n', r: '\r', t: '\t', b: '', f: '' };
const pdfString = s => s.slice(1, -1).replace(/\\([0-7]{1,3}|[\s\S])/g, (_, c) => (/^[0-7]/.test(c) ? String.fromCharCode(parseInt(c, 8)) : c in PDF_ESC ? PDF_ESC[c] : c));
// the words drawn on one page: [{ x, y, s }], a text of several lines as one
function pdfWords(page) {
  const out = [], args = [];
  let x = 0, y = 0, now = null;
  const put = s => { if (!now) { now = { x, y, s: '' }; out.push(now); } now.s += s; }, go = (a, b) => { x = a; y = b; now = null; };
  for (const [t] of page.matchAll(/\((?:\\[\s\S]|[^()\\])*\)|-?\d*\.?\d+|\/[^\s/[\]()<>]+|[A-Za-z'"]+\*?/g)) {
    if (t[0] === '(' || /^[-.\d]/.test(t)) { args.push(t); continue; }
    if (t === 'BT') go(0, 0);
    else if (t === 'Td' || t === 'TD') go(x + +args.at(-2), y + +args.at(-1));
    else if (t === 'Tm') go(+args.at(-2), +args.at(-1));
    else if (t === 'T*') { if (now) now.s += ' '; }
    else if (t === 'Tj' || t === 'TJ') args.forEach(a => { if (a[0] === '(') put(pdfString(a)); else if (t === 'TJ' && +a < -200) put(' '); });
    if (t[0] !== '/') args.length = 0;
  }
  return out;
}
// a PDF's words, a line for each row of the page, what stands side by side parted by a tab ('' = none that can be read: a scan)
async function pdfText(bytes) {
  const doc = latin(bytes), rows = [];
  for (const m of doc.matchAll(/stream\r?\n/g)) {
    if (doc.slice(m.index - 3, m.index) === 'end') continue;
    const head = doc.slice(Math.max(0, doc.lastIndexOf('obj', m.index)), m.index), from = m.index + m[0].length;
    if (/\/Subtype\s*\/Image|\/FontFile|\/Length1/.test(head)) continue;
    const size = +(head.match(/\/Length (\d+)(?! \d+ R)/) || [])[1], to = size || doc.indexOf('endstream', from);
    let page = bytes.subarray(from, size ? from + size : to);
    if (/FlateDecode/.test(head)) { try { page = await inflate(page); } catch { continue; } }
    const words = pdfWords(latin(page)).filter(w => w.s.trim()).sort((a, b) => b.y - a.y);
    let row = null;
    words.forEach(w => { if (!row || row.y - w.y > 3) { row = { y: w.y, l: [] }; rows.push(row); } row.l.push(w); });
  }
  return rows.map(r => r.l.sort((a, b) => a.x - b.x).map(w => w.s.replace(/\s+/g, ' ').trim()).join('\t')).join('\n');
}

const SLIP_CUR = /\b(USD|SSP|UGX|KES|TZS|RWF|ETB|AED|CNY|RMB|INR|EUR|GBP)\b|(US\$|\$)|(¥)|\b(USh|Shs?)\b/i;
const moneyIn = v => {
  const n = String(v).match(/\d[\d,]*(?:\.\d+)?/), c = String(v).match(SLIP_CUR);
  return n && { n: Math.round(+n[0].replace(/,/g, '') * 100) / 100, cur: !c ? '' : c[1] ? c[1].toUpperCase().replace('RMB', 'CNY') : c[2] ? 'USD' : c[3] ? 'CNY' : 'UGX' };
};
const MONTHS3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// a day as slips write it (the day before the month, as here) → 2026-10-19T12:49, at noon when no hour is said; '' when it is none
function dayOnSlip(v) {
  const s = String(v), a = s.match(/\b(\d{4})-(\d\d)-(\d\d)\b/), b = s.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/), c = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[ -]([A-Za-z]{3})[a-z]*[ ,-]+(\d{4})\b/), e = s.match(/\b([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})\b/);
  const mon = w => MONTHS3.indexOf(w.toLowerCase()) + 1, [y, m, d] = (a ? [a[1], a[2], a[3]] : b ? [b[3], b[2], b[1]] : c ? [c[3], mon(c[2]), c[1]] : e ? [e[3], mon(e[1]), e[2]] : [0, 0, 0]).map(Number);
  const real = new Date(Date.UTC(y, m - 1, d));
  if (!y || !m || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return '';
  const t = s.match(/\b(\d{1,2}):(\d\d)(?::\d\d)?\s*([AP]M)?/i), h = t ? (+t[1] % (t[3] ? 12 : 24)) + (/pm/i.test(t[3] || '') ? 12 : 0) : 12, two = n => String(n).padStart(2, '0');
  return `${y}-${two(m)}-${two(d)}T${two(h)}:${t && +t[2] < 60 ? t[2] : '00'}`;
}
// SAMPLE TRADING LTD → Sample Trading Ltd; a name already written properly, and letters like KCB, stay
const niceName = s => (/[a-z]/.test(s) ? s : s.replace(/[A-Z]+/g, w => (w.length > 1 && !/[AEIOUY]/.test(w) && w !== 'LTD' ? w : w[0] + w.slice(1).toLowerCase())));

// the labels slips use; '-' = known, not needed (so its value is not taken for another's)
const SLIP_LABELS = [['name', /^account name$/], ['to', /^(credit to|recipient name|beneficiary name|receiver name|paid to|merchant name)$/], ['total', /^(grand )?total( amount| paid)?$/], ['amount', /^(transaction )?amount( paid)?$/],
  ['charge', /^((convenience|transaction) )?(charges?|fees?)$/], ['ref', /^(transaction (id|reference( no| number)?)|receipt (no|number))$/], ['day', /^((transaction|payment|value) )?date( (&|and) time)?$/], ['why', /^(payment details\/remarks|payment remarks|remarks|narration)$/], ['status', /^(transaction )?status$/],
  ['-', /^(account number|bank and branch|other reference number|(transaction|payment|charge|institution) type|debit from|customer reference|payment details|standing instructions|deal rates applicable|deal reference number|purpose of transfer|intermediary bank|recipient number|operator name)$/]];
const labelOnSlip = s => { const k = s.toLowerCase().replace(/[\s.:*]+$/, '').replace(/\s+/g, ' '); return (SLIP_LABELS.find(([, re]) => re.test(k)) || [])[0]; };
const fitsLabel = { total: v => /\d/.test(v) && !dayOnSlip(v), day: v => !!dayOnSlip(v), ref: v => /\d/.test(v) && !/\s/.test(v.trim()), to: v => !SLIP_CUR.test(v) || /[a-z]{3}/i.test(v.replace(SLIP_CUR, '')) };
fitsLabel.amount = fitsLabel.charge = v => /\d/.test(v);
const fits = (k, v) => !fitsLabel[k] || fitsLabel[k](v);

// the words of a slip → what a payment needs, or null when it is not one. state: done, waiting, failed ('' = not said), or blank for the
// file the bank gives when its own system did not answer; odd: its sums do not add up, so its figure is to be looked at
function readSlip(text) {
  const lines = String(text || '').replace(/\uFEFF/g, '').split(/\r?\n/).map(l => l.trim()).filter(l => /[A-Za-z0-9]/.test(l)), all = lines.join('\n'), got = {}, wait = [];
  if (/failed to get response/i.test(all)) return { state: 'blank' };
  const table = lines.some(l => l.includes('\t') && labelOnSlip(l.split('\t')[0]));
  let part = '';
  const put = (k, v) => { const key = k === 'name' ? (part === 'beneficiary' ? 'to' : '-') : k; if (key !== '-' && !got[key] && fits(key, v)) got[key] = v.trim(); };
  for (const line of lines) {
    const sec = line.match(/^(sender|beneficiary|transaction) details$/i);
    if (sec) { part = sec[1].toLowerCase(); continue; }
    const [first, ...rest] = line.split('\t'), k = labelOnSlip(first);
    if (k) { if (rest.length) put(k, rest.join(' ')); else if (!table) wait.push(k); continue; }
    if (table) continue;
    // label and value on one line, with or without a colon: the longest beginning that is a label
    const words = line.split(/\s+/), n = words.map((_, i) => i).reverse().find(i => i && labelOnSlip(words.slice(0, i).join(' ')) && fits(labelOnSlip(words.slice(0, i).join(' ')), words.slice(i).join(' ')));
    if (n) { put(labelOnSlip(words.slice(0, n).join(' ')), words.slice(n).join(' ')); continue; }
    // a value under its label. Google's reader may give several labels first and then their values: the first one it fits is its own
    const i = wait.findIndex(w => fits(w, line));
    if (i >= 0) put(wait.splice(0, i + 1).at(-1), line);
  }
  const kind = /transaction advice|payment details receipt/i.test(all) ? 'bank' : /recipient number|operator name|mobile money/i.test(all) ? 'mobile' : 'paper';
  const sum = got.amount && moneyIn(got.amount), total = got.total && moneyIn(got.total), charge = (got.charge && moneyIn(got.charge) || { n: 0 }).n, paid = total || sum;
  if (!paid || !(paid.n > 0)) return null;
  const why = clean1(got.why), st = got.status || '';
  return {
    kind, amount: paid.n, cur: paid.cur || (sum && sum.cur) || '', charge, at: dayOnSlip(got.day || '') || dayOnSlip(got.amount || ''),
    to: niceName(clean1(clean1(got.to).replace(/^[\d\s]*,\s*/, '').split(/,\s/)[0].replace(/\s*\((USD|SSP|UGX)\)$/i, ''))),
    why: /^not provided$/i.test(why) ? '' : why, ref: clean1(got.ref).slice(0, 60),
    state: /fail|reject|declin|revers|cancel/i.test(st) ? 'failed' : /in process|pending|waiting/i.test(st) ? 'waiting' : /process|success|complet|paid/i.test(st) ? 'done' : '',
    ...(sum && total && charge && Math.abs(sum.n + charge - total.n) > 1 ? { odd: true } : {}),
  };
}
const clean1 = v => String(v || '').replace(/\s+/g, ' ').trim();

/* ---------- the papers of a truck (owner, 29 Dec 2026) ---------- */
// South Sudan's customs bill and the freight association's bill: what for, how much, its number and its day. One file may hold several papers.
const TRUCK_BILLS = [
  { t: 'duty', what: 'Customs bill', is: /total\s+tax/i, sum: /total\s+tax\W{0,6}((?:[a-z]{3}\b|\$)?\W{0,3}[\d,]+(?:\.\d+)?)/i, ref: /(?<!bill\s)(?<!transaction\s)reference\s+number\W{0,4}([A-Z0-9]{5,12})\b/gi, day: /date\s+declared\W{0,4}(.{6,24})/i },
  { t: 'port', what: 'Freight association bill', is: /freight\s+forwarders\s+association/i, from: /bill\s+reference\s+no\b/i, sum: /\btotal\s+((?:USD|SSP)\W{0,3}[\d,]+(?:\.\d+)?)/i, ref: /bill\s+reference\s+n(?:o|umber)\W{0,4}([A-Z0-9]{5,12})\b/gi, day: /bill\s+reference\s+no\W{0,4}[A-Z0-9]{5,12}\s+date\W{0,4}(.{6,24})/i }];
// the bank's page inside a longer text: from its heading to its last line
const BANK_PAGE = /(?:transaction advice|payment details receipt)[\s\S]{0,1500}?(?:for inquiries|deal reference number[^\n]*|$)/i;
const INVOICE_SUM = /(?:grand\s+total|total\s+amount|gross\s+amount|total\s+payable|amount\s+due|invoice\s+total)\W{0,4}((?:[a-z]{3}\b|US\$|\$)?\W{0,3}\d[\d,]*(?:\.\d+)?)/i;
// → { bills, slip (the bank's, not a shop's), invoice (its number, and its total when that is clearly said), plates }. An invoice's table of
// items is not read: a photo's words come out of it in any order, and a guessed quantity is worse than none.
function readTruckPaper(text) {
  const one = clean1(text), first = re => ([...one.matchAll(re)].map(m => m[1]).find(x => x === x.toUpperCase()) || ''), bank = String(text || '').match(BANK_PAGE), slip = readSlip(bank ? bank[0] : text);
  const bills = TRUCK_BILLS.filter(b => b.is.test(one)).flatMap(b => { const m = (b.from ? one.slice(Math.max(0, one.search(b.from))).slice(0, 900) : one).match(b.sum), n = m && moneyIn(m[1]); return n && n.n > 0 ? [{ t: b.t, what: b.what, ref: first(b.ref), amount: n.n, cur: n.cur, at: dayOnSlip((one.match(b.day) || [])[1] || '').slice(0, 10) }] : []; });
  const no = [...one.matchAll(/\b(?:invoice|proforma|quotation)\s+(?:no|number)\b\W{0,4}([a-z0-9][\w/-]{3,30})/gi)].map(m => m[1]).find(x => /\d/.test(x)) || '', sum = moneyIn((one.match(INVOICE_SUM) || [])[1] || '');
  return { bills, slip: slip && slip.state !== 'blank' && slip.kind !== 'paper' ? slip : null, invoice: !bills.length && (no || (sum && /\b(invoice|proforma|quotation|order)\b/i.test(one))) ? { ref: no, amount: sum ? sum.n : 0, cur: sum ? sum.cur : '' } : null, plates: [...new Set((one.match(/\b(?:[A-Z]{3}\d{3}[A-Z]){1,2}\b|\b[A-Z]{3} \d{3} ?[A-Z]\b/g) || []).flatMap(x => x.replace(/ /g, '').match(/.{7}/g)))] };
}
