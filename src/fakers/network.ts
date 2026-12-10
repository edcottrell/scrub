import type { Faker } from '@faker-js/faker';
import { INTERNAL_SUFFIXES } from '../detectors/network.js';
import { charSourceFrom, fakeByShape } from './shape.js';

/** An address in 2001:db8::/32, the IPv6 documentation range, so the fake can never be a real host. */
export function fakeIpv6(original: string, faker: Faker): string {
  const zone = /%.*$/.exec(original)?.[0] ?? '';
  const address = original.slice(0, original.length - zone.length);
  const groups = address.split(':').filter((g) => g !== '').length;
  const group = (): string => faker.string.hexadecimal({ length: { min: 1, max: 4 }, casing: 'lower', prefix: '' });
  const tail = Array.from({ length: address.includes('::') ? Math.max(1, groups - 2) : 6 }, group).join(':');
  const fake = `2001:db8:${address.includes('::') ? ':' : ''}${tail}`;
  return (address === address.toUpperCase() ? fake.toUpperCase() : fake) + zone;
}

/**
 * A "locally administered" unicast MAC (second hex digit 2, 6, A or E), a range manufacturers never
 * assign, in the original's separators and case.
 */
export function fakeMacAddress(original: string, faker: Faker): string {
  const first = faker.string.hexadecimal({ length: 1, casing: 'lower', prefix: '' }) + faker.helpers.arrayElement(['2', '6', 'a', 'e']);
  const hex = first + faker.string.hexadecimal({ length: 10, casing: 'lower', prefix: '' });
  let i = 0;
  const fake = original.replace(/[0-9A-Fa-f]/g, () => hex[i++] ?? '0');
  return original === original.toUpperCase() ? fake.toUpperCase() : fake.toLowerCase();
}

/**
 * Fakes every label of a hostname except its ending: an internal suffix is kept (`build-07.corp` →
 * `quasi-31.corp`), and for the user's own domains only the top-level part is (`jira.acme.com` →
 * `tunic.blorp.com`), so the company name doesn't survive. Labels with digits keep their shape.
 */
export function fakeHostname(original: string, faker: Faker): string {
  const lower = original.toLowerCase();
  const suffix = INTERNAL_SUFFIXES.find((s) => lower.endsWith(`.${s}`));
  const keep = suffix ? suffix.length + 1 : original.length - original.lastIndexOf('.');
  const head = original.slice(0, original.length - keep);
  const labels = head.split('.').map((label) =>
    /\d/.test(label) ? fakeByShape(label, charSourceFrom(faker)) : faker.internet.domainWord().replace(/[^a-z0-9-]/gi, '').slice(0, Math.max(3, label.length)).replace(/-+$/, ''),
  );
  const fake = labels.join('.') + original.slice(head.length);
  return original === lower ? fake.toLowerCase() : fake;
}
