import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { shadowFocusTarget } from './active-element.js';
import { isHtmlElement } from './dom-guards.js';
import { repairUnavailableControlFocus } from './focus-navigation.js';

type FocusFallback = HTMLElement | null | undefined;

export interface ControlFocusRepairOptions {
  /**
   * Whether the focused button's own sibling buttons are tried before `extra(control)` (default
   * `true`). Pass `false` when `extra` is the host's complete, ordered fallback list: a button that
   * moves to another container is then re-found through it instead of focusing a neighbor.
   */
  readonly siblings?: boolean;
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
  private focused?: HTMLElement;
  /** Read before render: a button the render removes has no parent afterwards. */
  private focusedParent?: ParentNode | null;

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    private readonly extra: (control: HTMLElement) => Iterable<FocusFallback> = () => [],
    private readonly options: ControlFocusRepairOptions = {},
  ) {
    host.addController(this);
  }

  hostUpdate(): void {
    const active = shadowFocusTarget(this.host);
    this.focused = isHtmlElement(active) && active.localName === 'button' ? active : undefined;
    // `parentNode`, not `parentElement`: a top-level shadow child's parent is the shadow root.
    this.focusedParent = this.focused?.parentNode;
  }

  hostUpdated(): void {
    const control = this.focused;
    const parent = this.focusedParent;
    this.focused = undefined;
    this.focusedParent = undefined;
    if (!control) return;
    const siblings = parent && this.options.siblings !== false
      ? [...parent.children].filter((child): child is HTMLElement => child.localName === 'button' && isHtmlElement(child))
      : [];
    const part = control.getAttribute('part');
    const samePart = control.isConnected || part === null ? [] : siblings.filter((sibling) => sibling.getAttribute('part') === part);
    // A keyed list that moved the button dropped its focus: the button itself comes first.
    repairUnavailableControlFocus(control, [control, samePart.length === 1 ? samePart[0] : null, ...siblings, ...this.extra(control)]);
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
