import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import api from '../../api.js';
import PasswordInput from '../../components/PasswordInput.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

export default function AdminLogin() {
  useDocumentTitle('Admin Login');
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(location.state?.sessionExpired ? 'Your session expired after 30 minutes. Please sign in again.' : '');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { token, admin } = await api.login(username, password);
      localStorage.setItem('gw_admin_token', token);
      localStorage.setItem('gw_admin_user', JSON.stringify(admin));
      navigate('/admin');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen grid place-items-center overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 p-4">
      <div className="blob w-96 h-96 bg-accent-500/40 top-[-5rem] left-[-4rem]" />
      <div className="blob w-96 h-96 bg-brand-400/40 bottom-[-6rem] right-[-4rem] [animation-delay:-6s]" />
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative card p-8 w-full max-w-sm">
        <div className="flex items-center gap-2 font-display font-extrabold text-xl mb-1">
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-white shadow-glow-blue">G</span>
          Goodwill Admin
        </div>
        <p className="text-sm text-slate-500 mb-1">Sign in to manage orders & catalog.</p>
        <p className="text-xs font-display italic text-accent-600 mb-6">Best services for the best people</p>
        <form onSubmit={submit} className="space-y-4">
          <div><label htmlFor="al-username" className="label">Username</label><input id="al-username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="admin" autoFocus /></div>
          <div><label htmlFor="al-password" className="label">Password</label><PasswordInput id="al-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <div className="text-red-500 text-sm">{error}</div>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</button>
        </form>
      </motion.div>
    </div>
  );
}
