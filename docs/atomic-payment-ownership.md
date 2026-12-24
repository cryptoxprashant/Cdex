# Atomic payment transaction ownership — draft security fix

## Status / scope

Staging-source implementation and isolated database tests only. No backend deployment, merge, migration, application startup, real transfer, customer activation, real database write, secret/configuration change or paid subscription activation performed.

Branch `fix/atomic-payment-ownership` is based on reviewed PR45 commit `82160ab163e97928b10ae44c7de6929eafa44444`; its draft PR targets `launch/payment-access-regressions`. This is a dependent PR, not a merge or combination with PR43/44/42. The patch does not alter PR45's checksum/configuration files, catalogue, receiver addresses, token contracts, invoice amounts, +/-0.05 tolerance, admin credential middleware, existing enable flags or transaction-validity windows. Tron remains unconfigured. PR43/44 and chart work are untouched.

## Root cause

Manual commerce verification checked other invoice hashes, locked only its chosen invoice, and updated paid state without inserting the payment event. The automatic monitor and admin review instead used the existing `(chain, tx_hash, event_index)` event constraint. Those mechanisms were not a shared whole-transaction reservation: simultaneous claims for different invoices could both miss each other, and distinct transfer events in the same transaction could be assigned to separate invoices. Native Solana identifiers were also lowercased during duplicate lookups. A monitor used an invoice snapshot fetched before RPC verification and did not recheck a newly submitted transaction under the row lock.

## Protocol and lock ordering

All four application write paths now participate:

1. Manual commerce verification (`verifyCommerceInvoice`, called from existing authenticated/flag-gated route).
2. Automatic monitor settlement (`processInvoice`, still called only by the existing enabled/automatic monitor).
3. Admin verified-payment review (existing admin middleware and explicit approval remain mandatory).
4. Authenticated community transaction submission (reservation only; never chain verification or access activation).

Every path uses one checked-out PostgreSQL client from BEGIN through COMMIT/ROLLBACK with **READ COMMITTED** isolation:

- Lock and reload the chosen invoice `FOR UPDATE`.
- Reject replacing its existing submitted or recorded payment with a different transaction.
- Acquire `pg_advisory_xact_lock(hashtext('CDEX:PAYMENT:TRANSACTION:' || chain), hashtext(canonical_tx_hash))` on that same client. There is no event index in this lock key. This is a PostgreSQL transaction lock, not an in-memory lock; it works across workers/processes connected to the same database and releases on commit, rollback or session loss.
- While holding it, query BOTH `payment_invoices` and `payment_events` for another invoice's ownership of the entire chain/transaction. A statement executed after waiting at READ COMMITTED sees the winning transaction's commit.
- Hex identifiers canonicalize casing; native Solana signatures remain exact. Hash collisions in advisory-lock keys only serialize unrelated transactions; full chain/hash equality is still checked by SQL and never inferred from the lock's hash value.
- Validate through the existing chain verifier before recording credit. Manual path reuses the same verifier; monitor rejects payment-critical invoice changes since its RPC snapshot. Existing confirmation, token, receiver, amount, transaction timestamp and invoice-window rules remain in those verifiers.
- Record/validate `payment_events` for the chosen invoice, wallet, event and amount. Manual commerce now writes the same ledger as admin/monitor. Do not silently `ON CONFLICT DO NOTHING` and then assume ownership.
- Update invoice and order/membership state in the **same transaction** as the ledger. Check that a commerce order is still unpaid when changed; if it is cancelled/refunded/already paid through another invoice, roll back. Order row locking happens after the common transaction-ownership lock, not before it.
- COMMIT once. Identical retries do not extend membership or add events/payments. A conflicting replay fails closed. Paid retries with a different hash fail. An admin repeat returns its existing409 pending-only rejection and makes no additional change.

The policy is **one transaction per invoice**, scoped by network. Two transfers/events from one blockchain transaction cannot fund two different invoices even if both would independently match the amount. The same hash string on two different networks is a different transaction identity.

Community submission remains unverified reservation, not proof of payment: it records only the hash on a pending invoice. It does not write `payment_events`, paid status, membership or ad activation. Existing reservations, including failed/expired invoices, are not silently reassigned. This conservative behavior can require separate authorized reconciliation; the patch creates no manual-crediting or reassignment mechanism.

## Idempotency and historical data

