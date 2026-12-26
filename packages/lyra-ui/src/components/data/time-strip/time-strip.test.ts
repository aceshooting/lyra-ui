import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-time-strip.js';
import type { LyraTimeStrip, TimeStripPositionFormatter } from './time-strip.class.js';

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

for (const dir of ['ltr', 'rtl'] as const) {
  it(`fits adjacent tick text in a clipped strip without moving the ticks (${dir})`, async () => {
    const ticks = [
      { value: 2, label: 'November 2025' },
      { value: 0, label: 'September 2025' },
      { value: 1, label: 'October 2025' },
    ];
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir=${dir} style="inline-size: 240px; overflow: hidden; font-family: monospace;">
        <lr-time-strip min="0" max="2" .segments=${[{ start: 0, end: 2, kind: 'active' }]} .ticks=${ticks}></lr-time-strip>
      </div>
    `);
    const strip = wrapper.querySelector<LyraTimeStrip>('lr-time-strip')!;
    await strip.updateComplete;
    const axis = part(strip, 'track').getBoundingClientRect();
    const elements = allParts(strip, 'tick');
    expect(elements.map((tick) => tick.textContent)).to.deep.equal(ticks.map(({ label }) => label));
    const visibleText = elements.map((tick) => {
      const range = document.createRange();
      range.selectNodeContents(tick);
      const text = range.getBoundingClientRect();
      const clip = tick.getBoundingClientRect();
      return { left: Math.max(clip.left, text.left), right: Math.min(clip.right, text.right) };
    }).sort((a, b) => a.left - b.left);
    expect(visibleText[1]!.left).to.be.at.least(visibleText[0]!.right - 1);
    expect(visibleText[2]!.left).to.be.at.least(visibleText[1]!.right - 1);
    expect(elements.map((tick) => tick.title)).to.deep.equal(ticks.map(({ label }) => label));
    expect(elements.some((tick) => tick.scrollWidth > tick.clientWidth)).to.be.true;
    for (const [index, tick] of elements.entries()) {
      const box = tick.getBoundingClientRect();
      const markOffset = parseFloat(getComputedStyle(tick, '::before').insetInlineStart);
      const offset = axis.width * ticks[index]!.value / 2;
      expect(dir === 'ltr' ? box.left + markOffset : box.right - markOffset)
        .to.be.closeTo(dir === 'ltr' ? axis.left + offset : axis.right - offset, 2);
    }
    wrapper.style.inlineSize = '640px';
    expect(elements.every((tick) => tick.scrollWidth <= tick.clientWidth)).to.be.true;
  });
}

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
  expect(part(strip, 'table-disclosure').localName).to.equal('details');
  expect(part(strip, 'table-summary').localName).to.equal('summary');
  expect(getComputedStyle(part(strip, 'table-summary')).cursor).to.equal('pointer');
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

it('formats clipped interval endpoints without changing the domain, positions or tick and mark text', async () => {
  const format: TimeStripPositionFormatter = (value, role) => {
    if (role === 'end') return `Through day ${value - 1}`;
    return `${role} ${value}`;
  };
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip min="10" max="25" mark-label-placement="top" .positionFormatter=${format}
      .segments=${[{ start: 5, end: 15, kind: 'active', label: 'Maintenance' }]}
      .bands=${[{ start: 8, end: 24, label: 'Service window' }]}
      .annotations=${[{ start: 16, end: 27, label: 'Service plan' }]}
      .edges=${[{ start: 14, end: 17, label: 'Break' }]}
      .ticks=${[{ value: 15, label: 'Tick label' }]}
      .marks=${[{ value: 15 }]}>
    </lr-time-strip>
  `);
  const segment = part(strip, 'segment');
  expect(segment.getAttribute('aria-label')).to.include('start 10').and.to.include('Through day 14');
  expect(part(strip, 'band').getAttribute('aria-label')).to.include('start 10').and.to.include('Through day 23');
  expect(part(strip, 'annotation').getAttribute('aria-label')).to.include('start 16').and.to.include('Through day 24');
  expect(part(strip, 'edge').getAttribute('aria-label')).to.include('start 14').and.to.include('Through day 16');
  expect(part(strip, 'summary').textContent).to.include('tick 10').and.to.include('tick 25');
  expect(part(strip, 'tick').textContent).to.equal('tick 15');
  expect(part(strip, 'mark-label').textContent).to.equal('mark 15');
  expect(part(strip, 'mark').getAttribute('aria-label')).to.equal('mark 15');
  expect(segment.getBoundingClientRect().width).to.be.closeTo(part(strip, 'track').getBoundingClientRect().width / 3, 1);
  const rows = Array.from(part<HTMLTableElement>(strip, 'table').tBodies[0]!.rows, row =>
    [row.cells[2]!.textContent?.trim(), row.cells[3]!.textContent?.trim()]);
  expect(rows).to.deep.equal([
    ['start 10', 'Through day 14'], ['start 10', 'Through day 23'], ['mark 15', ''], ['start 16', 'Through day 24'],
  ]);
  await focusByKeyboard(segment);
  await waitUntil(() => visibleTooltip(strip)?.includes('Through day 14'));
  expect(visibleTooltip(strip)).to.include('start 10');
});

