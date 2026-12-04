# PRD_MD.md — Bookdemics Product Requirements

Status: Draft v0.1 (2026-12-04). Owner: product owner. Scope review: `/plan-ceo-review` equivalent, by hand (D-001).
Business context and funnels: [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md). Decisions and assumptions: [DECISIONS_LOG.md](DECISIONS_LOG.md). Scenarios: [SCENARIOS.md](SCENARIOS.md). Slices: [PLAN.md](PLAN.md).

## 1. Release scope

### 1.1 Tiers

| Tier | Meaning |
|---|---|
| **L — Launch** | The smallest scope that delivers one successful public purchase and one successful school order end-to-end. Go-live blocker. |
| **R — Release 1** | Completes the brief. Required before Release 1 verification (all `AC-*` scenarios pass). Built in slices after launch-critical work, shipped behind feature flags where useful. |
| **D — Deferred** | Kept in the plan with dependencies and acceptance criteria; not required for Release 1. |

### 1.2 Launch scope (L) in one paragraph

Public: catalogue with edition-level SKUs and stock, search (title, partial title, author, ISBN, class, subject), browse, book page, cart, guest checkout with delivery zones, prepaid via test/manual provider or live provider when configured, eligible pay on delivery, transactional allocation, order confirmation and tracking. School: staff create an organisation and a request from pasted WhatsApp text with attachments, share a secure invitation, the school contact signs in and lands on the request, confirms it, staff quote the confirmed lines (sourcing status per line), the approver accepts, an order is created once, staff fulfil it, link the external invoice and record payments. Staff: work queue, catalogue and stock management, fulfilment, invoice handoff, payment recording. Analytics events for each of those steps.

Everything else in this PRD is R or D. Rationale: D-005.

### 1.3 Deferred items (D)

| ID | Item | Depends on | Acceptance criteria when picked up |
|---|---|---|---|
| INT-020 | Direct WhatsApp Business API intake (inbound messages create draft requests) | Meta WhatsApp Business account, verified number, BSP choice (Q-006) | Inbound text/doc/audio creates a draft request with the original attached; staff review required before school sees it; webhook idempotent on message ID. |
| NTF-020 | WhatsApp outbound template notifications | Same as INT-020, approved templates | Transactional templates only for opted-in contacts; manual share path still available. |
| INT-021 | Live automated transcription | Provider account (Q-007) | Transcript stored as a draft beside the audio; staff must confirm; manual field always available. |
| INV-020 | Live Payvidence API integration | Verified Payvidence API (D-011) | Issuance only marked after API confirmation; retries idempotent on order ID; manual link still possible. |
| PUB-030 | Customer reviews and ratings | Moderation policy | — |
| PUB-031 | Public school booklist pages (opt-in by school) | School consent flow | School opts in per list; no prices negotiated with school shown. |
| SRC-020 | Supplier purchase orders and supplier portal | Supplier process decision | — |
| PAY-020 | Online card/transfer payment for school invoices in portal | INV-020 or reconciliation design | — |

## 2. Roles

| Role | Scope | Key permissions |
|---|---|---|
| Visitor | Public | Browse, search, cart, guest checkout, sourcing enquiry, share |
| Customer | Own account | Order history, reorder, alerts, saved addresses, school membership claim |
| School buyer | One organisation | Create/edit requests, upload lists, request recommendations, message staff, view quotes/orders/invoices |
| School approver | One organisation | Everything a buyer can, plus accept quotes and approve split shipment |
| School admin | One organisation | Manage the organisation's users and addresses (subject to staff approval) |
| Staff: catalogue | Global | Titles, editions, prices, stock imports, stock adjustments |
| Staff: sales & sourcing | Global | Intake, requests, matching, recommendations, sourcing, quotes, invitations |
| Staff: fulfilment | Global | Allocation view, picking, dispatch, delivery, returns |
| Staff: finance | Global | Invoice handoff, payments, credit terms and limits, coupons, overdue |
| Staff: admin | Global | All of the above, users, roles, settings (zones, fees, terms, term dates, providers) |

One person may hold several roles (SCH-003, STF-002).

## 3. Functional requirements

