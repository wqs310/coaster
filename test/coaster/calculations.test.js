import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import test from 'node:test';
import engine from '../../functions/coaster/calculations.js';
import decimals from '../../functions/coaster/decimal.js';
import { assertRecord, assertBrowserPlan } from '../../scripts/coaster/assert-contract.mjs';
import * as browser from '../../fixtures/coaster/reference/legacy-plan.mjs';

const { calculateHistory, calculatePlan, peakLabel } = engine;
const { decimal, formatDecimal } = decimals;
const fixtureURL = new URL('../../fixtures/coaster/drawdown-v1.json', import.meta.url);
const fixture = JSON.parse(readFileSync(fixtureURL));
const pin = JSON.parse(readFileSync(new URL('../../fixtures/coaster/reference-manifest.json', import.meta.url)));
const pythonScript = fileURLToPath(new URL('../../scripts/coaster/python-reference.py', import.meta.url));
const prices = close => [{ trade_date: '2026-01-02', close: '100' }, { trade_date: '2026-01-05', close }];
const options = { as_of: '2026-01-05' };
const last = (rows, opts = options) => calculateHistory(rows, opts).at(-1);

test('portable fixture, frozen Python source and legacy browser source retain baseline hashes', () => {
  const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
  assert.equal(digest(fixtureURL), pin.fixture_sha256);
  assert.equal(digest(new URL('../../fixtures/coaster/reference/calculations.py', import.meta.url)), pin.python_calculations_sha256);
  assert.equal(digest(new URL('../../fixtures/coaster/reference/legacy-plan.mjs', import.meta.url)), pin.browser_plan_sha256);
  assert.equal(fixture.schema_version, 1);
});

for (const c of fixture.cases) {
  test(`portable fixture: ${c.id}`, () => {
    const snapshot = last(c.prices, c);
    assert.equal(snapshot.ath_is_verified, c.history_is_complete);
    const plan = calculatePlan(snapshot, c.levels);
    const comparison = { partial: true, tolerance: fixture.decimal_comparison.absolute_tolerance };
    assertRecord(snapshot, c.expected, c.id, comparison);
    assertRecord(plan, c.plan, `${c.id}.plan`, comparison);
    assertBrowserPlan(snapshot, plan, c.levels, c.id);
  });
}

for (const c of fixture.invalid_cases) {
  test(`invalid fixture: ${c.id}`, () => assert.throws(() => calculateHistory(c.prices, options)));
}
for (const [i, levels] of fixture.invalid_thresholds.entries()) {
  test(`invalid fixture thresholds: ${i}`, () => assert.throws(() => calculatePlan(last(prices('90')), levels)));
}

test('boundaries use unrounded price comparisons, including infinitesimal sides', () => {
  const labels = ['PULLBACK', 'CORRECTION', 'BEAR_TERRITORY', 'DEEP_DRAWDOWN', 'SEVERE_DRAWDOWN'];
  const levels = ['5', '10', '20', '30', '40'];
  for (const [i, t] of levels.entries()) {
    const exact = decimal(100).minus(t);
    const at = last(prices(exact.toString()));
    const above = last(prices(exact.plus('0.000000000000000001').toString()));
    const below = last(prices(exact.minus('0.000000000000000001').toString()));
    assert.equal(at.market_status, labels[i]);
    assert.notEqual(above.market_status, labels[i]);
    assert.equal(below.market_status, labels[i]);
    assert.deepEqual(calculatePlan(at, [t]).reached, [t]);
    assert.deepEqual(calculatePlan(above, [t]).reached, []);
    assert.deepEqual(calculatePlan(below, [t]).reached, [t]);
    assert.equal(formatDecimal(at.drawdown_pct), formatDecimal(above.drawdown_pct));
  }
});

