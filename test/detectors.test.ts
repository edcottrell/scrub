import { describe, expect, it } from 'vitest';
import { detectAll, groupMatches, promoteKnownNames, resolveOverlaps } from '../src/detectors/index.js';
import { passesLuhn } from '../src/detectors/identity.js';
import { DEFAULT_STOPWORDS } from '../src/detectors/stopwords.js';
import { findTitleCaseRuns } from '../src/detectors/names.js';
import type { Kind, Match } from '../src/types.js';

function found(text: string): Array<[Kind, string]> {
  return detectAll(text).map((m) => [m.kind, m.value]);
}

function certain(text: string): Array<[Kind, string]> {
  return detectAll(text).filter((m) => m.confidence === 'certain').map((m) => [m.kind, m.value]);
}

describe('contact details', () => {
  it('finds emails', () => {
    expect(found('write to jane.doe+x@mail.acme.co.uk today')).toEqual([['email', 'jane.doe+x@mail.acme.co.uk']]);
  });

  it.each(['(610) 555-2187', '610-555-2187', '610.555.2187', '+1 610 555 2187', '1-610-555-2187'])('finds US phone %s', (phone) => {
    expect(found(`call ${phone} now`)).toEqual([['phone', phone]]);
  });

  it('finds international phones', () => {
    expect(found('London: +44 20 7946 0958')).toEqual([['phone', '+44 20 7946 0958']]);
  });
});

describe('identity numbers', () => {
  it('finds dashed SSNs but not invalid ones', () => {
    expect(found('ssn 123-45-6789, bad 000-12-3456, 666-12-3456')).toEqual([['ssn', '123-45-6789']]);
  });

  it('finds labeled undashed SSNs', () => {
    expect(found('SSN: 123456789')).toEqual([['ssn', '123456789']]);
  });

  it('finds Luhn-valid card numbers only', () => {
    expect(found('card 4111 1111 1111 1111')).toEqual([['creditCard', '4111 1111 1111 1111']]);
    expect(certain('card 4111 1111 1111 1112')).toEqual([]);
  });

  it('checks Luhn', () => {
    expect(passesLuhn('79927398713')).toBe(true);
    expect(passesLuhn('79927398710')).toBe(false);
  });

  it.each(['04/17/1978', '1978-04-17', 'April 17, 1978', '4-17-78'])('finds labeled birthdates like %s', (date) => {
    expect(found(`DOB: ${date}`)).toEqual([['dateOfBirth', date]]);
  });
});

describe('labeled IDs', () => {
  it('finds insurance, claim, and account numbers', () => {
    const text = 'Member ID: XJH884512093\nClaim #: CLM-2024-0098812\nAccount Number 004417728\nPolicy No. PLN-55821-A';
    expect(found(text)).toEqual([
      ['insuranceId', 'XJH884512093'],
      ['claimNumber', 'CLM-2024-0098812'],
      ['idNumber', '004417728'],
      ['insuranceId', 'PLN-55821-A'],
    ]);
  });

  it('ignores labels followed by words', () => {
    expect(certain('Claim status: pending. Policy details below.')).toEqual([]);
  });
});

describe('web secrets', () => {
  it('finds cookie values but skips attributes and plain words', () => {
    const text = 'Set-Cookie: sid=AbC123xyz789; Path=/; HttpOnly\nCookie: theme=dark; csrftoken=Zx81kPq0LmN3';
    expect(found(text)).toEqual([
      ['cookie', 'AbC123xyz789'],
      ['cookie', 'Zx81kPq0LmN3'],
    ]);
  });

  it('finds cookies inside curl commands', () => {
    expect(found(`curl -H 'Cookie: session=9f8e7d6c5b4a3' https://x.example`)).toEqual([['cookie', '9f8e7d6c5b4a3']]);
  });

  it('finds bearer tokens and JWTs', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
    expect(found(`Authorization: Bearer abc123DEF456\n${jwt}`)).toEqual([
      ['bearerToken', 'abc123DEF456'],
      ['jwt', jwt],
    ]);
  });

  it('finds credential-like key/value pairs', () => {
    expect(found('api_key=sk_live_51HxQ2 and "password": "hunter22" and ?access_token=a8F2kQ91zP&x=1')).toEqual([
      ['secret', 'sk_live_51HxQ2'],
      ['secret', 'hunter22'],
      ['secret', 'a8F2kQ91zP'],
    ]);
  });

  it('does not treat words containing short keywords as secrets', () => {
    expect(certain('inside: 12345 and outside: 2024')).toEqual([]);
  });

  it('finds usernames in query strings and JSON', () => {
    expect(found('?user=ralvarez&page=2 {"username": "jdoe"}')).toEqual([
      ['username', 'ralvarez'],
      ['username', 'jdoe'],
    ]);
  });

  it('finds public IPv4 addresses but not loopback', () => {
    expect(found('from 73.142.18.201 via 127.0.0.1 and 999.1.1.1')).toEqual([['ipAddress', '73.142.18.201']]);
  });
});

