import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

export default function NotFound() {
  useDocumentTitle('Page Not Found');
  return (
    <div className="section py-24 text-center">
      <div className="text-6xl font-display font-extrabold text-gradient">404</div>
      <h1 className="mt-4 text-2xl font-extrabold">Page not found</h1>
      <p className="mt-2 text-slate-500">The page you're looking for doesn't exist or may have moved.</p>
      <div className="mt-6 flex gap-3 justify-center flex-wrap">
        <Link to="/" className="btn-primary">Back to Home</Link>
        <Link to="/track" className="btn-outline">Track an Order</Link>
      </div>
    </div>
  );
}
