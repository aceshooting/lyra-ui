import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  readVisualShardCoordinates,
  shardVisualCaptures,
  visualCapturePlan,
} from './visual-regression-shard.mjs';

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
  assert.equal(evidenceOnly.length, 283);
  assert.equal(captures.length - evidenceOnly.length, 102);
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
