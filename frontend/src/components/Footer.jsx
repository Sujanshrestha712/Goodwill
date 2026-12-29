import { Link } from 'react-router-dom';
import { PhoneIcon, MailIcon, LocationIcon } from './Icons.jsx';

export default function Footer() {
  return (
    <footer className="relative bg-gradient-to-br from-brand-900 to-brand-950 text-brand-100 mt-20 overflow-hidden">
      {/* gradient hairline on top */}
      <div className="h-1 w-full bg-gradient-to-r from-brand-600 via-accent-500 to-brand-600" />
      <div className="blob w-80 h-80 bg-accent-500/20 top-[-4rem] right-[-3rem]" />

      <div className="section relative py-14 grid gap-10 md:grid-cols-4">
        <div>
          <div className="flex items-center gap-2 font-display font-extrabold text-xl text-white mb-3">
            <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 shadow-glow">G</span>
            Goodwill Drycleaners
          </div>
          <p className="font-display text-accent-300 text-sm mb-3">“Enhancing your style everyday.”</p>
          <p className="text-sm text-brand-200/80 leading-relaxed">
            Nepal's trusted dry cleaning & laundry service. Free pickup and delivery across the valley,
            eco-friendly cleaning, and same-week turnaround.
          </p>
        </div>
        <div>
          <h4 className="font-semibold text-white mb-3">Quick Links</h4>
          <ul className="space-y-2 text-sm">
            <li><Link className="hover:text-accent-400 transition" to="/services">Services & Booking</Link></li>
            <li><Link className="hover:text-accent-400 transition" to="/track">Track Order</Link></li>
            <li><Link className="hover:text-accent-400 transition" to="/membership/signup">Become a Member</Link></li>
            <li><Link className="hover:text-accent-400 transition" to="/about">About Us</Link></li>
            <li><Link className="hover:text-accent-400 transition" to="/contact">Contact</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-semibold text-white mb-3">Contact</h4>
          <ul className="space-y-2 text-sm text-brand-200/90">
            <li className="flex items-center gap-2"><PhoneIcon className="w-4 h-4 shrink-0 text-accent-400" /> +977 9849249494</li>
            <li className="flex items-center gap-2"><PhoneIcon className="w-4 h-4 shrink-0 text-accent-400" /> +977 9849179010</li>
            <li className="flex items-center gap-2"><MailIcon className="w-4 h-4 shrink-0 text-accent-400" /> shrestha712sujan@gmail.com</li>
            <li className="flex items-start gap-2"><LocationIcon className="w-4 h-4 shrink-0 mt-0.5 text-accent-400" /> Pepsicola-32, Football Ground, Kathmandu, Nepal</li>
          </ul>
        </div>
        <div>
          <h4 className="font-semibold text-white mb-3">We Accept</h4>
          <div className="flex flex-wrap gap-2">
            <span className="badge bg-green-500/20 text-green-300">eSewa</span>
            <span className="badge bg-purple-500/20 text-purple-300">Khalti</span>
            <span className="badge bg-blue-500/20 text-blue-300">Bank Transfer</span>
            <span className="badge bg-accent-500/25 text-accent-200">Cash on Delivery</span>
          </div>
          {/* Staff reach their own tools by typing /admin or /delivery.
              Advertising those doors to every customer only tells strangers
              where the locks are, and the pages are no use to them. The
              member link stays: that one IS for customers. */}
          <div className="mt-6 flex flex-col gap-1.5">
            <Link to="/my-bookings" className="text-xs text-brand-300/70 hover:text-white transition">My Bookings →</Link>
            <Link to="/membership/login" className="text-xs text-brand-300/70 hover:text-white transition">Member Login →</Link>
          </div>
        </div>
      </div>
      <div className="relative border-t border-white/10 py-5 text-center text-xs text-brand-200/70">
        © {new Date().getFullYear()} Goodwill Drycleaners
      </div>
    </footer>
  );
}
