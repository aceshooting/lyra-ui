import { getSegmenter } from '../../../internal/intl-cache.js';
import { isolateCanvasText } from './chart-bidi.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { createForcedColorPattern, FORCED_COLOR_ENCODINGS } from './chart-forced-colors.js';

const pixels = (value: string): number => Number.parseFloat(value) || 0;

interface LegendItem {
  width: number;
  paint: (context: CanvasRenderingContext2D, start: number, middle: number) => void;
}

function wrapLabel(context: CanvasRenderingContext2D, label: string, width: number, maxLines: number, locale: string): string[] {
  const lines: string[] = [];
  let line = '';
  const next = () => {
    lines.push(line);
    if (lines.length > maxLines) throw new RangeError('The wrapped legend exceeds the snapshot dimensions.');
    line = '';
  };
  for (const word of label.split(/[\t\n\f\r ]+/)) {
    const joined = line ? `${line} ${word}` : word;
    if (context.measureText(joined).width <= width) {
      line = joined;
      continue;
    }
    if (line) next();
    if (context.measureText(word).width <= width) {
      line = word;
      continue;
    }
    for (const { segment } of getSegmenter(locale, { granularity: 'grapheme' }).segment(word)) {
      if (line && context.measureText(line + segment).width > width) next();
      line += segment;
    }
  }
  lines.push(line);
  if (lines.length === 1 || !/[\u202a\u202b]/u.test(label)) return lines;
  // Canvas paints each line independently. Continue an embedded value on the next line
  // when wrapping divides its number and unit or a long translated label.
  const embeddings: string[] = [];
  return lines.map(text => {
    const prefix = embeddings.join('');
    for (const control of text.match(/[\u202a\u202b\u202c]/gu) ?? []) {
      if (control === '\u202c') embeddings.pop();
      else embeddings.push(control);
    }
    return prefix + text + '\u202c'.repeat(embeddings.length);
  });
}

