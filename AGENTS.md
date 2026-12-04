# AGENTS.md — How to work in the Bookdemics repository

Bookdemics is an online bookstore and school procurement platform for a book supplier in Abuja, Nigeria. One catalogue, one edition-level inventory and one set of order records serve three experiences: the **Public Store**, the **School Portal** and the **Staff Console**.

This file tells coding agents (Codex, Claude Code and others) and human contributors how to work here. Read it first, every session.

## 1. Workflow

Work in four phases, in order: **THINK FIRST → PLAN → BUILD → VERIFY**.

| Phase | Output | gstack skill (when installed) |
|---|---|---|
| Think first | PRODUCT_BRIEF.md, PRD_MD.md, DESIGN.md, SCENARIOS.md | `/office-hours`, `/plan-ceo-review`, `/plan-design-review` |
| Plan | ADR.md, DATA_MODEL.md, PLAN.md, DEMO_STORY.md | `/plan-eng-review` |
| Build | Code, migrations, seeds, tests, per-slice PLAN.md status | — |
| Verify | Review fixes, QA results, demo run log, release notes | `/review`, `/qa`, `/ship` |

If a gstack skill is not installed in the current environment, do the same work by hand, follow the same gate, and note in DECISIONS_LOG.md that the skill was unavailable.

Do not start feature code until the Think First and Plan documents agree on scope, design and acceptance criteria (PLAN.md §0 "Docs gate").

## 2. Canonical documents

Each topic has exactly one owner. Change a topic only in its owner and link to it elsewhere.

| Path | Owns | Stable IDs |
|---|---|---|
| `AGENTS.md` | How to work here; doc map; update rules | — |
| `docs/PRODUCT_BRIEF.md` | Business context, customers, current WhatsApp workflow, goals, AARRR funnels, north star, success measures | `G-n` goals, `F-PUB-*` / `F-SCH-*` funnel stages |
| `docs/DECISIONS_LOG.md` | Dated decisions, assumptions, open questions, scope changes | `D-nnn`, `A-nnn`, `Q-nnn` |
| `docs/PRD_MD.md` | Release scope, functional requirements, business rules, measurable outcomes, deferred items, **event dictionary** | `PUB-`, `SCH-`, `INT-`, `REC-`, `SRC-`, `QTE-`, `ORD-`, `INV-`, `PAY-`, `CRD-`, `CPN-`, `STF-`, `NTF-`, `GRW-`, `RPT-`, `SEC-`, `NFR-`; events `EV-*`; rules `BR-*` |
| `docs/DESIGN.md` | Journeys, navigation, screens, components, visual direction, states, accessibility, responsive rules, AARRR touchpoints | flows `DF-*`, screens `S-*`, components `C-*` |
| `docs/SCENARIOS.md` | Testable scenarios and acceptance cases | `SC-*` (acceptance cases `AC-*`) |
| `docs/ADR.md` | Architecture decisions | `ADR-nnn` |
| `docs/DATA_MODEL.md` | Entities, ownership, lifecycle states, constraints, concurrency and idempotency rules | entities, `INV-RULE-*` invariants |
| `docs/PLAN.md` | Slice sequence, links, migrations, events, checks, completion criteria, status | `SL-n`, tasks `SL-n.m` |
| `docs/DEMO_STORY.md` | Repeatable walkthroughs with synthetic data | `DS-n` |
| `docs/SETUP.md` (created in SL-1) | Local setup, env vars, seeds, provider configuration | — |

IDs never get reused. When a requirement is removed, mark it `Withdrawn (D-nnn)` rather than deleting the row.

## 3. What to read before each slice

Before starting any slice `SL-n`:

1. `AGENTS.md` (this file).
2. `docs/PLAN.md` — the slice section, its dependencies and completion criteria.
3. Every requirement, scenario, design flow and ADR linked from that slice.
4. `docs/DATA_MODEL.md` for every entity the slice touches.
5. `docs/DESIGN.md` §1–§3 (principles, tokens, components) **before any UI work**, plus the flows the slice links.
6. The latest entries in `docs/DECISIONS_LOG.md` (anything newer than the slice's last update).

## 4. How to change documents

- **Requirement changes** (from the business or discovered during build): update `PRD_MD.md` first, then the linked rows in `SCENARIOS.md`, `DESIGN.md`, `DATA_MODEL.md` and `PLAN.md`. Add a `D-nnn` entry in `DECISIONS_LOG.md` with date, change, reason and affected IDs.
- **Technical decision changes**: add or supersede an `ADR-nnn` (never rewrite an accepted ADR; mark it `Superseded by ADR-mmm`). Log it in `DECISIONS_LOG.md`.
- **Conflicts**: resolve in the document that owns the topic (table in §2), then update the linked docs in the same change.
- **Assumptions**: record as `A-nnn` with an owner and revisit trigger. Convert to `D-nnn` when the business confirms.
- **Business decisions that change scope or commercial rules** (pricing, credit, payment eligibility, tax, refund policy, launch scope): do not decide silently. Log as `Q-nnn`, ask the product owner, and keep working on the recommended default only if it is reversible.
- After each slice, update `PLAN.md` status (passed / remaining / next) and append observed results.

## 5. Engineering rules (summary — detail lives in ADR.md and DATA_MODEL.md)

- TypeScript strict mode. Validate every input on the server (zod schemas shared with forms).
- Money is integer **kobo** (`bigint` in Postgres, `number` only below 2^53 in app code via helper). Never floats.
- Business dates for customers use **Africa/Lagos**. Store timestamps as `timestamptz` UTC.
- Every school-owned row carries `organisation_id`; every query for a school user goes through the organisation-scoped repository helpers. Every private file download goes through a signed, permission-checked route.
- Stock changes only through the inventory service (ledger + allocation in one transaction). No direct `UPDATE stock`.
- Every externally retried operation (checkout submit, quote acceptance, payment webhook, import commit, invoice link) takes an idempotency key and is protected by a unique constraint.
- Audit history for quote acceptance, stock movements, invoice linkage, payment records, credit-term changes and role changes.
- Secrets only from environment variables. `.env.example` lists every variable with a safe placeholder.
- Analytics events never carry private documents, raw messages, audio, quote contents, supplier costs or personal data beyond pseudonymous IDs.
- Providers (payments, WhatsApp, transcription, invoicing, email/SMS) sit behind interfaces with a working manual or test implementation.

## 6. Checks

Run before every commit that changes code: `pnpm lint`, `pnpm typecheck`, `pnpm test`. Run `pnpm test:e2e` for slices that touch UI flows. Browser-check changed screens at 390px and 1280px widths.

## 7. Git and release

- Branch per slice: `slice/SL-n-short-name`. Small commits referencing IDs (e.g. `SL-1.4 checkout allocation (ORD-003, SC-PUB-07)`).
- No direct pushes to `main`. Open a PR per slice; the PR body lists requirement and scenario IDs covered and checks run.
- Ask the product owner before merging, deploying, or touching production data.
