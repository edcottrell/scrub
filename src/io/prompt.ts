import { expand } from '@inquirer/prompts';
import { contextLine, type Style } from '../report.js';
import type { Answer, AskFn } from '../suspects.js';
import type { Group } from '../types.js';

const CHOICES = [
  { key: 'f', name: 'Fake it', value: 'fake' },
  { key: 'r', name: 'Redact it (*****)', value: 'redact' },
  { key: 'k', name: 'Keep it', value: 'keep' },
  { key: 'i', name: 'Keep it and never flag it again', value: 'ignore' },
  { key: 'a', name: 'Fake this and all remaining', value: 'fakeAll' },
  { key: 'x', name: 'Redact this and all remaining', value: 'redactAll' },
  { key: 's', name: 'Keep this and all remaining', value: 'keepAll' },
] as const;

const LEGEND = '[f]ake [r]edact [k]eep [i]gnore-always · rest: [a]fake [x]redact [s]keep';

/** Builds the interactive question for one suspect value, shown in context. */
export function terminalAsk(text: string, style: Style): AskFn {
  return (group, index, total) => {
    process.stderr.write(`\n${describeSuspect(text, group, index, total, style)}\n`);
    return expand<Answer>(
      { message: `Replace? ${LEGEND}`, choices: CHOICES, default: 'f', expanded: false },
      { output: process.stderr },
    );
  };
}

export function describeSuspect(text: string, group: Group, index: number, total: number, style: Style): string {
  const heading = style('bold', `[${index + 1}/${total}] Possible ${group.kind}`);
  const seen = group.count > 1 ? style('dim', ` (appears ${group.count}×)`) : '';
  return `${heading}${seen}\n  ${contextLine(text, group.firstStart, group.firstEnd, style)}`;
}
