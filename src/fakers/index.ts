import { Faker, base, en } from '@faker-js/faker';
import type { Action, Kind } from '../types.js';
import { fakeAddress, fakeCity, fakePostalCode } from './address.js';
import { fakeIban, fakeMbi, fakeRoutingNumber, fakeVin } from './checksums.js';
import { fakeCardExpiry, fakeDigits } from './cards.js';
import { fakeDateTime } from './datetime.js';
import { fakeDiagnosis, fakeMedication } from './health.js';
import { fakeHostname, fakeIpv6, fakeMacAddress } from './network.js';
import { fakeApiKey, fakePrivateKey } from './secrets.js';
import { charSourceFrom, fakeByShape } from './shape.js';
import { fakeCreditCard, fakeDate, fakeRecentDate, fakeEmail, fakeIpAddress, fakeJwt, fakeName, fakePhone, fakeSsn } from './values.js';

export function createFaker(seed?: number): Faker {
  const faker = new Faker({ locale: [en, base] });
  if (seed !== undefined) faker.seed(seed);
  return faker;
}

type FakeFn = (original: string, faker: Faker, nameWords: Map<string, string>) => string;

const shape: FakeFn = (original, faker) => fakeByShape(original, charSourceFrom(faker));

const FAKERS: Record<Kind, FakeFn> = {
  email: fakeEmail,
  phone: fakePhone,
  ssn: fakeSsn,
  creditCard: fakeCreditCard,
  cardLastFour: fakeDigits,
  cardExpiry: fakeCardExpiry,
  cardSecurityCode: fakeDigits,
  ipAddress: fakeIpAddress,
  ipv6: fakeIpv6,
  macAddress: fakeMacAddress,
  hostname: fakeHostname,
  jwt: fakeJwt,
  dateOfBirth: fakeDate,
  personalDate: fakeRecentDate,
  dateTime: fakeDateTime,
  diagnosis: fakeDiagnosis,
  medication: fakeMedication,
  address: fakeAddress,
  city: fakeCity,
  postalCode: fakePostalCode,
  name: fakeName,
  bearerToken: shape,
  cookie: shape,
  secret: shape,
  apiKey: fakeApiKey,
  privateKey: fakePrivateKey,
  username: shape,
  insuranceId: shape,
  claimNumber: shape,
  idNumber: shape,
  mbi: fakeMbi,
  vehicleId: (original, faker) => (/^[A-HJ-NPR-Z0-9]{17}$/i.test(original) ? fakeVin(original, faker) : shape(original, faker, new Map())),
  iban: fakeIban,
  routingNumber: fakeRoutingNumber,
  number: shape,
  token: shape,
};

/** Replaces each letter/digit with `*`, keeping separators so the format stays recognizable. */
export function redact(value: string): string {
  return value.replace(/[\p{L}\p{N}]/gu, '*');
}

/**
 * Hands out replacements and remembers them, so every occurrence of a value
 * (and every reuse of a name word) gets the same substitute.
 */
export class ReplacementBook {
  private readonly replacements = new Map<string, string>();
  private readonly nameWords = new Map<string, string>();

  constructor(private readonly faker: Faker) {}

  replacementFor(kind: Kind, original: string, action: Action): string {
    if (action === 'keep') return original;
    const key = `${action}\u0000${original}`;
    const known = this.replacements.get(key);
    if (known !== undefined) return known;
    const replacement = action === 'redact' ? redact(original) : this.fake(kind, original);
    this.replacements.set(key, replacement);
    return replacement;
  }

  private fake(kind: Kind, original: string): string {
    const generate = (): string => FAKERS[kind](original, this.faker, this.nameWords);
    return firstDifferent(generate, original);
  }
}

/** Retries a generator a few times if it happens to reproduce the original. */
export function firstDifferent(generate: () => string, original: string, attempts = 10): string {
  for (let i = 0; i < attempts; i++) {
    const candidate = generate();
    if (candidate !== original) return candidate;
  }
  return redact(original);
}
