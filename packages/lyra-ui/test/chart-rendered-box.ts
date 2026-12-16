import { textRange } from './geometry.js';

/** Painted box of the first occurrence of text under a chart surface, across every line it wraps to. */
export function renderedChartTextBox(root: Element, needle: string): DOMRect {
  return textRange(root, needle).getBoundingClientRect();
}
