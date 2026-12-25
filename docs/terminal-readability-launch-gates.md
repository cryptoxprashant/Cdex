# Terminal readability follow-up and remaining launch gates

## Scope / exact base
Dedicated staging branch `fix/staging-terminal-readability`, based on PR54 `010d1a325d0a93ef0311709662313eb067ad7eba`. No merge, production or Render rollout; no environment-variable or database/payment/customer/configuration changes. Original PR54 remains unchanged. This is an incremental launch-blocker repair, not a claim to make every feature perfect.

## Reproduced visible defects addressed
Prior exact-SHA live staging screenshots showed long right-panel metrics overlapping/truncating and drawing tools rendered as unsupported Unicode glyphs. The known-good compact layout is retained; only Coin Details presentation is scoped:

- `ChartToolIcon.js`: small inline monochrome SVG paths for every existing drawing/select/edit/delete/clear/undo/redo action, with no new icon library/font dependency. The same button aria labels, titles, keyboard state and handlers remain unchanged. Native chart drawing calculations/time anchors are not modified.
- `MarketChart.js`: render vector icon component in existing buttons instead of Unicode characters; no drawing/indicator/price wheel/data request logic change.
- `TerminalReadability.css` imported by Coin Details: two flexible metric columns, minimum card height and natural text wrapping. Long money strings remain visible in their own box without ellipsis or scientific/compact substitution. Hero flex items wrap within width. Data formatters/values/labels/network identities remain unchanged; no silent precision truncation or fake freshness claim introduced by this patch.
- Browser regression/config: exercise exact unusually large numbers and long symbols at1440/1280/768/390, verify element scroll dimensions and bounding-box containment, SVG existence/no font characters, retained accessible action, and existing full chart/pagination/mobile/workspace matrix.

First local runner configuration used a different origin than the inherited history test's route allowlist; stopped only local validation processes, aligned runner origin and reran. No app fallback/provider URL or assertions changed to conceal that harness issue. Controlled browser fixtures intercept external APIs and images; they are not real market data or backend deployment evidence.

## Launch status matrix — do not infer runtime readiness from source tests

| Gate | Evidence / status |
| --- | --- |
| Unit/backend regressions | 154/154PASS locally on this patch; payment tests only disposable generated PostgreSQL/PGlite/mocked providers |
| Optimized frontend build | PASS locally |
| Clipping/font regressions | Controlled browser scenarios added; final full counts recorded in PR |
| Deployed frontend | Exact new source preview/CI/live screenshot results recorded in PR after publication |
| Patched Render service SHA/workers | BLOCKED — no supported authenticated Render execution path; no rollout authorized/performed |
| Neon staging/production isolation/schema/history/backups | BLOCKED — no read-only DB executor; no real DB connection/write or schema initialization |
| Payment concurrency in deployed topology | BLOCKED — no runtime deployment/isolation proof; new real transfer neither required nor authorized |
| Historical ETH99USDT/SOL10USDT detection | Owner-confirmed previous live evidence preserved/untouched; not re-certified or conflated with concurrency patch |
| Disabled checkout/automatic activation flags | BLOCKED — actual runtime values not verified; no flag toggles or admin/customer activations |
| Weekly raw-source pagination live | BLOCKED pending compatible reviewed backend rollout/real source-field evidence; tested fixture counts are not provider history |
| Market freshness/cost/quota durability | NOT READY for unconditional live claims — source remains process-local, stored rows need actual per-network success/usage evidence |
| 20-network operation | Individually UNVERIFIED below; interface/registry/stored rows do not prove live discovery or refresh |
| Private community/admin/advertising acceptance | NOT TESTED live without approved isolated account/DB setup; do not expose private messages or create customer records |
| Dependency moderate findings | Previous Solana-tree advisories remain unresolved; this patch changes no dependencies and claims no new security audit |
| Production/rollback | NO-GO until above critical gates have evidence; separate explicit approval for any merge or rollout |

## Individual network operational evidence still missing

