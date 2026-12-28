import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { composedContains, flattenedParentElement } from '../../../internal/composed-tree.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { litDevWarnings } from '../../../internal/dev-warning.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
import { closeIcon } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { tag } from '../../../internal/prefix.js';
import { parentElementOf } from '../../../internal/safe-dom-read.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import type { LyraMapAnchorBoundary, LyraMapAnchorCloseDetail, LyraMapAnchorCloseReason, LyraMapAnchorDisconnectDetail, LyraMapAnchorSafeArea } from './map-anchor-options.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChildOperation, type MapAnchorOwner } from './map-anchor-seam.js';
import { styles } from './map-anchor.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_mapCloseWithLabel } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_close } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface LyraMapAnchorEventMap {
  'lr-map-anchor-disconnect': CustomEvent<LyraMapAnchorDisconnectDetail>;
  'lr-map-anchor-dismiss-request': CustomEvent<LyraMapAnchorCloseDetail>;
  'lr-map-anchor-dismiss': CustomEvent<LyraMapAnchorCloseDetail>;
}

/** Why an open anchor is not placed: no map, another slot, or nested inside another anchor. */
type MapAnchorDetachment = 'map' | 'slot' | 'nested';

/**
 * `<lr-map-anchor>` — rich, interactive content anchored to a coordinate of its `<lr-map>`. Every
 * anchor is an independent panel: whoever owns it opens, moves and closes it without affecting the
 * map's other anchors or its `anchor` slot. The content stays the caller's own light-DOM nodes,
 * never cloned or moved, so their listeners, component state and application CSS survive camera
 * moves, off-screen hiding, `mapStyle` replacement and map reconnects.
 *
 * Make the anchor a direct child of `lr-map`, where it assigns itself to the map's `anchors` slot,
 * or author `slot="anchors"` yourself; frameworks that hydrate server markup should author it. An
 * element assigned to `anchors` may also wrap anchors. An anchor anywhere else (no map, another
 * slot, or inside another anchor's content) stays hidden, with a development warning while open.
 * `lr-map.js` does not register this element: import `lr-map-anchor.js` as well.
 *
 * While `open`, with a valid `lngLat` and content, the panel sits above the point, flips below it
 * near the top edge and shifts on both axes to stay inside the map allocation minus `safeArea` and
 * any `boundary` elements; the camera and `lngLat` are never changed. Each of those two defaults
 * to the map's `anchorSafeArea`/`anchorBoundary` while `undefined`, and logical safe-area edges
 * follow the map's direction. The panel hides, without closing, while the point is off screen, the
 * content is empty, the anchor is `hidden`, the map is not ready, inert or disabled, or more than 16
 * anchors of the map are open (later ones, in document order, wait until one closes), and returns
 * when that changes. It stays placed through a `mapStyle` replacement.
 *
 * Anchors do not avoid each other. Overlapping ones are painted in the order they were last
 * opened, focused or pressed, with the one containing focus in front, above the map's own `anchor`
 * slot panel; the ordering never moves the elements, and Tab follows document order.
 *
 * Opening never moves focus, except to an `[autofocus]` element of the content on the first
 * placement after `open` becomes true. When a shown anchor holding focus hides, closes or is
 * removed, focus returns to where it came from, else to the map. A `closable` anchor shows a
 * localized close button and closes on Escape: an overlay open inside it closes first, then the
 * anchor containing focus, else the frontmost closable anchor. A `label` (or a host `aria-label`,
 * which wins) names the panel as a group; without one, the content owns its semantics. There is no
 * show or hide motion.
 *
 * @customElement lr-map-anchor
 * @attr {boolean | 'until-found'} hidden - Hides the panel without changing `open`. Removing the
 *   attribute permits placement again when the other placement conditions hold.
 * @slot - The anchored content, any light DOM. It is only rendered, never cloned or moved.
 * @slot close-icon - Replaces the glyph of the close button.
 * @event lr-map-anchor-dismiss-request - **Cancelable.** Frozen `detail: { reason }` (`'api'`,
 *   `'close-button'` or `'escape'`) before a requested close. `preventDefault()` keeps the anchor
 *   open, and a listener that changes `open`, `lngLat` or the anchor's map abandons the close. An
 *   `open = false` assignment is a silent state write.
 * @event lr-map-anchor-dismiss - Frozen `detail: { reason }` after an accepted close has set `open`
 *   to false. Not fired when the panel merely hides, or for removal or disconnect.
 * @event lr-map-anchor-disconnect - Non-cancelable cleanup notification with frozen `{ reason, anchor }`
 *   after a genuine disconnection. The former owning map also receives the notification. Same-task
 *   moves are silent, and later reconnection re-arms the anchor for another removal.
 * @csspart base - The positioned panel surface. A `z-index` set on it replaces automatic ordering.
 * @csspart arrow - The decorative pointer toward the projected coordinate when `arrow` is set.
 * @csspart body - The scrolling content wrapper. The close button owns its
 *   own column at the block-start, inline-end corner, so a slotted header never runs under it and
 *   long details scroll here while the close button stays visible. While its content overflows it
 *   takes a keyboard tab stop, so read-only details can be scrolled without a pointer.
 * @csspart close-button - The localized icon close button of a `closable` anchor, named
 *   `Close {label}` (`mapCloseWithLabel`) with the anchor's accessible name, else `Close`.
 * @csspart close-icon - The wrapper of the close glyph.
 * @cssstate placed - Matches while the panel is placed and shown.
 * @cssprop [--lr-map-anchor-bg=var(--lr-color-surface-overlay)] - Anchored panel background.
 * @cssprop [--lr-map-anchor-backdrop-filter=none] - Backdrop filter applied to the anchored panel surface.
 * @cssprop [--lr-map-anchor-arrow-size=var(--lr-size-0-375rem)] - Height and half the width of the pointer.
 * @cssprop [--lr-map-anchor-inline-size=max-content] - Preferred inline size of the anchored panel, capped by the available space.
 * @cssprop [--lr-map-anchor-min-inline-size=0px] - Minimum inline size of the anchored panel, clamped to the available space.
 * @cssprop [--lr-map-anchor-max-inline-size] - Maximum inline size of the anchored panel, clamped to the positioner's available inline space.
 * @cssprop [--lr-map-anchor-max-block-size] - Maximum block size of the anchored panel, clamped to the positioner's available block space.
 * @cssprop [--lr-map-anchor-radius=var(--lr-radius)] - Anchored panel corner radius.
 * @cssprop [--lr-map-anchor-padding=var(--lr-space-m)] - Uniform padding around anchor content.
 * @cssprop [--lr-map-anchor-shadow=var(--lr-shadow-m)] - Anchored panel shadow.
 * @cssprop --lr-map-anchor-body-overflow - Anchor body overflow. Defaults to `auto`, or `clip` when `fill` (or `anchor-fill`) is set.
 * @cssprop [--lr-map-anchor-color=var(--lr-color-text)] - Text color of the anchored panel.
 * @cssprop [--lr-map-anchor-z-index] - Stacking order of the panel. Defaults to the shared map
 *   overlay layer plus the rank of sibling anchors; a value set here replaces that ordering.
 * @cssprop [--lr-map-anchor-overflow=hidden] - Overflow of the panel itself (not `body`); an arrow keeps it visible.
 * @cssprop [--lr-map-anchor-close-inline-size=auto] - Inline size of the close button; clamped at a 24px minimum target floor.
 * @cssprop [--lr-map-anchor-close-block-size=auto] - Block size of the close button; clamped at a 24px minimum target floor.
 * @cssprop [--lr-map-anchor-close-color=var(--lr-color-text-quiet)] - Resting foreground color of the close button.
 * @cssprop [--lr-map-anchor-close-radius=var(--lr-radius)] - Corner radius of the close button.
 * @cssprop [--lr-map-anchor-close-z-index=auto] - Stacking order of the close button inside the panel.
 * @cssprop [--lr-map-anchor-close-position=relative] - Close action positioning. Use `absolute` to remove it from flow.
 * @cssprop [--lr-map-anchor-close-inset-block-start=auto] - Logical block-start close action offset.
 * @cssprop [--lr-map-anchor-close-inset-inline-end=auto] - Logical inline-end close action offset.
 * @cssprop --lr-map-anchor-close-margin - Uniform close action margin. Unset, the standalone anchor uses the shared extra-small space on every edge and the map slot aligns the action to the inline end with an extra-small gap above.
 * @cssprop [--lr-map-anchor-close-reservation=0px] - Extra inline-end padding of `body`, for a
 *   close button moved over the content through `::part(close-button)`. Logical, so it pads the left edge under RTL.
 * @cssprop --lr-map-popup-close-button-active-bg - Pressed background of `close-button`; defaults to a press-mixed `--lr-color-brand-quiet`.
 * @cssprop --lr-map-popup-close-button-active-color - Pressed foreground of `close-button`; defaults to `--lr-color-brand`.
 * @cssprop --lr-map-popup-close-button-hover-bg - Hover background of `close-button`; defaults to `--lr-color-brand-quiet`.
 * @cssprop --lr-map-popup-close-button-hover-color - Hover foreground of `close-button`; defaults to `--lr-color-brand`.
 * @cssprop --lr-positioner-available-block-size - Available block size the positioner publishes on the floating popup; caps the popup height.
 * @cssprop --lr-positioner-available-inline-size - Available inline size the positioner publishes on the floating popup; caps the popup width.
 * @status stable
 * @since 30.1.0
 */
