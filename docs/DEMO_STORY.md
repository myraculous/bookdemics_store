# DEMO_STORY.md — Repeatable walkthroughs

Status: Draft v0.1 (2026-12-04) — written during planning; run before release and record results in §5. All people, schools, ISBNs, phone numbers and amounts are **synthetic**. ISBNs use the reserved-looking prefix `978-0-00-` and will not match real books.

Reset: `pnpm db:reset && pnpm db:seed --profile demo` (created in SL-0/SL-1). Demo OTP code in non-production: `000000`. Test payment provider enabled; live providers disabled.

## 1. Seeded personas and sign-ins

| Persona | Role | Sign-in | Organisation |
|---|---|---|---|
| Ngozi Okafor | Parent (guest, then customer) | +234 800 000 0101 | — |
| Chidi Eze | Parent, verified Greenfield member | chidi@example.test | Greenfield Academy (member, coupon-eligible) |
| Amaka Danjuma | School buyer | amaka@greenfield.example.test | Greenfield Academy |
| Mr. Yusuf Adeyemi | School approver | yusuf@greenfield.example.test | Greenfield Academy |
| Mrs. Funmi Bello | School approver (no account at start) | +234 800 000 0202 | Sunrise Montessori |
| Ibrahim Musa | School buyer | ibrahim@crestview.example.test | Crestview Schools |
| Tunde Ajayi | Staff: sales & sourcing | tunde@bookdemics.example.test / `Demo!2345` + TOTP disabled in demo | — |
| Grace Nwosu | Staff: fulfilment | grace@bookdemics.example.test | — |
| Halima Sule | Staff: finance | halima@bookdemics.example.test | — |
| Admin | Staff: admin | admin@bookdemics.example.test | — |

**Seeded so far (SL-2):** admin `admin@bookdemics.example.test`; Amaka Danjuma signs in with an email code at `/sign-in/code` with **amaka@greenfield.example.test** (Greenfield Academy buyer, approver and school admin); Sunrise Montessori is active with no users (Mrs. Bello joins through an invitation). Outside production (and with `DEMO_OTP` set) the code is printed in the web server log. The store shows the real Bookdemics catalogue by default; the story anchors below (New Horizon Mathematics, the WhatsApp fixtures) need the synthetic catalogue: `SEED_CATALOGUE=demo pnpm db:reset`. Other personas arrive with the slices that need them.

Organisations: Greenfield Academy (active; credit approved 21 days, basis invoice date, limit ₦2,000,000; coupon GREENFIELD10; 2025/26 First term request R-0901 with 20 lines and a fulfilled order), Sunrise Montessori (active, no users), Crestview Schools (active).

Catalogue highlights: "New Horizon Mathematics for JSS 1" 4th ed. 2014 (ISBN 978-0-00-000001-9, stock 0) and 5th ed. 2023 (978-0-00-000002-6, stock 12, ₦6,500); "The Harmattan Bridge" Savannah Press 2019 PB (stock 1); about 100 further synthetic editions across Primary 1–SS3 with stock 0/1/low/high; 10 titles without ISBN. Delivery zones: Abuja Central ₦2,000 (POD), Abuja Outer ₦3,500 (POD), Lagos Mainland ₦4,000 (POD), Lagos Island ₦4,500 (POD), Port Harcourt ₦4,500 (POD), Pickup (Abuja) ₦0, Other states (quote). Terms: 2025/26 First term (8 Sep–12 Dec 2025), 2025/26 Second term (12 Jan–2 Apr 2026). Fixtures: `fixtures/greenfield_jss1_booklist.xlsx`, `fixtures/sunrise_whatsapp.txt`, `fixtures/sunrise_note.ogg`.

## DS-1 A parent finds the correct edition and buys an in-stock book

Starting conditions: demo seed; signed out; mobile viewport 390 px.

| # | Actor | Action | Expected outcome |
|---|---|---|---|
| 1 | Ngozi | Open `/` via `/?utm_source=whatsapp&utm_medium=share` | Home with search; session source whatsapp |
| 2 | Ngozi | Search `978-0-00-000002-6` | Goes to 5th ed. page with "Matched ISBN" |
| 3 | Ngozi | Scroll to Other editions | 4th ed. 2014 shown as Unavailable; 5th ed. highlighted, In stock, ₦6,500 |
| 4 | Ngozi | Add to cart, Checkout | Cart drawer, then checkout |
| 5 | Ngozi | Contact (name, phone), Abuja Central, address, method Test payment | Delivery ₦2,000; total ₦8,500; POD also offered (eligible) |
| 6 | Ngozi | Place order → Approve test payment | Confirmation BD-…, 5th ed. with ISBN; tracking link |
| 7 | Grace | Staff → Fulfilment → pack, dispatch, mark delivered | Order delivered; stock on-hand 11, reserved 0 |

