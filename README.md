# University Registrar — Student Information Management System

A full-lifecycle registrar platform for Philippine higher education institutions: **291 pages, 248 Prisma models, and 39 roles** covering admissions to alumni under one governance, audit, and compliance layer — headlined by a **PSD-to-Three.js 3D ID card generator** you can rotate, flip, and print. Built on the Vercel flagship stack (Next.js 16, React 19, Prisma 7, Tailwind CSS v4), designed for CHED compliance and Philippine Data Privacy Act (RA 10173) alignment.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/yumemisaki893-ship-it/University.Registar-SIMS&env=DATABASE_URL,AUTH_SECRET,NEXTAUTH_URL,BLOB_READ_WRITE_TOKEN)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react)](https://react.dev)
[![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)](https://prisma.io)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript)](https://www.typescriptlang.org)

---

## Table of Contents

- [Flagship Features](#flagship-features)
- [Screenshots](#screenshots)
- [Feature Tour by Domain](#feature-tour-by-domain)
- [Architecture Principles](#architecture-principles)
- [Tech Stack](#tech-stack)
- [Quick Start — Local](#quick-start--local)
- [Environment Variables](#environment-variables)
- [Bootstrap Account (Template Seed)](#bootstrap-account-template-seed)
- [Scripts](#scripts)
- [Project Structure](#project-structure)
- [Deployment](#deployment)
- [Security & Compliance](#security--compliance)
- [License](#license)

---

## Flagship Features

### PSD-to-Three.js 3D ID Card Generator
Administrators upload a `.psd` ID mockup, map its layers to student fields, and the system composites **real student data** onto a live, rotatable, flip-able Three.js card (`components/id/IdCard3D.tsx`). PSD parsing runs in a Web Worker (`workers/psd.worker.ts`, `ag-psd` + OffscreenCanvas) so serverless functions stay lean. Exports print-ready flat PNGs and shareable 3D snapshots; the same pipeline powers transcript/diploma/certificate generation with multi-page and table handling. Public QR verification tokens let anyone verify a credential at `/verify/[sid]` — with a built-in camera scanner at `/verify/scan`.

No PSD on hand? A **built-in blank mockup template** (`lib/id/mockup.ts`) renders an ID at true physical size in three variants — **landscape 86 × 54 mm** (1032 × 648 px), **portrait 54 × 86 mm** (648 × 1032 px), and **portrait 2 × 3 in** (610 × 914 px) — with a sample holder (Juan Dela Cruz) and blank lines for university name and student number, usable immediately as the default preview and exportable as flat PNGs. The 3D camera auto-fits tall portrait cards, and PSD templates keep whatever size they were authored at. Official issuance is **ICT-only** (`ICT_ADMIN` / `ICT_SENIOR` / `SENIOR_ADMIN`, enforced in both UI and server actions); students see only their card — no template picker, no generation controls.

### Governance-first RBAC — 39 roles, hard scope boundaries
Department- and campus-scoped access is enforced **server-side on every Server Action**, never just in the UI. Roles range from `STUDENT` and `PARENT` to `DEPARTMENT_REGISTRAR`, `ICT_ADMIN` (technical, separation-of-duties enforced), `SENIOR_ADMIN`, `REGISTRAR_DIRECTOR`, and read-only `OBSERVER` — each with its own navigation surface (correct Lucide icon per destination) and footprint visibility rules.

### Every action leaves a footprint
Mutations write `AuditLog` rows with before/after state and department/campus context inside the same transaction. Reads of a student's record by anyone other than the student write `ReadAccessLog` rows, so a DPA right-to-access request (“who accessed this student?”) is answered in one click.

### Flexible sign-in + self-service profile manager
Sign in with **email or `@username`** (also accepts the legacy bare-name-to-email mapping). Users manage their own account from **My Profile**: create/change their username (live availability check), upload a profile picture, and maintain contact numbers, additional email addresses, and social media accounts — all validated and audited. Admins can also set a username at account creation.

### Guided enrollment — flowchart + Registrar-chosen schedule options
The Enroll page opens with a live **5-step flowchart** (check window → pick subjects → review cart → confirm → enrolled) that tracks the student's real state — window dates, cart size, unit band (too low / within limits / overload), and completion — with a progress bar. Its heading, guidance note, and visibility are **managed only by Registrar and ICT staff** (per-term settings on `EnrollmentWindow`, audited).

Once enrollment is done, the system generates **multiple conflict-free schedule options** for the student's subjects — **REGULAR** loads within the term unit band and **IRREGULAR** loads (light/underload, overload, or a deferred subject) — and **Registrar/ICT staff choose the final schedule**. The choice is applied atomically (drop-and-replace in one audited transaction, with conflict/capacity/campus/unit checks) and the student is notified. Students can preview and download their card/schedule but cannot issue IDs or pick the final schedule themselves.

### Progressive Web App
Installable PWA (`public/manifest.json`, service worker) with an offline page, install prompt, and Web Push subscriptions — registrar workflows keep working on flaky campus networks.

### ⌘K global search, notifications, bilingual UI
Command-K global search across students, subjects, templates, generated IDs, and audit trails; in-app notification inbox with optimistic “mark all read”; full **English/Filipino (`fil`)** internationalization (`messages/en.json`, `messages/fil.json`) via a header locale switcher — all 124 sidebar destinations plus header, account menu, and skip-link strings are translated, `<html lang>` tracks the active locale, and client components are covered by `NextIntlClientProvider`.

### ICT-managed appearance — login & app backgrounds, color-wheel theme
ICT staff (`ICT_ADMIN` / `ICT_SENIOR` / `SENIOR_ADMIN`) customize the look from **ICT → Appearance**: upload a **logo** shown beside a **customizable wordmark text** (with an optional **uploaded brand font** applied to it), upload **separate background images** for the login page (before sign-in), the app content area, the sidebar, and the top bar (all under readability overlays), and pick **six theme colors with a color-picker wheel** (Primary, Accent, Sidebar background/text, Top-bar background/text — or hex entry + presets) that drive buttons, sidebar highlights, hover surfaces, and focus rings system-wide. A live **system preview** (sidebar + top bar + content) sits beside the login preview so ICT sees the after-sign-in chrome exactly as students will. Settings live in a singleton `SystemSettings` record, are audited, and can be reset to the built-in theme in one click. With no Blob token configured (local template), background uploads fall back to inline storage so the feature works out of the box.

### Responsible predictive analytics (CHED-aligned)
One explainable model — `attrition-risk-v1`, a pure-TypeScript logistic regression — runs **entirely on institutional servers** (no external AI calls on student data), never retrains on live data, and every alert requires human review before reaching counselors. See [AI_COMPLIANCE.md](./AI_COMPLIANCE.md).

### Enterprise identity & integrations
OIDC/SAML SSO with external identity providers, SCIM provisioning, federation with partner institutions, conditional access / device trust / step-up challenges, WebAuthn passkeys, LMS integration, SIEM forwarding, OLAP warehouse datasets, and a public OAI-PMH endpoint for the institutional repository (with DOI minting and ORCID).

### Structural compliance
Retention classes with scheduled purge (`npm run retention`, `npm run verify-backups`), DSAR fulfilment workflows, CHED HEMIS report extracts, verifiable credentials, digitally signed documents, Sentry observability, and rate limiting (Upstash).

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <strong>Admin dashboard</strong> — role-scoped sidebar (one correct icon per destination), stat cards with per-domain icons<br>
      <img src="docs/screenshots/dashboard.png" alt="Admin dashboard with stat cards and sidebar navigation">
    </td>
    <td width="50%">
      <strong>Guided enrollment flowchart</strong> — live 5-step process with progress, cart and unit checks<br>
      <img src="docs/screenshots/enroll-flowchart.png" alt="Enrollment flowchart showing progress through window, subject picking, cart review, confirmation and enrolled steps">
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>3D ID Generator — blank 86 × 54 mm mockup</strong> — built-in credit-card-size template (Juan Dela Cruz sample, blank university / student-number lines), rotatable Three.js card with front/back PNG export<br>
      <img src="docs/screenshots/id-generator-mockup.png" alt="3D ID Generator showing the blank 86 by 54 millimeter mockup card with Juan Dela Cruz as sample holder">
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Portrait mockup (54 × 86 mm)</strong> — portrait ID sizes with the same blank-line layout, auto-fitted in the 3D viewer<br>
      <img src="docs/screenshots/id-generator-portrait.png" alt="Portrait 54 by 86 millimeter mockup ID card in the 3D generator">
    </td>
    <td width="50%">
      <strong>ICT Appearance</strong> — logo upload beside a customizable wordmark (with uploaded brand font), six color-wheel pickers (primary, accent, sidebar bg/text, top-bar bg/text), separate login/app/sidebar/top-bar background uploads, and a live system preview — ICT-only<br>
      <img src="docs/screenshots/appearance.png" alt="ICT Appearance page with color wheel pickers and login and app background uploads">
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>Schedule options — Registrar chooses</strong> — after enrollment, multiple conflict-free schedules (REGULAR and IRREGULAR loads) generated for the student; Registrar/ICT staff pick the final one<br>
      <img src="docs/screenshots/schedule-options.png" alt="Schedule options panel with Regular and Irregular schedule cards and Choose this schedule buttons for the Registrar">
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>Filipino (FIL) interface</strong> — full sidebar, header, and account-menu translation with the EN/FIL switcher; <code>&lt;html lang&gt;</code> tracks the locale<br>
      <img src="docs/screenshots/filipino-dashboard.png" alt="Dashboard in Filipino showing translated sidebar labels such as Mga Mag-aaral and Pagpapatala">
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Profile manager</strong> — username, profile picture, contact numbers, email addresses, social accounts<br>
      <img src="docs/screenshots/profile-manager.png" alt="Profile manager with username, profile picture, contact numbers and email addresses sections">
    </td>
    <td width="50%">
      <strong>Sign-in</strong> — email or @username, with pending-state feedback<br>
      <img src="docs/screenshots/login.png" alt="Sign-in form accepting email or username">
    </td>
  </tr>
</table>

---

## Feature Tour by Domain

| Domain | Highlights |
|---|---|
| **Admissions** | Application portal, document intake, entrance exams, interviews, decisions, offers, waitlist, atomic applicant→student conversion |
| **Student Information System** | Canonical records, DepEd LRN, curriculum versioning, retention classes, DPA data-subject rights |
| **Enrollment** | Subject catalog, sections, prerequisites, schedule-conflict detection, capacity locking, multi-campus rules, live process flowchart, multiple generated schedule options (regular/irregular) chosen by Registrar staff |
| **Faculty & Grading** | Sections, attendance, gradebook with assessment weights, OBE outcome mapping & attainment, submission approval queues, evaluations |
| **Finance** | Assessments, online payment (`/pay`), discounts & scholarships (TES/TDP/RA 10931), installments, holds, CHED liquidation |
| **Graduation & Alumni** | Degree audit, clearance, conferment/commencement, alumni engagement, mentorship, giving |
| **Library** | Catalog, circulation, clearances, student/faculty self-service |
| **Health, Dormitory, Athletics, Orgs, Career** | Consultations, housing, teams & facilities, organizations, OJT placements, job postings & placements |
| **Graduate Studies & CE** | Grad programs & advising, continuing education/CPD, PRC licensure, board-review, ETEEAP |
| **Research & Extension** | Grants, IRB ethics review, repository with DOI/OAI-PMH, IP portfolio, extension programs, policy register |
| **Governance & ICT** | College/department/program structure, role assignments & approvals, identity providers, access limits, SIEM, device/hardware, appearance (login/app backgrounds + color-wheel theme) |
| **Executive** | Institution-wide dashboards, predictive analytics runs, accreditation (QA) evidence library |

Self-service surfaces exist for every persona: `my-*` routes for students (degree, finances, documents, credentials, health, library, orgs, athletics, OJT, IRB, IP, CE/CPD, footprint), plus faculty, parent, employer, and alumni portals.

---

## Architecture Principles

1. **Footprints are structural** — audited mutations and read-access logs are written by the data layer, not remembered by feature code.
2. **Scope is a hard boundary** — department/campus checks run in Server Actions; the client is presentation only.
3. **Compliance is modeled, not bolted on** — retention, DSAR, CHED extracts, credentials, and signatures live in the schema (248 models, 26 migrations).
4. **Compositing is client-side** — PSD parsing and 3D rendering happen in the browser; the server stays thin.
5. **No external AI on student data** — predictions are local, explainable, and human-reviewed (see [AI_COMPLIANCE.md](./AI_COMPLIANCE.md)).

---

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | **Next.js 16.5** (App Router, RSC, Cache Components, Turbopack) |
| Runtime | **React 19.3** |
| Language | **TypeScript** (strict) |
| Styling | **Tailwind CSS v4** + shadcn/ui-style primitives, `tw-animate-css` |
| Icons | **Lucide** (`lucide-react`) — one registry, one size/stroke policy |
| 3D / PSD | **Three.js r187** + `@react-three/fiber`/`drei`; **ag-psd** in a Web Worker |
| ORM / DB | **Prisma 7** (driver adapters) on **Postgres** (Neon in production) |
| Storage | **Vercel Blob** (photos, documents, ID templates, exports) |
| Auth | **Auth.js v5** — credentials (email *or* username), OIDC, SAML, WebAuthn, step-up |
| Validation | **Zod** on every action boundary |
| Payments / Data | **Stripe**, **Recharts**, **TanStack Table**, **PapaParse**, `pdf-lib` |
| Observability | **Sentry**, Vercel Analytics, structured audit logs |
| Deployment | **Vercel** (Fluid Compute), Cron for retention jobs |

---

## Quick Start — Local

**Prerequisites:** Node ≥ 20.9, a Postgres database (local Docker Postgres works), npm.

```bash
git clone https://github.com/yumemisaki893-ship-it/University.Registar-SIMS.git
cd University.Registar-SIMS
npm install

cp .env.example .env.local
# Edit .env.local: set DATABASE_URL (and DIRECT_URL) to your Postgres,
# and generate secrets:
#   openssl rand -base64 32   →  AUTH_SECRET / NEXTAUTH_SECRET

npm run db:migrate      # apply migrations (creates tables)
npm run db:seed         # bootstrap ONLY: one SENIOR_ADMIN from BOOTSTRAP_ADMIN_* env (no demo datasets)
npm run dev             # http://localhost:3000
```

Set `BOOTSTRAP_ADMIN_PASSWORD` in `.env.local` first (the template has no default password), then sign in at `/login` with the bootstrap `SENIOR_ADMIN` — by email, by bare username, or by `@username` once set in My Profile.

---

## Environment Variables

See [`.env.example`](./.env.example) for the full annotated list. Essentials:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` / `DIRECT_URL` | Pooled / direct Postgres connections (Neon) |
| `AUTH_SECRET` (or `NEXTAUTH_SECRET`), `NEXTAUTH_URL` | Auth.js session signing + callback URL |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob storage (uploads, photos, documents) |
| `CRON_SECRET` | Guards `/api/cron/*` (retention, GC) |
| `BLOB_GC_DRY_RUN` | `true` (default) lists orphans only; `false` deletes |
| `RESEND_API_KEY` / `RESEND_FROM` | Optional email notifications (in-app notifications work without it) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional distributed rate limiting (in-memory fallback otherwise) |
| `NEXT_PUBLIC_SENTRY_DSN` | Optional error reporting (inert without it) |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` / `BOOTSTRAP_ADMIN_NAME` | The single seeded `SENIOR_ADMIN` account. Password is **required** (no default) |

---

## Bootstrap Account (Template Seed)

This repository is a **blank client template — it ships with no datasets**: no students, faculty, sections, subjects, campuses, or demo staff accounts. `npm run db:seed` creates exactly **one** account, the client's first `SENIOR_ADMIN`, from environment variables (see `.env.example`):

| Env var | Default | Notes |
|---|---|---|
| `BOOTSTRAP_ADMIN_EMAIL` | `senioradmin@registrar.local` | Set to the client's real IT administrator |
| `BOOTSTRAP_ADMIN_PASSWORD` | *(required)* | Seed fails loudly if unset — there is intentionally **no default/fallback password** |
| `BOOTSTRAP_ADMIN_NAME` | `Senior Admin` | Display name |

After signing in as the bootstrap admin, configure the institution through the UI: **ICT → Structure** (campuses, departments/colleges, programs), **ICT → Users** (real staff/student accounts, optional usernames), then terms, windows, subjects, and sections under Admin. See [TEMPLATE.md](./TEMPLATE.md) for the handover checklist.


---

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server (Turbopack) |
| `npm run build` / `npm run start` | Production build / start |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint |
| `npm run db:generate` | Regenerate Prisma client |
| `npm run db:migrate` | Create/apply a dev migration |
| `npm run db:deploy` | Apply migrations (production) |
| `npm run db:seed` | Bootstrap the single SENIOR_ADMIN account (template seed — no datasets) |
| `npm run db:reset` | Reset DB (migrate + seed) — **destructive** |
| `npm run db:studio` | Prisma Studio |
| `npm run retention` | Run retention engine (purges + reports) |
| `npm run verify-backups` | Verify backup artifacts |

Regenerate the Prisma client after any schema change (`npm run db:generate`) **and restart the dev server** — a running Next.js process caches the old client and will reject new fields at runtime.

---

## Project Structure

```
app/                      Next.js App Router (291 pages)
  (auth)/                 Login (email or username), reset, step-up, SSO callbacks
  (protected)/            Authenticated surfaces per persona (my-*, faculty, admin, ict…)
  apply/                  Public admissions application portal
  verify/                 Public credential verification + QR scanner
  api/                    Auth, blob, cron, payments, SCIM, federation, OAI-PMH…
components/
  ui/                     Button, Input, Badge, Table, Sidebar… (design-system base)
  layout/                 App shell, sidebar navigation, user menu
  profile/                Profile manager (username, contacts, emails, socials, avatar)
  id/                     Three.js PSD ID-card generator
  ...                     Feature components per domain
lib/                      Server logic — one folder per domain
  auth/                   Auth.js config, guards, session, username rules, lookup
  governance/             RBAC, scoping, account lifecycle, audit/footprints
  profile/                Profile-manager schemas + actions
  sis/ enrollment/ …      Domain actions (40+ action modules)
  enterprise/ identity/   SSO, SCIM, federation, devices, step-up
workers/                  PSD parsing Web Worker
prisma/                   Schema (248 models), 26 migrations, bootstrap-only seed
messages/                 en.json / fil.json (i18n)
public/                   PWA manifest + service worker, icons
scripts/                  Retention, backup verification, model training, backfills
```

---

## Deployment

1. Click **Deploy with Vercel** (top of this README) or connect the repo in the Vercel Dashboard.
2. Provision **Neon Postgres** — `DATABASE_URL`/`DIRECT_URL` are populated by the marketplace integration.
3. Provision **Vercel Blob** — `BLOB_READ_WRITE_TOKEN` is populated automatically.
4. Set `AUTH_SECRET` (`openssl rand -base64 32`), `NEXTAUTH_URL` to your deployment URL, and `CRON_SECRET`.
5. Run migrations against the production database (`npm run db:deploy`), then bootstrap the first SENIOR_ADMIN (`BOOTSTRAP_ADMIN_PASSWORD=... npm run db:seed`) and configure campuses/departments/programs and real users through ICT → Structure / ICT → Users.
6. Deploy. Health endpoint: `/api/health`.

---

## Security & Compliance

- **Passwords:** bcrypt-hashed; deactivated accounts and `tokenVersion` bumps invalidate live sessions immediately.
- **Authorization:** server-side role + department/campus scope checks on every mutation; ICT technical roles cannot approve grades, read medical records, sign, or issue credentials (separation of duties).
- **Privacy (RA 10173):** read-access logging per student record, DSAR workflows, retention schedules with automated purge, and observer/read-only modes.
- **AI accountability:** predictive analytics are local-only, explainable, and human-approved — see [AI_COMPLIANCE.md](./AI_COMPLIANCE.md).
- **Abuse controls:** rate limiting, step-up authentication for sensitive actions, WebAuthn passkeys, device registration, and Sentry reporting.

---

## Who This Is For

- Philippine HEIs modernizing registrar operations under CHED + DPA requirements
- Developers studying a real-world Next.js 16 / React 19 / Prisma 7 / Three.js codebase beyond tutorial scope
- Institutions that need admissions→alumni lifecycle coverage with governance built in, not bolted on

## License

[MIT](./LICENSE) — the template ships with no institutional datasets; configure your own campuses, departments, programs, and accounts after bootstrapping (see [TEMPLATE.md](./TEMPLATE.md)).

---

*University Registrar — Student Information Management System. Every action leaves a footprint.*
