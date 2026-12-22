import type { LyraLiteChartSeries } from './lite-chart-host.js';
import { timeBandPath } from './lite-chart-time-comparison.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { svg, nothing, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { callerFormatterText, formatChartValue } from '../../../internal/chart-number-format.js';
import { finiteAdd, finiteRange } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { domainFraction } from './lite-chart-scale.js';
import { type LiteChartModel, MAX_SCROLL_CONTENT_WIDTH } from './lite-chart-model.js';
import type { LiteChartPlot, LineHitPoint } from './lite-chart-plot.js';

const BAR_GAP = 0.08; // fraction of a category slot left as gap between grouped bars

function pointTitle(
  plot: LiteChartPlot, series: LyraLiteChartSeries, label: string,
  value: number, dataset: number, index: number, format: Intl.NumberFormat,
) {
  const { model } = plot;
  const text = model.resolvePointText(label, value, dataset, index) ??
    model.view.localize('liteChartBarLabel', undefined, {
      series: normalizeLabel(series.label) ?? model.view.localize('chartSeriesLabel'),
      label,
      value: formatChartValue(value, model.view.locale(), format),
    });
  return plot.withBandContext(text, index);
}

/** Use the same category slot width for bars and their labels in fit and scroll layouts. */
export function renderBars(
  plot: LiteChartPlot,
  plotX: number,
  plotY: number,
  plotH: number,
  plotW: number,
  slot: number,
  lo: number,
  hi: number,
  barOrigins: ReadonlyMap<number, number>,
  recordSample: ReturnType<LiteChartModel['recordSample']>,
  selectedIndices: ReadonlySet<number>,
) {
  const { host, model, controls } = plot;
  const prepared = model.prepared;
  const groupCount = host.stacked || prepared?.kind === 'series' ? 1 : Math.max(1, recordSample.seriesIndexes.length);
  // Clamp the gap fraction so it cannot invert the bar group.
  const groupGap = controls.groupGap();
  const groupW = slot * (1 - groupGap);
  // Keep ordinary gaps while reserving at least half of a crowded group's allocation for bars.
  const barGap = groupCount > 1 ? Math.min(BAR_GAP * slot, groupW / (2 * (groupCount - 1))) : 0;
  const rawBarW = (groupW - barGap * (groupCount - 1)) / groupCount;
  const maxBarWidth = controls.maxBarWidth();
  const barW = maxBarWidth !== undefined ? Math.min(rawBarW, maxBarWidth) : rawBarW;
  const actualGroupW = barW * groupCount + barGap * (groupCount - 1);
  const byCategory = model.categoryInteraction;
  const categoryMarks = byCategory ? model.navigationMarks() : [];
  const categoryIndexes = byCategory ? model.categoryMarkIndexes() : undefined;
  const markIndexes = byCategory ? undefined : model.markIndexMap();
  const activeMarkIndex = plot.normalizedMarkIndex();
  // Resolve once per render because even keyboard moves rerender every bar.
  const numberFormat = getNumberFormat(model.view.locale());
  const minBarHeight = controls.minHeight();
  const effectiveScale = model.effectiveYScale();
  // Transform nonlinear totals once per category. Square-root stacks separate signs.
  const stackedSqrt = host.stacked && effectiveScale === 'sqrt';
  const stackedLog = host.stacked && effectiveScale === 'logarithmic';
  const domainMax = hi > 0 ? hi : 1;
  const negDomainMax = lo < 0 ? -lo : 1;
  // Log stacks pin nonpositive values to the plot bottom. Square-root bars use linear zero.
  const zeroY = plotY + plotH - (stackedLog ? 0 : domainFraction(0, lo, hi)) * plotH;
  const clampSvgCoordinate = (value: number, fallback = zeroY) =>
    finiteRange(value, fallback, -MAX_SCROLL_CONTENT_WIDTH, MAX_SCROLL_CONTENT_WIDTH);
  const clampSvgLength = (value: number) =>
    finiteRange(value, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
  // Scale each signed stack within its own side of zero.
  const posAvailH = zeroY - plotY;
  const negAvailH = plotY + plotH - zeroY;
  const posTotals = new Map<number, number>();
  const negTotals = new Map<number, number>();
  if (stackedSqrt || stackedLog) {
    for (const i of recordSample.rowIndexes) {
      let pos = 0;
      let neg = 0;
      for (const datasetIndex of recordSample.seriesIndexes) {
        const s = model.datasets[datasetIndex]!;
        const v = s.data[i];
        if (v == null || !Number.isFinite(v)) continue;
        if (host.skipZero && v === 0) continue;
        if (v >= 0) pos = finiteAdd(pos, v);
        else neg = finiteAdd(neg, v);
      }
      posTotals.set(i, pos);
      negTotals.set(i, neg);
    }
  }

  const gaps: TemplateResult[] = [];
  const bars: TemplateResult[] = [];
  const seriesStyles = new Map<number, { color: string }>();
  for (const di of recordSample.seriesIndexes) {
    seriesStyles.set(di, { color: model.colorFor(di, model.datasets[di]!) });
  }
  for (const i of recordSample.rowIndexes) {
    if (recordSample.missing.has(i)) continue;
    // Reuse the finite per-row origin or the slot fallback.
    const origin = barOrigins.get(i)!;
    const categorySlotStart = origin + (slot - groupW) / 2;
    const slotStart = origin + (slot - actualGroupW) / 2;
    const segments: TemplateResult[] | undefined = byCategory ? [] : undefined;
    // Advance by painted height so minimum-height segments never overlap.
    let posPixelTop = zeroY;
    let negPixelBottom = zeroY;
    const posTotal = posTotals.get(i) ?? 0;
    const negTotal = -(negTotals.get(i) ?? 0);
    // Compress the two signed totals against the available height on their own side of zero.
    const posCompressedH = stackedSqrt
      ? Math.sqrt(Math.min(domainMax, posTotal) / domainMax) * posAvailH
      : 0;
    const negCompressedH = stackedSqrt
      ? Math.sqrt(Math.min(negDomainMax, negTotal) / negDomainMax) * negAvailH
      : 0;
    const logStackH = stackedLog ? model.valueFraction(posTotal, lo, hi) * plotH : 0;
    // Normalize shares before summing because raw totals can saturate at Number.MAX_VALUE.
    let posShareTotal = 0;
    let negShareTotal = 0;
    if ((stackedSqrt || stackedLog) && (posTotal > 0 || (stackedSqrt && negTotal > 0))) {
      for (const datasetIndex of recordSample.seriesIndexes) {
        const value = model.datasets[datasetIndex]?.data[i];
        if (value == null || !Number.isFinite(value)) continue;
        if (value > 0 && posTotal > 0) posShareTotal += value / posTotal;
        else if (stackedSqrt && value < 0 && negTotal > 0) negShareTotal += -value / negTotal;
      }
    }
    recordSample.seriesIndexes.forEach((di, sampledDatasetIndex) => {
      const s = model.datasets[di]!;
      const v = s.data[i];
      if (v === null && model.displaysGaps(s) && (prepared?.kind !== 'series' || prepared.series[di]?.samples[i])) {
        const x = prepared?.kind === 'series' ? model.preparedX(di, i, plotX + barW / 2, Math.max(0, plotW - barW)) - barW / 2
          : host.stacked ? slotStart : slotStart + sampledDatasetIndex * (barW + barGap);
        gaps.push(plot.renderGap(di, i, x, plotY, barW, plotH));
      }
      if (v == null || !Number.isFinite(v)) return;
      if (host.skipZero && v === 0) return;
      const seriesStyle = seriesStyles.get(di)!;
      const customColor = sanitizeCssColor(s.colors?.[i]);
      const color = customColor ?? seriesStyle.color;
      const colorStyle = customColor ? { color } : seriesStyle;
      const paint = model.forcedColors() ? `url(#${plot.forcedColorPatternId}-${di})` : color;
      let rectX: number;
      let y1: number;
      let y2: number;
      if (host.stacked) {
        rectX = slotStart;
        let naturalH: number;
        if (stackedSqrt) {
          // Partition the transformed height by normalized share.
          naturalH = v > 0 && posShareTotal > 0
            ? (v / posTotal / posShareTotal) * posCompressedH
            : v < 0 && negShareTotal > 0
              ? (-v / negTotal / negShareTotal) * negCompressedH
              : 0;
        } else if (stackedLog) {
          // Map the positive total once and partition by raw shares.
          naturalH = v > 0 && posShareTotal > 0 ? (v / posTotal / posShareTotal) * logStackH : 0;
        } else if (v >= 0) {
          // Floor each linear segment before advancing the pixel cursor.
          naturalH = clampSvgLength(
            Math.max(0, zeroY - model.barValueToY(v, plotY, plotH, lo, hi)),
          );
        } else {
          naturalH = clampSvgLength(
            Math.max(0, model.barValueToY(v, plotY, plotH, lo, hi) - zeroY),
          );
        }
        const segH = clampSvgLength(
          minBarHeight != null && v !== 0 && naturalH < minBarHeight ? minBarHeight : naturalH,
        );
        if (v >= 0) {
          y2 = posPixelTop;
          y1 = clampSvgCoordinate(finiteAdd(posPixelTop, -segH), posPixelTop);
          posPixelTop = y1;
        } else {
          y1 = negPixelBottom;
          y2 = clampSvgCoordinate(finiteAdd(negPixelBottom, segH), negPixelBottom);
          negPixelBottom = y2;
        }
      } else {
        rectX = prepared?.kind === 'series' ? model.preparedX(di, i, plotX + barW / 2, Math.max(0, plotW - barW)) - barW / 2 : slotStart + sampledDatasetIndex * (barW + barGap);
        const zeroClamped = Math.min(hi, Math.max(lo, 0));
        const barValLo = Math.min(zeroClamped, v);
        const barValHi = Math.max(zeroClamped, v);
        y1 = model.barValueToY(barValHi, plotY, plotH, lo, hi);
        y2 = model.barValueToY(barValLo, plotY, plotH, lo, hi);
      }
      rectX = clampSvgCoordinate(rectX, plotX);
      y1 = clampSvgCoordinate(y1);
      y2 = clampSvgCoordinate(y2);
      const label = model.datumLabel(di, i);
      const titleText = pointTitle(plot, s, label, v, di, i, numberFormat);
      const w = clampSvgLength(Math.max(0, barW));
      let h = clampSvgLength(Math.max(0, y2 - y1));
      // Stacked heights already include the floor.
      if (!host.stacked && minBarHeight != null && v !== 0 && h < minBarHeight) {
        const extra = minBarHeight - h;
        if (v < 0 && effectiveScale !== 'logarithmic') {
          y2 = clampSvgCoordinate(finiteAdd(y2, extra), y2);
        } else {
          y1 = clampSvgCoordinate(finiteAdd(y1, -extra), y1);
        }
        h = clampSvgLength(Math.max(0, y2 - y1));
      }
      const selected = selectedIndices.has(i);
      if (segments) {
        const title = plot.markTitle(titleText);
        segments.push(host.roundedBars
          ? svg`<path part="bar" d=${plot.roundedBarPath(rectX, y1, w, h)} fill=${paint} style=${styleMap(colorStyle)}
              aria-hidden="true" ?data-selected=${selected} data-dataset-index=${di} data-index=${i}>${title}</path>`
          : svg`<rect part="bar" x=${rectX} y=${y1} width=${w} height=${h} fill=${paint} style=${styleMap(colorStyle)}
              aria-hidden="true" ?data-selected=${selected} data-dataset-index=${di} data-index=${i}>${title}</rect>`);
        return;
      }
      const markIndex = markIndexes!.get(`${di}:${i}`)!;
      const intraGroupSpacing = barW + barGap;
      const crossCategorySpacing =
        slot - Math.max(0, groupCount - 1) * intraGroupSpacing;
      const horizontalSpacing = Math.max(
        0,
        groupCount > 1
          ? Math.min(intraGroupSpacing, crossCategorySpacing)
          : slot,
      );
      const hitWidth = clampSvgLength(Math.max(w, Math.min(24, horizontalSpacing)));
      // Enlarging stacked targets would let later segments steal pointer input.
      const hitHeight = host.stacked ? h : clampSvgLength(Math.max(24, h));
      const hitX = clampSvgCoordinate(rectX - (hitWidth - w) / 2, rectX);
      const hitY = clampSvgCoordinate(y1 - (hitHeight - h) / 2, y1);
      const activate = () => { if (prepared === model.prepared) controls.activate(di, i); };
      const onKey = (e: KeyboardEvent) => { if (prepared === model.prepared) controls.keyDown(e, di, i, markIndex); };
      const publish = () => plot.publishSyncMark({ datasetIndex: di, index: i, label, value: v });
      const hitTarget = svg`
        <rect
          data-mark-hit-target="bar"
          aria-hidden="true"
          x=${hitX}
          y=${hitY}
          width=${hitWidth}
          height=${hitHeight}
          @click=${activate}
        ></rect>
      `;
      bars.push(
        host.roundedBars
          ? svg`
        <g class="mark-hit-group" @pointermove=${publish}>
          ${hitTarget}
          <path
            part="bar"
            d=${plot.roundedBarPath(rectX, y1, w, h)}
            fill=${paint}
            style=${styleMap(colorStyle)}
            tabindex=${activeMarkIndex === markIndex ? '0' : '-1'}
            role="button"
            aria-label=${titleText}
            aria-pressed=${selected ? 'true' : 'false'}
            ?data-selected=${selected}
            data-mark-index=${markIndex}
            data-dataset-index=${di}
            data-index=${i}
            @click=${activate}
            @focus=${() => controls.focus(markIndex)}
            @keydown=${onKey}
          >${plot.markTitle(titleText)}</path>
        </g>
      `
          : svg`
        <g class="mark-hit-group" @pointermove=${publish}>
          ${hitTarget}
          <rect
            part="bar"
            x=${rectX}
            y=${y1}
            width=${w}
            height=${h}
            fill=${paint}
            style=${styleMap(colorStyle)}
            tabindex=${activeMarkIndex === markIndex ? '0' : '-1'}
            role="button"
            aria-label=${titleText}
            aria-pressed=${selected ? 'true' : 'false'}
            ?data-selected=${selected}
            data-mark-index=${markIndex}
            data-dataset-index=${di}
            data-index=${i}
            @click=${activate}
            @focus=${() => controls.focus(markIndex)}
            @keydown=${onKey}
          >${plot.markTitle(titleText)}</rect>
        </g>
      `,
      );
    });
    if (segments?.length && categoryIndexes) {
      const markIndex = categoryIndexes.get(i)!;
      const mark = categoryMarks[markIndex]!;
      const label = normalizeLabel(callerFormatterText(host.categoryText, mark.label, i))
        ?? normalizeLabel(mark.label) ?? numberFormat.format(i + 1);
      const name = plot.withBandContext(label, i);
      const current = (event: Event) => prepared === model.prepared &&
        (event.currentTarget as SVGGElement).getRootNode() === host.renderRoot;
      bars.push(svg`<g part="category-target" class="mark-hit-group" role="button"
        aria-label=${name} aria-pressed=${String(selectedIndices.has(i))}
        tabindex=${activeMarkIndex === markIndex ? '0' : '-1'} data-mark-index=${markIndex} data-index=${i}
        @click=${(e: MouseEvent) => { if (current(e)) controls.activateCategory(mark); }}
        @focus=${() => controls.focus(markIndex)}
        @pointermove=${() => plot.publishSyncMark(mark)}
        @keydown=${(e: KeyboardEvent) => { if (current(e)) controls.keyDown(e, mark.datasetIndex, i, markIndex, mark); }}>
        <rect data-mark-hit-target="category" aria-hidden="true" x=${categorySlotStart} y=${plotY}
          width=${groupW} height=${plotH}>${plot.markTitle(name)}</rect>
        ${segments}
      </g>`);
    }
  }
  return gaps.length ? [gaps, bars] : bars;
}

export function renderLines(
  plot: LiteChartPlot,
  plotX: number,
  plotY: number,
  plotW: number,
  plotH: number,
  lo: number,
  hi: number,
  recordSample: ReturnType<LiteChartModel['recordSample']>,
  selectedIndices: ReadonlySet<number>,
  categoryX: (index: number) => number,
  categoryPitch: number,
) {
  const { host, model } = plot;
  const n = model.recordCount();
  const prepared = model.prepared;
  const xFor = (i: number, datasetIndex: number) => prepared?.kind === 'series' ? model.preparedX(datasetIndex, i, plotX, plotW) : categoryX(i);
  const yFor = (v: number) => plotY + plotH - model.valueFraction(v, lo, hi) * plotH;
  const markIndexes = model.markIndexMap();
  const activeMarkIndex = plot.normalizedMarkIndex();
  const numberFormat = getNumberFormat(model.view.locale());
  const gaps: TemplateResult[] = [];
  const hitPoints: LineHitPoint[] = [];
  recordSample.seriesIndexes.forEach((datasetIndex) => {
    const series = model.datasets[datasetIndex];
    if (!series || model.boundOnly(datasetIndex)) return;
    recordSample.rowIndexes.forEach((index) => {
      const value = series.data[index];
      if (value == null || !Number.isFinite(value)) return;
      hitPoints.push({
        datasetIndex,
        index,
        x: xFor(index, datasetIndex),
        y: yFor(value),
      });
    });
  });

  const lines = recordSample.seriesIndexes.map((di) => {
    const s = model.datasets[di];
    if (!s || model.boundOnly(di)) return nothing;
    const color = model.colorFor(di, s);
    const pointStyle = { color };
    let d = '';
    let penDown = false;
    let previousSourceIndex = -1;
    recordSample.rowIndexes.forEach((i) => {
      const v = s.data[i];
      if (v == null || !Number.isFinite(v)) {
        penDown = false;
        previousSourceIndex = i;
        return;
      }
      // Scan skipped observations for nulls so sampling preserves gaps.
      if (penDown && previousSourceIndex >= 0 && i > previousSourceIndex + 1) {
        for (let skipped = previousSourceIndex + 1; skipped < i; skipped++) {
          const candidate = s.data[skipped];
          if (candidate == null || !Number.isFinite(candidate)) {
            penDown = false;
            break;
          }
        }
      }
      const cmd = penDown ? 'L' : 'M';
      d += `${cmd}${xFor(i, di)},${yFor(v)} `;
      penDown = true;
      previousSourceIndex = i;
    });
    const dots = recordSample.rowIndexes.map((i) => {
      const v = s.data[i];
      if (!recordSample.missing.has(i) && v === null && model.displaysGaps(s) && (prepared?.kind !== 'series' || prepared.series[di]?.samples[i])) {
        const width = Math.min(categoryPitch, plotW, 8);
        const x = Math.max(plotX, Math.min(plotX + plotW - width, xFor(i, di) - width / 2));
        gaps.push(plot.renderGap(di, i, x, plotY, width, plotH));
      }
      if (v == null || !Number.isFinite(v)) return nothing;
      const label = model.datumLabel(di, i);
      const titleText = pointTitle(plot, s, label, v, di, i, numberFormat);
      const markIndex = markIndexes.get(`${di}:${i}`)!;
      const selected = selectedIndices.has(i);
      const cx = xFor(i, di);
      const cy = yFor(v);
      const activate = (event: MouseEvent) => { if (prepared === model.prepared) plot.emitNearestLinePoint(event, hitPoints, di, i); };
      return svg`
        <g class="mark-hit-group" @pointermove=${() => plot.publishSyncMark({ datasetIndex: di, index: i, label, value: v })}>
          <circle
            data-mark-hit-target="point"
            aria-hidden="true"
            cx=${cx}
            cy=${cy}
            r=${n > 1 ? Math.min(12, categoryPitch / 2) : 12}
            @click=${activate}
          ></circle>
          <circle
            part="point"
            cx=${cx}
            cy=${cy}
            fill=${color}
            style=${styleMap(pointStyle)}
            tabindex=${activeMarkIndex === markIndex ? '0' : '-1'}
            role="button"
            aria-label=${titleText}
            aria-describedby=${host.timeComparison && host.timeAxis && prepared?.kind === 'series' && !host.withoutTooltip ? plot.comparisonOutputId : nothing}
            aria-pressed=${selected ? 'true' : 'false'}
            ?data-selected=${selected}
            data-mark-index=${markIndex}
            data-dataset-index=${di}
            data-index=${i}
            @click=${activate}
            @focus=${() => plot.controls.focus(markIndex)}
            @keydown=${(e: KeyboardEvent) => { if (prepared === model.prepared) plot.controls.keyDown(e, di, i, markIndex); }}
          >${plot.markTitle(titleText)}</circle>
        </g>
      `;
    });
    return svg`<path
      part="line"
      d=${d.trim()}
      stroke=${color}
      stroke-dasharray=${model.markDash(di)}
    ></path>${dots}`;
  });
  if (host.timeComparison && host.timeAxis && prepared?.kind === 'series') {
    const domains = prepared.series.flatMap(series => series.xDomain ? [series.xDomain] : []);
    const min = Math.min(...domains.map(domain => domain.min)), max = Math.max(...domains.map(domain => domain.max));
    if (Number.isFinite(min) && Number.isFinite(max)) {
      plot.comparisonBounds = { left: plotX, width: plotW, min, max };
      const x = (time: number) => {
        const t = min === max ? 0.5 : domainFraction(time, min, max);
        return plotX + (model.view.direction() === 'rtl' ? 1 - t : t) * plotW;
      };
      let bands: Array<TemplateResult | typeof nothing> | undefined;
      if (Array.isArray(host.timeComparison.bands)) {
        const rawBands = host.timeComparison.bands;
        const limit = Math.min(rawBands.length, recordSample.seriesIndexes.length);
        bands = [];
        for (let index = 0; index < limit; index += 1) {
          const band = rawBands[index];
          if (!band) {
            bands.push(nothing);
            continue;
          }
          const low = recordSample.seriesIndexes.find(i => prepared.series[i]?.id === band.lower);
          const high = recordSample.seriesIndexes.find(i => prepared.series[i]?.id === band.upper);
          if (low === undefined || high === undefined) {
            bands.push(nothing);
            continue;
          }
          const path = timeBandPath(prepared.series[low]!, prepared.series[high]!, x, yFor);
          if (!path) {
            bands.push(nothing);
            continue;
          }
          const label = normalizeLabel(band.label);
          bands.push(svg`<path part="time-band" role=${label ? 'img' : nothing} aria-label=${label ?? nothing} aria-hidden=${label ? nothing : 'true'} d=${path}
            fill=${model.colorFor(low, model.datasets[low]!)} fill-opacity=${finiteRange(band.opacity ?? 0.2, 0.2, 0, 1)}></path>`);
        }
      }
      return [bands, gaps, lines];
    }
  }
  return gaps.length ? [gaps, lines] : lines;
}
