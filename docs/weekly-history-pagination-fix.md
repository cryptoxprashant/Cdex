# Weekly OHLCV pagination correction — staging-only

## Exact starting point / reproduction

Dedicated branch `fix/weekly-ohlcv-pagination` starts at `815ea897385cdfa486bb1dc0b8d64dcd1c75ef45`, the current head of draft PR53 `fix/staging-ohlcv-history`. Original PR53 and all other branches are preserved. No production merge, environment-variable change, Render deployment or real database operation.

Read failed Actions run https://github.com/cryptoxprashant/Cdex/actions/runs/51739214849 , validate job159945942359, and independently reproduced the exact named test failure locally: OHLCV file13PASS/1FAIL before edits.

### Immediate CI root cause: wire-format assertion, not fake same-page result

The API contract is six-number arrays `[timestamp, open, high, low, close, volume]`. The assertion accessed `.time` on arrays, yielding `undefined < undefined` (false) even though the second response really contained older timestamps. Timestamp objects `{time,...}` exist only after `normalizeChartCandles` in the frontend. The backend already uses raw provider row count1000 for `has_more` and `oldest_provider_timestamp-1` for next cursor; changing it to grouped candle count would regress correct behavior.

Preserved the original test/name/provider fixture/strict older-page intent; fixed its comparator to `[0][0]`, added array/integer shape assertions AND the same strict comparison through frontend normalization `.time`. Also assert1000retained source rows and a strictly decreasing second cursor. No assertions removed/skipped or weakened to a loose success-only check.

### Additional genuine application bug: split display buckets

Provider daily pages can split one UTC Monday week (or calendar month). Concatenating already-grouped pages creates two partial bars at the same display timestamp. Existing frontend timestamp dedup picks one partial bucket instead of combining the genuine disjoint raw days, losing open/high/low/close/volume. Summing grouped partials is also wrong for overlapping provider pages, because it double-counts repeated raw observations. Separately,60s latest polling discarded all loaded older history; delayed earlier-timeframe page responses could alter cursor state.

## Changes / API compatibility

- `src/ohlcv.js`: keep valid normalized unique provider-source rows alongside grouped bars. Filter rows with open timestamps newer than a requested raw cursor (provider repeat/ignored boundary), expose removed-out-of-range counts distinctly from duplicate counts. Oldest raw timestamp drives cursor, never grouped display timestamp. Pure `mergeOhlcvHistory` deduplicates source observations then reaggregates the union using existing UTC weekly/calendar-month code. Keep existing/newer-page observation on duplicate timestamps, don't sum snapshots twice. Six-number chart arrays stay unchanged.
- `src/server.js`: pass validated `before_timestamp` to processing; retain raw-response-count `has_more` semantics and cursor-specific cache. Weekly/monthly responses add `source_candles` (normalized actual daily observations) so the client can rebuild split buckets safely. Other intervals' response arrays are unchanged. No new provider requests or credentials. Empty/no-valid-older rows produce no continuation cursor; an ignored page cannot loop indefinitely. `has_more` remains a conservative full-page hint, NOT proof of provider entitlement/completeness.
- `frontend/app/shared/MarketChart.js`: older-page merging uses shared pure helper rather than concatenating partial display bars. Preserve loaded history on latest polling with fresh latest observations winning duplicate snapshots. Abort/ignore old-page requests after pair/timeframe change and require cursor progress. All study/drawing calculations, controls, stored drawings, price-wheel/helper, live price/trade integrations and layout remain untouched. This adds a pure no-startup module import, not backend execution in frontend.
- Tests/config: original regression strengthened; additional route/helper tests and controlled-browser tests wired into existing chart runner.

The new weekly/monthly source field is additive. An older Render backend without `source_candles` can still provide initial charts. Attempting a grouped older merge reports a clear compatible-backend error and preserves the current chart instead of silently guessing partial-bar history. Backend code is NOT deployed to Render in this task; correct raw-source pagination requires both reviewed source halves to be present in a future explicitly approved backend rollout.

## Regression coverage

Root/route fixtures exercise all8intervals; raw1000rows vs fewer grouped bars; exact next cursor in request URL; strictly older pages in wire arrays and normalized objects; ascending unique timestamps; full UTC weeks split atWednesday; monthly/year boundary; repeated raw/weekly pages idempotent; no volume inflation; genuine zero volume; first open/extrema/last close; malformed/empty provider pages; malformed cursor rejection before provider call; no-progress/ignored cursor exhaustion; independent page cache; missing source-contract fail-safe. Provider pages spanning multiple years are labeled synthetic fixtures testing mechanics, NOT proof of Demo entitlement.

Controlled browser fixtures exercise older daily pages yielding a new week, the shared-week volume77instead of partial/repeated totals, next cursor exhaustion, preserved EMAselection, latest polling retaining loaded history, delayed older response after timeframe switch, and old backend compatibility error preserving current candles. ALL external API/image routes intercepted; not real provider performance/history evidence.

Full backend test suite154/154PASS,0failed/skipped in local validation. Optimized frontend production build PASS. Final browser/CI/deployment outcomes and published SHA are recorded in the draft PR after completion. Existing backend tests create records only in disposable generated PostgreSQL/PGlite, mock chain providers and refuse an existing DATABASE_URL. No app/scanner startup or real invoice/transaction operation.

## Provider limits, distinct from application defects

CoinGecko docs: https://docs.coingecko.com/demo/reference/pool-ohlcv-contract-address and https://docs.coingecko.com/changelog . `limit` max1000, Unix-second cursor, each response covers at most6months; page backward using oldest raw open minus1. The endpoint says `before_timestamp` includes the candle containing that instant, so it is not an arbitrary intra-bar trade cutoff. Use actual row timestamps for strict previous-page boundaries. Historical access beyond recent6months is plan-gated (Analyst+ per changelog); indexing start/pool age/activity and empty-interval behavior still limit available rows. Padding request is not completeness proof. No key, subscription or plan altered; no live provider call/claim fabricated.

## Safety / rollout

No environment-variable changes, migrations, database records, invoices/payment/receiver/pricing/customer/configuration changes, Render rollout, merge or production deployment. No need for a subscription upgrade. Vercel Git-triggered frontend Preview alone does not deploy or certify the backend. Reuse existing branch/environment targeting or report missing configuration, never silently redirect to production or set variables contrary to instruction. Existing staging-vs-production isolation and service access blockers remain unchanged. Wait for explicit approval for any production merge/deployment and separately authorized backend rollout.

## Final local evidence

- Full root/backend suite **154/154PASS**,0failed/skipped. Focused OHLCV suite **20/20PASS**, including the unchanged named failing regression with contract-correct, strengthened timestamp comparisons.
- Optimized frontend production build **PASS**.
- Complete chart/workspace/history browser suite **68PASS/2explicit mobile mouse-only skips**,0fail, against the completed optimized build. All existing indicator, drawing, wheel, transaction-marker and compact workspace scenarios preserved;9new history scenarios (3each desktop/tablet/mobile) pass. ALL external requests intercepted.
- Concrete original-provider-fixture evidence (NOT live data): page1=1000raw/144weekly, oldest raw1713686400, oldest week1713139200; page2=1000raw/143weekly, oldest raw1627286400, oldest week1627257600. Both arrays' `.time` properties are undefined. The strict numeric second-week timestamp is actually smaller; no provider or display page inversion was demonstrated by the original assertion.
- No credential/configuration/real database/payment state read or modified. Root tests use disposable data only. No assertions skipped or loosened; original regression corrected for the existing array contract and augmented with shape/normalized-object comparisons. Production/provider real historical coverage remains separate.
