# THE CDEX launch execution gate

This is an execution record, not a launch certification. No production merge/deployment, migration, real payment, database mutation, provider purchase or credential export has been performed. Separate frontend/chart work must not be folded into this backend patch.

## Market reliability patch

Implemented and locally tested:
- Complete, bounded network-list pagination, duplicate-page detection and last-known-good fallback.
- One CoinGecko market-only request admission/coalescing layer (60 attempts/minute, 250/day, 7,500/month per process), bounded transport/5xx retry, shared 429 Retry-After cooldown, timeout and sanitized errors. Failed attempts conservatively consume local allowance. Payment/security/RPC transports are excluded.
- Omitted/empty/invalid pool responses do not advance pool check timestamps or overwrite values. Valid zero reserves/turnover are retained. Partial SQL failures preserve already committed success in runtime counters.
- Discovery resources are validated and deduplicated, then upserted in one bounded SQL statement rather than one statement per resource. Market refresh's redundant blanket timestamp UPDATE is removed. `last_updated` changes only if the tracked numeric market values changed; it is not a timestamp for every metadata attribute.
- Read responses add explicit `market_freshness` with process-observed attempted/successful/data-changed timestamps and an unknown/stale state for legacy rows. New read-only `/api/market/status` exposes counters/profile/eligibility but no secrets, URLs containing keys, wallet identifiers or payment data.
- Per-network operation backoff/rotation; default discovery 6h and market passes 4h to reduce nominal background demand to about 200 requests/day plus network enumeration. Exact `standard` profile retains its explicit 15m/1h targets and may exhaust local allowance. Scheduling is budget-limited, not an all-pool live SLA. Up to120 candidate rows are read to prioritize up to30 due pools using pure new/active/low/inactive delay logic; old candidates outside that bounded window may be deferred.
- Canonical upstream trade cache across local limits50/100; local responses slice to requested size. Preserve case-sensitive native addresses; retain legitimate zero aggregate metrics in token-price responses.

### Important limitations — NOT complete requirements

- Counters, attempt/success metadata, adaptive due times and worker ownership are **process-local**. Restarts/replicas reset them. They are NOT configured-account consumption, persisted audit history or a restart-safe monthly limit.
- Legacy timestamp ambiguity cannot be reconstructed. Rows without current-process successful observations remain unknown; optional null attributes can still retain older values through existing COALESCE. Per-field durable observation metadata is not implemented.
- Discovery is a quota-limited REST sample, not event-driven20-network factory/program coverage. No RPC listeners, subscription purchases or Alchemy duplicate listeners were introduced.
- No deployment may overwrite chart backend diagnostics: this branch is based on normal staging `e1131f06ba7b2ea9a2d9981e126d1e1fa14f435b`, while PR42 includes separate OHLCV helper/diagnostics changes. Integrate both reviewed changes in staging with explicit conflict review; do not deploy this normal-staging ancestry as a replacement for the chart commit.
- SQL integration tests use disposable in-memory PostgreSQL/PGlite, not Neon; live schema compatibility and performance remain unverified. No actual scanner loop was started in the audit environment.

## Test evidence

- New market tests:18 passed (17 pure/transport tests plus real PostgreSQL-compatible upsert/batch fixture).
- Full normal-staging suite:38 total,35 passed,3 failed. The same three failures were reproduced on unchanged base before modifications: catalogue expected set omits existing Featured products, payment-rail assertion expects Tron but current configuration has four rails, and banner metadata assertion omits existing profile fields. No assertions removed, skipped or relaxed.
- Separate PR42 unchanged:56 unit/regression tests passed;17 local desktop/mobile browser scenarios passed and1 intentional desktop-wheel scenario skipped on mobile. These use intercepted fixture API data and are not fresh live-provider acceptance.
- Independent frontend freshness patch:5 pure label tests passed; frontend production build passed. Its live preview result is tracked separately.
- Dependency audit: initial audit required a lockfile. Recovered by generating a disposable lockfile outside all repository worktrees, without changing project runtime versions. `npm audit --omit=dev` reports4 moderate,0 high,0 critical findings in the Solana dependency tree (`@solana/web3.js`, `jayson`, `stream-json`, `uuid`); suggested fix includes a major SDK upgrade. No force-upgrade, exploit attempt or clean-security claim. Reproducible lockfile and SDK compatibility remediation remain launch gates.

