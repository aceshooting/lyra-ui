import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createCatalog } from '../../src/catalog.js';
import { applyViewPatch } from '../../src/runtime.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import { LyraGenFunctionRegistry } from '../../src/functions.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';

const nextFrame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => resolve()));
function catalog(prepared: (title: unknown) => void = () => {}): LyraGenCatalog {
  return createCatalog({ id: 'performance', version: '1', components: {
    group: { tag: 'div', properties: {}, children: true },
    item: { tag: 'p', properties: { title: { type: 'string' }, label: { type: 'string' } }, text: true, prepareProperties: props => { prepared(props['title']); return props; } },
    field: { tag: 'input', properties: { value: { type: 'string' }, name: { type: 'string' } }, bindings: { value: { property: 'value', event: 'input' } } },
  } });
}
/** `count` items under one group; every tenth item shows `/values/<index>` from live data. */
function view(count: number, extra: readonly LyraGenNode[] = []): LyraGenView {
  const children: LyraGenNode[] = [...extra];
  for (let index = 0; index < count; index++) {
    children.push({ id: `item-${index}`, type: 'item', props: { title: 'initial' }, text: `Item ${index}`, ...(index % 10 === 0 ? { liveReads: { title: `/values/${index}` } } : {}) });
  }
  return { version: '1', surfaceId: 'performance', revision: 0, catalog: { id: 'performance', version: '1' }, root: { id: 'root', type: 'group', children } };
}
const live = (count: number, value: string): JsonValue => ({ values: Object.fromEntries(Array.from({ length: count }, (_, index) => [String(index), value])), show: value.endsWith('odd') });
const node = (element: LyraGenViewElement, id: string): HTMLElement => element.shadowRoot!.querySelector<HTMLElement>(`[data-gen-id="${id}"]`)!;
/** Animation frames elapsed while `work` runs. */
async function framesDuring(work: () => Promise<unknown>): Promise<number> {
  let frames = 0, counting = true;
  const count = (): void => { if (!counting) return; frames++; requestAnimationFrame(count); };
  requestAnimationFrame(count);
  try { await work(); } finally { counting = false; }
  return frames;
}

