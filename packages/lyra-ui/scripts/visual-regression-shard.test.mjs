import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  readVisualShardCoordinates,
  shardVisualCaptures,
  visualCapturePlan,
} from './visual-regression-shard.mjs';
import { staticFileHandler, withCleanups } from './visual-regression-session.mjs';

const manifest = JSON.parse(
  await readFile(new URL('../visual-baselines/manifest.json', import.meta.url), 'utf8'),
);

test('builds the complete retained-baseline/evidence plan without changing enrollment', () => {
  const captures = visualCapturePlan(manifest);
  const axes = new Map(manifest.axes.map((axis) => [axis.name, axis]));
  const evidenceOnly = captures.filter(
    ({ story, axisName }) =>
      story.comparisonPolicy === 'evidence-only' ||
      axes.get(axisName)?.artifactPolicy === 'evidence-only',
  );

  assert.equal(new Set(captures.map(({ story }) => story.id)).size, 132);
  assert.equal(captures.length, 385);
  assert.equal(evidenceOnly.length, 286);
  assert.equal(captures.length - evidenceOnly.length, 99);
});

test('enrolls the exact required canaries on their intended visual axes', () => {
  const captures = visualCapturePlan(manifest);
  const axesByStory = new Map();
  for (const { story, axisName } of captures) {
    const axes = axesByStory.get(story.id) ?? [];
    axes.push(axisName);
    axesByStory.set(story.id, axes);
  }

  assert.deepEqual(
    Object.fromEntries(
      [
        'resultcard-result-field--narrow-long-rtl',
        'overlay-dropdown--narrow-long-rtl',
        'textarea--narrow-long-rtl',
        'forms-date-time-input--local',
        'forms-date-time-input--reporting-zone',
        'media-files-image-editor--default',
        'utility-transfer-manager--default',
        'observability-span-waterfall--narrow-edge-clamp',
        'agent-tools-subagent-panel--depth-12-narrow',
        'message-parts--narrow-error-retry',
        'charts-chart--annotations-canary',
        'charts-litechart--logarithmic-scale-canary',
        'media-files-audio-waveform--trim',
        'media-files-audio-waveform--narrow',
        'media-files-audio-waveform--source-error',
        'documentviewer-pdfviewer--annotate',
        'documentviewer-pdfviewer--annotate-narrow-320',
        'documentviewer-pdfviewer--forms',
        'data-display-kanban--enforced-limits',
        'data-display-kanban--narrow',
        'forms-inputs-markdown-editor--split',
        'forms-inputs-markdown-editor--narrow-rtl',
        'data-display-scheduler--week',
        'data-display-scheduler--narrow-rtl',
        'data-display-data-view--default',
        'data-display-data-view--pie-with-others',
        'data-display-data-view--narrow-320',
        'data-display-pivot-table--subtotals-and-measures',
      ].map((storyId) => [storyId, axesByStory.get(storyId)?.sort()]),
    ),
    {
      'resultcard-result-field--narrow-long-rtl': ['narrow'],
      'overlay-dropdown--narrow-long-rtl': ['narrow'],
      'textarea--narrow-long-rtl': ['narrow'],
      'forms-date-time-input--local': ['dark', 'light', 'rtl'],
      'forms-date-time-input--reporting-zone': ['dark', 'light', 'narrow', 'rtl'],
      'media-files-image-editor--default': ['dark', 'light', 'narrow', 'rtl'],
      'utility-transfer-manager--default': ['dark', 'light', 'narrow', 'rtl'],
      'observability-span-waterfall--narrow-edge-clamp': ['narrow'],
      'agent-tools-subagent-panel--depth-12-narrow': ['narrow'],
      'message-parts--narrow-error-retry': ['narrow'],
      'charts-chart--annotations-canary': ['dark', 'forced-colors', 'light', 'rtl'],
      'charts-litechart--logarithmic-scale-canary': ['dark', 'light', 'rtl'],
      'media-files-audio-waveform--trim': ['dark', 'forced-colors', 'light', 'rtl'],
      'media-files-audio-waveform--narrow': ['narrow'],
      'media-files-audio-waveform--source-error': ['dark', 'forced-colors', 'light', 'rtl'],
      'documentviewer-pdfviewer--annotate': ['dark', 'forced-colors', 'light', 'rtl'],
      'documentviewer-pdfviewer--annotate-narrow-320': ['narrow'],
      'documentviewer-pdfviewer--forms': ['dark', 'forced-colors', 'light', 'rtl'],
      'data-display-kanban--enforced-limits': ['dark', 'forced-colors', 'light', 'rtl'],
      'data-display-kanban--narrow': ['narrow'],
      'forms-inputs-markdown-editor--split': ['dark', 'forced-colors', 'light', 'rtl'],
      'forms-inputs-markdown-editor--narrow-rtl': ['narrow'],
      'data-display-scheduler--week': ['dark', 'forced-colors', 'light', 'rtl'],
      'data-display-scheduler--narrow-rtl': ['narrow'],
      'data-display-data-view--default': ['dark', 'light', 'rtl'],
      'data-display-data-view--pie-with-others': ['dark', 'forced-colors', 'light', 'rtl'],
      'data-display-data-view--narrow-320': ['narrow'],
      'data-display-pivot-table--subtotals-and-measures': ['dark', 'forced-colors', 'light', 'rtl'],
    },
  );
});

