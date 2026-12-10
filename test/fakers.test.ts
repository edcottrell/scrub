import { describe, expect, it } from 'vitest';
import { passesLuhn } from '../src/detectors/identity.js';
import { createFaker, firstDifferent, redact, ReplacementBook } from '../src/fakers/index.js';
import { fakeAddress, fakePostalCode } from '../src/fakers/address.js';
import { fakeIban, fakeMbi, fakeRoutingNumber, fakeVin } from '../src/fakers/checksums.js';
import { fakeCardExpiry, fakeDigits } from '../src/fakers/cards.js';
import { fakeDateTime } from '../src/fakers/datetime.js';
import { fakeDiagnosis, fakeMedication } from '../src/fakers/health.js';
import { fakeHostname, fakeIpv6, fakeMacAddress } from '../src/fakers/network.js';
import { ibanRemainder, isValidRoutingNumber, isValidVin, MBI_PATTERN } from '../src/detectors/checksums.js';
import { fakeApiKey, fakePrivateKey } from '../src/fakers/secrets.js';
import { charSourceFrom, fakeByShape, hexCasing, matchCase, pourDigits } from '../src/fakers/shape.js';
import { fakeCreditCard, fakeDate, fakeRecentDate, fakeEmail, fakeIpAddress, fakeJwt, fakeName, fakePhone, fakeSsn, formatLike } from '../src/fakers/values.js';

const faker = () => createFaker(1234);
const shapeOf = (s: string): string => s.replace(/[0-9]/g, '9').replace(/[a-z]/g, 'a').replace(/[A-Z]/g, 'A');

describe('fakeByShape', () => {
  it.each(['AB12-cd34', 'XJH884512093', 'abc_DEF-123', 'PLN-55821-A'])('keeps character classes for %s', (value) => {
    const fake = fakeByShape(value, charSourceFrom(faker()));
    expect(shapeOf(fake)).toBe(shapeOf(value));
    expect(fake).not.toBe(value);
  });

  it('keeps hex strings hex', () => {
    const fake = fakeByShape('8f3a9c2e7b1d4f6a', charSourceFrom(faker()));
    expect(fake).toMatch(/^[0-9a-f]{16}$/);
  });

  it('keeps leading zeros and non-zero leads', () => {
    const fake = fakeByShape('0044 5123', charSourceFrom(faker()));
    expect(fake[0]).toBe('0');
    expect(fake[5]).not.toBe('0');
  });
});

describe('shape helpers', () => {
  it('detects hex casing', () => {
    expect(hexCasing('deadbeef01')).toBe('lower');
    expect(hexCasing('DEADBEEF01')).toBe('upper');
    expect(hexCasing('deadbeef')).toBeUndefined();
    expect(hexCasing('xyz12345')).toBeUndefined();
  });

  it('pours digits into a template', () => {
    expect(pourDigits('(___) ' + '000-0000', '5551234')).toBe('(___) 555-1234');
  });

  it('matches case', () => {
    expect(matchCase('SMITH', 'Jones')).toBe('JONES');
    expect(matchCase('smith', 'Jones')).toBe('jones');
    expect(matchCase('Smith', 'Jones')).toBe('Jones');
  });
});

