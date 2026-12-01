import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraSequencePlayback } from '../../src/components/lr-sequence-playback.js';
import { focusByKeyboard } from '../wtr-focus.js';

it('serves the overview transport and adopts the focused Next button for the first two frame selections', async () => {
  const template = html`<lr-sequence-playback item-count="3" with-transport before-first></lr-sequence-playback>`;
  const server = await ssrStaticDocument(template);
  const served = server.querySelector('lr-sequence-playback')!.shadowRoot!;
  const names = Array.from(served.querySelectorAll('[part~="transport-button"]'), button => button.getAttribute('aria-label'));
  expect(names).to.deep.equal(['First item', 'Previous', 'Next', 'Last item']);
  expect(served.querySelector('[part~="previous-button"]')?.getAttribute('aria-disabled')).to.equal('true');
  expect(served.querySelector('[part~="first-button"]')?.getAttribute('aria-disabled')).to.equal('false');

  const player = await ssrFixture<LyraSequencePlayback>(template);
  const next = player.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
  const steps: number[] = [];
  player.addEventListener('lr-sequence-step', event => steps.push(event.detail.currentIndex));
  await focusByKeyboard(next);
  await sendKeys({ press: 'Enter' });
  await sendKeys({ press: 'Enter' });
  expect(steps).to.deep.equal([0, 1]);
  expect(player.shadowRoot!.activeElement === next).to.equal(true);
});
