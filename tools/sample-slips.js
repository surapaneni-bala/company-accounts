// Made-up payment slips in the layouts the owner gets (27 Dec 2026): Equity Bank's two PDFs, built as the bank's own site builds them
// (jsPDF: labels on the left, values on the right, packed), and what Google reads from a mobile money screenshot. No real payment here.
'use strict';
const zlib = require('zlib');
const esc = s => s.replace(/[\\()]/g, c => `\\${c}`);
const block = (x, y, s) => `BT\n/F1 10 Tf\n11.5 TL\n0. g\n${x}.35 ${y}.02 Td\n${[].concat(s).map((l, i) => `${i ? 'T* ' : ''}(${esc(l)}) Tj`).join('\n')}\nET`;
function pdf(blocks, { packed = true } = {}) {
  const body = Buffer.from(blocks.map(b => block(...b)).join('\n'), 'latin1'), data = packed ? zlib.deflateSync(body) : body;
  const pic = zlib.deflateSync(Buffer.from('BT (Not text: a picture) Tj ET'));
  return Buffer.concat([Buffer.from('%PDF-1.3\n3 0 obj\n<</Type /Page\n/Parent 1 0 R\n/Contents 4 0 R\n>>\nendobj\n4 0 obj\n'), Buffer.from(`<<\n/Length ${data.length}\n${packed ? '/Filter /FlateDecode\n' : ''}>>\nstream\n`), data, Buffer.from('\nendstream\nendobj\n5 0 obj\n'),
    Buffer.from(`<<\n/Type /XObject\n/Subtype /Image\n/Length ${pic.length}\n/Filter /FlateDecode\n>>\nstream\n`), pic, Buffer.from('\nendstream\nendobj\ntrailer\n<<>>\n%%EOF')]);
}
// "Transaction Advice"
const advice = ({ to = 'SAMPLE STEEL WORKS LTD', amount = '2,458.00', cur = 'USD', ref = 'TB26102100000001', why = 'payment of sample freight', date = '21/10/2026', status = 'Processed by Bank' } = {}, o) => pdf([[39, 785, 'TRANSACTION ADVICE'],
  [39, 728, 'Sender Details'], [48, 698, 'Account Name'], [198, 700, 'BROOKFIELD ENTERPRISES LTD'], [48, 675, 'Account Number'], [198, 677, '1000000000001'],
  [39, 640, 'Beneficiary Details'], [48, 610, 'Account Name'], [198, 611, to], [48, 587, 'Account Number'], [198, 589, '2000000000002'], [48, 564, 'Bank and Branch'], [198, 566, ['SAMPLE BANK LTD, SOME BUILDING', 'SOME (OLD) ROAD']],
  [39, 517, 'Transaction Details'], [48, 488, 'Amount'], [198, 490, `${amount}, ${cur}`], [48, 465, 'Transaction Reference No'], [198, 467, ref], [48, 442, 'Other Reference Number'], [198, 444, '3000000000003'], [48, 419, 'Transaction type'], [198, 421, 'International Fund Transfer'],
  [48, 396, 'Payment Details/Remarks'], ...(why ? [[198, 398, why]] : []), [48, 373, 'Date'], [198, 375, date], [48, 350, 'Status'], [198, 352, status], [39, 300, 'For inquiries, contact Customer Care. Keep this receipt for your records.']], o);
// "Payment Details Receipt"
const receipt = ({ to = '2000000000002, SAMPLE TILES LIMITED, SAMPLE BANK UGANDA LIMITED', amount = '6,693.00', ref = 'TB26120900000002', why = 'REFERENCE NUMBER.    ABCDEFG', date = '09/12/2026', status = '' } = {}) => pdf([[198, 742, 'Payment Details Receipt'], [56, 700, 'Funds Transfer To A/C 2000000000002'], [56, 685, `Amount${amount} USD`],
  [56, 657, ['Transaction Reference', 'Number']], [56, 629, 'Credit To'], [56, 600, 'Debit From'], [56, 572, 'Amount'], [56, 544, 'Payment Type'], [56, 515, 'Customer Reference'], [56, 487, 'Payment Details'], [56, 459, 'Payment Remarks'], [56, 430, 'Institution Type'], ...(status ? [[56, 402, 'Status'], [204, 402, status]] : []),
  [204, 657, ref], [204, 629, to], [204, 600, '1000000000001, BROOKFIELD ENTERPRISES LTD, USD'], [204, 572, `${amount} USD on ${date}`], [204, 544, 'Statutory/Tax payment'], [204, 487, 'Not Provided'], [204, 459, why], [204, 430, 'SOME OFFICE (USD)']]);
// what Google Drive's reader answered for a made-up screenshot in the mobile money layout: the lines out of step, as it gave them
const MOBILE = '\uFEFF________________\r\n\r\nRecipient Number\r\n700000123\r\nRecipient Name\r\nSAMPLE PERSON\r\nOperator Name\r\nTransaction ID\r\nMTN\r\nAPCUG000011112222333\r\nTransaction Date & Time\r\n05 Nov 2026, 09:07\r\nConvenience Charges\r\nAmount\r\nUGX 1000.0\r\nUGX 480000.0\r\nTotal Amount\r\nUGX 481000.0';
module.exports = { pdf, advice, receipt, MOBILE };
