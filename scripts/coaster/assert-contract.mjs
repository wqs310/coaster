import assert from 'node:assert/strict';
import decimals from '../../functions/coaster/decimal.js';
import * as browser from '../../fixtures/coaster/reference/legacy-plan.mjs';
import * as website from '../../public/coaster/plan.js';

const { decimal } = decimals;
const NUMERIC = new Set(['close_price', 'previous_close', 'ath_price', 'drawdown_pct',
  'daily_change_pct', 'recovery_needed_pct', 'next_threshold', 'target_price', 'distance_to_threshold_pct']);
const DIVISIONS = new Set(['drawdown_pct', 'daily_change_pct', 'recovery_needed_pct', 'distance_to_threshold_pct']);

/** Fixture expectations are partial; differential records must be exhaustive.
 * Differential decimals must be numerically identical, not merely within the
 * portable fixture's tolerance. Lexical exponent/trailing-zero style may differ.
 */
export function assertRecord(actual, expected, label, { partial = false, tolerance = null } = {}) {
  if (!partial) assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), `${label}: keys`);
  for (const [key, value] of Object.entries(expected)) {
    const message = `${label}.${key}`;
    if (value === null) assert.equal(actual[key], null, message);
    else if (key === 'reached') {
      assert.equal(actual[key].length, value.length, message);
      value.forEach((level, i) => assert.ok(decimal(actual[key][i]).eq(decimal(level)), message));
    } else if (NUMERIC.has(key)) {
      assert.equal(typeof actual[key], 'string', message);
      const a = decimal(actual[key]), b = decimal(value);
      assert.ok(tolerance && DIVISIONS.has(key) ? a.minus(b).abs().lte(tolerance) : a.eq(b), message);
    } else assert.deepEqual(actual[key], value, message);
  }
}

export function assertBrowserPlan(snapshot, server, levels, label) {
  const plan = browser.calculatePlan(snapshot.close_price, snapshot.ath_price,
    levels.map(value => ({ value: String(value), enabled: true })));
  assert.equal(plan.state, server.state, `${label}: browser state`);
  assert.deepEqual(plan.reached, server.reached, `${label}: browser reached`);
  assert.equal(plan.nextThreshold ?? null, server.next_threshold, `${label}: browser next`);
  if (server.state === 'NEXT_LEVEL') {
    const target = decimal(plan.targetPrice.n.toString()).div(plan.targetPrice.d.toString());
    const distance = decimal(plan.distance.n.toString()).div(plan.distance.d.toString());
    assert.ok(target.eq(decimal(server.target_price)), `${label}: browser target`);
    assert.ok(distance.minus(server.distance_to_threshold_pct).abs().lte('1e-40'), `${label}: browser distance`);
  }
}

/** Production browser adapter must match the contract exactly, without tolerance. */
export function assertWebsitePlan(snapshot, server, levels, label) {
  const plan = website.calculatePlan(snapshot.close_price, snapshot.ath_price,
    levels.map(value => ({ value: String(value), enabled: true })));
  assert.equal(plan.state, server.state, label + ': website state');
  assert.deepEqual(plan.reached.map(v => decimal(v).toString()), server.reached.map(v => decimal(v).toString()), label + ': website reached');
  for (const [key, expected] of [['nextThreshold', server.next_threshold], ['targetPrice', server.target_price], ['distance', server.distance_to_threshold_pct]]) {
    if (expected === null) assert.equal(plan[key], null, label + ': website ' + key);
    else {
      const actual = key === 'nextThreshold' ? decimal(plan[key]) : decimal(plan[key].n.toString()).div(plan[key].d.toString());
      assert.ok(actual.eq(decimal(expected)), label + ': website ' + key);
    }
  }
}
