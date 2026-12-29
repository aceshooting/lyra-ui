import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { ScrollRegionController } from '../../../internal/scroll-region.js';
import { packChips } from './chips-packing.js';

type TrayHost = ReactiveControllerHost & HTMLElement & { readonly hasUpdated: boolean };

/**
 * Scrolls the attachment tray inside `--lr-chat-composer-chips-max-block-size`. The tray becomes a
 * scroll container only while its chips do not fit, so an unlimited tray never clips a focus ring.
 * While it scrolls, it is a named keyboard-reachable region, and a chip that is added or that gets
 * keyboard focus is brought fully into view inside the tray, never by moving the page.
 * `field` is the box the tray shares with the draft, when chips may sit beside it.
 */
export class ChipsTrayController implements ReactiveController {
  private readonly region: ScrollRegionController;
  private readonly sizes: OwnedResizeObserver;
  private readonly frame: OwnedFrame;
  private tray?: HTMLElement | undefined;
  /** The observed `field`. */
  private shared?: HTMLElement | undefined;
  private chips?: Set<Element>;
  private added?: Element;

  constructor(private readonly host: TrayHost, private readonly find: () => HTMLElement | null, name: () => string,
    private readonly field: () => HTMLElement | null) {
    host.addController(this);
    this.region = new ScrollRegionController(host, () => {
      const el = this.find();
      return el?.classList.contains('scrolls') ? [{ el, name: name() }] : [];
    });
    this.frame = new OwnedFrame(host);
    // A frame later: scrolling changes the tray's own size, which an observer must not do.
    this.sizes = new OwnedResizeObserver(host, () => {
      if (!this.frame.pending) this.frame.schedule(() => this.measure());
    });
  }

  hostConnected(): void {
    this.sizes.resume();
  }

  hostUpdated(): void {
    const tray = this.find() ?? undefined;
    if (tray === this.tray) return;
    this.release();
    this.tray = tray;
    if (!tray) return;
    tray.addEventListener('slotchange', this.onSlotChange);
    tray.addEventListener('focusin', this.onFocusIn);
    this.onSlotChange();
  }

  /** Lets go of the tray and the field that another placement of the chips replaces. */
  private release(): void {
    const { tray, shared } = this;
    tray?.removeEventListener('slotchange', this.onSlotChange);
    tray?.removeEventListener('focusin', this.onFocusIn);
    for (const box of [tray, shared]) if (box) this.sizes.unobserve(box);
    shared?.parentElement?.removeAttribute('data-chips-above');
    this.shared = undefined;
  }

  hostDisconnected(): void {
    this.sizes.disconnect();
  }

  private readonly onSlotChange = (): void => {
    const slot = this.tray?.querySelector('slot');
    const chips = new Set(slot?.assignedElements({ flatten: true }) ?? []);
    for (const chip of this.chips ?? []) if (!chips.has(chip)) this.sizes.unobserve(chip);
    for (const chip of chips) {
      if (this.chips?.has(chip)) continue;
      this.sizes.observe(chip);
      // The chips the composer starts with are not news; later ones are, once they have a size.
      if (this.chips) this.added = chip;
    }
    // A composer without chips observes nothing.
    this.shared = this.field() ?? undefined;
    for (const box of [this.tray, this.shared]) {
      if (!box) continue;
      if (chips.size > 0) this.sizes.observe(box);
      else this.sizes.unobserve(box);
    }
    this.chips = chips;
    if (this.added && !chips.has(this.added)) this.added = undefined;
    this.measure();
  };

  private measure(): void {
    const tray = this.tray;
    if (!tray || !this.host.isConnected) return;
    const field = this.field();
    if (field) packChips(field, tray, this.chips ?? []);
    // A limited tray reports the overflow of its chips whether or not it scrolls yet.
    const scrolls = tray.scrollHeight - tray.clientHeight > 1;
    if (tray.classList.contains('scrolls') !== scrolls) {
      tray.classList.toggle('scrolls', scrolls);
      this.region.sync();
    }
    const added = this.added;
    if (added && added.getBoundingClientRect().height > 0) {
      this.added = undefined;
      if (scrolls) this.reveal(added);
    }
  }

  private readonly onFocusIn = (event: FocusEvent): void => {
    // A pointer press must not move its target away before the click.
    if (!this.tray?.classList.contains('scrolls') || event.target === this.tray || !isKeyboardFocusEvent(event)) return;
    const target = event.target as Element;
    const chip = [...this.chips ?? []].find(candidate => candidate.contains(target));
    // One wrapper around all chips is no chip: show the focused element itself.
    this.reveal(chip && chip.getBoundingClientRect().height <= this.tray.clientHeight ? chip : target);
  };

  private reveal(el: Element): void {
    const tray = this.tray!;
    const box = el.getBoundingClientRect();
    const top = tray.getBoundingClientRect().top + tray.clientTop;
    // The tray's own padding is the room a focus ring needs.
    const room = Number.parseFloat(tray.ownerDocument.defaultView?.getComputedStyle(tray).paddingBlockStart ?? '') || 0;
    const above = box.top - top - room;
    const below = box.bottom - top - tray.clientHeight + room;
    if (above < 0) tray.scrollTop += above;
    else if (below > 0) tray.scrollTop += Math.min(below, above);
  }
}
