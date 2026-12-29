/* ---------- google sheet sync ---------- */
// The company Google Sheet (running apps-script/Code.gs) is the shared record book.
// Every device saves locally first, then sends its waiting changes and receives everyone
// else's whenever it has internet. The newest copy of each record wins (stamp u).
const SYNC_DELAY_MS = 2000;
const SYNC_EVERY_MS = 2 * 60 * 1000;
const SYNC_TIMEOUT_MS = 60000, OLD_SCRIPT_MS = 150000, TIDY_AFTER_MS = 6000, SLOWEST_BPS = 4000; // a script before v34 took a minute for one change; a request gets that plus the time its body takes at 32 kbps: a voucher can go up on a weak phone connection
const APP_URL = 'https://app.b-e-p-l.com/';
// the order is the order records are sent in: an employee before a change request about them, files last
// (the sheet only takes a file record whose entry it already has)
const KIND_KEY = { Q: 'questions', E: 'expenses', R: 'credits', P: 'projects', G: 'regulars', B: 'banks', V: 'docs', K: 'clients', M: 'stock', Y: 'receipts', O: 'stockOut', I: 'invoices', D: 'deliveries', U: 'suppliers', J: 'trips', N: 'needs', H: 'reports', X: 'exchanges', L: 'log', T: 'transfers', W: 'workers', A: 'absences', C: 'changes', Z: 'cards', F: 'files' };
// Raised whenever the app learns a new kind of record. A phone that was on an older version skipped those
// records (it didn't know them) but moved on past them, so after updating it downloads everything once.
const KINDS_SEEN = 11; // 11 = visiting and ID cards (Z) · 10 = reports on tasks (H) · 9 = questions and their answers (Q) · 8 = the warehouse: stock items (M), goods received (Y), goods out (O), delivery notes (D) · 2 = change requests (C), 3 = employees (W) and files (F), 4 = days not worked (A), 5 = regular payments (G), bank accounts (B), documents (V), clients (K), invoices and quotations (I), 6 = the buying list (N), suppliers (U), trips (J), 7 = dollars changed into SSP (X)
const VALID = {
  E: d => typeof d.id === 'string' && Number.isFinite(d.amount) && AT_RE.test(d.at) && CURS.includes(d.cur) && typeof d.paidTo === 'string' && typeof d.reason === 'string' && okRate(d),
  R: d => typeof d.id === 'string' && Number.isFinite(d.amount) && AT_RE.test(d.at) && CURS.includes(d.cur) && okRate(d),
  P: d => typeof d.id === 'string' && typeof d.name === 'string',
  L: d => typeof d.lid === 'string' && typeof d.text === 'string' && typeof d.at === 'string',
  T: d => typeof d.id === 'string' && Number.isFinite(d.amount) && AT_RE.test(d.at) && CURS.includes(d.cur) && ACCOUNTS.includes(d.from) && ACCOUNTS.includes(d.to) && d.from !== d.to,
  C: d => typeof d.id === 'string' && SAFE_ID.test(d.target) && ['E', 'R', 'T', 'P', 'W', 'A'].includes(d.kind) && !!d.after && typeof d.after === 'object' && typeof d.status === 'string' && AT_RE.test(d.at),
  A: d => typeof d.id === 'string' && SAFE_ID.test(d.worker) && DATE_RE.test(d.date),
  W: d => typeof d.id === 'string' && typeof d.name === 'string' && Number.isFinite(d.wage) && CURS.includes(d.cur) && DATE_RE.test(d.start),
  G: d => typeof d.id === 'string' && typeof d.name === 'string' && typeof d.paidTo === 'string' && Number.isFinite(d.amount) && CURS.includes(d.cur) && EVERY_MONTHS.includes(d.every) && DATE_RE.test(d.first),
  B: d => typeof d.id === 'string' && typeof d.bank === 'string' && typeof d.number === 'string',
  V: d => typeof d.id === 'string' && typeof d.title === 'string' && ['company', 'vehicle', 'personal'].includes(d.kind),
  K: d => typeof d.id === 'string' && typeof d.name === 'string',
  // someone else's sale reaches an office manager as a stub: only the stock it took (stub: true; sheet script v23)
  I: d => typeof d.id === 'string' && ['invoice', 'quote'].includes(d.type) && DATE_RE.test(d.date) && Array.isArray(d.items) && (d.stub === true
    ? d.items.every(it => it && SAFE_ID.test(it.m) && Number.isFinite(it.qty))
    : typeof d.no === 'string' && CURS.includes(d.cur) && d.items.every(it => it && typeof it.t === 'string' && Number.isFinite(it.qty) && Number.isFinite(it.price) && (it.m === undefined || SAFE_ID.test(it.m)))),
  M: d => typeof d.id === 'string' && typeof d.name === 'string' && typeof d.unit === 'string' && (d.price === undefined || Number.isFinite(d.price)),
  // an import reaches an office manager as a stub too: its items and how many, no cost
  Y: d => typeof d.id === 'string' && DATE_RE.test(d.date) && Array.isArray(d.lines) && d.lines.every(l => l && SAFE_ID.test(l.m) && Number.isFinite(l.qty) && l.qty > 0)
    && (d.stub === true || (Array.isArray(d.costs) && Array.isArray(d.lc) && d.lc.length === d.lines.length && d.lines.every(l => Number.isFinite(l.amt)))),
  O: d => typeof d.id === 'string' && DATE_RE.test(d.date) && ['use', 'damage', 'return', 'count'].includes(d.kind) && Array.isArray(d.lines) && d.lines.every(l => l && SAFE_ID.test(l.m) && Number.isFinite(l.qty)),
  Q: d => typeof d.id === 'string' && typeof d.text === 'string' && d.text.trim().length > 0 && typeof (d.re === undefined ? d.to : d.re) === 'string',
  D: d => typeof d.id === 'string' && typeof d.no === 'string' && DATE_RE.test(d.date) && (SAFE_ID.test(d.inv || '') || SAFE_ID.test(d.out || '')) && ['deliver', 'collect'].includes(d.how)
    && Array.isArray(d.lines) && d.lines.every(l => l && SAFE_ID.test(l.m) && Number.isFinite(l.qty)) && ['out', 'done'].includes(d.status) && (d.status === 'out' || (!!d.recv && Array.isArray(d.recv.lines))),
  N: d => typeof d.id === 'string' && typeof d.t === 'string' && BUY_STATES.includes(d.status) && (d.kind === undefined || d.kind === 'buy' || d.kind === 'work') && ['due', 'eta'].every(k => !d[k] || DATE_RE.test(d[k])) && (d.specs === undefined || (Array.isArray(d.specs) && d.specs.every(x => Array.isArray(x) && (x.length === 2 || x.length === 3) && x.every(v => typeof v === 'string'))))
    && (d.quotes === undefined || (Array.isArray(d.quotes) && d.quotes.every(q => q && SAFE_ID.test(q.id) && SAFE_ID.test(q.sup) && Number.isFinite(q.price)))) && (d.order === undefined || (!!d.order && SAFE_ID.test(d.order.sup) && Number.isFinite(d.order.price) && Number.isFinite(d.order.qty))),
  H: d => typeof d.id === 'string' && SAFE_ID.test(d.task) && typeof d.text === 'string' && typeof d.createdAt === 'string' && (d.said === undefined || !!SAID[d.said]),
  U: d => typeof d.id === 'string' && typeof d.name === 'string',
  X: d => typeof d.id === 'string' && AT_RE.test(d.at) && Number.isFinite(d.usd) && d.usd > 0 && Number.isFinite(d.ssp) && d.ssp > 0 && ACCOUNTS.includes(d.from) && ACCOUNTS.includes(d.to),
  Z: d => typeof d.id === 'string' && typeof d.name === 'string' && (d.frame === undefined || (Array.isArray(d.frame) && d.frame.length === 3 && d.frame.every(Number.isFinite))),
  J: d => typeof d.id === 'string' && typeof d.to === 'string' && DATE_RE.test(d.out) && Array.isArray(d.who) && d.who.every(w => typeof w === 'string')
    && (d.load === undefined || (Array.isArray(d.goods) && d.goods.every(g => g && Array.isArray(g.lines) && g.lines.every(l => l && Number.isFinite(l.qty))) && (d.stub === true || Array.isArray(d.costs)))),
  F: d => typeof d.id === 'string' && /^[\w-]{10,100}$/.test(d.fileId) && typeof d.name === 'string' && FILE_MIMES.includes(d.mime) && SAFE_ID.test(d.for) && typeof d.type === 'string',
};
const DATE_RE = /^\d{4}-\d\d-\d\d$/;
const okRate = d => d.rate === undefined || (Number.isFinite(d.rate) && d.rate > 0);
// ids end up inside the app's pages: only plain ones are ever accepted (the sheet checks this too)
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
// what a Google Sheet script from before cash/bank moves can store
const OLD_SERVER_KINDS = ['E', 'R', 'P', 'L', 'S'];
const OUTDATED_MSG = 'The Google Sheet script needs updating before some new records (employees, files, days not worked …) can reach the sheet. Everything else is syncing; those are kept safe on this device.';
const NEWEST_SCRIPT = 34; // apps-script/Code.gs VERSION: admins are told when their sheet runs an older one
// What an older script still keeps on the phones: the version that first stores it. From NEEDED_SCRIPT on, everything goes
// up and a newer script only improves things — said quietly, never as a warning (owner, 23 Oct 2026: the message showed
// "needed" while everything worked).
const OPTIONAL_GAINS = [[21, 'it is safer when two phones change the same entry'], [24, 'questions reach your staff and theirs reach you'], [25, 'notifications reach phones'], [26, 'notification checks say what is wrong'], [27, 'notifications at any hour'], [28, 'salary cannot be marked paid without a payment'], [30, 'tasks reach the person they are given to'], [31, 'a payment is filled in from a screenshot or a photo of its slip'], [32, 'ID and visiting cards reach every phone that may make them'], [33, 'office managers see what is on the way and can count it'], [34, 'every change is saved in seconds instead of a minute']];
const NEEDED_SCRIPT = 23, SCRIPT_GAINS = [[16, 'regular payments, bank details, documents and invoices'], [19, 'the buying list, suppliers and trips'], [20, 'SSP changes and photos on detail lines'], [22, 'what you let an office manager see'], [23, 'the warehouse — stock, goods received, goods out and delivery notes']];
// what a record is, in a few words: messages about changes the sheet did not take say which ones
function recordLabel(id) {
  if (id === 'settings') return 'company settings';
  for (const [key, k] of Object.entries(SYNC_KEYS)) {
    const r = (S[key] || []).find(x => recId(key, x) === id);
    if (!r) continue;
    // why, as far as this phone can tell: the record is incomplete, or (a file) the sheet does not know its Drive file
    const why = !VALID[k](r) ? ` — its record is incomplete${k === 'F' && !r.fileId ? ' (no Drive file number)' : ''}` : k === 'F' ? ' — the sheet has no note of uploading its Drive file' : '';
    return `${k === 'F' ? `file "${r.name}"` : k === 'L' ? 'a Change Log line' : k === 'C' ? 'an approval request' : whatIs(k, r)} (${id})${why}`;
  }
  return id;
}
// The sheet refuses an admin's change only when the record itself is not right (never for the login), so an admin is
// told what it is, to pass on; anyone else is told it needs an admin.
const notAllowedMsg = ids => {
  const n = ids.length, list = ids.slice(0, 3).map(recordLabel).join('; ') + (n > 3 ? ` and ${n - 3} more` : '');
  return can('settings')
    ? `The Google Sheet did not accept ${n} change${n === 1 ? '' : 's'}: ${list}. ${n === 1 ? 'It is' : 'They are'} kept safe on this ${thisDevice()} — send a screenshot of this to whoever looks after the app.`
    : `${n} change${n === 1 ? ' is' : 's are'} not allowed for your login, so ${n === 1 ? 'it was' : 'they were'} not sent: ${list}. ${n === 1 ? 'It is' : 'They are'} kept safe on this ${thisDevice()} — ask an admin to sign in here to send ${n === 1 ? 'it' : 'them'}.`;
};
const SCRIPT_URL = `https://app.b-e-p-l.com/sheet-script.txt?v=${NEWEST_SCRIPT}`; // the sheet script, published next to the app (?v: never an older copy a phone kept)
let sync = { state: 'idle', at: '', err: '' }; // idle | syncing | ok | offline | error
let syncBusy = false, syncAgain = false, syncTimer = 0;

