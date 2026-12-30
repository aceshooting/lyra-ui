import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { expectLocaleFallback } from '../../../lyra-ui/test/expected-locale-fallbacks.js';
import { setForcedColors } from '../../../lyra-ui/test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../lyra-ui/test/wtr-mouse.js';
import { createCatalog } from '../../src/catalog.js';
import '../../src/gen-view.js';
import { LYRA_GEN_DEVTOOLS_STRINGS } from '../../src/devtools-strings.js';
import { LyraGenDevtoolsElement, LYRA_GEN_INSPECTED_ATTRIBUTE } from '../../src/devtools.js';
import type { LyraGenViewElement } from '../../src/gen-view.class.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

const secretNode: LyraGenNode = { id: 'token', type: 'secret', props: { value: '' }, bindings: { value: '/token' } };
const catalog = createCatalog({
  id: 'devtools', version: '1',
  components: {
    stack: { tag: 'div', properties: {}, children: true },
    text: { tag: 'p', properties: {}, text: true },
    name: { tag: 'input', properties: { value: { type: 'string' } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
    secret: { tag: 'input', properties: { value: { type: 'string' } }, fieldPurpose: 'secret', bindings: { value: { event: 'input', property: 'value' } } },
  },
  fieldPolicy: { approvedFields: [{ surfaceId: 'inspect', node: secretNode, purpose: 'secret', allowSensitive: true }] },
});
const root: LyraGenNode = {
  id: 'root', type: 'stack', children: [
    { id: 'intro', type: 'text', text: 'Hello' },
    { id: 'name', type: 'name', props: { value: '' }, bindings: { value: '/name' } },
    secretNode,
  ],
};
const view = (revision = 0, node: LyraGenNode = root): LyraGenView => ({ version: '1', surfaceId: 'inspect', revision, catalog: { id: catalog.id, version: catalog.version }, root: node });

async function setup() {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-gen-view .catalog=${catalog} .document=${view()} .bindingState=${{ name: 'Ada', token: 'initial-secret' }} .liveData=${{ price: 3 }}></lr-gen-view>
    <lr-gen-devtools></lr-gen-devtools>
  </div>`);
  const target = wrapper.querySelector<LyraGenViewElement>('lr-gen-view')!;
  const inspector = wrapper.querySelector<LyraGenDevtoolsElement>('lr-gen-devtools')!;
  inspector.target = target;
  await waitUntil(() => target.status === 'ready');
  await inspector.updateComplete;
  return { wrapper, target, inspector };
}
const shadow = (element: LyraGenDevtoolsElement) => element.shadowRoot!;
const panelText = (element: LyraGenDevtoolsElement) => shadow(element).querySelector('[part="panel"]')!.textContent ?? '';
const showTab = async (element: LyraGenDevtoolsElement, tab: LyraGenDevtoolsElement['tab']) => { element.tab = tab; await element.updateComplete; };
const typeInto = (target: LyraGenViewElement, id: string, value: string) => {
  const input = target.elementForNode(id) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
};

describe('lr-gen-devtools', () => {
  it('keeps focus on a node when another one arrives above it', async () => {
    const { inspector, target } = await setup();
    await showTab(inspector, 'tree');
    const item = (id: string) => shadow(inspector).querySelector<HTMLElement>(`[data-node-id="${id}"]`);
    await waitUntil(() => item('root'));
    if (!item('name')) shadow(inspector).querySelector<HTMLElement>('[part="twisty"]')!.click();
    await waitUntil(() => item('name'));
    const row = item('name')!;
    row.focus();
    target.document = view(1, { ...root, children: [{ id: 'new', type: 'text', text: 'New' }, ...root.children!] });
    await waitUntil(() => item('new'));
    expect(shadow(inspector).activeElement === row && row.dataset['nodeId'] === 'name').to.equal(true);
    expect(row.tabIndex).to.equal(0);
  });

  it('keeps focus in the panel when the focused control goes away', async () => {
    const { inspector, target } = await setup();
    const active = () => shadow(inspector).activeElement as HTMLElement | null;
    const item = (id: string) => shadow(inspector).querySelector<HTMLElement>(`[data-node-id="${id}"]`);
    inspector.selectedNodeId = 'name';
    await waitUntil(() => item('name'));
    const clear = [...shadow(inspector).querySelectorAll<HTMLElement>('[part="panel"] [part="action"]')].at(-1)!;
    await focusByKeyboard(clear);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => active()?.getAttribute('role') === 'treeitem', 'after clearing the selection');

    item('name')!.focus();
    target.document = view(1, { ...root, children: [root.children![0]!, secretNode] });
    await waitUntil(() => !item('name'));
    await inspector.updateComplete;
    expect(active()?.dataset['nodeId']).to.equal('token');

    inspector.target = undefined;
    await inspector.updateComplete;
    expect(active()?.getAttribute('part')).to.equal('panel');
  });

  it('goes to the next node that is left when several are removed at once', async () => {
    const { inspector, target } = await setup();
    const item = (id: string) => shadow(inspector).querySelector<HTMLElement>(`[data-node-id="${id}"]`);
    const texts = (...ids: string[]): LyraGenNode => ({ ...root, children: ids.map((id) => ({ id, type: 'text', text: id })) });
    inspector.selectedNodeId = 'name';
    await waitUntil(() => item('name'));
    target.document = view(1, texts('a', 'b', 'c', 'd', 'e'));
    await waitUntil(() => item('e'));
    item('c')!.focus();
    target.document = view(2, texts('b', 'd', 'e'));
    await waitUntil(() => !item('c'));
    await inspector.updateComplete;
    expect((shadow(inspector).activeElement as HTMLElement | null)?.dataset['nodeId']).to.equal('d');
  });

  it('leaves the focus outside the shadow root around the inspector', async () => {
    const { inspector, target, wrapper } = await setup();
    const outer = document.createElement('div');
    const outside = document.createElement('input');
    wrapper.append(outer, outside);
    outer.attachShadow({ mode: 'open' }).append(inspector);
    const item = (id: string) => shadow(inspector).querySelector<HTMLElement>(`[data-node-id="${id}"]`);
    inspector.selectedNodeId = 'name';
    await waitUntil(() => item('name'));
    item('name')!.focus();
    inspector.addController({ hostUpdated: () => { if (!item('name')) outside.focus(); } });
    target.document = view(1, { ...root, children: [root.children![0]!, secretNode] });
    await waitUntil(() => !item('name'));
    await inspector.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
  });

  it('formats event times in English under an undetermined or private-use language', async () => {
    const { inspector, target } = await setup();
    const Native = Intl.DateTimeFormat;
    const requested: unknown[] = [];
    Intl.DateTimeFormat = new Proxy(Native, {
      construct(constructor, args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
        requested.push(args[0]);
        return new constructor(...args);
      },
    });
    try {
      for (const lang of ['und', 'x-acme', 'fr_FR']) {
        // No catalog covers these tags, so the panel text falls back to English.
        expectLocaleFallback(lang === 'fr_FR' ? 'fr-FR' : lang, Object.keys(LYRA_GEN_DEVTOOLS_STRINGS));
        inspector.lang = lang;
        await showTab(inspector, 'tree');
        typeInto(target, 'name', `Ada ${lang}`);
        await showTab(inspector, 'events');
        await waitUntil(() => shadow(inspector).querySelector('time') !== null, `no event time under ${lang}`);
      }
    } finally {
      Intl.DateTimeFormat = Native;
    }
    expect(requested).to.deep.equal(['en', 'fr-FR']);
  });

  it('registers and renders an accessible tree for the target', async () => {
    const { inspector } = await setup();
    expect(inspector).to.be.instanceOf(LyraGenDevtoolsElement);
    const tree = shadow(inspector).querySelector('[role="tree"]')!;
    const items = [...tree.querySelectorAll('[role="treeitem"]')];
    expect(items.map(item => item.getAttribute('data-node-id'))).to.deep.equal(['root', 'intro', 'name', 'token']);
    expect(items[0]!.getAttribute('aria-expanded')).to.equal('true');
    expect(items[1]!.getAttribute('aria-level')).to.equal('2');
    expect(items[1]!.hasAttribute('aria-expanded')).to.equal(false);
    expect(items.filter(item => item.getAttribute('tabindex') === '0').length).to.equal(1);
    await expect(inspector).to.be.accessible();
    for (const tab of ['revision', 'state', 'live', 'events', 'catalog'] as const) {
      await showTab(inspector, tab);
      await expect(inspector).to.be.accessible();
    }
  });

  it('selects and collapses nodes from the keyboard, highlighting without touching generated properties', async () => {
    const { target, inspector } = await setup();
    const first = shadow(inspector).querySelector<HTMLElement>('[role="treeitem"][data-node-id="root"]')!;
    await focusByKeyboard(first);
    await sendKeys({ press: 'ArrowDown' });
    await inspector.updateComplete;
    await sendKeys({ press: 'Enter' });
    await inspector.updateComplete;
    expect(inspector.selectedNodeId).to.equal('intro');
    const paragraph = target.elementForNode('intro')!;
    expect(paragraph.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(true);
    expect(paragraph.textContent).to.equal('Hello');
    await waitUntil(() => shadow(inspector).querySelector('[part="highlight"]') !== null);
    expect(shadow(inspector).querySelector('[data-node-id="intro"]')!.getAttribute('aria-selected')).to.equal('true');
    await sendKeys({ press: 'ArrowDown' });
    await inspector.updateComplete;
    await sendKeys({ press: ' ' });
    await inspector.updateComplete;
    expect(inspector.selectedNodeId).to.equal('name');
    expect(paragraph.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(false);
    expect(target.elementForNode('name')!.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(true);
    await sendKeys({ press: 'Home' });
    await inspector.updateComplete;
    await sendKeys({ press: 'ArrowLeft' });
    await inspector.updateComplete;
    expect([...shadow(inspector).querySelectorAll('[role="treeitem"]')].length).to.equal(1);
    expect(shadow(inspector).querySelector('[data-node-id="root"]')!.getAttribute('aria-expanded')).to.equal('false');
    await sendKeys({ press: 'ArrowRight' });
    await inspector.updateComplete;
    expect([...shadow(inspector).querySelectorAll('[role="treeitem"]')].length).to.equal(4);
    await sendKeys({ press: 'Escape' });
    await inspector.updateComplete;
    expect(inspector.selectedNodeId).to.equal(undefined);
    expect(target.elementForNode('name')!.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(false);
  });

  it('swaps tree expansion arrows under RTL', async () => {
    const { wrapper, inspector } = await setup();
    wrapper.dir = 'rtl';
    await inspector.updateComplete;
    const first = shadow(inspector).querySelector<HTMLElement>('[role="treeitem"][data-node-id="root"]')!;
    await focusByKeyboard(first);
    await sendKeys({ press: 'ArrowRight' });
    await inspector.updateComplete;
    expect(shadow(inspector).querySelector('[data-node-id="root"]')!.getAttribute('aria-expanded')).to.equal('false');
    await sendKeys({ press: 'ArrowLeft' });
    await inspector.updateComplete;
    expect(shadow(inspector).querySelector('[data-node-id="root"]')!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('switches tabs with arrow keys and shows revision changes, state, live data and roles', async () => {
    const { target, inspector } = await setup();
    const tab = shadow(inspector).querySelector<HTMLElement>('#tab-tree')!;
    await focusByKeyboard(tab);
    await sendKeys({ press: 'ArrowRight' });
    await inspector.updateComplete;
    expect(inspector.tab).to.equal('revision');
    expect(shadow(inspector).activeElement?.id).to.equal('tab-revision');
    target.document = view(1, { ...root, children: [...root.children!.slice(1), { id: 'extra', type: 'text', text: 'New' }] });
    await waitUntil(() => panelText(inspector).includes('extra'));
    expect(panelText(inspector)).to.contain('intro');
    await showTab(inspector, 'state');
    expect(panelText(inspector)).to.contain('Ada');
    await showTab(inspector, 'live');
    expect(panelText(inspector)).to.contain('"price": 3');
    await showTab(inspector, 'catalog');
    expect(panelText(inspector)).to.contain('devtools@1');
    expect(panelText(inspector)).to.contain('secret');
  });

  it('never displays values bound by sensitive field purposes', async () => {
    const { target, inspector } = await setup();
    await showTab(inspector, 'state');
    expect(panelText(inspector)).to.not.contain('initial-secret');
    expect(panelText(inspector)).to.contain('[redacted]');
    typeInto(target, 'token', 'typed-secret');
    typeInto(target, 'name', 'Grace');
    await inspector.updateComplete;
    expect(panelText(inspector)).to.not.contain('typed-secret');
    expect(panelText(inspector)).to.contain('Grace');
    expect(panelText(inspector)).to.contain('/name');
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain('lr-gen-state-change');
    expect(panelText(inspector)).to.not.contain('typed-secret');
    expect(panelText(inspector)).to.not.contain('initial-secret');
    expect(shadow(inspector).querySelector('time')?.getAttribute('datetime')).to.match(/^\d{4}-/u);
    inspector.selectedNodeId = 'token';
    await showTab(inspector, 'tree');
    expect(panelText(inspector)).to.not.contain('typed-secret');
  });

  it('keeps showing what the reader entered while a streamed preview covers the same surface', async () => {
    const { target, inspector } = await setup();
    typeInto(target, 'name', 'Grace');
    target.partial = { view: view(1, { id: 'root', type: 'stack', children: [{ id: 'intro', type: 'text', text: 'Next' }] }), partialNodes: ['root'], sequence: 1, receivedCodeUnits: 1 };
    await target.updateComplete;
    expect(target.surfaceState).to.equal(undefined);
    inspector.refresh();
    await showTab(inspector, 'state');
    expect(panelText(inspector)).to.contain('Grace');
    expect(panelText(inspector)).to.contain('/name');
    // Other host values make the entries history: the panel shows what the host has now.
    target.bindingState = { name: 'Edsger', token: 'initial-secret' };
    await target.updateComplete;
    inspector.refresh();
    await inspector.updateComplete;
    expect(panelText(inspector)).to.contain('Edsger');
    expect(panelText(inspector)).to.not.contain('Grace');
  });

  it('bounds the event log and is read-only toward the target', async () => {
    const { target, inspector } = await setup();
    inspector.logCapacity = 3;
    const actions: Event[] = [];
    target.addEventListener('lr-gen-action', event => actions.push(event));
    for (let index = 0; index < 6; index++) typeInto(target, 'name', `v${index}`);
    await showTab(inspector, 'events');
    expect(shadow(inspector).querySelectorAll('tbody tr').length).to.equal(3);
    expect(panelText(inspector)).to.contain('v5');
    expect(panelText(inspector)).to.not.contain('"v0"');
    expect(actions.length).to.equal(0);
    expect(target.bindingState).to.deep.equal({ name: 'Ada', token: 'initial-secret' });
    inspector.clearLog();
    await inspector.updateComplete;
    expect(shadow(inspector).querySelectorAll('tbody tr').length).to.equal(0);
  });

  it('removes the inspection mark and its listeners on disconnect and on target change', async () => {
    const { target, inspector } = await setup();
    inspector.selectedNodeId = 'intro';
    await inspector.updateComplete;
    const paragraph = target.elementForNode('intro')!;
    expect(paragraph.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(true);
    inspector.remove();
    expect(paragraph.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(false);
    typeInto(target, 'name', 'after-disconnect');
    document.body.append(inspector);
    await inspector.updateComplete;
    expect(paragraph.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(true);
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.not.contain('after-disconnect');
    inspector.target = undefined;
    await inspector.updateComplete;
    expect(paragraph.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(false);
    expect(shadow(inspector).textContent).to.contain('No generated view is connected.');
    inspector.remove();
  });
  it('inspects rejected and unreadable documents and state without throwing', async () => {
    const { target, inspector } = await setup();
    const cyclic: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    cyclic['self'] = cyclic;
    target.document = { ...view(1), root: { id: 'root', type: 'stack', children: 'not a list' } } as unknown as LyraGenView;
    target.liveData = cyclic as never;
    inspector.refresh();
    await inspector.updateComplete;
    expect([...shadow(inspector).querySelectorAll('[role="treeitem"]')].map(item => item.getAttribute('data-node-id'))).to.deep.equal(['root']);
    await showTab(inspector, 'live');
    expect(panelText(inspector)).to.contain('This value cannot be displayed.');
    target.controlled = true;
    target.bindingState = cyclic as never;
    inspector.refresh();
    await inspector.updateComplete;
    await showTab(inspector, 'state');
    expect(panelText(inspector)).to.contain('This value cannot be displayed.');
  });

  it('shows a selected rendered node without the not-rendered notice', async () => {
    const { inspector } = await setup();
    inspector.selectedNodeId = 'intro';
    await inspector.updateComplete;
    expect(panelText(inspector)).to.not.contain('not rendered');
  });

  it('drops records of a cleared target and the selection of a replaced one', async () => {
    const { target, inspector } = await setup();
    typeInto(target, 'name', 'recorded-value');
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain('recorded-value');
    inspector.target = undefined;
    await inspector.updateComplete;
    inspector.target = target;
    await inspector.updateComplete;
    expect(panelText(inspector)).to.not.contain('recorded-value');
    inspector.selectedNodeId = 'intro';
    await inspector.updateComplete;
    const other = document.createElement('lr-gen-view') as LyraGenViewElement;
    inspector.target = other;
    await inspector.updateComplete;
    expect(inspector.selectedNodeId).to.equal(undefined);
  });

  it('starts over when the same view shows another surface', async () => {
    const { target, inspector } = await setup();
    typeInto(target, 'name', 'recorded-value');
    inspector.selectedNodeId = 'intro';
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain('recorded-value');
    // The secret field is approved for the first surface only, so the second one omits it.
    target.document = { ...view(0, { id: 'root', type: 'stack', children: [{ id: 'intro', type: 'text', text: 'Hello' }] }), surfaceId: 'second' };
    await waitUntil(() => target.acceptedView?.surfaceId === 'second' && target.status === 'ready');
    inspector.refresh();
    await inspector.updateComplete;
    expect(panelText(inspector)).to.not.contain('recorded-value');
    expect(panelText(inspector)).to.contain('lr-gen-ready');
    expect(inspector.selectedNodeId).to.equal(undefined);
  });

  it('records the warnings of a view that renders', async () => {
    const { target, inspector } = await setup();
    target.dispatchEvent(new CustomEvent('lr-gen-warning', { detail: { diagnostics: [], isolated: ['intro'] } }));
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain('lr-gen-warning');
  });

  it('updates only the localized parts of previously recorded events', async () => {
    const { target, inspector } = await setup();
    inspector.clearLog();
    const detail = { payload: { token: 'initial-secret', name: '[redacted]' } };
    target.dispatchEvent(new CustomEvent('lr-gen-action', { detail }));
    target.dispatchEvent(new CustomEvent('lr-gen-warning', { detail: { missing: undefined } }));
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain(LYRA_GEN_DEVTOOLS_STRINGS.genDevtoolsUnreadable);
    detail.payload.name = 'changed';
    inspector.strings = { genDevtoolsRedacted: 'Hidden', genDevtoolsUnreadable: 'Unavailable' };
    await inspector.updateComplete;
    const rows = shadow(inspector).querySelectorAll('tbody td pre');
    expect(rows[0]!.textContent).to.equal('Unavailable');
    expect(rows[1]!.textContent).to.equal(JSON.stringify({ payload: { token: 'Hidden', name: '[redacted]' } }, null, 2));
  });

  it('selects the event count form by capacity and honors both kinds of override', async () => {
    const { target, inspector } = await setup();
    inspector.clearLog();
    target.dispatchEvent(new CustomEvent('lr-gen-warning', { detail: {} }));
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain('1 of 200 entries');
    inspector.logCapacity = 1;
    await inspector.updateComplete;
    expect(panelText(inspector)).to.contain('1 of 1 entry');
    inspector.strings = { genDevtoolsEventCount: '{count}/{capacity}' };
    await inspector.updateComplete;
    expect(panelText(inspector)).to.contain('1/1');
    inspector.strings = { genDevtoolsEventCount: { one: 'Single', other: 'Multiple' } };
    inspector.logCapacity = 2;
    await inspector.updateComplete;
    expect(panelText(inspector)).to.contain('Multiple');
  });

  it('masks numeric secrets copied into event details', async () => {
    const { target, inspector } = await setup();
    target.controlled = true;
    target.bindingState = { name: 'Ada', token: 'x' };
    await target.updateComplete;
    target.dispatchEvent(new CustomEvent('lr-gen-error', { detail: { copied: 424242 } }));
    target.bindingState = { name: 'Ada', token: 424242 } as never;
    await target.updateComplete;
    target.dispatchEvent(new CustomEvent('lr-gen-error', { detail: { copied: 424242 } }));
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain('424242');
    expect(shadow(inspector).querySelector('tbody tr td pre')!.textContent).to.not.contain('424242');
  });

  it('leaves modified tree keys to the page and paints one focus ring per tree item', async () => {
    const { inspector } = await setup();
    const first = shadow(inspector).querySelector<HTMLElement>('[role="treeitem"][data-node-id="root"]')!;
    await focusByKeyboard(first);
    expect(getComputedStyle(first).outlineStyle).to.equal('none');
    expect(getComputedStyle(first.querySelector('[part~="tree-row"]')!).outlineStyle).to.not.equal('none');
    await sendKeys({ press: 'Control+End' });
    await inspector.updateComplete;
    expect(shadow(inspector).activeElement === first).to.equal(true);
    const twisty = first.querySelector<HTMLElement>('[part="twisty"]')!;
    expect(twisty.getBoundingClientRect().width).to.be.at.least(parseFloat(getComputedStyle(shadow(inspector).querySelector('[part="action"]')!).minInlineSize));
    expect(twisty.textContent!.trim(), 'a drawn arrow').to.equal('');
    expect(twisty.querySelector('svg')!.getBoundingClientRect().width).to.be.greaterThan(5);
  });

  it('outlines a hovered selected tree row in the text color of its forced-colors fill', async function () {
    const { inspector } = await setup();
    inspector.selectedNodeId = 'intro';
    await inspector.updateComplete;
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const row = shadow(inspector).querySelector<HTMLElement>('[part~="tree-row-selected"]')!;
      await hoverUntilMatched(row, 'the selected row is hovered');
      await waitUntil(() => getComputedStyle(row).outlineStyle === 'solid', 'the hover outline is shown');
      await waitUntil(() => getComputedStyle(row).outlineColor === getComputedStyle(row).color, 'it has the text color of the fill');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('outlines a conditional element only while the view shows it', async () => {
    const conditional: LyraGenNode = { id: 'root', type: 'stack', children: [
      { id: 'intro', type: 'text', text: 'Hello', visible: { source: 'state', pointer: '/name', op: 'equals', value: 'Ada' } },
      { id: 'name', type: 'name', props: { value: '' }, bindings: { value: '/name' } },
    ] };
    const { target, inspector } = await setup();
    target.document = view(1, conditional);
    await waitUntil(() => target.status === 'ready' && target.acceptedView?.revision === 1);
    const outline = () => shadow(inspector).querySelector<HTMLElement>('[part="highlight"]');
    inspector.selectedNodeId = 'intro';
    await waitUntil(() => outline() !== null, 'Shown element outlined');
    const outlined = parseFloat(outline()!.style.width);
    expect(outlined).to.be.greaterThan(0);
    typeInto(target, 'name', 'Grace');
    await waitUntil(() => target.elementForNode('intro')!.hidden, 'Element hidden');
    await waitUntil(() => outline() === null, 'Hidden element has no outline');
    typeInto(target, 'name', 'Ada');
    await waitUntil(() => outline() !== null, 'Element outlined again');
    expect(parseFloat(outline()!.style.width)).to.equal(outlined);
  });

  it('releases the inspected element of a rejected view', async () => {
    const { target, inspector } = await setup();
    inspector.selectedNodeId = 'intro';
    await waitUntil(() => shadow(inspector).querySelector('[part="highlight"]') !== null);
    const paragraph = target.elementForNode('intro')!;
    target.document = { ...view(1), root: { id: 'root', type: 'unknown' } };
    await waitUntil(() => target.status === 'error' && !paragraph.isConnected, 'View rejected');
    await waitUntil(() => shadow(inspector).querySelector('[part="highlight"]') === null, 'Outline removed');
    expect(paragraph.hasAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE)).to.equal(false);
    expect((inspector as unknown as { inspected?: HTMLElement }).inspected === undefined).to.equal(true);
  });

  it('forgets the records of a target replaced while the panel is outside the document', async () => {
    const { target, inspector } = await setup();
    typeInto(target, 'name', 'recorded-value');
    await showTab(inspector, 'events');
    expect(panelText(inspector)).to.contain('recorded-value');
    inspector.remove();
    const other = document.createElement('lr-gen-view') as LyraGenViewElement;
    inspector.target = other;
    await inspector.updateComplete;
    expect((inspector as unknown as { recordsFor?: LyraGenViewElement }).recordsFor === other).to.equal(true);
    expect(panelText(inspector)).to.not.contain('recorded-value');
    document.body.append(inspector);
    await inspector.updateComplete;
    expect(panelText(inspector)).to.not.contain('recorded-value');
    inspector.remove();
  });

  it('builds the event-time formatter once per locale', async () => {
    const { target, inspector } = await setup();
    const original = Intl.DateTimeFormat;
    let built = 0;
    const counting = function (this: unknown, ...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
      if ((args[1] as Intl.DateTimeFormatOptions | undefined)?.fractionalSecondDigits === 3) built++;
      return new original(...args);
    } as unknown as typeof Intl.DateTimeFormat;
    Intl.DateTimeFormat = counting;
    try {
      await showTab(inspector, 'events');
      for (let index = 0; index < 3; index++) { typeInto(target, 'name', `n${index}`); await inspector.updateComplete; }
      expect([built, ['n0', 'n1', 'n2'].filter(value => !panelText(inspector).includes(value))]).to.deep.equal([1, []]);
    } finally { Intl.DateTimeFormat = original; }
  });

  it('follows viewport changes in the window of the document it is connected in', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Inspector frame"></iframe>`);
    const frameWindow = frame.contentWindow!;
    const subscribed: string[] = [], released: string[] = [];
    const add = frameWindow.addEventListener.bind(frameWindow), remove = frameWindow.removeEventListener.bind(frameWindow);
    frameWindow.addEventListener = ((type: string, ...rest: unknown[]) => { subscribed.push(type); return (add as (...args: unknown[]) => void)(type, ...rest); }) as typeof frameWindow.addEventListener;
    frameWindow.removeEventListener = ((type: string, ...rest: unknown[]) => { released.push(type); return (remove as (...args: unknown[]) => void)(type, ...rest); }) as typeof frameWindow.removeEventListener;
    const inspector = document.createElement('lr-gen-devtools') as LyraGenDevtoolsElement;
    frame.contentDocument!.body.appendChild(frame.contentDocument!.adoptNode(inspector));
    expect(subscribed).to.include.members(['scroll', 'resize']);
    inspector.remove();
    expect(released).to.include.members(['scroll', 'resize']);
  });

  it('sizes its panel and container from the shared size tokens', async () => {
    const { inspector } = await setup();
    inspector.style.setProperty('--lr-size-28rem', '123px');
    inspector.style.setProperty('--lr-size-20rem', '77px');
    const panel = shadow(inspector).querySelector<HTMLElement>('[part="panel"]')!;
    const base = shadow(inspector).querySelector<HTMLElement>('[part="base"]')!;
    expect([getComputedStyle(panel).maxBlockSize, getComputedStyle(base).containIntrinsicInlineSize]).to.deep.equal(['123px', '77px']);
  });

  it('outlines hovered controls and tree rows under forced colors without replacing the focus ring', async () => {
    const { inspector } = await setup();
    const tab = shadow(inspector).querySelector<HTMLElement>('[part~="tab"]:not([part~="tab-selected"])')!;
    const row = shadow(inspector).querySelector<HTMLElement>('[part~="tree-row"]')!;
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      for (const target of [tab, row]) {
        await hoverUntilMatched(target, 'the pointer reaches the control');
        expect(getComputedStyle(target).outlineStyle, 'hovered').to.equal('solid');
      }
      await resetMouse();
      await focusByKeyboard(tab);
      const ring = [getComputedStyle(tab).outlineStyle, getComputedStyle(tab).outlineWidth];
      await hoverUntilMatched(tab, 'the pointer reaches the focused tab');
      expect([getComputedStyle(tab).outlineStyle, getComputedStyle(tab).outlineWidth], 'the focus ring survives hover').to.deep.equal(ring);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('deepens a pressed selected tree row past its hover fill', async () => {
    const { inspector } = await setup();
    inspector.style.setProperty('--lr-transition-interactive', 'none');
    const row = shadow(inspector).querySelector<HTMLElement>('[part~="tree-row"]')!;
    row.click();
    await inspector.updateComplete;
    const selected = shadow(inspector).querySelector<HTMLElement>('[part~="tree-row-selected"]')!;
    try {
      await hoverUntilMatched(selected, 'the pointer reaches the selected row');
      const hovered = getComputedStyle(selected).backgroundColor;
      await sendMouse({ type: 'down' });
      await waitUntil(() => selected.matches(':active'), 'the row is pressed');
      expect(getComputedStyle(selected).backgroundColor).to.not.equal(hovered);
    } finally {
      await resetMouse();
    }
  });

  it('tracks reconciled uncontrolled state, late dirty pointers and never leaks rejected controlled dirty pointers', async () => {
    const { target, inspector } = await setup();
    typeInto(target, 'name', 'Edited');
    await showTab(inspector, 'state');
    expect(panelText(inspector)).to.contain('Edited');
    expect(panelText(inspector)).to.contain('/name');
    // Reconcile to rev 1 removing /name and adding /city with default 'Paris'.
    target.document = view(1, {
      id: 'root', type: 'stack', children: [
        { id: 'city', type: 'name', props: { value: 'Paris' }, bindings: { value: '/city' } },
      ],
    });
    await waitUntil(() => target.acceptedView?.revision === 1 && target.status === 'ready');
    inspector.refresh();
    await inspector.updateComplete;
    expect(panelText(inspector)).to.contain('Paris');
    expect(panelText(inspector)).to.not.contain('Edited');
    expect(panelText(inspector)).to.not.contain('/name');

    // Controlled mode rejecting edit must not leak dirty pointers.
    target.controlled = true;
    target.bindingState = { city: 'Paris' };
    await target.updateComplete;
    typeInto(target, 'city', 'Lyon');
    inspector.refresh();
    await inspector.updateComplete;
    expect(panelText(inspector)).to.not.contain('/city');

    // Late attachment sees existing uncontrolled dirty pointers.
    target.controlled = false;
    await target.updateComplete;
    typeInto(target, 'city', 'Rome');
    const late = await fixture<LyraGenDevtoolsElement>(html`<lr-gen-devtools .target=${target}></lr-gen-devtools>`);
    await showTab(late, 'state');
    expect(panelText(late)).to.contain('Rome');
    expect(panelText(late)).to.contain('/city');
  });

  it('admits liveData as bounded JSON without invoking getters', async () => {
    const { target, inspector } = await setup();
    let invoked = false;
    target.liveData = Object.defineProperty({}, 'trap', { enumerable: true, get() { invoked = true; return 'x'; } }) as never;
    await showTab(inspector, 'live');
    expect(invoked).to.equal(false);
    expect(panelText(inspector)).to.contain('This value cannot be displayed.');
  });

  it('normalizes removed or invalid tab attribute values back to tree', async () => {
    const { inspector } = await setup();
    inspector.setAttribute('tab', 'events');
    await inspector.updateComplete;
    expect(inspector.tab).to.equal('events');
    inspector.removeAttribute('tab');
    await inspector.updateComplete;
    expect(inspector.tab).to.equal('tree');
    inspector.setAttribute('tab', 'bogus');
    await inspector.updateComplete;
    expect(inspector.tab).to.equal('tree');
    expect(inspector.getAttribute('tab')).to.equal('tree');
  });

  it('honors host aria-label on the internal region landmark and preserves explicit empty string', async () => {
    const { inspector } = await setup();
    const region = () => shadow(inspector).querySelector<HTMLElement>('[role="region"]')!;
    inspector.setAttribute('aria-label', 'Sales view inspector');
    await inspector.updateComplete;
    expect(region().getAttribute('aria-label')).to.equal('Sales view inspector');
    inspector.setAttribute('aria-label', '');
    await inspector.updateComplete;
    expect(region().getAttribute('aria-label')).to.equal('');
    inspector.setAttribute('aria-label', '   ');
    await inspector.updateComplete;
    expect(region().getAttribute('aria-label')).to.equal('Generated view inspector');
  });

  it('paints a HighlightText focus ring on a focused selected tree row under forced colors', async () => {
    const { inspector } = await setup();
    const item = shadow(inspector).querySelector<HTMLElement>('[role="treeitem"][data-node-id="root"]')!;
    const row = item.querySelector<HTMLElement>('[part~="tree-row"]')!;
    row.click();
    await inspector.updateComplete;
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const probe = document.createElement('span');
      probe.style.color = 'HighlightText';
      probe.style.backgroundColor = 'Highlight';
      document.body.append(probe);
      const highlightText = getComputedStyle(probe).color;
      const highlight = getComputedStyle(probe).backgroundColor;
      probe.remove();
      await focusByKeyboard(item);
      const selected = item.querySelector<HTMLElement>('[part~="tree-row-selected"]')!;
      const style = getComputedStyle(selected);
      expect(style.outlineStyle).to.not.equal('none');
      expect(style.outlineColor).to.equal(highlightText);
      expect(style.outlineColor).to.not.equal(highlight);
    } finally {
      await setForcedColors('none');
    }
  });

  it('reaches every tree row and tab from the keyboard and leaves other keys alone', async () => {
    const { inspector } = await setup();
    const press = async (key: string) => { await sendKeys({ press: key }); await inspector.updateComplete; return shadow(inspector).activeElement; };
    await focusByKeyboard(shadow(inspector).querySelector<HTMLElement>('[role="treeitem"][data-node-id="root"]')!);
    const row = async (key: string) => (await press(key))?.getAttribute('data-node-id');
    expect(await row('End')).to.equal('token');
    expect(await row('ArrowUp')).to.equal('name');
    expect(await row('ArrowLeft')).to.equal('root');
    expect(await row('ArrowRight')).to.equal('intro');
    expect(await row('Escape')).to.equal('intro');
    expect(await row('F2')).to.equal('intro');
    expect(inspector.selectedNodeId).to.equal(undefined);
    await focusByKeyboard(shadow(inspector).querySelector<HTMLElement>('#tab-tree')!);
    for (const [key, tab] of [['ArrowLeft', 'catalog'], ['Home', 'tree'], ['End', 'catalog'], ['F2', 'catalog'], ['ArrowRight', 'tree']] as const) {
      expect((await press(key))?.id, key).to.equal(`tab-${tab}`);
      expect(inspector.tab).to.equal(tab);
    }
  });

  it('lists catalog actions with their confirmation, and says when a view has nothing to show', async () => {
    const { target, inspector } = await setup();
    const acting = createCatalog({ ...catalog, actions: { save: { payload: { type: 'null' }, confirm: true }, open: { payload: { type: 'null' } } } });
    target.catalog = acting;
    await showTab(inspector, 'catalog');
    await waitUntil(() => panelText(inspector).includes('save'));
    const rows = [...shadow(inspector).querySelectorAll('[part="panel"] tr')].map(line => [...line.querySelectorAll('td')].map(cell => cell.textContent!.trim()));
    const confirm = (name: string) => rows.find(([first]) => first === name)![1];
    expect(confirm('save')).to.not.equal(confirm('open'));
    target.document = undefined as never;
    await showTab(inspector, 'tree');
    await waitUntil(() => shadow(inspector).querySelectorAll('[role="treeitem"]').length === 0);
    expect(shadow(inspector).querySelector('[part="panel"] .quiet')!.textContent).to.not.equal('');
  });

  it('opens and closes a branch from its glyph, masks an unbound secret and ignores a malformed list of edited paths', async () => {
    const { target, inspector } = await setup();
    const rows = (): number => shadow(inspector).querySelectorAll('[role="treeitem"]').length;
    const all = rows();
    for (const expected of [1, all]) {
      shadow(inspector).querySelector<HTMLElement>('[part="twisty"]')!.click();
      await inspector.updateComplete;
      expect(rows()).to.equal(expected);
    }
    target.partial = { view: view(1, { id: 'root', type: 'stack', children: [{ id: 'intro', type: 'text', text: 'Next' }] }), partialNodes: ['root'], sequence: 1, receivedCodeUnits: 1 };
    await target.updateComplete;
    target.dispatchEvent(new CustomEvent('lr-gen-state-change', { detail: { surfaceId: 'inspect', revision: 0, nodeId: 'name', values: { name: 'Forged' }, dirty: '/forged-path' } }));
    await showTab(inspector, 'state');
    expect(panelText(inspector)).to.contain('Forged');
    expect(panelText(inspector)).to.not.contain('/forged-path');
    target.partial = undefined;
    target.document = view(2, { id: 'root', type: 'stack', children: [{ id: 'loose', type: 'secret', props: { value: 'plain-secret' } }] });
    await target.updateComplete;
    inspector.refresh();
    inspector.selectedNodeId = 'loose';
    await showTab(inspector, 'tree');
    expect(panelText(inspector)).to.contain('loose');
    expect(panelText(inspector)).to.not.contain('plain-secret');
  });

  it('ignores a tree key that arrives after the document left', async () => {
    const { target, inspector } = await setup();
    const tree = shadow(inspector).querySelector<HTMLElement>('[role="tree"]')!;
    target.document = undefined;
    const press = (): KeyboardEvent => { const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }); tree.dispatchEvent(event); return event; };
    expect(press().defaultPrevented).to.equal(false);
  });
});
