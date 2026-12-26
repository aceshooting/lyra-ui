import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createCatalog } from '../../src/catalog.js';
import { LyraGenFunctionRegistry } from '../../src/functions.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenErrorDetail, LyraGenWarningDetail, LyraGenQueryRequest, LyraGenSettled, LyraGenStateChange } from '../../src/gen-view.class.js';
import type { LyraGenPartialView } from '../../src/partial-view.js';
import type { JsonValue, LyraGenAction, LyraGenNode, LyraGenView } from '../../src/types.js';

void LyraGenViewElement;
let throwingSets = 0;
class ThrowingProbe extends HTMLElement {
  get boom(): string | undefined { return undefined; }
  set boom(_value: string | undefined) { throwingSets++; throw new Error('Rejected property.'); }
}
customElements.define('gen-lifecycle-throwing', ThrowingProbe);
class Value extends HTMLElement { value = ''; label = ''; }
customElements.define('gen-lifecycle-value', Value);

const catalog = createCatalog({ id: 'lifecycle', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  form: { tag: 'form', properties: {}, children: true, events: ['submit'] },
  field: { tag: 'input', properties: { value: { type: 'string', maxLength: 64 } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
  probe: { tag: 'gen-lifecycle-value', properties: { value: { type: 'string', maxLength: 64 }, label: { type: 'string', maxLength: 64 } } },
  throwing: { tag: 'gen-lifecycle-throwing', properties: { boom: { type: 'string', maxLength: 8 } } },
}, actions: { save: { payload: { type: 'object', properties: { a: { type: 'string', maxLength: 64 } }, additionalProperties: false } } }, queries: { total: { params: { type: 'object', properties: {}, additionalProperties: false } } } });
/** A catalog whose list role records the `items` each preparation receives. */
const listing = (seen: unknown[]) => createCatalog({ id: 'lifecycle', version: '1', components: {
  list: { tag: 'gen-lifecycle-value', properties: { items: { type: 'array', items: { type: 'string', maxLength: 8 }, maxItems: 4 } }, prepareProperties: props => { seen.push(props['items']); return props; } },
} });
const view = (root: LyraGenNode, revision = 0, surfaceId = 'lifecycle'): LyraGenView => ({ version: '1', surfaceId, revision, catalog: { id: 'lifecycle', version: '1' }, root });
const preview = (source: LyraGenView): LyraGenPartialView => ({ view: source, partialNodes: [source.root.id], sequence: 1, receivedCodeUnits: 0 });
const field = (id: string, value: string): LyraGenNode => ({ id, type: 'field', props: { value }, bindings: { value: `/${id}` } });
const stack = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'root', type: 'stack', children });
const node = <T extends HTMLElement = HTMLInputElement>(element: LyraGenViewElement, id: string): T => element.shadowRoot!.querySelector<T>(`[data-gen-id="${id}"]`)!;
async function mounted(root: LyraGenNode, revision = 0): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(root, revision)}></lr-gen-view>`);
  await waitUntil(() => element.status === 'ready', 'Generated view ready', { timeout: 10000 });
  return element;
}
async function edit(element: LyraGenViewElement, id: string, value: string): Promise<void> {
  const control = node(element, id);
  control.value = value;
  const pending = oneEvent(element, 'lr-gen-state-change');
  control.dispatchEvent(new Event('input'));
  await pending;
  await element.updateComplete;
}
/** Resolves with the settled detail, or `'pending'` when nothing settles within the window. */
function settledWithin(promise: Promise<LyraGenSettled>): Promise<LyraGenSettled | 'pending'> {
  // wait-reason: a hanging promise must fail the assertion quickly instead of timing out the test.
  // wait-reason: a deadline that reports a still-pending promise instead of timing the file out.
  return Promise.race([promise, new Promise<'pending'>(resolve => { setTimeout(() => resolve('pending'), 300); })]);
}
/** Lets several animation frames (or their timer fallbacks) pass. */
// wait-reason: callers assert that a preview does NOT land, so there is no state to poll.
const frames = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 400); });

describe('lr-gen-view streaming previews', () => {
  it('admits the bindings of a committed document that arrives at the previewed revision', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .partial=${preview(view(stack(field('a', 'A'))))}></lr-gen-view>`);
    await element.updateComplete;
    element.document = view(stack(field('a', 'A'), field('b', 'B')));
    element.partial = undefined;
    await waitUntil(() => element.status === 'ready', 'Committed view ready', { timeout: 10000 });
    expect(Object.keys(element.surfaceState!.owners).sort()).to.deep.equal(['/a', '/b']);
    expect(element.surfaceState!.values).to.deep.equal({ a: 'A', b: 'B' });
  });

  it('keeps dirty edits when an incomplete preview of the next revision streams in', async () => {
    const element = await mounted(stack(field('a', 'A'), field('b', 'B')));
    await edit(element, 'a', 'Edited');
    element.partial = preview(view(stack(field('b', 'B')), 1));
    await element.updateComplete;
    element.document = view(stack(field('a', 'A'), field('b', 'B')), 1);
    element.partial = undefined;
    await waitUntil(() => element.status === 'ready' && element.surfaceState?.revision === 1, 'Revision 1 ready', { timeout: 10000 });
    expect((element.surfaceState!.values as Record<string, unknown>)['a']).to.equal('Edited');
    expect(element.surfaceState!.dirty).to.deep.equal(['/a']);
  });

  it('rejects a committed revision below the last committed one after a preview', async () => {
    const element = await mounted(stack(field('a', 'A')), 5);
    element.partial = preview(view(stack(field('a', 'A')), 6));
    await element.updateComplete;
    const errors: LyraGenErrorDetail[] = [];
    element.addEventListener('lr-gen-error', event => errors.push((event as CustomEvent<LyraGenErrorDetail>).detail));
    element.document = view(stack(field('a', 'Older')), 3);
    element.partial = undefined;
    await element.updateComplete;
    expect(errors.flatMap(error => error.diagnostics.map(diagnostic => diagnostic.code))).to.include('revision.conflict');
    expect(element.status).to.equal('error');
  });
});