describe('value fakers', () => {
  it('fakes emails on reserved example domains', () => {
    expect(fakeEmail('jane@acme.com', faker())).toMatch(/^[a-z0-9._+-]+@example\.(com|net|org)$/);
  });

  it('keeps extensions, country codes and the trunk 0 of national numbers', () => {
    expect(fakePhone('+1 (610) 555-2187 x123', faker())).toMatch(/^\+1 \(\d{3}\) 555-01\d\d x\d{3}$/);
    expect(fakePhone('0044 20 7946 0958', faker())).toMatch(/^0044 \d{2} \d{4} \d{4}$/);
    for (let seed = 0; seed < 30; seed++) {
      expect(fakePhone('(020) 7946 0958', createFaker(seed))).toMatch(/^\(0[1-9]\d\) \d{4} \d{4}$/);
      expect(fakePhone('02 9876 5432', createFaker(seed))).toMatch(/^0[1-9] \d{4} \d{4}$/);
    }
  });

  it('fakes US phones as 555-01xx in the same format', () => {
    expect(fakePhone('(610) 555-2187', faker())).toMatch(/^\(\d{3}\) 555-01\d\d$/);
    expect(fakePhone('+1 610 555 2187', faker())).toMatch(/^\+1 \d{3} 555 01\d\d$/);
  });

  it('keeps international country codes', () => {
    expect(fakePhone('+44 20 7946 0958', faker())).toMatch(/^\+44 \d\d \d{4} \d{4}$/);
  });

  it('fakes valid-looking SSNs in the same format', () => {
    const ssn = fakeSsn('123-45-6789', faker());
    expect(ssn).toMatch(/^(?!000|666|9)\d{3}-(?!00)\d{2}-(?!0000)\d{4}$/);
    expect(fakeSsn('123456789', faker())).toMatch(/^\d{9}$/);
  });

  it('fakes Luhn-valid cards with the same network digit and spacing', () => {
    const card = fakeCreditCard('4111 1111 1111 1111', faker());
    expect(card).toMatch(/^4\d{3} \d{4} \d{4} \d{4}$/);
    expect(passesLuhn(card)).toBe(true);
  });

  it('fakes IPs in documentation ranges', () => {
    expect(fakeIpAddress('73.142.18.201', faker())).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/);
  });

  it('fakes decodable JWTs', () => {
    const jwt = fakeJwt('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghij', faker());
    const [header, payload, signature] = jwt.split('.');
    expect(JSON.parse(Buffer.from(header ?? '', 'base64url').toString())).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(JSON.parse(Buffer.from(payload ?? '', 'base64url').toString())).toHaveProperty('sub');
    expect(signature).toHaveLength(10);
  });

  it.each([
    ['1978-04-17', /^\d{4}-\d{2}-\d{2}$/],
    ['04/17/1978', /^\d{2}\/\d{2}\/\d{4}$/],
    ['4-7-78', /^\d{1,2}-\d{1,2}-\d{2}$/],
    ['April 17, 1978', /^[A-Z][a-z]{3,8} \d{1,2}, \d{4}$/],
    ['Apr. 17 1978', /^[A-Z][a-z]{2}\. \d{1,2} \d{4}$/],
  ])('fakes dates like %s in the same format', (original, pattern) => {
    expect(fakeDate(original, faker())).toMatch(pattern);
  });

  it('formats dates exactly', () => {
    const date = new Date(Date.UTC(1990, 0, 5));
    expect(formatLike('04/17/1978', date)).toBe('01/05/1990');
    expect(formatLike('4/7/78', date)).toBe('1/5/90');
    expect(formatLike('APRIL 17, 1978', date)).toBe('JANUARY 5, 1990');
    expect(formatLike('April 17th, 1978', date)).toBe('January 5th, 1990');
    expect(formatLike('17 April 1978', date)).toBe('5 January 1990');
    expect(formatLike('17-Apr-1978', date)).toBe('5-Jan-1990');
    expect(formatLike('June 1, 1978', date)).toBe('January 5, 1990');
    expect(formatLike('1978/04/17', date)).toBe('1990/01/05');
    expect(formatLike('19780417', date)).toBe('19900105');
    expect(formatLike('1978-04-17T00:00:00Z', date)).toBe('1990-01-05T00:00:00Z');
  });

  it('fakes names word by word and consistently', () => {
    const words = new Map<string, string>();
    const f = faker();
    const full = fakeName('Jane Q. Doe', f, words);
    const short = fakeName('Doe', f, words);
    expect(full).toMatch(/^\S+ [A-Z]\. \S+$/);
    expect(full.endsWith(short)).toBe(true);
  });
});

