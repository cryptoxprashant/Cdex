# Payment review hardening — staging source only

## Candidate and dependency

Separate draft `fix/payment-review-hardening`, based exactly on PR46 commit `31fd3f06e9b04f876fc3e03962d1a90fee9d7b75`. That commit already contains PR45 `82160ab163e97928b10ae44c7de6929eafa44444`. This change does not include or update PR42, PR43, PR44 or the approved-layout integration branch/PR47. It is not a deployment candidate for an unrelated staging ancestry without a new compatibility review.

This document supersedes PR46's description of unverified community hash reservations and HTTP fixture availability. No Render rollout, merge, real database connection/write, migration, transfer, customer activation or payment/environment/hosting configuration change has occurred.

## 1. Pending submissions versus verified ownership

Previously a community submission persisted `payment_invoices.tx_hash` before chain verification, and every such hint blocked other invoices. The fix does not add a provisional table or modify schema:

- A pending unverified submission exists only in the current request. The authenticated invoice is locked/reloaded on one checked-out PostgreSQL client, checked for pending/unexpired status, then verified through the existing `verifyChainPayment` implementation and unchanged `paymentToleranceAtomic`.
- Verification checks sender, receiver, token, chain, invoice time window, amount/tolerance and confirmations using the existing verifiers. Invalid or unavailable-provider responses never persist a transaction hint or ledger event.
- Only after successful verification does the submission acquire PR46's whole-chain/hash transaction-scoped advisory lock, check ownership, record the verified transfer in `payment_events`, and update its invoice hash in the same transaction. The invoice remains pending. Submission never creates/extends membership, marks paid or grants room access.
- `payment_events` is the verified transaction ownership ledger even while an invoice awaits admin review. Admin/monitor settlement reuse the matching event without creating another credit. Existing private token-room membership authorization still requires paid, approved and unexpired status.
- Legacy non-paid community `tx_hash` values without ledger evidence are hints, not ownership. Ownership lookup no longer lets those hints (pending/failed/expired) deny another verified invoice. Hints are not deleted or backfilled. A same-invoice corrected hash may replace its old unverified hint only in a successful newly verified operation.
- All paid invoices (including paid legacy community records without events), commerce-invoice hash history, and all ledger assignments remain authoritative. A community hint with a verified event cannot be changed to a different payment. Historical contradictions involving authoritative owners still fail closed; there is no automatic reassignment or customer-record reconciliation.
- The automatic monitor no longer skips a community candidate solely because of a legacy hint. It still verifies first and then uses PR46's locked fresh-row and ledger checks; verified/paid ownership remains protected. Other-purpose candidate filtering is unchanged.

No global transaction lock is held during unverified community RPC, so a malicious slow/incorrect claim cannot block another invoice's transaction lock. An RPC may hold its own invoice row/connection; deployed timeout/load behavior remains a separate validation gate.

## 2. Synthetic fixture routes removed, independent of environment flags

Removed all four old HTTP test-helper/generator handlers from the commerce router, rather than relying on NODE_ENV or a flag to isolate paid fixtures:

- POST /api/admin/commerce/authorization-paid-test-fixture
- POST /api/admin/commerce/activation-test-fixture
- POST /api/admin/commerce/authorization-test-fixture
- POST /api/admin/commerce/community-access-test

No deployment/environment combination can re-enable those handlers because they are not registered. Disposable router tests run with NODE_ENV=production, valid admin credentials, both fixture flags true and checkout false; removed endpoints return 404 with and without admin credentials, and create no records.

Historical synthetic records are preserved, not deleted. Both the normal order-approval guard and the placement helper independently reject the known synthetic fixture flags (boolean true/string "true") and fixture wallet sentinels. This prevents an old paid banner fixture from creating placements/entitlements even with valid admin credentials and explicit authorization_verified. Already existing synthetic placements are NOT removed by this patch; their presence requires a separately authorized read-only inventory and explicit remediation approval if any are found. Actual paid 10-USDT test purchases remain distinct: their original test-product placement suppression is unchanged and their evidence is not deleted.

Authentication and admin approval requirements are not weakened. Existing frontend controls referencing removed test routes will now get 404; tests must generate fixtures directly in disposable databases, not through customer-serving endpoints.

## 3. Membership approval idempotency