it('keeps the existing numeric and tick-label fallbacks when formatting fails or returns blank text', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip .positionFormatter=${((value, role) => {
      if (role === 'tick') return ' ';
      if (role === 'start') throw new Error('Unusable value');
      return String(value);
    }) satisfies TimeStripPositionFormatter}
      .segments=${[{ start: 2, end: 6, kind: 'active' }]}
      .ticks=${[{ value: 6, label: 'Checkpoint' }]}></lr-time-strip>
  `);
  expect(part(strip, 'tick').textContent).to.equal('Checkpoint');
  expect(part(strip, 'segment').getAttribute('aria-label')).to.match(/2.*6/);
});

it('keeps a visually hidden native table and omits the disclosure tab stop', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip table="hidden" label="Equipment activity" .segments=${segments}></lr-time-strip>
  `);
  const table = part<HTMLTableElement>(strip, 'table');
  expect(table.caption?.textContent?.trim()).to.equal('Equipment activity');
  expect(table.tBodies[0]!.rows.length).to.equal(segments.length);
  expect(table.closest('[aria-hidden="true"], [hidden], [inert]') === null).to.be.true;
  expect(getComputedStyle(table).visibility).to.equal('visible');
  expect(table.parentElement!.getBoundingClientRect().height).to.be.at.most(1);
  expect(strip.shadowRoot!.querySelector('details, summary') === null).to.be.true;
  await expect(strip).to.be.accessible();

  strip.table = 'none';
  await strip.updateComplete;
  expect(strip.shadowRoot!.querySelector('table, details, summary') === null).to.be.true;
  expect(allParts(strip, 'segment').length).to.equal(segments.length);
  expect(part(strip, 'summary').textContent).to.include('4');

  strip.setAttribute('table', 'invalid');
  await strip.updateComplete;
  expect(part(strip, 'table-disclosure').localName).to.equal('details');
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
      <lr-time-strip max="25" .kinds=${kinds}
        .segments=${[{ ...segments[0], shortLabel: '+1:12' }, ...segments.slice(1)]}
        .bands=${[{ start: 1, end: 4 }]} .marks=${[{ value: 3, label: 'Shift change' }]}></lr-time-strip>
    `);
    const [active, standby, unknown] = allParts(strip, 'segment');
    expect(standby!.getBoundingClientRect().height).to.be.closeTo(active!.getBoundingClientRect().height * 0.4, 1);
    expect(getComputedStyle(standby!).borderTopStyle).not.to.equal('none');
    const pattern = getComputedStyle(unknown!);
    expect(pattern.backgroundImage).to.contain('repeating-linear-gradient');
    expect(pattern.borderTopStyle).to.equal('dashed');
    const label = getComputedStyle(part(strip, 'segment-label'));
    expect(label.color).not.to.equal(label.backgroundColor);
    expect(getComputedStyle(part(strip, 'band')).backgroundColor).to.equal(label.color);
    const mark = getComputedStyle(part(strip, 'mark'));
    expect(mark.borderInlineStartColor).not.to.equal(mark.borderInlineEndColor);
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

it('formats elapsed positions consistently across a repeated clock hour', async () => {
  const hours = ['01:00 EDT', '01:00 EST', '02:00 EST'];
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip min="0" max="2" .segments=${[{ start: -1, end: 1, kind: 'watch' }]}
      .ticks=${[{ value: 0, label: 'Start' }, { value: 1, label: 'Middle' }, { value: 2, label: 'End' }]}
      .positionFormatter=${(value: number) => hours[value]}
      .edges=${[{ start: 1, end: 2, label: 'Handover' }]}
    ></lr-time-strip>
  `);
  expect(allParts(strip, 'tick').map(el => el.textContent?.trim())).to.deep.equal(hours);
  expect(part(strip, 'summary').textContent).to.contain('01:00 EDT–02:00 EST');
  expect(part(strip, 'edge').getAttribute('aria-label')).to.contain('01:00 EST–02:00 EST');
  expect(part(strip, 'segment').getAttribute('aria-label')).to.contain('01:00 EDT–01:00 EST');
  await focusByKeyboard(part(strip, 'segment'));
  await waitUntil(() => visibleTooltip(strip)?.includes('01:00 EDT–01:00 EST'));
  const cells = part<HTMLTableElement>(strip, 'table').tBodies[0]!.rows[0]!.cells;
  expect([cells[2]!.textContent, cells[3]!.textContent]).to.deep.equal(hours.slice(0, 2));
  strip.positionFormatter = () => { throw new Error('unavailable'); };
  await strip.updateComplete;
  expect(allParts(strip, 'tick').map(el => el.textContent?.trim())).to.deep.equal(['Start', 'Middle', 'End']);
  expect(part(strip, 'summary').textContent).to.contain('0–2');
});

