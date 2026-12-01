import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraTimeStrip } from '../../src/components/lr-time-strip.js';
import { focusByKeyboard } from '../wtr-focus.js';

it('serves the time strip and equivalent data table and discloses details on first hydrated focus', async () => {
  const template = html`
    <lr-time-strip min="0" max="25" label="Equipment activity"
      .segments=${[{ start: 2, end: 9, kind: 'active', label: 'Morning operation', shortLabel: '+1:12' }]}
      .kinds=${[{ kind: 'active', label: 'Active' }]}
      band-label="Off hours" band-placement="top"
      .bands=${[{ start: 0, end: 6, label: 'Early opening' }]}
      .marks=${[{ value: 6, label: 'Sunrise' }]}
      .edges=${[{ start: 3, end: 7, label: '+1:12' }]}
      .ticks=${[{ value: 0, label: 'Start' }, { value: 25, label: 'End' }]}
    ></lr-time-strip>
  `;
  const server = await ssrStaticDocument(template);
  const served = server.querySelector('lr-time-strip')!.shadowRoot!;
  expect(served.querySelectorAll('[part~="segment"]').length).to.equal(1);
  expect(served.querySelector('[part~="segment-label"]')?.textContent?.trim()).to.equal('+1:12');
  expect(served.querySelector('[part~="band"]')?.getAttribute('aria-label')).to.include('Early opening');
  expect(served.querySelector('[part~="mark"]')?.getAttribute('aria-label')).to.include('Sunrise');
  expect(served.querySelectorAll('table tbody tr').length).to.equal(3);
  expect(served.querySelector('[part~="edge"]')?.textContent?.trim()).to.equal('+1:12');
  expect(served.querySelector('[part~="legend"]')?.textContent).to.contain('Active');
  expect(served.querySelector('table tbody tr')?.textContent).to.contain('Morning operation');
  expect(served.querySelector('[role="tooltip"]') === null).to.equal(true);
  const servedTable = served.querySelector('table')!;
  expect(served.querySelector('details')!.open).to.equal(false);
  served.querySelector('summary')!.click();
  expect(servedTable.getClientRects().length).to.be.greaterThan(0);

  const strip = await ssrFixture<LyraTimeStrip>(template);
  const root = strip.shadowRoot!;
  const target = root.querySelector<HTMLElement>('[part~="segment"]')!;
  expect(target.getBoundingClientRect().width).to.be.greaterThan(0);
  await focusByKeyboard(target);
  await waitUntil(() => {
    const tooltip = root.querySelector('[role="tooltip"]');
    return tooltip?.getClientRects().length && tooltip.textContent?.includes('Morning operation');
  }, 'first hydrated focus opens the segment tooltip');
});

it('places segment and tick geometry in inherited RTL before hydration', async () => {
  const server = await ssrStaticDocument(html`
    <div dir="rtl">
      <lr-time-strip min="0" max="25"
        .segments=${[{ start: 5, end: 15, kind: 'active' }]}
        .ticks=${[{ value: 10, label: 'Checkpoint' }]}
      ></lr-time-strip>
    </div>
  `);
  const root = server.querySelector('lr-time-strip')!.shadowRoot!;
  const track = root.querySelector('[part~="track"]')!.getBoundingClientRect();
  const interval = root.querySelector('[part~="segment"]')!.getBoundingClientRect();
  const tick = root.querySelector('[part~="tick"]')!.getBoundingClientRect();
  expect(track.width).to.be.greaterThan(0);
  expect(interval.right).to.be.closeTo(track.right - track.width * 0.2, 1);
  expect(interval.width).to.be.closeTo(track.width * 0.4, 1);
  expect(tick.left + tick.width / 2).to.be.closeTo(track.right - track.width * 0.4, 1);
});
