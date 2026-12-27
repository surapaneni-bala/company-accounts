// Just enough of Google Apps Script to run apps-script/Code.gs in Node (tests + local mock server).
// Values are modelled; formatting calls (fonts, colours, borders…) are accepted and ignored.
'use strict';
const vm = require('vm');
const crypto = require('crypto');

// Unknown methods are no-ops that return the object itself, so chained calls keep working.
function chainable(target) {
  const p = new Proxy(target, { get: (t, k) => (k in t ? t[k] : () => p) });
  return p;
}
function makeRange(sh, r, c, nr, nc) {
  // the real service rejects empty ranges and mismatched sizes; so do we
  if (nr < 1 || nc < 1) throw new Error(`The number of rows/columns in the range must be at least 1 (got ${nr}x${nc})`);
  const rg = {};
  const p = chainable(rg);
  const size = (vals, what) => {
    if (vals.length !== nr || vals.some(row => row.length !== nc)) throw new Error(`${what}: range is ${nr}x${nc}, data is ${vals.length}x${vals[0] && vals[0].length}`);
  };
  rg.getValues = () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => {
    const v = (sh.grid[r - 1 + i] || [])[c - 1 + j];
    return v == null ? '' : v;
  }));
  rg.getValue = () => rg.getValues()[0][0];
  rg.setValues = vals => {
    size(vals, 'setValues');
    vals.forEach((row, i) => {
      const g = (sh.grid[r - 1 + i] = sh.grid[r - 1 + i] || []);
      row.forEach((v, j) => { g[c - 1 + j] = v; });
    });
    return p;
  };
  rg.setValue = v => rg.setValues([[v]]);
  rg.clearContent = () => {
    for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (sh.grid[r - 1 + i]) sh.grid[r - 1 + i][c - 1 + j] = '';
    return p;
  };
  rg.setBackgrounds = vals => { size(vals, 'setBackgrounds'); return p; };
  rg.createFilter = () => {
    if (sh.filter) throw new Error('You cannot create a filter in a sheet that already has a filter.');
    sh.filter = { remove: () => { sh.filter = null; } };
    return sh.filter;
  };
  return p;
}
function makeSheet(name, grid = [], hidden = false) {
  const sh = { name, grid, hidden, filter: null };
  const p = chainable(sh);
  sh.getName = () => sh.name;
  sh.getLastRow = () => {
    for (let r = sh.grid.length; r > 0; r--) if ((sh.grid[r - 1] || []).some(v => v !== '' && v != null)) return r;
    return 0;
  };
  sh.clear = () => { sh.grid.length = 0; return p; };
  sh.hideSheet = () => { sh.hidden = true; return p; };
  sh.getFilter = () => sh.filter;
  sh.getRange = (r, c, nr = 1, nc = 1) => makeRange(sh, r, c, nr, nc);
  return p;
}
function makeSpreadsheet(state) {
  const ss = { sheets: (state.sheets || []).map(s => makeSheet(s.name, s.grid, s.hidden)) };
  ss.getSheetByName = n => ss.sheets.find(s => s.getName() === n) || null;
  ss.insertSheet = (n, i) => {
    if (ss.getSheetByName(n)) throw new Error(`A sheet with the name "${n}" already exists.`);
    const sh = makeSheet(n);
    if (i === undefined) ss.sheets.push(sh); else ss.sheets.splice(i, 0, sh);
    return sh;
  };
  ss.deleteSheet = sh => { ss.sheets = ss.sheets.filter(s => s !== sh); };
  ss.getSheets = () => ss.sheets;
  ss.setActiveSheet = sh => { ss.active = sh; return sh; };
  ss.moveActiveSheet = pos => { ss.sheets = ss.sheets.filter(s => s !== ss.active); ss.sheets.splice(pos - 1, 0, ss.active); };
  ss.getUrl = () => 'https://docs.google.com/spreadsheets/d/LOCAL-TEST/edit';
  ss.getSpreadsheetTimeZone = () => 'Africa/Juba';
  ss.getId = () => 'SHEET'; // the Google Sheet is a Drive file too (see makeDrive)
  return chainable(ss);
}

// Drive: folders and files kept in memory (state.drive): upload/download, and filing (move, rename, bin).
function makeDrive(drive) {
  drive.folders = drive.folders || { root: { name: 'My Drive', parent: null } };
  drive.files = drive.files || {};
  if (!drive.files.SHEET) drive.files.SHEET = { folder: 'root', name: 'Accounts', mime: 'application/vnd.google-apps.spreadsheet', b64: '' };
  const iter = list => ({ hasNext: () => list.length > 0, next: () => list.shift() });
  const kids = (table, id) => Object.keys(drive[table]).filter(k => !drive[table][k].trashed && (table === 'folders' ? drive[table][k].parent : drive[table][k].folder) === id);
  const folder = id => ({
    getId: () => id,
    getName: () => drive.folders[id].name,
    setName: n => { drive.folders[id].name = n; },
    getParents: () => iter(drive.folders[id].parent ? [folder(drive.folders[id].parent)] : []),
    moveTo: dest => { drive.folders[id].parent = dest.getId(); },
    setTrashed: t => { drive.folders[id].trashed = !!t; },
    getFolders: () => iter(kids('folders', id).map(folder)),
    getFiles: () => iter(kids('files', id).map(file)),
    createFolder: name => { const nid = 'fold' + crypto.randomUUID().replace(/-/g, ''); drive.folders[nid] = { name, parent: id }; return folder(nid); },
    getFoldersByName: name => iter(kids('folders', id).filter(k => drive.folders[k].name === name).map(folder)),
    createFile: blob => { const fid = 'file' + crypto.randomUUID().replace(/-/g, ''); drive.files[fid] = { folder: id, name: blob.getName(), mime: blob.getContentType(), b64: Buffer.from(blob.getBytes()).toString('base64'), created: Date.now() }; return file(fid); },
  });
  const file = id => {
    const f = drive.files[id];
    return {
      getId: () => id,
      getBlob: () => newBlob([...Buffer.from(f.b64, 'base64')], f.mime, f.name),
      getName: () => f.name,
      setName: n => { f.name = n; },
      getParents: () => iter([folder(f.folder)]),
      moveTo: dest => { f.folder = dest.getId(); },
      setTrashed: t => { f.trashed = !!t; },
      isTrashed: () => !!f.trashed,
      getSize: () => Buffer.from(f.b64, 'base64').length,
      getDateCreated: () => new Date(f.created || 0),
    };
  };
  return {
    getRootFolder: () => folder('root'),
    createFolder: name => folder('root').createFolder(name),
    getFolderById: id => { if (!drive.folders[id] || drive.folders[id].trashed) throw new Error('No item with the given ID could be found'); return folder(id); },
    getFileById: id => { if (!drive.files[id]) throw new Error('No item with the given ID could be found'); return file(id); },
  };
}
const newBlob = (bytes, mime, name) => ({ getBytes: () => bytes.slice(), getContentType: () => mime, getName: () => name });

