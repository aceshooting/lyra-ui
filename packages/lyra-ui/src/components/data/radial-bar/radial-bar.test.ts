import { expect, fixture, html } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraRadialBar, LyraRadialBarSegment } from './radial-bar.class.js';
import '../../lr-radial-bar.js';

const BROWSERS: LyraRadialBarSegment[] = [
  { label: 'Chrome', value: 275, max: 300 },
  { label: 'Safari', value: 200 },
  { label: 'Firefox', value: 150, variant: 'warning' },
];

function parts(el: LyraRadialBar, name: string): Element[] {
  return [...el.shadowRoot!.querySelectorAll(`[part~="${name}"]`)];
}

function part(el: LyraRadialBar, name: string): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
}

function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/[  \s]+/g, ' ').trim();
}

expectLocaleFallback('de-DE', ['chart', 'radialBarSegment']);

describe('<lr-radial-bar>', () => {
  it('discloses omitted segments even when no retained segment can be drawn', async () => {
    const el = await fixture<LyraRadialBar>(html`<lr-radial-bar></lr-radial-bar>`);
    const late = new Array<LyraRadialBarSegment>(10_001);
    const notice = () => el.shadowRoot!.querySelector('[role="note"]');
    late[10_000] = { label: 'Omitted', value: 2 };
    await captureDevWarnings(async () => {
      const populated = late.slice();
      populated[0] = { label: 'Shown', value: 1 };
      el.segments = populated;
      await el.updateComplete;
      expect(parts(el, 'arc').length).to.equal(1);
      expect(text(notice())).to.contain('Some chart data was omitted');

      el.strings = { chartInputLimit: 'CUSTOM_LIMIT' };
      el.segments = late;
      await el.updateComplete;
      expect(parts(el, 'empty').length).to.equal(1);
      expect(text(notice())).to.equal('CUSTOM_LIMIT');
    });

    el.segments = BROWSERS;
    await el.updateComplete;
    expect(notice() === null).to.equal(true);
  });

  it('formats legend values and maxima through valueFormatter, falling back when it throws', async () => {
    const formatter = (value: number) => {
      if (value === 150) throw new Error('formatter failed');
      return `${value} visits`;
    };
    const el = await fixture<LyraRadialBar>(
      html`<lr-radial-bar max="400" .segments=${BROWSERS} .valueFormatter=${formatter}></lr-radial-bar>`,
    );
    expect(parts(el, 'legend-item').map(text)).to.deep.equal([
      'Chrome: 275 visits of 300 visits',
      'Safari: 200 visits of 400 visits',
      'Firefox: 150 of 400 visits',
    ]);
  });

  it('draws one decorative ring per segment and reads as a labeled "label: value of max" list', async () => {
    const el = await fixture<LyraRadialBar>(
      html`<lr-radial-bar label="Visitors" max="400" .segments=${BROWSERS}></lr-radial-bar>`,
    );
    expect(part(el, 'chart')!.getAttribute('aria-hidden')).to.equal('true');
    expect(parts(el, 'track')).to.have.lengthOf(3);
    const list = part(el, 'legend')!;
    expect(list.getAttribute('role')).to.equal('list');
    expect(list.getAttribute('aria-label')).to.equal('Visitors');
    expect(parts(el, 'legend-item').map(text)).to.deep.equal([
      'Chrome: 275 of 300',
      'Safari: 200 of 400',
      'Firefox: 150 of 400',
    ]);
    // Each arc covers its share of a full circle; the segment max wins over the host max.
    expect(parts(el, 'arc').map((arc) => Number.parseFloat(arc.getAttribute('stroke-dasharray')!))).to.deep.equal([
      (275 / 300) * 100,
      50,
      37.5,
    ]);
    await expect(el).to.be.accessible();
  });

  it('keeps the list visually hidden until with-legend, then shows it with swatches', async () => {
    const el = await fixture<LyraRadialBar>(html`<lr-radial-bar .segments=${BROWSERS}></lr-radial-bar>`);
    const legend = part(el, 'legend')!;
    expect(legend.getBoundingClientRect().width).to.be.at.most(1);

    el.withLegend = true;
    await el.updateComplete;
    expect(el.hasAttribute('with-legend')).to.equal(true);
    expect(part(el, 'legend')!.getBoundingClientRect().width).to.be.greaterThan(20);
    expect(parts(el, 'legend-swatch').every((swatch) => swatch.getAttribute('aria-hidden') === 'true')).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('scales to the largest value without a max, clamps overflow and draws no arc for empty values', async () => {
    const el = await fixture<LyraRadialBar>(
      html`<lr-radial-bar
        .segments=${[
          { label: 'A', value: 50 },
          { label: 'B', value: 100 },
          { label: 'C', value: 0 },
          { label: 'D', value: Number.NaN },
          { label: 'E', value: 500, max: 100 },
        ]}
      ></lr-radial-bar>`,
    );
    expect(parts(el, 'track')).to.have.lengthOf(5);
    expect(parts(el, 'arc').map((arc) => arc.getAttribute('stroke-dasharray'))).to.deep.equal([
      '50 100',
      '100 100',
      '100 100',
    ]);
    expect(text(parts(el, 'legend-item')[3])).to.equal('D: No data');
  });

  it('colors arcs from the variant token or the categorical chart palette', async () => {
    const el = await fixture<LyraRadialBar>(html`<lr-radial-bar .segments=${BROWSERS}></lr-radial-bar>`);
    const arcs = parts(el, 'arc') as SVGElement[];
    expect(arcs[0]!.style.getPropertyValue('--_lr-radial-bar-color')).to.equal('var(--lr-color-chart-1)');
    expect(arcs[2]!.style.getPropertyValue('--_lr-radial-bar-color')).to.equal('var(--lr-color-warning-fill-loud)');
    expect(getComputedStyle(arcs[0]!).stroke).to.not.equal(getComputedStyle(arcs[2]!).stroke);
    expect(getComputedStyle(arcs[0]!).stroke).to.not.equal('none');
  });

  it('formats numbers in the effective locale and honors a .strings override', async () => {
    const el = await fixture<LyraRadialBar>(
      html`<lr-radial-bar lang="de-DE" .segments=${[{ label: 'Umsatz', value: 1250.5, max: 2000 }]}></lr-radial-bar>`,
    );
    expect(text(parts(el, 'legend-item')[0])).to.equal('Umsatz: 1.250,5 of 2.000');

    el.strings = { radialBarSegment: '{label} — {value} sur {max}' };
    await el.updateComplete;
    expect(text(parts(el, 'legend-item')[0])).to.equal('Umsatz — 1.250,5 sur 2.000');
  });

  it('names the list from a host aria-label first and renders a localized empty state', async () => {
    const el = await fixture<LyraRadialBar>(html`<lr-radial-bar label="Visitors" .segments=${BROWSERS}></lr-radial-bar>`);
    el.setAttribute('aria-label', 'Browsers');
    await el.updateComplete;
    expect(part(el, 'legend')!.getAttribute('aria-label')).to.equal('Browsers');

    el.segments = [];
    await el.updateComplete;
    expect(text(part(el, 'empty'))).to.equal('No data');
    expect(part(el, 'chart') === null).to.equal(true);
  });

  it('mirrors the sweep under RTL', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div dir="rtl"><lr-radial-bar .segments=${BROWSERS}></lr-radial-bar></div>`,
    );
    const el = wrapper.querySelector('lr-radial-bar') as LyraRadialBar;
    await el.updateComplete;
    expect(getComputedStyle(part(el, 'chart')!).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
  });

  it('stacks the legend under the drawing in a narrow and a shrink-to-fit allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: grid; place-items: center; inline-size: 320px">
      <lr-radial-bar with-legend .segments=${BROWSERS}></lr-radial-bar>
    </div>`);
    const el = wrapper.querySelector('lr-radial-bar') as LyraRadialBar;
    await el.updateComplete;
    expect(el.getBoundingClientRect().width).to.be.greaterThan(100);
    expect(getComputedStyle(part(el, 'base')!).flexDirection).to.equal('column');
  });

  it('animates arcs and stops under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = await fixture<LyraRadialBar>(html`<lr-radial-bar .segments=${BROWSERS}></lr-radial-bar>`);
      const arc = parts(el, 'arc')[0]!;
      expect(getComputedStyle(arc).transitionProperty).to.equal('stroke-dasharray');
      await setReducedMotion('reduce');
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      expect(getComputedStyle(arc).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('keeps tiny values legible, omits an opted-out list name and lets the host shrink', async () => {
    const el = await fixture<LyraRadialBar>(
      html`<lr-radial-bar aria-label="" .segments=${[{ label: 'Trace', value: 1e-20, max: 1 }]}></lr-radial-bar>`,
    );
    expect(text(part(el, 'legend-label'))).to.equal('Trace: 1E-20 of 1');
    expect(part(el, 'legend')!.hasAttribute('aria-label')).to.equal(false);
    expect(getComputedStyle(el).minInlineSize).to.equal('0px');
  });

  it('ignores non-number max assignments safely without throwing and falls back to the largest segment', async () => {
    const el = await fixture<LyraRadialBar>(
      html`<lr-radial-bar .segments=${[{ label: 'Alpha', value: 40 }, { label: 'Beta', value: 80 }]}></lr-radial-bar>`,
    );
    const throwingObject = {
      valueOf() {
        throw new Error('must not coerce');
      },
    };
    for (const invalid of [Symbol('max'), throwingObject, '200', true]) {
      Reflect.set(el, 'max', invalid);
      await el.updateComplete;
      expect(text(parts(el, 'legend-item')[0])).to.equal('Alpha: 40 of 80');
      expect(text(parts(el, 'legend-item')[1])).to.equal('Beta: 80 of 80');
    }
  });

  it('isolates caller tokens inside RTL legend sentences instead of wrapping the whole sentence in bdi', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-radial-bar
          with-legend
          .strings=${{ radialBarSegment: '{label}: {value} من {max}' }}
          .segments=${[{ label: 'Chrome', value: 275, max: 300 }]}
        ></lr-radial-bar>
      </div>
    `);
    const el = wrapper.querySelector('lr-radial-bar') as LyraRadialBar;
    await el.updateComplete;
    const label = part(el, 'legend-label')!;
    const bdis = [...label.querySelectorAll('bdi')].map((node) => node.textContent);
    expect(bdis).to.deep.equal(['Chrome', '275', '300']);
    expect(text(label)).to.equal('Chrome: 275 من 300');
  });
});
