import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-context-meter.js';
import type { LyraContextMeter, ContextMeterSegment } from '../../lr-context-meter.js';

const SEGMENTS: ContextMeterSegment[] = [
  { label: 'System prompt', value: 2000, tone: 'neutral' },
  { label: 'History', value: 5000, tone: 'brand' },
  { label: 'Tools', value: 1000, tone: 'warning' },
];

expectLocaleFallback('de-DE', ['contextMeterSegmentLabel', 'contextMeterUsedOfTotal']);

it('renders a fully-unfilled track with no segment parts when segments is empty', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  expect(el.shadowRoot!.querySelectorAll('[part="segment"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="track"]')).to.exist;
});

it('omits malformed and accessor-backed segments while retaining later descriptor-safe segments', async () => {
  let accessorReads = 0;
  const accessorBacked: Record<string, unknown> = { label: 'Accessor backed' };
  Object.defineProperty(accessorBacked, 'value', {
    enumerable: true,
    get(): never {
      accessorReads += 1;
      throw new Error('do not invoke segment accessors');
    },
  });
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [
    { label: 'Malformed', value: '25' as unknown as number },
    accessorBacked as unknown as ContextMeterSegment,
    { label: 'Safe', value: 25, tone: 'success' },
  ];
  await el.updateComplete;

  expect(accessorReads).to.equal(0);
  expect([...el.shadowRoot!.querySelectorAll('[part="segment-item"]')].map((item) => item.textContent?.trim()))
    .to.deep.equal(['Safe: 25']);
});

it('renders a fully-unfilled track with no segment parts when total is 0', async () => {
  const el = (await fixture(html`<lr-context-meter></lr-context-meter>`)) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;
  expect(el.total).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="segment"]').length).to.equal(0);
});

