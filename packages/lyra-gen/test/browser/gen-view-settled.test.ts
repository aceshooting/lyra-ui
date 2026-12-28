import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog } from '../../src/catalog.js';
import { LyraGenViewElement, type LyraGenQueryProvider, type LyraGenQueryRequest, type LyraGenSettled, type LyraGenSettledOutcome } from '../../src/gen-view.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

const _typeCheck: [LyraGenSettledOutcome, LyraGenQueryRequest, LyraGenQueryProvider | undefined] = ['ready', { name: 'q', surfaceId: 's', nodeId: 'n', params: {}, signal: new AbortController().signal }, undefined];
void _typeCheck;

const catalog = createCatalog({ id: 'settled', version: '1', components: { leaf: { tag: 'span', properties: {}, text: true } } });
const leaf = (id = 'leaf'): LyraGenNode => ({ id, type: 'leaf', text: 'x' });
const view = (revision: number, root: LyraGenNode = leaf(), surfaceId = 'settled'): LyraGenView => ({ version: '1', surfaceId, revision, catalog: { id: 'settled', version: '1' }, root });
const record = (element: LyraGenViewElement): LyraGenSettled[] => {
  const seen: LyraGenSettled[] = [];
  element.addEventListener('lr-gen-settled', event => seen.push((event as CustomEvent<LyraGenSettled>).detail));
  return seen;
};
const named = (seen: readonly LyraGenSettled[]): string[] => seen.map(({ surfaceId, revision, outcome }) => `${surfaceId}:${revision}:${outcome}`);