## Durable-state migration proposal — WAIT FOR APPROVAL

No DDL is included or run in this patch. To satisfy persistence/global budgets safely, propose two additive market-only tables:
1. `market_provider_budget`: provider/account-scope + UTC period keys, atomic reserved-attempt/success counters, reset boundaries, remaining-credit baseline, and worker-lease ownership/expiry. No API keys or wallet/payment data stored.
2. `market_pool_refresh_state`: exact network/native pool identity, last_attempted_at, last_successful_at, last_data_update_at, next_due_at, failure/omission counters and per-field unknown/stale provenance.

Affected existing tables: **none altered or backfilled** initially; existing `pairs` values are not rewritten. Seed observation state as unknown, not inferred from legacy check timestamps. Admission reservations and leases require transactions/unique constraints; usage before enabling the ledger must be reconciled with actual account telemetry, not reset to an assumed full quota.

Rollout: verify isolated staging DB first; inspect bounded plans/storage estimate; take approved backup; create additive tables only after approval; run mocked transaction/concurrency tests; enable a single staging worker with low quotas; verify success/omission/restart behavior. No production migration is approved.

Rollback: revert application code to exact previous staging SHA, disable the new worker feature, leave new tables intact and unused for audit/data preservation. Do not drop tables or alter invoices/memberships. Dropping the additive tables later requires separate approval. An actual backup restore/recovery drill needs connected Neon access and a disposable branch; none was executed.

## Launch acceptance registry

PASS here means the named check actually ran, not a whole feature certification. FAIL means a test failed. BLOCKED means access/approval is needed. NOT TESTED means no live evidence.

| Item | Status | Evidence / remaining gate |
| --- | --- | --- |
| New backend market regression fixtures | PASS |18 local tests including disposable SQL |
| Full normal-staging test suite | FAIL |3 pre-existing failures retained; no false green claim |
| Durable budget, timestamps and restart recovery | BLOCKED |Additive migration approval + verified staging DB access required |
| Provider consumption / $68 total spend | BLOCKED |CoinGecko/Render/Neon read-only account telemetry unavailable |
| Render exact configuration/profile/logs/restarts | BLOCKED |No connected Render runtime/control-plane read capability |
| Database staging/production isolation | BLOCKED |No connected Neon project/branch identity evidence |
| Database backup restore | BLOCKED |Disposable recovery environment/access required |
| Live backend rollout/critical endpoint verification | BLOCKED |Cannot operate Render; do not replace chart backend ancestry |
| Chart deterministic unit calculations | PASS |56 existing PR42 regressions rerun |
| Chart local desktop/mobile fixture interactions | PASS |17 passed,1 specifically skipped; no physical-device claim |
| Chart live canvas gestures/Safari/physical touch | BLOCKED |Preview tool cannot reliably perform required gestures; earlier live acceptance incomplete |
| Freshness frontend build/label tests | PASS |5 tests and production build; live preview tracked separately |
| Agreed pricing/purpose fields inspected | NOT TESTED |Source matches listed main products; source inspection is not live activation proof |
| Tron intended payment flow | FAIL |Configured rail missing; existing contract test fails; not activated speculatively |
| EVM/Solana matcher ±0.05 boundary fixture tests | PASS |Existing matcher tests pass locally; not real chain transfers |
| Invoice duplicate/expiry/admin activation concurrency end-to-end | BLOCKED |No isolated staging DB/wallet fixtures; no money moved or services activated |
| Community paid+approved+unexpired predicate fixture | PASS |Existing unit check passes; two-browser authorization not covered |
| Community two-wallet/private-room/browser expiry | BLOCKED |No authenticated staging identities and isolated data |
| Advertising capacity/waitlist/admin expiry end-to-end | BLOCKED |No admin test credentials/isolated DB; no bypass or manual crediting |
| Shield20-network security correctness | NOT TESTED |Unsupported checks must remain explicit; source presence isn't coverage |
| Public navigation/mobile/full site | NOT TESTED |Freshness preview checks separately; no whole-site certification |
| Production environment secrets/domain/HTTPS | BLOCKED |Explicit production-change approval withheld; safe reads only if scoped access becomes available; don't export values |
| Production deployment/merge | BLOCKED |Explicit user approval required after remaining gates pass |

