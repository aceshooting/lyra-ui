import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-toast.js';
import type { LyraToast, LyraToastOverflowDetail } from '../../lr-toast.js';
import { getToastRegion } from '../../../internal/toast-region.js';

describe('lr-toast remediation', () => {
  it('never lets an overflow flush scheduled before a reconnect consume a later burst', async function () {
    this.timeout(20000);
    const region = await fixture<LyraToast>(html`<lr-toast></lr-toast>`);
    await Promise.all(Array.from({ length: 23 }, (_, index) => region.create(`fill ${index + 1}`, { duration: 0 })));
    const counts: number[] = [];
    region.addEventListener('lr-toast-overflow', (event) => {
      counts.push((event as CustomEvent<LyraToastOverflowDetail>).detail.count);
    });

    void region.create('lost before the move', { duration: 0 });
    region.parentElement!.append(region);
    await nextFrame();
    void region.create('burst 1', { duration: 0 });
    void region.create('burst 2', { duration: 0 });
    await nextFrame();
    void region.create('burst 3', { duration: 0 });

    await waitUntil(() => counts.length > 0, 'the burst is reported', { timeout: 15000 });
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    expect(counts, 'one coalesced report for the post-move burst').to.deep.equal([3]);
  });

  it('anchors an unrecognized placement like top-end', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-toast placement="bogus"></lr-toast>
      <lr-toast placement="top-end"></lr-toast>
    </div>`);
    const [bogus, reference] = [...wrapper.querySelectorAll<LyraToast>('lr-toast')];
    expect(bogus!.placement).to.equal('top-end');
    const stack = (region: LyraToast): DOMRect =>
      region.shadowRoot!.querySelector<HTMLElement>('[part="stack"]')!.getBoundingClientRect();
    const actual = stack(bogus!);
    const expected = stack(reference!);
    expect(actual.right, 'inline end').to.be.closeTo(expected.right, 0.5);
    expect(actual.top, 'block start').to.be.closeTo(expected.top, 0.5);
    expect(actual.height, 'not stretched to the viewport').to.be.closeTo(expected.height, 0.5);
  });

  it('mounts the helper region on the document element of a document without a body', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const foreign = frame.contentDocument!;
      foreign.body.remove();
      const region = getToastRegion('top-end', foreign);
      expect(region.parentElement === foreign.documentElement).to.equal(true);
    } finally {
      frame.remove();
    }
  });

  it('drops the modal listeners of a replaced modal region', async () => {
    const dialog = document.createElement('dialog');
    document.body.append(dialog);
    dialog.showModal();
    const live: Record<string, number> = {};
    const add = dialog.addEventListener.bind(dialog);
    const remove = dialog.removeEventListener.bind(dialog);
    Object.assign(dialog, {
      addEventListener: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
        live[type] = (live[type] ?? 0) + 1;
        add(type, listener, options);
      },
      removeEventListener: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
        live[type] = (live[type] ?? 0) - 1;
        remove(type, listener, options);
      },
    });
    try {
      const first = getToastRegion('top-end');
      expect(dialog.contains(first)).to.equal(true);
      first.remove();
      const second = getToastRegion('top-end');
      expect(second !== first && dialog.contains(second)).to.equal(true);
      expect([live['close'], live['beforetoggle']]).to.deep.equal([1, 1]);
      dialog.close();
      await waitUntil(() => !second.isConnected, 'closing the modal discards its region');
      expect([live['close'], live['beforetoggle']]).to.deep.equal([0, 0]);
    } finally {
      const own = dialog as unknown as Record<string, unknown>;
      delete own['addEventListener'];
      delete own['removeEventListener'];
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  });

  it('re-arms light-DOM child reconciliation after a same-task move and after document adoption', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <div class="a"><lr-toast></lr-toast></div>
      <div class="b"></div>
      <iframe title="Adopted toast region host"></iframe>
    </div>`);
    const region = wrapper.querySelector<LyraToast>('lr-toast')!;
    wrapper.querySelector('.b')!.append(region);
    const first = await region.create('After move', { duration: 0 });
    expect(region.matches(':state(visible)')).to.equal(true);
    first.remove();
    await waitUntil(() => !region.matches(':state(visible)'), 'removal reconciled after move');

    const foreign = wrapper.querySelector('iframe')!.contentDocument!;
    foreign.body.append(foreign.adoptNode(region));
    await region.updateComplete;
    const item = document.createElement('lr-toast-item');
    item.setAttribute('duration', '0');
    item.textContent = 'Adopted child';
    region.append(foreign.adoptNode(item));
    await waitUntil(() => region.matches(':state(visible)'), 'addition reconciled after adoption');
    item.remove();
    await waitUntil(() => !region.matches(':state(visible)'), 'removal reconciled after adoption');
  });
});
