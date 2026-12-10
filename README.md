# scrub

Scrubs sensitive values out of whatever text is on your clipboard. It replaces them with
realistic fakes or `*` redactions, shows a report (with the originals masked), asks about
values it isn't sure of, and copies the result back to the clipboard.

```
$ scrub
[1/2] Possible name
  Contact Sarah Mitchell at Springfield about the claim
? Replace? [f]ake [r]edact [k]eep [i]gnore-always · rest: [a]fake [x]redact [s]keep (Frkiaxsh)

Replaced 14 distinct value(s), 16 occurrence(s):
  name         J*** Q. D**         →  Janae S. Kuvalis                  ×2  faked
  email        j***.d**@a***-h…    →  kara.homenick90@example.com       ×1  faked
  ssn          ***-**-****         →  163-74-4224                       ×1  faked
  phone        (***) ***-****      →  (537) 555-0165                    ×1  faked
  cookie       ****************    →  dce25e24c3bc0bbf63de49fc3ebc306b  ×1  faked
  ...

✓ Copied 1214 characters to the clipboard.
```

## Install

Requires Node 20.12+.

```sh
npm install        # also builds dist/
npm link           # puts `scrub` on your PATH
```

## Usage

```
scrub                      # clipboard → scrub → clipboard, asking about uncertain values
scrub -r                   # redact confident matches instead of faking them
scrub -s fake              # don't ask; fake uncertain values too
scrub -p                   # paranoid: also replace dates, times and health details
scrub -n                   # dry run: print the result instead of copying it
pbpaste | scrub --stdin --stdout -s redact > clean.txt
scrub --seed 42            # same input + seed → same fakes
```

Ctrl-C during the questions cancels without touching the clipboard.

## What it finds

**Replaced automatically:**

