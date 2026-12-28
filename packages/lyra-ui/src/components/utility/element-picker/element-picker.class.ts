import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { getRootNodeOf, isConnectedOf, matchesOf, shadowRootHostOf } from '../../../internal/safe-dom-read.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { observeOverlayStack, type OverlayStackEntrySnapshot } from '../../../internal/overlay-stack.js';
import { getActiveNativeModal } from '../../../internal/native-modal-context.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { declaredDefaultConverter } from '../../../internal/converters.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { promoteToTopLayer, releaseTopLayer } from '../../../internal/top-layer-escape.js';
import { deepElementFromPoint, composedParentElement } from '../../../utilities/element-from-point.js';
import { describePickedElement } from './element-picker-label.js';
import { hasLayoutBox, pickableChildren, pickableParent, pickableSibling } from './element-picker-tree.js';
import { styles } from './element-picker.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_elementPickerActive, LYRA_DEFAULT_elementPickerCancelled, LYRA_DEFAULT_elementPickerPicked } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Detail of `lr-element-hover` and `lr-element-pick`. */
export interface LyraElementPickDetail {
  /** The deepest element under the pointer, or the one reached with the keyboard. */
  readonly element: Element;
  /** Its border box in viewport coordinates when the event was dispatched. */
  readonly rect: DOMRectReadOnly;
  /** A short description: the tag, then its accessible name or text in quotes. Never a form value. */
  readonly label: string;
}

export interface LyraElementPickerEventMap {
  'lr-element-hover': CustomEvent<LyraElementPickDetail>;
  'lr-element-pick': CustomEvent<LyraElementPickDetail>;
  'lr-element-pick-cancel': CustomEvent<null>;
}

/** How the current highlight was reached; keyboard moves are announced, pointer moves are not. */
type HighlightSource = 'pointer' | 'keyboard';

/** Room, in CSS pixels, the tooltip needs below the outline before it flips above it. */
const TOOLTIP_FLIP_MARGIN = 48;

/**
 * `<lr-element-picker>` — lets a user pick an element on the page, the way browser developer tools
 * do. While `active`, a non-interactive outline and a label tooltip follow the deepest element
 * under the pointer, found through open shadow roots and slots with `deepElementFromPoint()` (from
 * `utilities/element-from-point.js`). The picker's own outline and tooltip, and every element
 * matching `exclude` (with its composed subtree), are transparent to hit testing.
 *
 * A click or tap picks the highlighted element, dispatches `lr-element-pick` and turns `active`
 * off. Pointer presses during picking are swallowed: the page's own click, focus and selection
 * handlers do not run. A press interrupted by the browser (`pointercancel`, for example when a touch
 * turns into a scroll) picks nothing and clears the highlight. Escape cancels through the shared
 * overlay stack, dispatching `lr-element-pick-cancel`.
 *
 * Keyboard: with an element highlighted, ArrowUp moves to its parent, ArrowDown to its first child
 * and ArrowLeft/ArrowRight to the previous/next sibling (swapped under RTL), all in the composed
 * tree and skipping boxless and excluded elements; Enter picks. Without a highlight, the first
 * arrow key highlights the focused element. Keyboard moves are announced politely through the
 * document's shared live region, as are activation, picking and cancelling.
 *
 * The label is the element's tag followed by its accessible name, or its rendered text read
 * through slots and open shadow roots, cut to 40 characters: `button "Save draft"`. It never
 * contains a form-control value, editable content, or anything rendered inside a form-associated
 * custom element; a control is described by its labelling alone.
 *
 * The outline and tooltip use fixed positioning in logical coordinates and are promoted to the
 * browser top layer where supported, so they draw above dialogs and transformed ancestors. Setting
 * `active` from script never dispatches an event.
 *
 * @customElement lr-element-picker
 * @event lr-element-hover - The highlighted element changed; `detail` is `{ element, rect, label }`.
 * @event lr-element-pick - An element was picked with a click, a tap or Enter; same detail. `active`
 *   is already `false` when it dispatches, so a listener may set it back to `true` to pick again.
 * @event lr-element-pick-cancel - Picking was cancelled with Escape; `detail` is `null`.
 * @csspart outline - The box drawn around the highlighted element. Never receives pointer events.
 * @csspart tooltip - The label shown beside the outline. Never receives pointer events.
 * @cssprop --lr-element-picker-outline-color - Outline colour. Defaults to the brand colour.
 * @cssprop --lr-element-picker-fill - Fill painted inside the outline. Defaults to a quiet brand tint.
 * @status experimental
 * @since 34.0.0
 */
