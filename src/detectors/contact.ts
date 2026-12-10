import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

export const email: Detector = fromPattern({
  kind: 'email',
  confidence: 'certain',
  priority: 80,
  pattern: /(?<![\w.%+-])[A-Za-z0-9][A-Za-z0-9._%+-]*@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?![\w-])/gd,
});

/** North American numbers: (555) 123-4567, 555.123.4567, +1 555 123 4567 */
export const usPhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'certain',
  priority: 60,
  pattern: /(?<![\w+])(?:\+?1[ .-]?)?(?:\(\d{3}\)[ .-]?|\d{3}[ .-])\d{3}[ .-]\d{4}(?![\w-])/gd,
});

/** International numbers that start with + and a non-NANP country code. */
export const intlPhone: Detector = fromPattern({
  kind: 'phone',
  confidence: 'certain',
  priority: 58,
  pattern: /(?<![\w+])\+[2-9]\d{0,2}(?:[ .-]?\(?\d{1,4}\)?){2,5}(?![\w-])/gd,
  validate: (value) => isDigitCountBetween(value, 8, 15),
});

export function isDigitCountBetween(value: string, min: number, max: number): boolean {
  const digits = value.replace(/\D/g, '').length;
  return digits >= min && digits <= max;
}
