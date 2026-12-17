import { twoFrames } from './frames.js';
import type { LyraActivityFeed, ActivityEntry } from '../src/components/lr-activity-feed.js';

export function makeEntries(count: number): ActivityEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `e${i}`,
    text: `Entry ${i}`,
  }));
}

export async function semanticListOwner(el: LyraActivityFeed): Promise<HTMLElement> {
  await el.updateComplete;
  const virtualList = el.shadowRoot!.querySelector('lr-virtual-list') as
    | (HTMLElement & {
        scrollContainer?: HTMLElement;
        updateComplete: Promise<unknown>;
      })
    | null;
  if (virtualList) {
    await virtualList.updateComplete;
    await twoFrames();
    const owner = virtualList.scrollContainer;
    if (!owner) throw new Error('The virtual list did not create its semantic list owner.');
    return owner;
  }
  const owner = el.shadowRoot!.querySelector<HTMLElement>('[part="body"][role="list"]');
  if (!owner) throw new Error('The plain activity feed did not create its semantic list owner.');
  return owner;
}
