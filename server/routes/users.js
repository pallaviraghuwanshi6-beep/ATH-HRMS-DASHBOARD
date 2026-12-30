import express from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRoles, hashPassword, ROLES, ROLE_META } from '../auth.js';

const router = express.Router();

// Notifications endpoint (available to any authenticated user)
router.get('/notifications', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT * FROM notifications
    WHERE (user_id = ? OR user_id IS NULL)
      AND (role_scope IS NULL OR role_scope = ? OR ? = 'GLOBAL_ADMIN')
      AND (country_scope = 'ALL' OR country_scope = ? OR ? = 'ALL')
    ORDER BY created_at DESC
    LIMIT 25
  `).all(req.user.id, req.user.role, req.user.role, req.user.country_scope, req.user.country_scope);

  res.json({
    notifications: rows,
    unread_count: rows.filter(n => !n.is_read).length,
  });
});

router.post('/notifications/mark-read', requireAuth, (req, res) => {
  const { id } = req.body || {};
  if (id) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(Number(id));
  } else {
    db.prepare('UPDATE notifications SET is_read = 1').run();
  }
  res.json({ ok: true });
});

// List users & roles matrix (Global Admin)
router.get('/', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN), (_req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.email, u.full_name, u.role, u.country_scope, u.employee_id, u.is_active, u.last_login_at, u.created_at,
           e.employee_code, e.designation
    FROM users u
    LEFT JOIN employees e ON e.id = u.employee_id
    ORDER BY u.id ASC
  `).all();

  res.json({
    users: users.map(u => ({ ...u, is_active: Boolean(u.is_active), role_label: ROLE_META[u.role]?.label || u.role })),
    role_matrix: Object.entries(ROLE_META).map(([role, meta]) => ({ role, ...meta })),
  });
});

router.post('/', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN), (req, res) => {
  const { email, password, full_name, role, country_scope = 'ALL', employee_id = null } = req.body || {};
  if (!email || !password || !full_name || !role) {
    return res.status(400).json({ error: 'Name, email, password, and role are required.' });
  }
  try {
    const r = db.prepare(`
      INSERT INTO users (email, password_hash, full_name, role, country_scope, employee_id, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(email.trim().toLowerCase(), hashPassword(password), full_name.trim(), role, country_scope, employee_id ? Number(employee_id) : null, new Date().toISOString());

    logAudit({ user: req.user, action: 'USER_CREATED', entityType: 'user', entityId: email, details: { role, country_scope } });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(400).json({ error: 'User email already exists.' });
  }
});

router.patch('/:id', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'User not found.' });
  const { role, country_scope, is_active, new_password } = req.body || {};

  db.prepare(`UPDATE users SET role = ?, country_scope = ?, is_active = ? WHERE id = ?`).run(
    role ?? existing.role,
    country_scope ?? existing.country_scope,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    id
  );
  if (new_password) {
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(new_password), id);
  }
  logAudit({ user: req.user, action: 'USER_UPDATED', entityType: 'user', entityId: existing.email, details: { role, country_scope, is_active } });
  res.json({ ok: true });
});

// Audit logs
router.get('/audit-logs', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const whereC = req.user.country_scope === 'ALL' ? '' : 'WHERE country_code = ? OR country_code IS NULL';
  const params = req.user.country_scope === 'ALL' ? [] : [req.user.country_scope];
  const rows = db.prepare(`SELECT * FROM audit_logs ${whereC} ORDER BY created_at DESC LIMIT 100`).all(...params);
  res.json({ logs: rows.map(r => ({ ...r, details: r.details_json ? JSON.parse(r.details_json) : null })) });
});

export default router;
