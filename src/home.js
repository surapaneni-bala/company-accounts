/* ---------- the first page and Accounts (owner, 23 Dec 2026: "very high end… very user friendly") ----------
   The first page is a launcher: a search, and one tile a section with one line that is worth reading. Accounts answers three
   questions in order: how much is there, what needs me, what was spent. What needs somebody comes from the notifications
   (notify.js), so the page, the bell and the tiles never say different things. */

// "Today", "Yesterday", "20 Oct", "20 Oct 2025": a day in a quiet line
const dayShort = d => { const t = fmtDay(d); return /^(Today|Yesterday)$/.test(t) ? t : fmtDate(d).replace(` ${today().slice(0, 4)}`, ''); };
const noBreak = t => t.replace(/SSP /g, 'SSP\u00a0'); // "SSP" and its number stay on one line
const topBanners = () => `<div class="banners">${moveBanner()}${updateBanner()}${signInBanner()}${apkBanner()}${notifyBanner()}${lostBanner()}</div>`;

/* the launcher */
// the line under each section's name: [words, it needs someone]. The first that is true, so the most pressing one shows
function tileLines() {
  const admin = can('edit'), wait = waiting().filter(c => admin || c.by === myName()), staffWait = wait.filter(c => c.kind === 'W').length, moneyWait = wait.length - staffWait, prices = priceWaits().filter(x => admin || x.by === myName()).length;
  const asks = n => n > 0 && [admin ? `${n} to approve` : `${n} waiting for an admin`, admin];
  const E = accountsE(), now = E.filter(e => e.at.startsWith(today())).length, last = E.reduce((m, e) => (e.at > m ? e.at : m), ''), wrong = wrongMoney().length;
  const owed = live(S.workers).map(w => ({ cur: w.cur, amount: toPay(w).amount })).filter(x => x.amount > 0), papers = live(S.docs).filter(v => docState(v).soon).length;
  const over = seesPaid() ? invs().filter(x => x.type === 'invoice' && invState(x).state === 'overdue').length : 0, due = seesPaid() ? owedBy() : [], month = invs().filter(x => x.date.startsWith(today().slice(0, 7))).length;
  const hot = taskCount(), mine = tasks().filter(needsMe).length, given = tasks().filter(taskOpen).length, stock = stockBadge(), items = live(S.stock).length;
  const first = (...l) => l.find(Boolean);
  return {
    home: first(asks(moneyWait), wrong && [`${plural(wrong, 'payment')} to check`, true], now && [`${plural(now, 'payment')} today`], last && [`Last payment ${dayShort(last.slice(0, 10)).replace('Yesterday', 'yesterday')}`], ['No payments yet']),
    staff: first(asks(staffWait), owed.length && [`${sumText(owed)} to pay`], live(S.workers).length && ['Everyone is paid'], ['Nobody added yet']),
    docs: first(papers && [`${papers} to renew`, true], live(S.docs).length && ['All up to date'], ['None added yet']),
    sales: first(asks(prices), over && [`${over} overdue`, true], due.length && [`${sumText(due)} owed to you`], month && [`${month} this month`], ['Quotations and invoices']),
    stock: first(stock && [stock, true], items && [`${plural(items, 'item')} in stock`], ['Nothing in stock yet']),
    ssp: first(!(signedIn() && !showMoney) && [`${money(balances().SSP.Total, 'SSP')} left`, balances().SSP.Total < 0], rateNow() && [`${plain(rateNow())} for $1`], ['Dollars changed to pounds']),
    cards: (n => (n ? [`${plural(n, 'ID card')} to renew`, true] : ['ID and visiting cards']))(mayCards() ? live(S.cards).filter(cardState).length : 0),
    tasks: first(hot && [`${hot} ${hot === 1 ? 'needs' : 'need'} you now`, true], mine && [`${mine} to do`], given && [`${given} with others`], ['Nothing to do']),
  };
}
function viewMenu() {
  const h = new Date().getHours(), hi = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const who = signedIn() ? session.user.name.split(' ')[0] : '', line = tileLines();
  const tile = (key, name, icon, act) => `<button class="go-tile" data-act="${act}" ${act === 'tab' ? `data-tab="${key}"` : ''}><span class="ntile">${ico(icon)}</span><span class="go-w"><b>${name}</b><small class="${line[key][1] ? 'hot' : ''}">${esc(line[key][0])}</small></span></button>`;
  return `${topBanners()}
    <section class="launch">
      <h1>${hi}${who ? ', ' + esc(who) : ''}</h1>
      <button class="find-btn" data-act="find">${ico('search')}<span>Find anything</span></button>
      <div class="apps">
        ${tile('home', 'Accounts', 'cash', 'tab')}
        ${seesTasks() ? tile('tasks', 'Tasks', 'list', 'tasks') : ''}
        ${tile('staff', 'Employees', 'people', 'tab')}
        ${tile('docs', 'Documents', 'doc', 'docs')}
        ${can('staff') ? tile('sales', 'Invoices', 'receipt', 'sales') + tile('stock', 'Warehouse', 'box', 'stock') : ''}
        ${can('money') ? tile('ssp', 'SSP', 'swap', 'ssp') : ''}
        ${mayCards() ? tile('cards', 'Staff cards', 'id', 'cards') : ''}
      </div>
      ${deskPanels()}
    </section>`;
}

