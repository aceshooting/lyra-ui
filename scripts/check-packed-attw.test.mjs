import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  ATTW_CI_SHARD_TOTAL,
  ATTW_CI_WORKERS,
  attwCommandArguments,
  attwEntrypoints,
  validatePackedAttwManifest,
  parseAttwArguments,
  parsePackedConsumerArguments,
  partitionAttwEntrypoints,
} from './packed-attw.mjs';

const manifest = JSON.parse(
  await readFile(new URL('../packages/lyra-ui/package.json', import.meta.url), 'utf8'),
);

test('checks every live typed export while preserving blocked retired routes', () => {
  const entrypoints = attwEntrypoints(manifest);
  assert.equal(entrypoints.length, 899, 'reviewed live typed exports, with locale catalogs published separately');
  assert.ok(entrypoints.includes('.'));
  for (const plugin of ['./vite/hydration.js', './vite/theme-bootstrap.js']) {
    assert.ok(entrypoints.includes(plugin), 'the Node-only Vite plugin types are checked');
  }
  assert.ok(entrypoints.includes('./package.json'));
  for (const [name, path] of [
    ['description-list', 'data/description-list'], ['tile-map', 'data/tile-map'],
    ['pivot-table', 'data/pivot-table'], ['data-view', 'data/data-view'],
    ['duration-input', 'forms/input'], ['recurrence-input', 'forms/input'],
    ['date-time-input', 'forms/date-time-input'], ['audio-waveform', 'media/audio-waveform'],
    ['section-nav', 'layout/section-nav'], ['notification-list', 'overlays/notification-list'],
    ['format-duration', 'utility/format'], ['openapi-viewer', 'viewers/openapi-viewer'],
    ['kanban', 'data/kanban'], ['org-chart', 'data/org-chart'],
    ['audio-player', 'media/audio-player'], ['barcode-scanner', 'media/barcode-scanner'],
    ['markdown-editor', 'forms/markdown-editor'],
    ['scheduler', 'data/scheduler'],
    ['histogram-core', 'charts/chart'],
    ['log-viewer', 'data/log-viewer'],
    ['comment-thread', 'conversation/comment-thread'],
    ['tree-select', 'forms/tree-select'],
    ['search-query-input', 'forms/search-query-input'],
    ['diagram-viewer', 'viewers/diagram-viewer'],
    ['key-value-input', 'forms/key-value-input'],
    ['waterfall-chart', 'data/waterfall-chart'],
    ['transfer-list', 'forms/transfer-list'],
    ['action-bar', 'overlays/action-bar'],
    ['editable', 'forms/editable'],
    ['flame-graph', 'data/flame-graph'],
    ['transcript-minimap', 'conversation/transcript-minimap'],
  ]) {
    assert.ok(entrypoints.includes(`./components/lr-${name}.js`));
    assert.ok(entrypoints.includes(`./components/${path}/${name}.class.js`));
  }
  for (const route of [
    './components/conversation/agent-workspace/agent-workspace-core-register.js',
    './components/media/flag/flag-peer-bulk-compact.js',
    './theme-color-bootstrap.js', './utilities/adopted-styles.js', './utilities/style-map.js', './utilities/follow-tail.js',
  ]) assert.ok(entrypoints.includes(route), route);
  assert.ok(entrypoints.includes('./theme/gemstones-data.js'), 'explicit theme routes are checked');
  assert.ok(entrypoints.includes('./theme/looks/shadcn.js'), 'current look routes remain checked');
  assert.ok(entrypoints.includes('./components/lr-currency-picker.js'));
  assert.ok(entrypoints.includes('./components/forms/currency-picker/currency-picker.class.js'));
  assert.ok(entrypoints.includes('./components/lr-transfer-manager.js'));
  assert.ok(entrypoints.includes('./components/utility/transfer-manager/transfer-manager.class.js'));
  assert.ok(entrypoints.includes('./components/lr-todo-list.js'));
  assert.ok(entrypoints.includes('./components/data/todo-list/todo-list.class.js'));
  assert.ok(entrypoints.includes('./components/lr-time-strip.js'));
  assert.ok(entrypoints.includes('./components/data/time-strip/time-strip.class.js'));
  assert.ok(entrypoints.includes('./components/lr-period-picker.js'));
  assert.ok(entrypoints.includes('./components/forms/period-picker/period-picker.class.js'));
  assert.ok(entrypoints.includes('./components/lr-element-picker.js'));
  assert.ok(entrypoints.includes('./components/utility/element-picker/element-picker.class.js'));
  assert.ok(entrypoints.includes('./utilities/element-from-point.js'));
  assert.ok(entrypoints.includes('./components/lr-image-editor.js'));
  assert.ok(entrypoints.includes('./components/media/image-editor/image-editor.class.js'));
  assert.ok(entrypoints.includes('./components/lr-chart-3d.js'), 'the chart-3d registration is checked');
  assert.ok(entrypoints.includes('./components/charts/chart-3d/chart-3d.class.js'), 'the chart-3d class is checked');
  assert.ok(entrypoints.includes('./components/lr-map-anchor.js'), 'the map-anchor registration is checked');
  assert.ok(entrypoints.includes('./components/media/map/map-anchor.class.js'), 'the map-anchor class is checked');
  assert.ok(entrypoints.includes('./components/lr-model-viewer.js'), 'the model-viewer registration is checked');
  assert.ok(entrypoints.includes('./components/viewers/model-viewer/model-viewer.class.js'), 'the model-viewer class is checked');
  assert.ok(entrypoints.includes('./components/viewers/model-viewer/model-viewer-register.js'), 'the model-viewer document adapter registration is checked');
  assert.ok(entrypoints.includes('./components/conversation/code-block/shiki-oniguruma.js'), 'the explicit Oniguruma factory is checked');
  for (const [name, family] of [['chord', 'data'], ['choropleth', 'data'], ['sankey', 'data'], ['treemap', 'data']]) {
    assert.ok(entrypoints.includes(`./components/lr-${name}.js`), `the ${name} registration is checked`);
    assert.ok(entrypoints.includes(`./components/${family}/${name}/${name}.class.js`), `the ${name} class is checked`);
  }
  assert.ok(entrypoints.includes('./components/viewers/geojson-view/geojson-viewer-register.js'), 'the GeoJSON viewer registration adapter is checked');
  for (const name of ['country-picker', 'time-zone-picker', 'unit-picker']) {
    assert.ok(entrypoints.includes(`./components/lr-${name}.js`), `${name} stable registration is checked`);
    assert.ok(entrypoints.includes(`./components/forms/${name}/${name}.class.js`), `${name} class is checked`);
  }
  for (const name of ['currency', 'countries', 'time-zones', 'units']) {
    assert.ok(entrypoints.includes(`./${name}.js`), `${name} public helper is checked`);
  }
  for (const route of ['./data-sources.js', './utilities/data-preparation.js', './utilities/data-spatial.js', './utilities/event-target.js']) {
    assert.ok(entrypoints.includes(route), `${route} public helper is checked`);
  }
  for (const route of ['./utilities/*', './theme/*']) {
    assert.equal(manifest.exports[route], null, `${route} remains an explicit closed door`);
    assert.ok(!entrypoints.includes(route), `${route} has no typed target for ATTW to resolve`);
  }
  assert.ok(entrypoints.every((entrypoint) => !entrypoint.endsWith('.css')));
  assert.ok(entrypoints.includes('./theme-bootstrap.js'), 'side-effect-only script declarations are checked');

  const shards = Array.from({ length: ATTW_CI_SHARD_TOTAL }, (_, index) =>
    partitionAttwEntrypoints(entrypoints, index + 1, ATTW_CI_SHARD_TOTAL),
  );
  const entriesPerShard = Math.floor(entrypoints.length / ATTW_CI_SHARD_TOTAL);
  const largerShardCount = entrypoints.length % ATTW_CI_SHARD_TOTAL;
  assert.deepEqual(
    shards.map((shard) => shard.length),
    Array.from({ length: ATTW_CI_SHARD_TOTAL }, (_, index) =>
      entriesPerShard + (index < largerShardCount ? 1 : 0),
    ),
  );
  assert.equal(new Set(shards.flat()).size, entrypoints.length, 'shards are disjoint');
  assert.deepEqual(shards.flat().sort(), entrypoints, 'shards cover every typed export');

  // Each CI job splits its shard once more across its concurrent workers.
  const workerPartitions = shards.flatMap((shard) =>
    Array.from({ length: ATTW_CI_WORKERS }, (_, index) =>
      partitionAttwEntrypoints(shard, index + 1, ATTW_CI_WORKERS),
    ),
  );
  assert.ok(workerPartitions.every((partition) => partition.length > 0), 'no worker is idle');
  assert.equal(new Set(workerPartitions.flat()).size, entrypoints.length, 'worker partitions are disjoint');
  assert.deepEqual(workerPartitions.flat().sort(), entrypoints, 'worker partitions cover every typed export');
});