it('renders one segment part per entry, each sized proportionally to value/total', async () => {
  const el = (await fixture(html`<lr-context-meter total="10000"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;

  const segments = el.shadowRoot!.querySelectorAll('[part="segment"]');
  expect(segments.length).to.equal(3);
  // The browser re-serializes the percentage (dropping the fixed-point trailing
  // zeros this component writes), so compare the parsed number, not the raw string.
  expect(parseFloat((segments[0] as HTMLElement).style.flexBasis)).to.be.closeTo(20, 0.01);
  expect(parseFloat((segments[1] as HTMLElement).style.flexBasis)).to.be.closeTo(50, 0.01);
  expect(parseFloat((segments[2] as HTMLElement).style.flexBasis)).to.be.closeTo(10, 0.01);
});

it('defaults an unspecified segment tone to neutral and carries the given tone through as data-tone', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [
    { label: 'a', value: 10 },
    { label: 'b', value: 10, tone: 'danger' },
  ];
  await el.updateComplete;

  const segments = el.shadowRoot!.querySelectorAll('[part="segment"]');
  expect(segments[0]!.getAttribute('data-tone')).to.equal('neutral');
  expect(segments[1]!.getAttribute('data-tone')).to.equal('danger');
});

it('accepts an arbitrary safe color per segment without changing semantic tone behavior', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [
    { label: 'features', value: 25, tone: 'brand', color: '#123456' },
    { label: 'bugs', value: 25, tone: 'danger', color: 'oklch(60% 0.2 30)' },
  ];
  await el.updateComplete;

  const segments = el.shadowRoot!.querySelectorAll('[part="segment"]');
  expect((segments[0] as HTMLElement).style.getPropertyValue('--lr-context-meter-segment-color')).to.equal('#123456');
  expect((segments[1] as HTMLElement).style.getPropertyValue('--lr-context-meter-segment-color')).to.equal('oklch(60% 0.2 30)');
  expect(segments[0]!.getAttribute('data-tone')).to.equal('brand');
});

it('rejects unsafe arbitrary segment colors', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [{ label: 'bad', value: 10, color: 'url(https://example.test/x)' }];
  await el.updateComplete;

  expect((el.shadowRoot!.querySelector('[part="segment"]') as HTMLElement).style.getPropertyValue('--lr-context-meter-segment-color')).to.equal('');
});

it('clamps a segments array that sums to more than total instead of overflowing past 100%', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [
    { label: 'a', value: 80 },
    { label: 'b', value: 80 },
  ];
  await el.updateComplete;

  const segments = el.shadowRoot!.querySelectorAll('[part="segment"]');
  const totalBasis = Array.from(segments).reduce(
    (sum, s) => sum + parseFloat((s as HTMLElement).style.flexBasis),
    0,
  );
  expect(totalBasis).to.be.closeTo(100, 0.01);
  // the second, overflowing segment is clamped to whatever's left (20%), not its own 80%
  expect(parseFloat((segments[1] as HTMLElement).style.flexBasis)).to.be.closeTo(20, 0.01);
});

it('clamps the aria-label summary to total, not the raw segment sum, when segments overflow past capacity', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [
    { label: 'a', value: 80 },
    { label: 'b', value: 80 },
  ];
  await el.updateComplete;

  // Raw sum is 160, but the accessible summary must report the same clamped
  // 100 the visual fill is capped to, not an impossible "160 of 100 used".
  expect(el.shadowRoot!.querySelector('[part="semantic"]')!.getAttribute('aria-label')).to.equal('100 of 100 used');
});

it('normalizes a negative segment to zero and shows a NaN segment as no data, with zero geometry for both', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [
    { label: 'a', value: -10 },
    { label: 'b', value: NaN },
  ];
  await el.updateComplete;

  const segments = el.shadowRoot!.querySelectorAll('[part="segment"]');
  segments.forEach((s) => {
    const basis = parseFloat((s as HTMLElement).style.flexBasis);
    expect(basis).to.equal(0);
  });
  expect([...segments].map((segment) => segment.getAttribute('title'))).to.deep.equal(['a: 0', 'b: No data']);
  expect(
    [...el.shadowRoot!.querySelectorAll('[part="segment-item"]')].map((item) => item.textContent?.trim()),
  ).to.deep.equal(['a: 0', 'b: No data']);
});

it('computes a "used of total" aria-label summary from the segment sum, ignoring negative entries', async () => {
  const el = (await fixture(html`<lr-context-meter total="10000"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;

  const semantic = el.shadowRoot!.querySelector('[part="semantic"]')!;
  expect(semantic.getAttribute('role')).to.equal('meter');
  expect(semantic.getAttribute('aria-label')).to.equal('8,000 of 10,000 used');
  expect(semantic.getAttribute('aria-valuenow')).to.equal('8000');
  expect(semantic.getAttribute('aria-valuemin')).to.equal('0');
  expect(semantic.getAttribute('aria-valuemax')).to.equal('10000');
});

it('names the meter from its label and speaks the used phrase as its value text', async () => {
  const el = (await fixture(
    html`<lr-context-meter total="10000" label="128K context window"></lr-context-meter>`,
  )) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;

  const semantic = el.shadowRoot!.querySelector('[part="semantic"]')!;
  expect([semantic.getAttribute('aria-label'), semantic.getAttribute('aria-valuetext')]).to.deep.equal([
    '128K context window',
    '8,000 of 10,000 used',
  ]);
});

it('names the meter from a host aria-label, following late changes', async () => {
  const el = (await fixture(html`
    <lr-context-meter aria-label="Context window occupancy" label="Window" total="10000"></lr-context-meter>
  `)) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;

  const semantic = el.shadowRoot!.querySelector('[part="semantic"]')!;
  expect([semantic.getAttribute('role'), semantic.getAttribute('aria-label'), semantic.getAttribute('aria-valuetext')]).to.deep.equal([
    'meter',
    'Context window occupancy',
    '8,000 of 10,000 used',
  ]);
  el.setAttribute('aria-label', 'Replacement occupancy');
  await el.updateComplete;
  expect(semantic.getAttribute('aria-label')).to.equal('Replacement occupancy');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(semantic.getAttribute('aria-label')).to.equal('Window');
});

it('keeps fractional counts and snaps the summed value', async () => {
  const el = await fixture<LyraContextMeter>(html`<lr-context-meter total="2"></lr-context-meter>`);
  el.segments = [{ label: 'Logs', value: 0.1 }, { label: 'Tools', value: 0.2 }];
  await el.updateComplete;
  const semantic = el.shadowRoot!.querySelector('[part="semantic"]')!;
  expect([semantic.getAttribute('aria-label'), semantic.getAttribute('aria-valuenow')]).to.deep.equal(['0.3 of 2 used', '0.3']);
});

it('exposes each segment label and locale-formatted count in an accessible breakdown', async () => {
  const el = (await fixture(html`<lr-context-meter locale="de-DE" total="10000"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;

  const items = Array.from(el.shadowRoot!.querySelectorAll('[part="segment-item"]')).map((item) =>
    item.textContent?.trim(),
  );
  expect(items).to.deep.equal(['System prompt: 2.000', 'History: 5.000', 'Tools: 1.000']);
});

it('uses non-range semantics when total is unknown instead of exposing an implicit meter maximum', async () => {
  const el = (await fixture(html`<lr-context-meter></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [{ label: 'Prompt', value: 5 }];
  await el.updateComplete;

  const semantic = el.shadowRoot!.querySelector('[part="semantic"]')!;
  expect(semantic.getAttribute('role')).to.equal('group');
  expect(semantic.getAttribute('aria-label')).to.equal('5 used');
  expect(semantic.hasAttribute('aria-valuenow')).to.equal(false);
  expect(semantic.hasAttribute('aria-valuemin')).to.equal(false);
  expect(semantic.hasAttribute('aria-valuemax')).to.equal(false);
});

it('keeps accumulated segment totals finite when individually finite values overflow', async () => {
  const el = (await fixture(html`<lr-context-meter></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [
    { label: 'A', value: Number.MAX_VALUE },
    { label: 'B', value: Number.MAX_VALUE },
  ];
  await el.updateComplete;

  const semantic = el.shadowRoot!.querySelector('[part="semantic"]')!;
  expect(Number.isFinite(Number(semantic.getAttribute('aria-label')!.replaceAll(/[^\d.-]/g, '')))).to.equal(true);
  expect(semantic.getAttribute('aria-label')).to.not.contain('Infinity');
});

it('formats its generated summary with the effective locale', async () => {
  const el = (await fixture(html`
    <lr-context-meter locale="de-DE" total="10000"></lr-context-meter>
  `)) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="semantic"]')!.getAttribute('aria-label')).to.equal(
    '8.000 of 10.000 used',
  );
});

it('falls back to a used-only summary when total is 0 or unset', async () => {
  const el = (await fixture(html`<lr-context-meter></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [{ label: 'a', value: 5 }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="semantic"]')!.getAttribute('aria-label')).to.equal('5 used');
});

describe('summary localization', () => {
  it('localizes the "used of total" summary via this.localize() when .strings overrides contextMeterUsedOfTotal', async () => {
    const el = (await fixture(html`
      <lr-context-meter total="10000" .strings=${{ contextMeterUsedOfTotal: '{used} sur {total} utilisés' }}
      ></lr-context-meter>
    `)) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="semantic"]')!.getAttribute('aria-label')).to.equal(
      '8,000 sur 10,000 utilisés',
    );
  });

  it('localizes the used-only summary via this.localize() when .strings overrides contextMeterUsed', async () => {
    const el = (await fixture(html`
      <lr-context-meter .strings=${{ contextMeterUsed: '{used} utilisés' }}></lr-context-meter>
    `)) as LyraContextMeter;
    el.segments = [{ label: 'a', value: 5 }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="semantic"]')!.getAttribute('aria-label')).to.equal('5 utilisés');
  });

  it('speaks a localized used-of-total summary as the labelled meter value text', async () => {
    const el = (await fixture(html`
      <lr-context-meter
        total="10000"
        label="Budget"
        .strings=${{ contextMeterUsedOfTotal: '{total} max, {used} used' }}
      ></lr-context-meter>
    `)) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="semantic"]')!.getAttribute('aria-valuetext')).to.equal(
      '10,000 max, 8,000 used',
    );
  });

  it('builds segment titles from the contextMeterSegmentLabel template, so a locale controls label/count order', async () => {
    const el = (await fixture(html`<lr-context-meter total="10000"></lr-context-meter>`)) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;
    const segments = el.shadowRoot!.querySelectorAll('[part="segment"]');
    expect(segments[0]!.getAttribute('title')).to.equal('System prompt: 2,000');

    // reorder the placeholders to prove the title is interpolated, not the
    // label concatenated with the formatted count
    el.strings = { contextMeterSegmentLabel: '{count} — {label}' };
    await el.updateComplete;
    const reordered = el.shadowRoot!.querySelectorAll('[part="segment"]');
    expect(reordered[0]!.getAttribute('title')).to.equal('2,000 — System prompt');
  });
});

it('renders the label part visibly, hidden from the accessibility tree since the host aria-label already carries it', async () => {
  const el = (await fixture(
    html`<lr-context-meter total="100" label="Token budget"></lr-context-meter>`,
  )) as LyraContextMeter;
  const label = el.shadowRoot!.querySelector('[part="label"]')!;
  expect(label.textContent).to.equal('Token budget');
  expect(label.getAttribute('aria-hidden')).to.equal('true');
});

it('omits the label part entirely when label is unset', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  expect((el.shadowRoot!.querySelector('[part="label"]')) == null).to.be.true;
});

it('defaults to and reflects the bar shape, rendering a div base', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  expect(el.shape).to.equal('bar');
  expect(el.getAttribute('shape')).to.equal('bar');
  expect(el.shadowRoot!.querySelector('div[part="base"]')).to.exist;
});

