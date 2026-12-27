import { expect, fixture, html } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraCategoryBar, LyraCategoryBarValueFormatter } from './category-bar.class.js';
import '../../lr-category-bar.js';

function parts(el: LyraCategoryBar, name: string): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`)];
}

function part(el: LyraCategoryBar, name: string): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
}

function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/[  \s]+/g, ' ').trim();
}

/** Every rendered element's tag, attributes (style via its CSSOM serialization, which does not
 *  depend on whether the declaration arrived as attribute text or a property write) and leaf text,
 *  so two renders compare without Lit's per-render marker comments. */
function renderProjection(el: LyraCategoryBar): string[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('*')]
    .filter((node) => node.localName !== 'style')
    .map((node) => {
      const attributes = [...node.attributes]
        .map((attribute) => (attribute.name === 'style' ? `style=${node.style.cssText}` : `${attribute.name}=${attribute.value}`))
        .sort();
      return `${node.localName}[${attributes.join('|')}]${node.childElementCount === 0 ? text(node) : ''}`;
    });
}

expectLocaleFallback('de-DE', ['chart', 'categoryBarMarker']);

describe('<lr-category-bar>', () => {
  it('draws consecutive ranges and names the range the marker falls in, accessibly', async () => {
    const el = await fixture<LyraCategoryBar>(
      html`<lr-category-bar
        label="Credit score"
        marker="62"
        .values=${[40, 30, 30]}
        .variants=${['danger', 'warning', 'success']}
      ></lr-category-bar>`,
    );
    const base = part(el, 'base')!;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Credit score');
    const width = part(el, 'bar')!.getBoundingClientRect().width;
    const ranges = parts(el, 'range');
    [0.4, 0.3, 0.3].forEach((fraction, index) => {
      expect(ranges[index]!.getBoundingClientRect().width).to.be.closeTo(width * fraction, 0.05);
    });
    expect(part(el, 'marker')!.style.insetInlineStart).to.equal('62%');
    expect(text(part(el, 'description'))).to.equal('Marker: 62, range 40 to 70');
    expect(el.shadowRoot!.querySelector('.graphic')!.getAttribute('aria-hidden')).to.equal('true');
    await expect(el).to.be.accessible();
  });

  it('lists every range when there is no marker, skipping zero and invalid widths', async () => {
    const el = await fixture<LyraCategoryBar>(
      html`<lr-category-bar .values=${[10, 0, Number.NaN, -5, 15]}></lr-category-bar>`,
    );
    expect(part(el, 'marker') === null).to.equal(true);
    expect(parts(el, 'range')).to.have.lengthOf(2);
    expect(text(part(el, 'description'))).to.equal('0 to 10, 10 to 25');
  });

  it('assigns a marker on a boundary to the next range and pins an off-scale marker to the nearer end', async () => {
    const el = await fixture<LyraCategoryBar>(html`<lr-category-bar marker="40" .values=${[40, 30, 30]}></lr-category-bar>`);
    expect(text(part(el, 'description'))).to.equal('Marker: 40, range 40 to 70');

    el.marker = 140;
    await el.updateComplete;
    expect(part(el, 'marker')!.style.insetInlineStart).to.equal('100%');
    expect(text(part(el, 'description'))).to.equal('Marker: 140, range 70 to 100');

    el.marker = -3;
    await el.updateComplete;
    expect(part(el, 'marker')!.style.insetInlineStart).to.equal('0%');
    expect(text(part(el, 'description'))).to.equal('Marker: -3, range 0 to 40');

    el.setAttribute('marker', '');
    await el.updateComplete;
    expect(el.marker).to.equal(undefined);
    expect(part(el, 'marker') === null).to.equal(true);
  });

  it('shows boundary values with with-labels and colors ranges from variants or the chart palette', async () => {
    const el = await fixture<LyraCategoryBar>(
      html`<lr-category-bar with-labels .values=${[25, 25, 50]} .variants=${['success']}></lr-category-bar>`,
    );
    expect(parts(el, 'range-label').map(text)).to.deep.equal(['0', '25', '50', '100']);
    expect(part(el, 'labels')!.getAttribute('aria-hidden')).to.equal('true');
    const [first, second] = parts(el, 'range');
    expect(first!.style.getPropertyValue('--_lr-category-bar-color')).to.equal('var(--lr-color-success-fill-loud)');
    expect(second!.style.getPropertyValue('--_lr-category-bar-color')).to.equal('var(--lr-color-chart-2)');
    expect(getComputedStyle(first!).backgroundColor).to.not.equal(getComputedStyle(second!).backgroundColor);
    await expect(el).to.be.accessible();
  });

  it('formats numbers in the effective locale and honors a .strings override', async () => {
    const el = await fixture<LyraCategoryBar>(
      html`<lr-category-bar lang="de-DE" marker="1500.5" .values=${[1000, 1000]}></lr-category-bar>`,
    );
    expect(text(part(el, 'description'))).to.equal('Marker: 1.500,5, range 1.000 to 2.000');

    el.strings = { categoryBarMarker: 'Repère {value} ({start}–{end})' };
    await el.updateComplete;
    expect(text(part(el, 'description'))).to.equal('Repère 1.500,5 (1.000–2.000)');
  });

  it('names the group from a host aria-label first and renders a localized empty state', async () => {
    const el = await fixture<LyraCategoryBar>(html`<lr-category-bar label="Score" .values=${[1, 2]}></lr-category-bar>`);
    el.setAttribute('aria-label', 'Risk');
    await el.updateComplete;
    expect(part(el, 'base')!.getAttribute('aria-label')).to.equal('Risk');

    el.values = [0, Number.POSITIVE_INFINITY];
    await el.updateComplete;
    expect(text(part(el, 'empty'))).to.equal('No data');
    expect(part(el, 'bar') === null).to.equal(true);
  });

  it('places the marker from the inline start under RTL', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div dir="rtl" style="inline-size: 400px"><lr-category-bar marker="25" .values=${[50, 50]}></lr-category-bar></div>`,
    );
    const el = wrapper.querySelector('lr-category-bar') as LyraCategoryBar;
    await el.updateComplete;
    const bar = part(el, 'bar')!.getBoundingClientRect();
    const marker = part(el, 'marker')!.getBoundingClientRect();
    const center = marker.left + marker.width / 2;
    expect(Math.abs(center - (bar.right - bar.width * 0.25))).to.be.lessThan(2);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    for (const value of [80, 80.5]) {
      it(`aligns the narrow range and marker at ${value} under ${dir}`, async () => {
        const wrapper = await fixture<HTMLDivElement>(html`<div dir=${dir} style="inline-size: 320px">
          <lr-category-bar .marker=${value} .values=${[80, 0, ...Array<number>(20).fill(1)]}></lr-category-bar>
        </div>`);
        const el = wrapper.querySelector('lr-category-bar')!;
        await el.updateComplete;
        const bar = part(el, 'bar')!.getBoundingClientRect();
        const ranges = parts(el, 'range');
        expect(ranges).to.have.lengthOf(21);
        const inlineDistance = (x: number) => dir === 'rtl' ? bar.right - x : x - bar.left;
        const marker = part(el, 'marker')!.getBoundingClientRect();
        const center = inlineDistance(marker.left + marker.width / 2);
        const narrow = ranges[1]!.getBoundingClientRect();
        const start = inlineDistance(dir === 'rtl' ? narrow.right : narrow.left);
        expect(start).to.be.closeTo(bar.width * 0.8, 0.1);
        expect(narrow.width).to.be.closeTo(bar.width * 0.01, 0.1);
        expect(center - start).to.be.closeTo(bar.width * ((value - 80) / 100), 0.1);
        expect(text(part(el, 'description'))).to.equal(`Marker: ${value}, range 80 to 81`);
        el.style.setProperty('--lr-border-width-thin', '8px');
        el.style.setProperty('--lr-color-surface', 'rgb(1, 2, 3)');
        const divider = getComputedStyle(ranges[1]!, '::before');
        expect(divider.backgroundColor).to.equal('rgb(1, 2, 3)');
        expect(Number.parseFloat(divider.width)).to.be.closeTo(narrow.width / 4, 0.05);
        expect(ranges[1]!.getBoundingClientRect().left).to.equal(narrow.left);
        expect(ranges[1]!.getBoundingClientRect().width).to.equal(narrow.width);
      });
    }
  }

  it('keeps the divider and marker aligned under forced colors', async () => {
    await setForcedColors('active');
    try {
      const el = await fixture<LyraCategoryBar>(html`<lr-category-bar
        marker="80" .values=${[80, 1, 19]} style="inline-size: 320px"
      ></lr-category-bar>`);
      const bar = part(el, 'bar')!;
      const range = parts(el, 'range')[1]!;
      const marker = part(el, 'marker')!.getBoundingClientRect();
      expect(range.getBoundingClientRect().left).to.be.closeTo(marker.left + marker.width / 2, 0.05);
      expect(getComputedStyle(bar).outlineStyle).to.equal('solid');
      expect(getComputedStyle(range, '::before').backgroundColor).to.equal(getComputedStyle(bar).outlineColor);
      expect(getComputedStyle(range, '::before').backgroundColor).to.not.equal(getComputedStyle(range).backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });

  it('keeps a usable size in a shrink-to-fit allocation and hides inner boundary values when narrow', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: grid; place-items: center; inline-size: 320px">
      <lr-category-bar with-labels .values=${[10, 20, 30, 40]}></lr-category-bar>
    </div>`);
    const el = wrapper.querySelector('lr-category-bar') as LyraCategoryBar;
    await el.updateComplete;
    expect(el.getBoundingClientRect().width).to.be.greaterThan(100);
    const labels = parts(el, 'range-label');
    expect(getComputedStyle(labels[0]!).visibility).to.equal('visible');
    expect(getComputedStyle(labels[1]!).visibility).to.equal('hidden');
    expect(getComputedStyle(labels[labels.length - 1]!).visibility).to.equal('visible');
  });

  it('animates the marker and stops under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = await fixture<LyraCategoryBar>(html`<lr-category-bar marker="5" .values=${[10]}></lr-category-bar>`);
      const marker = part(el, 'marker')!;
      expect(getComputedStyle(marker).transitionProperty).to.equal('inset-inline-start');
      await setReducedMotion('reduce');
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      expect(getComputedStyle(marker).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  describe('valueFormatter', () => {
    const hm = (hours: number): string => `${Math.floor(hours)}:${String(Math.round((hours % 1) * 60)).padStart(2, '0')}`;

    it('formats scale labels and the accessible description, and unset keeps the locale format', async () => {
      const el = await fixture<LyraCategoryBar>(
        html`<lr-category-bar marker="10.5667" with-labels .values=${[8, 4]}></lr-category-bar>`,
      );
      const before = renderProjection(el);
      const plainDescription = text(part(el, 'description'));
      el.valueFormatter = hm;
      await el.updateComplete;
      expect(parts(el, 'range-label').map(text)).to.deep.equal(['0:00', '8:00', '12:00']);
      expect(text(part(el, 'description'))).to.contain('10:34');
      expect(text(part(el, 'description'))).to.not.equal(plainDescription);
      el.valueFormatter = undefined;
      await el.updateComplete;
      expect(renderProjection(el)).to.deep.equal(before);
    });

    it('formats the range list description when there is no marker', async () => {
      const el = await fixture<LyraCategoryBar>(html`<lr-category-bar .values=${[8, 4]} .valueFormatter=${hm}></lr-category-bar>`);
      expect(text(part(el, 'description'))).to.contain('8:00').and.to.contain('12:00');
    });

    it('distinguishes range endpoints from ticks and a marker at a shared boundary', async () => {
      const format: LyraCategoryBarValueFormatter = (value, role) => role === 'end' ? `end ${value - 1}` : `${role} ${value}`;
      const el = await fixture<LyraCategoryBar>(html`
        <lr-category-bar with-labels .values=${[8, 0, 4]} .valueFormatter=${format}></lr-category-bar>
      `);
      expect(parts(el, 'range-label').map(text)).to.deep.equal(['tick 0', 'tick 8', 'tick 12']);
      expect(text(part(el, 'description'))).to.contain('start 0').and.to.contain('end 7');
      expect(text(part(el, 'description'))).to.contain('start 8').and.to.contain('end 11');
      el.marker = 8;
      await el.updateComplete;
      const description = text(part(el, 'description'));
      expect(description).to.contain('marker 8').and.to.contain('start 8').and.to.contain('end 11');
      expect(description).not.to.contain('end 7');
    });

    it('falls back to the locale format when the formatter throws or returns a non-string', async () => {
      const el = await fixture<LyraCategoryBar>(html`<lr-category-bar with-labels .values=${[10, 20]}></lr-category-bar>`);
      const expected = parts(el, 'range-label').map(text);
      el.valueFormatter = () => {
        throw new Error('boom');
      };
      await el.updateComplete;
      expect(parts(el, 'range-label').map(text)).to.deep.equal(expected);
      el.valueFormatter = (() => 5) as unknown as (value: number) => string;
      await el.updateComplete;
      expect(parts(el, 'range-label').map(text)).to.deep.equal(expected);
    });
  });
});

it('keeps both endpoint values readable when the first range is a sliver', async () => {
  for (const dir of ['ltr', 'rtl']) {
    const el = await fixture<LyraCategoryBar>(html`
      <lr-category-bar dir=${dir} style="inline-size:200px" with-labels .values=${[1, 999]}></lr-category-bar>
    `);
    const labels = parts(el, 'range-label');
    const start = labels[0]!;
    const end = labels[labels.length - 1]!;
    expect(start.scrollWidth, dir).to.be.at.most(start.clientWidth + 1);
    expect(end.scrollWidth, dir).to.be.at.most(end.clientWidth + 1);
    const a = start.getBoundingClientRect();
    const b = end.getBoundingClientRect();
    expect(dir === 'ltr' ? a.right <= b.left + 1 : b.right <= a.left + 1).to.equal(true);
  }
});

it('marks a clipped boundary number in a wide bar', async () => {
  const el = await fixture<LyraCategoryBar>(html`<lr-category-bar with-labels style="inline-size:640px"
    .values=${[1000, 3, 1000]}></lr-category-bar>`);
  const boundary = parts(el, 'range-label')[1]!;
  expect(boundary.scrollWidth).to.be.above(boundary.clientWidth);
  expect(getComputedStyle(boundary).textOverflow).to.equal('ellipsis');
});

it('uses absolute values for named comparisons, ticks and descriptions on a shifted scale', async () => {
  const markers = [{ value: -25, label: 'Estimate' }, { value: -5, label: 'Measured', variant: 'warning' }];
  const el = await fixture<LyraCategoryBar>(html`<lr-category-bar min="-40" marker="-50" dir="rtl" with-labels
    .values=${[10, 10, 10]} .markers=${markers}
    .valueFormatter=${(value: number, role?: string) => `${role} ${value}`}></lr-category-bar>`);
  expect(parts(el, 'range-label').map(text)).to.deep.equal(['tick -40', 'tick -30', 'tick -20', 'tick -10']);
  const points = parts(el, 'marker');
  expect(points.map(point => point.style.insetInlineStart)).to.deep.equal(['0%', '50%', '100%']);
  expect(points[0]!.getBoundingClientRect().left).to.be.greaterThan(points[2]!.getBoundingClientRect().left);
  const description = text(part(el, 'description'));
  expect(description).to.include('Marker: marker -50, range start -40 to end -30');
  expect(description).to.include('Estimate: Marker: marker -25, range start -30 to end -20');
  expect(description).to.include('Measured: Marker: marker -5, range start -20 to end -10');
  expect(text(part(el, 'marker-legend'))).to.include('Measured: marker -5');
  expect(getComputedStyle(points[1]!).backgroundColor).not.to.equal(getComputedStyle(points[2]!).backgroundColor);
  markers[0]!.value = -39;
  el.label = 'Range';
  await el.updateComplete;
  expect(parts(el, 'marker')[1]!.style.insetInlineStart).to.equal('50%');
});

it('ignores malformed comparison markers and restores a blank or invalid scale origin to zero', async () => {
  const el = await fixture<LyraCategoryBar>(html`<lr-category-bar min="" marker="5" with-labels .values=${[10]}
    .markers=${[null, { value: NaN, label: 'Missing' }, { value: 8, label: ' ' }]}></lr-category-bar>`);
  for (const origin of [el.min, Number.POSITIVE_INFINITY]) {
    el.min = origin;
    await el.updateComplete;
    expect(parts(el, 'marker').length).to.equal(1);
    expect(part(el, 'marker-legend') === null).to.equal(true);
    expect(parts(el, 'range-label').map(text)).to.deep.equal(['0', '10']);
    expect(text(part(el, 'description'))).to.equal('Marker: 5, range 0 to 10');
  }
});

it('shrinks inside a narrow flex row instead of overflowing it', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="display: flex; inline-size: 120px">
    <lr-category-bar .values=${[1, 2]}></lr-category-bar></div>`);
  const el = wrapper.querySelector<LyraCategoryBar>('lr-category-bar')!;
  await el.updateComplete;
  expect(el.getBoundingClientRect().width).to.be.at.most(120.5);
});

