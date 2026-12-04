# DESIGN.md — Bookdemics experience design

Status: Draft v0.1 (2026-12-04). Review: `/plan-design-review` equivalent, by hand (D-001). Requirements: [PRD_MD.md](PRD_MD.md). Scenarios: [SCENARIOS.md](SCENARIOS.md).

## 1. Principles

1. **Edition certainty first.** Wherever a book appears, show edition, format, publisher and ISBN (or "No ISBN") beside the title. Never show a title without the edition that will be supplied.
2. **Quantities and next actions are always visible.** In the portal and console, every table shows requested / confirmed / quoted / allocated / dispatched quantities where relevant, and each record page has one primary next action.
3. **Calm, premium, editorial** for the public store; **dense and legible** for the portal and console.
4. **Works on a phone over a weak connection.** Most parents and many school contacts arrive from WhatsApp on mobile.
5. **Manual paths are first-class.** Every automated step (payment, transcription, notification) has a visible manual alternative.

## 2. Visual direction and tokens

| Token | Value | Use |
|---|---|---|
| `--ivory-50` | #FBF8F1 | Page background (public) |
| `--ivory-100` | #F4EEE1 | Cards, panels |
| `--ink-900` | #14181F | Primary text, headers |
| `--ink-700` | #2E3440 | Body text |
| `--ink-500` | #5B6270 | Secondary text (≥ 4.5:1 on ivory-50) |
| `--emerald-700` | #0F6B4F | Primary actions, links, focus ring |
| `--emerald-600` | #13805F | Hover |
| `--emerald-50` | #E7F3EE | Success/in-stock backgrounds |
| `--amber-700` | #8A5A00 | Low stock / awaiting sourcing text |
| `--amber-50` | #FBF1DC | Warning backgrounds |
| `--rose-700` | #A1262E | Errors, unavailable |
| `--rose-50` | #FBE9EA | Error backgrounds |
| `--line` | #E3DCCB | Borders on ivory |
| Portal/console background | #FFFFFF with `--ivory-50` side nav | Higher density surfaces |

Hero gradient: subtle linear 160° from `--ivory-50` to #EFE6D2 with a faint emerald radial glow (8% opacity) behind the search box.

Typography: Display serif for headings (e.g. *Fraunces* or *Source Serif 4*, self-hosted, `font-display: swap`); humanist sans for UI and body (*Inter* or *Source Sans 3*). Base 16 px, line-height 1.5; tabular numerals for prices and quantities. Scale: 14 / 16 / 18 / 22 / 28 / 36 / 48.

Spacing: 4-px base, 8-px rhythm; generous whitespace on public pages (section padding 64–96 px desktop, 40 px mobile).

Book covers: 2:3 aspect ratio, soft 1-px `--line` border and subtle shadow. Licensed covers only (A-011); placeholder cover = ivory card with serif title, author, and a thin emerald band showing class/subject.

Icons: one outline set (e.g. Lucide), 20 px, always paired with text for status.

## 3. Navigation and screen map

### 3.1 Public store

Header: logo · search field (prominent, full width on mobile below the logo) · Browse (mega-menu: Level → Class, Subject, Exam/Curriculum, Publisher, Category) · For Schools · Account · Cart (count). Footer: delivery info, payment methods, contact/WhatsApp, policies.

| Screen | ID | Purpose |
|---|---|---|
| Home | S-PUB-01 | Hero with search, shop by class, subjects, exam prep, new term banner, bulk-order CTA |
| Search results | S-PUB-02 | Results grouped by title with edition chips; filters |
| Category / class / subject listing | S-PUB-03 | Indexable browse page with intro text and filters |
| Book (edition) page | S-PUB-04 | Edition details, edition comparison, stock, delivery, add to cart, share |
| Curated list page | S-PUB-05 | e.g. "JSS1 core textbooks", add all to cart, share |
| Cart | S-PUB-06 | Lines, stock/price change notices, coupon, totals |
| Checkout | S-PUB-07 | Contact → Delivery → Payment → Review (single page, progressive sections) |
| Payment handoff / result | S-PUB-08 | Provider redirect or test/manual transfer instructions |
| Order confirmation | S-PUB-09 | Order number, summary, next steps, create-account prompt |
| Order tracking | S-PUB-10 | Status timeline, shipments |
| Account | S-PUB-11 | Orders, reorder, addresses, alerts, school membership |
| Sourcing enquiry | S-PUB-12 | Inline sheet on book page or standalone |
| For Schools (bulk landing) | S-PUB-13 | Value proposition, how it works, start request / sign in, WhatsApp contact |
| Sign in / sign up | S-AUTH-01 | Phone or email OTP; invitation context banner |