it('normalizes and reflects a foreign shape token to bar', async () => {
  const el = (await fixture(
    html`<lr-context-meter shape="triangle" total="100"></lr-context-meter>`,
  )) as LyraContextMeter;
  await el.updateComplete;
  expect(el.shape).to.equal('bar');
  expect(el.getAttribute('shape')).to.equal('bar');
  expect(el.shadowRoot!.querySelector('div[part="base"]')).to.exist;
});

it('renders an svg base with circle segments in ring mode, using stroke-dasharray/-dashoffset geometry', async () => {
  const el = (await fixture(
    html`<lr-context-meter shape="ring" total="100"></lr-context-meter>`,
  )) as LyraContextMeter;
  el.segments = [
    { label: 'a', value: 25 },
    { label: 'b', value: 25 },
  ];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('svg[part="base"]')).to.exist;
  const circles = el.shadowRoot!.querySelectorAll('[part="segment"]');
  expect(circles.length).to.equal(2);

  const circumference = 2 * Math.PI * 40;
  // First segment starts at offset 0 (the top of the ring, via the -90deg rotation).
  expect(Number(circles[0]!.getAttribute('stroke-dashoffset'))).to.equal(-0);
  const [len0] = circles[0]!.getAttribute('stroke-dasharray')!.split(' ').map(Number);
  expect(len0).to.be.closeTo(circumference * 0.25, 0.01);

  // Second segment picks up exactly where the first left off.
  expect(Number(circles[1]!.getAttribute('stroke-dashoffset'))).to.be.closeTo(-circumference * 0.25, 0.01);
});

it('is accessible with an empty/default meter', async () => {
  const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
  await expect(el).to.be.accessible();
});

