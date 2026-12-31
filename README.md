# ARTS TO HEARTS PROJECT (OPC) PRIVATE LIMITED — HRMS Dashboard

Enterprise multi-country Human Resource Management, Attendance, Leave, Payroll, and Payslip platform supporting **India (`INR ₹`)** and **Pakistan (`PKR ₨`)** as isolated environments within one unified corporate dashboard.

## Features

- **Strict Multi-Country Currency Isolation**: India (`INR ₹`) and Pakistan (`PKR ₨`) operate independently across employees, leave policies, holidays, payroll runs, reports, and bank exports. Currencies are never silently summed or converted.
- **Automated Percentage-Based Salary Breakup**: Decimal-safe basis-point (`100.00%`) salary structure configurator with live gross-to-component recalculation, validation, rounding reconciliation, version history, and effective-dated employee salary revisions.
- **Master Payslip Template**: Official corporate `SALARY SLIP` layout featuring the original **Arts to Hearts Project** logo, legal entity name, registered address, earnings/deductions table, net salary in figures and words (Indian Lakh/Crore & Pakistani Million/Thousand), live payment status (`Paid` / `Pending` / `On Hold` / `Failed`), signature grid, version history, and bulk A4 PDF printing.
- **Full HR Operations**: Executive Overview with dynamic charts & optional FX reference view, Employee Directory & Profiles, Attendance Register & Monthly Matrix, Leave Applications & Approvals, Country-Segregated Payroll Engine (`EPF`, `ESIC`, `PT`, `TDS` for India; `EOBI`, `PF`, `FBR Tax` for Pakistan), Holiday Calendars, Reports & Analytics, Settings & Branding, RBAC & Audit Logs, and Employee Self-Service (ESS) Portal.

## Prerequisites

- **Node.js `>= 22.5.0`** (uses built-in `node:sqlite` — no native build tools required)

## Quick Start

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3001`. On first startup, the server automatically initializes and seeds the local SQLite database at `data/nexora_hrms.sqlite` (ignored by Git).

### Development Mode

```bash
npm run dev
```

Runs the Express API on `http://localhost:3001` and the Vite dev server on `http://localhost:5173` (proxying `/api` to `:3001`).

### Reset Demo Data

```bash
npm run seed
```

## Notes for Cloud Deployment

- Deploy as a **Node.js web service** (e.g., Render, Railway, Fly.io) running `npm run build` and `npm start` with a **persistent disk** for `data/`.
- Static-only hosts (such as GitHub Pages or static Vercel builds) do not execute the Express `/api/*` backend or persist SQLite data.
- Set `HRMS_DB_PATH` if you mount your persistent volume at a custom path.
