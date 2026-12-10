import type { Faker } from '@faker-js/faker';
import { luhnCheckDigit } from '../detectors/identity.js';
import { charSourceFrom, fakeByShape, matchCase, pourDigits } from './shape.js';

export function fakeEmail(original: string, faker: Faker): string {
  const email = faker.internet.exampleEmail({
    firstName: faker.person.firstName(),
    lastName: faker.person.lastName(),
  });
  return original === original.toLowerCase() ? email.toLowerCase() : email;
}

/**
 * North American numbers become fictional 555-01xx numbers; others keep their country code (or
 * leading trunk 0) and shape. An extension keeps its label and gets new digits.
 */
export function fakePhone(original: string, faker: Faker): string {
  const ext = /^(.*?)([ \t]*(?:x|ext\.?|extension)[ \t]*)(\d{1,6})$/i.exec(original);
  if (ext) return fakePhone(ext[1] ?? '', faker) + (ext[2] ?? '') + fakeByShape(ext[3] ?? '', charSourceFrom(faker));
  const digits = original.replace(/\D/g, '');
  const nanp = (digits.length === 10 && /^[2-9]/.test(digits)) || (digits.length === 11 && /^1[2-9]/.test(digits) && !/^\s*0/.test(original));
  if (!nanp) return fakeKeepingCountryCode(original, faker);
  const hasCountryCode = digits.length === 11;
  const area = String(faker.number.int({ min: 201, max: 989 }));
  const line = `01${faker.string.numeric(2)}`;
  return pourDigits(original, `${hasCountryCode ? '1' : ''}${area}555${line}`);
}

