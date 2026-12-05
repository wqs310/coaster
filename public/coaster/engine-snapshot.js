// Generated from functions/coaster/snapshot.js; SHA-256 b27fe233fb0012104bc9717d1762edd25fa8e380524814440273499f940009b2.
'use strict';
import { calculateHistory } from './engine.js';
import { day } from './engine-dates.js';
import { decimal } from './engine-decimal.js';

function validateSnapshot(snapshot) {
  const required = ['trade_date', 'close_price', 'previous_close', 'ath_price', 'ath_date', 'ath_is_verified',
    'drawdown_pct', 'daily_change_pct', 'recovery_needed_pct', 'days_underwater', 'market_status'];
  if (!snapshot || JSON.stringify(Object.keys(snapshot).sort()) !== JSON.stringify(required.sort())) throw new Error('Invalid snapshot schema');
  day(snapshot.trade_date); day(snapshot.ath_date);
  for (const key of ['close_price', 'ath_price', 'drawdown_pct', 'recovery_needed_pct']) {
    if (typeof snapshot[key] !== 'string') throw new Error('Invalid financial type'); decimal(snapshot[key]);
  }
  const close = decimal(snapshot.close_price), peak = decimal(snapshot.ath_price);
  if (close.lte(0) || peak.lt(close) || snapshot.ath_date > snapshot.trade_date || typeof snapshot.ath_is_verified !== 'boolean'
    || !Number.isSafeInteger(snapshot.days_underwater)
    || snapshot.days_underwater !== (Date.parse(snapshot.trade_date + 'T00:00:00Z') - Date.parse(snapshot.ath_date + 'T00:00:00Z')) / 86400000
    || !decimal(snapshot.drawdown_pct).eq(close.minus(peak).div(peak).times(100))
    || !decimal(snapshot.recovery_needed_pct).eq(peak.minus(close).div(close).times(100))) throw new Error('Corrupt metrics');
  if (snapshot.previous_close === null) {
    if (snapshot.daily_change_pct !== null) throw new Error('Invalid null semantics');
  } else {
    if (typeof snapshot.previous_close !== 'string' || typeof snapshot.daily_change_pct !== 'string'
      || decimal(snapshot.previous_close).lte(0)
      || !decimal(snapshot.daily_change_pct).eq(close.minus(decimal(snapshot.previous_close)).div(decimal(snapshot.previous_close)).times(100))) throw new Error('Corrupt daily change');
  }
  const classification = calculateHistory([{ trade_date: '2000-01-01', close: snapshot.ath_price },
    { trade_date: '2000-01-02', close: snapshot.close_price }], { as_of: '2000-01-02' }).at(-1).market_status;
  if (classification !== snapshot.market_status) throw new Error('Corrupt classification');
  return snapshot;
}

export { validateSnapshot };
