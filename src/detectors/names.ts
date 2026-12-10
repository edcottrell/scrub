import type { Detector, Match } from '../types.js';
import { fromPattern, makeMatch } from './pattern.js';

/** A Title Case name word: Smith, O'Brien, Smith-Jones, McDonald. */
export const NAME_WORD = String.raw`(?:[A-Z]['’])?[A-Z][a-z]+(?:[A-Z][a-z]+)?(?:['’-][A-Z]?[a-z]+)*`;
const INITIAL = String.raw`[A-Z]\.`;
const NAME_TOKEN = String.raw`(?:${NAME_WORD}|${INITIAL})`;
const SAME_LINE_GAP = String.raw`[ \t]+`;

const HONORIFICS = ['Mr', 'Mrs', 'Ms', 'Miss', 'Mx', 'Dr', 'Prof'];
const NAME_LABELS = [
  'Name', 'Full Name', 'Patient', 'Patient Name', 'Insured', 'Insured Name', 'Subscriber', 'Subscriber Name',
  'Member Name', 'Claimant', 'Policyholder', 'Policy Holder', 'Beneficiary', 'Employee', 'Employee Name',
  'Contact', 'Contact Name', 'Guarantor', 'Responsible Party', 'Customer', 'Customer Name', 'Cardholder',
  'From', 'To', 'Attn', 'Signed',
];

/** "Dr. Jane Smith", "Mrs. O'Brien" */
export const honorificName: Detector = fromPattern({
  kind: 'name',
  confidence: 'certain',
  priority: 45,
  pattern: new RegExp(
    String.raw`\b(?:${HONORIFICS.join('|')})\.?${SAME_LINE_GAP}(?<v>${NAME_TOKEN}(?:${SAME_LINE_GAP}${NAME_WORD}){0,2})(?![\w'-])`,
    'gd',
  ),
});

/** "Patient Name: Jane Q. Smith" */
export const labeledName: Detector = fromPattern({
  kind: 'name',
  confidence: 'certain',
  priority: 46,
  pattern: new RegExp(
    String.raw`\b(?:${NAME_LABELS.flatMap(labelVariants).join('|')})[ \t]*:[ \t]*(?<v>${NAME_WORD}(?:${SAME_LINE_GAP}${NAME_TOKEN}){0,3})(?![\w'-])`,
    'gd',
  ),
});

export function labelVariants(label: string): string[] {
  return [label, label.toUpperCase(), label.toLowerCase()].map((l) => l.replace(/ /g, String.raw`\s+`));
}

const TITLE_RUN = new RegExp(
  String.raw`(?<![\w'’-])${NAME_TOKEN}(?:${SAME_LINE_GAP}${NAME_TOKEN})+(?![\w'’-])`,
  'g',
);

/** Runs of two or more Title Case words, trimmed of stopwords. Asked about, not auto-replaced. */
export function titleCaseRuns(stopwords: ReadonlySet<string>): Detector {
  return {
    kind: 'name',
    confidence: 'suspect',
    priority: 20,
    find: (text) => findTitleCaseRuns(text, stopwords),
  };
}

export function findTitleCaseRuns(text: string, stopwords: ReadonlySet<string>): Match[] {
  return [...text.matchAll(TITLE_RUN)].flatMap((run) => {
    const trimmed = trimStopwords(wordsWithOffsets(run[0], run.index ?? 0), stopwords);
    if (trimmed.length < 2 || trimmed.every((w) => /^[A-Z]\.$/.test(w.word))) return [];
    const first = trimmed[0]!;
    const last = trimmed[trimmed.length - 1]!;
    return [makeMatch({ kind: 'name', confidence: 'suspect', priority: 20 }, text.slice(first.start, last.start + last.word.length), first.start)];
  });
}

interface WordAt {
  readonly word: string;
  readonly start: number;
}

export function wordsWithOffsets(run: string, offset: number): WordAt[] {
  return [...run.matchAll(/\S+/g)].map((m) => ({ word: m[0], start: offset + (m.index ?? 0) }));
}

export function trimStopwords(words: readonly WordAt[], stopwords: ReadonlySet<string>): WordAt[] {
  const isStop = (w: WordAt): boolean => stopwords.has(w.word.replace(/\.$/, ''));
  let from = 0;
  let to = words.length;
  while (from < to && isStop(words[from]!)) from++;
  while (to > from && isStop(words[to - 1]!)) to--;
  return words.slice(from, to);
}

/** "Hi Jane," / "Thanks,\nJane" — a single name after a greeting or sign-off. */
export function greetingName(stopwords: ReadonlySet<string>): Detector {
  return fromPattern({
    kind: 'name',
    confidence: 'suspect',
    priority: 19,
    pattern: new RegExp(
      String.raw`\b(?:Hi|Hello|Hey|Dear|Thanks|Thank\s+you|Regards|Sincerely|Cheers|Best),?\s+(?<v>${NAME_WORD})(?![\w'’-])`,
      'gd',
    ),
    validate: (value) => !stopwords.has(value),
  });
}
