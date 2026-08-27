// WhatsApp notifications to shop owners. Providers: mock (default), twilio, meta.
const PROVIDER = (process.env.WHATSAPP_PROVIDER || 'mock').toLowerCase();

function notifyNumbers() {
  return (process.env.WHATSAPP_NOTIFY_NUMBERS || '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
}

async function sendViaTwilio(to, text) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM; // e.g. whatsapp:+14155238886
  if (!sid || !auth || !from) throw new Error('Twilio WhatsApp credentials not set');
  const body = new URLSearchParams({
    To: `whatsapp:${to}`,
    From: from,
    Body: text,
  });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${auth}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Twilio WA error: ${JSON.stringify(data)}`);
  return data;
}

async function sendViaMeta(to, text) {
  const token = process.env.META_WHATSAPP_TOKEN;
  const phoneId = process.env.META_WHATSAPP_PHONE_ID;
  if (!token || !phoneId) throw new Error('Meta WhatsApp credentials not set');
  const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: to.replace('+', ''),
      type: 'text',
      text: { body: text },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Meta WA error: ${JSON.stringify(data)}`);
  return data;
}

// Mock is the only path that's allowed to silently "succeed" without a real
// send — the intentional no-keys-needed local dev mode. If WHATSAPP_PROVIDER
// is explicitly set to a real provider and that provider fails, the failure
// now propagates to the caller instead of being swallowed and reported as a
// successful send (mirrors the same fix already made in sms.js).
export async function sendWhatsApp(text) {
  const numbers = notifyNumbers();
  const results = [];
  for (const to of numbers) {
    if (PROVIDER === 'twilio') {
      results.push(await sendViaTwilio(to, text));
      continue;
    }
    if (PROVIDER === 'meta') {
      results.push(await sendViaMeta(to, text));
      continue;
    }
    console.log('\n──────── MOCK WHATSAPP ────────');
    console.log(`To:   ${to}`);
    console.log(text);
    console.log('───────────────────────────────\n');
    results.push({ mock: true, to });
  }
  return results;
}
