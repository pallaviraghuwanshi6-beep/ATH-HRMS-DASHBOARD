import express from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRoles, resolveCountryScope, canAccessCountry, ROLES } from '../auth.js';
import { OFFICIAL_BRANDING } from '../branding.js';

const router = express.Router();

function buildPayslipPayload(itemId) {
  const row = db.prepare(`
    SELECT pi.*,
           pr.run_code, pr.period_year, pr.period_month, pr.status AS run_status, pr.disbursed_at, pr.approved_by, pr.approved_at,
           e.employee_code, e.full_name, e.email, e.designation, e.date_of_joining,
           e.employment_type, e.work_location, e.bank_name, e.bank_account_no, e.bank_routing_code, e.tax_id,
           d.name AS department_name,
           c.name AS country_name, c.legal_entity_name, c.entity_address, c.registration_no,
           c.tax_id_label, c.bank_routing_label, c.currency_symbol, c.locale, c.fiscal_year_start_month,
           c.logo_data_url, c.signatory_name, c.signatory_title, c.signatory_image_url, c.payslip_zero_display
    FROM payroll_items pi
    JOIN payroll_runs pr ON pr.id = pi.run_id
    JOIN employees e ON e.id = pi.employee_id
    JOIN departments d ON d.id = e.department_id
    JOIN countries c ON c.code = pi.country_code
    WHERE pi.id = ?
  `).get(itemId);

  if (!row) return null;

  const ytd = db.prepare(`
    SELECT COALESCE(SUM(pi.gross_earnings), 0) AS ytd_gross,
           COALESCE(SUM(pi.total_deductions), 0) AS ytd_deductions,
           COALESCE(SUM(pi.net_pay), 0) AS ytd_net,
           COUNT(*) AS months_paid
    FROM payroll_items pi
    JOIN payroll_runs pr ON pr.id = pi.run_id
    WHERE pi.employee_id = ?
      AND pr.period_year = ?
      AND (pr.period_year * 100 + pr.period_month) <= ?
  `).get(row.employee_id, row.period_year, row.period_year * 100 + row.period_month);

  const maskedAcct = row.bank_account_no
    ? `${'•'.repeat(Math.max(4, row.bank_account_no.length - 4))}${row.bank_account_no.slice(-4)}`
    : 'N/A';

  return {
    ...row,
    legal_entity_name: OFFICIAL_BRANDING.company_name,
    entity_address: row.entity_address || OFFICIAL_BRANDING.registered_address,
    logo_data_url: row.logo_data_url || OFFICIAL_BRANDING.logo_url,
    bank_account_masked: maskedAcct,
    earnings: JSON.parse(row.earnings_json),
    deductions: JSON.parse(row.deductions_json),
    employer_contrib: JSON.parse(row.employer_contrib_json),
    ytd,
  };
}

// List payslips
router.get('/', requireAuth, (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const { period_year, period_month, employee_id, search = '', payment_status } = req.query;

  const clauses = ['1=1'];
  const params = [];

  if (countryScope !== 'ALL') {
    clauses.push('pr.country_code = ?');
    params.push(countryScope);
  }
  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id) {
    clauses.push('pi.employee_id = ?');
    params.push(req.user.employee_id);
  } else if (employee_id) {
    clauses.push('pi.employee_id = ?');
    params.push(Number(employee_id));
  }
  if (period_year) {
    clauses.push('pr.period_year = ?');
    params.push(Number(period_year));
  }
  if (period_month) {
    clauses.push('pr.period_month = ?');
    params.push(Number(period_month));
  }
  if (payment_status && payment_status !== 'ALL') {
    clauses.push('pi.payment_status = ?');
    params.push(payment_status);
  }
  if (String(search).trim()) {
    const p = `%${String(search).trim()}%`;
    clauses.push('(e.full_name LIKE ? OR e.employee_code LIKE ? OR pr.run_code LIKE ?)');
    params.push(p, p, p);
  }

  const rows = db.prepare(`
    SELECT pi.id, pi.run_id, pi.employee_id, pi.country_code, pi.currency_code,
           pi.working_days, pi.paid_days, pi.gross_earnings, pi.total_deductions,
           pi.lop_deduction, pi.net_pay, pi.payment_status, pi.payment_remark,
           pi.payslip_version, pi.payslip_generated_at, pi.payslip_generated_by,
           pr.run_code, pr.period_year, pr.period_month, pr.status AS run_status, pr.disbursed_at,
           e.employee_code, e.full_name, e.designation, e.avatar_color, e.avatar_initials,
           d.name AS department_name, c.name AS country_name, c.currency_symbol, c.locale
    FROM payroll_items pi
    JOIN payroll_runs pr ON pr.id = pi.run_id
    JOIN employees e ON e.id = pi.employee_id
    JOIN departments d ON d.id = e.department_id
    JOIN countries c ON c.code = pi.country_code
    WHERE ${clauses.join(' AND ')}
    ORDER BY pr.period_year DESC, pr.period_month DESC, e.employee_code ASC
  `).all(...params);

  res.json({ payslips: rows });
});

