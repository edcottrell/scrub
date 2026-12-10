import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

/** Long bare digit strings (account numbers, unformatted phones, IDs). */
export const longNumber: Detector = fromPattern({
  kind: 'number',
  confidence: 'suspect',
  priority: 10,
  pattern: /(?<![\w.,-])\d{6,}(?![\w-]|[.,]\d)/gd,
});

/**
 * Mixed letter/digit tokens of 8+ characters with at least two digits (IDs, keys, hashes).
 * Trailing `=` is base64 padding, but a token followed by `=` and more text is a key name
 * (`HcFedAuth12=…`), not a value, so it is skipped.
 */
export const opaqueToken: Detector = fromPattern({
  kind: 'token',
  confidence: 'suspect',
  priority: 12,
  pattern: /(?<![\w=+/-])(?=[\w-]*\d[\w-]*\d)(?=[\w-]*[A-Za-z])[A-Za-z0-9][\w-]{6,}[A-Za-z0-9](?![\w-])(?!=+[^\s=;,&"'<>])=*/gd,
});