### 3.2 School Portal (`/school`)

Left nav (desktop) / bottom tab bar + menu (mobile): **Home** · **Requests** · **Quotes** · **Orders** · **Invoices** · **Recommendations** · **School settings** (org admin). Org switcher if user belongs to several organisations.

| Screen | ID | Purpose |
|---|---|---|
| Portal home | S-SCH-01 | "Needs your action" list (confirm list, answer clarification, review quote, approve split), recent activity, balance summary |
| Requests list | S-SCH-02 | Table: request, term, status, lines, deadline, updated |
| Request detail | S-SCH-03 | Sections by class, line table with original vs. proposed, status per line, messages, attachments, primary action |
| New request | S-SCH-04 | Choose: build from catalogue · upload a list · paste text · duplicate a previous request · ask for recommendations |
| Upload & map | S-SCH-05 | Sheet select → column mapping → preview & row validation → submit |
| Line review / edition picker | S-SCH-06 | Drawer to resolve ambiguous matches |
| Recommendation request & proposals | S-SCH-07 | Form; proposals by class with approve checkboxes and quantities |
| Quote view | S-SCH-08 | Versioned quote, line statuses, terms, expiry, accept / decline / ask for changes, print/PDF |
| Orders list & detail | S-SCH-09 | Fulfilment progress, shipments, outstanding quantities |
| Invoices & balance | S-SCH-10 | Invoices, receipts, payments, balance, due dates |
| Duplicate & compare | S-SCH-11 | Previous term list vs. current availability/edition/price diff |
| School settings | S-SCH-12 | Users & roles, addresses, referral link |

### 3.3 Staff Console (`/staff`)

Left nav: **Queue** · Requests · Quotes · Orders · Fulfilment · Catalogue · Stock · Schools · Customers · Finance (Invoices, Payments, Credit, Coupons) · Reports · Settings. Global search (⌘K / Ctrl-K).

| Screen | ID | Purpose |
|---|---|---|
| Work queue | S-STF-01 | Tabs per STF-001 with counts, ageing, assignee filter |
| Intake (new request for a school) | S-STF-02 | Pick/create org & contact, paste text, attach files/audio, transcription, parse to lines |
| Request workspace | S-STF-03 | Line matching, original vs. proposed, corrections log, clarifications, timeline, invite/share |
| Sourcing workspace | S-STF-04 | Lines to source grouped by supplier; costs, expected dates, alternatives |
| Recommendation builder | S-STF-05 | Propose titles per class with rationale |
| Quote builder | S-STF-06 | Select confirmed quantities, prices, discounts, fees, terms, expiry; preview; send; revisions |
| Order detail | S-STF-07 | Allocation per line, back-orders, shipments, payment state, invoice link, timeline |
| Fulfilment board | S-STF-08 | To pick / packed / dispatched / delivered; split shipments |
| Catalogue | S-STF-09 | Titles, editions, SKUs, prices, taxonomy |
| Stock & imports | S-STF-10 | Stock levels, adjustments, goods receipt, import with template/preview/results |
| School account | S-STF-11 | Members, approvals, commercial terms, credit, coupons, fallbacks |
| Invoice handoff | S-STF-12 | Export lines, link invoice number/date/PDF |
| Payments | S-STF-13 | Record/reverse payment, allocate, reconcile |
| Reports | S-STF-14 | Funnels, commercial, north star, by term |
| Settings | S-STF-15 | Zones, fees, methods, POD, terms, expiry, notification templates, providers |

## 4. Reusable components

