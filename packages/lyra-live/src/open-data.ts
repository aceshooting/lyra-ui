/**
 * Keyless open-data example tools: weather (Open-Meteo), World Bank indicators, FAO agriculture
 * (via Our World in Data), cryptocurrency prices (CoinGecko) and German football (OpenLigaDB).
 * Results are trimmed and rounded, and prices and agriculture downsampled to at most 70 points per
 * series, so only the numbers a dashboard needs reach the model. Responses are untrusted data; text from them is length-capped.
 * Each string input declares its bounded `pattern` in the tool schema, so the tool runner refuses a
 * bad value before `run`; `run` checks the same patterns again for callers that invoke it directly.
 */
import { defineTool, type JsonSchema, type LiveTool } from './tools.js';
import { OpenDataError, safeJsonFetch, safeTextFetch, type SafeFetchOptions } from './open-data-fetch.js';
import type { JsonValue } from './types.js';
import { cutText } from './utf8.js';

export { OpenDataError, safeJsonFetch } from './open-data-fetch.js';
export type { SafeFetchOptions } from './open-data-fetch.js';

/** Options for {@link openDataTools}. */
export interface OpenDataToolsOptions {
  /** Fetch implementation; defaults to the global one. */
  fetch?: typeof fetch;
  /** Per-attempt timeout in milliseconds; default 10000. */
  timeoutMs?: number;
  /** Clock used for default date ranges; default `() => new Date()`. */
  now?: () => Date;
}

/** Hosts the open-data tools may contact. */
export const OPEN_DATA_HOSTS: readonly string[] = [
  'geocoding-api.open-meteo.com',
  'api.open-meteo.com',
  'archive-api.open-meteo.com',
  'api.coingecko.com',
  'api.openligadb.de',
  'api.worldbank.org',
  'ourworldindata.org',
];

/** World Bank indicator names the tool accepts, mapped to indicator codes. */
export const WORLD_BANK_INDICATORS = {
  gdp_per_capita_usd: 'NY.GDP.PCAP.CD',
  gdp_usd: 'NY.GDP.MKTP.CD',
  population: 'SP.POP.TOTL',
  inflation_percent: 'FP.CPI.TOTL.ZG',
  life_expectancy_years: 'SP.DYN.LE00.IN',
  unemployment_percent: 'SL.UEM.TOTL.ZS',
} as const;

/** FAO series names the tool accepts, mapped to Our World in Data chart slugs. */
export const FAO_SERIES = {
  cattle_head: 'cattle-livestock-count-heads',
  pigs_head: 'pig-livestock-count-heads',
  poultry_head: 'poultry-livestock-count',
  milk_tonnes: 'milk-production-tonnes',
  meat_tonnes: 'meat-production-tonnes',
  eggs_thousand_tonnes: 'egg-production-thousand-tonnes',
  wheat_tonnes: 'wheat-production',
  rice_tonnes: 'rice-production',
  maize_tonnes: 'maize-production',
  soybean_tonnes: 'soybean-production',
  potato_tonnes: 'potato-production',
  sugar_cane_tonnes: 'sugar-cane-production',
  banana_tonnes: 'banana-production',
  cocoa_bean_tonnes: 'cocoa-bean-production',
} as const;

type Obj = Record<string, unknown>;
interface Net { readonly opts: SafeFetchOptions; readonly now: () => Date }

const MAX_POINTS = 70;
const DAY_MS = 86_400_000;

// ---- helpers --------------------------------------------------------------------------------

const round = (value: unknown, digits = 1): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Round a price to a readable precision for its magnitude. */
const price = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const magnitude = Math.abs(value);
  return round(value, magnitude >= 1000 ? 0 : magnitude >= 1 ? 2 : 6);
};

/** Large figures as whole numbers, the rest to two decimals. */
const figure = (value: number): number => (Math.abs(value) >= 1000 ? Math.round(value) : (round(value, 2) ?? 0));

