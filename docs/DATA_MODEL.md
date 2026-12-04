# DATA_MODEL.md — Entities, ownership, lifecycles and invariants

Status: Draft v0.1 (2026-12-04). Stack: PostgreSQL + Drizzle (ADR-001). Conventions: UUID `id` PK; `created_at`, `updated_at` `timestamptz`; money `bigint` kobo (`*_kobo`); soft delete only where stated; `organisation_id` on every school-owned row (ownership column **O**). Staff-only columns marked **S**.

## 1. Ownership summary

| Owner | Entities |
|---|---|
| Global (staff-managed) | title, edition/SKU, taxonomy, supplier, location, stock_level, stock_movement, delivery_zone, coupon (definition), settings, term |
| Organisation (**O**) | organisation, membership, address (org), request, request_section, request_line, import_batch/import_row (when target is a request), attachment (request), recommendation_request/proposal, quote/quote_version/quote_line, order (school), shipment, external_invoice, payment_allocation (school), credit_account, invitation, referral_code (org) |
| Customer | customer profile, address (customer), cart, public order, alert subscription |
| Staff-only | sourcing_line (**S**), internal_note (**S**), supplier costs (**S**), audit_log, webhook_event, idempotency_key, outbox_event |

School users can read rows only where `organisation_id ∈ their memberships`, enforced by repository helpers and RLS (ADR-002). Staff-only tables are never joined into portal queries.

## 2. Catalogue

**title** — work-level record: `name`, `subtitle`, `authors[]`, `series`, `description`, `category` (textbook, workbook, literature, exam_prep, general), `slug` unique.

**edition** (= SKU) — `title_id`, `sku` unique (internal, e.g. `BD-000123`), `isbn13` nullable **unique where not null**, `isbn10` nullable, `edition_label` ("5th ed."), `format` (paperback, hardback, ebook-not-sold), `publisher_id`, `publication_year`, `price_kobo` (> 0), `status` (active, superseded, withdrawn), `superseded_by_edition_id` nullable, `cover_asset_id` nullable, `cover_licence` text, `weight_g`, search `tsvector`. Books without ISBN are supported (`isbn13` null; `sku` always present).

**taxonomy**: `level` (nursery, primary, junior secondary, senior secondary, tertiary, general), `class` (e.g. JSS1, Primary 4; belongs to a level), `subject`, `curriculum` (NERDC, WAEC, NECO, BECE, Cambridge…), join tables `edition_class`, `edition_subject`, `edition_curriculum`. `curated_list` + `curated_list_item` for public lists.

**publisher**, **supplier** (**S**: contact, lead-time days).

## 3. Inventory

**location** — A-001 single location seeded.

**stock_level** — PK `(edition_id, location_id)`; `on_hand int`, `reserved int`; `CHECK (reserved >= 0 AND on_hand >= reserved)`; `available` = generated column `on_hand − reserved`; `inbound_sourced int` (`>= 0`) tracked separately (SRC-005); `version` for optimistic reads.

**stock_movement** (append-only) — `edition_id`, `location_id`, `type` (receipt, adjustment, reservation, reservation_release, allocation_convert, dispatch, return, import), `qty_on_hand_delta`, `qty_reserved_delta`, `reason_code`, `note`, `actor_id`, `ref_type`/`ref_id` (order, shipment, import, sourcing receipt), `idempotency_key` **unique where not null**.

**allocation** — `order_line_id`, `edition_id`, `location_id`, `qty`, `state` (reserved → allocated → dispatched | released), `expires_at` (checkout holds). `CHECK qty > 0`. Σ active allocation qty per edition/location = `stock_level.reserved` (INV-RULE-02).

**back_order** — order_line quantity not yet allocated; FIFO by `order.confirmed_at` on goods receipt (ORD-008).

## 4. Organisations and people

**user** — auth identity (phone and/or email, verified flags). **customer_profile** — `user_id`, marketing consent flags with timestamps, first/last touch attribution.

**organisation** — `name`, `type` (school), `status` (pending → active → suspended), `school_level[]`, `address`, `pod_eligible`, `coupon_eligible`, `org_discount_bp` (basis points, A-012), first/last touch attribution, `referred_by_organisation_id`.

**membership** — `(user_id, organisation_id)` unique; `roles` subset of {buyer, approver, org_admin}; `status` (invited, pending_approval, active, removed); `verified_by` staff for coupon eligibility (SCH-006).

**staff_role** — `(user_id, role)` unique; roles catalogue, sales_sourcing, fulfilment, finance, admin.

**address** — owner either `organisation_id` or `customer_user_id` (CHECK exactly one); contact name, phone, line1, area, city, state, `delivery_zone_id`, Plus-code/landmark.