- Pending verified settlement inserts one event and credits once. Subsequent monitor retries reload the paid row and do nothing. Manual same-invoice/same-hash paid retries return an idempotent paid-pending-review result without recrediting; this also handles a response lost after a successful commit.
- Historical manual paid invoice with no event row still owns its transaction, through the invoice lookup. No ledger backfill is performed.
- Historical event row with a missing invoice hash still owns its transaction, through the ledger lookup.
- Historical mixed-case hex hashes remain stored as-is. Queries compare canonical identity; no mass normalization/update runs.
- If historical invoices/events contradict each other or multiple invoices already claim the same hash, new claims fail closed. No record is deleted, reparented or automatically repaired.
- Existing same-invoice event can be reused only if transaction, event index, wallet and amount agree exactly. Existing differing-event or differing-amount records require reconciliation, not another credit.
- Failed RPC verification does not commit ownership/event/paid status. Any later SQL/member/update failure rolls the entire new settlement back. Previously committed data is never undone by a later retry failure.

Membership access remains controlled by the original paid+admin-approved+unexpired logic. Automatic verification creates/updates pending-review membership as before; it does not approve access. Admin review's explicitly authorized membership-approval behavior is preserved. Commerce payment only marks paid and still requires separate service/order approval. No code is added to activate banners or bypass admin approval.

## Schema/index/migration assessment

**No additive migration is required by this draft. No SQL migration file, initialization DDL, trigger, table or index is added or executed on staging/production.**

Existing prerequisites, inspected in repository schema declarations (not verified against live database):

| Object | Existing purpose |
| --- | --- |
| `payment_invoices(id)` primary key | Stable locked invoice identity |
| `commerce_orders(id)` primary key | Single order row for atomic paid transition |
| `payment_events` foreign key `invoice_id -> payment_invoices(id)` | Ledger cannot point to a missing invoice |
| `payment_events UNIQUE(chain,tx_hash,event_index)` | Existing exact-event duplicate constraint retained |
| Existing invoice/order/membership columns | Unchanged; actual deployed compatibility remains unverified |

The existing event unique constraint is not misrepresented as a whole-transaction unique index. Whole-transaction serialization comes from the common PostgreSQL advisory transaction lock plus historical owner checks, used by every patched application writer. It protects these paths only when all participants use it. A direct SQL writer, old worker or future bypassing path can violate the protocol; no claim is made that an unprivileged raw SQL client is constrained by a new unique index.

A future unconditional unique transaction-ownership table/index could provide defense against nonparticipating writers. It is **not proposed for execution or included here**: real schema/DB isolation and historical duplicate audits would be necessary, existing multiple-event history could conflict, and the user requires separate approval before any migration. No historical cleanup is assumed. Canonical hash lookup indexes could improve performance at volume but are not necessary for this locking algorithm's correctness; assess bounded actual plans before proposing them. Existing checks may scan the relevant invoice/event table and require load testing.

## Isolated tests actually executed

The new dev dependency `embedded-postgres@17.12.0-beta.19` supplies a real PostgreSQL17 server. Test setup generates a password and unique temporary cluster directory, binds127.0.0.1, uses an OS-selected local port and non-root execution, and refuses an existing `DATABASE_URL`. It never imports/runs app startup or accepts an external database URI. It creates only a disposable fixture schema and uses multiple independent `pg` connections. Provider verification is mocked except where deterministic real transfer matchers are exercised; **these are not mainnet/staging/provider end-to-end passes**.

Tests use the existing invoice/event/membership table definitions plus the existing application columns required by the fixture. Fixture-only truncation, triggers and failures occur exclusively inside this disposable cluster. Cluster/password/logs are not committed; sockets are confirmed closed before stopping/removing the temporary server. No host database users are created. No OS/root privilege escalation.

**30 new tests PASS**, repeated as a full suite three times to exercise races. Tests explicitly wait until `pg_stat_activity` reports a second session waiting on a database lock, then release the winner:

- Same transaction twice, including hex casing variation; wrong replay after correct payment.
- Two concurrent requests to one invoice; two concurrent invoices with the same hash but different event indexes.
- Manual vs automatic on same and different invoices; automatic winner followed by manual retry.
- Membership retries after temporary verification failure, with a fresh worker connection pool; expiry does not extend again. This is fresh-connection evidence, not an actual Render process-restart test.
- Two membership invoices sharing a hash; same-order different-invoice payments.
- Historical invoice-only, ledger-only and contradictory ownership.
- Expired unsubmitted invoices rejected; existing submitted-commerce-hash expiry retry behavior preserved. The existing verifier still validates transaction mined timestamp against its invoice window and existing pre-invoice grace.
- Wrong wallet and disabled-checkout guard; invalid verification never marks paid.
- Mid-transaction order/member write failures roll back new ledger/status/member changes; valid retry succeeds.
- Simulated lost commit response: committed credit remains once and later retry is idempotent.
- Native case-sensitive identifiers stay distinct; network-scoped identical hashes stay distinct.
- Historical Polygon checksum literal is tested through the actual manual EVM verifier with a mocked RPC provider, not just the configuration matcher. After configuration identity matches, the transfer matcher uses the approved canonical configured token/receiver (same address bytes) rather than re-parsing the historical invalid mixed-case literal.
- Actual EVM and Solana transfer matchers reject under/overpayment outside0.05 before credit; tolerance endpoints remain inclusive. Existing configured-rail18-decimal tests are retained.
- Admin route is exercised over loopback with an ephemeral fixture admin token: missing auth401, explicit approval, repeat409, no automatic commerce activation. Admin vs monitor race credits/extends once.
- Community submissions race safely, reserve without granting access, and cannot overwrite a monitored payment.

