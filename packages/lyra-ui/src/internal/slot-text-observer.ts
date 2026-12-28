import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { OwnedMutationObserver } from './owned-observer.js';
import { slotConsumerNodes } from './slot-content.js';

/**
 * Samples slot presence again when the text of an assigned text node changes. No `slotchange` follows
 * such an edit, although a template that fills an empty binding makes exactly this one. Elements count
 * as content whatever they hold, so only the assigned text nodes themselves are observed.
 */
export class SlotTextObserver implements ReactiveController {
  private readonly observer: OwnedMutationObserver;
  private listening = false;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & { readonly renderRoot: Node },
    private readonly slots: readonly string[],
    private readonly sample: () => void,
  ) {
    this.observer = new OwnedMutationObserver(host, sample);
    host.addController(this);
  }

  hostConnected(): void {
    if (!this.listening) return;
    this.observe();
    // Text edited while the element was away.
    this.sample();
  }

  hostUpdated(): void {
    if (this.listening) return;
    this.listening = true;
    this.host.renderRoot.addEventListener('slotchange', this.observe);
    this.observe();
  }

  hostDisconnected(): void {
    this.observer.clear();
  }

  private readonly observe = (): void => {
    this.observer.clear();
    for (const name of this.slots) {
      for (const node of slotConsumerNodes(this.host, name)) {
        if (node.nodeType === 3) this.observer.observe(node, { characterData: true });
      }
    }
  };
}
