import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail.js';
import type { LyraAppRail } from '../../lr-app-rail.js';

it('restores a closed native carrier and then lets the top rail dismiss through its backdrop', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <dialog><button>Previous modal</button></dialog>
      <lr-app-rail mobile-breakpoint="2000px" label="Site navigation">
        <a href="#overview">Overview</a>
      </lr-app-rail>
    </div>
  `);
  const predecessor = wrapper.querySelector('dialog')!;
  const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
  await waitUntil(() => rail.mode === 'mobile');
  const toggles: boolean[] = [];
  rail.addEventListener('lr-toggle', ({ detail }) => toggles.push(detail.expanded));
  predecessor.showModal();
  try {
    rail.open = true;
    await rail.updateComplete;
    const currentCarrier = () => rail.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]');
    await waitUntil(() => currentCarrier()?.matches(':modal') === true);
    const carrier = currentCarrier()!;
    predecessor.close();
    carrier.close();
    await waitUntil(() => carrier.matches(':modal'));
    expect(rail.open).to.equal(true);
    expect(toggles).to.deep.equal([]);

    rail.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!.click();
    await waitUntil(() => !rail.open && !carrier.open);
    expect(toggles).to.deep.equal([false]);
  } finally {
    rail.remove();
    predecessor.close();
  }
});