## Twenty-network operational table

All names/mappings exist, but operational status requires actual subscriptions/program coverage, provider replies, pair enrichment, duplicate/reconnect tests and event-to-display timing. None can be inferred from configuration. No network is certified operational in this run. A local duplicate/validation fixture is not a live network result.

| Network | Live discovery/enrichment | DEX event/reconnect/latency |
| --- | --- | --- |
| Ethereum | BLOCKED |NOT TESTED |
| BNB Chain | BLOCKED |NOT TESTED |
| Solana | BLOCKED |NOT TESTED |
| Base | BLOCKED |NOT TESTED |
| Polygon | BLOCKED |NOT TESTED |
| Arbitrum | BLOCKED |NOT TESTED |
| Avalanche | BLOCKED |NOT TESTED |
| Optimism | BLOCKED |NOT TESTED |
| Sonic | BLOCKED |NOT TESTED |
| Tron | BLOCKED |NOT TESTED |
| Robinhood Chain | BLOCKED |NOT TESTED |
| Sui | BLOCKED |NOT TESTED |
| TON | BLOCKED |NOT TESTED |
| Aptos | BLOCKED |NOT TESTED |
| Sei | BLOCKED |NOT TESTED |
| zkSync Era | BLOCKED |NOT TESTED |
| Linea | BLOCKED |NOT TESTED |
| Scroll | BLOCKED |NOT TESTED |
| Mantle | BLOCKED |NOT TESTED |
| Berachain | BLOCKED |NOT TESTED |

Common blockers: no connected external provider/RPC request runner or Render execution; existing preview only exposes fixed existing routes; provider credentials stay in Render. No new credential/subscription should be required merely for public keyless probes, but the execution capability is absent. Birdeye/DexScreener not integrated. Alchemy ownership/event listener status remains unverified without runtime/config access.

## Budget and rollback checklist

Budget target remains approximately$68/month. No new paid subscription activated. CoinGecko's currently retrieved Demo guidance is10,000 credits/month and100 RPM; local guard defaults intentionally lower, but resets on process restart and cannot enforce a shared account budget. Default planned scanner200 calls/day plus paginated network maintenance leaves limited viewer quota; a constantly open live chart can consume thousands of additional calls. Budget exhaustion must degrade honestly, never trigger an automatic upgrade. Neon/Render actual bills and existing Vercel/other commitments cannot be invented; total operating cost remains BLOCKED pending telemetry.

