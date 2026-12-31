import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openDataTools, safeJsonFetch, OpenDataError } from './open-data.js';
import { runTool, type LiveTool } from './tools.js';
import type { JsonValue } from './types.js';

const fixture = (name: string): string => readFileSync(new URL(`../../test/fixtures/open-data/${name}`, import.meta.url), 'utf8');
const NOW = (): Date => new Date('2026-12-18T12:00:00Z');
const SECRET = 'SECRET-BODY-MARKER';

interface Call { url: string; init: RequestInit }

function json(body: string, init: ResponseInit = {}): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json' }, ...init });
}

/** A fake fetch that serves fixtures by URL and records every call. */
function router(calls: Call[] = []): typeof fetch {
  const routes: [RegExp, () => Response][] = [
    [/geocoding-api\.open-meteo\.com/, () => json(fixture('geocode.json'))],
    [/api\.open-meteo\.com\/v1\/forecast/, () => json(fixture('forecast.json'))],
    [/archive-api\.open-meteo\.com/, () => json(fixture('archive.json'))],
    [/api\.coingecko\.com/, () => json(fixture('coingecko.json'))],
    [/getbltable/, () => json(fixture('openliga-table.json'))],
    [/getcurrentgroup/, () => json(fixture('openliga-group.json'))],
    [/getmatchdata/, () => json(fixture('openliga-matches.json'))],
    [/api\.worldbank\.org/, () => json(fixture('worldbank.json'))],
    [/ourworldindata\.org/, () => new Response(fixture('owid.csv'), { status: 200 })],
  ];
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const hit = routes.find(([pattern]) => pattern.test(String(url)));
    return hit ? hit[1]() : new Response('missing', { status: 404 });
  }) as typeof fetch;
}

function tools(fetchImpl: typeof fetch): Record<string, LiveTool> {
  return Object.fromEntries(openDataTools({ fetch: fetchImpl, now: NOW }).map(tool => [tool.name, tool]));
}

function run(tool: LiveTool | undefined, input: unknown): Promise<JsonValue | string> {
  assert.ok(tool);
  return tool.run(input as JsonValue, { signal: new AbortController().signal, conversation: [] }) as Promise<JsonValue | string>;
}

const fetchOptions = (fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) => ({
  allowedHosts: ['api.worldbank.org'], maxBytes: 1000, timeoutMs: 1000, signal: new AbortController().signal, fetch: fetchImpl, ...extra,
});

test('exposes six tools sorted by name with schemas lyra-gen accepts', () => {
  const list = openDataTools();
  assert.deepEqual(list.map(tool => tool.name), [
    'get_crypto_prices', 'get_fao_agriculture', 'get_football', 'get_weather_forecast', 'get_weather_history', 'get_world_bank_indicator',
  ]);
  assert.ok(!list.some(tool => tool.name.includes('stock')));
});

test('weather forecast returns rounded daily numbers per place', async () => {
  const out = await run(tools(router())['get_weather_forecast'], { places: ['Paris, France'], days: 3 }) as any;
  assert.equal(out.places[0].place, 'Paris, France');
  assert.deepEqual(out.places[0].current, { temperature: 12.3, wind: 9.9, condition: 'overcast' });
  assert.deepEqual(out.places[0].daily.tmax, [10, 11.5, 9]);
  assert.deepEqual(out.places[0].daily.date, ['2026-12-18', '2026-12-19', '2026-12-20']);
});

test('weather history aggregates months and weeks and refuses today or later', async () => {
  const t = tools(router())['get_weather_history'];
  const month = await run(t, { places: ['Paris'], start_date: '2026-01-01', end_date: '2026-02-28', resolution: 'month' }) as any;
  assert.deepEqual(month.places[0].monthly.month, ['2026-01', '2026-02']);
  assert.deepEqual(month.places[0].monthly.tmaxMean, [10, 6]);
  assert.deepEqual(month.places[0].monthly.precipTotal, [3, 3]);
  assert.deepEqual(month.places[0].monthly.windMax, [30, 5]);
  const week = await run(t, { places: ['Paris'], start_date: '2026-01-01', end_date: '2026-02-28', resolution: 'week' }) as any;
  assert.deepEqual(week.places[0].weekly.week, ['2025-12-29', '2026-01-05', '2026-01-26']);
  await assert.rejects(run(t, { places: ['Paris'], start_date: '2026-12-01', end_date: '2026-12-18' }), /before today/);
});

