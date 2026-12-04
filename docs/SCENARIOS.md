# SCENARIOS.md — Testable scenarios

Status: Draft v0.1 (2026-12-04). Each scenario: **Role**, **Given** (starting state), **When** (actions), **Then** (expected outcome), links to requirements (PRD_MD.md) and design flows (DESIGN.md). Seed data names refer to DEMO_STORY.md §1. Automated test location noted as `[unit]`, `[integration]` (DB), `[e2e]` (browser).

## 1. Release 1 acceptance scenarios (from the brief)

### AC-01 Parent buys the correct edition by ISBN — `[e2e]`
Links: PUB-001, PUB-003, PUB-004, PUB-007, PUB-009, PAY-001 · DF-01, DF-03
- **Role:** Visitor (Parent persona Ngozi), mobile width.
- **Given:** Title "New Horizon Mathematics for JSS 1" has two editions: 4th ed. 2014 (ISBN 978-0-00-000001-9, 0 in stock) and 5th ed. 2023 (ISBN 978-0-00-000002-6, 12 in stock, ₦6,500). Delivery zone "Abuja Central" ₦2,000. Test payment enabled.
- **When:** Search "978-0-00-000002-6" → lands on the 5th ed. page with "Matched ISBN" → views Other editions table showing 4th ed. as Unavailable → adds 1 to cart → checkout as guest (Abuja Central, Test payment) → completes test payment.
- **Then:** Order confirmed page shows order number, 5th edition with ISBN, total ₦8,500; 5th ed. on-hand 12, reserved 1, available 11; events `EV-search_performed`(isbn), `EV-edition_viewed`, `EV-cart_item_added`, `EV-checkout_started`, `EV-order_confirmed` recorded once each.

### AC-02 Two shoppers race for the last copy — `[integration]` + `[e2e]`
Links: ORD-001, ORD-002, ORD-003, BR-STOCK · DF-03
- **Given:** SKU "The Harmattan Bridge, Savannah Press 2019 PB" on-hand 1, reserved 0.
- **When:** Shopper A and shopper B submit checkout concurrently (integration: 20 parallel submits).
- **Then:** Exactly one allocation/reservation succeeds; the other receives "Sorry, the last copy was just taken" with options to remove or submit a sourcing enquiry; available never < 0; one ledger reservation row; no order in `confirmed` for the loser.

### AC-03 School uploads XLSX with invalid rows and ambiguous editions — `[e2e]`
Links: INT-005, INT-007, INT-008, INT-009, INT-010 · DF-07
- **Role:** School buyer (Amaka, Greenfield Academy).
- **Given:** Fixture `greenfield_jss1_booklist.xlsx` with sheets "JSS1", "JSS2"; JSS1 has 40 rows: 2 missing quantities, 1 quantity "ten", 3 titles matching two editions, 1 unknown title, 2 duplicate lines.
- **When:** Upload → choose "JSS1" → accept detected mapping (Title, Author, Qty, Class) → preview shows 3 Fix, 3 Choose edition, 2 Possible repeat → fixes quantities inline (enter 10) → chooses editions for 3 rows → keeps one duplicate, removes the other → leaves unknown title as "Ask Bookdemics to source" → submits.
- **Then:** Request in `submitted` with 39 lines; each line keeps original text; unknown title flagged `needs_review`; original file stored privately and downloadable by Greenfield members and staff only; `EV-import_completed` (rows_total 40, rows_flagged ≥ 6) and `EV-request_submitted` fired once. Re-uploading the same file and mapping reports the earlier import and adds no lines.

### AC-04 Staff WhatsApp intake with audio, correction, secure invitation — `[e2e]`
Links: INT-003, INT-004, INT-006, INT-010, INT-011, INT-012, SEC-007, GRW-001, STF-004 · DF-06, DF-08
- **Role:** Staff sales (Tunde); School approver (Mrs. Bello, Sunrise Montessori, no account yet).
- **Given:** Pasted WhatsApp text with 12 lines; voice note `sunrise_note.ogg` saying "make Primary 3 English 45 not 40"; no transcription provider configured.
- **When:** Tunde creates request for Sunrise Montessori (source WhatsApp), pastes text, attaches audio, types manual transcript, uses **Add correction from this note** to change P3 English qty 40 → 45, matches lines, clicks Invite contact (Mrs. Bello, phone, approver), copies message. Mrs. Bello opens link on mobile, signs up with phone OTP.
- **Then:** She lands on that request (not the portal home), sees original 40 struck through beside 45 with voice-note icon and reason; confirms list → request `confirmed`; timeline shows intake source WhatsApp, Tunde as creator, correction with attachment link; events `EV-school_invite_sent`, `EV-school_invite_opened`, `EV-school_invite_accepted`, `EV-request_confirmed_by_school` each once. Opening the link again after acceptance only signs her in. A user from another school using the link is not added to Sunrise.

