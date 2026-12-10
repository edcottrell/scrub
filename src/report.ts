import type { Action, ReportEntry } from './types.js';

export type Style = (format: 'bold' | 'dim' | 'red' | 'green' | 'yellow' | 'cyan', text: string) => string;

export const plainStyle: Style = (_format, text) => text;

/**
 * Hides an original value for display: the first letter of each word survives,
 * everything else becomes `*`. Words that start with a digit are fully masked.
 * "Jane Smith" → "J*** S****", "123-45-6789" → "***-**-****".
 */
export function maskOriginal(value: string): string {
  return value.replace(/[\p{L}\p{N}]+/gu, (word) => {
    const first = /\p{L}/u.test(word[0] ?? '') ? word[0] : '*';
    return first + '*'.repeat(word.length - 1);
  });
}

/** Shortens a value for the report table, showing line breaks as ↵ so a multi-line value stays on one row. */
export function truncate(value: string, max = 40): string {
  const oneLine = value.replace(/\r?\n/g, ' ↵ ');
  return oneLine.length <= max ? oneLine : `${oneLine.slice(0, max - 1)}…`;
}

const ACTION_LABEL: Record<Action, string> = { fake: 'faked', redact: 'redacted', keep: 'kept' };

export interface ReportInput {
  readonly entries: readonly ReportEntry[];
  readonly leaks: readonly ReportEntry[];
}

export function formatReport({ entries, leaks }: ReportInput, style: Style = plainStyle): string {
  if (entries.length === 0) return style('green', 'No sensitive values found.');
  const changed = entries.filter((e) => e.action !== 'keep');
  const kept = entries.filter((e) => e.action === 'keep');
  return [
    style('bold', `Replaced ${changed.length} distinct value(s), ${sumCounts(changed)} occurrence(s):`),
    ...formatTable(changed, style),
    ...(kept.length ? ['', style('bold', `Kept ${kept.length} flagged value(s):`), ...formatTable(kept, style)] : []),
    ...(leaks.length ? ['', ...formatLeaks(leaks, style)] : []),
  ].join('\n');
}

function formatTable(entries: readonly ReportEntry[], style: Style): string[] {
  if (entries.length === 0) return [style('dim', '  (none)')];
  const rows = entries.map((e) => [e.kind, truncate(maskOriginal(e.original)), displayReplacement(e), `×${e.count}`, ACTION_LABEL[e.action]]);
  const widths = columnWidths(rows);
  return rows.map(([kind = '', original = '', replacement = '', count = '', action = '']) =>
    [
      '  ' + style('cyan', kind.padEnd(widths[0] ?? 0)),
      original.padEnd(widths[1] ?? 0),
      style('dim', '→'),
      style('green', replacement.padEnd(widths[2] ?? 0)),
      count.padStart(widths[3] ?? 0),
      style('dim', action),
    ].join('  '),
  );
}

/** Kept values are never echoed back in the clear. */
function displayReplacement(entry: ReportEntry): string {
  return entry.action === 'keep' ? '(unchanged)' : truncate(entry.replacement);
}

function formatLeaks(leaks: readonly ReportEntry[], style: Style): string[] {
  return [
    style('yellow', `⚠ ${leaks.length} replaced value(s) still appear in the output (inside other text):`),
    ...leaks.map((e) => `  ${e.kind}: ${maskOriginal(e.original)}`),
  ];
}

function columnWidths(rows: readonly string[][]): number[] {
  return rows.reduce<number[]>((widths, row) => row.map((cell, i) => Math.max(widths[i] ?? 0, cell.length)), []);
}

function sumCounts(entries: readonly ReportEntry[]): number {
  return entries.reduce((sum, e) => sum + e.count, 0);
}

/** One line of context around a value, with the value highlighted, for the interactive prompt. */
export function contextLine(text: string, start: number, end: number, style: Style = plainStyle, radius = 50): string {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const newline = text.indexOf('\n', end);
  const lineEnd = newline === -1 ? text.length : newline;
  const from = Math.max(lineStart, start - radius);
  const to = Math.min(lineEnd, end + radius);
  const before = (from > lineStart ? '…' : '') + text.slice(from, start);
  const after = text.slice(end, to) + (to < lineEnd ? '…' : '');
  return `${before}${style('yellow', style('bold', text.slice(start, end)))}${after}`.replace(/\t/g, ' ');
}
