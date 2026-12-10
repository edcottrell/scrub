import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

/**
 * Identifiers with a fixed structure or a built-in check digit, so they can be found without a
 * label: Medicare Beneficiary Identifiers, vehicle identification numbers, IBANs and (labeled)
 * US bank routing numbers. Fakes are generated to pass the same checks.
 */

/** MBI letters: A–Z without S, L, O, I, B and Z, which look like digits. */
export const MBI_LETTERS = 'ACDEFGHJKMNPQRTUVWXY';
const L = `[${MBI_LETTERS}]`;
const LN = `[${MBI_LETTERS}0-9]`;

/** 1EG4-TE5-MK73: digit, letter, letter-or-digit, digit, letter, letter-or-digit, digit, letter, letter, digit, digit. */
export const MBI_PATTERN = String.raw`[1-9]${L}${LN}\d-?${L}${LN}\d-?${L}{2}\d{2}`;

export const mbi: Detector = fromPattern({
  kind: 'mbi',
  confidence: 'certain',
  priority: 77,
  pattern: new RegExp(String.raw`(?<![\w-])${MBI_PATTERN}(?![\w-])`, 'gd'),
  // Dashes come as a set (1EG4-TE5-MK73) or not at all (1EG4TE5MK73).
  validate: (value) => !value.includes('-') || /^\w{4}-\w{3}-\w{4}$/.test(value),
});

const VIN_VALUES: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** The VIN check digit (position 9) for a 17-character VIN, as a digit or "X". */
export function vinCheckDigit(vin: string): string {
  const sum = [...vin.toUpperCase()].reduce((total, ch, i) => total + (/\d/.test(ch) ? Number(ch) : (VIN_VALUES[ch] ?? 0)) * (VIN_WEIGHTS[i] ?? 0), 0);
  const remainder = sum % 11;
  return remainder === 10 ? 'X' : String(remainder);
}

export function isValidVin(vin: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/i.test(vin) && /\d/.test(vin) && /[A-Z]/i.test(vin) && vin[8]?.toUpperCase() === vinCheckDigit(vin);
}

/** 17-character VINs (no I, O or Q) with a valid check digit, found anywhere. */
export const vin: Detector = fromPattern({
  kind: 'vehicleId',
  confidence: 'certain',
  priority: 77,
  pattern: /(?<![\w-])[A-HJ-NPR-Z0-9]{17}(?![\w-])/gd,
  validate: isValidVin,
});

/** "VIN: …" with any 17 characters (VINs from outside North America often have no check digit). */
export const labeledVin: Detector = fromPattern({
  kind: 'vehicleId',
  confidence: 'certain',
  priority: 77,
  pattern: /\bVIN\s*(?:#|No\.?|Number)?\s*[:#]?\s*(?<v>[A-HJ-NPR-Z0-9]{17})(?![\w-])/gid,
});

/** ISO 13616 IBAN check: move the first four characters to the end, letters to numbers (A=10), mod 97 must be 1. */
export function ibanRemainder(iban: string): number {
  const compact = iban.replace(/\s/g, '').toUpperCase();
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  const digits = [...rearranged].map((ch) => (/[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch)).join('');
  return [...digits].reduce((remainder, d) => (remainder * 10 + Number(d)) % 97, 0);
}

/** International bank account numbers, grouped in fours or not: GB82 WEST 1234 5698 7654 32. */
export const iban: Detector = fromPattern({
  kind: 'iban',
  confidence: 'certain',
  priority: 77,
  pattern: /(?<![\w-])[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?(?![\w-])/gd,
  validate: (value) => {
    const length = value.replace(/\s/g, '').length;
    return length >= 15 && length <= 34 && ibanRemainder(value) === 1;
  },
});

/** ABA routing check: 3×(d1+d4+d7) + 7×(d2+d5+d8) + (d3+d6+d9) is a multiple of 10. */
export function isValidRoutingNumber(value: string): boolean {
  const d = value.replace(/\D/g, '').split('').map(Number);
  if (d.length !== 9) return false;
  const prefix = (d[0] ?? 0) * 10 + (d[1] ?? 0);
  const validPrefix = prefix <= 12 || (prefix >= 21 && prefix <= 32) || (prefix >= 61 && prefix <= 72) || prefix === 80;
  const sum = 3 * ((d[0] ?? 0) + (d[3] ?? 0) + (d[6] ?? 0)) + 7 * ((d[1] ?? 0) + (d[4] ?? 0) + (d[7] ?? 0)) + ((d[2] ?? 0) + (d[5] ?? 0) + (d[8] ?? 0));
  return validPrefix && sum % 10 === 0;
}

/** "Routing #: 021000021", "ABA 011000015", "RTN: …" — a labeled, checksum-valid routing number. */
export const routingNumber: Detector = fromPattern({
  kind: 'routingNumber',
  confidence: 'certain',
  priority: 77,
  pattern: /\b(?:Routing|ABA|RTN|Transit)(?:\s*(?:#|No\.?|Number|Num))?\s*[:#]?\s*(?<v>\d{9})(?!\d)/gid,
  validate: isValidRoutingNumber,
});
