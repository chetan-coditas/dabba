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

## Project status
Build Phase 1 (walking skeleton) in progress — see `../docs/plan.md`.
