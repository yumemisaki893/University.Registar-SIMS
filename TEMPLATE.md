# Template — Client Handover

This is a **blank, client-ready template**. It ships with **no datasets**:
no students, faculty, sections, subjects, campuses, or demo staff accounts.
The only seeded record is one bootstrap `SENIOR_ADMIN` account, which the
client uses to configure everything else through the UI.

## First setup

```bash
npm install
cp .env.example .env.local   # set DATABASE_URL, AUTH_SECRET, and BOOTSTRAP_ADMIN_PASSWORD
npm run db:migrate           # apply migrations (creates empty tables)
npm run db:seed              # creates ONLY the bootstrap SENIOR_ADMIN (no demo data)
npm run dev                  # http://localhost:3000
```

## Bootstrap login (the only seeded account)

| Env var | Default | Notes |
| --- | --- | --- |
| `BOOTSTRAP_ADMIN_EMAIL` | `senioradmin@registrar.local` | Change to the client's real IT admin email |
| `BOOTSTRAP_ADMIN_PASSWORD` | *(none — required)* | Seed fails loudly if unset; there is intentionally no default password |
| `BOOTSTRAP_ADMIN_NAME` | `Senior Admin` | Display name |

## What the client does first (as SENIOR_ADMIN)

1. **ICT → Structure** — add real campuses, departments/colleges, programs, subjects.
2. **ICT → Users** — create staff/student accounts (optionally with a username), and grant roles/scopes.
3. **Admin** — set the active term, enrollment window, subjects/sections, and fee structure.
4. Then enroll students and open sections through the normal modules.

## Notes

- "Remove" on Structure rows is a soft delete (`isActive = false`) so
  historical records stay intact; use **Restore** to bring them back.
- Every SENIOR_ADMIN action is written to the audit log.
- `npm run db:reset` wipes the database and re-applies migrations + the
  bootstrap seed — destructive; do not run it on a live client database.
