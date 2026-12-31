import express from 'express';
import { db, logAudit } from '../db.js';
import {
  verifyPassword,
  createSession,
  deleteSession,
  extractToken,
  setSessionCookie,
  clearSessionCookie,
  getUserFromRequest,
  requireAuth,
  ROLE_META,
} from '../auth.js';

const router = express.Router();

// Demo accounts summary for enterprise review login page
router.get('/demo-accounts', (_req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.email, u.full_name, u.role, u.country_scope, e.designation, e.employee_code
    FROM users u
    LEFT JOIN employees e ON e.id = u.employee_id
    WHERE u.is_active = 1
    ORDER BY CASE u.role
      WHEN 'GLOBAL_ADMIN' THEN 1
      WHEN 'HR_INDIA' THEN 2
      WHEN 'HR_PAKISTAN' THEN 3
      WHEN 'MANAGER' THEN 4
      ELSE 5
    END, u.id ASC
  `).all();

  const passwordHints = {
    'admin@artstoheartsproject.com': 'Admin@123',
    'hr.india@artstoheartsproject.com': 'India@123',
    'hr.pakistan@artstoheartsproject.com': 'Pakistan@123',
    'manager@artstoheartsproject.com': 'Manager@123',
    'muskan@artstoheartsproject.com': 'Employee@123',
    'ayesha@artstoheartsproject.com': 'Employee@123',
    'admin@nexorahrms.com': 'Admin@123',
  };

  res.json({
    accounts: users.map(u => ({
      ...u,
      role_label: ROLE_META[u.role]?.label || u.role,
      demo_password: passwordHints[u.email] || null,
    })),
  });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const user = db.prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`).get(String(email).trim());
  if (!user || !user.is_active) {
    return res.status(401).json({ error: 'Invalid credentials or deactivated account.' });
  }

  if (!verifyPassword(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const { token } = createSession(user.id);
  setSessionCookie(res, token);

  logAudit({
    user,
    action: 'USER_LOGIN',
    entityType: 'session',
    entityId: user.email,
    countryCode: user.country_scope === 'ALL' ? null : user.country_scope,
  });

  const hydrated = getUserFromRequest({ headers: { authorization: `Bearer ${token}` } });
  const { token: _t, ...safeUser } = hydrated;
  res.json({ user: { ...safeUser, role_meta: ROLE_META[safeUser.role] } });
});

router.post('/logout', (req, res) => {
  const token = extractToken(req);
  if (token) deleteSession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  const { token: _t, ...safeUser } = req.user;
  const org = db.prepare(`SELECT * FROM organizations WHERE id = 1`).get();
  const countries = db.prepare(`SELECT code, name, legal_entity_name, currency_code, currency_symbol, locale, timezone, is_active FROM countries WHERE is_active = 1 ORDER BY code`).all();
  res.json({
    user: { ...safeUser, role_meta: ROLE_META[safeUser.role] },
    organization: org,
    countries,
  });
});

export default router;
