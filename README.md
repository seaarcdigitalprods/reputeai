# ReputeAI

ReputeAI is an AI-powered resume ranking workspace for parsing job descriptions, scoring and ranking candidates, and explaining match quality. This repository contains the production application foundation and approved visual system; recruiting domain workflows are being built out in subsequent milestones.

## Stack

- Next.js App Router, React, strict TypeScript, and Tailwind CSS
- Prisma with PostgreSQL, Auth.js, Zod, and Recharts
- shadcn-style, accessible UI primitives built on Radix UI
- Vitest/Testing Library and Playwright Chromium with axe tooling available

## Local setup

1. Use Node 22+ and pnpm 10+.
2. Copy `.env.example` to `.env`. Replace `AUTH_SECRET` and the two `<LOCAL_..._PASSWORD>` placeholders with different URL-encoded random values (for example, `openssl rand -hex 32`). `.env` is ignored and is the only place local runtime credentials live.
3. Start PostgreSQL: `docker compose up -d postgres`.
4. Install exact dependencies: `pnpm install --frozen-lockfile`.
5. Generate the Prisma client, apply migrations, and provision the two restricted local runtime roles from the ignored `.env` URLs:
   ```sh
   pnpm db:setup-local
   ```
6. Load the deterministic local demo: `pnpm db:seed`.
7. Run the real PostgreSQL integration suite: `pnpm test:integration`.
8. Start the app: `pnpm dev` and open `http://localhost:3000`.

## End-to-end tests

Authenticated Playwright coverage uses the deterministic Northstar Technologies demo
and its owner account. Provision the local database through the documented local-only
command, then reseed the demo tenant before an E2E run:

```sh
pnpm db:setup-local
pnpm db:seed
```

Start the app with the ignored `.env` configuration, then provide its URL through the
environment when running Playwright:

```sh
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 pnpm test:e2e
```

Alternatively, let Playwright manage the application process while still keeping its URL
and command outside tracked configuration:

```sh
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
PLAYWRIGHT_WEB_SERVER_COMMAND="pnpm dev" \
pnpm test:e2e
```

The suite signs in as `demo.owner@northstartech.test` using the seeded demo credential.
It serializes mutating journeys; run
`pnpm db:seed` again to restore the pinned fixtures after an interrupted run. Database
connection strings and passwords remain in ignored `.env` files and are never supplied by
the Playwright configuration.

To reproduce the full local database setup from scratch, run `docker compose down -v`,
then repeat steps 3 and 5. `db:setup-local` is idempotent: it runs migrations first,
then sets `LOGIN` and the passwords from your ignored local URLs for `reputeai_app` and
`reputeai_identity`, verifies both connections, and never stores those credentials in a
migration or tracked environment file.

The liveness endpoint is `GET /api/health`; readiness validates required runtime configuration at `GET /api/ready`.

## Commands

| Command                           | Purpose                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| `pnpm lint`                       | Run ESLint.                                                                             |
| `pnpm format`                     | Check Prettier formatting.                                                              |
| `pnpm typecheck`                  | Run strict TypeScript checking.                                                         |
| `pnpm test`                       | Run unit, component, and integration smoke tests.                                       |
| `pnpm test:e2e`                   | Run Chromium smoke coverage.                                                            |
| `pnpm build`                      | Produce a production build.                                                             |
| `pnpm db:validate`                | Validate the Prisma schema.                                                             |
| `pnpm db:migrate`                 | Apply database migrations with the migration owner URL.                                 |
| `pnpm db:provision-runtime-roles` | Provision restricted role logins from environment URLs on local/CI loopback PostgreSQL. |
| `pnpm db:verify-runtime-roles`    | Verify role flags and both restricted connections on local/CI loopback PostgreSQL.      |
| `pnpm db:provision-local`         | Local alias for the loopback provisioning command.                                      |
| `pnpm db:verify-local`            | Local alias for the loopback verification command.                                      |
| `pnpm db:setup-local`             | Migrate, provision local roles, verify them, and generate Prisma.                       |
| `pnpm db:seed`                    | Seed the deterministic Northstar Technologies recruiting demo.                          |