class SyncError extends Error {}
const newDev = () => Array.from(crypto.getRandomValues(new Uint8Array(3)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
const allIds = s => Object.values(KIND_KEY).flatMap(key => s[key].map(r => recId(key, r)));
const sheetOk = u => typeof u === 'string' && /^https:\/\/docs\.google\.com\//.test(u) ? u : '';
const validLinkUrl = u => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u) || /^http:\/\/(127\.0\.0\.1|localhost):\d+\/\w*$/.test(u);

/* invite links: <app address>#join=<web app link + company code> */
const b64u = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const appUrl = () => /^https?:$/.test(location.protocol) ? location.origin + location.pathname : APP_URL;
const inviteFromHash = () => (location.hash.match(/join=[\w-]+/) || [''])[0];
// Once the company has logins, invites carry only the web app link: each person signs in instead of using the company code.
const inviteCode = () => b64u(JSON.stringify(S.link.logins ? { u: S.link.u } : { u: S.link.u, k: S.link.k }));
const inviteLink = () => `${appUrl()}#join=${inviteCode()}`;
function decodeInvite(code) {
  try {
    const j = JSON.parse(unb64u(code));
    if (!validLinkUrl(j.u)) return null;
    if (j.k === undefined) return { u: j.u, k: '' };
    return typeof j.k === 'string' && j.k ? { u: j.u, k: j.k.toUpperCase() } : null;
  } catch { return null; }
}
// Find the invite in whatever was pasted: a whole chat message, the link pasted twice in a row,
// a link broken over several lines, or one a messaging app %-encoded.
function parseInvite(text) {
  let t = String(text || '').replace(/\s+/g, '');
  try { t = decodeURIComponent(t); } catch { /* not %-encoded: use as is */ }
  const codes = [...t.matchAll(/join=([\w-]+)/g)].map(m => m[1]);
  if (!codes.length && /^eyJ[\w-]{20,}$/.test(t)) codes.push(t); // just the code part
  for (const code of codes) {
    // a link pasted onto the end of another reads as "…codehttps": try without that tail
    for (const c of [code, code.replace(/(https?)+$/, '')]) { const link = decodeInvite(c); if (link) return link; }
  }
  return null;
}
function manualLink(f) {
  const u = (f.elements.url ? f.elements.url.value : '').trim(), k = (f.elements.key ? f.elements.key.value : '').trim().toUpperCase();
  const user = f.elements.username ? f.elements.username.value.trim() : '';
  return validLinkUrl(u) && (k || user) ? { u, k } : null; // with logins, the web app link + username is enough
}
function inviteHint(f) {
  const v = f.elements.invite.value.trim(), box = $('.invite-hint', f), link = parseInvite(v);
  const needLogin = !!link && !link.k;
  // an old kind of invite carries the company code: nothing to sign in with
  const fields = $('.loginfields', f); fields.hidden = !!link && !needLogin; $$('input', fields).forEach(i => { i.required = !fields.hidden; });
  box.className = 'invite-hint ' + (!v ? '' : link ? 'good' : 'bad');
  box.textContent = !v ? '' : link ? (needLogin ? '✓ Invite link OK — type your username and password.' : '✓ Invite link OK — tap Sign in.') : /join=/.test(v) ? '✗ This link is cut off or changed. Copy it again from the message, or use the web app link and code below.' : `✗ This is not an invite link. It starts with ${appUrl()}#join=`;
}

// Every request says who is asking: this phone's sign-in, or (no sign-in yet) the company code.
// Signing in, setting up logins and a computer waiting to be let in by a phone send their own details instead.
// device: what this phone or computer is called in the list of linked devices ("K7Q Chrome on Mac").
async function callServer(link, body) {
  const who = ['login', 'setup', 'linkWait'].includes(body.op) ? {} : signedIn() ? { token: session.token } : { key: link.k };
  // sees: 1 = this app knows what an office manager may be given (sheet script v22 sends it only then)
  const text = JSON.stringify({ device: `${S ? S.dev : ''} ${browserName()}`.trim(), ...body, ...who, sees: 1 }), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ((link.v || 2) < 34 || body.op === 'tidy' ? OLD_SCRIPT_MS : SYNC_TIMEOUT_MS) + text.length / SLOWEST_BPS * 1000);
  let res;
  // text/plain body = no CORS preflight, which Apps Script cannot answer
  try { res = await fetch(link.u, { method: 'POST', body: text, signal: ctl.signal }); }
  catch (e) { throw Object.assign(new Error('No internet'), { offline: true, timedOut: e.name === 'AbortError' }); }
  finally { clearTimeout(timer); }
  const j = await res.json().catch(() => null);
  if (!j) throw new SyncError('The Google Sheet did not answer. Check the web app link, and that "Who has access" is set to "Anyone".');
  if (!j.ok) throw Object.assign(new SyncError(j.error || 'Sync failed'), { code: j.code });
  // Google now and then answers a sync with the sheet's bare "ok" (doGet), which says nothing of what was sent: it all stays queued
  if (body.push && !Array.isArray(j.pull)) throw new SyncError('The Google Sheet gave half an answer. It will retry by itself.');
  return j;
}

