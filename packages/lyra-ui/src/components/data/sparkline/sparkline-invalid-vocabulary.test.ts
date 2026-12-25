import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-sparkline.js';
import type { LyraSparkline } from '../../lr-sparkline.js';

const line = (el: LyraSparkline): string => el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')!;

it('draws an unrecognized curve or appearance written from script like the defaults', async () => {
  const values = [1, 5, 2, 8];
  const plain = await fixture<LyraSparkline>(html`<lr-sparkline .values=${values}></lr-sparkline>`);
  const odd = await fixture<LyraSparkline>(html`<lr-sparkline .values=${values}></lr-sparkline>`);
  (odd as unknown as { curve: string }).curve = 'wavy';
  (odd as unknown as { appearance: string }).appearance = 'glitter';
  await odd.updateComplete;
  expect(line(odd)).to.equal(line(plain));
  expect(odd.shadowRoot!.querySelectorAll('linearGradient').length).to.equal(0);
});
