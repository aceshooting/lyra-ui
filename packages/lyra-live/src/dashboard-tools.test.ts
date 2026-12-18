import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { buildCatalogPrompt } from '@aceshooting/lyra-gen/prompts.js';
import { buildLiveSystemPrompt, readElementDocsTool, renderDashboardTool, type DashboardToolResult } from './dashboard-tools.js';
import { runTool, type LiveTool } from './tools.js';

const send = (title: string, value: unknown) => ({ title, board: JSON.stringify(value) });
const ctx = () => ({ signal: new AbortController().signal, conversation: [] });
const stat = { id: 's1', type: 'stat', props: { label: 'Paris', value: 8 } };
const board = (children: unknown[]) => ({ id: 'board', type: 'board', children });
const withSpan = (span: number | string) => board([
  { id: 'kpis', type: 'metric-row', children: [stat, { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } }] },
  { id: 'p1', type: 'panel', props: { label: 'Highs', span }, children: [
    { id: 'c1', type: 'series-chart', props: { label: 'Daily high', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Paris', data: [9, 8] }] } },
  ] },
]);
const goodBoard = withSpan('full');

function setup() {
  const accepted: DashboardToolResult[] = [];
  let revision = 0;
  const tool = renderDashboardTool(liveDashboardCatalog, {
    surfaceId: 'live',
    onDashboard: d => {
      revision += 1;
      accepted.push(d);
    },
    nextRevision: () => revision + 1,
  });
  return { tool, accepted, revisions: () => revision };
}

test('a valid board calls onDashboard once and bumps the revision once', async () => {
  const { tool, accepted, revisions } = setup();
  const result = await runTool(tool, send(' Weather ', goodBoard), ctx(), 1000);
  assert.equal(result.isError, false, JSON.stringify(result.output));
  assert.match(String(result.output), /accepted/u);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0]?.title, 'Weather');
  assert.equal((accepted[0]?.view as { revision: number }).revision, 1);
  assert.equal(revisions(), 1);
});

test('an unparseable board string is an error with the docs hint', async () => {
  const { tool, accepted } = setup();
  const result = await runTool(tool, { title: 'Weather', board: '{not json' }, ctx(), 1000);
  assert.equal(result.isError, true);
  assert.match(String(result.output), /read_element_docs/u);
  assert.equal(accepted.length, 0);
});

test('an unknown role is an error naming the diagnostic and the docs tool, without side effects', async () => {
  const { tool, accepted, revisions } = setup();
  const bad = board([{ id: 'p1', type: 'panel', props: { label: 'x' }, children: [{ id: 'z', type: 'no-such-role' }] }]);
  const result = await runTool(tool, send('T', bad), ctx(), 1000);
  assert.equal(result.isError, true);
  assert.match(String(result.output), /read_element_docs/u);
  assert.match(String(result.output), /no-such-role|unknown|catalog\./iu);
  assert.equal(accepted.length, 0);
  assert.equal(revisions(), 0);
});

test('the layout.last-row advice asks for one more render without rendering', async () => {
  const { tool, accepted, revisions } = setup();
  const result = await runTool(tool, send('T', withSpan(2)), ctx(), 1000);
  assert.equal(result.isError, false, JSON.stringify(result.output));
  assert.match(String(result.output), /once more/u);
  assert.equal(accepted.length, 0);
  assert.equal(revisions(), 0);
});

test('a non-board root is rejected as an error', async () => {
  const { tool, accepted } = setup();
  const result = await runTool(tool, send('T', { id: 'x', type: 'panel' }), ctx(), 1000);
  assert.equal(result.isError, true);
  assert.equal(accepted.length, 0);
});

test('a component-local defect is isolated: non-error result naming the node, nothing rendered', async () => {
  const { tool, accepted, revisions } = setup();
  const broken = board([
    { id: 'kpis', type: 'metric-row', children: [stat, { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } }] },
    { id: 'p1', type: 'panel', props: { label: 'Highs', span: 2 }, children: [{ id: 'bad-chart', type: 'series-chart', props: { label: 'x', type: 'line', labels: 5, datasets: 'nope' } }] },
    { id: 'p2', type: 'panel', props: { label: 'Fine', span: 2 }, children: [{ id: 'c2', type: 'series-chart', props: { label: 'ok', type: 'line', labels: ['a'], datasets: [{ label: 'a', data: [1] }] } }] },
  ]);
  const result = await runTool(tool, send('T', broken), ctx(), 1000);
  assert.equal(result.isError, false, JSON.stringify(result.output));
  assert.match(String(result.output), /bad-chart/u);
  assert.equal(accepted.length, 0);
  assert.equal(revisions(), 0);
});

