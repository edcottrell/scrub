import type { Detector, Match } from '../types.js';
import { fromPattern, makeMatch } from './pattern.js';

/**
 * Characters used as an apostrophe in names: ' (straight), ’ (curly, U+2019), ʼ (modifier letter
 * apostrophe, U+02BC, which some keyboards and autocorrect produce), ‘ (U+2018), ´ (acute accent,
 * U+00B4) and ′ (prime, U+2032). Used both inside names and in word-boundary checks.
 */
export const APOSTROPHE = String.raw`'’ʼ‘´′`;
/**
 * What may join the parts of a name: the apostrophes plus the backtick (O`Brien). The backtick
 * only counts between letters, never as a word boundary, so Markdown code spans like `Jane Doe`
 * are still read normally.
 */
export const NAME_JOINER = APOSTROPHE + '`';

/** A Title Case name word: Smith, O'Brien, Smith-Jones, McDonald. */
export const NAME_WORD = String.raw`(?:[A-Z][${NAME_JOINER}])?[A-Z][a-z]+(?:[A-Z][a-z]+)?(?:[${NAME_JOINER}-][A-Z]?[a-z]+)*`;
const INITIAL = String.raw`[A-Z]\.`;
const NAME_TOKEN = String.raw`(?:${NAME_WORD}|${INITIAL})`;
const SAME_LINE_GAP = String.raw`[ \t]+`;

/** An ALL CAPS name word, as claims systems print them: DOE, O'BRIEN, MARY-KATE, MCDONALD. */
export const CAPS_WORD = String.raw`(?:[A-Z][${NAME_JOINER}])?[A-Z]{2,}(?:[${NAME_JOINER}-][A-Z]{2,})*`;
/** Either case style, not followed by a colon (so the next label, "Phone:" or "DOB:", isn't taken as part of the name). */
const ANY_WORD = String.raw`(?:${NAME_WORD}|${CAPS_WORD})(?![ \t]*[:#])`;
/** An initial, with or without its period: "Q." or "Q". */
const LOOSE_INITIAL = String.raw`[A-Z]\.?(?![\w${APOSTROPHE}-])`;
const ANY_TOKEN = String.raw`(?:${ANY_WORD}|${LOOSE_INITIAL})`;
/** "Jane Q. Doe", "JANE Q DOE", or "Last, First" order: "Doe, Jane", "DOE, JANE Q". */
const LABELED_NAME_VALUE = String.raw`(?:${ANY_WORD},[ \t]*)?${ANY_WORD}(?:${SAME_LINE_GAP}${ANY_TOKEN}){0,3}`;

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
    String.raw`\b(?:${HONORIFICS.join('|')})\.?${SAME_LINE_GAP}(?<v>${NAME_TOKEN}(?:${SAME_LINE_GAP}${NAME_WORD}){0,2})(?![\w${APOSTROPHE}-])`,
    'gd',
  ),
});

/** "Patient Name: Jane Q. Smith" */
export const labeledName: Detector = fromPattern({
  kind: 'name',
  confidence: 'certain',
  priority: 46,
  pattern: new RegExp(
    String.raw`\b(?:${NAME_LABELS.flatMap(labelVariants).join('|')})[ \t]*:[ \t]*(?<v>${LABELED_NAME_VALUE})(?![\w${APOSTROPHE}-])`,
    'gd',
  ),
});

export function labelVariants(label: string): string[] {
  return [label, label.toUpperCase(), label.toLowerCase()].map((l) => l.replace(/ /g, String.raw`\s+`));
}

const TITLE_RUN = new RegExp(
  String.raw`(?<![\w${APOSTROPHE}-])${NAME_TOKEN}(?:${SAME_LINE_GAP}${NAME_TOKEN})+(?![\w${APOSTROPHE}-])`,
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
      String.raw`\b(?:Hi|Hello|Hey|Dear|Thanks|Thank\s+you|Regards|Sincerely|Cheers|Best),?\s+(?<v>${NAME_WORD})(?![\w${APOSTROPHE}-])`,
      'gd',
    ),
    validate: (value) => !stopwords.has(value),
  });
}

/** True when `word` (in any case) is a stopword: "PLEASE", "Please" and "please" all are. */
function isStopword(word: string, stopwords: ReadonlySet<string>): boolean {
  const bare = word.replace(/[.,]$/, '');
  const title = bare.charAt(0) + bare.slice(1).toLowerCase();
  return stopwords.has(bare) || stopwords.has(title) || stopwords.has(bare.toUpperCase());
}

const LAST_FIRST = new RegExp(
  String.raw`(?<![\w${APOSTROPHE}-])(?<last>${NAME_WORD}|${CAPS_WORD}),[ \t]*(?<first>${NAME_WORD}|${CAPS_WORD})(?:${SAME_LINE_GAP}(?<middle>${NAME_WORD}|${CAPS_WORD}|${LOOSE_INITIAL}))?(?![\w${APOSTROPHE}-])`,
  'g',
);

