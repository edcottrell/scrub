import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

export const email: Detector = fromPattern({
  kind: 'email',
  confidence: 'certain',
  priority: 80,
  pattern: /(?<![\w.%+-])[A-Za-z0-9][A-Za-z0-9._%+-]*@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?![\w-])/gd,
});

/** An optional extension after a number: " x123", " ext. 45", " extension 45". */
const EXTENSION = String.raw`(?:[ \t]*(?:[xX]|[eE][xX][tT]\.?|[eE]xtension)[ \t]*\d{1,6})?`;
const END = String.raw`(?![\w-]|[.,]\d)`;

/** North American numbers: (555) 123-4567, 555.123.4567, +1 555 123 4567, with an optional extension. */
export const usPhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'certain',
  priority: 60,
  pattern: new RegExp(String.raw`(?<![\w+])(?:\+?1[ .-]?)?(?:\(\d{3}\)[ .-]?|\d{3}[ .-])\d{3}[ .-]\d{4}${EXTENSION}${END}`, 'gd'),
});

/** +16105552187: North American numbers in E.164 form (a + and no separators). */
export const e164NanpPhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'certain',
  priority: 60,
  pattern: new RegExp(String.raw`(?<![\w+])\+1[2-9]\d{2}[2-9]\d{6}${EXTENSION}${END}`, 'gd'),
});

/** International numbers that start with + and a non-NANP country code, or with the 00 international prefix. */
export const intlPhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'certain',
  priority: 58,
  pattern: new RegExp(String.raw`(?<![\w+])(?:\+[2-9]\d{0,2}|00[ ]?[1-9]\d{0,2})(?:[ .-]?\(?\d{1,4}\)?){2,5}${EXTENSION}${END}`, 'gd'),
  validate: (value) => {
    const number = withoutExtension(value);
    // "00" numbers are written in groups and need a country code plus a full national number,
    // so a zero-padded ID like 004417728 isn't one.
    if (number.startsWith('00')) return /[ .-]/.test(number) && isDigitCountBetween(number, 11, 17);
    return isDigitCountBetween(number, 8, 17);
  },
});

/**
 * National numbers with a leading trunk 0, written in groups: "020 7946 0958", "(020) 7946 0958",
 * "07700 900123", "02 9876 5432". Ten or eleven digits.
 */
export const nationalPhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'certain',
  priority: 57,
  pattern: new RegExp(String.raw`(?<![\w+.-])(?:\(0[1-9]\d{0,3}\)|0[1-9]\d{0,3})[ -]\d{3,4}[ -]?\d{3,4}${EXTENSION}${END}`, 'gd'),
  validate: (value) => isDigitCountBetween(withoutExtension(value), 10, 11),
});

/** "Phone: 6105552187", "Tel. 0207 946 0958", "Fax #: 555-2187", "Mobile: +44 7700 900123": any layout after a label. */
export const labeledPhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'certain',
  priority: 61,
  pattern: new RegExp(
    String.raw`\b(?:Phone|Telephone|Tel|Ph|Mobile|Cell(?:phone)?|Fax|(?:Home|Work|Office|Daytime|Evening)[ \t]*(?:Phone|#)|Contact[ \t]+(?:Number|No|#))` +
      String.raw`(?:[ \t]*(?:#|No\.?|Number))?[ \t]*[:#.]?[ \t]*(?<v>\+?\(?\d[\d ().-]{5,22}\d${EXTENSION})${END}`,
    'gid',
  ),
  validate: (value) => isDigitCountBetween(withoutExtension(value), 7, 15),
});

/**
 * Unformatted 10-digit (or 1 + 10-digit) numbers that are valid North American phone numbers:
 * area code and exchange start with 2-9 and the area code isn't an N11 service code. Asked about,
 * since account numbers look the same.
 */
export const barePhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'suspect',
  priority: 11,
  pattern: /(?<![\w+.-])1?[2-9]\d{2}[2-9]\d{6}(?![\w-]|[.,]\d)/gd,
  validate: (value) => !/^1?[2-9]11/.test(value),
});

export function withoutExtension(value: string): string {
  return value.replace(/[ \t]*(?:x|ext\.?|extension)[ \t]*\d{1,6}$/i, '');
}

export function isDigitCountBetween(value: string, min: number, max: number): boolean {
  const digits = value.replace(/\D/g, '').length;
  return digits >= min && digits <= max;
}
