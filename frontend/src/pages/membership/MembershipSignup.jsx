import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CelebrateIcon, MemberIcon, SmsIcon, MailIcon, DevModeIcon, SuccessIcon } from '../../components/Icons.jsx';
import api from '../../api.js';
import PhoneInput from '../../components/PhoneInput.jsx';
import PasswordInput from '../../components/PasswordInput.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

export default function MembershipSignup() {
  useDocumentTitle('Become a Member');
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '+977', location: '', password: '', confirm: '' });
  const [otpChannel, setOtpChannel] = useState('sms'); // 'sms' | 'email'
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null); // { membershipId } on success

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function validate() {
    if (!form.name.trim()) return 'Please enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return 'Please enter a valid email address.';
    if (!/^\+977\d{10}$/.test(form.phone)) return 'Enter a valid Nepal phone: +977 followed by 10 digits.';
    if (!otpVerified) return 'Please verify your phone number with the OTP first.';
    if (!form.location.trim()) return 'Please enter your location.';
    if (form.password.length < 6) return 'Password must be at least 6 characters.';
    if (form.password !== form.confirm) return 'Passwords do not match.';
    return '';
  }

  async function sendOtp() {
    if (otpChannel === 'email' && !/^\S+@\S+\.\S+$/.test(form.email)) {
      return setError('Enter a valid email above to receive the OTP by email.');
    }
    setError(''); setBusy(true);
    try {
      const res = await api.sendOtp(form.phone, form.email, otpChannel);
      setOtpSent(true);
      if (res.devCode) setDevCode(res.devCode);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    setError(''); setBusy(true);
    try {
      await api.verifyOtp(form.phone, otpCode);
      setOtpVerified(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    const err = validate();
    if (err) return setError(err);
    setError(''); setBusy(true);
    try {
      const { token, member } = await api.signupMember({
        name: form.name, email: form.email, phone: form.phone, location: form.location, password: form.password,
      });
      localStorage.setItem('gw_member_token', token);
      localStorage.setItem('gw_member_user', JSON.stringify(member));
      setCreated(member);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <div className="relative min-h-screen grid place-items-center overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 p-4">
        <div className="blob w-96 h-96 bg-accent-500/40 top-[-5rem] left-[-4rem]" />
        <div className="blob w-96 h-96 bg-brand-400/40 bottom-[-6rem] right-[-4rem] [animation-delay:-6s]" />
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="relative card p-8 w-full max-w-md text-center">
          <CelebrateIcon size={60} strokeWidth={1.3} className="mx-auto animate-float text-accent-500" />
          <h1 className="mt-3 text-2xl font-extrabold text-brand-800">Welcome to the family!</h1>
          <p className="mt-2 text-slate-600">You're officially a Goodwill member.</p>
          <div className="mt-5 rounded-2xl bg-gradient-to-br from-brand-50 to-accent-50 border border-brand-100 p-5">
            <div className="text-xs uppercase tracking-wide text-slate-500">Your Membership ID</div>
            <div className="mt-1 font-display text-3xl font-extrabold text-brand-800">{created.membershipId}</div>
            <p className="mt-2 text-xs text-slate-500">Your phone number is all you need — no codes to remember. Log in and earn Goodwill Points on every order using the number you just registered.</p>
          </div>
          <button onClick={() => navigate('/membership/dashboard')} className="btn-primary w-full mt-6">Go to My Dashboard →</button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 py-14 px-4">
      <div className="blob w-96 h-96 bg-accent-500/30 top-[-5rem] right-[-4rem]" />
      <div className="blob w-96 h-96 bg-brand-400/30 bottom-[-6rem] left-[-4rem] [animation-delay:-6s]" />
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative card p-8 w-full max-w-lg mx-auto">
        <div className="flex items-center gap-2 font-display font-extrabold text-xl mb-1">
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 text-white shadow-glow"><MemberIcon size={20} /></span>
          Become a Member
        </div>
        <p className="text-sm text-slate-500 mb-1">Earn Goodwill Points on every order and redeem them for discounts.</p>
        <p className="text-xs font-display italic text-accent-600 mb-6">Best services for the best people</p>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label htmlFor="ms-name" className="label">Full name *</label><input id="ms-name" className="input" value={form.name} onChange={set('name')} placeholder="Ram Bahadur" /></div>
            <div><label htmlFor="ms-email" className="label">Email *</label><input id="ms-email" className="input" value={form.email} onChange={set('email')} placeholder="you@example.com" /></div>
          </div>

          <div>
            <label htmlFor="ms-phone" className="label">Phone (Nepal) *</label>
            <PhoneInput id="ms-phone" value={form.phone} onChange={(e) => { set('phone')(e); setOtpVerified(false); setOtpSent(false); }} disabled={otpVerified} />
          </div>

          {!otpVerified && !otpSent && (
            <div>
              <label className="label">How should we send your verification code?</label>
              <div className="flex gap-2">
                {[
                  { id: 'sms', label: 'SMS', Icon: SmsIcon },
                  { id: 'email', label: 'Email', Icon: MailIcon },
                ].map((c) => (
                  <label key={c.id} className={`flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-semibold cursor-pointer transition ${otpChannel === c.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                    <input type="radio" name="otpChannel" checked={otpChannel === c.id} onChange={() => setOtpChannel(c.id)} className="accent-brand-700" />
                    <c.Icon size={14} /> {c.label}
                  </label>
                ))}
              </div>
              <button type="button" onClick={sendOtp} disabled={busy} className="btn-blue w-full mt-2">{busy ? 'Sending…' : `Send OTP via ${otpChannel === 'email' ? 'Email' : 'SMS'}`}</button>
            </div>
          )}
          {!otpVerified && otpSent && (
            <button type="button" onClick={sendOtp} disabled={busy} className="text-xs text-brand-700 font-medium hover:underline">Resend code</button>
          )}

          {otpSent && !otpVerified && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">Code sent via {otpChannel === 'email' ? 'email to' : 'SMS to'} <b>{otpChannel === 'email' ? form.email : form.phone}</b>.</p>
              {devCode && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 text-xs">
                  <DevModeIcon size={13} /> Dev/mock mode — your code is <b>{devCode}</b>.
                </div>
              )}
              <div className="flex gap-2">
                <input aria-label="Verification code" className="input text-center tracking-[0.4em] font-bold" maxLength={6} placeholder="••••••" value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))} />
                <button type="button" onClick={verifyOtp} disabled={busy || otpCode.length !== 6} className="btn-primary !px-5 shrink-0">Verify</button>
              </div>
            </div>
          )}
          {otpVerified && (
            <div className="rounded-lg bg-green-50 border border-green-200 text-green-700 px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5"><SuccessIcon size={13} /> Phone verified</div>
          )}

          <div><label htmlFor="ms-location" className="label">Location *</label><input id="ms-location" className="input" value={form.location} onChange={set('location')} placeholder="e.g. Baneshwor, Kathmandu" /></div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div><label htmlFor="ms-password" className="label">Password *</label><PasswordInput id="ms-password" value={form.password} onChange={set('password')} placeholder="At least 6 characters" /></div>
            <div><label htmlFor="ms-confirm" className="label">Confirm password *</label><PasswordInput id="ms-confirm" value={form.confirm} onChange={set('confirm')} placeholder="Re-enter password" /></div>
          </div>

          {error && <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{error}</div>}

          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating account…' : 'Create Membership Account'}</button>
        </form>

        <p className="text-xs text-slate-400 mt-4 text-center">
          Already a member? <Link to="/membership/login" className="text-brand-700 font-medium hover:underline">Log in</Link>
        </p>
        <Link to="/" className="block mt-3 text-center text-xs text-slate-400 hover:text-brand-700">← Back to website</Link>
      </motion.div>
    </div>
  );
}
