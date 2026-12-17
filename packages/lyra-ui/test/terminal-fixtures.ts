import { waitUntil } from '@open-wc/testing';
import { nextFrame } from './frames.js';
import type { LyraTerminal } from '../src/components/lr-terminal.js';
import type { LyraVirtualList } from '../src/components/layout/virtual-list/virtual-list.class.js';

export async function settleClipboard(el: LyraTerminal): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await el.updateComplete;
}

/** Lets <lr-virtual-list>'s asynchronous row measurement / range events settle after a write():
 *  waits for a rendered row, then a few frames for the per-row ResizeObserver batches. */
export async function settleVirtualList(el: LyraTerminal): Promise<void> {
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  await list.updateComplete;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number]') !== null, 'virtual list rendered a row', { timeout: 3000 });
  for (let i = 0; i < 6; i++) await nextFrame();
}
