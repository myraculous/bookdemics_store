# ADR.md — Architecture decisions

Status values: Proposed · Accepted · Superseded. Review: `/plan-eng-review` equivalent, by hand (D-001). The repository `myraculous/bookdemics_store` was empty on 2026-12-04, so these are greenfield decisions (D-002).

---

## ADR-001 Application stack — Accepted (pending Q-001 hosting)

**Decision.** One TypeScript monorepo (pnpm workspaces):
- `apps/web` — **Next.js (App Router)** serving the Public Store, School Portal (`/school`) and Staff Console (`/staff`) with React Server Components, Server Actions for mutations and Route Handlers for webhooks/files.
- `apps/worker` — Node worker process running background jobs.
- `packages/db` — **PostgreSQL 16+** schema, migrations and typed queries with **Drizzle ORM** (+ drizzle-kit migrations).
- `packages/core` — domain services (inventory, quotes, orders, payments, imports), zod schemas, money/date helpers. UI and worker both call these services; no business logic in React components.
- `packages/ui` — design tokens and components (Tailwind CSS + Radix primitives).
- Tests: Vitest (unit/integration against a real Postgres via Testcontainers or a CI service), Playwright (e2e at 390 px and 1280 px).

**Alternatives.** Separate SPA + API (NestJS) — more moving parts for a small team. Prisma — good DX, but weaker control over `SELECT … FOR UPDATE`, partial unique indexes and raw SQL needed for inventory and idempotency. Laravel/Django — viable, but the brief prefers TypeScript and one language end to end.

**Trade-offs.** Next.js couples UI and server; mitigated by keeping domain logic in `packages/core`. Drizzle needs more hand-written SQL, which we want here.

**Operational effect.** Two deployables (web, worker) plus Postgres and object storage. Hosting candidates: a managed container platform (Render, Fly.io, Railway) or Vercel (web) + container (worker); managed Postgres with PITR. Region close to Nigeria (e.g. EU-West / Africa where available) for latency.

**Revisit when** traffic or team size justifies splitting services, or hosting constraints (Q-001) rule out a long-running worker.

## ADR-002 Authentication and school organisation permissions — Accepted

**Decision.** **Better Auth** (or Auth.js if preferred at build time) with database sessions; sign-in by phone or email one-time code, optional password; staff require email + password + TOTP. Authorisation is our own: tables `organisation`, `membership(user, organisation, roles[])`, `staff_role(user, role)`. Every school-scoped query goes through `orgScoped(ctx, organisationId)` repository helpers that add `organisation_id = :org` and assert membership; Postgres **Row-Level Security** policies on school-owned tables as defence in depth (`app.current_org_ids` session setting). Unknown or foreign IDs return 404.

**Alternatives.** Clerk/Auth0 — fast, but cost and data residency, and organisations still need domain checks. RLS-only — strong but harder to debug; used as a second layer.

**Operational effect.** Staff approve organisations and memberships in the console. Org-isolation integration test enumerates all school routes (AC-09).

**Revisit when** SSO for school groups or many-campus chains is needed.

## ADR-003 Private file storage and uploads — Accepted

**Decision.** S3-compatible private bucket (Cloudflare R2, AWS S3 or MinIO locally). Uploads go through presigned PUT with content-length limit, then a server **finalise** step sniffs MIME (magic bytes), enforces size/type allowlist (SEC-004), computes SHA-256, records `attachment` row, and enqueues a malware scan (ClamAV hook; "scan pending" state until clean when configured). Downloads only via `/files/:id` route that checks permission and redirects to a 60-second presigned GET. Objects keyed by random UUID, never by filename. Original files are never modified (INT-007).

**Alternatives.** Database blobs — simpler but bloats backups. Public bucket — rejected (privacy).

**Operational effect.** Bucket lifecycle: keep originals ≥ 7 years for audit (configurable); orphaned uploads (never finalised) deleted after 24 h by job.

**Revisit when** a CDN for public cover images is needed (covers go to a separate public bucket/prefix).

## ADR-004 Background jobs — Accepted

