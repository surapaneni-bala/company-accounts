// Opens every screen of the built app in a real (headless) Chrome at phone widths and reports what would spoil it on a
// phone: anything wider than the screen (the page then pans sideways or looks zoomed out), any text box whose text is
// under 16px (an iPhone zooms in when it is tapped, and stays zoomed), titles or buttons cut off or overlapping, and
// boxes that touch or boxes side by side that do not line up (the screen looks crowded).
// Owner, 23 Oct 2026: "some pages are already zoomed", "the titles are misplaced".
//
// 1. Start Chrome:  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
//                   --remote-debugging-port=9333 --user-data-dir=/tmp/chrome-layout about:blank &
// 2. Serve the app: node tools/pages-like-server.js docs 8795 &
// 3. Run:           node tools/layout-check.js http://127.0.0.1:8795/ [--shots DIR] [--widths 768,1024] [--only menu,accounts]
//    --widths 820x1180,1180x820   a width with a height is an iPad: touch, and Safari's way of calling itself a Mac
//    --text 1.3     with the text size set to Larger
//    --look dark    in the dark look (Settings, Appearance), and every word there is checked against what is behind it; --look light: the same check in the light one
//    --shots DIR    also saves a picture of every screen at every width (DIR/<width>-<nn>-<screen>.png)
// Exits 1 when something is found; prints each screen, width and element.
'use strict';
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2), url = args.find(a => /^https?:/.test(a)) || 'http://127.0.0.1:8795/';
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : '';
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : []; // --only menu,accounts: just these screens
const TEXT = args.includes('--text') ? args[args.indexOf('--text') + 1] : '1'; // --text 1.3: with the letters larger (Settings → Text size)
const LOOK = args.includes('--look') ? args[args.indexOf('--look') + 1] : ''; // --look dark
const WIDTHS = args.includes('--widths') ? args[args.indexOf('--widths') + 1].split(',').map(w => (w.includes('x') ? w : Number(w))) : [300, 320, 360, 375, 412]; // 300: a 360px phone with large text (Android font size, also in the APK)