export class LyraElementPicker extends LyraElement<LyraElementPickerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    elementPickerActive: LYRA_DEFAULT_elementPickerActive,
    elementPickerCancelled: LYRA_DEFAULT_elementPickerCancelled,
    elementPickerPicked: LYRA_DEFAULT_elementPickerPicked,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Whether picking is in progress. Picking and cancelling set it back to `false`.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  get active(): boolean {
    return this._active;
  }
  set active(value: boolean) {
    this._active = value;
    // Ended at once: until the next update the picker would still take the keys and presses of the page.
    if (!value) this.stopSession();
  }
  private _active = false;

  /**
   * A selector list. Matching elements, and everything in their composed subtrees, are ignored by
   * hit testing and keyboard navigation. Invalid selectors exclude nothing.
   */
  @property({ converter: declaredDefaultConverter('') }) exclude = '';

  @state() private highlighted: Element | null = null;
  @state() private rect: DOMRectReadOnly | null = null;

  private session?: AbortController;
  private overlay?: OverlayHandle;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private pressed = false;
  /** The highlighted element's description, computed once per highlight rather than per frame. */
  private highlightedLabel = '';

  /** The element currently highlighted, or `null`. */
  get highlightedElement(): Element | null {
    return this.highlighted;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.active) return;
    this.startSession(false);
    // Removal auto-hid the layer and released its promotion; promote it again on the next render.
    if (this.hasUpdated) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.stopSession();
    const layer = this.layer;
    if (layer) releaseTopLayer(layer);
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('active') && this.active && this.isConnected) this.startSession(this.hasUpdated);
    if (changed.has('exclude') && this.highlighted && this.isExcluded(this.highlighted)) {
      this.highlighted = null;
      this.highlightedLabel = '';
      this.rect = null;
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const layer = this.layer!; // render() always draws the layer
    if (this.active) promoteToTopLayer(layer);
    else releaseTopLayer(layer);
  }

  private get layer(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.layer');
  }

  /** Whether `element` is the picker itself, its UI, or matches `exclude`, through composed ancestry. */
  private readonly isExcluded = (element: Element): boolean => {
    const key = typeof this.exclude === 'string' ? this.exclude.trim() : '';
    for (let current: Element | null = element; current; current = composedParentElement(current)) {
      if (current === this) return true;
      if (key && this.matchesExclude(current, key)) return true;
    }
    return false;
  };

  /** Whether `element` can still be picked: the page may have removed or excluded it since it was highlighted. */
  private isPickable(element: Element): boolean {
    return isConnectedOf(element) && !this.isExcluded(element);
  }

  private matchesExclude(element: Element, selector: string): boolean {
    try {
      return matchesOf(element, selector);
    } catch {
      return false;
    }
  }

  private startSession(announceActivation = true): void {
    if (this.session) return;
    const doc = this.ownerDocument;
    const session = new AbortController();
    this.session = session;
    const options = { capture: true, signal: session.signal };
    doc.addEventListener('pointermove', this.onPointerMove, { ...options, passive: true });
    doc.addEventListener('pointerdown', this.onPointerDown, options);
    doc.addEventListener('pointercancel', this.onPointerCancel, options);
    doc.addEventListener('click', this.onClick, options);
    doc.addEventListener('keydown', this.onKeyDown, options);
    const view = doc.defaultView;
    view?.addEventListener('scroll', this.onViewportChange, { capture: true, passive: true, signal: session.signal });
    view?.addEventListener('resize', this.onViewportChange, { passive: true, signal: session.signal });
    // A press released outside this window never reaches the document; leaving the window ends it.
    view?.addEventListener('blur', this.onWindowBlur, { signal: session.signal });
    this.overlay = activateNonmodalOverlay({
      host: this,
      panel: () => this.layer,
      onEscape: () => this.cancelPicking(),
    });
    if (announceActivation) this.announcements.announcePolite(this.localize('elementPickerActive'));
  }

  /** Ends the session silently; transient highlight and press state are reset. */
  private stopSession(): void {
    this.session?.abort();
    this.session = undefined;
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.pressed = false;
    this.highlighted = null;
    this.highlightedLabel = '';
    this.rect = null;
  }

  private announce(text: string): void {
    this.announcements.announcePolite(text);
  }

  /** The shadow roots around the picker. A closed one hides its content from the document only. */
  private enclosingRoots(): Map<Element, ShadowRoot> {
    const roots = new Map<Element, ShadowRoot>();
    for (let node: Element = this; ; ) {
      const root = getRootNodeOf(node);
      const host = shadowRootHostOf(root);
      if (!host) return roots;
      roots.set(host, root as ShadowRoot);
      node = host;
    }
  }

  private hitAt(x: number, y: number): Element | null {
    const roots = this.enclosingRoots();
    let root: DocumentOrShadowRoot | undefined = this.ownerDocument;
    let hit: Element | null = null;
    while (root) {
      const inner = deepElementFromPoint(x, y, { root, exclude: this.isExcluded });
      if (!inner || inner === hit) break;
      hit = inner;
      root = roots.get(hit);
    }
    return hit;
  }

  private setHighlight(element: Element | null, source: HighlightSource): void {
    if (element === this.highlighted) return;
    this.highlighted = element;
    this.rect = element ? Element.prototype.getBoundingClientRect.call(element) : null;
    this.highlightedLabel = '';
    if (!element || !this.rect) return;
    const label = describePickedElement(element);
    this.highlightedLabel = label;
    if (source === 'keyboard') this.announce(label);
    this.emit('lr-element-hover', { element, rect: this.rect, label });
  }

  /** A dialog above the picker takes the page's input; a tooltip, menu or other popup does not. */
  private ownsInput(): boolean {
    if (!this.overlay?.isActive()) return false;
    if (this.overlay.isTopmost()) return true;
    let entries: readonly OverlayStackEntrySnapshot[] = [];
    observeOverlayStack(this.ownerDocument, (snapshot) => { entries = snapshot.entries; })();
    const index = entries.findIndex((entry) => entry.host === this);
    const above = entries.slice(index + 1);
    // With nothing above it, the picker lost the top place to a modal outside the stack.
    if (index < 0 || above.length === 0 || above.some((entry) => entry.modal)) return false;
    const nativeModal = getActiveNativeModal(this.ownerDocument);
    return !nativeModal || composedContains(nativeModal, this.layer);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.ownsInput()) return;
    this.setHighlight(this.hitAt(event.clientX, event.clientY), 'pointer');
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.ownsInput()) return;
    if (!event.isPrimary || event.button !== 0) return;
    // The press belongs to the picker: no focus move, text selection, or page press handler.
    event.preventDefault();
    event.stopPropagation();
    this.pressed = true;
    this.setHighlight(this.hitAt(event.clientX, event.clientY), 'pointer');
  };

  private readonly onPointerCancel = (): void => {
    if (!this.ownsInput()) {
      this.pressed = false;
      return;
    }
    this.pressed = false;
    this.setHighlight(null, 'pointer');
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (!this.ownsInput()) {
      this.pressed = false;
      return;
    }
    if (!this.pressed) return;
    event.preventDefault();
    event.stopPropagation();
    this.pressed = false;
    const element = this.hitAt(event.clientX, event.clientY) ?? this.highlighted;
    if (element && this.isPickable(element)) this.pick(element);
    else this.setHighlight(null, 'pointer');
  };

  private readonly onWindowBlur = (): void => {
    this.pressed = false;
  };

  private readonly onViewportChange = (): void => {
    const element = this.highlighted;
    if (!element) return;
    if (!isConnectedOf(element)) {
      this.setHighlight(null, 'pointer');
      return;
    }
    this.rect = Element.prototype.getBoundingClientRect.call(element);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.ownsInput()) return;
    if (shouldIgnoreNavigationKey(event) || event.shiftKey) return;
    const key = event.key;
    // A keyboard activation is not the release of an earlier pointer press: its click is the page's.
    if (key === 'Enter' || key === ' ') this.pressed = false;
    if (key === 'Enter') {
      const element = this.highlighted;
      if (!element) return;
      if (!this.isPickable(element)) {
        this.setHighlight(null, 'keyboard');
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.pick(element);
      return;
    }
    if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const current = this.highlighted && this.isPickable(this.highlighted) ? this.highlighted : null;
    if (!current) {
      this.setHighlight(this.keyboardStart(), 'keyboard');
      return;
    }
    const rtl = this.effectiveDirection === 'rtl';
    let next: Element | null = null;
    if (key === 'ArrowUp') next = pickableParent(current, this.isExcluded);
    else if (key === 'ArrowDown') next = pickableChildren(current, this.isExcluded, this.enclosingRoots())[0] ?? null;
    else {
      const forward = (key === 'ArrowRight') !== rtl;
      next = pickableSibling(current, forward ? 1 : -1, this.isExcluded, this.enclosingRoots());
    }
    if (next) this.setHighlight(next, 'keyboard');
  };

  /** The focused element, or the nearest boxed composed ancestor of it, else the body. */
  private keyboardStart(): Element | null {
    const doc = this.ownerDocument;
    let candidate: Element | null = activeFocusFromHost(this);
    while (candidate && (this.isExcluded(candidate) || !hasLayoutBox(candidate))) {
      candidate = composedParentElement(candidate);
    }
    if (!candidate || candidate === doc.documentElement) candidate = doc.body;
    return candidate && !this.isExcluded(candidate) && hasLayoutBox(candidate) ? candidate : null;
  }

  private pick(element: Element): void {
    const rect = Element.prototype.getBoundingClientRect.call(element);
    const label = describePickedElement(element);
    this.announce(this.localize('elementPickerPicked', undefined, { label }));
    // Ending the session before dispatch lets a listener start a new one by setting `active`.
    this.active = false;
    this.emit('lr-element-pick', { element, rect, label });
  }

  private cancelPicking(): void {
    if (!this.session) return;
    this.announce(this.localize('elementPickerCancelled'));
    this.active = false;
    this.emit('lr-element-pick-cancel', null);
  }

  private geometry(): { outline: Record<string, string>; tooltip: Record<string, string>; above: boolean } | null {
    const rect = this.rect;
    if (!rect) return null;
    const doc = this.ownerDocument;
    const viewportInline = doc.documentElement.clientWidth;
    const viewportBlock = doc.documentElement.clientHeight;
    const rtl = this.effectiveDirection === 'rtl';
    const start = rtl ? viewportInline - rect.right : rect.left;
    const end = viewportInline - start - rect.width;
    const alignEnd = end < start;
    const above = rect.bottom + TOOLTIP_FLIP_MARGIN > viewportBlock && rect.top > TOOLTIP_FLIP_MARGIN;
    // A target spanning (or outside) the viewport keeps its tooltip on screen: below placement is
    // clamped into the viewport's block range, and above placement never starts past its end.
    const blockStart = above
      ? Math.min(rect.top, viewportBlock)
      : Math.min(Math.max(rect.bottom, 0), Math.max(0, viewportBlock - TOOLTIP_FLIP_MARGIN));
    const px = (value: number): string => `${Math.round(value * 100) / 100}px`;
    return {
      outline: {
        'inset-block-start': px(rect.top),
        'inset-inline-start': px(start),
        'inline-size': px(rect.width),
        'block-size': px(rect.height),
      },
      tooltip: {
        'inset-block-start': px(blockStart),
        [alignEnd ? 'inset-inline-end' : 'inset-inline-start']: px(Math.max(0, alignEnd ? end : start)),
      },
      above,
    };
  }

  override render(): TemplateResult {
    const geometry = this.active && this.highlighted ? this.geometry() : null;
    const label = geometry ? this.highlightedLabel : '';
    return html`<div class="layer" ?hidden=${!this.active}>${geometry
      ? html`<div part="outline" aria-hidden="true" style=${styleMap(geometry.outline)}></div><div
            part="tooltip"
            aria-hidden="true"
            data-placement=${geometry.above ? 'above' : 'below'}
            style=${styleMap(geometry.tooltip)}
          >${label}</div>`
      : nothing}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-element-picker': LyraElementPicker;
  }
}
