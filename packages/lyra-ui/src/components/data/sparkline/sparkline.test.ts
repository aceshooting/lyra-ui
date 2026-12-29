import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import '../../lr-sparkline.js';
import type { LyraSparkline } from '../../lr-sparkline.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['noData', 'trendOf']);

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-sparkline', 'values');

it('publishes the documented Sparkline defaults and reflected closed sets', async () => {
  const el = (await fixture(html`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  expect(el.fillStyle).to.equal('solid');
  expect(el.appearance).to.equal('solid');
  expect(el.curve).to.equal('linear');
  expect(el.data).to.equal('');
  expect(el.label).to.equal('');
  expect(el.trend).to.equal(undefined);
  expect(el.mark).to.equal('line');

  el.fillStyle = 'gradient';
  el.curve = 'natural';
  el.trend = 'positive';
  await el.updateComplete;
  expect(el.getAttribute('fill-style')).to.equal('gradient');
  expect(el.hasAttribute('appearance')).to.equal(false);
  expect(el.appearance).to.equal('gradient');
  expect(el.getAttribute('curve')).to.equal('natural');
  expect(el.getAttribute('trend')).to.equal('positive');
  expect(el.getAttribute('mark')).to.equal('line');
});

it('forwards deprecated appearance to fillStyle without reflecting appearance', async () => {
  const warnings = await captureDeprecationWarnings(
    [{ tag: 'lr-sparkline', kind: 'property', name: 'appearance' }],
    async () => {
      const el = await fixture<LyraSparkline>(html`<lr-sparkline appearance="gradient" data="1 3 2"></lr-sparkline>`);
      expect(el.fillStyle).to.equal('gradient');
      expect(el.getAttribute('fill-style')).to.equal('gradient');
      expect(el.shadowRoot!.querySelectorAll('linearGradient').length).to.equal(1);
      el.appearance = 'line';
      await el.updateComplete;
      expect(el.fillStyle).to.equal('line');
      expect(el.getAttribute('fill-style')).to.equal('line');
      expect(el.shadowRoot!.querySelectorAll('[part~="fill"]').length).to.equal(0);
    },
  );
  expect(warnings.length).to.be.greaterThan(0);
});

it('keeps values property-only and normalizes foreign runtime data safely', async () => {
  const el = (await fixture(html`<lr-sparkline values="[1,2,3]"></lr-sparkline>`)) as LyraSparkline;
  expect(el.values).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);

  (el as unknown as { values: unknown }).values = null;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);
});

it('normalizes and reflects a foreign mark token to line', async () => {
  const el = (await fixture(html`
    <lr-sparkline mark="area" fill-style="solid" data="1 2 3"></lr-sparkline>
  `)) as LyraSparkline;
  await el.updateComplete;
  expect(el.mark).to.equal('line');
  expect(el.getAttribute('mark')).to.equal('line');
  expect(el.shadowRoot!.querySelector('[part~="fill"]')).to.exist;
});

it('parses space-separated data, uses label verbatim, and exposes the sparkline part', async () => {
  const el = (await fixture(html`
    <lr-sparkline data="5 4 4 3 4 2 3" label="Revenue over seven days"></lr-sparkline>
  `)) as LyraSparkline;
  const svg = el.shadowRoot!.querySelector('svg');
  expect(el.shadowRoot!.querySelectorAll('[part~="line"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part~="fill"]').length).to.equal(1);
  expect(svg?.getAttribute('part')).to.equal('sparkline');
  expect(el.shadowRoot!.querySelectorAll('[part~="base"]').length).to.equal(0);
  expect(svg?.getAttribute('aria-label')).to.equal('Revenue over seven days');
});

it('requires at least two finite data values without emitting invalid SVG coordinates', async () => {
  const el = (await fixture(html`
    <lr-sparkline data="5 nope Infinity" label="Insufficient data"></lr-sparkline>
  `)) as LyraSparkline;
  expect(el.shadowRoot!.querySelectorAll('[part~="line"]').length).to.equal(0);
  expect(el.shadowRoot!.innerHTML.includes('NaN')).to.equal(false);
  expect(el.shadowRoot!.innerHTML.includes('Infinity')).to.equal(false);
});

it('renders solid, gradient, and line fill styles distinctly', async () => {
  const solid = (await fixture(html`
    <lr-sparkline data="1 3 2" label="Solid"></lr-sparkline>
  `)) as LyraSparkline;
  const gradient = (await fixture(html`
    <lr-sparkline fill-style="gradient" data="1 3 2" label="Gradient"></lr-sparkline>
  `)) as LyraSparkline;
  const line = (await fixture(html`
    <lr-sparkline fill-style="line" data="1 3 2" label="Line"></lr-sparkline>
  `)) as LyraSparkline;

  expect(solid.shadowRoot!.querySelectorAll('[part~="fill"]').length).to.equal(1);
  expect(solid.shadowRoot!.querySelectorAll('linearGradient').length).to.equal(0);
  expect(gradient.shadowRoot!.querySelectorAll('[part~="fill"]').length).to.equal(1);
  expect(gradient.shadowRoot!.querySelectorAll('linearGradient').length).to.equal(1);
  expect(line.shadowRoot!.querySelectorAll('[part~="fill"]').length).to.equal(0);
});

it('changes the generated path for natural and step curves', async () => {
  const linear = (await fixture(html`
    <lr-sparkline curve="linear" data="1 3 2" label="Linear"></lr-sparkline>
  `)) as LyraSparkline;
  const natural = (await fixture(html`
    <lr-sparkline curve="natural" data="1 3 2" label="Natural"></lr-sparkline>
  `)) as LyraSparkline;
  const step = (await fixture(html`
    <lr-sparkline curve="step" data="1 3 2" label="Step"></lr-sparkline>
  `)) as LyraSparkline;

  const linearPath = linear.shadowRoot!.querySelector('[part~="line"]')?.getAttribute('d');
  const naturalPath = natural.shadowRoot!.querySelector('[part~="line"]')?.getAttribute('d');
  const stepPath = step.shadowRoot!.querySelector('[part~="line"]')?.getAttribute('d');
  expect(linearPath?.includes('L')).to.equal(true);
  expect(naturalPath?.includes('C')).to.equal(true);
  expect(stepPath?.includes('H')).to.equal(true);
  expect(new Set([linearPath, naturalPath, stepPath]).size).to.equal(3);
});

it('lets public color and width hooks override trend defaults in rendered SVG', async () => {
  const el = (await fixture(html`
    <lr-sparkline
      trend="negative"
      data="1 3 2"
      label="Custom themed trend"
      style="--line-color: rgb(12, 34, 56); --fill-color: rgb(65, 43, 21); --line-width: 3"
    ></lr-sparkline>
  `)) as LyraSparkline;
  const line = el.shadowRoot!.querySelector('[part~="line"]')!;
  const fill = el.shadowRoot!.querySelector('[part~="fill"]')!;
  expect(getComputedStyle(line).stroke).to.equal('rgb(12, 34, 56)');
  expect(getComputedStyle(fill).fill).to.equal('rgb(65, 43, 21)');
  expect(getComputedStyle(line).strokeWidth).to.equal('3px');
});

it('mirrors chronological point placement in RTL', async () => {
  const ltr = (await fixture(html`
    <lr-sparkline data="1 3 2" label="LTR"></lr-sparkline>
  `)) as LyraSparkline;
  const rtl = (await fixture(html`
    <lr-sparkline dir="rtl" data="1 3 2" label="RTL"></lr-sparkline>
  `)) as LyraSparkline;
  const ltrPath = ltr.shadowRoot!.querySelector('[part~="line"]')!.getAttribute('d')!;
  const rtlPath = rtl.shadowRoot!.querySelector('[part~="line"]')!.getAttribute('d')!;
  expect(ltrPath.startsWith('M0,')).to.equal(true);
  expect(rtlPath.startsWith('M100,')).to.equal(true);
});

it('reads inherited directions before mounting sibling plots together', async () => {
  const group = await fixture<HTMLElement>(html`<div style="direction: rtl"></div>`);
  const charts = Array.from({ length: 6 }, (_, index) => {
    const chart = document.createElement('lr-sparkline') as LyraSparkline;
    chart.values = [1, 3, 2];
    if (index % 2) chart.style.direction = 'ltr';
    return chart;
  });
  const pending = new Set<Element>(charts);
  const original = window.getComputedStyle;
  let lateReads = 0;
  try {
    window.getComputedStyle = (element, pseudo) => {
      if (pending.delete(element) && charts.some(chart => chart.shadowRoot?.querySelector('svg'))) lateReads++;
      return original.call(window, element, pseudo);
    };
    group.append(...charts);
    await Promise.all(charts.map(chart => chart.updateComplete));
  } finally { window.getComputedStyle = original; }
  for (const [index, chart] of charts.entries()) {
    const path = chart.shadowRoot!.querySelector('[part~="line"]')!.getAttribute('d')!;
    expect(path.startsWith(index % 2 ? 'M0,' : 'M100,')).to.equal(true);
  }
  expect(pending.size).to.equal(0);
  expect(lateReads, 'first direction reads after another chart drew').to.equal(0);

  const startsAt = (chart: LyraSparkline, x: number) =>
    chart.shadowRoot!.querySelector('[part~="line"]')!.getAttribute('d')!.startsWith(`M${x},`);
  group.style.direction = 'ltr';
  await waitUntil(() => startsAt(charts[0]!, 0), 'the first chart follows the new direction');
  group.style.direction = 'rtl';
  await waitUntil(() => startsAt(charts[0]!, 100), 'the first chart follows the restored direction');
  expect(startsAt(charts[1]!, 0), 'a local override survives inherited changes').to.equal(true);
  const target = await fixture<HTMLElement>(html`<div dir="ltr"></div>`);
  target.append(charts[0]!);
  await charts[0]!.updateComplete;
  expect(startsAt(charts[0]!, 0), 'the moved chart uses its new parent').to.equal(true);
});

it('accounts for a sibling reflecting an attribute that changes inherited direction', async () => {
  const group = await fixture<HTMLElement>(html`<div class="sparkline-pair" dir="ltr"></div>`);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('.sparkline-pair > [trend="negative"] + lr-sparkline { direction: rtl; }');
  const previous = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...previous, sheet];
  try {
    const first = document.createElement('lr-sparkline') as LyraSparkline;
    first.trend = 'negative';
    first.values = [1, 0];
    const second = document.createElement('lr-sparkline') as LyraSparkline;
    second.values = [3, 5];
    group.append(first, second);
    await Promise.all([first.updateComplete, second.updateComplete]);
    expect(getComputedStyle(second).direction).to.equal('rtl');
    const path = second.shadowRoot!.querySelector('[part~="line"]')!.getAttribute('d')!;
    expect(path.startsWith('M100,')).to.equal(true);
  } finally { document.adoptedStyleSheets = previous; }
});

it('draws the same line and fill for arrays and text across length and direction changes', async () => {
  const series = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
  const reference = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
  const paths = (el: LyraSparkline) => Array.from(el.shadowRoot!.querySelectorAll('path'), path => path.getAttribute('d'));
  for (const dir of ['ltr', 'rtl']) {
    series.dir = dir;
    reference.dir = dir;
    for (const values of [[2, 1, 4, 3], [3, 5, 1, 4], [1, 2, 3], [0, 4, 1, 2]]) {
      series.values = values;
      reference.data = values.join(' ');
      await Promise.all([series.updateComplete, reference.updateComplete]);
      expect(paths(series)).to.have.length(2).and.deep.equal(paths(reference));
    }
  }
});

it('uses the documented inline one-em by four-em default allocation', async () => {
  const el = (await fixture(html`
    <lr-sparkline data="1 2" label="Sized sparkline"></lr-sparkline>
  `)) as LyraSparkline;
  const style = getComputedStyle(el);
  const fontSize = Number.parseFloat(style.fontSize);
  expect(Number.parseFloat(style.height)).to.be.closeTo(fontSize, 0.1);
  expect(Number.parseFloat(style.width)).to.be.closeTo(fontSize * 4, 0.1);
});

it('applies the image role and generated accessible name to the semantic SVG', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 3, 2, 5];
  await el.updateComplete;

  const path = el.shadowRoot!.querySelector('[part="line"]');
  const svg = el.shadowRoot!.querySelector('svg')!;
  expect((path) != null).to.equal(true);
  expect(el.hasAttribute('role')).to.equal(false);
  expect(svg.getAttribute('role')).to.equal('img');
  expect(svg.getAttribute('aria-label')).to.contain('4');
});

it('forwards a host aria-label to the semantic SVG', async () => {
  const el = (await fixture(
    `<lr-sparkline aria-label="Revenue over the last quarter"></lr-sparkline>`,
  )) as LyraSparkline;
  el.values = [1, 3, 2, 5];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal(
    'Revenue over the last quarter',
  );
});

it('forwards a programmatic accessibleLabel property to the semantic SVG', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 3, 2, 5];
  el.accessibleLabel = 'Programmatic trend name';
  await el.updateComplete;

  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal(
    'Programmatic trend name',
  );
});

it('keeps the documented naming precedence across the host attribute and both properties', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 3, 2, 5];
  el.label = 'Visible-series label';
  el.accessibleLabel = 'Programmatic compatibility name';
  await el.updateComplete;
  const svg = el.shadowRoot!.querySelector('svg')!;
  expect(svg.getAttribute('aria-label')).to.equal('Visible-series label');

  el.setAttribute('aria-label', 'Authored host name');
  await el.updateComplete;
  expect(svg.getAttribute('aria-label')).to.equal('Authored host name');
});

it('leaves a decorative sparkline unnamed when the host authors an empty aria-label', async () => {
  const el = (await fixture(
    `<lr-sparkline aria-label="" label="Visible-series label"></lr-sparkline>`,
  )) as LyraSparkline;
  el.values = [1, 3, 2, 5];
  await el.updateComplete;

  const svg = el.shadowRoot!.querySelector('svg')!;
  expect(svg.hasAttribute('role')).to.equal(false);
  expect(svg.hasAttribute('aria-label')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(1);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(svg.getAttribute('role')).to.equal('img');
  expect(svg.getAttribute('aria-label')).to.equal('Visible-series label');
});

it('renders one bar per value in bar mode', async () => {
  const el = (await fixture(`<lr-sparkline mark="bar"></lr-sparkline>`)) as LyraSparkline;
  el.values = [4, 8, 2];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);
});

it('renders a filled area through line geometry and solid appearance', async () => {
  const el = (await fixture(`<lr-sparkline mark="line" fill-style="solid"></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 2, 3];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="fill"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="line"]')).to.exist;
});