/** Untrusted text from a response: a string capped at 80 characters, else null. */
const label = (value: unknown): string | null => (typeof value === 'string' ? cutText(value, 80) : null);

/** Keep at most `max` evenly spaced indices, always including the first and last. */
function sampleIndices(length: number, max: number): number[] {
  if (length <= max) return Array.from({ length }, (_, index) => index);
  const step = (length - 1) / (max - 1);
  return Array.from({ length: max }, (_, index) => Math.round(index * step));
}

const pick = <T>(values: readonly T[], indices: readonly number[]): T[] => indices.map(index => values[index]!);

const changePercent = (first: number | null | undefined, last: number | null | undefined): number | null =>
  typeof first === 'number' && typeof last === 'number' && first !== 0 ? round(((last - first) / Math.abs(first)) * 100, 2) : null;

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

function record(input: unknown): Obj {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new OpenDataError('Input must be an object.');
  return input as Obj;
}

function child(value: unknown): Obj {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Obj) : {};
}

function stringList(value: unknown, name: string, max: number, pattern: RegExp): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) throw new OpenDataError(`${name} must list 1 to ${max} values.`);
  return value.map(item => {
    if (typeof item !== 'string' || !pattern.test(item.trim())) throw new OpenDataError(`${name} contains an invalid value.`);
    return item.trim();
  });
}

function int(value: unknown, name: string, min: number, max: number, fallback?: number): number {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new OpenDataError(`${name} must be an integer from ${min} to ${max}.`);
  }
  return value;
}

function oneOf<T extends string>(value: unknown, name: string, allowed: readonly T[], fallback?: T): T {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) throw new OpenDataError(`${name} must be one of ${allowed.join(', ')}.`);
  return value as T;
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && isoDate(parsed) === value;
}

function dateArg(value: unknown, name: string): string {
  if (typeof value !== 'string' || !isValidCalendarDate(value)) {
    throw new OpenDataError(`${name} must be a YYYY-MM-DD date.`);
  }
  return value;
}

const getJson = (net: Net, url: string, extra: Partial<SafeFetchOptions> = {}): Promise<unknown> => safeJsonFetch(url, { ...net.opts, ...extra });

// ---- weather (Open-Meteo) -------------------------------------------------------------------

