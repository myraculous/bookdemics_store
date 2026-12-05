# DECISIONS_LOG.md

Dated record of decisions (`D-`), assumptions (`A-`), open questions (`Q-`) and scope changes. Newest entries at the bottom of each table. Dates are Africa/Lagos.

## Decisions

| ID | Date | Decision | Rationale | Affects |
|---|---|---|---|---|
| D-001 | 2026-12-04 | gstack skills (`/office-hours`, `/plan-ceo-review`, `/plan-design-review`, `/plan-eng-review`) were not installed in the planning environment. Their steps were performed by hand and the documents written directly. Re-run the skills against these docs when the repository environment has them. | Unblock planning; skills are review aids, not sources of truth. | All docs |
| D-002 | 2026-12-04 | Greenfield build. The linked repository myraculous/bookdemics_store was empty when inspected (no AGENTS.md, docs, code or integrations), so these docs start it. | Nothing existing to extend. | AGENTS.md, ADR-001 |
| D-003 | 2026-12-04 | Three experiences share one catalogue, one inventory ledger and one order model in one application and one database. | Avoids sync problems that cause oversell and duplicate orders. | ADR-001, DATA_MODEL |
| D-004 | 2026-12-04 | School north star: schools with ≥1 fulfilled order in the current term. Public store tracked separately. | From brief. | PRODUCT_BRIEF §6, RPT-001 |
| D-005 | 2026-12-04 | Launch (L) = public purchase end-to-end + staff-assisted school order end-to-end (intake → invite → confirm → quote → accept → order → fulfil → manual invoice link → manual payment). Uploads with parsing, recommendations, coupons, credit terms, notifications automation, reordering, referral and reporting are Release 1 (R). | Smallest scope proving both money paths; staff-assisted intake matches today's WhatsApp behaviour. | PRD §1 |
| D-006 | 2026-12-04 | Requests, quotes and orders are separate records; quotes are versioned immutable snapshots; acceptance is idempotent per quote. | From brief; prevents duplicate orders. | QTE-*, ADR-007 |
| D-007 | 2026-12-04 | The external invoicing tool remains the source of invoice numbers and receipts. Platform marks invoices issued only after manual link or verified API confirmation. | From brief. | INV-*, ADR-008 |
| D-008 | 2026-12-04 | Money stored as integer kobo (`bigint`). | From brief; avoids rounding errors. | DATA_MODEL |
| D-009 | 2026-12-04 | Hosting: the business already has a hosting provider (Q-001). Provider name still to confirm; ADR-001 stays provider-neutral (containers + managed Postgres + S3-compatible storage). | Product owner answer. | ADR-001, SETUP |
| D-010 | 2026-12-04 | Online payments use **Paystack** (Q-002). Test and manual-transfer methods remain for non-production and offline payments. | Product owner answer. | PAY-001, ADR-009 |
| D-011 | 2026-12-04 | The existing invoicing tool is **Payvidence** (Q-003). No public API documentation found on 2026-12-04, so handoff stays manual (line export + invoice number/PDF link) and INV-020 targets a Payvidence API if one is confirmed. | Product owner answer; web search found no API docs. | INV-001…006, INV-020, ADR-008 |
| D-012 | 2026-12-04 | VAT on books: **0%** (Q-004). Tax lines remain configurable per category for any non-book items. | Product owner answer. | BR-TAX |
| D-013 | 2026-12-04 | Pay on delivery is offered in **Lagos, Abuja and Port Harcourt** (Q-005). This also means delivery covers those three cities, not just Abuja. Other BR-POD conditions (₦150,000 cap, in-stock only, verified phone) remain defaults until confirmed. | Product owner answer. | BR-POD, PUB-010, A-002, A-004 |
| D-014 | 2026-12-04 | WhatsApp: the business uses **WhatsApp Business** (Q-006). Interpreted as the WhatsApp Business app, not the Cloud API, so intake and notifications use the manual copy/open-WhatsApp path; INT-020/NTF-020 stay deferred. | Product owner answer; coordinator interpretation, confirm if API access exists. | INT-003, NTF-002, INT-020 |
| D-015 | 2026-12-04 | Q-007: **accepted default** — staff type voice-note transcripts; no transcription provider. Q-008: **accepted default** A-014 (wrong-edition/damaged returns within 7 days; refunds outside the platform, recorded as reversals). Q-009: **one admin user** holding all Staff Console roles for now; role separation stays in the product for later staff. | Product owner answers. | INT-006, ORD-005, STF-002, seeds |
| D-016 | 2026-12-04 | SL-0 build choices within ADR-001/002/004: Next.js 16 (request hook is `proxy.ts`), Better Auth 1.7 with its Drizzle adapter (it validates our schema at startup), pg-boss 12, Tailwind 4, TypeScript 5.9 (not 7) for tooling compatibility, Zod 4. Sign-in rate limit 10/min per IP so school or office networks sharing one IP aren't locked out. | Current stable versions on 2026-12-04; compatibility. | ADR-001, ADR-002, ADR-004, SEC-008 |
| D-017 | 2026-12-04 | SL-2 build choices. (a) School isolation is enforced in the organisation-scoped repository helpers (`orgAccess`, `requestForSchool`; another school's records return 404) plus database triggers that keep a request's lines, sections and events in the request's organisation. Postgres row-level security is deferred: every school query already goes through the helpers, and RLS would need a per-request database role switch. (b) Original school-supplied line fields (`orig_*`) are immutable by trigger, and line changes are an append-only history. (c) Without S3 credentials outside production, uploads use a local file driver (`.data/storage`, `STORAGE_LOCAL_DIR`) so intake works without MinIO; production refuses it. (d) Staff-attached Excel, CSV and Word files are read into lines automatically; schools see a column-matching and row-check step first. (e) The demo voice note is a synthetic 3-second tone; staff type the transcript (D-015). (f) Browser tests read the phone sign-in code from the database; codes are never shown in the UI. | Keeps SL-2 shippable without new infrastructure; RLS can be added later without changing the helpers' callers. | DATA_MODEL INV-RULE-12, ADR-004, SCENARIOS AC-03/AC-04/AC-09 |
| D-018 | 2026-12-04 | A school or staff member can confirm a list while a line still says "Choose edition" or "Bookdemics will source"; those lines are resolved during quoting (SL-3), which will block a quote until every line has an edition or a sourcing decision. | Schools confirm what they need; the edition decision often needs Bookdemics' advice. | SL-3 quote rules |
| D-019 | 2026-12-05 | **One-time codes go by email, not SMS** (product owner: "so it will be cheaper"). Schools, parents and invited contacts sign in with a 6-digit code emailed to them (new addresses get an account); the phone-code sign-in is removed and old `/sign-in/phone` links redirect. Pay on delivery now needs the buyer's **email** confirmed by code instead of their phone. Staff invitations take an email (WhatsApp number optional, for the share link). Email goes through Resend when `EMAIL_PROVIDER=resend`; production refuses to start without it. | Cost: email codes are free at launch volumes; SMS costs per message. Trade-off: an emailed code proves the email, not that the phone answers; riders still call the phone before delivery, and the 90-day failed-POD check stays on the phone number. | PRD A-007, BR-POD, SC-PUB-05, AC-04, ADR-002 |
| D-020 | 2026-12-05 | **The store seeds the real Bookdemics catalogue** from bookdemics.com.ng (WooCommerce Store API; 93 products on 2026-12-05). Names cleaned (entities, ALL CAPS, trailing colons), authors added for well-known titles, Nigerian classes inferred (Collins "Book N" → Primary N; ages a–b → Primary a−5; Reception/Early Years → Nursery), subjects, publisher (Collins, Oxford University Press for Bond, Schofield & Sims) and series set. Products without a price or under ₦500 (15) are imported hidden for staff to price. Covers: `catalogue:pull` downloads, trims and resizes them to WebP; images shared by several products or showing a different book are not used. The synthetic catalogue stays for automated tests (`SEED_CATALOGUE=demo`). | Product owner asked for the real books. Bad shop data is hidden rather than guessed. | DEMO_STORY, SETUP, DATA_MODEL (edition.cover_image, source_ref; curated_list.sort) |

## Assumptions (revisit when confirmed)

| ID | Date | Assumption | Revisit trigger | Owner |
|---|---|---|---|---|
| A-001 | 2026-12-04 | Single warehouse/store location in Abuja at launch; data model supports more locations later. | Second location opens. | Ops |
| A-002 | 2026-12-04 | Delivery zones at launch (revised by D-013): Abuja (central, outer), Lagos (mainland, island), Port Harcourt, pickup in Abuja store, and "Other states — quote on request". Fees and ETAs configured by staff. | Staff confirm zones/fees. | Ops |
| A-003 | 2026-12-04 | ✅ Confirmed by D-010. Online payment provider: Paystack as first adapter (widely used in Nigeria, supports cards, transfer, USSD), behind a provider interface. Test and manual-transfer methods work without credentials. | Q-002 answered. | Finance |
| A-004 | 2026-12-04 | POD rules per BR-POD: zones in Lagos, Abuja, Port Harcourt (D-013); default cap ₦150,000, in-stock only, phone OTP verified (cap and conditions unconfirmed). | Q-005 answered. | Finance |
| A-005 | 2026-12-04 | ✅ Confirmed by D-012. Tax: books treated as VAT-exempt / 0% by default; tax lines configurable per category so stationery or other goods can carry VAT. | Q-004 answered by accountant. | Finance |
| A-006 | 2026-12-04 | Quote expiry default 7 days; sourcing estimate shown as "3–5 days" with expected date = today + 5 business days. | Staff feedback. | Sales |
| A-007 | 2026-12-04 | Sign-in: phone or email with one-time code (email via provider; SMS when configured), plus password optional. Staff use email + password + TOTP. | Provider choice. | Eng |
| A-008 | 2026-12-04 | Nigerian school terms: First (Sep–Dec), Second (Jan–Apr), Third (Apr/May–Jul). Exact dates configurable per year (RPT-001). | Staff set dates. | Ops |
| A-009 | 2026-12-04 | Curricula/exams list at launch: NERDC (UBE), WAEC, NECO, BECE, JAMB/UTME, Cambridge (IGCSE/Checkpoint), British/Montessori early years. Editable taxonomy. | Catalogue staff. | Catalogue |
| A-010 | 2026-12-04 | All funnel targets provisional until a 4-week post-launch baseline. | End of baseline. | Product |
| A-011 | 2026-12-04 | Cover images: only licensed publisher assets or neutral generated placeholders (title/author typographic covers). | Licensing confirmed. | Catalogue |
| A-012 | 2026-12-04 | Organisation-specific prices on quotes are set by staff per quote (line price override) plus optional org-level percentage discount; no full per-org price lists at Release 1. | Sales feedback. | Sales |
| A-013 | 2026-12-04 | Split-shipment extra delivery fee is set by staff per quote (default ₦0 within Abuja). | Ops confirm. | Ops |
| A-014 | 2026-12-04 | ✅ Confirmed by D-015. Returns accepted for wrong-edition and damaged items within 7 days; refunds handled outside the platform and recorded as payment reversals. | Q-008 answered. | Ops |
| A-015 | 2026-12-05 | The shop only says "in stock" or "out of stock", so imported in-stock books start with 10 copies each; staff set real counts with a stock receipt or adjustment. | First stock count. | Ops |

## Open questions (need product-owner input)

| ID | Date | Question | Why it matters | Default used meanwhile |
|---|---|---|---|---|
| Q-001 | 2026-12-04 | **Answered: has a hosting provider (D-009). Still need its name.** Which repository and hosting should Bookdemics use? | Needed before build. | Greenfield Next.js + Postgres (ADR-001). |
| Q-002 | 2026-12-04 | **Answered: Paystack (D-010).** Which payment provider and account (Paystack, Flutterwave, Moniepoint, other)? | Live online payment. | A-003. |
| Q-003 | 2026-12-04 | **Answered: Payvidence (D-011). Still need: does Payvidence offer an API or spreadsheet import?** What is the existing invoicing tool, and does it have an API or import format? | Handoff export format; INV-020. | Configurable CSV + manual link. |
| Q-004 | 2026-12-04 | **Answered: 0% (D-012).** VAT treatment of books, workbooks and any non-book items. | Commercial rule affecting totals. | A-005 (0% on books). |
| Q-005 | 2026-12-04 | **Partly answered: Lagos, Abuja, Port Harcourt (D-013). Cap and conditions unconfirmed.** Confirm POD eligibility rules and cap. | Commercial risk. | A-004. |
| Q-006 | 2026-12-04 | **Answered: WhatsApp Business, assumed app not API (D-014).** WhatsApp Business API: existing number/BSP? | INT-020/NTF-020. | Manual sharing path. |
| Q-007 | 2026-12-04 | **Answered: staff type transcripts (D-015).** Transcription provider preference (and whether audio may leave Nigeria for processing). | INT-021; data protection (NDPA). | Manual transcription only. |
| Q-008 | 2026-12-04 | **Answered: default A-014 accepted (D-015).** Return and refund policy. | ORD-005, payments. | A-014. |
| Q-009 | 2026-12-04 | **Answered: one admin for now (D-015).** Who are the staff users and which roles do they hold? | Seed/admin setup. | Demo roles in DEMO_STORY. |

## Scope changes

| ID | Date | Change | Reason | Affects |
|---|---|---|---|---|
| — | — | None yet. | — | — |