**Full branch suite:59 total,56 PASS,3 FAIL.** Re-ran unchanged PR45 base:29 total,26 PASS, the identical3 FAIL. Existing failures are catalogue expected-set mismatch, five-rail assertion expecting unconfigured Tron, and banner profile-metadata fixture mismatch. No existing test assertions were edited, removed, weakened or skipped to obtain passing new tests.

Initial fixture setup failed due a nonenumerable generated-password field and omitted fixture membership columns; corrected test wiring to match existing schema. Later all assertions passed but server teardown raced closing pg sockets; confirmed the diagnostic, then waited for actual client-session closure before server stop. These were fixed, not suppressed with `process.exitCode=0` or swallowed exceptions. An attempted package version absent from the registry was replaced with the exact published beta version after registry inspection.

## Deployment / rollout requirements — NOT executed

1. Keep checkout, automatic payment processing and customer activation disabled/unapproved. This patch does not toggle any flags. Actual Render disabled state cannot be verified from this session; no statement that runtime flags were checked is made.
2. Verify exact isolated staging database identity, live existing constraints/columns, Render runtime and current credit paths through approved read-only access. Current session still lacks the necessary Render/network/Neon access; do not bypass it by running app initialization.
3. Review this dependent PR and PR45, and obtain explicit staging backend deployment approval. Do not deploy a normal-staging ancestry over chart changes or combine other branches without approval.
4. Stop/drain ALL old payment writers (manual verification/submission endpoints, automatic workers, admin payment approval), wait for in-flight payment transactions to finish, then switch all replicas to patched code. An advisory protocol cannot protect against an old worker that does not acquire the lock. No rolling mixed-version payment traffic is safe to certify.
5. Run isolated staging assertions with mocked transfers, check ledger/invoice ownership and logs, and confirm checkout/activation remain disabled. No actual customer payment tests are authorized.
6. Observe lock contention, timeout/retry and connection-pool behavior under the real staging topology (including transaction pooling). PostgreSQL locks must run on the same checked-out connection as invoice/ledger/status queries. Do not use statement pooling that changes sessions inside a transaction.
7. Only after these and the other launch gates pass request a separate decision on payment enablement/production. This PR is not that approval.

No new webhook endpoint is introduced. Any future webhook consumer must use the same ownership/credit protocol; current repeated monitor/admin/manual operations are tested, not a nonexistent webhook integration.

## Rollback / data preservation

No schema rollback is needed. Before deployment record the exact previous backend SHA/configuration and backup/restore point through authorized infrastructure access.

If rollback is required: **first keep/put payment writers and customer activation in the disabled/drained state**, then revert backend code as an approved operation. Never restore an old vulnerable worker while accepting payment claims. Preserve all new committed payment_events/invoice/order/membership records; do not delete event rows, reset paid status, change balances or rerun membership extensions. No ledger/data rollback or destructive cleanup is part of this fix. Unexpected historical ownership conflicts need a separate read-only audit and explicitly authorized reconciliation, not automatic reassignment.

## Remaining limits / release decision

- PASS:30 new real-database mocked-provider regressions and preserved matching/approval semantics.
- FAIL:3 pre-existing full-suite failures, unchanged.
- BLOCKED:live Render rollout/running commit, verified disabled settings, real schema/constraint compatibility, staging-vs-production isolation, transaction-pool/load and topology checks. This session has performed none of those operations.
- NOT TESTED:real transfers, live RPC providers, customer activation, webhook integration and actual Render restart. They are not prerequisites to claiming the isolated tests passed, but must not be described as live passes.

**No production/checkout GO decision.** The application-level whole-transaction invariant is enforced by database locks for every patched writer and demonstrated under real PostgreSQL concurrency; live deployment safety remains conditional on the prerequisites above.
