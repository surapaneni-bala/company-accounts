/* ---------- events ---------- */
const ACTIONS = {
  tab: b => { tab = b.dataset.tab; render(); scrollTo(0, 0); },
  close: () => leaveSheet(),
  find: () => findSheet(),
  setupMode: b => { setupMode = b.dataset.mode; render(); const jf = $('form[data-form=join]'); if (jf) inviteHint(jf); },
  addExpense: () => expenseForm(),
  addBulk: () => bulkForm(),
  payee: b => fillPayee(b), useLast: b => useLast(b), wrongMoney: () => wrongSheet(), moneyRight: () => moneyRight(),
  wages: () => wagesSheet(), wageDay: b => wagesSheet(b.dataset.d), wageSame: b => wageSame(b), wageAdd: b => wageAdd(b),
  addCredit: b => creditForm(null, b.dataset.project),
  addProject: () => projectForm(),
  addMove: () => moveForm(),
  open: b => detail(b.dataset.kind, b.dataset.id),
  openProject: b => projectDetail(b.dataset.id),
  edit: async b => {
    const k = b.dataset.kind, r = S[COLL[k]].find(x => x.id === b.dataset.id);
    if (await unlock('Enter the password to edit this entry.')) ({ E: expenseForm, R: creditForm, T: moveForm })[k](r);
  },
  del: b => deleteRecord(b.dataset.kind, b.dataset.id),
  editProject: async b => { if (await unlock('Enter the password to edit this project.')) projectForm(S.projects.find(p => p.id === b.dataset.id)); },
  delProject: b => deleteProject(b.dataset.id),
  slipOff: b => slipOff(b), slipThere: b => slipThere(b), slipSee: b => slipSee(b),
  unlockDate: async b => {
    if (!await unlock('Enter the password to use a different date.')) return;
    const fld = b.closest('.fld'), at = $('[name=at]', fld);
    fld.outerHTML = whenField(at ? at.value : stamp(), true);
  },
  addRow: () => { const rows = $('.brows'); rows.insertAdjacentHTML('beforeend', bulkRow()); $('.brow:last-child input', rows).focus(); },
  delRow: b => { const rows = $('.brows'); if (rows.children.length > 1) b.closest('.brow').remove(); else $$('input', b.closest('.brow')).forEach(i => (i.value = '')); updateBulk(rows.closest('form')); },
  hist: b => { histKind = b.dataset.k; histMonth = ''; render(); },
  histGo: b => { histKind = b.dataset.k; histMonth = histQuery = ''; tab = 'hist'; render(); scrollTo(0, 0); },
  homeMore: b => homeMore(b),
  backup: () => doBackup(),
  restore: () => $('#restoreFile').click(),
  settings: async () => { if (await unlock('Enter the password to change settings.')) settingsForm(); },
  lock: () => { unlockedUntil = 0; renderLock(); toast('Locked 🔒'); },
  connect: async () => { if (await unlock('Enter the password to connect this device to the Google Sheet.')) connectForm(); },
  syncNow: () => syncNow(),
  invite: () => inviteSheet(),
  copyInvite: () => navigator.clipboard.writeText($('#inviteLink').value).then(() => toast('Link copied ✓'), () => { $('#inviteLink').select(); toast('Select the link and copy it'); }),
  // the link goes inside the text: some apps (WhatsApp on iPhone) drop a separate url
  shareInvite: () => navigator.share({ text: `Join ${S.company} accounts: ${$('#inviteLink').value}` }).catch(() => {}),
  disconnect: () => disconnect(),
  importOld: () => importSheet(),
  howUpdate: () => howUpdateSheet(),
  updateApp: () => updateApp(),
  installApp: () => installApp(),
  assignPick: b => assignSheet(b.dataset.id),
  pickAll: b => { const f = b.closest('form'); $$('.pick:not([hidden]) input', f).forEach(i => (i.checked = true)); updatePick(f); },
  pickNone: b => { const f = b.closest('form'); $$('input[name=pick]', f).forEach(i => (i.checked = false)); updatePick(f); },
  signIn: () => signInSheet(),
  setupLogins: () => setupLoginsSheet(),
  users: () => usersSheet(),
  userForm: b => userForm(b.dataset.id),
  requireLogins: b => requireLogins(!!b.dataset.on),
  account: () => accountSheet(),
  devices: () => devicesSheet(), linkScan: () => scanSheet(), sendLink: () => sendLink(), endDevice: b => endDevice(b), qrAgain: () => qrStart(),
  asWho: b => { asWho = b.dataset.u || ''; if ($('#sheet').open) signInSheet(); else render(); }, showPw: b => showPw(b), fillPw: b => fillPw(b),
  changePw: () => passwordSheet(), checkPaperSheet: () => checkPaperSheet(), dropInstall: () => dropInstall(),
  goPage: b => { closeAll(); ACTIONS[b.dataset.page](b); },
  signOut: () => signOut(),
  approvals: () => approvalsSheet(),
  bell: () => bellSheet(), pushSheet: () => pushSheet(), pushTest: () => pushTest(), notifyOn: () => notifyOn(), notifyLater: () => notifyLater(), notifySettings: () => notifySettings(), pushKind: b => pushKind(b), pushHide: b => pushHide(b), setChime: b => setChime(b), noticeMenu: b => noticeMenu(b.dataset.key), unsnooze: () => unsnooze(), review: () => reviewSheet(), reviewDone: () => reviewDone(),
  ask: b => askForm(b.dataset.kind, b.dataset.id, b.dataset.to), undoChange: b => undoChange(b.dataset.id), activity: b => activitySheet(+b.dataset.days || 7), askLink: b => askLink(b.dataset.kind, b.dataset.id), askNew: () => askForm('', ''), thread: b => threadSheet(b.dataset.id), qDone: b => qDone(b.dataset.id), messages: () => messagesSheet(),
  moveApp: () => moveApp(),
  decide: b => decide(b.dataset.id, !!b.dataset.ok),
  askDelete: b => askDelete(b.dataset.kind, b.dataset.id),
  slip: b => slipSheet(b.dataset.kind, b.dataset.id),
  sigClear: b => sigPad($('canvas.sig', b.closest('.fld'))),
  showFile: b => showFile(b.dataset.id),
  shareShown: () => shareShown(),
  letterhead: async () => { if (await unlock('Enter the password to change the letterhead.')) letterheadSheet(); },
  stamp: async () => { if (await unlock('Enter the password to change the company stamp.')) stampSheet(); },
  nudge: b => nudgeStamp(b.dataset.k, b.dataset.d),
  stampSave: () => saveStampPlace(),
  correctPaper: b => correctPaper(b.dataset.kind, b.dataset.id),
  mySig: async () => { if (await unlock('Enter your code to change your signature.')) mySigSheet(); },
  mySigRemove: () => removeMySig(),
  replacePaper: b => replacePaper(b.dataset.id),
  deleteOld: b => deleteOld(b.dataset.id),
  uncancelPaper: b => uncancelPaper(b.dataset.id),
  changeCode: () => changeCode(),
  bioOn: () => bioOn(),
  bioOff: () => bioOff(),
  reveal: async () => { if (await pinPrompt({ why: 'Enter your code to see the balances' })) { showMoney = true; render(); } },
  conceal: () => { showMoney = false; render(); },
  addWorker: () => workerForm(),
  openWorker: b => workerDetail(b.dataset.id),
  profilePhoto: b => profileSheet(b.dataset.id),
  // the warehouse (stock.js, delivery.js)
  stock: () => { stockQ = ''; goStock('stock', ''); }, // from the menu: the categories, fresh
  stockIn: () => goStock('in'),
  stockOutList: () => goStock('out'),
  stockReport: () => goStock('report'),
  stockTab: b => goStock(b.dataset.v),
  stockCat: b => { stockQ = ''; goStock('stock', b.dataset.v); },
  linkPay: b => payPicker(b.dataset.id, b.dataset.w),
  quickPay: b => quickPay(b.dataset.id, b.dataset.w, b.dataset.e), pickPay: b => pickPay(b.dataset.id, b.dataset.w, b.dataset.e),
  unlinkPay: b => unlinkPay(b.dataset.id, b.dataset.w, b.dataset.e), partPay: b => partPay(b.dataset.id, b.dataset.w, b.dataset.e), settleGap: b => settleGap(b.dataset.id, b.dataset.w), unsettle: b => unsettle(b.dataset.id, b.dataset.w),
  placePay: b => placePicker(b.dataset.id), pickPlace: b => pickPlace(b.dataset.id, b.dataset.w, b.dataset.e), restOk: b => restOk(b.dataset.id),
  receiveForm: b => receiveForm(b.dataset.id),
  openReceipt: b => receiptDetail(b.dataset.id),
  deleteReceipt: b => deleteReceipt(b.dataset.id),
  landedPdf: b => landedPdf(b.dataset.id),
  wayAsk: b => wayAsk(b.dataset.id), wayNo: b => wayNo(b.dataset.e), wayGoods: b => goodsForm(b.dataset.id, b.dataset.i, b.dataset.e), wayCost: b => wayCost(b.dataset.e), wayCosts: b => costsForm(b.dataset.id), openLoad: b => loadDetail(b.dataset.id), loadStage: b => loadStage(b.dataset.id, b.dataset.v),
  loadForm: b => loadForm(b.dataset.id), deleteLoad: b => deleteLoad(b.dataset.id), dropGoods: b => dropGoods(b.dataset.id, +b.dataset.i), moveGoods: b => moveGoods(b.dataset.id, +b.dataset.i), arrive: b => arriveForm(b.dataset.id), countLoad: b => countLoad(b.dataset.id), reopenLoad: b => reopenLoad(b.dataset.id), stockWay: () => goStock('way'),
  addRecvLine: () => { $('.rlines').insertAdjacentHTML('beforeend', recvLine()); refreshReceive($('#sheet form')); },
  pasteRecv: () => pasteReceive($('#sheet form')),
  delRecvLine: b => { if ($$('.rline').length > 1) b.closest('.rline').remove(); refreshReceive($('#sheet form')); },
  addCostLine: () => { $('.clines').insertAdjacentHTML('beforeend', costLine({ t: 'duty', split: 'value' })); refreshReceive($('#sheet form')); },
  delCostLine: b => { b.closest('.cline').remove(); refreshReceive($('#sheet form')); },
  itemForm: b => itemForm(b.dataset.id),
  openItem: b => itemDetail(b.dataset.id),
  openMove: b => openMove(b),
  outForm: b => outForm(b.dataset.id),
  addOutLine: () => { $('.olines').insertAdjacentHTML('beforeend', outLine()); refreshOut($('#sheet form')); },
  delOutLine: b => { if ($$('.oline').length > 1) b.closest('.oline').remove(); refreshOut($('#sheet form')); },
  openOut: b => outDetail(b.dataset.id),
  deleteOut: b => deleteOut(b.dataset.id),
  countSheet: () => countSheet(),
  stockPdf: () => stockPdf(),
  countPdf: () => countPdf(),
  sellStock: b => { if (b.dataset.id && itemOf(b.dataset.id)) shopQ = itemOf(b.dataset.id).name; shopSheet(); },
  cartStep: b => cartSet(b.dataset.id, (cart[b.dataset.id] || 0) + Number(b.dataset.d)),
  shopCat: b => { const f = $('#sheet form[data-form=shopFind]'); f.elements.q.value = ''; showShop('', b.dataset.v); },
  checkout: () => checkout(),
  deliveryForm: b => deliveryForm(b),
  openDelivery: b => deliveryDetail(b.dataset.id),
  receiveDelivery: b => receiveDelivery(b.dataset.id),
  remakeDelivery: b => remakeDelivery(b.dataset.id),
  deleteDelivery: b => deleteDelivery(b.dataset.id),
  addGeo: b => addGeo(b),
  approvePrice: b => approvePrice(b.dataset.id),
  prices: () => pricesSheet(),
  setPrice: b => setPrice(b.dataset.id, b.dataset.price, false, b.dataset.back),
  setAllPrices: () => setPrice('', 0, true),
  useSuggest: b => { const i = b.closest('form').elements.price; i.value = b.dataset.price; i.focus(); },
  refusePrice: b => refusePrice(b.dataset.id),
  repayForm: b => repayForm(b.dataset.id),
  editWorker: async b => { if (await unlock('Enter the password to change this employee.')) workerForm(workerOf(b.dataset.id)); },
  markLeft: async b => { if (await unlock('Enter the password to record that this employee has left.')) leftForm(b.dataset.id); },
  payWorker: b => payForm(b.dataset.id, b.dataset.pay, b.dataset.approval),
  settle: b => settleWorker(b.dataset.id),
  addAbsence: b => absenceForm(b.dataset.id),
  openAbsence: b => absenceSheet(b.dataset.id),
  addOffHere: b => addOffHere(b),
  workerStatement: b => workerStatement(b.dataset.id),
  projectStatement: b => projectStatement(b.dataset.id),
  payeeStatement: b => payeeStatement(b.dataset.name),
  regulars: () => regularsSheet(),
  addRegular: async () => { if (await unlock('Enter the password to add a regular payment.')) regularForm(); },
  openRegular: b => regularDetail(b.dataset.id),
  editRegular: async b => { if (await unlock('Enter the password to change this regular payment.')) regularForm(regularOf(b.dataset.id)); },
  delRegular: b => deleteRegular(b.dataset.id),
  payRegular: b => payRegular(b.dataset.id),
  banks: () => banksSheet(),
  addBank: async () => { if (await unlock('Enter the password to add a bank account.')) bankForm(); },
  openBank: b => bankDetail(b.dataset.id),
  editBank: async b => { if (await unlock('Enter the password to change this bank account.')) bankForm(bankOf(b.dataset.id)); },
  delBank: b => deleteBank(b.dataset.id),
  copyBank: b => copyBank(b),
  docs: () => docsSheet(),
  cards: () => cardsSheet(), card: b => cardSheet(b.dataset.id, b.dataset.w), cardView: b => { const f = b.closest('form'); showCardView(f, b.dataset.k); drawCards(f); }, placeOn: b => placeCardPic(b.closest('form')), placeDone: b => endPlacing(b.closest('form')), placeBack: b => endPlacing(b.closest('form'), true), zoomStep, cardOut: b => cardOut(b), cardDel: b => cardDelete(b.dataset.id),
  addDoc: b => docForm(null, b.dataset.in),
  docGroup: b => docGroup(b.dataset.id),
  docCo: b => { b.closest('form').elements.owner.value = b.dataset.name; },
  openDoc: b => { docsIn = b.dataset.in || ''; docDetail(b.dataset.id); },
  editDoc: async b => { if (await unlock('Enter the password to change this document.')) docForm(docOf(b.dataset.id)); },
  renewDoc: async b => { if (await unlock('Enter the password to renew this document.')) renewForm(b.dataset.id); },
  delDoc: b => deleteDoc(b.dataset.id),
  alerts: async () => { if (await unlock('Enter the password to change the morning email.')) alertsSheet(); },
  testAlerts: () => saveAlerts($('#sheet form[data-form=alerts]'), true),
  sales: () => salesSheet(),
  newInvoice: b => invoiceForm(b.dataset.type, null, b.dataset.client),
  clients: () => clientsSheet(),
  addClient: () => clientForm(),
  openClient: b => clientDetail(b.dataset.id),
  editClient: b => clientForm(clientOf(b.dataset.id)),
  delClient: b => deleteClient(b.dataset.id),
  openInvoice: b => invoiceDetail(b.dataset.id),
  payInvoice: b => payInvoice(b.dataset.id),
  quoteToInvoice: b => invoiceForm('invoice', invOf(b.dataset.id)),
  copyInvoice: b => { const x = invOf(b.dataset.id); if (x) invoiceForm(x.type, x); },
  cancelInvoice: b => cancelInvoice(b.dataset.id),
  remakeInvoice: b => remakeInvoice(b.dataset.id),
  addLine: () => { $('.ilines').insertAdjacentHTML('beforeend', lineRow()); $('.iline:last-child input').focus(); },
  advances: () => advancesSheet(),
  textSize: () => textSizeSheet(), look: () => lookSheet(), tasks: () => goTasks(), tickTask: b => tickTask(b), linkTask: b => linkTaskSheet(b.dataset.id), pickTaskPay: b => linkTask(b.dataset.id, b.dataset.task), unlinkTask: b => unlinkTask(b.dataset.id), taskOfPay: b => taskOfPay(b.dataset.id), slipTask: b => slipTask(b), newTask: () => taskForm(), editTask: b => taskForm(needOf(b.dataset.id)), payTask: b => payTask(b.dataset.id), taskBack: b => taskBack(b.dataset.id),
  budgets: () => budgetsSheet(),
  ssp: () => sspSheet(),
  doubles: () => doublesSheet(),
  notDouble: b => notDouble(b.dataset.key),
  lostSeen: () => { S = { ...S, lost: [] }; save(); render(); },
  retryUploads: () => { uploadFails.clear(); uploadErr = ''; uploadFiles(); },
  revealSsp: async () => { if (await pinPrompt({ why: 'Enter your code to see the balances' })) { showMoney = true; sspSheet(); } },
  addExchange: () => exchangeForm(),
  openExchange: b => exchangeDetail(b.dataset.id),
  editExchange: async b => { if (await unlock('Enter the password to change this.')) exchangeForm(xOf(b.dataset.id)); },
  delExchange: b => deleteExchange(b.dataset.id),
  convertExchange: async b => {
    // with an older sheet script the payment would leave the sheet while the change waits on this phone: balances would be wrong
    if (S.link && (S.link.v || 0) < 20) return say('First update the Google Sheet script to version 20 (Settings → Show me how). Then turn this payment into a change.');
    const e = S.expenses.find(x => x.id === b.dataset.id && !x.deleted); if (e && await unlock('Enter the password to turn this payment into a change.')) exchangeForm(null, e);
  },
  paySsp: () => expenseForm(null, { cur: 'SSP' }),
  addAlloc: () => { $('#sheet .allocs').insertAdjacentHTML('beforeend', allocRow()); refreshOrder($('#sheet form')); },
  delAlloc: b => { const f = b.closest('form'); b.closest('.alloc-row').remove(); refreshOrder(f); },
  openNeed: b => needDetail(b.dataset.id),
  editNeed: b => needForm(needOf(b.dataset.id)),
  delNeed: b => deleteNeed(b.dataset.id),
  needStep: b => needStep(b.dataset.id, b.dataset.to),
  addQuote: b => quoteForm(b.dataset.id),
  delQuote: b => deleteQuote(b.dataset.id, b.dataset.q),
  orderNeed: b => orderForm(b.dataset.id, b.dataset.q),
  shipNeed: b => shipForm(b.dataset.id),
  addSpec: b => { // a detail line; a suggested label fills the first empty line
    const rows = $('#sheet .specs'), free = $$('.spec-row', rows).find(r => !$('[name=sk]', r).value && !$('[name=sv]', r).value);
    if (b.dataset.k && free) $('[name=sk]', free).value = b.dataset.k; else rows.insertAdjacentHTML('beforeend', specRow([b.dataset.k || '', '']));
    const row = b.dataset.k && free ? free : rows.lastElementChild; $(b.dataset.k ? '[name=sv]' : '[name=sk]', row).focus();
  },
  delSpec: b => b.closest('.spec-row').remove(),
  suppliers: () => suppliersSheet(),
  addSupplier: () => supplierForm(),
  openSupplier: b => supplierDetail(b.dataset.id),
  editSupplier: b => supplierForm(supOf(b.dataset.id)),
  delSupplier: b => deleteSupplier(b.dataset.id),
  inspect: b => inspectSheet(b.dataset.id),
  inspPdf: b => inspPdf(b.dataset.id, !!b.dataset.blank),
  copyText: b => copyText(b),
  makeAdvance: b => makeAdvance(b.dataset.id),
  undoAdvance: b => undoAdvance(b.dataset.id),
  notAdvance: b => notAdvance(b.dataset.id, !!b.closest('.sugg')),
  empAdvance: b => empAdvanceSheet(b.dataset.id),
  takeAdvance: async b => { if (await unlock('Enter the password to take from the advance.')) takeForm(b.dataset.id); },
  useSuggestion: b => useSuggestion(b.dataset.key),
  notRegular: b => notRegular(b.dataset.key),
  delLine: b => { const all = $$('.iline'); if (all.length > 1) b.closest('.iline').remove(); else $$('input', b.closest('.iline')).forEach(i => (i.value = '')); refreshInvoice($('#sheet form')); },
};
const FORMS = { card: saveCard, wages: saveWages, wrongMoney: saveWrongMoney, pushSetup: savePushSetup, ask: saveAsk, reply: saveReply, expense: saveExpense, credit: saveCredit, move: saveMove, assign: saveAssign, bulk: saveBulk, project: saveProject, settings: saveSettings, setup: doSetup, join: doJoin, connect: doConnect, import: doImport,
  signin: doSignIn, setupLogins: doSetupLogins, user: saveUserForm, password: doChangePassword, slip: saveSlip, worker: saveWorker, profile: saveProfile, repay: saveRepay, item: saveItem, receive: saveReceive, wayGoods: saveGoods, wayCosts: saveCosts, wayPapers: saveWayPapers, load: saveLoad, arrive: saveArrival, countLoad: sendCount, bundle: saveBundle, stockOut: saveStockOut, count: saveCount, delivery: saveDelivery, dnReceipt: saveDnReceipt,
  stockFilter: filterStock, payFind: f => { $('#payList').innerHTML = payRows(f.dataset.id, f.dataset.w, f.elements.q.value); }, taskPayFind: f => { $('#taskPays').innerHTML = taskPayRows(f.dataset.id, f.elements.q.value); }, shopFind: f => showShop(f.elements.q.value, ''), stockMonth: f => stockReport(f.elements.month.value), left: saveLeft, pay: savePay, final: saveFinal, absence: saveAbsence, contacts: saveContacts, checkPaper, regular: saveRegular, bank: saveBank, doc: saveDoc, renew: saveRenew, alerts: saveAlerts, client: saveClient, invoice: saveInvoice, take: saveTake, empAdvance: saveEmpAdvance,
  taskQuick: quickTask, task: saveTask, report: saveReport, taskFilter: filterTasks, need: saveNeed, quote: saveQuote, order: saveOrder, ship: saveShip, supplier: saveSupplier, inspect: saveInspection, budgets: saveBudgets, exchange: saveExchange };