const PLACE = /^[\p{L}\p{M}0-9 .,'()-]{2,60}$/u;
const DAILY = 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max';
const WMO: Readonly<Record<number, string>> = {
  0: 'clear', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'fog', 51: 'drizzle', 53: 'drizzle', 55: 'drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow',
  77: 'snow grains', 80: 'showers', 81: 'showers', 82: 'heavy showers', 85: 'snow showers', 86: 'snow showers', 95: 'thunderstorm', 96: 'thunderstorm', 99: 'thunderstorm',
};

/**
 * Common, former and easily confused country names, with the country code in upper case, which matches
 * nothing but a country: "SD" is Sudan here, and "sd" from a question also South Dakota. The Rust server has the same two tables.
 */
const COUNTRY_NAMES: ReadonlyMap<string, string> = new Map([
  ['uk', 'GB'], ['great britain', 'GB'], ['usa', 'US'], ['united states of america', 'US'], ['uae', 'AE'], ['holland', 'NL'], ['turkey', 'TR'],
  ['czech republic', 'CZ'], ['burma', 'MM'], ['swaziland', 'SZ'], ['cape verde', 'CV'], ["cote d'ivoire", 'CI'], ["côte d'ivoire", 'CI'],
  ['republic of the congo', 'CG'], ['republic of congo', 'CG'], ['democratic republic of the congo', 'CD'], ['republic of korea', 'KR'],
  ['republic of ireland', 'IE'], ['republic of the sudan', 'SD'], ['republic of sudan', 'SD'], ['republic of georgia', 'GE'],
]);
const US_STATES: ReadonlyMap<string, string> = new Map((
  'al alabama,ak alaska,az arizona,ar arkansas,ca california,co colorado,ct connecticut,de delaware,dc district of columbia,fl florida,ga georgia,'
  + 'hi hawaii,id idaho,il illinois,in indiana,ia iowa,ks kansas,ky kentucky,la louisiana,me maine,md maryland,ma massachusetts,mi michigan,'
  + 'mn minnesota,ms mississippi,mo missouri,mt montana,ne nebraska,nv nevada,nh new hampshire,nj new jersey,nm new mexico,ny new york,'
  + 'nc north carolina,nd north dakota,oh ohio,ok oklahoma,or oregon,pa pennsylvania,ri rhode island,sc south carolina,sd south dakota,'
  + 'tn tennessee,tx texas,ut utah,vt vermont,va virginia,wa washington,wv west virginia,wi wisconsin,wy wyoming'
).split(',').map(state => [state.slice(0, 2), state.slice(3)]));

/** A region name in lower case, without dots and a leading "the". */
const regionName = (value: unknown): string => (typeof value === 'string' ? value.toLowerCase().replaceAll('.', '').replace(/^the /u, '') : '');
/** The same without a leading "republic of" too. */
const plainRegion = (value: unknown): string => regionName(value).replace(/^republic of (?:the )?/u, '');
/** The country code of a listed name, or the plain name. The full name goes first: the Republic of the Congo is not the other Congo. */
const qualifierOf = (part: string): string => COUNTRY_NAMES.get(regionName(part)) ?? COUNTRY_NAMES.get(plainRegion(part)) ?? plainRegion(part);

/** Whether `field` has `words` as whole words. "New Mexico" is not in Mexico, nor "West Virginia" in Virginia. */
function hasWords(field: string, words: string): boolean {
  const [before, after] = ` ${field} `.split(` ${words} `);
  return after !== undefined && ![' new', ' west', ' equatorial'].some(other => before!.endsWith(other));
}

/** Whether `place` lies in the region `qualifier`: by its full name or country code, then also by a US state code, then also by whole words. */
function liesIn(place: Obj, qualifier: string, step: number): boolean {
  const country = plainRegion(place['country']);
  const code = plainRegion(place['country_code']);
  const region = plainRegion(place['admin1']);
  if ([country, code, region, code.toUpperCase()].includes(qualifier)) return true;
  if (step > 0 && code === 'us' && region !== '' && US_STATES.get(qualifier) === region) return true;
  // Two letters are a code, never a word such as the "de" of a region name.
  return step > 1 && qualifier.length > 2 && [country, region].some(field => hasWords(field, qualifier));
}

const placeName = (place: Obj, keys: readonly string[]): string => keys.map(key => label(place[key])).filter(Boolean).join(', ');

async function geocode(query: string, net: Net): Promise<{ name: string; latitude: number; longitude: number }> {
  const [name, ...rest] = query.split(',').map(part => part.trim()).filter(Boolean);
  const qualifiers = rest.map(qualifierOf);
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=${encodeURIComponent(name ?? query)}`;
  const body = child(await getJson(net, url));
  const results = Array.isArray(body['results']) ? (body['results'] as unknown[]).map(child) : [];
  // Every qualifier has to fit; without one the first place counts.
  const fitting = (step: number): Obj | undefined => results.find(result => qualifiers.every(qualifier => liesIn(result, qualifier, step)));
  const match = fitting(0) ?? fitting(1) ?? fitting(2);
  const latitude = match?.['latitude'];
  const longitude = match?.['longitude'];
  if (!match || typeof latitude !== 'number' || typeof longitude !== 'number') {
    const found = match ? [] : [...new Set(results.map(result => placeName(result, ['name', 'admin1', 'country'])))].filter(Boolean).slice(0, 5);
    throw new OpenDataError(`No place found for "${query}".${found.length ? ` Found: ${found.join('; ')}.` : ''}`);
  }
  return { name: placeName(match, ['name', 'country']) || query, latitude, longitude };
}

function dailySeries(daily: Obj, maxPoints: number): Obj {
  const time = Array.isArray(daily['time']) ? (daily['time'] as unknown[]).map(label) : [];
  const indices = sampleIndices(time.length, maxPoints);
  const series = (key: string) => (Array.isArray(daily[key]) ? pick(daily[key] as unknown[], indices).map(value => round(value)) : []);
  return {
    date: pick(time, indices),
    tmax: series('temperature_2m_max'),
    tmin: series('temperature_2m_min'),
    precip: series('precipitation_sum'),
    windMax: series('wind_speed_10m_max'),
  };
}

/** Aggregate daily rows into Monday-start weeks or calendar months. */
function aggregateDaily(daily: Obj, by: 'week' | 'month'): Obj {
  const rawTime = Array.isArray(daily['time']) ? (daily['time'] as unknown[]) : [];
  const column = (key: string): unknown[] => (Array.isArray(daily[key]) ? (daily[key] as unknown[]) : []);
  const tmax = column('temperature_2m_max');
  const tmin = column('temperature_2m_min');
  const precip = column('precipitation_sum');
  const wind = column('wind_speed_10m_max');
  const groups = new Map<string, number[]>();
  for (let index = 0; index < rawTime.length; index++) {
    const day = rawTime[index];
    if (typeof day !== 'string' || !isValidCalendarDate(day)) continue;
    let key = day.slice(0, 7);
    if (by === 'week') {
      const start = new Date(`${day}T00:00:00Z`);
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
      key = isoDate(start);
    }
    groups.set(key, [...(groups.get(key) ?? []), index]);
  }
  const values = (source: unknown[], indices: number[]) => indices.map(index => source[index]).filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const mean = (list: number[]) => (list.length ? round(list.reduce((a, b) => a + b, 0) / list.length) : null);
  const total = (list: number[]) => (list.length ? round(list.reduce((a, b) => a + b, 0)) : null);
  const keys = [...groups.keys()];
  return {
    [by]: keys,
    tmaxMean: keys.map(key => mean(values(tmax, groups.get(key)!))),
    tminMean: keys.map(key => mean(values(tmin, groups.get(key)!))),
    precipTotal: keys.map(key => total(values(precip, groups.get(key)!))),
    windMax: keys.map(key => { const list = values(wind, groups.get(key)!); return list.length ? round(Math.max(...list)) : null; }),
    days: keys.map(key => groups.get(key)!.length),
  };
}

const UNITS = { temperature: '°C', precipitation: 'mm', wind: 'km/h' };

async function weatherForecast(input: unknown, net: Net): Promise<unknown> {
  const args = record(input);
  const places = stringList(args['places'], 'places', 4, PLACE);
  const days = int(args['days'], 'days', 1, 16, 7);
  const pastDays = int(args['past_days'], 'past_days', 0, 31, 0);
  return {
    units: UNITS,
    places: await Promise.all(places.map(async query => {
      const place = await geocode(query, net);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}`
        + `&daily=${DAILY}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto&forecast_days=${days}&past_days=${pastDays}`;
      const body = child(await getJson(net, url));
      const current = child(body['current']);
      return {
        place: place.name,
        current: { temperature: round(current['temperature_2m']), wind: round(current['wind_speed_10m']), condition: (typeof current['weather_code'] === 'number' ? WMO[current['weather_code']] : undefined) ?? null },
        daily: dailySeries(child(body['daily']), 47),
      };
    })),
  };
}

