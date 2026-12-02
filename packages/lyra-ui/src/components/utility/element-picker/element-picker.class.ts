import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { acquireAnnouncementSink, type AnnouncementSink } from '../../../internal/announcer.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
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
 * @since unreleased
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

  /** Whether picking is in progress. Picking and cancelling set it back to `false`. */
  @property({ type: Boolean, reflect: true }) active = false;

  /**
   * A selector list. Matching elements, and everything in their composed subtrees, are ignored by
   * hit testing and keyboard navigation. Invalid selectors exclude nothing.
   */
  @property() exclude = '';

  @state() private highlighted: Element | null = null;
  @state() private rect: DOMRectReadOnly | null = null;

  private session?: AbortController;
  private overlay?: OverlayHandle;
  private sink?: AnnouncementSink;
  private pressed = false;

  /** The element currently highlighted, or `null`. */
  get highlightedElement(): Element | null {
    return this.highlighted;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.active) this.startSession();
  }

  override disconnectedCallback(): void {
    this.stopSession();
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('active') && this.isConnected) {
      if (this.active) this.startSession();
      else this.stopSession();
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const layer = this.layer;
    if (!layer) return;
    if (this.active) promoteToTopLayer(layer, this);
    else releaseTopLayer(layer);
  }

  private get layer(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.layer');
  }

  /** Whether `element` is the picker itself, its UI, or matches `exclude`, through composed ancestry. */
  private readonly isExcluded = (element: Element): boolean => {
    const key = this.exclude.trim();
    for (let current: Element | null = element; current; current = composedParentElement(current)) {
      if (current === this) return true;
      if (key && this.matchesExclude(current, key)) return true;
    }
    return false;
  };

  private matchesExclude(element: Element, selector: string): boolean {
    try {
      return element.matches(selector);
    } catch {
      return false;
    }
  }

  private startSession(): void {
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
    this.overlay = activateOverlay({
      host: this,
      panel: () => this.layer,
      modal: false,
      trapFocus: false,
      onEscape: () => this.cancelPicking(),
    });
    this.sink = acquireAnnouncementSink('polite', { document: doc, source: this });
    this.sink.announce(this.localize('elementPickerActive'));
  }

  /** Ends the session silently; transient highlight and press state are reset. */
  private stopSession(): void {
    this.session?.abort();
    this.session = undefined;
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.sink?.release();
    this.sink = undefined;
    this.pressed = false;
    this.highlighted = null;
    this.rect = null;
  }

  private announce(text: string): void {
    this.sink?.announce(text);
  }

  private hitAt(x: number, y: number): Element | null {
    return deepElementFromPoint(x, y, { root: this.ownerDocument, exclude: this.isExcluded });
  }

  private setHighlight(element: Element | null, source: HighlightSource): void {
    if (element === this.highlighted) return;
    this.highlighted = element;
    this.rect = element ? element.getBoundingClientRect() : null;
    if (!element || !this.rect) return;
    const label = describePickedElement(element);
    if (source === 'keyboard') this.announce(label);
    this.emit('lr-element-hover', { element, rect: this.rect, label });
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.setHighlight(this.hitAt(event.clientX, event.clientY), 'pointer');
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) return;
    // The press belongs to the picker: no focus move, text selection, or page press handler.
    event.preventDefault();
    event.stopPropagation();
    this.pressed = true;
    this.setHighlight(this.hitAt(event.clientX, event.clientY), 'pointer');
  };

  private readonly onPointerCancel = (): void => {
    this.pressed = false;
    this.setHighlight(null, 'pointer');
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (!this.pressed) return;
    event.preventDefault();
    event.stopPropagation();
    this.pressed = false;
    const element = this.hitAt(event.clientX, event.clientY) ?? this.highlighted;
    if (element) this.pick(element);
  };

  private readonly onViewportChange = (): void => {
    const element = this.highlighted;
    if (!element) return;
    if (!element.isConnected) {
      this.setHighlight(null, 'pointer');
      return;
    }
    this.rect = element.getBoundingClientRect();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key === 'Enter') {
      const element = this.highlighted;
      if (!element) return;
      if (!element.isConnected) {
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
    const current = this.highlighted?.isConnected ? this.highlighted : null;
    if (!current) {
      this.setHighlight(this.keyboardStart(), 'keyboard');
      return;
    }
    const rtl = this.effectiveDirection === 'rtl';
    let next: Element | null = null;
    if (key === 'ArrowUp') next = pickableParent(current, this.isExcluded);
    else if (key === 'ArrowDown') next = pickableChildren(current, this.isExcluded)[0] ?? null;
    else {
      const forward = (key === 'ArrowRight') !== rtl;
      next = pickableSibling(current, forward ? 1 : -1, this.isExcluded);
    }
    if (next) this.setHighlight(next, 'keyboard');
  };

  /** The focused element, or the nearest boxed composed ancestor of it, else the body. */
  private keyboardStart(): Element | null {
    const doc = this.ownerDocument;
    let candidate: Element | null = deepActiveElementIn(doc);
    while (candidate && (this.isExcluded(candidate) || !hasLayoutBox(candidate))) {
      candidate = composedParentElement(candidate);
    }
    if (!candidate || candidate === doc.documentElement) candidate = doc.body;
    return candidate && hasLayoutBox(candidate) ? candidate : null;
  }

  private pick(element: Element): void {
    const rect = element.getBoundingClientRect();
    const label = describePickedElement(element);
    this.announce(this.localize('elementPickerPicked', undefined, { label }));
    // Ending the session before dispatch lets a listener start a new one by setting `active`.
    const sink = this.sink;
    this.sink = undefined;
    this.active = false;
    this.stopSession();
    // Keep the shared region alive long enough for the pick announcement to be read.
    if (sink) this.releaseLater(sink);
    this.emit('lr-element-pick', { element, rect, label });
  }

  private cancelPicking(): void {
    if (!this.session) return;
    const sink = this.sink;
    sink?.announce(this.localize('elementPickerCancelled'));
    this.sink = undefined;
    this.active = false;
    this.stopSession();
    if (sink) this.releaseLater(sink);
    this.emit('lr-element-pick-cancel', null);
  }

  private releaseLater(sink: AnnouncementSink): void {
    const view = this.ownerDocument.defaultView;
    if (!view) {
      sink.release();
      return;
    }
    view.setTimeout(() => sink.release(), sink.messageTtlMs);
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
    const px = (value: number): string => `${Math.round(value * 100) / 100}px`;
    return {
      outline: {
        'inset-block-start': px(rect.top),
        'inset-inline-start': px(start),
        'inline-size': px(rect.width),
        'block-size': px(rect.height),
      },
      tooltip: {
        'inset-block-start': px(above ? rect.top : rect.bottom),
        [alignEnd ? 'inset-inline-end' : 'inset-inline-start']: px(Math.max(0, alignEnd ? end : start)),
      },
      above,
    };
  }

  override render(): TemplateResult {
    const geometry = this.active && this.highlighted ? this.geometry() : null;
    const label = geometry && this.highlighted ? describePickedElement(this.highlighted) : '';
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
