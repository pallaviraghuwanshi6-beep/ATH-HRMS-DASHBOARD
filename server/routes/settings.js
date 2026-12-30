import express from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRoles, canAccessCountry, ROLES } from '../auth.js';
import { validatePercentageStructure, computePercentageBreakup } from '../payrollEngine.js';
import { OFFICIAL_BRANDING } from '../branding.js';

const router = express.Router();

// Public-ish reference lists for dropdowns (countries, departments, salary structures)
router.get('/bootstrap', requireAuth, (_req, res) => {
  const organization = db.prepare('SELECT * FROM organizations WHERE id = 1').get();
  const countries = db.prepare('SELECT * FROM countries ORDER BY code').all().map(c => ({
    ...c,
    work_week: JSON.parse(c.work_week_json),
    statutory_config: JSON.parse(c.statutory_config_json),
  }));
  const departments = db.prepare('SELECT * FROM departments ORDER BY name').all();
  const salary_structures = db.prepare('SELECT * FROM salary_structures ORDER BY country_code, is_default DESC, name').all().map(s => ({
    ...s,
    components: JSON.parse(s.components_json),
  }));
  const fx_rates = db.prepare('SELECT * FROM fx_rates ORDER BY base_currency, quote_currency').all();
  const leave_policies = db.prepare('SELECT * FROM leave_policies ORDER BY country_code, is_paid DESC, code').all();

  res.json({ organization, countries, departments, salary_structures, fx_rates, leave_policies });
});

router.put('/organization', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN), (req, res) => {
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM organizations WHERE id = 1').get();
  db.prepare(`
    UPDATE organizations
    SET name = ?, short_name = ?, domain = ?, headquarters = ?, support_email = ?,
        current_period_year = ?, current_period_month = ?, updated_at = ?
    WHERE id = 1
  `).run(
    b.name ?? existing.name,
    b.short_name ?? existing.short_name,
    b.domain ?? existing.domain,
    b.headquarters ?? existing.headquarters,
    b.support_email ?? existing.support_email,
    Number(b.current_period_year ?? existing.current_period_year),
    Number(b.current_period_month ?? existing.current_period_month),
    new Date().toISOString()
  );

  logAudit({ user: req.user, action: 'ORG_SETTINGS_UPDATED', entityType: 'organization', entityId: '1' });
  res.json({ organization: db.prepare('SELECT * FROM organizations WHERE id = 1').get() });
});

// Add a future scalable country (e.g. UAE AED, UK GBP) without restructuring schema!
router.post('/countries', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN), (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').toUpperCase().trim();
  if (!code || code.length !== 2 || !b.name || !b.currency_code || !b.currency_symbol) {
    return res.status(400).json({ error: '2-letter ISO code, name, currency code, and currency symbol are required.' });
  }
  try {
    db.prepare(`
      INSERT INTO countries (
        code, name, legal_entity_name, entity_address, registration_no,
        tax_id_label, bank_routing_label, currency_code, currency_symbol,
        locale, fiscal_year_start_month, timezone, work_week_json,
        statutory_config_json, logo_data_url, payslip_zero_display, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'dash', 1, ?)
    `).run(
      code, b.name, b.legal_entity_name || OFFICIAL_BRANDING.company_name,
      b.entity_address || OFFICIAL_BRANDING.registered_address, b.registration_no || '',
      b.tax_id_label || 'Tax ID', b.bank_routing_label || 'IBAN / Routing Code',
      b.currency_code.toUpperCase(), b.currency_symbol,
      b.locale || 'en-US', Number(b.fiscal_year_start_month || 1),
      b.timezone || 'UTC', JSON.stringify(b.work_week || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
      JSON.stringify(b.statutory_config || { flat_income_tax_rate: 0 }),
      OFFICIAL_BRANDING.logo_url,
      new Date().toISOString()
    );

    // Seed default salary structure & annual leave policy for new country
    db.prepare(`
      INSERT OR IGNORE INTO salary_structures (country_code, name, description, is_default, components_json, created_at)
      VALUES (?, ?, ?, 1, ?, ?)
    `).run(code, `${b.name} Standard Structure`, 'Auto-provisioned default salary structure', JSON.stringify([
      { code: 'BASIC', label: 'Basic Salary', percent: 60, taxable: true },
      { code: 'ALLOW', label: 'Allowances', percent: 40, taxable: true },
    ]), new Date().toISOString());

    db.prepare(`
      INSERT OR IGNORE INTO leave_policies (country_code, code, name, annual_quota, carry_forward_limit, is_paid, requires_document, min_notice_days, description)
      VALUES (?, 'AL', 'Annual Leave', 20, 5, 1, 0, 7, 'Standard annual paid leave')
    `).run(code);

    logAudit({ user: req.user, action: 'COUNTRY_ADDED', entityType: 'country', entityId: code, countryCode: code, details: { currency: b.currency_code } });
    res.status(201).json({ country: db.prepare('SELECT * FROM countries WHERE code = ?').get(code) });
  } catch (err) {
    res.status(400).json({ error: 'Country code already exists.' });
  }
});

