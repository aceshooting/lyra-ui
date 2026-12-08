import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createCatalog, initialCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import { LyraGenDevtoolsElement } from '../../src/devtools.js';
import type { LyraGenSettled, LyraGenStateChange } from '../../src/gen-view.class.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';

void LyraGenViewElement;
void LyraGenDevtoolsElement;
const view = (catalog: LyraGenCatalog, root: LyraGenNode, revision = 0, surfaceId = 'hardening'): LyraGenView => ({ version: '1', surfaceId, revision, catalog: { id: catalog.id, version: catalog.version }, root });
const node = (element: LyraGenViewElement, id: string): HTMLElement => element.shadowRoot!.querySelector<HTMLElement>(`[data-gen-id="${id}"]`)!;
async function mounted(catalog: LyraGenCatalog, root: LyraGenNode, liveData?: unknown): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${liveData} .document=${view(catalog, root)}></lr-gen-view>`);
  await waitUntil(() => element.status === 'ready', 'Generated view ready', { timeout: 10000 });
  return element;
}
/** Resolves with the settled detail, or `'pending'` when nothing settles within the window. */
function settledWithin(promise: Promise<LyraGenSettled>): Promise<LyraGenSettled | 'pending'> {
  // wait-reason: a hanging promise must fail the assertion quickly instead of timing out the test.
  return Promise.race([promise, new Promise<'pending'>(resolve => { setTimeout(() => resolve('pending'), 500); })]);
}

describe('lr-gen-view hardening', () => {
  it('hides a condition-hidden flex container and shows it again once a revision drops the condition', async () => {
    const hiddenRow: LyraGenNode = { id: 'row', type: 'row', visible: { source: 'live', pointer: '/show', op: 'truthy' }, children: [{ id: 't', type: 'text', text: 'Hidden' }] };
    const hiddenStack: LyraGenNode = { id: 'inner', type: 'stack', visible: { source: 'live', pointer: '/show', op: 'truthy' }, children: [{ id: 'u', type: 'text', text: 'Hidden' }] };
    const element = await mounted(initialCatalog, { id: 'root', type: 'stack', children: [hiddenRow, hiddenStack] });
    expect([getComputedStyle(node(element, 'row')).display, getComputedStyle(node(element, 'inner')).display]).to.deep.equal(['none', 'none']);
    const { visible: _row, ...shownRow } = hiddenRow;
    element.document = view(initialCatalog, { id: 'root', type: 'stack', children: [shownRow, hiddenStack] }, 1);
    await waitUntil(() => element.status === 'ready' && !node(element, 'row').hidden, 'Row shown again', { timeout: 5000 });
    expect([getComputedStyle(node(element, 'row')).display, getComputedStyle(node(element, 'inner')).display]).to.deep.equal(['flex', 'none']);
  });

  it('keeps a host-owned value over live data that targets it', async () => {
    const seen: Record<string, unknown>[] = [];
    const catalog = createCatalog({ id: 'owned', version: '1', components: {
      note: { tag: 'p', properties: { lang: { type: 'string', maxLength: 8 } }, defaults: { lang: 'en' }, hostOwned: ['lang'], text: true, prepareProperties: props => { seen.push({ ...props }); return props; } },
    } });
    await mounted(catalog, { id: 'n', type: 'note', text: 'Note', liveReads: { lang: '/lang' } }, { lang: 'fr' });
    expect(seen.at(-1)?.['lang']).to.equal('en');
  });

  it('resolves a lower settled revision as superseded and never answers for another surface', async () => {
    const catalog = createCatalog({ id: 'settle', version: '1', components: { leaf: { tag: 'span', properties: {}, text: true } } });
    const element = await mounted(catalog, { id: 'leaf', type: 'leaf', text: 'a' });
    element.document = view(catalog, { id: 'leaf', type: 'leaf', text: 'b' }, 1);
    expect((await element.whenSettled(1)).outcome).to.equal('ready');
    expect(await settledWithin(element.whenSettled(0))).to.deep.equal({ surfaceId: 'hardening', revision: 0, outcome: 'superseded' });
    element.document = view(catalog, { id: 'leaf', type: 'leaf', text: 'c' }, 1, 'other');
    expect((await element.whenSettled(1)).surfaceId).to.equal('other');
  });

  it('ignores edits from a native read-only control and leaves an edit with no default dirty after a reset', async () => {
    const catalog = createCatalog({ id: 'edits', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true },
      field: { tag: 'input', properties: { value: { type: 'string' }, readOnly: { type: 'boolean' } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
      probe: { tag: 'span', properties: { value: { type: 'string' } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
    } });
    const element = await mounted(catalog, { id: 'root', type: 'stack', children: [
      { id: 'locked', type: 'field', props: { value: 'kept', readOnly: true }, bindings: { value: '/locked' } },
      { id: 'free', type: 'probe', bindings: { value: '/free' } },
      { id: 'reset', type: 'probe', props: { value: 'default' }, bindings: { value: '/reset' } },
    ] });
    const changes: LyraGenStateChange[] = [];
    element.addEventListener('lr-gen-state-change', event => changes.push((event as CustomEvent<LyraGenStateChange>).detail));
    const locked = node(element, 'locked') as HTMLInputElement;
    locked.value = 'typed';
    locked.dispatchEvent(new Event('input'));
    expect(changes.length).to.equal(0);
    for (const id of ['free', 'reset']) {
      const probe = node(element, id) as HTMLElement & { value?: string };
      probe.value = `edited ${id}`;
      const pending = oneEvent(element, 'lr-gen-state-change');
      probe.dispatchEvent(new Event('input'));
      await pending;
    }
    const reset = oneEvent(element, 'lr-gen-state-change');
    element.resetState();
    const detail = (await reset as CustomEvent<LyraGenStateChange>).detail;
    expect(detail.values).to.deep.include({ free: 'edited free', reset: 'default' });
    expect([...detail.dirty]).to.deep.equal(['/free']);
  });
});

describe('lr-gen-devtools hardening', () => {
  it('falls back to the tree tab for an unknown tab value, keeping one tab stop and a labelled panel', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-gen-view .catalog=${initialCatalog} .document=${view(initialCatalog, { id: 'root', type: 'text', text: 'Hi' })}></lr-gen-view>
      <lr-gen-devtools tab="bogus"></lr-gen-devtools>
    </div>`);
    const target = wrapper.querySelector<LyraGenViewElement>('lr-gen-view')!;
    const inspector = wrapper.querySelector<LyraGenDevtoolsElement>('lr-gen-devtools')!;
    inspector.target = target;
    await waitUntil(() => target.status === 'ready');
    await inspector.updateComplete;
    const root = inspector.shadowRoot!;
    const stops = [...root.querySelectorAll('[role="tab"]')].filter(tab => tab.getAttribute('tabindex') === '0').map(tab => tab.id);
    expect(stops).to.deep.equal(['tab-tree']);
    expect(root.getElementById(root.querySelector('[role="tabpanel"]')!.getAttribute('aria-labelledby')!)?.id).to.equal('tab-tree');
    expect(root.querySelector('[role="tabpanel"]')!.childElementCount).to.be.greaterThan(0);
  });

  it('shows a disabled refresh button as unavailable, without a pointer cursor', async () => {
    const inspector = await fixture<LyraGenDevtoolsElement>(html`<lr-gen-devtools></lr-gen-devtools>`);
    const button = inspector.shadowRoot!.querySelector<HTMLButtonElement>('[part="action"]')!;
    expect(button.disabled).to.equal(true);
    expect(getComputedStyle(button).cursor).to.equal('not-allowed');
  });
});