export class LyraMapAnchor extends LyraElement<LyraMapAnchorEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    close: LYRA_DEFAULT_close,
    mapCloseWithLabel: LYRA_DEFAULT_mapCloseWithLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'hidden'];
  }

  /** Observes every `open` and `lngLat` write, including one that restores the value it had. */
  private readonly closeGuard = new VetoWriteGuard();

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === 'open' || args[0] === 'lngLat') markVetoGuardWrite(this.closeGuard);
    super.requestUpdate(...args);
  }

  /** The owner's open request. A close action or Escape writes `false`; assigning it never emits events. */
  @property({ type: Boolean, reflect: true }) open = false;

  /** Where the panel points, `[longitude, latitude]`. Compared by identity, like the map's `anchorLngLat`;
   * an absent or invalid coordinate hides the panel without closing it. */
  @property({ attribute: false }) lngLat?: readonly [number, number] | null;

  /** Adds a localized close button and nonmodal Escape ownership. `close()` works either way. */
  @property({ type: Boolean, reflect: true }) closable = false;

  /** Turns `body` into a non-scrolling flex column so a slotted card fills the panel and owns its
   *  own scroll region, matching `<lr-map anchor-fill>`. */
  @property({ type: Boolean, reflect: true }) fill = false;

  /** Shows a decorative pointer toward the projected coordinate. */
  @property({ type: Boolean, reflect: true }) arrow = false;

  /** Minimum CSS-pixel distance between the arrow and the panel's corners, so it never sits on a
   * rounded corner. A blank attribute keeps 8; a negative or non-finite value is treated as 0 or 8. */
  // numeric-guard-exempt: the map anchor controller applies finiteNumber and clamps before placement.
  @property({ attribute: 'arrow-padding', converter: blankNumberConverter(8) }) arrowPadding = 8;

  /** Accessible name of the panel, which then becomes a group. A host `aria-label` wins. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Additional clipping Elements intersected with the map allocation, as for the map's
   * `anchorBoundary`, which applies while this is `undefined`. An empty array adds none. */
  @property({ attribute: false }) boundary?: LyraMapAnchorBoundary;

  /** Logical CSS-pixel insets inside the map allocation, as for the map's `anchorSafeArea`, which
   * applies while this is `undefined`. `{}` opts out of the map's insets. */
  @property({ attribute: false }) safeArea?: LyraMapAnchorSafeArea;

  private readonly internals = attachInternalsSafely(this);
  /** The map whose `anchors` slot renders this anchor. */
  private owner?: MapAnchorOwner;
  private detachment?: MapAnchorDetachment;
  private autofocusPending = false;
  private readonly reattachmentFrame = new OwnedFrame(this);
  private attachmentRevision = 0;
  private connectionOwner?: MapAnchorOwner;
  private formerOwner?: MapAnchorOwner;
  private removedWithMap = false;
  private readonly disconnectNotice = new DeferredTeardown(() => {
    const owner = this.formerOwner;
    this.formerOwner = undefined;
    const retained = owner && (owner.contains(this) || composedContains(owner, this));
    const reason = this.removedWithMap ? 'map-removed' : 'disconnect';
    // Snapshot the propagation path before dispatch. A listener may reconnect or remove either node.
    this.emit('lr-map-anchor-disconnect', Object.freeze({ reason, anchor: this }));
    if (owner && !retained) owner[MAP_ANCHOR_SEAM](this, 'disconnect', reason);
  });
  private requestingClose = false;
  private readonly unattachedWarning = new OwnedTimeout(this);
  private scrollRegionsTracked = false;

  #ensureScrollRegions(): void {
    // Long content takes a keyboard tab stop only while the anchor is open and visible. Do not
    // register or observe scroll regions while closed or hidden.
    if (this.scrollRegionsTracked || !this.open || this.hidden) return;
    this.scrollRegionsTracked = true;
    trackScrollRegions(this, () => {
      if (!this.open || this.hidden) return [];
      const body = this.renderRoot.querySelector<HTMLElement>('[part~="body"]');
      return [body && { el: body, role: false }];
    });
  }

  override connectedCallback(): void {
    const active = this.attachmentRevision > 0 && this.open && !this.autofocusPending
      ? activeFocusFromHost(this) : null;
    const preserveOutsideFocus = active && active !== this.ownerDocument.body &&
      !composedContains(this, active) && this.querySelector('[autofocus]');
    this.disconnectNotice.cancel();
    this.formerOwner = undefined;
    this.attachmentRevision += 1;
    super.connectedCallback();
    this.#ensureScrollRegions();
    const parent = this.parentElement as Partial<MapAnchorOwner> | null;
    if (!this.hasAttribute('slot') && parent && parent.localName !== this.localName && (parent.localName === tag('map') || typeof parent[MAP_ANCHOR_SEAM] === 'function')) {
      this.slot = 'anchors';
    }
    if (preserveOutsideFocus && this.ownerDocument.defaultView) {
      // Let the browser process any native autofocus candidates while this panel is still hidden.
      // The next placement publishes the panel and its interaction together.
      this.reattachmentFrame.schedule(() => {
        this.refreshOwner();
        if (!this.owner) this.requestUpdate();
      });
    } else this.refreshOwner();
  }

  override disconnectedCallback(): void {
    this.reattachmentFrame.cancel();
    this.formerOwner = this.owner ?? this.connectionOwner;
    this.connectionOwner = undefined;
    this.removedWithMap = this.formerOwner?.isConnected === false;
    this.disconnectNotice.schedule();
    this.attachmentRevision += 1;
    this.unattachedWarning.cancel();
    super.disconnectedCallback();
    this.attachTo(undefined);
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'hidden' && oldValue !== value) this.requestUpdate();
  }

  /** Requests a close with reason `'api'`, whether or not the panel is shown. Returns true only when
   * it closed: false when not open, vetoed, or abandoned by a listener. */
  close(): boolean { return this.requestClose('api'); }

  /** Synchronously focuses the first eligible content control, else the close button, else the
   * `body` while its content overflows. Returns false when the panel is not shown or placed yet, is
   * inert, or has nothing focusable; never queues. */
  focusContent(): boolean { return this.owner?.[MAP_ANCHOR_SEAM](this, 'focus') === true; }

  /** @internal Owning-map runtime seam: re-checks attachment, publishes placement, or closes on Escape. */
  [MAP_ANCHOR_SEAM](operation: MapAnchorChildOperation): boolean {
    if (operation === 'refresh') this.refreshOwner();
    else if (operation === 'placed' || operation === 'unplaced') setCustomState(this.internals, 'placed', operation === 'placed');
    else if (operation === 'autofocus') {
      const pending = this.autofocusPending;
      this.autofocusPending = false;
      return pending;
    }
    else return this.requestClose(operation);
    return false;
  }

  /** The first map slot on the flattened path decides: a map's `anchors` slot attaches the anchor. */
  private refreshOwner(): void {
    if (this.reattachmentFrame.pending) return;
    let owner: MapAnchorOwner | undefined, detachment: MapAnchorDetachment = 'map';
    for (let node = this.isConnected ? flattenedParentElement(this) : null; node; node = flattenedParentElement(node)) {
      if (node.localName === this.localName) { detachment = 'nested'; break; }
      const host = node.localName === 'slot' ? (node.getRootNode() as Partial<ShadowRoot>).host as Partial<MapAnchorOwner> | undefined : undefined;
      if (!host || typeof host[MAP_ANCHOR_SEAM] !== 'function') continue;
      if ((node as HTMLSlotElement).name === 'anchors') owner = host as MapAnchorOwner;
      else detachment = host.localName === this.localName ? 'nested' : 'slot';
      break;
    }
    // A direct or wrapped anchor may leave before its map has rendered the anchors slot.
    this.connectionOwner = owner;
    if (!owner && detachment === 'map') {
      for (let child: Element = this, next = parentElementOf(child); next; child = next, next = parentElementOf(child)) {
        const parent = next as Partial<MapAnchorOwner>;
        if (parent.localName === this.localName) break;
        if (typeof parent[MAP_ANCHOR_SEAM] === 'function') {
          if (child.slot === 'anchors') this.connectionOwner = parent as MapAnchorOwner;
          break;
        }
      }
    }
    this.detachment = owner ? undefined : detachment;
    this.attachTo(owner);
  }

  private attachTo(owner: MapAnchorOwner | undefined): void {
    const previous = this.owner;
    if (owner === previous) return;
    this.owner = owner;
    this.attachmentRevision += 1;
    previous?.[MAP_ANCHOR_SEAM](this, 'detach');
    owner?.[MAP_ANCHOR_SEAM](this, 'attach');
  }

  /** The request/close sequence of every close source; placement and focus repair come from the map. */
  private requestClose(reason: LyraMapAnchorCloseReason): boolean {
    if (!this.open || this.requestingClose) return false;
    const owner = this.owner, revision = this.attachmentRevision;
    const repair = owner?.[MAP_ANCHOR_SEAM](this, 'capture');
    const detail = Object.freeze({ reason } satisfies LyraMapAnchorCloseDetail);
    const mark = this.closeGuard.open();
    const current = () => !this.closeGuard.touchedSince(mark) && this.owner === owner && this.attachmentRevision === revision;
    this.requestingClose = true;
    try {
      if (this.emit('lr-map-anchor-dismiss-request', detail, { cancelable: true }).defaultPrevented || !current()) return false;
    } finally {
      this.requestingClose = false;
    }
    if (!current()) return false;
    this.open = false;
    owner?.[MAP_ANCHOR_SEAM](this, 'retire');
    this.emit('lr-map-anchor-dismiss', detail);
    // A listener that reopened the anchor keeps focus where it is.
    if (!this.open) owner?.[MAP_ANCHOR_SEAM](this, 'repair', repair);
    return true;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    this.#ensureScrollRegions();
    if (changed.has('open')) this.autofocusPending = this.open;
    this.owner?.[MAP_ANCHOR_SEAM](this, changed.has('lngLat') || (changed.has('open') && this.open) ? 'request' : 'sync');
    if (!litDevWarnings() || !this.open || this.owner || this.reattachmentFrame.pending) return;
    // A map that upgrades or renders after this anchor attaches it through its slotchange first.
    this.unattachedWarning.schedule(0, () => {
      if (this.open && !this.owner && this.detachment) {
        devWarnOnce(`lyra-map-anchor-unattached:${this.detachment}`,
          `<${this.localName}> is open but not rendered through a map's anchors slot (${this.detachment === 'map' ? 'no map' : this.detachment === 'slot' ? 'another slot' : 'nested in another anchor'}), so it stays hidden.`);
      }
    });
  }

  private onContentChange = (): void => { this.owner?.[MAP_ANCHOR_SEAM](this, 'sync'); };

  private onCloseClick = (): void => { this.requestClose('close-button'); };

  override render(): TemplateResult {
    const name = this.getAttribute('aria-label') === '' ? undefined : resolveAccessibleName(this, this.label);
    return html`<div class="fence" aria-hidden="true"></div><div part="base" hidden ?data-arrow=${this.arrow}
      role=${name ? 'group' : nothing} aria-label=${name || nothing}>${this.arrow
        ? html`<span part="arrow" aria-hidden="true"></span>` : nothing}<div part="body"><slot @slotchange=${this.onContentChange}></slot></div>${this.closable
        ? html`<button type="button" part="close-button" aria-label=${name ? this.localize('mapCloseWithLabel', undefined, { label: name }) : this.localize('close')} @click=${this.onCloseClick}
          ><span part="close-icon" aria-hidden="true"><slot name="close-icon">${closeIcon()}</slot></span></button>` : nothing}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-map-anchor': LyraMapAnchor;
  }
}
