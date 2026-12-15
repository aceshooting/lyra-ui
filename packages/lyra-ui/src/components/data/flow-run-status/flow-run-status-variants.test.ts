import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-flow-canvas.js';
import '../../lr-flow-minimap.js';
import '../../lr-flow-node.js';
import '../../lr-flow-run-status.js';
import type { LyraFlowRunStatus } from '../../lr-flow-run-status.js';
import type { LyraFlowNode } from '../../lr-flow-node.js';
import type { LyraFlowMinimap } from '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowRunDecorations } from '../../lr-flow-canvas.js';
import { snapshotFlowDecorations } from '../../../internal/flow-model.js';

const SKIPPED = 'rgb(1, 2, 3)';

const paint = (element: Element, selector: string): string[] =>
  [...element.shadowRoot!.querySelectorAll<HTMLElement>(selector)].map((dot) => getComputedStyle(dot).backgroundColor);

describe('host-defined flow status variants', () => {
  it('keeps valid variants and labels and drops unsafe ones at the input boundary', () => {
    const snapshot = snapshotFlowDecorations({
      a: { status: 'success', statusVariant: 'skipped', statusLabel: '  Skipped  ' },
      b: { status: 'error', statusVariant: 'Bad Key', statusLabel: '   ' },
      c: { status: 'pending', statusVariant: 'x);background:red', statusLabel: 'x'.repeat(257) },
      d: { status: 'pending', statusVariant: 'a'.repeat(65) },
      e: { status: 'nope', statusVariant: 'waiting' },
    });
    expect(snapshot['a']).to.deep.equal({ status: 'success', statusVariant: 'skipped', statusLabel: 'Skipped' });
    expect(snapshot['b']).to.deep.equal({ status: 'error' });
    expect(snapshot['c']).to.deep.equal({ status: 'pending' });
    expect(snapshot['d']).to.deep.equal({ status: 'pending' });
    expect(Object.hasOwn(snapshot, 'e')).to.equal(false);
  });

  it('counts each variant as its own labeled, themed chip after the built-in statuses', async () => {
    const el = await fixture<LyraFlowRunStatus>(html`<lr-flow-run-status
      style="--lr-flow-status-skipped-color: ${SKIPPED}"
      .decorations=${{
        a: { status: 'success', statusVariant: 'skipped', statusLabel: 'Skipped' },
        b: { status: 'success', statusVariant: 'skipped', statusLabel: 'Skipped' },
        c: { status: 'running' },
        d: { status: 'pending', statusVariant: 'waiting', statusLabel: 'Waiting' },
      } as FlowRunDecorations}
    ></lr-flow-run-status>`);
    const chips = [...el.shadowRoot!.querySelectorAll('[part="count"]')].map((chip) => chip.textContent!.trim());
    expect(chips).to.deep.equal(['Running: 1', 'Skipped: 2', 'Waiting: 1']);
    expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent).to.contain('2 of 4');
    const dots = paint(el, '.tone-dot');
    expect(dots[1]).to.equal(SKIPPED);
    // An unset variant color falls back to the built-in status color.
    const fallback = await fixture<LyraFlowRunStatus>(html`<lr-flow-run-status
      style="--lr-flow-status-pending-color: rgb(4, 5, 6)"
      .decorations=${{ d: { status: 'pending', statusVariant: 'waiting' } } as FlowRunDecorations}
    ></lr-flow-run-status>`);
    expect(paint(fallback, '.tone-dot')).to.deep.equal(['rgb(4, 5, 6)']);
  });

  it('keeps the built-in chips unchanged without variants', async () => {
    const el = await fixture<LyraFlowRunStatus>(html`<lr-flow-run-status
      .decorations=${{ a: { status: 'error' }, b: { status: 'pending' } } as FlowRunDecorations}
    ></lr-flow-run-status>`);
    const chips = [...el.shadowRoot!.querySelectorAll('[part="count"]')].map((chip) => chip.textContent!.trim());
    expect(chips).to.deep.equal(['Pending: 1', 'Error: 1']);
    expect([...el.shadowRoot!.querySelectorAll('[data-status-variant]')].length).to.equal(0);
  });

  it('announces a variant change under the same status by its label', async () => {
    const el = await fixture<LyraFlowRunStatus>(html`<lr-flow-run-status
      .decorations=${{ a: { status: 'pending' } } as FlowRunDecorations}
    ></lr-flow-run-status>`);
    el.decorations = { a: { status: 'pending', statusVariant: 'waiting', statusLabel: 'Waiting for approval' } };
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').some((text) => text.includes('Waiting for approval')), 'variant transition never announced');
  });

  it('names and paints a variant on lr-flow-node and keeps the built-in name otherwise', async () => {
    const node = await fixture<LyraFlowNode>(html`<lr-flow-node heading="Fetch" status="success"
      status-variant="skipped" status-label="Skipped" style="--lr-flow-status-skipped-color: ${SKIPPED}"></lr-flow-node>`);
    const status = node.shadowRoot!.querySelector<HTMLElement>('[part="status"]')!;
    expect(status.textContent!.trim()).to.equal('Skipped');
    expect(paint(node, '.status-dot')).to.deep.equal([SKIPPED]);
    node.statusVariant = '';
    node.statusLabel = '   ';
    await node.updateComplete;
    expect(node.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('Success');
    expect(node.shadowRoot!.querySelector('[part="status"]')!.hasAttribute('data-status-variant')).to.equal(false);
  });

  it('pushes variants from the canvas into its cards and minimap', async () => {
    const canvas = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas style="width:400px;height:300px; --lr-flow-status-skipped-color: ${SKIPPED}">
      <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
    </lr-flow-canvas>`);
    canvas.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    canvas.decorations = { a: { status: 'success', statusVariant: 'skipped', statusLabel: 'Skipped' } };
    await canvas.updateComplete;
    const card = canvas.shadowRoot!.querySelector<LyraFlowNode>('[data-flow-canvas-default-card]')!;
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('Skipped');
    const minimap = canvas.querySelector<LyraFlowMinimap>('lr-flow-minimap')!;
    await waitUntil(() => minimap.shadowRoot!.querySelector('[part="node"][data-status-variant="skipped"]') !== null, 'minimap variant');
    const rect = minimap.shadowRoot!.querySelector<SVGElement>('[part="node"]')!;
    expect(getComputedStyle(rect).fill).to.equal(SKIPPED);
    // Edges keep the built-in status tone.
    canvas.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }];
    canvas.edges = [{ id: 'e', source: 'a', target: 'b' }];
    canvas.decorations = { e: { status: 'success', statusVariant: 'skipped' } };
    await canvas.updateComplete;
    expect(canvas.shadowRoot!.querySelector('[part="edge"]')!.getAttribute('data-tone')).to.equal('success');
  });
});
