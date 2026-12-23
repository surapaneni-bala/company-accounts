/* ---------- what people did, told in plain words (owner, 23 Dec 2026) ---------- */
// "Mary paid Sam Carpenter's salary for October 2026: $400. October 2026 is fully paid." One sentence anyone can read, then what it
// means, worked out from the entry and the books as they stand. "What everyone did", the 🔔 and the approval cards all say it this way.
const PAID_TILL_DAYS = 10;
// "Salary cleared up to" is where an employee's salary starts to count. The office manager may ask to correct it for 10 days after
// adding them, until the first salary is paid here; then only an admin can (the sheet has the same rule: paidTillOpen_). → last day, or ''
const paidTillOpen = w => { const end = w && w.createdAt ? plusDays(w.createdAt.slice(0, 10), PAID_TILL_DAYS) : ''; return end >= today() && !live(S.expenses).some(e => e.worker === w.id && e.pay === 'salary') ? end : ''; };
const joinAnd = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
const someNames = (l, n = 3) => joinAnd(l.length > n + 1 ? [...l.slice(0, n), `${l.length - n} more`] : l);
const nameOfWorker = r => (workerOf(r.worker) || {}).name || r.paidTo || 'an employee';
const inAccount = m => (accountOf(m) === 'Bank' ? 'the bank' : 'cash');
const PAY_WORD = { salary: r => `salary${r.month ? ` for ${monthName(r.month)}` : ''}`, advance: () => 'salary advance', settlement: () => 'final settlement' };
// an entry, named inside a sentence
function thing(k, r) {
  if (!r) return 'an entry';
  if (k === 'E' && r.worker) return `${nameOfWorker(r)}'s ${(PAY_WORD[r.pay] || (() => 'pay'))(r)} (${money(r.amount, r.cur)})`;
  if (k === 'E') return `the payment of ${money(r.amount, r.cur)} to ${r.paidTo} for ${r.reason}`;
  if (k === 'R') return `the ${money(r.amount, r.cur)} received${r.project ? ` for ${projName(r.project)}` : ''}`;
  if (k === 'T') return `the move of ${money(r.amount, r.cur)} from ${inAccount(r.from)} to ${inAccount(r.to)}`;
  if (k === 'A') return `the day ${nameOfWorker(r)} did not work (${fmtDate(r.date)})`;
  if (k === 'W') return `the employee ${r.name}`;
  if (k === 'P') return `the project ${r.name}`;
  const t = whatIs(k, r); return t.charAt(0).toLowerCase() + t.slice(1);
}
const linesOf = ls => someNames(ls.map(l => `${plain(Math.abs(l.qty))} ${(itemOf(l.m) || {}).name || 'items'}`));
// a new entry → [the sentence, what it means…]
const TELL = {
  E: (r, by) => {
    const w = workerOf(r.worker), sum = money(r.amount, r.cur), name = nameOfWorker(r);
    if (r.pay === 'salary') return [`${by} paid ${name}'s ${PAY_WORD.salary(r)}: ${sum}.`, ...salaryNow(r, w)];
    if (r.pay === 'advance') { const back = w ? repayOf(w.id) : 0; return [`${by} gave ${name} a salary advance of ${sum}.`, back ? `${money(back, w.cur)} comes off each salary until it is paid back.` : 'It comes off their next salary.']; }
    if (r.pay === 'settlement') { const left = w ? ledgerOf(w).balance : 0; return [`${by} paid ${name}'s final settlement: ${sum}.`, left > 0 ? `${money(left, w.cur)} is still owed to them.` : 'Nothing more is owed to them.']; }
    return [`${by} ${r.advance ? `gave ${r.paidTo} an advance of ${sum}` : `paid ${sum} to ${r.paidTo}`} for ${r.reason}.`, `From ${inAccount(r.mode)}${r.project ? `, for ${projName(r.project)}` : ''}.`];
  },
  R: (r, by) => [`${by} recorded ${money(r.amount, r.cur)} received${r.project ? ` for ${projName(r.project)}` : ''}.`, `It went into ${inAccount(r.mode)}.`],
  T: (r, by) => [`${by} moved ${money(r.amount, r.cur)} from ${inAccount(r.from)} to ${inAccount(r.to)}.`, 'Nothing was spent.'],
  X: (r, by) => [`${by} changed ${money(r.usd, 'USD')} into ${money(r.ssp, 'SSP')}.`, `That is ${money(Math.round(r.ssp / r.usd * 100) / 100, 'SSP')} for each dollar. Nothing was spent.`],
  A: (r, by) => [`${by} noted that ${nameOfWorker(r)} did not work on ${fmtDate(r.date)}.`, `One day comes off the ${monthName(r.date.slice(0, 7))} salary.`],
  W: (r, by) => [`${by} added ${r.name} as an employee: ${r.job || 'no job typed'}, ${money(r.wage, r.cur)} a month from ${fmtDate(r.start)}.`,
    ...(r.clearedTo ? [`Their salary was entered as already paid up to ${fmtDate(r.clearedTo)}. The app counts from the day after.`] : []),
    ...(r.openingAmount ? [r.openingAmount < 0 ? `${money(-r.openingAmount, r.cur)} was entered as already paid before the app.` : `${money(r.openingAmount, r.cur)} was entered as owed from before the app.`] : [])],
  I: (r, by) => [`${by} made ${r.type === 'quote' ? 'quotation' : 'invoice'} ${r.no} for ${(clientOf(r.client) || {}).name || 'a client'}: ${money(invoiceTotals(r).total, r.cur)}.`, ...(r.ok === 'waiting' ? ['The price is below the list, so it waits for your approval.'] : [])],
  D: (r, by) => [`${by} sent goods to ${r.to || 'the client'}: ${linesOf(r.lines)}.`, `Delivery note ${r.no}. ${r.status === 'done' ? 'They have arrived.' : 'Not confirmed as received yet.'}`],
  O: (r, by) => [r.kind === 'use' ? `${by} took goods out of the warehouse${r.project ? ` for ${projName(r.project)}` : ''}: ${linesOf(r.lines)}.` : r.kind === 'damage' ? `${by} wrote off goods as damaged or lost: ${linesOf(r.lines)}.`
    : r.kind === 'return' ? `${by} sent goods back to the supplier: ${linesOf(r.lines)}.` : `${by} counted the stock and it did not match: ${someNames(r.lines.map(l => `${(itemOf(l.m) || {}).name || 'an item'} ${l.qty < 0 ? 'short by' : 'over by'} ${plain(Math.abs(l.qty))}`))}.`],
  Y: (r, by) => [`${by} recorded goods received${r.ref ? ` (${r.ref})` : ''}.`],
};
// how that month stands now, and the trap of a month already marked as paid
function salaryNow(r, w) {
  if (!w || !r.month) return [];
  const m = monthName(r.month), left = owedFor(w, r.month).balance, now = r.month === today().slice(0, 7);
  return [left > 0 ? `${money(left, w.cur)} is still owed to them up to ${now ? 'today' : `the end of ${m}`}.` : now ? 'They are paid up to today.' : `${m} is fully paid.`,
    ...(w.clearedTo && w.clearedTo.slice(0, 7) >= r.month && w.clearedTo >= `${r.month}-28` ? [`Check this: ${m} was already marked as paid (up to ${fmtDate(w.clearedTo)}), so it may be paid twice.`] : [])];
}
const tell = (k, r) => { const by = firstName(r.by || 'Someone'), f = TELL[k]; return f ? f(r, by) : [`${by} added ${thing(k, r)}.`]; };

