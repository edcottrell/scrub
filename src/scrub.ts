import type { Action, Group, Match, ReportEntry } from './types.js';
import type { ReplacementBook } from './fakers/index.js';

export interface Span {
  readonly start: number;
  readonly end: number;
  readonly replacement: string;
}

export interface ScrubResult {
  readonly output: string;
  readonly entries: ReportEntry[];
}

/** Chooses the action for every group: certain values from policy, suspects from the user's answers. */
export function decideActions(
  groups: readonly Group[],
  certainAction: (group: Group) => Action,
  suspectAnswers: ReadonlyMap<string, Action>,
  fallback: Action = 'keep',
): Map<string, Action> {
  return new Map(
    groups.map((g) => [g.value, g.confidence === 'certain' ? certainAction(g) : (suspectAnswers.get(g.value) ?? fallback)]),
  );
}

export function scrub(
  text: string,
  matches: readonly Match[],
  groups: readonly Group[],
  actions: ReadonlyMap<string, Action>,
  book: ReplacementBook,
): ScrubResult {
  const entries = groups.map((g) => toEntry(g, actions.get(g.value) ?? 'keep', book));
  const byValue = new Map(entries.map((e) => [e.original, e]));
  const spans = matches.flatMap((m) => spanFor(m, byValue.get(m.value)));
  return { output: applySpans(text, spans), entries };
}

function toEntry(group: Group, action: Action, book: ReplacementBook): ReportEntry {
  return {
    kind: group.kind,
    confidence: group.confidence,
    original: group.value,
    replacement: book.replacementFor(group.kind, group.value, action),
    action,
    count: group.count,
  };
}

function spanFor(match: Match, entry: ReportEntry | undefined): Span[] {
  if (!entry || entry.action === 'keep') return [];
  return [{ start: match.start, end: match.end, replacement: entry.replacement }];
}

/** Applies non-overlapping replacements. */
export function applySpans(text: string, spans: readonly Span[]): string {
  const ordered = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const span of ordered) {
    out += text.slice(cursor, span.start) + span.replacement;
    cursor = span.end;
  }
  return out + text.slice(cursor);
}

/** Replaced originals that still appear somewhere in the output (e.g. inside text that wasn't matched). */
export function findLeaks(output: string, entries: readonly ReportEntry[]): ReportEntry[] {
  return entries.filter((e) => e.action !== 'keep' && output.includes(e.original));
}

/**
 * Cleanup pass: replaces any leftover occurrences of already-replaced originals
 * (e.g. "Smith" inside "Smithfield" is skipped, but a standalone repeat is caught).
 */
export function replaceLeftovers(output: string, entries: readonly ReportEntry[]): string {
  return entries
    .filter((e) => e.action !== 'keep')
    .sort((a, b) => b.original.length - a.original.length)
    .reduce((text, e) => text.replace(wholeValuePattern(e.original), e.replacement), output);
}

function wholeValuePattern(value: string): RegExp {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'gu');
}