async function weatherHistory(input: unknown, net: Net): Promise<unknown> {
  const args = record(input);
  const places = stringList(args['places'], 'places', 4, PLACE);
  const start = dateArg(args['start_date'], 'start_date');
  const end = dateArg(args['end_date'], 'end_date');
  const span = (Date.parse(end) - Date.parse(start)) / DAY_MS;
  if (span < 0 || span > 3660) throw new OpenDataError('The date range must be ascending and at most ten years.');
  if (end >= isoDate(net.now())) throw new OpenDataError('end_date must be before today; use get_weather_forecast for recent and future days.');
  const resolution = oneOf(args['resolution'], 'resolution', ['day', 'week', 'month'] as const, span > 92 ? 'month' : 'day');
  if (resolution === 'day' && span > 92) throw new OpenDataError('Daily resolution requires dates at most 92 days apart (up to 93 daily rows). Use week or month.');
  if (resolution === 'week' && span > 731) throw new OpenDataError('Weekly resolution covers at most two years; use month.');
  const keyName = resolution === 'day' ? 'daily' : resolution === 'week' ? 'weekly' : 'monthly';
  return {
    units: UNITS,
    resolution,
    places: await Promise.all(places.map(async query => {
      const place = await geocode(query, net);
      const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${place.latitude}&longitude=${place.longitude}`
        + `&start_date=${start}&end_date=${end}&daily=${DAILY}&timezone=auto`;
      const daily = child(child(await getJson(net, url, { maxBytes: 4_000_000, timeoutMs: Math.max(net.opts.timeoutMs, 15_000) }))['daily']);
      return { place: place.name, [keyName]: resolution === 'day' ? dailySeries(daily, 93) : aggregateDaily(daily, resolution) };
    })),
  };
}

// ---- crypto (CoinGecko) ---------------------------------------------------------------------

async function cryptoPrices(input: unknown, net: Net): Promise<unknown> {
  const args = record(input);
  const coins = stringList(args['coins'], 'coins', 4, /^[a-z0-9-]{2,40}$/u);
  const days = int(args['days'], 'days', 1, 365, 30);
  const currency = oneOf(args['currency'], 'currency', ['usd', 'eur'] as const, 'usd');
  const series = await Promise.all(coins.map(async coin => {
    const url = `https://api.coingecko.com/api/v3/coins/${coin}/market_chart?vs_currency=${currency}&days=${days}&interval=daily`;
    const body = child(await getJson(net, url));
    const prices = Array.isArray(body['prices']) ? (body['prices'] as unknown[]) : [];
    // The last point is the live price and can share a date with the day before; keep one per date.
    const byDate = new Map<string, [number, number]>();
    for (const point of prices) {
      if (Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[0] as number) < 8.64e15) {
        byDate.set(isoDate(new Date(point[0] as number)), [point[0] as number, point[1] as number]);
      }
    }
    const points = [...byDate.values()];
    if (!points.length) throw new OpenDataError(`No prices for ${coin}.`);
    const indices = sampleIndices(points.length, MAX_POINTS);
    const values = points.map(point => point[1]);
    return {
      coin, currency: currency.toUpperCase(),
      last: price(values.at(-1)), changePercent: changePercent(values[0], values.at(-1)),
      high: price(Math.max(...values)), low: price(Math.min(...values)),
      dates: pick(points, indices).map(point => isoDate(new Date(point[0]))),
      price: pick(values, indices).map(price),
    };
  }));
  return { days, series };
}

