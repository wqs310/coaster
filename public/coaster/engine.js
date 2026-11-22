// Generated from functions/coaster/calculations.js; SHA-256 1e6fad05db29a4ed0694fd0244e8dcd8ee5ca1767220be448e2c4e176b578626.
// Run npm run build:coaster-engine after reviewing calculation changes.
'use strict';

import { decimal, decimalString } from './engine-decimal.js';

const DEFAULT_THRESHOLDS = Object.freeze(['5', '10', '15', '20', '25', '30', '40']);
const CLASSIFICATIONS = Object.freeze([
  [5, 'NEAR_PEAK'], [10, 'PULLBACK'], [20, 'CORRECTION'],
  [30, 'BEAR_TERRITORY'], [40, 'DEEP_DRAWDOWN'],
]);

/** Parse an exchange-local calendar date without local timezone conversion. */
function calendarDay(value) {
  if (typeof value !== 'string' || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError('Expected an ISO exchange-local date');
  }
  const [year, month, day] = value.split('-').map(Number);
  const instant = new Date(0);
  instant.setUTCFullYear(year, month - 1, day);
  if (year < 1 || year > 9999 || instant.getUTCFullYear() !== year
      || instant.getUTCMonth() !== month - 1 || instant.getUTCDate() !== day) {
    throw new RangeError('Invalid calendar date');
  }
  return instant.getTime() / 86400000;
}

function thresholds(values) {
  if (values == null || typeof values === 'string' || typeof values[Symbol.iterator] !== 'function') {
    throw new TypeError('Expected threshold values');
  }
  const levels = Array.from(values, decimal).sort((a, b) => a.comparedTo(b));
  if (levels.some((v, i) => v.lte(0) || v.gte(100) || (i > 0 && v.eq(levels[i - 1])))) {
    throw new RangeError('Thresholds must be unique and strictly between 0 and 100');
  }
  return levels;
}

/**
 * Pure reconstruction over observed closes. No provider, persistence, clock,
 * market calendar or inferred missing sessions. Decimal expression order mirrors
 * the frozen Python reference, including its 50-digit half-even operation context.
 * @param {Iterable<{trade_date: string, close: string|number}>} prices
 * @param {{as_of: string, history_is_complete?: boolean}} options
 * @returns {Array<object>} Complete snapshots with decimal-string metrics.
 */
function calculateHistory(prices, { as_of, history_is_complete = false } = {}) {
  const today = calendarDay(as_of);
  if (typeof history_is_complete !== 'boolean') throw new TypeError('Expected boolean coverage flag');
  if (prices == null || typeof prices === 'string' || typeof prices[Symbol.iterator] !== 'function') {
    throw new TypeError('Expected daily closes');
  }
  const rows = Array.from(prices, row => {
    if (!row || typeof row !== 'object') throw new TypeError('Invalid daily close');
    const day = calendarDay(row.trade_date);
    const close = decimal(row.close);
    if (close.lte(0)) throw new RangeError('Close must be positive');
    return { date: row.trade_date, day, close,
      // Preserve the incoming decimal price text, including trailing precision.
      text: typeof row.close === 'string' ? row.close.trim() : String(row.close) };
  }).sort((a, b) => a.day - b.day);
  if (!rows.length) throw new RangeError('At least one valid close is required');
  if (rows.some((r, i) => i > 0 && r.day === rows[i - 1].day)) throw new RangeError('Duplicate trading date');
  if (rows[rows.length - 1].day > today) throw new RangeError('Future trading date');

  let peak = rows[0];
  let previous = null;
  return rows.map(row => {
    if (row.close.gte(peak.close)) peak = row;
    let status = 'AT_ATH';
    if (row.close.lt(peak.close)) {
      status = 'SEVERE_DRAWDOWN';
      for (const [bound, label] of CLASSIFICATIONS) {
        if (peak.close.minus(row.close).times(100).lt(peak.close.times(bound))) {
          status = label;
          break;
        }
      }
    }
    const snapshot = {
      trade_date: row.date,
      close_price: row.text,
      previous_close: previous === null ? null : previous.text,
      ath_price: peak.text,
      ath_date: peak.date,
      ath_is_verified: history_is_complete,
      drawdown_pct: decimalString(row.close.minus(peak.close).div(peak.close).times(100)),
      daily_change_pct: previous === null ? null
        : decimalString(row.close.minus(previous.close).div(previous.close).times(100)),
      recovery_needed_pct: decimalString(peak.close.minus(row.close).div(row.close).times(100)),
      days_underwater: row.day - peak.day,
      market_status: status,
    };
    previous = row;
    return snapshot;
  });
}

/** Threshold decisions compare prices, never rounded drawdown/display values. */
function calculatePlan(snapshot, values = DEFAULT_THRESHOLDS) {
  const configured = thresholds(values);
  const close = decimal(snapshot.close_price), peak = decimal(snapshot.ath_price);
  if (close.lte(0) || peak.lte(0) || close.gt(peak)) throw new RangeError('Invalid snapshot prices');
  const reached = configured.filter(t => close.times(100).lte(peak.times(decimal(100).minus(t))));
  const remaining = configured.filter(t => !reached.includes(t));
  const plan = {
    state: !configured.length ? 'NO_LEVELS' : !remaining.length ? 'ALL_LEVELS_REACHED' : 'NEXT_LEVEL',
    reached: reached.map(decimalString),
    next_threshold: null,
    target_price: null,
    distance_to_threshold_pct: null,
  };
  if (remaining.length) {
    const target = peak.times(decimal(100).minus(remaining[0])).div(100);
    plan.next_threshold = decimalString(remaining[0]);
    plan.target_price = decimalString(target);
    plan.distance_to_threshold_pct = decimalString(close.minus(target).div(close).times(100));
  }
  return plan;
}

function peakLabel(snapshot) {
  return snapshot.ath_is_verified ? 'All-time closing high' : 'Highest available historical close';
}

export { DEFAULT_THRESHOLDS, calculateHistory, calculatePlan, peakLabel };