AARRR events to verify: EV-session_started (source whatsapp), EV-search_performed (isbn), EV-edition_viewed, EV-cart_item_added, EV-checkout_started, EV-order_confirmed (attribution whatsapp), EV-payment_verified, EV-order_fulfilled — each once.

Variant DS-1b (AC-02): run `pnpm demo:race --sku harmattan-bridge-2019 --buyers 2` and show one confirmed, one "last copy taken".

## DS-2 WhatsApp booklist → review → sourcing → quote → delivery → invoice

Starting conditions: demo seed; Sunrise Montessori has no users; 3 Sunrise titles have stock 0.

| # | Actor | Action | Expected outcome |
|---|---|---|---|
| 1 | Tunde | Console → New request → Sunrise Montessori; source WhatsApp; paste `sunrise_whatsapp.txt`; attach `sunrise_note.ogg` | Request R-… `in_review`, 12 parsed lines; audio player; "Transcription not configured" field |
| 2 | Tunde | Type transcript "make Primary 3 English 45 not 40"; Add correction from this note on P3 English | Line shows 40 struck → 45 with voice-note icon |
| 3 | Tunde | Resolve 2 ambiguous matches; Invite contact Mrs. Bello (approver, phone); Copy message | Request `awaiting_school_confirmation`; invitation link copied |
| 4 | Mrs. Bello | Open link on mobile; sign up with phone + OTP `000000` | Lands on the Sunrise request with welcome panel |
| 5 | Mrs. Bello | Review lines; Confirm list | Request `confirmed` |
| 6 | Tunde | Sourcing: set supplier/cost and expected date for 3 lines | School view: 9 confirmed, 3 awaiting sourcing (date) |
| 7 | Tunde | Quote builder: quote 9 lines, terms prepaid/transfer, send v1; then edit qty and send v2 | v1 superseded; v2 sent; copyable message |
| 8 | Mrs. Bello | Open quote v2; Accept (click twice) | One order created; "Already accepted" on second |
| 9 | Grace | Allocate, dispatch, deliver | Order delivered; 3 lines still on request as awaiting sourcing |
| 10 | Halima | Invoice handoff → export lines → link INV-DEMO-001 (date today, PDF) → record transfer of 50% | Sunrise sees invoice, payment, balance 50% |
| 11 | Tunde | Goods receipt for the 3 sourced lines; quote v1 of a follow-up quote for them | Allowed; quoting the 9 accepted lines again is rejected |

Events: EV-request_created (staff, whatsapp), EV-school_invite_sent/opened/accepted, EV-request_confirmed_by_school, EV-quote_sent ×2, EV-quote_accepted ×1, EV-order_confirmed ×1, EV-order_fulfilled, EV-invoice_linked, EV-payment_recorded. Verify Reports show this organisation in each school-funnel stage.

Variant DS-2b (AC-07 terms): repeat steps 7–10 for Greenfield with 21-day credit; before invoice link the portal shows "Due 21 days after invoice date"; after linking an invoice dated 12 Jan 2026 the due date is Mon 2 Feb 2026.

## DS-3 Returning school duplicates last term's booklist

Starting conditions: demo seed; Greenfield R-0901 (2025/26 First term) fulfilled; since then 1 title has a new edition, 2 prices changed, 1 title unavailable.

| # | Actor | Action | Expected outcome |
|---|---|---|---|
| 1 | Amaka | Portal → New request → Duplicate a previous request → R-0901 | Compare screen with 20 lines and 4 flagged changes |
| 2 | Amaka | Switch flagged line to new edition; Increase all by 10%; set unavailable line to "Ask Bookdemics to source" | Quantities updated; diffs acknowledged |
| 3 | Amaka | Submit | New request for 2025/26 Second term linked to R-0901 |
| 4 | Mr. Yusuf | Later accepts the resulting quote | Counts toward north star once fulfilled |

Events: EV-request_duplicated (changed_lines 4), EV-request_submitted; Reports: Greenfield appears as a repeat school by term.

## 5. Run log

| Date | Story | Environment | Result | Notes |
|---|---|---|---|---|
| — | — | — | Not yet run | Planned for SL-5 release verification |