**invitation** (**O**) — `organisation_id`, `request_id` nullable, `contact_name`, `phone`/`email`, `roles`, `token_hash` unique, `expires_at` (+14 d), `status` (active, accepted, revoked, expired), `opened_at` (first), `accepted_by_user_id`, `accepted_at`, `created_by_staff_id`, `intake_source`. Accepting is idempotent: same user re-accepting is a no-op; a different user after acceptance is rejected (SEC-007).

**credit_account** (**O**) — `organisation_id` unique, `status` (none, approved, suspended), `term_days` ∈ {14, 21, 30}, `limit_kobo`, `due_basis` (invoice_date default, dispatch_date, delivery_date, order_date), `approved_by`, `approved_at`. Changes audited.

## 5. Requests and intake

**request** (**O**) — `ref` (R-nnnn), `organisation_id`, `title`, `term_id` nullable, `status`, `created_by_type` (school, staff), `created_by_user_id`, `intake_source` (portal, whatsapp, phone, email, walk_in, recommendation, duplicate), `source_request_id` (duplicates), `delivery_deadline` (date), `revision int`, attribution snapshot, `assigned_staff_id`.

Request states and allowed transitions:

```
draft ──submit──▶ submitted ──staff picks up──▶ in_review
(staff-created) in_review ──share/invite──▶ awaiting_school_confirmation ──school confirms──▶ confirmed
in_review ⇄ needs_clarification
in_review ──staff confirms (school-submitted lists)──▶ confirmed
confirmed ──first quote sent──▶ quoted (all lines covered) | partially_quoted
partially_quoted/quoted ──all lines accepted, excluded or cancelled──▶ closed
any pre-closed ──cancel──▶ cancelled
confirmed/partially_quoted ──school edits lines──▶ in_review (revision + 1)
```

**request_section** (**O**) — `request_id`, `name` (class/department), `sort`.

**request_line** (**O**) — `request_id`, `section_id`, original fields (**immutable after creation**): `orig_text`, `orig_title`, `orig_author`, `orig_publisher`, `orig_edition`, `orig_isbn`, `orig_qty`, `orig_class`, `orig_notes`, `source_attachment_id`, `import_row_id` **unique where not null**; current fields: `edition_id` nullable, `qty_requested` (> 0), `match_status` (unmatched, suggested, ambiguous, matched, needs_review, unavailable), `line_status` (open, confirmed, awaiting_sourcing, alternative_proposed, excluded, cancelled), `accept_alternatives` bool, `qty_accepted` (Σ accepted quote quantities, `CHECK 0 <= qty_accepted <= qty_requested`), `repeat_group_key` (flag), `expected_available_on` date.

**request_line_change** — append-only history: `request_line_id`, field, old, new, `reason`, `source` (school, staff, voice_note, document), `attachment_id`, `audio_offset_s`, `actor_id`, `at`.

**attachment** (**O** when linked to a request) — `organisation_id` nullable (staff/global uploads), `owner_type/owner_id`, `storage_key` unique, `filename` (display only), `mime`, `bytes`, `sha256`, `scan_status` (pending, clean, infected, skipped), `kind` (document, spreadsheet, audio, image, pdf, invoice_pdf, receipt), `transcript_draft`, `transcript_confirmed`, `uploaded_by`.

**import_batch** — `target_type` (request, catalogue, stock), `target_id`, `attachment_id`, `file_sha256`, `sheet`, `header_row`, `mapping jsonb`, `mapping_hash`, `status` (staged → committed | discarded | failed), counts; **unique (target_type, target_id, file_sha256, mapping_hash) where status <> 'discarded'**. **import_row** — `batch_id`, `row_number` (unique per batch), `raw jsonb`, `parsed jsonb`, `errors[]`, `warnings[]`, `resolution` (keep, skip, merge_into), `committed_line_id`.

**message** (**O**) — `request_id`/`quote_id`/`order_id`, `author_id`, `body`, `visibility` (school_visible); **internal_note** (**S**) separate table so it can never leak through a school query.

**whatsapp_fallback** — `organisation_id`, `request_id` nullable, `step` (sign_in, review_list, upload, quote, payment, other), `reason_code`, `note`, `staff_id`.

## 6. Recommendations

**recommendation_request** (**O**) — classes (jsonb: class, subjects, enrolment, curriculum), `intended_use`, `budget_kobo`, `budget_basis` (per_pupil, total), `deadline`, `status` (submitted, in_progress, proposed, partially_approved, approved, closed). **recommendation_proposal** (**O**) — `edition_id`, `class`, `subject`, `suggested_qty`, `unit_price_kobo` (snapshot), `availability` snapshot, `rationale`, `status` (proposed, approved, declined), `approved_qty`, `request_line_id` (after approval, unique).

