import type { Detector } from '../types.js';
import { isDigitCountBetween } from './contact.js';
import { fromPattern } from './pattern.js';

/** 123-45-6789 — dashed form only; other forms need a label (see labeledSsn). */
export const ssn: Detector = fromPattern({
  kind: 'ssn',
  confidence: 'certain',
  priority: 75,
  pattern: /(?<![\w-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\w-])/gd,
});

export const labeledSsn: Detector = fromPattern({
  kind: 'ssn',
  confidence: 'certain',
  priority: 76,
  pattern:
    /\b(?:SSN|SS#|Social\s+Security(?:\s+(?:No\.?|Number|#))?)\s*[:#]?\s*(?<v>\d{3}[- ]?\d{2}[- ]?\d{4})(?![\w-])/gid,
});

const MONTH = String.raw`(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?`;
const DATE = String.raw`\d{1,2}[\/.-]\d{1,2}[\/.-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2}|${MONTH}\s\d{1,2},?\s\d{4}`;

export const dateOfBirth: Detector = fromPattern({
  kind: 'dateOfBirth',
  confidence: 'certain',
  priority: 50,
  pattern: new RegExp(
    String.raw`\b(?:DOB|D\.O\.B\.?|Date\s+of\s+Birth|Birth\s*date|Birthday|Born(?:\s+on)?)\s*[:#-]?\s*(?<v>${DATE})(?!\d)`,
    'gid',
  ),
});

/** 13–19 digit numbers that pass the Luhn check. */
export const creditCard: Detector = fromPattern({
  kind: 'creditCard',
  confidence: 'certain',
  priority: 70,
  pattern: /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/gd,
  validate: (value) => isDigitCountBetween(value, 13, 19) && passesLuhn(value) && !isOneRepeatedDigit(value),
});

export function passesLuhn(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return luhnSum(digits) % 10 === 0;
}

export function luhnCheckDigit(partial: string): string {
  return String((10 - (luhnSum(partial + '0') % 10)) % 10);
}

function luhnSum(digits: string): number {
  return [...digits].reverse().reduce((sum, ch, i) => sum + luhnTerm(Number(ch), i), 0);
}

function luhnTerm(digit: number, indexFromRight: number): number {
  if (indexFromRight % 2 === 0) return digit;
  const doubled = digit * 2;
  return doubled > 9 ? doubled - 9 : doubled;
}

function isOneRepeatedDigit(value: string): boolean {
  return /^(\d)\1*$/.test(value.replace(/\D/g, ''));
}