test('weather history includes both dates at the daily limit and defaults to month beyond it', async () => {
  const time = Array.from({ length: 93 }, (_, i) => new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10));
  const tool = tools(serve({ '/v1/archive': { daily: { time } } }))['get_weather_history'];
  assert.ok(tool);
  assert.match(tool.description, /at most 92 days apart/u);
  assert.match(tool.description, /up to 93 daily rows/u);
  const input = { places: ['Paris'], start_date: '2025-01-01', end_date: '2025-04-03' };
  const daily = await run(tool, input) as { resolution: string; places: { daily: { date: string[] } }[] };
  assert.equal(daily.resolution, 'day');
  assert.deepEqual(daily.places[0]?.daily.date, time);
  const longer = await run(tool, { ...input, end_date: '2025-04-04' }) as { resolution: string };
  assert.equal(longer.resolution, 'month');
});

test('weather places are checked against the place pattern inside run', async () => {
  await assert.rejects(run(tools(router())['get_weather_forecast'], { places: ['<script>'] }), /invalid value/);
});

test('world bank returns ascending years with rounded values', async () => {
  const out = await run(tools(router())['get_world_bank_indicator'], { countries: ['lux', 'FRA'], indicator: 'gdp_per_capita_usd' }) as any;
  const lux = out.series.find((entry: any) => entry.country === 'Luxembourg');
  assert.deepEqual(lux.years, [2023, 2024]);
  assert.deepEqual(lux.values, [128001, 135000]);
  assert.deepEqual(out.series.find((entry: any) => entry.country === 'France').values, [44.46]);
});

test('fao reads the csv, keeps requested countries and numbers only', async () => {
  const out = await run(tools(router())['get_fao_agriculture'], { series: 'cattle_head', countries: ['CHN', 'NLD'] }) as any;
  assert.equal(out.unit, 'animals (head)');
  assert.deepEqual(out.data.map((entry: any) => entry.country), ['China', 'Netherlands']);
  assert.deepEqual(out.data[0].years, [2022, 2023]);
  assert.deepEqual(out.data[0].values, [60000000, 61000000]);
  await assert.rejects(run(tools(router())['get_fao_agriculture'], { series: 'cattle_head', countries: ['XYZ'] }), /No FAO/);
});

test('crypto keeps one point per date and validates coin ids inside run', async () => {
  const t = tools(router())['get_crypto_prices'];
  const out = await run(t, { coins: ['bitcoin'], days: 3 }) as any;
  assert.equal(out.series[0].currency, 'USD');
  assert.deepEqual(out.series[0].price, [100.12, 120.75]);
  assert.equal(out.series[0].changePercent, 20.6);
  await assert.rejects(run(t, { coins: ['Bit coin/../x'] }), /invalid value/);
});

test('football returns table rows and the current matchday', async () => {
  const out = await run(tools(router())['get_football'], {}) as any;
  assert.equal(out.league, 'Bundesliga');
  assert.equal(out.season, '2026/27');
  assert.equal(out.table[0].team, 'Bayern');
  assert.equal(out.table[0].goals, '45:9');
  assert.equal(out.matchday, 16);
  assert.equal(out.matches[0].score, '3:1');
});

test('series stay at or below 70 points', async () => {
  const prices = Array.from({ length: 200 }, (_, index) => [1_700_000_000_000 + index * 86_400_000, 1 + index]);
  const fetchImpl = (async () => json(JSON.stringify({ prices }))) as typeof fetch;
  const out = await run(tools(fetchImpl)['get_crypto_prices'], { coins: ['bitcoin'], days: 200 }) as any;
  assert.equal(out.series[0].price.length, 70);
  assert.equal(out.series[0].price[0], 1);
  assert.equal(out.series[0].price.at(-1), 200);
});

