import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { SLOT_PRESENCE_UNRESOLVED } from '../../../internal/lyra-element.js';
import '../../lr-agent-run.js';
import type { LyraAgentRun } from '../../lr-agent-run.js';

it('keeps focus on the counterpart action when Cancel is replaced by Retry', async () => {
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run .run=${{ id: 'r', status: { kind: 'running' }, startedAt: Date.now(), steps: [] }}></lr-agent-run>`);
  const cancel = el.shadowRoot!.querySelector('[part="cancel-button"]') as HTMLElement;
  await focusByKeyboard(cancel);
  el.run = { id: 'r', status: { kind: 'error' }, startedAt: Date.now(), endedAt: Date.now(), steps: [] };
  await el.updateComplete;
  const retry = el.shadowRoot!.querySelector('[part="retry-button"]');
  expect(retry !== null).to.equal(true);
  expect(el.shadowRoot!.activeElement === retry).to.equal(true);
});

it('contains toggles from its fallback tasks', async () => {
  const steps = [{ id: 's1', kind: 'tool', label: 'One', status: { kind: 'running' } }, { id: 's2', kind: 'tool', label: 'Two', status: { kind: 'pending' } }];
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run .run=${{ id: 'r', status: { kind: 'running' }, startedAt: Date.now(), steps }}></lr-agent-run>`);
  const list = el.shadowRoot!.querySelector('lr-task-list')!;
  let toggles = 0;
  el.addEventListener('lr-toggle-request', () => toggles++);
  el.addEventListener('lr-toggle', () => toggles++);
  list.shadowRoot!.querySelector<HTMLElement>('button[part="header"]')!.click();
  expect(toggles).to.equal(0);
});

it('reuses mapped task items until a displayed step changes', async () => {
  const step = { id: 's1', kind: 'tool', label: 'One', status: { kind: 'running', message: 'Working' } };
  const run = { id: 'r', status: { kind: 'running' }, startedAt: Date.now(), steps: [step] };
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run .run=${run}></lr-agent-run>`);
  const list = el.shadowRoot!.querySelector('lr-task-list')!;
  const items = list.items;
  el.run = { ...run, steps: [{ ...step }] };
  await el.updateComplete;
  expect(list.items === items).to.equal(true);
  const replacement = { ...step };
  for (const update of [{ id: 's2' }, { label: 'Two' }, { status: { kind: 'done', message: 'Working' } }, { status: { kind: 'done', message: 'Finished' } }]) {
    Object.assign(replacement, update);
    const previous = list.items;
    el.run = { ...run, steps: [{ ...replacement }] };
    await el.updateComplete;
    expect(list.items !== previous).to.equal(true);
  }
  expect(list.items[0]).to.deep.equal({ id: 's2', label: 'Two', status: 'success', detail: 'Finished' });
});

it('keeps focus on the remaining content when the final action disappears', async () => {
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run .run=${{ id: 'r', status: { kind: 'running' }, startedAt: 0, steps: [] }}></lr-agent-run>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="cancel-button"]')!);
  el.run = { ...el.run!, status: { kind: 'done' } };
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('status');
});

it('ignores inherited prototype members when looking up status labels, tones and step states', async () => {
  const steps = [{ id: 's1', kind: 'tool', label: 'One', status: { kind: 'toString' } }];
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run
    .run=${{ id: 'r', status: { kind: 'constructor' }, startedAt: 1, endedAt: 2, steps }}
    .statusLabels=${{ custom: 'Custom' }}
    .statusVariants=${{ custom: 'warning' }}
  ></lr-agent-run>`);
  const badge = el.shadowRoot!.querySelector('[part="status-badge"]')!;
  expect(badge.textContent?.trim()).to.equal('Constructor');
  expect(badge.getAttribute('variant')).to.equal('neutral');
  const list = el.shadowRoot!.querySelector('lr-task-list')!;
  expect(list.items.map((item) => item.status)).to.deep.equal(['pending']);
  el.run = { id: 'r', status: { kind: 'custom' }, startedAt: 1, endedAt: 2, steps: [] };
  await el.updateComplete;
  expect(badge.textContent?.trim()).to.equal('Custom');
  expect(badge.getAttribute('variant')).to.equal('warning');
});

