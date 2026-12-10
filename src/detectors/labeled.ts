import type { Detector, Kind } from '../types.js';
import { fromPattern } from './pattern.js';

/** An ID-like token of 5+ characters containing at least one digit. */
const ID_VALUE = String.raw`(?<v>(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{3,}[A-Z0-9])(?![\w-])`;
const LABEL_SUFFIX = String.raw`(?:\s*(?:#|no\.?|num(?:ber)?|id|code))?`;

/** Builds a detector for IDs that follow a label, e.g. "Member ID: XJH123456789". */
export function labeledId(kind: Kind, labels: readonly string[], priority = 50): Detector {
  const pattern = new RegExp(
    String.raw`\b(?:${labels.join('|')})${LABEL_SUFFIX}\s*[:#]?\s*${ID_VALUE}`,
    'gid',
  );
  return fromPattern({ kind, confidence: 'certain', priority, pattern });
}

export const insuranceId = labeledId('insuranceId', [
  String.raw`member(?:\s+id)?`,
  'subscriber',
  String.raw`card(?=\s*(?:#|id\b|no\b|num))`,
  String.raw`policy(?:\s*holder)?`,
  'group',
  'insurance',
  String.raw`health\s+plan`,
  'plan',
  'medicaid',
  'medicare',
  'MBI',
  'patient',
  'MRN',
  String.raw`medical\s+record`,
  'RxBIN',
  'RxPCN',
  'RxGrp',
]);

export const claimNumber = labeledId('claimNumber', [
  'claim',
  String.raw`prior\s+auth(?:orization)?`,
  'authorization',
  'referral',
  'EOB',
]);

export const idNumber = labeledId('idNumber', [
  'account',
  'acct',
  'a/c',
  'case',
  'ticket',
  'reference',
  'ref',
  'confirmation',
  'invoice',
  'order',
  'tracking',
  'routing',
  'loan',
  'license',
  'licence',
  'passport',
  'DL',
  'employee',
  'student',
  'customer',
  'NPI',
  'serial',
  String.raw`S\/N`,
  'IMEI',
  'MEID',
  String.raw`device(?=\s*(?:id|serial|#))`,
  String.raw`(?:license\s+)?plate`,
  'EIN',
  'TIN',
  'ITIN',
], 48);
