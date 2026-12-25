import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCatalog } from './catalog.js';
import { migrateDashboard } from './migrations.js';

const catalog = createCatalog({ id: 'm', version: '1', components: { text: { tag: 'p', properties: {}, text: true } } });
const old = { format: 'lyra-dashboard', version: 0 };
const route = (fromVersion: number, toVersion: number, migrate: (value: object) => unknown = value => ({ ...value, version: toVersion })) => ({ fromVersion, toVersion, migrate }) as never;

test('a stored document migrates only over one declared route that produces the version it names', () => {
  for (const input of [null, [], 'text', {}, { format: 'lyra-dashboard', version: '1' }, { format: 'other', version: 0 }, old]) assert.throws(() => migrateDashboard(input, catalog), { name: 'DashboardError', code: 'invalid' });
  for (const routes of [[route(1, 1)], [route(-1, 1)], [route(0, 2)], [route(0.5, 1)], [route(0, 1), route(0, 1)]]) assert.throws(() => migrateDashboard(old, catalog, routes), /ambiguous/u);
  for (const produced of [null, [], { ...old }]) assert.throws(() => migrateDashboard(old, catalog, [route(0, 1, () => produced)]), /declared version/u);
});
