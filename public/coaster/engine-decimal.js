// Generated from functions/coaster/decimal.js; SHA-256 df336df5f45baa32dd38c077fbfe2d457e4a499ad2263160d8bb786f92bac5f6.
// Run npm run build:coaster-engine after reviewing calculation changes.
'use strict';

import Decimal from './vendor/decimal.js';

// Never change decimal.js's global context: StockView shares this runtime.
const CalculationDecimal = Decimal.clone({
  precision: 50,
  rounding: Decimal.ROUND_HALF_EVEN,
  minE: -1000048,
  maxE: 999999,
});
const DECIMAL_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/** Prices and percentages cross JSON/storage boundaries as decimal strings.
 * Safe integer Numbers are supported like Python ints; fractional Numbers,
 * booleans, nulls and already-rounded unsafe integers are rejected.
 */
function decimal(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  if (typeof value !== 'string' || !DECIMAL_TEXT.test(value.trim())) {
    throw new TypeError('Expected a finite decimal string or safe integer');
  }
  const result = new CalculationDecimal(value.trim());
  if (!result.isFinite()) throw new RangeError('Decimal is outside the supported range');
  return result;
}

function decimalString(value) {
  if (!value.isFinite()) throw new RangeError('Nonfinite calculation result');
  return value.toString();
}

/** Display-only rounding. Never use this output in calculation decisions. */
function formatDecimal(value, places = 2) {
  if (!Number.isSafeInteger(places) || places < 0 || places > 100) {
    throw new RangeError('Invalid display precision');
  }
  const result = decimal(value).toDecimalPlaces(places, Decimal.ROUND_HALF_UP);
  return (result.isZero() ? result.abs() : result).toFixed(places);
}

export { decimal, decimalString, formatDecimal };
