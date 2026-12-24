import { readCanvasRgba, resolveCanvasColor } from '../../../internal/canvas-color.js';
import type { LyraDiagramTheme } from './diagram-renderer.js';

function detectDarkMode(doc: Document, surface: string): 'light' | 'dark' {
  const rgba = readCanvasRgba(doc, surface);
  if (!rgba) return 'light';
  const lum = 0.2126 * rgba[0] + 0.7152 * rgba[1] + 0.0722 * rgba[2];
  return lum < 128 ? 'dark' : 'light';
}

/** Resolves the diagram palette from the `--lr-*` tokens in effect on a connected element. */
export function readDiagramTheme(element: Element): LyraDiagramTheme {
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  const computed = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(element) : null;
  const surface = resolveCanvasColor(element, 'var(--lr-color-surface)', '#ffffff');
  const surfaceRaised = resolveCanvasColor(element, 'var(--lr-color-surface-raised)', '#fafafa');
  const text = resolveCanvasColor(element, 'var(--lr-color-text)', '#0a0a0a');
  const textQuiet = resolveCanvasColor(element, 'var(--lr-color-text-quiet)', '#525252');
  const border = resolveCanvasColor(element, 'var(--lr-color-border)', '#737373');
  const brand = resolveCanvasColor(element, 'var(--lr-color-brand)', '#2563eb');
  const brandQuiet = resolveCanvasColor(element, 'var(--lr-color-brand-quiet)', '#eff6ff');
  const onBrand = resolveCanvasColor(element, 'var(--lr-color-on-brand)', '#ffffff');
  const font = computed?.getPropertyValue('--lr-font').trim() || 'system-ui, sans-serif';
  const fontMono = computed?.getPropertyValue('--lr-font-mono').trim() || 'ui-monospace, monospace';
  const mode = detectDarkMode(doc, surface);
  return Object.freeze({
    mode,
    surface,
    surfaceRaised,
    text,
    textQuiet,
    border,
    brand,
    brandQuiet,
    onBrand,
    font,
    fontMono,
  });
}