| ID | Component | Notes |
|---|---|---|
| C-01 | EditionBadge | "3rd ed. · Paperback · Savannah Press · 2022 · ISBN 978…" compact and full variants |
| C-02 | StockBadge | In stock (emerald) / Low stock: N left (amber) / Available to source · 3–5 days (amber outline) / Unavailable (rose). Text always present. |
| C-03 | PriceTag | ₦ with thousands separators, tabular numerals; strike-through for discounts |
| C-04 | QuantityStepper | 44-px targets, keyboard ±, direct input, max hint |
| C-05 | LineStatusPill | confirmed / awaiting sourcing (date) / alternative proposed / needs review / unavailable / excluded |
| C-06 | OriginalVsProposed | Two-column cell: requested text/edition/qty (muted, strikethrough when changed) vs. proposed; change reason tooltip and source icon (voice note, document, staff) |
| C-07 | DataTable | Sticky header, sortable, column chooser, row selection; collapses to stacked cards < 640 px; virtualised beyond 200 rows |
| C-08 | Timeline | Events with actor, time (Lagos), visibility tag (School-visible / Internal) |
| C-09 | FileDropzone | Type/size hints, progress, retry per file, virus-scan state |
| C-10 | AudioAttachment | Player with speed control, duration, transcript panel (draft/confirmed), "Add correction from this note" |
| C-11 | CopyShareBox | Pre-written message + link, Copy and "Open WhatsApp" buttons |
| C-12 | MoneySummary | Subtotal, discounts, tax, delivery, total; terms and due date |
| C-13 | EmptyState | Illustration-free, heading, one sentence, primary action |
| C-14 | InlineAlert / Toast | Info, success, warning, error; errors persist until dismissed |
| C-15 | StepHeader | Multi-step flows (upload, checkout) |
| C-16 | PermissionNotice | "Only approvers can accept quotes. Ask {approver names}." |
| C-17 | DiffRow | Previous vs. current: edition, price, availability with change icons |
| C-18 | NextActionBar | Sticky bottom on mobile, top-right on desktop, one primary action |

## 5. Interaction states (all screens)

| State | Pattern |
|---|---|
| Loading | Skeletons shaped like content; never blank; buttons show spinner + "Saving…" and are disabled while pending |
| Empty | C-13 with a next step (e.g. "No requests yet. Start a request or upload your booklist.") |
| Validation | Inline field errors on blur and on submit; error summary at top linking to fields; row-level errors in tables with an error count filter |
| Retry | Network failure: inline error with Retry; mutations are idempotent so retrying never duplicates (idempotency key per form submission) |
| Partial success | Imports and bulk actions show "38 rows imported, 4 need attention" with filter to the 4 and a downloadable results file |
| Permission | Read-only views with C-16 instead of hidden content where the user is a member; 404 (not 403) for other organisations' records |
| Stale data | Server revalidation conflicts (price/stock changed) shown as a diff for confirmation |
| Offline/slow | Cart and drafts saved locally and server-side; "Saved" indicator |

## 6. Design flows

Each flow lists screens, key interactions and the AARRR milestone where it occurs.

### DF-01 Public search → edition → cart (PUB-001…006) — *F-PUB Activation*
1. S-PUB-01/02: search box accepts any text; ISBN detected by pattern (digits/hyphens, 10 or 13) → if exact match, go straight to the edition page with a "Matched ISBN" notice.
2. Results are grouped by title; each group lists editions as rows (C-01, C-02, C-03) so similar editions are side by side.
3. S-PUB-04: hero area with cover, title, C-01 full, price, stock, quantity, **Add to cart** (primary). "Other editions" table below: edition, year, publisher, ISBN, price, stock; current edition highlighted. "Is this the right edition?" helper text: "Check the ISBN or edition on your school's booklist."
4. Add to cart opens a mini-cart drawer with **Checkout** and **Keep browsing**. Milestone event: `EV-cart_item_added`.

### DF-02 Browse by class/subject (PUB-002, PUB-005) — *F-PUB Acquisition*
Level → class → subject chips; listing grid (2 columns mobile, 4–5 desktop) of title cards with edition and stock. Indexable intro text per page.

### DF-03 Cart and checkout (PUB-006…010, PAY-001…002) — *F-PUB Revenue*
1. S-PUB-06: lines with C-04; notices for price/stock changes; coupon field (shows "Sign in to use a school coupon" if a school coupon is entered while signed out).
2. S-PUB-07 single page with four collapsible sections: Contact (name, phone, email optional) → Delivery (zone select with fee and estimate, address, or pickup) → Payment (methods available for this order; POD shown only when eligible, with reason text when not, e.g. "Pay on delivery isn't available for orders above ₦150,000") → Review (C-12).
3. **Place order** → server revalidates. If anything changed, a modal lists changes (old → new) and asks to confirm. If an item became unavailable, offer remove or sourcing enquiry.
4. Prepaid: redirect to provider or show test/manual transfer instructions with the order reference and reservation timer ("We'll hold your books for 15:00"). S-PUB-09 on verification. Milestone: `EV-order_confirmed`.
5. Create-account prompt on confirmation (password or OTP), optional.