/** Compose the rendered DOM key with an isolated plot, using the snapshot's width for line breaks. */
export function appendSnapshotLegend(host: HTMLElement, plot: HTMLCanvasElement): HTMLCanvasElement {
  const legend = host.shadowRoot?.querySelector<HTMLElement>('[part~="legend"]');
  if (!legend) return plot;
  const view = host.ownerDocument.defaultView!;
  const style = view.getComputedStyle(legend);
  if (style.display === 'none' || style.visibility !== 'visible') return plot;
  const probe = plot.getContext('2d')!;
  const rtl = style.direction === 'rtl';
  const direction = rtl ? 'rtl' : 'ltr';
  const gap = pixels(style.columnGap);
  const rowGap = pixels(style.rowGap);
  const start = pixels(style.paddingInlineStart);
  const available = plot.width - start - pixels(style.paddingInlineEnd);
  const maxHeight = Math.min(16384, Math.floor(16777216 / plot.width));
  const rows: { items: LegendItem[]; width: number; height: number }[] = [];
  const legendTop = plot.height + pixels(style.paddingBlockStart) + Math.max(0, pixels(style.marginBlockStart));
  let bottom = legendTop;
  for (const item of legend.querySelectorAll<HTMLElement>('[part~="legend-item"]')) {
    const button = view.getComputedStyle(item);
    const swatch = item.querySelector<HTMLElement>('[part~="legend-swatch"]');
    if (!swatch || button.display === 'none' || button.visibility !== 'visible') continue;
    const paint = view.getComputedStyle(swatch);
    // A key whose label is the entry's own text (optionally followed by a legend-text value)
    // reads the entry; otherwise the label is its last element.
    const labelElement = item.lastElementChild === swatch || item.querySelector('[part~="legend-text"]')
      ? item : item.lastElementChild;
    if (!labelElement) continue;
    // The DOM key isolates each placeholder in a localized label/value sentence.
    const label = Array.from(labelElement.childNodes, node =>
      node === swatch ? '' :
      // Element and text nodes always report a string textContent.
      node.nodeType === 1 ? isolateCanvasText(node.textContent!, direction) :
        node.nodeType === 3 ? node.textContent! : '').join('').trim();
    const pad = pixels(button.paddingInlineStart);
    const swatchWidth = pixels(paint.width);
    const swatchHeight = pixels(paint.height);
    const labelOffset = pad + swatchWidth + pixels(button.columnGap);
    const maxLabelWidth = available - labelOffset - pixels(button.paddingInlineEnd);
    if (maxLabelWidth <= 0) throw new RangeError('The snapshot width must fit a legend swatch and label.');
    const font = `${button.fontStyle} ${button.fontWeight} ${button.fontSize} ${button.fontFamily}`;
    const lineHeight = pixels(button.lineHeight) || pixels(button.fontSize) * 1.2 || 1;
    probe.font = font;
    const locale = (host as { effectiveLocale?: string }).effectiveLocale || host.lang || view.document.documentElement.lang;
    const lines = wrapLabel(probe, label, maxLabelWidth, Math.ceil((maxHeight - plot.height) / lineHeight), locale);
    const widths = lines.map(text => Math.min(maxLabelWidth, probe.measureText(text).width));
    const textWidth = widths.reduce((a, b) => Math.max(a, b), 0);
    const width = Math.min(available, Math.max(pixels(button.minWidth), labelOffset + textWidth + pixels(button.paddingInlineEnd)));
    const height = Math.max(pixels(button.minHeight), Math.max(swatchHeight, lines.length * lineHeight) + pixels(button.paddingBlockStart) + pixels(button.paddingBlockEnd));
    let row = rows.at(-1);
    if (!row || row.width + gap + width > available) {
      if (row) bottom += row.height + rowGap;
      row = { items: [], width: 0, height: 0 };
      rows.push(row);
    }
    row.width += (row.items.length ? gap : 0) + width;
    row.height = Math.max(row.height, height);
    if (bottom + row.height + pixels(style.paddingBlockEnd) > maxHeight) throw new RangeError('The legend exceeds the snapshot dimensions.');
    const encoding = FORCED_COLOR_ENCODINGS.findIndex(entry => entry.name === swatch.dataset['encoding']);
    const fill = encoding < 0 ? paint.backgroundColor : createForcedColorPattern(host.ownerDocument, encoding, paint.backgroundColor, paint.getPropertyValue('--lr-color-surface').trim() || 'Canvas');
    const outline = swatch.hasAttribute('data-band') ? paint.getPropertyValue('--_lr-chart-swatch-color').trim() : paint.borderTopColor;
    const border = swatch.hasAttribute('data-band') ? pixels(paint.getPropertyValue('--lr-border-width-thin')) || 1 : pixels(paint.borderTopWidth);
    const hidden = item.getAttribute('aria-pressed') === 'false';
    // The key of a dashed line is a CSS gradient, which no computed color describes.
    const dashed = swatch.hasAttribute('data-dash')
      ? resolveCanvasColor(swatch, paint.getPropertyValue('--_lr-chart-swatch-color').trim(), button.color) : undefined;
    row.items.push({ width, paint(ctx, inline, middle) {
      const leading = (rtl ? plot.width - inline : inline) + (rtl ? -1 : 1) * ((width - labelOffset - textWidth - pixels(button.paddingInlineEnd)) / 2);
      const x = rtl ? leading - pad - swatchWidth : leading + pad;
      const y = middle - swatchHeight / 2;
      ctx.fillStyle = dashed ?? fill;
      ctx.beginPath();
      if (dashed) for (let offset = 0; offset < swatchWidth; offset += 6) ctx.rect(x + offset, y, Math.min(4, swatchWidth - offset), swatchHeight);
      else ctx.roundRect(x, y, swatchWidth, swatchHeight, Math.max(0, pixels(paint.borderTopLeftRadius)));
      ctx.fill();
      if (border > 0) { ctx.strokeStyle = outline; ctx.lineWidth = border; ctx.stroke(); }
      ctx.fillStyle = button.color;
      ctx.font = font;
      const anchor = rtl ? leading - labelOffset : leading + labelOffset;
      for (let index = 0; index < lines.length; index++) {
        const baseline = middle + (index + 0.5 - lines.length / 2) * lineHeight;
        ctx.fillText(isolateCanvasText(lines[index]!, direction), anchor, baseline, maxLabelWidth);
        if (hidden) ctx.fillRect(rtl ? anchor - widths[index]! : anchor, baseline, widths[index]!, Math.max(1, pixels(button.textDecorationThickness)));
      }
    } });
  }
  const last = rows.at(-1);
  if (!last) return plot;
  const result = host.ownerDocument.createElement('canvas');
  result.width = plot.width;
  result.height = Math.ceil(bottom + last.height + pixels(style.paddingBlockEnd));
  const ctx = result.getContext('2d');
  if (!ctx) throw new DOMException('The legend canvas could not acquire a 2D context.', 'OperationError');
  ctx.drawImage(plot, 0, 0);
  ctx.direction = direction;
  ctx.textAlign = 'start';
  ctx.textBaseline = 'middle';
  let top = legendTop;
  for (const row of rows) {
    const free = available - row.width;
    let offset = start + (style.justifyContent === 'center' ? free / 2 : style.justifyContent.endsWith('end') ? free : 0);
    for (const item of row.items) {
      item.paint(ctx, offset, top + row.height / 2);
      offset += item.width + gap;
    }
    top += row.height + rowGap;
  }
  return result;
}
