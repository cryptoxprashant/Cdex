# Approved-layout staging integration (not a release candidate)

## Exact base and integration scope

The owner selected the existing `cdex-staging-ogyfm6ovw-cryptoxprashant-8907.vercel.app` homepage and Avalanche Coin Details preview. Vercel metadata identifies its source as `feat/chart-trade-markers` commit `d6631196e8b163c144f1ce807ba6e67e99548bdc`. This new branch starts at that exact commit, not the older admin-dashboard branch or PR40.

Integrations applied as reviewed deltas, without merging or changing their source branches:

- PR43 `1b434b59bafcfc922649920ef4b1532191fc50ed`: market-provider transport, refresh tracking, scanner batching, network pagination, cache/coalescing and regression tests.
- PR44 `936e2a8befbbc5128366c03f3a9c5d71a3d106c1`: honest aging freshness labels and accessible horizontal column controls on All Pairs/Liquidity; cancel obsolete requests and require an explicit API base on those pages.
- PR45 `82160ab163e97928b10ae44c7de6929eafa44444`: Polygon checksum casing correction and byte-identity invoice compatibility, with offline regression tests.

PR42's professional-chart repairs and PR46's transaction-ownership changes are deliberately NOT integrated. Existing chart behavior comes from the selected base, not the later repair PR. This is a visual integration preview, NOT payment-security approval or full chart acceptance.

## Preservation and conflict resolution

Verified no changes relative to the selected base in global CSS, Shell/navigation, Coin Details page, MarketChart JS/CSS, TransactionHistory, FeaturedTokensBar, PromotionBanner, GlobalCommunityDock, TokenCommunityChat, PremiumTokenProfile, schema initializers, commerce catalogue or wallet/admin/Shield modules.

PR43's scanner originally referenced token0_price_usd/token1_price_usd, which this base's declared pairs schema does not contain. Adapted its insert shape, batch placeholders and unchanged-value comparison to the existing price_usd schema. No columns, migrations or database records added/changed. The disposable SQL test executes the adapted scanner against this base's actual pairs table declaration.

The shared token-price endpoint introduced by PR43 is included; Coin Details/layout files remain unchanged and do not switch their pricing semantics. Existing OHLCV/trade processing remains from the selected base except the reviewed provider transport, canonical trade cache and diagnostics/log changes. This does not certify existing candle fallback semantics or chart controls.

The selected base already contains Tron configuration and BNB/Polygon USDT display labels, unlike PR45's older base. Preserved these exact existing values; no rail is newly enabled by this integration, and no payment settings were sent to Render. Polygon's change is casing only, not different address bytes. Do not infer verified Tron checkout from source configuration.

## Local evidence

- 35 focused market/persistence/freshness/payment-access tests PASS.
- Full combined suite: 55 tests, 53 PASS, 2 FAIL. The two failures (expanded catalogue exact-set fixture; banner extra profile-field fixture) reproduce on an untouched disposable archive of the selected base: 20 tests, 18 PASS, same 2 FAIL. No existing assertions weakened, removed or skipped.
- Frontend optimized build PASS with the non-secret staging API base configured.
- Preservation comparison: the layout/chart/community/schema files listed above remain byte-identical to the selected base.
- Live exact-SHA preview verification is recorded in the draft PR after publication. Build success alone is not runtime acceptance.

## Infrastructure and release boundary

Preview-only NEXT_PUBLIC_CDEX_API_BASE must point to https://cdex-backend-staging.onrender.com on staging/approved-layout-integration. All other environment values remain unchanged. No provider secret is retrieved or added. The Render backend is NOT deployed by a Vercel frontend build. Source backend fixes are included for review but NOT verified running on Render.

No customer payment submissions, transfers, activations, production changes, migrations or application startup against a real database are authorized by this preview task. Prior Ethereum 99 USDT and Solana 10 USDT live payment evidence remains user-confirmed history, not PR46 verification; no record access or reset is performed.

The carried-over docs/final-staging-audit.md and docs/launch-readiness.md describe their original separate branches. This integration note controls source ancestry and preservation claims for this branch. All launch blockers, including PR46 independent review findings and missing Render/Neon runtime access, remain open. No production GO decision.