**Decision.** **pg-boss** (Postgres-backed queue) in `apps/worker`. Jobs: import parsing, matching suggestions, transcription (when configured), notifications, reservation expiry, overdue checks, analytics outbox forwarding, search reindex, file scan, scheduled reports. Every job has an idempotency/singleton key; handlers are idempotent.

**Alternatives.** BullMQ + Redis — mature but adds Redis. Cloud queues — vendor lock-in.

**Operational effect.** No extra infrastructure beyond Postgres. Transactional outbox: business writes insert `outbox_event` rows in the same transaction; the worker publishes them (notifications, analytics), so events are never lost or emitted for rolled-back work.

**Revisit when** job throughput exceeds ~50/s sustained.

## ADR-005 Import processing — Accepted

**Decision.** Two-phase import: **stage** (parse into `import_row` with raw values, mapping, validation results) → **commit** (create request lines/catalogue rows in one transaction). Parsers: SheetJS (xlsx/csv) or exceljs, mammoth (docx → text/tables), line heuristics for pasted text (quantity patterns), PDF/image → manual review. Idempotency: `import_batch` unique on `(target_id, file_sha256, mapping_hash)`; commit guarded by `import_batch.status` transition `staged → committed` with row lock; each committed line references `import_row_id` (unique). Repeat detection flags lines with the same normalised key within a request.

**Operational effect.** Large files parse in the worker; UI polls/streams status. Row-level results downloadable.

**Revisit when** OCR/LLM extraction is approved (would plug in as another parser producing staged rows that always require review).

## ADR-006 Search — Accepted

**Decision.** PostgreSQL full-text search (`tsvector` on title, subtitle, authors, publisher, series) + `pg_trgm` similarity for partial titles and typos + exact ISBN lookup on normalised ISBN-13 (ISBN-10 converted on input) + taxonomy filters (level, class, subject, curriculum, category, publisher). Same matcher used for booklist line matching with scoring weights (ISBN exact = definitive; title trigram + author + publisher + edition tokens ranked).

**Alternatives.** Meilisearch/Typesense/Algolia — better relevance tuning, but another system to sync. Catalogue size (≤ 50k editions) fits Postgres well.

**Revisit when** catalogue > 200k SKUs, p95 search > 300 ms, or faceting needs exceed SQL comfort.

## ADR-007 Transactional inventory, orders and quote versioning — Accepted

