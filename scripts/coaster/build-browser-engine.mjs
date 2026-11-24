import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw new Error('Calculation module shape changed; review the browser export before rebuilding');
  return source.replace(from, to);
}
export function browserEngineFiles() {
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
  return files;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.slice(2);
  if (check.length && (check.length !== 1 || check[0] !== '--check')) throw new Error('Use no arguments to build, or --check to verify');
  for (const [name, bytes] of browserEngineFiles()) {
    if (check.length) {
      if (!readFileSync(path.join(root, name)).equals(bytes)) throw new Error('Stale browser calculation artifact: ' + name);
    } else { mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); writeFileSync(path.join(root, name), bytes); }
  }
  console.log(check.length ? 'Browser engine matches the validated source and pinned decimal.js.' : 'Built browser engine from validated source and pinned decimal.js.');
}
