import type { Faker } from '@faker-js/faker';
import { MONTHS, TZ_ABBREVIATIONS, WEEKDAYS } from '../detectors/datetime.js';

/** Full time zone names a fake can use; one is picked for any zone name in the original. */
const ZONE_NAMES = [
  'Eastern Standard Time', 'Eastern Daylight Time', 'Central Standard Time', 'Central Daylight Time',
  'Mountain Standard Time', 'Mountain Daylight Time', 'Pacific Standard Time', 'Pacific Daylight Time',
  'Alaska Standard Time', 'Hawaii-Aleutian Standard Time', 'Atlantic Standard Time', 'Greenwich Mean Time',
  'Coordinated Universal Time', 'British Summer Time', 'Central European Standard Time',
  'Central European Summer Time', 'Eastern European Standard Time', 'India Standard Time',
  'Japan Standard Time', 'Australian Eastern Standard Time', 'Eastern Time', 'Central Time',
  'Mountain Time', 'Pacific Time',
];

/**
 * The pieces of a date/time value, each faked as its own type. Anything between pieces
 * (spaces, commas, parentheses, "T") is kept as it is.
 */
const PIECE = new RegExp(
  [
    String.raw`(?<zone>(?:[A-Z][a-z]+(?:-[A-Z][a-z]+)?[ \t]+)+Time\b)`,
    String.raw`(?<iso>(?<!\d)\d{4}-\d{2}-\d{2}(?!\d))`,
    String.raw`(?<time>(?<![\d:])\d{1,2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?)(?<ampm>[ \t]?[AaPp]\.?[Mm]\.?)?`,
    String.raw`(?<offset>[+\-−]\d{1,2}(?::?\d{2})?(?![\d:]))`,
    String.raw`(?<prefix>(?:GMT|UTC)(?=[+\-−]\d))`,
    String.raw`(?<word>(?<![A-Za-z])[A-Za-z]+(?![A-Za-z]))`,
    String.raw`(?<year>(?<!\d)\d{4}(?!\d))`,
    String.raw`(?<day>(?<!\d)\d{1,2})(?<suffix>st|nd|rd|th)?(?![\dA-Za-z])`,
  ].join('|'),
  'g',
);

/** A fake of the same kind for every weekday, month, day, year, time, offset and zone in the value. */
export function fakeDateTime(original: string, faker: Faker): string {
  return original.replace(PIECE, (...args) => {
    const groups = args[args.length - 1] as Record<string, string | undefined>;
    const whole = args[0] as string;
    if (groups.zone) return faker.helpers.arrayElement(ZONE_NAMES.filter((z) => z !== groups.zone));
    if (groups.prefix) return groups.prefix;
    if (groups.iso) return fakeIsoDate(faker);
    if (groups.time) return fakeTime(groups.time, groups.ampm, faker);
    if (groups.offset) return fakeOffset(groups.offset, faker);
    if (groups.word) return fakeWord(groups.word, faker);
    if (groups.year) return String(faker.number.int({ min: 2000, max: 2030 }));
    if (groups.day) return fakeDay(groups.day, groups.suffix, faker);
    return whole;
  });
}

function fakeWord(word: string, faker: Faker): string {
  for (const names of [WEEKDAYS, MONTHS]) {
    const name = findName(names, word);
    if (name) return styleLike(word, name, faker.helpers.arrayElement(names));
  }
  if (TZ_ABBREVIATIONS.includes(word)) return faker.helpers.arrayElement(TZ_ABBREVIATIONS);
  return word;
}

/** "Wed" → Wednesday, "Thurs" → Thursday, "Sept" → September; anything else → undefined. */
function findName(names: readonly string[], word: string): string | undefined {
  const lower = word.toLowerCase();
  if (lower.length < 3) return undefined;
  return names.find((n) => n.toLowerCase().startsWith(lower));
}

/** Full name if the original was spelled out ("June", "Wednesday"), else a three-letter abbreviation; same case. */
function styleLike(original: string, originalName: string, fake: string): string {
  const form = original.toLowerCase() === originalName.toLowerCase() ? fake : fake.slice(0, 3);
  return original === original.toUpperCase() ? form.toUpperCase() : form;
}

function fakeDay(day: string, suffix: string | undefined, faker: Faker): string {
  const value = faker.number.int({ min: 1, max: 28 });
  const digits = day.length === 2 && day.startsWith('0') ? pad(value, 2) : String(value);
  return suffix ? digits + ordinalSuffix(value) : digits;
}

function ordinalSuffix(n: number): string {
  if (n >= 11 && n <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
}

function fakeIsoDate(faker: Faker): string {
  const date = faker.date.between({ from: '2000-01-01T00:00:00Z', to: '2030-12-31T23:59:59Z' });
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

/** Same layout: 12- or 24-hour clock, seconds and fractional seconds only if the original had them. */
function fakeTime(time: string, ampm: string | undefined, faker: Faker): string {
  const [hours = '', minutes, seconds] = time.split(':');
  const hour = ampm ? faker.number.int({ min: 1, max: 12 }) : faker.number.int({ min: 0, max: 23 });
  const parts = [hours.length === 2 ? pad(hour, 2) : String(hour)];
  if (minutes !== undefined) parts.push(pad(faker.number.int({ min: 0, max: 59 }), 2));
  if (seconds !== undefined) parts.push(fakeSeconds(seconds, faker));
  return parts.join(':') + (ampm ?? '');
}

function fakeSeconds(seconds: string, faker: Faker): string {
  const fraction = /[.,]\d+$/.exec(seconds)?.[0];
  const whole = pad(faker.number.int({ min: 0, max: 59 }), 2);
  return fraction ? whole + fraction[0] + faker.string.numeric(fraction.length - 1) : whole;
}

/** "-0500" → "+0200", "+05:30" → "-03:00", "+1" → "-7": same layout, nonzero whole-hour offset. */
function fakeOffset(offset: string, faker: Faker): string {
  const sign = faker.helpers.arrayElement(['+', offset.startsWith('−') ? '−' : '-']);
  const hours = faker.number.int({ min: 1, max: 12 });
  const body = offset.slice(1);
  const hourDigits = body.includes(':') ? body.indexOf(':') : body.length <= 2 ? body.length : body.length - 2;
  const hourText = hourDigits === 2 ? pad(hours, 2) : String(hours);
  if (body.length <= 2) return sign + hourText;
  return sign + hourText + (body.includes(':') ? ':' : '') + '00';
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}