### AC-05 School asks for recommendations and approves a subset — `[e2e]`
Links: REC-001…003 · DF-09
- **Role:** School buyer (Ibrahim, Crestview Schools — no list).
- **Given:** No existing request.
- **When:** Requests recommendations for Primary 4 (English, Maths, Basic Science), enrolment 30, budget ₦25,000 per pupil, deadline in 3 weeks. Staff propose 5 titles with rationale. Ibrahim approves 3 with qty 30 each and declines 2.
- **Then:** A new draft request contains 3 lines (qty 30) with the proposed editions; declined proposals visible as declined; `EV-recommendation_requested`, `EV-recommendation_approved` (proposed 5, approved 3).

### AC-06 Partial quote, revision, acceptance, idempotency, unresolved lines — `[integration]` + `[e2e]`
Links: QTE-001…008, SRC-001…005, ORD-008, BR-QTE-OVERLAP, BR-QTE-ACCEPT · DF-10, DF-11, DF-14
- **Given:** Greenfield request confirmed with 10 lines; 7 in stock, 3 need sourcing (expected +5 business days).
- **When:** Staff send quote v1 for the 7 confirmed lines (3 listed as awaiting sourcing). School asks for a change (fewer copies of one line). Staff send v2. Approver accepts v2 twice quickly (double-click + second tab) and attempts to accept v1.
- **Then:** v1 `superseded` and not acceptable; v2 `accepted` once, one order with 7 lines allocated from stock; acceptance audit (user, time, version); second acceptance returns the same order; 3 lines remain on the request as unresolved/awaiting sourcing; a later quote for those 3 lines is allowed, but a quote re-including the 7 accepted quantities is rejected (BR-QTE-OVERLAP); `EV-quote_sent` ×2, `EV-quote_accepted` ×1, `EV-order_confirmed` ×1.

### AC-07 School coupon on public store; 21-day terms due date in portal — `[e2e]`
Links: CPN-001, CPN-002, SCH-004, SCH-006, CRD-001…003, BR-DUE · DF-03, DF-12
- **Given:** Greenfield verified, coupon `GREENFIELD10` (10%, Greenfield members only, min ₦10,000). Greenfield credit approved: 21 days, basis = external invoice date, limit ₦2,000,000. Parent-member Chidi has verified Greenfield membership.
- **When:** Chidi applies coupon on a ₦15,000 cart → discount ₦1,500 → orders. Separately, Greenfield approver accepts a bulk quote with 21-day terms; staff dispatch and link invoice INV-7781 dated 2026-01-12.
- **Then:** Coupon applied server-side once; usage count 1. Before invoice link, portal shows "Due 21 days after invoice date"; after link, due date shows **Mon 2 Feb 2026** (Lagos). A non-member entering the coupon sees "This coupon isn't available for your account."

### AC-08 External invoice and partial payment — `[e2e]`
Links: INV-002, INV-004, PAY-003, PAY-005, BR-BAL · DF-12, DF-14
- **Given:** Greenfield order total ₦1,240,000, delivered.
- **When:** Finance (Halima) links invoice INV-7781 (₦1,240,000, PDF) and records a bank transfer of ₦500,000 with reference.
- **Then:** Greenfield users see invoice INV-7781, payment ₦500,000, balance ₦740,000, due date; payment state `partially_paid`; audit entries for invoice link and payment; `EV-invoice_linked`, `EV-payment_recorded` once. Recording the same payment form submission twice creates one payment.

### AC-09 Cross-school isolation — `[integration]` + `[e2e]`
Links: SCH-005, SEC-002, SEC-003, CPN-004
- **Given:** Users from Greenfield and Sunrise; each school has requests, uploads, quotes, invoices, restricted coupons.
- **When:** Sunrise user requests Greenfield's request/quote/order/invoice URLs, file download routes, API endpoints with Greenfield IDs, and applies `GREENFIELD10`.
- **Then:** All return 404 (no existence leak); signed URLs are not issued; coupon rejected; automated test iterates every org-scoped route.

### AC-10 Returning school duplicates last term's list — `[e2e]`
Links: INT-001, RPT-004 · DF-13
- **Given:** Greenfield's 2025/26 First term request with 20 lines; since then one title has a new edition, two prices changed, one title is out of stock and unavailable to source.
- **When:** Buyer duplicates it, reviews diff, switches to new edition for one line, increases all quantities by 10%, acknowledges flagged changes, submits.
- **Then:** New request linked to the source request; all changes visible before submit; `EV-request_duplicated` with changed_lines = 4.

