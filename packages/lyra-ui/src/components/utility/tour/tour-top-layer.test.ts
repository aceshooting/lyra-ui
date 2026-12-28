import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { headerFixture, hitBelongsTo, pointOverSibling } from '../../../../test/top-layer-header.js';
import '../../lr-tour.js';
import type { LyraTour, LyraTourStep } from '../../lr-tour.js';

const NO_MOTION = '--lr-transition-fast: 0ms; --lr-duration-base: 0ms';

async function mount(topLayer: boolean) {
  const { wrapper, sibling } = await headerFixture(html`<div>
    <button id="tour-header-target">Settings</button>
    <lr-tour data-lr-theme-scope style=${NO_MOTION} ?top-layer=${topLayer}></lr-tour>
  </div>`);
  const tour = wrapper.querySelector('lr-tour') as LyraTour;
  const steps: LyraTourStep[] = [{
    stepId: 'settings',
    target: wrapper.querySelector<HTMLElement>('#tour-header-target')!,
    heading: 'Settings',
    content: 'Adjust the workspace from here.',
    interactiveTarget: true,
  }];
  tour.steps = steps;
  tour.start();
  await tour.updateComplete;
  const popover = tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
  await waitUntil(
    () => popover.style.left !== '' && popover.getBoundingClientRect().height > 0,
    'the step popover is placed',
  );
  return { tour, sibling, popover };
}

describe('top-layer on lr-tour', () => {
  for (const inside of [true, false]) {
    it(`${inside ? 'promotes an interactive step for a target inside' : 'does not promote an interactive step for'} an open popover`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <div id="tour-popover" popover="manual"><button>Settings</button></div>
        <lr-tour style=${NO_MOTION}></lr-tour>
      </div>`);
      const target = wrapper.querySelector<HTMLElement>('#tour-popover')!;
      target.showPopover();
      const tour = wrapper.querySelector('lr-tour') as LyraTour;
      tour.steps = [{ stepId: 'settings', target: inside ? target.querySelector('button')! : target, heading: 'Settings', interactiveTarget: true }];
      tour.start();
      await tour.updateComplete;
      const popover = tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
      await waitUntil(() => popover.style.left !== '', 'the step popover is placed');
      expect(tour.matches(':popover-open')).to.equal(inside);
      tour.end();
    });
  }

  it('defaults off: an interactive step stays beneath a higher sibling', async () => {
    const { tour, sibling, popover } = await mount(false);
    expect(tour.topLayer).to.equal(false);
    const [x, y] = pointOverSibling(popover, sibling);
    expect(tour.matches(':popover-open')).to.equal(false);
    expect(hitBelongsTo(tour, x, y)).to.equal(false);
    tour.end();
  });

  it('paints an interactive step above the higher sibling when opted in, and releases when unset', async () => {
    const { tour, sibling, popover } = await mount(true);
    expect(tour.getAttribute('top-layer')).to.equal('');
    await waitUntil(() => tour.matches(':popover-open'), 'the tour is promoted');
    const [x, y] = pointOverSibling(popover, sibling);
    expect(hitBelongsTo(tour, x, y), 'the step popover wins the hit test over the sibling').to.equal(true);
    tour.topLayer = false;
    await waitUntil(() => !tour.matches(':popover-open'), 'turning it off releases the top layer');
    expect(tour.open).to.equal(true);
    tour.topLayer = true;
    await waitUntil(() => tour.matches(':popover-open'), 'turning it on again promotes live');
    tour.end();
    await waitUntil(() => !tour.matches(':popover-open'), 'ending the tour leaves the top layer');
  });
});
