# Professional chart validation

## Safety and scope

This suite runs the frontend locally and intercepts **all** `/api/` requests.
Its deterministic candle fixtures are **not real market data**. They test chart
interaction and mathematical edge cases, not provider quality or historical depth.
It does not start the Express backend/scanner, read credentials, make paid provider
requests, or connect to a database. Never present these fixture screenshots as
live staging/provider evidence.

From `frontend/`:

```sh
npm install
npx playwright install chromium
npm run test:chart
```

The config starts a local Next frontend on `127.0.0.1:3100` if one is not already
running. Results/traces go under `/tmp/cdex-chart-test-results` by default; set
`CDEX_CHART_TEST_OUTPUT` to another local artifact directory when needed. Do not
run these mocked tests against production. The mobile project is Chromium touch
emulation, not a real iPhone/Safari certification.

From the repository root, `npm test` runs indicator reference tests, drawing
geometry/history/storage tests, the existing OHLCV suite, and existing regressions.
The RSI worksheet values use Wilder's published worked-example closes (44.34 …
46.28), independently reproduced here:
https://savvysums.com/en/rsi-calculator/ . Other numeric expectations are either
hand calculations in the tests or an independent directional-movement sum-based
ADX reference (production uses RMA averages).

## Deliberate calculation policies

- Integer periods 1–500. SMA-seeded EMA; Wilder RSI/ATR/ADX; incomplete warm-up is
  whitespace/null, never a premature signal zero. Flat RSI/MFI/Stochastic uses50;
  flat Williams %R uses-50; flat CCI/ROC uses0. Bollinger uses population deviation.
- Indicators consume returned observations; missing market bars are not synthesized.
- Current provider candle volume is **USD turnover**. Volume/OBV are explicitly
  labeled USD. Standard VWAP/VWMA/MFI need base-token quantity. Their controls and
  settings remain, but display an unavailable explanation instead of plotting an
  invalid replacement. Their pure algorithms are tested with explicitly labeled
  base-volume fixtures. Obtaining that missing unit would require a separately
  reviewed data-contract change; it is not part of this frontend repair.
- Drawings use UTC time+price, interpolating between observed candle timestamps.
  Off-window points extrapolate with the selected interval; monthly off-window
  extrapolation follows UTC calendar-month boundaries. Stored anchors remain absolute timestamps.
  No missing historical candles are inserted for drawing placement.
- New drawing format is bounded/versioned and local per chain/case-correct pool;
  the previous implementation had no stored format to migrate. Undo history is
  in-memory; drawings (not undo history) survive reload. Storage denial is visible.
- Indicator preferences are component/market-local, as before; they survive
  same-pair timeframe changes but reset on a different pair/remount. Preset reset
  is explicit/confirmed, never a side effect of opening settings.
- Native panes share time coordinates. Native engine owns scroll/zoom; custom
  chart-scale wheel handlers were removed. Fullscreen supports a viewport fallback.
- Tested engine resolution is pinned to Lightweight Charts5.4.0, retaining the
  existing engine rather than replacing it. Browser tooling is a dev dependency.

## Real staging acceptance gate (not satisfied by local fixture tests)

After the pre-deployment commit/inventory/results review and separately approved
preview publication, verify the **exact published SHA** in the staging browser:

- [ ] Real sparse bella response, all available intervals; truthful missing-history
      and indicator warm-up messages. No invented candles.
- [ ] A real existing indexed liquid pair with enough history for EMA/SMA200,
      RSI/MACD/ADX, Volume and all other available studies. Do not insert a listing
      or change DB records to obtain test data.
- [ ] Cross-check reference values from the captured response; record its chain,
      pool, priced mint if supplied, timeframe, bounds, count and source time.
- [ ] Every visible study: enable, disable, settings Apply/Cancel, removal/reset;
      correct separate panels, labels, UTC time and price precision.
- [ ] Every drawing: create/select/body-drag/handle-drag/edit/delete, Undo/Redo,
      canceled/confirmed Clear, same-pair timeframe/reload/pan/zoom/resize,
      different-pair isolation, browser-storage denial.
- [ ] Actual desktop mouse/trackpad and mobile touch/pinch, keyboard/focus,
      short laptop and phone landscape, pane separators, fullscreen/Escape;
      no unwanted document scrolling inside chart gestures; normal scroll outside.
- [ ] Out-of-order pair/timeframe responses, visibility/polling recovery, swaps
      assigned to containing candles and calendar months, no stale-market labels.
- [ ] Preserve transactions/explorers, token summary/right rail, promotions and
      protected widgets; no auth/payment/community/Shield configuration changes.
- [ ] Record console/network failures and all blocked checks as **unverified**.

The pre-deployment report must not claim the new source has been checked in a
staging browser before it is published/deployed. No production/PR merge permitted.
