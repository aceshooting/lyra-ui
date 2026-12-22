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
  return tool.run(input as JsonValue, { signal: new AbortController().signal, conversation: [] });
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
    assert.equal(call.init.redirect, 'error');
    assert.equal(call.init.credentials, 'omit');
  }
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
