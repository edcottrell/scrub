# CLAUDE.md

`scrub` is a TypeScript command-line tool that reads text from the clipboard, replaces sensitive
values (emails, phone numbers, SSNs, tokens, insurance IDs, names, and so on) with realistic fakes
or `*` redactions, asks the user about values it is unsure of, prints a report with the originals
masked, and copies the result back to the clipboard. User-facing behavior and flags are documented
in `README.md`; this file covers what you need to know to change the code.

## Commands

```sh
npm install          # installs deps and builds dist/ (via the `prepare` script)
npm test             # Vitest suite (test/*.test.ts)
npm run typecheck    # tsc over src/ and test/ — run this as well as the tests
npm run build        # compile src/ → dist/ (dist/cli.js is the `scrub` binary)
npm run dev -- -n    # run from source with tsx; `-n` is a dry run that prints instead of copying
```

Run both `npm test` and `npm run typecheck` before calling a change done. Vitest does not
type-check, so a test run can pass while `tsc` fails.

**Rebuild after changing `src/`.** The `scrub` command on the PATH (set up by `npm link`) runs the
compiled `dist/cli.js`, not the source, while the tests and `npm run dev` use the source. Run
`npm run build` before trying a change with the real `scrub` command, or it will run stale code.

## Architecture

The pipeline in `src/run.ts` is: read input → load config → detect → group → ask about suspects →
decide actions → replace → clean up leftovers → report → write output.

- **Side effects live only in `src/io/` and `src/cli.ts`.** `run()` receives clipboard, terminal,
  config-file and logging functions through a `Deps` object, so the whole pipeline is tested with
  fakes (see `fakeDeps` in `test/pipeline.test.ts`). Keep new I/O behind `Deps`; don't import
  `clipboardy`, `fs` or `process` from pure modules.
- **Detectors** (`src/detectors/`) each return `Match` objects carrying a `kind`, a `confidence`
  (`certain` = replaced automatically, `suspect` = the user is asked) and a numeric `priority`.
  `resolveOverlaps` keeps the highest-priority match (then the longest) wherever matches overlap,
  so a new detector's priority decides what it beats. Register new detectors in
  `buildDetectors` in `src/detectors/index.ts`. Where they live:
  - `contact.ts`: email; phones (US, E.164, international, national with trunk 0, labeled, bare)
  - `identity.ts`: SSN, Luhn-valid cards, date of birth, labeled personal dates (service, death …)
  - `cards.ts`: labeled card numbers, last four digits, expiration, CVV
  - `checksums.ts`: MBI, VIN, IBAN, routing numbers (validated by their check rules)
  - `secrets.ts`: provider API keys by prefix, PEM private keys, URL credentials, two-line headers
  - `web.ts`: JWT, bearer tokens, cookies, `key=value` secrets, usernames in URLs/JSON, IPv4
  - `network.ts`: IPv6, MAC, internal hostnames (plus the `internalDomains` config list)
  - `address.ts`: US street addresses, city lines, postal codes
  - `paths.ts`: user names in home-folder paths
  - `keyed.ts`: any of the above found by its key in JSON, query strings, `.env` or YAML
  - `names.ts`: labeled, honorific, Title Case, ALL CAPS, Last-First and greeting names
  - `health.ts`: ICD-10 codes, diagnoses, medications (paranoid only)
  - `datetime.ts`, `suspects.ts`: date/time masking (and paranoid faking); long numbers and tokens
- **Pattern detectors** are built with `fromPattern` (`src/detectors/pattern.ts`). Their regex
  must have both the `g` (global) and `d` (match indices) flags, or it throws at startup. A named
  capture group `v` marks the part of the match to replace, which is how labeled values like
  `Member ID: ABC123` replace only `ABC123`.
- **Grouping**: matches are collapsed to one `Group` per distinct value. A value matched as
  `certain` anywhere becomes `certain` everywhere, and `promoteKnownNames` makes a suspect name
  certain if all its words belong to an already-certain name.
