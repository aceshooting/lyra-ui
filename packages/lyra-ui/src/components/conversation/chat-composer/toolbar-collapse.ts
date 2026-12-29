import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { activeFocusFromHost, focusMovedFrom, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { firstComposedFocusTarget } from '../../../internal/focus-navigation.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import type { mountNonmodalPopup } from '../../../internal/nonmodal-popup.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { isSlotElement } from '../../../internal/slot-content.js';
import { fitToolbar, rowWidth, shownControls, type ToolbarFit } from './row-fit.js';

const SHOWN = 'toolbar';
/** The slot inside the overflow popup. */
const FOLDED = 'toolbar-overflow';

/** A control with its last widths on the row. A folded one has none to measure, so its last ones count. */
interface Control {
  readonly element: HTMLElement;
  /** A forwarded slot. Its content answers to a slot of the page, so it cannot be moved from here. */
  readonly pinned: boolean;
  full: number;
  small: number;
  compact: boolean;
}

type ToolbarHost = ReactiveControllerHost & HTMLElement & { readonly renderRoot: ParentNode };

/**
 * Keeps the composer toolbar on one row while `active()`. Its controls first turn compact
 * (`data-compact`); the trailing ones that still do not fit move to the overflow popup by their `slot`
 * name, so each control stays the same element with its state and listeners. The content of a forwarded
 * slot stays on the row, where it gets shorter once nothing else can leave.
 */
export class ToolbarCollapseController implements ReactiveController {
  popupOpen = false;
  private fit: ToolbarFit = { compact: false, folded: 0 };
  private controls: readonly Control[] = [];
  private readonly compacted = new Set<Element>();
  private observed = new Set<Element>();
  private toolbar?: Element | undefined;
  private opening?: object | undefined;
  private session?: ReturnType<typeof mountNonmodalPopup> | undefined;
  private readonly frame: OwnedFrame;
  private readonly sizes: OwnedResizeObserver;

  constructor(private readonly host: ToolbarHost, private readonly active: () => boolean) {
    host.addController(this);
    this.frame = new OwnedFrame(host);
    // A frame later: folding changes the observed sizes, which an observer must not do.
    this.sizes = new OwnedResizeObserver(host, () => {
      if (!this.frame.pending) this.frame.schedule(() => this.update());
    });
  }

  get hasFolded(): boolean {
    return this.fit.folded > 0;
  }

  hostConnected(): void {
    this.sizes.resume();
  }

  hostUpdated(): void {
    const toolbar = this.active() ? this.part('toolbar') : undefined;
    if (toolbar === this.toolbar) return;
    this.toolbar = toolbar;
    // Past this update, whose render the result may change.
    queueMicrotask(() => {
      this.close(false);
      this.update();
    });
  }

  hostDisconnected(): void {
    this.sizes.disconnect();
    this.close(false);
  }

  readonly toggle = (): void => {
    if (this.opening) this.close(true);
    else void this.open();
  };

  /** Reads the slotted controls and the room they have, and folds or shows controls to match. */
  readonly update = (): void => {
    const { toolbar } = this;
    this.track();
    const { controls } = this;
    const more = this.part('toolbar-overflow-button');
    const view = this.host.ownerDocument.defaultView;
    if (!toolbar || !more || !view || !this.host.isConnected || !toolbar.clientWidth) return;

    const focused = activeFocusFromHost(this.host);
    const onMore = shadowFocusTarget(this.host) === more;
    const css = view.getComputedStyle(toolbar);
    const scale = layoutScale(toolbar).x;
    const gap = Number.parseFloat(css.columnGap) || 0;
    const row = {
      available: toolbar.clientWidth -
        (Number.parseFloat(css.paddingInlineStart) || 0) - (Number.parseFloat(css.paddingInlineEnd) || 0),
      gap,
      more: more.getBoundingClientRect().width / scale,
    };
    const before = this.hasFolded;
    // Shortened content does not show its own width.
    toolbar.removeAttribute('data-tight');
    // Each pass can show a control in a form that was never measured, so its real width is read next.
    for (let pass = controls.length + 2; pass > 0; pass--) {
      for (const control of controls) {
        if (control.element.slot !== SHOWN) continue;
        const width = rowWidth(boxesOf(control).map(box => box.getBoundingClientRect().width / scale), gap);
        control[control.compact ? 'small' : 'full'] = width;
      }
      if (!this.apply(fitToolbar(controls, row, this.fit))) break;
    }
    const widths = shownControls(controls, this.fit.folded).map(({ full, small, compact }) => compact ? small : full);
    if (this.hasFolded) widths.push(row.more);
    toolbar.toggleAttribute('data-tight', rowWidth(widths, gap) > row.available);
    if (!this.hasFolded) this.close(false);
    if (before !== this.hasFolded) this.host.requestUpdate();
    void this.host.updateComplete.then(() => this.repairFocus(focused, onMore));
  };

  /** Follows added and removed controls. One that left the toolbar gets its own slot and form back. */
  private track(): void {
    const elements = this.toolbar
      ? Array.from(this.host.children).filter((child): child is HTMLElement =>
          isHtmlElement(child) && (child.slot === SHOWN || child.slot === FOLDED))
      : [];
    for (const { element } of this.controls) {
      if (!elements.includes(element) && element.slot === FOLDED) element.slot = SHOWN;
    }
    this.controls = elements.map(element => this.controls.find(control => control.element === element) ??
      { element, pinned: isSlotElement(element), full: 0, small: 0, compact: false });
    if (elements.length === 0) {
      this.fit = { compact: false, folded: 0 };
      this.compact([]);
      this.close(false);
    }
    const observed = new Set(this.toolbar ? [this.toolbar, ...this.controls.flatMap(boxesOf)] : []);
    for (const element of this.observed) if (!observed.has(element)) this.sizes.unobserve(element);
    for (const element of observed) if (!this.observed.has(element)) this.sizes.observe(element);
    this.observed = observed;
  }

  /** Moves the controls to where `fit` puts them. False when they are there already. */
  private apply(fit: ToolbarFit): boolean {
    const shown = shownControls(this.controls, fit.folded);
    let changed = false;
    for (const control of this.controls) {
      const slot = shown.includes(control) ? SHOWN : FOLDED;
      const compact = fit.compact && slot === SHOWN;
      if (control.element.slot === slot && control.compact === compact) continue;
      changed = true;
      control.element.slot = slot;
      control.compact = compact;
    }
    this.fit = fit;
    this.compact(fit.compact ? shown : []);
    return changed;
  }

  /** Marks exactly `controls`. A mark that the page set itself is left alone. */
  private compact(controls: readonly Control[]): void {
    // A dropdown or popover wrapper is as wide as its trigger.
    const wanted = new Set(controls.flatMap(boxesOf).flatMap(box =>
      [box, ...Array.from(box.children).filter(child => child.slot === 'trigger')]));
    for (const element of this.compacted) {
      if (wanted.has(element)) continue;
      element.removeAttribute('data-compact');
      this.compacted.delete(element);
    }
    for (const element of wanted) {
      if (element.hasAttribute('data-compact')) continue;
      element.setAttribute('data-compact', '');
      this.compacted.add(element);
    }
  }

  /** Folding or showing a control must not drop the focus that was in it or on the button. */
  private repairFocus(focused: Element | null, onMore: boolean): void {
    if (!this.host.isConnected || focusMovedFrom(this.host, focused)) return;
    if (onMore) {
      if (this.hasFolded) return;
      const last = this.controls.at(-1);
      ((last && firstComposedFocusTarget(last.element)) ?? this.host).focus();
      return;
    }
    const control = this.controls.find(({ element }) => composedContains(element, focused));
    if (!control) return;
    if (control.element.slot === FOLDED && !this.popupOpen) this.part('toolbar-overflow-button')?.focus();
    else if (activeFocusFromHost(this.host) !== focused) (focused as HTMLElement).focus();
  }

  private async open(): Promise<void> {
    const opening = (this.opening = {});
    try {
      const { mountNonmodalPopup } = await import('../../../internal/nonmodal-popup.js');
      if (this.opening !== opening) return;
      this.popupOpen = true;
      this.host.requestUpdate();
      await this.host.updateComplete;
      const more = this.part('toolbar-overflow-button');
      const popup = this.part('toolbar-overflow-popup');
      if (this.opening !== opening || !more || !popup) return;
      const session = (this.session = mountNonmodalPopup(
        this.host, more as HTMLButtonElement, popup, true, restoreFocus => this.close(restoreFocus),
      ));
      if (!(await session.ready) && this.opening === opening) this.close(false);
    } catch {
      if (this.opening === opening) this.close(false);
    }
  }

  close(restoreFocus: boolean): void {
    this.opening = undefined;
    if (!this.popupOpen) return;
    this.popupOpen = false;
    this.session?.close(restoreFocus);
    this.session = undefined;
    this.host.requestUpdate();
  }

  private part(name: string): HTMLElement | undefined {
    return this.host.renderRoot.querySelector<HTMLElement>(`[part="${name}"]`) ?? undefined;
  }
}

/** The elements that take up room: a forwarded slot has no box and stands for its content. */
function boxesOf({ element }: Control): Element[] {
  return isSlotElement(element) ? element.assignedElements({ flatten: true }) : [element];
}