### DF-04 Tracking, history, reorder, alerts (PUB-009, PUB-013, PUB-014) — *F-PUB Retention*
S-PUB-10 timeline (Confirmed → Preparing → Dispatched → Delivered) with shipments. Account orders list with **Buy again** (opens a reorder review: unchanged lines, edition changed, price changed, unavailable). "Notify me" on out-of-stock editions; "Remind me next term" on orders.

### DF-05 Sharing (PUB-015, GRW-003) — *Referral*
Share button on S-PUB-04 and S-PUB-05 opens a sheet: WhatsApp (pre-filled text with link containing `?ref=` code), Copy link. Open Graph image: cover + title + edition + price.

### DF-06 WhatsApp invitation → sign-in → request (INT-003, INT-004, GRW-001) — *F-SCH Acquisition → Activation*
1. Staff (S-STF-03) click **Invite school contact** → choose contact (name, phone/email, role buyer/approver) → C-11 shows: "Hello {first name}, we've entered your booklist for {School}. Review and confirm it here: {link}. — Bookdemics". **Copy** and **Open WhatsApp**. Event `EV-school_invite_sent`.
2. Contact taps link → S-AUTH-01 with banner "You've been invited to {School} by Bookdemics to review Request R-1042." Sign in or create account with phone OTP (phone pre-filled, editable). Event `EV-school_invite_opened` on first valid open.
3. After sign-in → directly to S-SCH-03 for that request, with a one-time welcome panel: "Here's the list we prepared from your WhatsApp message. Check quantities and editions, then confirm." Primary action **Confirm list**. Event `EV-request_confirmed_by_school`.
4. Expired or revoked link → page explaining and a "Ask Bookdemics for a new link" button (WhatsApp deep link) — staff see a fallback prompt.
5. Signed in as a member of another organisation → "This invitation is for {School}. Switch account or continue to join {School}" (joining requires invite acceptance, never automatic).

### DF-07 Upload, mapping, row corrections, edition selection (INT-005, INT-007…010) — *F-SCH Activation*
1. S-SCH-04 → **Upload a list** → C-09 (XLSX, CSV, DOCX, PDF, images, audio).
2. XLSX with several sheets → sheet picker with row counts and first 5 rows preview.
3. Mapping step: detected header row (adjustable), each column has a dropdown (Title, Quantity, ISBN, Author, Publisher, Edition, Subject, Class, Notes, Ignore) with confidence hints. Class can also be "Use sheet name" or "Section header rows".
4. Preview table (C-07) with per-row status: ✓ Matched · ? Choose edition · ! Fix (missing title, invalid quantity, non-numeric, zero) · ⧉ Possible repeat. Filter chips by status with counts. Row edit inline; edition picker drawer (S-SCH-06) shows candidates with C-01, cover, stock, price and the requested text; "None of these — ask Bookdemics to source" option.
5. **Submit request** enabled when no rows are in "Fix" state; "Choose edition" rows may be submitted as "Bookdemics to confirm" (flagged for staff). Partial-success summary. Events `EV-import_completed`, `EV-request_submitted`.
6. Re-uploading the same file shows "You already imported this file on {date}" with options to view or re-map (no duplicate lines).
7. DOCX / pasted text: line parser shows parsed lines in the same preview; PDF/images: "We'll review this file and add the lines for you" — request submitted with attachment, staff complete lines.

### DF-08 Staff intake with audio notes (INT-003, INT-006, INT-010) — *Ops*
S-STF-02: left column = source panel (pasted text, attachments, audio players C-10 with transcript area: "Transcription not configured — type what you hear" field when no provider); right column = parsed lines table. **Add correction from this note** on a line: pick field (qty/edition/class distribution), new value, timestamp in audio (optional) → C-06 shows original vs. corrected with voice icon. Distribution helper: split a line's quantity across classes.

### DF-09 Recommendations (REC-001…003) — *F-SCH Activation*
S-SCH-07 form: rows per class (class, subjects multi-select, enrolment, curriculum/exam), intended use, budget (per student or total), deadline. Staff S-STF-05 build proposals with rationale. School sees proposal cards grouped by class: cover, C-01, price, stock, rationale; checkbox + quantity (defaults to enrolment); total vs. budget bar. **Add selected to request**.

### DF-10 Sourcing status (SRC-003, SRC-004, SRC-006) — *School view*
In S-SCH-03 and S-SCH-08, a summary bar: "32 lines confirmed · 6 awaiting sourcing (expected by Tue 9 Dec) · 2 alternatives proposed". Alternatives show original vs. proposed with Accept alternative / Keep original (wait) / Remove.

