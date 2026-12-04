# PLAN.md — Implementation plan

Status: Draft v0.1 (2026-12-04). Requirements: [PRD_MD.md](PRD_MD.md) · Event dictionary: [PRD_MD.md §6](PRD_MD.md#6-event-dictionary) · Design: [DESIGN.md](DESIGN.md) · Scenarios: [SCENARIOS.md](SCENARIOS.md) · Architecture: [ADR.md](ADR.md) · Data: [DATA_MODEL.md](DATA_MODEL.md) · Demos: [DEMO_STORY.md](DEMO_STORY.md) · Decisions: [DECISIONS_LOG.md](DECISIONS_LOG.md)

## 0. Docs gate

| Check | Status |
|---|---|
| PRODUCT_BRIEF, PRD, DESIGN, SCENARIOS agree on scope (L/R/D tiers) | ✅ Drafted 2026-12-04 |
| Every AC-* scenario links to requirements and a design flow | ✅ |
| ADR covers stack, permissions, storage, imports, search, inventory, quotes, invoicing, payments, analytics | ✅ ADR-001…013 |
| DATA_MODEL invariants cover duplicate orders, duplicate import lines, oversell, balances | ✅ INV-RULE-01…14 |
| Product owner review of open questions Q-001…Q-009 | ✅ Q-002, Q-004, Q-006 answered; Q-001, Q-003, Q-005 partly answered; Q-007…Q-009 answered (D-009…D-015) |
| gstack review skills run | ⏳ Not installed in planning environment (D-001); run `/plan-ceo-review`, `/plan-design-review`, `/plan-eng-review` when available |

Build may start with SL-0 and SL-1 once the product owner has seen these docs.

## Slice overview

| Slice | Outcome | Tier | Depends on |
|---|---|---|---|
| SL-0 | Repository foundations | L | — |
| SL-1 | Catalogue, edition stock, public checkout, basic staff fulfilment | L | SL-0 |
| SL-2 | School accounts, assisted WhatsApp intake, uploads, request tracking | L (core) + R (parsers) | SL-1 |
| SL-3 | Recommendations, sourcing, quote revisions, acceptance → order | L (quotes/accept) + R (recommendations, split) | SL-2 |
| 2026-12-04 | SL-2 | Schools, memberships, invitations and terms; requests with sections, lines (immutable originals), line-change history, events, internal notes and WhatsApp fallback records; migrations 0003–0004 (orig_* immutability, append-only history, organisation-consistency triggers). Booklist text parser (WhatsApp exports, headings, x40 / "- 40 copies" / (25) / "ten", ISBN, edition, author) and catalogue matcher (ISBN exact, trigram title, edition hints → matched / suggested / choose edition / needs review). School Portal: phone-code sign-in and sign-up, school registration, home with "needs your action", requests list, new request, upload (Excel/CSV column matching with sheet choice, Word, PDF/photo/audio attach), paste, catalogue add, row-check preview (fix, choose edition, possible repeat, source), idempotent commit, send, confirm, messages. Invitation links (hashed token, single use, 14 days, opened/accepted events) landing straight on the request. Staff Console: requests queue with tabs and ageing, intake from pasted WhatsApp text plus files and voice notes, request workspace (match by ISBN/SKU, choose edition, quantities, voice-note corrections that keep the original, transcripts, invite with copy / open WhatsApp, WhatsApp fallback, internal notes, clarification questions, share for confirmation), schools list with approval. Local storage driver for uploads. Checks: lint, typecheck, 71 unit/integration tests (incl. concurrent import commit and submit, duplicate re-upload, invitation reuse, isolation, immutability trigger, no personal data in events), 28 Playwright checks at 390 px and 1280 px (AC-03 spreadsheet upload → fix → choose → remove repeats → send, AC-04 WhatsApp intake → voice-note correction → invite → phone sign-up → confirm, single-use invite, AC-09 other school's request and file 404, SC-SEC-02 mismatched and disallowed uploads). | Bugs found and fixed: WhatsApp "<Media omitted>" lines were read as books; the invitation page skipped the phone sign-in step. Uploads still not tried against a real S3 bucket. Row-level security deferred (D-017). | SL-3 |
| SL-4 | Coupons, credit terms, invoice handoff, payments, notifications | L (invoice link, manual payment) + R | SL-3 |
| SL-5 | Next-term reordering, referrals, funnel reporting, release verification | R | SL-4 |

**Launch cut (D-005):** SL-0, SL-1, SL-2 core (INT-001 scratch/catalogue, INT-002…004, INT-006 manual, INT-010…012, SCH-001…003, SCH-005), SL-3 core (SRC-001…005 basic, QTE-001…009, ORD-008), SL-4 core (INV-001, INV-002, INV-004, PAY-003, PAY-005). The remaining R items ship in the same slices behind flags if the launch date requires.

---

## SL-0 Foundations

- **Tasks:** SL-0.1 pnpm monorepo (apps/web, apps/worker, packages/db, core, ui) · SL-0.2 Postgres + Drizzle + migrations runner · SL-0.3 Auth (ADR-002) with staff roles and TOTP · SL-0.4 S3/MinIO storage service + `/files/:id` (ADR-003) · SL-0.5 pg-boss worker + outbox (ADR-004) · SL-0.6 money/date/ID helpers (ADR-013) · SL-0.7 analytics emitter + allowlist (ADR-010) · SL-0.8 design tokens and base components C-07, C-13, C-14, C-18 · SL-0.9 docker-compose (Postgres, MinIO, Mailpit), `.env.example`, `docs/SETUP.md`, CI (lint, typecheck, unit, integration, e2e).
- **Migrations:** `0000_init` (users, sessions, staff_role, settings, audit_log, idempotency_key, outbox_event, analytics_event, touch, attachment).
- **Events:** `EV-session_started` (middleware with UTM/referrer capture — GRW-004 capture).
- **Checks:** CI green; `pnpm dev` boots web+worker; health endpoint; sample analytics event rejected when it has a non-allowlisted property.
- **Done when:** a new contributor follows SETUP.md to a running app with seeded staff admin in < 15 minutes.

## SL-1 Catalogue, edition-level stock, public checkout, basic fulfilment

- **Requirements:** PUB-001…004, PUB-006…012 (PUB-012 link only), ORD-001…007, ORD-009, PAY-001…004, STF-001 (dispatch tab), STF-002, STF-005, STF-006, STF-008 (zones/fees/methods), INV-001 (export for public orders optional), SEC-001, SEC-005, SEC-006, SEC-008, NFR-001…004, GRW-004 (capture on orders).
- **Design:** DF-01, DF-02, DF-03, DF-04 (tracking only), S-PUB-01…10, S-PUB-12, S-STF-07…10, S-STF-15, C-01…C-04, C-12.
- **Scenarios:** AC-01, AC-02, SC-PUB-01…09, SC-STF-02, SC-STF-03, SC-STF-05…07, SC-STF-13.
- **ADRs:** ADR-006, ADR-007, ADR-009, ADR-013.
- **Migrations:** `0001_catalogue` (title, edition, publisher, taxonomy, curated_list), `0002_inventory` (location, stock_level with CHECKs, stock_movement, allocation), `0003_orders` (cart, order, order_line, shipment, shipment_line, order_status_history, delivery_zone), `0004_payments` (payment, payment_allocation, webhook_event).
- **Events:** EV-landing_viewed, EV-search_performed, EV-edition_viewed, EV-cart_item_added, EV-checkout_started, EV-order_confirmed, EV-payment_verified, EV-order_fulfilled, EV-sourcing_enquiry_submitted.
- **Tasks:** SL-1.1 catalogue schema + staff CRUD · SL-1.2 catalogue/stock import with template, preview, row results, idempotent commit · SL-1.3 search (FTS + trigram + ISBN) · SL-1.4 public pages (home, listing, edition with other editions) · SL-1.5 cart · SL-1.6 inventory service (reserve/allocate/release/dispatch/return/adjust) · SL-1.7 checkout with server revalidation, POD rules, idempotent submit · SL-1.8 payment providers: test, manual transfer, Paystack adapter (inactive without keys), webhook · SL-1.9 reservation-expiry job · SL-1.10 confirmation/tracking · SL-1.11 staff orders + fulfilment board + shipments · SL-1.12 seeds (catalogue with multi-edition titles, stock levels incl. 0/1/low).
- **Checks:** concurrency test (20 parallel checkouts for 1 copy → 1 success) — AC-02; webhook replay test; invariants INV-RULE-01/02/06/13 property tests; Playwright AC-01 at 390 and 1280 px; Lighthouse on edition page; event assertions for each listed event.
- **Done when:** DS-1 runs end to end with test payment; AC-01 and AC-02 automated and green.

## SL-2 School accounts, assisted intake, uploads, request tracking

- **Requirements:** SCH-001…003, SCH-005, INT-001…012, PUB-012, STF-001 (requests/clarifications), STF-003, STF-004, NTF-002, GRW-001, GRW-002, GRW-004, SEC-002…004, SEC-007.
- **Design:** DF-06, DF-07, DF-08, S-AUTH-01, S-PUB-13, S-SCH-01…06, S-STF-01…03, C-05, C-06, C-08…C-11, C-15, C-16.
- **Scenarios:** AC-03, AC-04, AC-09 (requests/uploads part), SC-SCH-01…08, SC-STF-01, SC-STF-11 (manual share), SC-STF-12, SC-SEC-01, SC-SEC-02.
- **ADRs:** ADR-002, ADR-003, ADR-005, ADR-006 (matching), ADR-011 (manual channel), ADR-012.
- **Migrations:** `0005_orgs` (organisation, membership, address, invitation, referral_code stub), `0006_requests` (request, request_section, request_line with immutable orig_* trigger, request_line_change, message, internal_note, whatsapp_fallback), `0007_imports` (import_batch, import_row with unique constraints), RLS policies for O tables.
- **Events:** EV-school_registered, EV-school_invite_sent/opened/accepted, EV-request_created, EV-request_submitted, EV-request_confirmed_by_school, EV-import_completed, EV-whatsapp_fallback_recorded, EV-landing_viewed (bulk).
- **Tasks:** SL-2.1 orgs/memberships/staff approval · SL-2.2 org-scoped repository + RLS + isolation test harness · SL-2.3 request builder (catalogue search, sections, drafts) · SL-2.4 staff intake (paste, attachments, audio player, manual transcript, corrections) · SL-2.5 matcher (ISBN exact, ranked suggestions) and review drawer · SL-2.6 invitations (token, sign-in redirect, welcome panel, expired/revoked handling) · SL-2.7 uploads: XLSX/CSV mapping preview, DOCX/text parser, PDF/image manual review · SL-2.8 import idempotency + repeat flags · SL-2.9 timeline, messages, internal notes · SL-2.10 work queue tabs · SL-2.11 fallback recording · SL-2.12 seeds (schools, roles, sample lists, fixture XLSX/DOCX/audio).
- **Checks:** AC-03, AC-04 Playwright; isolation suite over every `/school` route and `/files/:id` (AC-09 part); import retry test (INV-RULE-05); invitation reuse tests (INV-RULE-14); upload type/size tests; events asserted.
- **Done when:** DS-2 steps 1–6 run (through school confirmation).

## SL-3 Recommendations, sourcing, quotes, acceptance → order

- **Requirements:** REC-001…003, SRC-001…006, QTE-001…009, ORD-008, STF-001 (sourcing, quotes ready), STF-006 (goods receipt).
- **Design:** DF-09, DF-10, DF-11, DF-14, S-SCH-07, S-SCH-08, S-SCH-09, S-STF-04…07.
- **Scenarios:** AC-05, AC-06, SC-SCH-09…12, SC-STF-04, SC-SEC-03.
- **ADRs:** ADR-007 (quote versioning, overlap, idempotent acceptance).
- **Migrations:** `0008_recommendations`, `0009_sourcing` (supplier, sourcing_line, goods_receipt, back_order), `0010_quotes` (quote, quote_version with immutability trigger and partial unique index, quote_line, quote_line_exclusion), add `request_line.qty_accepted` CHECK, `order.source_quote_id UNIQUE`.
- **Events:** EV-recommendation_requested, EV-recommendation_approved, EV-quote_sent, EV-quote_accepted, EV-quote_declined, EV-order_confirmed (school).
- **Tasks:** SL-3.1 recommendation request + staff builder + subset approval · SL-3.2 sourcing workspace + expected dates + goods receipt + FIFO back-order allocation · SL-3.3 quote builder (select quantities, overrides, fees, terms, expiry) · SL-3.4 quote snapshot/send + web view + print CSS · SL-3.5 PDF render (worker, e.g. Playwright print-to-PDF) · SL-3.6 acceptance transaction (locks, overlap, idempotency, audit) → order + allocation · SL-3.7 revisions/supersede/expiry job · SL-3.8 split shipment option · SL-3.9 school order view.
- **Checks:** AC-06 integration (parallel acceptance ×10 → 1 order; v1 acceptance rejected; overlapping quote rejected) and e2e; AC-05 e2e; snapshot immutability test (INV-RULE-08); school API payload test excludes cost/notes (SC-SEC-03).
- **Done when:** DS-2 runs through quote acceptance and order fulfilment (with manual payment from SL-1).

## SL-4 Coupons, credit terms, invoice handoff, payments, notifications

- **Requirements:** SCH-004, SCH-006, CPN-001…004, CRD-001…005, INV-001…006, PAY-003, PAY-005, ORD-006, STF-001 (handoff, overdue), STF-007, STF-008 (rest), NTF-001, NTF-004.
- **Design:** DF-03 (coupon), DF-12, S-SCH-10, S-STF-11…13.
- **Scenarios:** AC-07, AC-08, AC-09 (quotes/invoices/coupons), SC-PUB-13, SC-PUB-14, SC-SCH-13, SC-SCH-14, SC-STF-08…11.
- **ADRs:** ADR-008, ADR-009, ADR-011.
- **Migrations:** `0011_coupons`, `0012_credit` (credit_account), `0013_invoices` (external_invoice), `0014_notifications` (notification, template, consent).
- **Events:** EV-invoice_linked, EV-payment_recorded, EV-balance_overdue.
- **Tasks:** SL-4.1 membership verification + coupon engine with concurrency-safe redemption · SL-4.2 credit accounts, limit check + override audit, terms snapshot · SL-4.3 due-date basis + Lagos calculation + overdue job · SL-4.4 invoice handoff queue, export template, link with PDF, mismatch warning · SL-4.5 payments record/reverse/allocate, receipts · SL-4.6 school invoices & balance page · SL-4.7 notification engine (email + manual; SMS adapter) with templates and dedupe · SL-4.8 operational CSV exports.
- **Checks:** AC-07, AC-08 e2e; coupon concurrency (INV-RULE-09); balance property test (INV-RULE-07); due-date unit tests incl. month boundaries; notification dedupe test.
- **Done when:** DS-2 runs fully including invoice access and partial payment.

## SL-5 Reordering, referrals, reporting, release verification

- **Requirements:** INT-001 (duplicate), RPT-001…004, PUB-005, PUB-013…015, NTF-003, GRW-003, GRW-004 (reporting).
- **Design:** DF-04, DF-05, DF-13, DF-15, S-PUB-05, S-PUB-11, S-SCH-11, S-SCH-12, S-STF-14.
- **Scenarios:** AC-10, AC-11, SC-PUB-10…12, SC-SCH-15.
- **Migrations:** `0015_terms` (term with exclusion constraint), `0016_alerts`, `0017_referrals`, reporting materialised views.
- **Events:** EV-request_duplicated, EV-reorder_started, EV-stock_alert_subscribed, EV-share_clicked, EV-referral_landing, EV-referral_link_shared.
- **Tasks:** SL-5.1 duplicate & compare · SL-5.2 public reorder and alerts with consent · SL-5.3 SEO (sitemaps, structured data, OG images) · SL-5.4 referral codes and attribution · SL-5.5 funnel and commercial reports, north star, stall lists · SL-5.6 release verification (below).
- **Checks:** AC-10, AC-11; reports reconcile with DB totals; SC-SEC-03 analytics audit.
- **Release verification:** `/review` and fixes → `/qa` against SCENARIOS and DESIGN → run DS-1…DS-3 and record results here → update docs with gaps and live-provider setup → `/ship` within repository permissions.

## Deferred items (after Release 1)

Kept with dependencies and acceptance criteria in [PRD_MD.md §1.3](PRD_MD.md#13-deferred-items-d): INT-020 WhatsApp API intake, NTF-020 WhatsApp templates, INT-021 automated transcription, INV-020 invoicing API, PUB-030 reviews, PUB-031 public school booklists, SRC-020 supplier POs, PAY-020 in-portal invoice payment. Each plugs into an interface built in SL-2…SL-4, so none needs schema rework.

## Analytics checks per slice

Each slice's Playwright/integration tests assert that the slice's events (listed above) are written exactly once per triggering state change, with required properties, attribution where available, and no disallowed properties. Event dictionary: [PRD_MD.md §6](PRD_MD.md#6-event-dictionary).

## Dependencies for automation and live providers

| Provider | Needed for | Without it |
|---|---|---|
| Paystack (D-010): secret key, public key, webhook URL | Live prepaid checkout | Test (non-prod) + manual transfer |
| Email (Resend/Postmark/SMTP) | NTF-001 email | Manual share path |
| SMS (Termii or similar) | OTP by SMS, NTF-001 SMS | Email OTP; staff-assisted sign-in link |
| WhatsApp Business API | INT-020, NTF-020 | Manual copy/open WhatsApp |
| Transcription | INT-021 | Manual transcript |
| Payvidence API (if it exists) | INV-020 | Manual link + export |
| Object storage bucket | Uploads | MinIO locally; required in production |
| Hosting + managed Postgres | Production | Docker compose locally |

## Status log

| Date | Slice | Passed | Remaining | Next |
|---|---|---|---|---|
| 2026-12-04 | Docs | Think First and Plan docs drafted | Product-owner review; Q-001…Q-009 | SL-0 |
| 2026-12-04 | Docs | Product-owner answers recorded (D-009…D-015) | Hosting name; Payvidence API/import; POD cap | SL-0 |
| 2026-12-04 | SL-0 | Monorepo (web, worker, db, core, ui); migration 0000_init; seed (admin with all roles, default settings); Better Auth (email+password, email/phone OTP, TOTP) with staff role checks; private upload/finalise with size + magic-byte checks; `/files/:id` permission-checked signed downloads (404 for anything not permitted); proxy capturing first touch + EV-session_started; client event endpoint with allowlist; transactional outbox + idempotency helper; worker publishing outbox. Checks: lint, typecheck, 22 unit/integration tests (incl. 20-way concurrent idempotency, outbox exactly-once, analytics PII stripping), 10 Playwright checks at 390 px and 1280 px (home, sign-in, staff console, file 404, health, no mobile overflow). | Uploads not yet exercised against a real bucket (no Docker/MinIO in the build sandbox) — verify with `docker compose up` in SL-2. CI workflow written but not yet run on GitHub (push access pending). | SL-1 |
| 2026-12-04 | SL-1 | Catalogue, taxonomy, edition-level stock (ledger + allocations, CHECK 0 ≤ reserved ≤ on_hand), migrations 0001–0002 (pg_trgm search, append-only triggers); demo seed of 101 synthetic editions and 7 delivery zones; search by title/author/class/subject and exact ISBN; home, browse, class/subject, edition page with other-editions table, curated list, cart; checkout with server re-pricing, idempotent submit, pay on delivery (zones, ₦150k cap, phone code) and test / bank transfer / Paystack (inactive without keys) with signed webhook; reservation expiry job in the worker; order confirmation and tracking; Staff Console: work queue counts, orders list and detail (prepare, full or partial dispatch, deliver, cancel, record manual payment, returns), stock receipts and adjustments with movement history, catalogue CSV import (template, upload or paste, preview, idempotent commit, skipped-row report), sourcing enquiries, delivery zone settings (audited). Checks: lint, typecheck, 42 unit/integration tests (incl. 20 buyers for 1 copy, triple payment confirmation, checkout retry, price change, hold expiry, partial dispatch/return/cancel, double-clicked import commit), 20 Playwright checks at 390 px and 1280 px (AC-01 ISBN → test payment → confirmed, superseded edition offers sourcing, staff dispatch → delivered, catalogue import, no horizontal overflow on store and staff pages). | Paystack untested against live keys (no keys yet). Staff catalogue editing is by CSV import only (no single-edition form yet). Bug found and fixed: template example ISBN had a wrong check digit. | SL-2 |
