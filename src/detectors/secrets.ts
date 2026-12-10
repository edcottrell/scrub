import type { Detector, Match } from '../types.js';
import { fromPattern, makeMatch } from './pattern.js';
import { looksLikeSecretValue, SECRET_KEY } from './web.js';

/**
 * Credentials with a recognizable format, found anywhere without a label: provider API keys and
 * tokens (by their fixed prefixes), PEM private-key blocks, passwords inside URLs and connection
 * strings, and secret headers copied as "name" on one line and the value on the next.
 */

interface KeyFormat {
  readonly name: string;
  /** The fixed start of the key, kept as-is in fakes. */
  readonly prefix: string;
  /** The rest of the key after the prefix. */
  readonly body: string;
}

/** Ordered so that longer, more specific prefixes come first (`sk-ant-` before `sk-`). */
export const KEY_FORMATS: readonly KeyFormat[] = [
  { name: 'Anthropic API key', prefix: 'sk-ant-api03-', body: String.raw`[A-Za-z0-9_-]{20,}` },
  { name: 'Anthropic admin key', prefix: 'sk-ant-admin01-', body: String.raw`[A-Za-z0-9_-]{20,}` },
  { name: 'Anthropic API key', prefix: 'sk-ant-', body: String.raw`[A-Za-z0-9_-]{20,}` },
  { name: 'OpenAI API key', prefix: 'sk-proj-', body: String.raw`[A-Za-z0-9_-]{20,}` },
  { name: 'OpenAI API key', prefix: 'sk-svcacct-', body: String.raw`[A-Za-z0-9_-]{20,}` },
  { name: 'OpenAI API key', prefix: 'sk-admin-', body: String.raw`[A-Za-z0-9_-]{20,}` },
  { name: 'OpenAI API key', prefix: 'sk-', body: String.raw`[A-Za-z0-9]{32,}` },
  { name: 'Stripe key', prefix: 'sk_live_', body: String.raw`[A-Za-z0-9]{16,}` },
  { name: 'Stripe key', prefix: 'sk_test_', body: String.raw`[A-Za-z0-9]{16,}` },
  { name: 'Stripe key', prefix: 'rk_live_', body: String.raw`[A-Za-z0-9]{16,}` },
  { name: 'Stripe key', prefix: 'rk_test_', body: String.raw`[A-Za-z0-9]{16,}` },
  { name: 'Stripe key', prefix: 'pk_live_', body: String.raw`[A-Za-z0-9]{16,}` },
  { name: 'Stripe key', prefix: 'pk_test_', body: String.raw`[A-Za-z0-9]{16,}` },
  { name: 'Stripe webhook secret', prefix: 'whsec_', body: String.raw`[A-Za-z0-9]{24,}` },
  { name: 'GitHub token', prefix: 'github_pat_', body: String.raw`[A-Za-z0-9_]{22,}` },
  ...['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_'].map((prefix) => ({ name: 'GitHub token', prefix, body: String.raw`[A-Za-z0-9]{36,}` })),
  { name: 'GitLab token', prefix: 'glpat-', body: String.raw`[A-Za-z0-9_-]{20,}` },
  ...['xoxb-', 'xoxp-', 'xoxa-', 'xoxr-', 'xoxs-', 'xapp-'].map((prefix) => ({ name: 'Slack token', prefix, body: String.raw`[A-Za-z0-9-]{10,}` })),
  { name: 'Google API key', prefix: 'AIza', body: String.raw`[A-Za-z0-9_-]{35}` },
  ...['AKIA', 'ASIA', 'AGPA', 'AIDA', 'AROA', 'ANPA', 'ANVA', 'AIPA'].map((prefix) => ({ name: 'AWS access key ID', prefix, body: '[A-Z0-9]{16}' })),
  { name: 'npm token', prefix: 'npm_', body: String.raw`[A-Za-z0-9]{36}` },
  { name: 'PyPI token', prefix: 'pypi-', body: String.raw`[A-Za-z0-9_-]{50,}` },
  { name: 'SendGrid key', prefix: 'SG.', body: String.raw`[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}` },
  { name: 'Twilio API key', prefix: 'SK', body: '[0-9a-f]{32}' },
  { name: 'Shopify token', prefix: 'shpat_', body: '[0-9a-f]{32}' },
  { name: 'DigitalOcean token', prefix: 'dop_v1_', body: '[0-9a-f]{64}' },
  { name: 'Hugging Face token', prefix: 'hf_', body: String.raw`[A-Za-z0-9]{34,}` },
];

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const API_KEY = new RegExp(
  String.raw`(?<![A-Za-z0-9_-])(?:${KEY_FORMATS.map((f) => escape(f.prefix) + f.body).join('|')})(?![A-Za-z0-9_-])`,
  'gd',
);

/** The known prefix a key starts with, so a fake can keep it. */
export function keyPrefix(value: string): string {
  return KEY_FORMATS.find((f) => value.startsWith(f.prefix) && new RegExp(`^${escape(f.prefix)}${f.body}$`).test(value))?.prefix ?? '';
}

export const apiKey: Detector = fromPattern({ kind: 'apiKey', confidence: 'certain', priority: 98, pattern: API_KEY });

/** A whole PEM private-key block, BEGIN line to END line: RSA, EC, DSA, OpenSSH, PKCS#8, encrypted, PGP. */
export const privateKey: Detector = fromPattern({
  kind: 'privateKey',
  confidence: 'certain',
  priority: 110,
  pattern: /-----BEGIN (?<label>(?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?-----END \k<label>-----/gd,
});

/**
 * `scheme://user:password@host`: URLs and connection strings (postgres://, mongodb+srv://, redis://,
 * amqp://, https://). The password is a secret and the user name a username.
 */
const URL_CREDENTIALS = /\b[a-z][a-z0-9+.-]*:\/\/(?<user>[^\s:/@'"<>]+):(?<password>[^\s@/'"<>]+)@[^\s/'"<>]/gid;

export const urlCredentials: Detector = {
  kind: 'secret',
  confidence: 'certain',
  priority: 91,
  find: (text) =>
    [...text.matchAll(URL_CREDENTIALS)].flatMap((m): Match[] => {
      const user = m.indices?.groups?.user;
      const password = m.indices?.groups?.password;
      if (!user || !password) return [];
      return [
        makeMatch({ kind: 'username', confidence: 'certain', priority: 91 }, text.slice(user[0], user[1]), user[0]),
        makeMatch({ kind: 'secret', confidence: 'certain', priority: 91 }, text.slice(password[0], password[1]), password[0]),
      ];
    }),
};

/**
 * A secret header copied from a browser's developer tools or a header table: the header name
 * alone on its line (or followed by a tab) and a single-token value after it:
 *   x-api-key
 *   9f8e7d6c5b4a3f2e1d0c
 * "Authorization: Bearer …" values are left to the bearer-token detector.
 */
export const headerOnNextLine: Detector = fromPattern({
  kind: 'secret',
  confidence: 'certain',
  priority: 89,
  pattern: new RegExp(
    String.raw`^[ \t]*(?:${SECRET_KEY}|(?:proxy-)?authorization)[ \t]*(?:\r?\n[ \t]*|\t+)(?<v>[^\s]{8,})[ \t]*$`,
    'gimd',
  ),
  validate: looksLikeSecretValue,
});
