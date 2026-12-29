import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useInView } from 'framer-motion';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import {
  DryCleanIcon, WashFoldIcon, SteamIronIcon, HouseholdIcon,
  DeliveryIcon, SecureIcon, StarIcon,
} from '../components/Icons.jsx';

const fade = {
  hidden: { opacity: 0, y: 30 },
  show: (i = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.1, duration: 0.5 } }),
};

const services = [
  { Icon: DryCleanIcon, title: 'Dry Cleaning', desc: 'Suits, coats, sarees & delicate fabrics cleaned with care.' },
  { Icon: WashFoldIcon, title: 'Wash & Fold', desc: 'Everyday laundry washed, folded and ready to wear.' },
  { Icon: SteamIronIcon, title: 'Steam Ironing', desc: 'Crisp, professional pressing for a sharp finish.' },
  { Icon: HouseholdIcon, title: 'Household Items', desc: 'Blankets, curtains & bed sheets — deep cleaned.' },
];

const steps = [
  { n: '01', title: 'Book Online', desc: 'Pick your items, set quantity & choose pickup time.' },
  { n: '02', title: 'We Pick Up', desc: 'Free doorstep pickup across the Kathmandu valley.' },
  { n: '03', title: 'We Clean', desc: 'Expert cleaning with eco-friendly solutions.' },
  { n: '04', title: 'We Deliver', desc: 'Fresh clothes delivered back to your door.' },
];

const testimonials = [
  { name: 'Anisha Sharma', role: 'Baneshwor', text: 'Booked a lehenga and two suits for a wedding — pickup was on time and everything came back spotless. Paying with eSewa was so easy!', stars: 5 },
  { name: 'Rajesh Thapa', role: 'Lalitpur', text: 'The OTP verification and live order tracking made me trust them instantly. Best dry cleaner in the valley.', stars: 5 },
  { name: 'Sujata Gurung', role: 'Bhaktapur', text: 'Free pickup and delivery saved me so much time. Prices in NPR are clear and fair. Highly recommend!', stars: 5 },
];

const trust = ['Free Pickup & Delivery', 'Phone OTP Verified', 'Pay via eSewa / Khalti / Bank / COD', 'Same-week Turnaround', 'Eco-friendly Cleaning', 'Live Order Tracking'];

// Smooth count-up when scrolled into view (respects prefers-reduced-motion).
function Stat({ value, suffix, label, decimals = 0, star = false }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return setN(value);
    let raf, start;
    const dur = 1400;
    const tick = (t) => {
      if (!start) start = t;
      const p = Math.min(1, (t - start) / dur);
      setN(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, value]);
  const shown = decimals ? n.toFixed(decimals) : Math.round(n).toLocaleString('en-IN');
  return (
    <div ref={ref}>
      <div className="font-display text-2xl md:text-3xl font-extrabold text-accent-400 flex items-center gap-0.5">
        {shown}{suffix}
        {star && <StarIcon size={18} className="fill-current" />}
      </div>
      <div className="text-sm text-brand-200/80">{label}</div>
    </div>
  );
}

