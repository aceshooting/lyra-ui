import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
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

it('keeps an inspector form mounted across its collapsed strip and mobile overlay', async () => {
  const rail = await fixture<LyraAppRail>(html`<lr-app-rail content-only collapsible force-mode="full" label="Filters">
    <button>Apply</button>
  </lr-app-rail>`);
  const body = () => rail.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!;
  expect(rail.shadowRoot!.querySelector('[role="complementary"]')?.getAttribute('aria-label')).to.equal('Filters');
  await focusByKeyboard(rail.querySelector('button')!);
  rail.forceMode = 'icon-only';
  await rail.updateComplete;
  expect(getComputedStyle(body()).display).to.equal('none');
  expect(rail.shadowRoot!.activeElement?.getAttribute('part')).to.equal('collapse-toggle');
  rail.mobileBreakpoint = '2000px';
  rail.forceMode = 'auto';
  await waitUntil(() => rail.mode === 'mobile');
  rail.open = true;
  await rail.updateComplete;
  expect(getComputedStyle(body()).display).to.equal('flex');
  rail.querySelector('button')!.click();
  expect(rail.open).to.equal(true);
});

it('honors keep-open subtrees while ordinary navigation still closes the mobile panel', async () => {
  const rail = await fixture<LyraAppRail>(html`<lr-app-rail mobile-breakpoint="2000px">
    <section data-lr-rail-keep-open><input aria-label="Search"><button>Show more</button></section>
    <lr-app-rail-item>Results</lr-app-rail-item>
  </lr-app-rail>`);
  await waitUntil(() => rail.mode === 'mobile');
  rail.open = true;
  await rail.updateComplete;
  rail.querySelector('input')!.click();
  rail.querySelector('button')!.click();
  expect(rail.open).to.equal(true);
  rail.querySelector('lr-app-rail-item')!.click();
  expect(rail.open).to.equal(false);
});
