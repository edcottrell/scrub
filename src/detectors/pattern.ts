import type { Confidence, Detector, Kind, Match } from '../types.js';

export interface PatternSpec {
  readonly kind: Kind;
  readonly confidence: Confidence;
  readonly priority: number;
  /** Must carry the `g` and `d` flags. A named group `v` marks the value; otherwise the whole match is used. */
  readonly pattern: RegExp;
  readonly validate?: (value: string, match: RegExpMatchArray) => boolean;
}

export function fromPattern(spec: PatternSpec): Detector {
  assertFlags(spec.pattern);
  return {
    kind: spec.kind,
    confidence: spec.confidence,
    priority: spec.priority,
    find: (text) => findPattern(spec, text),
  };
}

export function findPattern(spec: PatternSpec, text: string): Match[] {
  const matches: Match[] = [];
  for (const m of text.matchAll(spec.pattern)) {
    const span = valueSpan(m);
    if (!span) continue;
    const value = text.slice(span[0], span[1]);
    if (value.length === 0) continue;
    if (spec.validate && !spec.validate(value, m)) continue;
    matches.push(makeMatch(spec, value, span[0]));
  }
  return matches;
}

export function makeMatch(
  spec: Pick<PatternSpec, 'kind' | 'confidence' | 'priority'>,
  value: string,
  start: number,
): Match {
  return {
    kind: spec.kind,
    confidence: spec.confidence,
    priority: spec.priority,
    value,
    start,
    end: start + value.length,
  };
}

function valueSpan(m: RegExpMatchArray): [number, number] | undefined {
  return m.indices?.groups?.v ?? m.indices?.[0];
}

function assertFlags(pattern: RegExp): void {
  if (!pattern.global || !pattern.hasIndices) {
    throw new Error(`Detector pattern ${pattern} needs the g and d flags`);
  }
}