Columns: **ID** · requirement · **Tier** · **Slice** · **Scenarios**. Design flows are listed in [DESIGN.md §6](DESIGN.md).

### 3.1 Public store (PUB)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| PUB-001 | Search by title, partial title, author, ISBN (10 or 13, with or without hyphens), class and subject, typo-tolerant, results grouped by title with editions listed. | L | SL-1 | AC-01, SC-PUB-01 |
| PUB-002 | Browse by school level, class, subject, curriculum/exam (e.g. NERDC, WAEC, NECO, BECE, Cambridge), publisher and category (textbook, workbook, literature, exam prep, general reading). | L | SL-1 | SC-PUB-02 |
| PUB-003 | Each edition and format is its own SKU with its own stock record. Books without ISBN supported via internal SKU. | L | SL-1 | AC-01 |
| PUB-004 | Book page shows title, author(s), edition, format, publisher, year, ISBN where available, class/subject tags, price in NGN, stock status (In stock / Low stock / Available to source, est. N days / Unavailable), delivery information, and other editions side by side. | L | SL-1 | AC-01 |
| PUB-005 | Indexable pages for book editions, classes, subjects and curated lists with canonical URLs, structured data (Book, Offer) and WhatsApp/Open Graph previews. | R | SL-5 | SC-PUB-12 |
| PUB-006 | Cart persists for guests (cookie) and merges into the account on sign-in. Cart shows stock warnings and price changes. | L | SL-1 | SC-PUB-06 |
| PUB-007 | Guest checkout with contact (name, phone, optional email), delivery address or pickup, delivery zone selection, delivery fee, payment method. Optional account creation after order. | L | SL-1 | AC-01, SC-PUB-04 |
| PUB-008 | Checkout revalidates price, stock, coupon eligibility, delivery fee and payment-method eligibility server-side on submit; any change is shown and requires the shopper to confirm again. | L | SL-1 | SC-PUB-06 |
| PUB-009 | Order confirmation page and message with order number; tracking page by order number + phone, or from account. | L | SL-1 | AC-01, SC-PUB-09 |
| PUB-010 | Pay on delivery appears only when the buyer and order qualify (BR-POD). | L | SL-1 | SC-PUB-05 |
| PUB-011 | Sourcing enquiry for unavailable editions (contact, quantity, needed-by); creates a staff queue item. | L | SL-1 | SC-PUB-03 |
| PUB-012 | Bulk-order entry point from header, book pages and cart into the School Portal landing page. | L | SL-2 | SC-SCH-01 |
| PUB-013 | Order history, reorder (re-adds current editions, flags changes), saved addresses. | R | SL-5 | SC-PUB-10 |
| PUB-014 | Opt-in back-in-stock and next-term reminders, separate from transactional messages. | R | SL-5 | SC-PUB-11 |
| PUB-015 | Share book pages and curated lists on WhatsApp with a referral code. | R | SL-5 | SC-PUB-12 |

### 3.2 School organisations and access (SCH)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| SCH-001 | A school is an organisation with users, roles, addresses, requests, quotes, orders, invoices, coupons and commercial terms. | L | SL-2 | AC-09 |
| SCH-002 | Self-registration of a school creates a *pending* organisation; staff approve access. Staff can create organisations directly. | L | SL-2 | SC-SCH-01 |
| SCH-003 | Permissions: `buyer` (prepare requests), `approver` (accept quotes, approve split shipments), `org_admin` (manage users/addresses). A user may hold several. | L | SL-2 | SC-SCH-09 |
| SCH-004 | Staff configure per-organisation commercial terms: price list or discount, credit eligibility, term (14/21/30), credit limit, POD eligibility, coupon eligibility. | R | SL-4 | AC-07 |
| SCH-005 | Every school record and every private download is restricted to members of the owning organisation and authorised staff. | L | SL-2 | AC-09, SC-SEC-01 |
| SCH-006 | A customer can claim school membership (for coupons) by invitation or by staff verification; coupon eligibility uses verified membership only. | R | SL-4 | AC-07, SC-PUB-13 |

