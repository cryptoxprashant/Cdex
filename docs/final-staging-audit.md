# Final staging release audit — NO-GO

2026-12-24. **No verified release candidate yet.** Complete PR diffs were read for43,44,45, with source dependencies and tests. Branches remain separate; none merged or combined. PASS refers only to the exact check named, not an entire feature. Runtime and fixture evidence are separated.

## Evidence inventory and changes during this review

- PR43 backend: reviewed all8 changed files, full transport/tracker/scanner/server diff, schema declarations and SQL tests. Follow-up fixes add explicit optional-field provenance/TTL, mark failed/missing observations stale, strictly reject nonnumeric values, and suppress unchanged upsert writes. Changed-data accounting now uses the actual ON CONFLICT update branch rather than comparing PostgreSQL NOW values (same-transaction regression covered). No schema migration.
- PR44 frontend: updated published SHA `936e2a8befbbc5128366c03f3a9c5d71a3d106c1`. Exact READY Preview deployment `dpl_55DX6JpfnH27AW2Z3wPBz5aFtZ7D`, https://cdex-staging-7h6q592p4-cryptoxprashant-8907.vercel.app . Deployment metadata Git SHA/ref verified. Added scoped table wrappers with focusable native scrolling and explicit previous/next column controls; a market-page-only narrow-header constraint; locally aging freshness badges; request cancellation; missing API configuration fails closed on the two touched market pages instead of using the old backend fallback.
- PR45 unchanged published SHA `82160ab163e97928b10ae44c7de6929eafa44444`: reviewed both changed files plus invoice verifier/monitor/approval dependencies. Correction changes Polygon casing only, not address bytes; historical EVM invoice casing is preserved. No receivers, tolerance, pricing, enabled rails or settings changed.
- Published chart PR42 remains at `251b8d673307fe879e7a96650f358c426540a009`; not edited or merged. These release branches are based on normal staging, not a combined chart build. A later combined candidate needs explicit approval and integration review.
- Actual Render staging deployment SHA: **BLOCKED, not measured**. Earlier user-reported2d6dde2 is not fresh runtime evidence. Vercel builds from backend PR branches only deploy the frontend directory and cannot prove backend rollout.

## Render connection and infrastructure boundary

**PASS (connector existence only):** team connector list contains `render/cdex-render-staging`, API Key type, projects `–` (no project links). Did not retrieve, print or export its stored key.

**BLOCKED (actual Render API):** no-secret reachability probe to `https://api.render.com/v1/services?limit=1` failed `Could not resolve host: api.render.com`, HTTP000/no provider response. There is no connected Render request executor in this session. Vercel Connect token retrieval is not itself a usable external network route, and linking a connector does not give this browser arbitrary API access. No token request, connector mutation or permission escalation was performed. Broader Render write permissions would not resolve this network boundary.

Required capability: an agent-operated, read-only Render service/deploy/log/metric request path using the existing connector without secret export. Project linking, if a supported runtime requires it, must be preview-only and separately Plan-authorized. No new runtime/proxy deployment is authorized by this audit. No user command/script/upload/key handoff is requested.

**BLOCKED (Neon isolation):** no connected Neon control-plane/database identity evidence. Exact production/staging project, branch and endpoint IDs are unknown; cannot confirm they differ. Database URLs/values were not read. No SQL against either real database and no expensive scans were performed. The disposable PGlite database used by tests is not Neon evidence.

**Migration gate:** do NOT execute or proceed with the earlier conceptual market-state migration proposal. First identify exact database instances/branches and isolation, inspect dependencies/backup access and obtain explicit additive-migration approval. No new migration is proposed as ready for execution. Existing application startup performs DDL/initialization and starts monitors, so backend startup/deployment is not a read-only validation method on an unidentified database.

**BLOCKED (checkout disabled state):** no Render environment read that can verify `CDEX_PAYMENTS_ENABLED`, test-checkout flags, automatic monitor mode or membership fixture switches. No settings were changed and no checkout/invoice/admin activation was exercised. This report does not claim disabled flags have been verified. Keep all activation unapproved.