describe('lr-gen-view revision settlement', () => {
  it('fires lr-gen-settled ready after lr-gen-ready and resolves whenSettled for a rendered revision', async () => {
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    const order: string[] = [];
    element.addEventListener('lr-gen-ready', () => order.push('ready'));
    element.addEventListener('lr-gen-settled', event => order.push(`settled:${(event as CustomEvent<LyraGenSettled>).detail.outcome}`));
    element.catalog = catalog;
    element.document = view(0);
    document.body.append(element);
    try {
      expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
      expect(order).to.deep.equal(['ready', 'settled:ready']);
      expect(await element.whenSettled(0)).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
      expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
    } finally { element.remove(); }
  });

  it('still settles when the edit controls are switched while a child is updating', async () => {
    let finish!: () => void;
    const updated = new Promise<void>(resolve => { finish = resolve; });
    customElements.define('gen-settled-slow', class extends HTMLElement { updateComplete = updated; });
    const slow = createCatalog({ id: 'settled', version: '1', components: { slow: { tag: 'gen-settled-slow', properties: {} } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${slow} .document=${view(1, { id: 'slow', type: 'slow' })}></lr-gen-view>`);
    const seen = record(element);
    const settled = element.whenSettled(1);
    await waitUntil(() => element.shadowRoot!.querySelector('gen-settled-slow'));
    for (const editable of [true, false]) { element.editable = editable; await element.updateComplete; }
    expect(named(seen)).to.deep.equal([]);
    finish();
    expect((await settled).outcome).to.equal('ready');
    expect([named(seen), element.status]).to.deep.equal([['settled:1:ready'], 'ready']);
  });

  it('reports a revision replaced before it settled as superseded and the replacement as ready', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const seen = record(element);
    element.document = view(1);
    const first = element.whenSettled(1);
    await element.updateComplete;
    element.document = view(2, leaf('other'));
    const second = element.whenSettled(2);
    expect((await first).outcome).to.satisfy((outcome: string) => outcome === 'superseded' || outcome === 'ready');
    expect(await second).to.deep.equal({ surfaceId: 'settled', revision: 2, outcome: 'ready' });
    await waitUntil(() => seen.some(detail => detail.revision === 2), 'revision 2 settled');
    expect(seen.map(detail => detail.revision)).to.deep.equal([...new Set(seen.map(detail => detail.revision))]);
    expect(seen.at(-1)).to.deep.equal({ surfaceId: 'settled', revision: 2, outcome: 'ready' });
  });

  it('reports a rejected revision as error, and a waiter for a lower never-rendered revision as superseded', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const seen = record(element);
    const early = element.whenSettled(5);
    element.document = { ...view(6), root: { id: 'x', type: 'unknown' } } as LyraGenView;
    expect(await element.whenSettled(6)).to.deep.equal({ surfaceId: 'settled', revision: 6, outcome: 'error' });
    expect(await early).to.deep.equal({ surfaceId: 'settled', revision: 5, outcome: 'superseded' });
    expect(seen).to.deep.equal([{ surfaceId: 'settled', revision: 6, outcome: 'error' }]);
  });

  it('reports a pending revision as interrupted when the element disconnects', async () => {
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.catalog = catalog;
    element.document = view(0);
    const seen = record(element);
    document.body.append(element);
    element.remove();
    expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'interrupted' });
    expect(seen).to.deep.equal([{ surfaceId: 'settled', revision: 0, outcome: 'interrupted' }]);
    document.body.append(element);
    try {
      await waitUntil(() => seen.length === 2, 'reconnected revision settled');
      expect(seen[1]).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
    } finally { element.remove(); }
  });

  it('prefers the newer assigned document over stale pendingSettle and scopes waiters by surfaceId', async () => {
    let resolveSlow!: () => void;
    const slowCatalog = createCatalog({ id: 'slow-settle', version: '1', components: {
      slow: { tag: 'span', properties: {}, text: true, load: () => new Promise<void>(resolve => { resolveSlow = resolve; }) },
      fast: { tag: 'span', properties: {}, text: true },
    } });
    const make = (surfaceId: string, revision: number, type: 'slow' | 'fast'): LyraGenView => ({
      version: '1', surfaceId, revision, catalog: { id: 'slow-settle', version: '1' }, root: { id: `${surfaceId}-${revision}`, type, text: 'x' },
    });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${slowCatalog}></lr-gen-view>`);
    element.document = make('a', 5, 'slow');
    await waitUntil(() => element.status === 'loading' && Boolean(resolveSlow), 'slow loader started');
    // Assign a newer revision on the same surface before the slow loader finishes.
    element.document = make('a', 6, 'fast');
    const settledNext = element.whenSettled();
    resolveSlow();
    expect(await settledNext).to.deep.equal({ surfaceId: 'a', revision: 6, outcome: 'ready' });

    // Repeat with a cross-surface switch to lower revision 0 while surface a rev 7 is loading.
    let resolveSlow2!: () => void;
    const slowCatalog2 = createCatalog({ id: 'slow-settle-2', version: '1', components: {
      slow: { tag: 'span', properties: {}, text: true, load: () => new Promise<void>(resolve => { resolveSlow2 = resolve; }) },
      fast: { tag: 'span', properties: {}, text: true },
    } });
    const make2 = (surfaceId: string, revision: number, type: 'slow' | 'fast'): LyraGenView => ({
      version: '1', surfaceId, revision, catalog: { id: 'slow-settle-2', version: '1' }, root: { id: `${surfaceId}-${revision}`, type, text: 'x' },
    });
    element.catalog = slowCatalog2;
    element.document = make2('a', 7, 'slow');
    await waitUntil(() => Boolean(resolveSlow2), 'second slow loader started');
    element.document = make2('b', 0, 'fast');
    const surfaceBWaiter = element.whenSettled(0);
    resolveSlow2();
    expect(await surfaceBWaiter).to.deep.equal({ surfaceId: 'b', revision: 0, outcome: 'ready' });
  });

  it('answers a waiter whose document is replaced before the first frame, by another surface, a lower revision or none', async () => {
    for (const next of [view(0, leaf(), 'other'), view(0), undefined]) {
      for (const disconnect of [false, true]) {
        const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
        const seen = record(element);
        element.document = view(1);
        const waiter = element.whenSettled();
        const later = element.whenSettled(9);
        element.document = next;
        const replacement = next && element.whenSettled();
        if (disconnect) element.remove();
        const first = await Promise.race([waiter, new Promise<undefined>(resolve => setTimeout(resolve, 1000))]);
        expect(first).to.deep.equal({ surfaceId: 'settled', revision: 1, outcome: 'superseded' });
        const own = next && { surfaceId: next.surfaceId, revision: 0, outcome: disconnect ? 'interrupted' : 'ready' };
        expect(await replacement).to.deep.equal(own);
        expect(seen).to.deep.equal(own ? [own] : []);
        const early = await Promise.race([later, new Promise<string>(resolve => setTimeout(resolve, 30, 'waiting'))]);
        expect(early, 'a later revision is still awaited').to.equal('waiting');
      }
    }
  });

  it('settles as interrupted and does not admit or emit error when disconnected before the scheduled frame', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const seen = record(element);
    element.document = view(0);
    const pending = element.whenSettled();
    element.remove();
    expect(await pending).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'interrupted' });
    expect(seen).to.deep.equal([{ surfaceId: 'settled', revision: 0, outcome: 'interrupted' }]);
    // Reconnecting admits the deferred document and settles ready.
    document.body.append(element);
    try {
      expect(await element.whenSettled(0)).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
    } finally { element.remove(); }

    // Same with an invalid document: must emit interrupted, never lr-gen-error while disconnected.
    const element2 = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const seen2 = record(element2);
    let errors = 0;
    element2.addEventListener('lr-gen-error', () => errors++);
    element2.document = { ...view(1), root: { id: 'bad', type: 'unknown' } } as LyraGenView;
    const pending2 = element2.whenSettled();
    element2.remove();
    expect(await pending2).to.deep.equal({ surfaceId: 'settled', revision: 1, outcome: 'interrupted' });
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(errors).to.equal(0);
    expect(seen2).to.deep.equal([{ surfaceId: 'settled', revision: 1, outcome: 'interrupted' }]);
  });

  it('recovers from an initial bad bindingState and settles non-document recoveries and rejections', async () => {
    const formCatalog = createCatalog({ id: 'bind-recover', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true },
      leaf: { tag: 'span', properties: {}, text: true },
    } });
    const validDoc: LyraGenView = { version: '1', surfaceId: 'recover-state', revision: 0, catalog: { id: 'bind-recover', version: '1' }, root: { id: 'r', type: 'stack', children: [{ id: 'l', type: 'leaf', text: 'ok' }] } };
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${formCatalog} .document=${validDoc} .bindingState=${cyclic as never}></lr-gen-view>`);
    expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'recover-state', revision: 0, outcome: 'error' });
    expect(element.status).to.equal('error');
    element.bindingState = { name: 'Ada' };
    expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'recover-state', revision: 0, outcome: 'ready' });
    expect(element.status).to.equal('ready');

    // Non-document recovery via recovery='isolate' and rejection back to recovery='strict'.
    const brokenDoc = {
      version: '1', surfaceId: 'recover-iso', revision: 0, catalog: { id: 'bind-recover', version: '1' },
      root: { id: 'r', type: 'stack', children: [{ id: 'ok', type: 'leaf', text: 'ok' }, { id: 'bad', type: 'missing' }] },
    } as unknown as LyraGenView;
    const el2 = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${formCatalog} .document=${brokenDoc}></lr-gen-view>`);
    const seen = record(el2);
    expect(await el2.whenSettled()).to.deep.equal({ surfaceId: 'recover-iso', revision: 0, outcome: 'error' });
    el2.recovery = 'isolate';
    expect(await el2.whenSettled()).to.deep.equal({ surfaceId: 'recover-iso', revision: 0, outcome: 'ready' });
    expect(el2.status).to.equal('ready');
    expect(seen.at(-1)).to.deep.equal({ surfaceId: 'recover-iso', revision: 0, outcome: 'ready' });
    el2.recovery = 'strict';
    expect(await el2.whenSettled()).to.deep.equal({ surfaceId: 'recover-iso', revision: 0, outcome: 'error' });
    expect(el2.status).to.equal('error');
    expect(seen.at(-1)).to.deep.equal({ surfaceId: 'recover-iso', revision: 0, outcome: 'error' });
  });

  it('settles a committed document once when it arrives alongside a newer preview that is later cleared', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const seen = record(element);
    let readyCount = 0;
    element.addEventListener('lr-gen-ready', () => readyCount++);
    element.document = view(1);
    element.partial = { view: view(2, leaf('preview')), partialNodes: ['preview'], sequence: 1, receivedCodeUnits: 0 };
    const waiter = element.whenSettled(1);
    await element.updateComplete;
    expect(seen).to.deep.equal([]);
    element.partial = undefined;
    expect(await waiter).to.deep.equal({ surfaceId: 'settled', revision: 1, outcome: 'ready' });
    expect(await element.whenSettled(1)).to.deep.equal({ surfaceId: 'settled', revision: 1, outcome: 'ready' });
    expect(readyCount).to.equal(1);
    expect(seen).to.deep.equal([{ surfaceId: 'settled', revision: 1, outcome: 'ready' }]);
    // Showing and clearing another preview afterwards must not settle revision 1 a second time.
    element.partial = { view: view(2, leaf('preview')), partialNodes: ['preview'], sequence: 2, receivedCodeUnits: 0 };
    await element.updateComplete;
    element.partial = undefined;
    await element.updateComplete;
    expect(seen).to.deep.equal([{ surfaceId: 'settled', revision: 1, outcome: 'ready' }]);
  });

  /** The outcome of `promise`, or `'pending'` when nothing settles it in time. */
  const outcomeOf = (promise: Promise<LyraGenSettled>): Promise<string> =>
    // wait-reason: a hanging promise must fail the assertion quickly instead of timing out the test.
    Promise.race([promise.then(({ outcome }) => outcome), new Promise<string>(resolve => { setTimeout(() => resolve('pending'), 1000); })]);

  it('answers whenSettled() for an equivalent document that replaces a ready one, without another event', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(1)}></lr-gen-view>`);
    await element.whenSettled();
    const events: string[] = [];
    for (const name of ['lr-gen-settled', 'lr-gen-ready']) element.addEventListener(name, () => events.push(name));
    element.document = structuredClone(view(1));
    expect(await Promise.all([outcomeOf(element.whenSettled()), outcomeOf(element.whenSettled(1))])).to.deep.equal(['ready', 'ready']);
    expect(element.status).to.equal('ready');
    element.document = structuredClone(view(1));
    const early = element.whenSettled(2);
    await element.whenSettled();
    expect(events).to.deep.equal([]);
    element.document = view(2);
    expect(await outcomeOf(early), 'a waiter for a later revision keeps waiting for it').to.equal('ready');
    expect(events).to.deep.equal(['lr-gen-ready', 'lr-gen-settled']);
  });

  it('answers whenSettled() when a settled revision is admitted again and rejected, replaced or disconnected', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(1)}></lr-gen-view>`);
    await element.whenSettled();
    element.document = view(1, { ...leaf(), text: 'Other content under the same revision' });
    expect(await outcomeOf(element.whenSettled())).to.equal('error');
    element.document = view(1);
    expect(await outcomeOf(element.whenSettled())).to.equal('ready');

    let release!: () => void;
    const held = createCatalog({ id: 'settled', version: '1', components: { leaf: { tag: 'gen-settled-held', properties: {}, text: true } } });
    class Held extends HTMLElement { updateComplete: Promise<unknown> = Promise.resolve(); }
    customElements.define('gen-settled-held', Held);
    element.catalog = held;
    expect(await outcomeOf(element.whenSettled())).to.equal('ready');
    const hold = (): void => { (element.elementForNode('leaf') as Held).updateComplete = new Promise<void>(resolve => { release = resolve; }); };
    hold();
    element.document = structuredClone(view(1));
    const replaced = outcomeOf(element.whenSettled());
    await element.updateComplete;
    expect(element.status).to.equal('loading');
    element.document = view(0, leaf(), 'elsewhere');
    expect(await replaced).to.equal('superseded');
    release();
    expect(await outcomeOf(element.whenSettled())).to.equal('ready');

    hold();
    element.document = structuredClone(view(0, leaf(), 'elsewhere'));
    const interrupted = outcomeOf(element.whenSettled());
    await element.updateComplete;
    element.remove();
    expect(await interrupted).to.equal('interrupted');
    release();
  });

  type Ending = `${string}:${number}:${LyraGenSettledOutcome}` | 'pending';
  /** What becomes of a waiter from before the step (`early`) and of one taken after it (`late`), and the events. */
  interface Transition {
    readonly name: string;
    readonly step: (element: LyraGenViewElement) => void;
    /** For a revision that is still being admitted. */
    readonly early: Ending;
    readonly late: Ending;
    /** For a waiter from between the step and its update, where it differs. */
    readonly between?: Ending;
    readonly events: readonly Ending[];
    /** For one that was ready before, where they differ. */
    readonly settled?: { readonly late?: Ending; readonly events: readonly Ending[] };
  }
  const invalid = (revision: number): LyraGenView => view(revision, { id: 'leaf', type: 'unknown' });
  const preview = (revision: number): NonNullable<LyraGenViewElement['partial']> => ({ view: view(revision, leaf('preview')), partialNodes: ['preview'], sequence: 1, receivedCodeUnits: 0 });
  const reconnect = (element: LyraGenViewElement): void => { const parent = element.parentNode!; element.remove(); parent.append(element); };
  const transitions: readonly Transition[] = [
    { name: 'an equal document', step: element => { element.document = structuredClone(view(2)); }, early: 'settled:2:ready', late: 'settled:2:ready', events: ['settled:2:ready'], settled: { events: [] } },
    { name: 'other content under the same revision', step: element => { element.document = view(2, { ...leaf(), text: 'y' }); }, early: 'settled:2:error', late: 'settled:2:error', events: ['settled:2:error'] },
    { name: 'a higher revision', step: element => { element.document = view(3); }, early: 'settled:2:superseded', late: 'settled:3:ready', events: ['settled:2:superseded', 'settled:3:ready'], settled: { events: ['settled:3:ready'] } },
    { name: 'a higher revision that is invalid', step: element => { element.document = invalid(3); }, early: 'settled:2:superseded', late: 'settled:3:error', events: ['settled:2:superseded', 'settled:3:error'], settled: { events: ['settled:3:error'] } },
    { name: 'a lower revision', step: element => { element.document = view(1); }, early: 'settled:2:superseded', late: 'settled:1:error', events: ['settled:2:superseded', 'settled:1:error'], settled: { events: ['settled:1:error'] } },
    { name: 'another surface', step: element => { element.document = view(0, leaf(), 'other'); }, early: 'settled:2:superseded', late: 'other:0:ready', events: ['settled:2:superseded', 'other:0:ready'], settled: { events: ['other:0:ready'] } },
    { name: 'no document', step: element => { element.document = undefined; }, early: 'settled:2:superseded', late: 'pending', events: ['settled:2:superseded'], settled: { events: [] } },
    { name: 'removal', step: element => element.remove(), early: 'settled:2:interrupted', late: 'settled:2:interrupted', events: ['settled:2:interrupted'], settled: { late: 'settled:2:ready', events: [] } },
    { name: 'removal and reconnection', step: reconnect, early: 'settled:2:interrupted', late: 'settled:2:ready', events: ['settled:2:interrupted', 'settled:2:ready'], settled: { events: [] } },
    { name: 'an equal document and removal', step: element => { element.document = structuredClone(view(2)); element.remove(); }, early: 'settled:2:interrupted', late: 'settled:2:interrupted', events: ['settled:2:interrupted'], settled: { late: 'settled:2:ready', events: [] } },
    { name: 'a newer preview', step: element => { element.partial = preview(3); }, early: 'settled:2:superseded', between: 'settled:2:superseded', late: 'pending', events: ['settled:2:superseded'], settled: { events: [] } },
    { name: 'a newer preview and removal', step: element => { element.partial = preview(3); element.remove(); }, early: 'settled:2:superseded', late: 'pending', events: ['settled:2:superseded'], settled: { events: [] } },
    { name: 'a preview of the same revision', step: element => { element.partial = preview(2); }, early: 'settled:2:ready', late: 'settled:2:ready', events: ['settled:2:ready'], settled: { events: [] } },
    { name: 'a newer preview that is cleared again', step: element => { element.partial = preview(3); element.partial = undefined; }, early: 'settled:2:ready', late: 'settled:2:ready', events: ['settled:2:ready'], settled: { events: [] } },
    { name: 'a higher revision and removal', step: element => { element.document = view(3); element.remove(); }, early: 'settled:2:superseded', late: 'settled:3:interrupted', events: ['settled:2:superseded', 'settled:3:interrupted'], settled: { events: ['settled:3:interrupted'] } },
    { name: 'another surface and removal', step: element => { element.document = view(0, leaf(), 'other'); element.remove(); }, early: 'settled:2:superseded', late: 'other:0:interrupted', events: ['settled:2:superseded', 'other:0:interrupted'], settled: { events: ['other:0:interrupted'] } },
    { name: 'removal and then a higher revision', step: element => { element.remove(); element.document = view(3); }, early: 'settled:2:interrupted', late: 'pending', events: ['settled:2:interrupted'], settled: { events: [] } },
    { name: 'a higher revision, removal and reconnection', step: element => { element.document = view(3); reconnect(element); }, early: 'settled:2:superseded', late: 'settled:3:ready', events: ['settled:2:superseded', 'settled:3:interrupted', 'settled:3:ready'], settled: { events: ['settled:3:interrupted', 'settled:3:ready'] } },
  ];
  class Paced extends HTMLElement { static gate: Promise<unknown> = Promise.resolve(); get updateComplete(): Promise<unknown> { return Paced.gate; } }

  for (const running of ['first admitted', 'admitted again', 'ready'] as const) {
    it(`answers early and late waiters the same way as the event after each change of a revision that is ${running}`, async () => {
      if (!customElements.get('gen-settled-paced')) customElements.define('gen-settled-paced', Paced);
      const paced = createCatalog({ id: 'settled', version: '1', components: { leaf: { tag: 'gen-settled-paced', properties: {}, text: true } } });
      const ending = (promise: Promise<LyraGenSettled>): Promise<Ending> =>
        // wait-reason: a hanging promise must fail the assertion quickly instead of timing out the test.
        Promise.race([promise.then(({ surfaceId, revision, outcome }): Ending => `${surfaceId}:${revision}:${outcome}`), new Promise<Ending>(resolve => { setTimeout(resolve, 300, 'pending'); })]);
      const futures: Promise<Ending>[] = [];
      for (const { name, step, early, between, late, events, settled } of transitions) {
        Paced.gate = Promise.resolve();
        const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${paced} .document=${view(running === 'first admitted' ? 1 : 2)}></lr-gen-view>`);
        await element.whenSettled();
        let release = (): void => {};
        if (running !== 'ready') {
          Paced.gate = new Promise<void>(resolve => { release = resolve; });
          element.document = structuredClone(view(2));
          await element.updateComplete;
          expect(element.status, name).to.equal('loading');
        }
        const seen: string[] = [];
        element.addEventListener('lr-gen-settled', event => { const { surfaceId, revision, outcome } = (event as CustomEvent<LyraGenSettled>).detail; seen.push(`${surfaceId}:${revision}:${outcome}`); });
        const before = [element.whenSettled(), element.whenSettled(2)].map(ending);
        futures.push(ending(element.whenSettled(9)));
        step(element);
        const after = [ending(element.whenSettled())];
        // A second update shows a waiter that comes while the replacement is being admitted.
        if (element.isConnected) await element.updateComplete;
        after.push(ending(element.whenSettled()));
        release();
        const [expectedLate, expectedEvents] = running === 'first admitted' ? [late, events] : [settled?.late ?? late, settled?.events ?? events];
        expect(await Promise.all(after), `${name}: late`).to.deep.equal([(running !== 'ready' && between) || expectedLate, expectedLate]);
        expect(await Promise.all(before), `${name}: early`).to.deep.equal(running === 'ready' ? ['settled:2:ready', 'settled:2:ready'] : [early, early]);
        expect(seen, `${name}: events`).to.deep.equal(expectedEvents);
        if (late !== 'pending') expect(await ending(element.whenSettled()), `${name}: afterwards`).to.equal(expectedLate);
        element.remove();
      }
      expect(await Promise.all(futures), 'a later revision').to.deep.equal(transitions.map(() => 'pending'));
    });
  }

  it('answers a skipped revision at once and keeps the outcome of a claimed one', async () => {
    let release!: () => void;
    const slow = createCatalog({ id: 'settled', version: '1', components: { leaf: { tag: 'span', properties: {}, text: true, load: () => new Promise<void>(resolve => { release = resolve; }) } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${slow}></lr-gen-view>`);
    element.document = view(1);
    const skipped = element.whenSettled();
    element.document = view(2);
    const current = element.whenSettled();
    await element.updateComplete;
    expect([await outcomeOf(skipped), await outcomeOf(element.whenSettled(1)), element.status]).to.deep.equal(['superseded', 'superseded', 'loading']);
    const seen = record(element);
    element.addEventListener('lr-gen-ready', () => { element.document = undefined; element.remove(); }, { once: true });
    release();
    expect(await outcomeOf(current)).to.equal('ready');
    expect(seen.map(({ outcome }) => outcome)).to.deep.equal(['ready']);
  });

  it('answers a waiter whose document never got its first update before a newer preview or a removal', async () => {
    for (const remove of [false, true]) {
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
      const seen = record(element);
      element.document = view(1);
      const hidden = element.whenSettled();
      element.partial = preview(2);
      if (remove) element.remove();
      expect(await outcomeOf(hidden), `preview, removed: ${remove}`).to.equal('superseded');
      expect(seen).to.deep.equal([]);
      element.remove();
    }
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(1)}></lr-gen-view>`);
    await element.whenSettled();
    const seen = record(element);
    element.document = structuredClone(view(1));
    const copied = element.whenSettled();
    element.remove();
    expect([await outcomeOf(copied), await outcomeOf(element.whenSettled()), seen]).to.deep.equal(['ready', 'ready', []]);
    element.partial = preview(2);
    expect(await outcomeOf(element.whenSettled(1)), 'the ready revision under a preview').to.equal('ready');
  });

  it('keeps the outcome of a ready revision on removal for equal content only', async () => {
    const changed = view(1, { ...leaf(), text: 'other' });
    for (const [assigned, captured, late, events] of [
      [[changed], 'interrupted', 'interrupted', ['settled:1:interrupted']],
      [[structuredClone(view(1)), undefined], 'ready', 'ready', []],
      [[changed, undefined], 'ready', 'ready', []],
    ] as const) {
      const original = view(1);
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${original}></lr-gen-view>`);
      await element.whenSettled();
      const seen = record(element);
      element.document = assigned[0];
      const waiter = element.whenSettled();
      if (assigned.length > 1) element.document = original;
      const parent = element.parentNode!;
      element.remove();
      expect([await outcomeOf(waiter), await outcomeOf(element.whenSettled()), named(seen)]).to.deep.equal([captured, late, events]);
      parent.append(element);
      expect(await outcomeOf(element.whenSettled()), 'after reconnection').to.equal(assigned.length > 1 ? 'ready' : 'error');
      element.remove();
    }
  });

  it('answers a revision that a higher one skipped, also after a lower document', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(5)}></lr-gen-view>`);
    await element.whenSettled();
    element.document = view(1);
    const answers = [element.whenSettled(), element.whenSettled(3), element.whenSettled(5)].map(outcomeOf);
    expect(await Promise.all(answers)).to.deep.equal(['error', 'superseded', 'ready']);
    expect(await outcomeOf(element.whenSettled(3))).to.equal('superseded');
    const next = element.whenSettled(6);
    element.document = view(6);
    expect(await outcomeOf(next)).to.equal('ready');
  });

  it('admits what a listener of a replaced revision assigns under its own revision, and nothing once it removed the element', async () => {
    for (const removes of [false, true]) {
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(0)}></lr-gen-view>`);
      await element.whenSettled();
      const parent = element.parentNode!;
      let release = (): void => {};
      Object.defineProperty(element.elementForNode('leaf')!, 'updateComplete', { configurable: true, value: new Promise<void>(resolve => { release = resolve; }) });
      const seen = record(element);
      let errors = 0;
      element.addEventListener('lr-gen-error', () => { errors++; });
      element.addEventListener('lr-gen-settled', () => { if (removes) element.remove(); else element.document = invalid(3); }, { once: true });
      element.document = view(1);
      const first = outcomeOf(element.whenSettled());
      await element.updateComplete;
      expect(element.status).to.equal('loading');
      element.document = view(2);
      const second = outcomeOf(element.whenSettled());
      expect([await first, await second]).to.deep.equal(['superseded', removes ? 'interrupted' : 'superseded']);
      release();
      if (removes) parent.append(element);
      expect(await outcomeOf(element.whenSettled())).to.equal(removes ? 'ready' : 'error');
      expect([named(seen), errors]).to.deep.equal(removes
        ? [['settled:1:superseded', 'settled:2:interrupted', 'settled:2:ready'], 0]
        : [['settled:1:superseded', 'settled:2:superseded', 'settled:3:error'], 1]);
      element.remove();
    }
  });

  it('admits a document that a listener assigns while another one is being refused or replaced', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    element.addEventListener('lr-gen-error', () => { element.document = view(3); }, { once: true });
    element.document = invalid(2);
    await element.updateComplete;
    expect(await outcomeOf(element.whenSettled(3))).to.equal('ready');
    expect(element.status).to.equal('ready');
  });

  it('exports no content behind the fallback of a component that failed to load', async () => {
    const failing = createCatalog({ id: 'settled', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true },
      leaf: { tag: 'span', properties: {}, text: true },
      broken: { tag: 'span', properties: {}, text: true, load: () => Promise.reject(new Error('offline')) },
    } });
    const broken: LyraGenNode = { id: 'broken', type: 'broken', text: 'never shown' };
    for (const [root, shown] of [[broken, undefined], [{ id: 'root', type: 'stack', children: [leaf(), broken] }, ['leaf']]] as const) {
      const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${failing} .document=${view(1, root as LyraGenNode)}></lr-gen-view>`);
      expect(await outcomeOf(element.whenSettled())).to.equal('error');
      expect(element.exportDisplayedView()?.root.children?.map(({ id }) => id)).to.deep.equal(shown);
    }
  });
});
