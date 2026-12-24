# Combined staging integration candidate — production NO-GO

## Source manifest

Approved visual reference: `d6631196e8b163c144f1ce807ba6e67e99548bdc` (`feat/chart-trade-markers`), identified from the owner-selected homepage and Avalanche Coin Details deployment. This candidate starts with PR47's recovered-layout integration `a2718fcff64ea83326bec6b961091e592d83e094` and adds payment/chart changes. All original PRs/branches remain open/unmodified; no merge to main, Render rollout or production deployment.

| Included work | Exact reviewed source |
| --- | --- |
| PR43 reliability | `1b434b59bafcfc922649920ef4b1532191fc50ed` |
| PR44 freshness/mobile tables | `936e2a8befbbc5128366c03f3a9c5d71a3d106c1` |
| PR45 Polygon identity compatibility | `82160ab163e97928b10ae44c7de6929eafa44444` |
| PR46 whole-transaction payment ownership | `31fd3f06e9b04f876fc3e03962d1a90fee9d7b75` |
| PR48 verified-only community claims, removed synthetic fixtures, approval idempotence | `eee62bfa4e79e0fd75a5f0582b9fc99fde8d775b` |
| PR42 chart head | `251b8d673307fe879e7a96650f358c426540a009` |
| PR42 earlier OHLCV helper/diagnostics | `2d6dde268bd8132261ccd3091b6f80f2bf2f4c4a` |

PR45 was already integrated in PR47. PR46 then PR48 are applied in dependency order. PR42's relevant chart/calculation/drawing/transaction/helper/test files are integrated selectively, not by copying its older global layout, payment configuration, community lineage or schema. This is combined source, not evidence that the Render backend runs it.

## Preservation and conflict decisions

- Recovered global stylesheet, navigation Shell, FeaturedTokensBar, PromotionBanner, GlobalCommunityDock, TokenCommunityChat, PremiumTokenProfile and both database initializer files remain byte-identical to d663119. Original commits/branches are not overwritten.
- Coin Details keeps the recovered markup/panels/featured/community composition, with pair-local remount/abort guards and an explicit aging freshness label. It does not restore the obsolete duplicate sample-Featured strip from PR42's older ancestry or mix token-wide volume into pair metrics.
- Chart engine remains Lightweight Charts. PR42's scoped chart workspace CSS and native time/price drawing primitives replace the broken chart internals; layout remains the recovered shell/right rail rather than reverting global CSS. Native panes, settings, zero-volume styling, truthful missing-volume/warm-up messages, local per-pair drawings and transaction marker synchronization are retained. Some scoped chart rules intentionally release old clipping/sticky-height constraints so controls can work; screenshots and interaction evidence are acceptance gates, not just byte comparisons.
- Backend OHLCV now uses PR42's real-data normalization, deduplication, weekly/monthly grouping and diagnostics through PR43's marketFetch transport. Removed silent base-to-quote/USD fallback: empty or unavailable base history stays empty/unavailable. The frontend rejects explicitly quote-side candle responses too, protecting against an older backend fallback during staggered source review. No inverse-price derivation, invented bars or fake volume.
- PR43's bounded retries/Retry-After, pagination/coalescing, native case-sensitive keys, incomplete-response handling, process-local quotas/observation timestamps remain. PR47's scanner adaptation uses this base's existing price_usd schema without adding token0/1 price columns or running a migration.
- Payment SQL lock protocol and fresh invoice row checks retained; verified community ledger claims are independent of paid/access approval. Legacy unverified community hints do not confer ownership, while verified events and paid invoice history remain authoritative. Synthetic HTTP creation helpers are absent and known historical synthetic orders cannot create new placements. Repeat membership approval under FOR UPDATE is a no-op. Original admin/wallet authorization retained.
- Root development dependencies are unioned: disposable PGlite tests plus embedded PostgreSQL; no runtime payment SDK upgrade. Chart dev tooling and exact engine version come from PR42.

## Existing suite failures investigated, not hidden

