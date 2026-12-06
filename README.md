# Coaster

A calculation-first drawdown engine for caller-supplied daily closes, with matching
Node and browser modules and synthetic regression tests. No live data feed,
production dashboard, database, credentials or market-data redistribution is included.

## Install and validate

Use Node 22+ and Python 3.10+ (standard library only):

```sh
npm ci --prefix functions --ignore-scripts --no-audit
npm test
npm run check:coaster-engine
npm run example
```

Tests run offline after installation. `decimal.js` 10.6.0 is the only external
package. The package is private to npm to prevent accidental registry publication;
that setting does not prevent GitHub use. Install dependencies under `functions/`
so the CommonJS source and browser generator resolve the pinned distribution.

## API

```js
import engine from './functions/coaster/calculations.js';
const history = engine.calculateHistory([
  { trade_date: '2026-01-02', close: '100' },
  { trade_date: '2026-01-05', close: '84' },
], { as_of: '2026-01-05', history_is_complete: false });
const plan = engine.calculatePlan(history.at(-1), ['5', '10', '20']);
```

All example observations are fictional. Outputs include decimal strings for close,
peak, drawdown, change and recovery. Threshold decisions use unrounded prices;
calculations use 50 significant digits with half-even rounding and display uses
half-away-from-zero. Equal peaks update peak dating. The caller must independently
justify `history_is_complete`; a highest available close is not a certified lifetime
high. Missing market sessions are not invented. `drawdown-episode.js` retains
previous milestone crossings until recovery. `engine-history.js` reconstructs
observed-session decline/recovery events.

Browser imports use `public/coaster/engine.js`, `engine-episode.js` and
`engine-history.js`. `plan.js` adds persisted plan formatting. Generated ESM files
come from the same authoritative Node calculation sources. Run
`npm run build:coaster-engine` after edits, then verify parity. Do not edit generated
math or implement a second calculation engine. Tests compare synthetic cases with
frozen original Python code, including a documented greater-than-50-digit legacy
browser boundary.

The pure date/calendar validator accepts caller-supplied sessions. No compiled
exchange calendar is shipped, and no live-feed integration is supported here.
Instrument metadata does not establish availability or data rights. Any future
synthetic dashboard is separate work. See THIRD_PARTY_NOTICES.md for attribution.
