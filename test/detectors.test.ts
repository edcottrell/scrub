import { describe, expect, it } from 'vitest';
import { detectAll, groupMatches, promoteKnownNames, resolveOverlaps } from '../src/detectors/index.js';
import { ibanRemainder, isValidRoutingNumber, isValidVin } from '../src/detectors/checksums.js';
import { passesLuhn } from '../src/detectors/identity.js';
import { dateTimeSpans, maskDateTimes } from '../src/detectors/datetime.js';
import { kindForKey } from '../src/detectors/keyed.js';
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

  it.each([
    '+1 (610) 555-2187', '(610)555-2187', '+16105552187', '610-555-2187 x123', '610-555-2187 ext. 45', '+1 (610) 555-2187 extension 7',
    '+44 (0)20 7946 0958', '020 7946 0958', '(020) 7946 0958', '07700 900123', '02 9876 5432', '00 44 20 7946 0958', '0044 20 7946 0958',
    '+33 1 23 45 67 89', '+91 98765 43210', '+81-3-1234-5678',
  ])('finds phone %s whole, extension included', (phone) => {
    expect(found(`call ${phone} now`)).toEqual([['phone', phone]]);
  });

  it.each([
    ['Phone: 6105552187', '6105552187'],
    ['Fax #: 555-2187', '555-2187'],
    ['Mobile: +44 7700 900123', '+44 7700 900123'],
    ['Home Phone: (610) 555-2187 ext 9', '(610) 555-2187 ext 9'],
    ['{"phone": "610.555.2187"}', '610.555.2187'],
  ])('finds the labeled phone in %j', (text, phone) => {
    expect(certain(text)).toEqual([['phone', phone]]);
  });

  it('asks about an unformatted 10-digit number that is a valid North American phone', () => {
    expect(detectAll('call 6105552187').map((m) => [m.kind, m.confidence])).toEqual([['phone', 'suspect']]);
    expect(detectAll('id 9115551234').map((m) => m.kind)).toEqual(['number']);
  });

  it.each(['Work: 2019-2021', 'Total 1234567890.50'])('does not treat %j as a phone', (text) => {
    expect(found(text).filter(([kind]) => kind === 'phone')).toEqual([]);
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

  it.each([
    ['header name on its own line', 'set-cookie\nHcFedAuth2=AF8Zhs1q734+; path=/; secure; HttpOnly'],
    ['CRLF line endings', 'Set-Cookie\r\nHcFedAuth2=AF8Zhs1q734+; path=/\r\n'],
    ['tab-separated header table', 'set-cookie\tHcFedAuth2=AF8Zhs1q734+; path=/; secure'],
  ])('finds cookie values copied with the %s', (_form, text) => {
    expect(found(text)).toEqual([['cookie', 'AF8Zhs1q734+']]);
  });

  it('ignores prose that merely ends a line with "cookie"', () => {
    expect(found('I ate a cookie\nthen a=b happened')).toEqual([]);
  });

  it.each([
    '{"HcFedAuth2": "AF8Zhs1q734+"}',
    'document.cookie = "HcFedAuth=AF8Zhs1q734+"',
    'HcFedAuth12=AF8Zhs1q734+',
    'FedAuth=AF8Zhs1q734+',
  ])('treats FedAuth and HcFedAuth{n} values as secrets wherever they appear: %s', (text) => {
    expect(found(text)).toEqual([['secret', 'AF8Zhs1q734+']]);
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

describe('known secret formats', () => {
  // Keys are assembled at run time so the source never contains anything that looks like a real
  // credential (GitHub's push protection blocks those, even fakes).
  const fill = (n: number, unit = 'aB3'): string => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
  const KEYS = {
    github: 'gh' + 'p_' + fill(36),
    githubFineGrained: 'github' + '_pat_' + fill(40),
    stripe: ['sk', 'live', fill(24)].join('_'),
    anthropic: 'sk-' + 'ant-api03-' + fill(40),
    openai: 'sk-' + 'proj-' + fill(40),
    aws: 'AK' + 'IA' + fill(16, 'ABC2'),
    google: 'AI' + 'za' + fill(35),
    slack: 'xo' + 'xb-' + '1234-5678-' + fill(20),
  };

  it.each(Object.entries(KEYS))('finds a %s key anywhere', (_name, key) => {
    expect(found(`token was ${key}.`)).toEqual([['apiKey', key]]);
  });

  it('prefers the key format over a bearer token', () => {
    expect(found(`Authorization: Bearer ${KEYS.github}`)).toEqual([['apiKey', KEYS.github]]);
  });

  it('finds a whole PEM private key block', () => {
    const block = ['-----BEGIN', ' EC PRIVATE KEY-----\n', fill(64, 'MHcCAQ') + '\n' + fill(20, 'Ab9+/') + '\n', '-----END', ' EC PRIVATE KEY-----'].join('');
    expect(found(`key:\n${block}\nend`)).toEqual([['privateKey', block]]);
  });

  it.each([
    ['postgres://admin:S3cretPw!@db.example.com:5432/app', 'admin', 'S3cretPw!'],
    ['mongodb+srv://jdoe:hunter22@cluster0.example.net/test', 'jdoe', 'hunter22'],
    ['https://bob:pa55word@example.com/', 'bob', 'pa55word'],
  ])('finds the user name and password in %s', (url, user, password) => {
    expect(found(url)).toEqual([['username', user], ['secret', password]]);
  });

  it.each(['x-api-key\n9f8e7d6c5b4a3f2e1d0c', 'X-API-KEY\r\n9f8e7d6c5b4a3f2e1d0c', 'x-api-key\t9f8e7d6c5b4a3f2e1d0c'])(
    'finds a secret header value copied on the next line or after a tab: %j',
    (text) => {
      expect(found(text)).toEqual([['secret', '9f8e7d6c5b4a3f2e1d0c']]);
    },
  );

  it('finds Azure storage account keys', () => {
    const key = fill(40) + '==';
    expect(found(`DefaultEndpointsProtocol=https;AccountName=acme;AccountKey=${key};`)).toEqual([['secret', key]]);
  });

  it.each(['see https://example.com/docs', 'I said sk-learn is great', 'session\nended early'])('ignores %j', (text) => {
    expect(found(text)).toEqual([]);
  });
});

describe('claims-style names', () => {
  const named = (text: string): Array<[string, string]> =>
    detectAll(text).filter((m) => m.kind === 'name').map((m) => [m.confidence, m.value]);

  it.each([
    ['Patient Name: JANE Q DOE', 'JANE Q DOE'],
    ['PATIENT: DOE, JANE Q', 'DOE, JANE Q'],
    ['Subscriber: Doe, Jane', 'Doe, Jane'],
    ["PATIENT NAME: O'BRIEN, MARY-KATE DOB: 01/01/1980", "O'BRIEN, MARY-KATE"],
    ['Name: Jane Doe Phone: 555-0100', 'Jane Doe'],
  ])('replaces the labeled name in %j without the next label', (text, name) => {
    expect(named(text)).toEqual([['certain', name]]);
  });

  it.each([['Doe, Jane', 'Doe, Jane'], ['Smith, John A.', 'Smith, John A.'], ['JANE DOE called', 'JANE DOE'], ["Signed, MARY O'BRIEN", "MARY O'BRIEN"]])(
    'asks about the unlabeled name in %j',
    (text, name) => {
      expect(named(text)).toEqual([['suspect', name]]);
    },
  );

  it.each(['PLEASE NOTE: ACCOUNT SUMMARY', 'THIS IS IMPORTANT', 'CLAIM DENIED FOR MEMBER', 'Yes, Please', 'However, John said'])(
    'does not treat %j as a name',
    (text) => {
      expect(named(text)).toEqual([]);
    },
  );
});

describe('user names in file paths', () => {
  it.each([
    ['at /Users/jdoe/Projects/app/src/index.ts:12:5', 'jdoe'],
    ['cd /home/jdoe', 'jdoe'],
    ['file:///Users/jdoe/notes.txt', 'jdoe'],
    ['(/Users/jdoe)', 'jdoe'],
    ['C:\\Users\\Jane Doe\\AppData\\Local', 'Jane Doe'],
    ['"path": "C:\\\\Users\\\\jdoe\\\\Desktop"', 'jdoe'],
    ['C:\\Documents and Settings\\jdoe\\Desktop', 'jdoe'],
    ['C:\\Users\\jdoe is full', 'jdoe'],
  ])('finds the user name in %j', (text, user) => {
    expect(found(text)).toEqual([['username', user]]);
  });

  it.each(['/Users/Shared/data', 'C:\\Users\\Public\\Documents', '/home/$USER/bin', '/Users/<you>/code', '/usr/local/bin', 'see /home/'])(
    'ignores shared folders and placeholders: %j',
    (text) => {
      expect(found(text)).toEqual([]);
    },
  );
});

describe('IDs with fixed formats and check digits', () => {
  it.each([
    ['MBI: 1EG4-TE5-MK73', 'mbi', '1EG4-TE5-MK73'],
    ['medicare 1EG4TE5MK73', 'mbi', '1EG4TE5MK73'],
    ['car 1M8GDM9AXKP042788 sold', 'vehicleId', '1M8GDM9AXKP042788'],
    ['VIN: WVWZZZ1JZXW000001', 'vehicleId', 'WVWZZZ1JZXW000001'],
    ['IBAN GB82 WEST 1234 5698 7654 32', 'iban', 'GB82 WEST 1234 5698 7654 32'],
    ['DE89370400440532013000', 'iban', 'DE89370400440532013000'],
    ['Routing #: 011000015', 'routingNumber', '011000015'],
    ['Serial Number: C02XK1ZQJG5H', 'idNumber', 'C02XK1ZQJG5H'],
    ['S/N: 4CE0460D0G', 'idNumber', '4CE0460D0G'],
    ['License Plate: ABC-1234', 'vehicleId', 'ABC-1234'],
  ])('finds %j', (text, kind, value) => {
    expect(found(text)).toEqual([[kind, value]]);
  });

  it('needs a valid check digit for an unlabeled VIN, IBAN or routing number', () => {
    expect(certain('1M8GDM9AXKP042789')).toEqual([]);
    expect(certain('GB82 WEST 1234 5698 7654 33')).toEqual([]);
    expect(found('Routing #: 011000016')).not.toContainEqual(['routingNumber', '011000016']);
  });

  it('checks VINs, IBANs and routing numbers correctly', () => {
    expect(isValidVin('1M8GDM9AXKP042788')).toBe(true);
    expect(ibanRemainder('GB82WEST12345698765432')).toBe(1);
    expect(isValidRoutingNumber('011000015')).toBe(true);
    expect(isValidRoutingNumber('011000016')).toBe(false);
  });
});

describe('network identifiers', () => {
  it.each([
    ['from fe80::1ff:fe23:4567:890a%eth0', 'ipv6', 'fe80::1ff:fe23:4567:890a%eth0'],
    ['addr 2600:1f18:abcd:1234:5678:9abc:def0:1234.', 'ipv6', '2600:1f18:abcd:1234:5678:9abc:def0:1234'],
    ['AT ::FFFF:192.168.1.10', 'ipv6', '::FFFF:192.168.1.10'],
    ['MAC 00:1A:2B:3C:4D:5E', 'macAddress', '00:1A:2B:3C:4D:5E'],
    ['hw 00-1a-2b-3c-4d-5e', 'macAddress', '00-1a-2b-3c-4d-5e'],
    ['cisco 001a.2b3c.4d5e', 'macAddress', '001a.2b3c.4d5e'],
    ['ssh build-07.corp', 'hostname', 'build-07.corp'],
    ['ip-10-0-0-1.ec2.internal', 'hostname', 'ip-10-0-0-1.ec2.internal'],
    ['nas.home.arpa', 'hostname', 'nas.home.arpa'],
    ['postgres://u:p4ss@db.internal:5432/app', 'hostname', 'db.internal'],
  ])('finds %j', (text, kind, value) => {
    expect(found(text)).toContainEqual([kind, value]);
  });

  it.each(['::1 and ::', '2001:db8::1', 'at 12:30:45 PM', '00:00:00:00:00:00', 'mixed 00:1A-2B:3C:4D:5E', 'see example.com', 'Std::vector::push'])(
    'ignores %j',
    (text) => {
      expect(found(text)).toEqual([]);
    },
  );

  it('treats hosts on configured internal domains as hostnames, but not the bare domain', () => {
    const matches = detectAll('https://jira.acme.com/browse/X and acme.com', { internalDomains: ['acme.com'] });
    expect(matches.map((m) => [m.kind, m.value])).toEqual([['hostname', 'jira.acme.com']]);
  });
});

describe('health details (paranoid only)', () => {
  const paranoid = (text: string): Array<[string, string]> => detectAll(text, { paranoid: true }).map((m) => [m.kind, m.value]);

  it.each([
    ['codes M54.50, F32.A', [['diagnosis', 'M54.50'], ['diagnosis', 'F32.A']]],
    ['ICD-10: E119', [['diagnosis', 'E119']]],
    ['Diagnosis: Type 2 diabetes mellitus', [['diagnosis', 'Type 2 diabetes mellitus']]],
    ['Medications: Lisinopril 10 mg daily; Metformin 500 mg BID', [['medication', 'Lisinopril 10 mg daily; Metformin 500 mg BID']]],
    ['Rx: Atorvastatin 20mg', [['medication', 'Atorvastatin 20mg']]],
    ['{"diagnosis": "Major depressive disorder", "medication": "Sertraline 50 mg"}', [['diagnosis', 'Major depressive disorder'], ['medication', 'Sertraline 50 mg']]],
  ])('finds %j in paranoid mode only', (text, expected) => {
    expect(paranoid(text)).toEqual(expected);
    expect(found(text)).toEqual([]);
  });

  it.each(['vitamin B12 and version 1.2.3', 'Python 3.11.2', 'Condition: stable'])('ignores %j even in paranoid mode', (text) => {
    expect(paranoid(text)).toEqual([]);
  });

  it('leaves RxBIN to the insurance ID detector', () => {
    expect(found('RxBIN: 610014')).toEqual([['insuranceId', '610014']]);
  });
});

describe('payment card details', () => {
  it.each([
    ['Card Number: 4111 1111 1111 1112', 'creditCard', '4111 1111 1111 1112'],
    ['CC# 4111-1111-1111-1112', 'creditCard', '4111-1111-1111-1112'],
    ['Visa ending in 1111', 'cardLastFour', '1111'],
    ['account ends with 4242', 'cardLastFour', '4242'],
    ['last 4: 1111', 'cardLastFour', '1111'],
    ['last four digits of SSN are 6789', 'cardLastFour', '6789'],
    ['**** **** **** 1111', 'cardLastFour', '1111'],
    ['XXXX-XXXX-XXXX-1111', 'cardLastFour', '1111'],
    ['•••• 4242', 'cardLastFour', '4242'],
    ['Expiration Date: 4/2028', 'cardExpiry', '4/2028'],
    ['Valid Thru 04/28', 'cardExpiry', '04/28'],
    ['Security Code: 1234', 'cardSecurityCode', '1234'],
  ])('finds %j', (text, kind, value) => {
    expect(found(text)).toEqual([[kind, value]]);
  });

  it('finds a card number, expiration and CVV on one line, and in JSON', () => {
    expect(found('4111 1111 1111 1111 exp 04/28 CVV 737')).toEqual([
      ['creditCard', '4111 1111 1111 1111'],
      ['cardExpiry', '04/28'],
      ['cardSecurityCode', '737'],
    ]);
    expect(found('{"cardNumber": "4111111111111112", "expiry": "04/28", "cvv": "737"}')).toEqual([
      ['creditCard', '4111111111111112'],
      ['cardExpiry', '04/28'],
      ['cardSecurityCode', '737'],
    ]);
  });

  it('reads Card # and Card ID as insurance card IDs', () => {
    expect(found('Card #: XJH884512093')).toEqual([['insuranceId', 'XJH884512093']]);
    expect(found('CardId 88401723')).toEqual([['insuranceId', '88401723']]);
  });

  it.each(['expires in 30 days', 'Exp. 2026-04-01', 'chapter 1, last 4 pages', 'the year ending in 2026'])('ignores %j', (text) => {
    expect(found(text)).toEqual([]);
  });
});

describe('apostrophes in names', () => {
  const APOSTROPHES = ["'", '’', 'ʼ', '‘', '´', '′', '`'];

  it.each(APOSTROPHES)('finds whole names written with %s', (a) => {
    const name = (text: string): string[] => detectAll(text).filter((m) => m.kind === 'name').map((m) => m.value);
    expect(name(`Contact Sean O${a}Brien today`)).toEqual([`Sean O${a}Brien`]);
    expect(name(`Patient: Sean O${a}Brien`)).toEqual([`Sean O${a}Brien`]);
    expect(name(`Dr. O${a}Brien`)).toEqual([`O${a}Brien`]);
    expect(name(`PATIENT: O${a}BRIEN, SEAN`)).toEqual([`O${a}BRIEN, SEAN`]);
    expect(name(`O${a}Brien, Sean`)).toEqual([`O${a}Brien, Sean`]);
    expect(name(`SEAN O${a}BRIEN called`)).toEqual([`SEAN O${a}BRIEN`]);
    expect(name(`Hi D${a}Angelo,`)).toEqual([`D${a}Angelo`]);
    expect(found(`12 O${a}Neil St`)).toEqual([['address', `12 O${a}Neil St`]]);
  });

  it('still reads names inside Markdown code spans', () => {
    expect(found('Run `Sean Mitchell` and `npm test`')).toEqual([['name', 'Sean Mitchell']]);
  });
});

describe('addresses', () => {
  it.each([
    '123 Main St',
    '4500 N. Oak Grove Avenue, Apt 4B, Springfield, IL 62704-1234',
    '77 W 42ND ST STE 300, NEW YORK, NY 10036',
    '1600 Pennsylvania Avenue NW\nWashington, DC 20500',
    'P.O. Box 1234, Austin, Texas 78701',
    '221B Baker Street',
    '12 1/2 Elm Rd #5',
    'Springfield, IL 62704',
  ])('finds %j whole', (address) => {
    expect(certain(`Send it to ${address} today`)).toEqual([['address', address]]);
  });

  it('takes a labeled address whole, including the city after the comma', () => {
    expect(certain('Address: 742 Evergreen Terrace, Springfield, OR 97477')).toEqual([
      ['address', '742 Evergreen Terrace, Springfield, OR 97477'],
    ]);
  });

  it.each([['ZIP: 62704', '62704'], ['Zip Code 62704-1234', '62704-1234'], ['Postal Code: K1A 0B1', 'K1A 0B1'], ['Postcode: SW1A 1AA', 'SW1A 1AA']])(
    'finds the labeled postal code in %s',
    (text, code) => {
      expect(found(text)).toEqual([['postalCode', code]]);
    },
  );

  it('reads address, city and ZIP fields but not ipAddress or emailAddress', () => {
    expect(certain('{"address": "350 Fifth Avenue", "city": "New York", "billingZip": "10118", "ipAddress": "10.0.0.1"}')).toEqual([
      ['address', '350 Fifth Avenue'],
      ['city', 'New York'],
      ['postalCode', '10118'],
      ['ipAddress', '10.0.0.1'],
    ]);
    expect(kindForKey('emailAddress')).toBeUndefined();
    expect(kindForKey('mainStreet')).toBeUndefined();
  });

  it.each(['3 Easy Steps to follow', 'Call 100 Main', 'Thanks, IN 12345', 'We sold 500 Blue Ridge units'])('does not treat %j as an address', (text) => {
    expect(certain(text)).toEqual([]);
  });
});

describe('keyed values in structured data', () => {
  const JSON_RECORD = '{"MemberId": "XJH884512093", "CardId": 88401723, "GroupId": "GRP-55821", "FirstName": "Jane", "LastName": "Doe", "DateOfBirth": "1978-04-17"}';

  it('finds member, card and group IDs, names and dates of birth by their JSON keys', () => {
    expect(certain(JSON_RECORD)).toEqual([
      ['insuranceId', 'XJH884512093'],
      ['insuranceId', '88401723'],
      ['insuranceId', 'GRP-55821'],
      ['name', 'Jane'],
      ['name', 'Doe'],
      ['dateOfBirth', '1978-04-17'],
    ]);
  });

  it.each([
    ['FirstName', 'name'], ['first_name', 'name'], ['FIRST-NAME', 'name'], ['patientFirstName', 'name'],
    ['memberId', 'insuranceId'], ['primaryMemberId', 'insuranceId'], ['cardId', 'insuranceId'], ['group_id', 'insuranceId'],
    ['dob', 'dateOfBirth'], ['patientDOB', 'dateOfBirth'], ['date_of_birth', 'dateOfBirth'], ['claimNumber', 'claimNumber'],
    ['subscriber_ssn', 'ssn'], ['accountNumber', 'idNumber'],
  ] as const)('maps key %s to %s', (key, kind) => {
    expect(kindForKey(key)).toBe(kind);
  });

  it.each(['name', 'groupName', 'glob', 'cardinality', 'lastUpdated', 'url'])('ignores key %s', (key) => {
    expect(kindForKey(key)).toBeUndefined();
  });

  it('reads query strings, env files, YAML and JavaScript objects', () => {
    expect(certain('?MemberId=XJH884512093&FirstName=Jane')).toEqual([['insuranceId', 'XJH884512093'], ['name', 'Jane']]);
    expect(certain('LAST_NAME="Van Doren"\nfullName: Jane Q. Doe\npatientDob: 1978-04-17')).toEqual([
      ['name', 'Van Doren'],
      ['name', 'Jane Q. Doe'],
      ['dateOfBirth', '1978-04-17'],
    ]);
    expect(certain("{ firstName: 'Jane', groupId: null, cardId: \"\" }")).toEqual([['name', 'Jane']]);
  });

  it('reads JSON with escaped or curly quotes', () => {
    const expected = [['insuranceId', '12345'], ['name', 'Jane'], ['dateOfBirth', '1978-04-17']];
    expect(certain(String.raw`{"body": "{\"GroupId\":\"12345\",\"FirstName\":\"Jane\",\"DateOfBirth\":\"1978-04-17\"}"}`)).toEqual(expected);
    expect(certain('“GroupId”: “12345”, “FirstName”: “Jane”, “DateOfBirth”: “1978-04-17”')).toEqual(expected);
  });

  it('finds pairs nested inside another value', () => {
    expect(certain('url=https://x.example/a?MemberId=ABC123')).toEqual([['insuranceId', 'ABC123']]);
  });

  it('labels member IDs as insurance IDs, not usernames', () => {
    expect(certain('?member_id=ABC12345&user_id=jdoe42')).toEqual([['insuranceId', 'ABC12345'], ['username', 'jdoe42']]);
  });
});

describe('dates of birth', () => {
  it.each([
    ['DOB: 04/17/1978', '04/17/1978'],
    ['D.O.B. 4/17/78', '4/17/78'],
    ['Date of Birth: 1978/04/17', '1978/04/17'],
    ['DOB: 17 April 1978', '17 April 1978'],
    ['DOB: 17-Apr-1978', '17-Apr-1978'],
    ['Birthdate: April 17th, 1978', 'April 17th, 1978'],
    ['born on Apr. 17, 1978', 'Apr. 17, 1978'],
    ['DOB:19780417', '19780417'],
    ['Birthday: 1978-04-17T00:00:00Z', '1978-04-17T00:00:00Z'],
  ])('finds %s', (text, value) => {
    expect(certain(text)).toEqual([['dateOfBirth', value]]);
  });
});

describe('other dates about a person', () => {
  it.each([
    ['Date of Service: 01/02/2026', ['01/02/2026']],
    ['Dates of Service: 01/02/2026 - 01/05/2026', ['01/02/2026', '01/05/2026']],
    ['DOS 01/02/2026 through 01/05/2026', ['01/02/2026', '01/05/2026']],
    ['Admit Date 2026-01-02', ['2026-01-02']],
    ['Discharged on Jan 5, 2026', ['Jan 5, 2026']],
    ['DOD: 3/4/2025', ['3/4/2025']],
    ['Date of Death: Tuesday, March 4, 2025', ['March 4, 2025']],
    ['Service From Date: 1/2/26', ['1/2/26']],
    ['{"serviceDate": "2026-01-02", "dischargeDate": "01/05/2026"}', ['2026-01-02', '01/05/2026']],
  ])('finds the dates in %j', (text, dates) => {
    expect(certain(text)).toEqual(dates.map((d) => ['personalDate', d]));
  });

  it.each(['The service was great on 01/02/2026', 'DOI: 10.1000/182'])('leaves unlabeled or non-date values alone: %j', (text) => {
    expect(certain(text)).toEqual([]);
  });
});

describe('dates and times', () => {
  const JS_DATE = 'Wed Dec 09 2026 20:59:20 GMT-0500 (Eastern Standard Time)';
  const spansIn = (text: string): string[] => dateTimeSpans(text).map((s) => text.slice(s.start, s.end));

  it.each([
    JS_DATE,
    'Sent: Wednesday, December 9, 2026 8:59 PM',
    'Meeting Wed Dec 9 at 3pm Pacific Daylight Time, UTC+05:30, Central European Summer Time',
    'Mon Jan 5 10:00:00 EST 2026; Thu Sep 17 UTC; 2026-12-09T20:59:20.123-05:00',
  ])('never flags date and time text by default: %s', (text) => {
    expect(found(text)).toEqual([]);
  });

  it('finds whole date phrases, offsets, zone names and ISO timestamps', () => {
    expect(spansIn(JS_DATE)).toEqual(['Wed Dec 09 2026 20:59:20 GMT-0500', 'Eastern Standard Time']);
    expect(spansIn('at UTC+05:30 or GMT+1')).toEqual(['UTC+05:30', 'GMT+1']);
    expect(spansIn('Coordinated Universal Time and Eastern Time')).toEqual(['Coordinated Universal Time', 'Eastern Time']);
    expect(spansIn('logged 2026-12-09T20:59:20-05:00')).toEqual(['2026-12-09T20:59:20-05:00']);
  });

  it('needs a weekday or month name before treating numbers as a date', () => {
    expect(spansIn('Order 12 of 2026, room 4 5')).toEqual([]);
  });

  it('still finds names next to dates, including names that are also date words', () => {
    expect(found('Contact Sarah Mitchell Wed Dec 9 at 3pm Eastern Time')).toEqual([['name', 'Sarah Mitchell']]);
    expect(found('Jan Smith and Sun Li met on June 5th')).toEqual([['name', 'Jan Smith'], ['name', 'Sun Li']]);
    expect(found('Jane Doe Eastern Standard Time')).toEqual([['name', 'Jane Doe']]);
  });

  it('keeps certain detectors working on date-shaped values', () => {
    expect(certain('DOB: April 17, 1978. Ref: 2026-12-09-0001')).toEqual([
      ['dateOfBirth', 'April 17, 1978'],
      ['idNumber', '2026-12-09-0001'],
    ]);
  });

  it('reports dates and times as certain matches in paranoid mode', () => {
    const matches = detectAll(`Sarah Mitchell wrote on ${JS_DATE}`, { paranoid: true });
    expect(matches.map((m) => [m.kind, m.confidence, m.value])).toEqual([
      ['name', 'suspect', 'Sarah Mitchell'],
      ['dateTime', 'certain', 'Wed Dec 09 2026 20:59:20 GMT-0500'],
      ['dateTime', 'certain', 'Eastern Standard Time'],
    ]);
  });

  it('lets a labeled date of birth win over a date in paranoid mode', () => {
    expect(detectAll('DOB: April 17, 1978', { paranoid: true }).map((m) => m.kind)).toEqual(['dateOfBirth']);
  });

  it('masks without moving offsets', () => {
    const masked = maskDateTimes(`Hi ${JS_DATE}!`);
    expect(masked).toHaveLength(JS_DATE.length + 4);
    expect(masked.startsWith('Hi \u0000')).toBe(true);
    expect(masked.endsWith('\u0000)!')).toBe(true);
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
