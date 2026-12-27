/* ---------- questions and alerts (owner, 3 Nov 2026): an admin asks someone about a payment, an invoice, a delivery — or raises a
   problem — and they answer in the app; staff can raise a problem with the admins the same way ---------- */
// A question (kind Q) is to one login (to: its id) or to the admins (to: 'admins'), maybe about an entry (about: kind, id and a line
// saying what it is, as the one asked may not see the entry). Each answer is its own record (re: the question), so two people
// writing at once never overwrite each other. state on a message: done = sorted, open = opened again; the newest one decides.
// The sheet (script v24) sends a question only to who asked and who was asked (admins: all) and lets nobody change a message.
const QUESTIONS_SCRIPT = 24;
// what a question is about: one entry, or several (owner, 9 Nov 2026: "select what transaction or transactions I am talking about")
// — an array, which the sheet keeps from script v26 on; one entry stays a single object, which every script since v24 keeps
const MULTI_LINK_SCRIPT = 26, MAX_LINKS = 20;
// (an older question may still say how much money was received or moved: only the admins read that)
const MONEY_WORD = { R: 'Money received', T: 'Cash and bank', X: 'Dollars and pounds' };
const aboutsOf = q => (Array.isArray(q.about) ? q.about : q.about ? [q.about] : []).map(a => (MONEY_WORD[a.k] && !can('money') ? { ...a, what: MONEY_WORD[a.k] } : a));
const aboutText = q => { const a = aboutsOf(q); return a.length ? `${a[0].what}${a.length > 1 ? ` and ${a.length - 1} more` : ''}` : ''; };
const LINK_KINDS = { E: 'expenses', R: 'credits', T: 'transfers', I: 'invoices', Y: 'receipts', O: 'stockOut', D: 'deliveries' };
const LINK_ICON = { E: 'cash', R: 'bank', T: 'swap', I: 'receipt', Y: 'ship', O: 'box', D: 'truck', W: 'worker' };
let askLinks = []; // [kind, id] ticked in the Ask form that is open
// what needs fixing (owner, 9 Nov 2026: payments logged a day late kept that day's date). The one asked fixes each linked transaction
// from the question; each moves from to fix → sent for approval → fixed, worked out from the change requests, edits, files and
// deletions made after the question was asked — nothing more is stored than the kind of fix.
const FIXES = {
  date: ['Wrong date', 'e.g. These were paid yesterday, 8 Nov — please change their dates.'],
  amount: ['Wrong amount', 'e.g. The receipt says $95, not $120.'],
  project: ['Wrong project or place', 'e.g. These were for the Gudele site.'],
  payee: ['Wrong person paid or reason', 'e.g. This was paid to Juma, for transport.'],
  receipt: ['Receipt or photo missing', 'e.g. Please attach the receipt for each.'],
  twice: ['Entered twice — please delete', 'e.g. These are the same as payments the day before.'],
  check: ['Please check and correct', 'e.g. Something is not right with these — please check them.'],
};
// one linked transaction's state for a fix: todo · sent (a change waits for an admin) · done · refused (the change was refused) ·
// gone (not on this phone, so this phone cannot tell)
function linkState(q, a) {
  const r = (S[KIND_KEY[a.k]] || []).find(x => x.id === a.id), since = String(q.createdAt || '');
  if (!r) return 'gone';
  if (q.fix === 'twice' && r.deleted) return 'done';
  if (q.fix === 'receipt' && S.files.some(f => f.for === a.id && !f.deleted && String(f.createdAt || '') >= since)) return 'done';
  const last = (S.changes || []).filter(c => c.target === a.id && String(c.createdAt || '') >= since).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt))).pop();
  if (last && last.status === 'waiting') return 'sent';
  if (q.fix !== 'receipt' && ((last && last.status === 'approved') || String(r.editedAt || '') >= since)) return 'done'; // approved, or an admin changed it
  return last && last.status === 'rejected' ? 'refused' : 'todo';
}
const fixStates = t => (t.q.fix ? aboutsOf(t.q).map(a => linkState(t.q, a)) : []);
const fixLeft = t => fixStates(t).filter(s => s === 'todo' || s === 'refused').length;
const allFixed = t => !!t.q.fix && fixStates(t).length > 0 && fixStates(t).every(s => s === 'done');
function threads() {
  const all = live(S.questions || []);
  return all.filter(q => q.re === undefined).map(q => {
    const msgs = [q, ...all.filter(r => r.re === q.id)].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))), said = msgs.filter(m => m.state).pop();
    return { q, msgs, last: msgs[msgs.length - 1], done: !!said && said.state === 'done' };
  }).sort((a, b) => String(b.last.createdAt).localeCompare(String(a.last.createdAt)));
}
const threadOf = id => threads().find(t => t.q.id === id);
const isMine = t => t.q.to === myUid() || t.q.uid === myUid() || (t.q.to === 'admins' && can('edit'));
// whose turn: a question to the admins waits on them while the asker wrote last; one to a person waits on that person while
// someone else wrote last, and on the asker once that person answered
function waitsOnMe(t) {
  if (t.done) return false;
  const uid = myUid();
  // a fix: the one asked has a turn while transactions are left to fix — fixing them is the answer — or when written to again
  if (t.q.fix && t.q.to === uid) return fixLeft(t) > 0 || (t.msgs.length > 1 && t.last.uid !== uid);
  if (t.q.to === 'admins') return can('edit') && t.last.uid === t.q.uid && t.q.uid !== uid;
  return (t.q.to === uid && t.last.uid !== uid) || (t.q.uid === uid && t.last.uid === t.q.to);
}
const canAsk = () => signedIn() && !!S.link && (S.link.v || 2) >= QUESTIONS_SCRIPT;
const toName = t => (t.q.to === 'admins' ? 'the admins' : (peopleSeen().find(p => p.id === t.q.to) || { name: 'them' }).name);
// who can be asked: the logins (admins load them), else everyone this phone has seen enter something
function peopleSeen() {
  const m = new Map(usersCache.filter(u => u.active !== false).map(u => [u.id, u.name]));
  Object.keys(SYNC_KEYS).forEach(key => (S[key] || []).forEach(r => { if (r.uid && r.by && !m.has(r.uid)) m.set(r.uid, r.by); }));
  return [...m].map(([id, name]) => ({ id, name })).filter(p => p.id !== myUid()).sort((a, b) => a.name.localeCompare(b.name));
}
// on an entry's page: the questions about it, and a button to ask
function askInto(k, r) {
  if (!r || !canAsk()) return;
  const about = threads().filter(t => aboutsOf(t.q).some(a => a.id === r.id));
  $('#sheetIn').insertAdjacentHTML('beforeend', `${about.length ? `<h3 class="subh">Questions about this (${about.length})</h3><div class="card list inset">${about.map(threadRow).join('')}</div>` : ''}
    <button class="btn ghost" data-act="ask" data-kind="${esc(k)}" data-id="${esc(r.id)}" style="margin-top:12px">${ico('chat')} ${can('edit') ? 'Ask about this' : 'Ask the admins about this'}</button>`);
}
const threadRow = t => { const mine = t.q.uid === myUid(), who = mine ? toName(t) : t.q.by || 'someone', turn = waitsOnMe(t), n = aboutsOf(t.q).length;
  return `<button class="row talk ${turn ? 'turn' : ''}" data-act="thread" data-id="${esc(t.q.id)}"><span class="ava">${esc(who === 'the admins' ? 'Ad' : initials(who))}</span>
    <span class="main" data-raw><span class="t"><span class="tt">${esc(who === 'the admins' ? 'The admins' : who)}</span><time>${esc(ago(t.last.createdAt))}</time></span>
    <span class="s">${esc(t.last.uid === myUid() ? `You: ${t.last.text}` : t.last.text)}</span>
    <small>${turn ? '<i class="tag warn">Your turn</i>' : t.done ? '<i class="tag">Sorted</i>' : ''}${esc(t.q.fix ? `${FIXES[t.q.fix][0]}, ${fixStates(t).filter(s => s === 'done').length} of ${n} fixed` : aboutText(t.q))}</small></span></button>`; };
