import { parseArgs } from 'node:util';
import { isAction, type Action } from './types.js';

export type SuspectMode = 'ask' | Action;

export interface Options {
  readonly mode?: Exclude<Action, 'keep'>;
  readonly suspects: SuspectMode;
  readonly stdin: boolean;
  readonly stdout: boolean;
  readonly dryRun: boolean;
  readonly quiet: boolean;
  readonly paranoid: boolean;
  readonly seed?: number;
  readonly configPath?: string;
  readonly help: boolean;
}

export const USAGE = `Usage: scrub [options]

Reads text from the clipboard, replaces sensitive values with fakes or
redactions, shows a report, asks about uncertain values, and copies the
result back to the clipboard.

Options:
  -f, --fake             Replace confident matches with realistic fakes (default)
  -r, --redact           Replace confident matches with asterisks
  -s, --suspects <mode>  How to handle uncertain matches: ask | fake | redact | keep
                         (default: ask; keep when not running in a terminal)
      --stdin            Read from stdin instead of the clipboard
      --stdout           Write the result to stdout instead of the clipboard
  -n, --dry-run          Print the result to stdout; leave the clipboard alone
  -q, --quiet            Don't print the report
  -p, --paranoid         Also replace dates and times ("Wed Dec 09", "GMT-0500",
                         "Eastern Standard Time") and health details (diagnoses,
                         ICD-10 codes, medications), which are left alone by default
      --seed <n>         Seed the fake-data generator (repeatable output)
  -c, --config <path>    Config file (default: ~/.config/scrub/config.json)
  -h, --help             Show this help
`;

export function parseOptions(argv: readonly string[]): Options {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      fake: { type: 'boolean', short: 'f' },
      redact: { type: 'boolean', short: 'r' },
      suspects: { type: 'string', short: 's' },
      stdin: { type: 'boolean' },
      stdout: { type: 'boolean' },
      'dry-run': { type: 'boolean', short: 'n' },
      quiet: { type: 'boolean', short: 'q' },
      paranoid: { type: 'boolean', short: 'p' },
      seed: { type: 'string' },
      config: { type: 'string', short: 'c' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  });
  return {
    mode: values.redact ? 'redact' : values.fake ? 'fake' : undefined,
    suspects: parseSuspectMode(values.suspects),
    stdin: values.stdin ?? false,
    stdout: values.stdout ?? false,
    dryRun: values['dry-run'] ?? false,
    quiet: values.quiet ?? false,
    paranoid: values.paranoid ?? false,
    seed: parseSeed(values.seed),
    configPath: values.config,
    help: values.help ?? false,
  };
}

function parseSuspectMode(raw: string | undefined): SuspectMode {
  if (raw === undefined || raw === 'ask') return 'ask';
  if (isAction(raw)) return raw;
  throw new Error(`--suspects must be ask, fake, redact, or keep (got "${raw}")`);
}

function parseSeed(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const seed = Number(raw);
  if (!Number.isInteger(seed)) throw new Error(`--seed must be an integer (got "${raw}")`);
  return seed;
}

/** Prompts need a terminal on both ends; with --stdin the input stream is already spoken for. */
export function effectiveSuspectMode(options: Options, interactive: boolean): SuspectMode {
  if (options.suspects !== 'ask') return options.suspects;
  return interactive && !options.stdin ? 'ask' : 'keep';
}