1. **Catalogue:** the old exact-object expectation omitted front/extended/lifetime Featured products added in existing source. The candidate keeps COMMERCE_PRODUCTS byte-identical to d663119 and expands the exact-value expected object to include every current product/price. Original price assertions remain; no price change, broad subset assertion or skip.
2. **Tron:** PR45/46/48's older ancestry lacks Tron and its stale five-rail assertion fails there. The selected d663119 layout ancestry ALREADY declares Tron and USDT labels for BNB/Polygon. The candidate does not add/enable Tron or change a receiver/symbol stanza: it retains that base's exact existing config and the strict five-entry source snapshot test passes. This is **not live Tron availability**; no Render config, flag or service is modified. If release policy intends Tron absent even in source, that requires a separate explicit configuration decision, not a change to get tests green.
3. **Banner:** existing payload includes token symbol and extra social/profile fields absent from the old expected object. Exact expected payload expanded to assert all those fields while keeping type, amount and campaign-duration checks intact. No application payload or duration changed.
4. **Integration-specific OHLCV harness:** PR42's standalone endpoint harness mocked fetch, whereas #43 uses marketFetch. The harness now injects marketFetch and additionally requires base-only requests/no quote fallback. The old fallback behavior assertion was intentionally replaced because it contradicted the selected-token pricing requirement; padding, diagnostics, empty/invalid/error responses, native case sensitivity and cache assertions are retained/strengthened.

## Test evidence and interpretation

- 137 root unit/regression/SQL tests PASS, 0 failed, 0 skipped at integration test run. Includes indicator independently expected values, drawing state/geometry, OHLCV, market transport/SQL and all 46 payment-hardening regressions.
- Chart browser suite: 21 PASS, 1 explicitly skipped desktop-only wheel/pixel check in the mobile project. Separate mobile touch creation/movement scenarios PASS. All API calls intercepted; deterministic fixtures are NOT staging/provider history or mainnet payments. Added desktop/mobile rejection tests for quote-token pricing. Final optimized build result is recorded in the PR.
- Market-table fixture scenarios against the combined final build initially failed the unchanged page-overflow assertion at768px: the recovered topbar wallet button extended about32px beyond the viewport. Added scoped tablet header wrapping for existing controls on market/chart pages without changing global stylesheet or desktop shell. Screenshot measurements later caught a separate34px tablet Coin Details overflow from recovered desktop negative margins; constrain only the narrow Coin Details wrapper and add explicit whole-document chart regression at1280/768/390. Final optimized build PASS; unchanged market-table assertions now6/6 PASS at1280/768/390. Final optimized-build chart run21PASS/1explicitSKIP. Labeled local fixture screenshots at1280/768/390 show document widths equal to viewport widths on both All Pairs and Coin Details. Live preview browser was denied before navigation even after a supported exact-deployment share-link recovery, so none of these screenshots is live staging evidence. Actual deployment screenshots/interaction evidence are separately recorded in the PR; do not treat fixture screenshots as live proof.
- Original pre-fixture-fix integration run reproduced catalogue/banner failures; all expectations were traced before correction. No tests disabled or assertions weakened.
- Disposable dependency audit (generated lock outside repository): four moderate entries remain (`@solana/web3.js`, `jayson`, `stream-json`, `uuid`); zero high/critical reported. No major upgrade forced. Audit counts are not exploitability certification; compatible remediation and RPC/subscription/runtime tests remain a release gate. Frontend install audit reported zero findings.

## Runtime, database and payment boundary

Only Vercel frontend Preview deployment is authorized here, with branch-specific NEXT_PUBLIC_CDEX_API_BASE=https://cdex-backend-staging.onrender.com. This public non-secret endpoint is the staging target. No other environment variables/secrets/receivers/credentials/prices are changed. Build metadata and actual public page observations verify frontend source deployment, not a Render backend rollout.

Render running SHA, exact service/workspace/worker inventory and flags remain BLOCKED by missing supported authenticated Render execution. Neon staging-vs-production project/branch/endpoint/database/schema identity, actual constraints/history/triggers, backups and usage remain BLOCKED by missing read-only database execution. Existing app startup/route initialization can perform DDL; do not start backend to inspect a real database under this no-migration authorization.

No schema files changed and no migration or real-data write executed. Disposable PostgreSQL tests never read a real DATABASE_URL or run app/scanner initialization. Existing Ethereum 99 USDT and Solana 10 USDT live tests are owner-confirmed previous detection evidence; their records/evidence remain untouched. They are NOT live verification of #46/#48. New source tests use no real transfer. Checkout/activation settings are not changed or enabled; their actual disabled runtime state cannot be certified from this session.

