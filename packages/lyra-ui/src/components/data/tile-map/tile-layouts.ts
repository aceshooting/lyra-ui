import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

export type LyraTileMapLayout = 'europe' | 'world' | 'us-states';

/** @deprecated Use {@link LyraTileMapLayout}. */
export type TileMapLayout = LyraTileMapLayout;

export type LyraTileMapPosition = readonly [column: number, row: number];

/** @deprecated Use {@link LyraTileMapPosition}. */
export type TileMapPosition = LyraTileMapPosition;

type Block = readonly [column: number, row: number, rows: readonly string[]];

/** Approximate relative positions. A dot reserves an empty square; adjacent squares need not share a border. */
const europe: Block = [0, 0, [
  'IS . . . . NO SE FI',
  '. IE GB . DK . EE RU',
  '. . . NL DE PL LT LV BY',
  '. . FR BE LU CZ SK UA MD',
  'PT ES AD CH LI AT HU RO',
  '. . MC IT SM SI HR RS BG',
  '. . . VA MT BA ME XK MK TR GE AM AZ',
  '. . . . . . AL GR CY',
]];

const states: Block = [0, 0, [
  'AK . . . . . . . . . . ME',
  '. . . . ND MN . WI MI . VT NH',
  'WA ID MT SD IA IL IN OH PA NJ NY MA',
  'OR NV WY NE MO KY WV MD DE . CT RI',
  'CA UT CO KS AR TN VA NC DC',
  '. AZ NM OK LA MS AL SC',
  'HI . . TX . . . GA',
  '. . . . . . . . FL',
]];

const world: readonly Block[] = [
  [0, 1, ['CA GL', 'US BM', 'MX BS TC', 'BZ GT HN KY CU HT DO PR VI VG AI', '. SV NI JM AW CW BQ SX MF BL KN AG', '. . CR PA CO TT GD VC LC MQ DM MS', '. . . EC VE GY SR GF BB GP', '. . . PE BR BO', '. . . . PY UY', '. . . CL AR FK', '. . . . . GS']],
  [11, 0, europe[2]],
  [11, 9, ['EH MA DZ TN LY EG', 'CV MR ML NE TD SD ER DJ', 'SN GM BF NG CM CF SS ET SO', 'GW GN CI GH TG BJ GQ UG KE', 'SL LR ST GA CG CD RW TZ SC', '. SH AO ZM MW BI MZ KM YT', '. . NA BW ZW MG MU RE', '. . ZA LS SZ']],
  [24, 1, ['. KZ MN . . . . . KP', 'TM UZ KG CN . . . KR JP', 'IR AF TJ PK NP BT . TW', 'IQ KW BH AE IN BD MM LA VN HK MO', 'SY LB JO QA OM LK TH KH PH', 'IL PS SA YE MV . MY BN', '. . . . . SG ID TL']],
  [33, 8, ['MP GU PW FM MH KI', '. PG SB NR TV', 'AU . VU FJ WS AS', '. NC NZ TO NU CK PF', 'CC CX NF TK WF PN']],
  [0, 18, ['AQ BV HM TF UM IO PM AX FO GG JE IM GI SJ']],
];

const stateNames: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(
  ('AK Alaska|AL Alabama|AR Arkansas|AZ Arizona|CA California|CO Colorado|CT Connecticut|DC District of Columbia|DE Delaware|FL Florida|GA Georgia|HI Hawaii|IA Iowa|ID Idaho|IL Illinois|IN Indiana|KS Kansas|KY Kentucky|LA Louisiana|MA Massachusetts|MD Maryland|ME Maine|MI Michigan|MN Minnesota|MO Missouri|MS Mississippi|MT Montana|NC North Carolina|ND North Dakota|NE Nebraska|NH New Hampshire|NJ New Jersey|NM New Mexico|NV Nevada|NY New York|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VA Virginia|VT Vermont|WA Washington|WI Wisconsin|WV West Virginia|WY Wyoming').split('|').map(entry => [entry.slice(0, 2), entry.slice(3)]),
));

export function tileMapStateName(code: string): string {
  return stateNames[code] ?? code;
}

function positions(blocks: readonly Block[]): ReadonlyMap<string, TileMapPosition> {
  const result = new Map<string, TileMapPosition>();
  for (const [left, top, rows] of blocks) {
    rows.forEach((row, y) => row.split(' ').forEach((code, x) => {
      if (code !== '.') result.set(code, [left + x, top + y]);
    }));
  }
  return result;
}

export const TILE_MAP_LAYOUTS = {
  europe: positions([europe]),
  world: positions(world),
  'us-states': positions([states]),
} as const;

export function customPosition(tiles: object, code: string): TileMapPosition | undefined {
  const pair = readOwnDataValue(tiles, code);
  if (!isRuntimeArray(pair)) return undefined;
  const col = readOwnDataValue(pair, '0');
  const row = readOwnDataValue(pair, '1');
  if (typeof col !== 'number' || typeof row !== 'number' || !Number.isInteger(col) || !Number.isInteger(row) ||
      col < 0 || col > 63 || row < 0 || row > 63) return undefined;
  return [col, row];
}

/** The plotted interval has finite ordered bounds. Halving first avoids overflow across opposite extremes. */
export function tileMapFraction(value: number, min: number, max: number): number {
  if (min === max) return 0.5;
  const span = max - min;
  if (Number.isFinite(span)) return (value - min) / span;
  return (value / 2 - min / 2) / (max / 2 - min / 2);
}