export default function Home() {
  useDocumentTitle('Premium Dry Cleaning in Nepal');
  return (
    <div>
      {/* HERO */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 text-white">
        {/* Animated blobs */}
        <div className="blob w-96 h-96 bg-accent-500/40 top-[-4rem] left-[-4rem]" />
        <div className="blob w-96 h-96 bg-brand-400/40 bottom-[-6rem] right-[-3rem] [animation-delay:-6s]" />
        <div className="absolute inset-0 opacity-[0.15]"
          style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, #d95f18 0, transparent 35%), radial-gradient(circle at 80% 70%, #5273c7 0, transparent 40%)' }} />

        <div className="section relative py-20 lg:py-28 grid lg:grid-cols-2 gap-12 items-center">
          <motion.div initial="hidden" animate="show" variants={fade}>
            <span className="badge glass-dark text-accent-200 mb-5">Nepal's #1 Dry Cleaning Service</span>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-extrabold leading-[1.08]">
              Fresh, Clean Clothes{' '}
              <span className="text-gradient-anim">Delivered to Your Door</span>
            </h1>

            {/* MOTTO */}
            <p className="mt-4 font-display text-lg md:text-xl italic text-accent-300 font-semibold">
              “Enhancing your style everyday”
            </p>

            <p className="mt-4 text-lg text-brand-100/85 max-w-lg">
              Premium dry cleaning across the Kathmandu valley. Quick pickup & delivery,
              transparent pricing, and the finest services to your doorsteps, making your life comfortable than ever.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/services" className="btn-primary text-lg animate-glow">Book a Pickup →</Link>
              <Link to="/track" className="btn glass-dark text-white hover:bg-white/20">Track My Order</Link>
            </div>
            <div className="mt-10 flex gap-8">
              <Stat value={5000} suffix="+" label="Orders Delivered" />
              <Stat value={4.9} decimals={1} star label="Customer Rating" />
              <Stat value={24} suffix="h" label="Express Option" />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }}
            className="relative hidden lg:block"
          >
            <div className="animate-float">
              <img
                src="https://images.unsplash.com/photo-1545173168-9f1947eebb7f?w=800&q=80"
                alt="Freshly dry cleaned clothes on hangers"
                className="rounded-3xl shadow-2xl object-cover w-full h-[460px] ring-1 ring-white/10"
              />
            </div>
            <motion.div
              initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
              className="absolute -bottom-5 -left-5 glass rounded-2xl p-4 flex items-center gap-3 shadow-xl text-slate-800"
            >
              <DeliveryIcon size={28} className="text-brand-700" />
              <div>
                <div className="font-bold">Free Pickup</div>
                <div className="text-xs text-slate-500">On orders over Rs. 1,000</div>
              </div>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }}
              className="absolute -top-4 -right-3 glass rounded-2xl px-4 py-3 shadow-xl text-slate-800 animate-float-slow"
            >
              <div className="text-xs text-slate-500">Verified & Secure</div>
              <div className="font-bold text-brand-700 flex items-center gap-1.5"><SecureIcon size={16} /> OTP Checkout</div>
            </motion.div>
          </motion.div>
        </div>

        {/* Scrolling trust marquee */}
        <div className="relative border-t border-white/10 py-3.5 overflow-hidden">
          <div className="marquee-track items-center gap-6 pr-6">
            {[...trust, ...trust].map((t, i) => (
              <Fragment key={i}>
                <span className="text-xs font-semibold uppercase tracking-[0.15em] text-brand-100/75 whitespace-nowrap">{t}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-accent-500 shrink-0" />
              </Fragment>
            ))}
          </div>
        </div>

        <svg className="block w-full text-slate-50" viewBox="0 0 1440 60" fill="currentColor"><path d="M0 40 C360 80 1080 0 1440 40 L1440 60 L0 60 Z" /></svg>
      </section>

      {/* SERVICES */}
      <section className="section py-16">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-extrabold">What We <span className="text-gradient">Clean</span></h2>
          <p className="mt-3 text-slate-600">
            From everyday shirts to wedding lehengas and heavy blankets, we handle every fabric with expert care.
          </p>
        </div>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((s, i) => (
            <motion.div
              key={s.title} custom={i} initial="hidden" whileInView="show" viewport={{ once: true }} variants={fade}
              className="card card-hover p-6 group"
            >
              <div className="w-14 h-14 grid place-items-center rounded-2xl bg-gradient-to-br from-brand-50 to-accent-50 mb-4 text-brand-700 group-hover:scale-110 transition-transform"><s.Icon size={26} /></div>
              <h3 className="font-bold text-lg text-brand-800">{s.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{s.desc}</p>
            </motion.div>
          ))}
        </div>
        <div className="text-center mt-10">
          <Link to="/services" className="btn-blue">See All Services & Prices</Link>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-white py-16 border-y border-slate-100">
        <div className="section">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl md:text-4xl font-extrabold">How It <span className="text-gradient">Works</span></h2>
            <p className="mt-3 text-slate-600">Four simple steps between you and fresh, clean clothes.</p>
          </div>
          <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <motion.div key={s.n} custom={i} initial="hidden" whileInView="show" viewport={{ once: true }} variants={fade} className="relative">
                <div className="font-display text-5xl font-extrabold bg-gradient-to-br from-brand-200 to-accent-200 bg-clip-text text-transparent">{s.n}</div>
                <h3 className="mt-2 font-bold text-lg">{s.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{s.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="section py-16">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-extrabold">Loved by <span className="text-gradient">Customers</span></h2>
          <p className="mt-3 text-slate-600">Thousands of happy customers across the Kathmandu valley.</p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {testimonials.map((t, i) => (
            <motion.div key={t.name} custom={i} initial="hidden" whileInView="show" viewport={{ once: true }} variants={fade} className="card card-hover p-6">
              <div className="text-accent-500 flex gap-0.5">
                {Array.from({ length: t.stars }, (_, n) => <StarIcon key={n} size={16} className="fill-current" />)}
              </div>
              <p className="mt-3 text-slate-700 italic">“{t.text}”</p>
              <div className="mt-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-brand-600 to-brand-900 text-white grid place-items-center font-bold">
                  {t.name[0]}
                </div>
                <div>
                  <div className="font-semibold text-slate-800">{t.name}</div>
                  <div className="text-xs text-slate-500">{t.role}</div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="section pb-16">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 text-white p-10 md:p-16 text-center shadow-soft">
          <div className="blob w-72 h-72 bg-accent-500/50 top-[-3rem] right-[2rem]" />
          <div className="blob w-72 h-72 bg-brand-400/40 bottom-[-4rem] left-[1rem] [animation-delay:-5s]" />
          <div className="relative">
            <p className="font-display text-accent-300 font-semibold mb-3">Enhancing your style everyday</p>
            <h2 className="text-3xl md:text-4xl font-extrabold">Ready for spotless clothes?</h2>
            <p className="mt-3 text-brand-100/85 max-w-xl mx-auto">
              Book your first pickup today and enjoy free doorstep delivery. It only takes 2 minutes.
            </p>
            <Link to="/services" className="inline-flex mt-7 btn-primary text-lg animate-glow">Start Your Order →</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
