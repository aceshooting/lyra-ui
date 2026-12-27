/** What a generated view keeps on screen and reports when host code, a component or the document changes in the middle of a step. */
import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureReentrantUpdateWarning } from '../../../lyra-ui/test/expected-lit-update.js';
import { createCatalog } from '../../src/catalog.js';
import { LyraGenFunctionRegistry } from '../../src/functions.js';
import { validateView } from '../../src/runtime.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenStateChange } from '../../src/gen-view.class.js';
import type { JsonValue, LyraGenCatalog, LyraGenComponent, LyraGenNode, LyraGenSchema, LyraGenView } from '../../src/types.js';

const text: LyraGenSchema = { type: 'string' };
const payload: LyraGenSchema = { type: 'object', properties: { value: text }, additionalProperties: false };
/** Runs once inside the trusted adapter of a `probe` node, while the next tree is prepared. */
let during: (() => void) | undefined;
/** Runs once when the current render writes the `probe` element's property. */
let onWrite: (() => void) | undefined;
const once = (step: 'during' | 'onWrite'): void => { const run = step === 'during' ? during : onWrite; if (step === 'during') during = undefined; else onWrite = undefined; run?.(); };
customElements.define('gen-sequence-probe', class extends HTMLElement { #label = ''; get label(): string { return this.#label; } set label(value: string) { this.#label = value; once('onWrite'); } });
/** Settles only as its test decides. */
class PacedChild extends HTMLElement {
  label = '';
  resolve: (value: boolean) => void = () => undefined;
  reject: (error: Error) => void = () => undefined;
  updateComplete: Promise<boolean> = new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
}
customElements.define('gen-sequence-paced', PacedChild);
customElements.define('gen-sequence-restless', class extends HTMLElement { readonly updateComplete = Promise.resolve(false); });

const never = new Promise<void>(() => undefined);
const components: Record<string, LyraGenComponent> = {
  stack: { tag: 'div', properties: {}, children: true, slots: ['nav'] },
  panel: { tag: 'section', properties: { label: text }, children: true },
  text: { tag: 'p', properties: { title: text }, text: true },
  form: { tag: 'form', properties: {}, children: true, events: ['submit'] },
  field: { tag: 'input', properties: { value: text, disabled: { type: 'boolean' } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
  chooser: { tag: 'span', properties: { value: text }, fieldPurpose: 'general', bindings: { value: { event: 'pick', property: 'value', fromEvent: event => { const { detail } = event as CustomEvent; if (detail === 'throw') throw new Error('adapter'); return detail === 'abstain' ? undefined : detail as unknown; } } } },
  button: { tag: 'button', properties: { disabled: { type: 'boolean' } }, text: true, events: ['click', 'send'], eventPayload: event => { const { detail } = event as CustomEvent; if (detail === 'throw') throw new Error('adapter'); return typeof detail === 'number' ? undefined : detail; } },
  probe: { tag: 'gen-sequence-probe', properties: { label: text }, prepareProperties: props => { once('during'); return props; } },
  paced: { tag: 'gen-sequence-paced', properties: { label: text } },
  restless: { tag: 'gen-sequence-restless', properties: {} },
  waiting: { tag: 'gen-sequence-late', properties: {}, load: () => never },
  empty: { tag: 'gen-sequence-missing', properties: {}, load: () => Promise.resolve() },
};
const catalog = createCatalog({ id: 'sequences', version: '1', components, actions: { save: { payload }, erase: { payload, confirm: true } }, queries: { rows: { params: payload } } });
const view = (children: readonly LyraGenNode[], revision = 0, from: LyraGenCatalog = catalog): LyraGenView => ({ version: '1', surfaceId: 'sequences', revision, catalog: { id: from.id, version: from.version }, root: { id: 'root', type: 'stack', children } });
const node = <T extends HTMLElement = HTMLElement>(element: LyraGenViewElement, id: string): T => element.shadowRoot!.querySelector<T>(`[data-gen-id="${id}"]`)!;
interface Mounted { readonly element: LyraGenViewElement; readonly errors: string[]; readonly actions: unknown[]; readonly states: LyraGenStateChange[] }
async function mounted(children: readonly LyraGenNode[], members: Partial<LyraGenViewElement> = {}, wait = true): Promise<Mounted> {
  const errors: string[] = [], actions: unknown[] = [], states: LyraGenStateChange[] = [];
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const element = document.createElement('lr-gen-view') as LyraGenViewElement;
  Object.assign(element, { catalog, document: view(children) }, members);
  for (const type of ['lr-gen-error', 'lr-gen-warning'] as const) element.addEventListener(type, event => errors.push(...(event as CustomEvent<{ diagnostics: readonly { code: string }[] }>).detail.diagnostics.map(item => item.code)));
  element.addEventListener('lr-gen-action', event => actions.push((event as CustomEvent<{ payload?: unknown }>).detail.payload));
  element.addEventListener('lr-gen-state-change', event => states.push((event as CustomEvent<LyraGenStateChange>).detail));
  host.append(element);
  if (wait) await waitUntil(() => element.status === 'ready', 'Generated view ready', { timeout: 5000 });
  return { element, errors, actions, states };
}
const type = (target: HTMLElement, value: string): void => { (target as HTMLInputElement).value = value; target.dispatchEvent(new Event('input')); };
const fire = (target: HTMLElement, name: string, detail?: unknown): boolean => target.dispatchEvent(new CustomEvent(name, { detail, cancelable: true }));
const field = (id: string, pointer: string, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id, type: 'field', props: { value: 'kept' }, bindings: { value: pointer }, ...extra });
const probe = (label: string): LyraGenNode => ({ id: 'probe', type: 'probe', props: { label } });

describe('lr-gen-view edits and actions', () => {
  it('leaves state alone when an adapter throws, abstains or proposes a value of another type', async () => {
    const { element, errors, states } = await mounted([{ id: 'pick', type: 'chooser', props: { value: 'one' }, bindings: { value: '/pick' } }]);
    for (const [detail, code] of [['throw', 'state.schema'], ['abstain', undefined], [7, 'state.schema']] as const) {
      errors.length = 0;
      fire(node(element, 'pick'), 'pick', detail);
      expect(errors).to.deep.equal(code ? [code] : []);
    }
    expect(states.length).to.equal(0);
    fire(node(element, 'pick'), 'pick', 'two');
    expect(states.map(state => state.values)).to.deep.equal([{ pick: 'two' }]);
  });

  it('refuses an edit past the state limit and restores the shown value', async () => {
    const { element, errors, states } = await mounted([field('a', '/a'), field('b', '/b')], { limits: { maxBytes: 900 } });
    type(node(element, 'a'), 'x'.repeat(600));
    expect(states.length).to.equal(1);
    type(node(element, 'b'), 'y'.repeat(600));
    expect(states.length).to.equal(1);
    expect(errors).to.deep.equal(['state.limit']);
    await element.updateComplete;
    await waitUntil(() => (node(element, 'b') as HTMLInputElement).value === 'kept');
  });

  it('sends no action from a disabled control, a broken payload or a form whose part never loaded', async () => {
    const { element, errors, actions } = await mounted([
      { id: 'off', type: 'button', props: { disabled: true }, text: 'Off', action: { name: 'save' } }, { id: 'on', type: 'button', text: 'On', action: { name: 'save' } },
      { id: 'form', type: 'form', action: { name: 'save' }, children: [field('in', '/value'), { id: 'late', type: 'waiting' }] },
    ], {}, false);
    await waitUntil(() => node(element, 'on')?.localName === 'button');
    fire(node(element, 'off'), 'send', { value: 'x' });
    expect([actions, errors]).to.deep.equal([[], []]);
    for (const detail of ['throw', { value: 1n }, { value: document }]) {
      errors.length = 0;
      fire(node(element, 'on'), 'send', detail);
      expect(errors).to.deep.equal(['action.payload']);
    }
    errors.length = 0;
    expect(fire(node(element, 'form'), 'submit')).to.equal(false);
    expect(errors).to.deep.equal(['action.incomplete']);
    expect(actions).to.deep.equal([]);
    fire(node(element, 'on'), 'send', { value: 'x' });
    expect(actions).to.deep.equal([{ value: 'x' }]);
  });

  it('confirms an enabled action, and drops it when the host withdraws the action while the reader decides', async () => {
    const enabled = ['erase'];
    let answer: (value: boolean) => void = () => undefined;
    const { element, actions } = await mounted([{ id: 'go', type: 'button', text: 'Erase', action: { name: 'erase', payload: { value: 'x' } } }], { enabledActions: enabled, confirmAction: () => new Promise<boolean>(resolve => { answer = resolve; }) });
    const confirm = async (before?: () => void): Promise<void> => { fire(node(element, 'go'), 'click', 0); before?.(); answer(true); await Promise.resolve(); await Promise.resolve(); await element.updateComplete; };
    await confirm();
    expect(actions).to.deep.equal([{ value: 'x' }]);
    await confirm(() => { enabled.length = 0; });
    expect(actions.length).to.equal(1);
  });

  it('keeps edits when the host values it would reset to cannot be read any more', async () => {
    const bindingState: Record<string, JsonValue> = { a: 'host' };
    const { element, errors, states } = await mounted([field('a', '/a'), { id: 'form', type: 'form', children: [field('b', '/b')] }], { bindingState });
    type(node(element, 'a'), 'mine');
    bindingState['self'] = bindingState as never;
    element.resetState();
    expect(errors).to.deep.equal(['state.invalid']);
    element.reset();
    expect(errors.length).to.be.greaterThan(1);
    expect(states.at(-1)?.values).to.deep.include({ a: 'mine' });
  });

  it('answers events of the old tree while the next revision is prepared without applying them to it', async () => {
    const { element, states, actions } = await mounted([probe('1'), field('a', '/a'), { id: 'form', type: 'form', action: { name: 'save' }, children: [field('b', '/b')] }]);
    const old = node(element, 'a'), form = node(element, 'form');
    let prevented: boolean[] = [];
    during = () => { prevented = [!fire(form, 'submit'), !fire(form, 'reset')]; type(old, 'typed late'); };
    element.document = view([probe('2'), field('c', '/a'), { id: 'form', type: 'form', children: [field('b', '/b')] }], 1);
    await element.whenSettled(1);
    expect(prevented).to.deep.equal([true, true]);
    expect([states, actions]).to.deep.equal([[], []]);
    expect((node(element, 'c') as HTMLInputElement).value).to.equal('kept');
  });
});

describe('lr-gen-view interrupted renders', () => {
  it('stops without a report when the view leaves the page at any point of a render', async () => {
    // A part whose own adapter failed stays failed for the same document; a render that was only cut short is repeated.
    const leave: readonly [(element: LyraGenViewElement) => void, 'ready' | 'error'][] = [
      [element => { during = () => element.remove(); }, 'ready'], [element => { during = () => { element.remove(); throw new Error('adapter'); }; }, 'error'],
      [element => { onWrite = () => element.remove(); }, 'ready'], [element => { onWrite = () => { element.remove(); throw new Error('setter'); }; }, 'ready'],
    ];
    for (const [index, [arm, after]] of leave.entries()) {
      const { element, errors } = await mounted([probe('1')]);
      const parent = element.parentElement!;
      arm(element);
      element.document = view([probe('2')], 1);
      await element.updateComplete;
      expect(element.isConnected).to.equal(false);
      expect(element.status).to.equal('interrupted');
      expect(errors.filter(code => code !== 'component.properties')).to.deep.equal([]);
      parent.append(element);
      await waitUntil(() => element.status === after, `Renders again after it returns (${index})`);
      if (after === 'ready') expect((node(element, 'probe') as HTMLElement & { label: string }).label).to.equal('2');
    }
  });

  it('retries a failed write with live data that arrived meanwhile, unless an error listener removed the view', async () => {
    for (const removed of [false, true]) await captureReentrantUpdateWarning('lr-gen-view', async () => {
      const { element, errors } = await mounted([{ ...probe('1'), liveReads: { label: '/label' } }], { liveData: { label: 'first' } });
      if (removed) element.addEventListener('lr-gen-error', () => element.remove(), { once: true });
      onWrite = () => { element.liveData = { label: 'third' }; throw new Error('setter'); };
      element.liveData = { label: 'second' };
      await waitUntil(() => errors.length > 0);
      expect(errors).to.deep.equal(['component.properties']);
      if (removed) { expect(element.status).to.equal('interrupted'); return; }
      await waitUntil(() => element.status === 'ready');
      expect((node(element, 'probe') as HTMLElement & { label: string }).label).to.equal('third');
    });
  });

  it('stays silent after a warning listener removed the view', async () => {
    const { element, errors } = await mounted([{ id: 't', type: 'text', text: 'T', liveReads: { title: '/title' } }]);
    element.addEventListener('lr-gen-warning', () => element.remove(), { once: true });
    element.liveData = { title: 5 };
    await waitUntil(() => !element.isConnected);
    expect(errors).to.deep.equal(['live.refused']);
    expect(element.status).to.equal('interrupted');
  });

  it('reports a component that never registers, and one that never settles', async () => {
    const missing = await mounted([{ id: 'gone', type: 'empty' }], {}, false);
    await waitUntil(() => missing.element.status === 'error');
    expect(missing.errors).to.deep.equal(['component.load']);
    const restless = await mounted([{ id: 'busy', type: 'restless' }], {}, false);
    expect((await restless.element.whenSettled()).outcome).to.equal('error');
    expect(restless.errors).to.deep.equal(['component.update']);
  });

  it('ignores a component load that fails after the document became invalid', async () => {
    let reject: (error: Error) => void = () => undefined;
    const slow = createCatalog({ id: 'slow', version: '1', components: { stack: components['stack']!, part: { tag: 'gen-sequence-slow', properties: {}, load: () => new Promise<void>((_, no) => { reject = no; }) } } });
    const { element, errors } = await mounted([], { catalog: slow, document: view([{ id: 'p', type: 'part' }], 0, slow) }, false);
    await element.updateComplete;
    element.document = { version: '1' } as never;
    await element.updateComplete;
    const before = errors.length;
    reject(new Error('offline'));
    await Promise.resolve();
    // wait-reason: a late failure would surface in a macrotask after the rejection.
    await new Promise(resolve => { setTimeout(resolve, 0); });
    expect(errors.length).to.equal(before);
    expect(element.shadowRoot!.querySelector('[part="error"]')).to.not.equal(null);
  });

  it('keeps one readiness check through live updates, and drops it when its component fails or leaves', async () => {
    const children: LyraGenNode[] = [{ id: 'slow', type: 'paced' }, { id: 't', type: 'text', text: 'T', liveReads: { title: '/title' } }];
    const { element, errors } = await mounted(children, { liveData: { title: 'one' } }, false);
    await waitUntil(() => node(element, 'slow')?.localName === 'gen-sequence-paced');
    let ready = 0;
    element.addEventListener('lr-gen-ready', () => ready++);
    element.liveData = { title: 'two' };
    await waitUntil(() => node(element, 't').title === 'two');
    expect(element.status).to.equal('loading');
    node<PacedChild>(element, 'slow').resolve(true);
    await waitUntil(() => element.status === 'ready');
    expect(ready).to.equal(1);
    const second = await mounted(children, {}, false);
    await waitUntil(() => node(second.element, 'slow')?.localName === 'gen-sequence-paced');
    node<PacedChild>(second.element, 'slow').reject(new Error('late'));
    second.element.remove();
    await second.element.updateComplete;
    expect([errors, second.errors]).to.deep.equal([[], []]);
  });

  it('shows a row whose component is still loading, or fails, while the readiness check runs', async () => {
    const children = (row: string): LyraGenNode[] => [{ id: 'slow', type: 'paced' }, { id: 'rows', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: row, ...(row === 'probe' ? { itemReads: { label: '/label' } } : {}) }] }];
    for (const [row, status] of [['waiting', 'loading'], ['probe', 'error']] as const) {
      const { element } = await mounted(children(row), { liveData: { rows: [] } }, false);
      await waitUntil(() => node(element, 'slow')?.localName === 'gen-sequence-paced');
      if (row === 'probe') during = () => { throw new Error('adapter'); };
      element.liveData = { rows: [{ id: 'a', label: 'A' }] };
      await waitUntil(() => element.status === status && node(element, 'row@sa') !== null);
      node<PacedChild>(element, 'slow').resolve(true);
      await element.updateComplete;
      expect(element.status).to.equal(status);
    }
  });
});

describe('lr-gen-view previews, snapshots and state', () => {
  const partial = (label: string, partialNodes: unknown = ['root']) => ({ view: view([field('a', '/a'), { id: 't', type: 'text', text: label }], 1), partialNodes, sequence: 1, receivedCodeUnits: 1 }) as never;

  it('keeps host values given during a preview when the preview ends, whichever way they arrive', async () => {
    const { element } = await mounted([field('a', '/a')], { bindingState: { a: 'one' } });
    const input = (): string => (node(element, 'a') as HTMLInputElement).value;
    element.partial = partial('P');
    await waitUntil(() => node(element, 't') !== null);
    element.bindingState = { a: 'two' };
    await waitUntil(() => input() === 'two');
    Object.assign(element, { partial: partial('Q'), bindingState: { a: 'three' } });
    await waitUntil(() => input() === 'three');
    element.partial = undefined;
    await waitUntil(() => node(element, 't') === null);
    expect(input()).to.equal('three');
  });

  it('shows a preview whose list of open nodes cannot be read, and answers who waits for the replaced revision', async () => {
    const { element } = await mounted([field('a', '/a')]);
    const closed = new Proxy([], { get() { throw new Error('closed'); } });
    for (const [label, list] of [['one', 'root'], ['two', closed]] as const) {
      element.partial = partial(label, list);
      await waitUntil(() => node(element, 't')?.textContent === label);
    }
    element.partial = undefined;
    element.document = view([field('a', '/a')], 2);
    await Promise.resolve();
    element.partial = partial('three');
    expect((await element.whenSettled()).revision).to.equal(2);
  });

  it('restores over a mounted view, but never replaces a revision by other content', async () => {
    const { element } = await mounted([field('a', '/a')]);
    const snapshot = (value: string, revision: number) => ({ version: '1', view: view([field('a', '/a', { props: { value } })], revision), state: { surfaceId: 'sequences', revision, values: { a: value }, dirty: [], owners: { '/a': { nodeId: 'a', property: 'value', type: 'field' } } } });
    const conflict = element.restoreSnapshot(snapshot('other', 0));
    expect(conflict.diagnostics.map(item => item.code)).to.deep.equal(['revision.conflict']);
    const restored = element.restoreSnapshot(snapshot('next', 1));
    expect(restored.ok, JSON.stringify(restored.diagnostics)).to.equal(true);
    await element.whenSettled(1);
    expect((node(element, 'a') as HTMLInputElement).value).to.equal('next');
  });

  it('refuses a host value that breaks its property, and shows the authored value for a state that holds none', async () => {
    const { element, errors } = await mounted([field('a', '/a')]);
    const shown = (): string | undefined => (node(element, 'a') as HTMLInputElement | null)?.value;
    element.bindingState = { a: 5 };
    await waitUntil(() => element.status === 'error');
    expect(errors).to.deep.equal(['state.schema']);
    for (const bindingState of ['text', [1], null]) {
      errors.length = 0;
      element.bindingState = { a: 'good' };
      await waitUntil(() => element.status === 'ready' && shown() === 'good');
      element.bindingState = bindingState;
      await waitUntil(() => shown() === 'kept', `${JSON.stringify(bindingState)} shows ${String(shown())}`);
      expect([element.status, errors]).to.deep.equal(['ready', []]);
    }
  });

  it('has nothing to export while its root is hidden', async () => {
    const hidden = { ...view([]), root: { id: 'root', type: 'stack', visible: { source: 'live', pointer: '/on', op: 'truthy' }, children: [{ id: 't', type: 'text', text: 'T' }] } } as LyraGenView;
    const { element } = await mounted([], { document: hidden, liveData: { on: false } });
    expect(element.exportDisplayedView()).to.equal(undefined);
    element.liveData = { on: true };
    await waitUntil(() => !node(element, 'root').hidden);
    expect(element.exportDisplayedView()?.root.children?.length).to.equal(1);
  });

  it('exports a displayed view that is valid and keeps slots and accessibility', async () => {
    const children: LyraGenNode[] = [
      { id: 'rows', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'text', text: 'Row', slot: 'nav', a11y: { description: 'One row' } }] },
      { id: 'row:sa', type: 'text', text: 'Own' },
    ];
    const { element } = await mounted(children, { liveData: { rows: [{ id: 'a' }, { id: 'b' }] } });
    const shown = element.exportDisplayedView()!;
    expect(validateView(shown, catalog).diagnostics).to.deep.equal([]);
    expect(shown.root.children![0]!.children).to.deep.equal([
      { id: 'row:sa:2', type: 'text', text: 'Row', slot: 'nav', a11y: { description: 'One row' } },
      { id: 'row:sb', type: 'text', text: 'Row', slot: 'nav', a11y: { description: 'One row' } },
    ]);
  });

  it('retries nodes fed by a repeat item when the host replaces its query provider', async () => {
    const children: LyraGenNode[] = [{ id: 'rows', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'probe', itemReads: { label: '/label' } }] }];
    during = () => { throw new Error('adapter'); };
    const { element, errors } = await mounted(children, { liveData: { rows: [{ id: 'a', label: 'A' }] } }, false);
    await waitUntil(() => element.status === 'error');
    expect(errors).to.deep.equal(['component.properties']);
    element.queryProvider = async () => ({});
    await waitUntil(() => element.status === 'ready');
    expect((node(element, 'row@sa') as HTMLElement & { label: string }).label).to.equal('A');
  });
});

