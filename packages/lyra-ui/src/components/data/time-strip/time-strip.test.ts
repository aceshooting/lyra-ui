import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-time-strip.js';
import type { LyraTimeStrip } from './time-strip.class.js';

const segments = [
  { start: 0, end: 3, kind: 'active', label: 'Early operation' },
  { start: 6, end: 12, kind: 'standby', label: 'Standby' },
  { start: 12, end: 15, kind: 'unknown', label: 'Unknown interval' },
  { start: 18, end: 20, kind: 'active', label: 'Late operation' },
];

function part<T extends Element = HTMLElement>(strip: LyraTimeStrip, name: string) {
  return strip.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
}

function allParts<T extends Element = HTMLElement>(strip: LyraTimeStrip, name: string) {
  return Array.from(strip.shadowRoot!.querySelectorAll<T>(`[part~="${name}"]`));
}

function visibleTooltip(strip: LyraTimeStrip): string | undefined {
  const tooltip = strip.shadowRoot!.querySelector<HTMLElement>('[role="tooltip"]');
  return tooltip?.getClientRects().length ? tooltip.textContent?.trim() : undefined;
}

for (const max of [23, 25]) {
  it(`places unequal intervals and preserves true gaps on a ${max}-hour axis`, async () => {
    const strip = await fixture<LyraTimeStrip>(html`
      <lr-time-strip min="0" .max=${max} .segments=${segments}></lr-time-strip>
    `);
    const axis = part(strip, 'track').getBoundingClientRect();
    const [early, standby, unknown, late] = allParts(strip, 'segment').map(el => el.getBoundingClientRect());
    expect(axis.width).to.be.greaterThan(0);
    expect(early!.left).to.be.closeTo(axis.left, 1);
    expect(early!.width).to.be.closeTo(axis.width * 3 / max, 1);
    expect(standby!.left - early!.right).to.be.closeTo(axis.width * 3 / max, 1);
    expect(standby!.width).to.be.closeTo(axis.width * 6 / max, 1);
    expect(unknown!.left).to.be.closeTo(standby!.right, 1);
    expect(late!.right).to.be.closeTo(axis.left + axis.width * 20 / max, 1);
    expect(axis.right - late!.right).to.be.closeTo(axis.width * (max - 20) / max, 1);
  });
}

it('mirrors numeric geometry in RTL while retaining chronological DOM order', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir="rtl"><lr-time-strip min="0" max="25" .segments=${segments}></lr-time-strip></div>
  `);
  const strip = wrapper.querySelector<LyraTimeStrip>('lr-time-strip')!;
  await strip.updateComplete;
  const axis = part(strip, 'track').getBoundingClientRect();
  const [early, standby] = allParts(strip, 'segment').map(el => el.getBoundingClientRect());
  expect(early!.right).to.be.closeTo(axis.right, 1);
  expect(early!.left - standby!.right).to.be.closeTo(axis.width * 3 / 25, 1);
  expect(standby!.left).to.be.closeTo(axis.right - axis.width * 12 / 25, 1);
});

const kinds = [
  { kind: 'active', label: 'Active', color: 'rgb(0, 100, 100)' },
  { kind: 'standby', label: 'Standby', height: 0.4, style: 'outline' },
  { kind: 'unknown', label: 'Unknown', style: 'pattern' },
] as const;

it('fits a 320px allocation and stays nonzero when asked to shrink-wrap', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 320px">
      <lr-time-strip min="0" max="25" .segments=${segments}
        .kinds=${kinds.map(kind => ({ ...kind, label: `${kind.label} during the monitored operating period` }))}
        .ticks=${[{ value: 0, label: 'Start of the monitored period' }, { value: 25, label: 'End of the monitored period' }]}
      ></lr-time-strip>
    </div>
  `);
  const strip = wrapper.querySelector<LyraTimeStrip>('lr-time-strip')!;
  await strip.updateComplete;
  expect(wrapper.scrollWidth).to.be.at.most(321);
  wrapper.style.display = 'grid';
  wrapper.style.placeItems = 'center';
  expect(part(strip, 'track').getBoundingClientRect().width).to.be.greaterThan(0);
  expect(wrapper.scrollWidth).to.be.at.most(321);
});

