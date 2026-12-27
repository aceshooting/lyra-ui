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
      labels.__setExternalLabelAssociationLoaderForTesting(async () => ({
        observeIndexedLabelAssociations(host) { hosts.push(host.id); return { update() {}, disconnect() {} }; },
        replayIndexedLabelAssociations() {},
      }));
      for (const [id, doc] of [['kept', document], ['framed', frame.contentDocument]]) {
        const control = Object.assign(doc.createElement('input'), { id });
        doc.body.append(control);
        labels.observeExternalLabelAssociations(control, () => {});
      }
      removeFrame();
      await labels.loadExternalLabelAssociation();
      return hosts;
    `);
    expect(observed).to.deep.equal(['kept']);
  });
});
