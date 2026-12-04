# PRODUCT_BRIEF.md — Bookdemics

Status: Draft v0.1 (2026-12-04). Owner: product owner (Duunebari). Discovery method: `/office-hours` equivalent, run by hand because gstack skills were not installed in the planning environment (see D-001).

## 1. Business context

Bookdemics is a book supplier in Abuja, Nigeria. It sells textbooks, workbooks, literature, exam preparation titles and general reading to:

- **Schools** (nursery, primary, secondary; private schools are the main bulk buyers) that buy per term for whole classes.
- **Parents and students** who buy a child's booklist or individual titles.
- **Teachers** who buy reference copies or recommend titles.
- **School owners and administrators** who approve spending.
- **General readers**.

Today almost all trade runs through WhatsApp plus a separate tool used for sales, invoicing and receipts (the "invoicing tool"). The new platform takes a customer from discovery or request through ordering and fulfilment, and hands approved orders to the invoicing tool. It does not replace the invoicing tool.

## 2. Customer groups and jobs to be done

| Group | Primary job | What makes it hard today |
|---|---|---|
| Parent / student | "Get the exact books on my child's list, the right edition, delivered or ready on time." | Editions look alike; stock unknown until someone replies on WhatsApp; no order status. |
| Teacher | "Find a title for my subject and recommend it, or get a copy." | No browsable catalogue by class or subject. |
| School buyer (bursar, admin, head of department) | "Turn our booklist into a firm quote and get everything delivered before resumption." | Lists arrive in many formats; quotes come back days later as messages; hard to track which lines are confirmed. |
| School approver (proprietor, principal) | "See the total, the terms and what we're committing to, then approve." | Quotes are scattered across chats; revisions are easy to confuse. |
| School without a list | "Tell us what to use for JSS1 maths within our budget." | Recommendations happen in free-form chat. |
| General reader | "Find and buy a book." | Same discovery gaps as parents. |
| Bookdemics staff (sales, sourcing, fulfilment, finance, admin) | "Process requests quickly, never double-sell, quote accurately, get paid." | Requests live in phones; stock and sourcing live in heads and sheets; no single order record. |

## 3. Current WhatsApp workflow (as-is)

1. A school contact sends a request on WhatsApp as pasted text, text plus voice notes, a Word document or an Excel sheet. Voice notes often **correct a quantity, change the edition or explain distribution across classes**.
2. Staff read and listen, reconcile corrections by hand and work out which titles and editions are meant.
3. Staff check stock. Missing titles are sourced from publishers or distributors, typically **3–5 days**.
4. Staff reply with a quote (message, image or document). Revisions happen in the same chat.
5. The school approves in chat. Staff raise the sale and invoice in the invoicing tool.
6. Books are packed and delivered. Some buyers pay on delivery; approved schools get **14-, 21- or 30-day credit**.
7. Payment is received by transfer or cash and recorded in the invoicing tool. Receipts are issued from there.
8. Schools without a list ask for recommendations first; staff propose titles in chat.

Pain points: lost context across long chats; corrections in voice notes missed; edition errors; no visibility of what is confirmed versus being sourced; double-promised stock; slow quotes; no structured history to reuse next term; no data on conversion or collections.

## 4. To-be summary

- **Public Store**: indexable catalogue, edition-level stock, search by title/author/ISBN/class/subject, cart, guest checkout, delivery zones, prepaid or eligible pay on delivery, order tracking, verified school coupons, sourcing enquiries.
- **School Portal**: organisation accounts with buyer and approver permissions, requests built in-portal or uploaded (XLSX, CSV, DOCX, text, audio, PDF for manual review), recommendations, line-level sourcing status, versioned quotes, approval, orders, deliveries, invoices and balances, next-term duplication.
- **Staff Console**: work queue, assisted WhatsApp intake with attachments and secure invitations, matching and review, sourcing workspace, quote builder, stock and fulfilment, invoice handoff, payment recording, notifications, reporting.

