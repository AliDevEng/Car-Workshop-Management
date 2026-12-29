# M&R Automotive — Project Specification

**Version:** 1.0
**Status:** Specification frozen for implementation
**Audience:** Claude Code (implementation agent) and the human developer

> This document is the single source of truth for *what* is built and *why*.
> Iteration order and progress tracking live in the
> [root README](../README.md), [backend plan](../backend/IMPLEMENTATION_PLAN.md)
> and [frontend plan](../frontend/IMPLEMENTATION_PLAN.md). If those documents
> ever contradict this one, this
> document wins and the others must be corrected.

---

## 1. Context

### 1.1 The business

A small independent Swedish car workshop (*bilverkstad*): **M&R Automotive**,
Gustavslundsvägen 10, 241 39 Eslöv, at the domain `mrautomotive.se`.

- 2 owner-administrators who also do mechanical work.
- 1 developer (the author) who maintains IT. Beginner-to-intermediate level.
- One physical location. No plans for multi-tenancy.

### 1.2 The problem

Work is currently tracked on paper and in memory. Customers phone in for bookings.
Parts lookups, service intervals and inspection dates are checked manually on
external websites, one tab at a time. Stock levels for consumables (engine oil,
cabin filters) are only known by walking to the shelf.

### 1.3 The goal

One system that covers the whole job lifecycle:

```
Customer books  →  Staff confirms  →  Vehicle + service history looked up
     →  Work order created  →  Quote sent  →  Work performed
     →  Parts consumed from stock  →  Service protocol (PDF) produced
```

Invoicing itself is **out of scope**. The system produces a quote PDF and a
service protocol PDF; the workshop's existing accounting process takes over from
there. This was a deliberate scope cut — accounting integration is the single
biggest source of complexity and regulatory risk, and it is not what the
workshop is missing.

### 1.4 Non-goals (explicit)

These are listed so that no one adds them by accident:

| Non-goal | Reason |
|---|---|
| Invoicing / bookkeeping integration | Handled outside the system |
| Payments online | Not how this workshop sells |
| Multi-tenant SaaS | One workshop; multi-tenancy would distort every model |
| Native mobile apps | Responsive web is enough; the tablet uses a browser |
| Scraping partner websites for data | Violates their terms and breaks constantly (§7.2) |
| Customer accounts / logins | Public booking is anonymous by design (§6.2) |
| Real-time collaboration (websockets) | Two users; polling is sufficient and simpler |

---

## 2. Architecture

### 2.1 Shape

A **pnpm workspace monorepo** with three packages:

```
mr-automotive/
├── frontend/    Next.js 16 (App Router) — public site + admin panel
├── backend/     Fastify 5 + Prisma — REST API, PDF generation, jobs
├── shared/      Zod schemas, domain types, unit helpers — imported by both
└── infra/       Docker Compose, Caddy config, backup scripts
```

**Why a separate backend rather than Next.js full-stack?**
Three reasons specific to this project:

1. PDF generation and scheduled jobs are long-lived server work. Keeping them
   out of the Next.js request lifecycle avoids fighting the framework.
2. The vehicle-data API costs money per call. A separate backend gives one
   single, testable place to enforce caching and rate limits — that boundary is
   worth real money here.
3. The developer wants the backend experience explicitly.

**Why `shared/` matters more than it looks.**
Every request body, every response shape, and every unit conversion is defined
once in `shared/` as a Zod schema, and both sides import it. The frontend cannot
drift from the backend, because a contract change breaks the frontend's type
check at build time. This is the main payoff of TypeScript-everywhere, and it is
lost the moment someone hand-writes a duplicate interface. Do not duplicate
types.

**How `shared/` is consumed — decided here, because guessing costs hours.**
It is built with `tsup` to ESM plus declaration files, and `pnpm dev` runs that
build in watch mode so a change propagates to both consumers immediately.

- The backend imports the **built output**, because Node's `NodeNext` resolution
  and Fastify's ESM handling are far less forgiving than a bundler.
- The frontend adds `transpilePackages: ['shared']` in `next.config.ts`. Next
  does not compile workspace TypeScript by default, and without this the dev
  server fails on the first import with a parse error that names the wrong
  cause.

Both are required. Doing only one produces a workspace that runs in one app and
not the other, which is the single most common way a TypeScript monorepo stalls
on day one.

**Containers run in UTC.** `TZ` is never set to `Europe/Stockholm` in an image.
All conversion is explicit, in application code, through the constant in
`shared/`. A container that happens to be in the right timezone hides every
timezone bug until the day it is deployed somewhere else.

### 2.2 Stack

| Layer | Choice | Version | Why |
|---|---|---|---|
| Runtime | Node.js | 26 LTS (Lithium) | Security support through April 2029; native test runner and fetch |
| Language | TypeScript | 7.0 `tsc`, `strict`; 6.0 API for tooling | Required by brief; `any` is banned (§3). TS 7 ships no compiler API, so `typescript` is aliased to `@typescript/typescript6` for typescript-eslint, `type-coverage`, tsup and Next, while `@typescript/native` provides the 7.0 `tsc` — see the decision log |
| Package manager | pnpm | 12 | Workspaces without hoisting surprises |
| API framework | Fastify | 5 | First-class TS types, schema-driven validation, fast |
| ORM | Prisma | 7 | Generated types, honest migrations, good beginner ergonomics |
| Database | PostgreSQL | 19 | Transactions, `numeric`, `timestamptz`, constraints |
| Validation | Zod | 4.5+ | One schema drives runtime validation *and* static types |
| Zod ↔ Fastify | `fastify-type-provider-zod` | 7+ | Fastify validates and serialises with JSON Schema, **not** Zod. This adapter converts the schemas and types the handlers. Without it, attaching a Zod object to `schema.response` silently does nothing. Version 7 requires Zod 4. |
| Auth | Custom, DB-backed sessions | — | See §5.1; simpler and safer here than JWT |
| Password hashing | argon2id (`@node-rs/argon2`) | — | Current best practice; no native build pain |
| PDF | `@react-pdf/renderer` | — | See §8.3 |
| Logging | Pino | 10 | Structured JSON logs, low overhead |
| Testing | Vitest 5 + Supertest 7 + Playwright 1.65 | — | Unit, API, and E2E respectively |
| Frontend | Next.js (App Router) | 16 | SSR for public SEO, one codebase for two UIs |
| UI | React 19 + Tailwind CSS 4 | — | Known to the developer |
| Components | shadcn/ui | — | Copied into the repo, so fully editable |
| Server state | TanStack Query | 5 | Caching, refetch, optimistic updates in admin |
| Forms | React Hook Form + Zod resolver | — | Reuses `shared/` schemas directly |
| Motion | `motion` (Framer Motion) | 15+ | Public site only (§9.5) |
| Reverse proxy | Caddy | 2 | Automatic HTTPS; same-origin cookies (§5.2) |
| Hosting | Single VPS, Docker Compose | — | ~10 €/month; predictable; no cold starts |

### 2.3 Runtime topology

```
                  ┌──────────── Caddy (:443) ────────────┐
   Internet ─────▶│  /api/*  →  backend:3001             │
                  │  /*      →  frontend:3000            │
                  └──────────────────────────────────────┘
                                  │
                     ┌────────────┴────────────┐
                     ▼                         ▼
                postgres:5432            ./storage (PDF volume)
```

**Everything is served from one origin.** This is not cosmetic. Session cookies
are `SameSite=Lax`; if the frontend were on `app.example.se` and the API on
`api.example.se`, the browser would treat API calls as cross-site and the login
cookie would be dropped in real-world conditions. Routing `/api/*` through the
same host removes that entire class of bug, plus all CORS configuration.

---

## 3. Engineering rules

These are non-negotiable and are enforced by tooling, not by discipline.

### 3.1 The `any` ban

`tsconfig.base.json` (extended by all three packages):

```jsonc
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,   // arr[0] is T | undefined — catches real bugs
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noImplicitReturns": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext"
  }
}
```

One caveat, stated so it is not discovered mid-iteration:
`exactOptionalPropertyTypes` is correct but genuinely abrasive against libraries
that type optional fields as `T | undefined`. Prisma's generated update inputs
are the usual offender. Handle it by building explicit input objects rather than
spreading partials — that is better code anyway. If a specific third-party
boundary makes it untenable, relax the flag for that **package only**, and add a
row to [`DECISIONS.md`](DECISIONS.md). Do not relax it globally and do not
reach for `as` instead.

ESLint, as errors (not warnings):

- `@typescript-eslint/no-explicit-any`
- `@typescript-eslint/no-unsafe-assignment`, `-call`, `-member-access`,
  `-return`, `-argument` — these catch `any` that *leaks in* from untyped
  libraries, which is where it actually comes from. Banning the keyword alone is
  not enough.
- `@typescript-eslint/no-non-null-assertion` — no `!`
- `@typescript-eslint/consistent-type-assertions` with
  `objectLiteralTypeAssertions: "never"` — no `as` on object literals

**The rule that replaces `any`:** all data crossing a system boundary
(HTTP body, env vars, third-party JSON, `JSON.parse`) enters as `unknown` and is
narrowed by `schema.parse()`. There is no other legal way in.

```ts
// Wrong — the compiler is lied to and nothing is checked
const body = req.body as CreateCustomerBody;

// Right — validated at runtime, typed as a consequence
const body = createCustomerSchema.parse(req.body);
```

`type-coverage` runs in CI with `--at-least 99.5` so that unsafe spots become
visible rather than accumulating quietly.

### 3.2 Money

**Money is `number` in integer *öre*. Never a float. Never `Decimal` for money.**

