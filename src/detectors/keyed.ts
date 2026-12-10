import type { Detector, Kind, Match } from '../types.js';
import { makeMatch } from './pattern.js';

/**
 * Values in structured data, recognized by their key: JSON and JavaScript objects
 * (`"FirstName": "Jane"`, `cardId: 99812734`), query strings and form bodies
 * (`MemberId=XJH884512093&...`), `.env` files (`FIRST_NAME=Jane`) and YAML (`lastName: Doe`).
 *
 * Keys are compared after lowercasing and removing `_`, `-`, `.` and spaces, so `FirstName`,
 * `first_name` and `FIRST-NAME` are the same key. A key also matches when it ends with a listed
 * key of 5+ characters (`patientFirstName`, `primaryMemberId`), or when its last word is a shorter
 * listed key (`patientDob`, `subscriber_ssn`, but not `glob` or `cardinality`).
 */
const KEY_KINDS: ReadonlyArray<readonly [Kind, readonly string[]]> = [
  ['name', [
    'firstname', 'lastname', 'middlename', 'fullname', 'givenname', 'familyname', 'surname', 'maidenname',
    'legalname', 'preferredname', 'patientname', 'membername', 'subscribername', 'insuredname',
    'policyholdername', 'cardholdername', 'guarantorname', 'beneficiaryname', 'claimantname', 'employeename',
  ]],
  ['dateOfBirth', ['dob', 'dateofbirth', 'birthdate', 'birthday', 'birthdt']],
  ['personalDate', [
    'dos', 'dateofservice', 'servicedate', 'servicefromdate', 'servicetodate', 'servicestartdate', 'serviceenddate',
    'admitdate', 'admissiondate', 'dateofadmission', 'dischargedate', 'dateofdischarge', 'dod', 'dateofdeath',
    'deathdate', 'visitdate', 'encounterdate', 'dateofinjury', 'injurydate', 'accidentdate', 'dateofaccident',
    'proceduredate', 'surgerydate', 'incidentdate', 'lossdate', 'dateofloss',
  ]],
  ['address', [
    'address', 'street', 'streetaddress', 'address1', 'address2', 'addressline1', 'addressline2', 'homeaddress',
    'mailingaddress', 'billingaddress', 'shippingaddress', 'residentialaddress', 'patientaddress', 'memberaddress',
    'subscriberaddress',
  ]],
  ['city', ['city', 'town']],
  ['postalCode', ['zip', 'zipcode', 'zip4', 'postalcode', 'postcode']],
  ['phone', [
    'phone', 'phonenumber', 'phoneno', 'telephone', 'tel', 'mobile', 'mobilephone', 'mobilenumber', 'cell',
    'cellphone', 'fax', 'faxnumber', 'homephone', 'workphone', 'contactnumber',
  ]],
  ['creditCard', ['cardnumber', 'ccnumber', 'creditcardnumber', 'creditcard', 'cardno', 'pan', 'debitcardnumber']],
  ['cardExpiry', ['expiry', 'expirydate', 'expirationdate', 'expdate', 'ccexp', 'cardexpiry', 'cardexpiration', 'expmonthyear']],
  ['cardSecurityCode', ['cvv', 'cvv2', 'cvc', 'cvc2', 'csc', 'securitycode', 'cardverificationvalue']],
  ['ssn', ['ssn', 'socialsecuritynumber', 'socialsecurityno']],
  ['insuranceId', [
    'memberid', 'membernumber', 'memberno', 'subscriberid', 'subscribernumber', 'groupid', 'groupnumber',
    'groupno', 'policyid', 'policynumber', 'policyno', 'cardid', 'planid', 'insuranceid', 'insurancenumber',
    'medicaidid', 'medicaidnumber', 'mrn', 'medicalrecordnumber',
    'patientid', 'healthplanid',
  ]],
  ['mbi', ['mbi', 'medicareid', 'medicarenumber', 'medicarebeneficiaryidentifier']],
  ['vehicleId', ['vin', 'vehicleid', 'vehicleidentificationnumber', 'licenseplate', 'plate', 'platenumber']],
  ['iban', ['iban']],
  ['routingNumber', ['routingnumber', 'routingno', 'aba', 'abanumber', 'abaroutingnumber', 'rtn']],
  ['diagnosis', ['diagnosis', 'diagnoses', 'diagnosiscode', 'dx', 'dxcode', 'icd10', 'icd10code', 'icdcode']],
  ['medication', ['medication', 'medications', 'meds', 'drug', 'drugname', 'prescription', 'rx']],
  ['claimNumber', [
    'claimid', 'claimnumber', 'claimno', 'authorizationnumber', 'authnumber', 'priorauthnumber',
    'priorauthorizationnumber', 'referralid', 'referralnumber',
  ]],
  ['idNumber', [
    'accountnumber', 'accountno', 'acctnumber', 'acctno', 'caseid', 'casenumber', 'driverslicense',
    'driverlicense', 'licensenumber', 'passportnumber', 'passportno', 'employeeid', 'studentid', 'npi',
    'ein', 'tin', 'itin', 'taxid', 'serialnumber', 'serialno', 'imei', 'meid', 'deviceid',
  ]],
];