## Complete code review findings

### PR43

PASS: offline network pagination, invalid/repeated-page protection, coalescing, conservative local attempts, UTC period rollover, bounded5xx/transport retries, shared429 Retry-After cooldown, response validation, zero metrics, omission handling and disposable real-SQL upserts are tested.

FAIL / design gates remaining:
- Quota accounting, worker ownership, due queues and three observation times are process-local. Restart/replica handover resets protection. NOT a global account or durable monthly quota. Do not deploy as if this requirement is complete.
- Adaptive selection is within a bounded oldest120-pool candidate window,30 selected, with4h default network market passes. A2-minute priority function cannot guarantee2-minute actual refreshes. No live latency or starvation measurement exists.
- Optional null statistics can remain old in storage; new `field_scope=price_liquidity_volume_only` and optional-field state prevent presenting the observation as proof of every attribute. No durable per-field provenance exists.
- Discovery remains page1 REST sampling, now6h by default to bound demand. It is NOT complete live discovery on20 networks. Budget degradation must remain explicit.
- Last-known-good support fallback can remain outdated during provider failure; no current provider-support timestamp can be guaranteed without runtime checks.
- New read-only status endpoint gives operational counters/profile, not secrets; no authenticated admin permissions are bypassed. Needs load/abuse and deployed observability review before launch.
- Provider error/timeout statuses are not uniformly propagated through legacy handlers; no actual upstream429 or Render restart simulation has been performed.
- Shared files conflict with PR42 backend OHLCV integration. Do not deploy normal-staging ancestry over its chart fixes without approved integration. No merge performed.

### PR44

PASS: local unit/browser/build checks and actual mobile staging table column controls. UI no longer treats browser fetch time as provider time. Legacy responses show unverified; cached success ages out locally, using explicit target TTL or a conservative one-minute fallback. Clock invalid/future values fail closed.

PASS: page-scoped API fallback removed from All Pairs/Liquidity; missing config emits an error instead of reaching the old default backend. Existing branch-specific Preview variable is present; stored encrypted value could not be compared directly through list output. The earlier explicit approved assignment targeted the existing staging API, and actual preview loaded known staging stored data. No all-environment isolation assertion is made.

BLOCKED: fresh live desktop/tablet acceptance after browser access loss, exact network transport inspection, physical mobile/Safari; new success metadata on deployed PR43 backend. Coin Details belongs to the uncombined normal-staging/chart lineage and retains its existing behavior; not certified by a list-page pass. Existing other consumers still contain backend URL fallbacks (e.g. shared Shell/older Coin Details paths); central fail-closed configuration needs a separately scoped integration change rather than claiming the two-page fix covers the entire app.

### PR45 / payments

PASS: corrected Polygon checksum is the same20-byte configured contract. EVM invoice identity validates address syntax and compares address bytes case-insensitively, preserving historical casing; Solana remains case-sensitive. Nine dedicated payment/access tests plus existing community predicate test pass.

High-priority unresolved review findings (source findings, not live exploit claims):
- Manual commerce verification checks duplicates by SELECT of `payment_invoices`, then locks/updates only its chosen invoice. The monitor instead records a uniquely constrained `payment_events(chain,tx_hash,event_index)` and verifies ownership. Cross-path/cross-invoice concurrent transfer reservation has not been proven atomic for manual verification. Needs a unified event-reservation design and isolated concurrency tests before checkout approval; no live replay attempts or customer modifications were made.
- Duplicate SELECT uses lower(tx_hash) even for native case-sensitive Solana signatures. This can reject different native identifiers as duplicates; do not infer a successful bypass. Rules must distinguish EVM hash canonicalization and native identity.
- Source invoice-window logic allows an existing two-minute pre-invoice grace; live monitor and resubmitted-transaction expiry paths differ. Boundary fixtures passing is not a complete expiry/replay certification.
- Tron is absent from current PAYMENT_CHAINS, despite existing Tron verifier code and a five-rail baseline assertion. No rail was enabled or receiver invented. This remains a failing launch requirement.
- BNB configured asset symbol is BSC-USD and Polygon is USDT0; do not relabel them or change contracts without agreed asset-policy review. Deployed receiver overrides are unknown.
- Payment/private-room authorization uses case-insensitive comparisons in some shared native-address SQL. Independent native-wallet/room identity tests are required before treating that as secure on every network.

