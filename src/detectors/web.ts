import type { Detector, Match } from '../types.js';
import { fromPattern, makeMatch } from './pattern.js';

export const jwt: Detector = fromPattern({
  kind: 'jwt',
  confidence: 'certain',
  priority: 100,
  pattern: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]+/gd,
});

export const bearerToken: Detector = fromPattern({
  kind: 'bearerToken',
  confidence: 'certain',
  priority: 95,
  pattern: /\b(?:Bearer|Basic|Token)\s+(?<v>[A-Za-z0-9._~+/-]{8,}=*)/gid,
  validate: (value) => /\d/.test(value),
});

const COOKIE_ATTRIBUTES = new Set(['path', 'domain', 'expires', 'max-age', 'samesite', 'secure', 'httponly', 'priority', 'partitioned', 'version', 'comment']);

/**
 * A `Cookie` / `Set-Cookie` header and the line of `name=value` pairs after it, written as
 * `Set-Cookie: a=b` (raw HTTP, curl), `set-cookie<TAB>a=b` (a copied header table), or the
 * header name alone on its line with the value on the next (as browser developer tools copy it).
 * The last form needs the next line to start with `name=`, so prose ending in "cookie" is ignored.
 */
const COOKIE_HEADER = new RegExp(
  String.raw`(?:\bcookie[ \t]*:|\bcookie\t|^[ \t]*(?:set-)?cookie[ \t]*\r?\n(?=[ \t]*[^=;\s]+=))[ \t]*(?<rest>[^\r\n'"]*)`,
  'gimd',
);
const COOKIE_PAIR = /(?<name>[^=;\s]+)=(?<v>[^;\r\n]*)/gd;

/** Values in `Cookie:` / `Set-Cookie:` headers, including inside `curl -H '...'`. */
export const cookie: Detector = {
  kind: 'cookie',
  confidence: 'certain',
  priority: 92,
  find: findCookieValues,
};

export function findCookieValues(text: string): Match[] {
  return [...text.matchAll(COOKIE_HEADER)].flatMap((header) => {
    const rest = header.groups?.rest ?? '';
    const offset = header.indices?.groups?.rest?.[0] ?? 0;
    return cookiePairsIn(rest, offset);
  });
}

function cookiePairsIn(rest: string, offset: number): Match[] {
  return [...rest.matchAll(COOKIE_PAIR)].flatMap((pair) => {
    const name = pair.groups?.name ?? '';
    const value = (pair.groups?.v ?? '').trimEnd();
    const start = pair.indices?.groups?.v?.[0];
    if (start === undefined || !looksLikeSecretValue(value) || COOKIE_ATTRIBUTES.has(name.toLowerCase())) return [];
    return [makeMatch(cookie, value, offset + start)];
  });
}

// Long, distinctive keywords may appear anywhere in a key (e.g. PHPSESSIONID, x-api-key);
// short, ambiguous ones (sid, auth, pwd) must start the key or follow `_` / `-`.
// `fedauth` covers federated sign-in cookies: FedAuth, HcFedAuth, HcFedAuth2, ...
const LOOSE_KEYS = String.raw`session|token|secret|passw(?:or)?d|api[_-]?key|apikey|csrf|xsrf|jwt|private[_-]?key|access[_-]?key|account[_-]?key|fedauth`;
const STRICT_KEYS = String.raw`sid|sess|auth|pwd|pin|otp`;
export const SECRET_KEY = String.raw`(?:[\w-]*?(?:${LOOSE_KEYS})[\w-]*|(?:[\w]*[_-])?(?:${STRICT_KEYS})(?:[_-][\w-]*)?)`;

/** key=value or key: value pairs whose key looks like a credential (query strings, JSON, env files, logs). */
export const secret: Detector = fromPattern({
  kind: 'secret',
  confidence: 'certain',
  priority: 90,
  pattern: new RegExp(String.raw`(?<![\w-])(?<n>${SECRET_KEY})["']?\s*[=:]\s*["']?(?<v>[^\s"'\`;,&<>]{4,})`, 'gid'),
  validate: looksLikeSecretValue,
});

export function looksLikeSecretValue(value: string): boolean {
  if (/^(?:bearer|basic|token|true|false|null|undefined|none|required|optional)$/i.test(value)) return false;
  return /\d/.test(value) || value.length >= 12 || (/[a-z]/.test(value) && /[A-Z]/.test(value));
}

// Member IDs are insurance IDs, so keyed.ts handles them.
const USER_KEYS = String.raw`user(?:[_-]?(?:name|id))?|login|uid|account[_-]?id|customer[_-]?id|email`;

/** Usernames and user IDs in query strings and form bodies: ?user=jdoe&... */
export const usernameParam: Detector = fromPattern({
  kind: 'username',
  confidence: 'certain',
  priority: 85,
  pattern: new RegExp(String.raw`(?<![\w-])(?:${USER_KEYS})=(?<v>[^\s&;#"'<>]{3,})`, 'gid'),
});

/** Usernames and user IDs in JSON: "username": "jdoe" */
export const usernameJson: Detector = fromPattern({
  kind: 'username',
  confidence: 'certain',
  priority: 85,
  pattern: new RegExp(String.raw`"(?:${USER_KEYS})"\s*:\s*"(?<v>[^"]{3,})"`, 'gid'),
});

export const ipAddress: Detector = fromPattern({
  kind: 'ipAddress',
  confidence: 'certain',
  priority: 55,
  pattern: /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/gd,
  validate: isRoutableIpv4,
});

const NON_PERSONAL_IP = /^(?:127\.|0\.0\.0\.0$|255\.255\.255\.255$|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/;

export function isRoutableIpv4(value: string): boolean {
  const octetsValid = value.split('.').every((octet) => Number(octet) <= 255);
  return octetsValid && !NON_PERSONAL_IP.test(value);
}
