import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MemberIcon } from '../../components/Icons.jsx';
import api from '../../api.js';
import PasswordInput from '../../components/PasswordInput.jsx';
import PhoneInput from '../../components/PhoneInput.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

export default function MembershipLogin() {
  useDocumentTitle('Member Login');
  const navigate = useNavigate();
  const location = useLocation();
  const [phone, setPhone] = useState('+977');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(location.state?.sessionExpired ? 'Your session expired after 5 minutes. Please sign in again.' : '');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { token, member } = await api.loginMember(phone, password);
      localStorage.setItem('gw_member_token', token);
      localStorage.setItem('gw_member_user', JSON.stringify(member));
      navigate('/membership/dashboard');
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
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 text-white shadow-glow"><MemberIcon size={20} /></span>
          Member Login
        </div>
        <p className="text-sm text-slate-500 mb-1">See your Goodwill Points, redeem rewards & enjoy ordering.</p>
        
        <form onSubmit={submit} className="space-y-4">
          <div><label htmlFor="ml-phone" className="label">Phone Number</label><PhoneInput id="ml-phone" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus /></div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="ml-password" className="label mb-0">Password</label>
              <Link to="/membership/forgot-password" className="text-xs text-brand-700 hover:underline">Forgot password?</Link>
            </div>
            <PasswordInput id="ml-password" className="mt-1.5" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </div>
          {error && <div className="text-red-500 text-sm">{error}</div>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</button>
        </form>
        <p className="text-xs text-slate-400 mt-4 text-center">
          Not a member yet? <Link to="/membership/signup" className="text-brand-700 font-medium hover:underline">Become a member</Link>
        </p>
        <Link to="/" className="block mt-3 text-center text-xs text-slate-400 hover:text-brand-700">← Back to website</Link>
      </motion.div>
    </div>
  );
}