async function askForm(k, id, to) {
  if (!canAsk()) return say(`Questions reach people once the Google Sheet script is updated to version ${QUESTIONS_SCRIPT} (see Settings).`);
  const r = k ? (S[KIND_KEY[k]] || []).find(x => x.id === id) : null, admin = can('edit');
  if (admin && !usersCache.length && can('logins')) { try { usersCache = (await callServer(S.link, { op: 'users' })).users || []; } catch (e) { /* offline: the people this phone has seen */ } }
  const people = admin ? peopleSeen() : [], pick = to && to !== myUid() ? to : r && r.uid && r.uid !== myUid() ? r.uid : ''; // to: the one who asked for a change
  askLinks = r ? [[k, r.id]] : [];
  openSheet(`${head(admin ? 'Ask a question' : 'Ask the admins', '', 'A question or a problem')}
    <form data-form="ask">
      ${admin ? `<label class="fld"><span>To</span><select name="to" required><option value="">Choose who…</option>${people.map(p => `<option value="${esc(p.id)}" ${p.id === pick ? 'selected' : ''}>${esc(p.name)}${p.id === pick && !to ? ' (entered this)' : ''}</option>`).join('')}<option value="admins">The admins</option></select></label>` : '<p class="muted">Every admin sees it and can answer.</p>'}
      ${admin ? `<label class="fld"><span>What needs fixing?</span><select name="fix"><option value="">Nothing — just a question</option>${Object.entries(FIXES).map(([v, [n]]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select></label>` : ''}
      <label class="fld"><span>Your question</span><textarea class="plain" name="text" rows="4" maxlength="2000" required placeholder="${r ? 'e.g. Which site was this for? Please attach the receipt.' : 'e.g. The cement store roof is leaking.'}"></textarea></label>
      <div class="fld"><span>About <em>(optional — tick the transactions you mean)</em></span>
        <div id="askChosen">${askChosen()}</div>
        <input class="shop-q" id="askFind" placeholder="Search: amount, who was paid, date" autocomplete="off" aria-label="Search the transactions to link">
        <div id="askHits">${askHits('')}</div></div>
      <p class="err"></p>
      <div class="foot"><button class="btn primary">${ico('send')} Send</button></div>
    </form>`);
  const find = $('#askFind'), fixSel = $('#sheet [name=fix]');
  if (fixSel) fixSel.addEventListener('change', () => { $('#sheet [name=text]').placeholder = FIXES[fixSel.value] ? FIXES[fixSel.value][1] : 'e.g. Which site was this for? Please attach the receipt.'; });
  find.addEventListener('input', () => { $('#askHits').innerHTML = askHits(find.value); });
  find.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); }); // a search, not sending the question
  comeBack(() => askForm(k, id, to));
}
// the transactions to choose from: everything this phone may see, newest first — the chosen person's own entries first
const linkRec = ([k, id]) => (S[KIND_KEY[k]] || []).find(x => x.id === id && !x.deleted);
const linkDate = r => String(r.at || r.date || r.createdAt || '').slice(0, 10);
const linkLabel = (k, r) => (k === 'R' && can('money') ? `Money received ${money(r.amount, r.cur)} on ${fmtDate(linkDate(r))}` : k === 'T' && can('money') ? `${money(r.amount, r.cur)} ${r.from} → ${r.to}, ${fmtDate(linkDate(r))}` : aboutLine(k, r));
function askHits(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), to = ($('#sheet [name=to]') || {}).value || '';
  const hay = (k, r) => [linkLabel(k, r), r.paidTo, r.reason, r.note, r.location, r.no, r.ref, r.to, r.by, r.amount, plain(r.amount || 0), linkDate(r), fmtDate(linkDate(r)), k === 'I' && (clientOf(r.client) || {}).name].filter(Boolean).join(' ').toLowerCase();
  const list = Object.entries(LINK_KINDS).flatMap(([k, key]) => live(S[key] || []).filter(r => !r.stub).map(r => [k, r]))
    .filter(([k, r]) => words.every(w => hay(k, r).includes(w)))
    .sort((a, b) => ((b[1].uid === to) - (a[1].uid === to)) || linkDate(b[1]).localeCompare(linkDate(a[1])) || String(b[1].createdAt).localeCompare(String(a[1].createdAt))).slice(0, 25);
  if (!list.length) return `<p class="muted">${words.length ? 'Nothing matches. Try fewer words, or only the amount.' : 'Nothing to link yet.'}</p>`;
  return `<div class="card list inset">${list.map(([k, r]) => { const on = askLinks.some(([lk, lid]) => lk === k && lid === r.id), [t, sub] = linkParts(k, r);
    return `<button type="button" class="row link-pick ${on ? 'on' : ''}" data-act="askLink" data-kind="${esc(k)}" data-id="${esc(r.id)}" aria-pressed="${on}"><span class="ntile">${ico(on ? 'tick' : LINK_ICON[k])}</span>
      <span class="main" data-raw><span class="t"><span class="tt">${esc(t)}</span></span><span class="s">${esc([sub, r.by && `by ${r.by}`].filter(Boolean).join(' · '))}</span></span></button>`; }).join('')}</div>`;
}
// an entry in two short lines: how much to whom, then what for and when
const linkParts = (k, r) => (k === 'E' ? [`${money(r.amount, r.cur)} to ${r.paidTo}`, [r.reason, fmtDate(linkDate(r))].filter(Boolean).join(' · ')] : [linkLabel(k, r), '']);
function askChosen() {
  const recs = askLinks.map(l => [l[0], linkRec(l)]).filter(([, r]) => r);
  return recs.length ? `<div class="link-chips">${recs.map(([k, r]) => `<button type="button" class="chip-x" data-act="askLink" data-kind="${esc(k)}" data-id="${esc(r.id)}" aria-label="Remove ${esc(linkLabel(k, r))}">${ico(LINK_ICON[k])}<span data-raw>${esc(linkParts(k, r)[0])}</span><b aria-hidden="true">×</b></button>`).join('')}</div>` : '';
}
// tick or untick one; the first one ticked chooses who is asked when nobody is chosen yet (who entered it)
function askLink(k, id) {
  const has = askLinks.some(([lk, lid]) => lk === k && lid === id);
  if (!has && askLinks.length >= MAX_LINKS) return toast(`At most ${MAX_LINKS} transactions on one question`);
  askLinks = has ? askLinks.filter(([lk, lid]) => !(lk === k && lid === id)) : [...askLinks, [k, id]];
  const sel = $('#sheet [name=to]'), r = linkRec([k, id]);
  if (!has && sel && !sel.value && r && r.uid && [...sel.options].some(o => o.value === r.uid)) sel.value = r.uid;
  $('#askChosen').innerHTML = askChosen();
  $('#askHits').innerHTML = askHits($('#askFind').value);
}
// what a question is about, in a line: short, and never the amount of money received or moved (an office manager may be asked)
const aboutLine = (k, r) => (k === 'E' ? `Payment of ${money(r.amount, r.cur)} to ${r.paidTo}, ${fmtDate(r.at.slice(0, 10))}` : k === 'R' ? `Money received on ${fmtDate(r.at.slice(0, 10))}`
  : k === 'T' ? `A cash ↔ bank move on ${fmtDate(r.at.slice(0, 10))}` : whatIs(k, r)).slice(0, 200);
