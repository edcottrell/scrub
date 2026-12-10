import { isIPv6 } from 'node:net';
import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

/**
 * Network identifiers beyond IPv4: IPv6 addresses, MAC (hardware) addresses, and hostnames on
 * internal networks.
 */

/** Loopback, unspecified and documentation (2001:db8::/32, which fakes use) addresses aren't anyone's. */
const NON_PERSONAL_IPV6 = /^(?:::1?|(?:0{1,4}:){7}0{0,3}[01])$|^2001:0?db8(?::|$)/i;

/** Colon-separated hex groups, optionally with an embedded IPv4 tail or a %zone; checked with node:net. */
export const ipv6: Detector = fromPattern({
  kind: 'ipv6',
  confidence: 'certain',
  priority: 56,
  pattern: /(?<![\w:.])(?:[0-9A-Fa-f]{0,4}:){2,7}(?:(?:\d{1,3}\.){3}\d{1,3}|[0-9A-Fa-f]{1,4})?(?:%[\w.]+)?(?![\w:]|\.\d)/gd,
  validate: (value) => {
    const address = value.replace(/%.*$/, '');
    return isIPv6(address) && /[0-9a-f]/i.test(address) && !NON_PERSONAL_IPV6.test(address);
  },
});

const NON_PERSONAL_MAC = /^(?:00[:.-]?){5}00$|^(?:ff[:.-]?){5}ff$/i;

/** 00:1A:2B:3C:4D:5E, 00-1a-2b-3c-4d-5e, 001a.2b3c.4d5e (Cisco). Same separator throughout. */
export const macAddress: Detector = fromPattern({
  kind: 'macAddress',
  confidence: 'certain',
  priority: 57,
  pattern: /(?<![\w:.-])(?:[0-9A-Fa-f]{2}(?<sep>[:-])[0-9A-Fa-f]{2}(?:\k<sep>[0-9A-Fa-f]{2}){4}|[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4})(?![\w:.-])/gd,
  validate: (value) => !NON_PERSONAL_MAC.test(value.replace(/\./g, '')) && /[0-9]/.test(value),
});

/** Top-level names reserved or conventionally used for private networks. */
export const INTERNAL_SUFFIXES = ['internal', 'corp', 'local', 'lan', 'intranet', 'intra', 'home.arpa', 'localdomain', 'private'];

const LABEL = String.raw`[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?`;
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Hostnames on a private network: anything ending in an internal suffix (`build-07.corp`,
 * `ip-10-0-0-1.ec2.internal`, `nas.home.arpa`) or in one of the user's own `internalDomains`
 * (`jira.acme.com` when the config lists `acme.com`). The bare domain itself is left alone.
 */
export function internalHostname(internalDomains: readonly string[] = []): Detector {
  const suffixes = [...INTERNAL_SUFFIXES, ...internalDomains.map((d) => d.replace(/^\.+/, '').toLowerCase())];
  return fromPattern({
    kind: 'hostname',
    confidence: 'certain',
    priority: 54,
    pattern: new RegExp(
      String.raw`(?<![\w.-])(?:${LABEL}\.)+(?:${suffixes.map(escape).join('|')})(?![\w-]|\.[A-Za-z0-9])`,
      'gid',
    ),
  });
}
