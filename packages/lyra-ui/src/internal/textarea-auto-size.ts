import { OwnedResizeObserver, readInlineSize } from './owned-observer.js';
import { OwnedFrame } from './owned-timer.js';
import { finiteNumber } from './numbers.js';

/**
 * Sizes a native textarea's block size to its value. Collapses first so a shrinking edit shrinks the
 * box too, keeps overflow scrollable when a cap or a constraining parent limits the height, and
 * leaves an empty textarea to its `rows`: its `scrollHeight` can include a wrapped placeholder.
 */
export function fitTextareaToContent(textarea: HTMLTextAreaElement): void {
  textarea.style.blockSize = 'auto';
  textarea.style.overflowY = 'auto';
  if (textarea.value === '') return;
  const computed = textarea.ownerDocument.defaultView?.getComputedStyle(textarea);
  if (!computed) return;
  const borderBlock =
    finiteNumber(parseFloat(computed.borderBlockStartWidth), 0) +
    finiteNumber(parseFloat(computed.borderBlockEndWidth), 0);
  // CSS resolves max-block-size against the current allocation, including percentage caps.
  textarea.style.blockSize = `${textarea.scrollHeight + borderBlock}px`;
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
    this.lastWidth = textarea.getBoundingClientRect().width;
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
    this.frame.cancel();
  }
}
