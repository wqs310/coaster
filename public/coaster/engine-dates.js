// Generated from functions/coaster/dates.js; SHA-256 ad8d217779aa34d87a54c5764b30d2863d8f0c74db292d815d6f7e67d1f01b7b.
'use strict';

function day(value) {
  if (typeof value !== 'string' || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid local date');
  const [y, m, d] = value.split('-').map(Number), date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  if (y < 1 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new Error('Invalid local date');
  return value;
}
function timestamp(value) {
  if (value instanceof Date) value = value.toISOString();
  if (typeof value !== 'string' || value.trim() !== value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) throw new Error('Offset timestamp required');
  day(value.slice(0, 10));
  if (!Number.isFinite(Date.parse(value)) || Number(value.slice(11, 13)) > 23
      || Number(value.slice(14, 16)) > 59 || Number(value.slice(17, 19)) > 59) throw new Error('Invalid timestamp');
  return value;
}
const formatters = new Map();
function localDay(value, zone) {
  if (!formatters.has(zone)) formatters.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  const parts = formatters.get(zone).formatToParts(new Date(timestamp(value)));
  const part = type => parts.find(p => p.type === type).value;
  return day(`${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`);
}
function addDays(value, count) {
  const date = new Date(`${day(value)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
// Keep source ordering at Python's microsecond precision, rather than silently
// truncating source timestamps to JavaScript Date's milliseconds.
function instant(value) {
  value = timestamp(value);
  const match = value.match(/\.(\d+)(?=Z|[+-])/);
  const whole = value.replace(/\.\d+(?=Z|[+-])/, '');
  return BigInt(Date.parse(whole)) * 1000n + BigInt((match?.[1] || '').padEnd(6, '0'));
}
export { day, timestamp, localDay, addDays, instant };