### 3.3 Requests and intake (INT)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| INT-001 | Schools create a request from scratch, add catalogue titles, upload a list, or duplicate a previous request. | L (scratch, catalogue) / R (upload, duplicate) | SL-2, SL-5 | SC-SCH-02, AC-03, AC-10 |
| INT-002 | Requests support drafts, sections (class or department), per-line quantity, delivery deadline, accepted alternatives flag, notes, and clarification messages between school and staff. | L | SL-2 | SC-SCH-08 |
| INT-003 | Staff create a request for a school from pasted WhatsApp text, attach the original document or voice note, and record intake source (WhatsApp, phone, email, walk-in, portal) and staff member. | L | SL-2 | AC-04 |
| INT-004 | Staff get a copyable message and a secure, single-organisation invitation link to that request; after sign-in or sign-up the contact lands on the request. | L | SL-2 | AC-04 |
| INT-005 | Accepted inputs: XLSX, CSV, DOCX, pasted text, audio (m4a, mp3, ogg/opus, wav, aac), PDF (manual review only when extraction is unavailable). Images (JPG/PNG of a list) accepted for manual review. | L (text, audio, any file as attachment) / R (parsers) | SL-2 | AC-03, SC-SCH-04, SC-SCH-05 |
| INT-006 | Audio: when a transcription provider is configured, a draft transcript is generated; staff always have a manual transcription field. Corrections from audio are recorded as line changes linked to the attachment. | L (manual) / D (auto: INT-021) | SL-2 | AC-04 |
| INT-007 | Spreadsheets: sheet selection, header row detection, column mapping (title, quantity, ISBN, author, publisher, edition, subject, class, notes), preview, row-level validation and inline correction. Source file preserved unchanged. | R | SL-2 | AC-03, SC-SCH-03 |
| INT-008 | Imports are idempotent: re-submitting the same import (same file hash + mapping) does not create new lines. Lines that look repeated (same normalised title/ISBN + class within the request) are flagged for review, not dropped. | R | SL-2 | SC-SCH-06, SC-SCH-07 |
| INT-009 | Matching: exact ISBN first; otherwise ranked suggestions using title, author, publisher and edition similarity. Ambiguous (several close candidates) or conflicting instructions require review before the line is confirmed. | L (staff manual match) / R (suggestions) | SL-2 | AC-03 |
| INT-010 | The originally requested text, edition and quantity stay visible beside any proposed change, with who changed it, when, and why (including "from voice note"). | L | SL-2 | AC-04 |
| INT-011 | Request lifecycle: draft → submitted → in_review → (needs_clarification ↔ in_review) → confirmed → partially_quoted / quoted → closed / cancelled. Staff-created requests start `in_review` and move to `awaiting_school_confirmation` once shared. | L | SL-2 | AC-04 |
| INT-012 | School confirms a staff-prepared request with one action; changes after confirmation create a new revision of the request lines with history. | L | SL-2 | AC-04 |

### 3.4 Recommendations (REC)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| REC-001 | Schools request recommendations by class, subject, curriculum/exam, enrolment, intended use, budget per student or total, and deadline. | R | SL-3 | AC-05 |
| REC-002 | Staff propose titles per class/subject with rationale, edition, unit price, availability and alternatives. | R | SL-3 | AC-05 |
| REC-003 | Schools approve a subset (per line, with quantity) into a new or existing request; unapproved proposals stay visible as declined. | R | SL-3 | AC-05 |

### 3.5 Sourcing (SRC)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| SRC-001 | Sourcing workspace per request line: requested qty, available qty, qty to source, supplier, unit cost, expected availability date, proposed alternative, internal notes. | L (basic) / R (full) | SL-3 | AC-06 |
| SRC-002 | Supplier, cost and internal notes are staff-only. | L | SL-3 | SC-SEC-03 |
| SRC-003 | School sees per-line status: confirmed, awaiting sourcing (with expected date), alternative proposed, unavailable. | L | SL-3 | SC-SCH-11 |
| SRC-004 | Default sourcing estimate 3–5 days (configurable); staff can set a line's expected date; changes notify the school (NTF-001). | L | SL-3 | SC-STF-04 |
| SRC-005 | Sourced quantities are tracked separately from available stock until received into stock (goods receipt). | L | SL-3 | SC-STF-04 |
| SRC-006 | Optional split shipment: approver chooses ship-available-now vs wait-for-all; any extra delivery charge is shown before choice; outstanding quantities tracked. | R | SL-3 | SC-SCH-12 |

