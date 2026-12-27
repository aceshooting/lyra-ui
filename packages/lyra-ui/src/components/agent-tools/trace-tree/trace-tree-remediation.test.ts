import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { normalizeLyraSpans, type LyraSpan, type LyraTraceTree } from '../../lr-trace-tree.js';
import '../../lr-span-waterfall.js';
import '../../lr-agent-trace.js';
import type { LyraSpanWaterfall } from '../../lr-span-waterfall.js';
import type { LyraAgentTrace } from '../../lr-agent-trace.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const spans: LyraSpan[] = [
  { id: ' \t\n', name: 'Blank identity', kind: 'tool', startMs: 0, endMs: 1, status: 'success' },
  { id: '\u00a0', name: 'Unicode blank identity', kind: 'tool', startMs: 0, endMs: 1, status: 'success' },
  { id: ' business ', name: 'Retained identity', kind: 'tool', startMs: 0, endMs: 1, status: 'success' },
  { id: ' business ', name: 'Duplicate identity', kind: 'tool', startMs: 0, endMs: 1, status: 'success' },
];

it('omits blank span ids through the public normalizer without trimming admitted business identities', () => {
  const result = normalizeLyraSpans(spans);
  expect(result.spans.map((span) => span.id)).to.deep.equal([' business ']);
  expect(result.spans[0]!.name).to.equal('Retained identity');
  expect([...result.byId.keys()]).to.deep.equal([' business ']);
});

it('uses the same nonblank projection in trace-tree', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${spans}></lr-trace-tree>`);
  expect([...el.shadowRoot!.querySelectorAll('[part="row"]')].map((row) => row.getAttribute('data-id'))).to.deep.equal([' business ']);
});

it('uses the same nonblank projection in span-waterfall', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${spans}></lr-span-waterfall>`);
  expect([...el.shadowRoot!.querySelectorAll('[part="bar"]')].map((row) => row.getAttribute('data-id'))).to.deep.equal([' business ']);
});

it('uses the same nonblank projection through the composed agent-trace tree', async () => {
  const el = await fixture<LyraAgentTrace>(html`<lr-agent-trace .spans=${spans}></lr-agent-trace>`);
  const tree = el.shadowRoot!.querySelector<LyraTraceTree>('lr-trace-tree')!;
  await tree.updateComplete;
  expect([...tree.shadowRoot!.querySelectorAll('[part="row"]')].map((row) => row.getAttribute('data-id'))).to.deep.equal([' business ']);
});

it('ignores modified and composing keys on the tree without cancelling them', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${[
    { id: 'root', name: 'Root', kind: 'agent', startMs: 0, endMs: 10, status: 'success' },
    { id: 'child', name: 'Child', kind: 'tool', startMs: 1, endMs: 5, status: 'success' },
  ]}></lr-trace-tree>`);
  const tree = el.shadowRoot!.querySelector('[role="tree"]') as HTMLElement;
  for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true, ...init });
    tree.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
  }
  const plain = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
  tree.dispatchEvent(plain);
  expect(plain.defaultPrevented).to.equal(true);
});

it('paints the active row and bar track with system-colour edges under forced colors', async () => {
  try {
    await setForcedColors('active');
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree active-span-id="a" style="--lr-trace-tree-running-color: transparent; --lr-trace-tree-running-stripe-bg: transparent" .spans=${[
      { id: 'a', name: 'A', kind: 'agent', startMs: 0, endMs: 10, status: 'success' },
      { id: 'b', name: 'B', kind: 'tool', startMs: 2, status: 'running' },
    ]}></lr-trace-tree>`);
    const row = el.shadowRoot!.querySelector('[part="row"][data-active]') as HTMLElement;
    const track = el.shadowRoot!.querySelector('[part="bar-track"]') as HTMLElement;
    expect(getComputedStyle(row).outlineStyle).to.equal('solid');
    expect(getComputedStyle(track).outlineStyle).to.equal('solid');
    const fill = track.querySelector('[part="bar"]')!;
    expect(getComputedStyle(fill).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(fill).backgroundColor).to.not.equal(getComputedStyle(track).backgroundColor);
    const running = el.shadowRoot!.querySelector('[part="bar"][data-status="running"]')!;
    const stripes = getComputedStyle(running).backgroundImage;
    expect(stripes).to.include('repeating-linear-gradient');
    expect(stripes).not.to.match(/transparent|rgba\(0, 0, 0, 0\)/);
  } finally {
    await setForcedColors('none');
  }
});