- **Keyed values** (`src/detectors/keyed.ts`): one detector for JSON, query-string, `.env` and YAML
  pairs that picks each match's `kind` from the key (`KEY_KINDS`), so it reports several kinds.
  Add new keys there rather than writing a new detector. Its value capture sits inside a lookahead
  so a pair nested in another value (`url=…?MemberId=…`) is still found. Priority 72: above the
  value-shape detectors (a phone-shaped member ID is still a member ID), below `dateOfBirth` (74),
  so "Birthdate: April 17th, 1978" is taken whole instead of being cut at the comma.
- **Dates and times** (`src/detectors/datetime.ts`): `detectAll` blanks out date/time spans with
  NUL characters (same length, so offsets don't move) before running the *suspect* detectors, so
  dates are never asked about. Certain detectors always see the original text, so a labeled date
  of birth or a date-shaped ID is still caught. `--paranoid` additionally reports each span as a
  certain `dateTime` match at priority 25, below every other certain detector, and
  `src/fakers/datetime.ts` fakes it piece by piece. Don't add date words such as `Jan` or `Sun` to
  the stopwords to quiet the questions instead: that would hide real names like "Jan Smith" or "Sun Li".
- **Paranoid-only kinds**: `PARANOID_ONLY` in `src/detectors/index.ts` (`dateTime`, `diagnosis`,
  `medication`) is filtered out of `detectAll` unless `paranoid` is set, whichever detector found it
  (including keyed fields). Add a kind there rather than gating detectors one by one.
- **Fakers** (`src/fakers/`): `ReplacementBook` caches replacements so every occurrence of a value
  gets the same substitute, and maps name words individually so "Jane Q. Doe", "Ms. Doe" and
  "Jane Doe" stay one fake person. Kinds without a dedicated faker use `fakeByShape` (letters →
  letters of the same case, digits → digits, punctuation unchanged). Adding a new `Kind` to
  `KINDS` in `src/types.ts` requires an entry in the `FAKERS` table, which the compiler enforces.
- **Cleanup** (`src/scrub.ts`): `replaceLeftovers` replaces standalone repeats of already-replaced
  values that detectors missed; `findLeaks` warns when an original still appears inside other text.

## Invariants — don't break these

- **Never show an original value in full** in the report, prompts, errors or logs. Use
  `maskOriginal` from `src/report.ts`. Digits are always masked.
- **Fakes must not be real data** where a reserved range exists: emails use `example.com/.net/.org`,
  US phone numbers the fictional 555-01xx range, IPv4 the RFC 5737 documentation ranges, IPv6
  `2001:db8::/32`, MACs the locally administered range. Where none exists, fakes are random but
  pass the same checks as the original: cards stay Luhn-valid, VINs, IBANs and routing numbers
  keep valid check digits, MBIs keep the MBI format, and JWTs stay decodable.
- **A fake must differ from its original**: `firstDifferent` retries and falls back to redaction.
- **Only the scrubbed text goes to stdout.** The report, prompts and messages go to stderr, so
  `scrub --stdin --stdout > file` produces clean output.
- **Cancelling (Ctrl-C) during prompts must leave the clipboard unchanged.**
- `--seed` must make output deterministic; tests rely on it.

## Conventions

- ES modules with `NodeNext` resolution: relative imports end in `.js` even though the source is
  `.ts`.
- `strict` and `noUncheckedIndexedAccess` are on; handle `undefined` from indexing rather than
  asserting it away.
- Test fixtures must use obviously fake data (e.g. `jane.doe@acme.com`, `123-45-6789`). Never
  paste real personal data into tests, examples or commit messages.
- Requires Node 20.12 or later (`util.styleText` is used for terminal colors).

## Known gaps

Detection is pattern-based. It misses non-US street addresses and US ones without a suffix
(`address.ts` requires one, to avoid matching "3 Easy Steps"), single-word and lowercase names,
unlabeled drug names, and free-form ID numbers with no label or check digit. Unlabeled ALL CAPS
and Last, First names are only asked about, since capitals and commas are noisy.

The real clipboard read/write (`clipboardy`, which uses `pbcopy`/`pbpaste` on macOS) is not
covered by the automated tests; check clipboard changes by hand with `npm run dev`.
