import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';
import { WeakList } from './weak-list.js';
// The new pages below load it too; the server has compiled it by then, also at the first run.
import './lyra-element.js';

/** Lets a test say that a document was collected: nothing can force that in every engine. */
const COLLECTED = `
  const collected = new Set();
  const NativeWeakRef = WeakRef;
  globalThis.WeakRef = class extends NativeWeakRef {
    deref() {
      const target = super.deref();
      return [target, target?.ownerDocument, target?.root].some((kept) => collected.has(kept)) ? undefined : target;
    }
  };
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const removeFrame = () => { collected.add(frame.contentDocument); frame.remove(); };
`;

describe('WeakList', () => {
  it('lists each item once, and not after it was deleted', () => {
    const list = new WeakList<{ id: string }>();
    const [first, second] = [{ id: 'a' }, { id: 'b' }];
    for (const item of [first, first, second]) list.add(item);
    expect(list.items()).to.deep.equal([first, second]);
    list.delete(first);
    expect(list.items()).to.deep.equal([second]);
    list.add(first);
    expect(list.items()).to.deep.equal([second, first]);
  });

  it('forgets collected items while it grows', () => {
    const NativeWeakRef = globalThis.WeakRef;
    let reads = 0;
    globalThis.WeakRef = class<T extends { alive: boolean }> extends NativeWeakRef<T> {
      override deref(): T | undefined {
        reads += 1;
        const item = super.deref();
        return item?.alive ? item : undefined;
      }
    } as unknown as WeakRefConstructor;
    try {
      const list = new WeakList<{ alive: boolean }>();
      const items = Array.from({ length: 1000 }, (_, index) => ({ alive: index % 100 === 0 }));
      for (const item of items) list.add(item);
      reads = 0;
      expect(list.items().length).to.equal(10);
      expect(reads).to.be.below(100);
    } finally {
      globalThis.WeakRef = NativeWeakRef;
    }
  });

  it('stops asking for a missing chunk when only a removed iframe waits for it', async () => {
    const retries = await inNewPage<number[]>(`
      ${COLLECTED}
      const nativeTimeout = globalThis.setTimeout;
      const timers = [];
      // A held-back timer gets 0: any other number could be the id of a real one, which clearTimeout() then stops.
      globalThis.setTimeout = (callback, delay, ...rest) =>
        delay < 1000 ? nativeTimeout(callback, delay, ...rest) : (timers.push(callback), 0);
      const { LyraElement } = await load('internal/lyra-element.ts');
      customElements.define('direction-probe', class extends LyraElement {
        render() { return this.effectiveDirection; }
      });
      const [kept, framed] = [1, 2].map(() => document.createElement('direction-probe'));
      document.body.append(kept);
      frame.contentDocument.body.append(framed);
      await settle(kept);
      await settle(framed);
      const scheduled = async () => {
        for (const retry of timers.splice(0)) retry();
        await new Promise((resolve) => nativeTimeout(resolve, 100));
        return timers.length;
      };
      removeFrame();
      const waiting = await scheduled();
      kept.remove();
      return [waiting, await scheduled()];
    `, { blocked: ['internal/inherited-context-observer'] });
    expect(retries).to.deep.equal([1, 0]);
  });

  it('does not keep the form controls of a removed iframe', async () => {
    const observed = await inNewPage<string[]>(`
      ${COLLECTED}
      const labels = await load('internal/form-control-label-core.ts');
      const hosts = [];
      const loader = async () => ({
        observeIndexedLabelAssociations(host) { hosts.push(host.id); return { update() {}, disconnect() {} }; },
        replayIndexedLabelAssociations() {},
      });
      labels.__setExternalLabelAssociationLoaderForTesting(loader);
      for (const [id, doc] of [['kept', document], ['framed', frame.contentDocument]]) {
        const control = Object.assign(doc.createElement('input'), { id });
        doc.body.append(control);
        labels.observeExternalLabelAssociations(control, () => {});
      }
      removeFrame();
      await labels.loadExternalLabelAssociation();
      // A second load finds nothing left to hand over.
      labels.__setExternalLabelAssociationLoaderForTesting(loader);
      await labels.loadExternalLabelAssociation();
      return hosts;
    `);
    expect(observed).to.deep.equal(['kept']);
  });
});
