import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

// Session length varies by role: admin re-authenticates every 30 minutes
// (highest-privilege account, guards payment config and customer data),
// members every 5 minutes (short-lived dashboard visits), delivery staff
// keep the original 12h shift-length session.
const SESSION_LENGTH = { owner: '30m', member: '5m' };

export function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: SESSION_LENGTH[user.role] || '12h' }
  );
}

function decode(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

// Guard factory. requireRole() with no args = any valid token; otherwise the
// token's role must be one of the allowed roles.
export function requireRole(...roles) {
  return (req, res, next) => {
    const user = decode(req);
    if (!user) return res.status(401).json({ error: 'Missing or invalid auth token' });
    if (roles.length && !roles.includes(user.role))
      return res.status(403).json({ error: 'Forbidden — insufficient permissions' });
    req.admin = user; // kept for backwards compatibility
    req.user = user;
    next();
  };
}

export const requireAuth = requireRole();                     // any signed-in staff
export const requireAdmin = requireRole('owner');             // admin panel (owner only)
export const requireDelivery = requireRole('owner', 'delivery'); // delivery portal
export const requireMember = requireRole('member');           // membership dashboard
