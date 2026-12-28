import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog } from './catalog.js';
import { describeCatalogRole, listCatalogRoles } from './prompts.js';
import type { LyraGenCatalog } from './types.js';

const kinds = (...values: string[]) => ({ type: { type: 'string', enum: values } } as const);
const catalog: LyraGenCatalog = createCatalog({ id: 'lookup', version: '1', components: {
  chart: { tag: 'div', properties: kinds('line', 'bar', 'pie'), useWhen: 'Compare numeric series over categories.' },
  'series-chart': { tag: 'div', properties: kinds('bar', 'Donut', 'area'), useWhen: 'Plot a time series with an optional stacked area.' },
  gauge: { tag: 'div', properties: {}, useWhen: 'Show one bounded value against a target.' },
  heatmap: { tag: 'div', properties: {}, useWhen: 'Show a matrix of values as colored cells; a calendar layout is also available.' },
  pie: { tag: 'div', properties: {}, description: 'A role literally named pie.' },
} });

test('describeCatalogRole resolves a unique type alias and echoes the request', () => {
  const reference = describeCatalogRole(catalog, 'Donut');
  assert.equal(reference['role'], 'series-chart');
  assert.equal(reference['requestedType'], 'Donut');
  assert.equal(describeCatalogRole(catalog, ' donut ')['role'], 'series-chart');
  assert.equal(describeCatalogRole(catalog, 'AREA')['role'], 'series-chart');
  assert.equal(describeCatalogRole(catalog, 'LINE')['role'], 'chart');
});

test('a role name wins over an alias and carries no requestedType', () => {
  const reference = describeCatalogRole(catalog, 'pie');
  assert.equal(reference['role'], 'pie');
  assert.equal('requestedType' in reference, false);
  assert.equal(describeCatalogRole(catalog, 'Gauge')['role'], 'gauge');
  assert.equal('requestedType' in describeCatalogRole(catalog, 'gauge'), false);
});

test('an alias shared by several roles reports the ambiguity instead of guessing', () => {
  assert.deepEqual(describeCatalogRole(catalog, 'bar'), { requestedType: 'bar', ambiguous: true, candidates: ['chart', 'series-chart'] });
});

test('unknown names and bad budgets still throw', () => {
  for (const missing of ['nope', '', '__proto__', 'constructor']) assert.throws(() => describeCatalogRole(catalog, missing), RangeError, missing);
  for (const type of ['donut', 'bar']) assert.throws(() => describeCatalogRole(catalog, type, { maxCharacters: 1 }), RangeError, type);
  assert.throws(() => describeCatalogRole(catalog, 'gauge', { maxCharacters: 0 }), RangeError);
});

test('listCatalogRoles without a query is unchanged and a query ranks role, alias then summary', () => {
  assert.deepEqual(listCatalogRoles(catalog).map(entry => entry.role), ['chart', 'gauge', 'heatmap', 'pie', 'series-chart']);
  assert.equal('matchedBy' in listCatalogRoles(catalog)[0]!, false);
  assert.deepEqual(listCatalogRoles(catalog, { query: '  ' }).map(entry => entry.role), ['chart', 'gauge', 'heatmap', 'pie', 'series-chart']);
  assert.deepEqual(listCatalogRoles(catalog, { query: 'pie' }).map(entry => [entry.role, entry.matchedBy]), [['pie', ['role', 'summary']], ['chart', ['alias']]]);
  assert.deepEqual(listCatalogRoles(catalog, { query: 'donut' }).map(entry => entry.role), ['series-chart']);
  assert.deepEqual(listCatalogRoles(catalog, { query: 'chart' }).map(entry => entry.role), ['chart', 'series-chart']);
  assert.deepEqual(listCatalogRoles(catalog, { query: 'calendar' }).map(entry => [entry.role, entry.matchedBy]), [['heatmap', ['summary']]]);
  assert.deepEqual(listCatalogRoles(catalog, { query: 'target bounded' }).map(entry => entry.role), ['gauge']);
  assert.deepEqual(listCatalogRoles(catalog, { query: 'zzz' }), []);
  assert.deepEqual(listCatalogRoles(catalog, { query: 'chart', limit: 1 }).map(entry => entry.role), ['chart']);
  assert.deepEqual(listCatalogRoles(catalog, { limit: 2 }).map(entry => entry.role), ['chart', 'gauge']);
  assert.throws(() => listCatalogRoles(catalog, { limit: 0 }), RangeError);
});
