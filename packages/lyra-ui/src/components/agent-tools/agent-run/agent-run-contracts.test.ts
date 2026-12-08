import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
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
