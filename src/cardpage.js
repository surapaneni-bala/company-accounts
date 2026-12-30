/* ---------- visiting cards and ID cards (owner, 28 Dec 2026) ---------- */
// Made on demand for employees and anyone else, by admins and the logins an admin allows (Settings → Logins). The cards
// themselves are drawn by src/cards/*, a file of its own that is fetched the first time and kept for use without internet.
const CARDS_SCRIPT = 32, CARDS_FILE = 'cards.js?v=__CARDS__';
const mayCards = () => !signedIn() || session.user.role === 'admin' || session.user.cards === true;
const CARD_KIND = { id: { t: 'ID card', size: '54 × 85.6 mm, like a bank card', file: 'ID-card' }, visit: { t: 'Visiting card', size: '85 × 55 mm', file: 'visiting-card' } };
const BLOODS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'], CARD_ENDS_SOON = 30;
const cardOf = id => live(S.cards).find(c => c.id === id);
const cardScriptNote = () => (S.link && (S.link.v || 2) < CARDS_SCRIPT ? `<p class="note">Cards stay on this ${thisDevice()} until the Google Sheet script is version ${CARDS_SCRIPT} (it runs ${S.link.v || 2}).${can('settings') ? ' See Settings.' : ''}</p>` : '');

let cardKitAsked = null;
function cardKit() {
  cardKitAsked = cardKitAsked || new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = CARDS_FILE; s.onload = () => ok(window.CardKit); s.onerror = () => { s.remove(); cardKitAsked = null; no(new Error('The card designs need internet the first time. Connect, then try again.')); };
    document.head.append(s);
  });
  return cardKitAsked;
}
// the company as the cards print it (Settings → Letterhead): "Street, Area, City, Country" is set on two lines
function cardCompany() {
  const c = (latestFile('settings', 'letterhead') || {}).contact || {}, a = String(c.address || '').split(',').map(clean).filter(Boolean);
  return { phone: c.phone || '', web: String(c.web || '').replace(/^https?:\/\/|\/$/g, ''), where: a.length > 2 ? [a.slice(0, -2).join(', '), a.slice(-2).join(', ')] : a.length ? [a.join(', ')] : [] };
}

/* everyone a card can be made for */
function cardPeople() {
  const staff = can('staff') ? live(S.workers).filter(w => w.status !== 'left').map(w => ({ w, c: live(S.cards).find(c => c.worker === w.id) })) : [];
  const done = new Set(staff.map(p => p.c));
  return [...staff, ...live(S.cards).filter(c => !done.has(c)).map(c => ({ c, w: c.worker && workerOf(c.worker) }))].map(p => ({ ...p, name: (p.c || p.w).name, job: (p.c || p.w).job || '' })).sort((a, b) => a.name.localeCompare(b.name));
}
const cardPhotoFile = (c, w) => (c && latestFile(c.id, 'profile')) || (w && latestFile(w.id, 'profile')) || null;
function cardState(c) {
  const m = (c && c.made) || {}, left = c && c.valid && m.id ? daysTo(c.valid) : 999;
  return left < 0 ? ['bad', 'ID expired'] : left <= CARD_ENDS_SOON ? ['warn', 'ID ends soon'] : null;
}
function cardRow({ c, w, name, job }) {
  const photo = cardPhotoFile(c, w), m = (c && c.made) || {}, st = cardState(c), made = [m.id && `ID ${fmtDate(m.id)}`, m.visit && `visiting card ${fmtDate(m.visit)}`].filter(Boolean).join(', ');
  return `<button class="row who" data-act="card" data-id="${esc(c ? c.id : '')}" data-w="${esc(w ? w.id : '')}">
    <span class="dot avatar" ${photo ? `data-photo="${esc(photo.id)}"` : ''}>${photo && thumbs.has(photo.id) ? avatarImg(photo, thumbs.get(photo.id)) : esc(initials(name))}</span>
    <span class="main"><span class="t"><span class="tt">${esc(name)}</span>${st ? `<i class="tag ${st[0]}">${st[1]}</i>` : ''}</span><span class="s">${esc(job)}</span><span class="s">${esc(made ? 'Made: ' + made : 'No card made yet')}</span></span></button>`;
}
function cardRows(q = '') {
  const words = clean(q).toLowerCase().split(' ').filter(Boolean), all = cardPeople(), hit = all.filter(p => words.every(x => `${p.name} ${p.job} ${(p.c || {}).no || ''}`.toLowerCase().includes(x)));
  return hit.length ? `<div class="card list inset">${hit.map(cardRow).join('')}</div>` : all.length ? '<p class="muted pad">Nobody by that name.</p>' : empty('No cards yet', 'Add a person to make the first one.');
}
function cardsSheet() {
  if (!mayCards()) return false;
  openSheet(`${head('ID and visiting cards', '', 'For the printer, or to share')}
    ${cardScriptNote()}
    ${cardPeople().length > 6 ? `<label class="fld"><input id="cardQ" name="q" type="search" placeholder="Find a person" aria-label="Find a person" autocomplete="off"></label>` : ''}
    <div id="cardRes">${cardRows()}</div>
    <button class="btn ghost" data-act="card" style="margin-top:16px">${ico('plus')} Someone who is not in the list</button>`);
  comeBack(cardsSheet); loadThumbs();
}