const insetFocusRing = (el: HTMLElement): boolean => {
  const style = getComputedStyle(el);
  return parseFloat(style.outlineOffset) <= -parseFloat(style.outlineWidth);
};

it('draws the row toggle focus ring inside the scrolling base', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${[
    { id: 'root', name: 'Root', kind: 'agent', startMs: 0, endMs: 10, status: 'success' },
    { id: 'child', parentId: 'root', name: 'Child', kind: 'tool', startMs: 1, endMs: 5, status: 'success' },
  ]}></lr-trace-tree>`);
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]:not([hidden])') as HTMLElement;
  await focusByKeyboard(toggle);
  expect(insetFocusRing(toggle)).to.equal(true);
});

it('keeps a near-zero span visible and drops metric tracks that are switched off', async () => {
  const data: LyraSpan[] = [
    { id: 'long', name: 'Long', kind: 'llm', startMs: 0, endMs: 10_000, status: 'success' },
    { id: 'blip', name: 'Blip', kind: 'tool', startMs: 5_000, endMs: 5_000, status: 'success' },
  ];
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree style="inline-size: 900px" .spans=${data}></lr-trace-tree>`);
  const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="row"][data-id="blip"] [part="bar"]')!;
  expect(bar.getBoundingClientRect().width >= 1.5).to.equal(true);
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
  const tracks = () => getComputedStyle(row.parentElement!).gridTemplateColumns.split(' ').length;
  // Empty detail column collapses so name reclaims the width.
  expect(tracks()).to.equal(6);
  const duration = row.querySelector<HTMLElement>('[part="duration"]')!.getBoundingClientRect();
  const rowEnd = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
  expect(Math.abs(rowEnd - duration.right) < 1).to.equal(true);
  el.withTokens = true;
  el.withCost = true;
  await el.updateComplete;
  expect(tracks()).to.equal(9);
  const durations = [...el.shadowRoot!.querySelectorAll('.col-duration, [part="duration"]')];
  expect(durations).to.have.length(3);
  const edges = durations.map(cell => cell.getBoundingClientRect().left);
  expect(edges[1]).to.be.closeTo(edges[0]!, 1);
  expect(edges[2]).to.be.closeTo(edges[0]!, 1);

  el.spans = [
    { ...data[0]!, detail: 'model details' },
    data[1]!,
  ];
  await el.updateComplete;
  expect(tracks()).to.equal(10);
});

it('uses the host accessible name on its inner region', async () => {
  const el = await fixture(html`<lr-trace-tree aria-label="Run history" label="Visible"></lr-trace-tree>`);
  expect(el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-label')).to.equal('Run history');
});

it('applies card and plain frames and reflects compact density', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<boolean>; frame: string; size: string }>(html`<lr-trace-tree></lr-trace-tree>`);
  el.frame = 'card';
  el.size = 's';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.getAttribute('size')).to.equal('s');
  expect(getComputedStyle(base).borderTopStyle).to.equal('solid');
  el.frame = 'plain';
  await el.updateComplete;
  expect(getComputedStyle(base).borderTopWidth).to.equal('0px');
});

it('uses the themed row hover color', async () => {
  const el = await fixture(html`<lr-trace-tree .spans=${spans} style="--lr-trace-tree-row-hover-bg: rgb(5, 10, 15)"></lr-trace-tree>`);
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
  try {
    await hoverUntilMatched(target, 'row hover');
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(5, 10, 15)', 'themed row hover color settles');
    expect(getComputedStyle(target).backgroundColor).to.equal('rgb(5, 10, 15)');
  } finally { await resetMouse(); }
});