// When a connection fails, find out why, so the message says what to fix.
const BLOCKED_MSG = 'The Google Sheet is blocking the app. In Apps Script click Deploy → Manage deployments → ✏️ (edit), set "Execute as: Me" and "Who has access: Anyone" (exactly "Anyone" — not "Anyone with Google account"), then click Deploy. If plain "Anyone" is not in the list, your company\'s Google admin has switched it off.';
const plainUrl = u => u.replace(/^https:\/\/script\.google\.com\/a\/macros\/[\w.-]+\/s\//, 'https://script.google.com/macros/s/');
async function answers(url) {
  try { const j = await (await fetch(url, { cache: 'no-store' })).json(); return !!j && j.app === 'company-accounts'; } catch { return false; }
}
async function hasInternet() {
  try { await fetch('https://www.gstatic.com/generate_204', { mode: 'no-cors', cache: 'no-store' }); return true; } catch { return false; }
}
async function whyUnreachable(link) {
  if (!await hasInternet()) return { msg: 'No internet. Connect to the internet and try again.' };
  if (await answers(link.u)) return { msg: 'The Google Sheet answered but could not save. In Apps Script paste the newest Code.gs, click Save, then Deploy → Manage deployments → ✏️ → Version: New version → Deploy.' };
  const alt = plainUrl(link.u);
  if (alt !== link.u && await answers(alt)) return { alt };
  return { msg: BLOCKED_MSG };
}
// First contact with a sheet: on failure explain why; company (Workspace) links get retried in their plain form.
async function firstContact(link, body = { since: 0, push: [] }) {
  try { return { link, res: await callServer(link, body) }; } catch (e) {
    if (!e.offline) throw e;
    const why = await whyUnreachable(link);
    if (!why.alt) throw new SyncError(why.msg);
    const plain = { ...link, u: why.alt };
    return { link: plain, res: await callServer(plain, body) };
  }
}

// A big backlog goes in batches: the sheet takes at most 200 records at once from logins other than admins.
// Records it refused last time go last, so they can never hold the others up.
const MAX_PUSH = 200;
let lastRefused = new Set();
function nextBatch() {
  const all = pendingRecords();
  return [...all.filter(p => !lastRefused.has(p.id)), ...all.filter(p => lastRefused.has(p.id))].slice(0, MAX_PUSH);
}
function pendingRecords() {
  const want = new Set(S.dirty), out = [];
  for (const [k, key] of Object.entries(KIND_KEY)) {
    for (const r of S[key]) { const id = recId(key, r); if (want.has(id)) out.push({ id, k, u: r.u || 0, d: r, ...(S.base && Number.isFinite(S.base[id]) ? { b: S.base[id] } : {}) }); }
  }
  if (want.has('settings')) out.push({ id: 'settings', k: 'S', u: S.settingsU || 0, d: { company: S.company, pass: S.pass } });
  return out;
}
function stampsNow() {
  const m = new Map([['settings', S.settingsU]]);
  for (const key of Object.values(KIND_KEY)) for (const r of S[key]) m.set(recId(key, r), r.u);
  return m;
}
// Merge records from the Google Sheet into this device. Returns true if anything changed.
// The sheet's copy of an entry this phone has not changed is always taken (it is newer by the sheet's order, whatever the
// clocks say: a copy once stamped in the future must not hide later ones). An entry changed here is replaced only by a
// later copy, or (force: id → the stamp sent) when the sheet says this phone's change lost and nothing was typed since.
function applyPull(pull, force = new Map()) {
  const mine = new Set(S.dirty || []);
  const next = {};
  let changed = false;
  for (const [k, key] of Object.entries(KIND_KEY)) {
    const recs = pull.filter(p => p.k === k && p.d && SAFE_ID.test(p.id) && VALID[k](p.d) && p.id === recId(key, p.d));
    if (!recs.length) continue;
    const list = [...S[key]], at = new Map(list.map((r, i) => [recId(key, r), i]));
    for (const p of recs) {
      const i = at.get(p.id);
      if (i === undefined) { at.set(p.id, list.length); list.push({ ...p.d, u: p.u }); changed = true; }
      else if (!mine.has(p.id) || p.u > (list[i].u || 0) || (force.has(p.id) && (list[i].u || 0) === force.get(p.id))) { list[i] = { ...p.d, u: p.u }; changed = true; }
    }
    next[key] = list;
  }
  // only admins (and phones without a login) receive the company password with the settings
  const s = pull.find(p => p.k === 'S' && p.d && (p.d.company || (p.d.pass && p.d.pass.hash)) && p.u > (S.settingsU || 0));
  if (s) { Object.assign(next, { company: String(s.d.company || S.company), settingsU: s.u }, s.d.pass && s.d.pass.hash ? { pass: s.d.pass } : {}); changed = true; }
  S = { ...S, ...next };
  return changed;
}

// A login without the money right (the office manager since script v11) must not keep money it received before: once
// the sheet stops sending it, everything not waiting to be sent leaves this phone and what it may see is fetched again.
// Since script v14 that includes expenses others entered, except payments to an employee or of a regular payment, and (v22)
// those an admin lets her see (seesEntry).
const notMine = (e, unsent) => e.uid !== session.user.id && !e.worker && !e.regular && !seesEntry(session.user.sees, e) && !unsent.has(e.id);
function dropMoney() {
  if (!signedIn() || can('money') || (S.link.v || 0) < 11) return false;
  const unsent = new Set(S.dirty);
  if (![...S.credits, ...S.transfers].some(r => !unsent.has(r.id)) && !S.projects.some(p => p.value)
    && !((S.link.v || 0) >= 14 && S.expenses.some(e => notMine(e, unsent)))) return false;
  S = { ...S, ...onlyUnsent(), link: { ...S.link, since: 0 } };
  save(); dropFileCopies(); render(); scheduleSync(0);
  return true;
}
function scheduleSync(ms = SYNC_DELAY_MS) { if (S && S.link) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms); } }
async function syncNow() {
  if (!S || !S.link) return;
  if (syncBusy || filesFirst()) { syncAgain = true; return; }
  syncBusy = true; sync = { ...sync, state: 'syncing' }; paintSync();
  const push = nextBatch();
  // the stamps of what goes now, kept until the sheet is known to have them: a copy of this device's own that comes back (the answer
  // was slow or got lost, and the entry was changed again meanwhile) is never taken for another phone's change (29 Dec 2026: links
  // made quickly one after the other were undone)
  if (push.length) { S = { ...S, sent: { ...(S.sent || {}), ...Object.fromEntries(push.map(p => [p.id, [...((S.sent || {})[p.id] || []), p.u].slice(-20)])) } }; save(); }
  try {
    const res = await callServer(S.link, { since: S.link.since || 0, push, later: 1 });
    if (!S.link) return; // disconnected while this was running
    // changes the sheet did not take (the entry changed on another phone first): named as this phone had them, then replaced
    // by the sheet's copy — unless they were edited again while this request ran (they go again, and are refused again)
    const older = new Set(res.older || []), copyOf = new Map((res.pull || []).map(p => [p.id, p.u])), own = new Map([...older].filter(id => ((S.sent || {})[id] || []).includes(copyOf.get(id))).map(id => [id, copyOf.get(id)]));
    const before = stampsNow(), lostIds = new Set([...older].filter(id => !own.has(id) && push.some(p => p.id === id && p.u === before.get(id))));
    const lostNow = [...lostIds].map(id => ({ id, what: recordLabel(id), at: stampSec() }));
    const changed = applyPull(res.pull || [], new Map([...lostIds].map(id => [id, before.get(id)]))) || !!(res.forget || []).length;
    if (changed) repairImportedMoves(); // a device on an old version may have sent mistaken expenses
    // a record edited while the request was running stays queued
    // records the sheet's script cannot store yet stay queued until it is updated
    // records this login may not change stay queued too, until an admin signs in on this phone
    const accepted = new Set(res.kinds || OLD_SERVER_KINDS), notAllowed = new Set(res.refused || []);
    const refused = new Set([...push.filter(p => !accepted.has(p.k)).map(p => p.id), ...notAllowed]);
    const sent = new Map(push.map(p => [p.id, p.u])), now = stampsNow(), was = S.link;
    S = { ...S, link: { ...S.link, since: res.seq, sheet: sheetOk(res.sheet) || (can('money') ? S.link.sheet : ''), v: res.version || 2, logins: !!(res.logins || S.link.logins), ...(res.rate > 0 ? { rate: res.rate } : {}), push: res.push || null }, dirty: S.dirty.filter(id => !lostIds.has(id) && (own.has(id) || refused.has(id) || !sent.has(id) || (now.get(id) || 0) !== sent.get(id))) };
    // sent: the next edit starts from the copy the sheet has now, and so does one made while this was on its way
    const has = new Map(push.filter(p => !refused.has(p.id) && !older.has(p.id)).map(p => [p.id, p.u])); (res.stamps || []).forEach(([id, su]) => { if (has.has(id) && Number.isFinite(su)) has.set(id, su); }); own.forEach((u, id) => has.set(id, u));
    const waiting = new Set(S.dirty), still = o => Object.entries(o || {}).filter(([id]) => waiting.has(id));
    S = { ...S, base: { ...Object.fromEntries(still(S.base)), ...Object.fromEntries([...has].filter(([id]) => waiting.has(id))) }, sent: Object.fromEntries(still(S.sent).map(([id, l]) => [id, has.has(id) ? [has.get(id)] : l])) };
    if (own.size) syncAgain = true; // it goes again at once, now from the right copy
    // entries an office manager may no longer see (moved to another project or place), a task given to somebody else: the old copies go, unless changed here
    const forget = new Set((res.forget || []).filter(id => !S.dirty.includes(id)));
    if (forget.size) S = { ...S, expenses: S.expenses.filter(e => !forget.has(e.id)), needs: S.needs.filter(n => !forget.has(n.id)), reports: S.reports.filter(h => !forget.has(h.task)), files: S.files.filter(f => !forget.has(f.for)) };
    if (res.me && signedIn()) saveSession({ ...session, user: res.me }); // a changed name shows at once; what she may see, before checking it
    if (dropMoney()) return; // this login may not hold the company's money: fetch again what it may see
    save();
    lastRefused = refused;
    if (notAllowed.size) resendRefused(notAllowed);
    // the time the sheet stored each copy at: taken in place of this phone's own stamp (its clock may be wrong), unless
    // the record changed again meanwhile
    const kindOf = new Map(push.map(p => [p.id, KIND_KEY[p.k]])), stamps = (res.stamps || []).filter(([id, su]) => kindOf.get(id) && Number.isFinite(su));
    if (stamps.length) { const next = {}; stamps.forEach(([id, su]) => { const key = kindOf.get(id); next[key] = (next[key] || S[key]).map(r => (recId(key, r) === id && r.u === sent.get(id) ? { ...r, u: su } : r)); }); S = { ...S, ...next }; save(); }
    // changes the sheet already had a newer copy of (changed on another phone): this phone now shows that copy, and says so
    // until it is read
    if (lostNow.length) { S = { ...S, lost: [...(S.lost || []), ...lostNow].slice(-20) }; save(); }
    if (S.dirty.some(id => !sent.has(id))) syncAgain = true; // more waiting than one batch: send the rest straight after
    sync = notAllowed.size ? { state: 'error', at: stampSec(), err: notAllowedMsg([...notAllowed]) }
      : refused.size ? { state: 'error', at: stampSec(), err: OUTDATED_MSG } : { state: 'ok', at: stampSec(), err: '' };
    if (res.tidy) tidyLater();
    if (changed) news(!was.since);
    if ((changed || was.logins !== S.link.logins || was.v !== S.link.v) && !typing()) render();
  } catch (e) {
    if (e.code === 'LOGIN' && S.link) return signedOutByServer(e.message);
    if (e.timedOut) { sync = { ...sync, state: 'error', err: `The Google Sheet is slow to answer just now. Everything is saved on this ${thisDevice()} and goes by itself.` }; syncAgain = true; }
    else sync = { ...sync, state: e.offline ? 'offline' : 'error', err: e.message };
  } finally {
    syncBusy = false; paintSync();
    if (syncAgain) { syncAgain = false; scheduleSync(); }
    if (sync.state === 'ok' || sync.state === 'error') { uploadFiles(); warmLetterhead(); }
  }
}
// the slow part (script v34: the sheet's readable tabs, the filing in Drive) is asked for once nothing is waiting: nobody waits for it
let tidyTimer = 0;
function tidyLater() { clearTimeout(tidyTimer); tidyTimer = setTimeout(() => { if (!S || !S.link) return; if (syncBusy || S.dirty.length) return tidyLater(); callServer(S.link, { op: 'tidy' }).catch(() => { /* the next sync asks again */ }); }, TIDY_AFTER_MS); }
const typing = () => { const a = document.activeElement; return !!a && $('#main').contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName); };