function newMsg(extra) {
  const [[qid], seq] = nextIds('Q', 1, S.seq), by = myName() || S.lastBy || '';
  update({ questions: [...(S.questions || []), { id: qid, ...extra, by, createdAt: stampSec() }], seq });
  return qid;
}
function saveAsk(f) {
  const v = Object.fromEntries(new FormData(f)), text = String(v.text || '').trim();
  const to = can('edit') ? v.to : 'admins', about = askLinks.map(l => [l[0], linkRec(l)]).filter(([, r]) => r).map(([k, r]) => ({ k, id: r.id, what: aboutLine(k, r) }));
  if (!to) return formErr(f, 'to', 'Choose who to ask.');
  if (!text) return formErr(f, 'text', 'Type the question.');
  const fix = FIXES[v.fix] ? v.fix : '';
  if (fix && !about.length) return formErr(f, null, 'Tick the transactions to fix.');
  if (fix && (S.link.v || 2) < MULTI_LINK_SCRIPT) return formErr(f, null, `Asking for a fix needs the Google Sheet script version ${MULTI_LINK_SCRIPT} (see Settings). A plain question works now.`);
  if (about.length > 1 && (S.link.v || 2) < MULTI_LINK_SCRIPT) return formErr(f, null, `To link more than one transaction, first update the Google Sheet script to version ${MULTI_LINK_SCRIPT} (see Settings). One is fine now.`);
  const qid = newMsg({ to, text, ...(about.length ? { about: about.length === 1 ? about[0] : about } : {}), ...(fix ? { fix } : {}) });
  askLinks = [];
  toast('Sent ✓'); threadSheet(qid); paintBell();
}
// one conversation: what it is about, then the messages day by day, the box to write in at the bottom
function threadSheet(id) {
  const t = threadOf(id);
  if (!t) return false;
  const mine = t.q.uid === myUid(), who = mine ? toName(t) : t.q.by || 'someone';
  openSheet(`${head(who === 'the admins' ? 'The admins' : who, '', t.done ? 'Sorted' : waitsOnMe(t) ? 'Waiting for you' : 'Waiting for an answer')}
    <div class="chat" id="chat" data-id="${esc(id)}">${chatBody(t)}</div>
    <form data-form="reply" data-id="${esc(id)}" class="foot say-box">
      ${t.done ? '' : `<button type="button" class="btn small ghost" data-act="qDone" data-id="${esc(id)}">${ico('tick')} Mark as sorted</button>`}
      <p class="err" role="alert"></p>
      <div class="say-in"><textarea name="text" rows="1" maxlength="2000" required aria-label="${t.done ? 'Write to open it again' : 'Your message'}" placeholder="${t.done ? 'Write to open it again' : 'Message'}"></textarea><button class="say-go" aria-label="Send">${ico('send')}</button></div>
    </form>`);
  if (!t.q.fix || t.msgs.length > 1) $('#sheet').scrollTop = $('#sheet').scrollHeight; // the newest message; a new fix starts at its list
  clearShown(`thread:${id}`);
  comeBack(() => threadSheet(id));
}
function chatBody(t) {
  const links = aboutsOf(t.q), uid = myUid(), days = new Map();
  t.msgs.forEach(m => { const d = String(m.createdAt).slice(0, 10); days.set(d, [...(days.get(d) || []), m]); });
  // marked sorted, opened again: a quiet line between the messages
  const line = (m, w) => `<p class="chat-line">${esc(`${m.uid === uid ? 'You' : firstName(m.by || 'Someone')} ${w} · ${fmtTime(m.createdAt)}`)}</p>`, waits = new Set(S.dirty);
  const bubble = (m, next) => (m.state === 'done' ? line(m, 'marked it as sorted') : `${m.state === 'open' ? line(m, 'opened it again') : ''}<div class="msg ${m.uid === uid ? 'me' : ''} ${next && next.uid === m.uid && !next.state ? 'more' : ''}"><p data-raw>${esc(m.text)}</p>
    ${next && next.uid === m.uid && !next.state ? '' : `<small>${esc([m.uid === uid || (t.q.to !== 'admins' && m.uid === t.q.uid) ? '' : firstName(m.by || ''), fmtTime(m.createdAt), waits.has(m.id) ? 'not sent yet' : ''].filter(Boolean).join(' · '))}</small>`}</div>`);
  return `${t.q.fix ? fixBlock(t) : links.length ? `<div class="clinks">${links.map(linkCard).join('')}</div>` : ''}
    <div class="msgs">${[...days].map(([d, ms]) => `<h3 class="chat-day">${esc(fmtDay(d))}</h3>${ms.map((m, i) => bubble(m, ms[i + 1])).join('')}`).join('')}</div>`;
}
// each linked entry opens where this phone has it; one it may not see (an admin's payment) shows what it is
function linkCard(a) {
  const r = (S[KIND_KEY[a.k]] || []).find(x => x.id === a.id && !x.deleted && !x.stub), act = ['E', 'R', 'T'].includes(a.k) ? `data-act="open" data-kind="${esc(a.k)}"` : `data-act="${OPEN_ACT[a.k] || 'open'}"`, [title, sub] = r && a.k === 'E' ? linkParts('E', r) : [a.what, ''];
  const inner = `<span class="ntile">${ico(LINK_ICON[a.k] || 'link')}</span><span class="ntx" data-raw><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>`;
  return r ? `<button type="button" class="clink" ${act} data-id="${esc(a.id)}">${inner}</button>` : `<div class="clink">${inner}</div>`;
}
// news came while it is open: only the messages are drawn again when something is being written
function chatRefresh() {
  const el = onSheet('#chat'), t = el && threadOf(el.dataset.id), box = $('#sheet .say-in textarea');
  if (!t) return;
  if (!box.value && box !== document.activeElement) return threadSheet(t.q.id);
  const d = $('#sheet'), low = d.scrollHeight - d.scrollTop - d.clientHeight < 80;
  el.innerHTML = chatBody(t);
  if (low) d.scrollTop = d.scrollHeight;
}
// the box grows with what is written; on a computer Enter sends, Shift+Enter makes a new line
document.addEventListener('input', e => { if (e.target.matches('.say-in textarea')) { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && isDesk() && e.target.matches('.say-in textarea')) { e.preventDefault(); if (e.target.value.trim()) e.target.form.requestSubmit(); } });
// a fix as a list to tick off: what is wrong, how far it is, and beside each entry what fixes it
function fixBlock(t) {
  const links = aboutsOf(t.q), st = fixStates(t), done = st.filter(s => s === 'done').length;
  const act = a => {
    if (!['E', 'R', 'T'].includes(a.k)) return `<button type="button" class="btn small ghost" data-act="${OPEN_ACT[a.k] || 'open'}" data-id="${esc(a.id)}">Open it to change</button>`;
    if (t.q.fix === 'receipt') return attachButton(a.id, 'Attach the receipt');
    if (t.q.fix === 'twice') return can('delete') ? `<button type="button" class="btn small danger" data-act="del" data-kind="${esc(a.k)}" data-id="${esc(a.id)}">Delete</button>` : canChange() ? `<button type="button" class="btn small primary" data-act="askDelete" data-kind="${esc(a.k)}" data-id="${esc(a.id)}">Ask to delete</button>` : '<small>Only an admin can delete it. Say so in your answer.</small>';
    return canChange() ? `<button type="button" class="btn small primary" data-act="edit" data-kind="${esc(a.k)}" data-id="${esc(a.id)}">Fix it</button>` : '<small>Only an admin can change it. Say so in your answer.</small>';
  };
  const word = { done: 'Fixed', sent: 'Waiting for an admin to approve', refused: 'The change was refused: fix it again', gone: `Not on this ${thisDevice()}` };
  const order = { refused: 0, todo: 1, sent: 2, gone: 3, done: 4 }, rows = links.map((a, i) => [a, st[i]]).sort((x, y) => order[x[1]] - order[y[1]]);
  return `<section class="fix" aria-label="What to fix"><div class="fix-h"><b>${esc(FIXES[t.q.fix][0])}</b><span>${done} of ${links.length} fixed</span></div>
    <div class="fix-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${links.length}" aria-valuenow="${done}" aria-label="Fixed"><i style="transform:scaleX(${links.length ? done / links.length : 0})"></i></div>
    <ul>${rows.map(([a, s]) => `<li class="${s}"><span class="fix-t">${s === 'done' ? ico('tick') : s === 'sent' ? ico('clock') : ''}</span><div>${linkCard(a)}${word[s] ? `<small>${word[s]}</small>` : ''}${s === 'todo' || s === 'refused' ? `<div class="fixact">${act(a)}</div>` : ''}</div></li>`).join('')}</ul>
    ${allFixed(t) && !t.done ? '<p>All fixed. Look at them, then mark it as sorted.</p>' : ''}</section>`;
}
function saveReply(f) {
  const t = threadOf(f.dataset.id), text = String(new FormData(f).get('text') || '').trim();
  if (!t) return;
  if (!text) return formErr(f, 'text', 'Type your answer.');
  newMsg({ re: t.q.id, text, ...(t.done ? { state: 'open' } : {}) });
  toast('Sent ✓'); threadSheet(t.q.id); paintBell();
}
function qDone(id) { const t = threadOf(id); if (!t) return; newMsg({ re: t.q.id, text: '✓ Sorted', state: 'done' }); toast('Marked as sorted ✓'); threadSheet(id); paintBell(); }
function messagesSheet() {
  const list = threads().filter(isMine), open = list.filter(t => !t.done).sort((a, b) => waitsOnMe(b) - waitsOnMe(a)), done = list.filter(t => t.done).slice(0, 100);
  const part = (title, l) => (l.length ? `<h3 class="subh">${title}</h3><div class="card list inset">${l.map(threadRow).join('')}</div>` : '');
  openSheet(`${head('Messages', '', open.length ? `${open.length} open` : '')}
    ${list.length ? `${part('Open', open)}${part('Sorted', done)}` : `<div class="nempty"><span class="ntile">${ico('chat')}</span><b>No messages yet</b><p>${can('edit') ? 'Ask someone about a payment, an invoice or a delivery.' : 'Ask the admins about a payment, or tell them of a problem.'}</p></div>`}
    ${canAsk() ? `<div class="foot"><button class="btn primary" data-act="askNew">${ico('pen')} ${can('edit') ? 'Ask someone' : 'Ask the admins'}</button></div>` : ''}`);
  comeBack(messagesSheet);
}
