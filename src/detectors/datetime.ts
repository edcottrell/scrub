import type { Match } from '../types.js';
import { makeMatch } from './pattern.js';

/**
 * Date and time text: "Wed Dec 09 2026 20:59:20", "GMT-0500", "Eastern Standard Time",
 * "2026-12-09T20:59:20-05:00".
 *
 * By default these spans are blanked out before the suspect detectors run, so they are never
 * asked about. In paranoid mode they are also reported as certain `dateTime` matches and faked.
 * The certain detectors always see the original text, so a labeled date of birth is still found.
 */

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
const WEEKDAY_ABBREVIATIONS = ['Mon', 'Tues', 'Tue', 'Wed', 'Thurs', 'Thur', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_ABBREVIATIONS = ['Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sept', 'Sep', 'Oct', 'Nov', 'Dec'];

export const TZ_ABBREVIATIONS = [
  'UTC', 'GMT', 'EST', 'EDT', 'CST', 'CDT', 'MST', 'MDT', 'PST', 'PDT', 'AKST', 'AKDT', 'HST',
  'AST', 'ADT', 'NST', 'NDT', 'BST', 'IST', 'CET', 'CEST', 'EET', 'EEST', 'WET', 'WEST', 'JST', 'KST',
  'AEST', 'AEDT', 'ACST', 'ACDT', 'AWST', 'NZST', 'NZDT',
];

/** Words that name a time zone's region: "Eastern" in "Eastern Time", "Central European" in "Central European Summer Time". */
const ZONE_REGIONS = [
  'Eastern', 'Central', 'Mountain', 'Pacific', 'Atlantic', 'Alaska', 'Alaskan', 'Hawaii-Aleutian', 'Hawaii',
  'Aleutian', 'Newfoundland', 'Greenwich', 'Coordinated', 'Universal', 'Western', 'European', 'British',
  'Irish', 'Israel', 'India', 'Indian', 'China', 'Japan', 'Korea', 'Korean', 'Australian', 'Arabia',
  'Arabian', 'Moscow', 'Singapore',
];
const ZONE_QUALIFIER = String.raw`(?:Standard|Daylight(?:[ \t]+Saving)?|Summer|Winter|Mean)`;

/** Title Case and ALL CAPS spellings, longest first so "Thurs" wins over "Thu". */
function words(list: readonly string[]): string {
  const forms = list.flatMap((w) => [w, w.toUpperCase()]);
  return [...new Set(forms)].sort((a, b) => b.length - a.length).join('|');
}

const WEEKDAY = String.raw`(?:${words([...WEEKDAYS, ...WEEKDAY_ABBREVIATIONS])})\.?`;
const MONTH = String.raw`(?:${words([...MONTHS, ...MONTH_ABBREVIATIONS])})\.?`;
const NAMED = String.raw`(?:${WEEKDAY}|${MONTH})`;
const TZ = String.raw`(?:${TZ_ABBREVIATIONS.join('|')})`;
const OFFSET = String.raw`[+\-−]\d{1,2}(?::?\d{2})?`;
const TIME = String.raw`\d{1,2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:[ \t]?[AaPp]\.?[Mm]\.?)?`;
const DAY_OR_YEAR = String.raw`\d{4}|\d{1,2}(?:st|nd|rd|th)?`;

/** One piece of a written-out date: a weekday, month, day, year, time, zone abbreviation or offset. */
const DATE_TOKEN = String.raw`(?:${TIME}|${DAY_OR_YEAR}|${WEEKDAY}|${MONTH}|${TZ}(?:${OFFSET})?|${OFFSET})`;
const DATE_SEPARATOR = String.raw`(?:,?[ \t]+|,)`;

/** Two or more date tokens in a row, at least one of them a weekday or month name. */
const DATE_PHRASE = new RegExp(
  String.raw`(?<![\w:+\-−])${DATE_TOKEN}(?:${DATE_SEPARATOR}${DATE_TOKEN})+(?![\w:])`,
  'g',
);
const HAS_NAMED = new RegExp(String.raw`(?<![A-Za-z])${NAMED}(?![A-Za-z])`);

/** "GMT-0500", "UTC+05:30", "GMT+1" on their own. */
const PREFIXED_OFFSET = new RegExp(String.raw`(?<![\w])(?:GMT|UTC)${OFFSET}(?![\w:])`, 'g');

/** "Eastern Standard Time", "Central European Summer Time", "Eastern Time", "Coordinated Universal Time". */
const ZONE_NAME = new RegExp(
  String.raw`(?<![\w-])(?:(?:${ZONE_REGIONS.join('|')})[ \t]+)*(?:[A-Z][a-z]+(?:-[A-Z][a-z]+)?[ \t]+)?${ZONE_QUALIFIER}[ \t]+Time(?![\w-])` +
    String.raw`|(?<![\w-])(?:${ZONE_REGIONS.join('|')})(?:[ \t]+(?:${ZONE_REGIONS.join('|')}))*[ \t]+Time(?![\w-])`,
  'g',
);

/** "2026-12-09", "2026-12-09T20:59:20-05:00", "2026-12-09 20:59:20Z". */
const ISO_TIMESTAMP = new RegExp(
  String.raw`(?<![\w-])\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?(?![\w-])`,
  'g',
);

interface Span {
  start: number;
  end: number;
}

/** Every date/time span in the text, overlapping and touching pieces merged, in text order. */
export function dateTimeSpans(text: string): Span[] {
  const spans: Span[] = [
    ...spansOf(text, DATE_PHRASE).filter((s) => HAS_NAMED.test(text.slice(s.start, s.end))),
    ...spansOf(text, PREFIXED_OFFSET),
    ...spansOf(text, ZONE_NAME),
    ...spansOf(text, ISO_TIMESTAMP),
  ];
  return mergeSpans(spans);
}

function spansOf(text: string, pattern: RegExp): Span[] {
  return [...text.matchAll(pattern)].map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
}

function mergeSpans(spans: readonly Span[]): Span[] {
  const merged: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

/** Paranoid mode: each date/time span as a certain match, ranked below every other certain detector. */
export function findDateTimes(text: string): Match[] {
  return dateTimeSpans(text).map((s) =>
    makeMatch({ kind: 'dateTime', confidence: 'certain', priority: 25 }, text.slice(s.start, s.end), s.start),
  );
}

/**
 * Replaces date/time spans with NUL characters of the same length, so offsets don't move and no
 * detector pattern can match across or into them.
 */
export function maskDateTimes(text: string): string {
  let out = '';
  let cursor = 0;
  for (const { start, end } of dateTimeSpans(text)) {
    out += text.slice(cursor, start) + '\u0000'.repeat(end - start);
    cursor = end;
  }
  return out + text.slice(cursor);
}
