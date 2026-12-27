import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import {
  TRACE_SCALE_COUNT,
  createTraceScaleProvider,
  createTraceScaleRow,
  describeTraceSourceScaleContracts,
  settledTraceSourceRow,
  waitForTraceSourceRow,
  type TraceScaleSource,
} from '../../../../test/contracts/trace-source-scale.js';
import type { LyraTraceTree } from './trace-tree.class.js';
import type { LyraSpan } from './span.js';
import '../../lr-trace-tree.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
expectDevWarning('virtual-list-scroll-scaling');

type Tree = LyraTraceTree & { treeSource: TraceScaleSource | null | undefined; revealSourceKey(key: string): Promise<boolean> };
const row = createTraceScaleRow;
const provider = createTraceScaleProvider;
const ready = waitForTraceSourceRow;

describeTraceSourceScaleContracts<Tree>({
  tagName: 'lr-trace-tree',
  mutateDisplayWithoutReload: el => {
    el.withCost = true;
  },
  assertFreshSummaryBar: el => {
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.style.inlineSize).to.equal('10%');
  },
});

for (const ranged of [false, true]) it(`reaches the generated million-span ${ranged ? 'ranged' : 'indexed'} source with bounded work`, async () => {
  const { source, counters } = provider(ranged);
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${source}></lr-trace-tree>`);
  await ready(el);
  expect(await el.revealSourceKey('span500000')).to.equal(true);
  await ready(el, 'span500000');
  expect(await el.revealSourceKey('span999999')).to.equal(true);
  await ready(el, 'span999999');
  expect(el.shadowRoot!.querySelector('[data-source-key="span999999"]')!.getAttribute('aria-posinset')).to.equal(String(TRACE_SCALE_COUNT));
  const { below, mounted } = await settledTraceSourceRow(el, 'span999999');
  expect(below, 'the last row is visible').to.be.at.most(1);
  expect(mounted).to.be.at.most(301);
  expect(counters.reads).to.be.lessThan(1000);
  expect(counters.rangeReads).to.be.lessThan(20);
  expect(counters.largest).to.be.at.most(100);
  expect(counters.peak).to.be.at.most(2);
  recordScaleMeasurement('lr-trace-tree', `million generated ${ranged ? 'ranged' : 'indexed'} spans`, {
    reads: counters.reads, keyReads: counters.keys, rangeReads: counters.rangeReads, largestRead: counters.largest,
    peakPhysicalReads: counters.peak, projections: counters.projects, mountedRows: mounted,
  });
});

it('navigates End across the full source and uses the global nonzero extent', async () => {
  const { source } = provider();
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${source}></lr-trace-tree>`);
  await ready(el);
  const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!;
  expect(bar.style.getPropertyValue('--_lr-trace-tree-bar-start')).to.equal('10%');
  const track = bar.parentElement!.getBoundingClientRect();
  expect(bar.getBoundingClientRect().left - track.left).to.be.closeTo(track.width * 0.1, 0.1);
  expect(bar.style.inlineSize).to.equal('10%');
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!);
  await sendKeys({ press: 'End' });
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[data-source-key="span999999"][tabindex="0"]')));
});

it('revokes retained provider toggles after replacement even when the key is reused', async () => {
  function parentSource() {
    let calls = 0;
    const source: TraceScaleSource = { revision: 1, async project() {
      calls++;
      return { state: `s${calls}`, total: 1, summary: { startMs: 0, endMs: 200 }, rows: {
        count: 1, keyAt: () => 'span0', indexOfKey: () => 0,
        itemAt: () => ({ ...row(0), setSize: 1, childCount: 1 }),
      } };
    } };
    return { source, calls: () => calls };
  }
  const original = parentSource(); const replacement = parentSource();
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${original.source}></lr-trace-tree>`);
  await ready(el);
  const old = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key] [part="source-toggle"]')!;
  el.treeSource = replacement.source;
  await ready(el);
  await waitUntil(() => replacement.calls() === 1);
  await el.updateComplete;
  let events = 0; el.addEventListener('lr-span-toggle', () => events++);
  old.click();
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(replacement.calls()).to.equal(1);
  expect(events).to.equal(0);
});

it('preserves legacy behavior when the source is unset and revokes obsolete legacy controls', async () => {
  const spans = [row(0).value, { ...row(1).value, parentId: 'span0' }];
  const el = await fixture<Tree>(html`<lr-trace-tree .spans=${spans}></lr-trace-tree>`);
  const old = el.shadowRoot!.querySelector<HTMLElement>('[data-id="span0"]')!;
  let selects = 0; let toggles = 0;
  el.addEventListener('lr-span-select', () => selects++);
  el.addEventListener('lr-span-toggle', () => toggles++);
  old.click(); expect(selects).to.equal(1);
  el.treeSource = provider().source;
  old.click(); old.querySelector<HTMLButtonElement>('button')!.click();
  expect(selects).to.equal(1); expect(toggles).to.equal(0);
  await ready(el);
  el.treeSource = undefined; await el.updateComplete;
  old.click(); old.querySelector<HTMLButtonElement>('button')!.click();
  expect(selects).to.equal(1); expect(toggles).to.equal(0);
  el.shadowRoot!.querySelector<HTMLElement>('[data-id="span0"]')!.click();
  expect(selects).to.equal(2);
});

it('keeps named paints independent and forwards hidden kinds, revision and explicit refresh', async () => {
  const { source, counters } = provider();
  const queries: string[][] = [];
  const project = source.project;
  source.project = request => { queries.push([...request.query.hiddenKinds]); return project(request); };
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${source}></lr-trace-tree>`); await ready(el);
  expect(counters.projects).to.equal(1);
  el.label = 'Named'; el.withTokens = true; el.withCost = true; el.withoutBars = true;
  await el.updateComplete; await new Promise(resolve => setTimeout(resolve, 20));
  expect(counters.projects).to.equal(1);
  el.hiddenKinds = ['tool']; await el.updateComplete;
  await waitUntil(() => counters.projects === 2); await ready(el);
  expect(queries[1]).to.deep.equal(['tool']);
  el.requestUpdate(); await waitUntil(() => counters.projects === 3); await ready(el);
  el.treeSource = source; await waitUntil(() => counters.projects === 4); await ready(el);
  Object.defineProperty(source, 'revision', { value: 2 });
  el.requestUpdate('label'); await waitUntil(() => counters.projects === 5); await ready(el);
});

