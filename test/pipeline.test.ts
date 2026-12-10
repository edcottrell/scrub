import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, certainActionFor, parseConfig, withIgnored, type Config } from '../src/config.js';
import { effectiveSuspectMode, parseOptions } from '../src/options.js';
import { contextLine, formatReport, maskOriginal } from '../src/report.js';
import { run, type Deps } from '../src/run.js';
import { applySpans, findLeaks, replaceLeftovers } from '../src/scrub.js';
import { resolveSuspects, type Answer } from '../src/suspects.js';
import type { Group, ReportEntry } from '../src/types.js';

const SAMPLE = [
  'Patient Name: Jane Q. Doe <jane.doe@acme.com>',
  'SSN 123-45-6789, phone (610) 555-2187.',
  'Contact Sarah Mitchell about ticket ZQ7781AB.',
  'Thanks,',
  'Jane Doe',
].join('\n');

function fakeDeps(input: string, answers: Answer[] = [], config: Config = DEFAULT_CONFIG) {
  const written: string[] = [];
  const logs: string[] = [];
  const saved: Config[] = [];
  const queue = [...answers];
  const deps: Deps = {
    readInput: async () => input,
    writeOutput: async (text) => void written.push(text),
    log: (text) => void logs.push(text),
    loadConfig: async () => config,
    saveConfig: async (c) => void saved.push(c),
    ask: vi.fn(async () => queue.shift() ?? 'keep'),
    style: (_f, t) => t,
  };
  return { deps, written, logs, saved };
}

const options = parseOptions(['--seed', '1']);

