# Ark Sentinel

Ark Capital's transaction monitoring and financial intelligence platform. It ingests bank notification emails for the companies in Ark Capital's financing portfolio, turns them into a validated ledger, tracks each company's liquidity position, raises risk alerts and gives monitoring officers a place to investigate and record what they found.

Built for the Ark Capital Stage Two Technical Engineering Assessment.

**Video walkthrough (4:16):** https://youtu.be/2mn9hfNlM_s · **Technical document:** [docs/TECHNICAL.md](docs/TECHNICAL.md)

## Demo credentials

Live application: https://ark-sentinel.carm-portal.workers.dev (Cloudflare Workers + D1, with the supplied dataset already imported and the AI layer configured).

| Role | Email | Password | Sees |
| --- | --- | --- | --- |
| Monitoring officer | officer@arkcapital.test | Officer!2026 | Everything; the only role that can import, edit thresholds and review alerts |
| Portfolio manager | portfolio@arkcapital.test | Portfolio!2026 | All companies, read-only |
| Alpha Commodities finance | finance@alphacommodities.test | Alpha!2026 | Alpha Commodities only |
| Horizon Trading finance | finance@horizontrading.test | Horizon!2026 | Horizon Trading only |

All data is the fictional dataset supplied with the assessment.

## The workflow

1. Sign in as the officer and open **Imports**.
2. Upload `data/transaction_alerts.mbox` (or the `.csv` twin). The import report accounts for every email: posted, duplicate, or set aside with a reason.
3. **Dashboard** shows portfolio inflows, outflows, net cash flow, estimated balances, the daily trend, recent transactions and open alerts. **Companies** opens each company's profile with estimated versus bank-reported balances per account.
4. **Transactions** is the searchable register: filter by company, account, type and date range, search by reference, description or counterparty, and open any row to see the original email.
5. **Alerts** lists what the rules raised. Open one to see the trigger, the transactions behind it, acknowledge it, record observations and resolve it with a note.
6. Upload another export: only new, valid, unique transactions post, and every figure and alert updates.

Expected results on the supplied export: 200 emails read, **182 posted, 11 duplicates, 7 set aside**; Alpha Commodities closes at ₦2,655,000 and Horizon Trading at ₦14,880,000; every balance a bank reported matches the running estimate (48 of 48 and 89 of 89); 8 large-outgoing-transfer alerts and 22 low-liquidity episodes for Alpha. The automated tests assert all of these.

## Architecture and stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript strict |
| Styling | Tailwind CSS 4 |
| Database | Cloudflare D1 (SQLite) through Drizzle ORM; migrations in `drizzle/migrations` |
| Hosting | Cloudflare Workers via OpenNext |
| Validation | zod at every boundary (upload, candidate transactions, thresholds, observations) |
| Tests | Vitest (domain, application layer, SQLite adapter), Playwright (browser workflow) |

The code is layered hexagonally so the financial logic never depends on a framework:

```
lib/domain/      pure functions: email parsing, extraction, ledger arithmetic, risk rules
lib/app/         ports (Store, Clock, IdGenerator), the MonitoringApp contract and its implementation
lib/db/          Drizzle schema and the Store adapter (D1 in production, node:sqlite in tests)
lib/auth/        password hashing (PBKDF2 via Web Crypto) and server-side sessions
lib/server/      Next.js glue: per-request services, session cookie, page loaders
app/             routes only; three portals (/officer, /manager, /company) share one set of views
components/      presentational React (portal views, UI kit)
```

Every number shown comes from `lib/domain` functions over posted transactions. Nothing is hardcoded.

## Data ingestion and validation