## 7. Sourcing (staff-only)

**sourcing_line** (**S**) — `request_line_id` (or `back_order_id`), `edition_id`, `qty_to_source`, `supplier_id`, `unit_cost_kobo`, `expected_on`, `status` (to_source, ordered_from_supplier, partially_received, received, failed, alternative_proposed), `alternative_edition_id`, `notes`. **goods_receipt** — `sourcing_line_id`, `qty`, `received_at`, writes `stock_movement(receipt)` and decrements `stock_level.inbound_sourced` in one transaction; triggers back-order allocation.

## 8. Quotes

**quote** (**O**) — `ref`, `request_id`, `organisation_id`, `status` (draft, sent, accepted, declined, expired, superseded_all, cancelled), `current_version_id`, `accepted_version_id` nullable, `order_id` **unique** nullable.

**quote_version** (**O**) — `quote_id`, `version int` (unique per quote), `status` (draft, sent, superseded, accepted, declined, expired), `sent_at`, `expires_at`, `subtotal_kobo`, `discount_kobo`, `tax_kobo`, `delivery_fee_kobo`, `split_shipment_fee_kobo`, `total_kobo`, `payment_terms jsonb` (method, term_days, due_basis), `supply_notes`, `pdf_attachment_id`, `accepted_by_user_id`, `accepted_at`, `accept_ip`, `accept_user_agent`. **Immutable once `sent`** (DB trigger rejects updates except status transitions and acceptance fields).

**quote_line** (**O**) — `quote_version_id`, `request_line_id`, `edition_id`, edition snapshot (title, edition label, ISBN, publisher), `qty`, `unit_price_kobo`, `discount_kobo`, `tax_kobo`, `line_total_kobo`, `supply_status` (in_stock, sourcing_by_date), `expected_on`. Excluded/unresolved lines are recorded as `quote_line_exclusion(request_line_id, qty, reason)` for display.

Quote version transitions: `draft → sent → (accepted | declined | expired | superseded)`; only one `sent` version per quote at a time (partial unique index `WHERE status='sent'`).

## 9. Orders, shipments, invoices, payments

**order** — `ref`, `type` (public, school), `organisation_id` (**O**, null for public), `customer_user_id` nullable, guest contact (encrypted phone/email), `source_quote_id` **unique** nullable, `status`, `payment_status`, `payment_method` (prepaid_online, manual_transfer, test, pod, credit), `payment_terms` snapshot (jsonb), `due_basis_date` nullable, `due_date` nullable, totals (kobo), `coupon_redemption_id`, delivery address snapshot, `delivery_zone_id`, attribution snapshot, `term_id`, `confirmed_at`, `idempotency_key` **unique**.

Order states: `pending_payment → confirmed | expired | cancelled`; `confirmed → preparing → partially_dispatched → dispatched → delivered`; `confirmed|preparing|partially_dispatched → cancelled` (undispatched quantities released); `delivered → (returns recorded on lines)`. Payment status derived: `unpaid | partially_paid | paid | overdue | refunded`.

**order_line** — `order_id`, `edition_id`, snapshot fields, `qty`, `unit_price_kobo`, `discount_kobo`, `line_total_kobo`, `quote_line_id` unique nullable, `qty_allocated`, `qty_dispatched`, `qty_delivered`, `qty_returned`; CHECKs `qty_returned <= qty_delivered <= qty_dispatched <= qty_allocated <= qty`.

**shipment** — `order_id`, `ref`, `status` (planned, packed, dispatched, delivered, failed), `carrier`/`rider`, `dispatched_at`, `delivered_at`, `delivery_fee_kobo`. **shipment_line** — `shipment_id`, `order_line_id`, `qty`.

**order_status_history** — append-only: from, to, actor, reason, at.

**external_invoice** (**O** for school) — `order_id`, `number` **unique**, `invoice_date`, `total_kobo`, `status` (pending_handoff, issued, void), `attachment_id` or `url`, `linked_by`, `linked_at`, `provider` (manual, api), `provider_ref` unique nullable. Linking sets `order.due_basis_date` (when basis = invoice_date) and `order.due_date`.

**payment** — `method` (online, transfer, cash, pos, cheque, reversal), `amount_kobo` (non-zero; negative only for reversal), `paid_at`, `reference`, `provider`, `provider_reference` **unique where not null**, `reverses_payment_id` unique nullable, `evidence_attachment_id`, `receipt_attachment_id` (from invoicing tool), `recorded_by`, `idempotency_key` **unique**. **payment_allocation** — `payment_id`, `order_id` or `external_invoice_id`, `amount_kobo`; Σ allocations of a payment ≤ payment amount.