- 349,50 kr is stored and passed as `34950`.
- Prisma type: `Int`. Range is ±21.4 million SEK, far beyond any line item here.
- `shared/money.ts` exposes a branded type so öre cannot be mixed with plain
  numbers: `type Ore = number & { readonly __brand: 'Ore' }`.
- Formatting for display happens **only** in the frontend, via
  `Intl.NumberFormat('sv-SE', { style: 'currency', currency: 'SEK' })`.

Rationale: floats cannot represent 0,10 kr exactly, and a workshop that sums
thirty lines will produce totals that are one öre off and impossible to explain
to a customer. Integers make the arithmetic exact.

### 3.3 VAT (moms) and rounding

- VAT rate is stored **per line**, in basis points: `2500` = 25 %.
  Standard Swedish rate is 25 %; storing it per line means a future change of
  rate does not rewrite history.
- **Stored** prices are excluding VAT, in integer öre (`unitPriceOre`,
  `discountOre`). On a **work order line** staff *enter* them including VAT —
  the figure the customer pays — and the conversion happens in exactly one
  place, `shared/money.ts`:

```
oreExclVat = round(oreInclVat × 10000 / (10000 + vatRateBps)) // half away from zero
```

  *Changed 2026-12-21 (decision log).* The conversion loses at most one öre and
  is not always reversible: 7 öre including 25 % VAT stores 6, which reads back
  as 8. The editor therefore prints the **stored** value's own including-VAT
  figure beneath the field — what the document will say, not what was typed —
  so the öre is visible rather than discovered on a printed receipt. Nothing
  else moves: the article catalogue, every API payload, every stored total and
  every document are excluding VAT as before, and §3.3's line calculation below
  is unchanged.
- A line may carry a **discount in integer öre** (`discountOre`, `≥ 0`),
  subtracted from the line's own subtotal before VAT. It is optional; an omitted
  discount is `0`. A discount larger than the line subtotal is refused at the API
  boundary with a Swedish field error — it is never clamped silently.
- Line calculation, in this exact order:

```
lineSubtotalOre = round(unitPriceOre × quantity)        // half away from zero
lineNetOre      = lineSubtotalOre − discountOre          // integer öre, no rounding
lineVatOre      = round(lineNetOre × vatRateBps / 10000) // half away from zero
lineGrossOre    = lineNetOre + lineVatOre
```

- Document totals are the **sum of already-rounded line values**. Never
  recompute VAT from the document net — the two methods differ by öre and the
  printed document must match its own lines.
- `öresavrundning` (rounding the final total to whole kronor) is a **display-only
  field** on printed documents, stored as `roundingOre` on the document. It never
  feeds back into line values.

This is written down because "sum then round" versus "round then sum" is the
most common accounting bug in systems like this, and the two produce different
PDFs from identical data.

### 3.4 Quantities

- Prisma `Decimal(12, 3)`. Handled in TypeScript with `decimal.js`, never with
  `number`.
- Reason: oil is dispensed in litres (`4.250`), filters in whole pieces. One
  numeric type covers both, and 3 decimals is enough for both.
- Each `Article` has a `unit` enum: `PIECE | LITRE | HOUR | KIT`.
- **Prisma returns `Decimal` objects, not numbers.** They must be serialised as
  **strings** in JSON, never via `Number()`. `shared/` provides
  `decimalToString` / `parseDecimal` and the Zod schemas use `z.string()` with a
  decimal refinement for these fields.

### 3.5 Odometer readings

**Stored as an integer number of kilometres. Displayed in *mil*.**

Swedish workshops speak in *mil* (1 mil = 10 km). The dashboard shows km. If the
unit is not pinned down in one place, someone will eventually store 12 000 when
they meant 120 000, and the service engine will silently recommend nothing.

- DB column: `odometerKm Int`
- `shared/units.ts`: `kmToMil(km): string` and `milToKm(mil): number`
- Every UI input is labelled `mil` and converts on submit. There is no other
  conversion anywhere in the codebase.
- **One display exception, and it converts nothing: the arbetskvitto (§6.7a)
  prints kilometres.** *Added 2026-12-21 (decision log).* That document is read
  by the car's owner against their own instrument cluster, which shows km, so a
  reading in *mil* is one the reader has to convert. Everything else — every
  screen, and the serviceprotokoll — still displays mil. This is a formatting
  choice on one printed surface (`backend/src/pdf/format.ts`'s
  `formatOdometerKm`), **not** a second conversion site: the value is already
  kilometres, and `shared/units.ts` remains the only place km and mil meet. The
  rule that survives unchanged is the one that matters: the stored number is
  always km.
- **No trailing decimal on a whole number of mil.** *Added 2026-12-21 (decision
  log).* `kmToMil` always returns one decimal, which is right — a tenth of a
  mil is a kilometre, the resolution the column stores — but it put a `,0` on
  every reading anyone typed, since readings are whole mil far more often than
  not. The admin screens drop that trailing zero and keep a real decimal
  (`13 700 mil`, `1 234,5 mil`): `frontend/src/lib/format/odometer.ts` for
  display and `frontend/src/lib/form/odometer-input.ts` for the input. A
  display rule, like the km exception above — `shared/units.ts` is untouched
  and the two PDF surfaces keep their own formatters.
- Validation: `1..2_000_000` km. A reading lower than the vehicle's previous
  highest reading is not rejected (clusters get replaced, imports happen) but is
  **flagged** on the work order for a human to confirm.
- **A reading may not be dated in the future.** *Added 2026-09-17 (decision
  log).* `Vehicle.lastKnownOdometerKm` mirrors the newest reading **by
  `readAt`**, not the highest km, so that a back-dated correction cannot
  overwrite the current value — and that is exactly what makes a mistyped year
  permanent: a reading dated 2031 wins against every real reading taken between
  now and 2031, so the cached value and the service engine's km baseline both
  describe a reading that has not happened, and nothing later corrects it
  because nothing later is newer. The tolerance above is about the *number*,
  and was never an argument for an impossible date. A few minutes of clock skew
  is allowed, because a tablet running fast is not the mechanic's mistake.

### 3.6 Time and dates

- All timestamps: PostgreSQL `timestamptz`, stored in UTC.
- All display and all business-hour logic: `Europe/Stockholm`, via
  `date-fns-tz`. The timezone is a constant in `shared/`, not an env var.
- Opening hours are stored as **local wall-clock times** (`08:00`, `17:00`), not
  as UTC offsets. Sweden observes DST; storing `07:00Z` means the workshop
  appears to open an hour early for half the year.
- Pure dates with no time component (inspection due date, date of first
  registration) use a `date` column, not `timestamptz`.

### 3.7 Errors

One error shape for the whole API:

```ts
type ApiError = {
  error: {
    code: string;        // 'VALIDATION_FAILED', 'NOT_FOUND', 'CONFLICT', ...
    message: string;     // Swedish, safe to show a user
    details?: unknown;   // Zod issues, field-level
    requestId: string;   // correlates with the server log line
  };
};
```

- A single Fastify `setErrorHandler` maps a `DomainError` class hierarchy to
  status codes. Handlers throw; they never build error responses inline.
- Unexpected exceptions log at `error` with the stack and return a generic
  Swedish message plus the `requestId`. Stack traces never reach the client.
- The frontend renders `error.message` directly, which is why it is written in
  Swedish on the server.

### 3.8 Testing floor

An iteration is not done until it has tests. Minimum per area:

- **Unit tests** for everything in `shared/` and every pure domain function —
  money, rounding, unit conversion, the service-rule engine, slot availability.
  These are cheap and catch the bugs that matter most.
- **API integration tests** (Vitest + Supertest against a throwaway Postgres via
  Testcontainers or a `_test` database) for every route: happy path,
  validation failure, and authorisation failure.
- **E2E** (Playwright) for exactly three flows, because they are the ones that
  lose money if broken: public booking submission, quote PDF generation, work
  order completion with stock deduction.

Target: 80 % line coverage in `shared/` and `backend/src/domain`. Coverage
elsewhere is not a goal.

---

## 4. Domain model

Prisma schema, described in prose. Field lists are complete for the core
entities; obvious `id`, `createdAt`, `updatedAt` fields are implied everywhere.

### 4.1 Entity overview

```
User ──┐
       ├──▶ AuditLog
Customer ──▶ Vehicle ──▶ VehicleDataSnapshot
   │            │
   │            ├──▶ ServiceRecommendation ──▶ ServiceRule
   │            │
   └──▶ BookingRequest ┄┄▶ Booking ──▶ WorkOrder ──▶ WorkOrderLine ──▶ Article
                                          │                              │
                                          │                              ▼
                                          │                        StockMovement
                                          ├──▶ Quote ──▶ Document (PDF)
                                          ├──▶ ServiceProtocol ──▶ Document (PDF)
                                          └──▶ WorkReceipt ──▶ Document (PDF)

VehicleMake ──▶ VehicleModel        (reference data; no FK from Vehicle — §6.2)
```

`BookingRequest ┄┄▶ Booking` is dashed because the link is optional in both
directions: a request may be rejected, and a booking taken over the telephone
has no request at all (§6.2).

### 4.2 Core entities

**User** — staff only. `email`, `passwordHash`, `name`, `role` (`ADMIN` |
`MECHANIC`), `isActive`. Two rows in practice; the role split exists so that
price lists and user management can be locked down later without a migration.

**Customer** — `type` (`PRIVATE` | `COMPANY`), `name`, `orgNumber?`, `email?`,
`phone`, `address?`, `notes?`, `anonymisedAt?`.
Phone is the required contact channel; email is optional because a real
workshop's customer list is half phone-only.

**Vehicle** — `registrationNumber` (normalised, unique), `registrationNumberDisplay`,
`customerId?`, `make`, `model`, `variant?`, `modelYear?`, `vin?`, `engineCode?`,
`fuelType?`, `firstRegistrationDate?`, `lastInspectionDate?`,
`nextInspectionDueDate?`, `lastKnownOdometerKm?`, `dataFetchedAt?`.

