import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { DeliveryIcon } from '../../components/Icons.jsx';
import api from '../../api.js';
import PasswordInput from '../../components/PasswordInput.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

export default function DeliveryLogin() {
  useDocumentTitle('Delivery Login');
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(location.state?.sessionExpired ? 'Your session expired. Please sign in again.' : '');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { token, admin } = await api.deliveryLogin(username, password);
      if (!['delivery', 'owner'].includes(admin.role)) {
        setBusy(false);
        return setError('This login is for delivery staff only.');
      }
      localStorage.setItem('gw_delivery_token', token);
      localStorage.setItem('gw_delivery_user', JSON.stringify(admin));
      navigate('/delivery');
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
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 text-white shadow-glow"><DeliveryIcon size={20} /></span>
          Goodwill Delivery
        </div>
        <p className="text-sm text-slate-500 mb-1">Sign in to see today's delivery queue.</p>
        <p className="text-xs font-display italic text-accent-600 mb-6">Best services for the best people</p>
        <form onSubmit={submit} className="space-y-4">
          <div><label htmlFor="dl-username" className="label">Username</label><input id="dl-username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="delivery" autoFocus /></div>
          <div><label htmlFor="dl-password" className="label">Password</label><PasswordInput id="dl-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <div className="text-red-500 text-sm">{error}</div>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</button>
        </form>
        <Link to="/" className="block mt-3 text-center text-xs text-slate-400 hover:text-brand-700">← Back to website</Link>
      </motion.div>
    </div>
  );
}