// runs in the page: sample records for every screen; window.__show(i) opens screen i
const SETUP = () => {
  unlock = async () => true; confirm = () => true;
  const at = '2026-10-20T09:00', by = 'Amina', long = 'A very long name that keeps going without any break to see what happens';
  const E = (id, extra = {}) => ({ id, cur: 'USD', amount: 1250.5, paidTo: 'Sample Hardware Supplies Limited', reason: 'Cement 42.5, fifty bags for the slab of the second floor', location: 'Juba', project: 'P-1', mode: 'Cash', at, by, createdAt: at + ':00', ...extra });
  S = { v: 2, pass: null, ...noRecords(), kindsSeen: KINDS_SEEN, dev: 'TST', dirty: [], base: {}, settingsU: 1, createdAt: at + ':00', lastBackup: null, link: null, company: 'Brookfield Enterprises Limited', seq: {}, lastBy: by, lastRate: 4500,
    projects: [{ id: 'P-1', name: 'G+2 Villa project near Fire Tree', value: 250000, valueCur: 'USD', buyBudget: 50000 }],
    expenses: [E('E-1'), E('E-2', { cur: 'SSP', amount: 18694000, rate: 4500 }), E('E-3', { reason: 'Exchange USD to SSP', paidTo: 'Not recorded' }), E('E-4', { by: 'Tomas', reason: 'Cement 42.5', paidTo: 'Sample Hardware' }), E('E-6', { reason: 'Transfer ref TRX20261020000123456789000111', paidTo: 'SupercalifragilisticexpialidociousBuildingMaterialsLimited' }), E('E-5', { advance: true, advanceTotal: 2000 })],
    credits: [{ id: 'R-1', cur: 'USD', amount: 100000, project: 'P-1', mode: 'Bank', at, by, createdAt: at + ':00' }],
    workers: [{ id: 'W-1', name: 'Henry Carpenter', job: 'Carpenter', wage: 250, cur: 'USD', start: '2026-08-22', status: 'active' }, { id: 'W-2', name: 'Nabakooza Rita Mary Long-Surname', job: 'Office manager and site accounts', wage: 400, cur: 'USD', start: '2026-07-01', status: 'active' }],
    regulars: [{ id: 'G-1', name: 'Internet', paidTo: 'Smart Network', cur: 'USD', amount: 100, every: 1, first: '2026-09-24', mode: 'Cash', project: '' }],
    banks: [{ id: 'B-1', bank: 'Sample Bank', accName: 'Brookfield Enterprises Ltd', number: '2000000000001', cur: 'SSP', branch: 'Main Branch, Juba, South Sudan' }, { id: 'B-2', bank: 'Sample Bank', accName: 'Brookfield Enterprises Ltd', number: '2000000000002', cur: 'USD', branch: 'Main Branch, Juba, South Sudan' }],
    cards: [{ id: 'Z-1', name: 'Henry Carpenter', job: 'Carpenter', worker: 'W-1', phone: '+211 900 000 000', no: 'BE-0001', blood: 'O+', issued: '2026-01-05', valid: '2026-10-31', made: { id: '2026-01-05', visit: '2026-10-02' } }, { id: 'Z-2', name: 'Emmanuel Lado Wani Gismalla-Long Surname', job: 'Senior Procurement and Logistics Manager', no: 'BE-0002', valid: '2028-12-31', made: {} }],
    docs: [{ id: 'V-1', title: 'Trading licence', kind: 'company', owner: 'Brookfield', expires: '2026-11-01' }, { id: 'V-2', title: 'Tax clearance certificate', kind: 'company', owner: 'Sample Industries Ltd', expires: '2027-03-18' }, { id: 'V-3', title: 'Memorandum and articles (pages 1, 2, 26)', kind: 'company', owner: 'Sample Industries' }, { id: 'V-4', title: 'Insurance', kind: 'vehicle', owner: 'KAA 123B truck', expires: '2027-01-10' }],
    clients: [{ id: 'K-1', name: 'Sample Client Ltd', phone: '+211 000 000 000' }],
    invoices: [{ id: 'I-1', type: 'invoice', no: 'INV-0001', client: 'K-1', date: '2026-10-11', due: '2026-10-25', cur: 'USD', items: [{ t: 'Cement', qty: 20, unit: 'bags', price: 15 }], tax: 0 }],
    suppliers: [{ id: 'U-1', name: 'Factory One — sofas and beds', kind: 'factory', city: 'Foshan', country: 'China', phone: '+86 000 0000 0000', wechat: 'sample-wechat-id', market: 'Lecong furniture market, hall 3, shop 12' }],
    trips: [{ id: 'J-1', to: 'Guangzhou & Foshan', country: 'China', who: ['Amina', 'Tomas'], out: '2026-10-20', back: '2026-10-27', purpose: 'Furniture, lights and tiles for the villa', budget: 20000 }],
    exchanges: [{ id: 'X-1', at, usd: 1000, ssp: 4500000, from: 'Cash', to: 'Cash', with: 'Forex bureau' }],
    needs: [{ id: 'N-1', t: 'Sofa, L-shape', cat: 'Furniture & décor', status: 'ordered', qty: 3, unit: 'pcs', project: 'P-1', area: 'Living room', where: 'China', pri: 1, tags: ['villa'], trip: 'J-1',
      specs: [['Colour', 'Beige'], ['Size (L × W × H)', '3.2 m × 1.8 m × 0.85 m'], ['Seating arrangement', long]], notes: long, quotes: [{ id: 'q1', sup: 'U-1', price: 6800, cur: 'CNY', moq: '1 set', lead: '20 days', at: '2026-10-21' }],
      order: { sup: 'U-1', price: 6800, cur: 'CNY', rate: 7.1, qty: 3, date: '2026-10-21', alloc: [{ p: 'P-1', q: 2 }] }, steps: { tobuy: '2026-10-19', ordered: '2026-10-21' } },
      { id: 'N-2', t: long, cat: 'Doors & windows', status: 'tobuy', qty: 40, unit: 'm²', under: 'N-1', steps: { tobuy: '2026-10-19' } },
      { id: 'N-3', t: 'Ceiling fans', cat: 'Electronics & appliances', status: 'idea', steps: { idea: '2026-10-19' } }],
    stock: [{ id: 'M-1', name: 'Rebar 12 mm × 12 m', unit: 'bars', cat: 'Steel', code: 'RB12', bin: 'Yard A', min: 400, markup: 10, price: 13.5 }, { id: 'M-2', name: 'Rebar 16 mm × 12 m', unit: 'bars', cat: 'Steel', code: 'RB16', markup: 10, price: 24.02 },
      { id: 'M-3', name: long, unit: 'pcs', cat: 'Hardware & tools', markup: 10, price: 3.25 }],
    receipts: [{ id: 'Y-1', date: '2026-10-28', ref: 'PI-2026-118', from: 'Steel mill', origin: 'Uganda', gcur: 'USD', lines: [{ m: 'M-1', qty: 470, amt: 3906.49, kg: 5008 }, { m: 'M-2', qty: 792, amt: 11712.73, kg: 15016 }, { m: 'M-3', qty: 1000, amt: 2000, kg: 500 }],
      costs: [{ t: 'freight', what: 'Truck Kampala → Juba', amt: 5837, cur: 'USD', split: 'kg', pay: 'E-1', pays: ['E-1', 'E-2'] }, { t: 'duty', amt: 10530000, cur: 'SSP', rate: 4500, split: 'value' }], lc: [12.2716, 21.8348, 2.9], gpay: ['E-4'], by, createdAt: '2026-10-28T09:00:00' }],
    stockOut: [{ id: 'O-1', date: '2026-10-29', kind: 'use', project: 'P-1', to: 'Site foreman Juma', lines: [{ m: 'M-2', qty: 40 }], by, createdAt: '2026-10-29T08:00:00' }],
    deliveries: [{ id: 'D-1', no: 'DN-TST-0001', date: '2026-10-30', inv: 'I-2', to: 'Sample Client Ltd', addr: 'Gudele block 3, near the church', how: 'deliver', driver: 'Juma', phone: '+211 900 000 009', vehicle: 'SSD 123 A', charge: 25, cost: 15, cur: 'USD',
      lines: [{ m: 'M-1', qty: 60 }], status: 'done', recv: { name: 'Peter', at: '2026-10-30T15:40', lines: [{ m: 'M-1', qty: 55 }], how: 'paper', note: '5 bars bent' }, check: 'AB12-CD34', by, createdAt: '2026-10-30T11:00:00' }],
  };
  S.invoices = [...S.invoices, { id: 'I-2', type: 'invoice', no: 'INV-0002', client: 'K-1', date: '2026-10-30', cur: 'USD', items: [{ t: 'Rebar 12 mm × 12 m', m: 'M-1', qty: 100, unit: 'bars', price: 13.5, list: 13.5 }, { t: 'Delivery to Gudele', qty: 1, unit: 'trip', price: 25, dlv: true }], tax: 0, dl: 'deliver', addr: 'Gudele block 3', check: 'X', by, createdAt: '2026-10-30T10:00:00' },
    { id: 'I-3', type: 'invoice', no: 'REQ-TST-0001', client: 'K-1', date: '2026-11-01', cur: 'USD', items: [{ t: 'Rebar 16 mm × 12 m', m: 'M-2', qty: 10, unit: 'bars', price: 22, list: 24.02 }], tax: 0, ok: 'waiting', by: 'Rita', createdAt: '2026-11-01T10:00:00' }];
  // day wages: n people paid each of the last days, in pounds (the first of them already paid today); and a few typed in dollars by mistake
  const NAMES = ['One', 'Two', 'Three', 'Four', 'Five with a very long second name', 'Six'], wage = (i, d, x = {}) => E(`E-W${i}-${d}`, { cur: 'SSP', amount: [35000, 35000, 45000, 70000, 35000, 45000][i % 6], rate: 7800, paidTo: `Sample Worker ${NAMES[i] || i + 1}`, reason: ['Daily work helper', 'Daily work mason', 'Carpenter'][i % 3], project: '', at: `${plusDays(today(), -d)}T17:00`, ...x });
  const noWages = () => { S = { ...S, lastRate: 7800, expenses: S.expenses.filter(e => !/^E-[WX]\d/.test(e.id)) }; };
  window.__crew = n => { noWages(); S = { ...S, expenses: [...S.expenses, ...[3, 2, 1].flatMap(d => Array.from({ length: n }, (_, i) => wage(i, d))), ...(n ? [wage(0, 0)] : [])] }; };
  window.__wrong = n => { S = { ...S, expenses: [...S.expenses, ...Array.from({ length: n }, (_, i) => ({ ...wage(i, 1), id: `E-X${i}`, cur: 'USD', rate: undefined, reason: 'Salary and overtime' }))] }; };
  const main = t => () => { closeAll(); tab = t; render(); scrollTo(0, 0); };
  const asRole = (role, draw) => { const was = session; session = { token: 't', user: { id: role === 'admin' ? 'U-0' : 'U-1', name: role === 'admin' ? 'Sample Admin' : 'Sample Manager', username: role, role }, quick: { len: 4, tries: 0, salt: 'x', hash: 'x', asked: Date.now() } }; showMoney = role === 'admin'; draw(); session = was; };
  const empties = draw => { const was = S; S = { ...S, ...noRecords() }; draw(); S = was; };
  // tasks: decided and paid in part, finished by somebody else, only quotes yet, given to the office manager, done; with their papers
  let plain;
  const noTasks = () => { if (plain) { ({ S, session } = plain); plain = null; } };
  const withTasks = () => {
    if (!plain) plain = { S, session };
    session = { token: 't', user: { id: 'U-0', name: 'Amina', username: 'amina', role: 'admin' }, quick: { len: 4, tries: 0, salt: 'x', hash: 'x', asked: Date.now() } }; usersCache = [{ id: 'U-1', name: 'Rita Office-Manager', active: true }];
    const T = (id, x) => ({ id, kind: 'buy', cat: 'Other', status: 'tobuy', project: 'P-1', div: 'Water bottling', who: 'U-0', whoN: 'Amina', uid: 'U-0', by, createdAt: '2026-10-21T09:00:00', dueAt: '2026-10-21T09:00:00', ...x });
    const P = (id, f, x) => ({ id, for: f, fileId: 'sample-file-id-0001', type: 'attachment', name: 'quote.pdf', mime: 'application/pdf', by, createdAt: '2026-10-22T10:00:00', ...x });
    S = { ...plain.S, link: { u: 'https://example.invalid/x', v: 31, since: 1, logins: true },
      needs: [...plain.S.needs, T('N-51', { t: 'Buy the water treatment plant', status: 'ordered', qty: 1, due: plusDays(today(), -2), next: 'Ask for the photos of the finished frame', eta: plusDays(today(), 40), priv: true, quotes: [{ id: 'q1', sup: 'U-1', price: 9600, cur: 'USD', at: '2026-10-22' }], order: { sup: 'U-1', price: 9600, cur: 'USD', qty: 1, date: '2026-10-23' }, steps: { ordered: '2026-10-23' } }),
        T('N-52', { t: 'Renew the tax clearance', kind: 'work', div: 'Papers', who: 'U-1', whoN: 'Rita Office-Manager', due: today() }),
        T('N-53', { t: 'Buy the bottle blowing machine with its moulds', due: plusDays(today(), 5), next: 'Choose between the two factories', notes: 'Two moulds are enough to start.', quotes: [{ id: 'q1', sup: 'U-1', price: 11000, cur: 'USD', till: plusDays(today(), 2), at: '2026-10-22' }, { id: 'q2', sup: 'U-1', price: 78000, cur: 'CNY', lead: '35 days', at: '2026-10-23' }] }),
        T('N-54', { t: 'Hand in the water test papers', kind: 'work', div: '', who: 'U-1', whoN: 'Rita Office-Manager', due: plusDays(today(), 1), next: 'Call the laboratory first' }), T('N-55', { t: 'Get the borehole tested', kind: 'work', status: 'received', steps: { received: '2026-10-28' } })],
      expenses: [...plain.S.expenses, { ...plain.S.expenses[0], id: 'E-90', need: 'N-51', amount: 2880, paidTo: 'Factory One', reason: 'Deposit, 30%', mode: 'Bank', at: '2026-10-24T10:00' }],
      reports: [{ id: 'H-1', task: 'N-51', text: 'They agreed to the smaller pump and took $300 off.', next: 'Pay the deposit', src: 'chat', uid: 'U-0', by, createdAt: '2026-10-22T12:00:00' }, { id: 'H-2', task: 'N-52', text: 'Handed in, the receipt is in the photo.', said: 'done', uid: 'U-1', by: 'Rita Office-Manager', createdAt: '2026-10-27T12:00:00' }],
      files: [P('F-51', 'N-51', { paper: 'quote' }), P('F-52', 'N-52', { name: 'receipt.jpg', mime: 'image/jpeg' })] };
  };
  const FRESH = { view: 'me', project: '', q: '', id: '', y: 0 };
  // goods on the way: two sellers on one truck, one of them paid from a bigger payment; one slot without its items or a day; one that is late
  let bare; const withWay = () => { bare = bare || S; const g = (from, x) => ({ from, origin: 'Uganda', what: '', ref: '', gcur: 'USD', note: '', lines: [], ...x }), J = (id, to, x) => ({ id, load: 1, to, out: plusDays(today(), -12), who: [], st: 'paid', steps: { paid: plusDays(today(), -12) }, goods: [], costs: [], by, createdAt: `${plusDays(today(), -12)}T09:00:00`, ...x });
    S = { ...bare, trips: [...bare.trips, J('J-91', 'Truck from Kampala, UBL 123 X with trailer UA 4567', { st: 'border', eta: plusDays(today(), 3), steps: { paid: '2026-12-14', loaded: '2026-12-20', border: '2026-12-28' },
        goods: [g('Sample Steel Mill and Rolling Works (Uganda) Limited', { ref: 'PI-2026-118', lines: [{ m: 'M-1', qty: 470, amt: 13906.49, kg: 5008 }, { t: long, unit: 'pcs', qty: 1200, amt: 12276.29, kg: 9200 }], gpay: ['E-91'], gcut: { 'E-91': 26182.78 } }), g('Sample Hardware', { what: 'Pipes, valves and fittings', lines: [{ t: 'Gate valve 2 inch', unit: 'pcs', qty: 25, amt: 459.1, kg: 60 }] })],
        costs: [{ t: 'freight', what: 'Truck Kampala → Juba', amt: 2500, cur: 'USD', split: 'kg', pay: 'E-91', cut: { 'E-91': 2512 }, gap: { d: 12, why: 'fee' } }, { t: 'duty', amt: 10530000, cur: 'SSP', rate: 4500, split: 'value' }] }),
      J('J-92', 'Goods from Sample Buyer', { goods: [g('Sample Buyer', { origin: 'China', what: '28 orders: lights, tiles, doors', gcur: 'CNY', grate: 7.1, amt: 1178418 })] }), J('J-93', 'Truck 6', { st: 'loaded', eta: plusDays(today(), -4), goods: [g('Sample Tiles', { lines: [{ t: 'Floor tile 60 × 60', unit: 'boxes', qty: 100, amt: 2000, kg: 3000 }] })] }), J('J-94', 'Truck 5', { st: 'arrived', got: { date: plusDays(today(), -9), ys: ['Y-1'] }, goods: [g('Steel mill', { lines: [{ m: 'M-1', qty: 470, amt: 3906.49, kg: 5008 }] })] })],
      expenses: [...bare.expenses, ...[['E-91', 31152, 'Sample Steel Mill and Rolling Works (Uganda) Limited', 'Steel for the warehouse'], ['E-92', 6069, 'Sample Hardware, Kampala', 'Pipes and valves'], ['E-93', 4500, 'Sample Haulage', 'Truck from Kampala and customs']].map(([id, amount, paidTo, reason]) => ({ id, cur: 'USD', amount, paidTo, reason, location: '', project: '', mode: 'Bank', at: `${plusDays(today(), -10)}T10:00`, by, createdAt: `${plusDays(today(), -10)}T10:00:00` }))] }; };
  const wayPapersSample = () => { const was = photoText, f = { 'Customs bill of the second truck this month.pdf': 'REFERENCE NUMBER: SMPQRST\nTOTAL TAX USD 5584.00\nDATE DECLARED: 15 November 2026\nVEHICLE REG NO AAA111BCCC222D', 'fee.pdf': 'BILL REFERENCE NO:\nSMPFEEX\nTotal USD: 1000\nFreight Forwarders Association', 'invoice.pdf': 'SAMPLE\nInvoice No. MTL-26/0502\nTotal Amount: USD 26,364.20', 'photo.pdf': '' }, d = { way: '' }; photoText = async p => f[p.name]; return wayPapers({ dataset: d, files: Object.keys(f).map(n => new File(['x'], n, { type: 'application/pdf' })), value: '' }).finally(() => { photoText = was; }); };
  const wayManager = draw => { const was = S.trips; S = { ...S, trips: was.filter(j => j.load).map(({ costs, ...j }) => ({ ...j, stub: true, goods: j.goods.map(x => ({ from: x.from, what: x.what, lines: x.lines.map(({ m, t, unit, qty }) => ({ m, t, unit, qty })) })) })) }; asRole('manager', draw); S = { ...S, trips: was }; };
  // the office manager's own tasks, as the sheet gives them: without the prices
  const asManager = draw => { const was = S.needs; S = { ...S, needs: was.filter(n => n.who === 'U-1').map(({ quotes, order, ...n }) => ({ ...n, stub: true })) }; asRole('manager', draw); S = { ...S, needs: was }; };
  const screens = [
    ['menu', main('menu')], ['accounts', main('home')], ['history', main('hist')], ['projects', main('proj')], ['employees', main('staff')], ['sheet tab', main('sheet')],
    ['add expense', () => expenseForm()], ['pay from a slip', () => { expenseForm(); const f = $('form[data-form=expense]'), s = { kind: 'mobile', amount: 1481000, cur: 'UGX', charge: 1000, at: '2026-10-05T09:07', to: 'Sample Building Materials Manufacturing Company Ltd', why: '', ref: 'APCUG0001', state: 'waiting', odd: true }, p = { name: 'Screenshot 2026-10-05 at 09.07.33 from the phone.jpg' }; f._slip = { p, s }; fillSlip(f, s, { paidTo: '', reason: '', amount: '', location: f.elements.location.value }); $('.slip-in', f).innerHTML = slipSaid(f, p, s); f.elements.fx.value = '3700'; refreshFx(f); }],
    ['slip already there', () => { expenseForm(); const f = $('form[data-form=expense]'), e = S.expenses.find(x => x.id === 'E-1'), s = { kind: 'bank', amount: e.amount, cur: e.cur, at: e.at, to: e.paidTo, why: 'x', ref: 'TB1', charge: 0, state: 'done' }; $('.slip-in', f).innerHTML = slipSaid(f, { name: 'Single-Payment-View-Advice (7) (1).pdf' }, s); }], ['expense', () => detail('E', 'E-1')], ['money received', () => creditForm()], ['settings', () => settingsForm()],
    ['regular payments', () => regularsSheet()], ['bank details', () => banksSheet()], ['bank form', () => bankForm()], ['cards', () => cardsSheet()], ['card id', () => (async view => { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#b9c4cf'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#6b4630'; g.beginPath(); g.ellipse(450, 480, 170, 220, 0, 0, 7); g.fill(); g.fillStyle = '#26415f'; g.beginPath(); g.ellipse(450, 1150, 380, 400, 0, 0, 7); g.fill(); cardSheet('Z-2', '', view); const f = document.querySelector('#sheet form'), src = c.toDataURL('image/jpeg'); await cardKit(); setCardPic(f, { src, w: 900, h: 1200 }, [1, .5, .42]); await drawCards(f); })('id')], ['card photo placing', () => (async view => { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#b9c4cf'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#6b4630'; g.beginPath(); g.ellipse(450, 480, 170, 220, 0, 0, 7); g.fill(); g.fillStyle = '#26415f'; g.beginPath(); g.ellipse(450, 1150, 380, 400, 0, 0, 7); g.fill(); cardSheet('Z-2', '', view); const f = document.querySelector('#sheet form'), src = c.toDataURL('image/jpeg'); await cardKit(); setCardPic(f, { src, w: 900, h: 1200 }, [1, .5, .42]); await drawCards(f); placeCardPic(f); })('id')], ['card visit', async () => { cardSheet('Z-1', '', 'visit'); await drawCards(document.querySelector('#sheet form')); }], ['card new', async () => { cardSheet(); await drawCards(document.querySelector('#sheet form')); }],
    ['documents', () => docsSheet()], ['documents company', () => docGroup('co:sample')], ['document', () => docDetail('V-2')], ['document form', () => docForm(null, 'co:sample')],
    ['invoices', () => salesSheet()], ['invoice form', () => invoiceForm('invoice')], ['advances', () => advancesSheet()], ['employee', () => workerDetail('W-2')], ['employee form', () => workerForm(workerOf('W-1'))], ['new employee', () => workerForm()], ['profile photo', () => profileSheet('W-1')],
    ['tasks', () => { withTasks(); taskView = { ...FRESH }; goTasks(); }], ['tasks everyone', () => { withTasks(); taskView = { ...FRESH, view: 'all' }; goTasks(); }], ['tasks done open', () => { withTasks(); taskView = { ...FRESH, view: 'all' }; goTasks(); document.querySelectorAll('#main details').forEach(d => { d.open = true; }); }],
    ['tasks none', () => empties(() => { taskView = { ...FRESH }; goTasks(); })], ['tasks search', () => { withTasks(); taskView = { ...FRESH, view: 'all', q: 'zzz' }; goTasks(); }],
    ['task decided', () => { withTasks(); goTask('N-51'); }], ['task to check', () => { withTasks(); goTask('N-52'); }], ['task quotes', () => { withTasks(); goTask('N-53'); }], ['task done', () => { withTasks(); goTask('N-55'); }], ['new task', () => { withTasks(); taskForm(); }], ['edit task', () => { withTasks(); taskForm(needOf('N-51')); }], ['task payment', () => { withTasks(); payTask('N-51'); }],
    ['task link a payment', () => { withTasks(); linkTaskSheet('N-51'); }], ['payment of a task', () => { withTasks(); detail('E', 'E-90'); }], ['payment to which task', () => { withTasks(); taskOfPay('E-1'); }],
    ['tasks menu', () => { withTasks(); main('menu')(); }], ['tasks bell', () => { withTasks(); bellSheet(); }], ['tasks manager', () => { withTasks(); asManager(() => { taskView = { ...FRESH }; goTasks(); }); }], ['task manager', () => { withTasks(); asManager(() => goTask('N-54')); }],
    ['appearance', () => lookSheet()], ['text size', () => { noTasks(); textSizeSheet(); }],
    ['item', () => goTask('N-1')], ['item form', () => needForm(needOf('N-1'))], ['quote', () => quoteForm('N-1')], ['order', () => orderForm('N-2')],
    ['suppliers', () => suppliersSheet()], ['supplier', () => supplierDetail('U-1')], ['supplier form', () => supplierForm()], ['inspection', () => inspectSheet('U-1')],
    ['budgets', () => budgetsSheet()], ['SSP', () => sspSheet()], ['change form', () => exchangeForm()], ['change', () => exchangeDetail('X-1')],
    ['doubles', () => doublesSheet()],
    ['pay salary', () => payForm('W-1', 'salary')], ['pay advance', () => payForm('W-1', 'advance')], ['days not worked', () => absenceForm('W-1')], ['has left', () => leftForm('W-1')],
    ['employee advance', () => empAdvanceSheet('W-1')], ['voucher', () => slipSheet('E', 'E-1')], ['take from advance', () => takeForm('E-5')], ['move money', () => moveForm()], ['bulk', () => bulkForm()],
    ['project', () => projectDetail('P-1')], ['project form', () => projectForm()], ['assign', () => assignSheet('P-1')], ['regular', () => regularDetail('G-1')], ['regular form', () => regularForm()],
    ['bank', () => bankDetail('B-1')], ['document', () => docDetail('V-1')], ['document form', () => docForm(null, 'company')], ['renew', () => renewForm('V-1')],
    ['clients', () => clientsSheet()], ['client', () => clientDetail('K-1')], ['client form', () => clientForm()], ['invoice', () => invoiceDetail('I-1')],
    ['ship', () => shipForm('N-1')], ['account', () => { session = { user: { id: 'u1', name: 'Amina', role: 'admin', username: 'amina' } }; accountSheet(); }], ['alerts', () => alertsSheet()], ['approvals', () => approvalsSheet()],
    ['alerts (connected)', () => { const was = S.link; S = { ...S, link: { u: 'https://example.invalid/x', v: 22, since: 1, logins: true } }; callServer = async () => ({ ok: true, email: 'office@example.com', running: true }); alertsSheet().finally(() => { S = { ...S, link: was }; }); }],
    ['logins (connected)', () => { S = { ...S, link: { u: 'https://example.invalid/x', v: 22, since: 1, logins: true } }; session = { token: 't', user: { id: 'U-0', name: 'Amina', username: 'amina', role: 'admin' } };
      callServer = async () => ({ ok: true, required: false, users: [{ id: 'U-0', name: 'Amina', username: 'amina', role: 'admin', active: true, lastLogin: Date.now() }, { id: 'U-1', name: 'Rita', username: 'rita', role: 'manager', active: true, sees: { all: false, p: ['P-1'], l: ['juba'], u: [] } }, { id: 'U-2', name: 'Tomas', username: 'tomas', role: 'store', active: false }] });
      usersSheet().finally(() => { session = null; S = { ...S, link: null }; }); }],
    ['connect', () => connectForm()], ['import', () => importSheet()], ['invite', () => inviteSheet()], ['letterhead', () => letterheadSheet()], ['my signature', () => mySigSheet()], ['stamp', () => stampSheet()],
    ['sign in', () => signInSheet()], ['logins', () => setupLoginsSheet()], ['users', () => usersSheet()], ['user form', () => userForm()], ['sheet script', () => howUpdateSheet()],
    ['manager login', () => { usersCache = [{ id: 'U-1', name: 'Rita', username: 'rita', role: 'manager', active: true, sees: { all: false, p: ['P-1'], l: [], u: [] } }, { id: 'U-2', name: 'Tomas', username: 'tomas', role: 'store', active: true }]; userForm('U-1'); }],
    ['advance plan', () => { S = { ...S, expenses: [...S.expenses, { id: 'E-ADV', worker: 'W-1', pay: 'advance', repay: 100, cur: 'USD', amount: 1000, paidTo: 'Henry Carpenter', reason: 'Salary advance', location: '', project: '', mode: 'Cash', at: '2026-10-05T09:00', by: 'Amina', createdAt: '2026-10-05T09:00:00' }] }; workerDetail('W-1'); }],
    ['employees owing', main('staff')], ['advances with employees', () => { closeAll(); advancesSheet(); }],
    ['warehouse', () => { stockQ = ''; goStock('stock', ''); }], ['warehouse category', () => { stockQ = ''; goStock('stock', 'Steel'); }], ['warehouse running low', () => { stockQ = ''; goStock('stock', RUNNING_LOW); }], ['warehouse search', () => { stockQ = 'rebar'; goStock('stock', ''); }],
    ['way page', () => { withWay(); goStock('way'); }], ['way truck', () => { withWay(); loadDetail('J-91'); }], ['way slot without items', () => { withWay(); loadDetail('J-92'); }], ['way arrived', () => { withWay(); loadDetail('J-94'); }], ['way ask', () => { withWay(); wayAsk('E-92'); }],
    ['way goods', () => { withWay(); return goodsForm('J-91', '0'); }], ['way goods new', () => { withWay(); return goodsForm('', '', 'E-92'); }], ['way papers', () => { withWay(); goStock('way'); return wayPapersSample(); }], ['way costs', () => { withWay(); costsForm('J-91', 'E-93'); }], ['way name', () => { withWay(); loadForm('J-91'); }], ['way arrive', () => { withWay(); return arriveForm('J-91').then(() => { const f = document.querySelector('#sheet form'); f.elements.n0_0.value = '300'; arriveCheck(f); }); }],
    ['way payment', () => { withWay(); detail('E', 'E-91'); }], ['way what for', () => { withWay(); placePicker('E-92'); }], ['way pick', () => { withWay(); payPicker('J-91', 'g1'); }], ['way split question', () => { withWay(); payPicker('J-91', 'g1'); void pickPay('J-91', 'g1', 'E-92'); }], ['way extra question', () => { document.querySelectorAll('.askbox').forEach(d => d.close()); withWay(); void settleGap('Y-1', 'g'); }], ['way closed', () => { document.querySelectorAll('.askbox').forEach(d => d.close()); closeAll(); }],
    ['way bell', () => { withWay(); bellSheet(); }], ['way manager', () => { withWay(); wayManager(() => goStock('way')); }], ['way truck manager', () => { withWay(); wayManager(() => loadDetail('J-91')); }], ['way count manager', () => { withWay(); wayManager(() => countLoad('J-91')); }],
    ['link a payment', () => payPicker('Y-1', '0')], ['goods received links', () => receiptDetail('Y-1')], ['shop', () => { shopQ = ''; cart = {}; shopSheet(); }], ['shop with cart', () => { cart = { 'M-1': 100, 'M-3': 12 }; shopSheet(); }], ['checkout', () => { cart = { 'M-1': 100, 'M-3': 12 }; checkout(); }],
    ['stock item', () => itemDetail('M-1')], ['stock item form', () => { seesCost() && itemForm('M-1'); }], ['goods received form', () => receiveForm()], ['goods received edit', () => receiveForm('Y-1')], ['goods received paste', async () => { await receiveForm(); $('.rpaste').closest('details').open = true; $('.rpaste').value = 'Sample tube 40 × 20 mm | 50 | pcs | 236 | 0.29\nSample wire | ten'; pasteReceive($('#sheet form')); }],
    ['prepared file', () => { const p = ['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='], b = readBundle(JSON.stringify({ brookfield: 1, title: 'Sample truck with a rather long name for a title', payments: [{ as: 'a', date: '2026-01-05', cur: 'SSP', rate: 4500, amount: 11061000, to: 'Sample Clearing Agent and Sons Limited', reason: 'Customs duty for the first truck', mode: 'Bank' }], goods: [{ as: 'g', date: '2026-01-05', ref: 'SAMPLE-2026-0001', supplier: 'Sample Steel Industries', lines: [{ item: 'Sample tube 40 × 20 × 1.0 mm, 6 m', qty: 50, amt: 236 }], costs: [], pays: ['#a'] }], files: [{ for: '#g', name: 'All papers of the first truck.pdf', mime: 'application/pdf', data: 'JVBERg==' }, ...[1, 2, 3].map(() => ({ for: 'item:Sample tube 40 × 20 × 1.0 mm, 6 m', photo: true, name: 'p.png', mime: 'image/png', data: p[0] }))] })); bundle = { title: b.title, known: {}, lines: bundleLines(b, {}) }; bundleSheet(); }],
    ['goods received', () => receiptDetail('Y-1')], ['received list', () => receivedList()], ['goods out form', () => outForm('M-2')], ['goods out', () => outDetail('O-1')], ['out list', () => outList()],
    ['selling prices', () => pricesSheet()], ['stock count', () => countSheet()], ['stock report', () => stockReport('')], ['delivery form', () => deliveryForm({ inv: 'I-2' })], ['delivery note', () => deliveryDetail('D-1')],
    ['delivery receipt', () => { S = { ...S, deliveries: [...S.deliveries, { ...S.deliveries[0], id: 'D-2', no: 'DN-TST-0002', status: 'out', recv: undefined }] }; receiveDelivery('D-2'); }],
    ['price waiting', () => invoiceDetail('I-3')], ['approvals with price', () => approvalsSheet()], ['invoice from stock', () => invoiceDetail('I-2')],
    ['advance form', () => payForm('W-1', 'advance')], ['salary with plan', () => payForm('W-1', 'salary')], ['repay form', () => repayForm('W-1')],
    ['notifications', () => { session = { token: 't', user: { id: 'U-0', name: 'Amina', username: 'amina', role: 'admin' } }; usersCache = [{ id: 'U-1', name: 'Rita Office-Manager-With-A-Long-Name', active: true }];
      S = { ...S, link: { u: 'https://example.invalid/x', v: 24, since: 1, logins: true }, questions: [
        { id: 'Q-1', to: 'U-1', text: 'Which site was the cement for? The receipt in the photo does not show the delivery address and the amount differs from the quotation we approved last week.', about: { k: 'E', id: 'E-1', what: 'Payment of $1,250.50 to Sample Hardware Supplies Limited, 20 Oct 2026' }, by: 'Amina', uid: 'U-0', createdAt: '2026-11-02T09:00:00' },
        { id: 'Q-2', re: 'Q-1', text: 'Gudele block 3 — I will attach the delivery note today.', by: 'Rita', uid: 'U-1', createdAt: '2026-11-02T10:30:00' },
        { id: 'Q-3', to: 'admins', text: 'The cement store roof is leaking over the bags', by: 'Store One', uid: 'U-2', createdAt: '2026-11-03T07:10:00' },
        { id: 'Q-4', to: 'U-1', text: 'These were paid yesterday, 8 Nov — please change their dates.', fix: 'date', about: [{ k: 'E', id: 'E-1', what: 'Payment of $1,250.50 to Sample Hardware Supplies Limited, 20 Oct 2026' }, { k: 'E', id: 'E-4', what: 'Payment of $1,250.50 to Sample Hardware, 20 Oct 2026' }, { k: 'I', id: 'I-1', what: 'Invoice INV-0001' }], by: 'Amina', uid: 'U-0', createdAt: '2026-11-02T08:00:00' }] }; bellSheet(); }],
    ['question thread', () => threadSheet('Q-1')], ['fix request', () => threadSheet('Q-4')], ['ask a question', () => askForm('E', 'E-1')], ['messages', () => messagesSheet()], ['entries to check', () => reviewSheet()], ['entry with questions', () => detail('E', 'E-1')],
    ['approvals explained', () => { const w = S.workers[0], full = { name: w.name, job: w.job, phone: w.phone || '', wage: w.wage, cur: w.cur, start: w.start, idNo: w.idNo || '' }, ask = (id, extra) => ({ id, kind: 'W', target: w.id, before: {}, after: {}, text: 'x', by: 'Rita Office-Manager', uid: 'U-1', at: '2026-11-14T09:21', createdAt: '2026-11-14T09:21:00', status: 'waiting', ...extra });
      S = { ...S, lastRate: 7800, changes: [ask('C-90', { before: { ...full, openingAmount: '', clearedTo: w.clearedTo || '' }, after: { ...full, openingAmount: 0, clearedTo: '2026-10-30' } }), ask('C-91', { action: 'advance', after: { amount: 50000, cur: 'USD' } }),
        ask('C-92', { kind: 'E', target: 'E-1', before: { amount: 1250.5, at: '2026-10-20T09:00' }, after: { amount: 125.05, at: '2026-09-20T09:00' } }), ask('C-93', { kind: 'E', target: 'E-4', action: 'delete', status: 'approved', decidedBy: 'Amina', decidedAt: stampSec() }),
        ask('C-94', { kind: 'E', target: 'E-1', before: { reason: 'Cement' }, after: { reason: S.expenses[0].reason }, status: 'approved', decidedBy: 'Amina', decidedAt: stampSec() })],
        log: [...S.log, ...['Change asked', 'Edited', 'Deleted', 'Advance asked'].map((action, i) => ({ lid: `L-x${i}`, at: `${today()}T0${i + 7}:15:00`, action, id: i === 1 ? 'E-1' : w.id, text: 'Before the app: (empty) → $0 ; Salary cleared up to: 30 Sep 2026 → 30 Oct 2026 — waiting for an admin', by: 'Rita Office-Manager' }))] }; approvalsSheet(); }],
    ['decided with undo', () => { approvalsSheet(); const d = document.querySelector('#sheet details.more'); if (d) { d.open = true; d.scrollIntoView(); } }],
    ['what everyone did', () => activitySheet(7)],
    ['employee form (manager)', () => { const was = session; session = { token: 't', user: { id: 'U-1', name: 'Rita', username: 'rita', role: 'manager' } }; workerForm(S.workers[0]); session = was; }],
    ['what everyone did, a full day', () => { S = { ...S, expenses: [...S.expenses, ...[[60, 'Sample Transport'], [1250.5, 'Sample Hardware Supplies Limited, Juba branch']].map(([amount, paidTo], i) => ({ id: `E-1-08${i}`, cur: 'USD', amount, paidTo, reason: 'Cement 42.5, fifty bags', location: '', project: '', mode: 'Cash', at: `${today()}T0${8 + i}:00`, by: 'Mary Sample', uid: 'U-1', createdAt: `${today()}T0${8 + i}:05:00` }))] }; activitySheet(2); }],
    ['notification settings', () => { S = { ...S, link: { ...S.link, v: 29, push: { web: { projectId: 'sample' } } } }; callServer = async () => ({ ok: true, prefs: { off: ['stock'], hide: false }, all: 7, mine: [{ device: 'iPhone', since: 1.79e12, here: true }, { device: 'Computer', since: 1.79e12 }] }); return notifySettings(); }],
    ['a banner from the top', () => { closeAll(); render(); goNext = ''; needed = new Map(); news(); }],
    ['daily wages', () => { __crew(6); wagesSheet(); const f = document.querySelector('#sheet form'); document.querySelector('[data-act=wageSame]').click(); }], ['daily wages many', () => { __crew(40); wagesSheet(); }], ['daily wages none', () => { __crew(0); wagesSheet(); }],
    ['wrong money', () => { __crew(6); __wrong(4); wrongSheet(); }], ['wrong money question', () => { __crew(6); closeAll(); rightMoney([{ cur: 'USD', amount: 45000, paidTo: 'Sample Worker Two', reason: 'Daily work helper', location: '', project: '', mode: 'Cash', at: stamp() }]); }],
    ['wrong money large', () => { document.querySelectorAll('.askbox').forEach(d => d.close()); closeAll(); rightMoney([{ cur: 'USD', amount: 120000, paidTo: 'Sample Steel Mill', reason: 'Rebar for the slab', location: '', project: '', mode: 'Cash', at: stamp() }]); }], ['wrong money closed', () => { document.querySelectorAll('.askbox').forEach(d => d.close()); closeAll(); }],
    ['turn on notifications', () => { closeAll(); tab = 'menu'; render(); }],
    ['phone notifications set-up', () => { unlock = async () => true; S = { ...S, link: { ...S.link, v: 25, push: { web: { projectId: 'brookfield-a1b2c' } } } }; return pushSheet(); }],
    ['old android app', () => { closeAll(); S = { ...S, apk: 1 }; tab = 'menu'; render(); }],
    // Accounts with payments of this month and amounts of nine digits; as an admin with the balances shown and hidden, and as an office manager
    ['accounts full', () => { S = { ...S, credits: [...S.credits, { id: 'R-3', cur: 'SSP', amount: 987654321, rate: 4500, project: '', mode: 'Cash', at: `${today()}T08:00`, by, createdAt: `${today()}T08:00:00` }], transfers: [{ id: 'T-1', cur: 'SSP', amount: 187654321, from: 'Cash', to: 'Bank', note: 'Deposit at the bank', at: `${today()}T08:30`, by, createdAt: `${today()}T08:30:00` }],
      expenses: [...S.expenses, ...[0, 0, 1, 3, 4, 9, 16, 22].map((d, i) => E(`E-7${i}`, { at: `${plusDays(today(), -d)}T0${i + 1}:00`, uid: 'U-1', by: 'Sample Manager', project: '', ...(i % 2 ? { cur: 'SSP', amount: 123456789 / (i + 1), rate: 4500 } : { amount: 1234.5 * (i + 1) }) })), ...[1, 2, 3].map(i => E(`E-8${i}`, { at: `${today()}T1${i}:00`, reason: 'Daily work helper', paidTo: `Sample Helper ${i}`, amount: 45000 }))] }; asRole('admin', main('home')); }],
    ['accounts hidden', () => { asRole('admin', () => { showMoney = false; main('home')(); showMoney = true; }); }], ['accounts more', () => asRole('admin', homeMore)],
    ['expense filled', () => { expenseForm(); const b = document.querySelector('.quick button'); if (b) b.click(); document.querySelector('#sheet details.more').open = true; }], ['expense edit', () => expenseForm(S.expenses.find(e => e.id === 'E-6'))],
    ['entry long reference', () => detail('E', 'E-6')], ['entry received', () => detail('R', 'R-3')], ['entry moved', () => detail('T', 'T-1')],
    ['history received', () => { histKind = 'R'; main('hist')(); histKind = 'E'; }], ['history moved', () => { histKind = 'T'; main('hist')(); histKind = 'E'; }], ['history nothing found', () => { histQuery = 'zzz'; main('hist')(); histQuery = ''; }],
    ['menu manager', () => asRole('manager', main('menu'))], ['accounts manager', () => asRole('manager', main('home'))], ['accounts more manager', () => asRole('manager', homeMore)], ['entry manager', () => asRole('manager', () => detail('E', 'E-70'))],
    ['empty accounts', () => empties(main('home'))], ['empty menu', () => empties(main('menu'))], ['empty history', () => empties(main('hist'))], ['empty projects', () => empties(main('proj'))],
    ['nothing needs you', () => { const was = S; S = { ...S, ...noRecords(), lost: [], link: null }; bellSheet('What this was about is no longer here: it was deleted, or it is not yours to see.'); S = was; }],
    // signing in and getting around
    ['settings page', () => { callServer = async () => ({ devices: [{ id: 'd1', device: 'Brookfield app on iPhone', seen: stampSec(), here: true }, { id: 'd2', device: 'Chrome on Windows', seen: '2026-11-02T08:00:00', qr: true }, { id: 'd3', device: '', seen: '2026-10-02T08:00:00' }] }); S = { ...S, link: { u: 'https://example.invalid/x', v: 20, since: 1, logins: true, sheet: 'https://example.invalid/sheet' }, dirty: ['E-1', 'E-2'] }; session = { token: 't', check: null, user: { id: 'U-0', name: 'Amina', username: 'amina', role: 'admin' } }; main('sheet')(); }],
    ['settings page (manager)', () => { const was = session; session = { token: 't', user: { id: 'U-1', name: 'Rita Office-Manager With-A-Long-Name', username: 'rita', role: 'manager' } }; main('sheet')(); session = was; }],
    ['my account', () => accountSheet()], ['change password', () => passwordSheet()], ['check a paper', () => checkPaperSheet()], ['install app', () => installSheet()],
    ['linked devices', () => devicesSheet()],
    ['link a computer', () => { S = { ...S, link: { ...S.link, v: NEWEST_SCRIPT } }; scanSheet(); }], ['find', () => findSheet()], ['find results', async () => { await findSheet(); const i = document.querySelector('#findQ'); i.value = 'sample'; i.dispatchEvent(new Event('input', { bubbles: true })); }],
    ['find nothing', async () => { await findSheet(); const i = document.querySelector('#findQ'); i.value = 'zzzz'; i.dispatchEvent(new Event('input', { bubbles: true })); }],
    ['code pad', () => { closeAll(); session = { ...session, quick: { salt: 'x', hash: 'x', len: 4, tries: 0, cred: 'x' } }; main('home')(); lockApp(); pinKey('1'); pinKey('2'); }], ['password at the lock', () => pinKey('pass')],
    ['sign in page', () => { pinDone(false); localStorage.removeItem(WHO_KEY); session = { out: true }; closeAll(); render(); }],
    ['welcome back', () => { rememberHere({ name: 'Tomas Sample', username: 'tomas' }); rememberHere({ name: 'Rita Office-Manager With-A-Long-Name', username: 'rita' }); session = { out: true, why: 'You were signed out from another device.' }; asWho = null; render(); }],
    ['welcome', () => { window.__S = S; S = null; session = null; setupMode = ''; render(); }], ['new company', () => { setupMode = 'new'; render(); }],
  ];
  window.__show = i => { if (!screens[i][0].startsWith('wrong money')) document.querySelectorAll('.askbox, .menu').forEach(d => d.close()); screens[i][1](); const d = document.querySelector('#sheet[open]'); if (d) d.scrollTop = 0; };
  return screens.map(s => s[0]);
};
// runs in the page after a screen opened: what does not fit
const CHECK = () => {
  const W = innerWidth, out = [], sheet = document.querySelector('#sheet[open]'), root = document.querySelector('.menu[open]') || sheet || document.querySelector('main') || document.body;
  const name = el => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''}${el.name ? `[name=${el.name}]` : ''}`;
  const text = el => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const shown = el => el.getClientRects().length && !el.closest('[hidden]');
  // wider than the screen: the outermost such element only, skipping what scrolls sideways on purpose
  // and the shapes inside a drawing, which its own edge cuts off (the drawing itself is measured)
  const wide = [...root.querySelectorAll('*')].filter(el => shown(el) && !el.ownerSVGElement && !el.closest('.thumbs, .quick, .cat-row, .mini') && el.getBoundingClientRect().right > W + 0.5);
  wide.filter(el => !wide.includes(el.parentElement)).slice(0, 3).forEach(el => out.push(`${name(el)} is ${Math.round(el.getBoundingClientRect().right - W)}px wider than the screen ("${text(el)}")`));
  // text boxes an iPhone zooms into
  [...root.querySelectorAll('input, select, textarea')].filter(el => !['radio', 'checkbox', 'hidden', 'file', 'range'].includes(el.type) && shown(el) && parseFloat(getComputedStyle(el).fontSize) < 16)
    .forEach(el => out.push(`${name(el)} has ${getComputedStyle(el).fontSize} text (an iPhone zooms in when it is tapped)`));
  // titles and buttons whose text is cut off
  [...root.querySelectorAll('h1, h2, h3, button, summary')].filter(el => shown(el) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible')
    .slice(0, 3).forEach(el => out.push(`${name(el)} cuts its text off ("${text(el)}")`));
  // text drawn with "…" because it does not fit, and ordinary words split over two lines ("Stateme / nt"); a word
  // over 14 letters may split (a reference number, a joined-up name: it cannot fit anyway)
  const texts = el => [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
  const rangeOf = (n, a = 0, b = n.textContent.length) => { const r = document.createRange(); r.setStart(n, a); r.setEnd(n, b); return r; };
  const cut = [], split = new Set();
  [...root.querySelectorAll('*')].filter(shown).forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis') {
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (texts(el).some(n => rangeOf(n).getBoundingClientRect().width > room + 0.5)) cut.push(el);
    }
    texts(el).forEach(n => { for (const m of n.textContent.matchAll(/[\p{L}\p{N}](?:[\p{L}\p{N}'’]|[.,](?=\p{N}))*/gu)) if (m[0].length <= 14 && [...rangeOf(n, m.index, m.index + m[0].length).getClientRects()].filter(r => r.width > 0.5).length > 1) split.add(m[0]); });
  });
  cut.slice(0, 3).forEach(el => out.push(`${name(el)} shows its text cut with "…" ("${text(el)}")`));
  if (split.size) out.push(`words split over two lines: ${[...split].slice(0, 6).join(', ')}`);
  // crowded: a card, note or button right against the next one; two boxes side by side at different heights
  const boxed = el => { const c = getComputedStyle(el), p = getComputedStyle(el.parentElement); return c.display !== 'inline' && c.position !== 'absolute' && c.position !== 'fixed' && ((c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.backgroundColor !== p.backgroundColor) || c.boxShadow !== 'none' || (parseFloat(c.borderTopWidth) > 0 && parseFloat(c.borderLeftWidth) > 0)) && el.offsetHeight > 24 && el.offsetWidth > 60; };
  const tight = [];
  [...root.querySelectorAll('*')].filter(el => shown(el) && !el.closest('.list, .group, .seg, .curseg, nav, table, svg, .askbox') && boxed(el)).forEach(el => {
    let n = el.nextElementSibling; while (n && !shown(n)) n = n.nextElementSibling;
    if (!n) return;
    if (getComputedStyle(n).position === 'sticky' && sheet && sheet.scrollHeight - sheet.clientHeight - sheet.scrollTop > 2) return; // the form passes under its button bar: where it is cut depends on the screen's height
    const box = boxed(n) ? n : [...n.children].find(c => shown(c) && boxed(c)); if (!box) return;
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), gap = b.top - a.bottom;
    if (gap > -2 && gap < 7.5 && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 20) tight.push(`${name(el)} is ${Math.round(gap)}px from ${name(box)} ("${text(el)}" / "${text(box)}")`);
  });
  tight.slice(0, 4).forEach(t => out.push(t));
  [...root.querySelectorAll('.two')].filter(el => shown(el) && el.checkVisibility()).forEach(el => { const [a, b] = [...el.querySelectorAll(':scope > .fld')].map(f => f.querySelector('input:not([type=hidden]), select')).filter(i => i && shown(i)).map(i => i.getBoundingClientRect()); if (a && b && a.right <= b.left && Math.abs(a.bottom - b.bottom) > 2) out.push(`boxes side by side do not line up ("${text(el)}")`); });
  // the sheet's title row: the title must not run under the close button
  const h = sheet && sheet.querySelector('.sh-head'), x = h && h.querySelector('.close'), t = h && h.querySelector('h2');
  if (t && x && t.getBoundingClientRect().right > x.getBoundingClientRect().left + 0.5) out.push(`the title runs under the close button ("${text(t)}")`);
  return out;
};

// runs in the page: words that are hard to read on what is behind them (under 4.5 to 1; large ones 3 to 1), and icons under 3 to 1
const CONTRAST = () => {
  const rgba = c => { const m = c.match(/^rgba?\(([^)]+)\)/); if (m) { const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).map(Number); return [r, g, b, a]; } const k = c.match(/^color\(srgb ([^)]+)\)/); if (!k) return [0, 0, 0, 0]; const [r, g, b, a = 1] = k[1].split(/[ /]+/).map(Number); return [r * 255, g * 255, b * 255, a]; };
  const over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])).concat(1), lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const behind = el => { const l = []; for (let x = el; x; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.backgroundImage !== 'none') return null; const plate = getComputedStyle(x, '::before'), c = plate.zIndex === '-1' && plate.position === 'absolute' ? rgba(plate.backgroundColor) : rgba(cs.backgroundColor); /* the chosen one of a row lies on a plate of its own (motion.css) */ if (c[3]) l.push(c); if (c[3] === 1) break; if (x.tagName === 'DIALOG' && !l.length) return null; } let c = rgba(getComputedStyle(document.documentElement).backgroundColor); if (!c[3]) c = [255, 255, 255, 1]; return l.reverse().reduce((u, t) => over(t, u), c); };
  const box = [...document.querySelectorAll('dialog[open]')].pop(), out = new Map(), name = el => `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : ''}`;
  const fade = el => { let o = 1; for (let x = el; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; };
  [...(box || document.body).querySelectorAll('*')].forEach(el => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('canvas, [inert], :disabled, .place, .framer, .scan')) return;
    const words = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !['radio', 'checkbox', 'range', 'file', 'hidden'].includes(el.type) && el.value), icon = el.matches('svg.ic, nav svg');
    if ((!words && !icon) || (icon && el.closest('.dim'))) return;
    const b = behind(el), cs = getComputedStyle(el); if (!b) return;
    const c = rgba(icon ? cs.stroke === 'none' ? cs.fill : cs.stroke : cs.color); c[3] *= fade(el); if (!c[3]) return;
    const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.6 && +cs.fontWeight >= 700), need = icon || large ? 3 : 4.5, r = ratio(over(c, b), b);
    if (r < need - .05) { const k = `${name(el)}${el.parentElement ? ' in ' + name(el.parentElement) : ''}`; if (!out.has(k)) out.set(k, `hard to read (${r.toFixed(1)} to 1): ${k} "${(icon ? 'icon' : el.textContent || el.value).trim().slice(0, 30)}"`); }
  });
  return [...out.values()];
};

// every width in its own private window (a browser context), all at the same time: a minute instead of five
const DEBUG = `http://127.0.0.1:${process.env.CDP || 9333}`; // CDP=9341: another Chrome, so sizes can be checked side by side
const IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15';
async function privateTab(browser, w) {
  const { result: { browserContextId } } = await browser.call('Target.createBrowserContext');
  const { result: { targetId } } = await browser.call('Target.createTarget', { url: 'about:blank', browserContextId });
  const tab = await connect(`ws://127.0.0.1:${process.env.CDP || 9333}/devtools/page/${targetId}`);
  const [iw, ih] = String(w).split('x').map(Number), touch = !!ih || iw < 1024;
  await tab.call('Emulation.setDeviceMetricsOverride', { width: iw, height: ih || (touch ? 844 : 900), deviceScaleFactor: 2, mobile: touch });
  if (touch) await tab.call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); // (pointer: coarse)
  if (ih) await tab.call('Emulation.setUserAgentOverride', { userAgent: IPAD_UA, platform: 'MacIntel' });
  return { ...tab, close: async () => { tab.ws.close(); await browser.call('Target.disposeBrowserContext', { browserContextId }); } };
}
async function connect(address) {
  const ws = new WebSocket(address), waiting = {};
  let id = 0;
  const call = (method, params = {}) => new Promise(res => { waiting[++id] = res; ws.send(JSON.stringify({ id, method, params })); });
  const run = async expr => { const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && waiting[d.id]) waiting[d.id](d); };
  await new Promise(r => (ws.onopen = r));
  return { ws, call, run };
}
const pause = ms => new Promise(r => setTimeout(r, ms));
const SHARES = 3; // each width is shared over three tabs, a run of neighbouring screens each (a few follow on from the one before)
async function checkWidth(browser, w, newest, share) {
  const tab = await privateTab(browser, w), problems = [];
  await tab.call('Page.navigate', { url });
  let ready = false;
  for (let t = 0; t < 80 && !ready; t++) { await pause(250); ready = await tab.run(`typeof APP_VERSION === 'string' && APP_VERSION === ${JSON.stringify(newest)} && typeof noRecords === 'function' && document.readyState === 'complete'`); }
  const names = ready ? await tab.run(`(${SETUP})()`) : null;
  if (ready && TEXT !== '1') await tab.run(`setTextSize(${JSON.stringify(TEXT)})`);
  if (ready && LOOK) await tab.run(`localStorage.setItem('look', ${JSON.stringify(LOOK)}), showLook()`);
  if (!Array.isArray(names)) problems.push(ready ? 'could not set up the screens' : `the page never showed build ${newest}`);
  const all = (names || []).length;
  for (let i = Math.floor(all * share / SHARES); i < Math.floor(all * (share + 1) / SHARES); i++) {
    if (only.length && !only.some(o => names[i].includes(o))) continue;
    const opened = await tab.run(`(() => { try { __show(${i}); return 'ok'; } catch (e) { return e.message; } })()`);
    await pause(150);
    // measured once the sheet has stopped moving: mid-slide (the desktop panel comes in from the right) it pokes past the edge
    await tab.run(`Promise.race([new Promise(r => setTimeout(r, 900)), Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})))])`);
    if (opened !== 'ok') { problems.push(`${names[i]}: could not open (${opened})`); continue; }
    (await tab.run(`(${CHECK})()`) || []).forEach(p => problems.push(`${names[i]}: ${p}`));
    if (LOOK) {
      let hard = await tab.run(`(${CONTRAST})()`) || ['could not measure the colours'];
      if (hard.length) { await pause(700); hard = await tab.run(`(${CONTRAST})()`) || hard; } // colours that were still changing
      hard.forEach(p => problems.push(`${names[i]}: ${p}`));
    }
    if (shots) {
      const shot = await tab.call('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shots, `${w}-${String(i).padStart(2, '0')}-${names[i].replace(/\W+/g, '-')}.png`), Buffer.from(shot.result.data, 'base64'));
    }
  }
  const wider = await tab.run('document.documentElement.scrollWidth - innerWidth');
  if (wider > 0) problems.push(`page: ${wider}px wider than the screen`);
  await tab.close();
  return problems;
}

(async () => {
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const newest = (await (await fetch(new URL('version.json', url))).json()).version;
  const browser = await connect((await (await fetch(`${DEBUG}/json/version`)).json()).webSocketDebuggerUrl);
  const results = await Promise.all(WIDTHS.map(async w => (await Promise.all([...Array(SHARES).keys()].map(s => checkWidth(browser, w, newest, s)))).flat()));
  results.forEach((problems, i) => { console.log(`— ${WIDTHS[i]}${String(WIDTHS[i]).includes('x') ? ' (iPad)' : 'px'}: ${problems.length ? `${problems.length} problem${problems.length === 1 ? '' : 's'}` : 'all screens fit'}`); problems.forEach(p => console.log('   ' + p)); });
  browser.ws.close();
  process.exit(results.some(p => p.length) ? 1 : 0);
})().catch(e => { console.error('layout-check failed:', e.message, '(is Chrome running with --remote-debugging-port=9333?)'); process.exit(2); });