describe('fakeRecentDate', () => {
  it('writes a date from the last ten years in the original format', () => {
    for (let seed = 0; seed < 20; seed++) {
      const fake = fakeRecentDate('01/02/2026', createFaker(seed));
      const [m = 0, d = 0, y = 0] = fake.split('/').map(Number);
      expect(fake).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
      expect(new Date(y, m - 1, d).getTime()).toBeLessThanOrEqual(Date.now());
      expect(y).toBeGreaterThanOrEqual(new Date().getFullYear() - 10);
    }
  });
});

describe('fakeName across formats', () => {
  it('keeps one fake person across Title Case, ALL CAPS and Last, First, with each form keeping its own case', () => {
    const f = faker();
    const words = new Map<string, string>();
    const [first = '', initial = '', last = ''] = fakeName('Jane Q. Doe', f, words).split(' ');
    expect(fakeName('DOE, JANE Q', f, words)).toBe(`${last.toUpperCase()}, ${first.toUpperCase()} ${initial.replace('.', '')}`);
    expect(fakeName('Doe, Jane', f, words)).toBe(`${last}, ${first}`);
    expect(fakeName('jane doe', f, words)).toBe(`${first.toLowerCase()} ${last.toLowerCase()}`);
  });
});

describe('ReplacementBook', () => {
  it('returns the same replacement for the same value', () => {
    const book = new ReplacementBook(faker());
    const a = book.replacementFor('email', 'jane@acme.com', 'fake');
    expect(book.replacementFor('email', 'jane@acme.com', 'fake')).toBe(a);
    expect(a).not.toBe('jane@acme.com');
  });

  it('redacts and keeps', () => {
    const book = new ReplacementBook(faker());
    expect(book.replacementFor('ssn', '123-45-6789', 'redact')).toBe('***-**-****');
    expect(book.replacementFor('ssn', '123-45-6789', 'keep')).toBe('123-45-6789');
  });

  it('is repeatable with a seed', () => {
    const a = new ReplacementBook(createFaker(9)).replacementFor('name', 'Jane Doe', 'fake');
    const b = new ReplacementBook(createFaker(9)).replacementFor('name', 'Jane Doe', 'fake');
    expect(a).toBe(b);
  });
});

describe('secret fakes', () => {
  it('keeps the provider prefix and the shape of the rest', () => {
    const key = 'sk-' + 'ant-api03-' + 'aB3_'.repeat(10);
    const fake = fakeApiKey(key, faker());
    expect(fake.startsWith('sk-ant-api03-')).toBe(true);
    expect(fake).toHaveLength(key.length);
    expect(fake).not.toBe(key);
  });

  it('keeps PEM BEGIN/END and header lines and the line lengths', () => {
    const begin = '-----BEGIN' + ' RSA PRIVATE KEY-----';
    const end = '-----END' + ' RSA PRIVATE KEY-----';
    const block = [begin, 'Proc-Type: 4,ENCRYPTED', 'MIIEowIBAAKCAQEA7x9', 'Zz09+/Q==', end].join('\n');
    const lines = fakePrivateKey(block, faker()).split('\n');
    expect(lines[0]).toBe(begin);
    expect(lines[1]).toBe('Proc-Type: 4,ENCRYPTED');
    expect(lines[2]).toHaveLength(19);
    expect(lines[2]).not.toBe('MIIEowIBAAKCAQEA7x9');
    expect(lines[3]).toMatch(/^[A-Za-z0-9]{4}\+\/[A-Za-z0-9]==$/);
    expect(lines[4]).toBe(end);
  });
});

describe('checksum ID fakes', () => {
  it.each(Array.from({ length: 10 }, (_, seed) => seed))('stay valid (seed %i)', (seed) => {
    const f = createFaker(seed);
    expect(fakeMbi('1EG4-TE5-MK73', f)).toMatch(new RegExp(`^${MBI_PATTERN}$`));
    expect(fakeMbi('1EG4-TE5-MK73', f)).toMatch(/^\w{4}-\w{3}-\w{4}$/);
    const vin = fakeVin('1M8GDM9AXKP042788', f);
    expect(isValidVin(vin)).toBe(true);
    expect(vin.slice(0, 3)).toBe('1M8');
    const iban = fakeIban('GB82 WEST 1234 5698 7654 32', f);
    expect(ibanRemainder(iban)).toBe(1);
    expect(iban).toMatch(/^GB\d{2}( [A-Z0-9]{4}){4} [A-Z0-9]{2}$/);
    expect(isValidRoutingNumber(fakeRoutingNumber('011000015', f))).toBe(true);
  });
});