it('renders proportional edge marks and ticks with their caller-provided labels', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip min="10" max="30" .segments=${[{ start: 10, end: 15, kind: 'active' }]}
      .edges=${[{ start: 15, end: 20, label: '+1:12' }]}
      .ticks=${[{ value: 10, label: 'Start' }, { value: 17, label: 'Checkpoint' }, { value: 30, label: 'End' }]}
    ></lr-time-strip>
  `);
  const axis = part(strip, 'track').getBoundingClientRect();
  const edge = part(strip, 'edge');
  const edgeRect = edge.getBoundingClientRect();
  expect(edge.textContent?.trim()).to.equal('+1:12');
  expect(edge.getAttribute('aria-label')).to.match(/\+1:12.*15.*20/);
  expect(edgeRect.left - axis.left).to.be.closeTo(axis.width * 0.25, 1);
  expect(edgeRect.width).to.be.closeTo(axis.width * 0.25, 1);
  const ticks = allParts(strip, 'tick');
  expect(ticks.map(tick => tick.textContent?.trim())).to.deep.equal(['Start', 'Checkpoint', 'End']);
  const middleTick = ticks[1]!.getBoundingClientRect();
  const anchor = axis.left + axis.width * 0.35;
  const tickMark = getComputedStyle(ticks[1]!, '::before');
  expect(tickMark.borderInlineStartStyle).to.equal('solid');
  expect(middleTick.left + Number.parseFloat(tickMark.insetInlineStart)).to.be.closeTo(anchor, 1);
  expect(ticks[0]!.getBoundingClientRect().left).to.be.closeTo(axis.left, 1);
  expect(ticks[2]!.getBoundingClientRect().right).to.be.closeTo(axis.right, 1);
});

it('counts segments by kind, includes an accessible summary, and exposes a native data table', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip min="0" max="25" label="Equipment activity" .segments=${segments} .kinds=${kinds}></lr-time-strip>
  `);
  const legend = part(strip, 'legend').textContent?.replace(/\s+/g, ' ');
  expect(legend).to.match(/Active[^0-9]*2/);
  expect(legend).to.match(/Standby[^0-9]*1/);
  expect(legend).to.match(/Unknown[^0-9]*1/);

  const summary = part(strip, 'summary').textContent?.replace(/\s+/g, ' ');
  expect(summary).to.match(/4.*0.*25/);
  expect(part(strip, 'base').getAttribute('aria-label')).to.equal('Equipment activity');
  const details = strip.shadowRoot!.querySelector('details')!;
  expect(details.open).to.equal(false);
  details.querySelector('summary')!.click();
  expect(details.open).to.equal(true);
  const table = part<HTMLTableElement>(strip, 'table');
  expect(table.localName).to.equal('table');
  expect(table.caption?.textContent?.trim()).not.to.equal('');
  expect(table.tHead?.querySelectorAll('th[scope="col"]').length).to.be.greaterThan(2);
  expect(table.tBodies[0]!.rows.length).to.equal(segments.length);
  const rows = Array.from(table.tBodies[0]!.rows, row =>
    Array.from(row.cells, cell => cell.textContent?.trim()).join(' '));
  expect(rows[0]).to.contain('Early operation');
  expect(rows[3]).to.contain('Late operation');
  await expect(strip).to.be.accessible();
});