test('partitioning is deterministic and rejects ambiguous coordinates or inventories', () => {
  const entries = ['./z.js', '.', './b.js', './a.js'];
  assert.deepEqual(partitionAttwEntrypoints(entries, 1, 2), ['.', './b.js']);
  assert.deepEqual(partitionAttwEntrypoints(entries, 2, 2), ['./a.js', './z.js']);
  assert.deepEqual(partitionAttwEntrypoints([...entries].reverse(), 1, 2), ['.', './b.js']);
  assert.throws(() => partitionAttwEntrypoints(entries, 0, 2), /index/u);
  assert.throws(() => partitionAttwEntrypoints(entries, 3, 2), /index/u);
  assert.throws(() => partitionAttwEntrypoints(['.', '.'], 1, 2), /unique/u);
  assert.throws(() => partitionAttwEntrypoints(['.'], 1, 2), /one per shard/u);
});

test('ATTW arguments are explicit and fail closed', () => {
  assert.deepEqual(parseAttwArguments([]), {
    shardIndex: 1,
    shardTotal: 1,
    tarball: undefined,
    workers: 1,
  });
  assert.deepEqual(
    parseAttwArguments([
      '--shard-index',
      '3',
      '--shard-total',
      '4',
      '--tarball',
      '/tmp/package.tgz',
    ]),
    { shardIndex: 3, shardTotal: 4, tarball: '/tmp/package.tgz', workers: 1 },
  );
  assert.deepEqual(
    parseAttwArguments(['--shard-index', '2', '--shard-total', '4', '--workers', '4']),
    { shardIndex: 2, shardTotal: 4, tarball: undefined, workers: 4 },
  );
  assert.throws(() => parseAttwArguments(['--workers', '0']), /positive integer/u);
  assert.throws(() => parseAttwArguments(['--workers']), /positive integer/u);
  assert.throws(() => parseAttwArguments(['--workers', '2', '--workers', '2']), /once/u);
  assert.throws(() => parseAttwArguments(['--shard-index', '1']), /specified together/u);
  assert.throws(() => parseAttwArguments(['--shard-total', '4']), /specified together/u);
  assert.throws(
    () => parseAttwArguments(['--shard-index', '5', '--shard-total', '4']),
    /exceeds/u,
  );
  assert.throws(() => parseAttwArguments(['--shard-index', 'nope']), /positive integer/u);
  assert.throws(() => parseAttwArguments(['--unknown']), /Unknown ATTW argument/u);

  const command = attwCommandArguments(['.', './all.js'], '/tmp/package.tgz');
  assert.deepEqual(command.slice(0, 5), ['exec', 'attw', '--profile', 'esm-only', '--entrypoints']);
  assert.deepEqual(command.slice(-4), ['--format', 'table', '--summary', '/tmp/package.tgz']);
  assert.doesNotMatch(command.join(' '), /exclude-entrypoints/u);
});