// opts.noDrive: like a sheet whose owner never allowed Google Drive (allowFiles not run): every Drive call fails
const NO_DRIVE = new Proxy({}, { get: (_, k) => () => { throw new Error(`You do not have permission to call DriveApp.${String(k)}. Required permissions: https://www.googleapis.com/auth/drive`); } });
function loadGas(code, state = {}, opts = {}) {
  const props = { ...(state.props || {}) };
  const drive = state.drive || {};
  const ss = makeSpreadsheet(state);
  const mails = [], triggers = state.triggers || [];
  // phone notifications: every call to Google is kept (fetches); Google's answers come from fetchReply (tests may replace it);
  // clock.hour pins the hour formatDate gives for 'H' (quiet hours)
  const fetches = [], cache = {}, clock = { hour: 10 };
  const fetchReply = { fn: req => (/oauth2\.googleapis\.com\/token/.test(req.url) ? [200, { access_token: 'access-1', expires_in: 3599 }]
    : /\/messages:send$/.test(req.url) ? (/"token":"gone/.test(req.payload) ? [404, { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }] : [200, { name: 'projects/p/messages/1' }]) : [404, {}]) };
  const fetchOne = req => { fetches.push(req); const [code, body] = fetchReply.fn(req); return { getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) }; };
  const sandbox = {
    SpreadsheetApp: { getActive: () => ss, BorderStyle: { SOLID: 'SOLID', SOLID_MEDIUM: 'SOLID_MEDIUM' } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, setProperties: o => { Object.entries(o).forEach(([k, v]) => { props[k] = String(v); }); }, deleteProperty: k => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: s => ({ setMimeType() { return this; }, getContent: () => s }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, fmt) => (fmt === 'H' ? String(clock.hour) : fmt === 'yyyy-MM' ? d.toISOString().slice(0, 7) : fmt === 'yyyy-MM-dd' ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 16).replace('T', ' ')),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      // like Apps Script: an array of signed bytes (-128…127)
      computeDigest: (alg, s, cs) => [...new Int8Array(crypto.createHash(alg).update(String(s), cs).digest())],
      base64Decode: s => [...new Int8Array(Buffer.from(String(s), 'base64'))],
      base64Encode: bytes => Buffer.from(Uint8Array.from(bytes, b => b & 255)).toString('base64'),
      base64EncodeWebSafe: x => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(Uint8Array.from(x, b => b & 255))).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      computeRsaSha256Signature: (input, pem) => [...new Int8Array(crypto.sign('sha256', Buffer.from(input, 'utf8'), pem))],
      newBlob,
    },
    DriveApp: opts.noDrive ? NO_DRIVE : makeDrive(drive),
    Session: { getScriptTimeZone: () => 'UTC' },
    Logger: { log: () => {} },
    console: { log: () => {}, error: () => {} },
    ScriptApp: {
      AuthMode: { FULL: 'FULL' }, requireAllScopes: () => {}, getOAuthToken: () => 'owner-token',
      getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t.fn })),
      newTrigger: fn => { const t = { fn }; const b = { timeBased: () => b, everyDays: n => { t.days = n; return b; }, atHour: h => { t.hour = h; return b; }, inTimezone: z => { t.zone = z; return b; }, create: () => { triggers.push(t); return t; } }; return b; },
    },
    MailApp: { sendEmail: m => { mails.push(m); } },
    UrlFetchApp: { fetch: (url, o = {}) => fetchOne({ url, ...o }), fetchAll: reqs => reqs.map(r => fetchOne(r)) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = String(v); }, remove: k => { delete cache[k]; } }) },
  };
  vm.createContext(sandbox);
  const api = vm.runInContext(`${code}\n;({ setup, doGet, doPost, allowFiles: typeof allowFiles === 'function' ? allowFiles : null, morningEmail: typeof morningEmail === 'function' ? morningEmail : null, morningPush_: typeof morningPush_ === 'function' ? morningPush_ : null, eveningPush: typeof eveningPush === 'function' ? eveningPush : null })`, sandbox);
  const dump = () => ({ props, drive, triggers, sheets: ss.getSheets().map(s => ({ name: s.getName(), grid: s.grid, hidden: s.hidden })) });
  return { ...api, ss, props, dump, mails, triggers, fetches, fetchReply, clock, cache };
}

module.exports = { loadGas };
