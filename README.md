# 🔧 M&R Automotive

_Bilverkstad i Eslöv — Gustavslundsvägen 10, 241 39 Eslöv · mrautomotive.se_

**A full-stack management platform for a small independent Swedish car workshop.**

It combines a public website and booking flow with the daily tools a workshop
needs: customers, vehicles, scheduling, work orders, inventory, quotes, service
protocols, recommendations, audit trails and operational reporting.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-26-5FA04E?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19-4169E1?logo=postgresql&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)
![Status](https://img.shields.io/badge/status-active%20development-f59e0b)

> [!IMPORTANT]
> The project is under active development and is not yet ready for a production
> launch. The core workshop workflows are implemented; final integrations,
> frontend polish and production acceptance remain.

## ✨ What it does

### For customers

- Browse the workshop and its services in Swedish.
- Send a booking request without being promised an unavailable time slot.

### For workshop staff

- Manage customers, vehicles and odometer history.
- Review online requests or create telephone bookings directly.
- Plan work in a mechanic-based calendar with collision protection.
- Run work orders from intake to completion.
- Track articles through an auditable stock ledger and stocktakes.
- Create versioned quotes, permanent service protocols and priced
  arbetskvitton (work receipts) as PDFs.
- Create and manage staff accounts.
- Edit the company details, opening hours and special days shown on the website
  and printed on documents.
- Record service recommendations while keeping the final decision human.
- Search globally and monitor daily work from an admin dashboard.

### Built for real workshop risks

- Role-based access for administrators and mechanics.
- First-party sessions, CSRF protection and rate limits.
- A strict page Content-Security-Policy with a per-request nonce, read-only
  capability-less containers, and a pinned, least-privilege CI with weekly
  dependency audits.
- Optimistic locking where two staff members could overwrite each other.
- Idempotent stock deduction and database-enforced booking exclusions.
- Audit logs, GDPR export/anonymisation and scheduled retention jobs.
- Tested backup/restore, deterministic document checks and load budgets.

## 🏗️ Architecture

```mermaid
flowchart LR
    Browser[Browser] --> Caddy[Caddy<br/>one public origin]
    Caddy --> Web[Next.js 16]
    Caddy -->|/api/*| API[Fastify 5]
    Web -->|server-side requests| API
    API --> DB[(PostgreSQL 19)]
    API --> Files[(PDF storage)]
```

The browser always uses the relative `/api` path. Caddy sends those requests to
the backend and everything else to Next.js, keeping session cookies first-party
and removing the need for CORS.

Shared Zod schemas, domain types and business rules are imported by both apps,
so the frontend and API use the same contract. Money is stored as integer öre,
containers run in UTC, and Swedish local-time conversion happens explicitly.

### Technology

| Area | Stack |
|---|---|
| Frontend | Next.js 16, React 19, Tailwind CSS 4, shadcn/ui, TanStack Query, React Hook Form, Motion |
| Backend | Node.js 26, Fastify 5, Prisma 7, PostgreSQL 19, Zod, Pino |
| Documents | `@react-pdf/renderer`, committed fonts, SHA-256 verification |
| Testing | Vitest, Testcontainers, Playwright, strict type coverage |
| Operations | Docker Compose, Caddy, scheduled jobs, backup and restore scripts |

## 📂 Repository layout

```text
.
├── frontend/       Next.js public site and admin panel
├── backend/        Fastify API, Prisma schema, jobs, PDFs and performance tools
├── shared/         Schemas, types and pure domain rules used by both apps
├── infra/          Docker Compose, Caddy, backup and restore tooling
├── docs/
│   ├── PROJECT_SPEC.md
│   ├── DECISIONS.md
│   └── proposals/
│       └── AI_DIAGNOSTICS_SPEC.md
│
└── CLAUDE.md       Working rules for coding agents and maintainers
```

<a id="phases"></a>

## 🗺️ Phases

The detailed milestone trackers are the source of truth. This table is the
short public overview.

| Phase | Scope | Status |
|---|---|---|
| 0 — Foundation | Monorepo, strict TypeScript, database, Docker and CI | 🚧 In progress — repository settings remain |
| 1 — Core data | Authentication, customers, vehicles and admin shell | ✅ Done |
| 2 — Inventory | Articles, stock ledger and stocktake | ✅ Done |
| 3 — Booking | Public site, requests, calendar and phone bookings | 🚧 In progress |
| 4 — Work | Work orders, stock deduction and dashboard | ✅ Done |
| 5 — Documents | Quotes, service protocols and PDFs | 🚧 In progress |
| 6 — Intelligence | Service rules, partner links and settings | 🚧 In progress |
| 7 — Hardening | Audit, GDPR, scheduled jobs, deployment and restore | ✅ Done |
| 8 — Polish | Admin workflow/design refresh, accessibility, performance and production acceptance | 🚧 In progress |

### Current snapshot

As of **2026-12-30**:

- Backend: **101/104 milestones**, with **14/17 iterations done**. One is
  withdrawn (B10.5). Two are open: branch protection on GitHub (B0) and
  production acceptance on a VPS (B13).
- The registration-number lookup against an external service was **removed on
  2026-12-30** because of its cost. Vehicles are entered by hand; partner links
  are kept. Service rules and advice are postponed.
- Frontend: **78/101 milestones**, with **9/15 iterations done**. Staff
  accounts (F11.2) and the arbetskvitto UI (F14) are built. Six of the
  twelve F13 admin-redesign milestones are complete: its contracts (F13.1), the
  start page (F13.4), the calendar (F13.5), the booking forms (F13.6), the work
  orders (F13.7) and the customer and vehicle pages (F13.8). Its visual system, navigation shell and search are built
  too, but those milestones wait for other tasks.
- **Company details and special days** are edited by an administrator under
  Inställningar → Företagsuppgifter (F11.1, B16). A fresh install still shows
  built-in defaults, including a placeholder organisation number, until the
  real ones are saved there.
- Hardening pass **H3** (2026-12-29) added the page Content-Security-Policy,
  hardened the containers and tightened CI.
- The full backend, frontend and UI/UX audit records are linked under
  [Documentation](#documentation).
- AI-assisted diagnostics is a proposal only and is not part of the implemented
  product or frozen project scope.

<a id="getting-started"></a>

## 🚀 Getting started

### Prerequisites

- Node.js 26 (`.nvmrc` pins the tested version)
- pnpm 12 through Corepack — Node 26 no longer bundles it:
  `npm install --global corepack@0.37.0 && corepack enable`
- Docker with Docker Compose

### First run

```bash
# Windows PowerShell: Copy-Item .env.example .env
cp .env.example .env

# Review the local values, then install dependencies.
# The prepare hook builds shared/ and generates the Prisma client.
pnpm install

# Start PostgreSQL on 127.0.0.1:5433.
docker compose -f infra/docker-compose.dev.yml --env-file .env up -d

# Apply migrations and create the development staff accounts.
pnpm --filter backend prisma:migrate
pnpm --filter backend prisma:seed

# Start the API and frontend in watch mode.
pnpm dev
```

The seed is development-only and idempotent. It creates two administrators
from the `SEED_ADMIN_1_*` and `SEED_ADMIN_2_*` variables in `.env`, so no
name or password is kept in the repository; fill them in before the first
seed. The Playwright suite and the perf harness sign in as the first one.
Placeholder secrets from `.env.example` work in development but are rejected
in production.

Once running:

- Public site and admin panel: <http://localhost:3000>
- Backend: <http://127.0.0.1:3001>
- Health: <http://127.0.0.1:3001/api/health>
- Readiness: <http://127.0.0.1:3001/api/health/ready>

### Upgrading an existing development database

The dev stack runs PostgreSQL 19. A `mr-automotive-postgres-data-dev` volume
created by an earlier major version will not start ("database files are
incompatible with server"). Dump it with the old image, recreate the volume,
and restore:

```bash
# Still on the old image (e.g. postgres:18): dump everything.
docker exec mr-automotive-postgres-dev pg_dumpall -U mr_automotive > dev-dump.sql

# Recreate the volume on PostgreSQL 19.
docker compose -f infra/docker-compose.dev.yml --env-file .env down
docker volume rm mr-automotive-postgres-data-dev
docker compose -f infra/docker-compose.dev.yml --env-file .env up -d --wait

# Restore. "role/database already exists" errors are expected and harmless.
docker exec -i mr-automotive-postgres-dev psql -U mr_automotive -d postgres < dev-dump.sql
```

Without data worth keeping, recreate the volume and run
`prisma:migrate` and `prisma:seed` instead.

### Moving a development database from the old `verkstad` names

Before the rename to M&R Automotive (`docs/DECISIONS.md`, 2026-12-23) the dev
stack was the Compose project `verkstad-dev`: container
`verkstad-postgres-dev`, volume `verkstad-postgres-data-dev`, and Postgres role
and database `verkstad`. The renamed stack does not see that volume, and
Postgres cannot rename its own role inside it, so the data is moved with a
dump. The old container also holds port 5433 while it runs.

```bash
# 1. Dump from the old container while it is the only one on port 5433.
docker compose -f infra/docker-compose.dev.yml --env-file .env down
docker start verkstad-postgres-dev
docker exec verkstad-postgres-dev pg_dump -U verkstad -d verkstad -Fc -f /tmp/dev.dump
docker cp verkstad-postgres-dev:/tmp/dev.dump ./dev-before-rename.dump
docker stop verkstad-postgres-dev

# 2. Copy DATABASE_URL and POSTGRES_USER/PASSWORD/DB from .env.example into
#    .env first, or Compose recreates the old `verkstad` role in the new volume.
docker compose -f infra/docker-compose.dev.yml --env-file .env up -d --wait

# 3. Restore into the new database. --no-owner hands every table to
#    mr_automotive instead of the role that no longer exists.
docker cp ./dev-before-rename.dump mr-automotive-postgres-dev:/tmp/dev.dump
docker exec mr-automotive-postgres-dev pg_restore -U mr_automotive -d mr_automotive --no-owner --no-privileges /tmp/dev.dump

# 4. Add the renamed seed accounts. The old @verkstad.se accounts stay until
#    you deactivate them.
pnpm --filter backend prisma:migrate
pnpm --filter backend prisma:seed
```

Generated PDFs live in `backend/storage` on the host, not in the volume, so
they need no move. Remove `verkstad-postgres-dev` and
`verkstad-postgres-data-dev` only after the new database has been checked.

## 🧰 Useful commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Build `shared` and run all packages in watch mode |
| `pnpm build` | Build the complete workspace |
| `pnpm typecheck` | Type-check every package without emitting files |
| `pnpm lint` | Run ESLint with zero warnings allowed |
| `pnpm test` | Run unit and integration tests |
| `pnpm test:e2e` | Run the Playwright browser suite |
| `pnpm check` | Run type-checking, linting, tests and type coverage |
| `E2E_PORT=3200 pnpm --filter frontend test:e2e` | Run the browser suite against an already-running production build (needed for `e2e/csp.spec.ts`; `pnpm dev` has a looser policy) |
| `E2E_BASE_URL=https://localhost pnpm --filter frontend test:e2e` | Run it against the full Compose stack behind Caddy |
| `pnpm db:migrate` | Create and apply a Prisma migration |
| `pnpm db:studio` | Open Prisma Studio |

## 🚢 Production stack

```bash
docker compose -f infra/docker-compose.yml --project-directory . up -d --build
```

The production composition starts PostgreSQL, a one-shot migration service,
the backend, the frontend and Caddy. Only Caddy publishes ports to the host.
Before deployment, replace all development secrets, set the real `DOMAIN`,
configure persistent storage and choose an off-site backup destination.

The development seed refuses to run in production, so the first
administrator is created once, interactively, on the server. The password is
typed at a prompt with echo off, never passed as an argument:

```bash
docker compose -f infra/docker-compose.yml --project-directory . \
  exec backend node dist/cli/create-admin.js
```

It refuses once an active administrator exists. Every later account — admin
or mechanic — is created by an administrator under **Inställningar →
Personal → Nytt konto**. Locally, the same command is
`pnpm --filter backend user:create-admin`.

```bash
infra/scripts/backup.sh
infra/scripts/restore.sh <db.dump.gz> <storage.tar.gz>
```

The restore path has been exercised end to end, including database records and
byte-identical stored PDFs. Operational details and verification evidence live
in the backend iteration tracker.

## 🧪 Engineering standards

- TypeScript is strict throughout the workspace; explicit `any` is banned.
- CI expects at least **99.5% type coverage**.
- Code, identifiers, commits and developer documentation are English.
- All user-facing product text is Swedish.
- Changes follow Conventional Commits, for example
  `feat(backend): add stock ledger`.
- `pnpm check` should pass before every commit.
- The complete Definition of Done is in `docs/PROJECT_SPEC.md` §10.

<a id="documentation"></a>

## 📚 Documentation

| Document | Purpose |
|---|---|
| [`docs/PROJECT_SPEC.md`](docs/PROJECT_SPEC.md) | Product requirements, domain rules and Definition of Done |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Durable architecture and product decisions with their reasoning |
| [`backend/README.md`](backend/README.md) | Backend architecture, local workflow and engineering conventions |
| [`backend/IMPLEMENTATION_PLAN.md`](backend/IMPLEMENTATION_PLAN.md) | Backend milestones, active work and verification history |
| [`frontend/README.md`](frontend/README.md) | Frontend architecture, routes, design system and local workflow |
| [`frontend/IMPLEMENTATION_PLAN.md`](frontend/IMPLEMENTATION_PLAN.md) | Frontend milestones, active work and acceptance history |
| [`frontend/UI_UX_AUDIT.md`](frontend/UI_UX_AUDIT.md) | Completed cross-cutting UI and UX audit |
| [`frontend/ADMIN_PANEL_REDESIGN.md`](frontend/ADMIN_PANEL_REDESIGN.md) | F13 admin redesign: rationale, screen behavior, colors, contracts, acceptance criteria and what is built so far |
| [`backend/perf/README.md`](backend/perf/README.md) | Dataset, query audit, performance budgets and load harness |
| [`docs/proposals/AI_DIAGNOSTICS_SPEC.md`](docs/proposals/AI_DIAGNOSTICS_SPEC.md) | Proposed, not-yet-approved AI diagnostics feature |
| [`CLAUDE.md`](CLAUDE.md) | Implementation rules for coding agents and maintainers |

---

Built around the realities of a small workshop: phone calls still matter,
stock must reconcile, documents must remain trustworthy, and automation should
support a mechanic's judgement—not replace it. 🚗💨