`customerId` is **optional**. A registration number is looked up before anyone
knows whose car it is — on the public start page, for example. Requiring an
owner would force fake customer records.

**Registration number normalisation** (`shared/regnr.ts`, used everywhere,
including the unique index):
- uppercase, strip whitespace and hyphens
- validate `^[A-Z]{3}[0-9]{2}[0-9A-Z]$` — the modern Swedish format allows a
  letter or a digit in the final position. *Corrected 2026-09-17 (decision
  log, H1 finding 16): this used to read `^[A-ZÅÄÖ]{3}[0-9]{2}[0-9A-ZÅÄÖ]$`,
  but a standard Swedish plate never carries Å, Ä or Ö — the code
  (`shared/regnr.ts`'s `STANDARD_PATTERN`) never accepted them either. The
  spec had the error, not the code; corrected here to match what ships.*
- store both the normalised form (for lookup) and a display form (`ABC 12D`)
- personalised plates and imports exist: if validation fails, allow the value
  with a `isNonStandardPlate` flag rather than blocking the booking — this is
  exactly the escape hatch a plate that happens to contain Å/Ä/Ö would take

**Article** — `sku` (unique), `name`, `description?`, `unit`, `salesPriceOre`,
`purchasePriceOre?`, `vatRateBps` (default 2500), `stockQuantity` (Decimal),
`minimumQuantity` (Decimal), `location?` (shelf), `oeNumbers` (String[]),
`isActive`.

`oeNumbers` is what makes the partner-link buttons useful (§7.2).

**StockMovement** — `articleId`, `type` (`PURCHASE` | `CONSUMPTION` |
`ADJUSTMENT` | `STOCKTAKE` | `RETURN`), `quantity` (signed Decimal),
`balanceAfter` (Decimal), `workOrderId?`, `userId`, `note?`, `occurredAt`.

**The ledger is the truth; `Article.stockQuantity` is a cache.** Every mutation
writes a movement and updates the cached balance **inside the same
transaction**, with the article row locked (`SELECT ... FOR UPDATE`). Reading a
balance is then a single cheap column read, but "why did the oil run out?" is
always answerable. A nightly job re-derives balances from the ledger and logs
any drift, which is how a bug in this area gets noticed in days rather than
months.

**BookingRequest** — `regNr?`, `customerName`, `phone`, `email?`,
`requestedDate?`, `requestedTimeOfDay?` (`MORNING` | `AFTERNOON` | `ANY`),
`serviceTypeIds`, `message?`, `status` (`PENDING` | `CONFIRMED` | `REJECTED` |
`SPAM`), `sourceIpHash`, `submittedAt`, `handledByUserId?`, `handledAt?`.

**Booking** — `bookingRequestId?`, `vehicleId?`, `customerId`, `startsAt`,
`endsAt`, `assignedUserId?`, `status` (`SCHEDULED` | `IN_PROGRESS` | `DONE` |
`CANCELLED` | `NO_SHOW`), `note?`.

The split between request and booking is deliberate and covered in §6.2.
`bookingRequestId` is **optional**, and that is load-bearing: a booking taken
over the telephone has no request behind it, and inventing one to satisfy the
column would corrupt the inbox count the two owners rely on (§6.2).

**VehicleMake** — `name` (unique), `sortOrder`, `isActive`.
**VehicleModel** — `makeId`, `name`, `sortOrder`, `isActive`, unique on
`(makeId, name)`. *Added 2026-09-23 (decision log).*

The browsable catalogue behind the booking form's two dropdowns. **Reference
data, not a constraint** — `Vehicle.make` and `Vehicle.model` carry no foreign
key to these rows, for the reason §6.2 gives. Seeded by its migration rather
than by `prisma/seed.ts`, which refuses to run against production, and read-only
over the API.

**WorkOrder** — `number` (human-readable, sequential, see §4.4), `bookingId?`,
`vehicleId`, `customerId`, `status` (`DRAFT` | `IN_PROGRESS` | `AWAITING_PARTS`
| `READY_FOR_PICKUP` | `COMPLETED` | `CANCELLED`), `odometerKmIn?`,
`odometerKmOut?`, `assignedUserId?`, `description`, `internalNote?`,
`completedAt?`, `version` (Int, optimistic lock).

**WorkOrderLine** — `workOrderId`, `sortOrder`, `type` (`LABOUR` | `PART` |
`FEE`), `articleId?`, `description` (snapshot), `quantity` (Decimal),
`unit`, `unitPriceOre` (snapshot), `discountOre` (Int öre, default 0),
`vatRateBps` (snapshot), `stockDeducted` (Boolean).

`discountOre` is a per-line discount in whole öre (§3.3), deducted from the
line's subtotal before VAT. It lives here, on the line, so the order's own
totals, any quote and the arbetskvitto (§6.7a) all derive from the one
`calculateLine`.

**Lines snapshot the article's name, price, unit and VAT rate at the moment they
are added.** They do not join to the live article for display. If oil goes up
30 kr next month, a quote printed today must still print today's price. This is
the difference between a system a customer can trust and one that quietly
rewrites history.

**Quote** — `workOrderId`, `number`, `status` (`DRAFT` | `SENT` | `ACCEPTED` |
`DECLINED` | `EXPIRED`), `validUntil`, `netOre`, `vatOre`, `grossOre`,
`roundingOre`, `documentId?`, `sentAt?`, `respondedAt?`.

**ServiceProtocol** — `workOrderId`, `number?`, `revision`,
`supersedesProtocolId?`, `performedAt`, `odometerKm`, `performedByUserId`,
`checklistTemplateId?`, `checklistJson`, `nextServiceDueKm?`,
`nextServiceDueDate?`, `notes?`, `documentId?`, `finalisedAt?`.

**Corrected by B8 (2026-09-12).** `workOrderId` is no longer bare-unique, and
`number`/`documentId` gained a `?`: §4.4 assigns a number when a document is
finalised, and B8.2/B8.4 split *creating* a protocol from *finalising* it —
the same two-step shape B7.3/B7.4 already gave `Quote`, which needs both
fields nullable in between. `revision` and `supersedesProtocolId` are new,
for the same reason `Quote` has them: §6.7 requires "corrections produce a
new, clearly numbered document", which needs more than one `ServiceProtocol`
row per work order to be possible at all — the one-protocol-per-order reading
of the original `workOrderId` unique index could not coexist with that
sentence. `checklistTemplateId` is traceability only, mirroring
`WorkOrderLine.articleId` — the checklist itself is still copied, never
referenced (§6.7). `notes` holds this section's "free-text notes", which the
original field list had nowhere for.

**WorkReceipt** (*arbetskvitto*) — `workOrderId`, `number?`, `revision`,
`supersedesWorkReceiptId?`, `status` (`DRAFT` | `FINALISED`), snapshotted priced
lines (each with `discountOre`), `netOre`, `vatOre`, `grossOre`, `roundingOre`,
`performedOn` (`date`), `odometerKm`, `otherInfo?`, `nextServiceDueKm?`,
`nextServiceDueDate?`, `performedByUserId`, `documentId?`, `finalisedAt?`.

*`performedOn` and `odometerKm` added 2026-12-21 (decision log).* The date is
**chosen by the person issuing the receipt** and defaults to today, because a
job finished on Friday is often written up on Monday and the document has to say
Friday. It is a `date` and not a `timestamptz` for the reason §3.6 gives: a
receipt states a day, and an instant sliced to a day states it in UTC — the
previous day, for every job finished after 23:00 Swedish winter time. A date in
the future is refused, for the reason §3.5 gives about a reading dated 2031;
back-dating is the whole point and is not otherwise bounded.
`odometerKm` is **required** — the
receipt doubles as the service record the next workshop reads the mileage off
(§6.7a) — and is printed in km (§3.5).

The combined, priced document handed to the customer after completion (§6.7a).
It is the priced counterpart of the money-free `ServiceProtocol`, and it follows
the same two-step shape as a `Quote`: created as a `DRAFT` from a `COMPLETED`
work order's current lines (snapshotted, §4.2's rule), then finalised — which
spends the §4.4 `AK-` number, renders the PDF, writes the `Document` and makes
the record immutable. A correction is a new revision pointing back at the one it
replaces, exactly as §6.7 requires of a protocol. It records **no payment**: it
is not a kassaregister receipt (§1.4), and nothing about it claims to be.

**Document** — `type` (`QUOTE` | `SERVICE_PROTOCOL` | `WORK_RECEIPT`), `number`,
`filePath`, `fileHashSha256`, `sizeBytes`, `payloadJson`, `generatedAt`,
`generatedByUserId`.

`payloadJson` stores the exact data the PDF was rendered from, so that three
years later the document's content can be reconstructed and explained even if
the template has changed since. `fileHashSha256` proves the **stored** file has
not been altered; the stored file is the authoritative record and is backed up
as such. Whether a regeneration is byte-identical is a separate question,
settled by the spike in B0.10 — see §8.3. Without `payloadJson`, a template
change silently rewrites the past.

**ServiceRule** — `make`, `model?`, `engineCode?`, `modelYearFrom?`,
`modelYearTo?`, `serviceType` (`SERVICE_A` | `SERVICE_B` | `MAJOR_SERVICE` |
`TIMING_BELT` | `BRAKE_FLUID` | `AC_SERVICE` | `OTHER`), `intervalKm?`,
`intervalMonths?`, `note?`, `sourceNote`, `createdByUserId`, `isActive`.

`sourceNote` is mandatory free text — "Volvo servicehäfte 2019", "verkstadens
erfarenhet". §7.3 explains why this field is a legal safeguard, not paperwork.