1. **Read.** The `.mbox` reader splits on envelope lines, parses headers (with folding) and decodes quoted-printable or base64 bodies. The `.csv` reader is a small RFC 4180 parser (quoted multi-line bodies, BOM). Both produce the same `EmailMessage` shape, so everything downstream is format-agnostic.
2. **Normalise.** HTML bodies are converted to text (breaks become newlines, entities decoded) and parsed by the same rules as plain text. Forwarded emails are unwrapped: the forwarded block is parsed and the original sender identifies the bank.
3. **Extract.** The bank is identified from the sender domain (falling back to body signatures). Each bank has a label table (Bank A: `Account`, `Transaction Type`, `Amount`, `Transaction Date`, `Narration`, `Reference`, `Available Balance`; Bank B: `A/c No`, `Withdrawal posted` / `Deposit received`, `Value Date`, `Description`, `Txn ID`, `Bal`). Dates in `dd-Mon-yyyy HH:mm` and `dd/mm/yyyy hh:mm AM/PM` are converted from West Africa Time to UTC. Amounts in `NGN 1,234.00` or `₦1,234.00` become integer kobo. Counterparties come from `Transfer to/from X` narrations or organisation-like descriptions.
4. **Validate.** A zod schema is the last gate: reference present, amount a positive whole number of kobo, valid instant, known direction. The account must be in the registry (bank + masked suffix). Failed attempts (`Status: FAILED`, "no funds were debited", or an "unsuccessful" subject) never reach the ledger. Service and maintenance notices are classified as not transactions. Unreadable amounts are never guessed.
5. **Deduplicate.** Transaction identity is `bank + account suffix + reference`, enforced both in code and by a unique index in the database. Exact resends and forwards of a known reference are recorded as duplicates pointing at the posted transaction. Re-uploading a file is idempotent.
6. **Trace.** Every email is stored verbatim (keyed by a content hash so re-uploads reuse the row) and every posted transaction links to its email and its import run.

The import report lists posted totals per account, every set-aside email with a machine-readable reason and a plain-language explanation, and every duplicate with a link to the original.

7. **Resolve.** A set-aside email is not a dead end. On the report's Set aside tab an officer can **Post** it (a modal shows what the bank wrote, pre-fills whatever the extractor could read, and takes the corrected fields through the same validation, registry lookup and duplicate check as an import; the row posts with the email as its source and the company's alerts are re-evaluated) or **Dismiss** it with a reason. Both are audited (`exception.posted`, `exception.dismissed`); nothing can be posted or dismissed twice, and duplicates stay informational.

## Bank statement reconciliation

An officer uploads one account's bank statement export as CSV on the **Statements** page (also reachable from the company profile's Bank accounts card); managers see the same pages read-only, and company users see none, the same policy as reports. The parser is lenient about headers (Date or Value date, Narration or Description, Debit/Credit columns or a signed Amount with a DR/CR column, an optional running Balance) and reads every amount into integer kobo with integer arithmetic. Unreadable rows are reported as issues, never guessed.

Matching is a pure two-pass function over the posted register:

1. **By reference**, case-insensitive, each register transaction consumed at most once. A reference hit whose amount or direction differs is reported as **mismatched** with both sides shown.
2. **By date, direction and amount**, one-to-one, for lines with no reference hit.

Leftover statement lines are **on the statement only** (for example a fee the bank never emailed about); register transactions inside the statement period that no line consumed are **missing from the statement**. The statement's stated opening and closing balances are compared with the running estimate at those points; the two are never merged. Reconciliation posts nothing to the register: it is a report, stored with the per-line results and audited as `statement.imported`.

**Duplicate policy:** re-uploading the same file bytes for the same account is rejected, by a SHA-256 content hash backed by a unique `(account_id, content_hash)` index. A stored statement is audit evidence, so replacing it would orphan its audit entry; a corrected file (different bytes) simply creates a new statement. **Snapshot semantics:** a statement reflects the register at upload time; a later email import that posts a previously missing transaction does not rewrite an existing statement's result.