### 3.6 Quotes (QTE)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| QTE-001 | Requests, quotes and orders are separate linked records with independent states. | L | SL-3 | AC-06 |
| QTE-002 | Staff can quote confirmed lines while other lines remain in sourcing. A quote shows quoted, excluded and unresolved quantities per request line. Unresolved quantities stay on the request for follow-up. | L | SL-3 | AC-06 |
| QTE-003 | Overlap prevention: the sum of quantities across *accepted* quotes for a request line never exceeds the line's requested quantity (BR-QTE-OVERLAP). | L | SL-3 | AC-06 |
| QTE-004 | A sent quote is an immutable snapshot: edition, quantity, unit price, discounts, taxes where configured, delivery fee, totals, payment terms, supply estimates, expiry, version number. | L | SL-3 | AC-06 |
| QTE-005 | Revisions create a new version; the previous version becomes `superseded` and cannot be accepted. | L | SL-3 | AC-06 |
| QTE-006 | Readable web quote and printable/downloadable PDF of the same snapshot. | L (web+print CSS) / R (PDF) | SL-3 | AC-06 |
| QTE-007 | Only an approver can accept; acceptance records user, time, IP/user agent and version. Repeated or concurrent acceptance creates at most one order (idempotent). | L | SL-3 | AC-06, SC-SCH-09 |
| QTE-008 | Quotes expire at a configured time (default 7 days, Africa/Lagos end of day); expired quotes cannot be accepted; staff can re-issue. | L | SL-3 | SC-SCH-10 |
| QTE-009 | School can decline a quote or ask for changes with a message. | L | SL-3 | SC-SCH-08 |

### 3.7 Orders, inventory and fulfilment (ORD)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| ORD-001 | Stock per SKU tracks on-hand, reserved (allocated) and available-to-sell (= on-hand − reserved). Inbound sourced quantity tracked separately. | L | SL-1 | AC-02 |
| ORD-002 | Order confirmation and stock allocation happen in one transaction; available-to-sell can never go negative (BR-STOCK). | L | SL-1 | AC-02 |
| ORD-003 | Online-payment orders hold a short checkout reservation (default 15 min) that is released if payment is not verified. | L | SL-1 | SC-PUB-08 |
| ORD-004 | Order states: pending_payment → confirmed → preparing → partially_dispatched → dispatched → delivered; cancelled from any pre-dispatch state; returns post-delivery. Payment state tracked separately (ORD-006). | L | SL-1 | SC-STF-05 |
| ORD-005 | Cancellation releases allocations; dispatch decrements on-hand and reserved; returns re-add on-hand (if resaleable) — all via the stock ledger. | L | SL-1 | SC-STF-06, SC-STF-07 |
| ORD-006 | Payment state per order: unpaid, partially_paid, paid, overdue, refunded (derived from payment records and due date). | L | SL-1 / SL-4 | AC-08 |
| ORD-007 | History of every order state change and manual stock adjustment (who, when, reason). | L | SL-1 | SC-STF-03 |
| ORD-008 | School orders created from accepted quotes allocate available stock; lines awaiting sourcing are back-ordered and allocated on goods receipt (FIFO by order confirmation time). | L | SL-3 | AC-06 |
| ORD-009 | Shipments: one order may have several shipments; each shipment lists lines and quantities; delivery confirmation per shipment. | L | SL-1 | SC-STF-05 |

