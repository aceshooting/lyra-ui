import type { LyraRandomContent } from '../src/components/lr-random-content.js';

export function shownChild(el: LyraRandomContent): HTMLElement {
  return ([...el.children] as HTMLElement[]).find((child) => !child.hidden)!;
}

export function shownIds(el: LyraRandomContent): string[] {
  return ([...el.children] as HTMLElement[]).filter((child) => !child.hidden).map((child) => child.id);
}

/** Stubs `Math.random` to return a fixed sequence of values, cycling the last
 *  one once exhausted. Returns a restore function -- always call it, even on
 *  a failing assertion, so a later test never inherits a stubbed RNG. */
export function stubRandomSequence(values: number[]): () => void {
  if (values.length === 0) throw new Error('stubRandomSequence requires at least one value');
  const original = Math.random;
  let index = 0;
  Math.random = () => {
    const value = values[Math.min(index, values.length - 1)]!;
    index += 1;
    return value;
  };
  return () => {
    Math.random = original;
  };
}