// what the sheet and this device know of each other, in plain words: [icon, colour, what, more]
function syncState() {
  const n = (S.dirty || []).length, waits = n ? `${plural(n, 'change')} waiting to be sent` : '';
  return {
    idle: ['tick', 'quiet', 'Connected', waits], syncing: ['loop', '', 'Syncing…', waits],
    ok: n ? ['clock', 'warn', waits, 'They go by themselves in a moment'] : ['tick', 'in', 'Up to date', `Last synced ${fmtTime(sync.at || stamp())}`],
    offline: ['belloff', 'warn', 'No internet', `Everything is saved on this ${thisDevice()}${n ? `, with ${waits}` : ''}. It syncs by itself when the internet is back.`],
    error: ['warn', 'out', 'Something needs a look', esc(sync.err)],
  }[sync.state];
}
function paintSync() {
  const c = $('#syncChip');
  if (!c || !S) return;
  const n = (S.dirty || []).length;
  c.hidden = !S.link;
  c.className = 'chip' + (sync.state === 'error' ? ' bad' : sync.state === 'offline' || n ? ' wait' : '');
  c.textContent = sync.state === 'syncing' ? '⟳ Syncing…' : sync.state === 'error' ? '⚠️ Sync problem' : n ? `⏳ ${n} to sync` : sync.state === 'ok' ? `✓ Synced ${fmtTime(sync.at)}` : '☁️ Connected';
  const card = $('#syncCard');
  if (card) card.outerHTML = syncCard();
}
function syncCard() {
  if (!S.link) return `<section id="syncCard"><h2 class="subh">Google Sheet</h2><div class="group"><div class="grow"><span class="ntile">${ico('chart')}</span><span class="gw"><b>Not connected</b><small>Connect the company Google Sheet so phones and computers share the same records. The app keeps working without internet.</small></span></div></div>
    <button class="btn primary under" data-act="connect">Connect to Google Sheet</button></section>`;
  const [ic, tone, what, more] = syncState(), v = S.link.v || 2, gains = list => esc(list.filter(([x]) => v < x).map(([, t]) => t).join(', '));
  return `<section id="syncCard"><h2 class="subh">Google Sheet</h2><div class="group">
    <div class="grow sync"><span class="ntile ${tone}">${ico(ic)}</span><span class="gw" role="status"><b>${what}</b>${more ? `<small>${more}</small>` : ''}</span><button class="btn small ghost" data-act="syncNow">Sync now</button></div>
    ${sync.err === OUTDATED_MSG ? setRow(['warn', 'Update the sheet script', 'Show me how', 'howUpdate'])
    : v < NEEDED_SCRIPT && can('settings') ? setRow(['warn', 'Update the sheet script', `It runs version ${v}; this app needs ${NEWEST_SCRIPT}. Until then ${gains(SCRIPT_GAINS)} stay on this ${thisDevice()}.`, 'howUpdate'])
      : v < NEWEST_SCRIPT && can('settings') ? setRow(['new', 'A newer sheet script is ready', `Version ${NEWEST_SCRIPT}; this sheet runs ${v}. With it ${gains(OPTIONAL_GAINS)}.`, 'howUpdate']) : ''}
    ${outbox.length ? `<details class="grow-more"><summary class="grow"><span class="ntile warn">${ico('clip')}</span><span class="gw"><b>${plural(outbox.length, 'file')} waiting to upload</b><small>${esc(uploadWhy())}</small></span>${chevron}</summary><ul class="waiting">${outbox.slice(0, 12).map(f => `<li>${esc(f.no || f.name)}${uploadFails.has(f.id) ? `: <span class="out-c">${esc(uploadFails.get(f.id))}</span>` : ''}</li>`).join('')}</ul>
      <button class="btn small ghost" data-act="retryUploads">Try again now</button></details>` : ''}
    ${S.link.sheet && can('money') ? `<a class="grow" href="${esc(S.link.sheet)}" target="_blank" rel="noopener"><span class="ntile in">${ico('list')}</span><span class="gw"><b>Open the Google Sheet</b><small>All records, in Google</small></span>${chevron}</a>` : ''}
    ${can('phones') ? setRow(['phone', 'Add a phone', 'Send someone the invite link', 'invite']) : ''}
    ${signedIn() ? '' : setRow(['no', `Disconnect this ${thisDevice()}`, 'It stops sharing records with the sheet', 'disconnect'])}</div></section>`;
}