Source-configured payment identities, NOT independently verified deployed overrides:

| Rail | Asset contract/mint | Source default receiver | Fixture/live status |
| --- | --- | --- | --- |
| Ethereum | `0xdAC17F958D2ee523a2206206994597C13D831ec7` | `0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E` | PASS offline matcher; BLOCKED live |
| BNB | `0x55d398326f99059fF775485246999027B3197955` | same EVM receiver | PASS offline18-decimal tolerance; BLOCKED live |
| Polygon | `0xc2132D05D31c914a87C6611C10748AEb04B58e8F` | same EVM receiver | PASS offline checksum/history/tolerance; BLOCKED live |
| Solana | `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB` | `A8jr1iTkWxXTdN6WYv1Unt3J7se27K2FoLGw8JUfg7un` | PASS existing offline transfer fixtures; BLOCKED live |
| Tron | not configured | not configured | FAIL configured-rails requirement; no activation |

Tolerance fixture acceptance is inclusive±0.05 at configured decimals; one atomic unit outside rejects. No real transfers. No invoice paid or membership/ad enabled. Admin guards require verified paid status in source and approved/unexpired membership predicate is tested; full admin/DB concurrency workflow remains blocked.

## Test results and evidence classifications

| Check | Result | Evidence |
| --- | --- | --- |
| PR43 market/SQL fixture suite | PASS |19 tests, including unchanged timestamp suppression and same-transaction NOW regression |
| PR43 full suite | FAIL |39 total,36 pass, same3 reproduced baseline commerce failures; no assertions removed/weakened |
| PR44 freshness logic | PASS |7 deterministic tests incl cached-age expiration |
| PR44 production build | PASS |Next15.5.31 build completed with public staging API target |
| PR44 local table browser fixtures | PASS |6 scenarios: two routes ×1280/768/390 widths; all external requests intercepted; controls change scrollLeft and document has no horizontal overflow |
| PR44 initial local runner | FAIL then repaired |Server initially started before build finished; recovered after build. Initial mobile acceptance exposed3px header overflow; scoped CSS fix passes same unchanged assertions |
| PR44 actual staging mobile | PASS, scoped |390×844 All Pairs loaded500 capped real stored rows; repeated next-columns clicks revealed price/freshness then volume/age/FDV/final arrow; previous control worked. Liquidity controls revealed price/status, all marked unverified. Screenshots shared in chat |
| PR44 fresh live tablet/desktop | BLOCKED |Viewport switch returned preview_cleanup_failed; explicit close succeeded, retry returned preview_access_denied. Prior-build desktop evidence is not reused as latest-SHA acceptance |
| Physical device/Safari gestures | NOT TESTED |Browser viewport/touch simulation not a physical-device run |
| PR45 guards | PASS |9 dedicated offline tests +1 existing community predicate test |
| PR45 full suite | FAIL |29 total26 pass, same3 baseline failures retained |
| Existing chart PR42 | NOT TESTED in this turn |Prior56 unit/17 browser fixture passes retained as historical, live canvas acceptance incomplete |
| Running Render43/45 SHA | BLOCKED |No API/runtime request path; no rollout occurred |
| Neon health/isolation/backup recovery | BLOCKED |No project/branch identity or authorized read-only metrics/runtime |

No three-branch combined build or simulated test is claimed to be live verification.

## Network-by-network market and Shield status

Source mappings were inspected individually. No actual provider success, subscription reconnect, discovery latency, or Shield report exists for these networks in this audit. BLOCKED means no usable external request/runtime path, not network failure. NOT TESTED denotes no live functional test. Configured GoPlus route is not proof of provider support, correctness or authenticity.