describe('names', () => {
  const stopwords = new Set(DEFAULT_STOPWORDS);

  it('treats honorific and labeled names as certain', () => {
    expect(certain("Dr. Jane O'Brien saw Patient Name: Robert Q. Alvarez")).toEqual([
      ['name', "Jane O'Brien"],
      ['name', 'Robert Q. Alvarez'],
    ]);
  });

  it('flags Title Case runs as suspects after trimming stopwords', () => {
    const runs = findTitleCaseRuns('Dear Sarah Mitchell, The Medical Center called.', stopwords);
    expect(runs.map((m) => [m.value, m.confidence])).toEqual([['Sarah Mitchell', 'suspect']]);
  });

  it('skips runs made only of stopwords', () => {
    expect(findTitleCaseRuns('Thank You For Your Payment', stopwords)).toEqual([]);
  });

  it('flags single names after greetings', () => {
    expect(found('Hi Marcus,\nThanks,\nJane')).toEqual([
      ['name', 'Marcus'],
      ['name', 'Jane'],
    ]);
  });

  it('promotes suspects made of known name words', () => {
    const groups = promoteKnownNames(groupMatches(detectAll('Patient: Jane Q. Doe\nThanks,\nJane Doe')));
    expect(groups.map((g) => [g.value, g.confidence])).toEqual([
      ['Jane Q. Doe', 'certain'],
      ['Jane Doe', 'certain'],
    ]);
  });
});

describe('suspects', () => {
  it('flags long numbers and opaque tokens', () => {
    expect(found('values 99812734 and ZQ7781AB')).toEqual([
      ['number', '99812734'],
      ['token', 'ZQ7781AB'],
    ]);
  });

  it('treats labeled references as certain IDs', () => {
    expect(certain('ref 99812734 and ticket ZQ7781AB')).toEqual([
      ['idNumber', '99812734'],
      ['idNumber', 'ZQ7781AB'],
    ]);
  });

  it('does not flag short numbers or plain words', () => {
    expect(found('Order 12 of 2026 shipped on time')).toEqual([]);
  });
});

describe('detectAll options', () => {
  it('honors the ignore list case-insensitively', () => {
    expect(detectAll('Contact Blue Cross today', { ignore: ['blue cross'] })).toEqual([]);
  });

  it('honors extra stopwords', () => {
    expect(detectAll('Contact Blue Cross today', { extraStopwords: ['Blue', 'Cross'] })).toEqual([]);
  });
});

describe('resolveOverlaps', () => {
  const m = (kind: Kind, start: number, end: number, priority: number): Match => ({
    kind, confidence: 'certain', priority, value: 'x'.repeat(end - start), start, end,
  });

  it('keeps the higher-priority match and returns text order', () => {
    const result = resolveOverlaps([m('number', 0, 10, 10), m('ssn', 2, 8, 75), m('email', 20, 30, 80)]);
    expect(result.map((r) => r.kind)).toEqual(['ssn', 'email']);
  });
});

describe('groupMatches', () => {
  it('counts repeats and promotes to certain', () => {
    const groups = groupMatches(detectAll('a@b.co then a@b.co'));
    expect(groups).toHaveLength(1);
    expect(groups[0]?.count).toBe(2);
  });
});
