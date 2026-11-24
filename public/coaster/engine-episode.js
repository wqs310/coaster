// Generated from functions/coaster/drawdown-episode.js; SHA-256 f55d1ccd2f779b5e51b9dbc3db341eb5de847c653767f719b6fa8d0bdf3fc0ef.
'use strict';
import { calculatePlan } from './engine.js';
import { decimal, decimalString } from './engine-decimal.js';
import { day } from './engine-dates.js';

// Only new closing lows since the latest peak are needed to answer first-hit
// dates for arbitrary custom thresholds. Full price history stays private.
function summarizeEpisode(snapshots) {
  if (!snapshots.length) return null;
  const latest = snapshots.at(-1), records = [];
  let low = decimal(latest.ath_price);
  for (const row of snapshots) {
    if (row.trade_date <= latest.ath_date) continue;
    const close = decimal(row.close_price);
    if (close.lt(low)) {
      records.push({ trade_date: row.trade_date, close_price: row.close_price });
      low = close;
    }
  }
  return validateEpisode({ peak_date: latest.ath_date, record_lows: records }, latest);
}

function validateEpisode(episode, snapshot) {
  const exact = (value, names) => value && !Array.isArray(value)
    && JSON.stringify(Object.keys(value).sort()) === JSON.stringify(names.sort());
  if (!exact(episode, ['peak_date', 'record_lows']) || !Array.isArray(episode.record_lows)
    || episode.record_lows.length > 20000 || episode.peak_date !== snapshot.ath_date) throw new Error('Invalid drawdown episode');
  day(episode.peak_date); day(snapshot.trade_date);
  const peak = decimal(snapshot.ath_price), close = decimal(snapshot.close_price);
  if (peak.lte(0) || close.lte(0) || close.gt(peak) || episode.peak_date > snapshot.trade_date) throw new Error('Invalid episode prices');
  let previousDate = episode.peak_date, previousClose = peak;
  for (const point of episode.record_lows) {
    if (!exact(point, ['trade_date', 'close_price']) || typeof point.close_price !== 'string') throw new Error('Invalid episode record');
    day(point.trade_date);
    const value = decimal(point.close_price);
    if (point.trade_date <= previousDate || point.trade_date > snapshot.trade_date
      || value.lte(0) || value.gte(previousClose)
      || (point.trade_date === snapshot.trade_date && !value.eq(close))) throw new Error('Invalid episode record order');
    previousDate = point.trade_date; previousClose = value;
  }
  if ((close.eq(peak) && episode.record_lows.length) || (close.lt(peak) && (!episode.record_lows.length || previousClose.gt(close)))) throw new Error('Episode does not cover the current close');
  return episode;
}

function calculateEpisodePlan(snapshot, episode, values) {
  validateEpisode(episode, snapshot);
  if (values == null || typeof values === 'string' || typeof values[Symbol.iterator] !== 'function') throw new TypeError('Expected threshold values');
  const levels = Array.from(values), current = calculatePlan(snapshot, levels);
  const low = episode.record_lows.at(-1)?.close_price || snapshot.ath_price;
  const reached = calculatePlan({ close_price: low, ath_price: snapshot.ath_price }, levels);
  if (!episode.record_lows.length) {
    reached.reached = [];
    reached.next_threshold = levels.length ? decimalString(levels.map(decimal).sort((a, b) => a.comparedTo(b))[0]) : null;
    reached.state = levels.length ? 'NEXT_LEVEL' : 'NO_LEVELS';
  }
  const dates = {};
  for (const level of reached.reached) {
    dates[level] = episode.record_lows.find(point => calculatePlan({ close_price: point.close_price, ath_price: snapshot.ath_price }, [level]).reached.length)?.trade_date;
  }
  const target = reached.next_threshold === null ? null : decimal(snapshot.ath_price).times(decimal(100).minus(reached.next_threshold)).div(100);
  const distance = target === null ? null : decimal(snapshot.close_price).minus(target).div(snapshot.close_price).times(100);
  return { ...reached,
    target_price: target === null ? null : decimalString(target),
    distance_to_threshold_pct: distance === null ? null : decimalString(distance),
    currently_reached: episode.record_lows.length ? current.reached : [],
    previously_reached: reached.reached.filter(level => !current.reached.includes(level)),
    reached_on: dates };
}

export { summarizeEpisode, validateEpisode, calculateEpisodePlan };