### 3.8 Payments and credit (PAY, CRD)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| PAY-001 | Prepaid checkout via a payment-provider interface. Without credentials, a clearly labelled **Test payment** (non-production) and **Manual bank transfer** method work end-to-end. | L | SL-1 | SC-PUB-04 |
| PAY-002 | Online payments are verified server-side (provider verify call) before an order is marked paid; webhooks verified by signature and processed idempotently by provider reference. | L | SL-1 | SC-PUB-07 |
| PAY-003 | Authorised finance staff record payments made outside the site (transfer, cash, POS, cheque) with amount, date, reference and evidence; payments can be allocated to an order/invoice; reversals recorded as new entries, never edits. | L | SL-1 / SL-4 | AC-08, SC-STF-09 |
| PAY-004 | Money stored as integer kobo; all totals computed server-side. | L | SL-1 | — |
| PAY-005 | Balance = invoice (or order) total − sum of allocated payments; shown to school users and staff; partial payments supported. | L | SL-4 | AC-08 |
| CRD-001 | Staff approve credit eligibility per school with term 14, 21 or 30 calendar days and a credit limit. | R | SL-4 | AC-07 |
| CRD-002 | Payment terms are snapshotted on the quote and the order. | R | SL-4 | AC-07 |
| CRD-003 | Due-date basis is configurable (external invoice date [default], dispatch date, delivery date, order date). Due date = basis date + term days, in Africa/Lagos. Due date shows "Due N days after invoice" until the basis date is recorded. | R | SL-4 | AC-07 |
| CRD-004 | Credit limit: a new credit order is blocked if outstanding credit + order total > limit, unless finance overrides with a reason (audited). | R | SL-4 | SC-STF-10 |
| CRD-005 | Overdue: balance > 0 after due date (Lagos end of day). | R | SL-4 | SC-SCH-14 |

### 3.9 Coupons (CPN)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| CPN-001 | Coupons: percentage or fixed kobo amount; validity window; total and per-customer/per-organisation usage limits; minimum order value; title/edition/category restrictions; stacking policy (none / with automatic discounts / with other coupons). | R | SL-4 | AC-07 |
| CPN-002 | School coupons apply only when the signed-in shopper has verified membership of an eligible organisation. | R | SL-4 | AC-07, SC-PUB-13 |
| CPN-003 | Usage limits hold under concurrency (BR-CPN). | R | SL-4 | SC-PUB-14 |
| CPN-004 | Restricted coupons are not discoverable by or usable for other organisations. | R | SL-4 | AC-09 |

### 3.10 Invoicing handoff (INV)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| INV-001 | Handoff queue of approved orders awaiting an invoice. Line-item export (CSV and copyable text) in the invoicing tool's column order (configurable template). | L | SL-1 / SL-4 | SC-STF-08 |
| INV-002 | Staff link an external invoice: invoice number (unique), invoice date, total, PDF upload or link. Invoice becomes `issued` only after this link or verified API confirmation. | L | SL-4 (basic in SL-3) | AC-08 |
| INV-003 | Receipts from the invoicing tool can be attached to payments. | R | SL-4 | AC-08 |
| INV-004 | Authorised school users see linked invoices, receipts, balance and due date. | L | SL-4 | AC-08 |
| INV-005 | `InvoicingProvider` interface with `manual` implementation; live API under INV-020. | R | SL-4 | — |
| INV-006 | Mismatch warning when the linked invoice total differs from the order total by more than ₦0. | R | SL-4 | SC-STF-08 |

### 3.11 Staff Console (STF)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| STF-001 | Work queue with tabs: new requests, clarifications, sourcing, quotes ready to send, dispatch, invoice handoff, overdue balances, sourcing enquiries; counts, ageing and assignee. | L (requests, quotes, dispatch, handoff) / R (all) | SL-1…SL-4 | SC-STF-01 |
| STF-002 | Role-based access: catalogue, sales & sourcing, fulfilment, finance, admin. | L | SL-1 | SC-STF-13 |
| STF-003 | Search and filters across requests, quotes, orders, organisations, customers. | L | SL-2 | SC-STF-01 |
| STF-004 | Timeline per request and order: state changes, messages (school-visible), internal notes (staff-only), attachments, notifications sent. | L | SL-2 | AC-04 |
| STF-005 | Catalogue and stock import: downloadable template, validation, preview, row-level results, idempotent commit. | L | SL-1 | SC-STF-02 |
| STF-006 | Manual stock adjustment with reason code; goods receipt for sourced items. | L | SL-1 / SL-3 | SC-STF-03 |
| STF-007 | Operational exports (CSV): orders, payments, outstanding balances, stock, sourcing list. | R | SL-4 | SC-STF-08 |
| STF-008 | Settings: delivery zones and fees, payment methods, POD rules, sourcing estimate, quote expiry, due-date basis, term dates, notification templates, providers. | L (zones, fees, methods) / R (rest) | SL-1, SL-4 | — |