describe('generated view render performance', () => {
  it('commits small and 500-node documents within a few animation frames', async () => {
    const source = catalog();
    for (const [count, budget] of [[100, 4], [500, 14]] as const) {
      // A busy machine only ever adds frames, so the quickest of a few renders is the one that measures the code.
      let frames = Infinity;
      for (let attempt = 0; attempt < 4 && frames > budget; attempt++) {
        const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${source}></lr-gen-view>`);
        frames = Math.min(frames, await framesDuring(async () => {
          const ready = oneEvent(element, 'lr-gen-ready');
          element.document = view(count);
          await ready;
        }));
        expect(element.shadowRoot!.querySelectorAll('[data-gen-id]').length).to.equal(count + 1);
        element.remove();
      }
      expect(frames, `${count} nodes`).to.be.at.most(budget);
    }
  });

  it('commits a large view while live data ticks every frame and converges to the final values', async function () {
    this.timeout(20000);
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog()}></lr-gen-view>`);
    let readyAtTick = -1, tick = 0, readyEvents = 0;
    element.addEventListener('lr-gen-ready', () => { readyEvents++; if (readyAtTick < 0) readyAtTick = tick; });
    element.document = view(500);
    // The ticks go on until the document commits, however slow the machine is: a view they starve never does.
    for (; tick < 50 || (readyAtTick < 0 && tick < 400); tick++) {
      element.liveData = live(500, `tick ${tick}`);
      await nextFrame();
    }
    const last = `tick ${tick - 1}`;
    expect(readyAtTick, 'the document committed before the ticks stopped').to.be.at.least(0);
    await waitUntil(() => element.status === 'ready' && node(element, 'item-490').title === last, 'Final live values render', { timeout: 10000 });
    expect(node(element, 'item-0').title).to.equal(last);
    expect(node(element, 'item-1').title).to.equal('initial');
    expect(element.shadowRoot!.querySelectorAll('[data-gen-id]').length).to.equal(501);
    expect(readyEvents).to.equal(1);
  });

  it('does a bounded amount of checking for one live update, whatever else the live data holds', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog()} .liveData=${live(500, 'first')}></lr-gen-view>`);
    const ready = oneEvent(element, 'lr-gen-ready');
    element.document = view(500);
    await ready;
    let inspected = 0, weakSets = 0;
    const counted = <T extends object>(target: T): T => new Proxy(target, {
      ownKeys(value) { const keys = Reflect.ownKeys(value); inspected += keys.length; return keys; },
      getOwnPropertyDescriptor(value, key) { inspected++; return Reflect.getOwnPropertyDescriptor(value, key); },
    });
    const originalWeakSet = globalThis.WeakSet;
    globalThis.WeakSet = new Proxy(originalWeakSet, { construct(target, args, self) { weakSets++; return Reflect.construct(target, args, self) as object; } });
    try {
      const next = live(500, 'second') as Record<string, JsonValue>;
      element.liveData = counted({ ...next, values: counted(next['values'] as object) as JsonValue });
      await waitUntil(() => node(element, 'item-490').title === 'second', 'The live update renders', { timeout: 10000 });
    } finally { globalThis.WeakSet = originalWeakSet; }
    // Fifty nodes follow a two-step pointer each; the 450 values no node shows are never inspected.
    expect(inspected, 'live members inspected').to.be.at.most(100);
    expect(weakSets, 'cycle sets allocated').to.be.at.most(2);
  });

  it('re-prepares only nodes that read changed sources and keeps every element across a live tick', async () => {
    const prepared: unknown[] = [];
    // Every item computes a label from a literal, so a host function call marks each node preparation.
    let preparations = 0;
    const functions = new LyraGenFunctionRegistry(new Map([['mark', { arguments: { type: 'string' }, result: { type: 'string' }, run: (value: JsonValue) => { preparations++; return value; } }]]));
    const mark = { label: { fn: 'mark', arg: { value: 'marked' } } };
    const extra: LyraGenNode[] = [
      { id: 'field', type: 'field', props: { name: 'name', value: 'Original' }, bindings: { value: '/name' } },
      { id: 'shown', type: 'item', props: { title: 'shown' }, visible: { source: 'live', pointer: '/show', op: 'truthy' }, computes: mark },
      { id: 'echo', type: 'item', props: { title: 'echo' }, reads: { title: '/name' }, computes: mark },
    ];
    const document = view(100, extra);
    const root = { ...document.root, children: document.root.children!.map(child => child.type === 'item' ? { ...child, computes: mark } : child) };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog(title => prepared.push(title))} .functions=${functions} .liveData=${live(100, 'even')} .document=${{ ...document, root }}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Initial view is ready');
    const before = [...element.shadowRoot!.querySelectorAll<HTMLElement>('[data-gen-id]')];
    expect(node(element, 'shown').hidden).to.equal(true);
    let readyEvents = 0;
    element.addEventListener('lr-gen-ready', () => readyEvents++);

    expect((node(element, 'item-1') as unknown as { label: string }).label).to.equal('marked');
    prepared.length = 0;
    preparations = 0;
    element.liveData = live(100, 'odd');
    await element.updateComplete;
    await waitUntil(() => element.status === 'ready', 'Live tick settles');
    expect(prepared.filter(title => title === 'odd').length, 'every live-reading item re-prepared').to.equal(10);
    expect(prepared.length).to.equal(10);
    expect(preparations, 'only the ten live-reading items and the live visibility node re-prepared').to.equal(11);
    expect(node(element, 'item-10').title).to.equal('odd');
    expect(node(element, 'item-11').title).to.equal('initial');
    expect(node(element, 'shown').hidden).to.equal(false);
    const after = [...element.shadowRoot!.querySelectorAll<HTMLElement>('[data-gen-id]')];
    expect(after.length).to.equal(before.length);
    expect(after.every((entry, index) => entry === before[index])).to.equal(true);
    expect(readyEvents).to.equal(0);

    // A state edit re-prepares its readers but no live-only node.
    prepared.length = 0;
    preparations = 0;
    const field = node(element, 'field') as HTMLInputElement;
    field.value = 'Edited';
    field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await element.updateComplete;
    await waitUntil(() => node(element, 'echo').title === 'Edited', 'State read follows the edit');
    expect(prepared).to.deep.equal(['Edited']);
    expect(preparations, 'only the state reader re-prepared').to.equal(1);
    expect(field.value).to.equal('Edited');
  });

  it('skips DOM attribute writes on untouched static nodes across liveData ticks and single-node patches', async () => {
    const source = catalog();
    const initial = view(60);
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${source} .liveData=${live(60, 'tick-0')} .document=${initial}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Initial view ready');
    let untouchedAttrWrites = 0;
    const origRemove = Element.prototype.removeAttribute;
    const origSet = Element.prototype.setAttribute;
    const isUntouchedStatic = (target: Element): boolean => {
      const id = target.getAttribute('data-gen-id');
      return typeof id === 'string' && id.startsWith('item-') && Number(id.slice(5)) % 10 !== 0;
    };
    Element.prototype.removeAttribute = function (name: string) {
      if (isUntouchedStatic(this)) untouchedAttrWrites += 1;
      return origRemove.call(this, name);
    };
    Element.prototype.setAttribute = function (name: string, value: string) {
      if (isUntouchedStatic(this)) untouchedAttrWrites += 1;
      return origSet.call(this, name, value);
    };
    try {
      for (let tick = 1; tick <= 10; tick += 1) {
        element.liveData = live(60, `tick-${tick}`);
        await waitUntil(() => node(element, 'item-0').title === `tick-${tick}`);
      }
      expect(untouchedAttrWrites, 'liveData ticks must not rewrite attributes on untouched static nodes').to.equal(0);

      let current = initial;
      for (let step = 1; step <= 5; step += 1) {
        const patched = applyViewPatch(current, {
          surfaceId: current.surfaceId,
          expectedRevision: current.revision,
          operations: [{ op: 'set', nodeId: 'item-0', prop: 'label', value: `Step ${step}` }],
        }, source);
        expect(patched.ok).to.equal(true);
        if (!patched.ok) throw new Error('expected valid patch');
        current = patched.value;
        element.document = current;
        await waitUntil(() => element.status === 'ready' && (node(element, 'item-0') as unknown as { label: string }).label === `Step ${step}`);
      }
      expect(untouchedAttrWrites, 'single-node patches must not rewrite attributes on untouched static nodes').to.equal(0);
    } finally {
      Element.prototype.removeAttribute = origRemove;
      Element.prototype.setAttribute = origSet;
    }
  });

  it('restores an unbound control to its authored value after native form reset', async () => {
    const formCatalog = createCatalog({
      id: 'perf-form',
      version: '1',
      components: {
        form: { tag: 'form', properties: {}, children: true },
        field: {
          tag: 'input',
          properties: { value: { type: 'string' }, name: { type: 'string' } },
          bindings: { value: { event: 'input', property: 'value' } },
        },
      },
    });
    const doc: LyraGenView = {
      version: '1',
      surfaceId: 'perf-form',
      revision: 0,
      catalog: { id: 'perf-form', version: '1' },
      root: {
        id: 'form',
        type: 'form',
        children: [{ id: 'name', type: 'field', props: { name: 'name', value: 'Ada' } }],
      },
    };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${formCatalog} .document=${doc}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Form view ready');
    const form = node(element, 'form') as unknown as HTMLFormElement;
    const input = node(element, 'name') as unknown as HTMLInputElement;
    expect(input.value).to.equal('Ada');
    input.value = 'Grace';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await element.updateComplete;
    form.reset();
    await waitUntil(() => input.value === 'Ada', 'Native form reset restores authored Ada');
  });

  it('updates isolated fallback text and label when strings change without a locale change', async () => {
    const isoCatalog = createCatalog({
      id: 'perf-iso',
      version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        text: { tag: 'p', properties: {}, text: true },
      },
    });
    const doc: LyraGenView = {
      version: '1',
      surfaceId: 'perf-iso',
      revision: 0,
      catalog: { id: 'perf-iso', version: '1' },
      root: {
        id: 'root',
        type: 'stack',
        children: [
          { id: 'ok', type: 'text', text: 'Kept' },
          { id: 'broken', type: 'missing-role' },
        ],
      },
    };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view recovery="isolate" .catalog=${isoCatalog} .document=${doc}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Isolated view ready');
    const fallback = (): HTMLElement => element.shadowRoot!.querySelector<HTMLElement>('[part="isolated"]')!;
    element.strings = { genViewInvalid: 'Unavailable' };
    await element.updateComplete;
    await waitUntil(() => fallback().textContent === 'Unavailable' && fallback().getAttribute('aria-label') === 'Unavailable', 'Isolated fallback updates strings');
  });

  it('re-emits live.refused warnings when an identical tree with liveReads or repeat is submitted as a new revision', async () => {
    const liveCatalog = createCatalog({
      id: 'perf-live-refused',
      version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        box: { tag: 'div', properties: { items: { type: 'array', items: { type: 'string' }, maxItems: 2 } }, children: true },
        item: { tag: 'span', properties: { title: { type: 'string' } } },
      },
    });
    const root: LyraGenNode = {
      id: 'root',
      type: 'stack',
      children: [
        { id: 'reader', type: 'box', props: { items: ['own'] }, liveReads: { items: '/items' } },
        { id: 'rep', type: 'box', repeat: { from: 'live', items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'item', itemReads: { title: '/id' } }] },
      ],
    };
    const makeDoc = (revision: number): LyraGenView => ({
      version: '1',
      surfaceId: 'perf-refused',
      revision,
      catalog: { id: 'perf-live-refused', version: '1' },
      root,
    });
    const warnings: { readonly code: string; readonly path: string }[][] = [];
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view
      .catalog=${liveCatalog}
      .liveData=${{ items: 'none', rows: 'bad' }}
      .document=${makeDoc(0)}
      @lr-gen-warning=${(event: CustomEvent<{ diagnostics: readonly { code: string; path: string }[] }>) => {
        warnings.push(event.detail.diagnostics.map(({ code, path }) => ({ code, path })));
      }}
    ></lr-gen-view>`);
    await element.whenSettled(0);
    expect(warnings.length).to.equal(1);
    expect(warnings[0]!.map(d => d.path).sort()).to.deep.equal([
      '/root/children/0/liveReads/items',
      '/root/children/1/repeat',
    ]);
    element.document = makeDoc(1);
    await element.whenSettled(1);
    expect(warnings.length, 'new revision re-emits live.refused warnings').to.equal(2);
    expect(warnings[1]!.map(d => d.path).sort()).to.deep.equal([
      '/root/children/0/liveReads/items',
      '/root/children/1/repeat',
    ]);
  });

  it('re-applies non-initial properties on reused nodes across unrelated live updates and same-tree revisions', async () => {
    const detailsCatalog = createCatalog({
      id: 'perf-details',
      version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        disclosure: { tag: 'details', properties: { open: { type: 'boolean' } }, text: true },
        ticker: { tag: 'p', properties: { title: { type: 'string' } }, text: true },
      },
    });
    const root: LyraGenNode = {
      id: 'root',
      type: 'stack',
      children: [
        { id: 'panel', type: 'disclosure', props: { open: true }, text: 'Summary' },
        { id: 'live', type: 'ticker', props: { title: 'a' }, liveReads: { title: '/tick' }, text: 'Live' },
      ],
    };
    const makeDoc = (revision: number): LyraGenView => ({
      version: '1',
      surfaceId: 'perf-details',
      revision,
      catalog: { id: 'perf-details', version: '1' },
      root,
    });
    const element = await fixture<LyraGenViewElement>(html`
      <lr-gen-view .catalog=${detailsCatalog} .liveData=${{ tick: 't0' }} .document=${makeDoc(0)}></lr-gen-view>
    `);
    await waitUntil(() => element.status === 'ready', 'Initial details view ready');
    const details = node(element, 'panel') as HTMLDetailsElement;
    expect(details.open).to.equal(true);

    details.open = false;
    element.liveData = { tick: 't1' };
    await waitUntil(() => node(element, 'live').title === 't1', 'Live tick rendered');
    expect(details.open, 'unrelated live update reopens non-initial details.open').to.equal(true);

    details.open = false;
    element.document = makeDoc(1);
    await element.whenSettled(1);
    expect(details.open, 'same-tree new revision reopens non-initial details.open').to.equal(true);
  });

  it('restores authored text on a reused node when a contentEditable text node is mutated in place', async () => {
    const editableCatalog = createCatalog({
      id: 'perf-editable',
      version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        note: { tag: 'div', properties: { contentEditable: { type: 'string' } }, text: true },
      },
    });
    const root: LyraGenNode = {
      id: 'root',
      type: 'stack',
      children: [{ id: 'note', type: 'note', props: { contentEditable: 'true' }, text: 'Ada' }],
    };
    const makeDoc = (revision: number): LyraGenView => ({
      version: '1',
      surfaceId: 'perf-editable',
      revision,
      catalog: { id: 'perf-editable', version: '1' },
      root,
    });
    const element = await fixture<LyraGenViewElement>(html`
      <lr-gen-view .catalog=${editableCatalog} .document=${makeDoc(0)}></lr-gen-view>
    `);
    await waitUntil(() => element.status === 'ready', 'Initial editable view ready');
    const note = node(element, 'note');
    expect(note.textContent).to.equal('Ada');
    const textNode = note.firstChild as Text;
    textNode.data = 'Axda';
    expect(note.textContent).to.equal('Axda');

    element.document = makeDoc(1);
    await element.whenSettled(1);
    expect(note.textContent, 'unchanged revision restores authored text').to.equal('Ada');
  });

  it('restores aria-busy on a reused partial preview node if the child removed its own aria-busy', async () => {
    const previewCatalog = createCatalog({
      id: 'perf-partial-busy',
      version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        card: { tag: 'div', properties: { title: { type: 'string' } }, text: true },
      },
    });
    const makeView = (otherText: string): LyraGenView => ({
      version: '1',
      surfaceId: 'perf-partial-busy',
      revision: 0,
      catalog: { id: 'perf-partial-busy', version: '1' },
      root: {
        id: 'root',
        type: 'stack',
        children: [
          { id: 'kept', type: 'card', props: { title: 'Revenue' }, text: '100' },
          { id: 'other', type: 'card', props: { title: 'Status' }, text: otherText },
        ],
      },
    });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${previewCatalog}></lr-gen-view>`);
    element.partial = { view: makeView('first'), partialNodes: ['kept', 'other'], sequence: 1, receivedCodeUnits: 10 };
    await waitUntil(() => node(element, 'kept')?.getAttribute('aria-busy') === 'true', 'First preview sets aria-busy');
    // Simulate a child component (such as lr-stat with loading=false) clearing aria-busy during its own update.
    node(element, 'kept').removeAttribute('aria-busy');
    expect(node(element, 'kept').getAttribute('aria-busy')).to.equal(null);

    element.partial = { view: makeView('second'), partialNodes: ['kept', 'other'], sequence: 2, receivedCodeUnits: 20 };
    await waitUntil(() => node(element, 'other').textContent === 'second', 'Second preview commits');
    expect(node(element, 'kept').getAttribute('aria-busy'), 'second preview restores aria-busy on unchanged partial node').to.equal('true');
  });
});
