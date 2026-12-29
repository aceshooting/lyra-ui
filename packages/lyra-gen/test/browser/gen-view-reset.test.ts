import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../lyra-ui/test/announcements.js';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { initialCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenStateChange } from '../../src/gen-view.class.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

void LyraGenViewElement;
interface Control extends HTMLElement { value: string; updateComplete: Promise<boolean> }
const field = (id: string, value: string): LyraGenNode => ({ id, type: 'input', props: { label: id, value, name: id }, bindings: { value: `/${id}` } });
const view = (root: LyraGenNode): LyraGenView => ({ version: '1', surfaceId: 'reset', revision: 0, catalog: { id: initialCatalog.id, version: initialCatalog.version }, root });
const node = <T extends HTMLElement = Control>(element: LyraGenViewElement, id: string): T => element.shadowRoot!.querySelector<T>(`[data-gen-id="${id}"]`)!;

async function mounted(root: LyraGenNode): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${initialCatalog} .document=${view(root)}></lr-gen-view>`);
  await waitUntil(() => element.shadowRoot!.querySelectorAll('[part="loading"]').length === 0 && element.status === 'ready', 'Generated modules loaded', { timeout: 5000 });
  return element;
}
async function edit(element: LyraGenViewElement, id: string, value: string): Promise<void> {
  const control = node(element, id);
  control.value = value;
  await control.updateComplete;
  const pending = oneEvent(element, 'lr-gen-state-change');
  control.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
  await pending;
  await element.updateComplete;
}
async function proposal(element: LyraGenViewElement, run: () => void): Promise<LyraGenStateChange> {
  const pending = oneEvent(element, 'lr-gen-state-change');
  run();
  const detail = (await pending as CustomEvent<LyraGenStateChange>).detail;
  await element.updateComplete;
  return detail;
}
const dashboard: LyraGenNode = { id: 'root', type: 'stack', children: [field('a', 'Default A'), field('b', 'Default B')] };

describe('generated view state reset', () => {
  it('renders, updates and resets a live form whose field names also name DOM members', async () => {
    const names = [
      'appendChild', 'part', 'matches', 'reset', 'contains', 'firstChild', 'childNodes', 'nextSibling', 'nodeType',
      'removeChild', 'insertBefore', 'dataset', 'localName', 'setAttribute', 'removeAttribute', 'getAttribute',
      'closest', 'hasAttribute', 'getRootNode', 'querySelectorAll', 'shadowRoot', 'reportValidity', 'ariaLabel',
    ];
    const fields = names.map(name => field(name, 'Original'));
    const revision = (updated: boolean): LyraGenView => view({
      id: 'root', type: 'stack', a11y: { live: 'polite' }, children: [
        ...(updated ? [] : [field('before', '')]),
        { id: 'form', type: 'form', props: { ariaLabel: updated ? 'Contact' : 'Details' }, a11y: { description: 'Details' },
          children: [...fields, { id: updated ? 'new' : 'old', type: 'text', text: updated ? 'Details updated' : 'Details' }] },
      ],
    });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${initialCatalog} .document=${revision(false)}></lr-gen-view>`);
    expect((await element.whenSettled()).outcome).to.equal('ready');
    const form = node(element, 'form');
    await focusByKeyboard(node(element, 'before'));
    element.document = { ...revision(true), revision: 1 };
    expect((await element.whenSettled(1)).outcome).to.equal('ready');
    expect(node(element, 'form') === form).to.equal(true);
    expect(Element.prototype.getAttribute.call(form, 'aria-label')).to.equal('Contact');
    expect(sinkTexts()).to.include('Details updated');
    expect(element.shadowRoot!.activeElement === node(element, 'appendChild')).to.equal(true);
    await edit(element, 'reset', 'Edited');
    expect(form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))).to.equal(false);
    const result = await proposal(element, () => element.reset());
    expect(result.nodeId).to.equal('form');
    expect(names.map(name => node(element, name).value)).to.deep.equal(names.map(() => 'Original'));
  });

  it('reset() restores bound controls outside any form', async () => {
    const element = await mounted(dashboard);
    await edit(element, 'a', 'Edited A');
    await edit(element, 'b', 'Edited B');
    const detail = await proposal(element, () => element.reset());
    expect(detail.nodeId).to.equal('root');
    expect(detail.values).to.deep.equal({ a: 'Default A', b: 'Default B' });
    expect(detail.dirty).to.deep.equal([]);
    expect(node(element, 'a').value).to.equal('Default A');
    expect(node(element, 'b').value).to.equal('Default B');
  });

  it('resetState() resets only the named paths and prefers host-supplied defaults', async () => {
    const element = await mounted(dashboard);
    element.bindingState = { b: 'Host B' };
    await element.updateComplete;
    await edit(element, 'a', 'Edited A');
    await edit(element, 'b', 'Edited B');
    const detail = await proposal(element, () => element.resetState(['/b', '/unknown']));
    expect(detail.values).to.deep.equal({ a: 'Edited A', b: 'Host B' });
    expect(detail.dirty).to.deep.equal(['/a']);
    expect(node(element, 'b').value).to.equal('Host B');
    let events = 0;
    element.addEventListener('lr-gen-state-change', () => events++);
    element.resetState(['/unknown']);
    element.resetState([]);
    await element.updateComplete;
    expect(events).to.equal(0);
  });

  it('only proposes a reset in controlled mode', async () => {
    const element = await mounted(dashboard);
    element.controlled = true;
    element.bindingState = { a: 'Host A', b: 'Host B' };
    await element.updateComplete;
    const detail = await proposal(element, () => element.resetState());
    expect(detail.values).to.deep.equal({ a: 'Host A', b: 'Host B' });
    element.bindingState = { a: 'Accepted', b: 'Host B' };
    await element.updateComplete;
    expect(node(element, 'a').value).to.equal('Accepted');
  });

  it('reset() keeps native form resets and also resets controls beside the form', async () => {
    const element = await mounted({ id: 'root', type: 'stack', children: [
      { id: 'form', type: 'form', props: { ariaLabel: 'Entry' }, children: [field('a', 'Default A')] },
      field('b', 'Default B'),
    ] });
    await edit(element, 'a', 'Edited A');
    await edit(element, 'b', 'Edited B');
    const changes: LyraGenStateChange[] = [];
    element.addEventListener('lr-gen-state-change', event => changes.push(event.detail));
    element.reset();
    await waitUntil(() => changes.length === 2, 'Both proposals published');
    await element.updateComplete;
    expect(changes.map(change => change.nodeId).sort()).to.deep.equal(['form', 'root']);
    expect(node(element, 'a').value).to.equal('Default A');
    expect(node(element, 'b').value).to.equal('Default B');
  });

  it('ignores reset() and resetState() while displaying a streaming partial preview', async () => {
    const element = await mounted(dashboard);
    await edit(element, 'a', 'Edited A');
    const previewRoot: LyraGenNode = { id: 'root', type: 'stack', children: [field('a', 'Preview A'), field('b', 'Default B')] };
    element.partial = {
      view: { ...view(previewRoot), revision: 1 },
      partialNodes: ['root'],
      sequence: 1,
      receivedCodeUnits: 42,
    };
    await waitUntil(() => element.acceptedView === undefined, 'partial preview is active');
    let changes = 0;
    element.addEventListener('lr-gen-state-change', () => changes++);
    element.resetState();
    element.reset();
    await element.updateComplete;
    expect(changes).to.equal(0);
    // Clearing partial restores committed state intact.
    element.partial = undefined;
    await waitUntil(() => element.acceptedView !== undefined && element.status === 'ready');
    expect(element.surfaceState?.values).to.deep.equal({ a: 'Edited A', b: 'Default B' });
  });
});
