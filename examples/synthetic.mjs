import engine from '../functions/coaster/calculations.js';
import { rebuildAnalytics } from '../public/coaster/engine-history.js';
// Entirely fictional observations: no provider retrieval or actual market prices.
const prices = ['100', '84', '86', '100'].map((close, i) => ({ trade_date: `2026-01-0${i + 2}`, close }));
const history = engine.calculateHistory(prices, { as_of: '2026-01-05' });
console.log(JSON.stringify({ synthetic: true, latest: history.at(-1), recovery: rebuildAnalytics(prices).events }, null, 2));