// ---- football (OpenLigaDB) ------------------------------------------------------------------

const LEAGUES = ['bl1', 'bl2', 'bl3'] as const;
const LEAGUE_NAMES: Readonly<Record<(typeof LEAGUES)[number], string>> = { bl1: 'Bundesliga', bl2: '2. Bundesliga', bl3: '3. Liga' };
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

async function football(input: unknown, net: Net): Promise<unknown> {
  const args = record(input);
  const league = oneOf(args['league'], 'league', LEAGUES, 'bl1');
  const include = oneOf(args['include'], 'include', ['table', 'matches', 'both'] as const, 'both');
  const today = net.now();
  const defaultSeason = today.getUTCMonth() >= 6 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
  const season = int(args['season'], 'season', 2005, defaultSeason, defaultSeason);
  const result: Obj = { league: LEAGUE_NAMES[league], season: `${season}/${String(season + 1).slice(2)}` };
  if (include !== 'matches') {
    const table = await getJson(net, `https://api.openligadb.de/getbltable/${league}/${season}`);
    if (!Array.isArray(table)) throw new OpenDataError('OpenLigaDB sent no table.');
    result['table'] = (table as Obj[]).slice(0, 20).map((row, index) => ({
      rank: index + 1, team: label(row['teamName']), played: num(row['matches']), won: num(row['won']), draw: num(row['draw']), lost: num(row['lost']),
      goals: `${num(row['goals'])}:${num(row['opponentGoals'])}`, goalDiff: num(row['goalDiff']), points: num(row['points']),
    }));
  }
  if (include !== 'table') {
    let matchday = args['matchday'] === undefined ? undefined : int(args['matchday'], 'matchday', 1, 38);
    if (matchday === undefined) {
      const current = child(await getJson(net, `https://api.openligadb.de/getcurrentgroup/${league}`));
      matchday = int(current['groupOrderID'], 'current matchday', 1, 38);
    }
    const matches = await getJson(net, `https://api.openligadb.de/getmatchdata/${league}/${season}/${matchday}`);
    if (!Array.isArray(matches)) throw new OpenDataError('OpenLigaDB sent no matches.');
    result['matchday'] = matchday;
    result['matches'] = (matches as Obj[]).slice(0, 20).map(match => {
      const results = Array.isArray(match['matchResults']) ? (match['matchResults'] as Obj[]) : [];
      const final = results.find(entry => entry['resultTypeID'] === 2) ?? results.at(-1);
      return {
        kickoffUtc: label(match['matchDateTimeUTC']),
        home: label(child(match['team1'])['teamName']),
        away: label(child(match['team2'])['teamName']),
        finished: match['matchIsFinished'] === true,
        score: final ? `${num(final['pointsTeam1'])}:${num(final['pointsTeam2'])}` : null,
      };
    });
  }
  return result;
}

