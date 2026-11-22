'use strict';

const REQUIRED = Object.freeze(['instrument_id', 'display_symbol', 'display_name',
  'instrument_type', 'region', 'currency', 'timezone', 'unit', 'price_basis']);
const OPTIONAL = Object.freeze(['exchange', 'calendar', 'provider_name', 'provider_symbol', 'history_start_date']);
const DEFAULT_PRIMARY_INSTRUMENT = 'spy';
const REFERENCE_POPULAR_TICKERS = Object.freeze(['spy', 'qqq', 'voo', 'iwm', 'dia', 'vti', 'aapl', 'msft', 'nvda']);

function normalizeTicker(value) {
  if (typeof value !== 'string') throw new TypeError('Invalid ticker');
  const result = value.trim().toLowerCase();
  if (!/^[a-z0-9^][a-z0-9.^=-]{0,23}$/.test(result)) throw new RangeError('Invalid ticker');
  return result;
}

function validateInstrument(instrument) {
  if (!instrument || typeof instrument !== 'object'
      || normalizeTicker(instrument.instrument_id) !== instrument.instrument_id) {
    throw new TypeError('Instrument ID must be canonical lowercase');
  }
  for (const name of ['display_symbol', 'display_name', 'region', 'currency', 'timezone', 'unit']) {
    if (typeof instrument[name] !== 'string' || !instrument[name].trim()) throw new TypeError('Missing instrument identity');
  }
  // Intl uses the runtime's IANA database. Offset-only identifiers are not IANA
  // zone keys and are rejected even on runtimes that accept them in Intl.
  if (/^[+-]/.test(instrument.timezone)) throw new RangeError('Expected an IANA timezone');
  new Intl.DateTimeFormat('en', { timeZone: instrument.timezone });
  const basis = instrument.instrument_type === 'INDEX' ? 'PRICE_INDEX_CLOSE' : 'SPLIT_ADJUSTED_CLOSE';
  if (!['ETF', 'STOCK', 'INDEX'].includes(instrument.instrument_type) || instrument.price_basis !== basis) {
    throw new RangeError('Unsupported instrument or price basis');
  }
  if (instrument.history_is_complete !== false) throw new RangeError('Lifetime coverage certification is not implemented');
  return instrument;
}

/** Construct immutable metadata with Python's required/optional field defaults.
 * Presets describe identity only, never provider availability or display rights.
 */
function createInstrument(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Expected instrument metadata');
  const allowed = [...REQUIRED, ...OPTIONAL, 'history_is_complete'];
  if (Object.keys(values).some(key => !allowed.includes(key)) || REQUIRED.some(key => !Object.hasOwn(values, key))) {
    throw new TypeError('Unknown or missing instrument field');
  }
  const result = { ...Object.fromEntries(OPTIONAL.map(key => [key, null])), history_is_complete: false, ...values };
  return Object.freeze(validateInstrument(result));
}

function index(id, symbol, name, region, currency, timezone) {
  return createInstrument({ instrument_id: id, display_symbol: symbol, display_name: name,
    instrument_type: 'INDEX', region, currency, timezone, unit: 'POINTS', price_basis: 'PRICE_INDEX_CLOSE' });
}

function usSecurity(symbol, name, kind = 'ETF') {
  return createInstrument({ instrument_id: symbol.toLowerCase(), display_symbol: symbol,
    display_name: name, instrument_type: kind, region: 'US', currency: 'USD',
    timezone: 'America/New_York', unit: 'USD', price_basis: 'SPLIT_ADJUSTED_CLOSE' });
}

const REFERENCE_INSTRUMENTS = Object.freeze([
  index('spx', 'SPX', 'S&P 500', 'US', 'USD', 'America/New_York'),
  usSecurity('SPY', 'SPDR S&P 500 ETF Trust'),
  index('ndx', 'NDX', 'Nasdaq 100', 'US', 'USD', 'America/New_York'),
  usSecurity('QQQ', 'Invesco QQQ'),
  index('csi300', '000300', 'CSI 300', 'China', 'CNY', 'Asia/Shanghai'),
  index('shanghai', '000001', 'Shanghai Composite', 'China', 'CNY', 'Asia/Shanghai'),
  index('chinext', '399006', 'ChiNext', 'China', 'CNY', 'Asia/Shanghai'),
  index('star50', '000688', 'STAR 50', 'China', 'CNY', 'Asia/Shanghai'),
  index('hsi', 'HSI', 'Hang Seng', 'Hong Kong', 'HKD', 'Asia/Hong_Kong'),
  index('hstech', 'HSTECH', 'Hang Seng TECH', 'Hong Kong', 'HKD', 'Asia/Hong_Kong'),
  usSecurity('VOO', 'Vanguard S&P 500 ETF'),
  usSecurity('IWM', 'iShares Russell 2000 ETF'),
  usSecurity('DIA', 'SPDR Dow Jones Industrial Average ETF Trust'),
  usSecurity('VTI', 'Vanguard Total Stock Market ETF'),
  usSecurity('AAPL', 'Apple', 'STOCK'),
  usSecurity('MSFT', 'Microsoft', 'STOCK'),
  usSecurity('NVDA', 'NVIDIA', 'STOCK'),
]);

// The frozen migration catalog remains available to explicit offline reference
// tools. The website and active configuration use only the selected catalog.
const selected = ['spy', 'qqq', 'iwm', 'vti', 'aapl', 'msft', 'nvda', 'meta', 'googl', 'tsla', 'amzn',
  'csi300', 'shanghai', 'hsi', 'hstech'];
const identities = new Map([...REFERENCE_INSTRUMENTS,
  usSecurity('META', 'Meta Platforms', 'STOCK'),
  usSecurity('GOOGL', 'Alphabet Class A', 'STOCK'),
  usSecurity('TSLA', 'Tesla', 'STOCK'),
  usSecurity('AMZN', 'Amazon', 'STOCK'),
].map(instrument => [instrument.instrument_id, instrument]));
const INSTRUMENTS = Object.freeze(selected.map(id => identities.get(id)));
// VTI is visible by request while awaiting data; other pending choices stay hidden.
const POPULAR_TICKERS = Object.freeze([
  'spy', 'qqq', 'iwm', 'vti',
  // 'aapl', 'msft', 'nvda', 'meta', 'googl', 'tsla', 'amzn',
  // 'csi300', 'shanghai', 'hsi', 'hstech',
]);
const RETIRED_TICKERS = Object.freeze(REFERENCE_INSTRUMENTS.filter(i => !selected.includes(i.instrument_id)).map(i => i.instrument_id));

module.exports = { DEFAULT_PRIMARY_INSTRUMENT, POPULAR_TICKERS, INSTRUMENTS,
  REFERENCE_INSTRUMENTS, REFERENCE_POPULAR_TICKERS, RETIRED_TICKERS,
  normalizeTicker, validateInstrument, createInstrument };