test('creates deterministic, disjoint, exhaustive, balanced capture shards', () => {
  const captures = visualCapturePlan(manifest);
  const shards = [1, 2, 3].map((shardIndex) =>
    shardVisualCaptures(captures, shardIndex, 3),
  );

  assert.deepEqual(shards.map((shard) => shard.length), [129, 128, 128]);
  assert.equal(new Set(shards.flat().map(({ key }) => key)).size, captures.length);
  assert.deepEqual(
    shards.flat().map(({ key }) => key).sort(),
    captures.map(({ key }) => key).sort(),
  );
  assert.deepEqual(
    shardVisualCaptures([...captures].reverse(), 2, 3).map(({ key }) => key),
    shards[1].map(({ key }) => key),
  );
});

test('filters before partitioning and keeps the filtered shards balanced', () => {
  const captures = visualCapturePlan(manifest, 'checkbox');
  const shards = [1, 2, 3].map((shardIndex) =>
    shardVisualCaptures(captures, shardIndex, 3),
  );

  assert.ok(captures.length > 0);
  assert.ok(captures.every(({ story }) => story.id.includes('checkbox')));
  const shardSizes = shards.map((shard) => shard.length);
  assert.ok(Math.max(...shardSizes) - Math.min(...shardSizes) <= 1);
  assert.equal(new Set(shards.flat().map(({ key }) => key)).size, captures.length);
});

test('validates one-based visual shard coordinates and defaults to an unsharded run', () => {
  assert.deepEqual(readVisualShardCoordinates({}), {
    shardIndex: 1,
    shardTotal: 1,
  });
  assert.deepEqual(
    readVisualShardCoordinates({
      VISUAL_SHARD_INDEX: '2',
      VISUAL_SHARD_TOTAL: '3',
    }),
    { shardIndex: 2, shardTotal: 3 },
  );

  assert.throws(
    () => readVisualShardCoordinates({ VISUAL_SHARD_INDEX: '1' }),
    /must be set together/,
  );
  assert.throws(
    () => readVisualShardCoordinates({ VISUAL_SHARD_TOTAL: '3' }),
    /must be set together/,
  );
  assert.throws(
    () => readVisualShardCoordinates({ VISUAL_SHARD_INDEX: '0', VISUAL_SHARD_TOTAL: '3' }),
    /positive integer/,
  );
  assert.throws(
    () => readVisualShardCoordinates({ VISUAL_SHARD_INDEX: '4', VISUAL_SHARD_TOTAL: '3' }),
    /cannot exceed/,
  );
  assert.throws(() => shardVisualCaptures([], 1, 0), /positive integer/);
});

test('the static server answers a malformed URL with 400 and sends length and asset cache headers', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-visual-session-'));
  writeFileSync(join(root, 'index.html'), '<p>ok</p>');
  mkdirSync(join(root, 'assets'), { recursive: true });
  const bundle = 'export const label = "é";';
  writeFileSync(join(root, 'assets', 'bundle.js'), bundle);
  const server = createServer(staticFileHandler(root));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    rmSync(root, { recursive: true, force: true });
  });
  const inspect = (path) => new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port: server.address().port, path, agent: false }, (response) => {
      response.resume();
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers }));
    }).on('error', reject).end();
  });
  assert.equal((await inspect('/%E0%A4%A')).status, 400);
  assert.equal((await inspect('/%2e%2e%2fsecret')).status, 403);
  assert.equal((await inspect('/missing.js')).status, 404);
  const index = await inspect('/');
  assert.equal(index.status, 200);
  assert.equal(index.headers['content-length'], String(Buffer.byteLength('<p>ok</p>')));
  assert.equal(index.headers['cache-control'], undefined);
  const asset = await inspect('/assets/bundle.js');
  assert.equal(asset.status, 200);
  assert.equal(asset.headers['content-length'], String(Buffer.byteLength(bundle)));
  assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable');
});

test('clean-ups all run in reverse order after a setup failure, which stays the reported error', async () => {
  const closed = [];
  await assert.rejects(withCleanups(async (defer) => {
    defer(() => closed.push('server'));
    defer(() => { closed.push('browser'); throw new Error('browser already gone'); });
    defer(async () => { closed.push('page'); throw new Error('page already gone'); });
    throw new Error('could not set the clock');
  }), /could not set the clock/);
  assert.deepEqual(closed, ['page', 'browser', 'server']);
});

test('a clean-up failure after a successful run is reported', async () => {
  let serverClosed = false;
  await assert.rejects(withCleanups(async (defer) => {
    defer(() => { serverClosed = true; });
    defer(() => { throw new Error('page did not close'); });
  }), /page did not close/);
  assert.equal(serverClosed, true);
  assert.equal(await withCleanups(async () => 'result'), 'result');
});