| Kind | Examples | Fake |
|---|---|---|
| email | `jane.doe@acme.com` | name-based address at `example.com/.net/.org` |
| phone | `610-555-2187`, `(610) 555-2187`, `+1 (610) 555-2187`, `+16105552187`, with `x123` / `ext. 45` extensions; `+44 20 7946 0958`, `00 44 …`; national numbers with a trunk 0 (`020 7946 0958`, `07700 900123`); any layout after `Phone:`, `Tel:`, `Mobile:`, `Cell:`, `Fax:`; `phone`/`mobile` fields | same format; US numbers use fictional 555-01xx; country code, trunk 0 and extension label kept |
| ssn | `123-45-6789`, `SSN: 123456789` | valid-structure SSN, same separators |
| creditCard | Luhn-valid 13–19 digits | same length/spacing and first digit, valid Luhn |
| creditCard (labeled) | any 12–19 digits after `Card Number`, `Credit Card`, `CC#`, `PAN` or a card brand, even if the checksum fails; `cardNumber` fields | same as creditCard |
| cardLastFour | `Visa ending in 1111`, `last 4: 1111`, `last four digits of SSN are 6789`, `**** **** **** 1111`, `•••• 4242` | four new digits |
| cardExpiry | `Exp: 04/28`, `Expiration Date: 4/2028`, `Valid Thru 04/28`; `expiry` fields | a future month/year in the same layout |
| cardSecurityCode | `CVV: 123`, `CVC 1234`, `Security Code: 123`; `cvv` fields | same number of digits |
| ipAddress | public IPv4 (not 127.x) | RFC 5737 documentation range (192.0.2.x etc.) |
| ipv6 | IPv6 addresses, including zones and IPv4-mapped forms (not loopback or documentation addresses) | an address in the `2001:db8::/32` documentation range |
| macAddress | `00:1A:2B:3C:4D:5E`, `00-1a-…`, `001a.2b3c.4d5e` | a locally administered MAC, same format |
| hostname | hosts ending in `.internal`, `.corp`, `.local`, `.lan`, `.intranet`, `.home.arpa` …, and hosts on your own `internalDomains` | labels faked; internal suffix kept, or only the top-level part (`.com`) for your own domains |
| jwt | `eyJ….eyJ….sig` | decodable JWT with fake `sub` |
| bearerToken | `Authorization: Bearer …` | same shape |
| cookie | values in `Cookie:` / `Set-Cookie:` headers, including `curl -H`, tab-separated header tables, and the header name alone on a line with the value below it (as browser developer tools copy it) | same shape; hex stays hex |
| secret | `api_key=…`, `"password": "…"`, `?access_token=…`, `FedAuth`/`HcFedAuth`/`HcFedAuth2=…` | same shape |
| apiKey | provider keys and tokens by prefix: Anthropic `sk-ant-…`, OpenAI `sk-…`, Stripe `sk_live_…`, GitHub `ghp_…`/`github_pat_…`, GitLab `glpat-…`, Slack `xoxb-…`, Google `AIza…`, AWS `AKIA…`, npm, PyPI, SendGrid, Twilio, Shopify, DigitalOcean, Hugging Face | prefix kept, rest same shape |
| privateKey | whole PEM blocks, `-----BEGIN … PRIVATE KEY-----` to `-----END …-----` | BEGIN/END and header lines kept, key data random with the same line lengths |
| secret (more) | passwords in URLs and connection strings (`postgres://user:pass@host`), `AccountKey=…`, and secret headers copied as the name on one line and the value on the next (or after a tab) | same shape; the URL's user name is replaced as a username |
| username | `?user=jdoe`, `"username": "jdoe"` | same shape |
| username (paths) | the account name in `/Users/<name>/…`, `/home/<name>/…`, `C:\Users\<name>\…` (spaces allowed, JSON-escaped `\\` too); skips `Shared`, `Public` and placeholders like `$USER` | same shape; the same name elsewhere (a shell prompt) gets the same fake |
| insuranceId | `Member ID:`, `Policy No.`, `Group #`, `MRN`, `Medicare` … | same shape |
| mbi | Medicare Beneficiary Identifiers, anywhere: `1EG4-TE5-MK73`, `1EG4TE5MK73` | valid MBI format, same dashes |
| vehicleId | VINs with a valid check digit anywhere, any VIN after `VIN:`, and labeled license plates | VIN: manufacturer and model year kept, valid check digit; plates same shape |
| iban | IBANs that pass the mod-97 check, grouped or not | same country and grouping, valid check digits |
| routingNumber | labeled (`Routing #`, `ABA`, `RTN`) US routing numbers that pass the ABA checksum | valid Federal Reserve prefix and checksum |
| claimNumber | `Claim #:`, `Prior Auth`, `Referral` … | same shape |
| idNumber | `Account #`, `Case`, `Ref`, `Ticket`, `Passport`, `License`, `NPI`, `Serial #`, `S/N`, `IMEI` … | same shape |
| dateOfBirth | `DOB: 04/17/1978`, `Date of Birth: April 17th, 1978`, `17-Apr-1978`, `1978-04-17T00:00:00Z` | random adult birthdate in the same format |
| personalDate | labeled dates of service, admission, discharge, death, injury, accident, visit or procedure (`Date of Service: 01/02/2026`, `DOS 01/02/2026 - 01/05/2026`, `Discharged on Jan 5, 2026`, `DOD: 3/4/2025`) and matching fields (`serviceDate`, `admitDate`, `dateOfDeath`) | a date from the last ten years in the same format |
| name | `Dr. Jane Smith`, `Patient Name: Jane Q. Smith`, `From: …`, claims style after a label: `PATIENT: DOE, JANE Q`, `Subscriber: Doe, Jane` | first/last names from faker, initials kept as initials; each copy keeps its own case and Last, First order |
| address | US street addresses with a number, name and suffix (`123 Main St`, `77 W 42ND ST STE 300`), PO boxes, and a following city/state/ZIP on the same or next line; `City, ST 12345` lines on their own | same layout: new numbers, a surname as the street name, a faker city; suffix, directions and state kept |
| city | `city` / `town` fields in structured data | faker city |
| postalCode | `ZIP: 62704`, `Postal Code: K1A 0B1`, `Postcode: SW1A 1AA`, `zip` / `postalCode` fields | same shape |

**Fields in structured data** are recognized by their key, in JSON, JavaScript objects, query
strings, `.env` files and YAML: `"FirstName": "Jane"`, `cardId: 88401723`, `?MemberId=…`,
`LAST_NAME=Doe`, `dob: 1978-04-17`. Case, `_` and `-` don't matter (`FirstName`, `first_name`,
`FIRST-NAME`), and longer keys ending in a known one count too (`patientFirstName`,
`primaryMemberId`, `patientDob`). Known keys cover names (first, last, middle, full, given,
family, patient, member, subscriber …), dates of birth, SSNs, member/subscriber/group/policy/card/
plan/Medicare/Medicaid/MRN IDs, claim and authorization numbers, and account, case, license,
passport, employee and tax IDs. Plain `name` is not on the list, because in data it usually names
a product or team.

