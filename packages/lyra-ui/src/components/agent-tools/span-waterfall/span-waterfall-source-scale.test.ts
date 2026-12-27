import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import {
  createTraceScaleProvider,
  createTraceScaleRow,
  describeTraceSourceScaleContracts,
  settledTraceSourceRow,
  waitForTraceSourceRow,
  type TraceScaleSource,
} from '../../../../test/contracts/trace-source-scale.js';
import type { LyraSpanWaterfall } from './span-waterfall.class.js';
import '../../lr-span-waterfall.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
expectDevWarning('virtual-list-scroll-scaling');

type Waterfall = LyraSpanWaterfall & { treeSource: TraceScaleSource | null | undefined; revealSourceKey(key: string): Promise<boolean> };
const row = createTraceScaleRow;
const provider = createTraceScaleProvider;
const ready = waitForTraceSourceRow;

describeTraceSourceScaleContracts<Waterfall>({
  tagName: 'lr-span-waterfall',
  mutateDisplayWithoutReload: el => {
    el.withoutAxis = true;
  },
  assertFreshSummaryBar: el => {
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.style.getPropertyValue('--_lr-span-waterfall-width')).to.equal('10%');
  },
});

for (const ranged of [false, true]) it(`reaches final million-span ${ranged ? 'ranged' : 'indexed'} row with a stable full-source axis`, async () => {
  const p = provider(ranged); const el = await fixture<Waterfall>(html`<lr-span-waterfall .treeSource=${p.source}></lr-span-waterfall>`); await ready(el);
  const axis = el.shadowRoot!.querySelector('[part="axis"]')!.textContent;
  const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!;
  expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.equal('10%');
  expect(bar.style.getPropertyValue('--_lr-span-waterfall-width')).to.equal('10%');
  expect(await el.revealSourceKey('span500000')).to.equal(true); await ready(el, 'span500000');
  expect(await el.revealSourceKey('span999999')).to.equal(true); await ready(el, 'span999999');
  expect(el.shadowRoot!.querySelector('[part="axis"]')!.textContent).to.equal(axis);
  const { below, mounted } = await settledTraceSourceRow(el, 'span999999');
  expect(below, 'the last row is visible').to.be.at.most(1);
  expect(mounted).to.be.at.most(301); expect(p.counters.reads).to.be.lessThan(1000);
  expect(p.counters.largest).to.be.at.most(100); expect(p.counters.peak).to.be.at.most(2);
  recordScaleMeasurement('lr-span-waterfall', `million generated ${ranged ? 'ranged' : 'indexed'} spans`, {
    reads: p.counters.reads, keyReads: p.counters.keys, rangeReads: p.counters.rangeReads, largestRead: p.counters.largest,
    peakPhysicalReads: p.counters.peak, mountedRows: mounted,
  });
});

it('keeps explicit view overrides and keyboard End on the provider preorder', async () => {
  const p = provider(); const el = await fixture<Waterfall>(html`<lr-span-waterfall .treeSource=${p.source} .viewStartMs=${110} .viewEndMs=${130}></lr-span-waterfall>`); await ready(el);
  const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!;
  expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.equal('0%');
  expect(bar.style.getPropertyValue('--_lr-span-waterfall-width')).to.equal('50%');
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!); await sendKeys({ press: 'End' });
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[data-source-key="span999999"][tabindex="0"]')));
});

