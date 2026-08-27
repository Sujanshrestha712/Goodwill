import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

// Reads a JWT's expiry without verifying it — this is only for client-side
// UX (proactively logging out exactly when the session ends); the server
// remains the real source of truth and re-checks the signature on every
// request regardless.
function expiryOf(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.exp ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export default function ProtectedRoute({ children, tokenKey = 'gw_admin_token', userKey, redirect = '/admin/login' }) {
  const token = localStorage.getItem(tokenKey);
  const navigate = useNavigate();

  // Auto-logout the instant the token's own expiry hits, rather than waiting
  // for the customer to click something and get a confusing 401.
  useEffect(() => {
    if (!token) return;
    const expiresAt = expiryOf(token);
    if (expiresAt == null) return;

    function expire() {
      localStorage.removeItem(tokenKey);
      if (userKey) localStorage.removeItem(userKey);
      navigate(redirect, { replace: true, state: { sessionExpired: true } });
    }

    const msLeft = expiresAt - Date.now();
    if (msLeft <= 0) { expire(); return; }
    const timer = setTimeout(expire, msLeft);
    return () => clearTimeout(timer);
  }, [token]); // eslint-disable-line

  if (!token) return <Navigate to={redirect} replace />;
  return children;
}