describe('lr-gen-view values', () => {
  it('repeats keyed items up to the limit, skips items without a usable key and copies nested parts', async () => {
    const rows: JsonValue = [{ id: 'a', n: 'A' }, { n: 'no key' }, { id: true, n: 'bad key' }, { id: 2, n: 'B' }, { id: 'c', n: 'C' }];
    const { element } = await mounted([{ id: 'rows', type: 'stack', repeat: { items: '/rows', key: '/id', max: 2 }, children: [{ id: 'row', type: 'stack', children: [{ id: 'cell', type: 'text', text: 'x', itemReads: { title: '/n' }, visible: { source: 'item', pointer: '/n', op: 'truthy' } }] }] }], { liveData: { rows } });
    const titles = (): string[] => [...element.shadowRoot!.querySelectorAll<HTMLElement>('[data-gen-type="text"]')].map(item => item.title);
    expect(titles()).to.deep.equal(['A', 'B']);
    element.liveData = { rows: [{ id: 'a', n: 'A2' }, { id: 2, n: 'B' }] };
    await waitUntil(() => titles()[0] === 'A2');
    expect(titles()).to.deep.equal(['A2', 'B']);
  });

  it('computes from what is there, and keeps the authored value for a missing argument, and refuses a format no engine knows', async () => {
    const number: LyraGenSchema = { type: 'number' };
    const functions = new LyraGenFunctionRegistry(new Map([
      ['count', { arguments: { type: 'array', maxItems: 4, items: { anyOf: [number, { type: 'null' }] } }, result: number, run: args => (args as readonly JsonValue[]).filter(item => item !== null).length }],
      ['same', { arguments: number, result: number, run: value => value }],
    ]));
    const live = (pointer: string) => ({ source: 'live' as const, pointer });
    const row = (id: string, compute: object): LyraGenNode => ({ id, type: 'text', text: 'T', props: { title: 'authored' }, computes: { title: compute } } as unknown as LyraGenNode);
    const readable = await mounted([
      row('missing', { fn: 'same', arg: live('/none') }), row('mixed', { fn: 'count', arg: [live('/a'), live('/none'), { value: 1 }], format: { style: 'decimal' } }),
    ], { functions, liveData: { a: 1 } });
    expect(readable.errors).to.deep.equal([]);
    expect(['missing', 'mixed'].map(id => node(readable.element, id).title)).to.deep.equal(['authored', '2']);
    const refused = await mounted([row('format', { fn: 'count', arg: [{ value: 1 }], format: { style: 'unit', unit: 'no-such-unit' } })], { functions, liveData: { a: 1 } }, false);
    await waitUntil(() => refused.element.status === 'error');
    expect(refused.errors).to.deep.equal(['compute.format']);
  });

  it('answers a wait for the committed document while a preview replaces it, and tightened limits reject what the reader typed', async () => {
    const { element, errors } = await mounted([{ id: 'late', type: 'waiting' }], {}, false);
    await element.updateComplete;
    element.partial = { view: view([{ id: 't', type: 'text', text: 'Preview' }], 1), partialNodes: [], sequence: 1, receivedCodeUnits: 1 };
    const settled = element.whenSettled();
    element.document = view([{ id: 't', type: 'text', text: 'Later' }], 2);
    expect(await settled).to.deep.equal({ surfaceId: 'sequences', revision: 0, outcome: 'superseded' });
    const typed = await mounted([field('name', '/name')]);
    type(node(typed.element, 'name'), 'x'.repeat(60));
    typed.element.limits = { maxStringLength: 40 };
    await waitUntil(() => typed.element.status === 'error');
    expect([errors, typed.errors]).to.deep.equal([[], ['limit.string']]);
  });

  it('shows no edit controls when the view leaves while they load', async () => {
    let asked = 0;
    let load: () => void = () => undefined;
    const loaded = new Promise<void>(resolve => { load = resolve; });
    const editModuleLoader = async () => { asked += 1; await loaded; return import('../../src/gen-view-edit.js'); };
    const { element } = await mounted([{ id: 'box', type: 'panel', props: { label: 'Box' }, children: [probe('1')] }], { editable: true, editModuleLoader } as never, false);
    const controls = (): number => element.shadowRoot!.querySelectorAll('[part="edit-controls"]').length;
    await waitUntil(() => asked === 1, 'edit controls requested');
    const host = element.parentNode!;
    element.remove();
    load();
    await aTimeout(50);
    expect([element.status, controls()]).to.deep.equal(['interrupted', 0]);
    host.append(element);
    await waitUntil(() => element.status === 'ready');
    expect((node(element, 'probe') as HTMLElement & { label: string }).label).to.equal('1');
    expect(controls()).to.equal(1);
  });

  it('keeps an edited value when its default no longer fits beside the other edits', async () => {
    const { element, errors, states } = await mounted([field('a', '/a', { props: { value: 'd'.repeat(450) } }), field('b', '/b')], { limits: { maxBytes: 900 } });
    type(node(element, 'a'), 'short');
    type(node(element, 'b'), 'y'.repeat(450));
    expect([states.length, errors]).to.deep.equal([2, []]);
    element.resetState(['/a']);
    expect(states.length).to.equal(2);
    await element.updateComplete;
    expect((node(element, 'a') as HTMLInputElement).value).to.equal('short');
  });

  it('refuses a document whose members cannot be read', async () => {
    const { element, errors } = await mounted([{ id: 't', type: 'text', text: 'Shown' }]);
    const broken = (): never => { throw new Error('hostile'); };
    element.document = new Proxy({}, { getOwnPropertyDescriptor: broken, ownKeys: broken }) as LyraGenView;
    await waitUntil(() => element.status === 'error');
    expect(errors.length).to.equal(1);
    expect(element.shadowRoot!.textContent).to.not.include('hostile');
  });

  it('answers who waits without naming a revision while a preview covers an unfinished one, and resets nothing once removed', async () => {
    const { element } = await mounted([{ id: 'w', type: 'waiting' }], {}, false);
    await element.updateComplete;
    element.partial = { view: view([{ id: 't', type: 'text', text: 'Preview' }], 1), partialNodes: [], sequence: 1, receivedCodeUnits: 1 };
    const settled = element.whenSettled();
    Object.assign(element, { partial: undefined, document: view([{ id: 't', type: 'text', text: 'Next' }], 1) });
    expect(await settled).to.deep.equal({ surfaceId: 'sequences', revision: 0, outcome: 'superseded' });

    const edited = await mounted([field('a', '/a')]);
    type(node(edited.element, 'a'), 'edit');
    edited.element.remove();
    edited.element.resetState();
    expect(edited.states.map(change => change.values)).to.deep.equal([{ a: 'edit' }]);
  });
});