// a request, as what they want to do: "mark Sam Carpenter's salary as already paid up to 30 Oct 2026"
function askWish(c) {
  const r = targetOf(c);
  if (c.action === 'delete') return `delete ${thing(c.kind, r)}`;
  if (c.action === 'advance') return `give ${r ? r.name : 'an employee'} an advance of ${money(+c.after.amount, c.after.cur)}`;
  return changeWish(c.kind, r, (c.status === 'waiting' ? changeRows : decidedRows)(c, r).map(x => [x.label, x.was, x.will]));
}
function changeWish(k, r, rows) {
  const till = k === 'W' && rows.find(x => x[0] === LABELS.clearedTo), rest = rows.filter(x => x !== till), none = v => !v || v === '(empty)';
  const step = ([l, a, b]) => { const w = l.toLowerCase(); return none(a) ? `${w} set to ${b}` : none(b) ? `${w} removed (it was ${a})` : `${w} from ${a} to ${b}`; };
  const out = [];
  if (till) out.push(none(till[2]) ? `remove the date ${r.name}'s salary was marked as paid up to (${till[1]})` : `mark ${r.name}'s salary as already paid up to ${till[2]}`);
  if (rest.length) out.push(`change ${k === 'W' && r ? `${r.name}'s details` : thing(k, r)}: ${joinAnd(rest.map(step))}`);
  return joinAnd(out) || `change ${thing(k, r)}`;
}
const marksPaid = c => c.kind === 'W' && !c.action && 'clearedTo' in (c.after || {}) && !sameVal('clearedTo', (c.status === 'waiting' ? targetOf(c) || {} : c.before || {}).clearedTo, c.after.clearedTo);
const tellAsk = c => ({ t: `${firstName(c.by)} wants to ${askWish(c)}.`, more: marksPaid(c) ? ['No salary payment was recorded with this.', `If ${firstName(c.by)} really paid it, reject this and ask them to tap “Pay salary”.`] : [] });

// a line of the log → the same kind of sentence; what cannot be told better keeps its own words
function tellLog(l) {
  const by = firstName(l.by), k = String(l.id || '').split('-')[0], r = KIND_KEY[k] && (S[KIND_KEY[k]] || []).find(x => x.id === l.id), text = String(l.text || '');
  const asked = (st, at) => (S.changes || []).filter(c => c.target === l.id && (!st || c.status === st || c.undone)).sort((a, b) => Math.abs(Date.parse(a[at]) - Date.parse(l.at)) - Math.abs(Date.parse(b[at]) - Date.parse(l.at)))[0];
  if (/ asked$/.test(l.action)) { const c = asked('', 'createdAt'); if (c) return { t: `${by} asked to ${askWish(c)}.`, more: [{ waiting: 'It waits for an admin.', approved: `${firstName(c.decidedBy)} approved it.`, rejected: `${firstName(c.decidedBy)} rejected it.` }[c.status]], warn: marksPaid(c) }; }
  if (l.action === 'Approved' || l.action === 'Rejected') { const c = asked(l.action.toLowerCase(), 'decidedAt'); if (c) return { t: `${by} ${l.action.toLowerCase()} what ${firstName(c.by)} asked: to ${askWish(c)}.`, more: [c.undone ? `It was undone later by ${firstName(c.undoneBy)}.` : '', c.why ? `Reason: ${c.why}` : ''].filter(Boolean) }; }
  if (l.action === 'Edited' && r) {
    const rows = text.split(' ; ').map(t => t.match(/^(.*?): (.*) → (.*)$/)), ok = rows.every(Boolean);
    if (!ok) return { t: `${by} changed ${thing(k, r)}.`, more: [text] };
    const list = rows.map(m => m.slice(1)), till = k === 'W' && list.find(x => x[0] === LABELS.clearedTo && x[2] !== '(empty)');
    return { t: `${by} ${changeWish(k, r, list).replace(/^(mark|change|remove)\b/, v => ({ mark: 'marked', change: 'changed', remove: 'removed' })[v]).replace(/ and change /, ' and changed ')}.`,
      more: till ? [till[1] === '(empty)' ? 'No date was set before.' : `Before, it was ${till[1]}.`, 'No salary payment was recorded with this.'] : [], warn: !!till };
  }
  if (l.action === 'Deleted' && r) return { t: `${by} deleted ${thing(k, r)}.`, more: k === 'E' ? [`The money is back in ${inAccount(r.mode)}.`] : [] };
  if (l.action === 'Added') return { t: `${by} added ${text.charAt(0).toLowerCase() + text.slice(1)}.`, more: [] };
  return { t: `${by}: ${l.action.toLowerCase()}${text ? ` — ${text}` : ''}`, more: [] };
}

// what the others did in the last days, newest first: new entries, and what was changed, deleted, asked and decided
const TOLD = ['E', 'R', 'T', 'X', 'A', 'W', 'I', 'D', 'O', 'Y'], MADE = ['Added', 'Employee', 'Made', 'Received', 'Counted', 'Goods out', 'Delivery', 'Old date']; // the log line of a new entry says nothing more
function deeds(days, max = 150) {
  const since = plusDays(today(), -days), me = myName(), mine = r => r.by === me || (r.uid && r.uid === myUid()), out = [], groups = new Map(), told = new Set();
  TOLD.forEach(k => (S[KIND_KEY[k]] || []).forEach(r => {
    if (!r.by || r.deleted || String(r.createdAt || '').slice(0, 10) < since) return;
    told.add(r.id); if (r.batch) told.add(r.batch);
    if (mine(r)) return;
    const key = k === 'E' && r.batch ? r.batch : k === 'A' ? `${r.worker}|${r.createdAt}` : r.id;
    (groups.get(key) || groups.set(key, { k, rs: [] }).get(key)).rs.push(r);
  }));
  groups.forEach(({ k, rs }) => {
    const [r] = rs, by = firstName(r.by), day = (r.at || '').slice(0, 10);
    const [t, ...more] = rs.length === 1 ? tell(k, r)
      : k === 'A' ? [`${by} noted that ${nameOfWorker(r)} did not work on ${rs.length} days: ${someNames(rs.map(x => fmtDate(x.date)))}.`, `${rs.length} days come off their salary.`]
        : rs.every(isWage) ? [`${by} paid day wages to ${rs.length} people: ${sumText(rs)} in all.`, `${someNames(rs.map(x => x.paidTo))}.`]
          : [`${by} entered ${rs.length} payments at once: ${sumText(rs)} in all.`, `${someNames(rs.map(x => x.paidTo))}.`];
    if (day && day < r.createdAt.slice(0, 10)) more.push(`Dated ${fmtDate(day)}, before the day it was entered.`);
    out.push({ at: r.createdAt, by: r.by, k, id: r.id, ids: rs.map(x => x.id), t, more, tone: more.some(m => m.startsWith('Check this')) || (k === 'O' && ['damage', 'count'].includes(r.kind)) ? 'warn' : k === 'R' ? 'in' : k === 'E' ? 'out' : '' });
  });
  (S.log || []).forEach(l => {
    if (!l.by || l.by === me || String(l.at).slice(0, 10) < since || (MADE.includes(l.action) && told.has(String(l.id).split(' ')[0]))) return;
    const { t, more, warn } = tellLog(l), k = String(l.id || '').split('-')[0];
    out.push({ at: l.at, by: l.by, k, id: l.id, ids: [l.id], t, more: more || [], tone: warn ? 'warn' : '' });
  });
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, max);
}
