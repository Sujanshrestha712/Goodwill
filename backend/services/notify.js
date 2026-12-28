// Builds and dispatches the "new order" notifications (email + WhatsApp to owners).
import { sendEmail } from './email.js';
import { sendWhatsApp } from './whatsapp.js';
import { sendSms } from './sms.js';
import { buildBillPdf } from './billPdf.js';

const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN');

// Escape customer-controlled values before embedding them in the HTML email
// (prevents HTML/email injection via name, address, etc.).
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Range-priced items (e.g. Lehenga) have no definite line amount until the
// shop sets one — priceNPR is null for those, so this is the one place both
// the plain-text and HTML notification need to branch instead of multiplying
// against null (which would silently print "Rs. NaN").
function lineAmount(i) {
  if (i.priceType === 'range') return i.finalPriceNPR != null ? rs(i.finalPriceNPR * i.qty) : `Rs. ${i.priceMin}–${i.priceMax} (to be priced)`;
  return rs(i.priceNPR * i.qty);
}

export async function notifyNewOrder(order) {
  const itemLines = order.items
    .map((i) => `  • ${i.name} × ${i.qty} = ${lineAmount(i)}`)
    .join('\n');
  const totalLine = order.totals.hasPending
    ? `Total: ${rs(order.totals.grandTotal)} confirmed + item(s) pending pricing (see above)`
    : `Total: ${rs(order.totals.grandTotal)}`;
  // A zero-deposit (plain Cash on Delivery) order has no "paid now" to
  // report — say what is actually owed at the door instead.
  const depositLine = order.totals.amountDueNow > 0
    ? `Paid now: ${rs(order.totals.amountDueNow)} (${order.totals.depositPercent}%)${order.totals.amountDueAtDelivery > 0 ? ` — Due at delivery: ${rs(order.totals.amountDueAtDelivery)}` : ''}`
    : order.totals.amountDueAtDelivery > 0
      ? `No deposit — collect ${rs(order.totals.amountDueAtDelivery)} in cash at delivery`
      : null;

  const summary =
    `🧺 NEW ORDER — ${order.billNo}\n` +
    `Order ID: ${order.id}\n` +
    `Customer: ${order.customer.name} (${order.customer.phone})\n` +
    `Payment: ${order.payment.method.toUpperCase()}${order.payment.channel ? ` via ${order.payment.channel.toUpperCase()}` : ''} — ${order.payment.status}` +
    `${order.payment.proofUrl ? ' (screenshot uploaded — verify in admin)' : ''}\n` +
    `Items:\n${itemLines}\n` +
    `${totalLine}\n` +
    `${depositLine ? depositLine + '\n' : ''}` +
    `${order.notes ? `Notes: ${order.notes}\n` : ''}` +
    `Pickup: ${order.addresses.pickup.text}\n` +
    `Delivery: ${order.addresses.delivery.text}\n` +
    `Preferred pickup: ${order.pickup.date} ${order.pickup.time}\n` +
    `Requested delivery date: ${order.deliveryDate || '-'}`;

  const html = `
    <div style="font-family:system-ui,Arial,sans-serif;max-width:600px">
      <h2 style="color:#1d4ed8;margin-bottom:4px">Goodwill Drycleaners</h2>
      <p style="color:#f97316;font-weight:600;margin-top:0">New order received</p>
      <table style="border-collapse:collapse;width:100%">
        <tr><td><b>Bill No</b></td><td>${esc(order.billNo)}</td></tr>
        <tr><td><b>Order ID</b></td><td>${esc(order.id)}</td></tr>
        <tr><td><b>Customer</b></td><td>${esc(order.customer.name)}</td></tr>
        <tr><td><b>Phone</b></td><td>${esc(order.customer.phone)}</td></tr>
        <tr><td><b>Email</b></td><td>${esc(order.customer.email) || '-'}</td></tr>
        <tr><td><b>Payment</b></td><td>${esc(order.payment.method)}${order.payment.channel ? ` via ${esc(order.payment.channel)}` : ''} (${esc(order.payment.status)})${
          order.payment.proofUrl ? ' — screenshot uploaded, verify in admin' : ''
        }</td></tr>
      </table>
      <h3 style="margin-bottom:4px">Items</h3>
      <table style="border-collapse:collapse;width:100%">
        <tr style="background:#f1f5f9"><th align="left">Item</th><th>Qty</th><th align="right">Amount</th></tr>
        ${order.items
          .map(
            (i) =>
              `<tr><td>${esc(i.name)}</td><td align="center">${i.qty}</td><td align="right">${esc(lineAmount(i))}</td></tr>`
          )
          .join('')}
        <tr><td colspan="2" align="right"><b>${order.totals.hasPending ? 'Confirmed Total' : 'Grand Total'}</b></td><td align="right"><b>${rs(
          order.totals.grandTotal
        )}</b></td></tr>
        ${order.totals.amountDueNow > 0 ? `
        <tr><td colspan="2" align="right">Paid now (${order.totals.depositPercent}%)</td><td align="right">${rs(order.totals.amountDueNow)}</td></tr>
        ${order.totals.amountDueAtDelivery > 0 ? `<tr><td colspan="2" align="right">Due at delivery</td><td align="right">${rs(order.totals.amountDueAtDelivery)}</td></tr>` : ''}
        ` : order.totals.amountDueAtDelivery > 0 ? `
        <tr><td colspan="2" align="right">Due at delivery (cash)</td><td align="right">${rs(order.totals.amountDueAtDelivery)}</td></tr>
        ` : ''}
      </table>
      ${order.totals.hasPending ? '<p style="color:#b45309;font-size:13px"><b>⚠️ This order has item(s) pending pricing</b> — set the final price in the admin panel once handled.</p>' : ''}
      ${order.notes ? `<p style="font-size:13px"><b>Notes:</b> ${esc(order.notes)}</p>` : ''}
      <h3 style="margin-bottom:4px">Logistics</h3>
      <p><b>Pickup:</b> ${esc(order.addresses.pickup.text)}<br/>
         <b>Delivery:</b> ${esc(order.addresses.delivery.text)}<br/>
         <b>Preferred pickup:</b> ${esc(order.pickup.date)} ${esc(order.pickup.time)}<br/>
         <b>Requested delivery date:</b> ${esc(order.deliveryDate) || '-'}</p>
    </div>`;

  const results = { email: null, whatsapp: null };
  try {
    results.email = await sendEmail({
      to: process.env.ORDER_NOTIFY_EMAIL || 'shrestha712sujan@gmail.com',
      subject: `New Order ${order.billNo} — ${rs(order.totals.grandTotal)}${order.totals.hasPending ? '+ (pending item)' : ''}`,
      text: summary,
      html,
    });
  } catch (err) {
    console.error('[notify] email failed:', err.message);
  }
  try {
    results.whatsapp = await sendWhatsApp(summary);
  } catch (err) {
    console.error('[notify] whatsapp failed:', err.message);
  }
  return results;
}