it('omits the retired area part while retaining the fill path', async () => {
  const el = (await fixture(`<lr-sparkline mark="line" fill-style="solid"></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 2, 3];
  await el.updateComplete;
  const fill = el.shadowRoot!.querySelector('[part~="fill"]');
  expect(fill?.getAttribute('part')?.split(/\s+/)).to.deep.equal(['fill']);
  const style = document.createElement('style');
  el.classList.add('sparkline-part-retirement');
  style.textContent = 'lr-sparkline.sparkline-part-retirement::part(area) { fill: rgb(1, 2, 3); }';
  document.head.append(style);
  try {
    expect(getComputedStyle(fill!).fill).not.to.equal('rgb(1, 2, 3)');
    style.textContent += 'lr-sparkline.sparkline-part-retirement::part(fill) { fill: rgb(4, 5, 6); }';
    expect(getComputedStyle(fill!).fill).to.equal('rgb(4, 5, 6)');
  } finally {
    style.remove();
  }
});

it('ignores retired stroke-width while preserving canonical --line-width', async () => {
  const el = (await fixture(
    `<lr-sparkline style="--lr-sparkline-stroke-width: 3px"></lr-sparkline>`,
  )) as LyraSparkline;
  el.values = [1, 2, 3];
  await el.updateComplete;
  const line = el.shadowRoot!.querySelector('[part="line"]')!;
  expect(getComputedStyle(line).strokeWidth).not.to.equal('3px');
  el.style.setProperty('--line-width', '5px');
  expect(getComputedStyle(line).strokeWidth).to.equal('5px');
});

it('centers flat data instead of collapsing to the bottom edge', async () => {
  const bar = (await fixture(`<lr-sparkline mark="bar"></lr-sparkline>`)) as LyraSparkline;
  bar.values = [5, 5, 5, 5];
  await bar.updateComplete;
  const rects = [...bar.shadowRoot!.querySelectorAll('[part="bar"]')];
  expect(rects.length).to.equal(4);
  for (const rect of rects) {
    expect(Number(rect.getAttribute('height'))).to.be.greaterThan(0);
  }

  const area = (await fixture(`<lr-sparkline mark="line" fill-style="solid"></lr-sparkline>`)) as LyraSparkline;
  area.values = [5, 5, 5, 5];
  await area.updateComplete;
  const areaPath = area.shadowRoot!.querySelector('[part~="fill"]')!;
  expect(areaPath.getAttribute('d')).to.contain('50');
});

it('renders a visible flat line for single-value data', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [5];
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]')!;
  const d = path.getAttribute('d')!;
  expect(d).to.match(/^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/);
});

it('maps full-range finite values to finite top, middle, and bottom points', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [-Number.MAX_VALUE, 0, Number.MAX_VALUE];
  await el.updateComplete;
  const points = (
    el as unknown as {
      points(): ReadonlyArray<readonly [number, number]>;
    }
  ).points();

  expect(points.length).to.equal(3);
  expect(points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).to.be.true;
  expect(points[0]![1]).to.be.closeTo(100, 0.001);
  expect(points[1]![1]).to.be.closeTo(50, 0.001);
  expect(points[2]![1]).to.be.closeTo(0, 0.001);
});

it('clamps bar height instead of going negative when a value is below an explicit min', async () => {
  const el = (await fixture(
    `<lr-sparkline mark="bar" min="3"></lr-sparkline>`,
  )) as LyraSparkline;
  el.values = [1, 5, 8];
  await el.updateComplete;
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
  expect(rects.length).to.equal(3);
  for (const rect of rects) {
    expect(Number(rect.getAttribute('height'))).to.be.at.least(0);
  }
});

it('clamps bar y/height instead of overflowing when a value is above an explicit max', async () => {
  const el = (await fixture(
    `<lr-sparkline mark="bar" max="3"></lr-sparkline>`,
  )) as LyraSparkline;
  el.values = [1, 5, 8];
  await el.updateComplete;
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
  expect(rects.length).to.equal(3);
  for (const rect of rects) {
    expect(Number(rect.getAttribute('y'))).to.be.at.least(0);
    expect(Number(rect.getAttribute('height'))).to.be.at.most(100);
  }
});

it('skips non-finite values instead of letting one bad sample truncate the path', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 3, NaN, 2, undefined as unknown as number, 5];
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]')!;
  const d = path.getAttribute('d')!;
  expect(d).not.to.contain('NaN');
  expect(d).not.to.contain('undefined');
  // 1, 3, 2, 5 survive (NaN and undefined dropped) -> one M + three L commands.
  const commands = d.match(/[ML][^ML]*/g)!;
  expect(commands.length).to.equal(4);
});

it('counts only rendered finite samples in its accessible summary', async () => {
  const el = (await fixture(html`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, Number.NaN, 2, Number.POSITIVE_INFINITY, 3];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal(
    'Trend of 3 values, last 3',
  );
});

it('uses the singular value noun for a one-sample summary', async () => {
  const el = (await fixture(html`<lr-sparkline .values=${[3]}></lr-sparkline>`)) as LyraSparkline;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Trend of 1 value, last 3');
});

it('synthesizes the same accessible summary for the data-string path as the values-array path', async () => {
  const el = (await fixture(html`<lr-sparkline data="1 2 3"></lr-sparkline>`)) as LyraSparkline;
  const svg = el.shadowRoot!.querySelector('svg')!;
  expect(svg.getAttribute('role')).to.equal('img');
  expect(svg.getAttribute('aria-label')).to.equal('Trend of 3 values, last 3');
});

it('formats the last value in aria-label instead of announcing raw float noise', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 2, 3.456789123];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal(
    'Trend of 3 values, last 3.46',
  );
});

