import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-stat.js';
import type { LyraStat } from './stat.class.js';

describe('lr-stat prose typography, value decoration, and breakdown row wrapping', () => {
  it('themes prose value typography tokens while preserving unset defaults', async () => {
    const baseline = await fixture<LyraStat>(html`
      <lr-stat prose label="Status" value="Waiting for telemetry"></lr-stat>
    `);
    const baseStyle = getComputedStyle(baseline.shadowRoot!.querySelector('[part="value"]')!);

    const themed = await fixture<LyraStat>(html`
      <lr-stat
        prose
        label="Status"
        value="Waiting for telemetry"
        style="
          --lr-stat-prose-value-font-size: 18px;
          --lr-stat-prose-value-font-weight: 600;
          --lr-stat-prose-value-font-family: monospace;
          --lr-stat-prose-value-line-height: 26px;
          --lr-stat-prose-value-color: rgb(15, 25, 35);
        "
      ></lr-stat>
    `);
    const style = getComputedStyle(themed.shadowRoot!.querySelector('[part="value"]')!);
    expect(style.fontSize).to.equal('18px');
    expect(style.fontWeight).to.equal('600');
    expect(style.fontFamily).to.include('monospace');
    expect(style.lineHeight).to.equal('26px');
    expect(style.color).to.equal('rgb(15, 25, 35)');
    expect(baseStyle.fontSize).to.not.equal('18px');
    expect(baseStyle.color).to.not.equal('rgb(15, 25, 35)');
  });

  it('applies --lr-stat-value-text-decoration while keeping default none when unset', async () => {
    const baseline = await fixture<LyraStat>(html`<lr-stat label="Total" value="42"></lr-stat>`);
    expect(getComputedStyle(baseline.shadowRoot!.querySelector('[part="value"]')!).textDecorationLine).to.equal('none');

    const decorated = await fixture<LyraStat>(html`
      <lr-stat label="Total" value="42" style="--lr-stat-value-text-decoration: underline dotted"></lr-stat>
    `);
    const style = getComputedStyle(decorated.shadowRoot!.querySelector('[part="value"]')!);
    expect(style.textDecorationLine).to.equal('underline');
    expect(style.textDecorationStyle).to.equal('dotted');
  });

  it('supports row-wrap modes (wrap, nowrap, stack) and row-wrapping custom properties', async () => {
    const rows = [
      { label: 'Very long breakdown label for wrapping verification', value: '12,345 ms', exactValue: '12,345.67 ms' },
    ];
    const stat = await fixture<LyraStat>(html`
      <lr-stat style="inline-size: 180px" label="Latency" value="12s" .rows=${rows}></lr-stat>
    `);
    expect(stat.rowWrap).to.equal('wrap');
    expect(stat.getAttribute('row-wrap')).to.equal('wrap');
    const row = stat.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    const rowLabel = stat.shadowRoot!.querySelector<HTMLElement>('[part="row-label"]')!;
    const rowValue = stat.shadowRoot!.querySelector<HTMLElement>('[part="row-value"]')!;
    expect(getComputedStyle(row).flexWrap).to.equal('wrap');
    expect(getComputedStyle(rowLabel).whiteSpace).to.equal('normal');

    stat.rowWrap = 'nowrap';
    await stat.updateComplete;
    expect(stat.getAttribute('row-wrap')).to.equal('nowrap');
    expect(getComputedStyle(row).flexWrap).to.equal('nowrap');
    expect(getComputedStyle(rowLabel).whiteSpace).to.equal('nowrap');
    expect(getComputedStyle(rowLabel).textOverflow).to.equal('ellipsis');
    expect(getComputedStyle(rowValue).whiteSpace).to.equal('nowrap');

    // Focusing an exact-value row still allows the exact-reveal line to wrap cleanly.
    await focusByKeyboard(rowValue);
    const reveal = stat.shadowRoot!.querySelector<HTMLElement>('[part="row"] .exact-reveal')!;
    expect(getComputedStyle(reveal).display).to.equal('block');
    expect(getComputedStyle(row).flexWrap).to.equal('wrap');

    stat.rowWrap = 'stack';
    await stat.updateComplete;
    expect(stat.getAttribute('row-wrap')).to.equal('stack');
    expect(getComputedStyle(row).flexDirection).to.equal('column');
    expect(rowValue.getBoundingClientRect().top).to.be.at.least(rowLabel.getBoundingClientRect().bottom - 1);

    stat.setAttribute('row-wrap', 'invalid');
    await stat.updateComplete;
    expect(stat.rowWrap).to.equal('wrap');
    expect(stat.getAttribute('row-wrap')).to.equal('wrap');

    const tokenized = await fixture<LyraStat>(html`
      <lr-stat
        label="Latency"
        value="12s"
        style="
          --lr-stat-row-gap: 14px;
          --lr-stat-row-flex-wrap: nowrap;
          --lr-stat-row-label-white-space: nowrap;
          --lr-stat-row-label-overflow-wrap: break-word;
          --lr-stat-row-value-white-space: nowrap;
          --lr-stat-row-value-overflow-wrap: normal;
        "
        .rows=${rows}
      ></lr-stat>
    `);
    const tRow = tokenized.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    const tLabel = tokenized.shadowRoot!.querySelector<HTMLElement>('[part="row-label"]')!;
    const tValue = tokenized.shadowRoot!.querySelector<HTMLElement>('[part="row-value"]')!;
    expect(getComputedStyle(tRow).columnGap).to.equal('14px');
    expect(getComputedStyle(tRow).flexWrap).to.equal('nowrap');
    expect(getComputedStyle(tLabel).whiteSpace).to.equal('nowrap');
    expect(getComputedStyle(tLabel).overflowWrap).to.equal('break-word');
    expect(getComputedStyle(tValue).whiteSpace).to.equal('nowrap');
    expect(getComputedStyle(tValue).overflowWrap).to.equal('normal');
    await expect(tokenized).to.be.accessible();
  });
});