**ServiceRecommendation** — `vehicleId`, `serviceRuleId`, `ruleSnapshotJson`,
`serviceType`, `dueKm?`, `dueDate?`, `severity` (`OVERDUE` | `DUE_SOON` |
`UPCOMING`), `status` (`SUGGESTED` | `ACCEPTED` | `DISMISSED`),
`decidedByUserId?`, `decidedAt?`.

**Session** — `id` (256-bit random), `userId`, `expiresAt`, `lastSeenAt`,
`ipHash`, `userAgent`. See §5.1.

**OdometerReading** — `vehicleId`, `km`, `readAt`, `source` (`WORK_ORDER_IN` |
`WORK_ORDER_OUT` | `MANUAL` | `EXTERNAL`), `userId?`, `workOrderId?`. Kept
separate from `Vehicle.lastKnownOdometerKm` so the history — and therefore the
service engine's baseline — survives a correction.

**ChecklistTemplate** — `serviceType`, `name`, `itemsJson`, `isActive`,
`version`. Copied into each protocol rather than referenced (§6.7).

**IdempotencyKey** — `key` (unique), `userId`, `endpoint`, `requestHash`,
`responseJson`, `statusCode`, `createdAt`. Required by §8.1; a replay with a
matching key and request hash returns the stored response, and a matching key
with a *different* request hash is a `409`, because that means a bug rather
than a retry. Rows older than 24 hours are removed by the hourly cleanup job.

**AuditLog** — `userId?`, `action`, `entityType`, `entityId`, `beforeJson?`,
`afterJson?`, `ipHash?`, `at`. Written for every mutation of money, stock,
status, service rules and personal data. Append-only; no update or delete route
exists.

**PartnerLink** — `name`, `urlTemplate`, `placeholderType` (`REGNR` |
`ARTICLE_NUMBER` | `FREE_TEXT`), `iconKey?`, `sortOrder`, `isActive`.
Configured through the admin UI (§7.2).

**VehicleDataCallCounter** — `key` (`staff` | `public`, primary key),
`windowStartsAt`, `count`. The running count behind §7.1's two daily ceilings:
a rolling 24-hour window per key, incremented by one atomic upsert. The limits
themselves stay in `Setting`. *Added 2026-10-01 (decision log, H1.13):* a count
in process memory let every restart refill a budget denominated in real money.

**Setting** — key/value store for workshop name, address, org number, phone
numbers, opening hours, special days (§6.9), default hourly rate, quote validity
days. Typed accessors in
`backend/src/config/settings.ts`; no raw string lookups in feature code.

### 4.3 Deletion policy

Nothing that has appeared on a document is ever hard-deleted. Customers,
vehicles, articles and work orders use `isActive` / status transitions. Only
`DRAFT` work orders and `PENDING` booking requests can be removed outright.

### 4.4 Document numbering

Format: `AO-2026-0001`, `OF-2026-0001`, `SP-2026-0001`, `AK-2026-0001`
(arbetsorder, offert, serviceprotokoll, arbetskvitto), resetting each calendar
year.

Generated by a Postgres sequence per type per year inside the creating
transaction — **not** by `SELECT MAX(number) + 1`, which produces duplicates the
first time two people click at once. Numbers are assigned when the document is
finalised, not when the draft is created, so that abandoned drafts do not leave
gaps.

---

## 5. Security

### 5.1 Authentication

Session-based, not JWT.

- `POST /api/auth/login` — argon2id verify, then create a `Session` row
  (`id` = 256-bit random, `userId`, `expiresAt`, `lastSeenAt`, `ipHash`,
  `userAgent`).
- Cookie: `httpOnly`, `secure`, `sameSite: 'lax'`, `path: '/'`,
  30-day expiry, sliding on activity.
- `POST /api/auth/logout` deletes the row.

Why sessions: an admin who is dismissed must lose access *now*. A JWT stays
valid until it expires, and building a revocation list means building a session
table anyway with more moving parts. Two users, one server — sessions are
strictly simpler and strictly safer here.

Login is rate-limited to 5 attempts per 15 minutes, keyed on email **and** IP,
with a constant-time response so a failed lookup and a wrong password are
indistinguishable.

### 5.2 CSRF

Cookie auth means CSRF must be handled explicitly.

- Double-submit token: a non-`httpOnly` `csrfToken` cookie plus a matching
  `X-CSRF-Token` header on every `POST`/`PATCH`/`PUT`/`DELETE`.
- The token is **an HMAC of the session id**, not a free-floating random value.
  Comparing a cookie to a header only proves the two match; binding the token to
  the session also proves it belongs to *this* session, which closes the
  session-fixation variant of the attack.
