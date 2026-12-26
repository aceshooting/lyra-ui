import { requestLayoutPass } from './layout-pass.js';
import { layoutAxisExtent } from './layout-scale.js';

/** Configuration for measuring `start`/`end` trigger adornments into private CSS inset tokens. */
export interface AdornmentInsetConfig {
  /** Custom property prefix, e.g. `'--_lr-select'` or `'--_lr-tree-select'`. */
  readonly propertyPrefix: string;
  /** CSS gap expression added to non-zero adornment widths. */
  readonly gapValue: string;
  /** Whether the `end` inset reserves a second gap between the tag row and end adornment. */
  readonly extraEndGap?: boolean;
}

/** Structural host surface for scheduling batched adornment inset measurement. */
export interface AdornmentInsetHost extends HTMLElement {
  readonly renderRoot: ParentNode;
}

interface MeasuredAdornmentSizes {
  readonly start: number;
  readonly end: number;
}

const lastMeasuredSizes = new WeakMap<object, MeasuredAdornmentSizes>();

function entryInlineSize(entry: ResizeObserverEntry): number | undefined {
  const box = Array.isArray(entry.borderBoxSize) ? entry.borderBoxSize[0] : entry.borderBoxSize;
  const size = box?.inlineSize;
  return typeof size === 'number' && Number.isFinite(size) ? size : undefined;
}

function entriesMatchRecordedSizes(
  entries: readonly ResizeObserverEntry[],
  recorded: MeasuredAdornmentSizes,
): boolean {
  if (entries.length === 0) return false;
  for (const entry of entries) {
    const part = entry.target instanceof Element ? entry.target.getAttribute('part') : null;
    if (part !== 'start' && part !== 'end') return false;
    const inlineSize = entryInlineSize(entry);
    if (inlineSize === undefined) return false;
    const expected = part === 'start' ? recorded.start : recorded.end;
    if (Math.abs(inlineSize - expected) >= 0.01) return false;
  }
  return true;
}

/** Watches `[part="start"]` and `[part="end"]` adornments so resizes schedule a batched read/write pass. */
export function observeAdornments(
  renderRoot: ParentNode,
  observer: { observe(node: Element): void },
): void {
  lastMeasuredSizes.delete(observer);
  const start = renderRoot.querySelector('[part="start"]');
  const end = renderRoot.querySelector('[part="end"]');
  if (start) observer.observe(start);
  if (end) observer.observe(end);
}

function measureAdornmentInsets(
  renderRoot: ParentNode,
  config: AdornmentInsetConfig,
): { readonly sizes: MeasuredAdornmentSizes; readonly write: (() => void) | undefined } | undefined {
  const control = renderRoot.querySelector<HTMLElement>('.control');
  if (!control) return undefined;
  const startNode = renderRoot.querySelector<HTMLElement>('[part="start"]');
  const endNode = renderRoot.querySelector<HTMLElement>('[part="end"]');

  // Perform all layout geometry reads before any CSSOM mutation.
  const startSize = startNode && !startNode.hidden ? layoutAxisExtent(startNode, 'width').size : 0;
  const endSize = endNode && !endNode.hidden ? layoutAxisExtent(endNode, 'width').size : 0;

  const startProp = `${config.propertyPrefix}-start-inset`;
  const endProp = `${config.propertyPrefix}-end-inset`;
  const startValue = startSize > 0 ? `calc(${startSize}px + ${config.gapValue})` : '0px';
  const endValue =
    endSize > 0
      ? `calc(${endSize}px + ${config.gapValue}${config.extraEndGap ? ` + ${config.gapValue}` : ''})`
      : '0px';

  const startChanged = control.style.getPropertyValue(startProp) !== startValue;
  const endChanged = control.style.getPropertyValue(endProp) !== endValue;
  const write =
    startChanged || endChanged
      ? () => {
          if (startChanged) control.style.setProperty(startProp, startValue);
          if (endChanged) control.style.setProperty(endProp, endValue);
        }
      : undefined;

  return { sizes: { start: startSize, end: endSize }, write };
}

/**
 * Pure read phase followed by a deferred write phase for `start`/`end` adornment insets.
 * Reads both adornment widths before mutating any inline CSS custom property, and skips
 * writing properties whose value is already current.
 */
export function readAdornmentInsets(
  renderRoot: ParentNode,
  config: AdornmentInsetConfig,
): (() => void) | undefined {
  return measureAdornmentInsets(renderRoot, config)?.write;
}

/**
 * Schedules a batched read-then-write adornment measurement pass on the host's owner document.
 * When called from a `ResizeObserver` callback, skips scheduling a redundant pass if every
 * delivered entry's inline size already matches the last measured width for `key`.
 */
export function scheduleAdornmentInsetPass(
  host: AdornmentInsetHost,
  key: object,
  config: AdornmentInsetConfig,
  entries?: readonly ResizeObserverEntry[],
): void {
  if (!host.isConnected || !host.ownerDocument) return;
  if (entries) {
    const recorded = lastMeasuredSizes.get(key);
    if (recorded && entriesMatchRecordedSizes(entries, recorded)) return;
  }
  requestLayoutPass(host.ownerDocument, key, () => {
    if (!host.isConnected) return undefined;
    const measured = measureAdornmentInsets(host.renderRoot, config);
    if (!measured) return undefined;
    lastMeasuredSizes.set(key, measured.sizes);
    return measured.write;
  });
}