it('keeps the scale-end value clear of a narrow trailing range label', async () => {
  for (const dir of ['ltr', 'rtl']) {
    const el = await fixture<LyraCategoryBar>(html`<lr-category-bar dir=${dir} with-labels style="inline-size: 520px"
      .values=${[95, 5]}></lr-category-bar>`);
    const labels = parts(el, 'range-label');
    const trailing = labels[labels.length - 2]!.getBoundingClientRect();
    const endLabel = labels[labels.length - 1]!;
    const end = endLabel.getBoundingClientRect();
    const row = part(el, 'labels')!.getBoundingClientRect();
    const overlap = dir === 'ltr' ? trailing.right - end.left : end.right - trailing.left;
    expect(overlap, dir).to.be.at.most(0.5);
    expect(dir === 'ltr' ? end.right <= row.right + 0.5 : end.left >= row.left - 0.5, dir).to.equal(true);
    expect(endLabel.scrollWidth, dir).to.be.at.most(endLabel.clientWidth + 1);
  }
});

it('keeps the labelled group around the empty state', async () => {
  const el = await fixture<LyraCategoryBar>(html`<lr-category-bar label="Score"></lr-category-bar>`);
  const base = part(el, 'base')!;
  expect([base.getAttribute('role'), base.getAttribute('aria-label'), text(part(el, 'empty'))])
    .to.deep.equal(['group', 'Score', 'No data']);
  await expect(el).to.be.accessible();
});

