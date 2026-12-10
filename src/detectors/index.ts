import type { Detector, Group, Kind, Match } from '../types.js';
import { postalCode, streetAddress } from './address.js';
import { iban, labeledVin, mbi, routingNumber, vin } from './checksums.js';
import { cardExpiry, cardSecurityCode, labeledCardNumber, lastFourDigits } from './cards.js';
import { barePhone, e164NanpPhone, email, intlPhone, labeledPhone, nationalPhone, usPhone } from './contact.js';
import { findDateTimes, maskDateTimes } from './datetime.js';
import { creditCard, dateOfBirth, labeledSsn, personalDate, ssn } from './identity.js';
import { icd10Code, labeledDiagnosis, labeledMedication } from './health.js';
import { keyedValue } from './keyed.js';
import { internalHostname, ipv6, macAddress } from './network.js';
import { unixPathUsername, windowsPathUsername } from './paths.js';
import { apiKey, headerOnNextLine, privateKey, urlCredentials } from './secrets.js';
import { claimNumber, idNumber, insuranceId } from './labeled.js';
import { capsNameRuns, greetingName, honorificName, labeledName, lastFirstNames, titleCaseRuns } from './names.js';
import { DEFAULT_STOPWORDS } from './stopwords.js';
import { longNumber, opaqueToken } from './suspects.js';
import { bearerToken, cookie, ipAddress, jwt, secret, usernameJson, usernameParam } from './web.js';

export interface DetectOptions {
  /** Values (case-insensitive) that should never be flagged. */
  readonly ignore?: readonly string[];
  readonly extraStopwords?: readonly string[];
  /** The user's own domains whose hosts are internal (`acme.com` makes `jira.acme.com` a hostname to replace). */
  readonly internalDomains?: readonly string[];
  /**
   * Also replace what rarely identifies anyone on its own: date and time text ("Wed Dec 09",
   * "GMT-0500") and health details (diagnoses, ICD-10 codes, medications).
   */
  readonly paranoid?: boolean;
}

export function buildDetectors(extraStopwords: readonly string[] = [], internalDomains: readonly string[] = []): Detector[] {
  const stopwords = new Set([...DEFAULT_STOPWORDS, ...extraStopwords]);
  return [
    privateKey, jwt, apiKey, bearerToken, cookie, urlCredentials, secret, headerOnNextLine, usernameParam, usernameJson, unixPathUsername, windowsPathUsername, email, labeledSsn, ssn, streetAddress, postalCode, mbi, vin, labeledVin, iban, routingNumber, keyedValue, labeledCardNumber, lastFourDigits, cardExpiry, cardSecurityCode, creditCard, labeledPhone, usPhone, e164NanpPhone, intlPhone, nationalPhone, ipAddress, ipv6, macAddress, internalHostname(internalDomains),
    dateOfBirth, personalDate, icd10Code, labeledDiagnosis, labeledMedication, insuranceId, claimNumber, idNumber, labeledName, honorificName,
    lastFirstNames(stopwords), titleCaseRuns(stopwords), capsNameRuns(stopwords), greetingName(stopwords), opaqueToken, barePhone, longNumber,
  ];
}

/** Kinds reported only in paranoid mode. */
export const PARANOID_ONLY: ReadonlySet<Kind> = new Set(['dateTime', 'diagnosis', 'medication']);

export function detectAll(text: string, options: DetectOptions = {}): Match[] {
  const ignore = new Set((options.ignore ?? []).map((v) => v.toLowerCase()));
  // Suspect detectors never see date/time text, so "Wed Dec" or "Eastern Standard" is never asked
  // about. Certain detectors see everything, so a labeled date of birth is still found.
  const masked = maskDateTimes(text);
  const found = buildDetectors(options.extraStopwords, options.internalDomains)
    .flatMap((d) => d.find(d.confidence === 'suspect' ? masked : text))
    .filter((m) => options.paranoid || !PARANOID_ONLY.has(m.kind));
  if (options.paranoid) found.push(...findDateTimes(text));
  return resolveOverlaps(found.filter((m) => !ignore.has(m.value.toLowerCase())));
}

/** Keeps the highest-priority (then longest) match wherever matches overlap; returns them in text order. */
export function resolveOverlaps(matches: readonly Match[]): Match[] {
  const ranked = [...matches].sort((a, b) => b.priority - a.priority || b.end - b.start - (a.end - a.start) || a.start - b.start);
  const kept: Match[] = [];
  for (const m of ranked) {
    if (!kept.some((k) => overlaps(k, m))) kept.push(m);
  }
  return kept.sort((a, b) => a.start - b.start);
}

function overlaps(a: Match, b: Match): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Collapses matches into one group per distinct value, in order of first appearance. */
export function groupMatches(matches: readonly Match[]): Group[] {
  const groups = new Map<string, Group>();
  for (const m of matches) {
    const existing = groups.get(m.value);
    groups.set(m.value, existing ? mergeInto(existing, m) : toGroup(m));
  }
  return [...groups.values()];
}

function toGroup(m: Match): Group {
  return { kind: m.kind, confidence: m.confidence, value: m.value, count: 1, firstStart: m.start, firstEnd: m.end };
}

/** A value matched confidently anywhere is treated as certain everywhere. */
function mergeInto(group: Group, m: Match): Group {
  const promote = group.confidence === 'suspect' && m.confidence === 'certain';
  return {
    ...group,
    kind: promote ? m.kind : group.kind,
    confidence: promote ? 'certain' : group.confidence,
    count: group.count + 1,
  };
}

/**
 * A suspected name made only of words from a confidently detected name
 * ("Jane Doe" after "Patient: Jane Q. Doe") is the same person, so it is certain too.
 */
export function promoteKnownNames(groups: readonly Group[]): Group[] {
  const known = new Set(groups.filter((g) => g.kind === 'name' && g.confidence === 'certain').flatMap((g) => nameWords(g.value)));
  return groups.map((g) => (isKnownName(g, known) ? { ...g, confidence: 'certain' } : g));
}

function isKnownName(group: Group, known: ReadonlySet<string>): boolean {
  return group.kind === 'name' && group.confidence === 'suspect' && nameWords(group.value).every((w) => known.has(w));
}

function nameWords(value: string): string[] {
  return value.replace(/[’ʼ‘´′`]/g, "'").split(/[\s,]+/).filter((w) => !/^[A-Z]\.?$/.test(w)).map((w) => w.toLowerCase());
}
