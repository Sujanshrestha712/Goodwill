// Email notifications to the shop owner. Provider: mock (default) or smtp.
import nodemailer from 'nodemailer';

const PROVIDER = (process.env.EMAIL_PROVIDER || 'mock').toLowerCase();

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

// Mock is the only path that's allowed to silently "succeed" without a real
// send — the intentional no-keys-needed local dev mode. If EMAIL_PROVIDER is
// explicitly set to smtp and the real send fails (bad credentials, a
// throttled/rejected login, network trouble), that failure now propagates to
// the caller instead of being swallowed and falling back to a console-log
// "success" — silently doing that meant a customer or the owner could be
// told an email went out when it never did, with no way to know why
// (mirrors the same fix already made in sms.js).
export async function sendEmail({ to, subject, html, text, attachments }) {
  if (PROVIDER === 'smtp' && process.env.SMTP_USER) {
    const info = await getTransporter().sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text,
      html,
      attachments,
    });
    return { id: info.messageId };
  }
  console.log('\n──────── MOCK EMAIL ────────');
  console.log(`To:      ${to}`);
  console.log(`Subject: ${subject}`);
  console.log(text || html);
  if (attachments?.length) console.log(`Attachments: ${attachments.map((a) => a.filename).join(', ')}`);
  console.log('────────────────────────────\n');
  return { mock: true };
}