## 5. Product goals

| ID | Goal | Measure |
|---|---|---|
| G-1 | Move school requests from chat into a structured, trackable record without forcing schools to change behaviour on day one. | Share of school requests that exist as a portal request (staff-entered or school-entered). |
| G-2 | Cut request-to-quote time. | Median hours from request submitted/confirmed to first quote sent. |
| G-3 | Never oversell stock or create duplicate orders. | Zero oversell incidents; zero duplicate orders from retries. |
| G-4 | Let parents and readers self-serve a purchase of the correct edition. | Public conversion rate; edition-related returns. |
| G-5 | Make school repeat ordering by term easy. | Repeat orders by school per term. |
| G-6 | Give the business a reliable view of quotes, fulfilment and cash. | Quote-to-order conversion; fulfilled value; cash collected; overdue balance. |

## 6. North star and supporting metrics

**School north star (proposed, D-004):** number of schools with at least one **fulfilled** order in the current term. Term dates are configurable (RPT-001).

**Public store headline:** fulfilled public orders per week and fulfilled public GMV (tracked separately from schools).

## 7. AARRR funnels

All targets are **provisional** until a 4-week baseline exists after launch (A-010). Baseline period: first 4 full weeks after go-live. Targets are reviewed at the end of the baseline period and recorded in DECISIONS_LOG.md.

### 7.1 Public store funnel (F-PUB)

| Stage | User intent | Friction | Product intervention | Event(s) | Success metric (provisional target) | Guardrail |
|---|---|---|---|---|---|---|
| F-PUB-ACQ Acquisition | "Where can I get this exact book in Abuja?" | Not findable on search; links shared in WhatsApp land on generic pages | Indexable pages per edition, class, subject and curated list; WhatsApp-friendly share previews; UTM and referral capture on first visit | `EV-session_started` (with source), `EV-landing_viewed` | Sessions by source; share of orders with known source (≥60%) | No indexing of private school data; page load LCP < 2.5s on 4G |
| F-PUB-ACT Activation | "Is this the right edition and is it in stock?" | Similar editions; unknown stock; price uncertainty | Edition comparison block, ISBN/publisher/year visible, clear stock badge, NGN price, delivery estimate | `EV-search_performed`, `EV-edition_viewed`, `EV-cart_item_added` | Add-to-cart rate of product-page sessions (provisional 8%); search-to-add within session | Wrong-edition return rate < 2% of lines |
| F-PUB-RET Retention | "Buy again next term / tell me when it's back." | No account history; no reminders | Order history, one-click reorder, opt-in back-in-stock and next-term reminders | `EV-reorder_started`, `EV-stock_alert_subscribed`, `EV-order_confirmed` (repeat flag) | 90-day repeat purchase rate (provisional 15%) | Opt-out rate from reminders < 5% per send; marketing only with consent |
| F-PUB-REF Referral | "Send this list to other parents." | Hard to share an exact edition | Share to WhatsApp from book and list pages with referral code | `EV-share_clicked`, `EV-referral_landing` | Referred sessions → orders (attributable) | No personal data in share links |
| F-PUB-REV Revenue | Complete purchase | Payment trust, POD eligibility | Server-revalidated checkout, clear fees, POD where eligible | `EV-checkout_started`, `EV-order_confirmed`, `EV-payment_verified`, `EV-order_fulfilled` | Checkout completion (provisional 45%); AOV; discount share; fulfilled GMV | POD failed-delivery rate < 10%; refund rate |

### 7.2 School funnel (F-SCH) — counted at organisation level