function refreshAmount(input) {
  const n = parseAmount(input.value);
  input.closest('.fld').querySelector('.amt-preview').textContent = bigSay(n, formCur(input.form));
  refreshRate(input.form);
}
// "≈ $55.56" under the SSP rate, so a mistyped rate shows at once
function refreshRate(f) {
  const out = f && $('.rate-usd', f);
  if (!out) return;
  const rate = parseAmount(f.elements.rate.value), amt = f.elements.amount ? parseAmount(f.elements.amount.value) : null;
  out.textContent = rate === null ? '' : amt === null ? `1 USD = ${plain(rate)} SSP` : `${money(amt, 'SSP')} is about ${money(Math.round(amt / rate * 100) / 100, 'USD')}`;
}
document.addEventListener('click', e => {
  const k = e.target.closest('[data-pin]');
  if (k) return pinKey(k.dataset.pin);
  const b = e.target.closest('[data-act]');
  if (b && ACTIONS[b.dataset.act]) ACTIONS[b.dataset.act](b);
});
document.addEventListener('submit', e => {
  if (e.target.id === 'lkPwForm') return pinPassword(e);
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  // one tap, one entry: not again while this one is still being saved, nor from a sheet that is sliding away
  if (f.dataset.busy || f.closest('dialog:not([open])')) return;
  f.dataset.busy = '1';
  (async () => FORMS[f.dataset.form](f))().finally(() => delete f.dataset.busy);
});
document.addEventListener('input', e => {
  const t = e.target;
  t.classList.remove('bad');
  if (t.closest('.brows')) updateBulk(t.form);
  if (t.closest('.amt-in')) refreshAmount(t);
  if (t.name === 'rate' && t.form) refreshRate(t.form);
  if (t.name === 'fx') refreshFx(t.form);
  if (t.name === 'zoom' && t.form && t.form._frame) zoomFramer(t.form, +t.value);
  if (t.form && t.form.dataset.form === 'pay') { if (t.name === 'amount') t.form.dataset.typed = '1'; refreshPay(t.form, t); }
  if (t.form && t.form.dataset.form === 'expense' && ['paidTo', 'reason'].includes(t.name)) refreshHabit(t.form);
  if (t.form && ['repay', 'empAdvance'].includes(t.form.dataset.form)) refreshBack(t.form, t);
  if (t.form && t.form.dataset.form === 'wages') refreshWages(t.form, t);
  if (t.form && t.form.dataset.form === 'expense' && t.name === 'amount') t.form.dataset.typed = '1'; // a regular payment's amount no longer follows the periods
  if (t.form && t.form.dataset.form === 'worker') refreshOld(t.form);
  if (t.form && t.form.dataset.form === 'invoice') refreshInvoice(t.form);
  if (t.name === 'rows' && t.form && t.form.dataset.form === 'import') previewImport(t.form);
  if (t.name === 'invite' && t.form) { inviteHint(t.form); if (parseInvite(t.value)) qrStart(); }
  if (t.id === 'cardQ') { $('#cardRes').innerHTML = cardRows(t.value); loadThumbs(); }
  if (t.name === 'cardZoom' && cardPic) shiftCardPic(t.form, 0, 0, t.value / cardPic.at[0]);
  else if (t.form && t.form.dataset.form === 'card' && t.type !== 'file') cardTyped(t.form);
  if (t.id === 'findQ') $('#findRes').innerHTML = findHtml(t.value);
  if (t.id === 'q') { histQuery = t.value; $('#histRes').innerHTML = histResults(); }
  if (t.form && t.form.dataset.form === 'taskFilter' && t.name === 'q') filterTasks(t.form);
  if (t.form && t.form.dataset.form === 'exchange') refreshExchange(t.form, t);
  // a new item's category follows its name until one is chosen by hand
  if (t.name === 't' && t.form && t.form.dataset.form === 'need' && !t.form.dataset.catSet) { const c = guessCat(t.value), sel = t.form.elements.cat; if ([...sel.options].some(o => o.value === c) && sel.value !== c) { sel.value = c; $('.spec-sugg', t.form).outerHTML = specChips(c); } }
  if (t.form && t.form.dataset.form === 'inspect') keepInspDraft(t.form, t);
  if (t.form && t.form.dataset.form === 'order') refreshOrder(t.form, t);
  // the warehouse
  if (t.form && ['receive', 'wayGoods', 'wayCosts'].includes(t.form.dataset.form)) refreshReceive(t.form);
  if (t.form && t.form.dataset.form === 'arrive') arriveCheck(t.form);
  if (t.form && t.form.dataset.form === 'stockFilter') filterStock(t.form);
  if (t.form && t.form.dataset.form === 'taskPayFind') $('#taskPays').innerHTML = taskPayRows(t.form.dataset.id, t.value);
  if (t.form && t.form.dataset.form === 'payFind') $('#payList').innerHTML = payRows(t.form.dataset.id, t.form.dataset.w, t.value);
  if (t.form && t.form.dataset.form === 'shopFind') showShop(t.value, '');
  if (t.dataset.cart !== undefined) cartSet(t.dataset.cart, parseNum(t.value) || 0);
  if (t.form && t.form.dataset.form === 'count') refreshCount(t.form);
  if (t.dataset.sent !== undefined) refreshDnReceipt(t.form);
  if (t.form && t.form.dataset.form === 'stockOut') refreshOut(t.form);
  if (t.form && t.form.dataset.form === 'invoice' && t.name === 'price') t.dataset.typed = '1'; // a price typed by hand stays when the money or rate changes
  if (t.form && t.form.dataset.form === 'invoice' && t.name === 'rate') { $$('.iline', t.form).forEach(r => pickStockLine(r, false)); refreshInvoice(t.form); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'other' && t.form && t.form.dataset.form === 'wages' && t.value) return wagesSheet(t.value);
  if (t.name === 'cur' && t.form) {
    if (e.isTrusted) t.form.dataset.curSet = '1'; // chosen by hand: the app no longer changes it
    $$('.cur-sym', t.form).forEach(s => (s.textContent = SYM[t.value].trim()));
    $$('.amt-in input', t.form).forEach(refreshAmount);
    if ($('.brows', t.form)) updateBulk(t.form);
    $$('.ratef', t.form).forEach(l => { l.hidden = t.value !== 'SSP'; $('input', l).required = !l.hidden; });
    refreshRate(t.form);
  }
  if (t.dataset.attach !== undefined) attachPicked(t);
  if (t.dataset.bundle !== undefined) bundlePicked(t);
  if (t.form && t.form.dataset.form === 'bundle') bundleCount(t.form);
  if (t.name === 'cardPhoto') cardPicked(t);
  if (t.dataset.slip !== undefined && t.type === 'file') slipPicked(t);
  if (t.dataset.way !== undefined && t.type === 'file') wayPapers(t);
  if (t.dataset.specpic !== undefined) { specPicked(t.closest('.spec-row'), t.files[0]); t.value = ''; }
  if (t.dataset.mysig !== undefined) saveMySig(t);
  if (t.dataset.qrphoto !== undefined) scanPhoto(t);
  if (t.dataset.replace !== undefined) replaceFile(t);
  if (t.name === 'photo' && t.type === 'file' && t.form) startFramer(t);
  if (t.form && t.form.dataset.form === 'pay' && t.name === 'month') refreshPay(t.form, t);
  if (t.name === 'm' && t.closest('.iline')) pickStockLine(t.closest('.iline'), true);
  if (t.name === 'cur' && t.form && t.form.dataset.form === 'invoice') $$('.iline', t.form).forEach(r => pickStockLine(r, false));
  if (t.form && ['receive', 'wayGoods', 'wayCosts'].includes(t.form.dataset.form)) refreshReceive(t.form);
  if (t.form && t.form.dataset.form === 'arrive') arriveCheck(t.form);
  if (t.form && t.form.dataset.form === 'stockOut') refreshOut(t.form);
  if (t.name === 'how' && t.form && t.form.dataset.form === 'delivery') refreshDelivery(t.form);
  if (t.name === 'sigby' && t.form && t.form.dataset.form === 'dnReceipt') refreshDnReceipt(t.form);
  if (t.form && t.form.dataset.form === 'stockMonth') stockReport(t.value);
  if (t.name === 'role' && t.form && t.form.dataset.form === 'user') { $('.sees', t.form).hidden = t.value !== 'manager'; $('.off-fld', t.form).hidden = t.value !== 'manager'; $('.cards-fld', t.form).hidden = t.value === 'admin'; }
  if (t.form && t.form.dataset.form === 'worker') refreshOld(t.form);
  if (t.name === 'kind' && t.form && t.form.dataset.form === 'doc') refreshDocKind(t.form);
  if (t.name === 'look' && t.form && t.form.dataset.form === 'look') setLook(t.value, t.closest('label'));
  if (t.name === 'size' && t.form && t.form.dataset.form === 'textSize') { setTextSize(t.value); render(); }
  if (t.name === 'periods' && t.form && t.form.dataset.form === 'expense') refreshPeriods(t.form);
  if (t.form && t.form.dataset.form === 'invoice') refreshInvoice(t.form);
  if (t.name === 'pick' && t.form) updatePick(t.form);
  if (t.form && t.form.dataset.form === 'taskFilter' && t.name !== 'q') filterTasks(t.form);
  if (t.form && t.form.dataset.form === 'inspect') keepInspDraft(t.form, t);
  if (t.name === 'cat' && t.form && t.form.dataset.form === 'need') { t.form.dataset.catSet = '1'; $('.newcat', t.form).hidden = t.value !== '__new'; $('.spec-sugg', t.form).outerHTML = specChips(t.value); }
  if (t.name === 'sup' && t.form) { const ns = $('.newsup', t.form); if (ns) ns.hidden = t.value !== '__new'; }
  if (t.name === 'pay' && t.form && t.form.dataset.form === 'order') $('.payf', t.form).hidden = !t.checked;
  if (t.form && t.form.dataset.form === 'order') refreshOrder(t.form, t);
  if (t.name === 'others' && t.form) { $$('.pick[data-other="1"]', t.form).forEach(row => { row.hidden = !t.checked; if (!t.checked) $('input', row).checked = false; }); updatePick(t.form); }
  if (t.name === 'project' && t.form) { const np = $('.newp', t.form); if (np) { np.hidden = t.value !== '__new'; if (!np.hidden) $('input', np).focus(); } }
  if (t.id === 'month') { histMonth = t.value; $('#histRes').innerHTML = histResults(); }
  if (t.id === 'restoreFile') { doRestore(t.files[0]); t.value = ''; }
});
// pasting an invite replaces the box (it may already hold the link) instead of adding to it
document.addEventListener('paste', e => {
  const t = e.target;
  // a picture pasted on a detail line (only a picture: text copied from Excel or Word comes with a picture too, and stays text)
  const pic = e.clipboardData && [...e.clipboardData.items].find(i => i.kind === 'file' && i.type.startsWith('image/'));
  if (pic && t.closest && t.closest('.spec-row') && !e.clipboardData.getData('text/plain').trim()) { e.preventDefault(); return specPicked(t.closest('.spec-row'), pic.getAsFile()); }
  if (t.name !== 'invite' || !e.clipboardData) return;
  e.preventDefault();
  t.value = e.clipboardData.getData('text').trim();
  t.dispatchEvent(new Event('input', { bubbles: true }));
});
// another tab of this app saved something: pick it up so neither tab overwrites the other
addEventListener('storage', e => { if (e.key === KEY) { S = load(); render(); } if (e.key === SESSION_KEY) { session = loadSession(); if (!signedIn() && pin) pinDone(false); render(); } });
// sync as soon as the internet comes back, when the app is reopened, and every few minutes
addEventListener('online', () => scheduleSync(0));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { scheduleSync(0); checkForUpdate(); } });