it('announces the last finite value instead of literal "NaN" when the series ends on a non-finite sample', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 3, 2, NaN];
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')!;
  expect(label).not.to.contain('NaN');
  expect(label).to.equal('Trend of 3 values, last 2');
});

it('formats announced values with the effective locale', async () => {
  const el = (await fixture(`<lr-sparkline locale="de-DE"></lr-sparkline>`)) as LyraSparkline;
  el.values = [1000, 1234.5];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal(
    'Trend of 2 values, last 1.234,5',
  );
});

it('formats the full count and a small final value again after switching locale', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline locale="de-DE"
    .strings=${{ trendOf: '{count} / {value}' }} .values=${Array.from({ length: 1_234 }, () => 0.005)}></lr-sparkline>`);
  const name = () => el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label');
  expect(name()).to.equal('1.234 / 0,005');
  el.locale = 'en';
  await el.updateComplete;
  expect(name()).to.equal('1,234 / 0.005');
});

it('uses per-instance strings for the generated accessible name', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.strings = { trendOf: '{count} Punkte; zuletzt {value}' };
  el.values = [1, 2, 3];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal(
    '3 Punkte; zuletzt 3',
  );
});

it('does not throw on very large data arrays', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = Array.from({ length: 150000 }, (_, i) => i);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="line"]')).to.exist;
});

it('caps the number of bars rendered for very large data arrays', async () => {
  const el = (await fixture(`<lr-sparkline mark="bar"></lr-sparkline>`)) as LyraSparkline;
  el.values = Array.from({ length: 150000 }, (_, i) => i);
  await el.updateComplete;
  const count = el.shadowRoot!.querySelectorAll('[part="bar"]').length;
  expect(count).to.be.greaterThan(0);
  expect(count).to.be.at.most(500);
});

it('respects explicit min/max overrides for point placement', async () => {
  const auto = (await fixture(`<lr-sparkline mark="bar"></lr-sparkline>`)) as LyraSparkline;
  auto.values = [0, 10];
  await auto.updateComplete;
  const autoHeights = [...auto.shadowRoot!.querySelectorAll('[part="bar"]')].map((r) =>
    Number(r.getAttribute('height')),
  );
  expect(autoHeights[1]).to.be.closeTo(100, 0.5);

  const explicit = (await fixture(
    `<lr-sparkline mark="bar" min="0" max="100"></lr-sparkline>`,
  )) as LyraSparkline;
  explicit.values = [0, 10];
  await explicit.updateComplete;
  const explicitHeights = [...explicit.shadowRoot!.querySelectorAll('[part="bar"]')].map((r) =>
    Number(r.getAttribute('height')),
  );
  expect(explicitHeights[1]).to.be.closeTo(10, 0.5);
});

it('falls back to the auto-scanned data range when min/max attributes are unparsable, instead of a NaN path', async () => {
  const el = (await fixture(
    `<lr-sparkline min="not-a-number" max="not-a-number"></lr-sparkline>`,
  )) as LyraSparkline;
  el.values = [1, 5, 10];
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]')!;
  const d = path.getAttribute('d')!;
  expect(d).to.not.contain('NaN');
  // Same as the fully-auto case (min/max both invalid -> both fall back to the scanned 1..10 range).
  const auto = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  auto.values = [1, 5, 10];
  await auto.updateComplete;
  expect(d).to.equal(auto.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d'));
});

it('falls back to the auto-scanned data range when min/max are assigned NaN/Infinity directly as properties', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 5, 10];
  el.min = Number.NaN;
  el.max = Number.POSITIVE_INFINITY;
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]')!;
  const d = path.getAttribute('d')!;
  expect(d).to.not.contain('NaN');
  expect(d).to.not.contain('Infinity');
});

it('swaps a reversed explicit min/max pair instead of producing an inverted/NaN path', async () => {
  const el = (await fixture(`<lr-sparkline min="10" max="0"></lr-sparkline>`)) as LyraSparkline;
  el.values = [0, 5, 10];
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]')!;
  const d = path.getAttribute('d')!;
  expect(d).to.not.contain('NaN');

  // Swapping [10, 0] to [0, 10] reproduces the same plot as passing them in the right order.
  const normal = (await fixture(`<lr-sparkline min="0" max="10"></lr-sparkline>`)) as LyraSparkline;
  normal.values = [0, 5, 10];
  await normal.updateComplete;
  expect(d).to.equal(normal.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d'));
});

it('labels the empty state', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  await el.updateComplete;
  const svg = el.shadowRoot!.querySelector('svg')!;
  expect(svg.getAttribute('role')).to.equal('img');
  expect(svg.getAttribute('aria-label')).to.equal('No data');
});

it('is accessible', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [3, 1, 4, 1, 5];
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('caps the number of points built for a line chart with a huge values array', async () => {
  const values = Array.from({ length: 5000 }, (_, i) => i);
  const el = (await fixture(html`<lr-sparkline mark="line" .values=${values}></lr-sparkline>`)) as LyraSparkline;
  const path = el.shadowRoot!.querySelector('[part="line"]')!;
  const commandCount = (path.getAttribute('d')!.match(/[ML]/g) ?? []).length;
  expect(commandCount).to.be.at.most(500);
});

it('always includes the final sample when decimating', async () => {
  const values = Array.from({ length: 777 }, (_, i) => i);
  const el = (await fixture(html`<lr-sparkline mark="bar" .values=${values}></lr-sparkline>`)) as LyraSparkline;
  const barPath = el.shadowRoot!.querySelector<SVGPathElement>('path[part="bar"]')!;
  expect(barPath).to.exist;
  const subpaths = [...barPath.getAttribute('d')!.matchAll(/M(-?[\d.]+),(-?[\d.]+)h([\d.]+)V100h-?[\d.]+Z/gu)];
  expect(subpaths.length).to.be.greaterThan(64).and.at.most(500);
  const last = subpaths.at(-1)!;
  const barWidth = Number(last[3]);
  const x = Number(last[1]) + barWidth / 2;
  expect(x).to.be.closeTo(100, 1); // VIEW = 100, last point sits at the right edge
});

it('narrows bar width as bar count grows so bars do not overlap', async () => {
  const few = (await fixture(html`<lr-sparkline mark="bar" .values=${[1, 2, 3]}></lr-sparkline>`)) as LyraSparkline;
  const many = (await fixture(
    html`<lr-sparkline mark="bar" .values=${Array.from({ length: 60 }, (_, i) => i)}></lr-sparkline>`,
  )) as LyraSparkline;
  const fewWidth = Number(few.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('width'));
  const manyWidth = Number(many.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('width'));
  expect(manyWidth).to.be.lessThan(fewWidth);
});

it('scales against the full pre-decimation value range, not just whatever the sampled subset kept', async () => {
  const values = Array.from({ length: 600 }, () => 0);
  values[3] = 1000;
  const el = (await fixture(html`<lr-sparkline mark="bar" .values=${values}></lr-sparkline>`)) as LyraSparkline;
  const barPath = el.shadowRoot!.querySelector<SVGPathElement>('path[part="bar"]')!;
  const first = barPath.getAttribute('d')!.match(/M(-?[\d.]+),(-?[\d.]+)h([\d.]+)/u)!;
  const y = Number(first[2]);
  expect(y).to.be.closeTo(100, 1); // VIEW = 100; a 0 value against a real [0, 1000] range sits at the bottom
});

it('preserves exact dense bar coordinates across lengths, directions and sampled positions', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline mark="bar"></lr-sparkline>`);
  const path = () => el.shadowRoot!.querySelector('path[part="bar"]')?.getAttribute('d');
  for (const dir of ['ltr', 'rtl']) {
    el.dir = dir;
    for (const length of [250, 250, 65, 65, 250]) {
      el.values = Array.from({ length }, (_, i) => i % 2);
      await el.updateComplete;
      const width = Math.max(1, (100 / length) * 0.7);
      expect(path()).to.equal(el.values.map((value, i) => {
        const x = (i / (length - 1)) * 100;
        return `M${(dir === 'rtl' ? 100 - x : x) - width / 2},${value ? 0 : 100}h${width}V100h-${width}Z`;
      }).join(''));
    }
    // A flat series retains the first point in each of 249 buckets and the final point.
    el.values = new Array<number>(1001).fill(1);
    await el.updateComplete;
    expect(path()?.match(/M/gu)).to.have.length(250);
    expect(path()?.split('Z')[1]).to.equal(dir === 'rtl' ? 'M99,50h1V100h-1' : 'M0,50h1V100h-1');
  }
});

