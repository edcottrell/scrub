import { isAction, isKind, type Action, type Group, type Kind } from './types.js';

export interface Config {
  /** Action for confidently detected values. */
  readonly defaultAction: Exclude<Action, 'keep'>;
  /** Per-kind overrides, e.g. { "email": "redact", "ipAddress": "keep" }. */
  readonly actions: Partial<Record<Kind, Action>>;
  /** Values never flagged (case-insensitive). */
  readonly ignore: string[];
  /** Extra Title Case words that are never part of a name. */
  readonly stopwords: string[];
  /** Your own domains; their hosts (`jira.acme.com`) are replaced like `.internal` hosts. */
  readonly internalDomains: string[];
}

export const DEFAULT_CONFIG: Config = { defaultAction: 'fake', actions: {}, ignore: [], stopwords: [], internalDomains: [] };

/** Validates untrusted JSON, falling back to defaults for anything malformed. */
export function parseConfig(raw: unknown): Config {
  if (!isRecord(raw)) return DEFAULT_CONFIG;
  return {
    defaultAction: raw.defaultAction === 'redact' ? 'redact' : 'fake',
    actions: parseActions(raw.actions),
    ignore: stringArray(raw.ignore),
    stopwords: stringArray(raw.stopwords),
    internalDomains: stringArray(raw.internalDomains),
  };
}

function parseActions(raw: unknown): Partial<Record<Kind, Action>> {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) => isKind(k) && isAction(v)));
}

function stringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function withIgnored(config: Config, values: readonly string[]): Config {
  const known = new Set(config.ignore.map((v) => v.toLowerCase()));
  const added = values.filter((v) => !known.has(v.toLowerCase()));
  return { ...config, ignore: [...config.ignore, ...added] };
}

/** The action for a confidently detected group: CLI override, then per-kind config, then default. */
export function certainActionFor(config: Config, override?: Action): (group: Group) => Action {
  return (group) => override ?? config.actions[group.kind] ?? config.defaultAction;
}