// Update country legal entity, address, logo, authorized signatory, and payslip display rules
router.put('/countries/:code', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const code = String(req.params.code || '').toUpperCase();
  if (!canAccessCountry(req.user, code)) return res.status(403).json({ error: 'Access denied for this country.' });
  const existing = db.prepare('SELECT * FROM countries WHERE code = ?').get(code);
  if (!existing) return res.status(404).json({ error: 'Country not found.' });

  const b = req.body || {};
  db.prepare(`
    UPDATE countries
    SET legal_entity_name = ?, entity_address = ?, registration_no = ?,
        tax_id_label = ?, bank_routing_label = ?, timezone = ?,
        logo_data_url = ?, signatory_name = ?, signatory_title = ?,
        signatory_image_url = ?, payslip_zero_display = ?
    WHERE code = ?
  `).run(
    b.legal_entity_name ?? existing.legal_entity_name,
    b.entity_address ?? existing.entity_address,
    b.registration_no ?? existing.registration_no,
    b.tax_id_label ?? existing.tax_id_label,
    b.bank_routing_label ?? existing.bank_routing_label,
    b.timezone ?? existing.timezone,
    b.logo_data_url !== undefined ? b.logo_data_url : existing.logo_data_url,
    b.signatory_name !== undefined ? b.signatory_name : existing.signatory_name,
    b.signatory_title !== undefined ? b.signatory_title : existing.signatory_title,
    b.signatory_image_url !== undefined ? b.signatory_image_url : existing.signatory_image_url,
    b.payslip_zero_display === 'zero' ? 'zero' : (b.payslip_zero_display === 'dash' ? 'dash' : existing.payslip_zero_display),
    code
  );

  logAudit({ user: req.user, action: 'COUNTRY_BRANDING_UPDATED', entityType: 'country', entityId: code, countryCode: code });
  const updated = db.prepare('SELECT * FROM countries WHERE code = ?').get(code);
  res.json({
    country: { ...updated, work_week: JSON.parse(updated.work_week_json), statutory_config: JSON.parse(updated.statutory_config_json) },
  });
});

// Live decimal-safe percentage breakup preview
router.post('/salary-structures/preview', requireAuth, (req, res) => {
  const { monthly_gross = 0, components = [] } = req.body || {};
  const validation = validatePercentageStructure(components);
  const breakup = computePercentageBreakup(Number(monthly_gross) || 0, components);
  res.json({ validation, breakup });
});

// Create percentage-based salary structure (strictly validates 100.00% sum)
router.post('/salary-structures', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const b = req.body || {};
  const countryCode = String(b.country_code || '').toUpperCase();
  if (!canAccessCountry(req.user, countryCode)) return res.status(403).json({ error: 'Access denied for this country.' });
  if (!b.name?.trim()) return res.status(400).json({ error: 'Structure name is required.' });

  const validation = validatePercentageStructure(b.components);
  if (!validation.valid) return res.status(400).json({ error: validation.message });

  const nowIso = new Date().toISOString();
  const effFrom = b.effective_from || nowIso.slice(0, 10);
  try {
    if (b.is_default) {
      db.prepare('UPDATE salary_structures SET is_default = 0 WHERE country_code = ?').run(countryCode);
    }
    const r = db.prepare(`
      INSERT INTO salary_structures (country_code, name, category, description, is_default, version, effective_from, components_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(
      countryCode, b.name.trim(), b.category || 'Standard', b.description || '',
      b.is_default ? 1 : 0, effFrom, JSON.stringify(validation.normalized), nowIso, nowIso
    );
    const id = Number(r.lastInsertRowid);

    db.prepare(`
      INSERT INTO salary_structure_revisions (structure_id, version, country_code, name, category, components_json, changed_by, change_note, effective_from, created_at)
      VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, countryCode, b.name.trim(), b.category || 'Standard', JSON.stringify(validation.normalized), req.user.full_name, b.change_note || 'Initial structure created', effFrom, nowIso);

    logAudit({ user: req.user, action: 'SALARY_STRUCTURE_CREATED', entityType: 'salary_structure', entityId: b.name.trim(), countryCode, details: { version: 1 } });
    const created = db.prepare('SELECT * FROM salary_structures WHERE id = ?').get(id);
    res.status(201).json({ structure: { ...created, components: JSON.parse(created.components_json) } });
  } catch (err) {
    res.status(400).json({ error: err.message.includes('UNIQUE') ? 'A salary structure with that name already exists for this country.' : err.message });
  }
});