## Environment

`DATABASE_URL` is the restricted `reputeai_app` runtime connection string. `DATABASE_MIGRATION_URL` is the owner-only migration connection and must be separate in deployment. Migrations contain no runtime credentials: they create non-login role shells when absent, reject an externally provisioned app/identity role with superuser or `BYPASSRLS`, and grant only the required permissions. `pnpm db:provision-runtime-roles` is an environment-driven, loopback-only utility for local Docker and CI: it rejects non-loopback hosts and sets role passwords only from ignored local URLs or ephemeral CI environment values after migrations succeed. It is not a production provisioning mechanism. Before starting the app in production, provision `reputeai_app` and `reputeai_identity` as `LOGIN`, `NOSUPERUSER`, `NOBYPASSRLS` roles with credentials from the platform secret manager; do not set passwords in migrations or checked-in environment files.

Application tenant access must use `withTenantRepository`, which sets transaction-local `app.user_id` and `app.organization_id`. It also exposes the narrowly scoped team directory (membership metadata plus teammate name/email) without granting the runtime role access to the broader `users` table. Never run migrations or external provider calls through this entry point. `AUTH_DATABASE_URL` is a separate least-privilege identity connection: it can access only identity/token tables and narrowly scoped security-definer functions for provisioning and membership resolution. Keep `instances × DATABASE_POOL_SIZE + at least 5 migration/admin connections <= PostgreSQL max_connections`. `AUTH_SECRET`, `AUTH_URL`, and `DEMO_MODE` are required. `DATABASE_POOL_SIZE`, `TENANT_TX_MAX_WAIT_MS`, and `TENANT_TX_TIMEOUT_MS` default to `5`, `5000`, and `10000` respectively.

No AI, platform, email, or SMS credential is required for this foundation.

## Demo seed

`pnpm db:seed` is safe to run repeatedly in local development and CI: every row is
written through an upsert keyed on a deterministic SHA256-derived ID, so re-running
converges to the pinned fixture set without deleting or mutating rows outside the
tenant. It seeds Northstar Technologies (Technology) with one active job — Senior
Backend Engineer (Engineering, San Francisco, CA, hybrid, full-time) — 11 weighted
requirements across six categories (skills, experience, seniority, domain, education,
preferred), and 22 ranked candidates with parsed profiles, experience, education,
skills, certifications, and pre-scored match records. The top six candidates are
gathered into a "Top picks" shortlist.

Sign in as the demo owner:

| Field             | Value                           |
| ----------------- | ------------------------------- |
| Work email        | `demo.owner@northstartech.test` |
| Password          | `ReputeAI1!`                    |
| Organization slug | `northstar-technologies`        |

The score distribution across the 22 candidates is 6 Strong Match, 7 Good Match,
5 Potential Match, and 4 Review Required. The seed uses a fixed Argon2id password hash
compatible with the credentials provider. It refuses to run when `NODE_ENV=production`
unless the exact explicit override `ALLOW_DEMO_SEED=true` is set. Do not enable that
override in normal production deployments.

## Visual system

The reusable shell follows the approved artifacts in `/code/.plans/designs/`: a dark workspace rail, neutral canvas, white cards, compact type, violet actions, and restrained success/warning/danger states. It includes keyboard-accessible mobile navigation, reduced-motion support, reusable feedback states, dialogs, toasts, and chart data-table fallbacks.

## Status and boundaries

The Prisma schema includes the tenant-owned recruiting models, composite tenant keys, domain checks, forced PostgreSQL RLS, and transaction-scoped repositories. The current demo seeds one Northstar Technologies tenant with an active Senior Backend Engineer job, 11 weighted requirements, and 22 ranked candidates; the recruiting UI pages (jobs, candidates, ranking) are being built out in subsequent milestones.
