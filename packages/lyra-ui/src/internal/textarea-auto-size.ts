import { OwnedResizeObserver, readInlineSize } from './owned-observer.js';
import { OwnedFrame } from './owned-timer.js';
import { finiteNumber } from './numbers.js';

/**
 * Sizes a native textarea's block size to its value. Collapses first so a shrinking edit shrinks the
 * box too, keeps overflow scrollable when a cap or a constraining parent limits the height, and
 * leaves an empty textarea to its `rows`: its `scrollHeight` can include a wrapped placeholder.
 *
 * The collapse is only a measurement: the parent element's block size is pinned while it lasts and
 * the textarea's own scroll offset is restored afterwards, so neither an ancestor scroller nor the
 * textarea's internal scroll position is clamped by the transient shorter layout.
 */
export function fitTextareaToContent(textarea: HTMLTextAreaElement): void {
  const parent = textarea.parentNode;
  const pinned = parent && parent.nodeType === 1 ? parent as HTMLElement : undefined;
  const pinnedStyle = pinned?.style;
  const previousMinBlockSize = pinnedStyle?.minBlockSize ?? '';
  const scrollTop = textarea.scrollTop;
  if (pinned && pinnedStyle) {
    const rect = pinned.getBoundingClientRect();
    const view = textarea.ownerDocument.defaultView;
    const vertical = view?.getComputedStyle(pinned).writingMode.startsWith('vertical') ?? false;
    const blockSize = vertical ? rect.width : rect.height;
    if (blockSize > 0) pinnedStyle.minBlockSize = `${blockSize}px`;
  }
  try {
    textarea.style.blockSize = 'auto';
    textarea.style.overflowY = 'auto';
    if (textarea.value === '') return;
    const scrollHeight = textarea.scrollHeight;
    if (!(scrollHeight > 0)) return;
    const computed = textarea.ownerDocument.defaultView?.getComputedStyle(textarea);
    if (!computed) return;
    const borderBlock =
      finiteNumber(parseFloat(computed.borderBlockStartWidth), 0) +
      finiteNumber(parseFloat(computed.borderBlockEndWidth), 0);
    // CSS resolves max-block-size against the current allocation, including percentage caps.
    textarea.style.blockSize = `${scrollHeight + borderBlock}px`;
  } finally {
    if (pinnedStyle) pinnedStyle.minBlockSize = previousMinBlockSize;
    if (textarea.scrollTop !== scrollTop) textarea.scrollTop = scrollTop;
  }
}

function readContentInlineSize(textarea: HTMLTextAreaElement): number {
  const computed = textarea.ownerDocument.defaultView?.getComputedStyle(textarea);
  const rect = textarea.getBoundingClientRect();
  if (!computed) return rect.width;
  const vertical = computed.writingMode.startsWith('vertical');
  const boxSize = vertical ? rect.height : rect.width;
  if (!(boxSize > 0)) return 0;
  const border =
    finiteNumber(parseFloat(computed.borderInlineStartWidth), 0) +
    finiteNumber(parseFloat(computed.borderInlineEndWidth), 0);
  const padding =
    finiteNumber(parseFloat(computed.paddingInlineStart), 0) +
    finiteNumber(parseFloat(computed.paddingInlineEnd), 0);
  const client = vertical ? textarea.clientHeight : textarea.clientWidth;
  const rawScrollbar = Math.round(boxSize - border) - client;
  const scrollbar = rawScrollbar > 1 ? rawScrollbar : 0;
  return Math.max(0, boxSize - border - padding - scrollbar);
}

/** Clears the inline sizing {@link fitTextareaToContent} wrote. */
export function clearTextareaFit(textarea: HTMLTextAreaElement | undefined): void {
  if (!textarea) return;
  textarea.style.blockSize = '';
  textarea.style.overflowY = '';
}

/**
 * Re-fits an auto-growing textarea, once per frame, when its inline size changes (wrapping moves
 * with the width). Owned by `host`, so observation and the pending frame follow its document.
 */
export class TextareaWidthObserver {
  private observer?: OwnedResizeObserver;
  private lastWidth?: number;
  private readonly frame: OwnedFrame;

  constructor(private readonly host: Element, private readonly refit: () => void) {
    this.frame = new OwnedFrame(host);
  }

  get active(): boolean {
    return this.observer !== undefined;
  }

  observe(textarea: HTMLTextAreaElement | undefined): void {
    if (!this.host.isConnected || this.observer || !textarea) return;
    this.lastWidth = readContentInlineSize(textarea);
    const observer = new OwnedResizeObserver(this.host, entries => {
      const width = readInlineSize(entries[0]);
      if (width === undefined || (this.lastWidth !== undefined && Math.abs(width - this.lastWidth) < 0.5)) return;
      this.lastWidth = width;
      this.frame.schedule(() => this.refit());
    });
    this.observer = observer;
    observer.observe(textarea);
  }

  disconnect(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.lastWidth = undefined;
    this.frame.cancel();
  }
}
