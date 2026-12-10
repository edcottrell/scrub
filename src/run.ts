import { certainActionFor, withIgnored, type Config } from './config.js';
import { detectAll, groupMatches, promoteKnownNames } from './detectors/index.js';
import { createFaker, ReplacementBook } from './fakers/index.js';
import type { Options, SuspectMode } from './options.js';
import { formatReport, type Style } from './report.js';
import { decideActions, findLeaks, replaceLeftovers, scrub } from './scrub.js';
import { resolveSuspects, resolveSuspectsWith, type AskFn, type SuspectResolution } from './suspects.js';
import type { Group } from './types.js';

/** Every side effect the pipeline needs, injected so the pipeline itself can be tested. */
export interface Deps {
  readonly readInput: () => Promise<string>;
  readonly writeOutput: (text: string) => Promise<void>;
  readonly log: (text: string) => void;
  readonly loadConfig: () => Promise<Config>;
  readonly saveConfig: (config: Config) => Promise<void>;
  readonly ask: AskFn;
  readonly style: Style;
}

export interface RunResult {
  readonly exitCode: number;
  readonly output?: string;
}

export async function run(options: Options, suspectMode: SuspectMode, deps: Deps): Promise<RunResult> {
  const input = await deps.readInput();
  if (input.trim() === '') {
    deps.log(deps.style('yellow', 'Nothing to scrub: the input is empty.'));
    return { exitCode: 1 };
  }
  const config = await deps.loadConfig();
  const matches = detectAll(input, { ignore: config.ignore, extraStopwords: config.stopwords, internalDomains: config.internalDomains, paranoid: options.paranoid });
  const groups = promoteKnownNames(groupMatches(matches));
  const suspects = await handleSuspects(groups.filter((g) => g.confidence === 'suspect'), suspectMode, deps.ask);
  if (suspects.ignored.length) await deps.saveConfig(withIgnored(config, suspects.ignored));

  const actions = decideActions(groups, certainActionFor(config, options.mode), suspects.actions);
  const result = scrub(input, matches, groups, actions, new ReplacementBook(createFaker(options.seed)));
  const output = replaceLeftovers(result.output, result.entries);

  if (!options.quiet) deps.log(`\n${formatReport({ entries: result.entries, leaks: findLeaks(output, result.entries) }, deps.style)}`);
  await deps.writeOutput(output);
  return { exitCode: 0, output };
}

function handleSuspects(groups: readonly Group[], mode: SuspectMode, ask: AskFn): Promise<SuspectResolution> {
  if (mode === 'ask') return resolveSuspects(groups, ask);
  return Promise.resolve(resolveSuspectsWith(groups, mode));
}
