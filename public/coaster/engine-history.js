// Generated from scripts/coaster/yahoo-history-analytics.mjs.
import * as engine from './engine.js';
import * as episodes from './engine-episode.js';
import * as decimals from './engine-decimal.js';
import * as snapshots from './engine-snapshot.js';
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
export function rebuildAnalytics(prices) {
  const history = engine.calculateHistory(prices, { as_of: prices.at(-1).trade_date, history_is_complete: false });
  const events = []; let active = null, peakIndex = 0;
  for (let index = 0; index < history.length; index++) {
    const row = history[index]; snapshots.validateSnapshot(row);
    if (decimals.decimal(row.drawdown_pct).isZero()) {
      if (active) {
        events.push({ ...active, recovery_date: row.trade_date, duration_calendar_days: days(active.peak_date, row.trade_date),
          duration_trading_sessions: index - active.peak_index, recovery_calendar_days: days(active.trough_date, row.trade_date),
          recovery_trading_sessions: index - active.trough_index }); active = null;
      }
      peakIndex = index; continue;
    }
    if (!active) active = { peak_date: row.ath_date, peak_price: row.ath_price, peak_index: peakIndex,
      first_underwater_date: row.trade_date, trough_date: row.trade_date, trough_price: row.close_price,
      trough_index: index, maximum_drawdown_pct: row.drawdown_pct };
    if (decimals.decimal(row.drawdown_pct).lt(active.maximum_drawdown_pct)) Object.assign(active, {
      trough_date: row.trade_date, trough_price: row.close_price, trough_index: index, maximum_drawdown_pct: row.drawdown_pct });
  }
  if (active) events.push({ ...active, recovery_date: null, duration_calendar_days: days(active.peak_date, history.at(-1).trade_date),
    duration_trading_sessions: history.length - 1 - active.peak_index, recovery_calendar_days: null, recovery_trading_sessions: null });
  for (const event of events) Object.assign(event, { decline_calendar_days: days(event.peak_date, event.trough_date),
    decline_trading_sessions: event.trough_index - event.peak_index });
  let worst = null;
  for (const event of events) if (!worst || decimals.decimal(event.maximum_drawdown_pct).lt(worst.maximum_drawdown_pct)) worst = event;
  const latest = history.at(-1), episode = episodes.summarizeEpisode(history);
  return { history, events, summary: { latest, historical_event_count: events.length, maximum_drawdown: worst,
    latest_drawdown_episode: episode, latest_plan: engine.calculatePlan(latest),
    latest_episode_plan: episodes.calculateEpisodePlan(latest, episode, engine.DEFAULT_THRESHOLDS),
    peak_label: engine.peakLabel(latest), trading_durations_are_observed_sessions: true } };
}
