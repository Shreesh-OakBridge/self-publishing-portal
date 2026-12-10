// GST tax invoice (one A4 page, Tally-style) for a paid order.
//
// Tax rule (GST 18% on publishing services, SAC 998912):
//   • Place of supply = the buyer's state — from the buyer's GSTIN when given
//     (B2B), otherwise from the billing/shipping address state.
//   • Same state as the seller (Haryana, code 06) → CGST 9% + SGST 9%.
//   • Any other state → IGST 18%.
// Amounts: order.amount is the GST-inclusive total charged at checkout, where
// checkout computed GST = round(taxable × 18%). Dividing back by 1.18 and
// rounding recovers that exact taxable value.
import { PDFDocument, StandardFonts, rgb } from 'https://esm.sh/pdf-lib@1.17.1';
import fontkit from 'https://esm.sh/@pdf-lib/fontkit@1.1.1';
import { encodeBase64, decodeBase64 } from 'https://deno.land/std@0.224.0/encoding/base64.ts';
import { LOGO_PNG_B64, RUPEE_FONT_B64 } from './invoiceAssets.ts';
import { stateCode, stateName } from './gstStates.ts';

export interface InvoiceOrder {
  id?: string;
  invoice_number?: string | null;
  email?: string;
  author_name?: string | null;
  plan?: string | null;
  customization_id?: string | null;
  amount?: number | null;
  discount?: number | null;
  coupon_code?: string | null;
  payment_status?: string | null;
  razorpay_payment_id?: string | null;
  ship_name?: string | null;
  ship_phone?: string | null;
  ship_address?: string | null;
  ship_city?: string | null;
  ship_state?: string | null;
  ship_pincode?: string | null;
  bill_name?: string | null;
  bill_address?: string | null;
  bill_gst?: string | null;
  // Optional consignee (ship-to) GSTIN.
  ship_gst?: string | null;
  created_at?: string;
}

export const SELLER = {
  legalName: 'Oakbridge Publishing Pvt. Ltd.',
  gstin: '06AACCO5406D1ZW',
  stateCode: '06',
  stateName: 'Haryana',
  address: ['934, 9th Floor, Tower B3, Spaze iTech Park,', 'Sector 49, Gurugram, Haryana 122018'],
  contact: '0124-4305970, 8800337299',
  email: 'info@cursivepublishing.com',
  bank: [
    ['Bank Name', 'HDFC BANK - Current Account'],
    ['A/c No.', '50200026419143'],
    ['Branch & IFS Code', 'FIRST INDIA BRANCH & HDFC0000280'],
  ] as [string, string][],
};
export const SAC = '998912';
export const GST_RATE = 18;

export interface TaxBreakup {
  total: number;
  discount: number;
  subtotal: number;
  taxable: number;
  gst: number;
  interState: boolean;
  igst: number;
  cgst: number;
  sgst: number;
  posCode: string;
  posName: string;
}

export function computeTax(o: InvoiceOrder): TaxBreakup {
  const total = Number(o.amount ?? 0);
  const discount = Number(o.discount ?? 0);
  const taxable = Math.round(total / (1 + GST_RATE / 100));
  const gst = Math.round((total - taxable) * 100) / 100;
  const subtotal = taxable + discount;
  const gstin = (o.bill_gst || '').trim().toUpperCase();
  const posCode = /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : stateCode(o.ship_state);
  const posName = stateName(posCode) || (o.ship_state || '').trim();
  // Unknown state → treat as inter-state (IGST), the safe default.
  const interState = posCode ? posCode !== SELLER.stateCode : true;
  const cgst = interState ? 0 : Math.round((gst / 2) * 100) / 100;
  const sgst = interState ? 0 : Math.round((gst - cgst) * 100) / 100;
  return { total, discount, subtotal, taxable, gst, interState, igst: interState ? gst : 0, cgst, sgst, posCode, posName };
}