test('requests are https, redirect-free and credential-free', async () => {
  const calls: Call[] = [];
  await run(tools(router(calls))['get_world_bank_indicator'], { countries: ['LUX'], indicator: 'population' });
  assert.ok(calls.length >= 1);
  for (const call of calls) {
    assert.ok(call.url.startsWith('https://'));
    assert.equal(call.init.redirect, 'manual');
    assert.equal(call.init.credentials, 'omit');
  }
});

test('a redirect is refused with its status and never followed', async () => {
  let calls = 0;
  const fetchImpl = (async () => { calls++; return new Response(null, { status: 302, headers: { location: 'https://api.worldbank.org/elsewhere' } }); }) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(fetchImpl)), /answered HTTP 302/u);
  assert.equal(calls, 1);
  // A browser hides the redirect behind an opaque answer with status 0.
  const opaque = (async () => Response.error()) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(opaque)), /answered with a redirect/u);
});

test('http URLs and hosts off the allowlist are rejected before fetch', async () => {
  let called = 0;
  const fetchImpl = (async () => { called++; return json('{}'); }) as typeof fetch;
  for (const url of ['http://api.worldbank.org/x', 'https://evil.example/x', 'https://api.worldbank.org:8443/x', 'https://user@api.worldbank.org/x', 'not a url']) {
    await assert.rejects(safeJsonFetch(url, fetchOptions(fetchImpl)), OpenDataError);
  }
  assert.equal(called, 0);
});

test('a redirect response becomes an error without following it', async () => {
  const fetchImpl = (async () => { throw new TypeError('redirect mode is set to error'); }) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(fetchImpl)), /could not be reached/);
});

test('bodies over the cap fail on content-length and when streamed', async () => {
  const declared = (async () => json('{}', { headers: { 'content-length': '5000' } })) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(declared)), /too large/);
  const streamed = (async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(600)); controller.enqueue(new Uint8Array(600)); controller.close(); },
  }))) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(streamed)), /too large/);
});

test('one retry on 503 then success; a second 503 fails', async () => {
  let attempts = 0;
  const flaky = (async () => (++attempts === 1 ? new Response(SECRET, { status: 503 }) : json('{"ok":1}'))) as typeof fetch;
  assert.deepEqual(await safeJsonFetch('https://api.worldbank.org/x', fetchOptions(flaky)), { ok: 1 });
  assert.equal(attempts, 2);
  attempts = 0;
  const down = (async () => { attempts++; return new Response(SECRET, { status: 503 }); }) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(down)), /HTTP 503/);
  assert.equal(attempts, 2);
});

test('a 404 is not retried and errors never include the response body', async () => {
  let attempts = 0;
  const missing = (async () => { attempts++; return new Response(SECRET, { status: 404 }); }) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(missing)), (error: Error) => !error.message.includes(SECRET) && /HTTP 404/.test(error.message));
  assert.equal(attempts, 1);
  const bad = (async () => json(`not json ${SECRET}`)) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(bad)), (error: Error) => !error.message.includes(SECRET) && /malformed/.test(error.message));
});

test('tools surface only safe messages for unexpected failures', async () => {
  const boom = (async () => { throw new Error(`leak ${SECRET}`); }) as typeof fetch;
  const t = tools(boom)['get_world_bank_indicator'];
  await assert.rejects(run(t, { countries: ['LUX'], indicator: 'population' }), (error: Error) => !error.message.includes(SECRET));
});

test('an aborted signal is not retried', async () => {
  const controller = new AbortController();
  let attempts = 0;
  const fetchImpl = (async () => { attempts++; controller.abort(); throw new DOMException('aborted', 'AbortError'); }) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(fetchImpl, { signal: controller.signal })), OpenDataError);
  assert.equal(attempts, 1);
});

