# University Registrar Management System

A full-lifecycle registrar platform for Philippine higher education institutions — SIS, enrollment, grading, finance, governance, and a flagship PSD-to-Three.js 3D ID card generator. Built on the Vercel flagship stack, designed for CHED compliance and Data Privacy Act alignment, and demoable in one command.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/<your-user>/<your-repo>&env=DEMO_MODE=true&env=NEXT_PUBLIC_DEMO_TOUR=true&env=NEXT_PUBLIC_DEMO_ACCOUNTS=true&env=BLOB_STORAGE_ADAPTER=vercel)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react)](https://react.dev)
[![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)](https://prisma.io)

**Try the live demo:** https://ua-registrar-demo.vercel.app/demo  
**Run locally:** `pnpm demo` → http://localhost:3000/demo

---

## Table of Contents

- [Overview](#overview)
- [What It Does](#what-it-does)
- [Flagship Feature](#flagship-feature)
- [Architecture Highlights](#architecture-highlights)
- [Tech Stack](#tech-stack)
- [Quick Start — Localhost](#quick-start--localhost)
- [Quick Start — Vercel](#quick-start--vercel)
- [Demo Accounts](#demo-accounts)
- [The Guided Tour](#the-guided-tour)
- [Project Structure](#project-structure)
- [Documentation](#documentation)
- [Who This Is For](#who-this-is-for)
- [Status](#status)
- [License](#license)

---

## Overview

A production-grade university registrar platform for Philippine higher education institutions, covering the complete student lifecycle from admissions to alumni across multiple campuses. Built on the Vercel flagship stack, designed around CHED compliance, the Data Privacy Act (RA 10173), and institutional governance.

The system is built on four principles:

1. **Every action leaves a footprint.** Mutations write `AuditLog` rows with before/after state and department/campus context. Reads of per-student data by anyone other than the student write `ReadAccessLog` rows. A "who accessed this student" report answers a DPA right-to-access request in one click.
2. **Scope is a hard boundary.** Department and campus scoping is enforced server-side on every Server Action. Client-side filters are UI affordances, not security.
3. **Compliance is structural.** Retention schedules, data subject rights, CHED extracts, verifiable credentials, signed documents, and ISO/SOC 2 controls are modeled in the schema and enforced by Server Actions.
4. **The flagship is visible.** The 3D ID card generator makes the system tangible — a live, rotatable, flip-able Three.js card composited from real student data.

---

## What It Does

**Student lifecycle coverage**

- **Admissions** — application portal, document intake, entrance exams, interviews, decision workflow, offers, waitlist, and atomic applicant-to-student conversion
- **Student Information System** — canonical records with DepEd LRN, curriculum version, retention classes, and DPA-compliant data subject rights
- **Enrollment** — subject catalog, sections, prerequisites, schedule conflict detection, capacity locking, and multi-campus enrollment enforcement
- **Grading** — faculty gradebook with assessment weights, OBE outcome mapping, department-scoped grade submission approval, and immutable audit trails
- **Finance** — assessments, payments, discounts, scholarships (TES, TDP, RA 10931), installments, financial holds, and CHED grant liquidation reporting
- **Graduation & Alumni** — degree audit, curriculum revision, clearance workflow, diploma issuance, alumni engagement, and giving campaigns
- **Governance** — College/Department hierarchy, department-scoped roles, ICT technical administration, campus-scoped operations, and a comprehensive audit layer
- **Research, Extension & Knowledge** — grant lifecycle, IRB ethics review, institutional repository with DOI minting and OAI-PMH, IP disclosure and commercialization, extension programs, policy register, and controlled document library
- **Enterprise** — SAML/OIDC SSO, SCIM provisioning, conditional access, device trust, step-up authentication, federation with partner institutions, OLAP cubes, and SIEM forwarding

---

## Flagship Feature

**PSD-to-Three.js 3D ID Card Generator**

Admins upload a `.psd` mockup, map its layers to student fields, and the system composites real student data onto a live, rotatable, flip-able Three.js 3D card. Exports both a print-ready flat PNG and a shareable 3D snapshot. The same pipeline extends to transcripts, diplomas, and certificates with multi-page support and table overflow handling.

---

## Architecture Highlights

- **Every action leaves a footprint.** Mutations write `AuditLog` rows with before/after state and department/campus context. Reads of per-student data by anyone other than the student write `ReadAccessLog` rows.
- **Asymmetric footprint visibility.** ICT senior staff and the registrar director can inspect the footprints of registrar staff and instructors. Faculty and students can only see their own.
- **Scope is a hard boundary.** Department and campus scoping is enforced server-side on every Server Action.
- **Department-scoped RBAC.** Department registrars, department admins, department heads, observers, and a separate technical ICT admin role with separation-of-duties enforcement.
- **Compliance is structural.** Retention schedules, data subject rights, CHED extracts, verifiable credentials, signed documents, and ISO/SOC 2 controls are modeled in the schema.
- **Compositing is client-side.** PSD parsing and Three.js rendering happen in the browser, keeping Vercel serverless functions lean.

---

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | **Next.js 16** (App Router, RSC, Cache Components, Turbopack) |
| Runtime | **React 19** |
| Language | **TypeScript** (strict) |
| Styling | **Tailwind CSS v4** + **shadcn/ui** |
| 3D | **Three.js r187** + **@react-three/fiber 9** + **@react-three/drei 10** |
| PSD parsing | **ag-psd** in a Web Worker with OffscreenCanvas |
| ORM | **Prisma 7** (Rust-free, driver adapters) |
| Database | **Neon Postgres** |
| Storage | **Vercel Blob** (with a local filesystem adapter for demo mode) |
| Auth | **Auth.js v5** with password, magic-link, OIDC, and SAML providers |
| Validation | **Zod** |
| Deployment | **Vercel** with Fluid Compute and Node.js 26 LTS runtime |

---

## Quick Start — Localhost

**Prerequisites:** Node 20+, pnpm, Docker (optional — a local Postgres works too).

```bash
git clone https://github.com/<your-user>/<your-repo>.git
cd <your-repo>
pnpm install
pnpm demo
```

Open http://localhost:3000/demo.

`pnpm demo` starts Docker Postgres, runs migrations, seeds the demo database, generates the demo PSD template, and starts the dev server. First run takes about 2 minutes on a warm Docker cache.

**Other commands**

```bash
pnpm demo:reset   # Wipe and re-seed the demo database
pnpm demo:stop    # Stop Docker
pnpm demo:seed    # Re-run the seed without resetting
```

---

## Quick Start — Vercel

1. Click the **Deploy with Vercel** button above, or connect the repo in the Vercel Dashboard.
2. Provision **Neon Postgres** via Vercel Marketplace — `DATABASE_URL` is auto-populated.
3. Provision **Vercel Blob** — `BLOB_READ_WRITE_TOKEN` is auto-populated.
4. Set the following environment variables in the Vercel project:

   | Variable | Value |
   |---|---|
   | `DEMO_MODE` | `true` |
   | `BLOB_STORAGE_ADAPTER` | `vercel` |
   | `AUTH_SECRET` | `openssl rand -base64 32` |
   | `AUTH_URL` | `https://<your-demo>.vercel.app` |
   | `DEMO_RESET_SECRET` | `openssl rand -base64 32` |
   | `NEXT_PUBLIC_DEMO_TOUR` | `true` |
   | `NEXT_PUBLIC_DEMO_ACCOUNTS` | `true` |
   | `DEMO_BANNER_TEXT` | `Public demo — fake data only. Do not enter real information.` |

5. Deploy.
6. Open `https://<your-demo>.vercel.app/demo` and click **Seed demo data** (or run `pnpm vercel:seed` locally against the Vercel DB).

**Kill switch:** set `DEMO_MODE=false` in Vercel env vars to disable every demo surface. `/demo`, `/demo/accounts`, and the reset/seed endpoints will return 404 or 403. The app remains fully functional as a production system.

---

## Demo Accounts

Every account uses the password `demo1234`. The full list is also available at `/demo/accounts`.

| Role | Email | Notes |
|---|---|---|
| `ADMIN` | `admin@demo.ua` | Global admin |
| `ICT_ADMIN` | `ict.admin@demo.ua` | Manages accounts, colleges, roles |
| `ICT_SENIOR` | `ict.senior@demo.ua` | Views registrar/instructor/ICT footprints |
| `REGISTRAR_DIRECTOR` | `reg.director@demo.ua` | Views registrar/instructor footprints |
| `DEPARTMENT_REGISTRAR` (CCIS/MAIN) | `reg.ccis@demo.ua` | Scoped CCIS at MAIN |
| `DEPARTMENT_ADMIN` (CCIS/MAIN) | `da.ccis@demo.ua` | Scoped CCIS |
| `DEPARTMENT_HEAD` (CCIS) | `dh.ccis@demo.ua` | Faculty head, CCIS |
| `FACULTY` (CCIS) | `faculty.cs101@demo.ua` | Teaches `CS101-A` |
| `FACULTY` (CAS) | `faculty.math@demo.ua` | Teaches `GE-MATH-101-A` |
| `STUDENT` (Juan Dela Cruz) | `student.juan@demo.ua` | `BSCS` MAIN, enrolled in `CS101-A` |
| `STUDENT` (Maria Clara) | `student.maria@demo.ua` | `BSCS` HAMTIC, enrolled in `CS101-B` |
| `STUDENT` (with financial hold) | `student.hold@demo.ua` | `BSCS` MAIN |
| `OBSERVER` (CCIS) | `observer.ccis@demo.ua` | Read-only accreditation demo |
| `FINANCE` | `finance@demo.ua` | Payment/hold demo |
| `LIBRARIAN` | `library@demo.ua` | Library clearance demo |
| `IRB_CHAIR` | `irb.chair@demo.ua` | Ethics review demo |
| `RESEARCH_DIRECTOR` | `research@demo.ua` | Research demo |
| `PARENT` | `parent.juan@demo.ua` | Linked to Juan's record |

---

## The Guided Tour

The `/demo` route runs a six-chapter tour with copy-paste sign-in credentials:

1. **Faculty submits grades** — sign in as `faculty.cs101@demo.ua`, open `/faculty/sections`, find `CS101-A`, enter scores, submit.
2. **Registrar approves** — `reg.ccis@demo.ua`, `/admin/grade-submissions`, approve the CCIS submission.
3. **Student enrolls and hits a conflict** — `student.juan@demo.ua`, `/enroll`, add `CS102-A` and a conflicting section to trigger `SCHEDULE_CONFLICT`.
4. **3D ID card** — `reg.ccis@demo.ua`, `/ids/generate`, select Juan, select the demo template, rotate, flip, download.
5. **Footprint inspection** — `ict.senior@demo.ua`, `/governance/footprints`, view the faculty member's footprint.
6. **"Who accessed this student"** — `admin@demo.ua`, `/admin/audit/student-access/<Juan>`, see every actor who touched Juan's record.

---

## Project Structure

```
app/                     Next.js App Router routes and layouts
  (auth)/                Login, magic-link, SSO
  (protected)/           Authenticated surfaces (student, faculty, registrar, ICT, admin)
  api/                   API routes (blob, OAuth, webhooks, cron, OAI-PMH, demo)
  demo/                  Guided tour entry point (public)
components/              UI components (shadcn + feature-specific)
lib/                     Server logic
  auth/                  Auth.js configuration and guards
  governance/            Department/campus scoping, role assignments, permissions
  sis/                   Student Information System actions
  enrollment/            Enrollment logic and conflict detection
  id/                    3D ID card compositor and Three.js integration
  blob/                  Storage adapter facade (local + Vercel)
  ...                    One folder per feature domain
workers/                 PSD parsing Web Worker
prisma/                  Schema, migrations, seeds
scripts/                 Demo harness, PSD generation, backfill scripts
public/                  Static assets
```

---

## Documentation

- **[DEMO.md](./DEMO.md)** — Canonical guide for both environments (localhost and Vercel). Start here.
- **[DEMO_SCRIPT.md](./DEMO_SCRIPT.md)** — First-person walkthrough narrative for the localhost demo.
- **[DEMO_STATUS.md](./DEMO_STATUS.md)** — Truthful breakdown of which features are `FULLY_WIRED`, `MOCKED`, `STUBBED`, or `PENDING` in the demo. **Read this before evaluating.**
- **[AI_COMPLIANCE.md](./AI_COMPLIANCE.md)** — CHED responsible AI compliance statement for the predictive analytics module.

---

## Who This Is For

- **Higher education institutions** in the Philippines looking at a modern registrar stack aligned with CHED and DPA requirements
- **Developers** looking at a real-world Next.js 16 + React 19 + Prisma 7 + Three.js codebase that goes beyond the tutorial layer
- **Educators and students** who want to see what a compliance-grade institutional system looks like under the hood

---

## Status

Complete working implementation. Every feature area is documented in [DEMO_STATUS.md](./DEMO_STATUS.md) with a truthful status. The demo runs the real authentication, the real RBAC, and the real audit pipeline. The only demo-specific surfaces are the storage adapter, the seed script, and the reset endpoint.

Start with `pnpm demo` or the Deploy to Vercel button. Both paths lead to the same tour.

---

## License

[MIT](./LICENSE)

---

## Acknowledgements

Built with Next.js, React, Prisma, Three.js, and the Vercel platform. Seed data references the University of Antique's campuses, colleges, and programs — used as a realistic pattern for a Philippine state university. If you are adapting this for a different institution, replace the seed data with your own.