test('keeps source decimal text, sorts a copy and resets the peak on equal highs', () => {
  const rows = [
    { trade_date: '2026-01-05', close: '100.000' },
    { trade_date: '2026-01-02', close: '100.00' },
    { trade_date: '2026-01-03', close: '80.0000' },
  ];
  const original = structuredClone(rows);
  const result = calculateHistory(rows, options);
  assert.deepEqual(rows, original);
  assert.equal(result[0].close_price, '100.00');
  assert.equal(result[1].previous_close, '100.00');
  assert.equal(result[2].ath_date, '2026-01-05');
  assert.equal(result[2].ath_price, '100.000');
  assert.equal(result[2].days_underwater, 0);
  assert.equal(peakLabel(result[2]), 'Highest available historical close');
  assert.equal(peakLabel(last(rows, { ...options, history_is_complete: true })), 'All-time closing high');
});

test('calendar days remain correct across DST, leap days, short years and timezone settings', () => {
  const prior = process.env.TZ;
  try {
    for (const zone of ['America/New_York', 'Asia/Tokyo', 'UTC']) {
      process.env.TZ = zone;
      for (const [start, end, days] of [['2026-03-06', '2026-03-09', 3], ['2026-10-30', '2026-11-02', 3],
        ['2024-02-28', '2024-03-01', 2], ['0099-12-31', '0100-01-01', 1], ['0001-01-01', '0001-01-02', 1]]) {
        const s = last([{ trade_date: end, close: '80' }, { trade_date: start, close: '100' }], { as_of: end });
        assert.equal(s.days_underwater, days);
        assert.equal(s.previous_close, '100');
      }
    }
  } finally {
    if (prior === undefined) delete process.env.TZ;
    else process.env.TZ = prior;
  }
});

test('rejects malformed dates, flags, prices and thresholds instead of coercing them', () => {
  for (const value of ['2026-02-29', '2026-04-31', '0000-01-01', '10000-01-01', '2026-1-02',
    '2026-01-02T00:00:00Z', '2026-01-02\n', '2026-00-01', '2026-13-01', new Date(), null]) {
    assert.throws(() => last([{ trade_date: value, close: '100' }]));
  }
  for (const value of [true, false, null, NaN, Infinity, 1.1, Number.MAX_SAFE_INTEGER + 1,
    '', ' ', '0x10', '0b10', 'NaN', 'Infinity', '1,000', {}, [], '-1', '0']) {
    assert.throws(() => last(prices(value)));
  }
  assert.equal(last(prices(90)).close_price, '90');
  for (const history_is_complete of [null, 1, 'false']) {
    assert.throws(() => last(prices('90'), { ...options, history_is_complete }));
  }
  for (const levels of [[true], [1.1], ['10', '1e1'], ['0.0'], ['100.0'], null, '10']) {
    assert.throws(() => calculatePlan(last(prices('90')), levels));
  }
});

test('terminal plans have explicit nulls and first observations have no previous close', () => {
  const s = last([{ trade_date: '2026-01-02', close: '50' }]);
  assert.equal(s.previous_close, null);
  assert.equal(s.daily_change_pct, null);
  for (const plan of [calculatePlan(s, []), calculatePlan(last(prices('10')), ['5'])]) {
    assert.equal(plan.next_threshold, null);
    assert.equal(plan.target_price, null);
    assert.equal(plan.distance_to_threshold_pct, null);
  }
  const plan = calculatePlan(last(prices('90')), ['20.5', '5', '10']);
  assert.deepEqual(plan.reached, ['5', '10']);
  assert.equal(plan.next_threshold, '20.5');
});

