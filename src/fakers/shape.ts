import type { Faker } from '@faker-js/faker';

export interface CharSource {
  digit(): string;
  nonZeroDigit(): string;
  lower(): string;
  upper(): string;
  hex(casing: 'lower' | 'upper'): string;
}

export function charSourceFrom(faker: Faker): CharSource {
  return {
    digit: () => faker.string.numeric({ length: 1, allowLeadingZeros: true }),
    nonZeroDigit: () => String(faker.number.int({ min: 1, max: 9 })),
    lower: () => faker.string.alpha({ length: 1, casing: 'lower' }),
    upper: () => faker.string.alpha({ length: 1, casing: 'upper' }),
    hex: (casing) => faker.string.hexadecimal({ length: 1, casing, prefix: '' }),
  };
}

/**
 * Replaces every letter with a random letter of the same case and every digit with a
 * random digit, leaving punctuation and spacing alone. Hex strings stay hex.
 * Digit runs keep their leading zero / non-zero status so magnitudes look the same.
 */
export function fakeByShape(original: string, source: CharSource): string {
  const hex = hexCasing(original);
  return [...original].map((ch, i) => swapChar(ch, original[i - 1], hex, source)).join('');
}

function swapChar(ch: string, previous: string | undefined, hex: HexCasing, source: CharSource): string {
  if (hex && /[0-9a-fA-F]/.test(ch)) return source.hex(hex);
  if (/[0-9]/.test(ch)) return swapDigit(ch, previous, source);
  if (/[a-z]/.test(ch)) return source.lower();
  if (/[A-Z]/.test(ch)) return source.upper();
  return ch;
}

function swapDigit(ch: string, previous: string | undefined, source: CharSource): string {
  const startsRun = previous === undefined || !/[0-9]/.test(previous);
  if (!startsRun) return source.digit();
  return ch === '0' ? '0' : source.nonZeroDigit();
}

type HexCasing = 'lower' | 'upper' | undefined;

/** Treats a value as hex when its alphanumerics are all hex digits and include both letters and digits. */
export function hexCasing(value: string): HexCasing {
  const alnum = value.replace(/[^A-Za-z0-9]/g, '');
  if (alnum.length < 8 || !/\d/.test(alnum) || !/[A-Za-z]/.test(alnum)) return undefined;
  if (/^[0-9a-f]+$/.test(alnum)) return 'lower';
  if (/^[0-9A-F]+$/.test(alnum)) return 'upper';
  return undefined;
}

/** Writes `digits` into the digit positions of `template`, keeping its punctuation. */
export function pourDigits(template: string, digits: string): string {
  let i = 0;
  return template.replace(/\d/g, () => digits[i++] ?? '0');
}

/** Matches the casing style of `template` (ALL CAPS, all lower, or as generated). */
export function matchCase(template: string, word: string): string {
  if (template.length > 1 && template === template.toUpperCase()) return word.toUpperCase();
  if (template === template.toLowerCase()) return word.toLowerCase();
  return word;
}
