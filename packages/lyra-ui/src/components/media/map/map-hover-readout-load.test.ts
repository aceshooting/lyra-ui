import { expect } from '@open-wc/testing';
import '../../lr-map.js';

it('waits once for the hover readout while its code loads, whatever changes meanwhile', async () => {
  const el = document.createElement('lr-map');
  const { session } = el as unknown as { session: { uiLoads: Set<Promise<unknown>>; view: { hoverReadout?: unknown } } };
  for (let step = 0; step < 4; step += 1) {
    el.hoverReadoutFormatter = () => `step ${step}`;
    expect(session.uiLoads.size).to.equal(1);
    if (step === 1) el.hoverReadoutFormatter = undefined;
  }
  await Promise.all(session.uiLoads);
  expect(session.view.hoverReadout === undefined).to.equal(false);
});
