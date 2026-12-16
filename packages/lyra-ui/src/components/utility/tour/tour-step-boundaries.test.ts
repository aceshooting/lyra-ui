import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tour.js';
import type { LyraTour, LyraTourStep } from '../../lr-tour.js';

const step = (overrides: Partial<LyraTourStep> = {}): LyraTourStep[] =>
  [{ stepId: 'one', target: '#step-target', heading: 'Search', interactiveTarget: true, ...overrides }];

async function mount(steps: LyraTourStep[], configure: (tour: LyraTour) => void = () => undefined): Promise<{ root: HTMLElement; tour: LyraTour }> {
  const root = await fixture<HTMLElement>(html`<div>
    <button id="opener">Start</button><lr-tour .steps=${steps}></lr-tour><button id="step-target">Target</button>
  </div>`);
  const tour = root.querySelector<LyraTour>('lr-tour')!;
  configure(tour);
  root.querySelector<HTMLButtonElement>('#opener')!.focus();
  tour.start();
  await tour.updateComplete;
  await waitUntil(() => tour.shadowRoot!.activeElement !== null, 'the step takes focus');
  return { root, tour };
}

describe('lr-tour step boundaries', () => {
  it('declares no description for a step without body content or progress', async () => {
    const { tour } = await mount(step(), value => { value.withoutProgress = true; });
    const popover = tour.shadowRoot!.querySelector('[part="popover"]')!;
    expect(popover.hasAttribute('aria-describedby')).to.equal(false);
    tour.steps = step({ content: 'Find a page' });
    await tour.updateComplete;
    const described = tour.shadowRoot!.querySelector('[part="popover"]')!.getAttribute('aria-describedby')!;
    expect(tour.shadowRoot!.getElementById(described)!.textContent).to.include('Find a page');
  });

  it('covers the viewport from the top layer while an opted-in interactive step is open', async () => {
    const { tour } = await mount(step(), value => { value.topLayer = true; });
    if (typeof tour.showPopover !== 'function') return;
    expect(tour.matches(':popover-open')).to.equal(true);
    expect(tour.style.top).to.equal('0px');
    tour.end();
    await tour.updateComplete;
    expect(tour.hasAttribute('popover')).to.equal(false);
    expect(tour.style.top).to.equal('');
  });

  it('stays usable in place when the browser refuses to show it in the top layer', async () => {
    const { tour } = await mount(step(), value => {
      value.topLayer = true;
      value.showPopover = () => { throw new Error('not allowed'); };
    });
    expect(tour.open).to.equal(true);
    expect(tour.hasAttribute('popover')).to.equal(false);
    expect(tour.style.top).to.equal('');
    tour.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.click();
    await tour.updateComplete;
    expect(tour.open).to.equal(false);
  });

  it('returns focus nowhere when the opener is removed while it is still hidden after the close', async () => {
    const { root, tour } = await mount(step());
    const opener = root.querySelector<HTMLButtonElement>('#opener')!;
    opener.hidden = true;
    tour.end();
    await tour.updateComplete;
    opener.remove();
    opener.hidden = false;
    await new Promise(requestAnimationFrame);
    expect(document.activeElement === opener).to.equal(false);
    expect(tour.open).to.equal(false);
  });
});
