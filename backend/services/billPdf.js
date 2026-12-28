// Renders a customer order into a one-page PDF bill (mirrors the web Invoice
// page's layout/content) so it can be emailed as an attachment right after
// checkout. Pure pdfkit — no headless browser, no external font files.
import PDFDocument from 'pdfkit';

const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN');

// Mirrors frontend/src/api.js's shortAddress() — same Nominatim-style input
// (road, suburb, ward, municipality, district, province, postcode, country),
// collapsed to "exact location, district, country" for a clean printed bill.
function shortAddress(text) {
  if (!text) return text;
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 3) return text;
  const rest = parts.slice();
  const country = rest.pop();
  if (rest.length && /^[\d\s-]+$/.test(rest[rest.length - 1])) rest.pop(); // postcode
  if (rest.length && /province$/i.test(rest[rest.length - 1])) rest.pop(); // province
  const district = rest.length ? rest.pop() : null;
  const exact = parts[0];
  return [exact, district && district !== exact ? district : null, country].filter(Boolean).join(', ');
}

const LEFT = 50;
const RIGHT = 545;
const COLS = [
  { x: 50, width: 255, align: 'left' },
  { x: 305, width: 55, align: 'center' },
  { x: 360, width: 90, align: 'right' },
  { x: 450, width: 95, align: 'right' },
];

function drawRow(doc, y, values, { bold = false, color = '#111827', size = 9 } = {}) {
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
  values.forEach((v, i) => {
    if (v == null) return;
    doc.text(String(v), COLS[i].x, y, { width: COLS[i].width, align: COLS[i].align });
  });
}

function labelValue(doc, x, y, label, value, valueColor = '#475569') {
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text(label, x, y, { continued: true });
  doc.font('Helvetica').fillColor(valueColor).text(value);
}

function ensureSpace(doc, needed) {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + needed > bottom) {
    doc.addPage();
    return true;
  }
  return false;
}