| Stage | User intent | Friction | Product intervention | Event(s) | Success metric (provisional target) | Guardrail |
|---|---|---|---|---|---|---|
| F-SCH-ACQ Acquisition | "Who can supply our whole list on time?" | Schools only know Bookdemics by referral/WhatsApp | Bulk-order landing page, school referral links, staff invitations from WhatsApp | `EV-landing_viewed` (bulk), `EV-school_invite_sent`, `EV-school_invite_opened`, `EV-referral_landing` | Usable requests by source; fulfilled orders by source | Invitations only to contacts staff verified |
| F-SCH-ACT Activation | "Get our list in and confirmed." | Formats, corrections, editions | Upload with mapping, staff-assisted entry, confirm-a-prepared-list, recommendations | `EV-request_submitted`, `EV-request_confirmed_by_school`, `EV-recommendation_requested` | Org reaches first usable request; median time invite-opened → request confirmed (provisional < 24h) | Request lines needing staff rework < 30% |
| F-SCH-RET Retention | "Same list next term, updated." | Rebuilding lists each term | Duplicate previous request with availability/edition/price diff | `EV-request_duplicated`, `EV-order_confirmed` (term) | Schools ordering in consecutive terms (provisional 60%) | Diff must surface every edition/price change |
| F-SCH-REF Referral | "Recommend our supplier to a sister school." | No easy way | Shareable introduction link per school contact | `EV-referral_link_shared`, `EV-referral_landing`, `EV-request_submitted` (referred) | Referred schools with usable requests → fulfilled orders | Never expose booklists, quotes, prices or invoices |
| F-SCH-REV Revenue | "Approve the right total and pay on our terms." | Slow quotes, confusing revisions, credit tracking | Versioned quotes, partial quoting while sourcing, approval, credit terms, invoice and balance view | `EV-quote_sent`, `EV-quote_accepted`, `EV-order_confirmed`, `EV-order_fulfilled`, `EV-invoice_linked`, `EV-payment_recorded` | Request→quote median (provisional < 48h for in-stock lines); quote→order (provisional 50%); fulfilled value; gross margin where cost known; cash collected; overdue balance | Margin floor alerts; credit limit never exceeded without override audit |

Accepted quotes, fulfilment and collections are tracked as **separate milestones** (RPT-003).

## 8. Priority growth experiment — WhatsApp-to-portal invitation (GRW-001)

Hypothesis: if staff enter a booklist received on WhatsApp and send the school contact a secure link that opens that exact request after sign-in, more schools will confirm lists and accept quotes in the portal, and request-to-quote time will fall.

Funnel: `EV-school_invite_sent` → `EV-school_invite_opened` → `EV-request_confirmed_by_school` → `EV-quote_accepted` → `EV-order_fulfilled`.

Staff record a **WhatsApp fallback** (`EV-whatsapp_fallback_recorded`) whenever a school switches back to WhatsApp, with the step (sign-in, review list, quote, payment, other) and a short reason. Weekly review identifies the step with the largest drop and the most fallbacks; the next change targets that step.

Success (provisional): ≥50% of invitations opened within 48h; ≥60% of opened invitations lead to a confirmed request. Guardrail: request-to-quote time does not increase for schools that stay on WhatsApp.

## 9. Growth strategy

1. **Meet schools in WhatsApp first.** Staff-assisted intake and invitations; the portal earns usage by being faster than chat.
2. **Win the term calendar.** Term-start campaigns, next-term reminders, duplicate-last-term lists.
3. **Parents follow schools.** School booklists (public where the school opts in, curated by class) drive parent purchases; school coupons reward the school relationship.
4. **Search and share.** Indexable class/subject/edition pages and WhatsApp sharing for organic acquisition.
5. **Credit as a retention lever**, controlled by staff limits.

## 10. Success measures for launch (first term)

- At least one successful public order and one successful school order end-to-end in production (launch gate).
- Zero oversell and zero duplicate orders (G-3).
- ≥50% of school requests in the period exist as portal records (provisional).
- Funnel dashboards show every stage for both funnels with source attribution where available.

## 11. Out of scope for this platform

Issuing tax invoices and receipts (the invoicing tool does this); accounting ledgers; supplier purchase-order management beyond the sourcing workspace; payroll; school timetable or student records.
