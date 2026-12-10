#!/usr/bin/env node
import { styleText } from 'node:util';
import { effectiveSuspectMode, parseOptions, USAGE, type Options } from './options.js';
import { plainStyle, type Style } from './report.js';
import { run, type Deps } from './run.js';
import { readClipboard, writeClipboard } from './io/clipboard.js';
import { defaultConfigPath, loadConfig, saveConfig } from './io/config-file.js';
import { terminalAsk } from './io/prompt.js';
import { isInteractive, readStdin, writeStderr, writeStdout } from './io/streams.js';

function terminalStyle(): Style {
  return process.stderr.isTTY ? (format, text) => styleText(format, text) : plainStyle;
}

function buildDeps(options: Options, style: Style): Deps {
  const configPath = options.configPath ?? defaultConfigPath();
  const toStdout = options.stdout || options.dryRun;
  let input = '';
  return {
    readInput: async () => (input = options.stdin ? await readStdin() : await readClipboard()),
    writeOutput: async (text) => {
      if (toStdout) return writeStdout(text);
      await writeClipboard(text);
      writeStderr(style('green', `\n✓ Copied ${text.length} characters to the clipboard.`));
    },
    log: writeStderr,
    loadConfig: () => loadConfig(configPath),
    saveConfig: (config) => saveConfig(configPath, config),
    ask: (group, index, total) => terminalAsk(input, style)(group, index, total),
    style,
  };
}

async function main(argv: readonly string[]): Promise<number> {
  const options = parseOptions(argv);
  if (options.help) {
    writeStdout(USAGE);
    return 0;
  }
  const style = terminalStyle();
  const result = await run(options, effectiveSuspectMode(options, isInteractive()), buildDeps(options, style));
  return result.exitCode;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    if (error instanceof Error && error.name === 'ExitPromptError') {
      writeStderr('\nCancelled; the clipboard was not changed.');
      process.exit(130);
    }
    writeStderr(`scrub: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
  },
);
