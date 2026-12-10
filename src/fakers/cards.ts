import type { Faker } from '@faker-js/faker';
import { charSourceFrom, fakeByShape } from './shape.js';

/** A month/year one to five years ahead, in the original's layout: "04/28" → "11/29", "4/2028" → "7/2030". */
export function fakeCardExpiry(original: string, faker: Faker): string {
  const m = /^(\d{1,2})(\s?[/-]\s?)(\d{2}|\d{4})$/.exec(original);
  if (!m) return fakeByShape(original, charSourceFrom(faker));
  const [, month = '', sep = '/', year = ''] = m;
  const fakeMonth = faker.number.int({ min: 1, max: 12 });
  const fakeYear = new Date().getFullYear() + faker.number.int({ min: 1, max: 5 });
  const monthText = month.length === 2 ? String(fakeMonth).padStart(2, '0') : String(fakeMonth);
  const yearText = year.length === 2 ? String(fakeYear % 100).padStart(2, '0') : String(fakeYear);
  return `${monthText}${sep}${yearText}`;
}

/** Any digits of the same count: last four, CVV and CVC codes. */
export function fakeDigits(original: string, faker: Faker): string {
  return original.replace(/\d/g, () => faker.string.numeric(1));
}