it('keeps provider order and one row focus owner while emitting only accepted span selection', async () => {
  const actions: string[] = [];
  const source: TraceScaleSource = { revision: 1, async project(request) {
    actions.push(request.action.type);
    return { state: String(actions.length), total: 2, summary: { startMs: 100, endMs: 200 }, rows: {
      count: 2, keyAt: index => `span${index}`, indexOfKey: (key: string | number) => Number(String(key).slice(4)),
      itemAt: index => ({ ...row(index), setSize: 2, childCount: index === 0 ? 1 : 0,
        value: { ...row(index).value, startMs: index === 0 ? 180 : 110, endMs: index === 0 ? 190 : 120 } }),
    } };
  } };
  const el = await fixture<Waterfall>(html`<lr-span-waterfall aria-label="Trace timeline" .treeSource=${source}></lr-span-waterfall>`); await ready(el);
  expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-source-key]')].map(item => item.dataset['sourceKey'])).to.deep.equal(['span0', 'span1']);
  expect(el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-label')).to.equal('Trace timeline');
  expect(el.shadowRoot!.querySelector('button[part="bar"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"] [tabindex="0"]').length).to.equal(0);
  const events: string[] = []; let toggles = 0;
  el.addEventListener('lr-span-select', event => events.push(event.detail.spanId));
  el.addEventListener('lr-span-toggle', () => toggles++);
  el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="span0"] [part="bar"]')!.click();
  await waitUntil(() => events.length === 1); await ready(el);
  expect(events).to.deep.equal(['span0']); expect(el.activeSpanId).to.equal(null);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="span0"] button')!.click();
  await waitUntil(() => actions.length === 3);
  expect(actions).to.deep.equal(['reset', 'select', 'toggle']); expect(toggles).to.equal(0);
});

it('revokes retained source and legacy bars across provider and mode changes', async () => {
  const el = await fixture<Waterfall>(html`<lr-span-waterfall .spans=${[row(0).value]}></lr-span-waterfall>`);
  const legacy = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="bar"]')!;
  let events = 0; el.addEventListener('lr-span-select', () => events++);
  legacy.click(); expect(events).to.equal(1);
  el.treeSource = provider().source; legacy.click(); expect(events).to.equal(1); await ready(el);
  const old = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!;
  const replacement = provider(); el.treeSource = replacement.source;
  old.click(); await ready(el); await waitUntil(() => replacement.counters.projects === 1);
  old.click(); expect(events).to.equal(1);
  el.treeSource = undefined; await el.updateComplete;
  legacy.click(); old.click(); expect(events).to.equal(1);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="bar"]')!.click(); expect(events).to.equal(2);
});

it('preserves explicit invalid, negative and degenerate window normalization without provider reloads', async () => {
  const p = provider(); const el = await fixture<Waterfall>(html`<lr-span-waterfall .treeSource=${p.source}></lr-span-waterfall>`); await ready(el);
  el.viewStartMs = NaN; el.viewEndMs = NaN; await el.updateComplete;
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.style.getPropertyValue('--_lr-span-waterfall-start')).to.equal('10%');
  el.viewStartMs = -10; el.viewEndMs = 200; await el.updateComplete;
  expect(parseFloat(el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.style.getPropertyValue('--_lr-span-waterfall-start'))).to.be.closeTo(55, 0.000001);
  el.viewStartMs = 300; el.viewEndMs = 100; await el.updateComplete;
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.hidden).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length).to.be.greaterThan(0);
  el.withoutAxis = true; await el.updateComplete; expect(el.shadowRoot!.querySelector('[part="axis"]') === null).to.equal(true);
  expect(p.counters.projects).to.equal(1);
  expect(el.shadowRoot!.innerHTML).not.to.contain('NaN'); expect(el.shadowRoot!.innerHTML).not.to.contain('Infinity');
});

it('keeps bounded finite ticks and geometry for zero, tiny and extreme global extents', async () => {
  for (const summary of [{ startMs: 0, endMs: 0 }, { startMs: 100, endMs: 100 },
    { startMs: 0, endMs: Number.MIN_VALUE }, { startMs: 1e308, endMs: 1.1e308 }, { startMs: Number.MAX_VALUE, endMs: Number.MAX_VALUE }]) {
    const source: TraceScaleSource = { revision: 1, async project() { return { state: 'one', total: 1, summary, rows: {
      count: 1, keyAt: () => 'span0', indexOfKey: () => 0,
      itemAt: () => ({ ...row(0), value: { ...row(0).value, startMs: summary.startMs, endMs: undefined, status: 'running' } }),
    } }; } };
    const el = await fixture<Waterfall>(html`<lr-span-waterfall .treeSource=${source}></lr-span-waterfall>`); await ready(el);
    expect(el.shadowRoot!.querySelectorAll('[part="tick"]').length).to.be.at.most(8);
    expect(el.shadowRoot!.innerHTML).not.to.contain('NaN'); expect(el.shadowRoot!.innerHTML).not.to.contain('Infinity');
  }
});