it('distinguishes kinds by height, outline and pattern and lets the segment override its kind color', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip max="25" .kinds=${kinds} .segments=${[
      ...segments.slice(0, 3),
      { ...segments[3]!, color: 'rgb(180, 90, 0)' },
    ]}></lr-time-strip>
  `);
  const [active, standby, unknown, override] = allParts(strip, 'segment');
  expect(getComputedStyle(active!).backgroundColor).to.equal('rgb(0, 100, 100)');
  expect(getComputedStyle(override!).backgroundColor).to.equal('rgb(180, 90, 0)');
  expect(standby!.getBoundingClientRect().height).to.be.lessThan(active!.getBoundingClientRect().height);
  expect(getComputedStyle(standby!).borderTopStyle).not.to.equal('none');
  expect(getComputedStyle(standby!).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(unknown!).backgroundImage).not.to.equal('none');
});

it('keeps outline and pattern cues visible in forced colors', async () => {
  await setForcedColors('active');
  try {
    const strip = await fixture<LyraTimeStrip>(html`
      <lr-time-strip max="25" .kinds=${kinds} .segments=${segments}></lr-time-strip>
    `);
    const [, standby, unknown] = allParts(strip, 'segment');
    expect(getComputedStyle(standby!).borderTopStyle).not.to.equal('none');
    const pattern = getComputedStyle(unknown!);
    expect(pattern.backgroundImage !== 'none' || pattern.borderTopStyle === 'dashed').to.equal(true);
  } finally {
    await setForcedColors('none');
  }
});

it('focuses each segment in chronological order, shows keyboard details, and dismisses with Escape', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip max="25" .segments=${[segments[3], segments[1], segments[2], segments[0]]}></lr-time-strip>
  `);
  const targets = allParts(strip, 'segment');
  expect(targets.map(target => target.tabIndex)).to.deep.equal([0, -1, -1, -1]);
  await focusByKeyboard(targets[0]!);
  await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'), 'first segment tooltip opens');
  await expect(strip).to.be.accessible();
  for (const [index, item] of segments.entries()) {
    if (index > 0) await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => strip.shadowRoot?.activeElement === targets[index], 'ordered segment receives focus');
    await waitUntil(() => visibleTooltip(strip)?.includes(item.label), 'tooltip follows the focused segment');
  }

  await sendKeys({ press: 'Escape' });
  await waitUntil(() => visibleTooltip(strip) === undefined, 'Escape dismisses details');
  expect(strip.shadowRoot?.activeElement === targets[3]).to.equal(true);
  await sendKeys({ press: 'Home' });
  await waitUntil(() => strip.shadowRoot?.activeElement === targets[0], 'Home returns to the first segment');
  await sendKeys({ press: 'End' });
  await waitUntil(() => strip.shadowRoot?.activeElement === targets[3], 'End reaches the last segment');
});

it('mirrors directional focus in RTL', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip dir="rtl" max="25" .segments=${segments}></lr-time-strip>
  `);
  const targets = allParts(strip, 'segment');
  await focusByKeyboard(targets[0]!);
  await sendKeys({ press: 'ArrowLeft' });
  await waitUntil(() => strip.shadowRoot?.activeElement === targets[1], 'left moves to the next RTL segment');
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(() => strip.shadowRoot?.activeElement === targets[0], 'right moves to the previous RTL segment');
});

it('opens details on native hover, closes on pointer exit, and keeps pointer focus alone closed', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip max="25" .segments=${segments}></lr-time-strip>
  `);
  const target = allParts(strip, 'segment')[0]!;
  try {
    await focusAfterPointer(target);
    expect(visibleTooltip(strip)).to.equal(undefined);
    await hoverUntilMatched(target, 'pointer reaches first time segment');
    await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'), 'hover tooltip opens');
    const track = part(strip, 'track').getBoundingClientRect();
    await sendMouse({
      type: 'move',
      position: [Math.round(track.left + track.width * 4 / 25), Math.round(track.top + track.height / 2)],
    });
    await waitUntil(() => visibleTooltip(strip) === undefined, 'moving into a gap dismisses details');
    await hoverUntilMatched(target, 'pointer returns to the first time segment');
    await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'), 'hover tooltip reopens');
    await resetMouse();
    await waitUntil(() => visibleTooltip(strip) === undefined, 'pointer exit dismisses details');
  } finally {
    await resetMouse();
  }
});

