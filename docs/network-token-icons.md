# Network/token identity artwork — presentation-only staging branch

## Base and protected scope

Separate draft branch `feat/network-token-identity-icons` based exactly on PR49 `6f04fa596127855980a969c79af18b599451fb1e`. PR50 is NOT included, edited or merged. Global dark theme, compact existing page layout, chart source/calculations/wheel behavior and all backend/payment/customer/community/schema/configuration source are unchanged. No production, Render or database operation.

## Network provenance / trademark boundary

19 unchanged branded network SVGs are vendored from `0xa3k5/web3icons` source commit `a894e5907b2ecb96802ccf743e439ac8806e7e86`, directory `packages/core/src/svgs/networks/branded/`. MIT licence copied to `frontend/public/networks/LICENSE-web3icons.txt`. npm metadata/readme was checked against `@web3icons/core@4.1.1`; no package dependency/bundle of all icons added. Static SVGs inspected for scripts, external hrefs and foreignObject. These are curated third-party representations of network brand marks, not a claim of sponsorship or direct approval from each network. Trademark owners retain their rights; MIT does not grant trademark endorsement.

Mappings: bsc -> binance-smart-chain; arbitrum -> arbitrum-one; stable historical key fantom -> sonic (NOT a Fantom logo); sei -> sei-network; other network keys use their named network SVG. Existing API/chain IDs and integration status are NOT changed by this presentation mapping. Registry also holds restrained accent colours; SVG paths are not recolored/filtered.

**Robinhood Chain exception:** official guidelines explicitly prohibit substituting the brokerage master logo. Do NOT use the generic third-party robinhood asset. Its entry instead uses the official documentation's compact dark-background feather SVG at `https://cdn.robinhood.com/assets/generated_assets/hoodchain_docsite/feather-dark.svg`, unchanged, at20px or larger. Official page: https://docs.robinhood.com/chain/brand-guidelines/ . Network name is shown in full. No endorsement is implied. Official asset download from this workspace failed DNS; runtime delivery from the official CDN remains unverified until live preview acceptance. If unavailable, show neutral fallback, not a brokerage or fabricated logo. All20 have registry entries,19 marks are locally hosted,1 is the official remotely hosted asset. Brand-license/usage compliance should be reviewed before production.

Sources: https://github.com/0xa3k5/web3icons/blob/a894e5907b2ecb96802ccf743e439ac8806e7e86/packages/core/README.md and associated source SVGs/LICENCE. Search/doc evidence reviewed before selecting assets.

## Token identity and provenance

No symbol-to-logo mapping. TokenIcon accepts the exact network/token contract and selects matching token0/token1 artwork from the SAME provider-derived pair record. EVM hex casing is canonicalized for presentation identity; native identifiers (notably Solana) remain case-sensitive. Unknown network, absent/invalid contract, wrong side/chain and unsafe URL yield neutral fallback. SVG logos use normal img elements, never injected markup; token images require HTTPS, no embedded credentials, and no referrer. Error fallback reserves identical dimensions. Component key includes identity+URL so row reuse/error state cannot leak another token's cached icon.

Trust boundary: the client can prevent cross-token record/symbol lookups, not independently authenticate that a provider's correctly keyed image depicts the rightful project. Existing indexed metadata is not presented as ownership/security verification. No logo is evidence of verified payment, safe liquidity, admin endorsement or token legitimacy. Missing metadata is never enriched from an unrelated symbol registry, quote token, exchange asset or paid service.

Featured Tokens continue using the exact existing front/extended ordering/filtering and destinations. When there are active placements, one bounded existing `/api/pairs/all` snapshot request per bar mount supplies artwork by exact chain/contract only, never one request per token. Missing-from-capped-snapshot entries use fallback. No promotion payload/pricing/order rule modified. Genuine empty Featured state remains empty; no demos inserted. Boosted, watchlist and gainers/losers surfaces reuse the same presentation helpers without changing their existing actions or data sort/filter logic.

## Selector/accessibility design

Native select controls retain keyboard/OS mobile selection behavior and option values. A registry logo appears beside the SELECTED network; native operating-system dropdown option rows remain text because cross-browser HTML select cannot reliably render arbitrary images. Sidebar/table/detail network labels share the same registry and local paths. No custom payment/wallet selector or community room control modified.

All Pairs/Liquidity/Coin Details/Featured and other market lists use consistent token icons and network badges. Restrained network left accents and reported/unknown/zero liquidity marks add color without fabricating ratings, thresholds or data. Positive values green, negative red, missing/invalid/zero neutral in the touched price-change renderers. Liquidity decoration explicitly says reported, not safe/fresh.

## Verification and remaining limits

Root tests include five new identity/URL/network-asset tests. Browser tests intercept ALL external data/images with labeled fixtures, test same ticker+same address on different chains, native case mismatch, absent contract, broken URLs, no wrong-token borrowing, all19local+1official-URL identity entries, native network selector update, unchanged Featured order, Coin Details values, network failure fallback and All Pairs/Liquidity document widths1280/768/390. Fixture image success is NOT proof of live external provider/CDN delivery; official Robinhood asset is intercepted in local tests and must remain explicitly unverified live.

Initial browser fixture lacked the required public API-base env; All Pairs correctly failed closed. Corrected test-server configuration, not app fallbacks or assertions. All failed-image/color/order/layout assertions retained. Exact final run counts, optimized build, preview SHA and browser-access result are recorded in the draft PR. No new live service or data write is needed for this work. User should not run commands or send API keys.

## Current local evidence

- Full root suite142/142PASS,0failed/skipped, including5new identity/asset/color tests.
- Final optimized frontend build PASS.
- Seven optimized-build presentation browser scenarios PASS,0skipped: All Pairs/Liquidity1280/768/390, Featured order/chain/case identities, Coin Details artwork/data preservation, row filter/failure remount and network image failure. All external data/images intercepted.
- Three additional temporary local screenshot scenarios PASS; desktop/tablet/mobile images visibly labeled LOCAL FIXTURE — NOT LIVE STAGING DATA.
- The test runner's first prototype did not model backend network filtering; corrected mock response to respect query params rather than changing application filtering. A concurrent dev/build attempt caused a manifest error; stopped contending processes and reran the entire presentation suite against a completed optimized build7/7PASS. No assertion weakened.
- Inherited chart regression run21PASS/1explicit mobile desktop-wheel skip against the final optimized build. Chart source, tests and calculations unchanged; this is PR49 behavior, not PR50 acceptance. Exact live preview results are recorded in the draft PR. PR50 remains untouched.