// Pings the shop owner when delivery staff physically mark an order as
// picked up — a real-world checkpoint the owner wants visibility into
// (distinct from notifyCustomerStatus above, which is customer-facing).
export async function notifyOwnerPickedUp(order) {
  const summary =
    `📦 PICKED UP — ${order.billNo} (${order.id})\n` +
    `Customer: ${order.customer.name} (${order.customer.phone})\n` +
    `Items: ${order.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}\n` +
    `Now at the facility, awaiting cleaning.`;
  try {
    await sendEmail({
      to: process.env.ORDER_NOTIFY_EMAIL || 'shrestha712sujan@gmail.com',
      subject: `Picked up — ${order.billNo}`,
      text: summary,
      html: `
        <div style="font-family:system-ui,Arial,sans-serif;max-width:520px">
          <h2 style="color:#1d4ed8;margin-bottom:4px">Goodwill Drycleaners</h2>
          <p style="color:#f97316;font-weight:600;margin-top:0">📦 Order picked up</p>
          <p><b>${esc(order.billNo)}</b> (${esc(order.id)}) — ${esc(order.customer.name)}, ${esc(order.customer.phone)}</p>
          <p>Now at the facility, awaiting cleaning.</p>
        </div>`,
    });
  } catch (err) {
    console.error('[notify] owner pickup email failed:', err.message);
  }
  try {
    await sendWhatsApp(summary);
  } catch (err) {
    console.error('[notify] owner pickup whatsapp failed:', err.message);
  }
}

