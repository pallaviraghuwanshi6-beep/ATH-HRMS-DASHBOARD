import express from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRoles, resolveCountryScope, canAccessCountry, ROLES } from '../auth.js';

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const year = req.query.year ? String(req.query.year) : null;

  const clauses = ['1=1'];
  const params = [];
  if (countryScope !== 'ALL') {
    clauses.push('h.country_code = ?');
    params.push(countryScope);
  }
  if (year && year !== 'ALL') {
    clauses.push('h.holiday_date LIKE ?');
    params.push(`${year}-%`);
  }

  const rows = db.prepare(`
    SELECT h.*, c.name AS country_name
    FROM holidays h
    JOIN countries c ON c.code = h.country_code
    WHERE ${clauses.join(' AND ')}
    ORDER BY h.holiday_date ASC, h.country_code ASC
  `).all(...params);

  res.json({ holidays: rows });
});

router.post('/', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const { country_code, name, holiday_date, holiday_type = 'National', region = 'National', is_optional = 0, description = '' } = req.body || {};
  const cc = String(country_code || '').toUpperCase();
  if (!canAccessCountry(req.user, cc)) return res.status(403).json({ error: 'Not authorized for this country.' });
  if (!cc || !name || !holiday_date) return res.status(400).json({ error: 'Country, name, and date are required.' });

  try {
    const r = db.prepare(`
      INSERT INTO holidays (country_code, name, holiday_date, holiday_type, region, is_optional, description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(cc, name.trim(), holiday_date, holiday_type, region, is_optional ? 1 : 0, description);

    logAudit({ user: req.user, action: 'HOLIDAY_ADDED', entityType: 'holiday', entityId: name, countryCode: cc, details: { holiday_date } });
    res.status(201).json({ holiday: db.prepare('SELECT * FROM holidays WHERE id = ?').get(Number(r.lastInsertRowid)) });
  } catch (err) {
    res.status(400).json({ error: 'Holiday already exists for this date and country.' });
  }
});

router.delete('/:id', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM holidays WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Holiday not found.' });
  if (!canAccessCountry(req.user, existing.country_code)) return res.status(403).json({ error: 'Access denied.' });

  db.prepare('DELETE FROM holidays WHERE id = ?').run(id);
  logAudit({ user: req.user, action: 'HOLIDAY_DELETED', entityType: 'holiday', entityId: existing.name, countryCode: existing.country_code });
  res.json({ ok: true });
});

export default router;