const EXACT = new Map<string, Kind>(KEY_KINDS.flatMap(([kind, keys]) => keys.map((k) => [k, kind] as const)));
/** Too generic to match as the end of a longer key: `ipAddress`, `emailAddress` and `mainStreet` are not addresses. */
const EXACT_ONLY = new Set(['address', 'street']);
const SUFFIXES = [...EXACT]
  .filter(([key]) => key.length >= 5 && !EXACT_ONLY.has(key))
  .sort(([a], [b]) => b.length - a.length);

export function kindForKey(key: string): Kind | undefined {
  const normalized = key.toLowerCase().replace(/[_\-. ]/g, '');
  const lastWord = keyWords(key).at(-1) ?? '';
  const byLastWord = EXACT_ONLY.has(lastWord) ? undefined : EXACT.get(lastWord);
  return EXACT.get(normalized) ?? SUFFIXES.find(([suffix]) => normalized.endsWith(suffix))?.[1] ?? byLastWord;
}

/** "patientDOB" → ["patient", "dob"], "subscriber_ssn" → ["subscriber", "ssn"]. */
function keyWords(key: string): string[] {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[_\-. ]+/).filter(Boolean);
}

/**
 * key, an optional quote around it, `:` or `=`, then the value. Quotes may be straight (`"`, `'`),
 * escaped (`\"`, as in JSON embedded in a log line or another JSON string) or curly (`“ ”`, `‘ ’`,
 * from text pasted out of a document or chat). The value is captured as `ev` (escaped), `qv`
 * (straight), `cv` (curly) or `bv` (bare).
 *
 * The value is inside a lookahead so it isn't consumed: `url=https://x.test/?MemberId=ABC123` still
 * yields the `MemberId` pair nested in the URL.
 * A bare value after `=` ends at whitespace (query strings, env files); after `:` it runs to the end of
 * the line or the next `,` / `}` / `]` (YAML, JavaScript objects), so `fullName: Jane Doe` is one value.
 */
const OPEN_QUOTE = String.raw`(?:\\?["']|[“‘])?`;
const CLOSE_QUOTE = String.raw`(?:\\?["']|[”’])?`;
const NOT_BARE = String.raw`"'“”‘’\\&;,#<>{}\[\]`;
const KEYED_VALUE = new RegExp(
  String.raw`(?<![\w.-])${OPEN_QUOTE}(?<key>[A-Za-z_][\w.-]{1,60})${CLOSE_QUOTE}[ \t]*(?<sep>[:=])[ \t]*(?=` +
    String.raw`\\"(?<ev>[^"\\\r\n]*)\\"` +
    String.raw`|(?<vq>["'])(?<qv>(?:\\.|(?!\k<vq>)[^\\\r\n])*)\k<vq>` +
    String.raw`|[“‘](?<cv>[^”’\r\n]*)[”’]` +
    String.raw`|(?<bv>[^\s${NOT_BARE}][^\r\n${NOT_BARE}]*))`,
  'gd',
);

const VALUE_GROUPS = ['ev', 'qv', 'cv'] as const;

const EMPTY = /^(?:null|nil|none|undefined|true|false|n\/a|-+)$/i;

/** Sits above the value-shape detectors (a phone-shaped member ID is still a member ID) but below SSN and secrets. */
const PRIORITY = 72;

export const keyedValue: Detector = {
  kind: 'name',
  confidence: 'certain',
  priority: PRIORITY,
  find: findKeyedValues,
};

export function findKeyedValues(text: string): Match[] {
  return [...text.matchAll(KEYED_VALUE)].flatMap((m) => {
    const kind = kindForKey(m.groups?.key ?? '');
    if (!kind) return [];
    const quotedGroup = VALUE_GROUPS.find((g) => m.groups?.[g] !== undefined);
    const span = m.indices?.groups?.[quotedGroup ?? 'bv'];
    if (!span) return [];
    const raw = text.slice(span[0], span[1]);
    const value = quotedGroup ? raw : bareValue(raw, m.groups?.sep);
    if (!isUsable(kind, value)) return [];
    return [makeMatch({ kind, confidence: 'certain', priority: PRIORITY }, value, span[0])];
  });
}

function bareValue(raw: string, sep: string | undefined): string {
  return sep === '=' ? (raw.split(/\s/)[0] ?? '') : raw.trimEnd();
}

function isUsable(kind: Kind, value: string): boolean {
  if (value.trim() === '' || EMPTY.test(value)) return false;
  if (kind === 'name') return /\p{L}/u.test(value);
  if (kind === 'dateOfBirth' || kind === 'ssn') return /\d/.test(value);
  return /[A-Za-z0-9]/.test(value);
}
