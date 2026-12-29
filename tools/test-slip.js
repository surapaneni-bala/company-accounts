// Reading a payment slip (src/slipread.js), checked in Node on made-up slips. Usage: node tools/test-slip.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { pdf, advice, receipt, MOBILE } = require('./sample-slips');
const ctx = vm.createContext({ Response, Blob, DecompressionStream, Uint8Array });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/slipread.js'), 'utf8') + '\n;this.api = { pdfText, readSlip, niceName, dayOnSlip, readTruckPaper };', ctx);
const { pdfText, readSlip, niceName, dayOnSlip } = ctx.api, readTruckPaper = t => JSON.parse(JSON.stringify(ctx.api.readTruckPaper(t)));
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
  /* a truck's papers, as Google's reader gives them */
  const customs = 'AP-SAMPLE1\nTAX INVOICE PAYMENT I N V O I C E N OT PA I D\nREFERENCE NUMBER: SMPQRST\nTOTAL TAX USD 5584.00\nDATE DECLARED: 15 November 2026\nTaxpayer Details\nNAME SAMPLE COMPANY LTD\nVEHICLE REG NO AAA111BCCC222D\nPayment Instructions Pay through the following integrated payment gateways\nSOUTH SUDAN REVENUE AUTHORITY CUSTOMS DIVISION';
  const fee = 'Invoice\nAPPLICATION NO:\nCVET-SAMPLE2\nBILL REFERENCE NO:\nSMPFEEX\nDATE:\n16 November 2026\nImporter TIN:\nService code Service Description Amount USD\n1 CFA and SSFFA Administrative fee 630\n3 Vehicle Registration Control System Fee | AAA111B 70\nTotal USD: 1000\n5. Bill Reference Number(Narration): SMPFEEX\n6. Amount USD 1,000.00\nSouth Sudan freight Forwarders Association';
  const slipText = await pdfText(new Uint8Array(advice()));
  assert.deepStrictEqual(readTruckPaper(customs), { bills: [{ t: 'duty', what: 'Customs bill', ref: 'SMPQRST', amount: 5584, cur: 'USD', at: '2026-11-15' }], slip: null, invoice: null, plates: ['AAA111B', 'CCC222D'] });
  assert.deepStrictEqual(readTruckPaper(fee), { bills: [{ t: 'port', what: 'Freight association bill', ref: 'SMPFEEX', amount: 1000, cur: 'USD', at: '2026-11-16' }], slip: null, invoice: null, plates: ['AAA111B'] });
  const both = readTruckPaper(`${slipText}\n${customs}\n${fee}`); assert.deepStrictEqual([both.bills.map(b => [b.t, b.amount, b.ref]), both.slip.amount], [[['duty', 5584, 'SMPQRST'], ['port', 1000, 'SMPFEEX']], 2458], 'one file with everything');
  const invoice = 'SAMPLE TILES LTD\nInvoice No. TL-0502\nTOTAL 318 BOXES\nTotal USD 11,075.80\n', mixed = readTruckPaper(`${invoice}${slipText}\nTotal 22,999.6\n${fee}\n${customs}\nTotal USD 77`);
  assert.deepStrictEqual([mixed.bills.map(b => [b.t, b.amount]), mixed.slip.amount, mixed.plates], [[['duty', 5584], ['port', 1000]], 2458, ['AAA111B', 'CCC222D']], 'each amount from its own paper');
  assert.deepStrictEqual(readTruckPaper(slipText).invoice, null, "the bank's slip alone is no invoice"); assert.strictEqual(readTruckPaper(slipText).slip.amount, 2458);
  assert.deepStrictEqual(readTruckPaper('SAMPLE STEEL LTD\nInvoice No. Dated\nInvoice No. INV-26/118\nTotal Before VAT 26,000.50\nTotal Amount: USD 26,364.20').invoice, { ref: 'INV-26/118', amount: 26364.2, cur: 'USD' });
  assert.deepStrictEqual(readTruckPaper('SAMPLE TILES\nProforma Number 8198\nTotal 1,808.76 Sqm 1,148 PK').invoice, { ref: '8198', amount: 0, cur: '' }, 'a total of tiles is not money');
  assert.deepStrictEqual(readTruckPaper('a photo of a truck'), { bills: [], slip: null, invoice: null, plates: [] });
  console.log('Reading slips: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