**Decision.**
- `stock_level(sku_id, location_id)` holds `on_hand` and `reserved` with `CHECK (reserved >= 0 AND on_hand >= reserved)`. Every change writes an immutable `stock_movement` row in the same transaction. Allocation: `SELECT … FOR UPDATE` on the stock rows in a stable order (by sku_id) to avoid deadlocks, check `on_hand − reserved ≥ qty`, increment `reserved`, insert `allocation`. The CHECK constraint is the last line of defence against oversell.
- Checkout: `order` created `pending_payment` with reservations (expires_at); verified payment → `confirmed`. POD/manual-credit orders confirm immediately with allocation.
- Idempotency: `idempotency_key` table (scope, key, request hash, response) for checkout submit, quote acceptance, payment recording, invoice linking; plus natural unique constraints (`order.source_quote_id UNIQUE`, `payment.provider_reference UNIQUE`, `external_invoice.number UNIQUE`).
- Quotes: `quote` (one per negotiation thread) with `quote_version` rows; a sent version is immutable (trigger blocks updates to sent versions' lines/totals). Acceptance locks the quote row, checks latest sent + not expired + BR-QTE-OVERLAP, creates the order, sets `accepted_version_id`.
- Overlap: `request_line` carries `qty_accepted` updated in the acceptance transaction with `CHECK (qty_accepted <= qty_requested)`.

**Alternatives.** Event-sourced inventory — overkill. Optimistic concurrency only — would surface more retries to shoppers on hot SKUs.

**Operational effect.** Hot SKUs serialise on one row lock briefly (milliseconds). Reservation expiry job releases stale holds every minute.

**Revisit when** multi-location fulfilment or very high flash-sale concurrency appear.

## ADR-008 External invoicing handoff — Accepted

**Decision.** `InvoicingProvider` interface: `exportLines(order)`, `createInvoice(order)?`, `getInvoice(ref)?`. Implementation `manual`: CSV/text export template configurable per column, staff link invoice number, date, total, PDF/URL. `external_invoice.status`: `pending_handoff → issued` only on staff link or verified API confirmation; `void` with reason. Due-date basis date is set from `invoice_date` when basis = invoice date.

**Operational effect.** Finance continues to issue invoices and receipts in the existing tool. Reconciliation export compares platform order totals with linked invoices (INV-006).

Invoicing tool is Payvidence (D-011); the export template ships with a Payvidence-oriented column layout that finance can adjust.

**Revisit when** a Payvidence API or import format is confirmed (INV-020).

## ADR-009 Payments and reconciliation — Accepted

**Decision.** `PaymentProvider` interface (`initialize`, `verify`, `parseWebhook`). Implementations: `paystack` (live adapter, confirmed D-010), `test` (non-production only, visibly labelled), `manual_transfer`. Online payments: confirm only after server-side `verify` matching amount, currency NGN and reference; webhooks verified by HMAC signature, stored in `webhook_event` unique on `(provider, event_id)`, processed idempotently. Manual payments recorded by finance with evidence; reversals are new negative entries. Balances derived from `payment_allocation` sums; nightly reconciliation job compares derived balance with cached `balance_kobo` and alerts on mismatch.

**Operational effect.** Live provider needs secret key + webhook URL configuration. Refunds are recorded as reversals (A-014).

**Revisit when** another provider is chosen (Q-002) or in-portal invoice payments (PAY-020).

## ADR-010 Analytics — Accepted

**Decision.** First-party event store: `analytics_event` table in Postgres written from the transactional outbox (server business events) and a `/api/e` endpoint (client UI events, batched, sendBeacon). Properties validated against the event dictionary allowlist (PRD §6); unknown fields dropped. Funnels and reports are SQL views/materialised views refreshed by the worker. Optional forwarding to PostHog (self-hosted or EU cloud) via the worker when configured — same sanitised payloads.

**Alternatives.** Client-only SaaS analytics — loses server truth for quote acceptance/payments and leaks more data. GA4 — limited for organisation-level funnels.

**Operational effect.** Reports work without third parties; consent banner only needed if a third-party forwarder or marketing pixels are enabled. Retention: raw events 25 months.

**Revisit when** event volume > ~5M/month or product analytics needs (session replay, experiments) justify a dedicated tool.

## ADR-011 Notifications — Accepted

**Decision.** `NotificationChannel` interface: `email` (Resend/Postmark/SMTP), `sms` (Termii or similar Nigerian provider), `whatsapp` (deferred, NTF-020), and `manual` (always on: generates copyable text + link and a staff queue item). Templates per event and channel; transactional vs. marketing categories with consent checks. Dedupe on `(event_key, recipient, channel)`.

**Revisit when** WhatsApp Business API is approved (Q-006).

## ADR-012 Transcription — Accepted

**Decision.** `TranscriptionProvider` interface; default `none` (manual field). Draft transcripts never change lines automatically; staff convert them to corrections. Provider choice pending Q-007 (data-residency check under Nigeria Data Protection Act 2023).

## ADR-013 Time, money and identifiers — Accepted

**Decision.** `timestamptz` in UTC; business dates computed in `Africa/Lagos` (UTC+1, no DST) via a single `lagos` helper. Money `bigint` kobo; formatting `₦1,240,000`. Human-readable references: `R-1042` (request), `Q-1042-v2` (quote version), `BD-260112-0007` (order), generated by sequences; UUID primary keys internally.

---

Index: ADR-001 stack · ADR-002 auth/permissions · ADR-003 storage · ADR-004 jobs · ADR-005 imports · ADR-006 search · ADR-007 inventory/quotes · ADR-008 invoicing · ADR-009 payments · ADR-010 analytics · ADR-011 notifications · ADR-012 transcription · ADR-013 time/money/IDs