test('schemas declare the input patterns, so a bad value is refused before any request', async () => {
  let calls = 0;
  const all = tools((async () => { calls++; return json('{}'); }) as typeof fetch);
  const ctx = { signal: new AbortController().signal, conversation: [] };
  const refused: [string, Record<string, unknown>][] = [
    ['get_weather_forecast', { places: ['<script>'] }],
    ['get_weather_history', { places: ['Paris'], start_date: '2024/01/01', end_date: '2024-02-01' }],
    ['get_crypto_prices', { coins: ['Bit coin/../x'], currency: 'usd' }],
    ['get_world_bank_indicator', { countries: ['LU1'], indicator: 'population' }],
  ];
  for (const [name, input] of refused) {
    const result = await runTool(all[name]!, input, ctx, 1000);
    assert.equal(result.isError, true, name);
    assert.match(String(result.output), /pattern/u, name);
  }
  assert.equal(calls, 0);
});

test('open-data clamps early worldBank start_year, rejects rolled-over calendar dates, ignores blank CSV cells and bounds chunks without cancel hang', async () => {
  const urls: string[] = [];
  const wbFetch = (async (input: string | URL | Request) => {
    urls.push(String(input));
    return json(JSON.stringify([{ page: 1 }, []]));
  }) as typeof fetch;
  await run(tools(wbFetch)['get_world_bank_indicator'], { countries: ['FRA'], indicator: 'population', end_year: 1965 });
  assert.match(urls[0]!, /date=1960:1965/u);

  const weatherFetch = (async () => json('{}')) as typeof fetch;
  await assert.rejects(
    run(tools(weatherFetch)['get_weather_history'], { places: ['Paris'], start_date: '2026-02-31', end_date: '2026-03-05' }),
    OpenDataError,
  );

  // Whitespace-only CSV value must be skipped, not converted to 0.
  const csvFetch = (async () => new Response('Entity,Code,Year,Value\nFrance,FRA,2022,   \nFrance,FRA,2023,42\n')) as typeof fetch;
  const fao = await run(tools(csvFetch)['get_fao_agriculture'], { series: 'wheat_tonnes', countries: ['FRA'], start_year: 2022, end_year: 2023 }) as { data: { years: number[]; values: number[] }[] };
  assert.deepEqual(fao.data[0]?.years, [2023]);
  assert.deepEqual(fao.data[0]?.values, [42]);

  // A stream whose cancel() never resolves still rejects promptly on byte overflow.
  const stallingCancel = (async () => new Response(new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array(600)); },
    cancel() { return new Promise(() => undefined); },
  }))) as typeof fetch;
  await assert.rejects(safeJsonFetch('https://api.worldbank.org/x', fetchOptions(stallingCancel, { maxBytes: 1000 })), /too large/u);
});

/** Serve one JSON body per URL pattern, and a found place for every geocoding request. */
function serve(routes: Record<string, unknown>): typeof fetch {
  return (async (url: string | URL | Request) => {
    const hit = Object.entries({ ...routes, 'geocoding-api': routes['geocoding-api'] ?? { results: [{ latitude: 1, longitude: 2 }] } }).find(([part]) => String(url).includes(part));
    return typeof hit?.[1] === 'string' ? new Response(hit[1]) : json(JSON.stringify(hit?.[1] ?? null));
  }) as typeof fetch;
}

test('arguments outside a tool\'s bounds are refused before any request', async () => {
  const all = tools((async () => { throw new Error('unexpected request'); }) as typeof fetch);
  const range = (start_date: string, end_date: string, resolution?: string) => ({ places: ['Paris'], start_date, end_date, ...(resolution ? { resolution } : {}) });
  const cases: [string, unknown, RegExp][] = [
    ['get_football', [], /must be an object/u],
    ['get_football', { league: 'bl9' }, /league must be one of/u],
    ['get_weather_forecast', { places: [] }, /must list 1 to 4/u],
    ['get_weather_forecast', { places: ['Paris'], days: 17 }, /integer from 1 to 16/u],
    ['get_weather_history', range('2025-1-1', '2025-02-01'), /YYYY-MM-DD/u],
    ['get_weather_history', range('2025-02-01', '2025-01-01'), /ascending/u],
    ['get_weather_history', range('2025-01-01', '2025-04-04', 'day'), /at most 92 days apart.*93 daily rows/u],
    ['get_weather_history', range('2022-01-01', '2025-12-31', 'week'), /at most two years/u],
  ];
  for (const [name, input, message] of cases) await assert.rejects(run(all[name], input), message);
});

