# SETUP.md — Local development

Owner of: local setup, environment variables, seeds, provider configuration. See [AGENTS.md](../AGENTS.md) for how to work here.

## Requirements

- Node.js 22+ and pnpm 10 (`corepack enable`)
- PostgreSQL 16+ (Docker Compose provides it, or use a local install)
- S3-compatible storage for uploads (MinIO via Docker Compose locally)

## First run

```bash
pnpm install
cp .env.example .env            # then set BETTER_AUTH_SECRET: openssl rand -hex 32
for d in apps/web apps/worker packages/db; do ln -sf ../../.env $d/.env; done
docker compose up -d            # postgres, minio (+ bucket), mailpit
pnpm db:migrate && pnpm db:seed
pnpm dev                        # web on http://localhost:3000 + worker
```

Without Docker: create a `bookdemics` role and the `bookdemics` and `bookdemics_test` databases in a local Postgres, and point `S3_*` at any S3-compatible bucket. Uploads are the only feature that needs storage.

Sign in to the Staff Console at `/staff` with `admin@bookdemics.example.test` / `Demo!2345-admin` (non-production seed only; D-015: one admin holding every staff role).

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Web (Next.js) and worker (pg-boss) with reload |
| `pnpm lint` · `pnpm typecheck` | ESLint for web; TypeScript for every package |
| `pnpm test` | Unit tests; integration tests run too when `TEST_DATABASE_URL` is set (they reset that database) |
| `pnpm test:e2e` | Playwright at 390 px and 1280 px. Needs a running app or builds/starts one. If browsers can't download, set `PLAYWRIGHT_CHROMIUM_PATH` to a local Chromium |
| `pnpm db:generate` | Generate a migration from `packages/db/src/schema` |
| `pnpm db:migrate` · `pnpm db:seed` · `pnpm db:reset` | Apply migrations, seed, or drop and rebuild (refuses in production) |

## Environment variables

`.env.example` lists every variable with a safe placeholder. Production rules:

- `BETTER_AUTH_SECRET` — 32+ random characters.
- `DEMO_OTP` — must be unset (the app refuses to start otherwise).
- `SEED_ADMIN_PASSWORD` — required for the first admin; enable TOTP after first sign-in.
- `S3_*` — private bucket; no public access.
- `STORAGE_LOCAL_DIR` (optional, non-production only) — when `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` are empty, uploads are stored here (default `apps/web/.data/storage`, gitignored). Useful without Docker/MinIO.

## Catalogue

- `pnpm db:reset` seeds the real Bookdemics catalogue from `packages/db/data/bookdemics-store-api.snapshot.json` (D-020). Books without a sensible price are hidden; the seed prints the list.
- `pnpm --filter @bookdemics/db catalogue:pull` refreshes that snapshot from bookdemics.com.ng and downloads the covers: each is flattened onto white, trimmed, resized to fit 480×640 and saved as WebP in `apps/web/public/covers/bookdemics/`. Run it on a machine that can reach the site, commit the snapshot, `data/bookdemics-covers.json` and the covers, then reseed.
- Automated tests use the synthetic catalogue: `SEED_CATALOGUE=demo pnpm db:reset` before `pnpm test:e2e` (CI sets it).

## Fixtures and browser tests

- `pnpm --filter @bookdemics/db fixtures` regenerates `fixtures/greenfield_jss1_booklist.xlsx`, `fixtures/sunrise_whatsapp.txt` and `fixtures/sunrise_note.ogg` (needs `ffmpeg` for the audio).
- `pnpm test:e2e` signs the admin and Amaka in once (saved under `apps/web/e2e/.auth/`, gitignored) because sign-in and code sending are rate-limited (10 and 5 a minute). Email codes are read from the `verification` table.

## Providers

| Provider | Variables | Without it |
|---|---|---|
| Paystack (D-010) | `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`; webhook URL `https://<host>/api/payments/paystack/webhook` (SL-1) | Test payment (non-production) and manual bank transfer |
| Email (D-019) | `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY` (Resend), `EMAIL_FROM` (a verified sender domain). Required in production: sign-in and pay-on-delivery codes go by email. | Codes logged in the web server output (non-production only) |
| SMS | Not used (D-019) | — |
| Payvidence (D-011) | `INVOICING_PROVIDER=payvidence_manual` | Manual export and invoice link (only mode until an API is confirmed) |
| WhatsApp | none (D-014: Business app) | Copy message / open WhatsApp |
| Transcription | none (D-015: staff type transcripts) | Manual transcript field |

## Deploying (outline, pending hosting details — Q-001)

Two processes from one repository: `apps/web` (`pnpm --filter @bookdemics/web build && start`) and `apps/worker` (`pnpm --filter @bookdemics/worker start`), one managed Postgres with point-in-time recovery, one private bucket. Run `pnpm db:migrate` before starting a new release.
