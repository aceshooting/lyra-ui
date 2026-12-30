import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { activeFocusFromHost, shadowFocusTarget } from './active-element.js';
import { composedContains } from './composed-tree.js';
import { isHtmlElement, isSvgElement } from './dom-guards.js';
import { nearestFirst, repairUnavailableControlFocus } from './focus-navigation.js';
import { firstChildOf } from './safe-dom-read.js';

export { repairUnavailableControlFocus };

type FocusFallback = HTMLElement | null | undefined;

export interface ControlFocusRepairOptions {
  /**
   * Whether the focused button's own sibling buttons are tried before `extra(control)` (default
   * `true`). Pass `false` when `extra` is the host's complete, ordered fallback list: a button that
   * moves to another container is then re-found through it instead of focusing a neighbor.
   */
  readonly siblings?: boolean;
  /**
   * For lists and views whose rows come and go: follows every focused shadow element, not only a
   * button, and a focused control in one of the host's slots, and also repairs one that is hidden. Focus goes to the element itself when the render
   * only moved it, then to the nearest survivor with the same first `part` name (its own container
   * first, then what is left of its row, then other rows), then to `extra(control)`, by default the
   * `base` part, which needs no `tabindex` of its own. Runs after `updated()`, so a target the host
   * chose there wins. Only a keyboard user is scrolled along, and only with an element that moved.
   */
  readonly nearest?: boolean;
}

/** Lets a plain container take a focus that has no control left to go to, until it leaves again. */
export function holdFocus(container: HTMLElement): HTMLElement {
  if (!container.hasAttribute('tabindex')) {
    container.tabIndex = -1;
    container.addEventListener('blur', () => {
      // The component may have made it a lasting tab stop meanwhile.
      if (container.getAttribute('tabindex') === '-1') container.removeAttribute('tabindex');
    }, { once: true });
  }
  return container;
}

/** The elements with the focused one's `part`, in the order before the render. */
interface Peers {
  readonly document: Document;
  readonly selector: string | undefined;
  readonly before: readonly HTMLElement[];
  readonly index: number;
  readonly byKeyboard: boolean;
}

/**
 * Keeps keyboard focus inside a host whose focused shadow `<button>` ends an update disabled or
 * removed (a pager reaching its last page, a zoom button reaching its limit). The focused button is
 * read before each render; after it, focus moves to the first available of the button itself (a
 * render that only moved it drops its focus), the one sibling button of the same `part` that took
 * the place of a removed button, its other sibling buttons (same parent) and then
 * `extra(control)`, but only while focus has actually fallen out of place (see
 * `repairUnavailableControlFocus()`).
 */
export class ControlFocusRepairController implements ReactiveController {
  private focused?: HTMLElement | SVGElement;
  /** Read before render: a button the render removes has no parent afterwards. */
  private focusedParent?: ParentNode | null;
  private peers?: Peers;
  private rendering = false;

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    private readonly extra: ((control: HTMLElement) => Iterable<FocusFallback>) | undefined,
    private readonly options: ControlFocusRepairOptions = {},
  ) {
    host.addController(this);
  }

  /** Runs what the host does on a blur. Chromium also reports one when a render moves or removes the
   *  focused element; that waits for the end of the update, which it must not restart. */
  afterRender(leave: () => void): void {
    if (this.rendering) queueMicrotask(leave);
    else leave();
  }

  hostUpdate(): void {
    this.rendering = true;
    const rendered = shadowFocusTarget(this.host);
    const active = rendered ?? (this.options.nearest ? this.slottedFocus() : null);
    // Rows of a paged tree follow their key through the source's own controller.
    const followed = this.options.nearest && !active?.closest('[role="treeitem"][data-source-key]');
    this.focused = isHtmlElement(active)
      ? followed || (!this.options.nearest && active.localName === 'button') ? active : undefined
      : followed && active && isSvgElement(active) ? active : undefined;
    // `parentNode`, not `parentElement`: a top-level shadow child's parent is the shadow root.
    this.focusedParent = rendered && this.focused?.parentNode;
    this.peers = this.options.nearest && this.focused ? this.readPeers(this.focused, rendered !== null) : undefined;
  }

  /** The focused element of the page inside the host's slotted content. */
  private slottedFocus(): Element | null {
    if (!firstChildOf(this.host)) return null;
    const active = activeFocusFromHost(this.host);
    return active !== this.host && composedContains(this.host, active) ? active : null;
  }

  hostUpdated(): void {
    this.rendering = false;
    const control = this.focused;
    const parent = this.focusedParent;
    this.focused = undefined;
    this.focusedParent = undefined;
    if (!control) return;
    if (this.peers) {
      const targets = this.nearestTargets(control, parent, this.peers);
      const options = { hidden: true, preventScroll: !this.peers.byKeyboard || !control.isConnected };
      const { document } = this.peers;
      this.peers = undefined;
      // Focus handlers of the target may request an update, which must not start inside this one.
      queueMicrotask(() => {
        if (this.host.isConnected && this.host.ownerDocument === document) repairUnavailableControlFocus(control, targets, options);
      });
      return;
    }
    const siblings = parent && this.options.siblings !== false
      ? [...parent.children].filter((child): child is HTMLElement => child.localName === 'button' && isHtmlElement(child))
      : [];
    const part = control.getAttribute('part');
    const samePart = control.isConnected || part === null ? [] : siblings.filter((sibling) => sibling.getAttribute('part') === part);
    // A keyed list that moved the button dropped its focus: the button itself comes first.
    repairUnavailableControlFocus(control, [control, samePart.length === 1 ? samePart[0] : null, ...siblings, ...(this.extra?.(control as HTMLElement) ?? [])]);
  }

  private readPeers(control: Element, rendered: boolean): Peers {
    const part = rendered && control.getAttribute('part')?.trim().split(/\s+/)[0];
    const selector = part ? `[part~="${part}"]` : undefined;
    const before = selector ? [...this.host.shadowRoot!.querySelectorAll<HTMLElement>(selector)] : [];
    return { document: this.host.ownerDocument, selector, before, index: before.indexOf(control as HTMLElement), byKeyboard: control.matches(':focus-visible') };
  }

  /** Lazy: nothing beyond the first step is looked up while the control keeps its focus. */
  private *nearestTargets(control: HTMLElement | SVGElement, parent: ParentNode | null | undefined, peers: Peers): Generator<FocusFallback | SVGElement> {
    yield control;
    const nearest = nearestFirst(peers.before, peers.index);
    yield* nearest.filter((peer) => peer.parentNode === parent);
    if (parent) yield* [...parent.children].filter(isHtmlElement);
    yield* nearest;
    if (peers.selector) {
      const rendered = this.host.shadowRoot!.querySelectorAll<HTMLElement>(peers.selector);
      yield rendered[Math.min(peers.index, rendered.length - 1)];
    }
    for (const target of this.extra?.(control as HTMLElement) ?? this.host.shadowRoot!.querySelectorAll<HTMLElement>('[part~="base"]')) {
      if (!target?.matches('[part~="base"]') || target.hasAttribute('tabindex')) {
        yield target;
        continue;
      }
      yield holdFocus(target);
      // Asked for the next one: this container could not take the focus.
      target.removeAttribute('tabindex');
    }
  }
}

/** Registers a `ControlFocusRepairController` on `host`; call it from the constructor. */
export function repairControlFocusOnUpdate(
  host: ReactiveControllerHost & Element,
  extra?: (control: HTMLElement) => Iterable<FocusFallback>,
  options?: ControlFocusRepairOptions,
): ControlFocusRepairController {
  return new ControlFocusRepairController(host, extra, options);
}
