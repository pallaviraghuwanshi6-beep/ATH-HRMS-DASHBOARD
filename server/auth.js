import crypto from 'node:crypto';
import { db } from './db.js';

export const ROLES = {
  GLOBAL_ADMIN: 'GLOBAL_ADMIN',
  HR_INDIA: 'HR_INDIA',
  HR_PAKISTAN: 'HR_PAKISTAN',
  MANAGER: 'MANAGER',
  EMPLOYEE: 'EMPLOYEE',
};

export const ROLE_META = {
  GLOBAL_ADMIN: {
    label: 'Global HR Admin',
    description: 'Full cross-country access across India (INR), Pakistan (PKR), payroll approvals, settings, and RBAC.',
    permissions: ['*'],
  },
  HR_INDIA: {
    label: 'India HR Manager',
    description: 'Full HR, attendance, leave, and INR payroll operations scoped strictly to India entity.',
    permissions: ['employees:rw', 'attendance:rw', 'leaves:rw', 'payroll:rw', 'payslips:r', 'holidays:rw', 'reports:r', 'country:IN'],
  },
  HR_PAKISTAN: {
    label: 'Pakistan HR Manager',
    description: 'Full HR, attendance, leave, and PKR payroll operations scoped strictly to Pakistan entity.',
    permissions: ['employees:rw', 'attendance:rw', 'leaves:rw', 'payroll:rw', 'payslips:r', 'holidays:rw', 'reports:r', 'country:PK'],
  },
  MANAGER: {
    label: 'Department Manager',
    description: 'View team profiles, monitor attendance, and approve or reject team leave applications.',
    permissions: ['employees:r', 'attendance:r', 'leaves:approve', 'holidays:r', 'reports:team'],
  },
  EMPLOYEE: {
    label: 'Employee (Self-Service)',
    description: 'Access personal ESS portal: clock-in/out, leave requests, personal payslips, profile, and holidays.',
    permissions: ['ess:self', 'holidays:r'],
  },
};

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  db.prepare(`
    INSERT INTO sessions (token, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(token, userId, now.toISOString(), expires.toISOString());
  db.prepare(`UPDATE users SET last_login_at = ? WHERE id = ?`).run(now.toISOString(), userId);
  return { token, expiresAt: expires.toISOString() };
}

export function deleteSession(token) {
  if (!token) return;
  db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    out[k] = v;
  });
  return out;
}

export function extractToken(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.nexora_session || null;
}

export function setSessionCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `nexora_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 3600}`
  );
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'nexora_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}

export function getUserFromRequest(req) {
  const token = extractToken(req);
  if (!token) return null;
  const row = db.prepare(`
    SELECT s.token, s.expires_at, u.id, u.email, u.full_name, u.role, u.country_scope, u.employee_id, u.is_active, u.last_login_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);

  if (!row || !row.is_active) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    deleteSession(token);
    return null;
  }

  let employee = null;
  if (row.employee_id) {
    employee = db.prepare(`
      SELECT e.id, e.employee_code, e.full_name, e.designation, e.country_code, e.currency_code,
             e.department_id, d.name AS department_name, e.avatar_color, e.avatar_initials, e.work_location
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      WHERE e.id = ?
    `).get(row.employee_id);
  }

  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    country_scope: row.country_scope,
    employee_id: row.employee_id,
    is_active: Boolean(row.is_active),
    last_login_at: row.last_login_at,
    employee,
    token: row.token,
  };
}

export function requireAuth(req, res, next) {
  const user = getUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = user;
  next();
}

export function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient role permissions for this action' });
    }
    next();
  };
}

/**
 * Resolves the effective country filter allowed for this user.
 * - HR_INDIA is always locked to 'IN'
 * - HR_PAKISTAN is always locked to 'PK'
 * - EMPLOYEE is locked to their own country
 * - GLOBAL_ADMIN / MANAGER can request 'ALL' or a specific country
 */
export function resolveCountryScope(user, requestedCountry) {
  const reqC = (requestedCountry || 'ALL').toUpperCase();
  if (user.role === ROLES.GLOBAL_ADMIN) {
    return reqC === 'ALL' ? 'ALL' : reqC;
  }
  if (user.country_scope && user.country_scope !== 'ALL') {
    return user.country_scope;
  }
  if (user.employee?.country_code && user.role === ROLES.EMPLOYEE) {
    return user.employee.country_code;
  }
  return reqC === 'ALL' ? 'ALL' : reqC;
}

export function canAccessCountry(user, countryCode) {
  if (!countryCode) return true;
  if (user.role === ROLES.GLOBAL_ADMIN) return true;
  if (user.country_scope === 'ALL') return true;
  return user.country_scope === countryCode;
}