Ethereum, BNB Chain, Solana, Base, Polygon, Arbitrum, Avalanche, Optimism, Sonic, Tron, Robinhood Chain, Sui, TON, Aptos, Sei, zkSync Era, Linea, Scroll, Mantle and Berachain each remain **BLOCKED/NOT TESTED for live scanner discovery/provider refresh/restart/reconnect/latency verification on the combined backend**. This does not assert every chain is broken or unsupported. It states there is no individual live acceptance evidence from the current agent-operated tools. Current source uses REST discovery rather than the separate event-driven architecture workstream; do not market that absent feature as done.

## Next executable gates / decisions

1. Review exact frontend patch/preview and resolve any new observed render failures without touching chart math.
2. Obtain usable agent-operated READ-ONLY Render service/log/runtime and Neon identity/schema/usage capability; connector presence alone is not sufficient. Current Render connector metadata still lists no attached projects. More write scope is not proven to repair a missing executor/network path. No user-run scripts, exported API keys or manual database edits requested.
3. Verify service/workspace/SHA, logical staging/production database separation, backups, schema, pooling/search_path and all writers before requesting a backend rollout.
4. Separately approve staging rollout only after drain plan: stop ALL old manual/community/admin/monitor payment writers, confirm no in-flight transactions or mixed versions, run new code with checkout/customer activation blocked against authorized isolated staging fixtures. No live transfer duplication.
5. Capture real per-network data/provider limits, usage and chart historical acceptance; perform account/private-room/advertising authorization tests only in approved isolated setup, not real customer records.
6. Resolve durable quota/refresh-state design and remaining dependency findings with explicit migration review if needed. No migration is executed by this frontend fix.
7. Production approval request only after every critical gate passes; rollback keeps payment writers stopped and preserves invoices/events/memberships. Never delete historical evidence, reset paid states or reintroduce vulnerable accepting workers.

**Public launch NO-GO.** Passing frontend fixtures/builds are necessary but not sufficient. No claim of perfection or complete production readiness.

## Fresh read-only staging API evidence during this task

Opened the existing exact-SHA current Preview (`dpl_EGUNychY1sGE5e6YHpFNb71D5A7z`,010d1a3) public proxy path `/api/market-chart?chain=avalanche&address=0x9257a6cffafa1f143aea420cfd48dc3bbae3ddf3&timeframe=1w` in the managed browser. The returned JSON shows provider_rows_received=1, accepted=1, candles_returned=1, token_side=base, currency=usd, and one six-number weekly candle. It has **no requested_before_timestamp, next_before_timestamp, has_more or source_candles fields**. This is concrete evidence that the responding staging path does not yet expose the PR53/54 history contract. It does NOT identify the exact Render running SHA or independently verify provider completeness. No credentials, trade writes or private data involved. Backend compatibility is now an observed missing-contract blocker, not merely an inferred deployment concern. Fixing it requires separately approved Render rollout after identity/isolation/worker checks; no backend rollout performed here.

## Completed local validation

- Full root/backend suite154/154PASS,0fail/skip.
- Optimized production frontend build PASS.
- Full optimized-build chart/history/workspace/readability suite83PASS/2explicit mobile physical-mouse-only skips,0fail. New readability/SVG scenarios15/15PASS separately and in full suite. All external APIs/images intercepted fixtures, not live providers or staging verification.
- Existing indicators/calculations, drawings, price-axis wheel, history merge/race handling and transaction-scroll scenarios remain passing. No existing test or assertion weakened/removed.
- Exact new PR/commit/READY Preview, CI and real public chart screenshot outcomes are recorded in the draft PR after publication. No false live acceptance from test counts.

## Live follow-up caught during this patch

The first new desktop preview rendered real Avalanche data and the SVG icons/metric wrapping correctly, but its token hero still extended over the adjacent project-profile heading. Source retained an old summary width subtracting a narrower rail than the recovered340px column. Added a desktop-only hero width matching the current340px rail+12px gap and removed its legacy max-height so wrapped contents cannot overflow. New regression explicitly checks hero-right<=rail-left-4 at1440/1280, in addition to text/card bounds. Final test/build/SHA outcomes are recorded in the PR after this repair. No value or business rule changed.