// ---- World Bank -----------------------------------------------------------------------------

async function worldBank(input: unknown, net: Net): Promise<unknown> {
  const args = record(input);
  const countries = stringList(args['countries'], 'countries', 6, /^[A-Za-z]{3}$/u).map(code => code.toUpperCase());
  const indicator = oneOf(args['indicator'], 'indicator', Object.keys(WORLD_BANK_INDICATORS) as (keyof typeof WORLD_BANK_INDICATORS)[]);
  const thisYear = net.now().getUTCFullYear();
  const end = int(args['end_year'], 'end_year', 1960, thisYear, thisYear);
  const start = int(args['start_year'], 'start_year', 1960, end, Math.max(1960, end - 10));
  const url = `https://api.worldbank.org/v2/country/${countries.join(';')}/indicator/${WORLD_BANK_INDICATORS[indicator]}?format=json&per_page=1000&date=${start}:${end}`;
  const body = await getJson(net, url);
  const rows = Array.isArray(body) && Array.isArray(body[1]) ? (body[1] as Obj[]) : [];
  const byCountry = new Map<string, { country: string | null; years: number[]; values: (number | null)[] }>();
  for (const row of rows.slice().reverse()) {
    const code = label(row['countryiso3code']) ?? '';
    const entry = byCountry.get(code) ?? { country: label(child(row['country'])['value']) ?? code, years: [], values: [] };
    entry.years.push(Number(row['date']));
    entry.values.push(typeof row['value'] === 'number' && Number.isFinite(row['value']) ? figure(row['value']) : null);
    byCountry.set(code, entry);
  }
  return { indicator, source: 'World Bank', series: [...byCountry.values()].map(entry => ({ ...entry, years: entry.years.map(year => (Number.isFinite(year) ? year : null)) })) };
}

// ---- FAO agriculture (via Our World in Data) ------------------------------------------------

/** Split one CSV line, honouring double-quoted fields. */
function csvFields(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index]!;
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') { current += '"'; index++; }
      else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { fields.push(current); current = ''; }
    else current += char;
  }
  fields.push(current);
  return fields;
}