it('syncs late light-DOM slots synchronously when run transitions from null to populated', async () => {
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run></lr-agent-run>`);
  const header = document.createElement('span');
  header.slot = 'header';
  header.textContent = 'Custom header';
  const output = document.createElement('p');
  output.slot = 'output';
  output.textContent = 'Result body';
  el.append(header, output);
  el.renderRoot.addEventListener('slotchange', (event) => event.stopImmediatePropagation(), { capture: true });
  el.run = { id: 'r-late', status: { kind: 'done' }, steps: [] };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="status"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!.hidden).to.equal(false);
});

it('renders localized noData for non-finite metric numbers and empty text for nullish values', async () => {
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run
    .run=${{ id: 'r-metrics', status: { kind: 'done' }, steps: [] }}
    .metrics=${[
      { id: 'nan', label: 'NaN', value: Number.NaN },
      { id: 'inf', label: 'Inf', value: Number.POSITIVE_INFINITY },
      { id: 'nil', label: 'Null', value: null as unknown as string },
      { id: 'undef', label: 'Undef', value: undefined as unknown as string },
    ]}
  ></lr-agent-run>`);
  const values = [...el.shadowRoot!.querySelectorAll('[part="metric-value"]')].map((node) => node.textContent);
  expect(values).to.deep.equal(['No data', 'No data', '', '']);
});

it('wraps header actions and keeps status bounded inside a 320px container', async () => {
  const wrap = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px">
      <lr-agent-run .run=${{ id: 'r-narrow', status: { kind: 'running', message: 'LongStatusMessage'.repeat(10) }, startedAt: 1, steps: [] }}>
        <button slot="actions" type="button">Secondary action one</button>
        <button slot="actions" type="button">Secondary action two</button>
      </lr-agent-run>
    </div>
  `);
  const el = wrap.querySelector<LyraAgentRun>('lr-agent-run')!;
  await el.updateComplete;
  const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  const status = el.shadowRoot!.querySelector<HTMLElement>('[part="status"]')!;
  expect(getComputedStyle(actions).flexWrap).to.equal('wrap');
  expect(status.scrollWidth).to.be.at.most(Math.ceil(status.getBoundingClientRect().width) + 1);
});

it('resyncs summary and actions slot presence when a custom header slot is removed', async () => {
  const el = await fixture<LyraAgentRun>(html`
    <lr-agent-run .run=${{ id: 'r-slot', status: { kind: 'done' }, model: 'gpt-5', steps: [] }}>
      <span slot="summary">Custom summary</span>
      <button slot="actions" type="button">Extra</button>
    </lr-agent-run>
  `);
  expect(el.shadowRoot!.querySelector('[part="model"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!.hidden).to.equal(false);

  const customHeader = document.createElement('div');
  customHeader.slot = 'header';
  customHeader.textContent = 'Custom header';
  el.append(customHeader);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="summary"]') === null, 'custom header hides built-in summary');

  el.querySelector('[slot="summary"]')!.remove();
  el.querySelector('[slot="actions"]')!.remove();
  customHeader.remove();
  await waitUntil(() => el.shadowRoot!.querySelector('[part="model"]')?.textContent === 'gpt-5', 'built-in summary returns after header removal');
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!.hidden).to.equal(true);
});

it('validates statusVariants overrides and omits non-finite static elapsed spans', async () => {
  const el = await fixture<LyraAgentRun>(html`
    <lr-agent-run
      .run=${{ id: 'r-var', status: { kind: 'running' }, steps: [] }}
      .statusVariants=${{ running: 'primary' }}
    ></lr-agent-run>
  `);
  const badge = (): Element => el.shadowRoot!.querySelector('[part="status-badge"]')!;
  expect(badge().getAttribute('variant')).to.equal('primary');

  el.statusVariants = { running: '' as 'neutral' };
  await el.updateComplete;
  expect(badge().getAttribute('variant')).to.equal('brand');

  el.statusVariants = { running: 'bogus' as 'neutral' };
  await el.updateComplete;
  expect(badge().getAttribute('variant')).to.equal('brand');

  el.run = { id: 'r-overflow', status: { kind: 'done' }, startedAt: -Number.MAX_VALUE, endedAt: Number.MAX_VALUE, steps: [] };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="elapsed-static"]') === null).to.equal(true);
});

it('normalizes negative zero metric values while preserving bigint formatting', async () => {
  const el = await fixture<LyraAgentRun>(html`
    <lr-agent-run
      locale="en-US"
      .run=${{ id: 'r-neg-zero', status: { kind: 'done' }, steps: [] }}
      .metrics=${[
        { id: 'plain', label: 'Plain', value: -0 },
        { id: 'fixed', label: 'Fixed', value: -0, format: { minimumFractionDigits: 1 } },
        { id: 'big', label: 'Big', value: 42n },
      ]}
    ></lr-agent-run>
  `);
  const values = [...el.shadowRoot!.querySelectorAll('[part="metric-value"]')].map((node) => node.textContent);
  expect(values).to.deep.equal(['0', '0.0', '42']);
});

it('applies --lr-font-size-sm to cancel and retry buttons over shared action styles', async () => {
  const el = await fixture<LyraAgentRun>(html`
    <lr-agent-run
      style="font-size: 20px; --lr-font-size-sm: 13px"
      .run=${{ id: 'r-font', status: { kind: 'running' }, startedAt: 1, steps: [] }}
    ></lr-agent-run>
  `);
  const cancel = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cancel-button"]')!;
  expect(getComputedStyle(cancel).fontSize).to.equal('13px');

  el.run = { id: 'r-font', status: { kind: 'error' }, startedAt: 1, endedAt: 2, steps: [] };
  await el.updateComplete;
  const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
  expect(getComputedStyle(retry).fontSize).to.equal('13px');
});

it('paints a primary metric with the brand metric color', async () => {
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run
    style="--lr-agent-run-metric-brand-color: rgb(1, 2, 3)"
    .run=${{ id: 'r-variant', status: { kind: 'done' }, steps: [] }}
    .metrics=${[
      { id: 'primary', label: 'Primary', value: 1, variant: 'primary' },
      { id: 'brand', label: 'Brand', value: 2, variant: 'brand' },
      { id: 'plain', label: 'Plain', value: 3 },
    ]}
  ></lr-agent-run>`);
  const colors = [...el.shadowRoot!.querySelectorAll('[part="metric-value"]')].map((node) => getComputedStyle(node).color);
  expect(colors.slice(0, 2)).to.deep.equal(['rgb(1, 2, 3)', 'rgb(1, 2, 3)']);
  expect(colors[2]).to.not.equal('rgb(1, 2, 3)');
});

