import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-time-strip.js';
import type { LyraTimeStrip } from './time-strip.class.js';

const segments = [
  { start: 0, end: 3, kind: 'active', label: 'Early operation', color: 'rgb(0, 128, 0)' },
  { start: 6, end: 12, kind: 'standby', label: 'Standby' },
];
const kinds = [{ kind: 'active', label: 'Active' }, { kind: 'standby', label: 'Standby' }];
const bands = [{ start: 2, end: 8, label: 'Maintenance' }];

const parts = (strip: LyraTimeStrip, name: string) =>
  Array.from(strip.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`));

it('keeps the legend by default and omits it from rendering and the accessible tree with without-legend', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip max="20" label="Activity" .segments=${segments} .kinds=${kinds} .bands=${bands}></lr-time-strip>
  `);
  expect(strip.withoutLegend).to.equal(false);
  expect(parts(strip, 'legend').length, 'unset keeps the legend').to.equal(1);
  const segmentNames = () => parts(strip, 'segment').map(segment => segment.getAttribute('aria-label'));
  const colors = () => parts(strip, 'segment').map(segment => getComputedStyle(segment).backgroundColor);
  const before = { names: segmentNames(), colors: colors() };

  strip.setAttribute('without-legend', '');
  await strip.updateComplete;
  expect(strip.withoutLegend).to.equal(true);
  expect(parts(strip, 'legend').length).to.equal(0);
  expect(segmentNames()).to.deep.equal(before.names);
  expect(colors()).to.deep.equal(before.colors);
  expect(parts(strip, 'band').length).to.equal(1);
  expect(parts(strip, 'summary').length).to.equal(1);
  await expect(strip).to.be.accessible();

  strip.withoutLegend = false;
  await strip.updateComplete;
  expect(strip.hasAttribute('without-legend'), 'reflects like lr-heatmap').to.equal(false);
  expect(parts(strip, 'legend').length).to.equal(1);
});