- Enforced by one global Fastify `preHandler`, allow-listing only
  `POST /api/public/booking-requests` (unauthenticated by definition, protected
  instead by §6.2's measures).
- `SameSite=Lax` is a second layer, not the only one — which is exactly why the
  same-origin proxy in §2.3 is required rather than optional.
- **Because the token is derived from the session id, anything that rotates the
  session id must reissue the CSRF cookie in the same response.** The session id
  is rotated on login and on password change, which is correct — a session
  fixed before authentication must not survive it. Forgetting the reissue
  produces a user who is logged in and cannot save anything, and the error looks
  like a permissions bug rather than a cookie bug. A test covers the password
  change path specifically.

### 5.3 Authorisation

- Every route declares its requirement: `public`, `authenticated`, or
  `role: 'ADMIN'`.
- The default is `authenticated`. A route with no declaration fails to
  register — a startup assertion enumerates all registered routes and throws if
  any lacks an auth declaration. Forgetting is not possible.
- `ADMIN`-only: user management, price changes on articles, service rules,
  partner links, settings, stock adjustments other than consumption.

### 5.4 Other baseline measures

- `@fastify/helmet` for security headers on **API responses only**. The
  Content-Security-Policy that actually protects users is the one on HTML
  documents, and those are served by Next.js — so the page CSP is set by the
  frontend's request proxy, with a per-request nonce for Next's own scripts
  (not `next.config.ts` `headers()`, which cannot carry a per-request value).
  Setting a strict CSP in Fastify and assuming the site is covered is a common
  and completely ineffective mistake here. *Built 2026-12-29 (decision log).*
  The policy is one pure function (`frontend/src/lib/security/csp.ts`) applied
  by `frontend/src/proxy.ts`. Production allows no `'unsafe-inline'` and no
  `'unsafe-eval'` for scripts, `frame-ancestors 'none'`, `object-src 'none'`
  and `connect-src 'self'`. **A nonce means no page is prerendered:** the root
  layout reads the request headers so every route renders per request, and a
  new route must not opt back into static rendering. Third-party code that
  injects a `<style>` without a nonce is allowed by SHA-256 hash, never by
  `'unsafe-inline'`, and a test fails when the text changes; a component that
  *accepts* a nonce (Radix `Select.Viewport`) is given it with
  `readPageNonce()`. The proxy runs for prefetch requests too: skipping them
  keys the policy on headers the client chooses. The policy is verified
  against a **production build** (`e2e/csp.spec.ts`), not `pnpm dev`, and a
  check must *open* what it covers — a closed select or dialog renders no
  `<style>`.
- Global rate limit (`@fastify/rate-limit`) plus tighter per-route limits on
  public endpoints.
- Request body size capped at 1 MB (no uploads in v1).
- All queries go through Prisma; no raw SQL except the numbering sequence and
  the nightly reconciliation, both parameterised.
- Secrets from environment only, validated by a Zod schema at boot. **The
  process refuses to start** if anything is missing or malformed, rather than
  failing at 02:00 on the first PDF.
- Dependencies pinned via lockfile; `pnpm audit` in CI.
  *Extended 2026-12-29 (decision log).* The audit also runs weekly on a
  schedule (`.github/workflows/audit.yml`), because an advisory against
  unchanged code is published on days nobody pushes. Dependabot
  (`.github/dependabot.yml`) opens update pull requests for npm, GitHub
  Actions, Docker and Compose; nothing auto-merges. CI runs with
  `permissions: contents: read`, and every action is pinned to a commit SHA
  with its release in a comment — a tag is a pointer its owner can move.
- **Container hardening.** *Added 2026-12-29 (decision log).* The backend,
  frontend and Caddy containers run with a read-only root filesystem, every
  Linux capability dropped (Caddy keeps `NET_BIND_SERVICE` only) and
  `no-new-privileges`, in `infra/docker-compose.yml`. A new runtime write path
  must be named there as a `tmpfs` or a volume; writing anywhere else fails
  with `Read-only file system`, by design. Postgres is excluded: its image
  starts as root to fix data-directory ownership and publishes no port.

### 5.5 GDPR

The workshop is the data controller; this system must not make that harder.

- **Vehicle data is fetched without owner information.** The provider (§7.1) is
  configured for technical data only. This is both cheaper and a genuine
  reduction in personal-data scope.
- **Data minimisation:** the public booking form collects name, phone, optional
  email, registration number and a free-text message. Nothing else.
- **Retention:** a scheduled job anonymises `BookingRequest` rows with status
  `REJECTED` or `SPAM` after 90 days, and customers with no work order in
  36 months.
- **The erasure conflict, handled explicitly:** a customer may request deletion,
  but the workshop must retain accounting-relevant records for seven years under
  Swedish bookkeeping rules. The system therefore **anonymises** rather than
  deletes: `Customer.name` becomes `Raderad kund`, contact fields are nulled,
  `anonymisedAt` is set, and work orders, quotes, arbetskvitton (§6.7a) and
  protocols remain intact with their historical snapshots. This is the correct
  behaviour and it must not be "fixed" into a hard delete later.
- **Erasure reaches the customer's `BookingRequest` rows too.** *Clarified
  2026-09-17 (decision log).* The export endpoint below already treats
  "everything held about one person" as the unit, and erasure has to mean the
  same set: a request carries the name, telephone number, e-mail address and a
  free-text message. The retention rule above is not a substitute — it only
  ever looks at `REJECTED`/`SPAM` rows, and every request belonging to someone
  who actually became a customer is `CONFIRMED`. A request is matched through
  its `Booking`, never by name or number: a *pending* request from a stranger
  who happens to share both is not theirs, and guessing would erase someone
  else's.
- `sourceIpHash` stores a salted SHA-256, never a raw IP.
- An export endpoint returns everything held about one customer as JSON.
  **Every document type belongs in it.** *Clarified 2026-12-21 (decision log).*
  B15 added the arbetskvitto and the export did not learn about it, which is a
  subject-access request quietly answered short — the omission is invisible
  precisely because the response still validates. A new document type is not
  finished until `customerExportSchema` names it.

---

## 6. Features

### 6.1 Public website

Pages, all server-rendered, all copy in Swedish:

| Route | Purpose |
|---|---|
| `/` | Start page with the registration-number hero (below) |
| `/tjanster` | Services offered, priced where sensible |
| `/tjanster/[slug]` | Detail page per service — the SEO surface |
| `/boka` | Booking request form |
| `/boka/tack` | Confirmation |
| `/om-oss` | About the workshop and the two owners |
| `/kontakt` | Address, map, opening hours, phone and WhatsApp |
| `/integritetspolicy` | Privacy policy (required by §5.5) |

**The hero is a registration-number lookup, not a stock photo.**
A visitor types their registration number and immediately sees the make and
model, when the car was last inspected, when it is next due, and which services
this workshop suggests for it. Then: *"Boka tid"*, pre-filled.

This is the most characteristic thing the business can show, it answers the
question the visitor actually has, and it reuses machinery built for the admin
side. It is also the single most expensive feature to run, so:

- results are cached server-side for 30 days per registration number, and the
  cache is consulted **before** any spending decision is made — a cached hit is
  served even when every limit below has been reached
- rate-limited to 5 lookups per IP per hour
- the same HMAC-signed form token used by the booking form (§6.2) is required.
  IP rate limiting alone is not a spending control: a bot rotating addresses
  defeats it in minutes, and the bill is real money. The token costs a legitimate
  visitor nothing and stops the trivial attack
- **two separate daily ceilings**, both from `Setting`: one for public lookups
  and one for staff. A public ceiling shared with staff means an attacker can
  stop the workshop from working, which turns a cost problem into an outage
- above the public ceiling the hero degrades to cache-only and, failing that, to
  a plain booking form with an honest message
- the lookup is **not** performed during SSR — it is an explicit user action, so
  a crawler cannot spend the workshop's API budget

SEO baseline: per-page metadata, `LocalBusiness` and `Service` JSON-LD,
`sitemap.ts`, `robots.ts`, real `<h1>` structure, and an OG image. For a
workshop competing on "bilverkstad + ortnamn", this matters more than any
animation.

### 6.2 Booking

**Public submission creates a request, never a booking.** The two owners decide
what actually goes in the calendar. This avoids the entire class of problems
around double-booking, bay availability, and jobs whose real duration is unknown
until the car is on the lift.

**Staff create bookings directly.** *Added 2026-09-23 (decision log).* The rule
above governs the public form and is unchanged. It was, however, the only
documented route into the calendar — and §1.2 says plainly that customers phone
in, which makes the telephone the commonest case in this workshop, not an edge
one. `POST /api/bookings` is therefore the staff-side path that rule always
assumed existed. It writes no `BookingRequest`: the inbox is the record of what
arrived from the website, and manufacturing a row there to describe a phone
call would make its unhandled count meaningless.

What it requires is decided by the columns, not by preference:

- **A time.** A calendar entry without one is not a booking.
- **A customer** — an existing record, or a name and a telephone number.
  `Booking.customerId` is `NOT NULL` because the calendar is a promise to a
  person, and `phone` is the required contact channel (§4.2). A caller has a
  number by definition.
- **The car is optional, and so is every field describing it.** A customer who
  has not read their plate off the key ring still gets a time. When a car *is*
  given, only the registration number is required — it is the column the unique
  index lives on — and an absent make or model takes the same `Okänt fabrikat`
  / `Okänd modell` placeholders a confirmed public request already uses.

A known telephone number reuses the customer already on file, and a known plate
reuses the vehicle (§8.2, §6.3) — a returning caller must not become a second
row. Where that existing vehicle still carries the placeholders above, a make
or model supplied now **fills them in**; a value a human has already entered is
never overwritten, because correcting one is a decision for the vehicle page.

The two paths differ in exactly one judgement, and deliberately: confirmation
treats a registration number it cannot parse as *no car*, because a stranger's
typo must never make a request permanently unconfirmable, while the staff path
rejects it with a field error, because there the typo is the staff member's own
and they are looking at the form.

**A make/model catalogue exists to make that fast.** The fourteen makes most
common in the Swedish car park, with eight models each, browsable as two
dropdowns.
It is **reference data, not a constraint**: `Vehicle.make` and `Vehicle.model`
remain free text with no foreign key to it, and both dropdowns offer a
free-text alternative. Blocking a booking over an unlisted model would be the
same mistake this section refuses to make about plate formats. For the same
reason the catalogue contains no "Övrigt" row — that value would be stored
verbatim as a make — and it is read-only over the API: adding a make is a
migration, which is the right weight for a list the whole workshop picks from.

Anti-spam, layered, because an anonymous public form will be found by bots:

1. Honeypot field, hidden with CSS, must be empty.
2. Time trap — a signed timestamp issued with the form; submissions faster than
   3 seconds or older than 2 hours are rejected.
3. Rate limit: 3 submissions per IP per hour, 20 per day globally.
4. A basic content heuristic (URLs in the message, Cyrillic/CJK in a Swedish
   name field) flags rather than blocks, setting status `SPAM` for review.

Deliberately **not** used: a CAPTCHA. It costs real customers, and for a
workshop receiving a handful of requests a day the above is sufficient. Revisit
only if spam actually arrives.

Staff side:
- Inbox of pending requests with an unhandled count in the navigation.
- Confirming opens a pre-filled dialog: pick date, time, duration, mechanic.
- Conflict check runs **inside the transaction** that inserts the booking,
  against a Postgres exclusion constraint on overlapping ranges per mechanic.
  Checking before insert and hoping is a race condition; a constraint is not.
- Week and day calendar views, drag to reschedule, colour-coded by status.

### 6.3 Customers and vehicles

- Search across name, phone, registration number and article SKU from one field
  in the top bar, debounced, keyboard-navigable. Staff live in this box.
  **Planned F13 extension (2026-09-23):** also find work orders and quotes by
  exact/prefix document number, returning authorized, bounded results with the
  parent identity needed for existing detail routes. This requires shared/backend
  contract work; it is not implemented by searching a downloaded browser list.
- A customer can own several vehicles; a vehicle's owner can change without
  losing service history, because history hangs off the vehicle.
- The vehicle page is the system's centrepiece: technical data, inspection
  dates, complete work order history, service recommendations, partner-link
  buttons, and the odometer trend.

### 6.4 Inventory

Full CRUD over articles, plus:

- Stock movements listed per article with who, when and why.
- Stocktake mode: enter counted quantity, the system writes the correcting
  `STOCKTAKE` movement and shows the discrepancy.
- Low-stock view driven by `minimumQuantity`, exportable as a purchase list.
- Adding a `PART` line to a work order does **not** deduct stock. Deduction
  happens once, when the work order moves to `COMPLETED`, guarded by the
  `stockDeducted` flag on the line so that a re-run cannot double-deduct.
  Reverting a completed order writes compensating `RETURN` movements rather than
  deleting the originals.

Stock is allowed to go negative, with a warning. Blocking a mechanic from
finishing a job because the count is wrong is worse than an inaccurate count.

### 6.5 Work orders

The mechanic's main screen, and the one that must work on a tablet with dirty
hands: large tap targets, high contrast, no hover-dependent controls.

- Lines of three kinds: `LABOUR` (hours × rate), `PART` (from article or
  free-text), `FEE`.
- Live totals excluding and including VAT.
- Status transitions are a state machine defined in `shared/`, not scattered
  `if` statements. Illegal transitions are rejected by the API, not merely
  hidden in the UI.
- **Optimistic locking:** `PATCH` sends the `version` it read; a mismatch
  returns `409` and the UI offers to reload. With two people and one shared
  tablet, silent last-write-wins would eventually delete someone's work.
- **What `version` covers, stated so it is not applied too widely.** The check
  guards **work order header fields and status transitions only**. Line
  operations are separate rows and are not version-checked, because two
  mechanics adding different lines to the same job is normal, correct behaviour
  and must not fail. Line writes *do* bump the parent `version`, so a stale
  header edit is still caught; the client refetches lines and totals after every
  line mutation rather than sending a version with it. Version-checking line
  operations instead produces constant false conflicts, which trains people to
  click through the warning — and then the real conflict is ignored too.
- Completion requires: an out-odometer reading, at least one line, and a
  confirmation dialog. It triggers stock deduction and unlocks protocol
  generation.
- **A `DRAFT` may be completed directly, without passing through
  `IN_PROGRESS`.** *Changed 2026-12-21 (decision log).* A one-mechanic workshop
  writes the order up when the job is already done, and `IN_PROGRESS` was a
  step with nothing in it. Completion's own requirements are unchanged — the
  out-odometer, the lines, the confirmation and the single stock deduction all
  still apply, whichever status the order comes from. `IN_PROGRESS` remains a
  legal status and the only route to `AWAITING_PARTS` and `READY_FOR_PICKUP`,
  which are for jobs that genuinely wait; it is simply no longer compulsory.
- **A `COMPLETED` or `CANCELLED` order is locked, and the API enforces it.**
  *Clarified 2026-09-28 (decision log).* Lines, description, odometer readings
  and the assigned mechanic are refused with `409`; reopening a completed order
  is the way to correct it. The internal note stays writable — it is the
  workshop's own record and appears on no document.

### 6.6 Quotes

- Generated from the work order's lines; editable before sending.
- Snapshot on send: a `Document` is written and the quote becomes immutable.
  Changing it afterwards creates a **new version**, so what the customer
  received always still exists.
- **A validity date may not already have passed** when it is chosen, and a
  draft whose date has passed cannot be sent until it is given a new one.
  *Clarified 2026-09-28 (decision log).* A sent quote past its date can still
  be answered until the expiry sweep runs.
- Sent as a downloadable PDF, given by hand or attached to an email the staff
  member sends themselves. No email infrastructure in v1 (§1.4).

### 6.7 Service protocol

The deliverable the workshop hands over with the keys.

- Generated after completion. Contains: workshop details, customer, vehicle
  with registration number and VIN, odometer, date, mechanic, every line
  performed, parts fitted with article numbers, a checklist, free-text notes,
  and the next recommended service in both km and date.
- The checklist is configurable per service type in settings, stored as
  `checklistJson` with its answers — so old protocols keep the checklist that
  existed then.
- **One standard checklist, not a choice made per protocol.** *Added 2026-12-21
  (decision log).* The workshop runs the same seven-point check on every job, so
  the protocol screen no longer asks which template to use: it starts from
  `STANDARD_CHECKLIST_TEMPLATE_ID` (`shared/schemas/service-protocol.ts`),
  inserted by migration `20261221120000_standard_checklist`. The template
  *table* stays — `checklistTemplateId` still records which list a protocol was
  copied from, several templates remain legal, and a future settings screen can
  edit or add them without a schema change. What changed is the default path
  through the screen, not the model.
- Names the mechanic who did the work: the **work order's assigned mechanic**,
  falling back to whoever wrote the protocol when nobody is assigned. *Amended
  2026-12-21 (decision log).* `performedByUserId` used to be taken from the
  session, which named the administrator who typed it up rather than the person
  who held the spanner — and the work order already records the answer.
- Once finalised it is immutable. Corrections produce a new, clearly numbered
  document.

### 6.7a Arbetskvitto (priced work receipt)

The document most customers actually receive. Where the service protocol (§6.7)
is the technical, money-free handover for a full service, the *arbetskvitto* is
the priced record of the work done, and it doubles as the protocol's practical
stand-in for the many jobs that do not need a formal checklist.

- Generated from a **completed** work order, snapshotting its lines (§4.2's
  snapshot rule — a later price change never rewrites a handed-over document).
- Shows, per line: description, article/service number, unit, quantity, unit
  price, **discount (rabatt) in kronor** and the line's amount excluding VAT.
  Then: total excluding VAT, **VAT at 25 %** (summarised per rate),
  öresavrundning and the **amount to pay including VAT**.
- Carries a free-text *övrig info* field for recommendations and remarks, and an
  optional next recommended service in km and date.
- Names the **date the work was performed**, chosen freely by whoever issues the
  receipt (§4.2) — not the day the document happens to be created.
- Names the **odometer reading, in kilometres, and requires one** (§3.5, §4.2).
  The next recommended service is printed in km here too: one document, one
  unit.
- Names the mechanic by **first name only**. The full name stays in the record
  (`performedByUserId`, and the rendered payload); only the print is shortened.
  *Who* is named is the work order's assigned mechanic, falling back to the
  issuer when nobody is assigned — the same rule as §6.7, amended on the same
  day and for the same reason: an administrator printing the paperwork for
  somebody else's job is the normal division of work here.
- Carries the workshop's red as a **scoped accent** — title, section headings,
  rules, the table head and the amount-to-pay row — so the document a customer
  takes home is recognisably the workshop's. Figures and body text stay black,
  so a photocopy loses the colour and keeps the content. *Added 2026-12-21
  (decision log).* **The serviceprotokoll (§6.7) carries the same accent**;
  both are handed to a customer about work that has been done, and two
  documents from one visit must not look like two workshops. *Amended
  2026-12-21.* The offert stays neutral: it is a priced proposal, not a
  handover.
- **Deliberately carries no labour-time breakdown** — a performed service is one
  priced line, not an hours×rate calculation on the customer's copy.
- Both administrators and mechanics may create one (`authenticated`, not
  `ADMIN`-only).
- Two-step like a quote: a `DRAFT` is editable, then finalising spends the `AK-`
  number (§4.4), renders the PDF and freezes the record. A correction is a new,
  clearly numbered revision, never an edit of the issued document.
- It is **not** a kassaregister receipt and records no payment (§1.4); the
  workshop's accounting process still issues the formal receipt or invoice.

All three documents — offert, serviceprotokoll and arbetskvitto — carry the
workshop's logotype in a shared PDF header.

### 6.8 Dashboard

What the two owners see first, in order of usefulness:

1. Today's bookings with status.
2. Unhandled booking requests.
3. Work orders awaiting parts or ready for pickup.
4. Vehicles in the customer base with inspection due within 60 days — the
   workshop's cheapest source of repeat business.
5. Articles below minimum stock.

**Planned F13 presentation and contract amendment (2026-09-23):** put compact
operational summaries and productive actions before the schedule, and keep
pending work visible when the schedule is empty. Add a bounded actionable queue,
in-progress count and mechanic-scoped active-work summaries through the shared
dashboard contract. Mechanics default to their own work with shared queues still
reachable; this changes presentation defaults, not permissions. The selected date
describes the schedule, while pending-work counts describe current queues and
must be labelled accordingly. Detailed behavior and verification are owned by
the [F13 brief](../frontend/ADMIN_PANEL_REDESIGN.md).

### 6.9 Company details (Företagsuppgifter)

An administrator maintains the company's own details in a tab,
`Företagsuppgifter`, under Inställningar, without the developer.

**Editable:** company name, e-mail, phone, second phone, street address, postal
code, city, organisation number, opening hours per weekday, and special days.

**Special days** are single dates with other hours than usual: either closed, or
open with their own opening and closing time (for example 10:00–13:00). Each has
a name ("Julafton", "Påskafton"). The administrator adds and removes them by hand;
none are generated. The website shows those from today onwards (Swedish local
date). With none to show, no special-days section appears at all. They are
information only and do not restrict booking.

- `ADMIN` only, enforced by the API. Every change is audited with before and
  after, and a conflicting save is refused rather than overwriting.
- **One source.** The values live in `Setting`. The public website, its
  structured data, its metadata, the admin panel's own header and new PDF
  documents all read them from there.
- **Website:** a change shows on the next page load, with no deploy.
- **The website always shows details.** It uses, in order: the API; the last
  answer the API gave, saved on the web server so it survives a restart; and
  the defaults committed in `shared`, only if the API has never answered.
- **Documents:** a PDF snapshots the details when it is issued. Already issued
  quotes, protocols and arbetskvitton keep the old ones; they are records
  (§8.3) and are never regenerated.
- **The logotype is an image and does not follow the name.** Changing the name
  changes text only; a new logotype is a code change.

---

## 7. External integrations

### 7.1 Vehicle data

**Interface first.** `backend/src/integrations/vehicle-data/` defines:

```ts
export interface VehicleDataProvider {
  readonly name: string;
  lookup(normalisedRegNr: string): Promise<VehicleDataResult>;
}
```

Two implementations: `MockVehicleDataProvider` (fixture-driven, used in all
tests and in local development) and the real HTTP client. Which one is active is
an env var.

This ordering is not academic. It means the whole application can be built,
tested and demonstrated before a contract is signed, provider pricing can be
compared without a rewrite, and CI never spends money.

Operational rules, all enforced in the provider wrapper rather than in callers:

- Every result is persisted as a `VehicleDataSnapshot` with `fetchedAt` and the
  raw payload.
- Cache TTL: 30 days. Inspection dates change a few times a year at most.
- A manual "hämta på nytt" button exists for staff and is itself rate-limited.
- A daily call ceiling from `Setting`; when exceeded, lookups fall back to cache
  and the UI says so plainly. Calls already spent are counted in the database
  (`VehicleDataCallCounter`, §4.2), never in process memory, so a restart
  cannot refill the budget.
- Circuit breaker: after 5 consecutive failures, stop calling for 10 minutes and
  serve cache. A provider outage must not take the booking form down.
- Provider credentials never reach the frontend. The frontend calls
  `/api/vehicles/lookup`, never the provider.

Candidates to evaluate commercially (technical data only, no owner data):
Biluppgifter's business API, Car.info, or direct access to Transportstyrelsen's
vehicle register. Do not hard-code any of their response shapes outside the
provider implementation — map to the internal `VehicleDataResult` at the
boundary.

### 7.2 Partner links

**No scraping.** Partner webshops' terms prohibit it, their bot protection
breaks it unpredictably, and the fitment data behind their "fits your car"
feature is a licensed database (TecDoc) that is not present in the HTML anyway.

Instead: deep links, configured as data.

- `PartnerLink.urlTemplate` contains `{regnr}` or `{artnr}`.
- The frontend renders one button per active link on the vehicle and article
  pages, substituting the value with `encodeURIComponent`, opening in a new tab
  with `rel="noopener noreferrer"`.
- Admins add, edit, reorder and disable links in settings. **When a partner
  redesigns their site, this is fixed in thirty seconds without a deploy** —
  which is the entire point of storing them as rows rather than constants.
- Registration numbers are normalised before substitution; some sites want
  `ABC12D`, some want `ABC 12D`, so the template may also contain
  `{regnr_spaced}`.
- Fallback for partners whose search is not URL-addressable: a
  "kopiera regnr och öppna" button.

If the workshop later licenses TecDoc, or gets an API from its existing
wholesaler, it slots in behind the same interface pattern as §7.1. The buttons
stay; what happens behind them changes.

### 7.3 Service recommendation engine

A pure function, in `shared/service-rules.ts`, so it is trivially testable:

```ts
computeRecommendations(input: {
  vehicle: VehicleFacts;      // make, model, engineCode, modelYear, firstRegDate
  odometerKm: number;
  today: Date;
  history: PerformedService[];
  rules: ServiceRule[];
}): ServiceRecommendation[]
```

Matching, most specific rule wins: `make + model + engineCode + year range`
beats `make + model` beats `make`.

Due calculation, per rule: the later baseline of the last performed service of
that type, or the vehicle's first registration. Then `dueKm = baselineKm +
intervalKm` and `dueDate = baselineDate + intervalMonths`. **Whichever comes
first wins** — this is how manufacturers actually specify service, and getting
it backwards means recommending a timing belt at the wrong time.

Severity: `OVERDUE` past due, `DUE_SOON` within 1 500 km or 60 days,
`UPCOMING` within 5 000 km or 180 days.

Three safeguards that matter:

1. **Recommendations are suggestions.** They never automatically become work
   order lines. A mechanic accepts or dismisses each one, and that decision is
   recorded with their user id.
2. **`ruleSnapshotJson` freezes the rule as it was** when the recommendation was
   made. Editing a rule tomorrow does not rewrite yesterday's advice.
3. **`sourceNote` is shown in the UI next to the recommendation.** If a timing
   belt is recommended at 20 000 mil and it fails at 18 000, the workshop can
   show exactly where that number came from and who entered it. This is a
   liability control, and it is the reason the field is mandatory.

There is no free public database of manufacturer service intervals; the
licensed one is TecRMI. The rules table is filled in by the admins for the
models they actually see — realistically a few dozen — and grows over time. The
UI must therefore make rule entry fast, and must clearly say "ingen regel
finns" rather than implying a vehicle needs nothing.

---

## 8. Cross-cutting implementation notes

### 8.1 API conventions

- REST, `/api/...`, plural nouns, kebab-case paths.
- Pagination: cursor-based (`?cursor=&limit=`), default 25, maximum 100.
  Offset pagination is avoided because the lists staff use are sorted by
  recency and shift under them.
- **Cursor pagination and arbitrary column sorting do not combine for free, and
  this is settled here rather than discovered in the UI.** A cursor is only
  stable against a sort key that is unique and monotonic. The rules:
  - Every list has a **default sort** — normally `createdAt DESC, id DESC` —
    and cursor pagination applies to that sort. The `id` tiebreaker is
    mandatory; without it, rows sharing a timestamp are skipped or repeated at
    a page boundary.
  - A column the user can sort by must have an explicit **composite cursor**
    `(sortValue, id)`, encoded opaquely as base64. The endpoint declares which
    columns are sortable; anything else is rejected.
  - Where a sort cannot support a stable cursor, the endpoint uses **offset
    pagination capped at 20 pages** and says so in its response. This is
    honest, and at this data volume it is fine.

  The frontend `DataTable` must not offer a sort the API has not declared.
- Every list endpoint returns `{ data, nextCursor }`. Every single-resource
  endpoint returns the object directly.
- **A `PATCH` distinguishes "leave alone" from "clear", and every update
  schema in `shared/` says so.** An absent field (`undefined`) leaves the
  column as it is; an explicit `null` clears a nullable one. `.partial()`
  alone is not enough: `JSON.stringify` drops `undefined`, so a cleared
  optional field arrives as `{}` — a request that succeeds, reports "Sparat"
  and changes nothing, with the old value back after a reload. Every
  nullable column therefore appears on its update schema as
  `.nullable().optional()`, and a non-nullable one stays merely optional.
- Mutations that create money- or stock-affecting records accept an
  `Idempotency-Key` header; a replay within 24 hours returns the original
  result. Double-tapping "Slutför" on a laggy tablet must not deduct stock
  twice.
- Response shapes are Zod schemas in `shared/`, and Fastify serialises against
  them, so an accidentally leaked `passwordHash` is stripped by the framework.

### 8.2 Database access

- All multi-step writes run inside `prisma.$transaction`.
- Stock and numbering use explicit row locks; the ordering of locks is
  documented in [`CLAUDE.md`](../CLAUDE.md) to prevent deadlocks.
- Indexes are created deliberately, at minimum on:
  `Vehicle.registrationNumber` (unique), `Vehicle.nextInspectionDueDate` (the
  dashboard scans it daily), `Customer.phoneNormalised`, `Article.sku`
  (unique), `Booking(startsAt, assignedUserId)`, `WorkOrder.status`,
  `StockMovement(articleId, occurredAt)`, `AuditLog(entityType, entityId)`.
- **Phone numbers are stored twice and searched on the normalised form.**
  `phoneNormalised` holds E.164 (`+46701234567`) and `phone` holds what the
  customer actually gave (`070-123 45 67`). Searching only the normalised
  column breaks the moment someone types `070-123`, and searching only the
  display column breaks for a number entered a different way last year. The
  search endpoint normalises the query the same way and matches **either**
  column, and both are indexed. This is the kind of thing that works perfectly
  with seed data and fails on the first real phone call.
- Migrations are always `prisma migrate dev` → committed SQL. `db push` is
  never used, on any branch, because it silently diverges environments.
- **Two Postgres extensions are required and must be enabled in the first
  migration**, before anything depends on them:
  - `pg_trgm` — fuzzy matching for the global search (§6.3).
  - `btree_gist` — required by the booking exclusion constraint (§6.2). A
    `gist` exclusion constraint that mixes an equality test on `assignedUserId`
    with an overlap test on a time range **cannot be created without it**, and
    the failure appears only when the migration runs.
- **Prisma returns `Decimal` objects, and `JSON.stringify` turns them into
  objects, not numbers.** The rule is explicit conversion: **every repository
  and service function maps `Decimal` to `string` before returning**, using
  `decimalToString` from `shared/`. A Prisma model is never returned directly
  from a route.

  Two tempting shortcuts are **banned**, because both fail silently:
  - Patching `Decimal.prototype.toJSON` globally. It works until something else
    reads the value, it is invisible to anyone reading the route, and it does
    not help `fast-json-stringify`, which does not call `toJSON` for a declared
    `string` field.
  - Relying on Fastify's serialiser to coerce the object. Depending on the
    declared type it either throws or produces `"[object Object]"` — and the
    second case reaches a customer's PDF before anyone notices.

  A repository test asserts that no returned object contains a `Decimal`
  instance, so this cannot regress.

### 8.3 PDF generation

`@react-pdf/renderer`, chosen over headless-browser rendering because it needs
no browser binary (a ~400 MB Docker layer and a recurring source of breakage on
a small VPS), produces deterministic output, and is written in React, which the
developer already knows.

- Templates live in `backend/src/pdf/templates/`.
- Fonts (a Latin-Extended family covering å, ä, ö) are **committed to the repo**
  and registered explicitly. Relying on system fonts in a container produces
  documents where Swedish characters render as boxes — on the customer's copy.
- **The PDF fonts must be static `.ttf` instances, not variable fonts and not
  `.woff2`.** `@react-pdf/renderer` registers TrueType files; a variable font
  downloaded from Google Fonts fails to register, and the modern `woff2` files
  used by the frontend are not interchangeable. The frontend and the PDF
  renderer therefore ship *different files of the same typeface*, and both are
  committed. Discovering this in iteration B7 costs an afternoon; knowing it
  costs nothing.
- Generation is synchronous but capped at 10 seconds, and runs in a queue of
  concurrency 1 so two simultaneous requests cannot exhaust memory.
- Output is written to `./storage/documents/YYYY/MM/`, with the SHA-256 recorded.
- **What the hash is for, stated precisely.** `fileHashSha256` proves that the
  stored file has not been altered since it was written. It is an integrity
  check on the artefact, and that is the guarantee the system depends on. The
  **stored PDF is the record** — it is backed up, it is never regenerated in
  place, and it is never deleted.
- **Byte-identical regeneration is a goal, not a guarantee.** A PDF embeds a
  creation timestamp and a document identifier by default, so two renders of
  identical data normally differ. The renderer therefore pins the document's
  creation and modification dates from `payloadJson.generatedAt` and sets a
  fixed producer string, which removes the obvious sources of variation.
  Whether that is sufficient depends on the library version and **must be
  established by the spike in B0.10, not assumed here.**
  - If determinism holds: a regeneration test asserts matching hashes, and the
    system can rebuild a lost file from `payloadJson`.
  - If it does not: `payloadJson` still lets the document be *reconstructed*
    with the same content, the regenerated file gets its own hash, and the
    original stored file remains authoritative. This is an acceptable outcome
    and **must not** be worked around by weakening the integrity check.

  Writing this down matters because the opposite mistake — a Definition of Done
  that demands byte-identical output from a library that will not give it —
  blocks an iteration on something that was never actually required.
- A golden-file test renders a fixture protocol and asserts the extracted text,
  so a template regression is caught in CI rather than by a customer.

### 8.4 Background jobs

`node-cron` inside the API process — sufficient for this scale, and one fewer
service to operate.

| Job | Schedule | Purpose |
|---|---|---|
| Stock reconciliation | 03:00 daily | Re-derive balances from ledger; log drift |
| Inspection scan | 04:00 daily | Refresh recommendations, populate dashboard |
| Retention/anonymisation | 04:30 daily | §5.5 |
| Quote expiry | 04:45 daily | Mark overdue `SENT` quotes `EXPIRED` (§6.6) |
| Session cleanup | hourly | Delete expired sessions, and `IdempotencyKey` rows past 24 h |
| Database backup | 02:00 daily | `pg_dump`, gzip, 30-day retention, off-site copy |

**Quote expiry added 2026-09-17 (decision log).** It was always implied — B7
chose a sweep over a status derived on read precisely so that the column and
the list filter could not disagree — but it was never written into this table,
and so fell between two iterations that each reasonably believed the other had
it. The rule had existed and been tested since B7; nothing in the running
process called it.

Each job is guarded by a Postgres advisory lock, logs start/finish/duration, and
never throws into the scheduler.

### 8.5 Observability

- Pino structured logs with a `requestId` on every line, propagated to the
  client in the error envelope so a screenshot from an owner is enough to find
  the log.
- `/api/health` (liveness) and `/api/health/ready` (database reachable).
- Errors captured to Sentry (free tier) — optional but recommended; with two
  users, nobody will report a bug that only appears in the console.

### 8.6 Backup and recovery

Nightly `pg_dump` plus the `./storage` volume, copied off the VPS. **A restore
is tested during Iteration B12 and the result is written into the README.** An
untested backup is not a backup, and this system will hold the workshop's only
record of what work was done on which car.

---

## 9. Design direction

Two interfaces with deliberately different jobs, sharing tokens but not
personality. Details, tokens and component rules live in the
[frontend implementation plan](../frontend/IMPLEMENTATION_PLAN.md);
this section fixes the intent.

The baseline in §§9.1–9.7 remains the public design and the record of the
implemented admin design. **§9.8 explicitly amends the admin design for the
accepted, not-yet-implemented F13 iteration.** Use that scoped amendment when
implementing F13 rather than treating historical palette/layout rules as a
reason to discard the user's accepted direction.

### 9.1 Concept

Swedish workshop signage and measuring instruments — road-sign blue, hi-vis
warning yellow, painted concrete, torque wrenches, tabular numbers.
**Deliberately avoided:** cream-and-terracotta editorial, near-black with an
acid accent, and the uniform rounded-card SaaS kit. Those are defaults, not
choices, and this workshop should not look like every other generated site.

### 9.2 Palette

| Token | Hex | Use |
|---|---|---|
| `concrete` | `#E6E8E5` | Public page background |
| `steel` | `#1C2B33` | Primary text; admin background |
| `signal` | `#0B4F8F` | Primary actions, links |
| `hivis` | `#FFC500` | Warnings, overdue inspections, low stock |
| `oxide` | `#B23A16` | Destructive actions, errors |
| `moss` | `#2E7D53` | Success, completed work |

Colour in the admin panel is **information**: status is colour-coded and the
mapping is fixed system-wide, so a mechanic learns it once. Colour is never
decoration there.

### 9.3 Typography

- Display: **Archivo at an expanded width** — an industrial grotesque with real
  width, drawn from signage rather than from a UI kit.
  *Corrected 2026-09-07 (decision log).* This said "Archivo Expanded". No such
  family is published: Google Fonts ships the single variable **Archivo**
  family with `wght` and `wdth` axes, and "Expanded" is a named width inside
  it. The display role therefore uses the same file with `font-stretch`
  pulling the `wdth` axis, not a second download.
- Body: **Source Serif 4** on the public site, for readable service
  descriptions; **Archivo** on the admin side, where density wins.
- **Tabular figures (`font-variant-numeric: tabular-nums`) are mandatory** on
  every price, quantity, odometer reading and registration number. Prices that
  do not align in a column are genuinely harder to check, and this is one line
  of CSS.
- Self-hosted via `next/font/local`. No external font requests — it is faster
  and it avoids a third-party dependency on a page that must load in a garage on
  mobile data.
- Both faces are the **variable** `.ttf`, subset to `latin` + `latin-ext` with
  `pyftsubset`. Each **must declare its `fvar` weight range** to
  `next/font/local` (`weight: '100 900'` for Archivo, `'200 900'` for Source
  Serif 4). An omitted `font-weight` descriptor defaults to a single `400`,
  which makes the browser synthesise every other weight instead of moving the
  axis — see the decision log, 2026-09-08. This is a browser concern only; the
  backend PDF renderer registers its own fonts under §8.3.

### 9.4 Layout

Public: single-column, generous, with the registration-number lookup as the one
bold moment. Everything around it stays quiet.

Admin: persistent left navigation, dense two-column detail pages, a global
search field always focusable with `/`. Optimised for 1280 px desktop and a
10-inch tablet in landscape. Touch targets minimum 44 px.

### 9.5 Motion

- Public site: **one** orchestrated moment — the lookup result revealing itself.
  No fade-up-on-scroll on every section.
- Admin: motion only where it explains a state change — a row moving, a panel
  opening, a toast confirming. Never on load, never decorative. A mechanic
  waiting 300 ms for a list to fade in, forty times a day, is a cost.
- `prefers-reduced-motion` respected everywhere, via a single utility.

### 9.6 Accessibility floor

WCAG 2.1 AA. Visible keyboard focus, semantic HTML, labelled form controls,
`aria-live` on toasts and async results, tested contrast, full keyboard
operation of the admin panel. A garage tablet in daylight is an accessibility
problem even for people without impairments.

### 9.7 Copy

All user-facing text in Swedish, sentence case, plain verbs, active voice.
Buttons name what happens: *"Slutför arbetsorder"*, not *"Skicka"*. The word
used on the button is the word used in the confirmation. Error messages say what
went wrong and what to do next. Empty states invite an action rather than
apologising.

All code, comments, commit messages, file names, database identifiers and
documentation are in English.

### 9.8 Admin redesign (F13)

**Accepted direction recorded 2026-09-23. The visual system, shell and dashboard
are implemented; the workflow milestones are not.** The user accepted the browser
review's recommendations, then supplied a reference dashboard image and asked for
a welcoming, lively, icon-rich admin panel. The
[admin redesign brief](../frontend/ADMIN_PANEL_REDESIGN.md)
defines screen behavior, proposed tokens, mobile layouts, contract dependencies
and acceptance scenarios; [F13](../frontend/IMPLEMENTATION_PLAN.md#f13) tracks
delivery. F13 precedes final F12 release acceptance, while existing feature
iterations retain their integration owners.

The following scoped changes supersede conflicting admin-only interpretations
of §§9.1–9.4 and the old frontend token/layout baseline:

- Group navigation into daily work, registers and utility/account functions.
  Preserve existing URLs; organize planning into calendar and request sections.
- Prioritize actionable dashboard content, readable overlap handling and an
  explicit unassigned-booking queue. Mobile defaults to an agenda, compact
  filters and task-focused navigation; full-screen forms preserve draft state.
- Promote productive contextual actions on customer/vehicle pages and maintain
  a work-order workspace with visible identity, next action, totals and saving
  state. Secondary/destructive actions retain permissions and confirmations.
- Use a **light, colorful admin workspace**: a deep navy navigation rail against
  a pale canvas, white work panels, pastel overview cards and abundant colored
  iconography, with a warm orange principal action. A **category-accent** token
  family carries section identity and is kept strictly separate from the
  semantic status tokens, whose meanings are unchanged. This supersedes both the
  earlier fixed dark admin surface and this section's own first proposal of
  graphite surfaces with blue actions and a dark initial default — the user
  supplied a reference dashboard and asked for a welcoming, lively panel.
  A dark **admin** appearance preference remains permitted and unbuilt; light is
  the initial and fallback default, and no public-site theme switch is
  introduced either way.
- Keep self-hosted Archivo and tabular figures. Admin working headings may use
  normal width; control radii may be 6–8 px, with deliberate panel/grid geometry.
  Public typography, palette and the public/PDF font arrangements are unchanged.
- Theme body-mounted overlays consistently, including initial rendering and
  navigation cleanup. Preserve the single main page scroll, 44 px touch targets,
  AA contrast, keyboard/focus behavior and functional reduced-motion support.

The brief's hex values and dimensions are starting points, not previously
verified contrast or usability results. Semantic status meanings remain stable
across screens and appearances. Search/dashboard extensions are declared in
§§6.3/6.8. F13 also owns correct server-side filtering/pagination for its order
views and an authorized record-scoped work-order activity source where needed;
the latter never exposes the privileged global audit log to mechanics.

No stock, money, document numbering, immutability, booking collision, versioning,
privacy or authorization invariant changes through this amendment. Existing
provider, settings, document-list and privacy activation dependencies remain
explicit.

**Implemented on 2026-09-23:** the admin token system and category accents, the
grouped navy navigation rail with account controls at its foot, the mobile
bottom navigation, and the dashboard's colored operational summaries. Measured
contrast is recorded in `frontend/src/styles/globals.css` and re-measured live
on `/admin/styleguide`. **Not implemented:** everything that depends on new
shared/backend contracts (F13.1), the dark appearance preference, the calendar,
booking-form, work-order, register and inventory workflow milestones. Those keep
their unticked F13 tasks; the redesigned surface does not imply they are done.

---

## 10. Definition of done

A feature is complete when **all** of the following hold:

- [ ] No `any`; `pnpm typecheck` and `pnpm lint` pass with zero warnings
- [ ] Inputs validated with a Zod schema from `shared/`
- [ ] Unit tests for domain logic, integration tests for routes
- [ ] Authorisation declared and tested, including the denial case
- [ ] Mutations audited where §4.2 requires it
- [ ] Errors return the §3.7 envelope with Swedish messages
- [ ] UI has loading, empty and error states — all three
- [ ] Keyboard accessible, visible focus, AA contrast
- [ ] Works at 1280 px and on a 10-inch tablet
- [ ] Swedish copy reviewed; no English leaking into the interface
- [ ] The relevant `IMPLEMENTATION_PLAN.md` checkbox is ticked in the same commit