it('keeps the comparison marker legend swatch visible under forced colors', async () => {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const el = await fixture<LyraCategoryBar>(html`<lr-category-bar .values=${[40, 60]}
      .markers=${[{ value: 50, label: 'Target', variant: 'warning' }]}></lr-category-bar>`);
    const swatch = el.shadowRoot!.querySelector<HTMLElement>('.legend-item i')!;
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'Highlight';
    probe.style.color = 'CanvasText';
    el.parentElement!.append(probe);
    try {
      const swatchStyle = getComputedStyle(swatch);
      const probeStyle = getComputedStyle(probe);
      expect(swatchStyle.backgroundColor).to.equal(probeStyle.backgroundColor);
      expect(swatchStyle.borderTopStyle).to.equal('solid');
      expect(swatchStyle.borderTopColor).to.equal(probeStyle.color);
    } finally {
      probe.remove();
    }
  } finally {
    await setForcedColors('none');
  }
});

it('treats blank strings and booleans assigned to marker as unset, accepts numeric strings, and normalizes negative zero', async () => {
  const el = await fixture<LyraCategoryBar>(html`<lr-category-bar .values=${[40, 30, 30]}></lr-category-bar>`);
  for (const unset of ['', '   ', false, true, null, undefined, 'abc', Number.NaN, Number.POSITIVE_INFINITY]) {
    el.marker = unset as unknown as number;
    await el.updateComplete;
    expect(part(el, 'marker') === null, `unset marker for ${String(unset)}`).to.equal(true);
    expect(text(part(el, 'description'))).to.equal('0 to 40, 40 to 70, 70 to 100');
  }

  el.marker = ' 62 ' as unknown as number;
  await el.updateComplete;
  expect(part(el, 'marker')!.style.insetInlineStart).to.equal('62%');
  expect(text(part(el, 'description'))).to.equal('Marker: 62, range 40 to 70');

  for (const zero of [-0, '-0', '  -0  ']) {
    const markerArgs: number[] = [];
    el.valueFormatter = (value, role) => {
      if (role === 'marker') markerArgs.push(value);
      return Object.is(value, -0) ? 'negative-zero' : String(value);
    };
    el.marker = zero as unknown as number;
    await el.updateComplete;
    expect(part(el, 'marker')!.style.insetInlineStart).to.equal('0%');
    expect(markerArgs.length).to.be.greaterThan(0);
    expect(markerArgs.every((value) => Object.is(value, 0))).to.equal(true);
    expect(text(part(el, 'description'))).to.equal('Marker: 0, range 0 to 40');

    el.valueFormatter = undefined;
    await el.updateComplete;
    expect(text(part(el, 'description'))).to.equal('Marker: 0, range 0 to 40');
  }
});

