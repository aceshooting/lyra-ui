import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { hasRealContent } from './a11y.js';
import { changesForwardedSlot, defaultLabelForwardingSlots, isDefaultLabelNode } from './default-label-forwarding.js';
import { SEED_FIRST_RENDER_STATE } from './lyra-element.js';
import { OwnedMutationObserver } from './owned-observer.js';
import { followContent } from './shared-content-observer.js';
import { childNodesOf, flattenedAssignedNodesOf, parentNodeOf } from './safe-dom-read.js';

const CONTENT_CHANGES: MutationObserverInit = { childList: true, characterData: true, subtree: true };

type CheckedControlLabelHost = ReactiveControllerHost & HTMLElement & {
  readonly renderRoot?: ParentNode;
  readonly hasUpdated: boolean;
  [SEED_FIRST_RENDER_STATE]?: (seed: () => void) => void;
};

/** What a checked control hands {@linkcode CheckedControlLabelController}. */
export interface CheckedControlLabelOptions {
  /** Receives the default label's presence after every sample. */
  changed(present: boolean): void;
  /** The rendered default label slot (default: the first unnamed slot in the render root). */
  slot?(): HTMLSlotElement | null;
  /** Also resample when content of a named slot changes, for controls that derive more state from
   *  the same pass (default: only the unnamed label content). */
  everySlot?: boolean;
}

/**
 * Whether a checkbox-like control's unnamed label slot carries real content, so the label wrapper
 * and its gap collapse for an icon-only or `aria-label`-only control. Seeds from light DOM before
 * the first render (deferred behind hydration), then follows the rendered slot's flattened
 * assignment, forwarding slots below the host, projected text mutations and adoption.
 */
export class CheckedControlLabelController implements ReactiveController {
  private presentValue = false;
  /** The host's content at the last sample while that was text alone. */
  private sampledText?: string | null;
  private readonly observer: OwnedMutationObserver;
  private stopText?: () => void;

  constructor(
    private readonly host: CheckedControlLabelHost,
    private readonly options: CheckedControlLabelOptions,
  ) {
    // Presence needs only the content itself, so nothing here reads styles or watches ancestors.
    this.observer = new OwnedMutationObserver(host, this.onContent);
    host.addController(this);
  }

  private readonly onContent = (records: MutationRecord[]): void => {
    if (records.some((record) => this.concerns(record))) this.refresh();
  };

  /** The presence from the last sample. */
  get present(): boolean {
    return this.presentValue;
  }

  hostConnected(): void {
    this.host.addEventListener('slotchange', this.onSlotChange);
    // A reconnect is no longer a hydration boundary, so it samples the new tree at once.
    this.refresh();
  }

  hostDisconnected(): void {
    this.host.removeEventListener('slotchange', this.onSlotChange);
    this.stopObserving();
  }

  /** Call from the host's `adoptedCallback()` to observe in the new realm. */
  adopted(): void {
    this.observe();
  }

  /** Observes the current content and resamples, after a render path or assignment change. */
  refresh(): void {
    this.observe();
    this.recompute();
  }

  private stopObserving(): void {
    this.observer.clear();
    this.stopText?.();
    this.stopText = undefined;
  }

  private observe(): void {
    this.stopObserving();
    if (!this.host.isConnected) return;
    if (!this.host.firstElementChild) {
      // Text alone is the usual label, so all these controls share one observer.
      this.stopText = followContent(this.host, this.onContent);
      return;
    }
    this.observer.observe(this.host, { ...CONTENT_CHANGES, attributes: true, attributeFilter: ['slot'] });
    // What a forwarding slot projects lives outside the host's own subtree.
    for (const slot of this.host.querySelectorAll('slot')) {
      for (const node of flattenedAssignedNodesOf(slot) ?? []) this.observer.observe(node, CONTENT_CHANGES);
    }
  }

  /** Whether a mutation can change the sample: named-slot content does not, unless asked for. */
  private concerns({ type, target, addedNodes, removedNodes }: MutationRecord): boolean {
    const { host } = this;
    if (this.options.everySlot || type === 'attributes') return true;
    if (target === host) return [...addedNodes, ...removedNodes].some(isDefaultLabelNode);
    let top: Node = target;
    let parent = parentNodeOf(top);
    while (parent && parent !== host) parent = parentNodeOf((top = parent));
    return !parent || isDefaultLabelNode(top);
  }

  /** Bind on the rendered default slot (`@slotchange=${label.onSlotChange}`); also heard on the host. */
  readonly onSlotChange = (event: Event): void => {
    const target = event.target as Element | null;
    if (target?.nodeType !== 1 || target.localName !== 'slot') return;
    if (target.getRootNode() === this.host.renderRoot) {
      if ((target.getAttribute('name') ?? '') !== '') return;
    } else if (!changesForwardedSlot(event, defaultLabelForwardingSlots(this.host))) {
      return;
    }
    // The first assignment of a text the sample before the render already read tells nothing new.
    if (!this.host.firstElementChild && this.host.textContent === this.sampledText) return;
    this.refresh();
  };

  /** Every sample source (connect, slot and text observers) waits out a server-shadow hydration's
   *  first update, so the hydrating render reproduces the server's label-less markup. */
  private recompute(): void {
    if (this.host.hasUpdated || !this.host[SEED_FIRST_RENDER_STATE]) this.sample();
    else this.host[SEED_FIRST_RENDER_STATE](this.sample);
  }

  private readonly sample = (): void => {
    const root = this.host.renderRoot;
    if (!root) return;
    if (!this.host.firstElementChild) {
      this.sampledText = this.host.textContent;
      this.presentValue = Boolean(this.sampledText?.trim());
      this.options.changed(this.presentValue);
      return;
    }
    const slot = this.options.slot ? this.options.slot() : root.querySelector<HTMLSlotElement>('slot:not([name])');
    const nodes: Node[] = slot
      ? slot.assignedNodes({ flatten: true })
      : Array.from(this.host.childNodes)
          .filter(node => isDefaultLabelNode(node))
          .flatMap(node => {
            const assigned = node.nodeType === 1 ? flattenedAssignedNodesOf(node as Element) : null;
            if (!assigned) return [node];
            return assigned.length > 0 ? assigned : Array.from(childNodesOf(node));
          });
    this.presentValue = hasRealContent(nodes);
    this.sampledText = undefined;
    this.options.changed(this.presentValue);
  };
}