it('keeps source bars within narrow RTL tracks and uses disabled row metadata', async () => {
  const p = provider(); const el = await fixture<Waterfall>(html`<lr-span-waterfall dir="rtl" style="width:320px" .treeSource=${p.source}></lr-span-waterfall>`); await ready(el);
  const track = el.shadowRoot!.querySelector<HTMLElement>('[part="bar-track"]')!.getBoundingClientRect();
  const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.getBoundingClientRect();
  expect(bar.width).to.be.greaterThan(0); expect(bar.left).to.be.at.least(track.left - 1); expect(bar.right).to.be.at.most(track.right + 1);
  expect(track.width).to.be.at.most(el.getBoundingClientRect().width);
  let projects = 0;
  el.treeSource = { revision: 1, async project() { projects++; return { state: 'disabled', total: 1, summary: { startMs: 100, endMs: 200 }, rows: {
    count: 1, keyAt: () => 'span0', indexOfKey: () => 0, itemAt: () => ({ ...row(0), disabled: true }),
  } }; } };
  await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key]')?.getAttribute('aria-disabled') === 'true');
  el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.click(); expect(projects).to.equal(1);
});

it('refreshes only for source authority changes and never reads the legacy sorted model in provider mode', async () => {
  const p = provider(); const el = await fixture<Waterfall>(html`<lr-span-waterfall .treeSource=${p.source}></lr-span-waterfall>`); await ready(el);
  Object.defineProperty(el, 'spans', { get() { throw new Error('Unused legacy model'); }, configurable: true });
  el.label = 'New label'; el.viewEndMs = 300; await el.updateComplete; expect(p.counters.projects).to.equal(1);
  el.requestUpdate(); await waitUntil(() => p.counters.projects === 2); await ready(el);
  el.treeSource = p.source; await waitUntil(() => p.counters.projects === 3); await ready(el);
  Object.defineProperty(p.source, 'revision', { value: 2 }); el.requestUpdate();
  await waitUntil(() => p.counters.projects === 4); await ready(el);
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('stops span descriptor reads after an ID trap replaces the source', async () => {
  const replacement = provider(); let el: Waterfall; let staleReads = 0; let replaced = false;
  const value = new Proxy(row(0).value, { getOwnPropertyDescriptor(target, key) {
    if (key === 'id' && !replaced) { replaced = true; el.treeSource = replacement.source; }
    else if (replaced) staleReads++;
    return Object.getOwnPropertyDescriptor(target, key);
  } });
  const source: TraceScaleSource = { revision: 1, async project() { return { state: 'old', total: 1,
    summary: { startMs: 100, endMs: 200 }, rows: { count: 1, keyAt: () => 'span0', indexOfKey: () => 0,
      itemAt: () => ({ ...row(0), value }),
    } }; } };
  el = await fixture<Waterfall>(html`<lr-span-waterfall></lr-span-waterfall>`);
  const warnings = await captureReentrantUpdateWarning('lr-virtual-list', async () => {
    el.treeSource = source;
    await waitUntil(() => replaced); await ready(el);
  });
  expect(warnings).to.equal(1);
  expect(staleReads).to.equal(0);
});

it('replays a reveal requested before the first source render and drops a replaced source reveal', async () => {
  const el = await fixture<Waterfall>(html`<lr-span-waterfall></lr-span-waterfall>`);
  const obsolete = provider();
  const current = provider();
  el.treeSource = obsolete.source;
  const stale = el.revealSourceKey('span500000');
  el.treeSource = current.source;
  const wanted = el.revealSourceKey('span999999');
  expect(await stale).to.equal(false);
  expect(await wanted).to.equal(true);
  await ready(el, 'span999999');
  expect(obsolete.counters.projects).to.equal(0);
  expect(el.shadowRoot!.querySelector('[data-source-key="span999999"]')?.getAttribute('tabindex')).to.equal('0');
});