/** "+44 20 7946 0958" keeps "+44 ", "0044 20 …" keeps "0044 ", and "020 7946 0958" keeps its leading 0. */
function fakeKeepingCountryCode(original: string, faker: Faker): string {
  const prefix = /^(?:\+|00[ ]?)\d{1,3}[ .-]?/.exec(original)?.[0] ?? '';
  const rest = fakeByShape(original.slice(prefix.length), charSourceFrom(faker));
  // After a trunk 0 the next digit can't be 0 too: "00" is the international prefix.
  const fixed = prefix ? rest : rest.replace(/^(\(?0[ -]?)0/, (_all, lead: string) => lead + String(faker.number.int({ min: 1, max: 9 })));
  return prefix + fixed;
}

export function fakeSsn(original: string, faker: Faker): string {
  const area = pickExcluding(faker, 1, 899, [666]);
  const group = faker.number.int({ min: 1, max: 99 });
  const serial = faker.number.int({ min: 1, max: 9999 });
  return pourDigits(original, pad(area, 3) + pad(group, 2) + pad(serial, 4));
}

/** Same length and leading digit (card network), random body, valid Luhn check digit. */
export function fakeCreditCard(original: string, faker: Faker): string {
  const digits = original.replace(/\D/g, '');
  const body = digits[0] + faker.string.numeric({ length: digits.length - 2, allowLeadingZeros: true });
  return pourDigits(original, body + luhnCheckDigit(body));
}

const DOCUMENTATION_NETS = ['192.0.2', '198.51.100', '203.0.113'];

/** Uses the RFC 5737 documentation ranges so fakes can never be a real host. */
export function fakeIpAddress(_original: string, faker: Faker): string {
  return `${faker.helpers.arrayElement(DOCUMENTATION_NETS)}.${faker.number.int({ min: 1, max: 254 })}`;
}

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A structurally valid JWT with a fake subject and a random signature of the original length. */
export function fakeJwt(original: string, faker: Faker): string {
  const signatureLength = original.split('.')[2]?.length ?? 43;
  const header = base64url({ alg: 'HS256', typ: 'JWT' });
  const payload = base64url({ sub: faker.string.uuid(), iat: faker.number.int({ min: 1_600_000_000, max: 1_800_000_000 }) });
  return `${header}.${payload}.${faker.string.fromCharacters(BASE64URL, signatureLength)}`;
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A random adult birthdate written in the same format as the original. */
export function fakeDate(original: string, faker: Faker): string {
  const date = faker.date.birthdate({ mode: 'age', min: 18, max: 85 });
  return formatLike(original, date) ?? fakeByShape(original, charSourceFrom(faker));
}

/** A date within the last ten years (a visit, admission or death) written in the same format as the original. */
export function fakeRecentDate(original: string, faker: Faker): string {
  const date = faker.date.past({ years: 10 });
  return formatLike(original, date) ?? fakeByShape(original, charSourceFrom(faker));
}

export function formatLike(original: string, date: Date): string | undefined {
  const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  const iso = /^\d{4}([-/.]?)\d{2}\1\d{2}(?<time>[T ].*)?$/.exec(original);
  if (iso) return [String(y), pad(m, 2), pad(d, 2)].join(iso[1] ?? '-') + (iso.groups?.time ?? '');
  const numeric = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(original);
  if (numeric) return formatNumericDate(numeric, y, m, d);
  const compact = /^(?:19|20)\d{6}$/.exec(original);
  if (compact) return `${y}${pad(m, 2)}${pad(d, 2)}`;
  if (original.split(/[^A-Za-z]+/).some(isMonthWord)) return formatNamedDate(original, y, m, d);
  return undefined;
}

function formatNumericDate(parts: RegExpExecArray, y: number, m: number, d: number): string {
  const [, mm = '', sep = '/', dd = '', yy = ''] = parts;
  const month = mm.length === 2 ? pad(m, 2) : String(m);
  const day = dd.length === 2 ? pad(d, 2) : String(d);
  const year = yy.length === 2 ? pad(y % 100, 2) : String(y);
  return `${month}${sep}${day}${sep}${year}`;
}

/** "April 17th, 1978", "17 April 1978", "17-Apr-1978": swaps the month name, day and year, keeping the rest. */
function formatNamedDate(original: string, y: number, m: number, d: number): string {
  const full = MONTHS[m - 1] ?? 'January';
  return original
    .replace(/[A-Za-z]+/g, (word) => (isMonthWord(word) ? matchCase(word, isFullMonth(word) ? full : full.slice(0, 3)) : word))
    .replace(/(?<!\d)\d{4}(?!\d)/, String(y))
    .replace(/(?<!\d)(\d{1,2})(st|nd|rd|th)?(?!\d)/, (_all, day: string, suffix?: string) =>
      (day.length === 2 && day.startsWith('0') ? pad(d, 2) : String(d)) + (suffix ? ordinalSuffix(d) : ''));
}

function isMonthWord(word: string): boolean {
  const lower = word.toLowerCase();
  return lower.length >= 3 && MONTHS.some((name) => name.toLowerCase().startsWith(lower));
}

function isFullMonth(word: string): boolean {
  return MONTHS.some((name) => name.toLowerCase() === word.toLowerCase());
}

function ordinalSuffix(n: number): string {
  if (n >= 11 && n <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
}

/**
 * Fakes a name word by word. `words` maps original words to fakes so that "Jane Smith",
 * "Ms. Smith" and "SMITH, JANE" stay consistent. The surname is the last word, or in
 * "Last, First" order everything before the comma. Spacing and commas are kept.
 */
export function fakeName(original: string, faker: Faker, words: Map<string, string>): string {
  const tokens = original.split(/(\s+|,\s*)/);
  const commaAt = tokens.findIndex((t) => t.startsWith(','));
  const wordIndexes = tokens.flatMap((t, i) => (i % 2 === 0 && t !== '' ? [i] : []));
  const lastWordIndex = wordIndexes.at(-1) ?? 0;
  return tokens
    .map((token, i) => {
      if (i % 2 === 1 || token === '') return token;
      const isSurname = commaAt >= 0 ? i < commaAt : i === lastWordIndex && wordIndexes.length > 1;
      return fakeNameWord(token, isSurname, faker, words);
    })
    .join('');
}

/** One mapping per word, whatever its case or trailing period; each occurrence keeps its own case and period. */
function fakeNameWord(word: string, isSurname: boolean, faker: Faker, words: Map<string, string>): string {
  const bare = word.replace(/\.$/, '');
  // O'Brien, O’Brien and OʼBrien are one surname.
  const key = bare.toLowerCase().replace(/[’ʼ‘´′`]/g, "'");
  const fake = words.get(key) ?? newNameWord(bare, isSurname, faker);
  words.set(key, fake);
  return matchCase(bare, fake) + (word.endsWith('.') ? '.' : '');
}

function newNameWord(word: string, isSurname: boolean, faker: Faker): string {
  if (/^[A-Z]$/.test(word)) return faker.string.alpha({ length: 1, casing: 'upper' });
  const generated = isSurname ? faker.person.lastName() : faker.person.firstName();
  return generated.replace(/\s+/g, '-');
}

function pickExcluding(faker: Faker, min: number, max: number, excluded: readonly number[]): number {
  const value = faker.number.int({ min, max });
  return excluded.includes(value) ? pickExcluding(faker, min, max, excluded) : value;
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}