describe('lr-gen-view render failures', () => {
  it('stops retrying a render whose property write throws until an input changes', async () => {
    throwingSets = 0;
    const errors: LyraGenErrorDetail[] = [];
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} @lr-gen-error=${(event: CustomEvent<LyraGenErrorDetail>) => errors.push(event.detail)} .document=${view(stack({ id: 't', type: 'throwing', props: { boom: 'x' } }))}></lr-gen-view>`);
    await waitUntil(() => element.status === 'error', 'Render failed', { timeout: 10000 });
    await frames();
    const attempts = throwingSets;
    await frames();
    expect(throwingSets).to.equal(attempts);
    expect(attempts).to.be.lessThan(3);
    expect(errors.length).to.be.lessThan(3);
  });

  it('stays in the error state after a failed render until an input is fixed', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(stack({ id: 't', type: 'throwing', props: { boom: 'x' } }))}></lr-gen-view>`);
    await waitUntil(() => element.status === 'error', 'Render failed', { timeout: 10000 });
    await frames();
    expect(element.status).to.equal('error');
    expect(element.getAttribute('aria-busy')).to.equal('false');
    element.enabledActions = ['save'];
    await element.updateComplete;
    await frames();
    expect(element.status).to.equal('error');
    expect(element.getAttribute('aria-busy')).to.equal('false');
    element.document = view(stack(field('a', 'A')), 1);
    await waitUntil(() => element.status === 'ready', 'Recovered', { timeout: 10000 });
    expect(node(element, 'a').value).to.equal('A');
  });

  it('shows props instead of failing when live data is an inaccessible proxy', async () => {
    const seen: unknown[] = [];
    const hostile = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('Revoked.'); }, ownKeys() { throw new Error('Revoked.'); } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${listing(seen)} .liveData=${hostile} .document=${view({ id: 'l', type: 'list', props: { items: ['own'] }, liveReads: { items: '/items' } })}></lr-gen-view>`);
    await waitUntil(() => element.status !== 'loading', 'Settled', { timeout: 10000 });
    expect(element.status).to.equal('ready');
    expect(seen.at(-1)).to.deep.equal(['own']);
  });

  it('shows a live value whatever the size or validity of the data no node reads', async () => {
    const seen: unknown[] = [];
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    const live = { ...Object.fromEntries(Array.from({ length: 3000 }, (_, index) => [`row-${index}`, index])), cyclic, items: ['a'] } as unknown as JsonValue;
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${listing(seen)} .liveData=${live} .document=${view({ id: 'l', type: 'list', props: { items: ['own'] }, liveReads: { items: '/items' } })}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Ready', { timeout: 10000 });
    expect(seen.at(-1)).to.deep.equal(['a']);
  });

  it('never invokes an accessor below a live value and falls back to props', async () => {
    const seen: unknown[] = [];
    let reads = 0;
    const items = ['a'];
    Object.defineProperty(items, '0', { enumerable: true, get() { reads++; return 'a'; } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${listing(seen)} .liveData=${{ items }} .document=${view({ id: 'l', type: 'list', props: { items: ['own'] }, liveReads: { items: '/items' } })}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Ready', { timeout: 10000 });
    expect(reads).to.equal(0);
    expect(seen.at(-1)).to.deep.equal(['own']);
  });

  it('shows live values and query results above the default limits, also through a host function', async () => {
    const numbers = { type: 'array', items: { type: 'number' }, maxItems: 5000 } as const;
    const large = createCatalog({ id: 'lifecycle', version: '1', queries: { total: { params: { type: 'object', properties: {}, additionalProperties: false }, result: { type: 'object', properties: { points: numbers }, additionalProperties: false } } }, components: {
      stack: { tag: 'div', properties: {}, children: true },
      plot: { tag: 'gen-lifecycle-value', properties: { value: numbers, label: { type: 'string' } } },
    } });
    const functions = new LyraGenFunctionRegistry(new Map([['size', { arguments: numbers, result: { type: 'string' }, run: value => String((value as number[]).length) }]]));
    const points = Array.from({ length: 3000 }, (_, index) => index);
    const root = stack(
      { id: 'live', type: 'plot', props: { value: [1] }, liveReads: { value: '/points' }, computes: { label: { fn: 'size', arg: { source: 'live', pointer: '/points' } } } },
      { id: 'query', type: 'plot', props: { value: [1] }, dataQuery: { name: 'total' }, liveReads: { value: '/points' } });
    const errors: string[] = [];
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${large} .functions=${functions} .liveData=${{ points }} .queryProvider=${() => ({ points })}
      @lr-gen-error=${(event: CustomEvent<LyraGenErrorDetail>) => errors.push(...event.detail.diagnostics.map(diagnostic => diagnostic.code))} @lr-gen-warning=${(event: CustomEvent<LyraGenWarningDetail>) => errors.push(...event.detail.diagnostics.map(diagnostic => diagnostic.code))} .document=${view(root)}></lr-gen-view>`);
    const shown = (id: string): number => (node(element, id) as unknown as { value: readonly number[] }).value.length;
    await waitUntil(() => element.status === 'ready' && shown('query') === 3000, 'The query result shows', { timeout: 5000 });
    expect(shown('live')).to.equal(3000);
    expect((node(element, 'live') as unknown as { label: string }).label).to.equal('3000');
    expect(errors).to.deep.equal([]);
  });

  it('reports a live value its property refuses once, until the property shows a live value again', async () => {
    const seen: unknown[] = [], details: LyraGenWarningDetail[] = [];
    const root: LyraGenNode = { id: 'l', type: 'list', props: { items: ['own'] }, liveReads: { items: '/items' } };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${listing(seen)} @lr-gen-error=${() => { throw new Error('A refused live value is no failure.'); }} @lr-gen-warning=${(event: CustomEvent<LyraGenWarningDetail>) => details.push(event.detail)} .document=${view(root)}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Ready', { timeout: 5000 });
    const publish = async (live: JsonValue): Promise<unknown> => { element.liveData = live; await element.updateComplete; return (node(element, 'l') as unknown as { items: unknown }).items; };
    expect(await publish({ items: null })).to.deep.equal(['own']);
    expect(await publish({ items: undefined } as unknown as JsonValue)).to.deep.equal(['own']);
    expect(details.length, 'a value the host has not published yet').to.equal(0);
    expect(await publish({ items: ['a', 'b', 'c', 'd', 'e'] })).to.deep.equal(['own']);
    expect(await publish({ items: ['a', 'b', 'c', 'd', 'e', 'f'] })).to.deep.equal(['own']);
    expect(details.map(({ isolated, diagnostics }) => ({ isolated, diagnostics: diagnostics.map(({ code, path, severity }) => ({ code, path, severity })) }))).to.deep.equal(
      [{ isolated: [], diagnostics: [{ code: 'live.refused', path: '/root/liveReads/items', severity: 'warning' }] }]);
    expect(element.status).to.equal('ready');
    expect(await publish({ items: ['a'] })).to.deep.equal(['a']);
    await publish({ items: 'none' });
    expect(details.length, 'refused again after a value that showed').to.equal(2);
    element.document = view(root, 1);
    await element.whenSettled(1);
    expect(details.length, 'another revision that cannot show it').to.equal(3);
  });

  it('reads a frozen snapshot of live data, never the host object', async () => {
    const seen: unknown[] = [];
    const live = { items: ['a', 'b'] };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${listing(seen)} .liveData=${live} .document=${view({ id: 'l', type: 'list', liveReads: { items: '/items' } })}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Ready', { timeout: 10000 });
    const items = seen.at(-1);
    expect(items).to.deep.equal(['a', 'b']);
    expect(items === live.items).to.equal(false);
    expect(Object.isFrozen(items)).to.equal(true);
  });
});

