# Template — Client Handover

This is a **blank template**. It ships with no student, faculty, or staff
records — only one generic main campus and one login account per role.
The client populates everything through the UI.

## First setup

```bash
npm install
npm run db:reset      # drops all data, applies migrations, seeds template accounts
npm run dev           # http://localhost:3000
```

## Default logins (change passwords before go-live)

| Role | Email | Password |
| --- | --- | --- |
| Senior Admin | `senioradmin@registrar.local` | `SeniorAdmin123!` |
| Admin | `admin@registrar.local` | `Admin123!` |
| Registrar | `registrar@registrar.local` | `Registrar123!` |
| Student | `student@registrar.local` | `Student123!` |
| Faculty | `faculty@registrar.local` | `Faculty123!` |

All other role accounts follow the same pattern (`<role>@registrar.local`,
passwords listed in `prisma/seed.ts`). Override any password with
`SEED_*_PASSWORD` env vars before seeding.

## What the client does first (SENIOR_ADMIN only)

1. **ICT → Structure** — add real campuses, departments, programs, subjects.
2. **ICT → Users** — create staff/student accounts, rename accounts, set
   passwords, and grant privileges.
3. Then enroll students and open sections through the normal modules.

## Notes

- "Remove" on Structure rows is a soft delete (`isActive = false`) so
  historical records stay intact; use **Restore** to bring them back.
- Every SENIOR_ADMIN action is written to the audit log.
