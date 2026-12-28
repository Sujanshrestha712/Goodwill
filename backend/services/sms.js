// SMS / OTP delivery. Providers: mock (default), sparrow, twilio.
// Everything degrades gracefully to "mock" (console log) so local dev needs no keys.

const PROVIDER = (process.env.OTP_PROVIDER || 'mock').toLowerCase();

async function sendViaSparrow(to, text) {
  // Sparrow SMS (Nepal). Docs: https://api.sparrowsms.com
  const token = process.env.SPARROW_TOKEN;
  const from = process.env.SPARROW_FROM || 'Demo';
  if (!token) throw new Error('SPARROW_TOKEN not set');
  // Sparrow expects local 10-digit numbers (strip +977 country code).
  const local = to.replace(/^\+?977/, '').replace(/\D/g, '');
  const body = new URLSearchParams({ token, from, to: local, text });
  const res = await fetch('https://api.sparrowsms.com/v2/sms/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.response_code >= 400) {
    throw new Error(`Sparrow error: ${JSON.stringify(data)}`);
  }
  return data;
}

async function sendViaTwilio(to, text) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_SMS_FROM;
  if (!sid || !auth || !from) throw new Error('Twilio SMS credentials not set');
  const body = new URLSearchParams({ To: to, From: from, Body: text });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${auth}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Twilio error: ${JSON.stringify(data)}`);
  return data;
}

// NepalOTP (https://nepalotp.com) — used only for OTP delivery, not general
// SMS. Unlike sendSms() above, their transactional endpoint has no free-text
// field at all: it takes a pre-approved template_id + variables, so it can't
// be wired into the generic sendSms(to, text) path the way Sparrow/Twilio
// are — those callers (order-status notifications, password-reset codes)
// keep using OTP_PROVIDER exactly as before. This is called directly by
// routes/otp.js's own SMS-OTP send, only when NEPALOTP_API_KEY is set.
export async function sendOtpViaNepalOtp(phone, code) {
  const apiKey = process.env.NEPALOTP_API_KEY;
  const templateId = process.env.NEPALOTP_OTP_TEMPLATE_ID;
  if (!apiKey) throw new Error('NEPALOTP_API_KEY not set');
  if (!templateId) throw new Error('NEPALOTP_OTP_TEMPLATE_ID not set');
  const res = await fetch('https://nepalotp.com/api/v1/sms/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
    body: JSON.stringify({ phone, template_id: templateId, variables: { code } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(`NepalOTP error: ${JSON.stringify(data)}`);
  return data;
}

export async function sendSms(to, text) {
  // Mock is the only path that's allowed to silently "succeed" without a real
  // send — it's the intentional no-keys-needed local dev mode. If OTP_PROVIDER
  // is explicitly set to a real provider (sparrow/twilio) and that provider
  // fails (e.g. missing/invalid credentials), that failure now propagates to
  // the caller instead of being swallowed — silently falling back to a console
  // log meant the customer got a fake "OTP sent" success while no code ever
  // reached their phone, with no way to know why checkout/signup was stuck.
  if (PROVIDER === 'sparrow') return sendViaSparrow(to, text);
  if (PROVIDER === 'twilio') return sendViaTwilio(to, text);

  console.log('\n──────── MOCK SMS ────────');
  console.log(`To:   ${to}`);
  console.log(`Text: ${text}`);
  console.log('──────────────────────────\n');
  return { mock: true };
}