| Network | Market discovery/enrichment | Shield evidence |
| --- | --- | --- |
| Ethereum | BLOCKED |NOT TESTED; configured1 |
| BNB Chain | BLOCKED |NOT TESTED; configured56 |
| Solana | BLOCKED |NOT TESTED; configured special endpoint |
| Base | BLOCKED |NOT TESTED; configured8453 |
| Polygon | BLOCKED |NOT TESTED; configured137 |
| Arbitrum | BLOCKED |NOT TESTED; configured42161 |
| Avalanche | BLOCKED |NOT TESTED; configured43114 |
| Optimism | BLOCKED |NOT TESTED; configured10 |
| Sonic | BLOCKED |NOT TESTED; configured146 |
| Tron | BLOCKED |NOT TESTED; configured special endpoint |
| Robinhood Chain | BLOCKED |NOT TESTED; configured4663 is not provider verification |
| Sui | BLOCKED |NOT TESTED; configured special endpoint |
| TON | BLOCKED |NOT TESTED; source intentionally returns unsupported501 |
| Aptos | BLOCKED |NOT TESTED; source intentionally returns unsupported501 |
| Sei | BLOCKED |NOT TESTED; source intentionally returns unsupported501 |
| zkSync Era | BLOCKED |NOT TESTED; configured324 |
| Linea | BLOCKED |NOT TESTED; configured59144 |
| Scroll | BLOCKED |NOT TESTED; configured534352 |
| Mantle | BLOCKED |NOT TESTED; configured5000 |
| Berachain | BLOCKED |NOT TESTED; configured80094 |

Additional Shield review risks: native cache identifiers are lowercased, and result lookup can fall back to first returned object when the requested contract key is absent. A result must be matched to exact native identity before displayed as that token's report. Public-network support still requires provider verification. No Shield code was weakened or probed with another user's data; no network is certified safe because no flag was returned.

## Remaining feature gates

| Feature | Status | Gate |
| --- | --- | --- |
| Wallet connect/disconnect/network switching | NOT TESTED |No safe authenticated staging wallet sessions supplied through supported connection |
| Private community authorization | BLOCKED |Predicate fixture passes; exact native-room identity and two-browser access require isolated staging identities/data |
| Admin backend guard | NOT TESTED live |Source guard present; no credential/bypass attempted |
| Public admin links | PASS source inspection only |No admin links found in inspected public Shell; hidden paths do not replace authorization and cannot guarantee undiscoverability |
| Featured Tokens every public page | NOT TESTED |Shell/Coin Details have distinct integration paths; no paid placement activated or all-page visibility claimed |
| Advertising approval/capacity/expiry | BLOCKED |Needs isolated DB/admin workflow; no paid/unpaid customer fixtures created |
| Chart/timeframes/transaction scrolling | BLOCKED live |PR42 remains separate; no claim its required live acceptance passed |
| Current checkout/automatic activation disabled | BLOCKED verification |No runtime flag access; no enabling action performed |

## Dependency security investigation

Measured installed tree: `@solana/web3.js@1.99.0` → `jayson@4.3.0` → `stream-json@1.9.1`, `uuid@8.3.2`; `rpc-websockets@9.3.9` separately uses `uuid@14.0.3`. Four moderate npm audit entries include the two affected leaf packages plus parent propagation, not four independent application vulnerabilities.