test('answers without the expected fields give nulls, empty series or a plain message', async () => {
  const empty = tools(serve({ '/v1/forecast': { current: { weather_code: 1234 } }, '/v1/archive': {} }));
  const forecast = await run(empty['get_weather_forecast'], { places: ['Nowhere'] }) as any;
  assert.deepEqual(forecast.places[0], { place: 'Nowhere', current: { temperature: null, wind: null, condition: null }, daily: { date: [], tmax: [], tmin: [], precip: [], windMax: [] } });
  const history = { places: [','.repeat(3)], start_date: '2026-01-01', end_date: '2026-06-30' };
  assert.deepEqual((await run(empty['get_weather_history'], history) as any).places[0].monthly, { month: [], tmaxMean: [], tminMean: [], precipTotal: [], windMax: [], days: [] });
  const holes = tools(serve({ '/v1/archive': { daily: { time: ['2026-01-01', 'soon', 7] } } }));
  assert.deepEqual((await run(holes['get_weather_history'], history) as any).places[0].monthly, { month: ['2026-01'], tmaxMean: [null], tminMean: [null], precipTotal: [null], windMax: [null], days: [1] });
  const daily = await run(holes['get_weather_history'], { ...history, end_date: '2026-01-03' }) as any;
  assert.deepEqual(daily.places[0].daily.date, ['2026-01-01', 'soon', null]);

  const refused: [string, unknown, unknown, RegExp][] = [
    ['get_weather_forecast', { 'geocoding-api': {} }, { places: ['Atlantis'] }, /No place found/u],
    ['get_crypto_prices', {}, { coins: ['bitcoin'] }, /No prices/u],
    ['get_football', { getbltable: {} }, { include: 'table' }, /sent no table/u],
    ['get_football', { getmatchdata: {} }, { include: 'matches', matchday: 3 }, /sent no matches/u],
    ['get_world_bank_indicator', { worldbank: [0, [null]] }, { countries: ['LUX'], indicator: 'population' }, /The data source failed/u],
  ];
  for (const [name, routes, input, message] of refused) await assert.rejects(run(tools(serve(routes as Record<string, unknown>))[name], input), message);
});

test('prices, scores and statistics keep a readable precision and mark what is missing', async () => {
  const day = 86_400_000;
  const crypto = await run(tools(serve({ coingecko: { prices: [[0, 0], [day, 1234.56], [2 * day, 0.00012345], ['x', 1]] } }))['get_crypto_prices'], { coins: ['x-coin'] }) as any;
  assert.deepEqual(crypto.series[0].price, [0, 1235, 0.000123]);
  assert.equal(crypto.series[0].changePercent, null, 'no change can be given from zero');

  const spring = openDataTools({ now: () => new Date('2026-03-01T00:00:00Z'), fetch: serve({
    getbltable: [{}],
    getmatchdata: [{ matchResults: [{ resultTypeID: 1, pointsTeam1: 2, pointsTeam2: 'x' }] }, {}],
  }) }).find(tool => tool.name === 'get_football');
  const football = await run(spring, { matchday: 3 }) as any;
  assert.equal(football.season, '2025/26', 'the season starts in July');
  assert.deepEqual([football.table[0].team, football.table[0].goals], [null, 'null:null']);
  assert.deepEqual(football.matches.map((match: any) => match.score), ['2:null', null]);

  const rows = [{ date: 'x', value: null }, { countryiso3code: 'LUX', date: '2024', value: 12.345 }, { countryiso3code: 'LUX', date: '2023', value: Number.NaN }];
  const bank = await run(tools(serve({ worldbank: [0, rows] }))['get_world_bank_indicator'], { countries: ['LUX'], indicator: 'population' }) as any;
  assert.deepEqual(bank.series, [{ country: 'LUX', years: [2023, 2024], values: [null, 12.35] }, { country: '', years: [null], values: [null] }]);

  const csv = 'Entity,Code,Year,Value\n"Korea, ""South""",KOR,2023,1.5\nshort\n';
  const fao = await run(tools(serve({ ourworldindata: csv }))['get_fao_agriculture'], { series: 'eggs_thousand_tonnes', countries: ['KOR'] }) as any;
  assert.equal(fao.unit, 'thousand tonnes');
  assert.deepEqual(fao.data, [{ country: 'Korea, "South"', years: [2023], values: [1.5] }]);
});