/* the code pad: typing on a keyboard works too; opening the app can't be skipped */
document.addEventListener('keydown', e => {
  if (!pin || pin.mode === 'pass' || !$('#lock').open) return;
  if (/^\d$/.test(e.key)) { e.preventDefault(); pinKey(e.key); }
  else if (e.key === 'Backspace') { e.preventDefault(); pinKey('del'); }
});
$('#lock').addEventListener('cancel', e => { if (pin && pin.mandatory) e.preventDefault(); else if (pin) { e.preventDefault(); pinKey('cancel'); } });
$('#lock').addEventListener('close', () => { if (locked() && !$('#lock').open) $('#lock').showModal(); }); // closed by the browser anyway: open again
// Leaving the app locks it: coming back asks for the code. Not when the app itself sent you away for a moment
// (the camera, choosing a file, the share sheet) — that is consumed by the next return.
// ponytail: a picker that was cancelled without leaving keeps the pass until the next return within 5 minutes
let leftAt = 0, pickerAt = 0;
// the camera question or the share sheet is over: if it never took the app off the screen, the pass ends with it
function pickerDone() { const at = pickerAt; setTimeout(() => { if (pickerAt === at && !document.hidden) pickerAt = 0; }, 1000); }
document.addEventListener('click', e => {
  const t = e.target;
  if ((t.type === 'file') || t.closest('label')?.querySelector('input[type=file]') || t.closest('[data-act=shareShown], [data-act=shareInvite]')) pickerAt = Date.now();
}, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leftAt = Date.now(); return; }
  const mine = pickerAt && Date.now() - pickerAt < 5 * 60e3;
  pickerAt = 0;
  if (leftAt && !mine) lockApp();
});
setInterval(() => { if (!document.hidden) syncNow(); }, SYNC_EVERY_MS);
// iPhone (and Chrome on Android): the on-screen keyboard covers the bottom of the screen without making the page shorter, so a
// sheet standing on the bottom edge was slid up and its title went out of sight. While the keyboard is up, the open sheet stands
// on the keyboard and is no taller than what is seen (not when the page is only zoomed in).
function fitSheet() {
  const v = window.visualViewport, d = $('#sheet');
  const up = d.open && v.scale < 1.01 && innerHeight - v.height > 120;
  d.style.marginBottom = up ? `${Math.max(0, innerHeight - v.height - v.offsetTop)}px` : '';
  d.style.maxHeight = up ? `${v.height - 8}px` : '';
  d.classList.toggle('short', up && isDesk() && v.height < 480); // an iPad held sideways: the little room left goes to the boxes, the button bar scrolls with them
}
if (window.visualViewport) { visualViewport.addEventListener('resize', fitSheet); visualViewport.addEventListener('scroll', fitSheet); }
setInterval(renderLock, 10000);

