import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

/**
 * Payment-card details beyond Luhn-valid numbers (identity.ts): labeled card numbers that fail the
 * checksum (a typo is still a card number), last-four digits, expiration dates and security codes.
 */

const CARD_LABEL = String.raw`(?:(?:Credit|Debit|Payment)\s+Card|Card)(?:\s*(?:Number|Num|No\.?|#))|Credit\s+Card|Debit\s+Card|CC(?:\s*#)?|PAN|Visa|Mastercard|MasterCard|Amex|American\s+Express|Discover`;

/** "Card Number: 4111 1111 1111 1112", "CC# 4111-1111-1111-1112": 12–19 digits after a card label. */
export const labeledCardNumber: Detector = fromPattern({
  kind: 'creditCard',
  confidence: 'certain',
  priority: 71,
  pattern: new RegExp(String.raw`\b(?:${CARD_LABEL})\s*[:#]?\s*(?<v>\d(?:[ -]?\d){11,18})(?![\d-])`, 'gid'),
});

const MASK_GROUP = String.raw`(?:\*{4}|[xX]{4}|•{4}|·{4})`;

/**
 * The visible last four digits: "Visa ending in 1111", "account ends with 1111", "last 4: 1111",
 * "last four digits of SSN are 6789", "**** **** **** 1111", "XXXX-XXXX-XXXX-1111", "•••• 4242".
 */
export const lastFourDigits: Detector = fromPattern({
  kind: 'cardLastFour',
  confidence: 'certain',
  priority: 71,
  pattern: new RegExp(
    [
      // Needs a card or account word first, so "the year ending in 2026" isn't matched.
      String.raw`\b(?:card|account|acct|visa|mastercard|amex|discover|debit|credit|number)\b[^\r\n]{0,24}?\b(?:ending|ends)\s+(?:in|with)\s*:?\s*(?<v>\d{4})(?!\d)`,
      String.raw`\blast\s+(?:4|four)(?:\s+digits)?(?:\s+of\s+(?:the\s+|your\s+|my\s+)?[\w-]+(?:\s+(?:number|card|account))?)?\s*(?::|#|is|are|=)?\s*(?<v>\d{4})(?!\d)`,
      String.raw`(?<![\w*xX•·])(?:${MASK_GROUP}[ -]?){1,4}(?<v>\d{4})(?!\d)`,
    ].join('|'),
    'gid',
  ),
});

/** "Exp: 04/28", "Expires 04/2028", "Expiration Date: 4/28", "Valid Thru 04/28", "Exp. 04 / 28". */
export const cardExpiry: Detector = fromPattern({
  kind: 'cardExpiry',
  confidence: 'certain',
  priority: 71,
  pattern: /\b(?:exp(?:iry|iration|ires?)?(?:\s+date)?|valid\s+(?:thru|through|until)|good\s+thru)\.?\s*[:#]?\s*(?<v>(?:0?[1-9]|1[0-2])\s?[/-]\s?(?:\d{4}|\d{2}))(?![\d/-])/gid,
});

/** "CVV: 123", "CVC 1234", "CVV2: 737", "Security Code: 123", "CID 1234". */
export const cardSecurityCode: Detector = fromPattern({
  kind: 'cardSecurityCode',
  confidence: 'certain',
  priority: 71,
  pattern: /\b(?:CVV2?|CVC2?|CID|CSC|CV2|Card\s+Verification(?:\s+(?:Value|Code))?|Security\s+Code)\s*[:#]?\s*(?<v>\d{3,4})(?!\d)/gid,
});