async function faoAgriculture(input: unknown, net: Net): Promise<unknown> {
  const args = record(input);
  const series = oneOf(args['series'], 'series', Object.keys(FAO_SERIES) as (keyof typeof FAO_SERIES)[]);
  const countries = stringList(args['countries'], 'countries', 6, /^[A-Za-z]{3}$/u).map(code => code.toUpperCase());
  const thisYear = net.now().getUTCFullYear();
  const end = int(args['end_year'], 'end_year', 1961, thisYear, thisYear);
  const start = int(args['start_year'], 'start_year', 1961, end, Math.max(1961, end - 15));
  const url = `https://ourworldindata.org/grapher/${FAO_SERIES[series]}.csv?csvType=filtered&useColumnShortNames=true&tab=chart&country=~${countries.join('~')}&time=${start}..${end}`;
  const csv = await safeTextFetch(url, 'text/csv, text/plain', { ...net.opts, maxBytes: 500_000 });
  const byCountry = new Map<string, { country: string; years: number[]; values: number[] }>();
  for (const line of csv.split(/\r?\n/u).filter(Boolean).slice(1)) {
    const [entity, code, year, value] = csvFields(line);
    const trimmed = value?.trim() ?? '';
    const numeric = Number(trimmed);
    if (!code || !countries.includes(code) || !trimmed || !Number.isFinite(numeric) || !Number.isFinite(Number(year))) continue;
    const entry = byCountry.get(code) ?? { country: cutText(entity || code, 80), years: [], values: [] };
    entry.years.push(Number(year));
    entry.values.push(figure(numeric));
    byCountry.set(code, entry);
  }
  if (!byCountry.size) throw new OpenDataError(`No FAO ${series} data for ${countries.join(', ')}.`);
  return {
    series,
    unit: series.endsWith('_head') ? 'animals (head)' : series.endsWith('thousand_tonnes') ? 'thousand tonnes' : 'tonnes',
    source: 'UN FAO (FAOSTAT), via Our World in Data',
    data: [...byCountry.values()].map(entry => {
      const indices = sampleIndices(entry.years.length, MAX_POINTS);
      return { country: entry.country, years: pick(entry.years, indices), values: pick(entry.values, indices) };
    }),
  };
}

// ---- tool definitions -----------------------------------------------------------------------

// Schema copies of the in-run checks (lyra-gen bounded patterns: anchored, `u` flag, at most 256 characters).
const PLACE_PATTERN = PLACE.source;
const DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';
const places: JsonSchema = { type: 'array', items: { type: 'string', maxLength: 60, pattern: PLACE_PATTERN }, minItems: 1, maxItems: 4, description: 'Place names, optionally qualified by country, e.g. "Paris, France".' };
const isoCountries = (example: string): JsonSchema => ({ type: 'array', items: { type: 'string', minLength: 3, maxLength: 3, pattern: '^[A-Za-z]{3}$' }, minItems: 1, maxItems: 6, description: `ISO 3166 alpha-3 codes, e.g. ${example}.` });
const schema = (properties: Record<string, JsonSchema>, required: string[]): JsonSchema => ({ type: 'object', properties, required, additionalProperties: false });

/**
 * The keyless open-data example tools, sorted by name: `get_crypto_prices`, `get_fao_agriculture`,
 * `get_football`, `get_weather_forecast`, `get_weather_history` and `get_world_bank_indicator`.
 * Each request is https-only, host-allowlisted, redirect-free, byte-capped and retried once;
 * outputs carry numbers and short labels (at most 70 points per series of prices and
 * agriculture, 47 days of a forecast, 93 days of daily weather history) and failures never expose
 * response bodies. Inputs are checked against the schema patterns before `run` and again inside it.
 */