it('keeps the shortest span inside the timeline at its final timestamp in both directions', async () => {
  const spans: LyraSpan[] = [
    { id: 'range', name: 'Range', kind: 'tool', status: 'success', startMs: 0, endMs: 100 },
    { id: 'end', name: 'End', kind: 'tool', status: 'success', startMs: 100, endMs: 100 },
  ];
  for (const dir of ['ltr', 'rtl']) {
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree dir=${dir} style="inline-size: 900px" .spans=${spans}></lr-trace-tree>`);
    const track = el.shadowRoot!.querySelector('[data-id="end"] [part="bar-track"]')!;
    const bar = track.firstElementChild!.getBoundingClientRect();
    const bounds = track.getBoundingClientRect();
    expect(bar.width).to.be.at.least(2);
    expect(bar.left).to.be.at.least(bounds.left - 0.1);
    expect(bar.right).to.be.at.most(bounds.right + 0.1);
  }
});

it('expands the path to a newly active descendant while keeping row selection usable', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${[
    { id: 'root', name: 'Root', kind: 'agent', startMs: 0, endMs: 10, status: 'success' },
    { id: 'parent', parentId: 'root', name: 'Parent', kind: 'tool', startMs: 1, endMs: 6, status: 'success' },
    { id: 'leaf', parentId: 'parent', name: 'Leaf', kind: 'tool', startMs: 2, endMs: 5, status: 'success' },
    { id: 'other', name: 'Other', kind: 'agent', startMs: 10, endMs: 20, status: 'success' },
  ]}></lr-trace-tree>`);
  const keyStop = () => el.shadowRoot!.querySelector<HTMLElement>('[part="row"][tabindex="0"]')!;
  el.collapseAll();
  el.activeSpanId = 'other';
  await el.updateComplete;
  expect(keyStop().dataset['id']).to.equal('other');
  el.activeSpanId = 'leaf';
  await el.updateComplete;
  expect(keyStop().dataset['id']).to.equal('leaf');
  for (const id of ['root', 'parent']) {
    expect(el.shadowRoot!.querySelector(`[data-id="${id}"]`)?.getAttribute('aria-expanded')).to.equal('true');
  }
  const selected: string[] = [];
  el.addEventListener('lr-span-select', event => selected.push(event.detail.spanId));
  keyStop().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(selected).to.deep.equal(['leaf']);
});

it('uses the exact span id for scrolling even after adoption into a document without a window', async () => {
  const id = 'trace["quoted"]';
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${[
    { id, name: 'Quoted id', kind: 'tool', startMs: 0, endMs: 4, status: 'success' },
  ]}></lr-trace-tree>`);
  const owner = document.implementation.createHTMLDocument();
  owner.body.append(el);
  try {
    expect(el.ownerDocument.defaultView).to.equal(null);
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    const calls: Array<ScrollIntoViewOptions | boolean | undefined> = [];
    row.scrollIntoView = options => { calls.push(options); };
    el.activeSpanId = id;
    await el.updateComplete;
    expect(calls).to.deep.equal([{ block: 'nearest', behavior: 'instant' }]);
    expect(row.dataset['id']).to.equal(id);
  } finally { el.remove(); }
});

it('restores legacy row activation after disconnect and reconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-trace-tree .spans=${[
      { id: 'tool', name: 'Search', kind: 'tool', startMs: 0, endMs: 4, status: 'success' },
    ]}></lr-trace-tree></div>
  `);
  const el = wrapper.querySelector('lr-trace-tree')!;
  const row = () => el.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
  const selected: string[] = [];
  el.addEventListener('lr-span-select', event => selected.push(event.detail.spanId));
  row().click();
  expect(selected).to.deep.equal(['tool']);
  el.remove();
  row().click();
  expect(selected).to.deep.equal(['tool']);
  wrapper.append(el);
  await el.updateComplete;
  row().click();
  expect(selected).to.deep.equal(['tool', 'tool']);
});