The existing admin commerce review route checks out one client, begins a transaction and locks the membership row FOR UPDATE. It retains the paid-state guard and existing admin authentication. If an approval finds the row already approved, it commits a no-op result with `already_reviewed: true`, without changing expiry, starts_at, note, reviewed_at/by or moderation history. Competing approval requests serialize on that row; only the first transitions pending to approved and writes an audit event.

First approval still uses the existing NOW()+30 days rule; replay does not renew even an already-approved expired membership. Payment renewal behavior and token scope are unchanged. Rejected/pending review operations retain their existing behavior; a deliberate different admin decision followed by reapproval is not being redefined as the same retry. The patch adds no approval-version/idempotency-key table.

## Validation actually run

- **46/46 focused PostgreSQL/mock-provider tests PASS**, including all original 30 PR46 cases plus 16 new regressions. Final 46-test suite repeated three times: all PASS, no cancellations/skips.
- Original community race assertions remain intact; its input now injects a successfully verifying mocked provider because unverified ownership is intentionally prohibited. Added independent adverse-provider and actual EVM transfer-matcher tests verify that a wrong wallet cannot submit a legitimate customer's transaction, while the rightful community invoice subsequently verifies and settles exactly once with access still pending approval.
- New regressions: malicious/slow pending submissions; preserved legacy pending/failed/expired hints; corrected-hint monitor processing; verified pending ledger owner/retry; paid legacy owner; provider and SQL failure rollback; expired submission before RPC; production-like 404 with flags/admin enabled; historical synthetic flags/sentinels and direct placement guard; repeated and database-lock-witnessed concurrent approval; approved-expired/unpaid checks; audit failure rollback/retry.
- Existing manual/manual, manual/monitor, admin/monitor, different invoice/event-index, lost-commit-response, rollback, native signature identity, tolerance and historical Polygon manual-verifier tests remain passing. No payment-rule/catalogue assertion was weakened, deleted or skipped.
- **Full branch suite: 75 total, 72 PASS / 3 FAIL.** These are the same failures independently reproduced on unchanged PR46 (59 total,56 PASS/3 FAIL): catalogue exact-set fixture missing newer products; test expecting unconfigured Tron; banner exact-payload fixture missing added social fields. No new suite failure. Those unresolved acceptance failures are not hidden by the focused pass.
- PostgreSQL runs only on generated loopback disposable clusters. Test bootstrap refuses an existing DATABASE_URL. Providers are mocked; application startup/schema initializer never runs against a real database. Tests create/drop only disposable fixture schema/records. Production-like means router/environment simulation, NOT a live production test.
- No frontend changes; existing visual tests/build claims are not extended to this backend patch. No actual Render runtime, pooled deployment, live RPC transaction or private community end-to-end acceptance is claimed.

## Schema, preservation and rollback

No new table, column, index, constraint, DDL or dependency. Existing invoice/events/member/order tables and PR46 locks are reused. No migration is required or executed. No existing customer or live-test record is read, written, reset or removed by this work. In-memory request data is not a permanent reservation mechanism.

The owner's prior Ethereum 99 USDT and Solana 10 USDT completed live tests remain acknowledged as owner-confirmed historical payment-detection evidence. They are separate from these mocked-provider concurrency/security tests and need no new transfer. Their exact live ledger contents remain unavailable to this session and are not independently re-certified.

Before any future deployment: confirm actual Render service/running ancestry, Neon staging/production isolation, intended schema/constraints/search_path, all workers and backup references through approved read-only access. Actual disabled flags remain unverified; do not enable checkout, fixture tools, monitor-based customer activation or admin activation traffic during validation.

Drain ALL old manual/community/admin/monitor writers and in-flight operations before patched code can accept claims. Mixed old/new workers are not safe: old code may still treat unverified hints as ownership or expose removed routes. Any hosting/flag change or deployment needs separate approval. Validate only with expressly approved disposable staging data/providers, not customer records. Verify live pooling/restart/timeout behavior before release.

Rollback: block/drain claims and customer activation first. Keep all verified events and invoice records. Do not delete events, reset paid state, replay membership extensions or re-enable old fixture/claim routes. Restoring old code requires a separate approval and must leave payment writers disabled; the old code reintroduces the reviewed risks. No schema rollback exists or is needed.

**Decision: isolated source regressions PASS; actual staging rollout and database/worker identity verification BLOCKED. Full suite still FAIL. Public launch remains NO-GO.**
