import { useState } from 'react';
import { MapContainer, TileLayer, Marker } from 'react-leaflet';
import L from 'leaflet';
import api from '../api.js';
import PhoneInput from '../components/PhoneInput.jsx';
import { PhoneIcon, MailIcon, LocationIcon, ClockIcon, SuccessIcon } from '../components/Icons.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const icon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41],
});

export default function Contact() {
  useDocumentTitle('Contact Us');
  const [form, setForm] = useState({ name: '', phone: '+977', message: '' });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (!form.name.trim()) return setError('Please enter your name.');
    if (!/^\+977\d{10}$/.test(form.phone)) return setError('Enter a valid Nepal phone: +977 followed by 10 digits.');
    if (!form.message.trim()) return setError('Please enter a message.');
    setError(''); setBusy(true);
    try {
      await api.submitInquiry(form);
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="section pt-8 pb-16">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="text-4xl font-extrabold">Get in <span className="text-gradient">Touch</span></h1>
        <p className="mt-3 text-slate-600">Questions, bulk orders or feedback? We'd love to hear from you.</p>
        <p className="mt-2 font-display text-accent-600 font-semibold">"Enhancing your style everyday"</p>
      </div>

      <div className="mt-12 grid lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          {[
            { Icon: PhoneIcon, label: 'Phone', value: '+977 9849249494, +977 9849179010' },
            { Icon: MailIcon, label: 'Email', value: 'shrestha712sujan@gmail.com' },
            { Icon: LocationIcon, label: 'Address', value: 'Pepsicola-32, Football Ground, Kathmandu, Nepal' },
            { Icon: ClockIcon, label: 'Hours', value: 'Sun–Fri: 9am – 8pm · Sat: 11am – 5pm' },
          ].map((c) => (
            <div key={c.label} className="card card-hover p-5 flex items-center gap-4">
              <span className="w-11 h-11 shrink-0 grid place-items-center rounded-xl bg-gradient-to-br from-brand-50 to-accent-50 text-brand-700">
                <c.Icon className="w-6 h-6" />
              </span>
              <div>
                <div className="text-sm text-slate-500">{c.label}</div>
                <div className="font-semibold text-slate-800">{c.value}</div>
              </div>
            </div>
          ))}
          {/* Shop location: New Goodwill Drycleaners (from Google Maps) — keep in sync with backend/services/geo.js SHOP_LAT/SHOP_LNG */}
          <div className="h-56 overflow-hidden rounded-2xl border border-slate-200">
            <MapContainer center={[27.6916256, 85.3644226]} zoom={16} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
              <Marker position={[27.6916256, 85.3644226]} icon={icon} />
            </MapContainer>
          </div>
        </div>

        <form className="card p-6 space-y-4 h-fit" onSubmit={submit}>
          {sent ? (
            <div className="text-center py-10">
              <SuccessIcon size={48} strokeWidth={1.5} className="mx-auto text-green-500" />
              <h3 className="mt-3 text-xl font-bold text-brand-800">Message sent!</h3>
              <p className="text-slate-600 mt-1">We'll get back to you shortly.</p>
            </div>
          ) : (
            <>
              <h3 className="font-bold text-lg">Send us a message</h3>
              <div><label htmlFor="contact-name" className="label">Full name</label><input id="contact-name" required className="input" value={form.name} onChange={set('name')} placeholder="Your name" /></div>
              <div><label htmlFor="contact-phone" className="label">Phone</label><PhoneInput id="contact-phone" required value={form.phone} onChange={set('phone')} /></div>
              <div><label htmlFor="contact-message" className="label">Message</label><textarea id="contact-message" required rows="4" className="input" value={form.message} onChange={set('message')} placeholder="How can we help?" /></div>
              {error && <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{error}</div>}
              <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Send Message'}</button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
