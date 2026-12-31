'use strict';
const APP_VERSION = '__VERSION__'; // filled in by tools/build.js
const KEY = 'company-accounts-v1';
const UNLOCK_MS = 5 * 60 * 1000;
const BACKUP_NAG_DAYS = 7;
// Money is in one of two places: cash in hand or the bank.
const ACCOUNTS = ['Cash', 'Bank'];
const ACCOUNT_ICON = { Cash: '💵', Bank: '🏦' };
// entries saved by older versions may say Card, Cheque or Mobile money
const accountOf = mode => (/^(bank|card|cheque|check)/i.test(String(mode || '')) ? 'Bank' : 'Cash');
const COLL = { E: 'expenses', R: 'credits', T: 'transfers' };
// Two separate money accounts. They are never added together: the rate moves too much.
const CURS = ['USD', 'SSP'];
const CUR_NAME = { USD: 'US Dollar', SSP: 'S. Sudan Pound' };
const SYM = { USD: '$', SSP: 'SSP ', '': '' }; // '' = not chosen yet (a new payment)
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const AT_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;

let S = load();
// 'menu' = the first page after signing in (Accounts, Employees); the bottom bar belongs to Accounts
let tab = 'menu', histKind = 'E', histQuery = '', histMonth = '';
const ACC_TABS = ['home', 'hist', 'proj', 'sheet'];
const WELCOME = 'Welcome';
let unlockedUntil = 0;

