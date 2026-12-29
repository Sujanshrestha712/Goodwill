import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { KeyIcon, SuccessIcon, MailIcon, SmsIcon, DevModeIcon } from '../../components/Icons.jsx';
import api from '../../api.js';
import PasswordInput from '../../components/PasswordInput.jsx';
import PhoneInput from '../../components/PhoneInput.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

const STEPS = ['Find account', 'Verify', 'New password'];

export default function ForgotPassword() {
  useDocumentTitle('Reset Password');
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState('+977');
  // Resolved from the phone number by the server once the account is found —
  // the verify/reset steps below still key on it internally, same as before.
  const [membershipId, setMembershipId] = useState('');
  const [channel, setChannel] = useState('email'); // 'email' | 'phone'
  const [sentTo, setSentTo] = useState('');
  const [devCode, setDevCode] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function sendCode(e) {
    e.preventDefault();
    if (!/^\+977\d{10}$/.test(phone)) return setError('Enter a valid Nepal phone: +977 followed by 10 digits.');
    setError(''); setBusy(true);
    try {
      const res = await api.forgotPassword(phone, channel);
      setSentTo(res.sentTo);
      setMembershipId(res.membershipId);
      if (res.devCode) setDevCode(res.devCode);
      setStep(1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(e) {
    e.preventDefault();
    if (code.length !== 6) return setError('Enter the 6-digit code.');
    setError(''); setBusy(true);
    try {
      await api.verifyForgotPassword(membershipId.trim().toUpperCase(), code);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitNewPassword(e) {
    e.preventDefault();
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setError(''); setBusy(true);
    try {
      const { token, member } = await api.resetPassword(membershipId.trim().toUpperCase(), password);
      localStorage.setItem('gw_member_token', token);
      localStorage.setItem('gw_member_user', JSON.stringify(member));
      setDone(true);
      setTimeout(() => navigate('/membership/dashboard'), 1200);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen grid place-items-center overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 p-4">
      <div className="blob w-96 h-96 bg-accent-500/40 top-[-5rem] right-[-4rem]" />
      <div className="blob w-96 h-96 bg-brand-400/40 bottom-[-6rem] left-[-4rem] [animation-delay:-6s]" />
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative card p-8 w-full max-w-sm">
        <div className="flex items-center gap-2 font-display font-extrabold text-xl mb-1">
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 text-white shadow-glow"><KeyIcon size={20} /></span>
          Reset Password
        </div>
        <p className="text-sm text-slate-500 mb-6">{STEPS[step]}</p>

        {done ? (
          <div className="text-center py-6">
            <SuccessIcon size={48} strokeWidth={1.5} className="mx-auto text-green-500" />
            <h3 className="mt-3 text-lg font-bold text-brand-800">Password updated!</h3>
            <p className="text-slate-500 mt-1 text-sm">Taking you to your dashboard…</p>
          </div>
        ) : step === 0 ? (
          <form onSubmit={sendCode} className="space-y-4">
            <div>
              <label htmlFor="fp-phone" className="label">Phone Number</label>
              <PhoneInput id="fp-phone" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
            </div>
            <div>
              <label className="label">Send the reset code via</label>
              <div className="flex gap-2">
                {[
                  { id: 'email', label: 'Email', Icon: MailIcon },
                  { id: 'phone', label: 'SMS', Icon: SmsIcon },
                ].map((c) => (
                  <label key={c.id} className={`flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-semibold cursor-pointer transition ${channel === c.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                    <input type="radio" name="channel" checked={channel === c.id} onChange={() => setChannel(c.id)} className="accent-brand-700" />
                    <c.Icon size={14} /> {c.label}
                  </label>
                ))}
              </div>
            </div>
            {error && <div className="text-red-500 text-sm">{error}</div>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Send Reset Code'}</button>
          </form>
        ) : step === 1 ? (
          <form onSubmit={verifyCode} className="space-y-4">
            <p className="text-sm text-slate-600">We sent a 6-digit code to <b>{sentTo}</b>.</p>
            {devCode && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 text-xs">
                <DevModeIcon size={13} /> Dev/mock mode — your code is <b>{devCode}</b>.
              </div>
            )}
            <input
              aria-label="Verification code"
              className="input text-center text-2xl tracking-[0.5em] font-bold" maxLength={6}
              placeholder="••••••" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              autoFocus
            />
            {error && <div className="text-red-500 text-sm">{error}</div>}
            <div className="flex gap-2">
              <button type="button" onClick={() => { setStep(0); setError(''); }} className="btn-ghost flex-1">← Back</button>
              <button className="btn-primary flex-1" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify'}</button>
            </div>
          </form>
        ) : (
          <form onSubmit={submitNewPassword} className="space-y-4">
            <div><label htmlFor="fp-new-password" className="label">New password</label><PasswordInput id="fp-new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" autoFocus /></div>
            <div><label htmlFor="fp-confirm-password" className="label">Confirm new password</label><PasswordInput id="fp-confirm-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter password" /></div>
            {error && <div className="text-red-500 text-sm">{error}</div>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? 'Updating…' : 'Set New Password'}</button>
          </form>
        )}

        {!done && (
          <>
            <p className="text-xs text-slate-400 mt-4 text-center">
              Remembered it? <Link to="/membership/login" className="text-brand-700 font-medium hover:underline">Log in</Link>
            </p>
            <Link to="/" className="block mt-3 text-center text-xs text-slate-400 hover:text-brand-700">← Back to website</Link>
          </>
        )}
      </motion.div>
    </div>
  );
}
