import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

/** Profile folders that aren't one person's account, and placeholders people type instead of a name. */
const NOT_A_USER = /^(?:Shared|Public|Default|Default User|All Users|Guest|username|user|yourname|your-name|you|me|name|\$.*|%.*%|<.*>|\{.*\}|\.+)$/i;

const isUser = (value: string): boolean => !NOT_A_USER.test(value);

/** `/Users/jdoe/…` (macOS), `/home/jdoe/…` (Linux), and `file:///Users/jdoe/…` URLs. */
export const unixPathUsername: Detector = fromPattern({
  kind: 'username',
  confidence: 'certain',
  priority: 86,
  pattern: /(?<![\w.-])\/(?:Users|home)\/(?<v>[^/\s'"`<>|:*?(),;]+)(?=\/|$|[\s'"`<>),;:])/gdm,
  validate: isUser,
});

/**
 * `C:\Users\Jane Doe\…` and `C:\Documents and Settings\jdoe\…` (Windows), including JSON-escaped
 * backslashes. A name with spaces counts only when another backslash follows it, so
 * "C:\Users\jdoe is full" stops at "jdoe".
 */
export const windowsPathUsername: Detector = fromPattern({
  kind: 'username',
  confidence: 'certain',
  priority: 86,
  pattern: new RegExp(
    String.raw`\b[A-Za-z]:\\+(?:Users|Documents and Settings)\\+(?<v>[^\\/:*?"<>|\r\n]+?(?=\\)|[^\\/:*?"<>|\s(),;]+(?=$|[\s'"\x60<>),;]))`,
    'gdm',
  ),
  validate: isUser,
});
