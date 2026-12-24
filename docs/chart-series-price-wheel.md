# Chart rendering and right-axis wheel follow-up

## Scope and base
Separate draft `fix/chart-series-price-wheel` based exactly on PR49 `6f04fa596127855980a969c79af18b599451fb1e`. Recovered layout base remains d663119. No chart engine replacement, global/layout/Coin Details CSS, backend/provider, database, payment/customer/admin/community/Shield or hosting change. This patch uses Lightweight Charts5.4.0's existing public APIs and no new dependency.

## Findings, not inferred failures

An actual-canvas fixture reproduction with300 observations confirmed EMA20 already rendered and disappeared on removal in the PR49 code. Therefore the report 'selected indicators never render' is NOT generalized to every indicator/pool. Sparse bela/base observations cannot supply long-period indicators, and USD-turnover volume cannot supply canonical VWAP/VWMA/MFI. No missing history or base-token volume is invented and no quote/USD substitution is introduced.

The stronger mouse-wheel reproduction FAILED before the repair: wheel over the right price axis changed time-axis pixels (native time zoom), not exclusively the vertical price range. This follows the installed engine's native wheel implementation: it calls time-scale zoom for vertical wheel events regardless of the pointer being above a right price axis. Merely seeing changed chart pixels is insufficient evidence of price scaling, so the new test also requires unchanged time-axis pixels.

## Repair

- An axis-only capture listener on the canvas host maps pointer to native pane DOM bounds and actual right-axis width. Above that axis, prevent native time zoom and use public `priceScale.getVisibleRange/setVisibleRange` for vertical zoom around the pointer.
- Normalize pixel/line/page wheel deltas, bound each event and clamp cumulative range to0.1–10x its initial range. No synthetic mouse dragging or engine-private API. Plot/time wheel remains native. Prevent default page wheel scroll only inside the canvas host; normal outer page/header scrolling remains allowed. Touch/pinch handlers are untouched. Remove the listener on teardown and reset its references on series rebuild/timeframe/Fit data.
- Re-enable native auto-scale when indicator settings/selection rebuild series or a new timeframe is fitted; an old manual price range must not hide newly added/recalculated overlays. Fit data restores auto-scale. Series creation/removal remains one tracked list per indicator id, reusing existing config ids/settings and native per-pane scales. No second parallel series registry or duplicated indicator implementation.
- Indicator explanations now name required warm-up observations and current available candles (e.g.EMA200 requires200; RSI14 needs15; complete MACD12/26/9 needs34). Cursor warm-up and no-candle-at-cursor have distinct descriptions. Settings and calculation policies remain intact.
- VWAP/VWMA/MFI remain explicitly unavailable because current feed volume is USD turnover, not base-token quantity. Their canonical pure formulas already have tests with explicitly base-volume fixtures, but their production UI must not plot a mathematical substitute. This is a data-contract limitation, not a corrected rendering claim.

## Validation approach

New tests inspect real canvas RGBA pixels for uniquely colored EMA/SMA/Bollinger/RSI/MACD output, distinguish pane-relative canvas positions, verify disabled series pixels vanish, multiple EMA periods coexist, settings/timeframe survive, and repeated enable/disable leaves no orphan color. Existing tests cover every indicator setting, drawing tool, gesture, undo/redo/time anchor/polling/fullscreen/sparse-data behavior.

Wheel tests require both visible vertical pixel-span change and an unchanged time-axis screenshot, both directions, bounded large/repeated deltas, Fit data recovery, no document scroll inside and normal scroll outside. Pure tests cover per-pane targeting/delta modes/reference limits/listener cleanup. Desktop/tablet run wheel checks; mobile skips only physical-mouse scenarios and retains actual emulated touch regressions.

All local browser requests are intercepted deterministic fixtures, never live provider history. Source test defaults do not connect to real DB; root payment tests use disposable generated PostgreSQL/mock providers. No payment source change. Full root suite140/140 PASS,0skips/failures. Full optimized-build browser suite35PASS/2explicit mobile mouse-only skips across desktop/tablet/mobile. Three new pure tests cover range bounds/delta modes/listener cleanup/warm-up text. Final optimized build and last-guard focused rerun plus actual preview verification are recorded in the draft PR. Browser READY/build success is not a live rendering pass; preview_access_denied must remain BLOCKED.

Initial new-test issues: a coarse baseline test passed because both time and price zoom change plot pixels; strengthened it with unchanged time-axis pixels and reproduced the native defect. One fixture selected `Bollinger` instead of the actual `Bollinger20` control; corrected the test name, retaining all rendering assertions. Temporary local frontend restart during build caused connection-refused follow-on tests; reran the entire focused suite against a completed optimized build. No failed test or assertion was removed/relaxed.

## Preservation and limits

No new API request type, provider credential, Render rollout, schema migration, customer record, subscription or production change. Previous Ethereum99USDT/Solana10USDT detection evidence is unaffected. Existing unresolved PR49 security/infrastructure/network gates remain; this is not a launch GO or certification of all historical data.

Indicator settings retain their current market/component lifecycle: same-pair timeframe changes preserve them; different-pair remount/reset behaves as documented in PR42/49. This patch does not promise cross-browser preference synchronization or change drawing persistence.