it('emits existing selection and toggle events once, with controlled active ID unchanged', async () => {
  const actions: string[] = [];
  let expanded = false;
  const source: TraceScaleSource = { revision: 1, async project(request) {
    actions.push(request.action.type);
    if (request.action.type === 'toggle') expanded = request.action.expanded;
    return { state: String(actions.length), total: 1, summary: { startMs: 0, endMs: 200 }, rows: {
      count: 1, keyAt: () => 'span0', indexOfKey: () => 0,
      itemAt: () => ({ ...row(0), setSize: 1, childCount: 1, expanded }),
    } };
  } };
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${source}></lr-trace-tree>`); await ready(el);
  const selected: string[] = []; const toggled: boolean[] = [];
  el.addEventListener('lr-span-select', event => selected.push(event.detail.spanId));
  el.addEventListener('lr-span-toggle', event => toggled.push(event.detail.expanded));
  el.shadowRoot!.querySelector<HTMLElement>('[data-source-key]')!.click();
  await waitUntil(() => selected.length === 1); await ready(el);
  expect(el.activeSpanId).to.equal(null);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key] [part="source-toggle"]')!.click();
  await waitUntil(() => toggled.length === 1);
  expect(selected).to.deep.equal(['span0']); expect(toggled).to.deep.equal([true]);
  expect(actions).to.deep.equal(['reset', 'select', 'toggle']);
});

it('keeps zero and extreme finite extents finite, including running endpoints', async () => {
  for (const summary of [{ startMs: 100, endMs: 100 }, { startMs: 1e308, endMs: 1.1e308 }]) {
    const source: TraceScaleSource = { revision: 1, async project() { return { state: 'one', total: 1, summary, rows: {
      count: 1, keyAt: () => 'span0', indexOfKey: () => 0,
      itemAt: () => ({ ...row(0), value: { ...row(0).value, startMs: summary.startMs, endMs: undefined, status: 'running' } }),
    } }; } };
    const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${source}></lr-trace-tree>`); await ready(el);
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!;
    expect(bar.style.getPropertyValue('--_lr-trace-tree-bar-start')).to.equal('0%');
    const track = bar.parentElement!.getBoundingClientRect();
    expect(bar.getBoundingClientRect().left - track.left).to.be.closeTo(0, 0.1);
    expect(bar.style.inlineSize).to.equal(summary.startMs === summary.endMs ? '1%' : '100%');
    expect(el.shadowRoot!.textContent).not.to.contain('Infinity');
  }
});

it('honors disabled provider metadata and RTL expansion without legacy topology', async () => {
  let actions = 0; let disabled = true;
  const source: TraceScaleSource = { revision: 1, async project() { actions++; return { state: String(actions), total: 1,
    summary: { startMs: 0, endMs: 200 }, rows: { count: 1, keyAt: () => 'span0', indexOfKey: () => 0,
      itemAt: () => ({ ...row(0), disabled, childCount: 3 }),
    } }; } };
  const el = await fixture<Tree>(html`<lr-trace-tree dir="rtl" .treeSource=${source}></lr-trace-tree>`); await ready(el);
  el.shadowRoot!.querySelector<HTMLElement>('[data-source-key]')!.click();
  expect(actions).to.equal(1);
  disabled = false; el.requestUpdate(); await waitUntil(() => actions === 2); await ready(el);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-source-key]')!);
  await sendKeys({ press: 'ArrowLeft' });
  await waitUntil(() => actions === 3);
});