### 3.12 Notifications (NTF)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| NTF-001 | Configurable transactional notifications: request received, clarification needed, quote available, sourcing update, dispatch, invoice available, payment due/overdue, order confirmed. Channels: email, SMS (when configured), WhatsApp (D). | R | SL-4 | SC-STF-11 |
| NTF-002 | Every notification has a manual share path: a copyable message plus link staff can paste into WhatsApp. Works with no provider configured. | L | SL-2 | SC-STF-11 |
| NTF-003 | Transactional and marketing messages are separate; marketing requires explicit opt-in, with one-click opt-out. | R | SL-5 | SC-PUB-11 |
| NTF-004 | Notification delivery via background jobs with retry and dedupe key per (event, recipient, channel). | R | SL-4 | — |

### 3.13 Growth and reporting (GRW, RPT)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| GRW-001 | WhatsApp-to-portal invitation experiment instrumented end to end (PRODUCT_BRIEF §8). | L | SL-2 | AC-04, AC-11 |
| GRW-002 | Staff record a WhatsApp fallback (step + reason) on a request or organisation. | L | SL-2 | SC-STF-12 |
| GRW-003 | School referral link per school contact; referred school landing; attribution to referring organisation. No private data exposed. | R | SL-5 | SC-SCH-15 |
| GRW-004 | First-touch and last-touch source (UTM, referrer, referral code, invitation) captured on session, carried to customer/organisation, request and order. | L (capture) / R (reporting) | SL-1, SL-2 | AC-11 |
| RPT-001 | Configurable school terms (name, start, end) used for reporting and north-star calculation. | R | SL-5 | AC-11 |
| RPT-002 | Funnel reports for F-PUB and F-SCH stages by source and period, showing stage-to-stage conversion and median time between stages. | R | SL-5 | AC-11 |
| RPT-003 | Commercial report: request→quote time, quote→order conversion, fulfilled value, gross margin (where cost known), outstanding, overdue, cash collected; accepted, fulfilled and collected tracked as separate milestones. | R | SL-5 | AC-11 |
| RPT-004 | Next-term duplication: duplicate a previous request; show per-line diff for edition (newer edition exists), price change, availability change, withdrawn title. | R | SL-5 | AC-10 |

### 3.14 Security and non-functional (SEC, NFR)

| ID | Requirement | Tier | Slice | Scenarios |
|---|---|---|---|---|
| SEC-001 | Server-side validation of all inputs. | L | all | — |
| SEC-002 | Organisation ownership enforced on every school record and private download (SCH-005). | L | SL-2 | AC-09 |
| SEC-003 | Private object storage; downloads via short-lived signed URLs issued after permission check. | L | SL-2 | SC-SEC-01 |
| SEC-004 | Upload limits: 20 MB per document, 25 MB per audio, 10 files per submission; allowlisted MIME types verified by content sniffing; malware scan hook. | L | SL-2 | SC-SEC-02 |
| SEC-005 | Audit history for quote acceptance, stock changes, invoice linkage, payment updates, credit terms, coupon changes and role changes. | L | all | SC-STF-03 |
| SEC-006 | Secrets in environment configuration only. | L | SL-1 | — |
| SEC-007 | Invitation tokens: random 256-bit, hashed at rest, single organisation, expire after 14 days, revocable; reuse after acceptance only signs in, never grants another org. | L | SL-2 | AC-04 |
| SEC-008 | Rate limits on sign-in, OTP, checkout submit, coupon validation and enquiry forms. | L | SL-1 | — |
| NFR-001 | Mobile-first; usable on 3G/4G; LCP < 2.5 s on product and search pages (p75, 4G). | L | SL-1 | — |
| NFR-002 | WCAG 2.2 AA. | L | all | — |
| NFR-003 | Customer-facing dates in Africa/Lagos; currency NGN with ₦ and thousands separators. | L | all | — |
| NFR-004 | Backups daily, point-in-time recovery for the database. | L | SL-1 | — |

## 4. Business rules

