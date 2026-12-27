// Reading a payment slip (src/slipread.js), checked in Node on made-up slips. Usage: node tools/test-slip.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { pdf, advice, receipt, MOBILE } = require('./sample-slips');
const ctx = vm.createContext({ Response, Blob, DecompressionStream, Uint8Array });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/slipread.js'), 'utf8') + '\n;this.api = { pdfText, readSlip, niceName, dayOnSlip };', ctx);
const { pdfText, readSlip, niceName, dayOnSlip } = ctx.api;
const read = async buf => ({ ...readSlip(await pdfText(new Uint8Array(buf))) });
(async () => {
  /* the bank's two PDFs */
  assert.deepStrictEqual(await read(advice()), { kind: 'bank', amount: 2458, cur: 'USD', charge: 0, at: '2026-10-21T12:00', to: 'Sample Steel Works Ltd', why: 'payment of sample freight', ref: 'TB26102100000001', state: 'done' });
  assert.deepStrictEqual(await read(advice({}, { packed: false })), await read(advice()), 'packed or not');
  assert.deepStrictEqual(await read(receipt()), { kind: 'bank', amount: 6693, cur: 'USD', charge: 0, at: '2026-12-09T12:00', to: 'Sample Tiles Limited', why: 'REFERENCE NUMBER. ABCDEFG', ref: 'TB26120900000002', state: '' });
  assert.strictEqual((await read(receipt({ to: ', SOME SAMPLE LIMITED (USD)' }))).to, 'Some Sample Limited', 'paid without an account number: still who received it, never ourselves');
  const bare = await read(advice({ why: '', status: 'In Process at Bank' }));
  assert.deepStrictEqual([bare.why, bare.at, bare.state], ['', '2026-10-21T12:00', 'waiting'], 'no remark: the next line is not taken for it');
  assert.strictEqual((await read(receipt({ why: 'Not Provided' }))).why, '');
  assert.deepStrictEqual([(await read(advice({ status: 'Rejected by Bank' }))).state, (await read(advice({ cur: 'SSP', amount: '12,500,000.00' }))).amount], ['failed', 12500000]);
  assert.strictEqual((await read(advice({ to: 'A (B) \\ C LTD' }))).to, 'A (B) \\ C Ltd', 'brackets in a name');

  /* mobile money, as Google reads the picture */
  const mobile = { kind: 'mobile', amount: 481000, cur: 'UGX', charge: 1000, at: '2026-11-05T09:07', to: 'Sample Person', why: '', ref: 'APCUG000011112222333', state: '' };
  assert.deepStrictEqual({ ...readSlip(MOBILE) }, mobile, 'labels first, then their values: still paired');
  assert.deepStrictEqual({ ...readSlip('Recipient Number 700000123\nRecipient Name SAMPLE PERSON\nOperator Name MTN\nTransaction ID APCUG000011112222333\nTransaction Date & Time 05 Nov 2026, 09:07\nConvenience Charges UGX 1000.0\nAmount UGX 480000.0\nTotal Amount UGX 481000.0') }, mobile, 'each on one line');
  assert.strictEqual(readSlip(MOBILE.replace('481000.0', '48100.0')).odd, true, 'the sum does not add up: said, not trusted');

  /* a shop's receipt: what is clear, nothing invented */
  const shop = readSlip('SAMPLE HARDWARE\nReceipt No. 00123\nDate: 06/11/2026\nCement 10 bags 150.00\nTotal: USD 1,750.50\nThank you');
  assert.deepStrictEqual([shop.kind, shop.amount, shop.cur, shop.at, shop.to], ['paper', 1750.5, 'USD', '2026-11-06T12:00', '']);
  assert.deepStrictEqual([readSlip('Total 1,750').amount, readSlip('Total 1,750').cur], [1750, ''], 'no money named: the person chooses');
  assert.strictEqual(readSlip('a holiday photo'), null); assert.strictEqual(readSlip(''), null);
  assert.strictEqual(readSlip('EQUITY\nFailed to get response from OF').state, 'blank', "the bank's own empty file");
  assert.strictEqual(await pdfText(new Uint8Array(Buffer.from('%PDF-1.4 nothing'))), '');
  assert.strictEqual(readSlip(await pdfText(new Uint8Array(pdf([[10, 10, 'hello']])))), null);

  assert.deepStrictEqual(['31/02/2026', '9/1/2026 08:05', '2026-03-04', 'Dec 5, 2026', '5 December 2026 3:07 PM', '2,458.00'].map(dayOnSlip), ['', '2026-01-09T08:05', '2026-03-04T12:00', '2026-12-05T12:00', '2026-12-05T15:07', '']);
  assert.deepStrictEqual(['JOHN SAMPLE DOE', 'Some Tools Ltd', 'KCB BANK', 'SAMPLE TRADING LTD'].map(niceName), ['John Sample Doe', 'Some Tools Ltd', 'KCB Bank', 'Sample Trading Ltd']);
  console.log('Reading slips: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