it('keeps a snapshot when a caller shifts its array past a repeated first value', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline min="0" max="10"></lr-sparkline>`);
  const line = () => el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d');
  const samples = [2, 1, 2, 3, 7];
  el.values = samples;
  await el.updateComplete;
  expect(line()).to.equal('M0,80 L25,90 L50,80 L75,70 L100,30');
  samples.splice(0, 2);
  samples.push(4, 9);
  const next = samples.slice();
  el.values = next;
  await el.updateComplete;
  expect(line()).to.equal('M0,80 L25,70 L50,30 L75,60 L100,10');
  next[2] = 5;
  el.requestUpdate();
  await el.updateComplete;
  expect(line()).to.equal('M0,80 L25,70 L50,50 L75,60 L100,10');
});

it('preserves moving-window paths through corrections, scale changes and mark changes', async () => {
  const live = await fixture<LyraSparkline>(html`<lr-sparkline min="0" max="10"></lr-sparkline>`);
  const text = await fixture<LyraSparkline>(html`<lr-sparkline min="0" max="10"></lr-sparkline>`);
  const paths = (chart: LyraSparkline) =>
    Array.from(chart.shadowRoot!.querySelectorAll('path'), path => path.getAttribute('d'));
  const compare = async () => {
    await Promise.all([live.updateComplete, text.updateComplete]);
    expect(paths(live)).to.deep.equal(paths(text));
  };
  for (const [tick, length] of [67, 67, 67, 65, 64, 65].entries()) {
    const values = Array.from({ length }, (_, i) => (i + tick) % 13 - 1);
    if (tick === 1) values[24] = 4.875;
    if (tick === 2) {
      for (const chart of [live, text]) {
        chart.dir = 'rtl';
        chart.max = 6;
      }
    }
    live.values = values;
    text.data = values.join(' ');
    for (const mark of ['line', 'bar', 'line'] as const) {
      live.mark = mark;
      text.mark = mark;
      await compare();
      if (mark === 'bar' && length === 64) {
        expect(live.shadowRoot!.querySelectorAll('rect[part="bar"]')).to.have.length(64);
      } else {
        expect(paths(live)).to.have.length(mark === 'bar' ? 1 : 2);
      }
    }
  }
  const mutable = new Float64Array(80).fill(1);
  live.values = mutable as unknown as readonly number[];
  await live.updateComplete;
  mutable.fill(5);
  live.values = Array.from(mutable);
  text.data = mutable.join(' ');
  await compare();
});

it('merges dense bar series (>64 samples) into one SVG path and accepts TypedArray inputs', async () => {
  const typed = new Float64Array(120);
  for (let i = 0; i < typed.length; i++) typed[i] = i;
  const el = (await fixture(html`<lr-sparkline mark="bar" .values=${typed as unknown as readonly number[]}></lr-sparkline>`)) as LyraSparkline;
  expect(el.shadowRoot!.querySelectorAll('rect[part="bar"]').length).to.equal(0);
  const path = el.shadowRoot!.querySelector<SVGPathElement>('path[part="bar"]')!;
  expect(path).to.exist;
  expect(path.getAttribute('d')!.match(/Z/gu)!.length).to.equal(120);
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.include('120');

  // Throwing getter and custom-prototype arrays fall back safely without throwing.
  const throwing = [1, 2, 3];
  Object.defineProperty(throwing, '1', { get() { throw new Error('boom'); } });
  el.mark = 'line';
  el.values = throwing;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="line"]')).to.exist;

  const inherited = new Array<number>(2);
  Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype) as object, { 0: 10, 1: 20 }));
  el.values = inherited;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);
});

it('lets a host aria-label outrank the label property, and falls back to label when the host carries none', async () => {
  // No test covered the conflict case before 10.0.0, so the inverted precedence passed both ways.
  const el = (await fixture(
    `<lr-sparkline label="Revenue" aria-label="Revenue over the last quarter"></lr-sparkline>`,
  )) as LyraSparkline;
  el.values = [1, 3, 2, 5];
  await el.updateComplete;
  const svg = el.shadowRoot!.querySelector('svg')!;
  expect(svg.getAttribute('aria-label'), 'host aria-label wins').to.equal(
    'Revenue over the last quarter',
  );

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(svg.getAttribute('aria-label'), 'label names it when the host carries none').to.equal(
    'Revenue',
  );
});

it('keeps two significant digits for a final value below one in the generated name', async () => {
  const el = (await fixture(`<lr-sparkline></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 0.000123456];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Trend of 2 values, last 0.00012');
  el.values = [1, -0.5678];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Trend of 2 values, last -0.57');
});