// Pings the shop owner the instant a CUSTOMER cancels their own order — the
// one cancellation path the owner has zero other visibility into (an
// admin-initiated cancel is something the owner just did themselves).
export async function notifyOwnerCancelled(order, reason) {
  const summary =
    `❌ ORDER CANCELLED BY CUSTOMER — ${order.billNo} (${order.id})\n` +
    `Customer: ${order.customer.name} (${order.customer.phone})\n` +
    `Items: ${order.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}\n` +
    `${reason ? `Reason: ${reason}\n` : ''}` +
    `This order stays visible in the Cancelled Orders section.`;
  try {
    await sendEmail({
      to: process.env.ORDER_NOTIFY_EMAIL || 'shrestha712sujan@gmail.com',
      subject: `❌ Cancelled by customer — ${order.billNo}`,
      text: summary,
      html: `
        <div style="font-family:system-ui,Arial,sans-serif;max-width:520px">
          <h2 style="color:#1d4ed8;margin-bottom:4px">Goodwill Drycleaners</h2>
          <p style="color:#dc2626;font-weight:600;margin-top:0">❌ Order cancelled by customer</p>
          <p><b>${esc(order.billNo)}</b> (${esc(order.id)}) — ${esc(order.customer.name)}, ${esc(order.customer.phone)}</p>
          ${reason ? `<p><b>Reason:</b> ${esc(reason)}</p>` : ''}
        </div>`,
    });
  } catch (err) {
    console.error('[notify] owner cancel email failed:', err.message);
  }
  try {
    await sendWhatsApp(summary);
  } catch (err) {
    console.error('[notify] owner cancel whatsapp failed:', err.message);
  }
}

// Emails the customer their bill as a PDF attachment — right after the order
// is placed, or again (final: true) once the shop finalizes the last
// range-priced item's real price, so the customer gets a clean, complete bill
// instead of having to piece the final number together themselves. Skipped
// entirely when they didn't give an email (it's optional at checkout).
export async function emailCustomerBill(order, { final = false } = {}) {
  if (!order.customer.email) return null;
  try {
    const pdf = await buildBillPdf(order);
    const subject = final
      ? `Your updated Goodwill Drycleaners bill — ${order.billNo} (final price confirmed)`
      : `Your Goodwill Drycleaners bill — ${order.billNo}`;
    const intro = final
      ? `Hi ${order.customer.name}, the item(s) on your order that were "priced at delivery" now have their final price — your updated bill (${order.billNo}) is attached as a PDF.`
      : `Hi ${order.customer.name}, thanks for your order! Your bill (${order.billNo}) is attached as a PDF.`;
    return await sendEmail({
      to: order.customer.email,
      subject,
      text: `${intro} Track your order anytime: ${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}/track?order=${order.id}`,
      html: `
        <div style="font-family:system-ui,Arial,sans-serif;max-width:520px">
          <h2 style="color:#1b2f6e;margin-bottom:2px">Goodwill Drycleaners</h2>
          <p style="color:#d95f18;font-weight:600;margin-top:0">${final ? 'Your bill has been updated' : 'Thanks for your order!'}</p>
          <p>${esc(intro)}</p>
          <p><a href="${esc(process.env.CLIENT_ORIGIN || 'http://localhost:5173')}/track?order=${esc(order.id)}" style="color:#1b2f6e">Track your order →</a></p>
        </div>`,
      attachments: [
        { filename: `Goodwill-Bill-${order.billNo}${final ? '-Updated' : ''}.pdf`, content: pdf, contentType: 'application/pdf' },
      ],
    });
  } catch (err) {
    console.error('[notify] customer bill email failed:', err.message);
    return null;
  }
}

// Message sent to the CUSTOMER when their order's status changes. SMS goes
// out for every one of these (cheap, and the customer opted in for updates).
// Email is deliberately rare — just 4 emails per order, total, across its
// whole lifecycle: the bill (sent separately, right at checkout — see
// emailCustomerBill above), Picked Up, Out for Delivery, and the final
// Delivered/thank-you note. Every other step (In Progress, Ready) is
// SMS-only, so the inbox only gets the milestones that actually matter —
// the customer can always check /track for full live progress in between.
const STATUS_MSG = {
  'Picked Up': 'has been picked up and is on its way to our facility',
  'In Progress': 'is now being cleaned',
  Ready: 'is cleaned and ready',
  'Out for Delivery': 'is out for delivery and will reach you shortly',
  Delivered: 'has been delivered — thank you for choosing Goodwill!',
};
const EMAIL_STATUSES = ['Picked Up', 'Out for Delivery', 'Delivered'];

