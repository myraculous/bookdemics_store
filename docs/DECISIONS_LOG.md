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

## Assumptions (revisit when confirmed)

| ID | Date | Assumption | Revisit trigger | Owner |
|---|---|---|---|---|
| A-001 | 2026-12-04 | Single warehouse/store location in Abuja at launch; data model supports more locations later. | Second location opens. | Ops |
| A-002 | 2026-12-04 | Delivery zones at launch: Abuja central (AMAC districts), Abuja outer (Bwari, Kuje, Gwagwalada etc.), pickup in store, and "Outside FCT — quote on request". Fees configured by staff. | Staff confirm zones/fees. | Ops |
| A-003 | 2026-12-04 | Online payment provider: Paystack as first adapter (widely used in Nigeria, supports cards, transfer, USSD), behind a provider interface. Test and manual-transfer methods work without credentials. | Q-002 answered. | Finance |
| A-004 | 2026-12-04 | POD rules per BR-POD with default cap ₦150,000, in-stock only, eligible zones only, phone OTP verified. | Q-005 answered. | Finance |
| A-005 | 2026-12-04 | Tax: books treated as VAT-exempt / 0% by default; tax lines configurable per category so stationery or other goods can carry VAT. | Q-004 answered by accountant. | Finance |
| A-006 | 2026-12-04 | Quote expiry default 7 days; sourcing estimate shown as "3–5 days" with expected date = today + 5 business days. | Staff feedback. | Sales |
| A-007 | 2026-12-04 | Sign-in: phone or email with one-time code (email via provider; SMS when configured), plus password optional. Staff use email + password + TOTP. | Provider choice. | Eng |
| A-008 | 2026-12-04 | Nigerian school terms: First (Sep–Dec), Second (Jan–Apr), Third (Apr/May–Jul). Exact dates configurable per year (RPT-001). | Staff set dates. | Ops |
| A-009 | 2026-12-04 | Curricula/exams list at launch: NERDC (UBE), WAEC, NECO, BECE, JAMB/UTME, Cambridge (IGCSE/Checkpoint), British/Montessori early years. Editable taxonomy. | Catalogue staff. | Catalogue |
| A-010 | 2026-12-04 | All funnel targets provisional until a 4-week post-launch baseline. | End of baseline. | Product |
| A-011 | 2026-12-04 | Cover images: only licensed publisher assets or neutral generated placeholders (title/author typographic covers). | Licensing confirmed. | Catalogue |
| A-012 | 2026-12-04 | Organisation-specific prices on quotes are set by staff per quote (line price override) plus optional org-level percentage discount; no full per-org price lists at Release 1. | Sales feedback. | Sales |
| A-013 | 2026-12-04 | Split-shipment extra delivery fee is set by staff per quote (default ₦0 within Abuja). | Ops confirm. | Ops |
| A-014 | 2026-12-04 | Returns accepted for wrong-edition and damaged items within 7 days; refunds handled outside the platform and recorded as payment reversals. | Q-008 answered. | Ops |

## Open questions (need product-owner input)

| ID | Date | Question | Why it matters | Default used meanwhile |
|---|---|---|---|---|
| Q-001 | 2026-12-04 | Which repository and hosting should Bookdemics use? | Needed before build. | Greenfield Next.js + Postgres (ADR-001). |
| Q-002 | 2026-12-04 | Which payment provider and account (Paystack, Flutterwave, Moniepoint, other)? | Live online payment. | A-003. |
| Q-003 | 2026-12-04 | What is the existing invoicing tool, and does it have an API or import format? | Handoff export format; INV-020. | Configurable CSV + manual link. |
| Q-004 | 2026-12-04 | VAT treatment of books, workbooks and any non-book items. | Commercial rule affecting totals. | A-005 (0% on books). |
| Q-005 | 2026-12-04 | Confirm POD eligibility rules and cap. | Commercial risk. | A-004. |
| Q-006 | 2026-12-04 | WhatsApp Business API: existing number/BSP? | INT-020/NTF-020. | Manual sharing path. |
| Q-007 | 2026-12-04 | Transcription provider preference (and whether audio may leave Nigeria for processing). | INT-021; data protection (NDPA). | Manual transcription only. |
| Q-008 | 2026-12-04 | Return and refund policy. | ORD-005, payments. | A-014. |
| Q-009 | 2026-12-04 | Who are the staff users and which roles do they hold? | Seed/admin setup. | Demo roles in DEMO_STORY. |

## Scope changes

| ID | Date | Change | Reason | Affects |
|---|---|---|---|---|
| — | — | None yet. | — | — |
