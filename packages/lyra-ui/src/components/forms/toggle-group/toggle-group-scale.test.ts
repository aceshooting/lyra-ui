import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-toggle-group.js';
import '../../lr-toggle.js';
import type { LyraToggleGroup } from './toggle-group.class.js';
import type { LyraToggle } from '../toggle/toggle.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { countCalls, recordScaleMeasurement } from '../../../../test/scale-budgets.js';

const COUNT = 200;

const button = (toggle: LyraToggle): HTMLButtonElement =>
  toggle.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;

async function mountLargeGroup(): Promise<{ group: LyraToggleGroup; toggles: LyraToggle[] }> {
  const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Filters">
    ${Array.from({ length: COUNT }, (_, index) => html`<lr-toggle value=${`filter-${index}`}>Filter ${index}</lr-toggle>`)}
  </lr-toggle-group>`);
  const toggles = [...group.querySelectorAll<LyraToggle>('lr-toggle')];
  await group.updateComplete;
  await Promise.all(toggles.map((toggle) => toggle.updateComplete));
  await twoFrames();
  return { group, toggles };
}

/** Computed-style reads made synchronously while `run` executes. */
function styleReads(run: () => void): number {
  const spy = countCalls(window, 'getComputedStyle');
  try {
    run();
  } finally {
    spy.restore();
  }
  return spy.calls;
}

describe('<lr-toggle-group> at scale', () => {
  it('reads each toggle availability once per arrow-key move in a 200-toggle group', async () => {
    const { toggles } = await mountLargeGroup();
    await focusByKeyboard(button(toggles[0]!));
    const reads = styleReads(() => {
      button(toggles[0]!).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }),
      );
    });
    await Promise.all(toggles.slice(0, 2).map((toggle) => toggle.updateComplete));
    expect(button(toggles[1]!).tabIndex).to.equal(0);
    expect(button(toggles[0]!).tabIndex).to.equal(-1);
    recordScaleMeasurement('lr-toggle-group', `n=${COUNT} arrow move`, { styleReads: reads });
    // One read per toggle plus the shared group host and a constant for the focus move, not one
    // ancestor walk per toggle per pass.
    expect(reads).to.be.at.most(COUNT + 10);
  });

  it('reads each toggle availability once for a programmatic value write in a 200-toggle group', async () => {
    const { group, toggles } = await mountLargeGroup();
    const reads = styleReads(() => {
      group.value = ['filter-3', 'filter-150'];
    });
    expect(toggles.filter((toggle) => toggle.pressed).map((toggle) => toggle.value)).to.deep.equal([
      'filter-3',
      'filter-150',
    ]);
    recordScaleMeasurement('lr-toggle-group', `n=${COUNT} value write`, { styleReads: reads });
    expect(reads).to.be.at.most(COUNT + 4);
  });
});