it('draws a short label inside its interval and keeps the full name and label in the tooltip and table', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip .segments=${[{ start: 0, end: 80, kind: 'shift', label: 'Overtime', shortLabel: '+1:12' }]}
    ></lr-time-strip>
  `);
  const segment = part(strip, 'segment');
  const label = part(strip, 'segment-label');
  expect(segment.contains(label)).to.equal(true);
  expect(label.textContent).to.equal('+1:12');
  expect(label.getBoundingClientRect().width).to.be.greaterThan(0);
  await focusByKeyboard(segment);
  await waitUntil(() => visibleTooltip(strip)?.includes('+1:12'));
  expect(visibleTooltip(strip)).to.contain('Overtime');
  expect(part(strip, 'table').textContent).to.contain('+1:12');
});

it('places clipped bands in a separate thin lane above or below the track and describes them in the legend and table', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip max="20" .segments=${segments} band-label="Off hours" band-placement="top"
      .bands=${[{ start: -1, end: 5, label: 'Early' }, { start: 17, end: 22 }, { start: 30, end: 35 }]}
    ></lr-time-strip>
  `);
  const track = part(strip, 'track').getBoundingClientRect();
  const bands = allParts(strip, 'band');
  expect(bands.length).to.equal(2);
  const first = bands[0]!.getBoundingClientRect();
  const last = bands[1]!.getBoundingClientRect();
  expect(first.bottom).to.be.at.most(track.top);
  expect(first.height).to.be.within(1, track.height - 1);
  expect(first.left).to.be.closeTo(track.left, 1);
  expect(first.width).to.be.closeTo(track.width / 4, 1);
  expect(last.right).to.be.closeTo(track.right, 1);
  expect(last.top).to.equal(first.top);
  expect(bands[0]!.getAttribute('aria-label')).to.contain('Early, 0–5');
  expect(part(strip, 'legend').textContent).to.match(/Off hours[^0-9]*2/);
  const rows = part<HTMLTableElement>(strip, 'table').tBodies[0]!.rows;
  expect(Array.from(rows[segments.length]!.cells, cell => cell.textContent)).to.deep.equal(['Early', 'Off hours', '0', '5']);
  await focusByKeyboard(part(strip, 'segment'));
  await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'));
  expect(part(strip, 'tooltip').getBoundingClientRect().bottom).to.be.closeTo(track.top, 1);
  strip.bandPlacement = 'bottom';
  await strip.updateComplete;
  expect(part(strip, 'band').getBoundingClientRect().top).to.be.at.least(part(strip, 'track').getBoundingClientRect().bottom);
});