it('reflects without-legend and omits marker-legend while keeping marker ticks and description intact', async () => {
  const el = await fixture<LyraCategoryBar>(html`<lr-category-bar
    .values=${[40, 60]}
    .markers=${[{ label: 'Target', value: 55 }]}
  ></lr-category-bar>`);
  await el.updateComplete;
  expect(el.withoutLegend).to.equal(false);
  expect(el.hasAttribute('without-legend')).to.equal(false);
  expect(part(el, 'marker-legend') !== null).to.equal(true);

  el.withoutLegend = true;
  await el.updateComplete;
  expect(el.hasAttribute('without-legend')).to.equal(true);
  expect(part(el, 'marker-legend') === null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="marker"]').length).to.equal(1);
  expect(text(part(el, 'description'))).to.include('Target');

  el.withoutLegend = false;
  await el.updateComplete;
  expect(el.hasAttribute('without-legend')).to.equal(false);
  expect(part(el, 'marker-legend') !== null).to.equal(true);
});

it('shows the values of both scale ends in a wide bar when their range is a sliver', async () => {
  for (const dir of ['ltr', 'rtl']) {
    for (const values of [[1, 999], [999, 1], [1, 500, 499], [499, 500, 1], [1, 400, 400, 199], [1, 998, 1]]) {
      const el = await fixture<LyraCategoryBar>(html`<lr-category-bar dir=${dir} style="inline-size:600px" with-labels
        .values=${values}></lr-category-bar>`);
      const message = `${dir} ${values.join(',')}`;
      const labels = parts(el, 'range-label');
      const row = part(el, 'labels')!.getBoundingClientRect();
      const span = (node: Element) => {
        const rect = node.getBoundingClientRect();
        return dir === 'ltr' ? [rect.left - row.left, rect.right - row.left] : [row.right - rect.right, row.right - rect.left];
      };
      expect(labels.map(text), message).to.deep.equal([...values.map((_, index) =>
        String(values.slice(0, index).reduce((sum, value) => sum + value, 0))), '1,000']);
      for (const end of [labels[0]!, labels[labels.length - 1]!]) {
        const content = document.createRange();
        content.selectNodeContents(end);
        const [start, stop] = span(end);
        expect(content.getBoundingClientRect().width, message).to.be.greaterThan(4);
        expect(stop! - start! + 0.5, message).to.be.at.least(content.getBoundingClientRect().width);
      }
      for (let index = 1; index < labels.length; index += 1) {
        expect(span(labels[index]!)[0], `${message}: label ${index}`).to.be.at.least(span(labels[index - 1]!)[1]! - 0.5);
      }
      expect(span(labels[labels.length - 1]!)[1], message).to.be.at.most(600.5);
    }
  }
});

it('keeps the later boundary values in place beside a widened first value', async () => {
  const el = await fixture<LyraCategoryBar>(html`<lr-category-bar style="inline-size:600px" with-labels
    .values=${[1, 399, 300, 300]}></lr-category-bar>`);
  const left = part(el, 'labels')!.getBoundingClientRect().left;
  const labels = parts(el, 'range-label');
  expect(labels[2]!.getBoundingClientRect().left - left).to.be.closeTo(240, 1);
  expect(labels[3]!.getBoundingClientRect().left - left).to.be.closeTo(420, 1);
});