if (S) { S = migrate(S); save(); repairImportedMoves(); }
loadOutbox().then(() => { if (outbox.length) uploadFiles(); });
const openWith = new URLSearchParams(location.search).get('do'); // the app icon's own menu (manifest shortcuts)
if (S && location.hash) history.replaceState(null, '', location.pathname);
if (location.search) history.replaceState(null, '', location.pathname + location.hash); // drop ?v= left by an update
render();
// opening the app asks for the code (a phone signed in before codes existed chooses one now) — not again when the app has just
// restarted itself to update; what it was opened for comes after the code
(justUpdated && quick() ? Promise.resolve(true) : lockApp()).then(open => {
  if (!S || mustSignIn() || (signedIn() && !open)) return;
  // a computer's code that came as a link (someone may have sent it) never asks to sign that computer in: only the app's own scanner does
  if (linkHash && signedIn()) devicesSheet(true);
  else if (openWith === 'expense') expenseForm();
  else if (openWith === 'wages') wagesSheet();
});
checkForUpdate();
if ($('form[data-form=join]')) inviteHint($('form[data-form=join]'));
scheduleSync(0);
// offline support: the service worker keeps a copy of the app on the device
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // a new version was installed in the background: switch to it now, not on the next open
  const hadCopy = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadCopy) return; // very first install: this page is already the newest
    if ($('#sheet').open) toast('A new version is ready. It opens when you close this window');
    restartApp();
  });
  // asked for at the start, whenever the app is looked at or the internet is back, and every minute until there is a copy; then for
  // whatever is still missing of it
  const keepCopy = async () => {
    clearTimeout(keepCopy.t);
    try {
      const had = await navigator.serviceWorker.getRegistration(), reg = had || await navigator.serviceWorker.register('sw.js');
      if (!reg.active) keepCopy.t = setTimeout(keepCopy, 60e3);
      if (had) await had.update();
      if (reg.active) reg.active.postMessage({ fill: true });
    } catch (e) { console.warn('Offline copy not installed:', e.message); }
  };
  keepCopy();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) keepCopy(); });
  addEventListener('online', keepCopy);
}