**Demo walkthrough:** log in as the officer, run the email import first, then open Statements and upload `data/samples/alpha_bank_a_1234_statement.csv` against the Bank A account ending 1234. Expect 1 line on the statement only (the appended `SERVICE CHARGE DEC 2026` fee), 1 register transaction missing from the statement (`TXN010`, deliberately omitted), 0 mismatches, every other line matched, and the closing balances disagreeing by exactly those two amounts. The Horizon sample (`data/samples/horizon_bank_b_5678_statement.csv`, omitting `HB010`) behaves the same way. Upload the same file again to see the duplicate rejection. `npx tsx scripts/make-statement-samples.ts` regenerates both files from the dataset.

## Financial calculation and risk detection

- **Posting order** within an account is transaction time, then reference (the tie-break the dataset README specifies).
- **Estimated balance** = opening balance (a configured assumption) + running sum of posted amounts, credits positive and debits negative. It is labelled "Estimated" everywhere.
- **Reported balance** is whatever a bank stated in an email. It is stored beside the transaction and compared with the estimate at that point; a disagreement is surfaced as a data-integrity warning, never merged into the estimate.
- **Flows** (inflows, outflows, net, counts) are computed per account and summed per company and portfolio, over any date range.
- **Daily series** carry the balance forward on quiet days so the trend line is continuous.

Rules run after every import, on threshold changes. Each produces candidates with a stable fingerprint, so re-running never raises the same trigger twice; open alerts whose trigger no longer exists (threshold raised, data corrected) are closed automatically with a note.

| Rule | Fires when | Evidence |
| --- | --- | --- |
| Large outgoing transfer | A debit is strictly greater than the company's threshold | Amount, threshold, counterparty, the transaction |
| Low liquidity | The estimated balance crosses below the company's floor; one alert per episode until it recovers | Balance at crossing, lowest balance, every transaction while below the floor, the recovering credit |
| Persistent negative cash flow | Net outflow on three or more consecutive days | The days and every transaction in them |
| Counterparty concentration | One counterparty receives more than 40% of outflows across three or more payments | Share, amount, the payments |

Thresholds are stored per company and editable by officers; every change is audited. Alerts move through open, acknowledged and resolved; observations and resolution notes are kept with author and time.

## AI implementation and accuracy safeguards

The intelligence layer calls Claude through the official Anthropic SDK (`claude-opus-5` by default; `AI_MODEL` overrides it) with structured outputs. It never computes a number: every figure in a context pack comes from the deterministic ledger and rules, and the model only explains, ranks and recommends over them.

| Capability | Where | How |
| --- | --- | --- |
| Company summary | Company profile | Position, trend, unusual activity, emerging risks (including the forecast) and recommendations, each citing bank references |
| Alert explanation | Alert review modal | What fired, why it matters, related alerts, what to verify before resolving |
| Portfolio briefing | Dashboard | Companies ranked by risk with reasons and the week’s priorities |
| Ask the register | Transactions › Ask the register | The model plans a filter (company, type, category, dates, search); code runs it and computes totals; the model explains the rows it was given |
| Monitoring report | Reports | Figures from code (positions, flows, alerts, counterparty concentration) with the briefing appended; Markdown download and print-to-PDF |

Safeguards, in order:

1. **Context packs, not raw data.** The model sees compact rows (`TXN034 | 2026-12-27 | debit | ₦1,420,000 | …`), metrics and alerts. Email bodies are never included, so nothing in an email can instruct the model.
2. **Structured output** validated with zod: a headline and observations with `kind`, `severity`, `claim`, `transaction_refs` and `confidence`.
3. **Citation guard.** Every cited reference must exist in the pack; every naira amount quoted in a claim must appear in the pack; claims about specific activity must cite a row. Failing observations are dropped and counted, and the count is shown.
4. **Human-review flag.** Low confidence, no surviving observations, or more than 30% dropped marks the insight "needs human review".
5. **Staleness.** Each insight stores a hash of its context pack; a later import that changes the figures marks it "figures changed since".
6. **Deterministic fallback.** Without `ANTHROPIC_API_KEY` (or on a model failure) the same surfaces produce rule-based narratives built from the same figures, labelled as such, through the same guard. The app is fully usable without a key.
7. **Audit.** Every generation is recorded with model, kind, company and the number of dropped claims.

