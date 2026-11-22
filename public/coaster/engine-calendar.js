// Generated from functions/coaster/calendar.js; SHA-256 595885dcde872acc99341e19bed6925cc5b72e6f5281a2f735e619575b118cd3.
'use strict';
import { day, timestamp, localDay } from './engine-dates.js';

class ReviewedCalendar {
  constructor(data, calendarId = data.calendar_id) {
    if (data.reviewed !== true || !data.source_references?.length
      || !data.source_references.every(v => typeof v === 'string' && v.trim())
      || ![data.calendar_id, ...(data.aliases || [])].includes(calendarId)) throw new Error('Unreviewed calendar');
    this.calendar_id = calendarId; this.timezone = data.timezone;
    this.coverage_start = day(data.coverage_start); this.coverage_end = day(data.coverage_end);
    if (this.coverage_start > this.coverage_end || !Array.isArray(data.sessions)) throw new Error('Invalid coverage');
    this.sessions = data.sessions.map(row => {
      const date = day(row.trade_date), close = timestamp(row.closes_at);
      if (date < this.coverage_start || date > this.coverage_end || localDay(close, this.timezone) !== date) throw new Error('Invalid session');
      return Object.freeze({ trade_date: date, closes_at: close, ms: Date.parse(close) });
    }).sort((a, b) => a.trade_date.localeCompare(b.trade_date));
    if (!this.sessions.length || new Set(this.sessions.map(s => s.trade_date)).size !== this.sessions.length) throw new Error('Duplicate/empty calendar');
    Object.freeze(this.sessions);
    Object.freeze(this);
  }
  completedSessions(start, end, asOf) {
    day(start); day(end); timestamp(asOf);
    if (start < this.coverage_start || end > this.coverage_end || start > end) throw new Error('Calendar coverage exceeded');
    return this.sessions.filter(s => start <= s.trade_date && s.trade_date <= end && s.ms <= Date.parse(asOf)).map(s => s.trade_date);
  }
  status(snapshotDate, asOf) {
    const today = localDay(asOf, this.timezone), now = Date.parse(asOf);
    if (today < this.coverage_start || today > this.coverage_end) throw new Error('Calendar unavailable');
    if (snapshotDate === null) return 'UNAVAILABLE';
    day(snapshotDate);
    const completed = this.sessions.filter(s => s.ms <= now);
    if (!completed.some(s => s.trade_date === snapshotDate) || snapshotDate > today) throw new Error('Invalid snapshot date');
    const latest = completed.at(-1);
    if (snapshotDate < latest.trade_date) return now < latest.ms + 2 * 3600000 ? 'PROVIDER_DELAYED' : 'STALE';
    return this.sessions.some(s => s.trade_date === today && s.ms > now) ? 'PENDING_CLOSE' : 'CURRENT';
  }
}
export { ReviewedCalendar };