it('is accessible with a populated bar meter', async () => {
  const el = (await fixture(
    html`<lr-context-meter total="10000" label="128K context window"></lr-context-meter>`,
  )) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('is accessible with a populated ring meter', async () => {
  const el = (await fixture(
    html`<lr-context-meter shape="ring" total="10000" label="Context"></lr-context-meter>`,
  )) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;
  // Color-contrast included: the ring's circles carry no computed background, so no engine's
  // contrast check can read an arc's tone as the centre caption's backdrop.
  await expect(el).to.be.accessible();
});

it('scales the ring caption font-size with the host font, not the document root', async () => {
  const rootFontSizePx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const defaultEl = (await fixture(
    html`<lr-context-meter shape="ring" total="100" label="72%"></lr-context-meter>`,
  )) as LyraContextMeter;
  // The precondition this byte-identical claim relies on: the ring's 8em box has no size ladder
  // of its own, so its host font-size is whatever it inherits -- here, the document root's.
  expect(getComputedStyle(defaultEl).fontSize, 'host inherits the root font-size here').to.equal(
    `${rootFontSizePx}px`,
  );
  const defaultCaption = defaultEl.shadowRoot!.querySelector('.ring-label') as HTMLElement;
  // 0.625rem before this fix, now 0.625em of the host's own (here: root-equal) font-size -- the
  // same resolved pixel value either way at this default tier.
  expect(getComputedStyle(defaultCaption).fontSize, 'default caption').to.equal(
    `${rootFontSizePx * 0.625}px`,
  );

  const wrapper = (await fixture(html`
    <div style="font-size: 4px">
      <lr-context-meter shape="ring" total="100" label="72%"></lr-context-meter>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-context-meter') as LyraContextMeter;
  await el.updateComplete;
  expect(getComputedStyle(el).fontSize, 'inherited host font-size').to.equal('4px');
  const caption = el.shadowRoot!.querySelector('.ring-label') as HTMLElement;
  // Before this fix this stayed at 0.625rem (10px given a 16px root), unaffected by the ring's
  // own 8em box shrinking to 32px square here -- the same defect shape <lr-gauge>'s linear
  // caption had.
  expect(getComputedStyle(caption).fontSize, 'caption follows the host, not the root').to.equal(
    '2.5px',
  );
});

it('can shrink to a 320px allocation with a long visible label', async () => {
  const wrapper = await fixture(html`
    <div style="display: flex; inline-size: 320px;">
      <lr-context-meter
        total="100"
        label="A deliberately long translated context-window occupancy label"
      ></lr-context-meter>
    </div>
  `);
  const el = wrapper.querySelector('lr-context-meter') as LyraContextMeter;

  expect(getComputedStyle(el).minInlineSize).to.equal('0px');
  expect(el.getBoundingClientRect().width).to.be.at.most(320);
});

it('bounds a long ring caption inside the ring in LTR and RTL while keeping the full semantic label', async () => {
  const label = 'A deliberately long translated context-window occupancy label without truncating semantics';
  for (const direction of ['ltr', 'rtl'] as const) {
    const el = (await fixture(html`
      <lr-context-meter dir=${direction} shape="ring" total="100" .label=${label}></lr-context-meter>
    `)) as LyraContextMeter;
    const svg = el.shadowRoot!.querySelector('svg[part="base"]') as SVGElement;
    const caption = el.shadowRoot!.querySelector('[part="label"]') as SVGForeignObjectElement;
    const svgRect = svg.getBoundingClientRect();
    const captionRect = caption.getBoundingClientRect();
    expect(captionRect.left).to.be.at.least(svgRect.left - 1);
    expect(captionRect.right).to.be.at.most(svgRect.right + 1);
    expect(captionRect.top).to.be.at.least(svgRect.top - 1);
    expect(captionRect.bottom).to.be.at.most(svgRect.bottom + 1);
    expect(el.shadowRoot!.querySelector('[part="semantic"]')!.getAttribute('aria-label')).to.contain(label);
  }
});

describe('withLegend', () => {
  const legend = (el: LyraContextMeter) =>
    el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement | null;

  it('renders no legend by default', async () => {
    const el = (await fixture(
      html`<lr-context-meter total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;
    expect(legend(el) === null).to.equal(true);
    expect(el.withLegend).to.equal(false);
  });

  it('renders one swatch/label pair per segment when with-legend is set', async () => {
    const el = (await fixture(
      html`<lr-context-meter with-legend total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;
    const items = el.shadowRoot!.querySelectorAll('[part="legend-item"]');
    expect(items.length).to.equal(3);
    expect(
      [...el.shadowRoot!.querySelectorAll('[part="legend-label"]')].map((n) =>
        n.textContent!.trim(),
      ),
    ).to.deep.equal(['System prompt', 'History', 'Tools']);
    expect(el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length).to.equal(3);
  });

  it('paints each swatch with the same resolved tone or color the segment uses', async () => {
    const el = (await fixture(
      html`<lr-context-meter with-legend total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = [
      { label: 'Brand', value: 1000, tone: 'brand' },
      { label: 'Custom', value: 1000, color: 'rgb(1, 2, 3)' },
    ];
    await el.updateComplete;
    const swatches = [...el.shadowRoot!.querySelectorAll('[part="legend-swatch"]')] as HTMLElement[];
    const segments = [...el.shadowRoot!.querySelectorAll('[part="segment"]')] as HTMLElement[];
    expect(getComputedStyle(swatches[0]!).backgroundColor).to.equal(
      getComputedStyle(segments[0]!).backgroundColor,
    );
    expect(getComputedStyle(swatches[1]!).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('rejects an unsafe segment color in the legend swatch, exactly as the segment does', async () => {
    const el = (await fixture(
      html`<lr-context-meter with-legend total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = [{ label: 'Unsafe', value: 1000, color: 'url("data:image/svg+xml,<svg/>")' }];
    await el.updateComplete;
    const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(swatch.style.getPropertyValue('--lr-context-meter-segment-color')).to.equal('');
  });

  it('keeps the legend out of the accessibility tree, since the sr-only list already names it', async () => {
    const el = (await fixture(
      html`<lr-context-meter with-legend total="10000" label="Context"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;
    expect(legend(el)!.getAttribute('aria-hidden')).to.equal('true');
    await expect(el).to.be.accessible();
  });

  it('renders the legend below the ring variant without clipping it', async () => {
    const el = (await fixture(
      html`<lr-context-meter with-legend shape="ring" total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;
    const legendBox = legend(el)!.getBoundingClientRect();
    const svgBox = (el.shadowRoot!.querySelector('svg[part="base"]') as SVGElement)
      .getBoundingClientRect();
    expect(legendBox.height).to.be.greaterThan(0);
    expect(legendBox.top).to.be.at.least(svgBox.bottom - 1);
    expect(el.getBoundingClientRect().bottom).to.be.at.least(legendBox.bottom - 1);
  });

  it('reflects with-legend both ways', async () => {
    const el = (await fixture(
      html`<lr-context-meter total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.withLegend = true;
    await el.updateComplete;
    expect(el.hasAttribute('with-legend')).to.equal(true);
    el.withLegend = false;
    await el.updateComplete;
    expect(legend(el) === null).to.equal(true);
  });
});

it('preserves literal native ring tooltip text and segment updates', async () => {
  const text = 'Literal </title><script>throw 42</script> &amp; < > \r\n العربية 😀';
  const el = (await fixture(html`<lr-context-meter shape="ring" total="100"
    .segments=${[{ label: text, value: 25 }]}
  ></lr-context-meter>`)) as LyraContextMeter;

  const assertTitle = (expected: string) => {
    const title = el.shadowRoot!.querySelector('title')!;
    expect(title.textContent).to.equal(expected);
    expect(title.namespaceURI).to.equal('http://www.w3.org/2000/svg');
    expect(title.childElementCount).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('script').length).to.equal(0);
  };
  assertTitle(`${text}: 25`);
  el.segments = [{ label: `Updated ${text}`, value: 50 }];
  await el.updateComplete;
  assertTitle(`Updated ${text}: 50`);
});

/**
 * Regression: a near-zero-ratio segment's own inter-segment seam could equal or
 * exceed its computed flex-basis width, leaving nothing but a surface-colored hairline where its
 * tone should be visible.
 */
it('floors a near-zero-ratio segment width so its tone stays visible past the seam', async () => {
  const el = (await fixture(html`
    <lr-context-meter
      style="inline-size: 400px"
      total="100000"
      .segments=${[
        { label: 'Rest', value: 99999, tone: 'brand' },
        { label: 'Tiny', value: 1, tone: 'warning' },
      ]}
    ></lr-context-meter>
  `)) as LyraContextMeter;
  const segments = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]');
  expect(segments.length).to.equal(2);
  const tiny = segments[1]!;
  const seamWidth = parseFloat(getComputedStyle(tiny, '::before').inlineSize);
  expect(seamWidth).to.be.greaterThan(0);
  expect(tiny.getBoundingClientRect().width).to.be.greaterThan(seamWidth);
});

describe('track and seam cssprops', () => {
  const segments = () => [
    { label: 'Used', value: 40, tone: 'brand' as const },
    { label: 'Reserved', value: 20, tone: 'neutral' as const },
  ];

  it('renders the shared default track size, radius and background', async () => {
    const el = (await fixture(html`
      <lr-context-meter total="100" .segments=${segments()}></lr-context-meter>
    `)) as LyraContextMeter;
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    const computed = getComputedStyle(track);
    expect(computed.blockSize).to.equal('8px');
    expect(computed.borderRadius).to.equal('4px');
    expect(computed.backgroundColor).to.not.equal('');
  });

  it('preserves the pre-existing seam color between adjacent segments by default', async () => {
    const el = (await fixture(html`
      <lr-context-meter
        style="inline-size: 200px"
        total="100"
        .segments=${segments()}
      ></lr-context-meter>
    `)) as LyraContextMeter;
    const seam = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]')[1]!;
    const probe = document.createElement('span');
    probe.setAttribute('style', 'background: var(--lr-color-surface)');
    el.shadowRoot!.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    expect(getComputedStyle(seam, '::before').backgroundColor).to.equal(expected);
  });

  it('lets an ancestor retheme the track size, radius, background and segment seam color', async () => {
    const wrapper = (await fixture(html`
      <div
        style="--lr-context-meter-track-size: 16px; --lr-context-meter-track-radius: 2px; --lr-context-meter-track-bg: rgb(1, 2, 3); --lr-context-meter-segment-seam-color: rgb(4, 5, 6); inline-size: 200px;"
      >
        <lr-context-meter total="100" .segments=${segments()}></lr-context-meter>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-context-meter') as LyraContextMeter;
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    const seam = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]')[1]!;

    expect(getComputedStyle(track).blockSize).to.equal('16px');
    expect(getComputedStyle(track).borderRadius).to.equal('2px');
    expect(getComputedStyle(track).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(seam, '::before').backgroundColor).to.equal('rgb(4, 5, 6)');
  });
});

describe('tone-color cssprop indirection', () => {
  const dangerSegments = () => [{ label: 'Over budget', value: 10, tone: 'danger' as const }];

  it('renders the default data-tone="danger" color byte-identically to the bare shared token, on both the bar segment and its legend swatch', async () => {
    const el = (await fixture(html`
      <lr-context-meter total="100" with-legend .segments=${dangerSegments()}></lr-context-meter>
    `)) as LyraContextMeter;
    const segment = el.shadowRoot!.querySelector('[part~="segment"]') as HTMLElement;
    const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    const probe = document.createElement('span');
    probe.style.background = 'var(--lr-color-danger)';
    el.shadowRoot!.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    expect(expected, '--lr-color-danger must resolve to a real opaque colour').to.match(
      /^rgb\(\d+, \d+, \d+\)$/,
    );
    expect(getComputedStyle(segment).backgroundColor).to.equal(expected);
    expect(getComputedStyle(swatch).backgroundColor).to.equal(expected);
  });

  it('lets an ancestor retheme just the danger tone via --lr-context-meter-tone-danger-bg, on the bar segment and its legend swatch, without touching the shared --lr-color-danger token', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-context-meter-tone-danger-bg: rgb(10, 20, 30);">
        <lr-context-meter total="100" with-legend .segments=${dangerSegments()}></lr-context-meter>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-context-meter') as LyraContextMeter;
    const segment = el.shadowRoot!.querySelector('[part~="segment"]') as HTMLElement;
    const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(getComputedStyle(segment).backgroundColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(swatch).backgroundColor).to.equal('rgb(10, 20, 30)');
  });

  it('retints the ring-shape danger arc stroke via the same --lr-context-meter-tone-danger-bg override', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-context-meter-tone-danger-bg: rgb(10, 20, 30);">
        <lr-context-meter shape="ring" total="100" .segments=${dangerSegments()}></lr-context-meter>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-context-meter') as LyraContextMeter;
    const arc = el.shadowRoot!.querySelector('[part~="segment"]') as SVGElement;
    expect(getComputedStyle(arc).stroke).to.equal('rgb(10, 20, 30)');
  });
});

describe('projectContextMeterSegments hardening', () => {
  it('never invokes an accessor-backed disabled, and never treats it as disabled', async () => {
    // The shared public-collection snapshot boundary detaches plain records WITHOUT invoking
    // accessors, so an accessor-backed key is dropped before this component ever projects the
    // entry: the band survives as an ordinary one rather than being read through a getter.
    const el = (await fixture(
      html`<lr-context-meter interactive total="100"></lr-context-meter>`,
    )) as LyraContextMeter;
    let reads = 0;
    const hostile: Record<string, unknown> = { label: 'a', value: 1 };
    Object.defineProperty(hostile, 'disabled', {
      get() {
        reads += 1;
        return true;
      },
      enumerable: true,
      configurable: true,
    });
    (el as unknown as { segments: unknown }).segments = [hostile, { label: 'b', value: 2 }];
    await el.updateComplete;

    expect(reads, 'the getter is never invoked').to.equal(0);
    const bands = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="segment"]')];
    expect(bands.map((band) => band.disabled), 'no band is disabled through the getter').to.deep.equal([
      false,
      false,
    ]);
  });

  it('drops an entry whose disabled is not a boolean', async () => {
    const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
    (el as unknown as { segments: unknown }).segments = [
      { label: 'a', value: 1, disabled: 'yes' },
      { label: 'b', value: 2 },
    ];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="segment"]').length).to.equal(1);
  });

  it('rejects an array-like plain object without Array.isArray, even though its shape matches', async () => {
    const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
    const arrayLike = { length: 2, 0: { label: 'a', value: 1 }, 1: { label: 'b', value: 2 } };
    (el as unknown as { segments: unknown }).segments = arrayLike;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="segment"]').length).to.equal(0);
  });

  it('recovers to an empty projection when segments is a revoked Proxy that throws on Array.isArray', async () => {
    const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
    const { proxy, revoke } = Proxy.revocable([], {});
    revoke();
    (el as unknown as { segments: unknown }).segments = proxy;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="segment"]').length).to.equal(0);
  });

  it('skips non-object, null, and nested-array segment entries while keeping later valid ones', async () => {
    const el = (await fixture(html`<lr-context-meter total="100"></lr-context-meter>`)) as LyraContextMeter;
    el.segments = [
      null as unknown as ContextMeterSegment,
      42 as unknown as ContextMeterSegment,
      [1, 2, 3] as unknown as ContextMeterSegment,
      { label: 'Kept', value: 10 },
    ];
    await el.updateComplete;
    const items = [...el.shadowRoot!.querySelectorAll('[part="segment-item"]')].map((item) => item.textContent?.trim());
    expect(items).to.deep.equal(['Kept: 10']);
  });
});

it("paints a ring segment's custom color property, not just the bar variant", async () => {
  const el = (await fixture(html`<lr-context-meter shape="ring" total="100"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = [{ label: 'Custom', value: 50, color: 'rgb(9, 8, 7)' }];
  await el.updateComplete;
  const circle = el.shadowRoot!.querySelector('circle[part="segment"]') as SVGElement;
  expect(circle.style.getPropertyValue('--lr-context-meter-segment-color')).to.equal('rgb(9, 8, 7)');
});

it('activates a focused band from the keyboard while interactive, and never otherwise', async () => {
  const el = (await fixture(html`<lr-context-meter interactive total="10000"></lr-context-meter>`)) as LyraContextMeter;
  el.segments = SEGMENTS;
  await el.updateComplete;
  const indexes: number[] = [];
  el.addEventListener('lr-segment-activate-request', (event) => {
    indexes.push((event as CustomEvent<{ index: number }>).detail.index);
  });

  const band = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="segment"]')!;
  band.focus();
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(indexes, 'Enter on the focused band activates it').to.deep.equal([0]);

  el.interactive = false;
  await el.updateComplete;
  const span = el.shadowRoot!.querySelector<HTMLElement>('[part~="segment"]')!;
  span.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await el.updateComplete;
  expect(indexes, 'a presentational band answers no key').to.deep.equal([0]);
});

describe('non-actionable and empty segments', () => {
  const MIXED: ContextMeterSegment[] = [
    { label: 'Open', value: 4000, tone: 'brand' },
    { label: 'Blocked', value: 0, tone: 'warning' },
    { label: 'Archived', value: 1000, tone: 'neutral', disabled: true },
  ];

  it('marks a zero-value band empty and a disabled entry disabled, in the part name', async () => {
    const el = (await fixture(
      html`<lr-context-meter interactive with-legend total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = MIXED;
    await el.updateComplete;

    const bands = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')];
    expect(bands.map((band) => band.getAttribute('part'))).to.deep.equal([
      'segment',
      'segment segment-empty',
      'segment segment-disabled',
    ]);

    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="legend-item"]')];
    expect(rows.map((row) => row.getAttribute('part'))).to.deep.equal([
      'legend-item',
      'legend-item legend-item-empty',
      'legend-item legend-item-disabled',
    ]);
  });

  it('composes the selected state with the derived empty state', async () => {
    const el = (await fixture(
      html`<lr-context-meter interactive total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = MIXED;
    el.selectedIndices = [1];
    await el.updateComplete;

    const band = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')[1]!;
    expect(band.getAttribute('part')).to.equal('segment segment-selected segment-empty');
  });

  it('renders a disabled band and legend row as real disabled controls', async () => {
    const el = (await fixture(
      html`<lr-context-meter interactive with-legend total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = MIXED;
    await el.updateComplete;

    const bands = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="segment"]')];
    expect(bands.map((band) => band.disabled)).to.deep.equal([false, false, true]);
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]')];
    expect(rows.map((row) => row.disabled)).to.deep.equal([false, false, true]);
  });

  it('uses the shared disabled-opacity theme token when no component override is set', async () => {
    const el = (await fixture(
      html`<lr-context-meter data-lr-theme-scope interactive total="100" style="--lr-theme-opacity-disabled: 0.37"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = [{ label: 'Disabled', value: 1, disabled: true }];
    await el.updateComplete;

    const band = el.shadowRoot!.querySelector<HTMLElement>('[part~="segment"]')!;
    expect(getComputedStyle(band).opacity).to.equal('0.37');
  });

  it('emits nothing when a disabled band or its legend row is activated', async () => {
    const el = (await fixture(
      html`<lr-context-meter interactive with-legend total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = MIXED;
    await el.updateComplete;
    const seen: number[] = [];
    el.addEventListener('lr-segment-activate-request', (event) => {
      seen.push((event as CustomEvent<{ index: number }>).detail.index);
    });

    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="segment"]')[2]!.click();
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]')[2]!.click();
    await el.updateComplete;

    expect(seen, 'a disabled entry is not activatable').to.deep.equal([]);
    expect(el.selectedIndices, 'and selection is untouched').to.deep.equal([]);
  });

  it('keeps a zero-value band actionable, because empty is derived and disabled is declared', async () => {
    const el = (await fixture(
      html`<lr-context-meter interactive total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = MIXED;
    await el.updateComplete;
    const seen: number[] = [];
    el.addEventListener('lr-segment-activate-request', (event) => {
      seen.push((event as CustomEvent<{ index: number }>).detail.index);
    });

    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="segment"]')[1]!.click();
    await el.updateComplete;
    expect(seen).to.deep.equal([1]);
  });

  it('drops a disabled arc from the ring tab order and answers no key on it', async () => {
    const el = (await fixture(
      html`<lr-context-meter interactive shape="ring" total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = MIXED;
    await el.updateComplete;
    const seen: number[] = [];
    el.addEventListener('lr-segment-activate-request', (event) => {
      seen.push((event as CustomEvent<{ index: number }>).detail.index);
    });

    const arcs = [...el.shadowRoot!.querySelectorAll<SVGCircleElement>('[part~="segment"]')];
    expect(arcs.map((arc) => arc.getAttribute('tabindex'))).to.deep.equal(['0', '0', null]);
    expect(arcs[2]!.getAttribute('aria-disabled')).to.equal('true');

    arcs[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    arcs[2]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await el.updateComplete;
    expect(seen, 'a disabled arc answers neither key nor click').to.deep.equal([]);
  });

  it('renders unchanged when no entry sets disabled and none is zero (unset regression)', async () => {
    const el = (await fixture(
      html`<lr-context-meter interactive with-legend total="10000"></lr-context-meter>`,
    )) as LyraContextMeter;
    el.segments = SEGMENTS;
    await el.updateComplete;

    const parts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"], [part~="legend-item"]')].map(
      (node) => node.getAttribute('part'),
    );
    expect(parts.every((part) => part === 'segment' || part === 'legend-item')).to.equal(true);
    expect(
      el.shadowRoot!.querySelectorAll('button[disabled], [aria-disabled="true"]').length,
      'no control is disabled when no entry asks for it',
    ).to.equal(0);
  });
});

it('repairs a foreign shape token written on a mounted bar meter', async () => {
  const el = await fixture<LyraContextMeter>(html`<lr-context-meter total="100"></lr-context-meter>`);
  el.setAttribute('shape', 'triangle');
  await el.updateComplete;
  expect(el.getAttribute('shape')).to.equal('bar');
});

it('paints the ring track from the shared track token', async () => {
  const el = await fixture<LyraContextMeter>(html`<lr-context-meter shape="ring" total="10" style="--lr-context-meter-track-bg: rgb(1, 2, 3)"></lr-context-meter>`);
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="track"]')!).stroke).to.equal('rgb(1, 2, 3)');
});

it('canonicalizes selection only for interactive rendering and reuses it until its inputs change', async () => {
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter with-legend total="10000" .segments=${SEGMENTS}></lr-context-meter>
  `);
  const target = el as unknown as { canonicalSelectedIndices: () => number[] };
  const original = target.canonicalSelectedIndices;
  let calls = 0;
  target.canonicalSelectedIndices = () => {
    calls += 1;
    return original.call(el);
  };
  const pressedParts = () => [...el.shadowRoot!.querySelectorAll('[aria-pressed]')].map((node) =>
    [node.getAttribute('part'), node.getAttribute('aria-pressed')]);
  try {
    el.selectedIndices = [2, 3];
    await el.updateComplete;
    expect(calls, 'static bands and legend do not read selection').to.equal(0);
    expect(pressedParts()).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part~="segment-selected"], [part~="legend-item-selected"]').length)
      .to.equal(0);

    el.interactive = true;
    await el.updateComplete;
    expect(calls, 'bands and legend share one canonical selection').to.equal(1);
    expect(pressedParts()).to.deep.equal([
      ['segment', 'false'], ['segment', 'false'], ['segment segment-selected', 'true'],
      ['legend-item', 'false'], ['legend-item', 'false'], ['legend-item legend-item-selected', 'true'],
    ]);

    for (const total of [11000, 12000, 13000]) {
      el.total = total;
      await el.updateComplete;
    }
    expect(calls, 'capacity changes keep the cached selection').to.equal(1);

    el.selectedIndices = [1, 3];
    await el.updateComplete;
    expect(calls, 'new selection replaces the cache once').to.equal(2);
    expect(pressedParts()).to.deep.equal([
      ['segment', 'false'], ['segment segment-selected', 'true'], ['segment', 'false'],
      ['legend-item', 'false'], ['legend-item legend-item-selected', 'true'], ['legend-item', 'false'],
    ]);

    el.segments = [...SEGMENTS, { label: 'New segment', value: 100 }];
    await el.updateComplete;
    expect(calls, 'a segment-count change rebuilds the cache once').to.equal(3);
    expect(pressedParts()).to.deep.equal([
      ['segment', 'false'], ['segment segment-selected', 'true'], ['segment', 'false'], ['segment segment-selected', 'true'],
      ['legend-item', 'false'], ['legend-item legend-item-selected', 'true'], ['legend-item', 'false'],
      ['legend-item legend-item-selected', 'true'],
    ]);
  } finally {
    delete (target as Partial<typeof target>).canonicalSelectedIndices;
  }
});

it('isolates caller legend labels under an RTL host', async () => {
  const el = (await fixture(html`<lr-context-meter dir="rtl" with-legend total="100" .segments=${[{ label: 'C++', value: 40 }]}></lr-context-meter>`)) as LyraContextMeter;
  const node = el.shadowRoot!.querySelector('[part="legend-label"] > bdi');
  expect(node ? `${node.getAttribute('dir')}:${node.textContent}` : null).to.equal('auto:C++');
});

it('renders segment bands without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraContextMeter;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(html`<lr-context-meter total="100" interactive></lr-context-meter>`)) as LyraContextMeter;
    el.segments = [{ label: 'features', value: 25, color: '#123456' }, { label: 'bugs', value: 50 }];
    await el.updateComplete;
    el.interactive = false;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const segment = el.shadowRoot!.querySelector<HTMLElement>('[part="segment"]')!;
  expect(Number.parseFloat(segment.style.flexBasis)).to.equal(25);
  expect(segment.style.getPropertyValue('--lr-context-meter-segment-color')).to.equal('#123456');
});

it('accepts explicit undefined on optional segment descriptors while rejecting wrong non-undefined types', async () => {
  const el = await fixture<LyraContextMeter>(html`<lr-context-meter total="100" interactive with-legend></lr-context-meter>`);
  el.segments = [
    { label: 'Explicit undefined', value: 40, tone: undefined, color: undefined, disabled: undefined },
    { label: 'Wrong tone', value: 10, tone: 123 as unknown as ContextMeterSegment['tone'] },
    { label: 'Wrong color', value: 10, color: null as unknown as string },
    { label: 'Wrong disabled', value: 10, disabled: 'yes' as unknown as boolean },
  ];
  await el.updateComplete;

  const segments = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="segment"]');
  expect(segments.length).to.equal(1);
  expect(segments[0]!.getAttribute('data-tone')).to.equal('neutral');
  expect(segments[0]!.disabled).to.equal(false);
  expect(segments[0]!.style.getPropertyValue('--lr-context-meter-segment-color')).to.equal('');
  expect(el.shadowRoot!.querySelector('[part="legend-label"]')?.textContent?.trim()).to.equal('Explicit undefined');
});

it('preserves the keyboard focus outline and swatch contrast on selected legend rows in forced colors', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const el = await fixture<LyraContextMeter>(html`
      <lr-context-meter
        interactive
        with-legend
        total="100"
        .selectedIndices=${[0]}
        .segments=${[
          { label: 'Docs', value: 40, tone: 'success' },
          { label: 'Chat', value: 20, tone: 'warning' },
        ]}
      ></lr-context-meter>
    `);
    await el.updateComplete;
    const buttons = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]'));
    const selected = buttons[0]!;
    const unselected = buttons[1]!;

    const unfocusedSelected = getComputedStyle(selected);
    const unselectedStyle = getComputedStyle(unselected);
    expect(unfocusedSelected.backgroundColor).not.to.equal(unselectedStyle.backgroundColor);
    expect(unfocusedSelected.outlineStyle).to.equal('solid');
    expect(Number.parseFloat(unfocusedSelected.outlineOffset)).to.be.lessThan(0);

    const selectedSwatch = selected.querySelector<HTMLElement>('[part="legend-swatch"]')!;
    const selectedLabel = selected.querySelector<HTMLElement>('[part="legend-label"]')!;
    expect(getComputedStyle(selectedLabel).color).to.equal(unfocusedSelected.color);
    expect(getComputedStyle(selectedSwatch).backgroundColor).to.equal(unfocusedSelected.color);

    await focusByKeyboard(unselected);
    const focusedUnselected = getComputedStyle(unselected);
    const expectedOutlineWidth = focusedUnselected.outlineWidth;
    const expectedOutlineOffset = focusedUnselected.outlineOffset;

    await focusByKeyboard(selected);
    const focusedSelected = getComputedStyle(selected);
    expect(focusedSelected.outlineStyle).to.equal('solid');
    expect(focusedSelected.outlineWidth).to.equal(expectedOutlineWidth);
    expect(focusedSelected.outlineOffset).to.equal(expectedOutlineOffset);
    expect(focusedSelected.backgroundColor).not.to.equal(unselectedStyle.backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});

it('shows hover and active outlines on interactive legend rows under forced colors', async function () {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const el = await fixture<LyraContextMeter>(html`
      <lr-context-meter
        interactive
        with-legend
        total="100"
        .segments=${[
          { label: 'Docs', value: 40, tone: 'success' },
          { label: 'Chat', value: 20, tone: 'warning' },
        ]}
      ></lr-context-meter>
    `);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part~="legend-item"]')!;
    await hoverUntilMatched(button, 'legend item did not enter :hover');
    const hoverWidth = Number.parseFloat(getComputedStyle(button).outlineWidth);
    expect(getComputedStyle(button).outlineStyle).to.equal('solid');
    expect(hoverWidth).to.be.greaterThan(0);

    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'));
    expect(Number.parseFloat(getComputedStyle(button).outlineWidth)).to.be.greaterThan(hoverWidth);
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('omits [part="legend"] when with-legend has no segments', async () => {
  const el = await fixture<LyraContextMeter>(html`<lr-context-meter with-legend total="100"></lr-context-meter>`);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
});
