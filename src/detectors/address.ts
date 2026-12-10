import type { Detector, Match } from '../types.js';
import { NAME_JOINER } from './names.js';
import { fromPattern, makeMatch } from './pattern.js';

/**
 * US street addresses: "123 Main St", "4500 N. Oak Grove Avenue, Apt 4B", "77 W 42ND ST STE 300,
 * NEW YORK, NY 10036", "P.O. Box 1234"; city/state/ZIP lines on their own ("Springfield, IL 62704");
 * and labeled postal codes ("ZIP: 62704", "Postal Code: K1A 0B1", "Postcode: SW1A 1AA").
 *
 * A street address needs a house number, a street name and a street suffix, so "3 Easy Steps"
 * or "100 Main" are not matched. Title Case and ALL CAPS (common in claims data) both work.
 */

/** Title Case and ALL CAPS spellings, longest first; an optional trailing period. */
function words(list: readonly string[]): string {
  const forms = list.flatMap((w) => [w, w.toUpperCase()]);
  return String.raw`(?:${[...new Set(forms)].sort((a, b) => b.length - a.length).join('|')})\.?`;
}

const SUFFIXES = [
  'Street', 'St', 'Avenue', 'Ave', 'Av', 'Road', 'Rd', 'Boulevard', 'Blvd', 'Drive', 'Dr', 'Lane', 'Ln',
  'Court', 'Ct', 'Place', 'Pl', 'Way', 'Terrace', 'Ter', 'Circle', 'Cir', 'Parkway', 'Pkwy', 'Highway',
  'Hwy', 'Square', 'Sq', 'Trail', 'Trl', 'Pike', 'Plaza', 'Plz', 'Alley', 'Aly', 'Expressway', 'Expy',
  'Freeway', 'Fwy', 'Turnpike', 'Tpke', 'Crossing', 'Xing',
];
// Left out on purpose: Ridge, Point, Cove, Run, Loop, Path, Walk, Row. They're real suffixes but turn
// up too often in prose after a number ("500 Blue Ridge units", "3 Key Point").
const DIRECTIONS = ['North', 'South', 'East', 'West', 'Northeast', 'Northwest', 'Southeast', 'Southwest', 'N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'];
const UNITS = ['Apartment', 'Apt', 'Suite', 'Ste', 'Unit', 'Building', 'Bldg', 'Floor', 'Fl', 'Room', 'Rm', 'Lot', 'Dept'];

export const STATE_CODES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY',
  'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH',
  'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'PR', 'GU', 'VI',
];
const STATE_NAMES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida',
  'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine',
  'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska',
  'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio',
  'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas',
  'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming', 'Puerto Rico',
];

const GAP = String.raw`[ \t]+`;
/** A street- or city-name word: Oak, O'Neil, Martin-Luther, 42nd, OAK. */
const NAME_WORD = String.raw`(?:(?:[A-Z][${NAME_JOINER}])?[A-Z][a-z]+(?:[${NAME_JOINER}-][A-Z]?[a-z]+)*|(?:[A-Z][${NAME_JOINER}])?[A-Z]{2,}(?:[${NAME_JOINER}-][A-Z]+)*|\d{1,3}(?:st|nd|rd|th|ST|ND|RD|TH))`;
const STATE = String.raw`(?:${STATE_CODES.join('|')}|${STATE_NAMES.map((s) => s.replace(' ', String.raw`[ \t]+`)).join('|')})`;
const ZIP = String.raw`\d{5}(?:-\d{4})?`;
const CITY = String.raw`${NAME_WORD}(?:${GAP}${NAME_WORD}){0,2}`;

/** City, state and ZIP: "Springfield, IL 62704", "NEW YORK NY 10036-1234", "Austin, Texas 78701". */
const CITY_LINE = String.raw`(?<city>${CITY}),?${GAP}(?<state>${STATE})${GAP}(?<zip>${ZIP})`;

const STREET =
  String.raw`(?<number>\d{1,6}(?:-?[A-Z])?(?:[ \t]+1\/2)?)${GAP}` +
  String.raw`(?:(?<predir>${words(DIRECTIONS)})${GAP})?` +
  String.raw`(?<street>${NAME_WORD}(?:${GAP}${NAME_WORD}){0,3}?)${GAP}` +
  String.raw`(?<suffix>${words(SUFFIXES)})` +
  String.raw`(?:${GAP}(?<postdir>${words(DIRECTIONS)}))?` +
  String.raw`(?:,?${GAP}(?<unit>(?:${words(UNITS)}[ \t]*#?|#)[ \t]*[A-Z0-9][A-Z0-9-]*))?`;

const PO_BOX = String.raw`(?<pobox>P\.?[ \t]?O\.?[ \t]+Box|Post[ \t]+Office[ \t]+Box|PO[ \t]+BOX)${GAP}(?<boxnum>\d{1,6})`;

/** A street line or PO box, optionally followed by its city line on the same line or the next. */
export const ADDRESS = new RegExp(
  String.raw`(?<![\w-])(?:${STREET}|${PO_BOX})(?:(?:,[ \t]*|,?\r?\n[ \t]*|${GAP})${CITY_LINE})?(?![\w-])`,
  'gd',
);
export const CITY_LINE_ONLY = new RegExp(String.raw`(?<![\w-])${CITY_LINE}(?![\w-])`, 'gd');

/** Ranked above keyed values (72) so "Address: 123 Main St, Springfield, IL 62704" is taken whole. */
const PRIORITY = 73;

export const streetAddress: Detector = {
  kind: 'address',
  confidence: 'certain',
  priority: PRIORITY,
  find: findAddresses,
};

export function findAddresses(text: string): Match[] {
  const matches = [...text.matchAll(ADDRESS), ...text.matchAll(CITY_LINE_ONLY)].filter(isPlausibleCityLine);
  return matches.map((m) => makeMatch(streetAddress, m[0], m.index ?? 0));
}

/** "Thanks, IN 12345" is not a city line: a two-letter state code needs a real-looking city word before it. */
function isPlausibleCityLine(m: RegExpMatchArray): boolean {
  const city = m.groups?.city;
  if (city === undefined) return true;
  return !/^(?:Thanks|Regards|Sincerely|Hi|Hello|Dear|Best|Cheers|Note|Total|Room|Page|Box)$/i.test(city);
}

/** "ZIP: 62704", "Zip Code 62704-1234", "Postal Code: K1A 0B1" (Canada), "Postcode: SW1A 1AA" (UK). */
export const postalCode: Detector = fromPattern({
  kind: 'postalCode',
  confidence: 'certain',
  priority: 73,
  pattern: new RegExp(
    String.raw`\b(?:ZIP(?:[ \t]*(?:Code|\+4))?|Postal[ \t]*Code|Post[ \t]*Code|Postcode)[ \t]*[:#]?[ \t]*` +
      String.raw`(?<v>${ZIP}|[A-Z]\d[A-Z][ -]?\d[A-Z]\d|[A-Z]{1,2}\d[A-Z\d]?[ ]?\d[A-Z]{2})(?![\w-])`,
    'gid',
  ),
});