it('clips intervals to the domain and gives unusable ranges an accessible fallback', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip min="10" max="30" .segments=${[
      { start: 29, end: 50, kind: 'active' },
      { start: 6, end: 15, kind: 'active' },
      { start: 4, end: 7, kind: 'active' },
      { start: 20, end: 19, kind: 'active' },
      { start: Number.NaN, end: 22, kind: 'active' },
    ]}></lr-time-strip>
  `);
  const axis = part(strip, 'track').getBoundingClientRect();
  const [first, last] = allParts(strip, 'segment').map(el => el.getBoundingClientRect());
  expect(allParts(strip, 'segment').length).to.equal(2);
  expect(first!.left).to.be.closeTo(axis.left, 1);
  expect(first!.width).to.be.closeTo(axis.width / 4, 1);
  expect(last!.right).to.be.closeTo(axis.right, 1);
  strip.max = strip.min;
  await strip.updateComplete;
  expect(allParts(strip, 'segment').length).to.equal(0);
  expect(part(strip, 'empty').textContent?.trim()).to.match(/no|empty|unavailable/i);
  await expect(strip).to.be.accessible();
});

it('uses English fallback text and honors a local summary override', async () => {
  const empty = await fixture<LyraTimeStrip>(html`<lr-time-strip></lr-time-strip>`);
  expect(part(empty, 'empty').textContent?.trim()).to.match(/no|empty|unavailable/i);
  await expect(empty).to.be.accessible();

  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip min="0" max="25" .segments=${segments}
      .strings=${{ timeStripSummary: '{count} intervals from {min} until {max}.' }}
    ></lr-time-strip>
  `);
  expect(part(strip, 'summary').textContent?.trim()).to.equal('4 intervals from 0 until 25.');
});

it('keeps hover details readable at the end of a narrow axis and dismisses them with Escape', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 320px; padding-block-start: 120px">
      <lr-time-strip max="25" .segments=${[
        { start: 22, end: 25, kind: 'active', label: 'Long description of the final operating interval' },
      ]}></lr-time-strip>
    </div>
  `);
  const strip = wrapper.querySelector<LyraTimeStrip>('lr-time-strip')!;
  await strip.updateComplete;
  const target = part(strip, 'segment');
  try {
    await hoverUntilMatched(target, 'pointer reaches the final segment');
    await waitUntil(() => visibleTooltip(strip)?.includes('final operating interval'));
    const tooltip = part(strip, 'tooltip');
    const box = tooltip.getBoundingClientRect();
    const track = part(strip, 'track').getBoundingClientRect();
    expect(box.left).to.be.at.least(track.left - 1);
    expect(box.right).to.be.at.most(track.right + 1);
    await sendMouse({
      type: 'move',
      position: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)],
    });
    await waitUntil(() => tooltip.matches(':hover'), 'pointer reaches the tooltip');
    expect(visibleTooltip(strip)).to.contain('final operating interval');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => visibleTooltip(strip) === undefined, 'Escape dismisses hovered details');
  } finally {
    await resetMouse();
  }
});

it('retains a keyboard inspection stop as focused data shrinks and clears the tooltip on disconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-time-strip max="25" .segments=${segments}></lr-time-strip></div>
  `);
  const strip = wrapper.querySelector<LyraTimeStrip>('lr-time-strip')!;
  await strip.updateComplete;
  await focusByKeyboard(allParts(strip, 'segment')[3]!);
  await waitUntil(() => visibleTooltip(strip)?.includes('Late operation'));
  strip.segments = segments.slice(0, 1);
  await waitUntil(() => strip.shadowRoot?.activeElement === part(strip, 'segment'), 'focus moves to a surviving segment');
  await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'), 'details now describe the surviving segment');
  strip.segments = [];
  await waitUntil(() => strip.shadowRoot?.activeElement === part(strip, 'empty'), 'focus moves to the empty summary');
  expect(visibleTooltip(strip)).to.equal(undefined);
  strip.segments = segments;
  await strip.updateComplete;
  await focusByKeyboard(part(strip, 'segment'));
  await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'));
  strip.remove();
  wrapper.append(strip);
  await strip.updateComplete;
  expect(visibleTooltip(strip)).to.equal(undefined);
});