Before production:
- [ ] Approve/review each separate PR; resolve shared staging integration, then run all suites without failures.
- [ ] Verify exact staging backend/frontend SHAs and database isolation; validate no secret appears in frontend artifacts or logs.
- [ ] Approve and test any additive persistence migration separately; verify backup/restore and single-worker recovery.
- [ ] Measure provider/account usage and set a global budget with headroom, shared by every market caller.
- [ ] Complete all20 operational records or explicitly change launch scope with user approval; no false UI coverage.
- [ ] Complete isolated checkout tests on each enabled rail, automatic detection and duplicate/expiry/under/overpayment checks; retain admin approval and agreed prices.
- [ ] Complete authenticated membership/private-room and advertising capacity/expiry tests; no unauthorized activations.
- [ ] Complete chart live desktop/mobile/touch and all requested timeframes; preserve genuine history/base-token semantics.
- [ ] Verify Shield unsupported states and private admin authentication; hiding admin links never replaces authentication.
- [ ] Check production env variable NAMES/targets without exporting secrets; verify domain/DNS/HTTPS through supported reads.
- [ ] Record previous production frontend/backend SHAs, domain routing and database snapshot/restore point; obtain explicit production approval.
- [ ] Staged production rollout with error/latency/quota monitoring and abort thresholds; do not run now.
- [ ] Roll back frontend/backend to recorded prior releases without undoing payment verification or deleting data; additive database tables remain until separate reviewed cleanup.


## Published execution updates

- Backend draft PR43: https://github.com/cryptoxprashant/Cdex/pull/43 . First published implementation SHA `c0106016893bd558ce2936703f2da999092c04fd`; later documentation-only commit recorded by GitHub PR head. No Render deployment occurred.
- Independent frontend PR44: https://github.com/cryptoxprashant/Cdex/pull/44 . Published SHA `87654d9557c8acde94d38501a0cec0be5461ac95`; exact READY staging preview https://cdex-staging-g8d5rccig-cryptoxprashant-8907.vercel.app . Verified deployment Git SHA and branch. Desktop1280x800 loaded500 capped Solana stored rows with unverified labels, switched network and filtered to an empty state. Mobile390x844 rendered real stored rows and unverified labels; vertical scroll worked, right-side columns clipped and horizontal access remained unverified. Liquidity route also loaded stored rows and labels. Mobile acceptance remains FAIL/incomplete, not a full pass. Initial browser wait timeout recovered with a fresh session.
- Detected branch-isolation risk: existing Vercel API-base variables were scoped only to older branches. Under an approved Vercel plan, added the public staging API URL ONLY to Preview branch `launch/market-freshness-labels`, then rebuilt that exact SHA. No production env value or other branch variable changed. Other newly created backend-only PR previews have NOT been browsed or certified; their default frontend fallback is not an isolated backend validation.
- Independent payment PR45: https://github.com/cryptoxprashant/Cdex/pull/45 . Published SHA `82160ab163e97928b10ae44c7de6929eafa44444`. New Polygon configured-rail fixture failed with ethers bad-address-checksum. Corrected checksum casing only, same20-byte token address and receiver; shape-validated EVM invoice identity comparison preserves historical casing while keeping Solana exact/case-sensitive. Nine new offline tests now pass; full branch suite29 total,26 passed, same3 baseline failures remain. No real invoice, transfer, database write, customer activation, production setting or enabled-rail change.
- PR42 was not edited. Its56 unit tests and17 local fixture browser scenarios passed again, with1 explicit mobile skip. Live chart gesture acceptance remains incomplete.

### Remaining decisions/access that cannot be replaced by more source inspection

1. Approve/reject the additive market-only storage proposal above for durable quotas/observation timestamps and worker leases. No SQL or schema migration has run; this approval is not implied by general staging implementation authorization.
2. Connected read-only Render service configuration/logs/runtime, CoinGecko usage and Neon project/branch identity/metrics are unavailable. A runtime or authorized staging deployment path must exist before backend/live-network certification. Database isolation must be established before any live data-writing checkout/community/advertising tests.
3. Live payment/wallet/admin test identities are unavailable. No request for private keys, admin token values or user-run scripts is made. Tron remains unconfigured rather than silently enabled with guessed credentials/receiver.
4. Final production rollout, migrations, paid upgrades or actual transfers remain unapproved. No resource spend beyond authorized existing staging preview builds was activated. Exact total monthly cost is not measurable with current telemetry access; no promise of all20 live networks within$68 has been made.
