import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-neighbor-list.js';
import '../../lr-virtual-list.js';
import '../../lr-pagination.js';
import type { LyraNeighborList, LyraNeighborRow } from '../../lr-neighbor-list.js';
import type { GraphSource } from '../graph/graph.class.js';

function provider(): GraphSource {
  return { revision: 1, records: { revision: 1,
    query: async () => ({ total: 1, summary: { nodes: 1, edges: 0 }, rows: [
      { key: 'node:current', order: 0, value: { kind: 'node', value: { id: 'current', label: 'Current' } } },
    ] }),
    lookup: async () => [], locate: async () => 0,
  }, scene: () => { throw new Error('no scene'); } };
}

const rows: LyraNeighborRow[] = [
  { relation: 'works_for', direction: 'out', node: { id: 'org', label: 'Acme' } },
  { relation: 'knows', direction: 'in', node: { id: 'p2', label: 'Pierre' } },
  { relation: 'works_for', direction: 'both', node: { id: 'p3', label: 'Irene' } },
];

describe('neighbor-list hardening', () => {
  it('restores source-direction="both" when the attribute is removed and keeps querying', async () => {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list source-direction="out" .graphSource=${provider()}
      .centerKey=${'node:center'}></lr-neighbor-list>`);
    await waitUntil(() => el.sourceTotal === 1, 'the first page loads');
    el.removeAttribute('source-direction');
    expect(el.sourceDirection).to.equal('both');
    await waitUntil(() => el.sourceTotal === 1, 'the default direction queries again');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="source-retry"]') === null).to.equal(true);
    el.setAttribute('source-direction', 'sideways');
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-retry"]') !== null, 'an authored invalid direction still fails visibly');
  });

  it('renders malformed relation and label values as text without throwing', async () => {
    const hostile = Object.create(null) as Record<string, unknown>;
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list group-by-relation .rows=${[
      { relation: hostile, direction: 'out', node: { id: 'a', label: hostile } },
      { relation: undefined, direction: 'in', node: { id: 'b', label: 42 } },
      { relation: 'knows', direction: 'out', node: { id: 'c', label: 'Valid' } },
    ] as unknown as LyraNeighborRow[]}></lr-neighbor-list>`);
    await el.updateComplete;
    const labels = [...el.shadowRoot!.querySelectorAll('[part="node-label"]')].map((button) => button.getAttribute('aria-label') ?? '');
    expect(labels.length).to.equal(3);
    expect(el.shadowRoot!.textContent).not.to.include('undefined');
    expect(el.shadowRoot!.textContent).not.to.include('[object');
    expect(el.shadowRoot!.textContent).to.include('Valid');
    expect(labels.some((label) => label.includes('42'))).to.equal(false);
  });

  it('keeps source pagination focus and blur inside the host', async () => {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list .graphSource=${provider()} .centerKey=${'node:center'}></lr-neighbor-list>`);
    await waitUntil(() => el.sourceTotal === 1);
    await el.updateComplete;
    const pagination = el.shadowRoot!.querySelector('lr-pagination')!;
    const leaked: string[] = [];
    for (const type of ['focus', 'blur']) el.parentElement!.addEventListener(type, () => leaked.push(type));
    for (const type of ['focus', 'blur']) pagination.dispatchEvent(new FocusEvent(type, { bubbles: true, composed: true }));
    expect(leaked).to.deep.equal([]);
  });

  it('renders no template whitespace for relation headers under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-neighbor-list group-by-relation
      .rows=${rows}></lr-neighbor-list></div>`);
    const el = wrapper.querySelector<LyraNeighborList>('lr-neighbor-list')!;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="group-header"]').length).to.equal(2);
    const own = (text: Text): boolean => text.getRootNode() !== el.shadowRoot;
    expect(renderedTemplateWhitespace(el.shadowRoot!, { allow: own })).to.deep.equal([]);
  });

  it('keeps the focus ring on a hovered virtualized row under forced colors', async () => {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list virtualize-at="1" .rows=${rows}></lr-neighbor-list>`);
    const list = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-virtual-list')!;
    await waitUntil(() => list.shadowRoot?.querySelector('[part="node-label"]'), 'virtualized rows render');
    const control = list.shadowRoot!.querySelector<HTMLButtonElement>('[part="node-label"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await focusByKeyboard(control);
      await waitUntil(() => control.matches(':focus-visible'), 'the row has keyboard focus');
      const ring = getComputedStyle(control).outlineWidth;
      await hoverUntilMatched(control, 'pointer did not reach the row');
      expect(getComputedStyle(control).outlineWidth, 'hover does not thin the focus ring').to.equal(ring);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('names a row by its id when the label is blank and a type by its first labelled entry', async () => {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list
      .types=${[{ id: 'org', label: '   ' }, { id: 'org', label: 'Organization' }, { id: 'person', label: 42 }]}
      .rows=${[
        { relation: 'knows', direction: 'out', node: { id: 'blank-label', label: '  ', type: 'org' } },
        { relation: 'knows', direction: 'out', node: { id: 'p2', label: 'Pierre', type: 'person' } },
      ]}></lr-neighbor-list>`);
    const buttons = [...el.shadowRoot!.querySelectorAll('[part="node-label"]')];
    expect(buttons[0]!.getAttribute('aria-label')).to.include('blank-label');
    expect(buttons[0]!.textContent).to.include('blank-label');
    expect(buttons.map(button => button.querySelector('[part="node-meta"]')?.textContent)).to.deep.equal(['Organization', 'person']);
  });
});
