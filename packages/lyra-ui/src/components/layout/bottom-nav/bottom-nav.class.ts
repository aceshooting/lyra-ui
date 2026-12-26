import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import { BottomNavFootprint } from './bottom-nav-footprint.js';
import { styles } from './bottom-nav.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_navigation } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The bar that last laid out each item, so a late release never undoes the claim of a new bar. */
const owners = new WeakMap<Element, Element>();

/**
 * `<lr-bottom-nav>` — the navigation bar at the bottom edge of a phone screen: three to five
 * `<lr-app-rail-item>` links that share the width equally, each with its icon above a short label.
 *
 * The items are the same elements an `<lr-app-rail>` takes, so one list can feed both. The bar sets
 * `stacked` on the items slotted into it and removes it when they leave. Mark the current page with
 * the item's `current` property and put a count in its `meta` slot. Items keep the normal Tab order.
 *
 * The bar is fixed to the bottom of the viewport, above the device's safe-area inset. While it is,
 * the height it covers is published on the document's root element as
 * `--lr-bottom-nav-block-footprint`; it is `0px` while CSS hides the bar, for example on wide
 * screens. Bottom `<lr-toast>` regions keep clear of it. Reserve the same space below the page
 * content with `padding-block-end: var(--lr-bottom-nav-block-footprint, 0px)`. The bar does not
 * print.
 *
 * An ancestor with a `transform`, `filter` or containment becomes the containing block of a fixed
 * element, so place the bar outside such ancestors, usually as a direct child of the body.
 *
 * @customElement lr-bottom-nav
 * @slot - Three to five `<lr-app-rail-item>` elements.
 * @csspart base - The navigation landmark that lays out the items.
 * @cssprop [--lr-bottom-nav-bg=var(--lr-color-surface)] - Background of the bar.
 * @cssprop [--lr-bottom-nav-border-color=var(--lr-color-border-subtle)] - Color of the bar's top border.
 * @cssprop [--lr-bottom-nav-z-index=var(--lr-layer-sticky)] - Stacking layer of the fixed bar.
 * @status experimental
 * @since 38.4.0
 */
export class LyraBottomNav extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    navigation: LYRA_DEFAULT_navigation,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Lays the bar out in the normal flow instead of fixing it to the viewport, for example as the
   *  last row of an application shell. No height is published then. */
  @property({ type: Boolean, reflect: true }) inline = false;

  /** Accessible name of the navigation landmark. Unset, the localized `Navigation` names it. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @query('slot') private readonly itemSlot!: HTMLSlotElement | null;
  private items = new Set<Element>();
  private readonly footprint = new BottomNavFootprint(this);
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="base"]') ?? null,
  );

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.syncItems();
      this.footprint.sync(!this.inline);
    }
  }

  override disconnectedCallback(): void {
    this.releaseItems();
    this.footprint.disconnect();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.footprint.sync(!this.inline);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // A hydrated slot can already have fired its slotchange.
    this.syncItems();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.footprint.sync(!this.inline);
  }

  private readonly syncItems = (): void => {
    const itemTag = tag('app-rail-item');
    const next = new Set(
      (this.itemSlot?.assignedElements({ flatten: true }) ?? []).filter((node) => node.localName === itemTag),
    );
    for (const item of next) {
      owners.set(item, this);
      item.toggleAttribute('stacked', true);
    }
    for (const item of this.items) {
      if (next.has(item) || owners.get(item) !== this) continue;
      owners.delete(item);
      item.removeAttribute('stacked');
    }
    this.items = next;
  };

  private releaseItems(): void {
    for (const item of this.items) {
      if (owners.get(item) !== this) continue;
      owners.delete(item);
      item.removeAttribute('stacked');
    }
    this.items.clear();
  }

  override render(): TemplateResult {
    const authored = hostAriaLabel(this);
    const navLabel = authored === '' ? nothing : (authored ?? this.localize('navigation'));
    return html`<nav part="base" aria-label=${navLabel}
      ><slot @slotchange=${this.syncItems}></slot
    ></nav>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-bottom-nav': LyraBottomNav;
  }
}