export function openDataTools(o: OpenDataToolsOptions = {}): LiveTool[] {
  const timeoutMs = typeof o.timeoutMs === 'number' && Number.isFinite(o.timeoutMs) && o.timeoutMs > 0 ? o.timeoutMs : 10_000;
  const now = o.now ?? (() => new Date());
  const make = (name: string, description: string, inputSchema: JsonSchema, run: (input: unknown, net: Net) => Promise<unknown>): LiveTool => defineTool({
    name,
    description,
    inputSchema,
    async run(input, ctx) {
      const net: Net = { now, opts: { allowedHosts: OPEN_DATA_HOSTS, maxBytes: 1_000_000, timeoutMs, signal: ctx.signal, ...(o.fetch ? { fetch: o.fetch } : {}) } };
      try {
        return (await run(input, net)) as JsonValue;
      } catch (error) {
        throw error instanceof OpenDataError ? error : new OpenDataError('The data source failed.');
      }
    },
  });
  return [
    make('get_crypto_prices', 'Daily cryptocurrency prices from CoinGecko (keyless). Returns per coin: last, changePercent, high, low and up to 70 dated points.', schema({
      coins: { type: 'array', items: { type: 'string', minLength: 2, maxLength: 40, pattern: '^[a-z0-9-]{2,40}$' }, minItems: 1, maxItems: 4, description: 'CoinGecko ids (lowercase letters, digits, hyphens), e.g. "bitcoin", "ethereum", "solana".' },
      days: { type: 'integer', minimum: 1, maximum: 365, description: 'History length in days; default 30.' },
      currency: { type: 'string', enum: ['usd', 'eur'] },
    }, ['coins']), cryptoPrices),
    make('get_fao_agriculture', 'Yearly UN FAO (FAOSTAT) agriculture statistics for up to six countries: livestock head counts and crop or food production. Served keylessly by Our World in Data.', schema({
      series: { type: 'string', enum: Object.keys(FAO_SERIES) },
      countries: isoCountries('"CHN", "NLD"'),
      start_year: { type: 'integer' },
      end_year: { type: 'integer' },
    }, ['series', 'countries']), faoAgriculture),
    make('get_football', 'German football from OpenLigaDB (keyless): league table and/or one matchday\'s fixtures and results. The default matchday is the current one.', schema({
      league: { type: 'string', enum: [...LEAGUES], description: 'bl1 Bundesliga, bl2 2. Bundesliga, bl3 3. Liga.' },
      include: { type: 'string', enum: ['table', 'matches', 'both'] },
      season: { type: 'integer', description: 'Season start year, e.g. 2026 for 2026/27; default current.' },
      matchday: { type: 'integer', minimum: 1, maximum: 38 },
    }, []), football),
    make('get_weather_forecast', 'Current conditions and a daily forecast from Open-Meteo (keyless): max/min temperature (°C), precipitation (mm) and max wind (km/h), optionally with recent past days.', schema({
      places,
      days: { type: 'integer', minimum: 1, maximum: 16, description: 'Forecast days including today; default 7.' },
      past_days: { type: 'integer', minimum: 0, maximum: 31, description: 'Recent past days to include; default 0.' },
    }, ['places']), weatherForecast),
    make('get_weather_history', 'Historical weather from the Open-Meteo archive (keyless) for one date range in a single call. For dates at most 92 days apart, day is the default and returns up to 93 daily rows including both dates (max/min temperature, precipitation and max wind). Longer ranges default to month. The week and month resolutions return mean max/min temperature, total precipitation and highest wind per period.', schema({
      places,
      start_date: { type: 'string', maxLength: 10, pattern: DATE_PATTERN, description: 'YYYY-MM-DD' },
      end_date: { type: 'string', maxLength: 10, pattern: DATE_PATTERN, description: 'YYYY-MM-DD, before today.' },
      resolution: { type: 'string', enum: ['day', 'week', 'month'] },
    }, ['places', 'start_date', 'end_date']), weatherHistory),
    make('get_world_bank_indicator', 'Yearly World Bank development indicators (keyless) for up to six countries.', schema({
      countries: isoCountries('"LUX", "FRA"'),
      indicator: { type: 'string', enum: Object.keys(WORLD_BANK_INDICATORS) },
      start_year: { type: 'integer' },
      end_year: { type: 'integer' },
    }, ['countries', 'indicator']), worldBank),
  ];
}
