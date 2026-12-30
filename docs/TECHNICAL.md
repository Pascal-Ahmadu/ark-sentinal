# Ark Sentinel: Technical Document

**Ark Capital Stage Two Technical Engineering Assessment**

| | |
| --- | --- |
| Author | Pascal Ahmadu |
| Live application | https://ark-sentinel.carm-portal.workers.dev |
| Video walkthrough | https://youtu.be/2mn9hfNlM_s (4 min 16 s) |
| Demo credentials | In the repository README (officer, manager and two company roles) |
| Date | 30 December 2026 |

Ark Sentinel ingests bank notification emails for the companies in Ark Capital's financing portfolio, turns them into a validated ledger, tracks each company's liquidity position, raises risk alerts, and gives monitoring officers a place to investigate and record what they found. This document covers the six areas the brief asks for: architecture and stack, ingestion and validation, calculation and risk detection, AI implementation and accuracy safeguards, known limitations, and production and scalability considerations.

---

## 1. Architecture and stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript strict |
| Styling | Tailwind CSS 4 |
| Database | Cloudflare D1 (SQLite) through Drizzle ORM; versioned migrations |
| Hosting | Cloudflare Workers via OpenNext, with a nightly cron trigger and an email handler |
| Validation | zod at every boundary (upload, candidate transactions, thresholds, observations) |
| Tests | Vitest (domain, application layer, SQLite adapter) and Playwright (browser workflow); 169 automated tests reproduce the dataset's expected figures |

The code is layered hexagonally so the financial logic never depends on a framework:

```
lib/domain/      pure functions: email parsing, extraction, ledger arithmetic, risk rules
lib/app/         ports (Store, Clock, IdGenerator), the MonitoringApp contract and implementation
lib/db/          Drizzle schema and the Store adapter (D1 in production, node:sqlite in tests)
lib/auth/        password hashing (PBKDF2 via Web Crypto) and server-side sessions
lib/server/      Next.js glue: per-request services, session cookie, page loaders
app/             routes only; three portals (/officer, /manager, /company) share one set of views
components/      presentational React (portal views, UI kit)
```

Every number shown comes from `lib/domain` functions over posted transactions; nothing is hardcoded. All money is integer kobo, parsed from strings at the boundary, so there are no floating-point rounding errors anywhere in the ledger.

**Security and access control.** Email and password sign-in with PBKDF2-SHA256 hashes; random bearer tokens stored only as SHA-256; HttpOnly SameSite cookies; login throttling that does not reveal whether an account exists. Visibility is decided in one place in the application layer: officers and managers see all companies, a company user sees only its own, and out-of-scope reads land on a neutral 404. Imports, threshold changes, alert state changes and observations are written to an audit log.

## 2. Data ingestion and validation

1. **Read.** The `.mbox` reader splits on envelope lines, parses folded headers and decodes quoted-printable or base64 bodies. The `.csv` reader is a small RFC 4180 parser (quoted multi-line bodies, BOM). Both produce the same `EmailMessage` shape, so everything downstream is format-agnostic.
2. **Normalise.** HTML bodies are converted to text and parsed by the same rules as plain text. Forwarded emails are unwrapped; the original sender identifies the bank.
3. **Extract.** The bank is identified from the sender domain, falling back to body signatures. Each bank has a label table for its own field names and formats. Dates in `dd-Mon-yyyy HH:mm` and `dd/mm/yyyy hh:mm AM/PM` are converted from West Africa Time to UTC. Amounts in `NGN 1,234.00` or `₦1,234.00` become integer kobo.
4. **Validate.** A zod schema is the last gate: reference present, amount a positive whole number of kobo, valid instant, known direction, account present in the registry. Failed attempts never reach the ledger; service notices are classified as not transactions; unreadable amounts are never guessed.
5. **Deduplicate.** Transaction identity is `bank + account suffix + reference`, enforced in code and by a unique database index. Re-uploading a file is idempotent.
6. **Trace.** Every email is stored verbatim and every posted transaction links to its email and import run, so no figure is ever more than one click from its source.
7. **Resolve.** A set-aside email can be corrected and posted through the same validation path, or dismissed with a note; both are audited and neither can happen twice.

On the supplied export the report accounts for every email: 200 read, **182 posted, 11 duplicates, 7 set aside with reasons** - figures the automated tests assert. The same idempotent pipeline also runs behind a secured inbox webhook and a Cloudflare Email Routing handler, so notifications sent to a routed address import within seconds without polling.