it('keeps a tabbable row and prunes dropped collapsed ids when maxNodes shrinks', async () => {
  const spans = Array.from({ length: 5 }, (_, index) => ({
    id: `s${index}`,
    name: `Span ${index}`,
    kind: 'tool' as const,
    startMs: index * 10,
    endMs: index * 10 + 5,
    status: 'success' as const,
  }));
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${spans}></lr-trace-tree>`);
  const lastRow = el.shadowRoot!.querySelector<HTMLElement>('[data-id="s4"]')!;
  lastRow.dispatchEvent(new FocusEvent('focus'));
  await el.updateComplete;
  expect(lastRow.getAttribute('tabindex')).to.equal('0');

  el.maxNodes = 2;
  await el.updateComplete;
  const tabbable = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"][tabindex="0"]');
  expect(tabbable.length).to.equal(1);
  expect(tabbable[0]!.dataset['id']).to.equal('s0');
});

it('applies active-row foreground contrast to unknown status labels', async () => {
  const el = await fixture<LyraTraceTree>(html`
    <lr-trace-tree
      active-span-id="u1"
      style="--lr-trace-tree-row-active-color: rgb(11, 22, 33)"
      .spans=${[{
        id: 'u1',
        name: 'Mystery',
        kind: 'other',
        status: 'mystery' as unknown as 'unknown',
        startMs: 0,
        endMs: 5,
      }]}
    ></lr-trace-tree>
  `);
  const statusEl = el.shadowRoot!.querySelector<HTMLElement>('[part="status-text"][data-status="unknown"]')!;
  expect(getComputedStyle(statusEl).color).to.equal('rgb(11, 22, 33)');
});

it('descends into the first child when pressing the expand key with no prior focusedId', async () => {
  const el = await fixture<LyraTraceTree>(html`
    <lr-trace-tree .spans=${[
      { id: 'root', name: 'Root', kind: 'agent', startMs: 0, endMs: 20, status: 'success' },
      { id: 'child', parentId: 'root', name: 'Child', kind: 'tool', startMs: 5, endMs: 10, status: 'success' },
    ]}></lr-trace-tree>
  `);
  (el as unknown as { focusedId: string | null }).focusedId = null;
  const tree = el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!;
  tree.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  await el.updateComplete;
  const tabbable = el.shadowRoot!.querySelector<HTMLElement>('[part="row"][tabindex="0"]')!;
  expect(tabbable.dataset['id']).to.equal('child');
});

it('breaks self-loops, multi-node cycles, and chains into cycles while preserving deep acyclic chains', async () => {
  const deep = Array.from({ length: 40 }, (_, index) => ({
    id: `d${index}`,
    ...(index > 0 ? { parentId: `d${index - 1}` } : {}),
    name: `Depth ${index}`,
    kind: 'tool' as const,
    startMs: index,
    endMs: index + 1,
    status: 'success' as const,
  }));
  const cyclic = [
    { id: 'self', parentId: 'self', name: 'Self', kind: 'tool' as const, startMs: 100, endMs: 101, status: 'success' as const },
    { id: 'c1', parentId: 'c2', name: 'C1', kind: 'tool' as const, startMs: 102, endMs: 103, status: 'success' as const },
    { id: 'c2', parentId: 'c1', name: 'C2', kind: 'tool' as const, startMs: 104, endMs: 105, status: 'success' as const },
    { id: 'tail', parentId: 'c1', name: 'Tail', kind: 'tool' as const, startMs: 106, endMs: 107, status: 'success' as const },
  ];
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${[...deep, ...cyclic]}></lr-trace-tree>`);
  for (const id of ['self', 'c1', 'c2', 'tail']) {
    expect(el.shadowRoot!.querySelector(`[data-id="${id}"]`)!.getAttribute('aria-level')).to.equal('1');
  }
  expect(el.shadowRoot!.querySelector('[data-id="d39"]')!.getAttribute('aria-level')).to.equal('40');
});

it('collapses the detail column when all visible spans have empty detail and lets name reclaim the width', async () => {
  const longName = 'agent.orchestrator.retrieve_and_synthesize_long_span_identifier_v2';
  const withoutDetail: LyraSpan[] = [
    { id: 'a', name: longName, kind: 'agent', startMs: 0, endMs: 120, status: 'success' },
    { id: 'b', parentId: 'a', name: 'tool.lookup', detail: '   ', kind: 'tool', startMs: 10, endMs: 80, status: 'success' },
  ];
  const withDetail: LyraSpan[] = [
    withoutDetail[0]!,
    { ...withoutDetail[1]!, detail: 'secondary info' },
  ];
  const el = await fixture<LyraTraceTree>(
    html`<lr-trace-tree style="display: block; inline-size: 720px" .spans=${withoutDetail}></lr-trace-tree>`,
  );
  const nameEl = () => el.shadowRoot!.querySelector<HTMLElement>('[data-id="a"] [part="name"]')!;
  const baseEl = () => el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(baseEl().hasAttribute('data-empty-detail')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="detail"]') === null).to.equal(true);
  const reclaimedWidth = nameEl().getBoundingClientRect().width;

  el.spans = withDetail;
  await el.updateComplete;
  expect(baseEl().hasAttribute('data-empty-detail')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="detail"]') !== null).to.equal(true);
  const sharedWidth = nameEl().getBoundingClientRect().width;
  expect(reclaimedWidth).to.be.greaterThan(sharedWidth + 100);
});