it('places named point marks across an RTL track and includes them in the table even without segments', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip dir="rtl" min="10" max="30" .positionFormatter=${(value: number) => `T${value}`}
      .marks=${[{ value: 15, label: 'Midnight' }, { value: 30, label: 'End' }, { value: NaN, label: 'Invalid' },
        { value: 50, label: 'Outside' }, { value: 21, label: ' ' }]}></lr-time-strip>
  `);
  const marks = allParts(strip, 'mark');
  expect(marks.length).to.equal(2);
  const track = part(strip, 'track').getBoundingClientRect();
  const midnight = marks[0]!.getBoundingClientRect();
  expect(midnight.right).to.be.closeTo(track.right - track.width / 4, 1);
  expect(midnight.height).to.be.closeTo(track.height, 1);
  expect(marks[1]!.getBoundingClientRect().left).to.be.closeTo(track.left, 1);
  expect(marks[0]!.getAttribute('aria-label')).to.match(/Midnight.*T15/);
  const rows = part<HTMLTableElement>(strip, 'table').tBodies[0]!.rows;
  expect(rows.length).to.equal(2);
  expect(rows[0]!.textContent).to.contain('Midnight');
  expect(rows[0]!.textContent).to.contain('T15');
  await expect(strip).to.be.accessible();
});

it('keeps the original unlabeled single lane when annotations and a formatter are unset', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip .segments=${segments}></lr-time-strip>`);
  for (const name of ['segment-label', 'band-lane', 'band', 'mark']) expect(allParts(strip, name).length).to.equal(0);
  expect(part(strip, 'segment').textContent?.trim()).to.equal('');
  expect(part(strip, 'segment').getAttribute('aria-label')).to.equal('Early operation, 0–3');
});

it('opens no details for repopulated data after the inspected segment was removed', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .segments=${segments}></lr-time-strip>`);
  await focusByKeyboard(part(strip, 'segment'));
  await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'));
  strip.segments = [];
  await waitUntil(() => strip.shadowRoot?.activeElement === part(strip, 'empty'), 'focus moves to the empty summary');
  strip.segments = segments;
  await strip.updateComplete;
  await nextFrame();
  expect(visibleTooltip(strip)).to.equal(undefined);
});

it('keeps focus in the strip when the last segment leaves an empty axis without a disclosure', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" with-empty-axis table="none" .segments=${segments.slice(0, 1)}></lr-time-strip>`);
  await focusByKeyboard(part(strip, 'segment'));
  strip.segments = [];
  await waitUntil(() => strip.shadowRoot?.activeElement === part(strip, 'summary'), 'focus moves to the summary');
});

it('names only hatch variants in the legend and falls back to the number for a blank tick label', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .kinds=${[{ kind: 'work', label: 'Work' }]}
    .segments=${[{ start: 0, end: 5, kind: 'work' }, { start: 6, end: 9, kind: 'work', edgeColor: 'rgb(1, 2, 3)' }]}
    .ticks=${[{ value: 10, label: '  ' }]}></lr-time-strip>`);
  expect(strip.shadowRoot!.querySelectorAll('.legend-variant').length).to.equal(0);
  expect(part(strip, 'tick').textContent?.trim()).to.equal('10');
});

it('isolates table text, trims edge text, rings the disclosure summary and shrinks with its allocation', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .segments=${segments}
    .edges=${[{ start: 1, end: 2, label: '  Handover  ' }]}></lr-time-strip>`);
  expect(getComputedStyle(strip).maxInlineSize).to.equal('100%');
  expect(part(strip, 'edge').textContent).to.equal('Handover');
  expect(strip.shadowRoot!.querySelector('tbody th > bdi')?.getAttribute('dir')).to.equal('auto');
  await focusByKeyboard(part(strip, 'table-summary'));
  expect(getComputedStyle(part(strip, 'table-summary')).outlineStyle).to.equal('solid');
});