describe('lr-gen-view queries and empty states', () => {
  const queryRoot = stack({ id: 'q', type: 'probe', props: { value: 'Own' }, dataQuery: { name: 'total' }, liveReads: { value: '/value' } });
  for (const replacement of ['rejected', 'empty'] as const) {
    it(`aborts in-flight queries and releases the committed tree once the view is ${replacement}`, async () => {
      const signals: AbortSignal[] = [];
      const provider = (request: LyraGenQueryRequest): Promise<unknown> => { signals.push(request.signal); return new Promise(() => {}); };
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .queryProvider=${provider} .document=${view(queryRoot)}></lr-gen-view>`);
      await waitUntil(() => signals.length === 1 && element.status === 'ready', 'Query started', { timeout: 10000 });
      element.document = replacement === 'rejected' ? view({ id: 'x', type: 'unknown' }, 1) : undefined;
      await element.updateComplete;
      expect(signals[0]!.aborted).to.equal(true);
      expect((element as unknown as { exportRoot?: unknown }).exportRoot).to.equal(undefined);
    });
  }

  it('starts no query for a streaming preview', async () => {
    const signals: AbortSignal[] = [];
    const provider = (request: LyraGenQueryRequest): Promise<unknown> => { signals.push(request.signal); return new Promise(() => {}); };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .queryProvider=${provider} .partial=${preview(view(queryRoot))}></lr-gen-view>`);
    await element.updateComplete;
    await frames();
    expect(signals.length).to.equal(0);
  });
});