test('a slow, silent or cancelled source is named without its answer; the page fetch is the default', async t => {
  const own = globalThis.fetch;
  t.after(() => { globalThis.fetch = own; });
  const url = 'https://api.worldbank.org/x';
  const slow = (async () => { throw new DOMException('slow', 'TimeoutError'); }) as typeof fetch;
  await assert.rejects(safeJsonFetch(url, fetchOptions(slow)), /did not respond in time/u);
  await assert.rejects(safeJsonFetch(url, fetchOptions((async () => new Response(null)) as typeof fetch)), /sent no body/u);
  const cut = (async () => new Response(new ReadableStream({ start(controller) { controller.error(new Error(SECRET)); } }))) as typeof fetch;
  await assert.rejects(safeJsonFetch(url, fetchOptions(cut)), /could not be reached/u);
  const controller = new AbortController();
  const left = (async () => { controller.abort(); return new Response(SECRET, { status: 503 }); }) as typeof fetch;
  await assert.rejects(safeJsonFetch(url, fetchOptions(left, { signal: controller.signal })), /was cancelled/u);

  globalThis.fetch = serve({ worldbank: [] });
  const { fetch: _, ...options } = fetchOptions(slow);
  assert.deepEqual(await safeJsonFetch(url, options), []);
  for (const timeoutMs of [Number.NaN, -1, 500]) {
    const tool = openDataTools({ now: NOW, timeoutMs }).find(candidate => candidate.name === 'get_world_bank_indicator');
    assert.deepEqual((await run(tool, { countries: ['LUX'], indicator: 'population' }) as any).series, []);
  }
});

test('a country the csv leaves unnamed goes by its code', async () => {
  const csvFetch = (async () => new Response('Entity,Code,Year,value\n,FRA,2023,42\n', { headers: { 'content-type': 'text/csv' } })) as typeof fetch;
  const out = await run(tools(csvFetch)['get_fao_agriculture'], { series: 'wheat_tonnes', countries: ['FRA'] }) as { data: unknown[] };
  assert.deepEqual(out.data, [{ country: 'FRA', years: [2023], values: [42] }]);
});

test('openDataTools defaults now to the live clock and ignores non-finite figures', async () => {
  // JSON.parse reads 1e999 as Infinity, the one figure without an end that a service can send.
  const asked: string[] = [];
  const answer = (body: string) => (async (url: string | URL | Request) => { asked.push(String(url)); return json(body); }) as typeof fetch;
  const point = (date: number, value: string) => `{"countryiso3code":"LUX","date":"${date}","value":${value}}`;
  const defaultClockTools = openDataTools({ fetch: answer(`[0,[${point(2024, '1200')},${point(2023, '1e999')},${point(2022, '-1e999')},${point(2021, '"7"')}]]`) });
  const wb = defaultClockTools.find(candidate => candidate.name === 'get_world_bank_indicator');
  const years = [new Date().getUTCFullYear()];
  const wbOut = await run(wb, { countries: ['LUX'], indicator: 'population' }) as { series: { years: number[]; values: (number | null)[] }[] };
  years.push(new Date().getUTCFullYear());
  assert.ok(years.some(year => new URL(asked[0]!).searchParams.get('date') === `${year - 10}:${year}`), asked[0]);
  assert.deepEqual([wbOut.series[0]?.years, wbOut.series[0]?.values], [[2021, 2022, 2023, 2024], [null, null, null, 1200]]);
  const cryptoFetch = answer('{"prices":[[1700000000000,0.0001234],[1700086400000,1e999],[1e999,5],[1700172800000,null]]}');
  const crypto = openDataTools({ fetch: cryptoFetch }).find(candidate => candidate.name === 'get_crypto_prices');
  const cryptoOut = await run(crypto, { coins: ['bitcoin'] }) as { series: { last: number | null; high: number | null; dates: string[]; price: number[] }[] };
  const [coin] = cryptoOut.series;
  assert.deepEqual([coin?.last, coin?.high, coin?.dates, coin?.price], [0.000123, 0.000123, ['2023-11-14'], [0.000123]]);
});