it('uses translated source controls and does not announce loaded historical statuses', async () => {
  let failed = true;
  const p = provider(); const project = p.source.project;
  p.source.project = request => { if (failed) return Promise.reject(new Error('private failure')); return project(request); };
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${p.source} .strings=${{
    treeSourceError: 'Trace unavailable', retry: 'Try trace', treeSourceSummary: '{visible} visible / {total} total',
  }}></lr-trace-tree>`);
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
  expect(el.shadowRoot!.textContent).to.contain('Trace unavailable');
  expect(el.shadowRoot!.textContent).not.to.contain('private failure');
  const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="source-error"] button')!;
  expect(retry.textContent).to.equal('Try trace'); failed = false; retry.click(); await ready(el);
  expect(el.shadowRoot!.textContent).to.contain('1,000,000 visible / 1,000,000 total');
  expect(el.shadowRoot!.querySelector('lr-live-region') === null).to.equal(true);
});

it('preserves active row accessibility and ignores legacy full-model expansion in provider mode', async () => {
  const { source, counters } = provider();
  const el = await fixture<Tree>(html`<lr-trace-tree active-span-id="span0" .treeSource=${source}></lr-trace-tree>`);
  await ready(el); await waitUntil(() => counters.projects === 2);
  await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key="span0"]')?.getAttribute('aria-current') === 'true');
  const before = counters.projects;
  await el.expandAll(); el.collapseAll(); await el.updateComplete;
  expect(counters.projects).to.equal(before);
  Object.defineProperty(el, 'spans', { get() { throw new Error('Legacy model must remain unused'); }, configurable: true });
  el.requestUpdate('withCost'); await el.updateComplete;
  expect(counters.projects).to.equal(before);
});

it('revokes accepted selection followups when a listener replaces the provider', async () => {
  const p = provider(); const replacement = provider();
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${p.source}></lr-trace-tree>`); await ready(el);
  let count = 0;
  el.addEventListener('lr-span-select', () => { count++; el.treeSource = replacement.source; });
  el.shadowRoot!.querySelector<HTMLElement>('[data-source-key]')!.click();
  await waitUntil(() => replacement.counters.projects === 1); await ready(el);
  expect(count).to.equal(1); expect(el.activeSpanId).to.equal(null);
});

it('stops old span descriptors when its id descriptor replaces the source', async () => {
  const el = await fixture<Tree>(html`<lr-trace-tree></lr-trace-tree>`);
  const replacement = provider(); let replaced = false; let laterNameReads = 0; let events = 0;
  el.addEventListener('lr-span-select', () => events++);
  const old = new Proxy<LyraSpan>({ ...row(0).value, id: 'old', name: 'Obsolete row marker' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'id' && !replaced) { replaced = true; el.treeSource = replacement.source; }
      else if (key === 'name' && replaced) laterNameReads++;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const warnings = await captureReentrantUpdateWarning('lr-virtual-list', async () => {
    el.treeSource = { revision: 1, async project() { return { state: 'old', total: 1, summary: { startMs: 100, endMs: 200 },
      rows: { count: 1, keyAt: () => 'old', indexOfKey: () => 0,
        itemAt: () => ({ ...row(0), key: 'old', value: old, position: 1, setSize: 1 }) } }; } };
    await ready(el);
  });
  expect(warnings).to.equal(1);
  expect(replaced).to.equal(true);
  expect(el.shadowRoot!.textContent).not.to.include('Obsolete row marker');
  expect(events).to.equal(0);
  expect(laterNameReads).to.equal(0);
});

it('names a provider row with token and cost metrics only when those columns are enabled, skipping invalid tokens', async () => {
  const value: LyraSpan = { ...row(0).value, tokensIn: 12, tokensOut: -3, costText: '$0.0021' };
  const source: TraceScaleSource = { revision: 1, async project() { return { state: 'one', total: 1,
    summary: { startMs: 100, endMs: 200 }, rows: { count: 1, keyAt: () => 'span0', indexOfKey: () => 0,
      itemAt: () => ({ ...row(0), value, setSize: 1 }) } }; } };
  const el = await fixture<Tree>(html`<lr-trace-tree .treeSource=${source}></lr-trace-tree>`); await ready(el);
  const name = () => el.shadowRoot!.querySelector('[data-source-key="span0"]')!.getAttribute('aria-label') ?? '';
  expect(name()).to.not.contain('Tokens in');
  expect(name()).to.not.contain('$0.0021');

  el.withTokens = true; el.withCost = true;
  await el.updateComplete;
  await waitUntil(() => name().includes('Tokens in: 12'), 'token metric names the row');
  expect(name()).to.contain('Cost: $0.0021');
  expect(name(), 'a negative token count is not announced').to.not.contain('Tokens out');
});