### DF-11 Quote review and approval (QTE-*, SRC-006) — *F-SCH Revenue*
S-SCH-08: header (Quote Q-1042-v2, status, expiry countdown in Lagos time, version selector showing superseded versions read-only). Sections: Quoted lines (qty, unit price, line total), Not in this quote (unresolved: awaiting sourcing; excluded with reason), C-12 with terms ("21 days from invoice date"). Delivery option if split shipment offered. Actions: **Accept quote** (approver; confirmation dialog summarising total, terms, delivery), Ask for changes, Decline, Print/Download PDF. Buyer sees C-16. After accept: success page linking to the order. Re-click/refresh shows "Already accepted on {date} by {name} → View order". Event `EV-quote_accepted`.

### DF-12 Fulfilment, invoices, balance (ORD-*, INV-004, PAY-005, CRD-003) — *F-SCH Revenue (fulfilled, collected)*
S-SCH-09: per-line progress (ordered / allocated / dispatched / delivered / outstanding). S-SCH-10: invoice cards (external number, date, amount, PDF), payments, receipts, balance, due date ("Due Thu 15 Jan 2026 · 21 days after invoice date"), overdue banner in rose.

### DF-13 Term-to-term duplication (INT-001, RPT-004) — *F-SCH Retention*
S-SCH-04 → **Duplicate a previous request** → pick request (term label) → S-SCH-11 compare table (C-17): title, previous edition → current edition, previous price → current price, availability now, previous qty → new qty input. Bulk "Increase all by %" and per-class quantity update. Changes flagged must be acknowledged before submit. Event `EV-request_duplicated`.

### DF-14 Staff queue → quote → order → fulfil → invoice → payment (STF-*, INV-*, PAY-003)
S-STF-01 tabs → open record → each record page has C-18 with the single next step: Match lines → Send for school confirmation → Source → Build quote → Send quote → (accepted) Allocate/pick → Dispatch → Hand off invoice → Record payment.

### DF-15 Funnel reporting (RPT-*) — *Staff*
S-STF-14: period/term selector, source filter; two funnel charts (stage counts and conversion %, median time between stages), table of stalls ("Invitations opened but not confirmed > 48 h" with list), commercial tiles (quotes sent, accepted %, fulfilled value, cash collected, outstanding, overdue), north star tile.

## 7. AARRR touchpoints

| Milestone | Public store | School |
|---|---|---|
| Acquisition | S-PUB-01, S-PUB-03, S-PUB-05 landing (with source capture) | S-PUB-13 bulk landing, DF-06 invitation open, referral landing |
| Activation | S-PUB-04 add to cart | S-SCH-03 Confirm list / S-SCH-05 Submit / S-SCH-07 Request recommendations |
| Retention | S-PUB-11 Buy again, alerts | S-SCH-11 Duplicate & compare |
| Referral | Share sheet on S-PUB-04/05 | Referral link in S-SCH-12 |
| Revenue | S-PUB-09 confirmation; delivery | S-SCH-08 Accept; S-SCH-09 delivered; S-SCH-10 paid |

## 8. Accessibility

- WCAG 2.2 AA. Text contrast ≥ 4.5:1 (tokens above checked against ivory and white); non-text ≥ 3:1.
- Visible focus: 2-px `--emerald-700` outline + 2-px offset on every interactive element; never removed.
- Full keyboard operation: skip link, logical tab order, Esc closes drawers/modals with focus returned, arrow keys in tabs and menus, data tables navigable; ⌘K/Ctrl-K global search in console.
- Status never conveyed by colour alone (text + icon).
- Live regions announce cart updates, import progress, form errors.
- Target size ≥ 44×44 px on touch.
- Forms: labels always visible, error text linked via `aria-describedby`, phone input accepts +234 / 0 formats.
- Audio attachments always have a text (transcript) alternative before a request is confirmed.
- Reduced-motion respected.

## 9. Responsive behaviour and long lists

| Breakpoint | Behaviour |
|---|---|
| < 640 px | Single column; search under logo; bottom tab bar in portal; tables become stacked cards showing title, C-01 compact, qty and status; sticky C-18 at bottom |
| 640–1023 px | Two-column grids; side nav collapses to icons |
| ≥ 1024 px | Full side nav; tables with sticky header and first column |

Long lists (booklists of 100–500 lines): group by section (class) with collapsible headers and per-section counts; sticky section header; filter chips by status; search within the list; virtualisation beyond 200 rows; "Jump to issues" button. Totals pinned at the bottom.