Read upstream advisories and actual installed call paths, without exploit payloads:
- uuid advisory concerns caller-supplied buffers in v3/v5/v6. Jayson installed paths call v4 with no output buffer; rpc-websockets calls v1 from a different patched-version tree. The advisory's affected call signature was not observed in CDEX's inspected runtime paths. That is not an unrestricted exploitability proof or guarantee.
- stream-json filter-complexity advisory concerns filters; JSONC advisory concerns JSONC entry points. Installed jayson utils references plain StreamValues and Verifier, not those filter/JSONC APIs. Solana Connection HTTP uses `jayson/lib/client/browser` with whole JSON responses, not a user-selected streaming JSONC server. The transitive module is present; a direct CDEX endpoint invoking the cited vulnerable APIs was not observed. Assembler advisory remains relevant to untrusted streaming paths, and full reachable-path/security proof is not established.
- Current compatible remediation candidate: keep Solana SDK1.x and override jayson to5.1.0 in a **disposable directory only**. Registry metadata shows5.1 removes uuid/stream-json dependencies. No SDK major upgrade, project override or lockfile change was applied to these PRs.
- Candidate test: npm runtime audit reports0 findings in that resolved disposable tree; mocked Connection.getSlot/getBalance HTTP calls pass. Payment/access/commerce regressions against the candidate produced29 total26 pass, same3 baseline failures. No new candidate-only failure observed. WebSocket subscriptions, TCP consumers, deployed Node version and production integration remain NOT TESTED. A transitive-major override still needs its own reviewed compatibility change; zero npm findings is not a security certification.
- uuid11.1.1 exposes a CommonJS entry and fixes the specific uuid advisory; stream-json3.6 changes subpath/API conventions, so a blind leaf override is not presumed compatible. Do not `npm audit fix --force` or upgrade Solana SDK major without compatibility testing.

Sources:
https://github.com/uuidjs/uuid/security/advisories/GHSA-w5hq-g745-h8pq
https://github.com/uhop/stream-json/security/advisories/GHSA-528h-pc64-c93x
https://github.com/uhop/stream-json/security/advisories/GHSA-hqr4-qq8f-hg3x
Installed npm audit also identifies GHSA-mjw6-4jj6-33hc for stream-json Assembler; no exploit reproduction performed.

## Costs, data safety and branch conflicts

- Provider/Render/Neon **actual monthly consumption/cost: BLOCKED**, not estimated as measured. Current primary pricing still lists CoinGecko Demo$0/10k credits/month/100RPM; account entitlement and actual remaining credits unavailable. Render Free sleep/restart limits remain documented, not observed service-restart tests. Neon totals need connected control-plane telemetry. No budget claim can certify the$68 target.
- No new subscription, real transfer, customer activation, secret export, production mutation or database connection. Vercel automatic preview builds use existing plan; bill impact is unmeasured, not claimed zero.
- PR43/44/45 touch disjoint application/test paths; all share normal-staging base. Their three-way file sets have no direct overlap at the reviewed heads. They have NOT been combined or merged. Semantic integration still requires a joint candidate test and approval.
- PR43 touches server/scanner/package files that overlap or depend on the separate chart backend lineage; PR44 uses older Coin Details/chart source than PR42. Deploying either whole branch as a replacement is not a safe integration plan. Explicitly preserve PR42 diagnostics and chart changes when a combined candidate is approved.
- Repository startup performs existing DDL and can start payment/scanner monitors. Do not start backend against an unidentified database merely to obtain a green health check. Current no-migration permission is not permission to run implicit initialization.

## Decision and exact next gates

**NO-GO.** No verified backend release SHA, database isolation, safe checkout concurrency result, durable quota guarantee,20-network operational evidence, or complete authenticated/physical-device acceptance.

1. Provide an agent-operated read-only Render request path and Neon identity/metrics connection; connector storage alone is insufficient. No user scripts, pasted keys or blanket write permission requested.
2. Identify exact staging/production DB project/branch/endpoint IDs and prove isolation before any migration proposal is executable or any live write-based test starts.
3. Obtain explicit approval for any combined staging candidate/backend rollout after integration review; never infer a Render rollout from a Vercel READY frontend build.
4. Keep checkout/membership/ad activation unapproved; verify disabled flags through safe runtime telemetry, reconcile enabled payment rails and prove unified duplicate-event reservation under isolated concurrent tests.
5. Complete dependency candidate compatibility and live frontend/chart/admin/community/network gates before production consideration.

Rollback preparation: record previous verified Render/frontend commits and database snapshot/restore points after access is available; a revert must preserve payment-events/invoices/memberships and all customer records. No destructive cleanup, migration rollback, actual restore or production switch executed. Production approval is not requested while these gates remain open.