**Statement reconciliation.** An officer uploads one account's statement CSV; a pure two-pass matcher works by reference first, then by date, direction and amount, and reports matched lines, lines on the statement only, register transactions missing from the statement, and mismatches, with the stated balances compared against the running estimate. Reconciliation posts nothing; the same file bytes cannot be reconciled twice for the same account.

## 3. Financial calculation and risk detection

- **Posting order** within an account is transaction time, then reference (the dataset's specified tie-break).
- **Estimated balance** = opening balance + running sum of posted amounts, labelled "Estimated" everywhere it appears.
- **Reported balance** is whatever a bank stated in an email; it is compared with the estimate at that point and a disagreement is surfaced as a data-integrity warning, never merged.
- **Flows and daily series** are computed per account and summed per company and portfolio over any date range, with balances carried forward on quiet days.

Nine deterministic rules run after every import, on settings changes, and nightly via a cron trigger: large outgoing transfer, low liquidity (one alert per episode), persistent negative cash flow, counterparty concentration, inflow reduction, outflow spike, unusual transaction frequency, deviation from the company's own history, and missed loan repayment (configured facilities with instalment schedules, grace days and oldest-first allocation of matched repayments). Every alert carries the exact transactions that triggered it. Fingerprints make re-runs idempotent, and alerts whose trigger no longer exists close automatically with a note. Thresholds are per company, editable by officers, and audited. An alert is never a model's guess.

A trailing-average cash-flow forecast projects each company 14 days with a one-standard-deviation band and the projected floor-breach date, labelled as a projection.

## 4. AI implementation and accuracy safeguards

The intelligence layer calls Claude through the official Anthropic SDK (`claude-opus-5` by default) with structured outputs. It never computes a number: every figure in a context pack comes from the deterministic ledger and rules, and the model only explains, ranks and recommends over them. Surfaces: a company summary, an alert explanation, a portfolio briefing, natural-language questions over the register (the model plans a filter, code executes it and computes totals, the model explains the rows it was given), and a monitoring report.

Safeguards, in order:

1. **Context packs, not raw data.** The model sees compact computed rows, metrics and alerts. Email bodies are never included, so nothing in an email can instruct the model.
2. **Structured output** validated with zod: observations with kind, severity, claim, transaction references and confidence.
3. **Citation guard.** Every cited reference must exist in the pack; every naira amount quoted must appear in the pack; claims about specific activity must cite a row. Failing observations are dropped and the count is shown.
4. **Human-review flag** on low confidence, no surviving observations, or more than 30% of claims dropped.
5. **Staleness.** Each insight stores a hash of its context pack; a later import that changes the figures marks it "figures changed since".
6. **Deterministic fallback.** Without an API key, or on a model failure, the same surfaces produce rule-based narratives from the same figures, labelled as such, through the same guard.
7. **Audit.** Every generation is recorded with model, kind, company and dropped-claim count.

## 5. Known limitations

- AI narratives depend on a configured model; without one the labelled rule-based fallback is used. Model answers are guarded, not guaranteed: the human-review flag exists for a reason.
- The forecast is a trailing-average projection, not a model of receivables or commitments.
- An import is not one database transaction (D1 offers no batch primitive through the Store port); a crash mid-import leaves the run marked failed and re-uploading continues safely because posted references are skipped.
- Reads use simple queries and in-memory aggregation, which is right for thousands of transactions, not millions.
- Dates assume West Africa Time, as the dataset states.
- Loan monitoring tracks instalments, not interest; outstanding principal is labelled an estimate.
- Transaction identity is bank + account suffix + bank reference, and the rule is strict by design: a later notification that reuses a posted reference with different figures is set aside as a duplicate ("different details, review both") and never replaces the original. A bank correction under the same reference is therefore handled by dismissing the copy and, when the correction is real, posting it under a distinct reference; there is no in-place edit or void of a posted row.
- The same rule means a bank that genuinely reuses references for different transactions would need the identity extended (for example with the value date). The supplied banks do not.

## 6. Production and scalability considerations

- Move imports to a queue or Workflow so large mailboxes run in the background with progress reporting, and batch the writes.
- Add SQL-level aggregates, indexes and pagination for the register and dashboards as volume grows; D1 read replicas for the read-heavy portals.
- Role management UI, MFA, IP-level rate limiting on login and import endpoints, and a WAF rule set.
- Encrypt stored email bodies at rest beyond D1's defaults once they are more than synthetic.
- Observability: structured logs are already emitted for failures; add tracing and alerting on failed imports and balance mismatches.

---

*The repository README carries the full feature walkthrough, demo credentials, expected dataset results, scope decisions, assumptions, and local-run and deployment instructions.*