### AC-11 Funnels and commercial reporting — `[integration]` + `[e2e]`
Links: RPT-001…003, GRW-001, GRW-004, event dictionary · DF-15
- **Given:** Seeded events and records from DS-1…DS-3 plus synthetic history.
- **When:** Staff open Reports for 2025/26 Second term.
- **Then:** Public funnel shows sessions → add to cart → checkout → confirmed → fulfilled by source; school funnel shows invites sent → opened → confirmed → quote sent → accepted → fulfilled at organisation level with median times; stall list shows invitations opened but not confirmed > 48 h; tiles show quote conversion, fulfilled value, cash collected and outstanding matching the database. No event row contains message text, file names, phone numbers or quote line contents.

## 2. Public store scenarios

| ID | Role | Given | When | Then | Links |
|---|---|---|---|---|---|
| SC-PUB-01 | Visitor | Catalogue seeded | Searches "new horizon math", "Adaeze Obi", "JSS 2 biology", "9780000000026" (no hyphens), "mathmatics" (typo) | Relevant grouped results for each; typo returns maths titles; empty search shows suggestions | PUB-001, DF-01 |
| SC-PUB-02 | Visitor | — | Browses Secondary → JSS1 → Mathematics | Listing shows only tagged editions with stock badges; page has canonical URL and title | PUB-002, DF-02 |
| SC-PUB-03 | Visitor | Edition unavailable | Submits sourcing enquiry (qty 3, needed by date) | Enquiry in staff queue; confirmation shows estimate "3–5 days" | PUB-011, SRC-004 |
| SC-PUB-04 | Visitor | No provider credentials | Checks out with Manual bank transfer | Order `pending_payment` with reservation and bank details; finance records payment → `confirmed` | PAY-001, PAY-003 |
| SC-PUB-05 | Visitor | POD cap ₦150,000 | Cart ₦120,000 in Abuja Central with verified phone; then cart ₦180,000; then outer zone not POD-eligible | POD shown in first case only, with reason text otherwise | PUB-010, BR-POD |
| SC-PUB-06 | Visitor | Item in cart at ₦6,500; staff change price to ₦7,000 | Submits checkout | Change dialog shows ₦6,500 → ₦7,000; order only placed after confirm | PUB-008 |
| SC-PUB-07 | System | Order paid online | Provider sends the same webhook 3 times and the redirect also verifies | One payment record, one transition to `confirmed` | PAY-002 |
| SC-PUB-08 | Visitor | Prepaid order reserved | Abandons payment for > 15 min | Reservation released by job; order `expired`; stock available again | ORD-003 |
| SC-PUB-09 | Visitor | Order dispatched | Opens tracking with order number + phone | Timeline with dispatch date; wrong phone → generic not found | PUB-009 |
| SC-PUB-10 | Customer | Prior order with edition now superseded | Buy again | Review shows edition change and price change; adds current edition only after confirmation | PUB-013, DF-04 |
| SC-PUB-11 | Customer | Out of stock edition | Notify me (opt-in); stock received | One back-in-stock message; opt-out link works; no message if not opted in | PUB-014, NTF-003 |
| SC-PUB-12 | Visitor | — | Shares a curated list; friend opens and buys | Referral landing and order carry referral_code; OG preview correct | PUB-005, PUB-015 |
| SC-PUB-13 | Customer (non-member) | School coupon exists | Applies coupon | Rejected with neutral message; no hint about the school | CPN-002 |
| SC-PUB-14 | System | Coupon limit 1 remaining | Two members check out concurrently | One redemption; second order prompted to remove coupon | CPN-003, BR-CPN |

## 3. School Portal scenarios