## Risk indicators

Nine rules run after every import, on threshold or settings changes, and when a company is edited. Each produces alerts with a stable fingerprint so re-running never duplicates one; alerts whose trigger no longer exists close automatically with a note.

| Rule | Fires when | Setting |
| --- | --- | --- |
| Large outgoing transfer | A debit strictly above the company threshold | Threshold (₦) |
| Low liquidity | Estimated balance crosses below the floor; one alert per episode | Floor (₦) |
| Persistent negative cash flow | Net outflow on N consecutive days | Days (default 3) |
| Counterparty concentration | One counterparty above a share of outflows | Share (40%), min payments (3) |
| Inflow reduction | A window’s inflows fall by a share versus the prior window | Window (3 days), share (50%) |
| Outflow spike | A window’s outflows exceed the prior window by a multiple | Window, multiplier (2×) |
| Unusual transaction frequency | A day’s count is far above the company mean | z-score (2) |
| Deviation from usual behaviour | A debit far above the company’s historical debits, under the hard threshold | z-score (2.5), min samples (10) |
| Missed loan repayment | A configured instalment passes its due date and grace days with nothing paid | Facility terms (see below) |

All settings are per company (Edit company on the profile), validated, audited, and re-evaluated on save.

### Loan-repayment monitoring

The provided dataset contains zero loan or repayment transactions (verified), so this feature is configuration-driven, as the brief's allowance for additional synthetic configuration permits. When an officer registers a loan facility for a company (Add facility on the company profile: lender, narration reference, principal, instalment, frequency, first due date, number of instalments, grace days, all money in integer kobo), the platform derives the contractual schedule of due dates, detects repayment debits if any are present, and raises Missed loan repayment alerts for instalments past their grace period with nothing paid. On this dataset those alerts genuinely fire: that is the honest truth of the data and is by design.