it('dismisses an open tooltip and its overlay on document adoption', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .segments=${segments}></lr-time-strip>`);
  await focusByKeyboard(part(strip, 'segment'));
  await waitUntil(() => visibleTooltip(strip)?.includes('Early operation'), 'tooltip opens on keyboard focus');

  const foreign = document.implementation.createHTMLDocument('foreign');
  foreign.adoptNode(strip);
  await strip.updateComplete;
  expect(strip.shadowRoot!.querySelector('[role="tooltip"]') === null).to.equal(true);
});

it('visually hides the summary when summary-display="hidden" while keeping it accessible and normalizing invalid values', async () => {
  const visible = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .segments=${segments}></lr-time-strip>`);
  expect(visible.summaryDisplay).to.equal('visible');
  expect(part(visible, 'summary').classList.contains('sr-only')).to.equal(false);

  const hidden = await fixture<LyraTimeStrip>(html`
    <lr-time-strip summary-display="hidden" max="25" .segments=${segments}></lr-time-strip>
  `);
  const summaryEl = part(hidden, 'summary');
  expect(hidden.summaryDisplay).to.equal('hidden');
  expect(summaryEl.classList.contains('sr-only')).to.equal(true);
  expect(summaryEl.textContent?.trim().length).to.be.greaterThan(0);
  expect(summaryEl.getBoundingClientRect().height).to.be.at.most(1);
  await expect(hidden).to.be.accessible();

  hidden.setAttribute('summary-display', 'bogus');
  await hidden.updateComplete;
  expect(hidden.summaryDisplay).to.equal('visible');
  expect(hidden.getAttribute('summary-display')).to.equal('visible');
});

it('thins crowded ticks and narrow/overlapping visual annotations when auto-thin is set while keeping all annotations in the table', async () => {
  const denseTicks = Array.from({ length: 21 }, (_, index) => ({ value: index * 5, label: `${index * 5}m` }));
  const denseAnnotations = [
    { start: 0, end: 30, label: 'Alpha' },
    { start: 10, end: 40, label: 'Overlaps Alpha' },
    { start: 45, end: 46, label: 'Too narrow' },
    { start: 60, end: 95, label: 'Beta' },
  ];
  const unthinned = await fixture<LyraTimeStrip>(html`
    <lr-time-strip style="inline-size: 320px" min="0" max="100" .segments=${segments}
      .ticks=${denseTicks} .annotations=${denseAnnotations}></lr-time-strip>
  `);
  expect(allParts(unthinned, 'tick').length).to.equal(21);
  expect(allParts(unthinned, 'annotation').length).to.equal(4);

  const thinned = await fixture<LyraTimeStrip>(html`
    <lr-time-strip auto-thin style="inline-size: 320px" min="0" max="100" .segments=${segments}
      .ticks=${denseTicks} .annotations=${denseAnnotations}></lr-time-strip>
  `);
  await waitUntil(() => allParts(thinned, 'tick').length < 21, 'auto-thin reduces crowded ticks');
  const tickLabels = allParts(thinned, 'tick').map((node) => node.textContent?.trim());
  expect(tickLabels[0]).to.equal('0m');
  expect(tickLabels.at(-1)).to.equal('100m');
  expect(allParts(thinned, 'annotation').map((node) => node.textContent?.trim())).to.deep.equal(['Alpha', 'Beta']);
  // All annotations remain represented in the accessible data table.
  const tableText = part(thinned, 'table').textContent ?? '';
  for (const annotation of denseAnnotations) expect(tableText).to.include(annotation.label);
});