describe('network fakes', () => {
  it('uses the IPv6 documentation range and keeps the zone', () => {
    expect(fakeIpv6('fe80::1ff:fe23:4567:890a%eth0', faker())).toMatch(/^2001:db8::[0-9a-f:]+%eth0$/);
    expect(fakeIpv6('2600:1f18:abcd:1234:5678:9abc:def0:1234', faker()).split(':')).toHaveLength(8);
  });

  it('makes locally administered MACs in the same format', () => {
    for (let seed = 0; seed < 10; seed++) {
      const fake = fakeMacAddress('00:1A:2B:3C:4D:5E', createFaker(seed));
      expect(fake).toMatch(/^[0-9A-F]([26AE]):([0-9A-F]{2}:){4}[0-9A-F]{2}$/);
    }
    expect(fakeMacAddress('001a.2b3c.4d5e', faker())).toMatch(/^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/);
  });

  it('keeps internal suffixes and only the top-level part of other domains', () => {
    expect(fakeHostname('build-07.corp', faker())).toMatch(/^[a-z]+-\d{2}\.corp$/);
    expect(fakeHostname('nas.home.arpa', faker())).toMatch(/^[a-z0-9-]+\.home\.arpa$/);
    const own = fakeHostname('jira.acme.com', faker());
    expect(own).toMatch(/^[a-z0-9-]+\.[a-z0-9-]+\.com$/);
    expect(own).not.toContain('acme');
  });
});

describe('health fakes', () => {
  it('keeps ICD-10 code shapes and never produces a U code', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(fakeDiagnosis('E11.9', createFaker(seed))).toMatch(/^[A-TV-Z]\d\d\.\d$/);
      expect(fakeDiagnosis('E119', createFaker(seed))).toMatch(/^[A-TV-Z]\d{3}$/);
    }
  });

  it('replaces drug names and doses but keeps units and directions', () => {
    const fake = fakeMedication('Lisinopril 10 mg daily; Metformin 500 mg BID', faker());
    expect(fake).toMatch(/^[A-Z][a-z]+ \d{2} mg daily; [A-Z][a-z]+ \d{3} mg BID$/);
    expect(fake).not.toMatch(/Lisinopril|Metformin/);
  });
});

describe('card detail fakes', () => {
  it('makes a future expiration in the same layout', () => {
    const thisYear = new Date().getFullYear();
    for (let seed = 0; seed < 20; seed++) {
      const [month = '', year = ''] = fakeCardExpiry('04/28', createFaker(seed)).split('/');
      expect(month).toMatch(/^(0[1-9]|1[0-2])$/);
      expect(2000 + Number(year)).toBeGreaterThan(thisYear);
    }
    expect(fakeCardExpiry('4/2028', faker())).toMatch(/^\d{1,2}\/20\d{2}$/);
  });

  it('keeps the digit count of last-four digits and security codes', () => {
    expect(fakeDigits('1234', faker())).toMatch(/^\d{4}$/);
    expect(fakeDigits('737', faker())).toMatch(/^\d{3}$/);
  });
});