| ID | Role | Given | When | Then | Links |
|---|---|---|---|---|---|
| SC-SCH-01 | New school contact | — | Registers school from bulk landing | Org `pending`; user sees "awaiting approval" but can draft a request; staff approve → active | SCH-002, PUB-012 |
| SC-SCH-02 | Buyer | Active org | Builds request from catalogue search with 2 class sections | Draft autosaves; submit → `submitted` | INT-001, INT-002 |
| SC-SCH-03 | Buyer | CSV without header row | Uploads, sets header row none, maps columns | Preview correct; rows imported | INT-007 |
| SC-SCH-04 | Buyer | DOCX booklist with tables and bullet lines; pasted text | Uploads / pastes | Lines parsed with qty detection ("x 30", "30 copies"); unparsed lines flagged | INT-005 |
| SC-SCH-05 | Buyer | Scanned PDF | Uploads | Submitted with "Manual review" state; staff add lines; school notified | INT-005 |
| SC-SCH-06 | Buyer | Import committed; network drops on response | Retries submit | No duplicate lines (same import idempotency key) | INT-008 |
| SC-SCH-07 | Buyer | List contains the same title twice for JSS1 | Imports | Both lines flagged "Possible repeat"; buyer keeps/merges | INT-008 |
| SC-SCH-08 | Buyer / Staff | Request in review | Staff ask clarification; buyer replies; buyer asks for quote changes | Request `needs_clarification` → `in_review`; messages in timeline; internal notes never visible to school | INT-002, QTE-009 |
| SC-SCH-09 | Buyer (not approver) | Quote sent | Tries to accept (UI and direct API) | UI shows C-16; API 403; no order | SCH-003, QTE-007 |
| SC-SCH-10 | Approver | Quote expired yesterday (Lagos) | Tries to accept | Blocked; "Ask for a refreshed quote" | QTE-008 |
| SC-SCH-11 | Buyer | Lines in mixed sourcing states | Views request | Summary counts and per-line pills with expected dates; no supplier/cost shown | SRC-003, SRC-002 |
| SC-SCH-12 | Approver | Quote offers split shipment with ₦3,000 extra | Chooses ship available now | Order has 2 planned shipments; outstanding quantities shown | SRC-006 |
| SC-SCH-13 | Buyer | Invoice linked with receipts | Views invoices | Invoice PDF and receipts downloadable via signed URLs | INV-004, INV-003 |
| SC-SCH-14 | Approver | Due date passed with balance | Views home | Overdue banner with amount and days | CRD-005 |
| SC-SCH-15 | School contact | Referral link | Shares; a new school registers via link and submits usable request | Referred org attributed; referrer sees count only, no details | GRW-003 |

## 4. Staff Console scenarios

| ID | Role | Given | When | Then | Links |
|---|---|---|---|---|---|
| SC-STF-01 | Staff sales | Mixed queue | Filters by tab and assignee; global search by school name and request number | Correct counts and ageing | STF-001, STF-003 |
| SC-STF-02 | Staff catalogue | Template downloaded | Imports 500 editions with 12 invalid rows; retries commit | 488 created; results file lists 12 errors; retry creates no duplicates | STF-005 |
| SC-STF-03 | Staff catalogue | SKU on-hand 10 | Adjusts −2 "damaged" | Ledger entry with reason and user; on-hand 8; cannot adjust below reserved | ORD-007, STF-006, SEC-005 |
| SC-STF-04 | Staff sourcing | Line awaiting sourcing | Updates expected date; records goods receipt of 30 | School sees new date; receipt increases on-hand and auto-allocates to back-orders FIFO | SRC-004, SRC-005, ORD-008 |
| SC-STF-05 | Staff fulfilment | Confirmed order 10 lines | Dispatches 6 lines, then 4 | Order `partially_dispatched` → `dispatched` → delivered after confirmation | ORD-004, ORD-009 |
| SC-STF-06 | Staff fulfilment | Confirmed order with allocations | Cancels with reason | Allocations released; audit entry | ORD-005 |
| SC-STF-07 | Staff fulfilment | Delivered order | Records return of 2 wrong-edition copies (resaleable) | On-hand +2; order shows returned qty; refund handled per A-014 | ORD-005 |
| SC-STF-08 | Staff finance | 3 orders awaiting invoice | Exports lines CSV, links invoice with a total ₦1 different | Mismatch warning requires confirmation with reason | INV-001, INV-006 |
| SC-STF-09 | Staff finance | Payment recorded wrongly | Reverses it and records correct amount | Two entries plus reversal; balance correct; audit | PAY-003, BR-BAL |
| SC-STF-10 | Staff finance | Credit limit ₦2,000,000 with ₦1,800,000 outstanding | School accepts ₦400,000 credit quote | Acceptance blocked pending finance override; override with reason succeeds and is audited | CRD-004 |
| SC-STF-11 | Staff sales | No email/SMS provider | Quote sent | Notification recorded as "manual share pending" with copyable text and link | NTF-001, NTF-002 |
| SC-STF-12 | Staff sales | Invited school replies on WhatsApp instead | Records fallback (step "review list", reason "couldn't sign in") | `EV-whatsapp_fallback_recorded`; appears in GRW-001 report | GRW-002 |
| SC-STF-13 | Staff fulfilment | — | Opens supplier costs, finance pages, settings | Denied (403) with permission notice | STF-002 |

## 5. Security and data scenarios

| ID | Role | Given | When | Then | Links |
|---|---|---|---|---|---|
| SC-SEC-01 | Signed-in user | File belongs to other org | Requests download route; reuses an expired signed URL | 404; expired URL rejected by storage | SEC-003 |
| SC-SEC-02 | Buyer | — | Uploads 30 MB XLSX; uploads .exe renamed .xlsx | Rejected with size/type message | SEC-004 |
| SC-SEC-03 | Auditor (test) | All demo flows run | Inspects analytics table and school-facing API payloads | No supplier cost, internal notes, message text, file names or audio in events; no cost/notes in school payloads | SRC-002, ADR-010 |