it('applies track, segment-border, band-height, mark-border, tick-color, and edge-color tokens', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip
      min="0"
      max="100"
      style="
        --lr-time-strip-track-bg: rgb(11, 22, 33);
        --lr-time-strip-track-radius: 6px;
        --lr-time-strip-segment-border: rgb(44, 55, 66);
        --lr-time-strip-band-height: 10px;
        --lr-time-strip-mark-border: 3px solid rgb(77, 88, 99);
        --lr-time-strip-tick-color: rgb(100, 110, 120);
        --lr-time-strip-edge-color: rgb(130, 140, 150);
      "
      .segments=${[{ start: 0, end: 50, kind: 'work' }]}
      .bands=${[{ start: 0, end: 25, label: 'Band' }]}
      .marks=${[{ value: 50, label: 'Mid' }]}
      .ticks=${[{ value: 0, label: '0' }, { value: 100, label: '100' }]}
      .edges=${[{ start: 0, end: 40, label: 'Edge' }]}
    ></lr-time-strip>
  `);
  expect(getComputedStyle(part(strip, 'track')).backgroundColor).to.equal('rgb(11, 22, 33)');
  expect(getComputedStyle(part(strip, 'track')).borderTopLeftRadius).to.equal('6px');
  expect(getComputedStyle(part(strip, 'segment')).boxShadow).to.include('rgb(44, 55, 66)');
  expect(getComputedStyle(part(strip, 'band-lane')).blockSize).to.equal('10px');
  expect(getComputedStyle(part(strip, 'mark')).borderInlineStartColor).to.equal('rgb(77, 88, 99)');
  expect(getComputedStyle(part(strip, 'mark')).borderInlineStartWidth).to.equal('3px');
  expect(getComputedStyle(part(strip, 'tick')).color).to.equal('rgb(100, 110, 120)');
  expect(getComputedStyle(part(strip, 'edge')).color).to.equal('rgb(130, 140, 150)');
});

it('thins ticks and annotations against the measured track and renders unlabeled edges and hidden hosts', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip auto-thin style="inline-size:600px" max="100"
    .segments=${[{ start: 0, end: 90, kind: 'active', label: 'Run', hatchLabel: 'Hatched' }]}
    .kinds=${[{ kind: 'active', label: 'Active' }]}
    .edges=${[{ start: 10, end: 20 }]}
    .ticks=${[0, 1, 2, 50, 99, 100].map((value) => ({ value, label: `${value}` }))}
    .annotations=${[{ start: 0, end: 1, label: 'tiny' }, { start: 10, end: 60, label: 'wide' }]}></lr-time-strip>`);
  await waitUntil(() => allParts(strip, 'tick').length > 0);
  await nextFrame();
  await nextFrame();
  const roomy = allParts(strip, 'tick').length;
  strip.style.inlineSize = '120px';
  await waitUntil(() => allParts(strip, 'tick').length <= roomy);
  strip.style.display = 'none';
  await nextFrame();
  strip.style.display = '';
  strip.min = 100;
  await strip.updateComplete;
  expect(allParts(strip, 'tick')).to.have.lengthOf(0);
});

it('thins against its new container after a move', async () => {
  const parents = await fixture<HTMLDivElement>(html`<div><div style="inline-size: 900px"><lr-time-strip auto-thin max="100"
    .segments=${segments} .ticks=${Array.from({ length: 21 }, (_, index) => ({ value: index * 5, label: `Tick ${index * 5}` }))}></lr-time-strip></div>
    <div style="inline-size: 900px"></div></div>`);
  const strip = parents.querySelector<LyraTimeStrip>('lr-time-strip')!;
  await strip.updateComplete;
  await nextFrame();
  await nextFrame();
  await strip.updateComplete;
  const roomy = allParts(strip, 'tick').length;
  const next = parents.lastElementChild as HTMLElement;
  next.append(strip);
  await nextFrame();
  await nextFrame();
  next.style.inlineSize = '200px';
  await waitUntil(() => allParts(strip, 'tick').length < roomy, 'the narrower container thins the ticks');
});
