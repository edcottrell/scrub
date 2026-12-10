import type { Action, Group } from './types.js';

export type Answer = Action | 'ignore' | 'fakeAll' | 'redactAll' | 'keepAll';

export interface SuspectResolution {
  readonly actions: Map<string, Action>;
  /** Values the user asked to keep now and never flag again. */
  readonly ignored: string[];
}

export type AskFn = (group: Group, index: number, total: number) => Promise<Answer>;

const BULK: Partial<Record<Answer, Action>> = { fakeAll: 'fake', redactAll: 'redact', keepAll: 'keep' };

/** Asks about each suspect in turn until the user picks a bulk answer, which then applies to the rest. */
export async function resolveSuspects(groups: readonly Group[], ask: AskFn): Promise<SuspectResolution> {
  const actions = new Map<string, Action>();
  const ignored: string[] = [];
  let bulk: Action | undefined;
  for (const [i, group] of groups.entries()) {
    const answer: Answer = bulk ?? (await ask(group, i, groups.length));
    bulk = BULK[answer] ?? bulk;
    actions.set(group.value, actionFor(answer));
    if (answer === 'ignore') ignored.push(group.value);
  }
  return { actions, ignored };
}

export function actionFor(answer: Answer): Action {
  if (answer === 'ignore') return 'keep';
  return BULK[answer] ?? (answer as Action);
}

/** Non-interactive resolution: every suspect gets the same action. */
export function resolveSuspectsWith(groups: readonly Group[], action: Action): SuspectResolution {
  return { actions: new Map(groups.map((g) => [g.value, action])), ignored: [] };
}