describe('run', () => {
  it('fakes certain values, asks about suspects, and writes the result', async () => {
    const { deps, written, logs } = fakeDeps(SAMPLE, ['redact']);
    const result = await run(options, 'ask', deps);
    const output = written[0] ?? '';

    expect(result.exitCode).toBe(0);
    expect(deps.ask).toHaveBeenCalledTimes(1);
    for (const secret of ['Jane', 'Doe', 'jane.doe@acme.com', '123-45-6789', '(610) 555-2187']) {
      expect(output).not.toContain(secret);
    }
    expect(output).toMatch(/Contact \*{5} \*{8} about ticket [A-Z]{2}\d{4}[A-Z]{2}\./);
    expect(output).toMatch(/\(\d{3}\) 555-01\d\d/);
    expect(logs.join('\n')).not.toContain('123-45-6789');
  });

  it('redacts everything certain with --redact and leaves suspects alone with keep', async () => {
    const { deps, written } = fakeDeps(SAMPLE);
    await run(parseOptions(['--redact']), 'keep', deps);
    expect(written[0]).toContain('SSN ***-**-****, phone (***) ***-****.');
    expect(written[0]).toContain('Sarah Mitchell');
  });

  it('remembers values the user chose to ignore', async () => {
    const { deps, saved } = fakeDeps('Contact Sarah Mitchell today', ['ignore']);
    await run(options, 'ask', deps);
    expect(saved[0]?.ignore).toEqual(['Sarah Mitchell']);
  });

  it('applies per-kind config actions', async () => {
    const config = parseConfig({ actions: { email: 'keep' } });
    const { deps, written } = fakeDeps('mail jane@acme.com', [], config);
    await run(options, 'keep', deps);
    expect(written[0]).toBe('mail jane@acme.com');
  });

  it('refuses empty input', async () => {
    const { deps, written } = fakeDeps('   \n');
    expect((await run(options, 'ask', deps)).exitCode).toBe(1);
    expect(written).toEqual([]);
  });

  it('produces the same output for the same seed', async () => {
    const a = fakeDeps(SAMPLE);
    const b = fakeDeps(SAMPLE);
    await run(options, 'fake', a.deps);
    await run(options, 'fake', b.deps);
    expect(a.written[0]).toBe(b.written[0]);
  });

  it('gives one fake to a surname written with different apostrophes', async () => {
    const { deps, written } = fakeDeps("Patient: Sean O'Brien\nSean OʼBrien\nO’BRIEN, SEAN");
    await run(options, 'ask', deps);
    expect(deps.ask).not.toHaveBeenCalled();
    const [line1 = '', line2 = '', line3 = ''] = (written[0] ?? '').split('\n');
    const surname = line1.split(' ').at(-1) ?? '';
    expect(line2.split(' ').at(-1)).toBe(surname);
    expect(line3.split(',')[0]).toBe(surname.toUpperCase());
    expect(written[0]).not.toMatch(/Brien|BRIEN/);
  });

  it('replaces ALL CAPS and Last, First copies of a known name without asking', async () => {
    const { deps, written } = fakeDeps('Patient: Jane Q. Doe\nJANE DOE\nDoe, Jane');
    await run(options, 'ask', deps);
    expect(deps.ask).not.toHaveBeenCalled();
    expect(written[0]).not.toMatch(/Jane|JANE|Doe|DOE/);
  });

  it('replaces a path user name everywhere it appears, consistently', async () => {
    const { deps, written } = fakeDeps('jdoe@MacBook ~ % ls /Users/jdoe/code');
    await run(options, 'keep', deps);
    const [, prompt, path] = /^(\w+)@MacBook ~ % ls \/Users\/(\w+)\/code$/.exec(written[0] ?? '') ?? [];
    expect(prompt).toBeDefined();
    expect(prompt).not.toBe('jdoe');
    expect(path).toBe(prompt);
  });

  it('replaces every sensitive field in a JSON record by default', async () => {
    const json = JSON.stringify({ MemberId: 'XJH884512093', CardId: '88401723', GroupId: 'GRP-55821', FirstName: 'Jane', LastName: 'Doe', DateOfBirth: '1978-04-17' }, null, 2);
    const { deps, written } = fakeDeps(json);
    await run(options, 'keep', deps);
    const output = written[0] ?? '';
    for (const original of ['XJH884512093', '88401723', 'GRP-55821', '"Jane"', '"Doe"', '1978-04-17']) {
      expect(output).not.toContain(original);
    }
    const fake = JSON.parse(output) as Record<string, string>;
    expect(fake.MemberId).toMatch(/^[A-Z]{3}\d{9}$/);
    expect(fake.GroupId).toMatch(/^[A-Z]{3}-\d{5}$/);
    expect(fake.DateOfBirth).toMatch(/^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
  });

  it('leaves dates and times alone by default and fakes them with --paranoid', async () => {
    const text = 'Sent Wed Dec 09 2026 20:59:20 GMT-0500 (Eastern Standard Time)';
    const plain = fakeDeps(text);
    await run(options, 'ask', plain.deps);
    expect(plain.written[0]).toBe(text);
    expect(plain.deps.ask).not.toHaveBeenCalled();

    const paranoid = fakeDeps(text);
    await run(parseOptions(['--seed', '1', '--paranoid']), 'ask', paranoid.deps);
    expect(paranoid.deps.ask).not.toHaveBeenCalled();
    expect(paranoid.written[0]).not.toContain('Wed Dec 09 2026');
    expect(paranoid.written[0]).not.toContain('Eastern Standard Time');
    expect(paranoid.written[0]).toMatch(/^Sent [A-Z][a-z]{2} [A-Z][a-z]{2} \d{2} \d{4} \d{2}:\d{2}:\d{2} GMT[+-]\d{4} \([A-Za-z -]+ Time\)$/);
  });
});

describe('resolveSuspects', () => {
  const group = (value: string): Group => ({ kind: 'name', confidence: 'suspect', value, count: 1, firstStart: 0, firstEnd: 1 });

  it('applies bulk answers to the remaining suspects without asking', async () => {
    const ask = vi.fn<() => Promise<Answer>>().mockResolvedValueOnce('keep').mockResolvedValueOnce('redactAll');
    const result = await resolveSuspects([group('A B'), group('C D'), group('E F'), group('G H')], ask);
    expect(ask).toHaveBeenCalledTimes(2);
    expect([...result.actions.values()]).toEqual(['keep', 'redact', 'redact', 'redact']);
  });
});

describe('scrub helpers', () => {
  const entry = (original: string, replacement: string): ReportEntry => ({
    kind: 'name', confidence: 'certain', original, replacement, action: 'fake', count: 1,
  });

  it('applies spans in order', () => {
    expect(applySpans('abc def ghi', [{ start: 8, end: 11, replacement: 'Z' }, { start: 0, end: 3, replacement: 'X' }])).toBe('X def Z');
  });

  it('replaces whole-value leftovers but not substrings of other words', () => {
    expect(replaceLeftovers('Smith and Smithfield', [entry('Smith', 'Jones')])).toBe('Jones and Smithfield');
  });

  it('reports leaks', () => {
    expect(findLeaks('Smithfield', [entry('Smith', 'Jones')])).toHaveLength(1);
  });
});

describe('report', () => {
  it('keeps a multi-line value on one row', () => {
    const entry: ReportEntry = { kind: 'address', confidence: 'certain', original: '1 Elm St\nSpringfield, IL 62704', replacement: '2 Oak St\nSalem, IL 12345', action: 'fake', count: 1 };
    const report = formatReport({ entries: [entry], leaks: [] });
    expect(report.split('\n')).toHaveLength(2);
    expect(report).toContain('2 Oak St ↵ Salem, IL 12345');
  });

  it('masks originals', () => {
    expect(maskOriginal('Jane Smith')).toBe('J*** S****');
    expect(maskOriginal('123-45-6789')).toBe('***-**-****');
    expect(maskOriginal('8f3a9c')).toBe('******');
  });

  it('never prints originals', () => {
    const report = formatReport({
      entries: [
        { kind: 'ssn', confidence: 'certain', original: '123-45-6789', replacement: '321-54-9876', action: 'fake', count: 2 },
        { kind: 'name', confidence: 'suspect', original: 'Sarah Mitchell', replacement: 'Sarah Mitchell', action: 'keep', count: 1 },
      ],
      leaks: [],
    });
    expect(report).toContain('321-54-9876');
    expect(report).not.toContain('123-45-6789');
    expect(report).not.toContain('Sarah Mitchell');
  });

  it('shows a value in its line', () => {
    const text = 'first line\nCall Sarah Mitchell soon\nlast';
    expect(contextLine(text, 16, 30)).toBe('Call Sarah Mitchell soon');
  });
});

describe('config', () => {
  it('parses valid config and drops junk', () => {
    expect(parseConfig({ defaultAction: 'redact', actions: { email: 'keep', bogus: 'fake', ssn: 'nope' }, ignore: ['A', 3], internalDomains: ['acme.com', 7] })).toEqual({
      defaultAction: 'redact', actions: { email: 'keep' }, ignore: ['A'], stopwords: [], internalDomains: ['acme.com'],
    });
    expect(parseConfig('nonsense')).toEqual(DEFAULT_CONFIG);
  });

  it('adds ignored values once', () => {
    expect(withIgnored({ ...DEFAULT_CONFIG, ignore: ['Acme'] }, ['acme', 'Blue Cross']).ignore).toEqual(['Acme', 'Blue Cross']);
  });

  it('prefers CLI override, then per-kind action, then default', () => {
    const config = parseConfig({ actions: { email: 'redact' } });
    const g = (kind: 'email' | 'ssn'): Group => ({ kind, confidence: 'certain', value: 'x', count: 1, firstStart: 0, firstEnd: 1 });
    expect(certainActionFor(config)(g('email'))).toBe('redact');
    expect(certainActionFor(config)(g('ssn'))).toBe('fake');
    expect(certainActionFor(config, 'fake')(g('email'))).toBe('fake');
  });
});

describe('options', () => {
  it('parses flags', () => {
    expect(parseOptions(['-r', '-s', 'redact', '--seed', '5', '-n'])).toMatchObject({ mode: 'redact', suspects: 'redact', seed: 5, dryRun: true, paranoid: false });
    expect(parseOptions(['-p']).paranoid).toBe(true);
  });

  it('rejects bad values', () => {
    expect(() => parseOptions(['--suspects', 'maybe'])).toThrow(/--suspects/);
    expect(() => parseOptions(['--seed', 'x'])).toThrow(/--seed/);
  });

  it('only asks when interactive and not reading stdin', () => {
    expect(effectiveSuspectMode(parseOptions([]), true)).toBe('ask');
    expect(effectiveSuspectMode(parseOptions([]), false)).toBe('keep');
    expect(effectiveSuspectMode(parseOptions(['--stdin']), true)).toBe('keep');
    expect(effectiveSuspectMode(parseOptions(['--stdin', '-s', 'fake']), true)).toBe('fake');
  });
});