export async function notifyCustomerStatus(order) {
  const what = STATUS_MSG[order.status];
  if (!what) return; // nothing to announce for this status
  const trackUrl = `${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}/track?order=${order.id}`;
  const text = `Goodwill Drycleaners: Your order ${order.id} ${what}. Track it: ${trackUrl}`;

  try {
    await sendSms(order.customer.phone, text);
  } catch (err) {
    console.error('[notify] customer SMS failed:', err.message);
  }

  if (order.customer.email && EMAIL_STATUSES.includes(order.status)) {
    const isDelivered = order.status === 'Delivered';
    const servicesUrl = `${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}/services`;
    const subject = isDelivered ? `Thank you for choosing Goodwill Drycleaners! 🧡` : `Order ${order.id} — ${order.status}`;
    const html = isDelivered
      ? `
      <div style="font-family:system-ui,Arial,sans-serif;max-width:520px">
        <h2 style="color:#1b2f6e;margin-bottom:2px">Goodwill Drycleaners</h2>
        <p style="color:#d95f18;font-weight:600;margin-top:0">Thank you, ${esc(order.customer.name)}! 🧡</p>
        <p>Your order <b>${esc(order.id)}</b> has been delivered. We hope you love the result — thank you for trusting us with your clothes.</p>
        <p style="margin:22px 0">
          <a href="${esc(servicesUrl)}" style="display:inline-block;background:#d95f18;color:#ffffff;font-weight:600;padding:11px 22px;border-radius:8px;text-decoration:none">Keep Ordering →</a>
        </p>
        <p><a href="${esc(trackUrl)}" style="color:#1b2f6e;font-size:13px">View your bill →</a></p>
        <p style="color:#64748b;font-size:13px">We'd love to see you again — best services for the best people.</p>
      </div>`
      : `
      <div style="font-family:system-ui,Arial,sans-serif;max-width:520px">
        <h2 style="color:#1b2f6e;margin-bottom:2px">Goodwill Drycleaners</h2>
        <p style="color:#d95f18;font-weight:600;margin-top:0">Order update</p>
        <p>Hi ${esc(order.customer.name)}, your order <b>${esc(order.id)}</b> ${esc(what)}.</p>
        <p>Current status: <b>${esc(order.status)}</b></p>
        <p><a href="${esc(trackUrl)}" style="color:#1b2f6e">Track your order →</a></p>
      </div>`;
    try {
      await sendEmail({ to: order.customer.email, subject, text, html });
    } catch (err) {
      console.error('[notify] customer email failed:', err.message);
    }
  }
}

// Sent to the shop owner when a customer submits the Contact page form.
export async function notifyNewInquiry(inquiry) {
  const summary =
    `📨 NEW CONTACT INQUIRY\n` +
    `From: ${inquiry.name} (${inquiry.phone})\n\n` +
    `${inquiry.message}`;

  const html = `
    <div style="font-family:system-ui,Arial,sans-serif;max-width:560px">
      <h2 style="color:#1b2f6e;margin-bottom:2px">Goodwill Drycleaners</h2>
      <p style="color:#d95f18;font-weight:600;margin-top:0">New contact inquiry</p>
      <table style="border-collapse:collapse;width:100%">
        <tr><td><b>Name</b></td><td>${esc(inquiry.name)}</td></tr>
        <tr><td><b>Phone</b></td><td>${esc(inquiry.phone)}</td></tr>
      </table>
      <h3 style="margin-bottom:4px">Message</h3>
      <p style="white-space:pre-wrap;background:#f8fafc;border-radius:8px;padding:12px">${esc(inquiry.message)}</p>
    </div>`;

  try {
    return await sendEmail({
      to: process.env.ORDER_NOTIFY_EMAIL || 'shrestha712sujan@gmail.com',
      subject: `New inquiry from ${inquiry.name}`,
      text: summary,
      html,
    });
  } catch (err) {
    console.error('[notify] inquiry email failed:', err.message);
  }
}
