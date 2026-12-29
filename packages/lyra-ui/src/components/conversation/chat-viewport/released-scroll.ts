import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { boundingRectOf } from '../../../internal/safe-dom-read.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { ChatViewportScrollBlock } from './scroll-target.js';

/** How long a requested scroll waits for its message to get a height, in milliseconds. */
const MESSAGE_WAIT_MS = 2000;
/** How long the view rests before a scroll that a method started counts as finished, in milliseconds. */
const REST_MS = 500;

/** The place where a scroll method that released `follow` has put the view. Until the view moves down
 *  from there, being near the end is no arrival. */
export class ReleasedScroll {
  #top?: number | undefined;
  #height?: number | undefined;
  #waiting?: { readonly message: HTMLElement; readonly block: ChatViewportScrollBlock } | undefined;
  /** Pending while the method's own scroll may still move the view. */
  readonly #rest: OwnedTimeout;
  readonly #expiry: OwnedTimeout;

  constructor(host: Element) {
    this.#rest = new OwnedTimeout(host);
    this.#expiry = new OwnedTimeout(host);
  }

  hold(el: HTMLElement | null | undefined): void {
    this.#top = el?.scrollTop ?? 0;
    this.#height = el?.scrollHeight;
  }

  scrollTo(el: HTMLElement, top: number, behavior: ScrollBehavior): void {
    el.scrollTo({ top, behavior });
    this.hold(el);
    const goal = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight));
    if (Math.abs(el.scrollTop - goal) >= 1) this.#awaitRest(el);
  }

  scrollToRow(list: LyraVirtualList, index: number, align: 'start' | 'end' | 'auto', behavior: ScrollBehavior): void {
    list.scrollToIndex(index, { align, behavior });
    const el = list.scrollContainer;
    if (!el) return;
    this.hold(el);
    // Even an instant jump of the list is corrected once it has measured the rows there.
    this.#awaitRest(el);
  }

  #awaitRest(el: HTMLElement): void {
    this.#rest.schedule(REST_MS, () => {
      // On a busy page the timer can come before the event of a movement.
      if (el.scrollTop === this.#top) return;
      this.hold(el);
      this.#awaitRest(el);
    });
  }

  /** Remembers a message that has no height yet. One that gets it much later, because it was hidden or
   *  removed, must not move the reader any more. */
  waitFor(message: HTMLElement, block: ChatViewportScrollBlock): void {
    this.#waiting = { message, block };
    this.ready();
  }

  /** The waiting message, once it has a height. */
  ready(): { readonly message: HTMLElement; readonly block: ChatViewportScrollBlock } | undefined {
    const waiting = this.#waiting;
    if (!waiting) return undefined;
    if (boundingRectOf(waiting.message).height > 0) return waiting;
    // Without a document, no timer runs yet.
    if (!this.#expiry.pending) this.#expiry.schedule(MESSAGE_WAIT_MS, () => this.stopWaiting());
    return undefined;
  }

  stopWaiting(): void {
    this.#waiting = undefined;
    this.#expiry.cancel();
  }

  /** The reader takes over, or another scroll does: what a scroll method still wanted ends. */
  end(): void {
    this.stopWaiting();
    this.#rest.cancel();
    this.#height = undefined;
  }

  forget(): void {
    this.end();
    this.#top = undefined;
  }

  /** Whether the view went down by what the content grew: that is content added above it, which the
   *  browser or the page makes up for, and no movement of the reader. */
  #pushedDown(el: HTMLElement): boolean {
    const grown = this.#height === undefined ? 0 : el.scrollHeight - this.#height;
    return grown >= 1 && Math.abs(el.scrollTop - this.#top! - grown) <= 1;
  }

  resized(el: HTMLElement | null | undefined): void {
    if (el && this.#top !== undefined && (Math.abs(el.scrollTop - this.#top) < 1 || this.#pushedDown(el))) this.hold(el);
  }

  /** Takes a scroll into account; `true` while the view has not moved down from its place. `corrected`:
   *  the viewport itself has kept the reading position. */
  holds(el: HTMLElement, corrected: boolean): boolean {
    if (this.#top === undefined) return false;
    const own = this.#rest.pending;
    if (own) this.#awaitRest(el);
    if (own || corrected || el.scrollTop <= this.#top || this.#pushedDown(el)) this.hold(el);
    else if (el.scrollTop - this.#top >= 1) this.#top = undefined;
    return this.#top !== undefined;
  }
}
