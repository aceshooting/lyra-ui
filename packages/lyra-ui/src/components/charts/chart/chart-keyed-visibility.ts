import { MAX_CHART_INPUT_ENTRIES } from './chart-input-projection.js';
import type { LyraChartLegendKey } from './chart-legend-visibility.js';

function validKey(value: unknown): value is LyraChartLegendKey {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

/** Project owned key arrays once per mapping and preference, always in full source order. */
export class KeyedLegendVisibility {
  private cached?: {
    keys: readonly LyraChartLegendKey[];
    hidden: readonly LyraChartLegendKey[] | undefined;
    value: ReturnType<KeyedLegendVisibility['project']>;
  };

  resolve(keys: readonly LyraChartLegendKey[] | undefined, hidden: readonly LyraChartLegendKey[] | undefined, count: number) {
    if (!Array.isArray(keys) || keys.length !== count) return undefined;
    if (this.cached?.keys === keys && this.cached.hidden === hidden) return this.cached.value;
    const value = this.project(keys, hidden);
    this.cached = { keys, hidden, value };
    return value;
  }

  private project(keys: readonly LyraChartLegendKey[], hidden: readonly LyraChartLegendKey[] | undefined) {
    const current = new Set(keys);
    if (current.size !== keys.length || ![...current].every(validKey)) return undefined;
    const preferences = new Set<LyraChartLegendKey>(Array.isArray(hidden) ? hidden.filter(validKey) : []);
    const indexes = keys.flatMap((key, index) => preferences.has(key) ? [index] : []);
    return {
      indexes,
      toggle(index: number, visible: boolean) {
        const key = keys[index]!;
        const next = new Set(preferences);
        if (visible) next.delete(key);
        else {
          // A full preference can only admit a new current key by retiring an absent one.
          if (next.size >= MAX_CHART_INPUT_ENTRIES) {
            for (const candidate of next) {
              if (!current.has(candidate)) { next.delete(candidate); break; }
            }
          }
          next.add(key);
        }
        return { key, hidden: [...next] };
      },
    };
  }
}
