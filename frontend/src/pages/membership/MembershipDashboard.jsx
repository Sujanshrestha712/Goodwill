import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { TrophyIcon, EditIcon, PhoneIcon, MailIcon, LocationIcon, CelebrateIcon } from '../../components/Icons.jsx';
import api, { npr } from '../../api.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { fileToCompressedDataUrl } from '../../utils/image.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

// Must match backend/routes/membership.js's MIN_REDEEM, DAILY_REDEEM_CAP and
// NPR_PER_10_POINTS — these three only drive the on-page discount preview,
// the server re-derives and enforces the real numbers independently.
const MIN_REDEEM = 50;
const DAILY_CAP = 700;
const NPR_PER_10_POINTS = 20;

// Smaller target than Checkout's default — this is just a profile photo.
const toProfilePhotoDataUrl = (file) => fileToCompressedDataUrl(file, 480, 0.75);

export default function MembershipDashboard() {
  useDocumentTitle('My Membership');
  const navigate = useNavigate();
  const [member, setMember] = useState(null);
  const [orders, setOrders] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [remainingToday, setRemainingToday] = useState(DAILY_CAP);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  const [redeemPoints, setRedeemPoints] = useState(MIN_REDEEM);
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemError, setRedeemError] = useState('');
  const [justRedeemed, setJustRedeemed] = useState(null); // brief success message before redirect
  const redeemNavTimer = useRef(null);

  async function load() {
    try {
      const data = await api.meMember();
      setMember(data.member);
      setOrders(data.orders);
      setRedemptions(data.redemptions);
      setRemainingToday(data.remainingToday);
    } catch (e) {
      setError(e.message);
      if (/401|token/i.test(e.message)) navigate('/membership/login');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  // Cancel the pending post-redeem redirect on unmount, so navigating away
  // (or logging out) inside the 1.4s window doesn't get overridden.
  useEffect(() => () => clearTimeout(redeemNavTimer.current), []);

  function logout() {
    clearTimeout(redeemNavTimer.current);
    localStorage.removeItem('gw_member_token');
    localStorage.removeItem('gw_member_user');
    navigate('/membership/login');
  }

  async function onPhotoSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please select an image file.');
    setUploading(true); setError('');
    try {
      const dataUrl = await toProfilePhotoDataUrl(file);
      const { url } = await api.uploadProfileImage(dataUrl);
      setMember((m) => ({ ...m, profileImage: url }));
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }

  // Redeem -> the code + discount is stashed for checkout, then the member is
  // taken straight to the shop; the discount applies automatically there.
  async function submitRedeem() {
    setRedeemError(''); setRedeemBusy(true); setJustRedeemed(null);
    try {
      const res = await api.redeemPoints(Number(redeemPoints));
      setMember((m) => ({ ...m, points: res.remainingPoints }));
      setRemainingToday(res.remainingToday);
      setRedemptions((r) => [{ code: res.code, points: res.points, discountNPR: res.discountNPR, used: false, createdAt: new Date().toISOString() }, ...r]);
      setJustRedeemed(res);
      localStorage.setItem('gw_pending_discount', JSON.stringify({
        code: res.code, membershipId: member.membershipId, phone: member.phone, discountNPR: res.discountNPR,
      }));
      redeemNavTimer.current = setTimeout(() => navigate('/services', { state: { discountApplied: res.discountNPR } }), 1400);
    } catch (e) {
      setRedeemError(e.message);
    } finally {
      setRedeemBusy(false);
    }
  }

  if (loading) return <div className="min-h-screen grid place-items-center text-slate-400">Loading your dashboard…</div>;
  if (!member) return <div className="min-h-screen grid place-items-center text-red-500">{error || 'Could not load membership.'}</div>;

  const previewDiscount = Math.round((Number(redeemPoints) / 10) * NPR_PER_10_POINTS) || 0;
  const maxRedeemable = Math.min(remainingToday, Math.floor(member.points));

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-brand-800 to-brand-950 text-white">
        <div className="section flex items-center justify-between h-16">
          <div className="flex items-center gap-2 font-display font-extrabold text-lg min-w-0">
            <span className="grid place-items-center w-9 h-9 rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 shadow-glow shrink-0"><TrophyIcon size={18} /></span>
            <span className="truncate">Goodwill Membership</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link to="/" className="glass-dark rounded-lg px-3 py-1.5 text-sm hover:bg-white/20">← Website</Link>
            <button onClick={logout} className="glass-dark rounded-lg px-3 py-1.5 text-sm hover:bg-white/20">Logout</button>
          </div>
        </div>
      </header>

      <div className="section py-6 grid lg:grid-cols-3 gap-6">
        {/* Profile card */}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-6 h-fit">
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              {member.profileImage ? (
                <img src={member.profileImage} alt={member.name} className="w-24 h-24 rounded-full object-cover ring-4 ring-brand-100" />
              ) : (
                <div className="w-24 h-24 rounded-full bg-gradient-to-br from-brand-600 to-brand-900 text-white grid place-items-center text-3xl font-display font-extrabold ring-4 ring-brand-100">
                  {member.name[0]?.toUpperCase()}
                </div>
              )}
              <label aria-label="Change profile photo" className={`absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-accent-500 text-white grid place-items-center cursor-pointer shadow ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                {uploading ? '…' : <EditIcon size={14} />}
                <input type="file" accept="image/*" className="hidden" onChange={onPhotoSelect} disabled={uploading} />
              </label>
            </div>
            <h2 className="mt-3 font-bold text-lg">{member.name}</h2>
            <span className="mt-1 badge bg-gradient-to-r from-brand-600 to-brand-800 text-white font-mono">{member.membershipId}</span>
          </div>

          <div className="mt-5 space-y-2 text-sm text-slate-600">
            <div className="flex items-center gap-2"><PhoneIcon size={14} className="text-slate-400" /> {member.phone}</div>
            <div className="flex items-center gap-2"><MailIcon size={14} className="text-slate-400" /> {member.email}</div>
            <div className="flex items-center gap-2"><LocationIcon size={14} className="text-slate-400" /> {member.location}</div>
            <div className="text-xs text-slate-400">Member since {new Date(member.createdAt).toLocaleDateString()}</div>
          </div>

          {error && <div className="mt-4 text-xs text-red-500">{error}</div>}
        </motion.div>

        {/* Points + redeem */}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl p-6 text-white bg-gradient-to-br from-accent-400 via-accent-500 to-accent-600 shadow-glow">
            <div className="text-sm text-white/80">Your Goodwill Points Balance</div>
            <div className="mt-1 font-display text-4xl font-extrabold">{member.points}</div>
            <div className="mt-1 text-xs text-white/70">Earn Goodwill Points on every order — enter your registered phone number at checkout.</div>
          </div>

          <div className="card p-6">
            <h3 className="font-bold text-lg mb-1">Redeem Goodwill Points</h3>
            <p className="text-sm text-slate-500 mb-1">Redeem {MIN_REDEEM}–{DAILY_CAP} Goodwill Points per day ·</p>
            <p className="text-xs text-slate-400 mb-4">You can redeem up to <b>{remainingToday}</b> more Goodwill Points today.</p>

            <AnimatePresence mode="wait">
              {justRedeemed ? (
                <motion.div key="success" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="rounded-xl bg-green-50 border border-green-200 p-4 text-center">
                  <CelebrateIcon size={26} className="mx-auto text-green-600" />
                  <div className="mt-1 text-sm text-green-700">
                    <b>{npr(justRedeemed.discountNPR)}</b> discount ready! Taking you to shop…
                  </div>
                </motion.div>
              ) : (
                <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-wrap items-end gap-4">
                  <div>
                    <label htmlFor="redeem-points" className="label">Goodwill Points to redeem</label>
                    <input
                      id="redeem-points"
                      type="number" min={MIN_REDEEM} max={Math.max(MIN_REDEEM, maxRedeemable)} step={10}
                      className="input w-40" value={redeemPoints}
                      onChange={(e) => setRedeemPoints(e.target.value)}
                    />
                  </div>
                  <div className="text-sm text-slate-600 pb-3">= <b className="text-accent-600">{npr(previewDiscount)}</b> discount</div>
                  <button onClick={submitRedeem} disabled={redeemBusy || maxRedeemable < MIN_REDEEM} className="btn-primary mb-0.5">
                    {redeemBusy ? 'Redeeming…' : 'Redeem & Shop →'}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {maxRedeemable < MIN_REDEEM && !justRedeemed && (
              <p className="mt-2 text-xs text-slate-400">
                {member.points < MIN_REDEEM ? `You need at least ${MIN_REDEEM} Goodwill Points to redeem.` : `You've reached today's redeem limit.`}
              </p>
            )}
            {redeemError && <p className="mt-2 text-sm text-red-600">{redeemError}</p>}

            {redemptions.length > 0 && (
              <div className="mt-5 pt-4 border-t">
                <div className="text-sm font-semibold text-slate-600 mb-2">Redemption history</div>
                <div className="space-y-2">
                  {redemptions.map((r) => (
                    <div key={r.code} className="flex justify-between items-center text-sm bg-slate-50 rounded-lg px-3 py-2">
                      <span className="font-mono">{r.code}</span>
                      <span className="text-slate-500">{r.points} pts</span>
                      <span className="font-semibold text-accent-600">{npr(r.discountNPR)}</span>
                      <span className={`badge ${r.used ? 'bg-slate-200 text-slate-500' : 'bg-green-100 text-green-700'}`}>{r.used ? 'Used' : 'Available'}</span>
                      <span className="text-xs text-slate-400">{new Date(r.createdAt).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Order history — every order placed with your registered phone
              number. Amounts stay out of this list on purpose (points only);
              clicking through to the bill is a deliberate next step. */}
          <div className="card p-6">
            <h3 className="font-bold text-lg mb-1">Your Orders</h3>
            <p className="text-sm text-slate-500 mb-4">Tap any order to view its bill and manage it.</p>
            {orders.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">No orders yet — your bookings will show up here.</p>
            ) : (
              <div className="space-y-2">
                {orders.map((o) => (
                  <Link key={o.id} to={`/invoice/${o.id}`} className="flex items-center justify-between text-sm rounded-xl border border-slate-100 px-4 py-3 hover:border-brand-200 hover:bg-brand-50/40 transition">
                    <div>
                      <div className="font-mono font-semibold text-brand-800">{o.id}</div>
                      <div className="text-xs text-slate-400">{new Date(o.createdAt).toLocaleDateString()}</div>
                    </div>
                    <StatusBadge status={o.status} />
                    <div className="text-right text-accent-600 font-semibold">+{o.pointsEarned ?? 0} pts</div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