/* Accounts */
// a figure that always fits its box: the currency small, the number as large as the room allows (home.css --n)
const bigFig = (n, cur) => { const t = plain(Math.abs(n)); return `<span class="fig ${n < 0 ? 'neg' : ''}" style="--n:${t.length + (cur === 'SSP' ? 2 : 1) + (n < 0)}">${n < 0 ? '−' : ''}<small>${SYM[cur].trim()}</small>${t}</span>`; };
function balanceCard(hide) {
  const bal = balances();
  return `<section class="purse" aria-label="Balance">
    <div class="purse-top"><h2>Balance</h2>${signedIn() ? `<button class="purse-eye" data-act="${hide ? 'reveal' : 'conceal'}" aria-label="${hide ? 'Show' : 'Hide'} the balances">${ico(hide ? 'eye' : 'eyeoff')}</button>` : ''}</div>
    ${CURS.map(c => `<div class="purse-cur">${hide ? `<button class="fig mask" data-act="reveal" aria-label="Show the ${CUR_NAME[c]} balance"><small>${SYM[c].trim()}</small>••••••</button>` : `${bigFig(bal[c].Total, c)}
      <p>${ACCOUNTS.map(a => `<span>${a} <b class="${bal[c][a] < 0 ? 'neg' : ''}">${money(bal[c][a], c)}</b></span>`).join('')}</p>`}</div>`).join('')}
  </section>`;
}
const quickActions = () => `<div class="qacts">${[['addExpense', 'out', 'Pay'], can('money') ? ['addCredit', 'in', 'Received'] : ['addBulk', 'list', 'Many at once'], ['wages', 'worker', 'Daily wages'], ['homeMore', 'more', 'More']]
  .map(([act, icon, label], i) => `<button data-act="${act}"><span class="qa-i ${i ? '' : 'main'}">${ico(icon)}</span>${label}</button>`).join('')}</div>`;
