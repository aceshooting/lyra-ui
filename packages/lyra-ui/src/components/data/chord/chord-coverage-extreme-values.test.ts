import { expect, fixture, html } from '@open-wc/testing';
import type { LyraChord, LyraChordEntity } from './chord.class.js';
import '../../lr-chord.js';

const ENTITIES: readonly LyraChordEntity[] = [
  { id: 'north', label: 'North' },
  { id: 'south', label: 'South' },
  { id: 'west', label: 'West' },
];

const partText = (el: LyraChord, part: string): string =>
  el.shadowRoot!.querySelector(`[part~="${part}"]`)?.textContent?.trim() ?? '';
const ribbons = (el: LyraChord): number =>
  el.shadowRoot!.querySelectorAll('[part~="ribbon"][role="button"]').length;

describe('<lr-chord> extreme and malformed input', () => {
  it('omits ribbons too thin to draw, says so, and reports a non-array entity list as invalid', async () => {
    const matrix = [
      [0, 1, 1e-300],
      [1, 0, 0],
      [1e-300, 0, 0],
    ];
    const el = await fixture<LyraChord>(html`<lr-chord label="Trade" .entities=${ENTITIES} .matrix=${matrix}></lr-chord>`);
    expect(ribbons(el)).to.equal(1);
    expect(el.shadowRoot!.textContent).to.contain('too small');
    await expect(el).shadowDom.to.be.accessible();

    el.entities = { id: 'north', label: 'North' } as unknown as LyraChordEntity[];
    await el.updateComplete;
    expect(ribbons(el)).to.equal(0);
    expect(partText(el, 'error')).to.not.equal('');
  });
});
