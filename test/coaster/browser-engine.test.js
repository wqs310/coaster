import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { browserEngineFiles } from '../../scripts/coaster/build-browser-engine.mjs';
import { assertRecord, assertWebsitePlan } from '../../scripts/coaster/assert-contract.mjs';
import * as engine from '../../public/coaster/engine.js';
import * as website from '../../public/coaster/plan.js';
import * as legacy from '../../fixtures/coaster/reference/legacy-plan.mjs';
import Decimal from '../../public/coaster/vendor/decimal.js';
import server from '../../functions/coaster/calculations.js';
import decimals from '../../functions/coaster/decimal.js';
const fixture = JSON.parse(readFileSync(new URL('../../fixtures/coaster/drawdown-v1.json', import.meta.url)));
const prices = close => [{ trade_date: '2026-01-02', close: '100' }, { trade_date: '2026-01-05', close }];
const input = values => values.map(value => ({ value, enabled: true }));
test('browser calculation modules and licensed decimal dependency are reproducible from the pinned source', () => {
  for (const [name, bytes] of browserEngineFiles({ includeCalendar: false })) assert.deepEqual(readFileSync(new URL('../../' + name, import.meta.url)), bytes, name);
});
test('portable browser histories and plans preserve Python dates, flags, nulls and exact decimal fields', () => {
  const cases = [...fixture.cases, { id: 'precision-above', as_of: '2026-01-05', prices: prices('90.' + '0'.repeat(50) + '1'), levels: ['10', '33.333333333333333333333333333333333333333333333333333333333333'] },
    { id: 'precision-below', as_of: '2026-01-05', prices: prices('89.' + '9'.repeat(51)), levels: ['10', '20'] }];
  cases.push(...fixture.invalid_cases.map(c => ({ ...c, levels: ['10'], as_of: '2026-01-05' })));
  cases.push(...fixture.invalid_thresholds.map((levels, i) => ({ id: 'invalid-browser-level-' + i, prices: prices('90'), as_of: '2026-01-05', levels })));
  const reference = spawnSync(process.env.PYTHON || 'python3', ['-B', fileURLToPath(new URL('../../scripts/coaster/python-reference.py', import.meta.url))],
    { input: JSON.stringify({ cases }), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  assert.equal(reference.status, 0, reference.stderr);
  JSON.parse(reference.stdout).forEach((expected, i) => {
    if (expected.error) {
      assert.throws(() => engine.calculateHistory(cases[i].prices, cases[i]).map(row => engine.calculatePlan(row, cases[i].levels)), cases[i].id);
      return;
    }
    const rows = engine.calculateHistory(cases[i].prices, cases[i]);
    assert.equal(rows.length, expected.snapshots.length);
    rows.forEach((row, j) => {
      assertRecord(row, expected.snapshots[j], cases[i].id);
      assertRecord(engine.calculatePlan(row, cases[i].levels), expected.plans[j], cases[i].id);
      assertWebsitePlan(row, expected.plans[j], cases[i].levels, cases[i].id);
    });
  });
});
test('production browser resolves the >50-digit boundary in favor of the Python contract while retaining the legacy reference', () => {
  const close = '90.' + '0'.repeat(50) + '1';
  assert.deepEqual(website.calculatePlan(close, '100', input(['10'])).reached, ['10']);
  assert.deepEqual(legacy.calculatePlan(close, '100', input(['10'])).reached, []);
  assert.equal(website.formatNumber('1.005'), '1.01'); assert.equal(website.formatNumber('-1.005'), '−1.01');
});
test('website preserves saved level identities, disabled/empty plans and explicit terminal nulls', () => {
  const levels = input(['0.00000001', '10', '20']); levels[1].enabled = false;
  const plan = website.calculatePlan('90', '100', levels);
  assert.deepEqual(plan.reached, ['0.00000001']); assert.equal(plan.nextThreshold, '20');
  const storage = new Map(), adapter = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  website.savePlan(adapter, levels); assert.deepEqual(website.loadPlan(adapter).levels, levels);
  for (const selected of [[], input(['5'])]) {
    const terminal = website.calculatePlan('10', '100', selected);
    for (const key of ['nextThreshold', 'targetPrice', 'distance']) assert.equal(terminal[key], null);
  }
});
test('website rejects non-persistable levels early and keeps exact input digits within its existing limits', () => {
  const level = '33.' + '3'.repeat(100); assert.equal(website.normalizeLevel(level), level);
  assert.throws(() => website.normalizeLevel('1e-199'), /supported range/);
  assert.equal(website.normalizeLevel('1e-198').length, 200);
  assert.throws(() => website.decimal('1e201'));
  assert.throws(() => website.decimal('1'.repeat(201)));
  for (const [close, peak, values] of [['1e-200', '1e-200', ['99.' + '9'.repeat(150)]], ['1e200', '1e200', ['1e-198']],
    ['1e200', '1e200', ['5']]]) {
    const snapshot = { close_price: close, ath_price: peak };
    assertWebsitePlan(snapshot, server.calculatePlan(snapshot, values), values, 'extreme supported input');
  }
});
test('browser calculation precision is isolated from decimal.js defaults', () => {
  const previous = { precision: Decimal.precision, rounding: Decimal.rounding };
  try {
    Decimal.set({ precision: 3, rounding: Decimal.ROUND_UP });
    const row = engine.calculateHistory(prices('90.' + '0'.repeat(50) + '1'), { as_of: '2026-01-05' }).at(-1);
    assertRecord(engine.calculatePlan(row, ['10', '33.333333333333333333333']), server.calculatePlan(row, ['10', '33.333333333333333333333']), 'isolated context');
    const actual = website.calculatePlan('93', '100', input(['10']));
    assert.ok(decimals.decimal(actual.distance.n.toString()).div(actual.distance.d.toString()).eq(server.calculatePlan({ close_price: '93', ath_price: '100' }, ['10']).distance_to_threshold_pct));
  } finally { Decimal.set(previous); }
});