| ID | Rule |
|---|---|
| BR-STOCK | `available = on_hand − reserved ≥ 0` at all times per SKU. Allocation takes a row lock on the stock record; if available < requested, allocation fails for that line. |
| BR-POD | POD shown only if: method enabled; delivery zone is POD-eligible (zones in Lagos, Abuja and Port Harcourt, D-013); order total ≤ POD cap (default ₦150,000, A-004); all lines in stock (no sourcing); buyer phone verified by OTP *or* buyer is a verified school member with POD eligibility; buyer has no unpaid failed POD in the last 90 days. |
| BR-CPN | Coupon redemption reserves one use inside the order transaction (unique per order); usage counts never exceed limits under concurrency. |
| BR-QTE-OVERLAP | For each request line, Σ quantity on lines of quotes in state `accepted` ≤ requested quantity. A new quote version can only include quantities not already covered by an accepted quote. |
| BR-QTE-ACCEPT | Only the latest `sent` version of a quote, not expired, accepted by an approver of the owning organisation. Acceptance is idempotent on (quote_id) — the second request returns the existing order. |
| BR-DUE | Due date = basis date (per org/order snapshot; default external invoice date) + term days; displayed in Africa/Lagos; overdue from 00:00 Lagos the day after the due date. |
| BR-BAL | Balance = invoiced total (or order total until invoiced) − Σ allocated payment amounts + Σ reversals. Never stored as a mutable number without a recomputation check (DATA_MODEL INV-RULE-07). |
| BR-TAX | Tax lines configurable per category; books and workbooks 0% VAT (D-012). |
| BR-PRICE | Public price per edition. Organisation price lists or discounts override for portal quotes. Coupons apply to the public store. Quotes snapshot whatever price was applied. |
| BR-SRC-EST | Default expected availability = today + configured sourcing days (default 5 business days upper bound shown as "3–5 days"). |
| BR-INVITE | An invitation binds the accepting user to the inviting organisation with the role in the invite; the request link checks membership on every view. |

## 5. Measurable outcomes (Release 1)

| Outcome | Measure | Target |
|---|---|---|
| Correctness | Oversell incidents; duplicate orders; balance mismatches in reconciliation | 0 / 0 / 0 |
| Speed | Median request-confirmed → quote-sent for in-stock lines | < 48 h (provisional) |
| Adoption | Share of school requests as portal records | ≥ 50% (provisional) |
| Conversion | Quote → order (org level) | Baseline, then target |
| Public | Checkout completion; add-to-cart rate | Baseline, then target |
| Reliability | Checkout submit p95 | < 1.5 s |

## 6. Event dictionary

Principles (ADR-010): business events are emitted **server-side** inside or immediately after the committing transaction via an outbox; client events are for UI intent only (view, click, search). No event carries document contents, message text, audio, quote line contents, supplier costs, names, phone numbers or emails. Identity: `anonymous_id` (cookie), `user_id`, `organisation_id` (school conversions are counted per organisation). Attribution: `first_touch` and `last_touch` (`source`, `medium`, `campaign`, `referral_code`, `invite_id`) are attached from the session/organisation/request record.

Common properties on every event: `event_id` (UUID, dedupe key unless stated), `occurred_at`, `anonymous_id?`, `user_id?`, `organisation_id?`, `channel` (`public` | `portal` | `staff`), `device` (`mobile` | `desktop`), `attribution`.