test('50-digit half-even arithmetic is isolated from default decimal.js context', () => {
  const require = createRequire(import.meta.url);
  const Decimal = require('../../functions/node_modules/decimal.js');
  const previous = { precision: Decimal.precision, rounding: Decimal.rounding };
  try {
    Decimal.set({ precision: 2, rounding: Decimal.ROUND_DOWN });
    assert.equal(last(prices('90')).recovery_needed_pct,
      '11.111111111111111111111111111111111111111111111111');
    // True half-even ties at the 51st significant digit.
    for (const digit of ['2', '3']) {
      const value = decimal(`1.${'0'.repeat(48)}${digit}5`);
      const expected = `1.${'0'.repeat(48)}${digit === '2' ? '2' : '4'}`;
      assert.equal(value.times(1).toFixed(49), expected);
    }
  } finally { Decimal.set(previous); }
});

test('display uses half-away-from-zero rounding separately from calculation precision', () => {
  for (const [value, expected] of [['1.005', '1.01'], ['-1.005', '-1.01'], ['2.345', '2.35'],
    ['-0.004', '0.00'], ['0', '0.00']]) assert.equal(formatDecimal(value), expected);
});

test('complete synthetic histories and plans match the independently pinned Python engine', () => {
  const cases = fixture.cases.map(c => ({ ...c }));
  for (const t of ['5', '10', '20', '30', '40']) {
    for (const delta of ['-0.000000000000000001', '0', '0.000000000000000001']) {
      cases.push({ id: `boundary-${t}-${delta}`, prices: prices(decimal(100).minus(t).plus(delta).toString()),
        ...options, levels: ['40', '5', '10', '20', '30', '33.333333333333333333'] });
    }
  }
  // Deterministic varied synthetic inputs; no market-data dependency.
  let state = 312031;
  for (let sample = 0; sample < 40; sample++) {
    const rows = [];
    for (let day = 1; day <= 20; day++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      rows.push({ trade_date: `2026-01-${String(day).padStart(2, '0')}`, close: `${1 + state % 1000}.${String(state % 1000000).padStart(6, '0')}` });
    }
    cases.push({ id: `synthetic-${sample}`, prices: rows.reverse(), as_of: '2026-01-31',
      history_is_complete: sample % 2 === 0, levels: ['0.5', '7.25', '20', '33.333333333333333333', '75'] });
  }
  for (const c of fixture.invalid_cases) cases.push({ ...c, ...options });
  for (const [i, levels] of fixture.invalid_thresholds.entries()) {
    cases.push({ id: `invalid-level-${i}`, prices: prices('90'), ...options, levels });
  }
  const inheritedEdge = { id: 'inherited-precision-edge', prices: prices(`90.${'0'.repeat(50)}1`), ...options, levels: ['10'] };
  cases.push(inheritedEdge);
  const result = spawnSync(process.env.PYTHON || 'python3', ['-B', pythonScript], {
    input: JSON.stringify({ cases }), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const expected = JSON.parse(result.stdout);
  assert.equal(expected.length, cases.length);
  for (const [i, c] of cases.entries()) {
    const reference = expected[i];
    assert.equal(reference.id, c.id);
    if (reference.error) {
      assert.throws(() => calculateHistory(c.prices, c).map(s => calculatePlan(s, c.levels)), c.id);
      continue;
    }
    const snapshots = calculateHistory(c.prices, c);
    assert.equal(snapshots.length, reference.snapshots.length);
    for (const [j, s] of snapshots.entries()) {
      assertRecord(s, reference.snapshots[j], `${c.id}[${j}]`);
      const plan = calculatePlan(s, c.levels);
      assertRecord(plan, reference.plans[j], `${c.id}[${j}].plan`);
      if (c.id !== inheritedEdge.id) assertBrowserPlan(s, plan, c.levels, `${c.id}[${j}]`);
    }
  }
  // Existing Python rounds price products at 50 significant digits, while the
  // legacy browser uses unbounded rational decisions. Preserve and expose this
  // pre-existing >50-digit exception; never silently change either reference.
  const s = last(inheritedEdge.prices);
  assert.deepEqual(calculatePlan(s, ['10']).reached, ['10']);
  assert.deepEqual(browser.calculatePlan(s.close_price, s.ath_price, [{ value: '10', enabled: true }]).reached, []);
});
