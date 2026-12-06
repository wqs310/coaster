import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw new Error('Calculation module shape changed; review the browser export before rebuilding');
  return source.replace(from, to);
}
export function browserEngineFiles({ includeCalendar = true } = {}) {
  const dependency = path.join(root, 'functions/node_modules/decimal.js');
  if (JSON.parse(readFileSync(path.join(dependency, 'package.json'))).version !== '10.6.0') throw new Error('Expected pinned decimal.js 10.6.0');
  const files = new Map();
  for (const [sourcePath, destination, from, to, exports] of [
    ['functions/coaster/decimal.js', 'public/coaster/engine-decimal.js', "const Decimal = require('decimal.js');", "import Decimal from './vendor/decimal.js';", '{ decimal, decimalString, formatDecimal }'],
    ['functions/coaster/calculations.js', 'public/coaster/engine.js', "const { decimal, decimalString } = require('./decimal');", "import { decimal, decimalString } from './engine-decimal.js';", '{ DEFAULT_THRESHOLDS, calculateHistory, calculatePlan, peakLabel }'],
  ]) {
    const original = readFileSync(path.join(root, sourcePath), 'utf8');
    const digest = createHash('sha256').update(original).digest('hex');
    const converted = replaceOnce(replaceOnce(original, from, to), 'module.exports = ' + exports + ';', 'export ' + exports + ';');
    files.set(destination, Buffer.from(`// Generated from ${sourcePath}; SHA-256 ${digest}.\n// Run npm run build:coaster-engine after reviewing calculation changes.\n` + converted));
  }
  // Byte-for-byte copies of the installed pinned ESM distribution and MIT licence.
  for (const [sourcePath, destination, replacements] of [
    ['functions/coaster/dates.js', 'engine-dates.js', []],
    ['functions/coaster/calendar.js', 'engine-calendar.js', [["const { day, timestamp, localDay } = require('./dates');", "import { day, timestamp, localDay } from './engine-dates.js';"]]],
    ['functions/coaster/drawdown-episode.js', 'engine-episode.js', [
      ["const { calculatePlan } = require('./calculations');", "import { calculatePlan } from './engine.js';"],
      ["const { decimal, decimalString } = require('./decimal');", "import { decimal, decimalString } from './engine-decimal.js';"],
      ["const { day } = require('./dates');", "import { day } from './engine-dates.js';"]]],
    ['functions/coaster/snapshot.js', 'engine-snapshot.js', [
      ["const { calculateHistory } = require('./calculations');", "import { calculateHistory } from './engine.js';"],
      ["const { day } = require('./dates');", "import { day } from './engine-dates.js';"],
      ["const { decimal } = require('./decimal');", "import { decimal } from './engine-decimal.js';"]]],
  ]) {
    const original = readFileSync(path.join(root, sourcePath), 'utf8');
    let converted = original;
    for (const [from, to] of replacements) converted = replaceOnce(converted, from, to);
    converted = converted.replace('module.exports = ', 'export ');
    files.set('public/coaster/' + destination, Buffer.from(`// Generated from ${sourcePath}; SHA-256 ${createHash('sha256').update(original).digest('hex')}.\n` + converted));
  }
  files.set('public/coaster/vendor/decimal.js', readFileSync(path.join(dependency, 'decimal.mjs')));
  files.set('public/coaster/vendor/LICENCE.md', readFileSync(path.join(dependency, 'LICENCE.md')));
  // Reuse the already-tested recovery implementation in the database reader.
  const analytics = readFileSync(path.join(root, 'scripts/coaster/yahoo-history-analytics.mjs'), 'utf8');
  let browserAnalytics = analytics;
  for (const [from, to] of [
    ["import engine from '../../functions/coaster/calculations.js';", "import * as engine from './engine.js';"],
    ["import episodes from '../../functions/coaster/drawdown-episode.js';", "import * as episodes from './engine-episode.js';"],
    ["import decimals from '../../functions/coaster/decimal.js';", "import * as decimals from './engine-decimal.js';"],
    ["import snapshots from '../../functions/coaster/snapshot.js';", "import * as snapshots from './engine-snapshot.js';"],
  ]) browserAnalytics = replaceOnce(browserAnalytics, from, to);
  files.set('public/coaster/engine-history.js', Buffer.from('// Generated from scripts/coaster/yahoo-history-analytics.mjs.\n' + browserAnalytics));
  if (includeCalendar) {
    const calendar = JSON.parse(readFileSync(path.join(root, 'functions/coaster/config/us-equity-1993-2026.json')));
    const extension = JSON.parse(readFileSync(path.join(root, 'functions/coaster/config/us-equity-2027.json')));
    const calendarStart = calendar.sessions.filter(s => s.trade_date < calendar.coverage_end.slice(0, 4) + '-01-01').at(-1).trade_date;
    files.set('public/coaster/market-calendar.json', Buffer.from(JSON.stringify({ ...calendar, coverage_start: calendarStart,
      coverage_end: extension.coverage_end, source_references: [...calendar.source_references, ...extension.source_references],
      sessions: [...calendar.sessions, ...extension.sessions].filter(s => s.trade_date >= calendarStart) }) + '\n'));
  }
  return files;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (new Set(args).size !== args.length || args.some(a => !['--check', '--math-only'].includes(a))) throw new Error('Use --check and/or --math-only');
  const check = args.includes('--check');
  for (const [name, bytes] of browserEngineFiles({ includeCalendar: !args.includes('--math-only') })) {
    if (check) {
      if (!readFileSync(path.join(root, name)).equals(bytes)) throw new Error('Stale browser calculation artifact: ' + name);
    } else { mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); writeFileSync(path.join(root, name), bytes); }
  }
  console.log(check ? 'Browser engine matches the validated source and pinned decimal.js.' : 'Built browser engine from validated source and pinned decimal.js.');
}