// Indian-grouped amount with 2 decimals (e.g. 12,34,567.00).
export function toIndian(n: number): string {
  const neg = n < 0;
  const [intp, dec] = Math.abs(n).toFixed(2).split('.');
  let out = intp;
  if (intp.length > 3) out = `${intp.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${intp.slice(-3)}`;
  return `${neg ? '-' : ''}${out}.${dec}`;
}

// Amount in words, Indian system (crore / lakh / thousand), with paise.
export function amountWords(num: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x: number) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ' ' + ones[x % 10] : ''}`).trim();
  const three = (x: number) => {
    const h = Math.floor(x / 100), r = x % 100;
    return [h ? `${ones[h]} Hundred` : '', r ? two(r) : ''].filter(Boolean).join(' ');
  };
  const words = (v: number) => {
    if (v === 0) return 'Zero';
    let n = v;
    const parts: string[] = [];
    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thou = Math.floor(n / 1000); n %= 1000;
    if (crore) parts.push(`${three(crore)} Crore`);
    if (lakh) parts.push(`${two(lakh)} Lakh`);
    if (thou) parts.push(`${two(thou)} Thousand`);
    if (n) parts.push(three(n));
    return parts.join(' ');
  };
  const rupees = Math.floor(num + 1e-9);
  const paise = Math.round((num - rupees) * 100);
  return `INR ${words(rupees)}${paise ? ` and ${two(paise)} Paise` : ''} Only`;
}

export const invoiceFileName = (o: InvoiceOrder) =>
  `invoice-${(o.invoice_number || (o.id ?? '').slice(0, 8) || 'cursive').replace(/[^A-Za-z0-9-]/g, '-')}.pdf`;

// Builds the PDF and returns it base64-encoded.
export async function buildInvoicePdf(o: InvoiceOrder): Promise<string> {
  const tax = computeTax(o);
  const itemLabel = o.plan ? `${o.plan} Self-Publishing Plan` : o.customization_id ? 'Custom self-publishing package' : 'Publishing services';
  const invNo = o.invoice_number || `C/${(o.id ?? '').slice(0, 8).toUpperCase()}`;
  const author = o.author_name || o.ship_name || '';
  const dt = new Date(o.created_at ?? Date.now());
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][dt.getMonth()];
  const dateStr = `${String(dt.getDate()).padStart(2, '0')}-${mon}-${dt.getFullYear()}`;
  const buyerGst = (o.bill_gst || '').trim().toUpperCase();
  const shipName = o.ship_name || o.email || '';
  const billName = o.bill_name || o.ship_name || o.email || '';
  const pos = tax.posCode ? `${tax.posName} (${tax.posCode})` : tax.posName || '—';

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Tax Invoice ${invNo}`);
  doc.setAuthor(SELLER.legalName);
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const rupee = await doc.embedFont(decodeBase64(RUPEE_FONT_B64));
  const logo = await doc.embedPng(decodeBase64(LOGO_PNG_B64));

  const H = 842, W = 595;
  const T = (d: number) => H - d;
  const ink = rgb(0.12, 0.12, 0.12);
  const grey = rgb(0.42, 0.42, 0.42);
  const amber = rgb(0.69, 0.32, 0.04);
  const line = rgb(0.78, 0.78, 0.78);
  const tint = rgb(0.97, 0.95, 0.92);
  type F = typeof font;

  const txt = (x: number, d: number, s: unknown, size = 8, f: F = font, color = ink) =>
    page.drawText(String(s), { x, y: T(d), size, font: f, color });
  const txtR = (xr: number, d: number, s: unknown, size = 8, f: F = font, color = ink) =>
    page.drawText(String(s), { x: xr - f.widthOfTextAtSize(String(s), size), y: T(d), size, font: f, color });
  const txtC = (xc: number, d: number, s: unknown, size = 8, f: F = font, color = ink) =>
    page.drawText(String(s), { x: xc - f.widthOfTextAtSize(String(s), size) / 2, y: T(d), size, font: f, color });
  const box = (x: number, dTop: number, w: number, h: number, fill?: ReturnType<typeof rgb>) =>
    page.drawRectangle({ x, y: T(dTop) - h, width: w, height: h, borderColor: line, borderWidth: 0.7, ...(fill ? { color: fill } : {}) });
  const hline = (x1: number, x2: number, d: number, th = 0.7) =>
    page.drawLine({ start: { x: x1, y: T(d) }, end: { x: x2, y: T(d) }, thickness: th, color: line });
  const vline = (x: number, d1: number, d2: number, th = 0.7) =>
    page.drawLine({ start: { x, y: T(d1) }, end: { x, y: T(d2) }, thickness: th, color: line });

  const L = 28, R = 567, TOP = 30, BOT = 812, MIDX = 352;
  txtC(W / 2, 22, 'TAX INVOICE', 11, bold);
  txtR(R, 22, 'ORIGINAL FOR RECIPIENT', 6.5, font, grey);
  box(L, TOP, R - L, BOT - TOP);

  // Seller
  const sx = L + 8;
  const LOGO_W = 78;
  const LOGO_H = (LOGO_W * logo.height) / logo.width;
  page.drawImage(logo, { x: sx, y: T(40) - LOGO_H, width: LOGO_W, height: LOGO_H });
  txt(sx + LOGO_W + 12, 50, 'An Imprint of OakBridge', 7.5, font, grey);
  txt(sx + LOGO_W + 12, 62, SELLER.legalName, 9, bold);
  [
    ...SELLER.address,
    `GSTIN/UIN: ${SELLER.gstin}`,
    `State Name : ${SELLER.stateName}, Code : ${SELLER.stateCode}`,
    `Contact : ${SELLER.contact}`,
    `E-Mail : ${SELLER.email}`,
  ].forEach((ln, i) => txt(sx, 86 + i * 10.5, ln, 7.8));

  // Right: meta grid
  const RMID = 462;
  const metaCell = (x: number, dTop: number, w: number, h: number, label: string, value: string) => {
    box(x, dTop, w, h);
    txt(x + 4, dTop + 9, label, 7, font, grey);
    if (value) txt(x + 4, dTop + 21, value, 8.5, bold);
  };
  const meta: [string, string, string, string][] = [
    ['Invoice No.', invNo, 'Dated', dateStr],
    ["Buyer's Order No.", (o.id ?? '').slice(0, 8).toUpperCase(), 'Mode/Terms of Payment', o.payment_status === 'paid' ? 'Online / Prepaid' : 'As agreed'],
    ['Payment Ref.', o.razorpay_payment_id || '—', 'Place of Supply', pos],
    ['Reverse Charge', 'No', 'Destination', o.ship_city || '—'],
  ];
  let dd = TOP;
  for (const [l1, v1, l2, v2] of meta) {
    metaCell(MIDX, dd, RMID - MIDX, 30, l1, v1);
    metaCell(RMID, dd, R - RMID, 30, l2, v2);
    dd += 30;
  }

  // Left: Consignee / Buyer
  const party = (dTop: number, h: number, title: string, name: string, lines: string[]) => {
    box(L, dTop, MIDX - L, h);
    txt(sx, dTop + 10, title, 7, font, grey);
    txt(sx, dTop + 23, name, 9, bold);
    lines.forEach((ln, i) => txt(sx, dTop + 35 + i * 10.5, ln, 7.5));
  };
  const stateLine = `State Name : ${tax.posName || '—'}${tax.posCode ? `, Code : ${tax.posCode}` : ''}`;
  // Consignee state: from its own GSTIN if given, else the ship-to address.
  const shipGst = (o.ship_gst || '').trim().toUpperCase();
  const shipCode = /^\d{2}/.test(shipGst) ? shipGst.slice(0, 2) : stateCode(o.ship_state);
  const shipStateLine = `State Name : ${stateName(shipCode) || (o.ship_state || '—')}${shipCode ? `, Code : ${shipCode}` : ''}`;
  const addr = [
    o.ship_address || '',
    `${o.ship_city || ''}${o.ship_pincode ? ` - ${o.ship_pincode}` : ''}`,
    o.ship_phone ? `Tel. ${o.ship_phone}` : '',
  ].filter((x) => x && x.trim() && x.trim() !== '-');
  party(150, 100, 'Consignee (Ship to)', shipName, [...addr, shipStateLine, ...(shipGst ? [`GSTIN/UIN : ${shipGst}`] : [])]);
  party(250, 120, 'Buyer (Bill to)', billName, [
    ...(o.bill_address ? [o.bill_address] : addr),
    stateLine,
    `GSTIN/UIN : ${buyerGst || 'Unregistered'}`,
    `Place of Supply : ${pos}`,
  ]);
  vline(MIDX, TOP, 370);
  box(MIDX, dd, R - MIDX, 370 - dd);
  txt(MIDX + 4, dd + 9, 'Terms of Delivery', 7, font, grey);
  txt(MIDX + 4, dd + 22, 'Publishing services as per the selected plan.', 7.5);

  // Items table
  const TBL_TOP = 370, HDR_H = 22, TBL_BOT = 535;
  const cols: [string, number, number][] = [
    ['Sl', 28, 52], ['Description of Service', 52, 228], ['HSN/SAC', 228, 278], ['GST Rate', 278, 322],
    ['Qty', 322, 360], ['Rate', 360, 430], ['per', 430, 460], ['Amount', 460, R],
  ];
  box(L, TBL_TOP, R - L, HDR_H, tint);
  for (const [name, x0, x1] of cols) txtC((x0 + x1) / 2, TBL_TOP + 14, name, 7.5, bold);
  for (const [, x0] of cols.slice(1)) vline(x0, TBL_TOP, TBL_BOT);
  box(L, TBL_TOP + HDR_H, R - L, TBL_BOT - TBL_TOP - HDR_H);

  const iy = TBL_TOP + HDR_H + 16;
  txtC(40, iy, '1', 8);
  txt(56, iy, itemLabel, 8.5, bold);
  if (author) txt(56, iy + 11, `Author : ${author}`, 7.5, font, grey);
  txtC(253, iy, SAC, 8);
  txtC(300, iy, `${GST_RATE} %`, 8);
  txtC(341, iy, '1 Nos.', 8);
  txtR(426, iy, toIndian(tax.subtotal), 8.5);
  txtC(445, iy, 'Nos.', 8);
  txtR(R - 6, iy, toIndian(tax.subtotal), 8.5, bold);

  // Summary labels sit in the description column, values in Amount.
  hline(466, R - 6, 452, 0.5);
  let ty = 464;
  const sumLine = (label: string, value: string, b = false, color = ink) => {
    txtR(222, ty, label, 8, b ? bold : font, b ? ink : grey);
    txtR(R - 6, ty, value, 8.5, b ? bold : font, color);
    ty += 13;
  };
  if (tax.discount > 0) {
    sumLine(`Less : Coupon ${o.coupon_code || ''}`.trim(), `(-)${toIndian(tax.discount)}`, false, rgb(0.1, 0.5, 0.2));
  }
  sumLine('Taxable Value', toIndian(tax.taxable), true);
  if (tax.interState) sumLine(`IGST @ ${GST_RATE}%`, toIndian(tax.igst));
  else {
    sumLine(`CGST @ ${GST_RATE / 2}%`, toIndian(tax.cgst));
    sumLine(`SGST @ ${GST_RATE / 2}%`, toIndian(tax.sgst));
  }
  sumLine('Round Off', '0.00');

  // Total row
  box(L, TBL_BOT, R - L, 22, tint);
  txtC(341, TBL_BOT + 14, '1 Nos.', 8.5, bold);
  txtR(426, TBL_BOT + 14, 'Total', 9, bold);
  txtR(R - 6, TBL_BOT + 14, `₹ ${toIndian(tax.total)}`, 9.5, rupee, amber);

  // Amount in words
  let y = TBL_BOT + 22;
  txt(L + 4, y + 12, 'Amount Chargeable (in words)', 7.5, font, grey);
  txtR(R - 4, y + 12, 'E. & O.E', 7.5, font, grey);
  txt(L + 4, y + 25, amountWords(tax.total), 9, bold);
  y += 32;
  hline(L, R, y);

  // HSN/SAC tax summary
  const sumCols: [string, number, number][] = tax.interState
    ? [['HSN/SAC', 28, 150], ['Taxable Value', 150, 300], ['IGST Rate', 300, 370], ['IGST Amount', 370, 470], ['Total Tax', 470, R]]
    : [['HSN/SAC', 28, 120], ['Taxable Value', 120, 228], ['CGST Rate', 228, 280], ['CGST Amount', 280, 360], ['SGST Rate', 360, 410], ['SGST Amount', 410, 490], ['Total Tax', 490, R]];
  const sumVals = tax.interState
    ? [SAC, toIndian(tax.taxable), `${GST_RATE}%`, toIndian(tax.igst), toIndian(tax.gst)]
    : [SAC, toIndian(tax.taxable), `${GST_RATE / 2}%`, toIndian(tax.cgst), `${GST_RATE / 2}%`, toIndian(tax.sgst), toIndian(tax.gst)];
  const totVals = tax.interState
    ? ['Total', toIndian(tax.taxable), '', toIndian(tax.igst), toIndian(tax.gst)]
    : ['Total', toIndian(tax.taxable), '', toIndian(tax.cgst), '', toIndian(tax.sgst), toIndian(tax.gst)];
  box(L, y, R - L, 18, tint);
  sumCols.forEach(([n, x0, x1]) => txtC((x0 + x1) / 2, y + 12, n, 7, bold));
  sumCols.forEach(([n, x0, x1], i) => {
    if (i === 0) txtC((x0 + x1) / 2, y + 30, sumVals[i], 7.5);
    else txtR(x1 - 5, y + 30, sumVals[i], 7.5);
    if (i === 0) txtC((x0 + x1) / 2, y + 48, totVals[i], 7.5, bold);
    else if (totVals[i]) txtR(x1 - 5, y + 48, totVals[i], 7.5, bold);
    if (i > 0) vline(x0, y, y + 54);
    void n;
  });
  hline(L, R, y + 36);
  hline(L, R, y + 54);
  y += 54;
  txt(L + 4, y + 13, `Tax Amount (in words) : ${amountWords(tax.gst)}`, 8, bold);
  y += 20;
  hline(L, R, y);

  // Declaration + bank + signatory
  const DIVX = 300;
  vline(DIVX, y, BOT);
  txt(L + 4, y + 16, 'Declaration', 8, bold);
  ['We declare that this invoice shows the actual price of the',
    'services described and that all particulars are true and correct.']
    .forEach((ln, i) => txt(L + 4, y + 28 + i * 10.5, ln, 7.5, font, grey));
  txt(DIVX + 8, y + 16, "Company's Bank Details", 8, bold);
  SELLER.bank.forEach(([k, v], i) => {
    txt(DIVX + 8, y + 29 + i * 11.5, k, 7.5, font, grey);
    txt(DIVX + 85, y + 29 + i * 11.5, `: ${v}`, 7.5, bold);
  });
  txtR(R - 6, BOT - 26, `for ${SELLER.legalName}`, 8, bold);
  txtR(R - 6, BOT - 6, 'Authorised Signatory', 7.5, font, grey);

  txtC(W / 2, BOT + 16, 'This is a Computer Generated Invoice', 7.5, font, grey);
  return encodeBase64(await doc.save());
}