// one row that opens something: an icon, what it is, a quiet line
const goRow = ([act, icon, title, sub], tone = '') => `<button class="row go" data-act="${act}"><span class="ntile ${tone}">${ico(icon)}</span><span class="main"><span class="t"><span class="tt">${title}</span></span>${sub ? `<span class="s">${sub}</span>` : ''}</span></button>`;
function homeMore() {
  const adv = openAdvances(), late = can('staff') ? dueList().filter(([, d]) => isDueSoon(d)).length : 0, banks = live(S.banks).length;
  openSheet(`${head('More')}
    <div class="card list inset">${[
      can('money') && ['addBulk', 'list', 'Many payments at once', 'One line each, saved together'],
      can('money') && ['addMove', 'swap', 'Move money', 'Cash into the bank, or out of it'],
      can('money') && ['addExchange', 'loop', 'Change USD to SSP', 'The rate and what you got'],
      can('staff') && ['regulars', 'cal', 'Regular payments', late ? `${late} due or late` : 'Rent, internet, licences'],
      (adv.length || can('edit')) && ['advances', 'shop', 'Advances', adv.length ? `${sumText(adv)} still with suppliers` : 'Paid before the goods came'],
      ['banks', 'bank', 'Company bank details', banks ? plural(banks, 'account') : 'For clients to pay into'],
    ].filter(Boolean).map(r => goRow(r)).join('')}</div>`);
}
// everything that needs someone, in one place: the three most pressing lines, the rest behind the bell
const NEEDS_SHOWN = 3;
function needsCard() {
  // a regular payment due this week is only "good to know" there, but it is what the office pays from this page
  const list = notices().filter(n => !n.hidden && (n.how !== 'info' || n.key === 'regdue')).sort((a, b) => (a.how === 'info') - (b.how === 'info'));
  if (!list.length) return '';
  return `<section class="needs"><div class="sec-head"><h2 class="sec">Needs attention</h2>${list.length > NEEDS_SHOWN ? `<button class="link" data-act="bell">See all ${list.length}</button>` : ''}</div>
    <div class="card list">${list.slice(0, NEEDS_SHOWN).map(n => `<button class="row go need" data-act="${n.act}" ${Object.entries(n.data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}><span class="ntile hot">${ICON[n.icon] ? ico(n.icon) : n.icon}</span><span class="main"><span class="t"><span class="tt">${esc(n.title || n.text)}</span></span>${n.sub ? `<span class="s">${esc(n.sub)}</span>` : ''}</span></button>`).join('')}</div></section>`;
}
function viewHome() {
  const seeMoney = can('money'), hide = signedIn() && seeMoney && !showMoney; // like a banking app: hidden until the code (or Face ID) is given
  const recent = [...accountsE().map(x => [x, 'E']), ...(seeMoney ? [...live(S.credits).map(x => [x, 'R']), ...live(S.transfers).map(x => [x, 'T'])] : [])].sort((a, b) => byAt(b[0], a[0])).slice(0, 8);
  const top = `${seeMoney ? balanceCard(hide) : spendCard(false)}${wrongLine()}${quickActions()}`, needs = needsCard(), spend = seeMoney ? spendCard(hide) : '';
  const latest = `<section class="recent"><div class="sec-head"><h2 class="sec">Recent</h2>${recent.length ? '<button class="link" data-act="tab" data-tab="hist">See all</button>' : ''}</div>
    ${recent.length ? dayGroups(recent, ([x, k]) => itemRow(x, k, false), ([x]) => x) : empty('Nothing here yet', 'Tap <b>Pay</b> to record the first payment.')}</section>`;
  return `${topBanners()}${isDesk() ? `<div class="home-cols"><div>${top}${seeMoney && !isRail() ? needs : ''}</div><div>${seeMoney ? spend : needs}</div></div>${seeMoney && isRail() ? needs : ''}${latest}` : top + needs + spend + latest}`;
}

/* what was spent, day by day: 30 bars, and the day under the finger read out above them */
// Dollars and pounds are never simply added: each pound payment counts at the rate typed on it (the newest one if it has none),
// and what was worked out that way is always called "about".
const SPEND_DAYS = 30;
const aboutUsd = list => { const usd = usdAbout(list, rateNow()); return usd && list.some(e => e.cur === 'SSP') ? `about ${money(Math.round(usd), 'USD')}` : ''; };
function spendDays() {
  const from = plusDays(today(), 1 - SPEND_DAYS), days = Array.from({ length: SPEND_DAYS }, (_, i) => ({ d: plusDays(from, i), list: [] })), at = new Map(days.map(x => [x.d, x.list]));
  accountsE().forEach(e => { const l = at.get(e.at.slice(0, 10)); if (l) l.push(e); });
  return days;
}
const spendRead = ({ d, list }) => `<span>${fmtDay(d).replace(` ${today().slice(0, 4)}`, '')}${list.length ? ` · ${plural(list.length, 'payment')}` : ''}</span><b>${list.length ? noBreak(sumText(list)) : 'Nothing spent'}</b>`;
// the largest round number (1, 2 or 5 and noughts) that the tallest bar reaches: the one line drawn across
const roundUnder = n => { const p = 10 ** Math.floor(Math.log10(n)); return [5, 2, 1].find(k => k * p <= n) * p; };
function spendCard(hide) {
  const all = accountsE(), mo = today().slice(0, 7), month = all.filter(e => e.at.startsWith(mo)), days = hide ? [] : spendDays(), usd = days.map(x => usdAbout(x.list, rateNow())), sum = usdAbout(month, rateNow()), max = Math.max(...usd, 0), W = 10, H = 96;
  const curs = CURS.filter(c => month.some(e => e.cur === c)), both = curs.length > 1 && sum !== null, line = max >= 1 ? roundUnder(max) : 0, first = days.findIndex(x => x.d.endsWith('-01'));
  const bar = (v, i) => { const h = v > 0 ? Math.max(3, v / max * (H - 4)) : 1.5, r = Math.min(2.5, h), x = i * W + 2, y = H - h; return `<path class="${i === SPEND_DAYS - 1 ? 'on ' : ''}${v > 0 ? (days[i].d.startsWith(mo) ? '' : 'was') : 'none'}" d="M${x} ${H}V${(y + r).toFixed(1)}q0-${r.toFixed(1)} ${r.toFixed(1)}-${r.toFixed(1)}h${(6 - 2 * r).toFixed(1)}q${r.toFixed(1)} 0 ${r.toFixed(1)} ${r.toFixed(1)}V${H}z"/>`; };
  const mark = (i, t) => `<span style="left:${(i + .5) / SPEND_DAYS * 100}%">${t}</span>`, dm = i => fmtDate(days[i].d).replace(/ \d{4}$/, '');
  const ever = (k, label, list) => `<button class="ever" data-act="histGo" data-k="${k}"><span>${label}</span><b>${noBreak(sumText(list))}</b></button>`;
  return `<section class="card spend"><h2>${can('money') ? 'Spent' : signedIn() && session.user.sees ? 'Spending you can see' : 'Your spending'} in ${MONTHS[+mo.slice(5) - 1]}</h2>
    ${hide ? '<button class="fig mask" data-act="reveal" aria-label="Show what was spent">••••••</button>' : `${both ? `<div class="fig-l"><i>about</i>${bigFig(Math.round(sum), 'USD')}</div><p>${sumText(month)}</p>` : `${(curs.length ? curs : ['USD']).map(c => bigFig(total(month.filter(e => e.cur === c)), c)).join('')}${aboutUsd(month) ? `<p>${aboutUsd(month)}</p>` : ''}`}
    ${max ? `<div class="sp-read" id="spRead" aria-live="polite">${spendRead(days[SPEND_DAYS - 1])}</div>
    <div class="sp-chart">${line ? `<i class="sp-line" style="bottom:${(line / max * (H - 4) / H * 100).toFixed(1)}%"><em>${money(line, 'USD')}</em></i>` : ''}<svg viewBox="0 0 ${SPEND_DAYS * W} ${H}" preserveAspectRatio="none" aria-hidden="true"><rect class="sp-at" x="${(SPEND_DAYS - 1) * W}" width="${W}" height="${H}" rx="3"/>${usd.map(bar).join('')}</svg>
      <input type="range" id="spPick" min="0" max="${SPEND_DAYS - 1}" value="${SPEND_DAYS - 1}" aria-label="Spending by day, the last ${SPEND_DAYS} days" aria-valuetext="${esc(spendSay(days[SPEND_DAYS - 1]))}"></div>
    <div class="sp-days" aria-hidden="true">${first > 7 || first < 0 ? mark(0, dm(0)) : ''}${first >= 0 && first < 22 ? mark(first, dm(first)) : ''}${mark(SPEND_DAYS - 1, 'Today')}</div>` : ''}${usd.includes(null) ? '<p>Pounds with no rate typed are not in the bars.</p>' : ''}
    ${can('money') && (S.credits.length || all.length) ? `<div class="evers">${ever('R', 'Received so far', live(S.credits))}${ever('E', 'Spent so far', all)}</div>` : ''}`}
  </section>`;
}
const spendSay = ({ d, list }) => `${fmtDay(d)}: ${list.length ? `${sumText(list)}, ${plural(list.length, 'payment')}` : 'nothing spent'}`;
// a day chosen by a finger, a mouse or the arrow keys
function spendPick(i) {
  const pick = $('#spPick'), day = pick && spendDays()[i];
  if (!day) return;
  pick.value = i; pick.setAttribute('aria-valuetext', spendSay(day));
  $('#spRead').innerHTML = spendRead(day);
  $('.sp-at').setAttribute('x', i * 10);
  $$('.sp-chart path').forEach((p, j) => p.classList.toggle('on', j === i));
}
// iPhones move a slider only by its (unseen) handle, so where the finger or the mouse is decides the day
{
  const at = e => { const r = e.target.getBoundingClientRect(), i = Math.min(SPEND_DAYS - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * SPEND_DAYS))); if (+e.target.value !== i || e.type === 'pointerdown') spendPick(i); };
  document.addEventListener('pointerdown', e => { if (e.target.id === 'spPick') at(e); });
  document.addEventListener('pointermove', e => { if (e.target.id === 'spPick' && (e.pointerType === 'mouse' || e.buttons)) at(e); });
  document.addEventListener('pointerout', e => { if (e.target.id === 'spPick' && e.pointerType === 'mouse') spendPick(SPEND_DAYS - 1); });
  document.addEventListener('input', e => { if (e.target.id === 'spPick') spendPick(+e.target.value); });
}