/** "Doe, Jane", "DOE, JANE Q", "Smith, John A." — names in Last, First order. Asked about, not auto-replaced. */
export function lastFirstNames(stopwords: ReadonlySet<string>): Detector {
  return {
    kind: 'name',
    confidence: 'suspect',
    priority: 21,
    find: (text) =>
      [...text.matchAll(LAST_FIRST)].flatMap((m) => {
        const words = [m.groups?.last, m.groups?.first, m.groups?.middle].filter((w): w is string => w !== undefined);
        const sameCase = (w: string): boolean => (w === w.toUpperCase()) === (words[0] === words[0]?.toUpperCase());
        const middle = m.groups?.middle;
        const value = middle && !/^[A-Z]\.?$/.test(middle) && isStopword(middle, stopwords) ? m[0].slice(0, m[0].lastIndexOf(middle)).trimEnd() : m[0];
        const nameWords = words.slice(0, value === m[0] ? 3 : 2).filter((w) => !/^[A-Z]\.?$/.test(w));
        if (nameWords.some((w) => isStopword(w, stopwords)) || !nameWords.every(sameCase)) return [];
        return [makeMatch({ kind: 'name', confidence: 'suspect', priority: 21 }, value, m.index ?? 0)];
      }),
  };
}

/** Common ALL CAPS words in forms, headings and notices that are never names. */
const CAPS_NON_NAMES = new Set([
  'IMPORTANT', 'WARNING', 'ERROR', 'NOTICE', 'URGENT', 'CONFIDENTIAL', 'DENIED', 'APPROVED', 'PENDING', 'VOID',
  'COPY', 'DRAFT', 'FINAL', 'PAGE', 'TOTAL', 'AMOUNT', 'BALANCE', 'PAID', 'DUE', 'CLAIM', 'MEMBER', 'PATIENT',
  'PROVIDER', 'SERVICE', 'SERVICES', 'PLAN', 'GROUP', 'POLICY', 'BENEFITS', 'COVERAGE', 'DEDUCTIBLE', 'COPAY',
  'COINSURANCE', 'ALLOWED', 'BILLED', 'CHARGES', 'ADJUSTMENT', 'EXPLANATION', 'STATEMENT', 'REMARKS', 'CODE',
  'CODES', 'DATE', 'DATES', 'NUMBER', 'ID', 'NAME', 'ADDRESS', 'PHONE', 'FAX', 'EMAIL', 'USA', 'LLC', 'INC',
  'CORP', 'LTD', 'NA', 'DOB', 'SSN', 'NPI', 'TIN', 'EIN', 'API', 'URL', 'HTTP', 'HTTPS', 'JSON', 'XML', 'PDF',
  'OK', 'YES', 'NO', 'NOT', 'NONE', 'NEW', 'OLD', 'OPEN', 'CLOSED', 'ACTIVE', 'INACTIVE', 'TRUE', 'FALSE',
  'NULL', 'TODO', 'FIXME', 'NOTE', 'READ', 'ONLY', 'MORE', 'INFO', 'DETAILS', 'CALL', 'NOW', 'FREE', 'SALE',
  'OFF', 'ALL', 'RIGHTS', 'RESERVED', 'TERMS', 'CONDITIONS', 'PRIVACY', 'SECTION', 'PART', 'ITEM', 'TYPE',
]);

const CAPS_RUN = new RegExp(String.raw`(?<![\w${APOSTROPHE}-])${CAPS_WORD}(?:${SAME_LINE_GAP}(?:${CAPS_WORD}|${LOOSE_INITIAL}))+(?![\w${APOSTROPHE}-])`, 'g');

/**
 * Runs of two to four ALL CAPS words ("JANE DOE", "MARY K O'BRIEN"), trimmed of stopwords, with
 * no common heading or form words inside. Asked about, not auto-replaced: capitals are noisy.
 */
export function capsNameRuns(stopwords: ReadonlySet<string>): Detector {
  return {
    kind: 'name',
    confidence: 'suspect',
    priority: 20,
    find: (text) =>
      [...text.matchAll(CAPS_RUN)].flatMap((run) => {
        const words = wordsWithOffsets(run[0], run.index ?? 0);
        const isStop = (w: { word: string }): boolean => isStopword(w.word, stopwords) || CAPS_NON_NAMES.has(w.word);
        let from = 0;
        let to = words.length;
        while (from < to && isStop(words[from]!)) from++;
        while (to > from && isStop(words[to - 1]!)) to--;
        const kept = words.slice(from, to);
        const nameWords = kept.filter((w) => !/^[A-Z]\.?$/.test(w.word));
        if (nameWords.length < 2 || kept.length > 4 || kept.some(isStop)) return [];
        const first = kept[0]!;
        const last = kept[kept.length - 1]!;
        return [makeMatch({ kind: 'name', confidence: 'suspect', priority: 20 }, text.slice(first.start, last.start + last.word.length), first.start)];
      }),
  };
}
