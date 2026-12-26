import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-toast.js';
import type { LyraToast } from '../../lr-toast.js';
import { getToastRegion } from '../../../internal/toast-region.js';
import { TOAST_REGION_ENQUEUE, TOAST_REGION_EVICT, TOAST_REGION_SET_ACTIVE, type ToastRegionController } from '../../../internal/toast-region-protocol.js';

/** A third-party entry that speaks the region protocol but moves nodes while the region works. */
class HostileToastEntry extends HTMLElement {
  readonly states: boolean[] = [];
  onActive?: () => void;
  onConnect?: () => void;
  connectedCallback(): void { this.onConnect?.(); }
  [TOAST_REGION_SET_ACTIVE](_owner: HTMLElement, active: boolean): void {
    this.states.push(active);
    if (active) this.onActive?.();
  }
  [TOAST_REGION_EVICT](): void { /* ignores the eviction */ }
}
customElements.define('hostile-toast-entry', HostileToastEntry);

const entries = (count: number): HostileToastEntry[] => Array.from({ length: count }, () => new HostileToastEntry());
const emptyRegion = (): Promise<LyraToast> => fixture<LyraToast>(html`<lr-toast></lr-toast>`);

describe('lr-toast with entries that move nodes during admission', () => {
  it('does not admit an entry that leaves while it is being appended', async () => {
    const region = await emptyRegion();
    const [entry] = entries(1);
    entry!.onConnect = () => entry!.remove();
    (region as unknown as ToastRegionController)[TOAST_REGION_ENQUEUE](entry!);
    expect([region.childElementCount, entry!.states.length]).to.deep.equal([0, 0]);
  });

  it('empties a removed region even when an entry ignores its eviction', async () => {
    const region = await emptyRegion();
    const [entry] = entries(1);
    region.append(entry!);
    await waitUntil(() => entry!.states.length > 0);
    region.remove();
    await waitUntil(() => entry!.parentElement === null, 'the entry left with its region');
  });

  it('skips a sibling removed by an earlier entry, on admission and on a later pass', async () => {
    const region = await emptyRegion();
    const [first, second, third, fourth] = entries(4);
    first!.onActive = () => second!.remove();
    region.append(first!, second!, third!);
    await waitUntil(() => third!.states.length > 0);
    expect(second!.states).to.deep.equal([]);
    // The removal itself is one more pass; let it finish before counting.
    await nextFrame();
    const told = third!.states.length;
    first!.onActive = () => third!.remove();
    region.append(fourth!);
    await waitUntil(() => fourth!.states.length > 0);
    expect(third!.states.length, 'not told again after it left').to.equal(told);
  });

  it('shows a queued entry that left and came back while others were promoted', async () => {
    const region = await emptyRegion();
    const active = entries(3);
    const [first, wanderer, last] = entries(3);
    region.append(...active, first!, wanderer!, last!);
    await waitUntil(() => last!.states.length > 0);
    expect(wanderer!.states.at(-1)).to.equal(false);
    first!.onActive = () => { first!.onActive = undefined; wanderer!.remove(); };
    last!.onActive = () => { last!.onActive = undefined; region.append(wanderer!); };
    for (const entry of active) entry.remove();
    await waitUntil(() => wanderer!.states.at(-1) === true, 'the returned entry is shown');
    expect(wanderer!.parentElement === region).to.equal(true);
  });
});

describe('getToastRegion mounting', () => {
  it('reports a document that has no element to mount into', () => {
    const empty = document.implementation.createHTMLDocument('empty');
    empty.documentElement.remove();
    expect(() => getToastRegion('top-end', empty)).to.throw(TypeError, 'document element');
  });

  it('keeps a modal region until the modal is closed, also when the page swallows beforetoggle', async () => {
    const dialog = document.createElement('dialog');
    document.body.append(dialog);
    try {
      // The page's own listener comes first and stops the event the region normally relies on.
      dialog.addEventListener('beforetoggle', (event) => event.stopImmediatePropagation());
      dialog.showModal();
      const region = getToastRegion('top-end');
      expect(region.closest('dialog') === dialog).to.equal(true);
      dialog.dispatchEvent(new Event('close'));
      expect(region.isConnected, 'a stray close event of an open modal').to.equal(true);
      dialog.close();
      await waitUntil(() => !region.isConnected, 'the region leaves with its modal');
      await nextFrame();
    } finally {
      dialog.remove();
    }
  });
});
