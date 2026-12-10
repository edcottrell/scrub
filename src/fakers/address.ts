import type { Faker } from '@faker-js/faker';
import { ADDRESS, CITY_LINE_ONLY } from '../detectors/address.js';
import { charSourceFrom, fakeByShape, matchCase } from './shape.js';

const WHOLE_ADDRESS = new RegExp(String.raw`^(?:${ADDRESS.source})$`, 'd');
const CITY_LINE = new RegExp(String.raw`^(?:${CITY_LINE_ONLY.source})$`, 'd');

/**
 * Fakes an address part by part, keeping its layout: house, unit, box and ZIP numbers get random
 * digits of the same shape, the street name becomes a surname ("Oak Grove" → "Kuvalis"), an
 * ordinal street stays ordinal ("42nd" → "17th"), and the city becomes a faker city. The state,
 * street suffix and directions are kept, so the fake stays plausible without pointing anywhere real.
 */
export function fakeAddress(original: string, faker: Faker): string {
  const m = WHOLE_ADDRESS.exec(original) ?? CITY_LINE.exec(original);
  if (!m?.indices?.groups) return fakeByShape(original, charSourceFrom(faker));
  const shape = (v: string): string => fakeByShape(v, charSourceFrom(faker));
  const fakers: Record<string, (value: string) => string> = {
    number: (v) => v.replace(/^\d+/, shape),
    boxnum: shape,
    zip: shape,
    unit: (v) => v.replace(/[A-Z0-9][A-Z0-9-]*$/i, shape),
    street: (v) => fakeStreetName(v, faker),
    city: (v) => matchCase(v, faker.location.city()),
  };
  const edits = Object.entries(m.indices.groups)
    .filter((entry): entry is [string, [number, number]] => entry[1] !== undefined && entry[0] in fakers)
    .sort(([, a], [, b]) => a[0] - b[0]);
  let out = '';
  let cursor = 0;
  for (const [group, [start, end]] of edits) {
    out += original.slice(cursor, start) + (fakers[group]?.(original.slice(start, end)) ?? '');
    cursor = end;
  }
  return out + original.slice(cursor);
}

function fakeStreetName(original: string, faker: Faker): string {
  const ordinal = /^(\d{1,3})(st|nd|rd|th)$/i.exec(original);
  if (ordinal) {
    const n = faker.number.int({ min: 1, max: 99 });
    const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
    return `${n}${ordinal[2] === ordinal[2]?.toUpperCase() ? suffix.toUpperCase() : suffix}`;
  }
  return matchCase(original, faker.person.lastName().replace(/\s+/g, '-'));
}

/** Postal and ZIP codes keep their exact shape: 62704-1234 → 81450-9921, SW1A 1AA → KT3B 7QR. */
export function fakePostalCode(original: string, faker: Faker): string {
  return fakeByShape(original, charSourceFrom(faker));
}

/** A city on its own (a `city` field): a faker city in the same case. */
export function fakeCity(original: string, faker: Faker): string {
  return matchCase(original, faker.location.city());
}