// Bulk fetch full payslip documents for multi-page A4 PDF printing
router.post('/bulk-preview', requireAuth, (req, res) => {
  const { item_ids = [] } = req.body || {};
  if (!Array.isArray(item_ids) || item_ids.length === 0) {
    return res.status(400).json({ error: 'Select at least one payslip.' });
  }
  const payslips = [];
  for (const id of item_ids) {
    const p = buildPayslipPayload(Number(id));
    if (!p) continue;
    if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id !== p.employee_id) continue;
    if (!canAccessCountry(req.user, p.country_code)) continue;
    payslips.push(p);
  }
  res.json({ payslips });
});

// Get full single payslip
router.get('/:itemId', requireAuth, (req, res) => {
  const payslip = buildPayslipPayload(Number(req.params.itemId));
  if (!payslip) return res.status(404).json({ error: 'Payslip not found.' });
  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id !== payslip.employee_id) {
    return res.status(403).json({ error: 'You can only view your own payslips.' });
  }
  if (!canAccessCountry(req.user, payslip.country_code)) {
    return res.status(403).json({ error: 'Access denied for this country entity.' });
  }
  res.json({ payslip });
});

// Authorized payslip generation / regeneration (creates immutable version snapshot; never auto-marks Paid!)
router.post('/:itemId/generate', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const itemId = Number(req.params.itemId);
  const payslip = buildPayslipPayload(itemId);
  if (!payslip) return res.status(404).json({ error: 'Payslip not found.' });
  if (!canAccessCountry(req.user, payslip.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const nowIso = new Date().toISOString();
  const nextVer = (Number(payslip.payslip_version) || 0) + (payslip.payslip_generated_at ? 1 : 0);
  const finalVer = Math.max(1, nextVer);
  const reason = req.body?.reason || (finalVer === 1 ? 'Official payslip generated' : 'Authorized regeneration');

  const snapshot = { ...payslip, payslip_version: finalVer, payslip_generated_at: nowIso, payslip_generated_by: req.user.full_name };

  db.prepare(`
    INSERT INTO payslip_versions (payroll_item_id, employee_id, run_id, version, country_code, currency_code, snapshot_json, reason, generated_by, generated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(itemId, payslip.employee_id, payslip.run_id, finalVer, payslip.country_code, payslip.currency_code, JSON.stringify(snapshot), reason, req.user.full_name, nowIso);

  db.prepare(`
    UPDATE payroll_items SET payslip_version = ?, payslip_generated_at = ?, payslip_generated_by = ?
    WHERE id = ?
  `).run(finalVer, nowIso, req.user.full_name, itemId);

  logAudit({
    user: req.user,
    action: finalVer > 1 ? 'PAYSLIP_REGENERATED' : 'PAYSLIP_GENERATED',
    entityType: 'payslip',
    entityId: `${payslip.run_code}:${payslip.employee_code}:v${finalVer}`,
    countryCode: payslip.country_code,
    details: { version: finalVer, reason, payment_status: payslip.payment_status },
  });

  res.json({ payslip: snapshot, version: finalVer });
});

// Bulk generate payslip version snapshots
router.post('/bulk-generate', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const { item_ids = [], reason = 'Bulk official payslip generation' } = req.body || {};
  if (!Array.isArray(item_ids) || item_ids.length === 0) {
    return res.status(400).json({ error: 'Select at least one payslip.' });
  }
  const nowIso = new Date().toISOString();
  let count = 0;

  for (const id of item_ids) {
    const payslip = buildPayslipPayload(Number(id));
    if (!payslip || !canAccessCountry(req.user, payslip.country_code)) continue;
    const finalVer = Math.max(1, (Number(payslip.payslip_version) || 0) + (payslip.payslip_generated_at ? 1 : 0));
    const snapshot = { ...payslip, payslip_version: finalVer, payslip_generated_at: nowIso, payslip_generated_by: req.user.full_name };
    db.prepare(`
      INSERT INTO payslip_versions (payroll_item_id, employee_id, run_id, version, country_code, currency_code, snapshot_json, reason, generated_by, generated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(payslip.id, payslip.employee_id, payslip.run_id, finalVer, payslip.country_code, payslip.currency_code, JSON.stringify(snapshot), reason, req.user.full_name, nowIso);
    db.prepare(`UPDATE payroll_items SET payslip_version = ?, payslip_generated_at = ?, payslip_generated_by = ? WHERE id = ?`)
      .run(finalVer, nowIso, req.user.full_name, payslip.id);
    count++;
  }

  logAudit({ user: req.user, action: 'PAYSLIP_BULK_GENERATED', entityType: 'payslip', entityId: `${count}_items`, countryCode: req.user.country_scope === 'ALL' ? null : req.user.country_scope });
  res.json({ generated_count: count });
});

// Payslip version history
router.get('/:itemId/versions', requireAuth, (req, res) => {
  const itemId = Number(req.params.itemId);
  const item = db.prepare('SELECT id, employee_id, country_code FROM payroll_items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'Payslip not found.' });
  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id !== item.employee_id) return res.status(403).json({ error: 'Access denied.' });
  if (!canAccessCountry(req.user, item.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const versions = db.prepare(`SELECT id, version, reason, generated_by, generated_at, currency_code FROM payslip_versions WHERE payroll_item_id = ? ORDER BY version DESC`).all(itemId);
  res.json({ versions });
});

export default router;