**webhook_event** — `(provider, event_id)` unique, raw payload (encrypted), `processed_at`, `result`.

## 10. Coupons and carts

**coupon** — `code` unique (case-insensitive), `type` (percent, fixed), `value`, `starts_at`, `ends_at`, `max_redemptions`, `max_per_customer`, `max_per_organisation`, `min_order_kobo`, `restricted_to_organisation_ids[]` (school coupons), `eligible_edition_ids[]`/`category[]`, `stacking` (none, with_auto, with_coupons), `status`, `redemption_count`. **coupon_redemption** — `coupon_id`, `order_id` **unique**, `user_id`, `organisation_id`, `discount_kobo`. Redemption in order transaction: lock coupon row, check counts, insert redemption, increment count (`CHECK redemption_count <= max_redemptions`).

**cart** / **cart_line** — anonymous_id or user_id; lines keyed `(cart_id, edition_id)` unique.

**delivery_zone** — name, areas, fee_kobo, eta text, pod_eligible, active. **settings** — key/value jsonb with audit. **term** — name, `starts_on`, `ends_on` (no overlap: exclusion constraint on daterange).

## 11. Attribution, analytics, audit, infra

**touch** — `anonymous_id`, `user_id`, `source`, `medium`, `campaign`, `referral_code`, `invite_id`, `landing_path`, `at`. First/last touch copied (immutable) onto organisation, customer_profile, request and order.

**referral_code** — `code` unique, `owner_type` (customer, organisation_member), `owner_id`, `organisation_id` nullable.

**analytics_event** — `event_id` unique, `name`, `occurred_at`, ids, `props jsonb` (allowlisted), attribution. **outbox_event** — `id`, `topic`, `payload`, `dedupe_key` unique, `published_at`.

**audit_log** — `actor_id`, `action`, `entity_type`, `entity_id`, `before jsonb`, `after jsonb`, `ip`, `at`; written in the same transaction for: quote acceptance, stock movements (via stock_movement), invoice link/void, payments/reversals, credit changes, coupon changes, membership/role changes, settings.

**idempotency_key** — `(scope, key)` unique, `request_hash`, `response jsonb`, `created_at`; expires after 24 h (job).

## 12. Invariants (must hold under concurrency and retries)

| ID | Invariant | Enforcement |
|---|---|---|
| INV-RULE-01 | No oversell: `0 ≤ reserved ≤ on_hand` per stock row | CHECK constraint + row lock in allocation (ADR-007) |
| INV-RULE-02 | `stock_level.reserved` = Σ active allocation qty; `on_hand` = Σ movements | Same-transaction writes via inventory service; nightly reconciliation job alerts |
| INV-RULE-03 | One order per accepted quote | `order.source_quote_id UNIQUE`; `quote.order_id UNIQUE`; acceptance locks quote row; idempotency key |
| INV-RULE-04 | Accepted quantities never exceed requested | `request_line.qty_accepted <= qty_requested` CHECK updated in acceptance transaction |
| INV-RULE-05 | No duplicate import lines on retry | `import_batch` unique (target, sha256, mapping) + `request_line.import_row_id UNIQUE` + staged→committed status lock |
| INV-RULE-06 | One payment per provider transaction; webhooks processed once | `payment.provider_reference UNIQUE`; `webhook_event (provider, event_id) UNIQUE` |
| INV-RULE-07 | Consistent balances | Balance derived from allocations; payments immutable (reversal rows); Σ allocations ≤ payment amount; nightly check |
| INV-RULE-08 | Sent quote versions immutable; one live sent version per quote | Trigger + partial unique index |
| INV-RULE-09 | Coupon redemptions ≤ limits | Coupon row lock + CHECK + `coupon_redemption.order_id UNIQUE` |
| INV-RULE-10 | Invoice number unique and issued only after link/API confirmation | `external_invoice.number UNIQUE`; status machine |
| INV-RULE-11 | Organisation isolation | `organisation_id NOT NULL` on O tables; repository helpers; RLS |
| INV-RULE-12 | Original request content preserved | `orig_*` columns immutable (trigger); attachments never overwritten |
| INV-RULE-13 | Order line quantity chain `returned ≤ delivered ≤ dispatched ≤ allocated ≤ qty` | CHECK constraints |
| INV-RULE-14 | Invitation binds to one organisation and one accepting user | `token_hash UNIQUE`; `accepted_by_user_id` set once (conditional update) |

Lock ordering to avoid deadlocks: quote → request_lines (by id) → coupon → stock_levels (by edition_id) → order.
