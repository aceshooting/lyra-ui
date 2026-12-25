import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import '../lr-csv-viewer.js';

it('renders for a new width only, not for the first size delivery or a new height', async () => {
  const rows = [['Name', 'Count'], ['Ada', '2'], ['Grace', '3']];
  const viewer = await fixture<LyraCsvViewer>(html`<lr-csv-viewer style="width:400px" .rows=${rows}></lr-csv-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="header-row"]') !== null, 'loaded');
  for (let i = 0; i < 4; i++) await nextFrame();
  let renders = 0;
  viewer.addController({ hostUpdated: () => { renders++; } });
  viewer.style.marginTop = '4px';
  viewer.style.height = `${viewer.offsetHeight + 40}px`;
  for (let i = 0; i < 4; i++) await nextFrame();
  expect(renders, 'height').to.equal(0);
  viewer.style.width = '300px';
  await waitUntil(() => renders > 0, 'width');
  for (let i = 0; i < 4; i++) await nextFrame();
  expect(renders, 'width').to.equal(1);
});