export function buildBillPdf(order) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Header band
      doc.rect(0, 0, doc.page.width, 6).fill('#1d4ed8');

      doc.fillColor('#1d4ed8').font('Helvetica-Bold').fontSize(20).text('Goodwill Drycleaners', LEFT, 30);
      doc.fillColor('#475569').font('Helvetica').fontSize(9)
        .text('Pepsicola-32, Football Ground, Kathmandu, Nepal', LEFT, 54)
        .text('Phone: +977 9849249494   |   Email: shrestha712sujan@gmail.com', LEFT, 67)
        .text('PAN No: 124789344', LEFT, 80);

      doc.fillColor('#1b2f6e').font('Helvetica-Bold').fontSize(16).text('INVOICE', 350, 30, { width: 195, align: 'right' });
      doc.fillColor('#64748b').font('Helvetica').fontSize(9)
        .text(order.billNo, 350, 52, { width: 195, align: 'right' })
        .text(new Date(order.createdAt).toLocaleString(), 350, 65, { width: 195, align: 'right' });

      doc.moveTo(LEFT, 105).lineTo(RIGHT, 105).strokeColor('#e2e8f0').lineWidth(1).stroke();

      // Billed to / Order id
      const partyY = 120;
      doc.fillColor('#94a3b8').font('Helvetica-Bold').fontSize(8).text('BILLED TO', LEFT, partyY);
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text(order.customer.name, LEFT, partyY + 13);
      doc.fillColor('#334155').font('Helvetica').fontSize(9).text(order.customer.phone, LEFT, partyY + 27);
      if (order.customer.email) doc.text(order.customer.email, LEFT, partyY + 40);

      doc.fillColor('#94a3b8').font('Helvetica-Bold').fontSize(8).text('ORDER ID', 350, partyY, { width: 195, align: 'right' });
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text(order.id, 350, partyY + 13, { width: 195, align: 'right' });
      doc.fillColor('#334155').font('Helvetica').fontSize(9)
        .text(`Payment: ${order.payment.method.toUpperCase()} (${order.payment.status})`, 350, partyY + 27, { width: 195, align: 'right' });

      // Items table
      let y = partyY + 65;
      doc.rect(LEFT, y, RIGHT - LEFT, 20).fill('#f1f5f9');
      drawRow(doc, y + 6, ['Item', 'Qty', 'Rate', 'Amount'], { bold: true, color: '#475569', size: 8 });
      y += 26;

      for (const i of order.items) {
        const pending = i.priceType === 'range' && i.finalPriceNPR == null;
        const rate = i.priceType === 'range' ? i.finalPriceNPR ?? null : i.priceNPR;
        const nameText = i.name;
        const rowHeight = Math.max(16, doc.font('Helvetica').fontSize(9).heightOfString(nameText, { width: COLS[0].width }));
        if (ensureSpace(doc, rowHeight + 10)) y = doc.y;
        drawRow(doc, y, [
          nameText,
          String(i.qty),
          pending ? 'To be declared' : rs(rate),
          pending ? 'To be declared' : rs(rate * i.qty),
        ]);
        y += rowHeight + 8;
        doc.moveTo(LEFT, y - 4).lineTo(RIGHT, y - 4).strokeColor('#f1f5f9').lineWidth(1).stroke();
      }

      // Totals — no combined "Total" while a price is still undetermined, so
      // nothing here could be mistaken for the final bill.
      y += 6;
      ensureSpace(doc, 90);
      const subtotal = order.totals.confirmedSubtotal ?? order.totals.subtotal;
      drawRow(doc, y, [null, null, order.totals.hasPending ? 'Confirmed subtotal' : 'Subtotal', rs(subtotal)], { size: 9, color: '#475569' });
      y += 16;
      drawRow(doc, y, [null, null, 'Delivery', order.totals.deliveryFee === 0 ? 'FREE' : rs(order.totals.deliveryFee)], { size: 9, color: '#475569' });
      y += 16;
      doc.moveTo(350, y).lineTo(RIGHT, y).strokeColor('#cbd5e1').stroke();
      y += 6;
      if (!order.totals.hasPending) {
        drawRow(doc, y, [null, null, 'Total', rs(order.totals.grandTotal)], { bold: true, size: 11, color: '#d97706' });
        y += 18;
      }

      if (order.totals.amountDueNow > 0) {
        drawRow(doc, y, [null, null, `Paid now (${order.totals.depositPercent}%)`, rs(order.totals.amountDueNow)], { bold: order.totals.hasPending, size: order.totals.hasPending ? 11 : 9, color: order.totals.hasPending ? '#d97706' : '#1d4ed8' });
        y += order.totals.hasPending ? 18 : 14;
        if (!order.totals.hasPending && order.totals.amountDueAtDelivery > 0) {
          drawRow(doc, y, [null, null, 'Due at delivery', rs(order.totals.amountDueAtDelivery)], { size: 9, color: '#475569' });
          y += 14;
        }
      } else if (order.totals.amountDueAtDelivery > 0) {
        // Plain Cash on Delivery — nothing was paid up front, so a
        // "Paid now (0%) Rs 0" row would only confuse the customer.
        drawRow(doc, y, [null, null, 'Due at delivery (cash)', rs(order.totals.amountDueAtDelivery)], { bold: order.totals.hasPending, size: order.totals.hasPending ? 11 : 9, color: order.totals.hasPending ? '#d97706' : '#1d4ed8' });
        y += order.totals.hasPending ? 18 : 14;
      }
      y += 2;

      if (order.membershipId) {
        drawRow(doc, y, [null, null, order.membershipId, `+${order.pointsEarned} Goodwill Points earned`], { size: 8, color: '#1d4ed8' });
        y += 16;
      }

      if (order.totals.hasPending) {
        ensureSpace(doc, 40);
        doc.rect(LEFT, y, RIGHT - LEFT, 32).fill('#fff7ed');
        const pendingNames = order.items.filter((i) => i.priceType === 'range' && i.finalPriceNPR == null).map((i) => i.name).join(', ');
        doc.fillColor('#b45309').font('Helvetica').fontSize(8)
          .text(`Note: ${pendingNames} price to be declared. We'll update you with the actual price once your order is picked up, and your final bill will follow automatically.`, LEFT + 8, y + 9, { width: RIGHT - LEFT - 16 });
        y += 40;
      }

      // Logistics
      ensureSpace(doc, 90);
      y += 10;
      doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor('#e2e8f0').stroke();
      y += 12;
      labelValue(doc, LEFT, y, 'Pickup: ', shortAddress(order.addresses.pickup.text));
      y = doc.y + 4;
      labelValue(doc, LEFT, y, 'Delivery: ', shortAddress(order.addresses.delivery.text));
      y = doc.y + 4;
      labelValue(doc, LEFT, y, 'Preferred pickup: ', `${order.pickup.date} at ${order.pickup.time}`);
      y = doc.y + 4;
      labelValue(doc, LEFT, y, 'Requested delivery date: ', order.deliveryDate || '-');
      if (order.notes) {
        y = doc.y + 4;
        labelValue(doc, LEFT, y, 'Notes: ', order.notes);
      }

      doc.moveDown(2);
      doc.fillColor('#94a3b8').font('Helvetica-Oblique').fontSize(9)
        .text('Thank you for choosing Goodwill Drycleaners', LEFT, doc.y, { width: RIGHT - LEFT, align: 'center' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
