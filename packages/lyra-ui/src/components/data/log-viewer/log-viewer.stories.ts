import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraLogEntry } from './log-viewer.class.js';
import '../../lr-log-viewer.js';

const SAMPLE_ENTRIES: readonly LyraLogEntry[] = [
  {
    id: 'log-1',
    timestamp: '2026-01-15T10:00:00.012Z',
    level: 'info',
    source: 'runtime',
    message: 'Agent runtime initialized',
    fields: { version: '2.4.0', workers: 4, tracing: true },
  },
  {
    id: 'log-2',
    timestamp: '2026-01-15T10:00:00.145Z',
    level: 'debug',
    source: 'planner',
    message: 'Loaded 12 tool schemas from registry',
    fields: { tools: ['search', 'fetch', 'eval'], cacheHit: true },
  },
  {
    id: 'log-3',
    timestamp: '2026-01-15T10:00:00.890Z',
    level: 'warn',
    source: 'gateway',
    message: 'Upstream response exceeded latency budget (412ms > 300ms)',
    fields: { endpoint: '/v1/index', status: 200, latencyMs: 412, retryable: false },
  },
  {
    id: 'log-4',
    timestamp: '2026-01-15T10:00:01.304Z',
    level: 'error',
    source: 'executor',
    message: 'Tool call failed: connection reset by peer',
    fields: {
      tool: 'fetch',
      attempt: 2,
      error: { code: 'ECONNRESET', host: 'api.example.internal' },
    },
  },
  {
    id: 'log-5',
    timestamp: '2026-01-15T10:00:02.001Z',
    level: 'fatal',
    source: 'supervisor',
    message: 'Worker pool exhausted; entering degraded mode',
  },
];

const meta: Meta = {
  title: 'Data Display/Log Viewer',
  component: 'lr-log-viewer',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`<lr-log-viewer .entries=${SAMPLE_ENTRIES}></lr-log-viewer>`,
};

export const RegexSearchAndWrap: StoryObj = {
  render: () => html`
    <lr-log-viewer
      .entries=${SAMPLE_ENTRIES}
      search="tool|worker"
      regex
      wrap
    ></lr-log-viewer>
  `,
};

const WITHHELD_ENTRIES: readonly LyraLogEntry[] = [
  { id: 'step-1', timestamp: '2026-01-15T10:00:00.012Z', source: 'queue', message: 'Job accepted' },
  {
    id: 'step-2',
    timestamp: '2026-01-15T10:00:03.480Z',
    level: 'warn',
    source: 'upload',
    message: 'Upload interrupted; the remaining parts are sent again after the connection is restored',
    note: '2 fields withheld',
    fields: { attempt: 2, response: 'Connection reset. '.repeat(20) },
  },
  { id: 'step-3', timestamp: '2026-01-15T10:00:09.115Z', source: 'queue', message: 'Job finished' },
];

/** A timeline for readers with different rights: withheld fields are noted, export and copy left out. */
export const WithheldFields: StoryObj = {
  render: () => html`
    <lr-log-viewer
      .entries=${WITHHELD_ENTRIES}
      wrap
      without-export
      without-copy
      max-field-length="120"
    ></lr-log-viewer>
  `,
};

/** Dates in the timestamps, a long source name and more of a deeply nested value. */
export const DatesAndDeepFields: StoryObj = {
  render: () => html`
    <lr-log-viewer
      .entries=${[
        {
          timestamp: '2026-01-14T23:59:58.900Z',
          level: 'info',
          source: 'billing.reconciliation.nightly-batch-worker',
          message: 'Batch started',
        },
        {
          timestamp: '2026-01-15T00:00:03.120Z',
          level: 'error',
          source: 'billing.reconciliation.nightly-batch-worker',
          message: 'Batch stopped; the remaining accounts are processed in the next run',
          fields: {
            trace: 'Error: timeout\n  at connect\n  at run',
            a: { b: { c: { d: { e: { f: { g: { h: 'deepest value' } } } } } } },
          },
        },
      ]}
      wrap
      timestamp-format="datetime"
      max-field-depth="10"
      max-field-rows="1000"
    ></lr-log-viewer>
  `,
};

export const WithoutToolbar: StoryObj = {
  render: () => html`<lr-log-viewer .entries=${SAMPLE_ENTRIES} without-toolbar></lr-log-viewer>`,
};

export const Empty: StoryObj = {
  render: () => html`<lr-log-viewer empty-label="Waiting for log stream…"></lr-log-viewer>`,
};