describe('fakeAddress', () => {
  it('fakes the number, street, unit, city and ZIP, and keeps the suffix, directions and state', () => {
    const fake = fakeAddress('4500 N. Oak Grove Avenue, Apt 4B, Springfield, IL 62704-1234', faker());
    expect(fake).toMatch(/^[1-9]\d{3} N\. [A-Z][\w'-]+ Avenue, Apt \d[A-Z], [A-Z][\w' -]+, IL \d{5}-\d{4}$/);
    expect(fake).not.toMatch(/Oak|Grove|Springfield|4500|62704/);
  });

  it('keeps ALL CAPS, ordinal streets, half numbers and line breaks', () => {
    expect(fakeAddress('77 W 42ND ST STE 300, NEW YORK, NY 10036', faker())).toMatch(/^\d{2} W \d{1,2}(ST|ND|RD|TH) ST STE \d{3}, [A-Z' -]+, NY \d{5}$/);
    expect(fakeAddress('12 1/2 Elm Rd', faker())).toMatch(/^\d{2} 1\/2 [A-Z][\w'-]+ Rd$/);
    expect(fakeAddress('1600 Pennsylvania Avenue NW\nWashington, DC 20500', faker())).toMatch(/^\d{4} [A-Z][\w'-]+ Avenue NW\n[A-Z][\w' -]+, DC \d{5}$/);
  });

  it('fakes PO boxes and postal codes by shape', () => {
    expect(fakeAddress('P.O. Box 1234', faker())).toMatch(/^P\.O\. Box \d{4}$/);
    expect(fakePostalCode('SW1A 1AA', faker())).toMatch(/^[A-Z]{2}\d[A-Z] \d[A-Z]{2}$/);
  });
});

describe('fakeDateTime', () => {
  const WEEKDAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
  const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';

  it('fakes a JavaScript date string piece by piece, keeping its layout', () => {
    const fake = fakeDateTime('Wed Dec 09 2026 20:59:20 GMT-0500', faker());
    expect(fake).toMatch(new RegExp(`^${WEEKDAY} ${MONTH} (0[1-9]|1\\d|2[0-8]) 20[0-3]\\d ([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d GMT[+-](0[1-9]|1[0-2])00$`));
  });

  it('keeps full names full, abbreviations short, and ordinals correct', () => {
    expect(fakeDateTime('Wednesday, December 9th', faker())).toMatch(/^[A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}(st|nd|rd|th)$/);
    for (let seed = 0; seed < 50; seed++) {
      const [, day = '', suffix] = /(\d+)(st|nd|rd|th)$/.exec(fakeDateTime('Dec 9th', createFaker(seed))) ?? [];
      const n = Number(day);
      const expected = n >= 11 && n <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
      expect(suffix, `day ${day}`).toBe(expected);
    }
    expect(fakeDateTime('WED DEC', faker())).toMatch(new RegExp(`^${WEEKDAY.toUpperCase()} ${MONTH.toUpperCase()}$`));
  });

  it('keeps 12-hour times 12-hour', () => {
    expect(fakeDateTime('Dec 9, 2026 8:59 PM', faker())).toMatch(/^[A-Z][a-z]{2} \d{1,2}, 20[0-3]\d ([1-9]|1[0-2]):[0-5]\d PM$/);
  });

  it('fakes ISO timestamps with valid parts', () => {
    expect(fakeDateTime('2026-12-09T20:59:20.123-05:00', faker())).toMatch(/^20[0-3]\d-(0[1-9]|1[0-2])-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}[+-]\d{2}:00$/);
  });

  it('replaces a zone name with a different zone name', () => {
    const fake = fakeDateTime('Eastern Standard Time', faker());
    expect(fake).toMatch(/ Time$/);
    expect(fake).not.toBe('Eastern Standard Time');
  });

  it('is used for the dateTime kind', () => {
    const book = new ReplacementBook(faker());
    expect(book.replacementFor('dateTime', 'Wed Dec 09', 'fake')).toMatch(new RegExp(`^${WEEKDAY} ${MONTH} \\d{2}$`));
    expect(book.replacementFor('dateTime', 'Wed Dec 09', 'redact')).toBe('*** *** **');
  });
});

describe('redact', () => {
  it('stars letters and digits only', () => {
    expect(redact('jane.doe@acme.com')).toBe('****.***@****.***');
  });
});

describe('firstDifferent', () => {
  it('falls back to redaction when the generator keeps returning the original', () => {
    expect(firstDifferent(() => 'same', 'same', 3)).toBe('****');
  });
});