// Update percentage-based salary structure (bumps version & preserves history!)
router.put('/salary-structures/:id', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM salary_structures WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Salary structure not found.' });
  if (!canAccessCountry(req.user, existing.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const b = req.body || {};
  const validation = validatePercentageStructure(b.components);
  if (!validation.valid) return res.status(400).json({ error: validation.message });

  const nowIso = new Date().toISOString();
  const nextVersion = (Number(existing.version) || 1) + 1;
  const effFrom = b.effective_from || nowIso.slice(0, 10);

  if (b.is_default) {
    db.prepare('UPDATE salary_structures SET is_default = 0 WHERE country_code = ?').run(existing.country_code);
  }

  db.prepare(`
    UPDATE salary_structures
    SET name = ?, category = ?, description = ?, is_default = ?, version = ?, effective_from = ?, components_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    b.name?.trim() || existing.name,
    b.category || existing.category || 'Standard',
    b.description !== undefined ? b.description : existing.description,
    b.is_default !== undefined ? (b.is_default ? 1 : 0) : existing.is_default,
    nextVersion,
    effFrom,
    JSON.stringify(validation.normalized),
    nowIso,
    id
  );

  db.prepare(`
    INSERT INTO salary_structure_revisions (structure_id, version, country_code, name, category, components_json, changed_by, change_note, effective_from, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, nextVersion, existing.country_code, b.name?.trim() || existing.name, b.category || existing.category || 'Standard',
    JSON.stringify(validation.normalized), req.user.full_name, b.change_note || 'Updated percentage allocation', effFrom, nowIso
  );

  logAudit({ user: req.user, action: 'SALARY_STRUCTURE_UPDATED', entityType: 'salary_structure', entityId: existing.name, countryCode: existing.country_code, details: { version: nextVersion, effective_from: effFrom } });

  const updated = db.prepare('SELECT * FROM salary_structures WHERE id = ?').get(id);
  res.json({ structure: { ...updated, components: JSON.parse(updated.components_json) } });
});

// Salary structure revision history
router.get('/salary-structures/:id/revisions', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const rows = db.prepare(`SELECT * FROM salary_structure_revisions WHERE structure_id = ? ORDER BY version DESC, id DESC`).all(id);
  res.json({
    revisions: rows.map(r => ({ ...r, components: JSON.parse(r.components_json) })),
  });
});

// Update explicit FX reference rates
router.put('/fx-rates', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN), (req, res) => {
  const { usd_to_inr, usd_to_pkr, effective_date, source } = req.body || {};
  const inr = Number(usd_to_inr);
  const pkr = Number(usd_to_pkr);
  if (!(inr > 0) || !(pkr > 0)) return res.status(400).json({ error: 'Positive exchange rates are required.' });

  const eff = effective_date || new Date().toISOString().slice(0, 10);
  const src = source || 'Manual Treasury Override';
  const nowIso = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO fx_rates (base_currency, quote_currency, rate, source, effective_date, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(base_currency, quote_currency) DO UPDATE SET
      rate = excluded.rate, source = excluded.source, effective_date = excluded.effective_date,
      updated_by = excluded.updated_by, updated_at = excluded.updated_at
  `);
  stmt.run('USD', 'INR', inr, src, eff, req.user.full_name, nowIso);
  stmt.run('USD', 'PKR', pkr, src, eff, req.user.full_name, nowIso);
  stmt.run('INR', 'PKR', Math.round((pkr / inr) * 10000) / 10000, 'Derived Cross Rate (USD Basis)', eff, req.user.full_name, nowIso);

  logAudit({ user: req.user, action: 'FX_RATE_UPDATED', entityType: 'fx_rate', entityId: 'USD-INR-PKR', details: { usd_to_inr: inr, usd_to_pkr: pkr, effective_date: eff } });
  res.json({ fx_rates: db.prepare('SELECT * FROM fx_rates ORDER BY base_currency, quote_currency').all() });
});

// Create department
router.post('/departments', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN), (req, res) => {
  const { name, code, head_name, cost_center } = req.body || {};
  if (!name || !code) return res.status(400).json({ error: 'Department name and code are required.' });
  try {
    const r = db.prepare(`INSERT INTO departments (name, code, head_name, cost_center) VALUES (?, ?, ?, ?)`)
      .run(name.trim(), code.trim().toUpperCase(), head_name || null, cost_center || null);
    res.status(201).json({ department: db.prepare('SELECT * FROM departments WHERE id = ?').get(Number(r.lastInsertRowid)) });
  } catch {
    res.status(400).json({ error: 'Department name or code already exists.' });
  }
});

// Update leave policy
router.put('/leave-policies/:id', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM leave_policies WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Policy not found.' });
  const b = req.body || {};
  db.prepare(`
    UPDATE leave_policies
    SET annual_quota = ?, carry_forward_limit = ?, min_notice_days = ?, requires_document = ?, description = ?
    WHERE id = ?
  `).run(
    Number(b.annual_quota ?? existing.annual_quota),
    Number(b.carry_forward_limit ?? existing.carry_forward_limit),
    Number(b.min_notice_days ?? existing.min_notice_days),
    b.requires_document !== undefined ? (b.requires_document ? 1 : 0) : existing.requires_document,
    b.description ?? existing.description,
    id
  );
  res.json({ policy: db.prepare('SELECT * FROM leave_policies WHERE id = ?').get(id) });
});

export default router;
