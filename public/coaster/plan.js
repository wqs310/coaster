// Plans use the validated 50-digit Python-compatible engine. Rational values
// retain exact input text and display rounding independently of calculation.
import { calculatePlan as calculateContractPlan } from './engine.js';
import { calculateEpisodePlan as episodeContractPlan } from './engine-episode.js';
export const DEFAULT_LEVELS = ["5", "10", "15", "20", "25", "30", "40"];
export const STORAGE_KEY = "coaster.plan.v1";
const LEGACY_STORAGE_KEY = "coaster.spy.plan.v1"; // Read-only compatibility for existing SPY preferences.

function parseDecimal(text, internal = false) {
  if (typeof text !== "string" || text.length > (internal ? 1000 : 200)) throw new Error("Enter a number.");
  const match = text.trim().match(/^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?$/i);
  if (!match) throw new Error("Enter a valid number.");
  const exponent = Number(match[3] || 0);
  if (Math.abs(exponent) > (internal ? 1000 : 200)) throw new Error("Number is outside the supported range.");
  const [whole, fraction = ""] = match[2].split(".");
  let n = BigInt((whole || "0") + fraction) * (match[1] === "-" ? -1n : 1n);
  let scale = fraction.length - exponent;
  if (scale < 0) { n *= 10n ** BigInt(-scale); scale = 0; }
  return { n, d: 10n ** BigInt(scale) };
}

export const decimal = text => parseDecimal(text);
const compare = (a, b) => a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0;

export function normalizeLevel(text) {
  let { n, d } = decimal(text);
  if (n <= 0n || n >= 100n * d) throw new Error("Choose a level greater than 0 and less than 100.");
  while (d > 1n && n % 10n === 0n) { n /= 10n; d /= 10n; }
  const scale = d.toString().length - 1;
  const digits = n.toString().padStart(scale + 1, "0");
  const fixed = scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits;
  if (fixed.length > 200) throw new Error("Level is outside the supported range.");
  return fixed;
}

export function validateLevels(levels) {
  if (!Array.isArray(levels) || levels.length > 100) throw new Error("Use at most 100 levels.");
  const seen = new Set();
  const result = levels.map((level) => {
    if (!level || typeof level.enabled !== "boolean") throw new Error("Invalid saved level.");
    const value = normalizeLevel(level.value);
    if (seen.has(value)) throw new Error("That level is already in your plan.");
    seen.add(value);
    return { value, enabled: level.enabled };
  });
  return result.sort((a, b) => compare(decimal(a.value), decimal(b.value)));
}

export const defaultLevels = () => DEFAULT_LEVELS.map(value => ({ value, enabled: true }));

export function calculatePlan(closeText, peakText, configured) {
  const close = decimal(closeText), peak = decimal(peakText);
  if (close.n <= 0n || peak.n <= 0n || compare(close, peak) > 0) throw new Error("Invalid closing prices.");
  const levels = validateLevels(configured).filter(level => level.enabled);
  const plan = calculateContractPlan({ close_price: closeText, ath_price: peakText }, levels.map(level => level.value));
  return { state: plan.state, reached: plan.reached.map(normalizeLevel),
    nextThreshold: plan.next_threshold === null ? null : normalizeLevel(plan.next_threshold),
    targetPrice: plan.target_price === null ? null : parseDecimal(plan.target_price, true),
    distance: plan.distance_to_threshold_pct === null ? null : parseDecimal(plan.distance_to_threshold_pct, true) };
}

export function calculateEpisodePlan(snapshot, episode, configured) {
  const levels = validateLevels(configured).filter(level => level.enabled);
  if (!episode) return { ...calculatePlan(snapshot.close_price, snapshot.ath_price, configured),
    historyAvailable: false, previouslyReached: [], reachedOn: {} };
  const plan = episodeContractPlan(snapshot, episode, levels.map(level => level.value));
  return { state: plan.state, historyAvailable: true, reached: plan.reached.map(normalizeLevel),
    previouslyReached: plan.previously_reached.map(normalizeLevel),
    reachedOn: Object.fromEntries(Object.entries(plan.reached_on).map(([level, date]) => [normalizeLevel(level), date])),
    nextThreshold: plan.next_threshold === null ? null : normalizeLevel(plan.next_threshold),
    targetPrice: plan.target_price === null ? null : parseDecimal(plan.target_price, true),
    distance: plan.distance_to_threshold_pct === null ? null : parseDecimal(plan.distance_to_threshold_pct, true) };
}

export function formatNumber(value, places = 2, signed = false) {
  const { n, d } = typeof value === "string" ? decimal(value) : value;
  const scale = 10n ** BigInt(places);
  const magnitude = n < 0n ? -n : n;
  const rounded = (magnitude * scale * 2n + d) / (2n * d);
  const digits = rounded.toString().padStart(places + 1, "0");
  const whole = (places ? digits.slice(0, -places) : digits).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const prefix = rounded === 0n ? "" : n < 0n ? "−" : signed ? "+" : "";
  return prefix + whole + (places ? "." + digits.slice(-places) : "");
}

export function loadPlan(storage) {
  try {
    const current = storage.getItem(STORAGE_KEY);
    const raw = current ?? storage.getItem(LEGACY_STORAGE_KEY);
    if (raw === null) return { levels: defaultLevels(), notice: "Saved on this device." };
    const saved = JSON.parse(raw);
    if (![1, 2].includes(saved.version)) throw new Error("Unknown preferences version.");
    let levels = validateLevels(saved.levels);
    if (saved.version === 1) {
      const legacy = DEFAULT_LEVELS.slice(1);
      const originalDefaults = levels.length === legacy.length && levels.every((level, i) => level.enabled && level.value === legacy[i]);
      if (originalDefaults) levels = defaultLevels();
      // Upgrade once, preserving custom/disabled/empty plans. Version 2 allows
      // the user to remove 5% afterward without it returning on the next load.
      return { levels, notice: savePlan(storage, levels) };
    }
    return { levels, notice: current === null ? savePlan(storage, levels) : "Saved on this device." };
  } catch {
    return { levels: defaultLevels(), notice: "Saved preferences could not be read. Default levels are shown." };
  }
}

export function savePlan(storage, levels) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, levels: validateLevels(levels) }));
    return "Saved on this device.";
  } catch {
    return "Your plan works for this visit. This browser could not save the changes.";
  }
}