test('read_element_docs lists at most 40 roles for a query and rejects unknown elements', async () => {
  const tool = readElementDocsTool(liveDashboardCatalog);
  const overview = await runTool(tool, { element: 'overview', query: 'chart' }, ctx(), 1000);
  assert.equal(overview.isError, false);
  assert.ok(String(overview.output).split('\n').length <= 40);
  const one = await runTool(tool, { element: 'stat' }, ctx(), 1000);
  assert.equal(one.isError, false);
  assert.ok(String(one.output).length > 0);
  const unknown = await runTool(tool, { element: 'no-such-role' }, ctx(), 1000);
  assert.equal(unknown.isError, true);
  assert.match(String(unknown.output), /Unknown role/u);
});

test('the system prompt carries the catalog prompt, the untrusted-content rule and the preamble', () => {
  const prompt = buildLiveSystemPrompt(liveDashboardCatalog, { preamble: 'You are the Acme analyst.' });
  assert.ok(prompt.startsWith('You are the Acme analyst.'));
  assert.match(prompt, /untrusted/u);
  assert.match(prompt, /read_element_docs/u);
  const catalogPart = buildCatalogPrompt(liveDashboardCatalog, { profile: 'signature', output: 'root' });
  assert.ok(catalogPart.length > 0);
  assert.ok(prompt.includes(catalogPart.slice(0, 200)));
});

test('the advertised schema describes an object board and an object board is accepted', async () => {
  const { tool, accepted } = setup();
  const schema = tool.inputSchema as { properties: { board: { type: string } }; required: string[]; additionalProperties: boolean };
  assert.equal(schema.properties.board.type, 'object');
  assert.deepEqual(schema.required, ['title', 'board']);
  assert.equal(schema.additionalProperties, false);
  const result = await runTool(tool, { title: 'Weather', board: goodBoard }, ctx(), 1000);
  assert.equal(result.isError, false, JSON.stringify(result.output));
  assert.equal(accepted.length, 1);
  assert.equal((await runTool(tool, { title: 'Weather', board: 3 }, ctx(), 1000)).isError, true);
  assert.equal((await runTool(tool, { title: '', board: goodBoard }, ctx(), 1000)).isError, true);
});

test('a long repair message reaches the model untruncated', async () => {
  const { tool, accepted } = setup();
  const broken = board(Array.from({ length: 60 }, (_, i) => ({ id: `x${i}`, type: 'nonexistent-role', props: { label: 'l'.repeat(40) } })));
  const result = await runTool(tool as LiveTool, { title: 'Broken', board: broken }, ctx(), 1000);
  assert.equal(result.isError, true);
  assert.equal(accepted.length, 0);
  assert.equal(typeof result.output === 'string' && result.output.length > 500, true);
  assert.match(String(result.output), /read_element_docs/u);
});

test('renderWith warnings renders a last-row board as provisional and still asks for one more render', async () => {
  const accepted: DashboardToolResult[] = [];
  let revision = 0;
  const tool = renderDashboardTool(liveDashboardCatalog, { surfaceId: 'live', onDashboard: d => { revision += 1; accepted.push(d); }, nextRevision: () => revision + 1, renderWith: { warnings: true } });
  const result = await runTool(tool, send('T', withSpan(2)), ctx(), 1000);
  assert.equal(result.isError, false);
  assert.match(String(result.output), /^Rendered for now/u);
  assert.match(String(result.output), /once more/u);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0]!.provisional, true);
  assert.equal(revision, 1);
  const clean = await runTool(tool, send('T', goodBoard), ctx(), 1000);
  assert.equal(clean.output, 'Dashboard accepted and rendered.');
  assert.equal('provisional' in accepted[1]!, false);
});

test('renderWith isolated renders the board with its isolated nodes marked and names them for repair', async () => {
  const accepted: DashboardToolResult[] = [];
  const tool = renderDashboardTool(liveDashboardCatalog, { surfaceId: 'live', onDashboard: d => void accepted.push(d), nextRevision: () => 1, renderWith: { isolated: true } });
  const broken = board([
    { id: 'kpis', type: 'metric-row', children: [stat, { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } }] },
    { id: 'p1', type: 'panel', props: { label: 'Highs', span: 'full' }, children: [{ id: 'bad-chart', type: 'series-chart', props: { label: 'x', type: 'line', labels: 5, datasets: 'nope' } }] },
  ]);
  const result = await runTool(tool, send('T', broken), ctx(), 1000);
  assert.equal(result.isError, false);
  assert.match(String(result.output), /bad-chart/u);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0]!.provisional, true);
  assert.match(JSON.stringify(accepted[0]!.view), /lyra-gen:isolated/u);
});
