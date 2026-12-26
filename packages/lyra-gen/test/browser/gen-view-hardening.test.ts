import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createCatalog, dashboardCatalog, initialCatalog } from '../../src/catalog.js';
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

  it('rejects a document with view.catalog until a catalog is supplied, and tolerates hostile setters', async () => {
    const errors: string[] = [];
    const doc = view(initialCatalog, { id: 'root', type: 'text', text: 'Needs catalog' });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .document=${doc}
      @lr-gen-error=${(event: CustomEvent<{ diagnostics: readonly { code: string }[] }>) => errors.push(...event.detail.diagnostics.map(d => d.code))}></lr-gen-view>`);
    await element.updateComplete;
    expect(element.catalog).to.equal(undefined);
    expect(element.status).to.equal('error');
    expect(errors).to.include('view.catalog');

    element.catalog = initialCatalog;
    await waitUntil(() => element.status === 'ready', 'Admitted once catalog provided', { timeout: 5000 });
    expect(element.elementForNode('root')?.textContent).to.equal('Needs catalog');

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    for (const hostileStyles of [null, 42, [{}], revoked.proxy]) {
      element.viewStyles = hostileStyles as never;
      await element.updateComplete;
      expect(element.status).to.equal('ready');
    }
    for (const hostilePointers of [null, 42, revoked.proxy]) {
      expect(() => element.resetState(hostilePointers as never)).to.not.throw();
    }
    element.enabledActions = revoked.proxy as never;
    await element.updateComplete;
    element.enabledActions = 'save' as never;
    await element.updateComplete;
    for (const hostileCatalog of [null, revoked.proxy]) {
      element.catalog = hostileCatalog as never;
      await element.updateComplete;
      expect(element.status).to.equal('error');
    }
  });

  it('contains internal composed child events and inline edit input events inside the shadow boundary', async () => {
    const escaped: string[] = [];
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    for (const type of ['input', 'change', 'lr-input', 'lr-change', 'lr-focus', 'lr-blur', 'lr-clear', 'lr-close', 'lr-hide', 'lr-citation-activate']) {
      wrapper.addEventListener(type, event => escaped.push(event.type));
    }
    const viewEl = document.createElement('lr-gen-view') as LyraGenViewElement;
    viewEl.catalog = initialCatalog;
    viewEl.editable = true;
    viewEl.document = view(initialCatalog, {
      id: 'root', type: 'stack', children: [
        { id: 'field', type: 'input', props: { label: 'Query', value: 'start' }, bindings: { value: '/query' } },
        { id: 'alert', type: 'alert', props: { variant: 'neutral', closable: true }, text: 'Notice' },
        { id: 'cite', type: 'citation', props: { sourceId: 's1', label: 'Source' } },
      ],
    });
    const publicState: unknown[] = [];
    wrapper.addEventListener('lr-gen-state-change', event => publicState.push((event as CustomEvent).detail));
    wrapper.append(viewEl);
    await waitUntil(() => viewEl.status === 'ready', 'Containment view ready', { timeout: 10000 });

    const fieldEl = node(viewEl, 'field') as HTMLElement & { value: string };
    fieldEl.value = 'updated';
    fieldEl.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'updated' } }));
    fieldEl.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: 'updated' } }));
    fieldEl.dispatchEvent(new CustomEvent('lr-focus', { bubbles: true, composed: true }));
    fieldEl.dispatchEvent(new CustomEvent('lr-blur', { bubbles: true, composed: true }));
    fieldEl.dispatchEvent(new CustomEvent('lr-clear', { bubbles: true, composed: true }));
    node(viewEl, 'alert').dispatchEvent(new CustomEvent('lr-hide', { bubbles: true, composed: true }));
    node(viewEl, 'alert').dispatchEvent(new CustomEvent('lr-close', { bubbles: true, composed: true }));
    node(viewEl, 'cite').dispatchEvent(new CustomEvent('lr-citation-activate', { bubbles: true, composed: true, detail: { sourceId: 's1' } }));
    // Synthetic composed native input/change from an element inside the surface must also be contained.
    const surface = viewEl.shadowRoot!.querySelector('[part="surface"]')!;
    const editInput = document.createElement('input');
    surface.append(editInput);
    editInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    editInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    editInput.remove();

    expect(escaped).to.deep.equal([]);
    expect(publicState.length).to.equal(1);
  });

  it('contains events that no role declares, and leaves native clicks alone', async () => {
    const catalog = dashboardCatalog();
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const escaped: string[] = [];
    for (const type of ['lr-node-activate', 'lr-log-select', 'click']) wrapper.addEventListener(type, event => escaped.push(event.type));
    const viewEl = document.createElement('lr-gen-view') as LyraGenViewElement;
    viewEl.catalog = catalog;
    viewEl.document = view(catalog, { id: 'root', type: 'stack', children: [
      { id: 'net', type: 'graph', props: { label: 'Net', nodes: [{ id: 'a', label: 'A' }], edges: [] } },
      { id: 'logs', type: 'log-viewer', props: { label: 'Logs', entries: [{ id: 'e1', timestamp: '2026-11-24T09:00:00Z', level: 'info', message: 'Started' }] } },
    ] });
    wrapper.append(viewEl);
    await waitUntil(() => viewEl.status === 'ready', 'Undeclared events view ready', { timeout: 10000 });
    const heard: string[] = [];
    node(viewEl, 'net').addEventListener('lr-node-activate', event => heard.push(event.type));
    for (const [id, type] of [['net', 'lr-node-activate'], ['logs', 'lr-log-select']] as const) {
      node(viewEl, id).dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
    }
    node(viewEl, 'net').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(heard).to.deep.equal(['lr-node-activate']);
    expect(escaped).to.deep.equal(['click']);
  });

  it('stops only the clicks an action uses, also while and after a button is part of the view', async () => {
    const paragraph: LyraGenNode = { id: 'p', type: 'text', text: 'Read me' };
    const idle: LyraGenNode = { id: 'idle', type: 'button', text: 'Idle' };
    const acting: LyraGenNode = { id: 'act', type: 'button', text: 'Go', action: { name: 'go' } };
    const catalog = createCatalog({ ...initialCatalog, actions: { go: { payload: { type: 'null' } } } });
    const page = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'root', type: 'stack', children });
    const element = await mounted(catalog, page(paragraph));
    const reached: string[] = [];
    let actions = 0;
    element.parentElement!.addEventListener('click', event => { if (event.composedPath().includes(element)) reached.push('click'); });
    element.parentElement!.addEventListener('lr-custom', () => reached.push('lr-custom'));
    element.addEventListener('lr-gen-action', () => actions++);
    const click = (id: string): string[] => { reached.length = 0; node(element, id).click(); return [...reached]; };
    const show = async (root: LyraGenNode, revision: number): Promise<void> => {
      element.document = view(catalog, root, revision);
      expect((await element.whenSettled(revision)).outcome).to.equal('ready');
    };
    expect(click('p')).to.deep.equal(['click']);
    await show(page(paragraph, idle, acting), 1);
    expect(click('p'), 'beside buttons').to.deep.equal(['click']);
    expect(click('idle'), 'a button without an action').to.deep.equal(['click']);
    expect(click('act'), 'the view reports this one as an action').to.deep.equal([]);
    expect(actions).to.equal(1);
    await show(page(paragraph), 2);
    expect(click('p'), 'after the buttons are gone').to.deep.equal(['click']);
    reached.length = 0;
    node(element, 'p').dispatchEvent(new CustomEvent('lr-custom', { bubbles: true, composed: true }));
    expect(reached).to.deep.equal([]);
  });

  it('keeps the focus on an aria-disabled item while live data changes', async () => {
    const catalog = dashboardCatalog();
    const element = await mounted(catalog, { id: 'root', type: 'stack', children: [
      { id: 'tasks', type: 'kanban', props: { label: 'Board', columns: [{ id: 'todo', label: 'To do' }], cards: [{ id: 'c1', column: 'todo', label: 'Blocked', disabled: true }] }, liveReads: { label: '/title' } },
      { id: 'other', type: 'button', text: 'Other' },
    ] }, { title: 'One' });
    const board = node(element, 'tasks');
    await waitUntil(() => board.shadowRoot?.querySelector('[aria-disabled="true"][tabindex="0"]'), 'disabled card rendered');
    const card = board.shadowRoot!.querySelector<HTMLElement>('[aria-disabled="true"][tabindex="0"]')!;
    card.focus();
    expect(board.shadowRoot!.activeElement === card).to.equal(true);
    element.liveData = { title: 'Two' };
    await element.updateComplete;
    await element.whenSettled();
    expect((board as HTMLElement & { label: string }).label).to.equal('Two');
    expect(board.shadowRoot!.activeElement === card).to.equal(true);
  });

  it('preserves child-owned aria-busy="true" across liveData updates', async () => {
    const busyCatalog = createCatalog({
      id: 'busy-child', version: '1',
      components: {
        widget: { tag: 'div', properties: { title: { type: 'string' } } },
      },
    });
    const element = await mounted(busyCatalog, { id: 'w', type: 'widget', props: { title: 'one' }, liveReads: { title: '/t' } }, { t: 'one' });
    const widget = node(element, 'w');
    widget.setAttribute('aria-busy', 'true');
    element.liveData = { t: 'two' };
    await element.updateComplete;
    expect(widget.title).to.equal('two');
    expect(widget.getAttribute('aria-busy')).to.equal('true');
  });

  it('suppresses child bound and action events when the host or an ancestor is inert', async () => {
    const inertCatalog = createCatalog({
      id: 'inert-check', version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        field: { tag: 'input', properties: { value: { type: 'string' } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
        btn: { tag: 'button', properties: {}, text: true, events: ['click'] },
      },
      actions: { ping: { payload: { type: 'null' } } },
    });
    const doc = view(inertCatalog, {
      id: 'root', type: 'stack', children: [
        { id: 'f', type: 'field', props: { value: 'init' }, bindings: { value: '/f' } },
        { id: 'b', type: 'btn', text: 'Go', action: { name: 'ping', payload: null } },
      ],
    });
    const ancestor = await fixture<HTMLElement>(html`<div><lr-gen-view .catalog=${inertCatalog} .document=${doc}></lr-gen-view></div>`);
    const element = ancestor.querySelector<LyraGenViewElement>('lr-gen-view')!;
    await waitUntil(() => element.status === 'ready');
    let stateChanges = 0;
    let actions = 0;
    element.addEventListener('lr-gen-state-change', () => stateChanges++);
    element.addEventListener('lr-gen-action', () => actions++);

    const fireBoth = () => {
      const input = node(element, 'f') as HTMLInputElement;
      input.value = 'changed';
      input.dispatchEvent(new Event('input'));
      node(element, 'b').dispatchEvent(new Event('click'));
    };

    // Host itself inert (e.g. SSR staging).
    element.inert = true;
    fireBoth();
    await Promise.resolve();
    expect([stateChanges, actions]).to.deep.equal([0, 0]);

    // Light-DOM ancestor inert (e.g. modal backdrop).
    element.inert = false;
    ancestor.inert = true;
    fireBoth();
    await Promise.resolve();
    expect([stateChanges, actions]).to.deep.equal([0, 0]);

    // Once active again, both work.
    ancestor.inert = false;
    fireBoth();
    await Promise.resolve();
    expect([stateChanges, actions]).to.deep.equal([1, 1]);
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