| Event | Trigger | Side | Required properties | Dedupe rule | Metric(s) |
|---|---|---|---|---|---|
| EV-session_started | First request of a new session (30 min inactivity) | Server (middleware) | landing_path, source/medium/campaign, referral_code? | one per session_id | Acquisition by source |
| EV-landing_viewed | View of home, bulk-order landing, class/subject/list page | Client | page_type, slug | per session+path per 30 min | Acquisition |
| EV-search_performed | Search submitted | Client | query_type (isbn/title/author/class/subject), result_count, has_filters | none (counted) | Search success rate (result_count>0) |
| EV-edition_viewed | Book page view | Client | sku_id, title_id, stock_status | per session+sku | Activation |
| EV-cart_item_added | Item added | Server | sku_id, qty, unit_price_kobo, stock_status | event_id | **F-PUB activation** |
| EV-checkout_started | Checkout page loaded with non-empty cart | Server | cart_value_kobo, item_count | per cart per hour | Checkout funnel |
| EV-order_confirmed | Order enters `confirmed` | Server (outbox) | order_id, order_type (public/school), value_kobo, discount_kobo, payment_method, is_repeat, term_id? | order_id | **F-PUB/F-SCH revenue**, AOV, repeat rate |
| EV-payment_verified | Online payment verified | Server | order_id, amount_kobo, provider | provider_reference | Revenue |
| EV-order_fulfilled | Order enters `delivered` (all shipments) | Server | order_id, order_type, value_kobo, term_id | order_id | **North star**, fulfilled value |
| EV-sourcing_enquiry_submitted | Enquiry created | Server | sku_id?, qty | enquiry_id | Unmet demand |
| EV-stock_alert_subscribed | Opt-in alert | Server | sku_id, alert_type | user+sku+type | Retention |
| EV-reorder_started | Reorder from history | Server | source_order_id, lines | event_id | Retention |
| EV-share_clicked | Share button | Client | object_type (book/list/referral), object_id | none | Referral |
| EV-referral_landing | Visit with referral code | Server | referral_code, referrer_type (customer/organisation) | per session+code | Referral |
| EV-school_registered | Org self-registration or staff creation | Server | organisation_id, created_by (self/staff) | organisation_id | F-SCH acquisition |
| EV-school_invite_sent | Staff generate/copy invitation | Server | invite_id, request_id?, intake_source | invite_id | **GRW-001** |
| EV-school_invite_opened | Invitation link opened (valid token) | Server | invite_id | invite_id (first open only) | **GRW-001** |
| EV-school_invite_accepted | User signed in/up and joined via invite | Server | invite_id, is_new_user | invite_id | GRW-001 |
| EV-request_created | Request record created | Server | request_id, created_by (school/staff), intake_source, line_count | request_id | Intake volume |
| EV-request_submitted | School submits (or staff marks usable for staff-created) | Server | request_id, line_count, has_upload, intake_source | request_id+revision | **F-SCH activation** |
| EV-request_confirmed_by_school | School confirms staff-prepared list | Server | request_id, invite_id?, minutes_since_invite_open | request_id+revision | **F-SCH activation**, GRW-001 |
| EV-import_completed | Import committed | Server | import_id, file_type, rows_total, rows_valid, rows_flagged | import_id | Intake quality |
| EV-recommendation_requested | Recommendation request submitted | Server | rec_request_id, classes_count | rec_request_id | Activation |
| EV-recommendation_approved | School approves subset | Server | rec_request_id, proposed_count, approved_count | rec_request_id | Activation |
| EV-request_duplicated | Duplicate previous request | Server | source_request_id, new_request_id, changed_lines | new_request_id | **F-SCH retention** |
| EV-quote_sent | Quote version sent | Server | quote_id, version, line_count, value_kobo, hours_since_request_confirmed | quote_id+version | Request→quote time |
| EV-quote_accepted | Accepted | Server (outbox) | quote_id, version, value_kobo, payment_terms | quote_id | **F-SCH revenue**: quote→order |
| EV-quote_declined | Declined | Server | quote_id, version, reason_code | quote_id+version | Loss reasons |
| EV-invoice_linked | External invoice linked | Server | order_id, invoice_id, amount_kobo, basis_date | invoice_id | Collections |
| EV-payment_recorded | Manual payment recorded or reversed | Server | payment_id, order_id?, invoice_id?, amount_kobo, method, is_reversal | payment_id | Cash collected |
| EV-balance_overdue | Daily job finds a balance newly overdue | Server (job) | invoice_id, organisation_id, amount_kobo, days_overdue | invoice_id+due_date | Overdue |
| EV-whatsapp_fallback_recorded | Staff record fallback | Server | request_id?, step, reason_code | event_id | GRW-001 friction |
| EV-referral_link_shared | School contact copies/shares link | Client | referral_code | none | Referral |

Attribution rules: first touch stored on the anonymous profile at first session and copied to the user/organisation on creation; last non-direct touch updated per session; request and order copy both at creation time (immutable). Invite-based school entries set `source=whatsapp_invite`, `invite_id`. Referral codes resolve to customer or organisation; self-referral ignored.

Data protection: event properties pass an allowlist at the emitter (ADR-010); unknown properties are dropped and logged.