**Dates and times are left alone by default.** Text like `Wed Dec 09 2026 20:59:20`,
`GMT-0500`, `UTC+05:30`, `Eastern Standard Time` and `2026-12-09T20:59:20-05:00` is never asked
about, and a name next to it (`Sarah Mitchell Wed Dec 9`) is still found. A labeled date of birth
and other labeled dates about a person (service, admission, discharge, death) are still replaced. With `-p`/`--paranoid`, dates and times are replaced too, as kind `dateTime`:
each piece is faked as its own type, so `Wed Dec 09 2026 20:59:20 GMT-0500 (Eastern Standard
Time)` might become `Mon Mar 02 2013 00:27:38 GMT+0900 (Central European Standard Time)`. The
fake weekday doesn't match the fake date's real weekday. `-r` redacts them instead, and
`"actions": { "dateTime": "keep" }` in the config turns them off again.

**Health details, paranoid mode only.** With `-p`, diagnoses and medications are replaced too:
ICD-10 codes (`E11.9` anywhere, `E119` after `ICD-10:` or `Dx:`), text after `Diagnosis:`, `Dx:` or
`Chief Complaint:`, medication lists after `Medications:`, `Rx:` or `Prescription:`, and `diagnosis` /
`medication` fields. Codes keep their shape; diagnoses become a different common condition; drug names
become common medications with new doses, keeping units and directions. Unlabeled drug names in free
text are not detected.

**Asked about (suspects):** other Title Case runs of 2+ words (`Sarah Mitchell`), ALL CAPS runs of 2–4 words (`JANE DOE`, skipping common heading words like `PLEASE NOTE`), names in Last, First order (`Doe, Jane`), unformatted 10-digit numbers that are valid US phone numbers, single names
after greetings and sign-offs (`Hi Marcus,`), bare numbers of 6+ digits, and opaque
letter/digit tokens of 8+ characters. A suspect made only of words from a confidently found
name (e.g. a `Jane Doe` signature after `Patient: Jane Q. Doe`) is replaced without asking.

"Same shape" means letters become random letters of the same case, digits become digits,
and punctuation stays put, so `PLN-55821-A` might become `EKL-77547-X`.

## Consistency and cleanup

- Every occurrence of a value gets the same replacement, and name words are mapped
  individually, so `Jane Q. Doe`, `Jane Doe`, and `Ms. Doe` stay the same fake person.
- After replacing, a cleanup pass catches any standalone repeats of replaced values that the
  detectors missed, and the report warns if a replaced value still appears inside other text.
- The report never shows originals in full: `Jane Smith` → `J*** S****`, digits always `*`.

## Config

`~/.config/scrub/config.json` (or `$XDG_CONFIG_HOME/scrub/config.json`, or `-c path`):

```json
{
  "defaultAction": "fake",
  "actions": { "email": "redact", "ipAddress": "keep" },
  "ignore": ["Blue Cross Blue Shield", "Springfield Medical Center"],
  "stopwords": ["Acme", "Portal"],
  "internalDomains": ["acme.com"]
}
```

- `defaultAction` — `fake` or `redact` for confident matches (`-f`/`-r` override it).
- `actions` — per-kind `fake` / `redact` / `keep`.
- `ignore` — values never flagged. Answering `i` at a prompt adds to this list.
- `stopwords` — extra Title Case words that are never part of a name.
- `internalDomains` — your own domains; their hosts (`jira.acme.com`) are replaced like `.internal` hosts. The bare domain is left alone.

## Code layout

Pure logic and side effects are separate; only `src/io/` and `src/cli.ts` touch the
clipboard, filesystem, or terminal, and `run()` takes those as injected dependencies.

```
src/
  detectors/   one small detector per data type, plus overlap resolution and grouping
  fakers/      shape-preserving and type-specific fakes, ReplacementBook (consistency)
  scrub.ts     apply replacements, leftover cleanup, leak check
  suspects.ts  question loop (ask function injected)
  report.ts    masking, report table, context line
  config.ts    config parsing/merging (pure)
  options.ts   CLI flag parsing (pure)
  run.ts       pipeline
  io/          clipboard, stdin/stdout, config file, terminal prompt
  cli.ts       entry point
```

`npm test` runs the Vitest suite; `npm run typecheck` checks source and tests.

## Limits

Detection is pattern-based. It will miss names written in lowercase or single ALL CAPS words, addresses
outside the US or without a street suffix, and free-form IDs with no label, and it will sometimes ask about Title Case
phrases that aren't names. Read the output before you paste it anywhere that matters.