function howUpdateSheet() {
  openSheet(`${head('Update the Google Sheet script')}
    <p class="hint">About 2 minutes, on a computer. Your records are safe while you do this.</p>
    <ol class="steps">
      <li>Open your company <b>Google Sheet</b> → menu <b>Extensions → Apps Script</b>.</li>
      <li>Open the new script: <a href="${SCRIPT_URL}" target="_blank" rel="noopener">new Code.gs</a>. Select all (<b>Ctrl+A</b>, Mac <b>Cmd+A</b>) and copy (<b>Ctrl+C</b> / <b>Cmd+C</b>).</li>
      <li>In Apps Script click inside the code, select all, press <b>Delete</b>, then paste (<b>Ctrl+V</b> / <b>Cmd+V</b>). Click <b>💾 Save</b>.</li>
      <li>Click the blue <b>Deploy</b> button → <b>Manage deployments</b> → the ✏️ <b>pencil</b>.</li>
      <li><b>Only the first time you update to version 4 or newer:</b> in the list at the top of Apps Script choose <b>allowFiles</b> and click <b>▶ Run</b>. Google asks for permission to use your Drive: <b>Review permissions</b> → the company account → <b>Advanced → Go to … (unsafe)</b> → <b>tick every box (Select all)</b> → <b>Continue</b> (it is your own script; without the Drive box, files can't be saved). This lets the app keep receipts, vouchers and photos in a private Drive folder.</li>
      <li><b>Only the first time you update to version 31 or newer</b> (it lets the app read screenshots and photos of slips): on the left of Apps Script, beside <b>Services</b>, click <b>＋</b>, choose <b>Drive API</b> (in the list under D) and click <b>Add</b>.</li>
      <li>Under <b>Version</b> choose <b>New version</b>. Leave “Execute as: Me” and “Who has access: Anyone”. Click <b>Deploy</b>.<br><em>Not “New deployment” — that makes a different link.</em></li>
      <li>Come back here and tap <b>Sync now</b>.</li>
    </ol>
    <p class="note">Check: open your web app link (ends in /exec) in a browser. After the update it shows <b>"version":${NEWEST_SCRIPT}</b>.</p>
    <button class="btn in" data-act="syncNow">Sync now</button>`);
}
function connectForm() {
  openSheet(`${head('Connect to Google Sheet')}
    <p class="hint">Do this once, on the main computer. The setup guide shows where to find these two things.</p>
    <form data-form="connect">
      <label class="fld"><span>Web app link</span><input name="url" required autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" autofocus></label>
      <label class="fld"><span>Company code</span><input name="key" required autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="From the “Read me” tab"></label>
      <p class="err"></p>
      <button class="btn in">Connect</button>
    </form>`);
}
async function doConnect(f) {
  const typed = { u: f.elements.url.value.trim(), k: f.elements.key.value.trim().toUpperCase() };
  if (!validLinkUrl(typed.u)) return formErr(f, 'url', /\/dev$/.test(typed.u) ? 'This is the test link (ends in /dev). Use the Web app URL from Deploy → Manage deployments — it ends in /exec.' : 'This is not a web app link. It starts with https://script.google.com/ and ends with /exec');
  $('.err', f).textContent = 'Connecting…';
  let link, res;
  try { ({ link, res } = await firstContact(typed)); }
  catch (e) { return formErr(f, null, e.message); }
  const theirs = (res.pull || []).find(p => p.k === 'S');
  if (theirs && !await sure(`This Google Sheet already has records for "${theirs.d.company}".\n\nAdd this device's entries to it?`, 'Add them')) return;
  // send everything this device has; the sheet keeps the newest copy of each record.
  // If the sheet already has a company, its name and password win.
  S = { ...S, link: { ...link, since: 0, sheet: sheetOk(res.sheet) }, dirty: [...allIds(S), ...(theirs ? [] : ['settings'])], settingsU: theirs ? 0 : S.settingsU };
  update({ log: logWith([['Connected', '—', 'This device was connected to the company Google Sheet']]) });
  closeSheet(); render(); toast('Connected ✓ Syncing now…');
  syncNow();
}
async function doJoin(f) {
  let link = parseInvite(f.elements.invite.value) || manualLink(f);
  if (!link) {
    if (f.elements.url.value.trim() || f.elements.key.value.trim()) return formErr(f, validLinkUrl(f.elements.url.value.trim()) ? 'key' : 'url', validLinkUrl(f.elements.url.value.trim()) ? 'Type the company code.' : 'The web app link starts with https://script.google.com/ and ends with /exec');
    return formErr(f, 'invite', f.elements.invite.value.trim() ? 'This invite link is cut off or changed. Copy it again from the message — or open “Join with the web app link and code” below.' : 'Paste the invite link first.');
  }
  const username = clean(f.elements.username.value), password = f.elements.password.value;
  if (!link.k || username) return joinSignedIn(f, link, username, password);
  $('.err', f).textContent = 'Joining…';
  let res;
  try { ({ link, res } = await firstContact(link)); }
  catch (e) {
    if (e.code === 'LOGIN') { $('.loginfields', f).hidden = false; return formErr(f, 'username', 'This company now uses logins. Type your username and password.'); }
    return formErr(f, null, /^No internet/.test(e.message) ? 'No internet. Joining needs internet once — try again when connected.' : e.message);
  }
  if (!(res.pull || []).some(p => p.k === 'S')) return formErr(f, null, 'That Google Sheet has no company yet. Connect the main computer first.');
  S = { v: 2, company: '', pass: null, ...noRecords(), kindsSeen: KINDS_SEEN, seq: {}, dev: newDev(), dirty: [], settingsU: 0, createdAt: stampSec(), lastBackup: null, link: { ...link, since: 0, sheet: sheetOk(res.sheet) } };
  applyPull(res.pull);
  S = { ...S, link: { ...S.link, since: res.seq } };
  save(); navigator.storage?.persist?.();
  repairImportedMoves();
  history.replaceState(null, '', location.pathname);
  sync = { state: 'ok', at: stampSec(), err: '' };
  tab = 'menu'; render(); toast(`Joined ${S.company} ✓`);
}
// a new phone joining a company that has logins: sign in, then load what this person may see
async function joinSignedIn(f, link, username, password) {
  $('.loginfields', f).hidden = false;
  if (!username || !password) return formErr(f, username ? 'password' : 'username', 'Type your username and password.');
  $('.err', f).textContent = 'Signing in…';
  const dev = newDev();
  let res;
  try { ({ link, res } = await firstContact(link, { op: 'login', username, password, device: `${dev} ${browserName()}` })); }
  catch (e) {
    const offline = /^No internet/.test(e.message);
    return formErr(f, offline ? null : 'password', offline ? 'No internet. Joining needs internet once — try again when connected.' : e.message);
  }
  await cameIn(res, { password, link, dev });
}
async function inviteSheet() {
  if (!await unlock('Enter the password to add a phone. The invite link gives access to the company records.')) return;
  openSheet(`${head('Add a phone')}
    <ol class="steps">
      <li>Send this link to the phone (WhatsApp or email).</li>
      <li>On the phone, open the link. <b>iPhone:</b> in Safari tap <b>Share → Add to Home Screen</b>. <b>Android:</b> in Chrome tap <b>Install</b> at the top (or ⋮ → <b>Install app</b>).</li>
      <li>Open <b>Accounts</b> from the home screen and tap <b>Join my company</b>. If the link is not filled in already, paste it.${S.link.logins ? ' Then type the username and password you gave them.' : ''}</li>
    </ol>
    <label class="fld"><span>Invite link</span><input id="inviteLink" readonly value="${esc(inviteLink())}"></label>
    <div class="two"><button class="btn in" data-act="copyInvite">Copy link</button>${navigator.share ? '<button class="btn ghost" data-act="shareInvite">Send…</button>' : ''}</div>
    <p class="note" style="margin-top:14px">${S.link.logins ? 'The link alone opens nothing: each person signs in with the login you gave them (👥 Logins).' : 'Anyone with this link can see and add company records. Only send it to your own staff.'}</p>`);
}
async function disconnect() {
  if (!await unlock('Enter the password to disconnect this device from the Google Sheet.')) return;
  const n = S.dirty.length;
  if (!await sure(`Stop syncing this device with the Google Sheet?${n ? `\n\n⚠️ ${n} change${n === 1 ? ' has' : 's have'} not reached the Google Sheet yet.` : ''}\n\nRecords stay on this device.`, 'Stop syncing', true)) return;
  clearTimeout(syncTimer);
  S = { ...S, link: null, dirty: [] }; save();
  sync = { state: 'idle', at: '', err: '' };
  render(); toast('Disconnected');
}
function migrate(s) {
  const dev = s.dev || newDev();
  const relearn = s.link && (s.kindsSeen || 1) < KINDS_SEEN;
  return { ...s, dev, ...Object.fromEntries(Object.keys(SYNC_KEYS).map(k => [k, s[k] || []])), dirty: s.dirty || [], settingsU: s.settingsU || 1, kindsSeen: KINDS_SEEN,
    link: relearn ? { ...s.link, since: 0 } : (s.link || null), log: s.log.map((l, i) => l.lid ? l : { ...l, lid: `L-${dev}-old${i}` }) };
}