/* ---------- storage ---------- */
function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { say('⚠️ Could not save!\nYour browser storage may be full or blocked.\nOpen Settings and save a backup now.\n\n' + e.message); }
}
// Every change goes through here. Changed records get a fresh time stamp (u); when this device
// is connected to the Google Sheet they are also queued (dirty) for the next sync.
const SYNC_KEYS = { expenses: 'E', credits: 'R', projects: 'P', log: 'L', transfers: 'T', changes: 'C', workers: 'W', absences: 'A', files: 'F', regulars: 'G', banks: 'B', docs: 'V', clients: 'K', invoices: 'I', needs: 'N', reports: 'H', suppliers: 'U', trips: 'J', exchanges: 'X', stock: 'M', receipts: 'Y', stockOut: 'O', deliveries: 'D', questions: 'Q', cards: 'Z' };
const recId = (key, r) => key === 'log' ? r.lid : r.id;
// an empty list of every kind of record (a new company, a new phone, a sign-in that starts again)
const noRecords = () => Object.fromEntries(Object.keys(SYNC_KEYS).map(k => [k, []]));
// A new record made by a signed-in person also carries their login (uid); edits keep the original one.
function update(patch) {
  const now = Date.now(), dirty = new Set(S.dirty || []), stamped = {}, base = { ...(S.base || {}) };
  const uid = signedIn() ? { uid: session.user.id } : {};
  for (const key of Object.keys(SYNC_KEYS)) {
    if (!patch[key]) continue;
    const before = new Set(S[key]), was = new Map(S[key].map(r => [recId(key, r), r.u || 0]));
    stamped[key] = patch[key].map(r => {
      if (before.has(r)) return r;
      const id = recId(key, r);
      // the copy this edit started from (the first edit since the last sync): the sheet refuses it if the entry changed since
      if (was.has(id) && !dirty.has(id) && !(id in base)) base[id] = was.get(id);
      dirty.add(id);
      // newer than the copy it was made from, even when this phone's clock is behind: an edit or a delete is never
      // taken for an older copy and skipped by the sheet
      return { ...r, ...(was.has(id) ? {} : uid), u: Math.max(now, (was.get(id) || 0) + 1) };
    });
  }
  if ('company' in patch || 'pass' in patch) { dirty.add('settings'); stamped.settingsU = now; }
  const was = S;
  S = { ...S, ...patch, ...stamped, dirty: S.link ? [...dirty] : [], base: S.link ? base : {} };
  save(); scheduleSync();
  if (patch.expenses || patch.credits) cancelSigned(was); // an entry changed after its voucher was signed (files.js)
}

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
// seconds keep same-minute entries in the order they were made
const stampSec = (d = new Date()) => `${stamp(d)}:${pad(d.getSeconds())}`;
const clean = v => String(v ?? '').trim().replace(/\s+/g, ' ');
const live = a => a.filter(x => !x.deleted);
// money is summed in whole cents so 0.1 + 0.2 never drifts
const cents = n => Math.round(Number(n || 0) * 100);
const total = a => a.reduce((t, x) => t + cents(x.amount), 0) / 100;
const minus = (a, b) => (cents(a) - cents(b)) / 100;
const byCur = items => Object.fromEntries(CURS.map(c => [c, total(items.filter(x => x.cur === c))]));
const byAt = (a, b) => a.at.localeCompare(b.at) || (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id);
// The office manager's Accounts show only the expenses she entered (owner, 12 Oct 2026), and those an admin lets her see:
// some projects, places or people, or every payment (1 Nov 2026, seesEntry). An admin's other payments to employees (and
// regular payments) still reach her phone, for the Employees screens only.
const ownAccounts = () => signedIn() && !can('money') && can('staff');
const accountsE = () => (ownAccounts() ? live(S.expenses).filter(e => e.uid === session.user.id || seesEntry(session.user.sees, e)) : live(S.expenses));
const projName = id => id ? (S.projects.find(p => p.id === id)?.name || 'Unknown project') : 'General (no project)';
const fileSafe = s => s.replace(/[\\/:*?"<>|]+/g, '').trim() || 'Company';
const randHex = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const defCur = () => 'USD'; // never the last one used: a payment must not take the money of the one before it (right.js)
const lastCurIn = list => (live(list).sort(byAt).pop() || {}).cur || 'USD';

const [WHOLE, CENTS] = [0, 2].map(d => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: 2 })); // made once: making one is slow, a list needs hundreds
function money(n, cur) {
  const s = (n % 1 ? CENTS : WHOLE).format(Math.abs(n));
  return (n < 0 ? '−' : '') + SYM[cur] + s;
}
// "$1,200 · SSP 50,000" — only the currencies that have money in them
function sumText(items) {
  const parts = Object.entries(byCur(items)).filter(([, v]) => v).map(([c, v]) => money(v, c));
  return parts.length ? parts.join(' · ') : money(0, defCur());
}
function parseAmount(v) {
  const n = Number(String(v ?? '').replace(/[,\s$]/g, '').replace(/^SSP/i, ''));
  return Number.isFinite(n) && n > 0 && n < 1e12 ? Math.round(n * 100) / 100 : null;
}
// a count, a weight or a rate as typed: 0 or more, every decimal kept (parseAmount is for money: above 0, to the cent)
function parseNum(v) {
  const t = String(v ?? '').replace(/[,\s]/g, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? n : null;
}
function fmtTime(at) { const [h, m] = at.slice(11, 16).split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; }
function fmtDate(date) { const [y, m, d] = date.split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; }
function fmtDay(date) {
  if (date === stamp().slice(0, 10)) return 'Today';
  if (date === stamp(new Date(Date.now() - 864e5)).slice(0, 10)) return 'Yesterday';
  const [y, m, d] = date.split('-').map(Number);
  return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${fmtDate(date)}`;
}
const fmtWhen = at => `${fmtDay(at.slice(0, 10))}, ${fmtTime(at)}`;
const fmtAbs = at => `${fmtDate(at.slice(0, 10))}, ${fmtTime(at)}`;
const monthName = ym => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;

function nextIds(prefix, n, seq) {
  const start = seq[prefix] || 0;
  // the device code keeps ids unique when several phones add entries offline
  const list = Array.from({ length: n }, (_, i) => `${prefix}-${S.dev}-${String(start + i + 1).padStart(4, '0')}`);
  return [list, { ...seq, [prefix]: start + n }];
}
// (a private task leaves no line in the Change Log, which every admin reads: tasks.js)
const logWith = (entries, by = S.lastBy || '') => [...S.log, ...entries.filter(([, id]) => !(S.needs.find(n => n.id === id) || {}).priv).map(([action, id, text], i) => ({ lid: `L-${S.dev}-${Date.now().toString(36)}${i}`, at: stampSec(), action, id, text, by }))];

const LABELS = { cur: 'Money type', amount: 'Amount', paidTo: 'Paid to', reason: 'Reason', location: 'Location', project: 'Project', mode: 'Cash or bank', note: 'Note', at: 'Date', from: 'Moved', rate: 'SSP for 1 USD',
  to: 'Moved to', manualDate: 'Date set by hand', every: 'How often', first: 'First due', bank: 'Bank', accName: 'Account name', number: 'Account number', branch: 'Branch', swift: 'SWIFT code', title: 'Document', kind: 'Kind', owner: 'Belongs to', docNo: 'Document number', issued: 'Issued', expires: 'Expires', remind: 'Reminder (days before)', address: 'Address', tin: 'TIN', name: 'Name', phone: 'Phone', job: 'Job', site: 'Site', wage: 'Monthly wage', start: 'Started', idNo: 'ID number', status: 'Status', left: 'Left on', openingAmount: 'Before the app', openingNote: 'Note', clearedTo: 'Salary cleared up to', trip: 'Trip' };
function showVal(k, r) {
  const v = r[k];
  if (['amount', 'wage', 'openingAmount'].includes(k)) return v === undefined || v === '' ? '(empty)' : money(+v, r.cur);
  if (['start', 'left', 'clearedTo', 'first', 'issued', 'expires'].includes(k)) return v ? fmtDate(v) : '(empty)';
  if (k === 'kind' && DOC_KIND[v]) return DOC_KIND[v][1];
  if (k === 'every') return EVERY[v] || '(empty)';
  return k === 'project' ? projName(v) : k === 'at' ? fmtAbs(v) : k === 'mode' ? accountOf(v) : k === 'from' ? `${v} → ${v === 'Cash' ? 'Bank' : 'Cash'}` : k === 'rate' ? (v ? plain(+v) : '(empty)') : k === 'status' ? (v === 'left' ? 'Left' : 'Working') : k === 'manualDate' ? (v ? 'yes' : 'no') : (v || '(empty)');
}
// the same value in a box? An empty "before the app" and 0 are the same: "(empty) → $0" is no change
const sameVal = (k, a, b) => (k === 'openingAmount' ? (Number(a) || 0) === (Number(b) || 0) : String(a ?? '') === String(b ?? ''));
function diff(a, b) { return Object.keys(LABELS).filter(k => k in b && !sameVal(k, a[k], b[k])).map(k => `${LABELS[k]}: ${showVal(k, a)} → ${showVal(k, b)}`); }
function describe(k, r) {
  if (k === 'T') return `${money(r.amount, r.cur)} moved from ${r.from} to ${r.to}${r.note ? ' · ' + r.note : ''} · dated ${fmtAbs(r.at)}`;
  return k === 'E'
    ? `${money(r.amount, r.cur)} paid to ${r.paidTo} for ${r.reason}${r.location ? ' at ' + r.location : ''} · from ${accountOf(r.mode)} · ${projName(r.project)} · dated ${fmtAbs(r.at)}`
    : `${money(r.amount, r.cur)} received for ${projName(r.project)} · into ${accountOf(r.mode)}${r.note ? ' · ' + r.note : ''} · dated ${fmtAbs(r.at)}`;
}
function projStats(id) {
  const p = S.projects.find(x => x.id === id) || {};
  const recv = byCur(live(S.credits).filter(c => c.project === id));
  const spent = byCur(live(S.expenses).filter(e => e.project === id));
  const bal = Object.fromEntries(CURS.map(c => [c, minus(recv[c], spent[c])]));
  const value = p.value || 0, vc = p.valueCur || 'USD';
  const curs = CURS.filter(c => recv[c] || spent[c] || (value && c === vc));
  return { recv, spent, bal, value, vc, curs: curs.length ? curs : [vc], pending: value ? Math.max(0, minus(value, recv[vc])) : 0, pct: value ? Math.min(100, recv[vc] / value * 100) : 0 };
}

/* ---------- password ---------- */
async function hashPw(pw, salt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + pw));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const isUnlocked = () => Date.now() < unlockedUntil;
// fresh = ask for the password itself even if unlocked a moment ago (e.g. before choosing a new code).
// Signed in with a code: the code pad (or Face ID); otherwise your password, or the company password before logins.
function unlock(why, fresh) {
  if (locked()) return Promise.resolve(false);
  if (isUnlocked() && !fresh) return Promise.resolve(true);
  const opened = () => { unlockedUntil = Date.now() + UNLOCK_MS; renderLock(); return true; };
  if (!fresh && quick()) return pinPrompt({ why: why.replace('Enter the password', 'Enter your code') }).then(ok => ok && opened());
  return new Promise(resolve => {
    const d = $('#pw'), check = async pw => (signedIn() ? passwordOk(pw) : !!S.pass && await hashPw(pw, S.pass.salt) === S.pass.hash);
    $('#pwWhy').textContent = signedIn() ? why.replace('the password', 'your password') : why;
    $('#pwIn').value = ''; $('#pwErr').textContent = ''; $('#pwIn').placeholder = signedIn() ? 'Your password' : 'Password';
    $('#pwUser').value = signedIn() ? session.user.username : S.company; $('.lockic', d).innerHTML = ico('lock'); // whose password: the browser fills the right one
    d.returnValue = '';
    d.showModal(); $('#pwIn').focus();
    $('#pwCancel').onclick = () => d.close();
    $('#pwForm').onsubmit = async e => {
      e.preventDefault();
      const err = await check($('#pwIn').value).then(ok => (ok ? '' : 'Wrong password. Try again.'), passwordErr);
      if (!d.open) return;
      if (!err && !locked()) { d.close('ok'); resolve(opened()); }
      else {
        $('#pwErr').textContent = err;
        $('#pwIn').select(); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
      }
    };
    d.onclose = () => { if (d.returnValue !== 'ok') resolve(false); };
  });
}
function renderLock() { const p = $('#lockPill'); if (p) p.hidden = !isUnlocked(); }

/* ---------- ui bits ---------- */
// act: [label, what it does] — an Undo, for as long as the message stays
function toast(msg, act) {
  const t = $('#toast'), good = /✓/.test(msg);
  t.innerHTML = `${good ? ico('tick', 'ok') : ''}<span>${esc(msg.replace(/ ?✓/g, ''))}</span>${act ? `<button type="button">${esc(act[0])}</button>` : ''}`;
  if (act) $('button', t).onclick = () => { t.classList.remove('show'); act[1](); };
  t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), act ? 8000 : 2800);
}
// here = how to redraw the sheet on screen (after a file is added); back = the sheet to return to when the one
// on top closes: an entry opened from a project or an employee goes back there after it is edited or closed.
let here = null, back = null;
function openSheet(html) {
  const d = $('#sheet'), from = d.open && here ? { fn: here, key: sheetKey(), y: d.scrollTop } : null, first = !d.open; $('#sheetIn').classList.toggle('handoff', !first && !!$('.skel', d)); $('#sheetIn').innerHTML = html;
  if (first) { back = null; d.showModal(); lockOnTop(); }
  noteSheet(from, first);
  here = null; sheetTyped = false; noteSteps();
  d.scrollTop = 0;
  ($('[autofocus]', d) || d).focus(); // the sheet itself (a ring round × looked like a mistake on iPhones); keyboard users go on from there
}
// a sheet others can return to: call right after drawing it
function comeBack(fn) { here = back = fn; }
function closeSheet() {
  const to = back;
  if (to && to !== here && $('#sheet').open && to() !== false) return;
  closeAll();
  if (tab === 'tasks' && render.tab === tab) render(); // what was opened over the page may have changed what it shows
}
function closeAll() { back = here = null; $('#sheet').close(); }
const reopenHere = () => { if ($('#sheet').open) { if (here) here(); } else if (tab === 'tasks') render(); };
const head = (title, tone = '', sub = '') => `<div class="sh-head ${tone ? 'tone-' + tone : ''}"><div><h2>${esc(title)}</h2>${sub ? `<small>${esc(sub)}</small>` : ''}</div><button type="button" class="close" data-act="close" aria-label="Close">×</button></div>`;
const empty = (title, text) => `<div class="card empty"><strong>${title}</strong>${text}</div>`;
function formErr(f, name, msg) {
  const el = name && f.elements[name];
  if (el && el.classList) { el.classList.add('bad'); el.focus(); }
  $('.err', f).textContent = msg;
}
const formCur = f => (f && f.elements.cur ? f.elements.cur.value : defCur());

function suggestions(field) {
  const seen = new Set(), out = [];
  for (const e of [...S.credits, ...S.expenses].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))) {
    const v = clean(e[field]);
    if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
    if (out.length >= 80) break;
  }
  return out;
}
const datalists = () => ['paidTo', 'reason', 'location', 'by'].map(f => `<datalist id="dl-${f}">${suggestions(f).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`).join('');
const textField = (name, label, ph, val, req = true) => `<label class="fld"><span>${label}${req ? '' : ' <em>(optional)</em>'}</span><input name="${name}" placeholder="${ph}" value="${esc(val)}" ${['paidTo', 'reason', 'location'].includes(name) ? `list="dl-${name}"` : ''} autocomplete="off" maxlength="160" ${req ? 'required' : ''}></label>`;
const curChips = (cur, label = 'Money type') => `<div class="fld cur-fld"><span>${label}</span><div class="curseg">${CURS.map(c => `<label><input type="radio" name="cur" value="${esc(c)}" ${c === cur ? 'checked' : ''}><span><b>${c}</b><small>${CUR_NAME[c]}</small></span></label>`).join('')}</div></div>`;
const bigSay = (n, cur) => (Math.abs(n || 0) < 1000 ? '' : money(n, cur)); // the amount written out with its commas: a help from a thousand up
const amountField = (val, cur, name = 'amount', label = 'Amount', req = true, focus = req && !val) => `<label class="fld"><span>${label}${req ? '' : ' <em>(optional)</em>'}</span><div class="amt-in"><b class="cur-sym">${SYM[cur].trim()}</b><input name="${name}" inputmode="decimal" placeholder="0" value="${esc(val || '')}" autocomplete="off" ${req ? 'required' : ''} ${focus ? 'autofocus' : ''}></div><small class="amt-preview">${bigSay(+val, cur)}</small></label>`;
// Every SSP entry states that day's rate (SSP for 1 US dollar), so its dollar value is known later.
const rateField = (cur, rate) => `<label class="fld ratef" ${cur === 'SSP' ? '' : 'hidden'}><span>SSP for 1 USD <em>(today's rate)</em></span><input name="rate" inputmode="decimal" placeholder="e.g. 4500" value="${esc(rate || rateNow() || '')}" autocomplete="off" ${cur === 'SSP' ? 'required' : ''}><small class="amt-preview rate-usd"></small></label>`;
// the rate typed in a form: undefined for USD, null when SSP and missing or wrong
const rateFrom = (f, cur) => (cur === 'SSP' ? parseAmount(f.elements.rate && f.elements.rate.value) : undefined);
const RATE_ERR = 'Type how many SSP make 1 US dollar today, like 4500';
const byField = () => (signedIn()
  ? `<input type="hidden" name="by" value="${esc(myName())}"><p class="muted">Entered by <b>${esc(myName())}</b></p>`
  : `<label class="fld"><span>Your name <em>(who is entering this)</em></span><input name="by" placeholder="Type your name" value="${esc(S.lastBy || '')}" list="dl-by" autocomplete="off" maxlength="60" required></label>`);
// who confirms a delete: the signed-in person, or a typed name on phones without logins
async function confirmBy(text, ok = 'Delete') {
  if (signedIn()) return await sure(text, ok, true) ? myName() : '';
  return clean(await askText(`${text}\n\nType your name to confirm:`, S.lastBy || '', ok));
}
const accountChips = (cur, label) => `<div class="fld"><span>${label}</span><div class="curseg">${ACCOUNTS.map(a => `<label><input type="radio" name="mode" value="${esc(a)}" ${a === accountOf(cur) ? 'checked' : ''}><span><b>${ACCOUNT_ICON[a]} ${a}</b><small>${a === 'Cash' ? 'Cash in hand' : 'Bank account'}</small></span></label>`).join('')}</div></div>`;
function projectSelect(cur, optional) {
  if (!can('projects')) return '<input type="hidden" name="project" value="">';
  const ps = S.projects.filter(p => !p.deleted);
  const isNew = !optional && (!ps.length || cur === '__new');
  return `<label class="fld"><span>Project${optional ? ' <em>(optional)</em>' : ''}</span><select name="project">
    ${optional ? `<option value="">No project — general</option>` : ''}
    ${ps.map(p => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
    ${optional ? '' : `<option value="__new" ${isNew ? 'selected' : ''}>＋ New project…</option>`}
  </select></label>
  ${optional ? '' : `<label class="fld newp" ${isNew ? '' : 'hidden'}><span>New project name</span><input name="newProject" placeholder="e.g. Warehouse — Juba" maxlength="80"></label>`}`;
}
function whenField(at, editable) {
  if (editable) return `<label class="fld"><span>Date &amp; time</span><input type="datetime-local" name="at" value="${esc(at)}" required></label>`;
  return `<div class="fld"><span>Date &amp; time</span><div class="when"><div><b>${fmtWhen(stamp())}</b><small>Set automatically</small></div>${can('date') ? '<button type="button" class="btn small ghost" data-act="unlockDate">🔒 Change</button>' : ''}</div></div>`;
}

/* ---------- views ---------- */
// how far down a page is, and in History which payment is at the top: the days out of sight have only a guessed height (home.css),
// and a sync may have put new payments above it
const PLACE_TOP = 140;
function placeNow() {
  const y = scrollY, below = x => x.getBoundingClientRect().bottom > PLACE_TOP;
  const list = y > 0 && render.tab === 'hist' && $$('#main .day + .list').find(below), row = list && [...list.children].find(below);
  return row && row.dataset.id ? { y, id: row.dataset.id, top: row.getBoundingClientRect().top } : { y };
}
function toPlace(p) {
  scrollTo(0, p.y);
  const main = $('#main'), row = p.id && $(`#main .row[data-id="${CSS.escape(p.id)}"]`), enters = main.classList.contains('enter');
  if (!row) return;
  main.classList.remove('enter'); // measured where it will stand, not where it comes in from
  for (let i = 0; i < 2; i++) scrollTo(0, scrollY + row.getBoundingClientRect().top - p.top); // twice: coming near, the days get their true height
  main.classList.toggle('enter', enters);
}
function render() {
  const main = $('#main'), place = placeNow();
  const ready = !!S;
  $('#hdr').hidden = $('#tabs').hidden = !ready;
  document.body.classList.toggle('desk', ready && !mustSignIn() && isDesk()); // the side bar only once the app itself is shown
  document.body.classList.toggle('rail', ready && !mustSignIn() && isRail());
  if (!ready || mustSignIn()) $('#side').hidden = true;
  if (!ready) { main.innerHTML = viewSetup(); $('[autofocus]', main)?.focus(); qrStart(); return; }
  if (mustSignIn()) { $('#hdr').hidden = $('#tabs').hidden = true; main.innerHTML = viewSignIn(); $('[autofocus]', main)?.focus(); qrStart(); return; }
  if ((tab === 'proj' && !can('projects')) || ((tab === 'staff' || tab === 'menu' || tab === 'stock') && !can('staff'))) tab = 'home'; // one section only: no menu
  if (tab === 'tasks' && !seesTasks()) tab = can('staff') ? 'menu' : 'home';
  const inTask = tab === 'tasks' && !!taskView.id && !isDesk(); // one task on a phone: back goes to the list
  $('#tabs').hidden = !ACC_TABS.includes(tab) && !(tab === 'tasks' && !can('staff'));
  const bk = $('#menuBtn'); bk.hidden = !inTask && (tab === 'menu' || !can('staff')); bk.dataset.act = inTask ? 'tasks' : 'tab'; bk.setAttribute('aria-label', inTask ? 'Back to all tasks' : 'Back to the menu'); bk.title = inTask ? 'All tasks' : 'Menu';
  $('#tabs [data-tab=proj]').hidden = !can('projects');
  $('#whoChip').hidden = !signedIn();
  $('#whoChip').textContent = signedIn() ? initials(session.user.name) : ''; $('#whoChip').setAttribute('aria-label', signedIn() ? `My account: ${session.user.name}` : '');
  // the company's logo where its name would be; inside a section, the section's name
  const pageName = PAGE_NAME[tab];
  $('#coName').innerHTML = isDesk() ? pageName : tab === 'menu' || !can('staff') ? `<img class="co-logo" src="logo-wide.png" alt="${esc(S.company)}">` : pageName; // a desktop has the logo in its side bar
  main.dataset.tab = tab;
  $('#todayDate').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $$('#tabs [data-tab]').forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'); });
  noteLaunch(); // which app file opened the app, a tapped notification (before drawing: the banners depend on it)
  if (tab !== render.tab) noteTrail(render.tab, tab, place);
  if (render.tab === 'tasks') keepTasks();
  const figs = tab === render.tab ? figsIn(main) : [];
  main.innerHTML = { tasks: viewTasks, menu: viewMenu, home: viewHome, hist: viewHistory, proj: viewProjects, staff: viewStaff, sheet: viewSheet, stock: viewStock }[tab]();
  if (tab === 'tasks') tasksDrawn();
  if (tab === render.tab && place.y) toPlace(place); // redrawn after an edit: stay where you were
  rollFigs(main, figs);
  main.classList.toggle('enter', tab !== render.tab); // a new page comes in softly; the same page redrawn just changes
  if (tab === 'staff' || tab === 'stock') loadThumbs();
  if (tab === 'sheet') paintBrandThumbs();
  render.tab = tab;
  renderLock(); paintSync(); paintBell(); paintSide(); noteSteps(); greet();
}

let setupMode = ''; // '' = decide when drawn: an invite link in the address opens 'join'
const isPhone = () => matchMedia('(pointer: coarse)').matches; // worked with a finger: a phone, and an iPad too
// Safari on an iPad says it is a Mac: a Mac has no touch screen
const isIPad = /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const APP_LOGO = `<img class="logo" src="icon-192.png" alt="" width="64" height="64">`; // the company's mark (tools/make-icons.py)
const WIDE_LOGO = `<img class="wide-logo" src="logo-wide.png" alt="Brookfield Enterprises Limited" width="441" height="180">`; // mark and name
function viewSetup() {
  const inv = parseInvite(inviteFromHash());
  if (setupMode === 'new') return `<section class="gate card"><div class="gate-main">${APP_LOGO}
    <h1>New company</h1>
    <p class="lead">Set up your company accounts. It takes 30 seconds.</p>
    <form data-form="setup">
      <label class="fld"><span>Company name</span><input name="company" required maxlength="80" placeholder="e.g. ABC Constructions" autocomplete="organization" autofocus></label>
      ${pwField('pw', 'Create a password', 'new-password', 'minlength="4" placeholder="At least 4 characters"')}
      ${pwField('pw2', 'Type the password again', 'new-password', 'minlength="4"')}
      <p class="note">${ico('key')} The password is needed to <b>edit</b> or <b>delete</b> entries, and to add entries with an <b>old date</b>. Anyone can add new entries. <b>Write it down: it can't be recovered.</b></p>
      <p class="err" role="alert"></p>
      <button class="btn primary">Start</button>
    </form>
    <p class="center"><button class="link" data-act="setupMode" data-mode="join">Back</button></p></div></section>`;
  return `<section class="gate card"><div class="gate-main">${WIDE_LOGO}
    <h1>${WELCOME}</h1>
    <p class="lead">${inv ? 'Your invite link is in. Sign in with the username and password your admin gave you.' : 'Open the invite link you were sent, or paste it here. Then sign in with the username and password your admin gave you.'}</p>
    ${linkHint()}${isPhone() && !isInstalled() ? `<button class="gate-tip" data-act="installApp"><span class="ntile">${ico(deviceIcon())}</span><span><b>First put Brookfield on your home screen</b><small>Then sign in there, once</small></span></button>` : ''}
    <form data-form="join" method="post">
      ${inv ? `<input type="hidden" name="invite" value="${esc(location.href)}"><p class="invite-hint" hidden></p>`
    : `<label class="fld"><span>Invite link</span><input name="invite" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste the link here" value="${esc(inviteFromHash() ? location.href : '')}" autofocus></label>
      <p class="invite-hint" role="status"></p>`}
      <div class="loginfields">${signInFields(!!inv)}</div>
      <p class="err" role="alert"></p>
      <button class="btn primary">Sign in</button>
      <details class="manual"><summary>Other ways to start</summary>
        <p class="muted">With the web app link and code of the Google Sheet:</p>
        <label class="fld"><span>Web app link</span><input name="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec"></label>
        <label class="fld"><span>Company code</span><input name="key" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="From the “Read me” tab"></label>
        <div class="stack"><button type="button" class="btn ghost" data-act="restore">Restore a backup file</button><button type="button" class="btn ghost" data-act="setupMode" data-mode="new">Start a new company</button></div>
      </details>
    </form>
    <input type="file" id="restoreFile" accept=".json,application/json" hidden>
  </div>${qrPanel()}</section>`;
}

// Cash and bank balance for each currency. A move between them changes both, never the total.
function balances() {
  const b = Object.fromEntries(CURS.map(c => [c, { Cash: 0, Bank: 0 }]));
  live(S.credits).forEach(x => { b[x.cur][accountOf(x.mode)] += cents(x.amount); });
  live(S.expenses).forEach(x => { b[x.cur][accountOf(x.mode)] -= cents(x.amount); });
  live(S.transfers).forEach(x => { b[x.cur][x.from] -= cents(x.amount); b[x.cur][x.to] += cents(x.amount); });
  live(S.exchanges).forEach(x => { b.USD[x.from] -= cents(x.usd); b.SSP[x.to] += cents(x.ssp); }); // dollars changed into SSP (ssp.js)
  return Object.fromEntries(CURS.map(c => [c, { Cash: b[c].Cash / 100, Bank: b[c].Bank / 100, Total: (b[c].Cash + b[c].Bank) / 100 }]));
}
const plain = n => (n < 0 ? '−' : '') + (n % 1 ? CENTS : WHOLE).format(Math.abs(n));

// what a payment is, as an icon: [icon, its colour]
function kindTile(x, k) {
  if (k === 'T') return ['swap', ''];
  if (k === 'R') return ['in', 'in'];
  return [x.worker ? 'person' : isWage(x) ? 'worker' : looksLikeChange(x) ? 'swap' : x.advance || x.from ? 'shop' : x.regular ? 'loop' : x.imp ? 'ship' : x.dn ? 'truck' : x.need ? 'cart' : x.trip ? 'plane' : 'receipt', 'quiet'];
}
const moved = x => `${x.from} to ${x.to.toLowerCase()}`;
const paidWho = x => (/^not recorded$/i.test(x.paidTo) ? '' : x.paidTo);
// a long reference does not take a list over: cut after a whole word, and in full on the entry itself
const clip = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/[\s·,]+\S*$/, '')}…` : t);
// One entry in a list: who, what for, how much. The quiet words after it say which account, who entered it and (outside a day's
// group) the day; coloured tags are kept for what someone must still do.
function itemRow(x, k, showDate, inProject) {
  const isE = k === 'E', [icon, tone] = kindTile(x, k), acct = accountOf(x.mode);
  const title = isE ? paidWho(x) || x.reason : k === 'R' ? (inProject ? x.note || 'Money received' : projName(x.project)) : moved(x);
  const why = isE ? [paidWho(x) && clip(x.reason, 56), x.location] : [!inProject && clip(x.note || '', 56)];
  const how = [k !== 'T' && acct, showDate && dayShort(x.at.slice(0, 10)), x.by && firstName(x.by), x.editedAt && 'edited', x.manualDate && 'date set'];
  const tags = (waitingFor(x.id).length ? '<i class="tag warn">Change waiting</i>' : '') + (k !== 'T' && needsNewPaper(x.id) ? `<i class="tag bad">New ${isE ? (x.pay ? 'slip' : 'voucher') : 'receipt'} needed</i>` : '') + (isE ? advanceTag(x) : '');
  const text = l => l.filter(Boolean).map(esc).join(' · ');
  return `<button class="row item ${{ E: 'out', R: 'in', T: 'move' }[k]}" data-act="open" data-kind="${k}" data-id="${esc(x.id)}">
    <span class="ntile ${tone}">${ico(icon)}</span>
    <span class="main"><span class="t"><span class="tt">${esc(clip(String(title || ''), 38))}</span>${tags}</span><span class="s">${text(why) ? `<span class="why">${text(why)}</span>` : ''}<span class="how">${text(how)}</span></span></span>
    <span class="amt">${k === 'R' ? '+' : ''}${money(x.amount, x.cur)}</span></button>`;
}
// entries under their day; of = the entry inside an item, sum = the day's total beside its name
function dayGroups(items, draw, of = x => x, sum) {
  const groups = new Map();
  items.forEach(x => { const d = of(x).at.slice(0, 10); (groups.get(d) || groups.set(d, []).get(d)).push(x); });
  return [...groups].map(([d, xs]) => `<div class="day"><span>${fmtDay(d).replace(` ${today().slice(0, 4)}`, '')}</span>${sum ? `<span>${noBreak(sumText(xs.map(of)))}</span>` : ''}</div><div class="card list" style="--n:${xs.length}">${xs.map(draw).join('')}</div>`).join('');
}

const histList = () => (histKind === 'E' ? accountsE() : live(S[COLL[histKind]]));
const HIST_NAME = { E: 'Paid out', R: 'Received', T: 'Moved' };
function viewHistory() {
  if (!can('money')) histKind = 'E';
  const months = [...new Set(histList().map(x => x.at.slice(0, 7)))].sort().reverse();
  return `<div class="seg" role="tablist" ${can('money') ? '' : 'hidden'}>
      ${Object.entries(HIST_NAME).map(([k, label]) => `<button data-act="hist" data-k="${k}" class="${histKind === k ? 'on' : ''}" role="tab" aria-selected="${histKind === k}">${label}</button>`).join('')}
    </div>
    <div class="hist-bar">
      <label class="hist-q">${ico('search')}<input type="search" id="q" placeholder="Search" value="${esc(histQuery)}" aria-label="Search by name, reason, place, amount or person" enterkeyhint="search" autocomplete="off"></label>
      <select id="month" aria-label="Month"><option value="">All time</option>${months.map(m => `<option value="${esc(m)}" ${m === histMonth ? 'selected' : ''}>${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}</option>`).join('')}</select>
    </div>
    <div id="histRes">${histResults()}</div>`;
}
function histResults() {
  const q = histQuery.trim().toLowerCase();
  const items = histList()
    .filter(x => !histMonth || x.at.startsWith(histMonth))
    .filter(x => !q || [x.id, x.paidTo, x.reason, x.location, x.note, x.project && projName(x.project), x.mode && accountOf(x.mode), x.from, x.to, x.amount, x.by, x.cur].join(' ').toLowerCase().includes(q))
    .sort((a, b) => byAt(b, a));
  if (!items.length) return `<div class="hist-none">${empty(q || histMonth ? 'Nothing found' : 'No entries yet', q || histMonth ? 'Try another word or month.' : 'What you add shows here.')}</div>`;
  const about = histKind === 'T' ? '' : aboutUsd(items), sums = Object.entries(byCur(items)).filter(([, v]) => v);
  return `<div class="hist-sum"><p>${HIST_NAME[histKind]}${histMonth ? ` in ${monthName(histMonth)}` : ''} · ${plural(items.length, 'entry', 'entries')}</p>
      <div class="hist-figs">${sums.map(([c, v]) => bigFig(v, c)).join('')}</div>${about ? `<p>${sums.length > 1 ? `${about} in all` : about}</p>` : ''}</div>
    ${dayGroups(items, x => itemRow(x, histKind, false), x => x, true)}`;
}

/* a project: how much of its value came in, then what was spent and what is left */
const projBar = s => (s.value ? `<div class="pj-top"><b>${money(s.recv[s.vc], s.vc)}</b><span>of ${money(s.value, s.vc)}</span><em>${Math.round(s.pct)}%</em></div>
    <div class="bar" role="img" aria-label="${Math.round(s.pct)}% received"><i style="transform:scaleX(${(s.pct / 100).toFixed(4)})"></i></div>` : '');
const projLines = s => `<dl class="pj-lines">${[!s.value || s.curs.length > 1 ? ['Received', s.recv] : ['Still to come', { [s.vc]: s.pending }, [s.vc]], ...(s.value && s.curs.length > 1 ? [['Still to come', { [s.vc]: s.pending }, [s.vc]]] : []), ['Spent', s.spent], ['Left', s.bal]]
  .map(([t, v, curs]) => `<div><dt>${t}</dt><dd>${(curs || s.curs).map(c => `<b class="${t === 'Left' && v[c] < 0 ? 'out-c' : ''}">${money(v[c], c)}</b>`).join('')}</dd></div>`).join('')}</dl>`;
function viewProjects() {
  const ps = S.projects.filter(p => !p.deleted);
  const general = live(S.expenses).filter(e => !e.project);
  return `<div class="sec-head"><h2 class="sec quiet">${ps.length ? plural(ps.length, 'project') : ''}</h2><button class="btn small primary" data-act="addProject">${ico('plus')} New project</button></div>
    ${ps.length ? `<div class="projs">${ps.map(projCard).join('')}</div>` : empty('No projects yet', 'Add a project, then record the money you receive for it.')}
    ${general.length ? `<div class="card pj-general"><span>Spent without a project</span><b>${noBreak(sumText(general))}</b></div>` : ''}`;
}
function projCard(p) {
  const s = projStats(p.id);
  return `<button class="card proj" data-act="openProject" data-id="${esc(p.id)}"><span class="pj-name">${esc(p.name)}</span>${projBar(s)}${projLines(s)}</button>`;
}

// Settings like a phone's own: rows in groups, each says what it is now and opens the sheet that changes it (owner, 23 Dec 2026)
const chevron = '<i class="go" aria-hidden="true"></i>';
const setRow = ([ic, title, sub, act, end = '']) => {
  const inside = `${ic[0] === '<' ? ic : `<span class="ntile">${ico(ic)}</span>`}<span class="gw"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${end}`;
  return act ? `<button class="grow" data-act="${act}">${inside}${chevron}</button>` : `<div class="grow">${inside}</div>`;
};
const setGroup = (title, rows, foot = '') => { const l = rows.filter(Boolean); return l.length ? `<section>${title ? `<h2 class="subh">${title}</h2>` : ''}<div class="group">${l.map(setRow).join('')}</div>${foot}</section>` : ''; };
const brandTile = (kind, ic) => `<span class="ntile brandthumb" data-brand="${kind}">${ico(ic)}</span>`, notYet = t => `<span class="todo">${t}</span>`;
// the text size (owner, 27 Dec 2026): on this device only, for whoever uses it; the styles multiply every reading size by --fs (build.js)
const TEXT_KEY = 'text-size', TEXT_SIZES = [['1', 'Default'], ['1.15', 'Large'], ['1.3', 'Larger']];
const textSize = () => { try { const v = localStorage.getItem(TEXT_KEY); return TEXT_SIZES.some(([n]) => n === v) ? v : '1'; } catch { return '1'; } };
const showTextSize = v => { const h = document.documentElement; h.style.setProperty('--fs', v); h.classList.toggle('big-text', +v > 1); };
const setTextSize = v => { showTextSize(v); try { localStorage.setItem(TEXT_KEY, v); } catch { /* this time only */ } };
showTextSize(textSize());
function textSizeSheet() {
  openSheet(`${head('Text size', '', `On this ${thisDevice()} only`)}
    <form data-form="textSize"><div class="segs" role="radiogroup" aria-label="Text size">${TEXT_SIZES.map(([v, t]) => `<label><input type="radio" name="size" value="${v}" ${v === textSize() ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></form>
    <div class="try-size"><b>Pay the cement supplier</b><span>This is how the app reads now. It changes as soon as you choose.</span></div>`);
}
function viewSheet() {
  const admin = can('settings'), push = S.link && S.link.push, banks = live(S.banks).length;
  const who = signedIn() ? setGroup('', [[`<span class="ava big">${esc(initials(session.user.name))}</span>`, esc(session.user.name), `${esc(session.user.username)} · ${ROLES[session.user.role]}`, 'account']]) : loginsCard();
  return `${moveBanner()}<div class="settings">
    <div>${who}${syncCard()}
      ${setGroup('This ' + thisDevice(), [
        signedIn() && ['computer', 'Linked devices', isPhone() ? 'Sign in a computer or iPad, or sign one out' : 'Where you are signed in', 'devices'],
        !isInstalled() && ['get', `Install on this ${thisDevice()}`, isPhone() ? 'Opens from your home screen' : 'Opens in its own window', 'installApp'],
        ['loop', newerVersion ? 'A new version is ready' : 'Check for an update', `Version ${APP_VERSION.slice(0, 7)} · device ${esc(S.dev)}`, 'updateApp', newerVersion ? '<i class="tag new">Update now</i>' : ''],
        ['text', 'Text size', (TEXT_SIZES.find(([v]) => v === textSize()) || [])[1], 'textSize'],
        ['moon', 'Appearance', LOOKS.find(([k]) => k === lookSet())[1], 'look'],
        ['lock', 'Lock now', 'Ask for the code again before a change', 'lock']])}</div>
    <div>${setGroup('Company', [
      admin && ['tower', signedIn() ? 'Company name' : 'Company name and password', esc(S.company), 'settings'],
      can('logins') && signedIn() && ['people', 'Logins', 'Who may sign in, and what they see', 'users'],
      admin && ['bank', 'Bank details', banks ? `${plural(banks, 'account')} for clients to pay into` : notYet('None yet. Add each account once'), 'banks'],
      admin && [brandTile('stamp', 'tick'), 'Company stamp', latestFile('settings', 'stamp') ? 'On every slip, with its date' : notYet('Not set. Papers print without it'), 'stamp'],
      admin && [brandTile('letterhead', 'doc'), 'Letterhead', latestFile('settings', 'letterhead') ? 'On vouchers and slips' : notYet('Not set. Papers get a plain heading'), 'letterhead'],
      mayCards() && ['id', 'ID and visiting cards', 'Make, print or share them', 'cards'],
      admin && signedIn() && ['sign', 'My signature', `For “Approved by”, on this ${thisDevice()} only`, 'mySig']])}
      ${setGroup('Alerts', [
        admin && S.link && signedIn() && ['bell', 'Phone notifications', push ? 'On. Questions, approvals and alerts reach phones' : notYet('Not set up. They only show inside the app'), 'pushSheet'],
        admin && S.link && ['mail', 'Morning email', 'Payments due and documents expiring', 'alerts']])}
      ${setGroup('Records', [
        (can('staff') || admin) && ['search', 'Check a paper', 'Is a voucher or receipt genuine?', 'checkPaperSheet'],
        can('import') && ['get', 'Import old entries', 'Paste a list from before the app', 'importOld'],
        can('backup') && ['save', 'Save a backup', S.lastBackup ? `Last one ${fmtAbs(S.lastBackup)}` : `None yet. ${S.link ? 'The Google Sheet has everything too' : `Your records are on this ${thisDevice()} only`}`, 'backup'],
        can('restore') && ['undo', 'Restore a backup', 'Bring back a saved file', 'restore']])}
      <input type="file" id="restoreFile" accept=".json,application/json" hidden></div>
  </div>`;
}

/* ---------- forms ---------- */
// The money of a form in one block, the amount as its largest thing; the button to save always in reach at the bottom.
const saveBar = (label, tone = 'primary', above = '') => `<div class="foot">${above}<p class="err"></p><button class="btn ${tone}">${label}</button></div>`;
const tickField = (name, icon, title, sub = '') => `<label class="tick"><input type="checkbox" name="${name}"><span class="ntile quiet">${ico(icon)}</span><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span></label>`;
// An entry as it stood when its form opened. Changed or deleted on another phone since: what was typed must not be written over
// it (nor become a new entry), so the person is told instead.
const wasOf = r => (r ? [r.editedAt, r.deleted, r.amount, r.cur].join('|') : '');
const overtaken = (f, old) => !!f.dataset.id && wasOf(old) !== f.dataset.was && (formErr(f, null, 'This was changed on another phone while you were typing. Close it and open it again to see it.'), true);
// preset: a new expense filled in (paying a regular payment: which one, and the due date it pays)
function expenseForm(old, preset) {
  const d = old || { cur: '', amount: '', paidTo: '', reason: '', location: S.lastLoc || '', project: S.lastExpProject || '', mode: S.lastMode || 'Cash', ...preset }, regular = !old && d.regular;
  const rare = `${old || regular ? '' : tickField('advance', 'shop', 'Advance to a supplier', 'Paid now; the goods or work are taken from it later')}`;
  openSheet(`${head(old ? 'Edit payment' : 'Pay', 'out', old?.id)}
    <form data-form="expense" data-id="${esc(old?.id || '')}" ${old ? `data-was="${esc(wasOf(old))}"` : ''} ${!old && d.cur ? 'data-cur-set="1"' : ''}>
      ${d.need && !old ? `<input type="hidden" name="need" value="${esc(d.need)}">` : ''}${regular ? `<p class="note">${esc(d.hint)}</p><input type="hidden" name="regular" value="${esc(d.regular)}"><input type="hidden" name="period" value="${esc(d.period)}">${d.periodsField || ''}` : ''}
      ${old ? '' : slipField()}
      ${textField('paidTo', 'Paid to', 'Who did you pay?', d.paidTo)}${old || regular ? '' : payeeChips()}
      ${textField('reason', 'Reason', 'What was it for?', d.reason)}
      <div class="money-in">${curChips(d.cur, 'Dollars or pounds?')}<p class="cur-hint"></p>${amountField(d.amount, d.cur, 'amount', 'Amount', true, !!d.paidTo && !d.amount)}${rateField(d.cur, d.rate)}</div>
      ${accountChips(d.mode, 'Paid from')}
      ${projectSelect(d.project, true)}
      ${textField('location', 'Location', 'Where?', d.location, false)}
      ${whenField(old?.at, !!old)}
      ${old ? '' : tickField('sign', 'sign', 'Get their signature now', 'Opens the payment voucher after saving')}
      ${rare ? `<details class="more"><summary>More details</summary>${rare}</details>` : ''}
      ${byField()}${approvalNote(old)}
      ${saveBar(old ? saveLabel() : 'Save payment', 'out')}
    </form>${datalists()}`);
  if (!d.paidTo && !isPhone()) $('#sheet [name=paidTo]').focus(); // a phone waits for a tap: the keyboard would cover the names paid often
}
// preset: a new entry filled in (a payment for an invoice: which one)
function creditForm(old, presetProject, preset) {
  const d = old || { cur: lastCurIn(S.credits), amount: '', project: presetProject || S.lastProject || '', mode: 'Bank', note: '', ...preset };
  openSheet(`${head(old ? 'Edit money received' : 'Money received', 'in', old?.id)}
    <form data-form="credit" data-id="${esc(old?.id || '')}" ${old ? `data-was="${esc(wasOf(old))}"` : ''}>
      ${!old && d.invoice ? `<p class="note">${esc(d.hint)}</p><input type="hidden" name="invoice" value="${esc(d.invoice)}">` : ''}
      <div class="money-in">${curChips(d.cur, 'Dollars or pounds?')}${amountField(d.amount, d.cur)}${rateField(d.cur, d.rate)}</div>
      ${projectSelect(d.project, !!d.invoice)}
      ${accountChips(d.mode, 'Received into')}
      ${textField('note', 'Note', 'e.g. 2nd installment', d.note, false)}
      ${whenField(old?.at, !!old)}
      ${old ? '' : tickField('sign', 'receipt', 'Make a receipt now', 'Opens after saving')}
      ${byField()}${approvalNote(old)}
      ${saveBar(old ? saveLabel() : 'Save money received', 'in')}
    </form>${datalists()}`);
}
function moveForm(old) {
  const d = old || { cur: lastCurIn(S.transfers), amount: '', from: 'Cash', note: '' };
  const way = (from, title) => `<label><input type="radio" name="from" value="${from}" ${d.from === from ? 'checked' : ''}><span><b>${ico(from === 'Cash' ? 'bank' : 'cash')} ${title}</b><small>${from === 'Cash' ? 'Cash goes down' : 'Bank goes down'}</small></span></label>`;
  openSheet(`${head(old ? 'Edit money move' : 'Move money', '', old?.id || 'Not spending: the total stays the same')}
    <form data-form="move" data-id="${esc(old?.id || '')}" ${old ? `data-was="${esc(wasOf(old))}"` : ''}>
      <div class="fld"><span>Which way?</span><div class="curseg">${way('Cash', 'Into the bank')}${way('Bank', 'Out to cash')}</div></div>
      <div class="money-in">${curChips(d.cur, 'Dollars or pounds?')}${amountField(d.amount, d.cur)}</div>
      ${textField('note', 'Note', 'e.g. Deposit at the bank', d.note, false)}
      ${whenField(old?.at, !!old)}
      ${byField()}${approvalNote(old)}
      ${saveBar(old ? saveLabel() : 'Save move')}
    </form>${datalists()}`);
}
const bulkRow = () => `<div class="brow"><span class="n"></span><input name="amount" inputmode="decimal" placeholder="Amount" autocomplete="off" aria-label="Amount"><input name="paidTo" placeholder="Paid to" list="dl-paidTo" autocomplete="off" maxlength="160" aria-label="Paid to"><input name="reason" placeholder="Reason" list="dl-reason" autocomplete="off" maxlength="160" aria-label="Reason"><button type="button" class="x" data-act="delRow" aria-label="Remove line">×</button></div>`;
function bulkForm() {
  openSheet(`${head('Many payments', 'out', 'One line for each. Empty lines are skipped.')}
    <form data-form="bulk">
      ${curChips('', 'Dollars or pounds, for every line')}
      ${rateField('')}
      <div class="brows">${bulkRow().repeat(4)}</div>
      <button type="button" class="btn small ghost" data-act="addRow">${ico('plus')} Add a line</button>
      <h3 class="subh">The same for every line</h3>
      ${accountChips(S.lastMode || 'Cash', 'Paid from')}
      ${projectSelect(S.lastExpProject || '', true)}
      ${textField('location', 'Location', 'Where?', S.lastLoc || '', false)}
      ${whenField('', false)}
      ${byField()}
      ${saveBar('Save all', 'out', '<div class="btotal"><span id="bcount">0 payments</span><b id="bsum">0</b></div>')}
    </form>${datalists()}`);
  if (!isPhone()) $('.brow input', $('#sheet')).focus();
}
function projectForm(old) {
  const vc = old?.valueCur || defCur();
  openSheet(`${head(old ? 'Edit project' : 'New project', '', old?.id)}
    <form data-form="project" data-id="${esc(old?.id || '')}" ${old ? `data-was="${esc(wasOf(old))}"` : ''}>
      <label class="fld"><span>Project name</span><input name="name" required maxlength="80" value="${esc(old?.name)}" placeholder="e.g. Warehouse — Juba" autofocus></label>
      <div class="money-in">${curChips(vc, 'Its value is in')}${amountField(old?.value, vc, 'value', 'Total value', false)}</div>
      <p class="muted">With the value, the app shows how much the client still has to pay.</p>
      ${byField()}${approvalNote(old)}
      ${old && can('delete') ? `<p class="center"><button type="button" class="link bad-link" data-act="delProject" data-id="${esc(old.id)}">Delete this project</button></p>` : ''}
      ${saveBar(old ? saveLabel() : 'Add project')}
    </form>${datalists()}`);
}
function settingsForm() {
  openSheet(`${head('Settings')}
    <form data-form="settings">
      <label class="fld"><span>Company name</span><input name="company" required maxlength="80" value="${esc(S.company)}"></label>
      <h3 class="subh">Company password <em>(leave empty to keep it)</em></h3>
      ${userHidden(S.company)}${pwField('pw', 'New password', 'new-password', 'minlength="4"').replace(' required', '')}
      ${pwField('pw2', 'New password again', 'new-password', 'minlength="4"').replace(' required', '')}
      <p class="err"></p>
      <button class="btn primary">Save settings</button>
    </form>`);
}

// One entry: how much, who and what for; the paper to make; then its facts, quietly; what cannot be taken back comes last.
function detail(k, id) {
  const r = S[COLL[k]].find(x => x.id === id);
  if (!r) return;
  const E = k === 'E', set = l => l.filter(f => f[1]).map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join(''), group = (t, l) => (set(l) ? `<h3 class="subh">${t}</h3><dl class="facts">${set(l)}</dl>` : '');
  const about = usdOf(r) === null ? '' : `About ${money(usdOf(r), 'USD')}, at ${money(r.rate, 'SSP')} for $1`;
  // an employee's pay is told in a sentence, with what it means for their month (plain.js); any other entry is who and what for
  const [said, ...means] = r.deleted ? [''] : tell(k, r), staff = said && E && r.worker;
  const who = staff ? said.replace(`: ${money(r.amount, r.cur)}`, '') : { E: r.paidTo && `to ${r.paidTo}`, R: r.project ? `for ${projName(r.project)}` : projName(''), T: k === 'T' && moved(r) }[k], why = staff ? means.join(' ') : E ? r.reason : [r.note, k === 'T' && means[0]].filter(Boolean).join('. ');
  const adv = E && !r.deleted ? advanceBlock(r) : '', askAdv = adv && !r.advance && !r.advanceTotal && !r.from && !r.worker && !looksLikeAdvance(r); // an ordinary payment: only a way to mark it, kept quiet
  const act = (name, icon, title, data = '', lock) => `<button class="row go ${lock ? 'locked' : ''}" data-act="${name}" ${data}><span class="ntile quiet">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${title}</span></span></span>${lock ? `<span class="amt">${ico('lock', 'dim')}</span>` : ''}</button>`;
  const at = `data-kind="${k}" data-id="${esc(id)}"`, same = E && !r.deleted && can('delete') && lookalikeExpenses().some(e => e.id === id);
  const acts = `${canChange() ? act('edit', 'pen', 'Edit', at, true) : ''}${E && r.paidTo ? act('payeeStatement', 'docs', `All payments to ${esc(r.paidTo)}`, `data-name="${esc(r.paidTo)}"`) : ''}`;
  openSheet(`${head({ E: 'Payment', R: 'Money received', T: 'Money moved' }[k], '', `${r.id}${r.deleted ? ' · deleted' : ''}`)}
    <div class="ent"><div class="dbig ${k === 'R' ? 'in' : ''}">${k === 'R' ? '+' : ''}${money(r.amount, r.cur)}</div>
      ${about ? `<p class="ent-about">${about}</p>` : ''}
      <p class="ent-who">${esc(who || '')}</p>${why ? `<p class="ent-why">${esc(why)}</p>` : ''}</div>
    ${waitingNote(id)}${k === 'T' || r.deleted ? '' : cancelledNote(id)}
    ${same ? '<p class="note warn">The same money moved between cash and bank that day. If this is that deposit, delete it here, so it is not counted as spending.</p>' : ''}
    ${k === 'T' || r.deleted ? '' : `<div class="two ent-acts"><button class="btn primary" data-act="slip" ${at}>${ico('receipt')} ${E ? (r.pay ? 'Slip' : 'Voucher') : 'Receipt'}</button>${attachButton(id, `${ico('clip')} Attach`)}</div>`}
    ${askAdv ? '' : adv}${E && !r.deleted ? taskLinks(r) + stockLinks(r) : ''}
    ${group('Details', [['Paid to', staff && r.paidTo], ['Reason', staff && r.reason], ['Location', r.location], [E ? 'Project' : '', E && projName(r.project)], [E ? 'Paid from' : 'Received into', k !== 'T' && accountOf(r.mode)], ...(E ? slipRows(id) : [])])}
    ${group('When and who', [['Date', `${fmtAbs(r.at)}${r.manualDate ? ' (set by hand)' : ''}`], ['Entered by', r.by], ['Recorded', String(r.createdAt || '').slice(0, 16) !== r.at.slice(0, 16) && r.createdAt && fmtAbs(r.createdAt)], ['Last edited', r.editedAt && [fmtAbs(r.editedAt), r.editedBy].filter(Boolean).join(', by ')], ['Saved together as', r.batch]])}
    ${filesBlock(id).replace('>Files (', '>Papers (')}
    ${acts ? `<div class="card list inset ent-list">${acts}</div>` : ''}
    ${askAdv ? `<details class="more"><summary>Was this an advance?</summary>${adv}</details>` : ''}
    ${canChange() ? '' : '<p class="muted center">To change this entry, ask the office.</p>'}`);
  askInto(k, r);
  const del = can('delete') ? 'del' : can('suggest') && !waitingFor(id).length ? 'askDelete' : '';
  if (del) $('#sheetIn').insertAdjacentHTML('beforeend', `<button class="btn danger ent-del" data-act="${del}" ${at}>${ico('trash')} ${del === 'del' ? 'Delete' : 'Ask to delete'} ${ico('lock', 'dim')}</button>`);
  here = () => detail(k, id);
}
function projectDetail(id) {
  const p = S.projects.find(x => x.id === id); if (!p || p.deleted) return false;
  const s = projStats(id);
  const R = live(S.credits).filter(c => c.project === id).sort((a, b) => byAt(b, a));
  const E = live(S.expenses).filter(e => e.project === id).sort((a, b) => byAt(b, a));
  openSheet(`${head(p.name, '', p.id)}
    <div class="pj-big">${projBar(s)}${projLines(s)}</div>
    ${waitingNote(id)}
    <button class="btn in" data-act="addCredit" data-project="${esc(id)}">${ico('in')} Money received</button>
    <div class="card list inset ent-list">
      ${goRow(['projectStatement', 'doc', 'Statement of money received']).replace('<button', `<button data-id="${esc(id)}"`)}
      ${can('edit') ? goRow(['assignPick', 'plus', 'Add existing payments']).replace('<button', `<button data-id="${esc(id)}"`) : ''}
      ${canChange() ? goRow(['editProject', 'pen', 'Edit the project']).replace('<button', `<button data-id="${esc(id)}"`) : ''}</div>
    ${filesList(R.flatMap(r => filesFor(r.id, 'receipt')), 'Receipts')}
    <h3 class="subh">Received (${R.length})</h3>
    ${R.length ? `<div class="card list inset">${R.map(x => itemRow(x, 'R', true, true)).join('')}</div>` : '<p class="muted">Nothing received yet.</p>'}
    <h3 class="subh">Spent on it (${E.length})</h3>
    ${E.length ? `<div class="card list inset">${E.map(x => itemRow(x, 'E', true)).join('')}</div>` : '<p class="muted">No payment linked to it yet.</p>'}`);
  comeBack(() => projectDetail(id));
}

/* ---------- saving ---------- */
function dateFrom(v, old) {
  const at = v.at && AT_RE.test(v.at) ? v.at : (old ? old.at : stamp());
  const manualDate = old ? (old.manualDate || at !== old.at) : !!v.at && at.slice(0, 10) !== stamp().slice(0, 10);
  return { at, manualDate };
}
async function saveExpense(f) {
  const v = Object.fromEntries(new FormData(f));
  const old = S.expenses.find(x => x.id === f.dataset.id);
  const amount = parseAmount(v.amount);
  if (amount === null) return formErr(f, 'amount', 'Type a correct amount, like 500');
  const cur = formCur(f), rate = rateFrom(f, cur);
  if (!cur) return formErr(f, null, 'Choose dollars or pounds.');
  if (rate === null) return formErr(f, 'rate', RATE_ERR);
  let rec = { cur, amount, rate, paidTo: clean(v.paidTo), reason: clean(v.reason), location: clean(v.location), project: v.project || '', mode: v.mode || 'Cash', ...dateFrom(v, old) };
  if (!rec.paidTo) return formErr(f, 'paidTo', 'Who did you pay?');
  if (!rec.reason) return formErr(f, 'reason', 'What was it for?');
  const by = clean(v.by);
  if (!by) return formErr(f, 'by', 'Type your name');
  if (overtaken(f, old)) return;
  if (old) {
    if (!diff(old, rec).length) { closeSheet(); return toast('Nothing changed'); }
    const right = await rightMoney([{ worker: old.worker, ...rec }], old); // in the money it is really in
    if (!right || overtaken(f, S.expenses.find(x => x.id === old.id))) return;
    const { worker: _w, curOk, ...fine } = right[0]; rec = fine;
    const changes = diff(old, rec);
    if (!can('edit')) return requestChange('E', old, rec, changes, by);
    if (curOk) rec = { ...rec, curOk };
    const total = old.advance && cents(old.amount) === cents(old.advanceTotal) ? { advanceTotal: rec.amount } : {}; // an advance nothing was taken from: what was paid (and signed for) is the new amount
    update({ expenses: S.expenses.map(x => x.id === old.id ? { ...x, ...rec, ...total, editedAt: stampSec(), editedBy: by } : x), log: logWith([['Edited', old.id, changes.join(' ; ')]], by), lastBy: by });
    toast('Changes saved ✓');
    if (needsNewPaper(old.id)) { render(); return slipSheet('E', old.id); } // its signed paper was cancelled: make the new one now
  } else {
    // changing dollars into SSP is not spending: offered as a change, which puts the SSP into the SSP balance (ssp.js)
    if (rec.cur === 'USD' && can('money') && CHANGE_RE.test(`${rec.reason} ${rec.paidTo}`) ) {
      const change = await askBox({ text: 'Is this changing dollars into SSP?\n\nRecorded as a change, the dollars go out and the SSP goes into your SSP balance. A payment only takes the dollars out.' + (f._slip ? ' The slip is kept only with a payment.' : ''), ok: 'Record a change', cancel: 'It is a payment' });
      if (change === null) return;
      if (change) return exchangeForm(null, null, { usd: rec.amount, from: accountOf(rec.mode), with: rec.paidTo === 'Not recorded' ? '' : rec.paidTo, at: rec.at, note: rec.reason });
    }
    if (!await slipTwice(f)) return;
    const right = await rightMoney([rec]); // dollars or pounds, a large amount, more than the books have: asked once (right.js)
    if (!right) return;
    rec = right[0];
    const [[id], seq] = nextIds('E', 1, S.seq);
    update({
      expenses: [...S.expenses, { id, ...rec, ...regularFields(v), ...(needOf(v.need) ? { need: v.need } : {}), ...(v.advance && !v.regular ? { advance: true, advanceTotal: rec.amount } : {}), by, createdAt: stampSec(), batch: null }], seq,
      log: rec.manualDate ? logWith([['Old date', id, `Added with date ${fmtAbs(rec.at)} (${f._slip && f._slip.s && f._slip.s.at === rec.at ? 'the day on its slip' : 'password used'}) — ${describe('E', rec)}`]], by) : S.log,
      lastLoc: rec.location, lastMode: rec.mode, lastExpProject: rec.project, lastBy: by, ...(rec.rate ? { lastRate: rec.rate } : {}),
    });
    await keepSlip(f, id);
    toast(`${money(amount, rec.cur)} to ${rec.paidTo} saved ✓`);
    if (v.sign) { render(); return slipSheet('E', id); }
    if (mayBeGoods(expenseOf(id)) && seesCost()) { render(); return wayAsk(id); } // a large payment to a seller abroad: are goods coming? (way.js)
    if (needOf(v.need)) { render(); return needDetail(v.need); } // back to its task, which asks for the bank slip
  }
  closeSheet(); render();
}
// paying a regular payment: which one, the due date it pays, and how many periods at once
function regularFields(v) {
  if (!regularOf(v.regular) || !DATE_RE.test(v.period)) return {};
  const n = Math.round(+v.periods || 1);
  return { regular: v.regular, period: v.period, ...(n > 1 && n <= PAY_PERIODS ? { periods: n } : {}) };
}
function saveMove(f) {
  const v = Object.fromEntries(new FormData(f));
  const old = S.transfers.find(x => x.id === f.dataset.id);
  const amount = parseAmount(v.amount);
  if (amount === null) return formErr(f, 'amount', 'Type a correct amount, like 5000');
  const by = clean(v.by);
  if (!by) return formErr(f, 'by', 'Type your name');
  if (overtaken(f, old)) return;
  const from = v.from === 'Bank' ? 'Bank' : 'Cash';
  const rec = { cur: formCur(f), amount, from, to: from === 'Cash' ? 'Bank' : 'Cash', note: clean(v.note), ...dateFrom(v, old) };
  if (old) {
    const changes = diff(old, rec);
    if (!changes.length) { closeSheet(); return toast('Nothing changed'); }
    if (!can('edit')) return requestChange('T', old, rec, changes, by);
    update({ transfers: S.transfers.map(x => x.id === old.id ? { ...x, ...rec, editedAt: stampSec(), editedBy: by } : x), log: logWith([['Edited', old.id, changes.join(' ; ')]], by), lastBy: by });
    toast('Changes saved ✓');
  } else {
    const [[id], seq] = nextIds('T', 1, S.seq);
    update({
      transfers: [...S.transfers, { id, ...rec, by, createdAt: stampSec() }], seq, lastBy: by,
      log: rec.manualDate ? logWith([['Old date', id, `Added with date ${fmtAbs(rec.at)} (password used) — ${describe('T', rec)}`]], by) : S.log,
    });
    toast(`Saved ✓ ${money(amount, rec.cur)} moved ${from} → ${rec.to}`);
  }
  closeSheet(); render();
}
// Put many existing expenses under one project at once (e.g. a list imported without a project).
async function assignSheet(pid) {
  if (!await unlock('Enter the password to move expenses into this project.')) return;
  const p = S.projects.find(x => x.id === pid); if (!p || p.deleted) return say('This project was deleted on another phone.');
  const list = live(S.expenses).filter(e => e.project !== pid).sort((a, b) => byAt(b, a));
  openSheet(`${head('Add expenses to project', '', p.name)}
    <p class="hint">Tick the expenses that belong to <b>${esc(p.name)}</b>. Expenses without a project are shown.</p>
    <form data-form="assign" data-id="${esc(pid)}">
      ${list.some(e => e.project) ? '<label class="fld check"><input type="checkbox" name="others"> Also show expenses that are in another project</label>' : ''}
      <div class="two"><button type="button" class="btn small ghost" data-act="pickAll">Select all</button><button type="button" class="btn small ghost" data-act="pickNone">Select none</button></div>
      <div class="picklist">${list.length ? list.map(e => `<label class="pick" data-other="${e.project ? 1 : 0}" ${e.project ? 'hidden' : ''}>
        <input type="checkbox" name="pick" value="${esc(e.id)}"><span class="pd">${fmtDate(e.at.slice(0, 10))}</span>
        <span class="pr">${esc(e.reason)}<small>${esc(e.paidTo)}${e.project ? ' · now in ' + esc(projName(e.project)) : ''}</small></span><b>${money(e.amount, e.cur)}</b></label>`).join('') : '<p class="muted">No other expenses.</p>'}</div>
      ${byField()}
      <div class="foot"><div class="btotal"><span id="pickCount">0 selected</span><b id="pickSum"></b></div><p class="err"></p><button class="btn primary" id="pickBtn" disabled>Add to project</button></div>
    </form>${datalists()}`);
}
function updatePick(f) {
  const ids = new Set($$('input[name=pick]:checked', f).map(i => i.value));
  const chosen = live(S.expenses).filter(e => ids.has(e.id));
  $('#pickCount').textContent = `${chosen.length} selected`;
  $('#pickSum').textContent = chosen.length ? sumText(chosen) : '';
  $('#pickBtn').disabled = !chosen.length;
  $('#pickBtn').textContent = chosen.length ? `Add ${chosen.length} to project` : 'Add to project';
}
function saveAssign(f) {
  const pid = f.dataset.id, p = S.projects.find(x => x.id === pid); if (!p || p.deleted) return formErr(f, null, 'This project was deleted on another phone.');
  const ids = new Set($$('input[name=pick]:checked', f).map(i => i.value));
  if (!ids.size) return formErr(f, null, 'Tick at least one expense.');
  const by = clean(f.elements.by.value);
  if (!by) return formErr(f, 'by', 'Type your name');
  const moved = live(S.expenses).filter(e => ids.has(e.id));
  update({
    expenses: S.expenses.map(e => (ids.has(e.id) ? { ...e, project: pid, editedAt: stampSec(), editedBy: by } : e)),
    log: logWith([['Edited', pid, `${moved.length} expenses (${sumText(moved)}) put under project "${p.name}": ${moved.map(e => e.id).join(', ')}`]], by),
    lastBy: by,
  });
  render(); projectDetail(pid);
  toast(`✓ ${moved.length} expenses added to ${p.name}`);
}
function projectFromForm(v) {
  if (v.project !== '__new') return [v.project, S.projects, S.seq];
  const name = clean(v.newProject);
  if (!name) return [null];
  const same = S.projects.find(p => !p.deleted && p.name.toLowerCase() === name.toLowerCase());
  if (same) return [same.id, S.projects, S.seq];
  const [[id], seq] = nextIds('P', 1, S.seq);
  return [id, [...S.projects, { id, name, value: 0, valueCur: v.cur || 'USD', by: clean(v.by), createdAt: stampSec() }], seq];
}
function saveCredit(f) {
  const v = Object.fromEntries(new FormData(f));
  const old = S.credits.find(x => x.id === f.dataset.id);
  const amount = parseAmount(v.amount);
  if (amount === null) return formErr(f, 'amount', 'Type a correct amount, like 50000');
  const by = clean(v.by);
  if (overtaken(f, old)) return;
  const [project, projects, seq0] = projectFromForm(v);
  if (project === null || project === undefined) return formErr(f, 'newProject', 'Type the new project name'); // '' = general: only offered for an invoice's payment
  if (!by) return formErr(f, 'by', 'Type your name');
  const cur = formCur(f), rate = rateFrom(f, cur);
  if (rate === null) return formErr(f, 'rate', RATE_ERR);
  const moved = !old && v.invoice && invoiceMoved(v.invoice); // invoices.js: paid or cancelled on another phone while this was open
  if (moved) return formErr(f, null, moved);
  const rec = { cur, amount, rate, project, mode: v.mode || 'Bank', note: clean(v.note), ...dateFrom(v, old) };
  if (projects !== S.projects) update({ projects, seq: seq0 }); // a new project must exist before describe()/log
  if (old) {
    const changes = diff(old, rec);
    if (!changes.length) { closeSheet(); return toast('Nothing changed'); }
    if (!can('edit')) return requestChange('R', old, rec, changes, by);
    update({ credits: S.credits.map(x => x.id === old.id ? { ...x, ...rec, editedAt: stampSec(), editedBy: by } : x), log: logWith([['Edited', old.id, changes.join(' ; ')]], by), lastBy: by });
    toast('Changes saved ✓');
    if (needsNewPaper(old.id)) { render(); return slipSheet('R', old.id); } // its signed receipt was cancelled: make the new one now
  } else {
    const [[id], seq] = nextIds('R', 1, S.seq);
    update({
      credits: [...S.credits, { id, ...rec, ...(invOf(v.invoice) ? { invoice: v.invoice } : {}), by, createdAt: stampSec() }], seq, lastProject: project, lastBy: by, ...(rate ? { lastRate: rate } : {}),
      log: rec.manualDate ? logWith([['Old date', id, `Added with date ${fmtAbs(rec.at)} (password used) — ${describe('R', rec)}`]], by) : S.log,
    });
    toast(`Saved ✓ ${money(amount, rec.cur)} received`);
    if (v.sign) { render(); return slipSheet('R', id); }
  }
  closeSheet(); render();
}
function bulkRows(f) {
  return $$('.brow', f).map(el => ({ el, amount: $('[name=amount]', el).value.trim(), paidTo: clean($('[name=paidTo]', el).value), reason: clean($('[name=reason]', el).value) }))
    .filter(r => r.amount || r.paidTo || r.reason);
}
function updateBulk(f) {
  const rows = bulkRows(f).filter(r => parseAmount(r.amount) !== null);
  $('#bcount').textContent = `${rows.length} ${rows.length === 1 ? 'payment' : 'payments'}`;
  $('#bsum').textContent = money(rows.reduce((t, r) => t + cents(parseAmount(r.amount)), 0) / 100, formCur(f));
}
async function saveBulk(f) {
  $$('.bad', f).forEach(x => x.classList.remove('bad'));
  const rows = bulkRows(f);
  if (!rows.length) return formErr(f, null, 'Fill at least one line.');
  let ok = true;
  rows.forEach(r => {
    if (parseAmount(r.amount) === null) { $('[name=amount]', r.el).classList.add('bad'); ok = false; }
    if (!r.paidTo) { $('[name=paidTo]', r.el).classList.add('bad'); ok = false; }
    if (!r.reason) { $('[name=reason]', r.el).classList.add('bad'); ok = false; }
  });
  if (!ok) { $('.bad', f).focus(); return formErr(f, null, 'Fix the red boxes — every line needs an amount, paid to and reason.'); }
  const by = clean(f.elements.by.value);
  if (!by) return formErr(f, 'by', 'Type your name');
  const v = { cur: formCur(f), location: clean(f.elements.location.value), project: f.elements.project.value, mode: f.elements.mode.value || 'Cash', at: f.elements.at?.value };
  if (!v.cur) return formErr(f, null, 'Choose dollars or pounds.');
  const rate = rateFrom(f, v.cur);
  if (rate === null) return formErr(f, 'rate', RATE_ERR);
  const { at, manualDate } = dateFrom(v);
  const right = await rightMoney(rows.map(r => ({ cur: v.cur, amount: parseAmount(r.amount), rate, paidTo: r.paidTo, reason: r.reason, location: v.location, project: v.project, mode: v.mode, at, manualDate })));
  if (!right) return;
  let seq = S.seq, batch, ids;
  [[batch], seq] = nextIds('B', 1, seq);
  [ids, seq] = nextIds('E', rows.length, seq);
  const recs = right.map((r, i) => ({ id: ids[i], ...r, by, createdAt: stampSec(), batch })), sum = sumText(recs), used = (recs.find(r => r.rate) || {}).rate;
  update({
    expenses: [...S.expenses, ...recs], seq,
    log: manualDate ? logWith([['Old date', batch, `${recs.length} expenses (${ids[0]} to ${ids[ids.length - 1]}) added with date ${fmtAbs(at)} (password used), total ${sum}`]], by) : S.log,
    lastLoc: v.location, lastMode: v.mode, lastExpProject: v.project, lastBy: by, ...(used ? { lastRate: used } : {}),
  });
  closeSheet(); render();
  toast(`${plural(recs.length, 'payment')} saved ✓ ${sum}`);
}
function saveProject(f) {
  const v = Object.fromEntries(new FormData(f));
  const old = S.projects.find(p => p.id === f.dataset.id);
  const name = clean(v.name), valueCur = formCur(f);
  const value = v.value.trim() ? parseAmount(v.value) : 0;
  if (!name) return formErr(f, 'name', 'Type the project name');
  if (value === null) return formErr(f, 'value', 'Type a correct amount, or leave it empty');
  if (S.projects.some(p => !p.deleted && p.id !== old?.id && p.name.toLowerCase() === name.toLowerCase())) return formErr(f, 'name', 'A project with this name already exists');
  const by = clean(v.by);
  if (!by) return formErr(f, 'by', 'Type your name');
  if (overtaken(f, old)) return;
  if (old) {
    const changes = [old.name !== name && `Name: ${old.name} → ${name}`, (old.value !== value || (old.valueCur || 'USD') !== valueCur) && `Project value: ${money(old.value || 0, old.valueCur || 'USD')} → ${money(value, valueCur)}`].filter(Boolean);
    if (!changes.length) { closeSheet(); return toast('Nothing changed'); }
    if (!can('edit')) return requestChange('P', old, { name, value, valueCur }, changes, by);
    update({ projects: S.projects.map(p => p.id === old.id ? { ...p, name, value, valueCur, editedAt: stampSec(), editedBy: by } : p), log: logWith([['Edited', old.id, changes.join(' ; ')]], by), lastBy: by });
  } else {
    const [[id], seq] = nextIds('P', 1, S.seq);
    update({ projects: [...S.projects, { id, name, value, valueCur, by, createdAt: stampSec() }], seq, lastBy: by });
  }
  closeSheet(); render(); toast('Project saved ✓');
}
async function saveSettings(f) {
  const v = Object.fromEntries(new FormData(f));
  const company = clean(v.company) || S.company;
  const entries = [];
  let pass = S.pass;
  if (v.pw || v.pw2) {
    if (v.pw !== v.pw2) return formErr(f, 'pw2', "The two passwords don't match.");
    const salt = randHex();
    pass = { salt, hash: await hashPw(v.pw, salt) };
    entries.push(['Password', '—', 'The password was changed']);
  }
  if (company !== S.company) entries.push(['Settings', '—', `Company name: ${S.company} → ${company}`]);
  update({ company, pass, log: logWith(entries) });
  closeSheet(); render(); toast('Settings saved ✓');
}
async function doSetup(f) {
  const v = Object.fromEntries(new FormData(f));
  if (v.pw !== v.pw2) return formErr(f, 'pw2', "The two passwords don't match.");
  const salt = randHex();
  S = { v: 2, company: clean(v.company), pass: { salt, hash: await hashPw(v.pw, salt) }, ...noRecords(), kindsSeen: KINDS_SEEN, seq: {}, dev: newDev(), dirty: [], settingsU: Date.now(), link: null, createdAt: stampSec(), lastBackup: null };
  save();
  navigator.storage?.persist?.();
  render(); scrollTo(0, 0); toast('All set! Add your first entry.');
}

async function deleteRecord(k, id) {
  if (!await unlock('Enter the password to delete this entry.')) return;
  const key = KIND_KEY[k];
  const find = () => S[key].find(x => x.id === id && !x.deleted), r = find(), gone = () => { closeSheet(); render(); toast('Already deleted on another phone'); };
  if (!r) return gone();
  const by = await confirmBy(k === 'W'
    ? `Delete ${whatIs(k, r)}?\n\nTheir payments stay in the accounts. The employee leaves the list, and their folder in Google Drive moves to "08 DELETED EMPLOYEES". A record stays in the Change Log.`
    : `Delete ${k === 'A' ? whatIs(k, r) : `${id} — ${money(r.amount, r.cur)}`}?\n\nIt will be removed from all totals. A record stays in the Change Log.`);
  if (!by) return;
  if (!find()) return gone(); // a sync can bring changes while the question is open
  if (wasOf(find()) !== wasOf(r)) return say('This was changed on another phone just now.\n\nLook at it again before you delete it.');
  update({ [key]: S[key].map(x => x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x), log: logWith([['Deleted', id, whatIs(k, r)]], by), lastBy: by });
  closeSheet(); render(); toast('Deleted');
}
async function deleteProject(id) {
  const used = () => [...live(S.expenses), ...live(S.credits)].some(x => x.project === id) && say('This project has entries. Delete or move those entries first.');
  if (used()) return;
  if (!await unlock('Enter the password to delete this project.')) return;
  const p = S.projects.find(x => x.id === id);
  const by = await confirmBy(`Delete project "${p.name}"?`);
  if (!by || used()) return; // asked again: a sync can bring an entry for it while the question is open
  update({ projects: S.projects.map(x => x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x), log: logWith([['Deleted', id, `Project "${p.name}"`]], by), lastBy: by });
  closeSheet(); render(); toast('Project deleted');
}

/* ---------- backup ---------- */
// Phones get the share sheet (Save to Files, WhatsApp, email…); computers get a normal download.
async function download(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (isPhone() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
function doBackup() {
  update({ lastBackup: stamp() });
  download(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }), `${fileSafe(S.company)} backup ${stamp().slice(0, 10)}.json`);
  render(); toast('Backup file ready ✓');
}
function validBackup(d) {
  const okRec = x => x && typeof x.id === 'string' && Number.isFinite(x.amount) && AT_RE.test(x.at) && CURS.includes(x.cur);
  return !!d && d.v === 2 && typeof d.company === 'string' && !!d.pass?.hash && !!d.pass?.salt &&
    ['expenses', 'credits', 'projects', 'log'].every(k => Array.isArray(d[k])) && d.expenses.every(okRec) && d.credits.every(okRec) && (d.transfers || []).every(okRec);
}
async function doRestore(file) {
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { return say('This file could not be read. Pick a backup file saved from this app.'); }
  if (!validBackup(data)) return say('This is not a backup file from this app.');
  if (S) {
    if (!await unlock(`Enter the password to restore a backup. It replaces the data on this ${thisDevice()}.`)) return;
    if (!await sure(`Replace ALL current data with this backup?\n\nBackup of: ${data.company}\n${live(data.expenses).length} expenses · ${live(data.credits).length} money received\n\nTip: save a backup of the current data first.`, 'Replace everything', true)) return;
  }
  // a fresh device code, so ids never clash with the device the backup came from;
  // migrate() also upgrades backups saved by older versions of the app
  const fresh = migrate({ ...data, seq: {}, dev: newDev(), dirty: [] });
  S = { ...fresh, dirty: fresh.link ? allIds(fresh) : [] };
  update({ log: logWith([['Restored', '—', `Data restored from backup file "${file.name}"`]]) });
  unlockedUntil = 0; tab = 'menu';
  closeAll(); render(); scheduleSync(0); toast('Backup restored ✓ — use the password from the backup');
}