it('uses the generated name for a whitespace-only label or accessibleLabel', async () => {
  const el = (await fixture(html`<lr-sparkline label="   " .values=${[1, 3, 2, 5]}></lr-sparkline>`)) as LyraSparkline;
  el.accessibleLabel = '  ';
  await el.updateComplete;
  const name = el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label') ?? '';
  expect(name.trim()).to.not.equal('');
  expect(name).to.contain('4');
});

describe('.strings overrides (every localize() key)', () => {
  // Every key `<lr-sparkline>` localizes, each proven to reach the rendered DOM through a `.strings`
  // override. Markers are distinctive (not the production English) so a dropped override fails.
  const strings = {
    noData: 'EMPTY-MARKER',
    trendOf: 'TREND-MARKER {count} {value}',
    chartPreparedSummary: 'PREPARED-MARKER {validCount}/{invalidCount}/{displayedCount}',
    chartSummary: 'DOMAIN-MARKER {label} {count} {min} {max} {trend}',
    chartSummarySeparator: ' SEP-MARKER ',
    chartTrendIncreasing: 'UP-MARKER',
    chartTrendDecreasing: 'DOWN-MARKER',
    chartTrendFlat: 'FLAT-MARKER',
    chartPreparedUnavailable: 'UNAVAILABLE-MARKER',
  };
  const prepared = (ys: readonly number[]): LyraPreparedSeriesData => ({
    kind: 'series', revision: `r${ys.join()}`, getPoint: () => undefined, series: [{
      id: 's', label: 'Signal', counts: { sourceCount: ys.length + 1, validCount: ys.length, invalidCount: 1 },
      xDomain: ys.length ? { min: 0, max: 1 } : null, yDomain: ys.length ? { min: 0, max: 9 } : null,
      samples: ys.map((y, x) => ({ x, y, sourceIndex: x, breakBefore: x === 0 })),
    }],
  } as unknown as LyraPreparedSeriesData);
  const name = (el: LyraSparkline) => el.shadowRoot!.querySelector('svg')?.getAttribute('aria-label') ?? '';

  it('routes noData and trendOf to the accessible name', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .strings=${strings}></lr-sparkline>`);
    expect(name(el)).to.equal('EMPTY-MARKER');
    el.data = '1 2 3';
    await el.updateComplete;
    expect(name(el)).to.equal('TREND-MARKER 3 3');
  });

  it('routes the prepared summary, domain, separator and every trend word to the accessible name', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .strings=${strings}></lr-sparkline>`);
    for (const [ys, trend] of [[[0, 9], 'UP-MARKER'], [[9, 0], 'DOWN-MARKER'], [[4, 4], 'FLAT-MARKER']] as const) {
      el.preparedData = prepared(ys);
      await el.updateComplete;
      expect(name(el)).to.equal(`DOMAIN-MARKER Signal 2 0 9 ${trend} SEP-MARKER PREPARED-MARKER 2/1/2`);
    }
    el.preparedData = prepared([]);
    await el.updateComplete;
    expect(name(el)).to.equal('PREPARED-MARKER 0/1/0');
  });

  it('routes chartPreparedUnavailable to the status part and the assertive announcement', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .strings=${strings}></lr-sparkline>`);
    const valid = prepared([1, 2]);
    el.preparedData = { ...valid, series: [valid.series[0]!, { ...valid.series[0]!, id: 'other' }] };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="status"]')?.textContent).to.equal('UNAVAILABLE-MARKER');
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(sinkTexts('assertive')).to.include('UNAVAILABLE-MARKER');
  });
});

it('renders the gradient fill without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraSparkline;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(html`<lr-sparkline fill-style="gradient" data="1 3 2" label="Gradient"></lr-sparkline>`)) as LyraSparkline;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part~="fill"] path')!.getAttribute('fill')).to.match(/^url\(/);
});

it('normalizes reflected fill-style, curve, and trend attributes on removal and bogus tokens', async () => {
  const el = await fixture<LyraSparkline>(
    html`<lr-sparkline fill-style="gradient" curve="step" trend="positive" data="1 3 2"></lr-sparkline>`,
  );
  el.removeAttribute('fill-style');
  el.removeAttribute('curve');
  el.removeAttribute('trend');
  await el.updateComplete;
  expect(el.fillStyle).to.equal('solid');
  expect(el.curve).to.equal('linear');
  expect(el.trend).to.equal(undefined);

  el.setAttribute('fill-style', 'bogus');
  el.setAttribute('curve', 'bogus');
  el.setAttribute('trend', 'bogus');
  await el.updateComplete;
  expect(el.fillStyle).to.equal('solid');
  expect(el.getAttribute('fill-style')).to.equal('solid');
  expect(el.curve).to.equal('linear');
  expect(el.getAttribute('curve')).to.equal('linear');
  expect(el.trend).to.equal(undefined);
  expect(el.hasAttribute('trend')).to.equal(false);
});


it('falls back to the default fillStyle and curve for unknown values', async () => {
  const el = (await fixture(html`<lr-sparkline .data=${'1 2 3'}></lr-sparkline>`)) as LyraSparkline;
  el.values = [1, 3, 2];
  el.fillStyle = 'wavy' as never;
  el.curve = 'zigzag' as never;
  await el.updateComplete;
  expect([el.fillStyle, el.curve]).to.deep.equal(['solid', 'linear']);
  el.min = Number.NaN;
  el.max = Number.NaN;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.not.include('NaN');
});