/* one person's cards: the picture, what is printed on it, and the two ways to take it away */
let cardPic = null; // the photo on the card being made: { src, w, h, at: [zoom, x, y] (where the middle of the face is, 0-1), file (picked now) }
const nextCardNo = () => `BE-${pad4(Math.max(0, ...live(S.cards).map(c => +(/^BE-(\d+)$/.exec(c.no || '') || [])[1] || 0)) + 1)}`;
const pad4 = n => String(n).padStart(4, '0');
function cardSheet(id, workerId, view = 'id') {
  if (!mayCards()) return false;
  const c = cardOf(id) || live(S.cards).find(x => workerId && x.worker === workerId), w = workerOf((c && c.worker) || workerId), from = back;
  const d = { name: w ? w.name : '', job: w ? w.job : '', phone: w ? w.phone : '', no: nextCardNo(), issued: today(), valid: `${+today().slice(0, 4) + 1}-12-31`, ...c }, co = cardCompany(), missing = [!co.where.length && 'address', !co.phone && 'phone number', !co.web && 'website'].filter(Boolean);
  const box = (name, label, type = 'text', extra = '') => `<label class="fld"><span>${label}</span><input name="${name}" type="${type}" value="${esc(d[name] || '')}" autocomplete="off" ${extra}></label>`;
  openSheet(`${head(d.name || 'New card', '', d.job || '')}
    <form data-form="card" data-id="${esc(c ? c.id : '')}" data-w="${esc(w ? w.id : '')}" data-view="${view}" ${c ? `data-was="${esc(c.editedAt || '')}"` : ''}>
      <div class="seg card-seg" role="group" aria-label="Which card">${Object.entries(CARD_KIND).map(([k, x]) => `<button type="button" data-act="cardView" data-k="${k}" class="${k === view ? 'on' : ''}" aria-pressed="${k === view}">${x.t}</button>`).join('')}</div>
      <div id="cardSee" class="card-see" aria-live="polite"><p class="muted">Drawing the card…</p></div>
      <div class="photo-btns" data-for="id"><button type="button" class="btn ghost pic-move" data-act="placeOn" hidden>${ico('move')} Move or zoom the photo</button><label class="btn ghost">${ico('camera')} <span class="pic-w">Choose a photo</span><input type="file" name="cardPhoto" accept="image/*" class="file-in"></label></div>
      ${missing.length ? `<p class="note">The company’s ${joinAnd(missing)} ${missing.length > 1 ? 'are' : 'is'} not printed, because ${missing.length > 1 ? 'they are' : 'it is'} not in Settings → Letterhead.${can('settings') ? ' <button type="button" class="link" data-act="letterhead">Add it</button>' : ' Ask an admin.'}</p>` : ''}
      <div class="card-out"><button type="button" class="btn primary" data-act="cardOut" data-out="press">${ico('print')} PDF for the printer</button><button type="button" class="btn ghost" data-act="cardOut" data-out="share">${ico('send')} Picture to share</button></div>
      <p class="err" role="alert"></p>
      <h3 class="subh">What it says</h3>
      ${box('name', 'Full name', 'text', 'maxlength="60" required')}${box('job', 'Job', 'text', 'maxlength="60"')}
      <div data-for="id">
        <div class="two">${box('no', 'Employee number', 'text', 'maxlength="14"')}<label class="fld"><span>Blood group</span><select name="blood"><option value="">Not printed</option>${BLOODS.map(b => `<option ${b === d.blood ? 'selected' : ''}>${b}</option>`).join('')}</select></label></div>
        ${box('sos', 'Phone in an emergency', 'tel', 'maxlength="30"')}
        <div class="two">${box('issued', 'Issued', 'date')}${box('valid', 'Valid until', 'date')}</div>
      </div>
      <div data-for="visit">
        ${box('phone', 'Phone <em>(two: put a comma between)</em>', 'tel', 'maxlength="60"')}${box('whatsapp', 'WhatsApp <em>(optional)</em>', 'tel', 'maxlength="30"')}${box('email', 'Email <em>(optional)</em>', 'email', 'maxlength="80" autocapitalize="off" spellcheck="false"')}
      </div>
      <button class="btn ghost">Save without printing</button>
      ${c && can('delete') ? `<p class="center"><button type="button" class="link card-del" data-act="cardDel" data-id="${esc(c.id)}">Delete these cards</button></p>` : ''}
    </form>`);
  back = from || cardsSheet;
  const f = $('#sheet form');
  cardPic = placing = null;
  showCardView(f, view);
  drawCards(f);
  usePhoto(f, cardPhotoFile(c, w), c && c.frame);
}
// the photo they already have; where its circle was put says where the face is
async function usePhoto(f, file, frame) {
  if (!file) return;
  try {
    const pic = await cardPicture(await fileBlob(file.id)), crop = cropOf(file);
    if (!f.isConnected || cardPic) return;
    setCardPic(f, pic, frame || (crop ? [44 / (crop[2] * pic.w * Math.max(60 / pic.w, 50 / pic.h)), crop[0] + crop[2] / 2, (crop[1] + crop[2] / 2) * pic.w / pic.h] : [1, .5, .44]));
  } catch { if (f.isConnected && !cardPic) formErr(f, null, `The photo is not on this ${thisDevice()} yet. Choose one, or try again with internet.`); }
}
async function cardPicture(blob) {
  const src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('The photo could not be read.')); r.readAsDataURL(blob); });
  const i = await (await cardKit()).loadImg(src);
  return { src, w: i.naturalWidth, h: i.naturalHeight };
}
function setCardPic(f, pic, [z, x, y]) {
  const within = (v, a, b) => Math.min(b, Math.max(a, v));
  cardPic = { ...pic, at: [within(z, 1, CARD_ZOOM), within(x, 0, 1), within(y, 0, 1)] };
  $('.pic-move', f).hidden = false; $('.pic-w', f).textContent = 'Choose another photo';
  drawCards(f);
}
async function cardPicked(input) { // a photo chosen for the card alone: their picture in the staff list stays
  const f = input.form, file = input.files[0];
  if (!file) return;
  $('.err', f).textContent = '';
  try {
    const p = await prepareFile(file), pic = await cardPicture(new Blob([p.data], { type: p.mime }));
    if (f.isConnected) { setCardPic(f, { ...pic, file: p }, [1, .5, .44]); sheetTyped = true; placeCardPic(f); } // a new photo is placed by hand straight away
  } catch (e) { formErr(f, null, e.message); }
  input.value = '';
}
function showCardView(f, view) {
  f.dataset.view = view; placing = null; delete f.dataset.placing;
  $$('[data-for]', f).forEach(x => { x.hidden = x.dataset.for !== view; });
  $$('.card-seg button', f).forEach(b => { const on = b.dataset.k === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
// what is typed now, as the drawing wants it
const cardFields = f => Object.fromEntries(['name', 'job', 'phone', 'whatsapp', 'email', 'no', 'blood', 'sos', 'issued', 'valid'].map(k => [k, clean(f.elements[k].value)]));
const cardFrame = () => cardPic.at.map(n => Math.round(n * 1e4) / 1e4);
function cardPair(K, f) {
  const v = cardFields(f), [zoom, x, y] = cardPic ? cardPic.at : [];
  return K.draw(f.dataset.view, { ...v, idNo: v.no, photo: cardPic && { ...cardPic, zoom, x, y } }, cardCompany());
}
async function drawCards(f) {
  const see = $('#cardSee');
  try {
    const K = await cardKit();
    if (!f.isConnected) return;
    const v = cardFields(f), k = f.dataset.view, lost = [...new Set(Object.values(v).flatMap(K.cannot))], soft = k === 'id' && cardPic && cardPicSoft();
    if (placing && k === 'id' && cardPic) return drawPlacing(f, K, see);
    see.innerHTML = `<div class="card-pair ${k}">${cardPair(K, f).map((c, i) => `<figure${k === 'id' && !i && cardPic ? ' data-act="placeOn" title="Move or zoom the photo"' : ''}>${K.svg({ ...c, say: `${CARD_KIND[k].t}, ${i ? 'back' : 'front'}` })}</figure>`).join('')}</div><p class="muted center">${CARD_KIND[k].size}</p>
      ${lost.length ? `<p class="note">These letters cannot be printed and are left out: ${esc(lost.join(' '))}</p>` : ''}${k === 'id' && !cardPic ? '<p class="note">Add a photo before you print the ID card.</p>' : soft ? '<p class="note">This photo is small and may print soft. Use a larger one if you have it.</p>' : ''}`;
  } catch (e) { if (f.isConnected) see.innerHTML = `<p class="note">${esc(e.message)}</p>`; }
}
const cardTyped = f => { clearTimeout(cardTyped.t); cardTyped.t = setTimeout(() => f.isConnected && drawCards(f), 80); };

// kept for the next time, with the day each card was made; false when something typed is not right
async function keepCard(f, made) {
  const v = cardFields(f), old = cardOf(f.dataset.id), twin = v.no && live(S.cards).find(c => c !== old && (c.no || '').toLowerCase() === v.no.toLowerCase()), wrong = (name, msg) => { showCardView(f, name === 'phone' || name === 'email' ? 'visit' : ['name', 'job'].includes(name) ? f.dataset.view : 'id'); formErr(f, name, msg); return false; };
  $$('.bad', f).forEach(x => x.classList.remove('bad')); $('.err', f).textContent = '';
  if (!v.name) return wrong('name', 'Type their name');
  if (made === 'id' && !cardPic) return wrong('', 'Add a photo first: every ID card has one.');
  if (twin) return wrong('no', `${v.no} is ${twin.name}'s number already`);
  if (v.issued && v.valid && v.valid <= v.issued) return wrong('valid', 'It must end after the day it is issued');
  if (old && f.dataset.was !== (old.editedAt || '')) return wrong('', 'These cards were changed on another phone while you were typing. Close this and open it again.');
  const by = myName() || S.lastBy || '', pic = cardPic && cardPic.file, [[id], seq] = old ? [[old.id], S.seq] : nextIds('Z', 1, S.seq);
  const rec = { ...old, id, ...(f.dataset.w ? { worker: f.dataset.w } : {}), ...v, ...(cardPic ? { frame: cardFrame() } : {}), made: { ...(old || {}).made, ...(made ? { [made]: today() } : {}) }, ...(old ? {} : { by, createdAt: stampSec() }) };
  const same = old && JSON.stringify(rec) === JSON.stringify(old) && !pic;
  if (!same) {
    const next = { ...rec, editedAt: stampSec(), editedBy: by };
    update({ cards: old ? S.cards.map(c => (c.id === id ? next : c)) : [...S.cards, next], seq, log: logWith([['Cards', id, `${made ? `${CARD_KIND[made].t} made` : 'Card details saved'} for ${v.name}`]], by) });
    f.dataset.id = id; f.dataset.was = next.editedAt;
  }
  if (pic) { delete cardPic.file; await keepFile({ for: id, type: 'profile', name: pic.name, mime: pic.mime }, pic.data); }
  sheetTyped = false;
  return true;
}
async function saveCard(f) { if (await keepCard(f)) { closeSheet(); toast('Saved ✓'); } }
async function cardOut(b) {
  const f = b.closest('form'), k = f.dataset.view, press = b.dataset.out === 'press', all = $$('.card-out .btn', f);
  if (all.some(x => x.disabled)) return;
  all.forEach(x => { x.disabled = true; });
  try {
    const K = await cardKit();
    if (!await keepCard(f, k)) return;
    const pair = cardPair(K, f), name = `${clean(f.elements.name.value).replace(/[^\p{L}\p{N}]+/gu, '-')}-${CARD_KIND[k].file}`;
    await download(press ? await K.pressPdf(pair, name) : await K.sharePicture(pair), name + (press ? '-print-CMYK.pdf' : '.jpg'));
    toast(press ? 'The PDF is ready ✓' : 'The picture is ready ✓');
  } catch (e) { formErr(f, null, e.message); }
  finally { all.forEach(x => { x.disabled = false; }); }
}
async function cardDelete(id) {
  const c = cardOf(id);
  if (!c || !await sure(`Delete ${c.name}'s cards?\n\nWhat was typed for them goes. Printed cards are not affected.`, 'Delete', true)) return;
  const by = myName() || S.lastBy || '';
  update({ cards: S.cards.map(x => (x.id === id ? { ...x, deleted: stampSec(), deletedBy: by } : x)), log: logWith([['Deleted', id, `${c.name}'s ID and visiting cards`]], by) });
  sheetTyped = false; closeSheet(); toast('Deleted ✓');
}
