import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createAgUiViewReducer } from '../../src/adapters/ag-ui.js';
import { initialCatalog } from '../../src/catalog.js';
import { exportViewData } from '../../src/data-export.js';
import { createModelContext } from '../../src/model-context.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenStateChange } from '../../src/gen-view.class.js';
import type { JsonValue, LyraGenNode, LyraGenView } from '../../src/types.js';

interface Control extends HTMLElement { value: string; updateComplete: Promise<boolean> }
const field = (id: string, value = ''): LyraGenNode => ({ id, type: 'input', props: { label: id, value, name: id }, bindings: { value: `/${id}` } });
const form = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'form', type: 'form', props: { ariaLabel: 'Entry' }, children });
const view = (root: LyraGenNode, revision = 0, surfaceId = 'state'): LyraGenView => ({ version: '1', surfaceId, revision, catalog: { id: initialCatalog.id, version: initialCatalog.version }, root });
const control = (element: LyraGenViewElement, id: string): Control => element.shadowRoot!.querySelector<Control>(`[data-gen-id="${id}"]`)!;

async function mounted(root: LyraGenNode): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${initialCatalog} .document=${view(root)}></lr-gen-view>`);
  await waitUntil(() => element.shadowRoot!.querySelectorAll('[part="loading"]').length === 0 && control(element, 'name') !== null, 'Generated modules loaded', { timeout: 5000 });
  await element.updateComplete;
  return element;
}
async function edit(element: LyraGenViewElement, id: string, value: string): Promise<LyraGenStateChange> {
  const target = control(element, id);
  target.value = value;
  await target.updateComplete;
  const event = oneEvent(element, 'lr-gen-state-change');
  target.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value } }));
  const changed = await event as CustomEvent<LyraGenStateChange>;
  await element.updateComplete;
  return changed.detail;
}
const deeplyFrozen = (value: unknown): boolean => value === null || typeof value !== 'object' || (Object.isFrozen(value) && Object.values(value).every(deeplyFrozen));
const values = (element: LyraGenViewElement): JsonValue | undefined => element.surfaceState?.values;

describe('lr-gen-view surfaceState', () => {
  it('is undefined before a view is accepted and the helpers fail closed with a structured diagnostic', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view></lr-gen-view>`);
    expect(element.surfaceState).to.equal(undefined);
    expect(element.acceptedView).to.equal(undefined);
    const exported = exportViewData(element);
    expect(exported.ok).to.equal(false);
    expect(exported.diagnostics[0]!.code).to.equal('export.state');
    expect(createModelContext(element).diagnostics[0]!.code).to.equal('model-context.state');
  });

  it('follows uncontrolled edits, revisions and resets as a frozen snapshot', async () => {
    const element = await mounted(form(field('name', 'Default'), field('city', 'Paris')));
    const initial = element.surfaceState!;
    expect(initial.surfaceId).to.equal('state');
    expect(initial.revision).to.equal(0);
    expect(initial.values).to.deep.equal({ name: 'Default', city: 'Paris' });
    expect(initial.dirty).to.deep.equal([]);
    expect(deeplyFrozen(initial)).to.equal(true);
    expect(element.acceptedView!.revision).to.equal(0);

    const detail = await edit(element, 'name', 'Ada');
    expect(values(element)).to.deep.equal(detail.values);
    expect(element.surfaceState!.dirty).to.deep.equal(['/name']);
    expect(deeplyFrozen(element.surfaceState)).to.equal(true);
    expect(initial.values).to.deep.equal({ name: 'Default', city: 'Paris' });

    element.document = view(form(field('name', 'Model'), field('city', 'Lyon')), 1);
    await element.updateComplete;
    expect(element.surfaceState!.revision).to.equal(1);
    expect(element.acceptedView!.revision).to.equal(1);
    expect(values(element)).to.deep.equal({ name: 'Ada', city: 'Lyon' });

    const reset = oneEvent(element, 'lr-gen-state-change');
    element.reset();
    await reset;
    await element.updateComplete;
    expect(values(element)).to.deep.equal({ name: 'Model', city: 'Lyon' });
    expect(element.surfaceState!.dirty).to.deep.equal([]);
  });

  it('stays correct after a lang change, which re-renders text without touching state', async () => {
    const element = await mounted(form(field('name', 'Default'), field('city', 'Paris')));
    await edit(element, 'name', 'Ada');
    element.lang = 'en-GB';
    await element.updateComplete;
    expect(element.surfaceState!.revision).to.equal(0);
    expect(values(element)).to.deep.equal({ name: 'Ada', city: 'Paris' });
    expect(element.surfaceState!.dirty).to.deep.equal(['/name']);
    expect(element.acceptedView).to.not.equal(undefined);
    expect((await edit(element, 'city', 'Nice')).values).to.deep.equal({ name: 'Ada', city: 'Nice' });
    expect(values(element)).to.deep.equal({ name: 'Ada', city: 'Nice' });
    element.lang = 'en-AU';
    await element.updateComplete;
    expect(values(element)).to.deep.equal({ name: 'Ada', city: 'Nice' });
    expect(element.surfaceState!.dirty).to.deep.equal(['/name', '/city']);
  });

  it('carries edited state over for preserved node ids across a revision and resets the rest', async () => {
    const element = await mounted(form(field('name', 'Default'), field('city', 'Paris'), field('zip', '75')));
    await edit(element, 'name', 'Ada');
    await edit(element, 'zip', '69');
    element.document = view(form(field('name', 'Model'), field('zip', '00'), field('country', 'FR')), 1);
    await element.updateComplete;
    expect(element.surfaceState!.revision).to.equal(1);
    expect(values(element)).to.deep.equal({ name: 'Ada', zip: '69', country: 'FR' });
    expect(element.surfaceState!.dirty).to.deep.equal(['/name', '/zip']);
    expect(deeplyFrozen(element.surfaceState)).to.equal(true);
  });

  it('is already current inside lr-gen-state-change and lr-gen-ready handlers', async () => {
    const element = await mounted(form(field('name', 'Default')));
    const seen: (JsonValue | undefined)[] = [];
    element.addEventListener('lr-gen-state-change', () => seen.push(values(element)));
    element.addEventListener('lr-gen-ready', () => seen.push(element.surfaceState?.revision));
    await edit(element, 'name', 'Ada');
    expect(seen).to.deep.equal([{ name: 'Ada' }]);
    element.document = view(form(field('name', 'Model')), 3);
    await waitUntil(() => seen.length === 2, 'Ready for the new revision');
    expect(seen[1]).to.equal(3);
    expect(values(element)).to.deep.equal({ name: 'Ada' });
  });

  it('keeps an edit while AG-UI deltas update live data and the default of another field', async () => {
    const root = form(field('name', 'Default'), field('city', 'Paris'));
    const { initial, reduce } = createAgUiViewReducer({ catalog: initialCatalog, surfaceId: 'state' });
    let state = reduce(initial, { type: 'STATE_SNAPSHOT', snapshot: { lyraGen: { view: view(root), liveData: { load: 1 }, bindingState: {} } } });
    const element = await mounted(root);
    const apply = async (): Promise<void> => {
      expect(state.status).to.equal('ready');
      element.document = state.view;
      element.liveData = state.liveData!;
      element.bindingState = state.bindingState!;
      await element.updateComplete;
    };
    await apply();
    await edit(element, 'name', 'Ada');
    state = reduce(state, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/liveData/load', value: 2 }] });
    await apply();
    expect(values(element)).to.deep.equal({ name: 'Ada', city: 'Paris' });
    state = reduce(state, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/root/children/1/props/value', value: 'Rome' }] });
    await apply();
    expect(values(element)).to.deep.equal({ name: 'Ada', city: 'Rome' });
  });

  for (const order of ['together', 'view first', 'state first'] as const) it(`keeps edits of the remaining fields when an AG-UI delta removes one (${order})`, async () => {
    const root = form(field('name'), field('city'), field('zip'));
    const { initial, reduce } = createAgUiViewReducer({ catalog: initialCatalog, surfaceId: 'state' });
    let state = reduce(initial, { type: 'STATE_SNAPSHOT', snapshot: { lyraGen: { view: view(root), bindingState: { name: '1', city: 'stale', zip: '9' } } } });
    const element = await mounted(root);
    const apply = async (delta?: readonly unknown[]): Promise<void> => {
      if (delta) state = reduce(state, { type: 'STATE_DELTA', delta });
      expect(state.status).to.equal('ready');
      const steps = [() => { element.document = state.view; }, () => { element.bindingState = state.bindingState!; }];
      if (order === 'state first') steps.reverse();
      for (const step of steps) { step(); if (order !== 'together') await element.updateComplete; }
      await element.updateComplete;
    };
    await apply();
    expect(values(element)).to.deep.equal({ name: '1', city: 'stale', zip: '9' });
    await edit(element, 'name', '2');
    await apply([{ op: 'remove', path: '/lyraGen/view/root/children/1' }]);
    expect(state.bindingState).to.deep.equal({ name: '1', zip: '9' });
    expect(values(element)).to.deep.equal({ name: '2', zip: '9' });
    expect(element.surfaceState!.dirty).to.deep.equal(['/name']);
    expect(control(element, 'name').value).to.equal('2');
    // Two deltas between two renders, then a delta that does write the state.
    state = reduce(state, { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/lyraGen/view/root/props/ariaLabel', value: 'New' }] });
    await apply([{ op: 'remove', path: '/lyraGen/view/root/children/1' }]);
    expect(values(element)).to.deep.equal({ name: '2' });
    await apply([{ op: 'replace', path: '/lyraGen/bindingState/name', value: '1' }]);
    expect(values(element)).to.deep.equal({ name: '1' });
    expect(element.surfaceState!.dirty).to.deep.equal([]);
  });

  it('applies a state that was refused before a delta removed the field at fault', async () => {
    const root = form(field('name'), field('city'));
    const { initial, reduce } = createAgUiViewReducer({ catalog: initialCatalog, surfaceId: 'state' });
    const first = reduce(initial, { type: 'STATE_SNAPSHOT', snapshot: { lyraGen: { view: view(root), bindingState: { name: 'Ada', city: 'Paris' } } } });
    const second = reduce(first, { type: 'STATE_DELTA', delta: [{ op: 'remove', path: '/lyraGen/view/root/children/1' }] });
    const element = await mounted(root);
    element.document = { ...view(root, 1), root: { ...root, type: 'missing' } };
    element.bindingState = first.bindingState!;
    await element.updateComplete;
    expect(element.surfaceState).to.equal(undefined);
    element.document = second.view;
    element.bindingState = second.bindingState!;
    await element.updateComplete;
    expect(values(element)).to.deep.equal({ name: 'Ada' });
  });

  it('reports the authoritative host values in controlled mode, never an unaccepted proposal', async () => {
    const element = await mounted(form(field('name', 'Default')));
    element.controlled = true;
    element.bindingState = { name: 'Host' };
    await element.updateComplete;
    expect(values(element)).to.deep.equal({ name: 'Host' });
    expect((await edit(element, 'name', 'Proposal')).values).to.deep.equal({ name: 'Proposal' });
    expect(values(element)).to.deep.equal({ name: 'Host' });
    element.bindingState = { name: 'Proposal' };
    await element.updateComplete;
    expect(values(element)).to.deep.equal({ name: 'Proposal' });
    element.document = view(form(field('name', 'Default')), 2);
    await element.updateComplete;
    expect(element.surfaceState!.revision).to.equal(2);
    expect(values(element)).to.deep.equal({ name: 'Proposal' });
  });

  it('switches with the surface and clears when the view or its state is rejected', async () => {
    const element = await mounted(form(field('name', 'Default')));
    element.document = view(form(field('name', 'Other')), 0, 'other');
    await element.updateComplete;
    expect(element.surfaceState!.surfaceId).to.equal('other');
    expect(values(element)).to.deep.equal({ name: 'Other' });
    element.bindingState = { name: { html: '<b>no</b>' } };
    await element.updateComplete;
    expect(element.surfaceState).to.equal(undefined);
    expect(element.acceptedView).to.equal(undefined);
    element.bindingState = {};
    await element.updateComplete;
    expect(values(element)).to.deep.equal({ name: 'Other' });
    element.document = undefined;
    await element.updateComplete;
    expect(element.surfaceState).to.equal(undefined);
  });

  it('feeds exportViewData and createModelContext directly from the element', async () => {
    const element = await mounted(form(field('name', 'Default')));
    await edit(element, 'name', 'Ada');
    expect(JSON.stringify(exportViewData(element))).to.equal(JSON.stringify(exportViewData(element.acceptedView!, element.surfaceState)));
    const direct = createModelContext(element);
    expect(direct.ok).to.equal(true);
    expect(JSON.stringify(direct)).to.equal(JSON.stringify(createModelContext(element.acceptedView!, element.surfaceState!, { catalog: element.catalog })));
    if (direct.ok) expect(direct.value.values).to.deep.equal({ name: 'Ada' });
  });
});
