import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-approval-queue.js';
import '../components/lr-box-plot.js';
import '../components/lr-chord.js';
import '../components/lr-choropleth.js';
import '../components/lr-command-palette.js';
import '../components/lr-data-grid.js';
import '../components/lr-lite-chart.js';
import '../components/lr-log-viewer.js';
import '../components/lr-sankey.js';
import '../components/lr-treemap.js';
import type { LyraApprovalQueue } from '../components/lr-approval-queue.js';
import type { LyraBoxPlot } from '../components/lr-box-plot.js';
import type { LyraChord } from '../components/lr-chord.js';
import type { LyraChoropleth } from '../components/lr-choropleth.js';
import type { LyraCommandPalette } from '../components/lr-command-palette.js';
import type { LyraDataGrid } from '../components/lr-data-grid.js';
import type { LyraLiteChart } from '../components/lr-lite-chart.js';
import type { LyraLogViewer } from '../components/lr-log-viewer.js';
import type { LyraSankey } from '../components/lr-sankey.js';
import type { LyraTreemap } from '../components/lr-treemap.js';

describe('reflected state and feature flags across component families', () => {
  it('reflects readonly on lr-approval-queue', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue></lr-approval-queue>`);
    expect(el.readonly).to.equal(false);
    expect(el.hasAttribute('readonly')).to.equal(false);

    el.readonly = true;
    await el.updateComplete;
    expect(el.hasAttribute('readonly')).to.equal(true);

    el.readonly = false;
    await el.updateComplete;
    expect(el.hasAttribute('readonly')).to.equal(false);
  });

  it('reflects loading on lr-chord, lr-choropleth, lr-sankey, lr-treemap, and lr-command-palette', async () => {
    const chord = await fixture<LyraChord>(html`<lr-chord></lr-chord>`);
    const choropleth = await fixture<LyraChoropleth>(html`<lr-choropleth></lr-choropleth>`);
    const sankey = await fixture<LyraSankey>(html`<lr-sankey></lr-sankey>`);
    const treemap = await fixture<LyraTreemap>(html`<lr-treemap></lr-treemap>`);
    const palette = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);

    for (const el of [chord, choropleth, sankey, treemap, palette]) {
      expect(el.loading).to.equal(false);
      expect(el.hasAttribute('loading')).to.equal(false);

      el.loading = true;
      await el.updateComplete;
      expect(el.hasAttribute('loading')).to.equal(true);

      el.loading = false;
      await el.updateComplete;
      expect(el.hasAttribute('loading')).to.equal(false);
    }
  });

  it('reflects hasNext on lr-data-grid using true-default semantics', async () => {
    const el = await fixture<LyraDataGrid>(html`<lr-data-grid label="Items"></lr-data-grid>`);
    expect(el.hasNext).to.equal(true);
    expect(el.hasAttribute('has-next')).to.equal(false);

    el.hasNext = false;
    await el.updateComplete;
    expect(el.getAttribute('has-next')).to.equal('false');

    el.hasNext = true;
    await el.updateComplete;
    expect(el.hasAttribute('has-next')).to.equal(false);
  });

  it('reflects withLegend on lr-box-plot', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot></lr-box-plot>`);
    expect(el.withLegend).to.equal(false);
    expect(el.hasAttribute('with-legend')).to.equal(false);

    el.withLegend = true;
    await el.updateComplete;
    expect(el.hasAttribute('with-legend')).to.equal(true);

    el.withLegend = false;
    await el.updateComplete;
    expect(el.hasAttribute('with-legend')).to.equal(false);
  });

  it('reflects withLegend and withoutTooltip on lr-lite-chart', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart></lr-lite-chart>`);
    expect(el.withLegend).to.equal(false);
    expect(el.hasAttribute('with-legend')).to.equal(false);
    expect(el.withoutTooltip).to.equal(false);
    expect(el.hasAttribute('without-tooltip')).to.equal(false);

    el.withLegend = true;
    el.withoutTooltip = true;
    await el.updateComplete;
    expect(el.hasAttribute('with-legend')).to.equal(true);
    expect(el.hasAttribute('without-tooltip')).to.equal(true);

    el.withLegend = false;
    el.withoutTooltip = false;
    await el.updateComplete;
    expect(el.hasAttribute('with-legend')).to.equal(false);
    expect(el.hasAttribute('without-tooltip')).to.equal(false);
  });

  it('reflects withoutCopy and withoutToolbar on lr-log-viewer', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer></lr-log-viewer>`);
    expect(el.withoutCopy).to.equal(false);
    expect(el.hasAttribute('without-copy')).to.equal(false);
    expect(el.withoutToolbar).to.equal(false);
    expect(el.hasAttribute('without-toolbar')).to.equal(false);

    el.withoutCopy = true;
    el.withoutToolbar = true;
    await el.updateComplete;
    expect(el.hasAttribute('without-copy')).to.equal(true);
    expect(el.hasAttribute('without-toolbar')).to.equal(true);

    el.withoutCopy = false;
    el.withoutToolbar = false;
    await el.updateComplete;
    expect(el.hasAttribute('without-copy')).to.equal(false);
    expect(el.hasAttribute('without-toolbar')).to.equal(false);
  });
});
