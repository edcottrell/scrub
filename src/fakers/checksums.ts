import type { Faker } from '@faker-js/faker';
import { ibanRemainder, MBI_LETTERS, vinCheckDigit } from '../detectors/checksums.js';
import { charSourceFrom, fakeByShape } from './shape.js';

/** A valid-format MBI with the original's dashes. */
export function fakeMbi(original: string, faker: Faker): string {
  const letter = (): string => faker.helpers.arrayElement([...MBI_LETTERS]);
  const either = (): string => faker.helpers.arrayElement([...MBI_LETTERS, ...'0123456789']);
  const digit = (): string => String(faker.number.int({ min: 0, max: 9 }));
  const parts = [String(faker.number.int({ min: 1, max: 9 })) + letter() + either() + digit(), letter() + either() + digit(), letter() + letter() + digit() + digit()];
  return original.includes('-') ? parts.join('-') : parts.join('');
}

const VIN_CHARS = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789';

/**
 * Keeps the manufacturer code (first three characters) and the model year (tenth), randomizes the
 * rest, and computes a valid check digit, in the original's case.
 */
export function fakeVin(original: string, faker: Faker): string {
  const upper = original.toUpperCase();
  const random = (n: number): string => faker.string.fromCharacters(VIN_CHARS, n);
  const draft = upper.slice(0, 3) + random(5) + '0' + upper[9] + random(1) + faker.string.numeric(6);
  const vin = draft.slice(0, 8) + vinCheckDigit(draft) + draft.slice(9);
  return original === upper ? vin : vin.toLowerCase();
}

/** Keeps the country code and grouping, randomizes the account part, and recomputes the check digits. */
export function fakeIban(original: string, faker: Faker): string {
  const compact = original.replace(/\s/g, '');
  const country = compact.slice(0, 2);
  const bban = fakeByShape(compact.slice(4), charSourceFrom(faker));
  const check = String(98 - ibanRemainder(`${country}00${bban}`)).padStart(2, '0');
  const fake = country + check + bban;
  return original.includes(' ') ? fake.replace(/(.{4})(?=.)/g, '$1 ') : fake;
}

/** A random routing number with a real Federal Reserve prefix and a valid checksum. */
export function fakeRoutingNumber(original: string, faker: Faker): string {
  const prefix = String(faker.helpers.arrayElement([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32])).padStart(2, '0');
  const body = prefix + faker.string.numeric(6);
  const d = body.split('').map(Number);
  const partial = 3 * ((d[0] ?? 0) + (d[3] ?? 0) + (d[6] ?? 0)) + 7 * ((d[1] ?? 0) + (d[4] ?? 0) + (d[7] ?? 0)) + ((d[2] ?? 0) + (d[5] ?? 0));
  const check = (10 - (partial % 10)) % 10;
  return original.replace(/\d{9}/, body + String(check));
}