test('the packed-consumer default remains full and only accepts an explicit ATTW skip', () => {
  assert.deepEqual(parsePackedConsumerArguments([]), { runAttw: true });
  assert.deepEqual(parsePackedConsumerArguments(['--skip-attw']), { runAttw: false });
  assert.throws(() => parsePackedConsumerArguments(['--skip-attw', '--skip-attw']), /once/u);
  assert.throws(() => parsePackedConsumerArguments(['--skip-publint']), /Unknown/u);
});

test('rejects malformed exports maps instead of silently checking an empty subset', () => {
  assert.throws(() => attwEntrypoints({}), /exports object/u);
  assert.throws(() => attwEntrypoints({ exports: {} }), /no typed/u);
  assert.throws(() => attwEntrypoints({ exports: { './retired.js': null } }), /no typed/u);
  assert.throws(() => attwEntrypoints({ exports: { public: './dist/public.js' } }), /Invalid/u);
});


test('packed manifest must match checkout identity and ordered export conditions', () => {
  const source = { name: '@example/ui', version: '22.0.0', exports: {
    '.': { types: './dist/index.d.ts', default: './dist/index.js' },
    './style.css': './dist/style.css',
  } };
  const packed = structuredClone(source);
  assert.deepEqual(validatePackedAttwManifest(packed, source), ['.']);
  for (const key of ['name', 'version']) {
    assert.throws(() => validatePackedAttwManifest({ ...packed, [key]: 'wrong' }, source), new RegExp(key, 'u'));
  }
  for (const exports of [undefined, {}, { ...packed.exports, './extra.js': './extra.js' },
    { ...packed.exports, '.': { types: './wrong.d.ts', default: './dist/index.js' } },
    { ...packed.exports, '.': { default: './dist/index.js', types: './dist/index.d.ts' } }]) {
    assert.throws(() => validatePackedAttwManifest({ ...packed, exports }, source), /exports/u);
  }
  assert.throws(() => validatePackedAttwManifest(null, source), /manifest/u);
});


test('runner rejects a foreign real tarball before invoking ATTW', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-attw-manifest-'));
  try {
    await mkdir(join(directory, 'package'));
    await writeFile(join(directory, 'package/package.json'), JSON.stringify({ ...manifest, version: '0.0.0-foreign' }));
    const tarball = join(directory, 'foreign.tgz');
    execFileSync('tar', ['-czf', tarball, '-C', directory, 'package']);
    const result = spawnSync(process.execPath, [
      fileURLToPath(new URL('./check-packed-attw.mjs', import.meta.url)), '--tarball', tarball,
    ], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Packed package version does not match/u);
    assert.doesNotMatch(result.stdout, /ATTW shard|package SHA-256/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
