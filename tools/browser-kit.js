// The built app (docs/) beside a stand-in for the company's Google Sheet, on one address, driven in private windows of a real
// headless Chrome — for checks that need more than one device, or an app update. Used by tools/check-signin.js.
// Chrome has to be running with --remote-debugging-port=9333 (see tools/layout-check.js).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('./fake-gas');

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.txt': 'text/plain' };
const pause = ms => new Promise(r => setTimeout(r, ms));

// site.next = '' or a word: every app file then says it is another version (an update was published)
// site.wait = how long the sheet takes to answer, in ms (half of it before it looks, half after, as Google's does)
// site.cut = null or (path → true to break the connection): () => true is no internet at all
// site.reply = null or (req body → an answer to give instead of the sheet's own): a hiccup, a busy sheet
async function startSite(codeFile = path.join(__dirname, '../apps-script/Code.gs')) {
  const docs = path.join(__dirname, '../docs'), gas = loadGas(fs.readFileSync(codeFile, 'utf8')), site = { gas, next: '', wait: 0, reply: null, cut: null, asked: [] };
  gas.setup();
  const version = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8')).version;
  site.post = body => JSON.parse(gas.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent());
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (site.cut && site.cut(p)) return req.socket.destroy(); // no internet, or a file that does not get through
    if (p === '/exec') {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', async () => {
        if (site.wait) await pause(site.wait / 2);
        const asked = JSON.parse(body), other = site.reply && site.reply(asked);
        site.asked.push(asked);
        if (other === 'drop') return req.socket.destroy(); // the connection breaks
        res.writeHead(200, { 'Content-Type': 'application/json' });
        const answer = other ? (typeof other === 'string' ? other : JSON.stringify(other)) : JSON.stringify(site.post(body));
        if (site.wait) await pause(site.wait / 2);
        res.end(answer);
      });
      return;
    }
    const file = path.join(docs, path.normalize(p.endsWith('/') ? `${p}index.html` : p));
    if (!file.startsWith(docs) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (path.basename(file) === 'version.json') data = JSON.stringify({ version: site.next || version }); // no "home": this address is the app's own
    else if (site.next && /index\.html$|sw\.js$/.test(file)) data = data.toString('utf8').replace(version, site.next);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); // like GitHub Pages
    res.end(data);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return Object.assign(site, { version, url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() });
}

async function connect(address) {
  const ws = new WebSocket(address), waiting = {}, heard = [];
  let id = 0;
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && waiting[d.id]) waiting[d.id](d); else heard.forEach(f => f(d)); };
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  return { ws, heard, call: (method, params = {}) => new Promise(r => { waiting[++id] = r; ws.send(JSON.stringify({ id, method, params })); }) };
}
// a private window of its own: { run(expression or function, …values), until(expression), go(url), shot(file), close() }
async function openWindow(url, { width = 390, phone = width < 1024, agent = '' } = {}) {
  const browser = await connect((await (await fetch('http://127.0.0.1:' + (process.env.CDP || 9333) + '/json/version')).json()).webSocketDebuggerUrl);
  const { browserContextId } = (await browser.call('Target.createBrowserContext')).result;
  const { targetId } = (await browser.call('Target.createTarget', { url: 'about:blank', browserContextId })).result;
  const tab = await connect(`ws://127.0.0.1:${process.env.CDP || 9333}/devtools/page/${targetId}`), errors = [];
  tab.heard.push(d => { if (d.method === 'Runtime.exceptionThrown') errors.push((d.params.exceptionDetails.exception || {}).description || d.params.exceptionDetails.text); });
  await tab.call('Runtime.enable'); await tab.call('Page.enable');
  await tab.call('Emulation.setDeviceMetricsOverride', { width, height: phone ? 844 : 900, deviceScaleFactor: 2, mobile: phone });
  await tab.call('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (phone) await tab.call('Emulation.setTouchEmulationEnabled', { enabled: true });
  if (agent) await tab.call('Emulation.setUserAgentOverride', { userAgent: agent });
  const run = async (what, ...values) => {
    const r = (await tab.call('Runtime.evaluate', { expression: typeof what === 'function' ? `(${what})(${values.map(v => JSON.stringify(v)).join(',')})` : what, awaitPromise: true, returnByValue: true })).result;
    if (!r) return undefined; // the page went away while it ran
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (what, ms = 12000) => {
    for (const end = Date.now() + ms; Date.now() < end; await pause(60)) { const v = await run(what).catch(() => false); if (v) return v; }
    throw new Error(`waited ${ms} ms in vain for: ${what}`);
  };
  const ready = "typeof lockApp === 'function' && document.readyState === 'complete' && !!document.querySelector('#main').innerHTML";
  const go = async to => { await tab.call('Page.navigate', { url: to }); await until(ready); };
  await go(url);
  return { run, until, go, errors, ready, call: tab.call,
    shot: async file => fs.writeFileSync(file, Buffer.from((await tab.call('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')),
    close: async () => { tab.ws.close(); await browser.call('Target.disposeBrowserContext', { browserContextId }); browser.ws.close(); } };
}
module.exports = { startSite, openWindow, pause };
