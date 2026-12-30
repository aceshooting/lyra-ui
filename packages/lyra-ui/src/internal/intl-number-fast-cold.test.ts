import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-progress-bar.js';
import '../components/lr-progress-ring.js';
import '../components/lr-slider.js';
import '../components/lr-lite-chart.js';
import type { LyraProgressBar } from '../components/overlays/progress/progress-bar.class.js';
import type { LyraProgressRing } from '../components/overlays/progress/progress-ring.class.js';
import type { LyraSlider } from '../components/forms/slider/slider.class.js';
import type { LyraLiteChart } from '../components/charts/chart/lite-chart.class.js';
import { ChartText } from '../components/charts/chart/chart-text.js';
import type { ChartHost } from '../components/charts/chart/chart-host.js';
import type { ChartModel } from '../components/charts/chart/chart-model.js';

async function withNumberFormatSpy<T>(run: () => Promise<T> | T): Promise<{ result: T; constructions: number; calls: string[] }> {
  const RealNumberFormat = Intl.NumberFormat;
  const calls: string[] = [];
  Intl.NumberFormat = new Proxy(RealNumberFormat, {
    construct(target, args, newTarget) {
      calls.push(`${JSON.stringify(args)} @ ${new Error().stack?.split('\n').slice(1, 5).join(' <- ') ?? ''}`);
      return Reflect.construct(target, args, newTarget) as Intl.NumberFormat;
    },
  });
  try {
    const result = await run();
    return { result, constructions: calls.length, calls };
  } finally {
    Intl.NumberFormat = RealNumberFormat;
  }
}

describe('Intl.NumberFormat cold-start fast path guards', () => {
  it('mounts <lr-progress-bar> and <lr-progress-ring> for English integer percents without constructing Intl.NumberFormat', async () => {
    const { result, constructions } = await withNumberFormatSpy(async () => {
      const bar = await fixture<LyraProgressBar>(
        html`<lr-progress-bar value="42" with-value lang="en"></lr-progress-bar>`,
      );
      const driftBar = await fixture<LyraProgressBar>(
        html`<lr-progress-bar value="29" with-value lang="en-GB"></lr-progress-bar>`,
      );
      const ring = await fixture<LyraProgressRing>(
        html`<lr-progress-ring value="75" with-value lang="en-AU"></lr-progress-ring>`,
      );
      return { bar, driftBar, ring };
    });

    expect(constructions).to.equal(0);
    expect(result.bar.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).to.equal('42%');
    expect(result.bar.shadowRoot?.querySelector('[part="label"]')?.textContent?.trim()).to.equal('42%');
    expect(result.driftBar.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).to.equal('29%');
    expect(result.ring.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).to.equal('75%');
  });

  it('mounts <lr-slider> for an integer below 1000 without constructing Intl.NumberFormat', async () => {
    const { result: slider, constructions } = await withNumberFormatSpy(async () =>
      fixture<LyraSlider>(html`<lr-slider value="50" lang="en-US"></lr-slider>`),
    );

    expect(constructions).to.equal(0);
    expect(slider.shadowRoot?.querySelector('[role="slider"]')?.getAttribute('aria-valuetext')).to.equal('50');
  });

  it('formats ChartText.formatSummaryValue integers below 1000 without constructing Intl.NumberFormat', async () => {
    const chartText = new ChartText(
      {} as ChartHost,
      { view: { locale: () => 'en-CA' } } as unknown as ChartModel,
      () => undefined,
    );
    const { result, constructions } = await withNumberFormatSpy(() => [
      chartText.formatSummaryValue(0),
      chartText.formatSummaryValue(42),
      chartText.formatSummaryValue(999),
    ]);

    expect(constructions).to.equal(0);
    expect(result).to.deep.equal(['0', '42', '999']);
  });

  it('mounts <lr-lite-chart> bar, line, and scatter charts with integer values below 1000 without constructing Intl.NumberFormat', async () => {
    const { result, constructions, calls } = await withNumberFormatSpy(async () => {
      const bar = await fixture<LyraLiteChart>(html`<lr-lite-chart
        type="bar"
        lang="en-NZ"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${[{ label: 'Units', data: [10, 40, 25, 80] }]}
      ></lr-lite-chart>`);

      const line = await fixture<LyraLiteChart>(html`<lr-lite-chart
        type="line"
        lang="en-IE"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${[{ label: 'Units', data: [5, 20, 60, 100] }]}
      ></lr-lite-chart>`);

      const scatter = await fixture<LyraLiteChart>(html`<lr-lite-chart
        type="scatter"
        lang="en-SG"
        .datasets=${[{ label: 'Pts', data: [], points: [{ x: 10, y: 40 }, { x: 50, y: 80 }] }]}
      ></lr-lite-chart>`);
      await waitUntil(() => (scatter.shadowRoot?.querySelectorAll('[part="point"]').length ?? 0) === 2);

      return { bar, line, scatter };
    });

    expect(constructions, calls.join('\n')).to.equal(0);
    const barTicks = [...(result.bar.shadowRoot?.querySelectorAll('[part="axis-label"]') ?? [])]
      .map((node) => node.textContent?.trim() ?? '');
    expect(barTicks).to.include('0');
    expect(barTicks).to.include('80');
    const scatterTicks = [...(result.scatter.shadowRoot?.querySelectorAll('[part="axis-label"]') ?? [])]
      .map((node) => node.textContent?.trim() ?? '');
    expect(scatterTicks).to.include('10');
    expect(scatterTicks).to.include('80');
  });

  it('preserves Intl.NumberFormat fallback for non-fast locales, Unicode extensions, and values >= 1000', async () => {
    const frBar = await fixture<LyraProgressBar>(
      html`<lr-progress-bar value="42" with-value label="Progression" lang="fr"></lr-progress-bar>`,
    );
    expect(frBar.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).to.equal(
      new Intl.NumberFormat('fr', { style: 'percent', maximumFractionDigits: 0 }).format(0.42),
    );

    const enDeBar = await fixture<LyraProgressBar>(
      html`<lr-progress-bar value="42" with-value label="Progress" lang="en-DE"></lr-progress-bar>`,
    );
    expect(enDeBar.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).to.equal(
      new Intl.NumberFormat('en-DE', { style: 'percent', maximumFractionDigits: 0 }).format(0.42),
    );

    const arabSlider = await fixture<LyraSlider>(
      html`<lr-slider value="50" label="Level" lang="en-u-nu-arab"></lr-slider>`,
    );
    expect(arabSlider.shadowRoot?.querySelector('[role="slider"]')?.getAttribute('aria-valuetext')).to.equal(
      new Intl.NumberFormat('en-u-nu-arab', { maximumFractionDigits: 20 }).format(50),
    );

    const arEgSlider = await fixture<LyraSlider>(
      html`<lr-slider value="50" label="Level" lang="ar-EG" .strings=${{ rangeStart: 'Start', rangeEnd: 'End' }}></lr-slider>`,
    );
    expect(arEgSlider.shadowRoot?.querySelector('[role="slider"]')?.getAttribute('aria-valuetext')).to.equal(
      new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 20 }).format(50),
    );

    const largeSlider = await fixture<LyraSlider>(
      html`<lr-slider min="0" max="2000" value="1250" label="Level" lang="en-US"></lr-slider>`,
    );
    expect(largeSlider.shadowRoot?.querySelector('[role="slider"]')?.getAttribute('aria-valuetext')).to.equal(
      new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 }).format(1250),
    );
  });
});
