import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import catalog from '../../functions/coaster/instruments.js';

const { INSTRUMENTS, POPULAR_TICKERS, DEFAULT_PRIMARY_INSTRUMENT, createInstrument, normalizeTicker } = catalog;
const custom = { instrument_id: 'brk.b', display_symbol: 'BRK.B', display_name: 'Custom stock',
  instrument_type: 'STOCK', region: 'US', currency: 'USD', timezone: 'America/New_York',
  unit: 'USD', price_basis: 'SPLIT_ADJUSTED_CLOSE' };

test('all preset identities match the frozen Python catalog with no provider availability claims', () => {
  const tickers = [' SPY ', 'QQQ', 'brk.b', '^GSPC', 'foo=bar', '000300', 'a'.repeat(24),
    'a'.repeat(25), '', ' ', '.spy', 'a/b', 'a?b', 'a b', 'é', null, 123, true];
  const instruments = [custom, { ...custom, instrument_id: 'BRK.B' }, { ...custom, timezone: 'Invalid/Zone' },
    { ...custom, history_is_complete: true }, { ...custom, history_is_complete: 0 },
    { ...custom, display_name: ' ' }, { ...custom, instrument_type: 'CRYPTO' },
    { ...custom, price_basis: 'PRICE_INDEX_CLOSE' }, { ...custom, unknown_field: true },
    { ...custom, instrument_type: 'INDEX', price_basis: 'PRICE_INDEX_CLOSE', unit: 'POINTS' }];
  const script = fileURLToPath(new URL('../../scripts/coaster/python-reference.py', import.meta.url));
  const result = spawnSync(process.env.PYTHON || 'python3', ['-B', script, '--catalog'], {
    input: JSON.stringify({ tickers, instruments }), encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const expected = JSON.parse(result.stdout);
  assert.deepEqual(INSTRUMENTS, expected.instruments);
  assert.deepEqual(POPULAR_TICKERS, expected.popular);
  assert.equal(DEFAULT_PRIMARY_INSTRUMENT, expected.default);
  for (const [i, value] of tickers.entries()) {
    if (expected.normalized[i] === null) assert.throws(() => normalizeTicker(value));
    else assert.equal(normalizeTicker(value), expected.normalized[i]);
  }
  for (const [i, value] of instruments.entries()) {
    if (expected.validated[i] === null) assert.throws(() => createInstrument(value));
    else assert.deepEqual(createInstrument(value), expected.validated[i]);
  }
});

test('catalog and custom identities remain immutable and do not certify lifetime coverage', () => {
  assert.equal(new Set(INSTRUMENTS.map(i => i.instrument_id)).size, INSTRUMENTS.length);
  assert.ok(['spy', 'qqq', 'voo', 'iwm', 'dia'].every(id => INSTRUMENTS.some(i => i.instrument_id === id)));
  assert.ok(INSTRUMENTS.every(i => i.provider_symbol === null && i.history_is_complete === false));
  assert.throws(() => { INSTRUMENTS[0].display_name = 'changed'; });
  assert.throws(() => { INSTRUMENTS.push(custom); });
  const created = createInstrument(custom);
  assert.notEqual(created, custom);
  assert.equal(created.provider_symbol, null);
  assert.throws(() => createInstrument({ ...custom, timezone: '+05:00' }));
});
