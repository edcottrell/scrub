export const KINDS = [
  'email',
  'phone',
  'ssn',
  'creditCard',
  'cardLastFour',
  'cardExpiry',
  'cardSecurityCode',
  'ipAddress',
  'ipv6',
  'macAddress',
  'hostname',
  'jwt',
  'bearerToken',
  'cookie',
  'secret',
  'apiKey',
  'privateKey',
  'username',
  'insuranceId',
  'claimNumber',
  'idNumber',
  'mbi',
  'vehicleId',
  'iban',
  'routingNumber',
  'dateOfBirth',
  'personalDate',
  'dateTime',
  'diagnosis',
  'medication',
  'address',
  'city',
  'postalCode',
  'name',
  'number',
  'token',
] as const;

export type Kind = (typeof KINDS)[number];

/** `certain` values are replaced automatically; `suspect` values are put to the user. */
export type Confidence = 'certain' | 'suspect';

export type Action = 'fake' | 'redact' | 'keep';

export interface Match {
  readonly kind: Kind;
  readonly confidence: Confidence;
  readonly priority: number;
  readonly value: string;
  readonly start: number;
  readonly end: number;
}

export interface Detector {
  readonly kind: Kind;
  readonly confidence: Confidence;
  readonly priority: number;
  find(text: string): Match[];
}

/** All occurrences of one distinct value. */
export interface Group {
  readonly kind: Kind;
  readonly confidence: Confidence;
  readonly value: string;
  readonly count: number;
  readonly firstStart: number;
  readonly firstEnd: number;
}

export interface ReportEntry {
  readonly kind: Kind;
  readonly confidence: Confidence;
  readonly original: string;
  readonly replacement: string;
  readonly action: Action;
  readonly count: number;
}

export function isKind(value: unknown): value is Kind {
  return typeof value === 'string' && (KINDS as readonly string[]).includes(value);
}

export function isAction(value: unknown): value is Action {
  return value === 'fake' || value === 'redact' || value === 'keep';
}