it('wraps long span names automatically in narrow containers and honors --lr-trace-tree-name-white-space', async () => {
  const longName = 'agent_orchestrator_step_with_a_very_long_descriptive_name_for_narrow_screens';
  const host = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 360px">
      <lr-trace-tree .spans=${[
        { id: 'n1', name: longName, kind: 'agent', startMs: 0, endMs: 50, status: 'success' },
      ]}></lr-trace-tree>
    </div>
  `);
  const el = host.querySelector<LyraTraceTree>('lr-trace-tree')!;
  const name = el.shadowRoot!.querySelector<HTMLElement>('[part="name"]')!;
  expect(getComputedStyle(name).whiteSpace).to.equal('normal');
  const wrappedHeight = name.getBoundingClientRect().height;

  el.style.setProperty('--lr-trace-tree-name-white-space', 'nowrap');
  expect(getComputedStyle(name).whiteSpace).to.equal('nowrap');
  expect(name.getBoundingClientRect().height).to.be.lessThan(wrappedHeight);

  el.style.removeProperty('--lr-trace-tree-name-white-space');
  host.style.inlineSize = '720px';
  expect(getComputedStyle(name).whiteSpace).to.equal('nowrap');
  el.style.setProperty('--lr-trace-tree-name-white-space', 'normal');
  expect(getComputedStyle(name).whiteSpace).to.equal('normal');
});

it('virtualizes legacy traces past 1000 rows while revealing deep active spans and passing axe', async () => {
  const large: LyraSpan[] = Array.from({ length: 1500 }, (_, i) => ({
    id: `sp-${i}`,
    parentId: i === 0 ? undefined : 'sp-0',
    name: `Span ${i}`,
    kind: 'tool',
    startMs: i * 2,
    endMs: i * 2 + 10,
    status: 'success',
  }));
  const el = await fixture<LyraTraceTree>(html`
    <lr-trace-tree
      style="display: block; max-block-size: 360px; overflow: auto"
      max-nodes="5000"
      .spans=${large}
    ></lr-trace-tree>
  `);
  const mounted = el.shadowRoot!.querySelectorAll('[part="row"]');
  expect(mounted.length).to.be.greaterThan(5);
  expect(mounted.length).to.be.lessThan(80);
  expect(el.shadowRoot!.querySelectorAll('[part="row"][tabindex="0"]').length).to.equal(1);

  el.activeSpanId = 'sp-1499';
  await el.updateComplete;
  const active = el.shadowRoot!.querySelector<HTMLElement>('[data-id="sp-1499"]');
  expect(active !== null).to.equal(true);
  expect(active!.getAttribute('aria-current')).to.equal('true');
  expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.lessThan(80);

  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
});

it('answers status and active-row tokens set through a part', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>
      .tokens::part(status-text) { --lr-trace-tree-pending-color: rgb(1, 2, 3); }
      .tokens::part(row) { --lr-trace-tree-row-active-bg: rgb(4, 5, 6); }
    </style>
    <lr-trace-tree class="tokens" active-span-id="a" .spans=${[
      { id: 'a', name: 'Active', kind: 'tool', status: 'success', startMs: 0, endMs: 5 },
      { id: 'b', name: 'Waiting', kind: 'tool', status: 'pending', startMs: 0, endMs: 5 },
    ]}></lr-trace-tree>
  </div>`);
  const el = wrapper.querySelector<LyraTraceTree>('lr-trace-tree')!;
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="status-text"][data-status="pending"]')!).color).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="row"][data-id="a"]')!).backgroundColor).to.equal('rgb(4, 5, 6)');
});
