import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { EcoIcon, OnTimeIcon, HandshakeIcon, HeartIcon } from '../components/Icons.jsx';

const values = [
  { Icon: EcoIcon, title: 'Eco-Friendly', desc: 'We use biodegradable, skin-safe cleaning solutions that are gentle on fabrics and the planet.' },
  { Icon: OnTimeIcon, title: 'On-Time Promise', desc: 'Same-week turnaround with express 24-hour options when you need it fast.' },
  { Icon: HandshakeIcon, title: 'Trusted & Verified', desc: 'OTP-verified orders, transparent NPR pricing and live tracking — no surprises.' },
  { Icon: HeartIcon, title: 'Local & Caring', desc: 'A Nepali business serving Nepali families, with service that treats your clothes like our own.' },
];

export default function About() {
  useDocumentTitle('About Us');
  return (
    <div>
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 text-white py-20">
        <div className="blob w-96 h-96 bg-accent-500/30 top-[-4rem] right-[-3rem]" />
        <div className="section relative grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <span className="badge glass-dark text-accent-200 mb-4">Since 2010 A.D</span>
            <p className="font-display text-accent-300 font-semibold mb-2">"Enhancing your style everyday"</p>
            <h1 className="text-4xl md:text-5xl font-extrabold">About Goodwill Drycleaners</h1>
            <p className="mt-4 text-brand-100/90 text-lg">
              What started as a small neighbourhood laundry in Kathmandu has grown into one of Nepal's most trusted
              dry cleaning services. We combine modern cleaning technology with old-fashioned care and honesty.
            </p>
          </div>
          <img
            src="https://images.unsplash.com/photo-1549037173-e3b717902c57?w=800"
            alt="Our dry cleaning facility"
            className="rounded-3xl shadow-2xl object-cover h-72 w-full"
            onError={(e) => { e.currentTarget.src = 'https://images.unsplash.com/photo-1489274495757-95c7c837b101?w=800'; }}
          />
        </div>
      </section>

      <section className="section py-16">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {values.map((v, i) => (
            <motion.div key={v.title} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.1 }} className="card p-6">
              <div className="mb-3 text-brand-700"><v.Icon size={30} /></div>
              <h3 className="font-bold text-lg text-brand-800">{v.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{v.desc}</p>
            </motion.div>
          ))}
        </div>

        <div className="mt-14 grid md:grid-cols-3 gap-6 text-center">
          {[['5,000+', 'Happy Customers'], ['16+', 'Years of Service'], ['3', 'Cities Served']].map(([a, b]) => (
            <div key={b} className="card p-8">
              <div className="text-4xl font-extrabold text-accent-500">{a}</div>
              <div className="mt-1 text-slate-600">{b}</div>
            </div>
          ))}
        </div>

        <div className="text-center mt-14">
          <h2 className="text-2xl font-bold">Ready to experience the Goodwill difference?</h2>
          <Link to="/services" className="btn-primary mt-5">Book Your First Pickup</Link>
        </div>
      </section>
    </div>
  );
}