test('a transfer that breaks off is tried once more, a cancelled or too large one is not', async () => {
  const url = 'https://api.worldbank.org/x';
  const broken = () => new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('terminated')); } }));
  let attempts = 0;
  const answer = (...bodies: (() => Response)[]) => { attempts = 0; return (async () => bodies[attempts++]!()) as typeof fetch; };
  assert.deepEqual(await safeJsonFetch(url, fetchOptions(answer(broken, () => json('{"ok":1}')))), { ok: 1 });
  await assert.rejects(safeJsonFetch(url, fetchOptions(answer(broken, broken))), /could not be reached/u);
  assert.equal(attempts, 2);
  await assert.rejects(safeJsonFetch(url, fetchOptions(answer(() => json(' '.repeat(2000))))), /too large/u);
  const stop = new AbortController();
  await assert.rejects(safeJsonFetch(url, fetchOptions(answer(() => { stop.abort(); return broken(); }), { signal: stop.signal })), /could not be reached/u);
  assert.equal(attempts, 1);
});

test('a qualified place is found in that country or not at all, and a missing condition stays unknown', async () => {
  const place = (country: string, country_code: string, admin1: string, latitude: number) => ({ name: 'Place', country, country_code, admin1, latitude, longitude: 1 });
  const results = [place('United Kingdom', 'GB', 'England', 1), place('United States', 'US', 'California', 2), place('Canada', 'CA', 'Ontario', 3)];
  const latitudes: string[] = [];
  const answer = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.hostname.startsWith('geocoding')) return json(JSON.stringify({ results }));
    latitudes.push(url.searchParams.get('latitude')!);
    return json(JSON.stringify({ current: { weather_code: null }, daily: {} }));
  }) as typeof fetch;
  const forecast = async (query: string) => await run(tools(answer)['get_weather_forecast'], { places: [query] }) as any;
  // "CA" is the code of Canada before it is the one of California.
  for (const query of ['Place', 'Place, UK', 'Place, Canada', 'Place, CA', 'Place, California', 'Place, California, USA']) {
    assert.equal((await forecast(query)).places[0].current.condition, null);
  }
  assert.deepEqual(latitudes, ['1', '1', '3', '3', '2', '2']);
  for (const query of ['Place, France', 'Place, Ontario, USA']) await assert.rejects(forecast(query), /No place found/u);
});

test('qualified places are found in recorded geocoder answers, and a refusal names what was found', async () => {
  const { answers, found, refused, states } = JSON.parse(fixture('places.json')) as {
    answers: Record<string, unknown[]>; found: [string, number][]; refused: [string, string][]; states: Record<string, string>;
  };
  // One "Capital" per state, so that every state code is looked up once.
  answers['Capital'] = Object.values(states).map((admin1, index) => ({ name: 'Capital', country: 'United States', country_code: 'US', admin1, latitude: index, longitude: 1 }));
  let latitude: string | null = null;
  const forecast = tools((async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.hostname.startsWith('geocoding')) return json(JSON.stringify({ results: answers[url.searchParams.get('name')!] }));
    latitude = url.searchParams.get('latitude');
    return json('{}');
  }) as typeof fetch)['get_weather_forecast'];
  for (const [query, expected] of [...found, ...Object.keys(states).map((code, index) => [`Capital, ${code}`, index] as const)]) {
    latitude = null;
    await run(forecast, { places: [query] }).catch(() => undefined);
    assert.equal(latitude, String(expected), query);
  }
  for (const [query, message] of refused) await assert.rejects(run(forecast, { places: [query] }), { message });
});
