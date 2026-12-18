# Dabba

Codebase for the Dabba home-cook subscription marketplace.

See `../docs/requirements-brief.md`, `../docs/plan.md`, and `../docs/adr/`
(outside this repo, in the client folder) for requirements, the delivery
plan, and the accepted architecture decisions. `../CLIENT_NOTES.md` has
engagement context and current phase status.

> **Note:** This repo is developed as a git submodule of
> [`FDE_Assignment`](https://github.com/chetan-coditas/FDE_Assignment), at
> `clients/dabba/repo`. The `../docs` and `../CLIENT_NOTES.md` paths above
> are relative to that parent checkout, not to this repo in isolation.

## Stack
Next.js (TypeScript, App Router) + Tailwind CSS + Prisma/PostgreSQL +
Vitest. See `docs/adr/ADR-002-technology-stack.md` for why.

## Local development

Prerequisites: Node.js, a local PostgreSQL server running, with the
`dabba_dev` and `dabba_test` databases created.

```bash
npm install
cp .env.example .env        # fill in DATABASE_URL if different from default
npx prisma migrate dev      # applies the schema to dabba_dev
npm run dev                 # starts the app at http://localhost:3000
```

Run tests:

```bash
npm test
```

Seed demo cook/rider accounts (safe to re-run — skips if a cook already exists):

```bash
npm run seed
```

## Logging in (demo auth — no real SMS provider)

Login is phone + OTP, but there's no real SMS integration yet (flagged in
`../CLIENT_NOTES.md` as a must-fix before any real deployment): the code
is always a fixed demo value, shown on screen instead of sent by text.

**Demo code for every account: `123456`**

| Role     | Name           | Phone           |
|----------|----------------|-----------------|
| Cook     | Kamla Didi     | `+919800000001` |
| Rider    | Suresh (Rider) | `+919800000002` |
| Customer | Priya Sharma   | `+919811111111` |
| Customer | Rahul Mehta    | `+919822222222` |

The cook and rider are created by `npm run seed`. Customers aren't seeded —
log in with any phone number; a first-time number prompts for a name and
self-registers as a new customer.

The `/dev` page (no login required) lists every account currently in the
database with direct links into each dashboard, and lets you trigger the
nightly order-generation/rider-assignment job manually — optionally for a
chosen future date, so cutoff-gated features (skip/pause/reroute) can be
exercised without waiting a real day.

## Project status
Build Phase 1 (walking skeleton) in progress — see `../docs/plan.md`.