it('keeps summary, actions, and body slot wrappers unhidden during SSR/hydration until slot presence resolves', async () => {
  const el = await fixture<LyraAgentRun>(html`
    <lr-agent-run .run=${{ id: 'r-ssr', status: { kind: 'done' }, steps: [] }}></lr-agent-run>
  `);
  const summary = () => el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
  const actions = () => el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  const body = () => el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

  // Once hydrated with no slotted content, empty slot wrappers stay hidden.
  expect(summary().hidden).to.equal(true);
  expect(actions().hidden).to.equal(true);
  expect(body().hidden).to.equal(true);

  // While slot presence is unresolved (static SSR or hydrating first render), named slot wrappers remain visible.
  Object.defineProperty(el, SLOT_PRESENCE_UNRESOLVED, { configurable: true, value: () => true });
  try {
    el.requestUpdate();
    await el.updateComplete;
    expect(summary().hidden, 'summary stays unhidden on SSR').to.equal(false);
    expect(actions().hidden, 'actions stays unhidden on SSR').to.equal(false);
    expect(body().hidden, 'body stays unhidden on SSR').to.equal(false);
  } finally {
    delete (el as unknown as Record<symbol, unknown>)[SLOT_PRESENCE_UNRESOLVED];
  }

  el.requestUpdate();
  await el.updateComplete;
  expect(summary().hidden, 'summary hides after hydration resolves').to.equal(true);
  expect(actions().hidden, 'actions hides after hydration resolves').to.equal(true);
  expect(body().hidden, 'body hides after hydration resolves').to.equal(true);
});
