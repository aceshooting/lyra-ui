import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';

expectLocaleFallback('ar-u-nu-arab', ['timeline']);

describe('scale="time"', () => {
  // Deliberately uneven: two events days apart, the third decades later. Under the default flow
  // layout all three look equidistant, which is the reported defect.
  const UNEVEN = html`
    <lr-timeline scale="time">
      <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>Founded</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2000-01-11T00:00:00Z')}>Incorporated</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>Centenary</lr-timeline-item>
    </lr-timeline>
  `;

  const offsets = (el: LyraTimeline): number[] =>
    Array.from(el.querySelectorAll('lr-timeline-item')).map((item) =>
      Number.parseFloat(
        (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset')
      )
    );

  it('defaults to flow, writing no offsets at all', async () => {
    const el = (await fixture(html`
      <lr-timeline>
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>B</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    expect(el.scale, 'unset default').to.equal('flow');
    expect(
      offsets(el).every((value) => Number.isNaN(value)),
      'no positional custom property is written in flow mode'
    ).to.be.true;
  });

  it('positions items at their true proportion of the range', async () => {
    const el = (await fixture(UNEVEN)) as LyraTimeline;
    await el.updateComplete;
    const [first, second, third] = offsets(el);
    expect(first, 'the earliest event anchors the start').to.equal(0);
    expect(third, 'the latest event anchors the end').to.equal(100);
    // 10 days into a ~100-year span is a fraction of a percent — the whole point is that it is
    // nowhere near the 50% an evenly-spaced flow layout would give it.
    expect(second, 'the near-simultaneous event sits close to the first').to.be.lessThan(1);
    expect(second, 'but still after it').to.be.greaterThan(0);
  });

  it('honours an explicitly pinned range', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}>B</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    // Widen the axis to two days, so the second event lands at the halfway mark instead of the end.
    el.rangeStart = new Date('2000-01-01T00:00:00Z');
    el.rangeEnd = new Date('2000-01-03T00:00:00Z');
    await el.updateComplete;
    const [first, second] = offsets(el);
    expect(first).to.equal(0);
    expect(second, 'one day into a two-day pinned axis').to.be.closeTo(50, 0.001);
  });

  it('falls back to the derived range for a reversed or non-finite pin', async () => {
    const el = (await fixture(UNEVEN)) as LyraTimeline;
    el.rangeStart = new Date('2100-01-01T00:00:00Z');
    el.rangeEnd = new Date('2000-01-01T00:00:00Z');
    await el.updateComplete;
    const [first, , third] = offsets(el);
    expect(first, 'derived range still anchors at the earliest item').to.equal(0);
    expect(third, 'and ends at the latest').to.equal(100);
  });

  it('spreads untimestamped items evenly rather than stacking them at the origin', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item>No stamp A</lr-timeline-item>
        <lr-timeline-item>No stamp B</lr-timeline-item>
        <lr-timeline-item>No stamp C</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    expect(offsets(el), 'degrades to even distribution').to.deep.equal([0, 50, 100]);
  });

  it('clears the offsets again when switched back to flow', async () => {
    const el = (await fixture(UNEVEN)) as LyraTimeline;
    await el.updateComplete;
    expect(offsets(el).some((value) => value > 0), 'positioned first').to.be.true;

    el.scale = 'flow';
    await el.updateComplete;
    expect(
      offsets(el).every((value) => Number.isNaN(value)),
      'toggling back leaves no residue on the consumer DOM'
    ).to.be.true;
  });

  it('normalizes an unknown scale to flow', async () => {
    const el = (await fixture(html`<lr-timeline scale="nonsense"></lr-timeline>`)) as LyraTimeline;
    await el.updateComplete;
    expect(el.scale).to.equal('flow');
  });
});

it('actually offsets the rendered items, not just the custom property', async () => {
  // The custom property is inert unless the stylesheet consumes it, so assert real geometry --
  // silently-inert CSS is invisible to every other kind of check.
  const el = (await fixture(html`
    <lr-timeline scale="time" style="--lr-timeline-time-extent: 400px">
      <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2050-01-01T00:00:00Z')}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>C</lr-timeline-item>
    </lr-timeline>
  `)) as LyraTimeline;
  await el.updateComplete;

  const [a, b, c] = Array.from(el.querySelectorAll('lr-timeline-item')).map(
    (item) => item.getBoundingClientRect().top
  );
  const hostTop = el.getBoundingClientRect().top;
  expect(a! - hostTop, 'first item sits at the axis origin').to.be.closeTo(0, 2);
  // ~50 of the ~100-year span, against a 400px extent.
  expect(b! - hostTop, 'midpoint event lands mid-axis').to.be.closeTo(200, 8);
  expect(c! - hostTop, 'last event lands at the far end').to.be.closeTo(400, 8);
});

describe('collision="stack"', () => {
  const lanes = (el: LyraTimeline): number[] =>
    Array.from(el.querySelectorAll('lr-timeline-item')).map((item) =>
      Number.parseFloat(
        (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-lane') || 'NaN'
      )
    );

  // Three events in the same year, then one far later: the reported shape, where same-period
  // collisions are the common case rather than the exception.
  const DENSE = html`
    <lr-timeline scale="time" collision="stack" style="--lr-timeline-time-extent: 400px">
      <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2000-01-03T00:00:00Z')}>C</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>D</lr-timeline-item>
    </lr-timeline>
  `;

  it('defaults to overlap, writing no lane at all', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}>B</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    expect(el.collision, 'unset default').to.equal('overlap');
    expect(lanes(el).every((lane) => Number.isNaN(lane)), 'no lane property written').to.be.true;
  });

  it('gives colliding items their own cross-axis lane', async () => {
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    const [a, b, c] = lanes(el);
    expect([a, b, c], 'the three coincident events step apart').to.deep.equal([0, 1, 2]);
  });

  it('returns a distant item to lane 0 rather than inheriting the run depth', async () => {
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    expect(lanes(el)[3], 'a century later is not a collision').to.equal(0);
  });

  it('actually offsets the rendered items, not just the custom property', async () => {
    // Silently-inert CSS is invisible to every other kind of check, so assert real geometry.
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    const xs = Array.from(el.querySelectorAll('lr-timeline-item')).map(
      (item) => item.getBoundingClientRect().left
    );
    expect(xs[1]!, 'lane 1 is indented past lane 0').to.be.greaterThan(xs[0]!);
    expect(xs[2]!, 'lane 2 further still').to.be.greaterThan(xs[1]!);
    expect(xs[3]!, 'the distant item is back at the start').to.be.closeTo(xs[0]!, 1);
  });

  it('clears every lane when switched back to overlap', async () => {
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    expect(lanes(el).some((lane) => lane > 0), 'stacked first').to.be.true;

    el.collision = 'overlap';
    await el.updateComplete;
    expect(
      lanes(el).every((lane) => Number.isNaN(lane)),
      'no stale lane is left on any child'
    ).to.be.true;
  });

  it('normalizes an unknown collision mode to overlap', async () => {
    const el = (await fixture(
      html`<lr-timeline scale="time" collision="merge"></lr-timeline>`
    )) as LyraTimeline;
    await el.updateComplete;
    expect(el.collision).to.equal('overlap');
  });
});

describe('slotted item allocation in scale="time"', () => {
  // box-sizing does not inherit across the slot boundary, so a slotted node keeps the outer tree's
  // value -- the UA's content-box for anything the author did not set. Every definite size the
  // time scale hands a slotted item would then allocate 100% to its CONTENT box and let its own
  // padding/border escape the host, with nothing to absorb the overshoot (these items are
  // absolutely positioned, so no flex or grid shrink applies).
  it('keeps a padded slotted item inside the host allocation', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time" style="inline-size: 400px; --lr-timeline-time-extent: 200px">
        <div id="raw-item" style="padding: 16px; border: 2px solid">Raw</div>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const item = el.querySelector<HTMLElement>('#raw-item')!;

    expect(
      item.getBoundingClientRect().width,
      'the item fills its allocation instead of overflowing it by its own padding and border',
    ).to.be.closeTo(base.clientWidth, 0.5);
  });

  it('keeps a padded stacked item inside the host allocation minus its lane indent', async () => {
    const el = (await fixture(html`
      <lr-timeline
        scale="time"
        collision="stack"
        style="inline-size: 400px; --lr-timeline-time-extent: 200px; --lr-timeline-collision-offset: 20px"
      >
        <div id="stacked-item" style="padding: 16px; border: 2px solid; --_lr-timeline-item-lane: 1">
          Raw
        </div>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const item = el.querySelector<HTMLElement>('#stacked-item')!;
    const rect = item.getBoundingClientRect();

    expect(rect.width, 'calc(100% - indent) is a border-box allocation').to.be.closeTo(
      base.clientWidth - 20,
      0.5,
    );
    expect(
      rect.right - base.getBoundingClientRect().left,
      'the stack stays inside the host, as the rule promises',
    ).to.be.at.most(base.clientWidth + 0.5);
  });
});

describe('scale="time" timestamps that are not instants', () => {
  const offsets = (el: LyraTimeline): number[] =>
    Array.from(el.querySelectorAll('lr-timeline-item')).map((item) =>
      Number.parseFloat((item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset')),
    );

  it('spreads an unparseable string or invalid Date by position and places valid instants by time', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>First</lr-timeline-item>
        <lr-timeline-item .timestamp=${'not a date'}>Unparseable</lr-timeline-item>
        <lr-timeline-item .timestamp=${Date.UTC(2050, 0, 1)}>Numeric</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date(Number.NaN)}>Invalid</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>Last</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    const [first, unparseable, numeric, invalid, last] = offsets(el);
    expect(first).to.equal(0);
    expect(last).to.equal(100);
    expect(numeric, 'a numeric instant lands by time').to.be.closeTo(50, 0.1);
    expect(unparseable, 'an unparseable string keeps its position').to.equal(25);
    expect(invalid, 'an invalid Date keeps its position').to.equal(75);
  });
});

describe('hardened time-scale input', () => {
  const offsetOf = (item: Element) => (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset');

  it('never runs a timestamp object conversion hook', async () => {
    let conversions = 0;
    const hostile = {
      toString() { conversions++; return '2000-01-01T00:00:00Z'; },
      valueOf() { conversions++; return 0; },
      [Symbol.toPrimitive]() { conversions++; return '2000-01-01T00:00:00Z'; },
    };
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${hostile as never}>Hostile</lr-timeline-item>
        <lr-timeline-item .timestamp=${0}>Epoch</lr-timeline-item>
        <lr-timeline-item .timestamp=${1000}>Later</lr-timeline-item>
      </lr-timeline>`);
    await el.updateComplete;
    await nextFrames();
    expect(conversions).to.equal(0);
  });

  it('places an item whose timestamp getter throws like an untimed one', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${0}>Early</lr-timeline-item>
        <lr-timeline-item .timestamp=${500}>Hostile</lr-timeline-item>
        <lr-timeline-item .timestamp=${1000}>Late</lr-timeline-item>
      </lr-timeline>`);
    await nextFrames();
    const items = [...el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')];
    // Armed after the item rendered, so only the timeline's own read meets the throwing getter.
    Object.defineProperty(items[1]!, 'timestamp', { configurable: true, get() { throw new Error('hostile'); } });
    try {
      el.rangeStart = 0;
      el.rangeEnd = 2000;
      await el.updateComplete;
      expect(items.map(offsetOf)).to.deep.equal(['0%', '50%', '50%']);
    } finally {
      delete (items[1] as unknown as Record<string, unknown>)['timestamp'];
    }
  });

  it('keeps offsets finite across a range spanning the whole number line', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${-1e308}>Min</lr-timeline-item>
        <lr-timeline-item .timestamp=${0}>Zero</lr-timeline-item>
        <lr-timeline-item .timestamp=${1e308}>Max</lr-timeline-item>
      </lr-timeline>`);
    await el.updateComplete;
    expect([...el.querySelectorAll('lr-timeline-item')].map(offsetOf)).to.deep.equal(['0%', '50%', '100%']);
  });
});

it('clears its time-scale position styles when disconnected', async () => {
  const el = await fixture<LyraTimeline>(html`
    <lr-timeline scale="time" collision="stack">
      <lr-timeline-item .timestamp=${0}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${1000}>B</lr-timeline-item>
    </lr-timeline>`);
  await el.updateComplete;
  await nextFrames();
  const items = [...el.querySelectorAll<HTMLElement>('lr-timeline-item')];
  expect(items[1]!.style.getPropertyValue('--_lr-timeline-item-offset')).to.equal('100%');
  el.remove();
  expect(items.map((item) => item.style.getPropertyValue('--_lr-timeline-item-offset'))).to.deep.equal(['', '']);
  expect(items.map((item) => item.style.getPropertyValue('--_lr-timeline-item-lane'))).to.deep.equal(['', '']);
});
