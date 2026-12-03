import type { LyraChartDatasetConfiguration } from './chart-types.js';

const colorFields = [
  'backgroundColor', 'borderColor', 'hoverBackgroundColor', 'hoverBorderColor',
  'pointBackgroundColor', 'pointBorderColor', 'pointHoverBackgroundColor', 'pointHoverBorderColor',
] as const;
const scopedColor = /(?:var|light-dark|color-mix)\(|\b(?:currentcolor|inherit|unset)\b/i;

/** The input is the admitted peer projection, after indexable fields have been sampled. */
export function resolveRawDatasetColors(
  datasets: LyraChartDatasetConfiguration[], resolve: (color: string) => string,
): LyraChartDatasetConfiguration[] {
  const resolved = new Map<string, string>();
  const resolveValue = (value: unknown): unknown => {
    if (typeof value !== 'string' || !scopedColor.test(value)) return value;
    let color = resolved.get(value);
    if (color === undefined) {
      color = resolve(value);
      // Scriptable values can generate new expressions on every hover.
      if (resolved.size < 1024) resolved.set(value, color);
    }
    return color;
  };
  return datasets.map(dataset => {
    let output = dataset;
    for (const field of colorFields) {
      const value: unknown = Object.getOwnPropertyDescriptor(dataset, field)?.value;
      let next: unknown;
      if (typeof value === 'function') {
        next = function (this: unknown, ...args: unknown[]) {
          return resolveValue(Reflect.apply(value, this, args));
        };
      } else if (Array.isArray(value)) {
        next = value.some(entry => typeof entry === 'string' && scopedColor.test(entry)) ? value.map(resolveValue) : value;
      } else {
        next = resolveValue(value);
      }
      if (next === value) continue;
      if (output === dataset) output = { ...dataset };
      Reflect.set(output, field, next);
    }
    return output;
  });
}
