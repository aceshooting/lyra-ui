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

it('preserves the visually hidden alternative table through hydration', async () => {
  const template = html`
    <lr-time-strip table="hidden" label="Equipment activity"
      .segments=${[{ start: 2, end: 9, kind: 'active', label: 'Morning operation' }]}></lr-time-strip>
  `;
  const server = await ssrStaticDocument(template);
  const strip = await ssrFixture<LyraTimeStrip>(template);
  for (const root of [server.querySelector('lr-time-strip')!.shadowRoot!, strip.shadowRoot!]) {
    expect(root.querySelector('details, summary') === null).to.be.true;
    const table = root.querySelector('table')!;
    expect(table.caption?.textContent?.trim()).to.equal('Equipment activity');
    expect(table.tBodies[0]!.textContent).to.include('Morning operation');
    expect(root.ownerDocument.defaultView!.getComputedStyle(table.parentElement!).position).to.equal('absolute');
  }
});

it('preserves packed intervals, visible marks, independent annotations and hatches through hydration', async () => {
  const template = html`
    <lr-time-strip min="0" max="60" lane-mode="pack" mark-label-placement="top" label="Room reservations"
      style="--lr-time-strip-height: 1.5rem"
      .segments=${[
        { start: 5, end: 25, kind: 'service', label: 'Scheduled service' },
        { start: 15, end: 35, kind: 'service', label: 'Service extension', hatch: { label: 'Extension' } },
      ]}
      .marks=${[{ value: 30, label: 'Review' }]}
      .annotations=${[{ start: 5, end: 35, label: 'Room reserved' }]}
    ></lr-time-strip>
  `;
  const server = await ssrStaticDocument(template);
  const strip = await ssrFixture<LyraTimeStrip>(template);
  for (const root of [server.querySelector('lr-time-strip')!.shadowRoot!, strip.shadowRoot!]) {
    const track = root.querySelector('[part~="track"]')!.getBoundingClientRect();
    expect(track.width).to.be.greaterThan(0);
    expect(track.height).to.be.greaterThan(0);
    const [first, second] = root.querySelectorAll<HTMLElement>('[part~="segment"]');
    expect(first!.getBoundingClientRect().bottom).to.be.closeTo(second!.getBoundingClientRect().top, 1);
    expect(first!.getBoundingClientRect().width).to.be.closeTo(track.width / 3, 1);
    const markLabel = root.querySelector('[part~="mark-label"]')!;
    expect(markLabel.textContent).to.equal('Review');
    expect(markLabel.getBoundingClientRect().bottom).to.be.at.most(track.top);
    const annotation = root.querySelector('[part~="annotation"]')!;
    expect(annotation.textContent?.trim()).to.equal('Room reserved');
    expect(annotation.getBoundingClientRect().width).to.be.closeTo(track.width / 2, 1);
    expect(root.ownerDocument.defaultView!.getComputedStyle(second!).backgroundImage)
      .to.include('repeating-linear-gradient');
    expect(second!.getAttribute('aria-label')).to.include('Extension');
    expect(root.querySelector('[part~="legend"]')?.textContent).to.include('Extension');
    expect(root.querySelector('table tbody')?.textContent).to.include('Room reserved');
  }
});
