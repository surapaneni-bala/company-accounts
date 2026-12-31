// Builds the installable app into docs/ (GitHub Pages serves that folder).
// Usage: node tools/build.js          → docs/       the real app
//        node tools/build.js --test   → docs/test/  a practice copy: its own storage, offline copy and name,
//                                                    so it can sit next to the real app on the same phone
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TEST = process.argv.includes('--test');
const root = path.join(__dirname, '..');
const out = path.join(root, 'docs', ...(TEST ? ['test'] : []));
const TEST_SWAPS = {
  'core.js': [
    ["const KEY = 'company-accounts-v1';", "const KEY = 'bepl-test-v1';"],
    // a backup from the real app carries the real sheet's link and code: the test copy never reconnects to it
    ["const fresh = migrate({ ...data, seq: {}, dev: newDev(), dirty: [] });", "const fresh = migrate({ ...data, link: null, seq: {}, dev: newDev(), dirty: [] });"],
  ],
  'sync.js': [
    ["const APP_URL = 'https://app.b-e-p-l.com/';", "const APP_URL = 'https://app.b-e-p-l.com/test/';"],
    // the test copy's sheet script is published next to it, so it can't be mixed up with the real one
    ["const SCRIPT_URL = 'https://app.b-e-p-l.com/sheet-script.txt';", "const SCRIPT_URL = 'https://app.b-e-p-l.com/test/sheet-script.txt';"],
  ],
  'update.js': [["const CACHE_PREFIX = 'accounts-';", "const CACHE_PREFIX = 'test-accounts-';"]],
  'sw.js': [["const PREFIX = 'accounts-';", "const PREFIX = 'test-accounts-';"]],
  'manifest.webmanifest': [['"name": "Brookfield"', '"name": "TEST Brookfield"'], ['"short_name": "Brookfield"', '"short_name": "TEST"']],
  'shell.html': [
    ['<title>Brookfield</title>', '<title>TEST Brookfield</title>'],
    ['<meta name="apple-mobile-web-app-title" content="Brookfield">', '<meta name="apple-mobile-web-app-title" content="TEST">'],
    ['<body>', '<body>\n<div style="position:sticky;top:0;z-index:20;background:#7A1FA2;color:#fff;font-weight:800;text-align:center;padding:8px 12px;font-size:14px">🧪 TEST COPY — practice here. Your real records are not touched.</div>'],
  ],
};
// every swap must hit exactly where expected, or the test copy could end up sharing the real app's storage
function read(f) {
  let text = fs.readFileSync(path.join(root, 'src', f), 'utf8');
  for (const [from, to] of TEST ? TEST_SWAPS[f] || [] : []) {
    if (text.split(from).length !== 2) throw new Error(`build --test: expected exactly one "${from}" in src/${f}`);
    text = text.replace(from, () => to);
  }
  return text;
}

// the app tells admins when their sheet runs an older script: its idea of the newest must match apps-script/Code.gs
const scriptV = fs.readFileSync(path.join(root, 'apps-script', 'Code.gs'), 'utf8').match(/^const VERSION = (\d+);/m)[1];
const appV = fs.readFileSync(path.join(root, 'src', 'sync.js'), 'utf8').match(/^const NEWEST_SCRIPT = (\d+);/m)[1];
if (scriptV !== appV) throw new Error(`Code.gs is version ${scriptV} but src/sync.js NEWEST_SCRIPT is ${appV}`);

const js = ['core.js', 'ui.js', 'look.js', 'calc.js', 'files.js', 'photomove.js', 'slipread.js', 'slip.js', 'sync.js', 'auth.js', 'staff.js', 'regular.js', 'banks.js', 'vault.js', 'cardpage.js', 'invoices.js', 'advances.js', 'buying.js', 'tasks.js', 'taskpage.js', 'tasklink.js', 'suppliers.js', 'buypdf.js', 'stock.js', 'paylinks.js', 'way.js', 'waypapers.js', 'bundle.js', 'delivery.js', 'ssp.js', 'checks.js', 'import.js', 'update.js', 'notify.js', 'ask.js', 'push.js', 'golink.js', 'back.js', 'motion.js', 'explain.js', 'plain.js', 'desk.js', 'right.js', 'wages.js', 'linkdev.js', 'find.js', 'home.js', 'main.js'].map(read).join('\n');
// a build whose code does not even parse must never reach a phone (a stray comment once ate a closing brace)
new (require('vm').Script)(js, { filename: 'app.js' });
// all files share one space: a second function of the same name would silently take the first one's place (29 Dec 2026: it broke the quotes of a task)
const named = [...js.matchAll(/^(?:async )?function\s*\*?\s*(\w+)/gm)].map(m => m[1]), twice = named.filter((n, i) => named.indexOf(n) !== i);
if (twice.length) throw new Error(`Two functions have the same name: ${twice.join(', ')}`);
// the look: base (what was there), system (the shared parts), then one file an area
const css = ['base', 'system', 'home', 'notify', 'signin', 'people', 'trade', 'docs', 'cards', 'tasks', 'desk', 'motion', 'dark'].map(f => read(`css/${f}.css`)).join('\n')
  // the text size chosen in Settings (--fs, core.js): every reading size follows it; the large figures (over 24px) stay as they are
  .replace(/(font-size:\s*|--t-[a-z]+:\s*|font:[^;{}]*?)(\d*\.?\d+)px/g, (all, before, n) => (+n > 0 && +n <= 24 ? `${before}calc(${n}px * var(--fs, 1))` : all));
// the visiting and ID cards' drawing (lettering, inks, PDF) is large and seldom needed: a file of its own, named by its content
const cards = `(() => {\n'use strict';\n${['data', 'engine', 'designs', 'pdf'].map(f => read(`cards/${f}.js`)).join('\n')}})();\n`;
new (require('vm').Script)(cards, { filename: 'cards.js' });
const cardsV = crypto.createHash('sha256').update(cards).digest('hex').slice(0, 10);
if (js.split('__CARDS__').length !== 2) throw new Error('build: __CARDS__ must be in the app exactly once');
const page = read('shell.html').replace('/*CSS*/', () => css).replace('<!--APP-->', () => `<script>\n${js.replace('__CARDS__', cardsV)}</script>`);
const version = crypto.createHash('sha256').update(page).digest('hex').slice(0, 10);
const html = page.replace('__VERSION__', version);

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'cards.js'), cards);
fs.writeFileSync(path.join(out, 'sw.js'), read('sw.js').replace('__VERSION__', version));
// docs/CNAME = the company's own address; once it exists, version.json tells phones on the old address to move
const cname = path.join(root, 'docs', 'CNAME');
const home = fs.existsSync(cname) ? `https://${fs.readFileSync(cname, 'utf8').trim()}/${TEST ? 'test/' : ''}` : '';
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify(home ? { version, home } : { version }) + '\n'); // the app asks for this to spot updates
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), read('manifest.webmanifest'));
for (const f of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'logo-wide.png', 'logo-wide-dark.png', 'logo-sbb.png', 'watermark.png', 'badge.png']) fs.copyFileSync(path.join(root, 'src', f), path.join(out, f));
fs.copyFileSync(path.join(root, 'apps-script', 'Code.gs'), path.join(out, 'sheet-script.txt')); // .txt so browsers show it, ready to copy
console.log(`built ${path.relative(root, out)}/ — index.html ${(html.length / 1024).toFixed(0)} KB, version ${version}${TEST ? ' (TEST COPY)' : ''}`);