Database advisory locks require every writer to participate against the same logical ledger/schema. Before an explicitly approved Render rollout, drain ALL old manual/community/admin/monitor writers and transactions; no mixed old/new writer traffic. Verify backup and isolation, then exact SHA per worker with checkout/customer activation blocked, and test against expressly authorized disposable staging data. No rollback to vulnerable accepting traffic: first stop/drain claims and activation, preserve all records/events, then separately authorize any code rollback. No event deletion, paid-state reset, hash reassignment or repeated extension.

## Individual network operational matrix

All keys are configured and checked by automated registry tests, not certified operational. No live scanner/new-pool/reconnect verification is inferred from interface labels or stored rows. Existing discovery is REST-based; this integration does not add the separate event-driven discovery workstream.

| Network | Key / provider network ID | Live discovery/enrichment/restart status |
| --- | --- | --- |
| Ethereum | ethereum / eth | BLOCKED — backend execution/telemetry unavailable |
| BNB Chain | bsc / bsc | BLOCKED — backend execution/telemetry unavailable |
| Solana | solana / solana | BLOCKED — backend execution/telemetry unavailable |
| Base | base / base | BLOCKED — backend execution/telemetry unavailable |
| Polygon | polygon / polygon_pos | BLOCKED — backend execution/telemetry unavailable |
| Arbitrum | arbitrum / arbitrum | BLOCKED — backend execution/telemetry unavailable |
| Avalanche | avalanche / avax | BLOCKED — backend execution/telemetry unavailable |
| Optimism | optimism / optimism | BLOCKED — backend execution/telemetry unavailable |
| Sonic | fantom / sonic | BLOCKED — backend execution/telemetry unavailable |
| Tron | tron / tron | BLOCKED — backend execution/telemetry unavailable |
| Robinhood Chain | robinhood / robinhood | BLOCKED — backend execution/telemetry unavailable |
| Sui | sui / sui | BLOCKED — backend execution/telemetry unavailable |
| TON | ton / ton | BLOCKED — backend execution/telemetry unavailable |
| Aptos | aptos / aptos | BLOCKED — backend execution/telemetry unavailable |
| Sei | sei / sei | BLOCKED — backend execution/telemetry unavailable |
| zkSync Era | zksync / zksync | BLOCKED — backend execution/telemetry unavailable |
| Linea | linea / linea | BLOCKED — backend execution/telemetry unavailable |
| Scroll | scroll / scroll | BLOCKED — backend execution/telemetry unavailable |
| Mantle | mantle / mantle | BLOCKED — backend execution/telemetry unavailable |
| Berachain | berachain / berachain | BLOCKED — backend execution/telemetry unavailable |

Source registry PASS does not prove DEX factory/program/event coverage; all actual new-pool latency, recovery/failover, missing/unsupported provider coverage and successful pool refresh counts are NOT TESTED in the combined deployed backend because no such rollout is authorized/performed.

## Outstanding release gates

- Real Render/Neon identity/isolation, drained workers and approved backend rollout.
- All 20 individual live provider/discovery/refresh/restart tests and accurate latency/usage evidence.
- Live payment concurrency/pooling and admin/private-room acceptance in an isolated environment; no customer/checkout enablement yet.
- Actual chart gesture/mobile/Safari and deep-history indicator live acceptance; sparse bella history is not a renderer defect to conceal. VWAP/VWMA/MFI remain unavailable for missing base-token volume.
- Historical ledger conflicts and any already-existing synthetic placements need bounded read-only inventory, not automatic destructive cleanup.
- Durable account-wide quota/refresh state remains unimplemented; current state resets per process. More Vercel access does not grant Render/Neon connectivity. Existing $68/month target cannot be certified without actual provider/Render/Neon telemetry; no paid subscriptions activated.
- Dependency advisories and any observed responsive layout/canvas acceptance issues must be reported, not suppressed.

**Decision: combined source candidate prepared; public launch NO-GO until critical live gates have evidence.** Earlier docs are historical branch reports; this manifest controls integration ancestry/scope, and the new PR records final exact deployment SHA and verification outcomes.