describe('lr-gen-view settlement across reconnects', () => {
  it('waits for the re-armed revision instead of answering with its interrupted outcome', async () => {
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.catalog = catalog;
    element.document = view(stack(field('a', 'A')));
    document.body.append(element);
    element.remove();
    expect((await element.whenSettled()).outcome).to.equal('interrupted');
    document.body.append(element);
    try {
      const next = element.whenSettled();
      const exact = element.whenSettled(0);
      expect((await next).outcome).to.equal('ready');
      expect((await exact).outcome).to.equal('ready');
    } finally { element.remove(); }
  });

  it('does not re-arm a rejected revision on reconnect', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'x', type: 'unknown' })}></lr-gen-view>`);
    await element.updateComplete;
    expect(element.status).to.equal('error');
    const seen: LyraGenSettled[] = [];
    element.addEventListener('lr-gen-settled', event => seen.push((event as CustomEvent<LyraGenSettled>).detail));
    const parent = element.parentNode!;
    element.remove();
    parent.appendChild(element);
    expect(await settledWithin(element.whenSettled(0))).to.deep.equal({ surfaceId: 'lifecycle', revision: 0, outcome: 'error' });
    element.document = view(stack(field('a', 'A')), 1);
    expect((await element.whenSettled(1)).outcome).to.equal('ready');
    expect(seen).to.deep.equal([{ surfaceId: 'lifecycle', revision: 1, outcome: 'ready' }]);
  });

  it('never invokes accessors on an unadmitted document', async () => {
    let reads = 0;
    const hostile = { ...view(stack(field('a', 'A'))) } as Record<string, unknown>;
    delete hostile['surfaceId'];
    Object.defineProperty(hostile, 'surfaceId', { enumerable: true, get() { reads++; throw new Error('Hostile getter.'); } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    element.document = hostile as unknown as LyraGenView;
    await element.updateComplete;
    element.remove();
    document.body.append(element);
    await element.updateComplete;
    element.remove();
    expect(reads).to.equal(0);
    expect(element.status).to.equal('interrupted');
  });
});

describe('lr-gen-view forms', () => {
  it('keeps native form resets when a controlled host accepts the reset proposal synchronously', async () => {
    const element = await mounted(stack({ id: 'form', type: 'form', children: [field('a', 'A')] }, field('b', 'B')));
    element.controlled = true;
    await element.updateComplete;
    const changes: LyraGenStateChange[] = [];
    element.addEventListener('lr-gen-state-change', event => {
      const detail = (event as CustomEvent<LyraGenStateChange>).detail;
      changes.push(detail);
      element.bindingState = detail.values;
    });
    element.reset();
    await waitUntil(() => changes.length === 2, 'Both proposals published', { timeout: 2000 });
    expect(changes.map(change => change.nodeId).sort()).to.deep.equal(['form', 'root']);
  });

  it('submits a form that contains a repeat', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${{ rows: [{ id: 'a', name: 'Row A' }] }} .document=${view(stack({ id: 'form', type: 'form', action: { name: 'save' }, children: [
      field('a', 'A'),
      { id: 'rows', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'probe', itemReads: { label: '/name' } }] },
    ] }))}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'Ready', { timeout: 10000 });
    expect(element.shadowRoot!.querySelector('[data-gen-id="row@sa"]') !== null).to.equal(true);
    const errors: LyraGenErrorDetail[] = [];
    element.addEventListener('lr-gen-error', event => errors.push((event as CustomEvent<LyraGenErrorDetail>).detail));
    const action = oneEvent(element, 'lr-gen-action');
    node<HTMLFormElement>(element, 'form').dispatchEvent(new Event('submit', { cancelable: true }));
    // wait-reason: a denied action emits an error instead, so the race fails fast rather than timing out.
    // wait-reason: a deadline that reports that no action came instead of timing the file out.
    const result = await Promise.race([action, new Promise<'none'>(resolve => { setTimeout(() => resolve('none'), 500); })]);
    expect(errors.flatMap(error => error.diagnostics.map(diagnostic => diagnostic.code))).to.deep.equal([]);
    expect(result === 'none' ? result : (result as CustomEvent<LyraGenAction>).detail.payload).to.deep.equal({ a: 'A' });
  });
});

describe('lr-gen-view in another document', () => {
  it('restores focus after a reorder for elements created by an adopted view', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument!;
      const element = document.createElement('lr-gen-view') as LyraGenViewElement;
      element.catalog = catalog;
      element.document = view(stack(field('a', 'A'), field('b', 'B')));
      frameDocument.body.append(frameDocument.adoptNode(element));
      await waitUntil(() => element.status === 'ready', 'Ready', { timeout: 10000 });
      const b = node(element, 'b');
      expect(b instanceof HTMLElement).to.equal(false);
      b.focus();
      expect(element.shadowRoot!.activeElement === b, 'focused before the reorder').to.equal(true);
      element.document = view(stack(field('b', 'B'), field('a', 'A')), 1);
      await waitUntil(() => element.status === 'ready' && element.surfaceState?.revision === 1, 'Reordered', { timeout: 10000 });
      expect(node(element, 'b') === b, 'element kept').to.equal(true);
      expect(element.shadowRoot!.activeElement === b, 'focus restored').to.equal(true);
    } finally { frame.remove(); }
  });
});

describe('lr-gen-view reentrant synchronous listeners', () => {
  it('handles synchronous reparent inside lr-gen-ready without interrupted or duplicate settlements', async () => {
    const staging = await fixture<HTMLElement>(html`<div></div>`);
    const target = await fixture<HTMLElement>(html`<div></div>`);
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.catalog = catalog;
    element.document = view(stack(field('a', 'A')));
    const settlements: LyraGenSettled[] = [];
    let readies = 0;
    element.addEventListener('lr-gen-settled', event => settlements.push((event as CustomEvent<LyraGenSettled>).detail));
    element.addEventListener('lr-gen-ready', () => {
      readies++;
      target.append(element);
    });
    staging.append(element);
    const settled = await element.whenSettled(0);
    await waitUntil(() => element.status === 'ready', 'Reparented view returns to ready', { timeout: 5000 });
    await frames();
    expect(readies).to.equal(1);
    expect(settled).to.deep.equal({ surfaceId: 'lifecycle', revision: 0, outcome: 'ready' });
    expect(settlements).to.deep.equal([{ surfaceId: 'lifecycle', revision: 0, outcome: 'ready' }]);
  });

  it('handles synchronous disconnect inside lr-gen-ready without settling interrupted', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.catalog = catalog;
    element.document = view(stack(field('a', 'A')));
    const settlements: LyraGenSettled[] = [];
    element.addEventListener('lr-gen-settled', event => settlements.push((event as CustomEvent<LyraGenSettled>).detail));
    element.addEventListener('lr-gen-ready', () => { element.remove(); });
    host.append(element);
    const settled = await element.whenSettled(0);
    expect(settled).to.deep.equal({ surfaceId: 'lifecycle', revision: 0, outcome: 'ready' });
    expect(settlements).to.deep.equal([{ surfaceId: 'lifecycle', revision: 0, outcome: 'ready' }]);
  });

  it('bails out of actions and confirmation when lr-gen-state-change disconnects the host or narrows limits', async () => {
    const dualCatalog = createCatalog({
      id: 'dual', version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        form: { tag: 'form', properties: {}, children: true, events: ['submit'] },
        field: { tag: 'input', properties: { value: { type: 'string', maxLength: 64 } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } }, events: ['input'] },
      },
      actions: {
        save: { payload: { type: 'null' }, confirm: true },
        submitForm: { payload: { type: 'object', properties: { a: { type: 'string' } }, additionalProperties: false } },
      },
    });
    const dualDoc: LyraGenView = {
      version: '1', surfaceId: 'dual', revision: 0, catalog: { id: 'dual', version: '1' },
      root: { id: 'root', type: 'stack', children: [{ id: 'a', type: 'field', props: { value: 'init' }, bindings: { value: '/a' }, action: { name: 'save', payload: null } }] },
    };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${dualCatalog} .document=${dualDoc}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    let confirmations = 0;
    let actions = 0;
    element.confirmAction = () => { confirmations++; return true; };
    element.addEventListener('lr-gen-action', () => actions++);
    element.addEventListener('lr-gen-state-change', () => { element.remove(); });
    const control = node(element, 'a');
    control.value = 'next';
    control.dispatchEvent(new Event('input'));
    await Promise.resolve();
    expect(confirmations).to.equal(0);
    expect(actions).to.equal(0);

    // Narrowing limits synchronously before submit denies cleanly instead of throwing an unhandled rejection.
    const submitDoc: LyraGenView = {
      version: '1', surfaceId: 'dual-submit', revision: 0, catalog: { id: 'dual', version: '1' },
      root: { id: 'form', type: 'form', action: { name: 'submitForm' }, children: [{ id: 'a', type: 'field', props: { value: 'hello world' }, bindings: { value: '/a' } }] },
    };
    const formEl = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${dualCatalog} .document=${submitDoc}></lr-gen-view>`);
    await waitUntil(() => formEl.status === 'ready');
    const errors: string[] = [];
    let formActions = 0;
    formEl.addEventListener('lr-gen-error', event => errors.push(...event.detail.diagnostics.map(d => d.code)));
    formEl.addEventListener('lr-gen-action', () => formActions++);
    formEl.limits = { maxBytes: 1 };
    node<HTMLFormElement>(formEl, 'form').dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    expect(formActions).to.equal(0);
    expect(errors).to.include('action.denied');
  });

  it('does not repopulate loads or re-run prepareNode when lr-gen-error inside failNode disconnects the host', async () => {
    let loaderCalls = 0;
    let prepareCalls = 0;
    const failCatalog = createCatalog({
      id: 'fail-reentrant', version: '1',
      components: {
        bad: {
          tag: 'p', properties: { title: { type: 'string' } },
          load: async () => { loaderCalls++; },
          prepareProperties: () => { prepareCalls++; throw new Error('boom'); },
        },
      },
    });
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.catalog = failCatalog;
    element.document = { version: '1', surfaceId: 'fail-reentrant', revision: 0, catalog: { id: 'fail-reentrant', version: '1' }, root: { id: 'b', type: 'bad', props: { title: 'x' } } };
    element.addEventListener('lr-gen-error', () => {
      element.remove();
      (element as unknown as { loads: Map<unknown, unknown> }).loads.clear();
    });
    host.append(element);
    await waitUntil(() => !element.isConnected, 'Disconnected by lr-gen-error listener', { timeout: 5000 });
    expect((element as unknown as { loads: Map<unknown, unknown> }).loads.size).to.equal(0);
    expect(loaderCalls).to.equal(1);
    expect(prepareCalls).to.equal(1);
  });
});