- **Matching.** A repayment is a debit whose narration or counterparty carries the lender reference or name (case-insensitive), or whose narration categorises as a loan repayment (keywords loan, repayment, repaid, repay; debits only, so an inbound disbursement is never labelled a repayment). When a company holds several facilities each debit funds at most one of them: the reference is the strongest signal, then the lender name (a tie goes to the facility due first), and the bare keyword match counts only when the company has exactly one facility. Matched debits are allocated to instalments oldest first, so part payments show as partial and an overpayment spills into the next instalment. The keyword match is a deterministic trade-off: a future import whose narration carries the word loan in an unrelated sense would be categorised as a loan repayment.
- **Severity.** Medium for a single missed instalment, high from the second consecutive miss on.
- **Idempotency and auto-resolve.** Fingerprints are `repayment_missed:<companyId>:<loanId>:<dueDate>`, so two facilities due the same day never collide, re-running imports never duplicates an alert, and a later matched repayment removes the trigger, which closes the alert automatically through the existing sweep. (An alert raised under the older `repayment_missed:<companyId>:<dueDate>` form is auto-resolved as no longer triggered on the next rule pass while its replacement is raised.)
- **The calendar.** Whether an instalment is missed is judged against the clock at each rule pass: an import, a company or facility save, or the nightly scheduled risk check (`POST /api/jobs/risk-check`), so a due date crossing its grace period raises the alert without waiting for new data.
- **Outstanding principal** is the principal minus matched repayments, floored at zero, and is labelled an estimate: interest is not modelled.
- **Demo.** Import `data/samples/loan-repayments.csv` (synthetic repayment notifications in the dataset's email-export format) to see schedule rows turn paid and partial, the outstanding estimate drop, and previously missed alerts auto-resolve.

## Other features

- **Register sorting and grouping**: besides the sortable column headers, a Sort by control (newest, oldest, largest or smallest amount) and a Group by control (company, bank account, day, credit or debit, category, counterparty) that renders a heading per group with its count and inflow and outflow subtotals, all kept in the URL so a view can be shared.
- **Transaction categorisation** by business activity from the narration (sales receipts, export proceeds, supplier payments, logistics, fuel and energy, bank fees, rent and utilities, services, inventory, loan repayments), shown in the register, filterable, and in the CSV export.
- **Counterparty analysis** page: totals in and out, share of outflows, companies involved, last seen; links to the register.
- **Cash flow forecast** on each company: the trailing-average daily net projected 14 days with a one-standard-deviation band and the projected floor-breach date. Labelled as a projection.
- **Notifications**: in-app for alerts raised, imports completed and reports ready (bell and Notifications page); email for high-severity alerts through Resend when `RESEND_API_KEY` and `ALERT_EMAIL_FROM` are set.
- **Officer tooling**: invite users (temporary password shown once), create and edit companies and their rule settings, add bank accounts, filter and search the audit log.
- **Scheduled re-evaluation**: the Worker has a cron trigger (02:00 UTC nightly, `wrangler.jsonc` → `triggers.crons`) whose handler in `worker.ts` calls `POST /api/jobs/risk-check` with the inbox secret. It re-runs every rule for every company, so calendar-driven conditions (a loan instalment crossing its grace period, a forecast floor breach) raise alerts without waiting for an import. Run it by hand with `curl -X POST <url>/api/jobs/risk-check -H "Authorization: Bearer $INBOX_WEBHOOK_SECRET"`. The trigger is registered on the live Worker (Workers Free allows five cron triggers per account). `.github/workflows/nightly-risk-check.yml` calls the same endpoint from GitHub Actions as a backup, so the job survives even if the Worker's trigger is ever removed (set `vars.APP_URL` and `secrets.INBOX_WEBHOOK_SECRET` on the repository).
- **Direct email delivery**: the same `worker.ts` exports an `email` handler for Cloudflare Email Routing. Add a domain to the Cloudflare account, create a routing rule that sends an address such as `alerts@yourdomain` to the `ark-sentinel` Worker, and every bank notification that lands there is imported immediately through the same idempotent pipeline (no polling, no third party). The live deployment has this wired: a bank notification sent to `alerts@pascalallyahmadu.name.ng` appears on the Imports page within seconds as its own run (verified 29 Dec 2026: one email, one transaction posted). The webhook below covers forwarders without a domain.
- **Automated inbox**: `POST /api/ingest/email` with `Authorization: Bearer INBOX_WEBHOOK_SECRET` accepts a raw email, an mbox batch or `{ fileName, content }`, and runs the same idempotent import as an upload. `INBOX_ALLOWED_SENDERS` (comma-separated domains) restricts both the webhook and the routed address to known bank senders; it is left unset on the demo deployment so a reviewer can send a test notification from any mailbox. Works with Cloudflare Email Routing, a mail rule through Zapier or Make, or a scheduled IMAP poller; the dataset’s `.example` domains cannot be used live.
- **Exports**: transactions CSV (current filters) and a portfolio summary CSV (per-company positions, flows, alerts).

## Security and access control

- Email + password sign-in; PBKDF2-SHA256 hashes; random bearer tokens with only their SHA-256 stored; HttpOnly, SameSite cookies.
- Login throttling: five failed attempts for an email within 15 minutes lock that email for 15 minutes (stored in `login_attempts`, so it holds across Worker isolates); the lock message says when to retry, and a successful login clears the counter. Unknown emails are counted the same way, so the response does not reveal whether an account exists.
- The proxy performs an optimistic cookie check; every page re-verifies the session against the database next to its data.
- Visibility is decided in one place in the application layer: officers and managers see all companies, a company user sees only its own. Out-of-scope reads land on a neutral 404.
- Only masked account suffixes are stored. Secrets live in Cloudflare bindings and environment variables; nothing secret is prefixed `NEXT_PUBLIC_`.
- Imports, threshold changes, alert state changes and observations are written to an audit log.

## Running locally

```bash
npm install
npm run db:reset        # applies migrations to the local D1 and seeds the registry + demo users
npm run dev             # http://localhost:3000
```

Optional configuration lives in `.dev.vars` (copy `.dev.vars.example`): `ANTHROPIC_API_KEY` and `AI_MODEL` for the AI layer, `INBOX_WEBHOOK_SECRET` for the automated inbox, `RESEND_API_KEY` and `ALERT_EMAIL_FROM` for email alerts. In production set each with `npx wrangler secret put <NAME>`.

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` (needs the dev server and a reset database).

## Deploying to Cloudflare

```bash
npx wrangler d1 create ark-sentinel-db      # paste the id into wrangler.jsonc
npm run db:migrate:remote
npm run db:seed:remote
npm run deploy
```

## Scope decisions

Things left out on purpose, so the core stays explainable:

- **Posted transactions are immutable.** Corrections go through re-import or the set-aside flow, never an edit screen, so the audit trail stays complete.
- **Statements never post.** Reconciliation reports differences; the email notifications remain the single source of truth for the ledger.
- **Loans track instalments, not interest.** Outstanding principal is an estimate; amortisation and fees are out of scope for repayment monitoring.
- **Statistical rules, not a learned model.** Two companies and ten days of data cannot train one, and a z-score against the company's own history can be explained to a credit committee.
- **No MFA or password reset.** Throttled sign-in and server-side sessions are in; the demo logins must stay frictionless for reviewers.
- **Naira only, as integer kobo.** The dataset is single-currency and integer money removes rounding bugs.
- **AI notes on demand, flagged when stale.** Not regenerated after every import, for cost control and a human-triggered audit trail. Company users read the officer's notes rather than generating their own.
- **In-memory aggregation and synchronous imports.** Right for hundreds of rows; the production section names what changes at thousands.

## Development hours

Actual time spent: **[fill in before submitting]** hours, across design, implementation, testing and deployment.

## Known limitations

- AI narratives depend on a configured model; without one the rule-based fallback is used and labelled. Model answers are guarded, not guaranteed: the human-review flag exists for a reason.
- The forecast is a trailing-average projection, not a model of receivables or commitments.
- An import is not one database transaction: the Store port has no batch primitive on D1, so a crash mid-import leaves a run marked failed with the records posted so far; re-uploading continues safely because posted references are skipped.
- Reads use simple equality queries and in-memory aggregation, which is fine for thousands of transactions but would need dedicated SQL aggregates and pagination at the database for very large portfolios.
- Dates assume West Africa Time, as the dataset states.
- Transaction identity is bank + account suffix + bank reference, and that rule is strict by design: a later notification reusing a posted reference with different figures is set aside as a duplicate ("different details, review both") and never replaces the original. If a bank corrects a transaction under the same reference, the officer dismisses the copy and, when the correction is real, imports or posts it under a distinct reference; there is no in-place edit or void of a posted row (see Scope decisions).
- The same rule means a bank that genuinely reuses references for different transactions would need the identity extended (for example with the value date). The supplied banks do not.
- The dataset's `.example` bank domains cannot send live mail; the live inbox address receives notifications from any real sender and recognises the bank from the body.

## Production considerations

- Move imports to a queue or Workflow so large mailboxes run in the background with progress, and batch writes.
- Add SQL-level aggregates and indexes for the register and dashboards as volume grows; D1 read replicas for the read-heavy portals.
- Role management UI, MFA, IP-level rate limiting on login and the import endpoints (the per-email lock is in place), and a WAF rule set.
- Encrypt stored email bodies at rest beyond D1's defaults if they are ever more than synthetic.
- Observability: structured logs are emitted for failures; add tracing and alerting on failed imports and balance mismatches.

## Assumptions

- The registry (companies, accounts, opening balances, thresholds) is a configured input, never inferred.
- A debit equal to the threshold does not fire the large-transfer rule; strictly greater does.
- A low-liquidity alert is raised per episode, not per transaction below the floor.
- A resend or forward of a known reference is the same transaction; if its details differ, it is still not posted and the report says so.
- Quarantined records are read-only; a parser fix followed by a re-import is the correction path.
