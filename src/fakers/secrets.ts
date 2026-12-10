import type { Faker } from '@faker-js/faker';
import { keyPrefix } from '../detectors/secrets.js';
import { charSourceFrom, fakeByShape } from './shape.js';

/** Keeps the provider prefix (`ghp_`, `sk-ant-`, `AKIA`) so the fake is recognizably the same kind of key. */
export function fakeApiKey(original: string, faker: Faker): string {
  const prefix = keyPrefix(original);
  return prefix + fakeByShape(original.slice(prefix.length), charSourceFrom(faker));
}

/**
 * Keeps the BEGIN and END lines and any `Name: value` header lines (`Proc-Type: 4,ENCRYPTED`),
 * and replaces the key data with random characters of the same shape and line lengths.
 */
export function fakePrivateKey(original: string, faker: Faker): string {
  const lines = original.split(/(\r?\n)/);
  return lines
    .map((line, i) => (i === 0 || i === lines.length - 1 || /^\r?\n$/.test(line) || line.includes(':') ? line : fakeByShape(line, charSourceFrom(faker))))
    .join('');
}
