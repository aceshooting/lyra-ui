import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { html, type TemplateResult, type PropertyValues } from 'lit';
import { attributeOf, hasAttributeOf, localNameOf } from '../../../internal/safe-dom-read.js';
import { property, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { nextId } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { chevronIcon } from '../../../internal/icons.js';
import { tag } from '../../../internal/prefix.js';
import { isElement } from '../../../internal/rendered-tree-traversal.js';
import {
  frameConverter,
  requiredSizeConverter,
  type LyraFrame,
  type LyraSize,
} from '../../../internal/variants.js';
import { styles } from './source-list.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
import { applyComposedFocusRepair, captureComposedFocusRepair, type ComposedFocusRepairSnapshot } from '../../../internal/focus-navigation.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_sourceListDefaultLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface SourceListToggleDetail {
  expanded: boolean;
  /** Present only when a slotted source card was toggled. */
  itemId?: string;
}

export interface LyraSourceListEventMap {
  'lr-toggle': CustomEvent<SourceListToggleDetail>;
}

/** Author attributes that decide whether a slotted item can take list semantics. */
const ITEM_SEMANTIC_ATTRIBUTES = ['role', 'tabindex', 'contenteditable'];

/** The id a card reports in its own events: a card normalizes a missing or non-string
 *  `sourceId` to `''`, so the ownership check compares against that same spelling. */
function cardEventId(card: Element): string {
  const sourceId = (card as Element & { sourceId?: unknown }).sourceId;
  return typeof sourceId === 'string' ? sourceId : '';
}

/**
 * `<lr-source-list>` — a collapsible "Sources" panel for one chat message,
 * grouping a set of `<lr-source-card>` children (its default-slot light-DOM
 * children, plain composition — no `.items` array prop, the same shape
 * `<lr-multi-split>`'s panels take) behind a single clickable header.
 *
 * This component does not pluralize, so anything beyond the final
 * fallback is entirely consumer-supplied: `label-plural` (e.g. `"3 sources"`)
 * wins when set, falling back to `label`, falling back to a localized
 * `"Sources"` (via `this.localize()`) — see each property's own doc.
 * `sourceCount` (a read-only, live-updated count of the currently-slotted
 * children) is exposed for a consumer who wants to build that string
 * reactively instead of hand-counting DOM children.
 *
 * The card list is removed from the accessibility tree (not just visually
 * hidden) while collapsed, via the native `hidden` attribute on
 * `[part="list"]` — a screen reader user tabbing past the header never lands
 * on off-screen source cards they can't currently see.
 * When every assigned child is a source card, a neutral `<div>`/`<span>`
 * wrapper, or already `role="listitem"`, `[part="list"]` supplies list/listitem
 * semantics. Native controls and other semantic children retain their
 * semantics; their presence leaves the wrapper unroled rather than imposing
 * an invalid list context.
 * The list writes item roles only while connected: children changed on a
 * detached list keep their authored roles until it reconnects.
 *
 * @customElement lr-source-list
 * @slot - `<lr-source-card>` elements, neutral `<div>`/`<span>` wrappers, or
 * author-owned list items. Other semantic children remain as authored and
 * disable the list semantics.
 * @event lr-toggle - The header changed (`{ expanded }`) or a slotted source
 * card changed (`{ expanded, itemId }`).
 * @csspart base - The outer container.
 * @csspart header - The clickable header (`<button>`) toggling `expanded`.
 * @csspart toggle - The chevron indicator inside the header.
 * @csspart list - The wrapper around the default slot, `hidden` while collapsed.
 * @cssprop [--lr-source-list-compact-header-padding=var(--lr-space-2xs) var(--lr-space-s)] -
 *   `[part="header"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-source-list-compact-header-gap=var(--lr-space-2xs)] - Gap between the header
 *   toggle and label while `size` is `s` or smaller.
 * @cssprop [--lr-source-list-compact-gap=var(--lr-space-2xs)] - Gap between `[part="list"]`'s
 *   rows while `size` is `s` or smaller.
 * @cssprop [--lr-source-list-compact-list-padding=var(--lr-space-s)] - `[part="list"]` padding
 *   while `size` is `s` or smaller.
 * @cssprop [--lr-source-list-header-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the disclosure `[part="header"]`.
 * @cssprop [--lr-source-list-header-active-bg=color-mix(in oklab, var(--lr-source-list-header-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of the header. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraSourceList extends LyraElement<LyraSourceListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    sourceListDefaultLabel: LYRA_DEFAULT_sourceListDefaultLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Whether the card list is currently shown. Starts collapsed by default
   *  so a message's sources don't eat vertical space until asked for. */
  @property({ type: Boolean, reflect: true }) expanded = false;

  /** Header text used when `label-plural` isn't set, e.g. `"Sources"`. Omitting it falls back to
   *  a localized default; an explicit empty string uses that localized accessible fallback so the
   *  disclosure button always has a name (still overridden by `label-plural` when that's set). */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Fully consumer-built, already-pluralized header summary, e.g. `"3 sources"`
   *  or `"1 source"` — this component never counts or pluralizes on its own
   *  (see the class doc). Takes precedence over `label` when both are set. */
  @property({ attribute: 'label-plural', converter: declaredDefaultConverter('') }) labelPlural = '';

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the header and list
   * padding/gap, for a panel rendered repeatedly down a message transcript — same convention as
   * this component's slotted `<lr-source-card>` children's own `size`. `m` (the default) and larger
   * keep the regular density. This changes density only; the outer border and surface remain, so
   * use `frame="plain"` to remove card chrome.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps the bordered, filled outer container. `'plain'` removes that outer border, background,
   *  and corner radius so a list nested inside existing message chrome does not double it. Plain
   *  preserves the header/list divider and whichever regular or dense padding applies.
   * @default 'card' */
  @property({ reflect: true, converter: frameConverter }) frame: LyraFrame = 'card';

  // The public count tracks slot assignment independently of rendering.
  private slottedCount = 0;

  private readonly listId = nextId('source-list-region');
  @query('[part="header"]') private headerButton?: HTMLButtonElement;
  @query('[part="list"]') private listElement?: HTMLElement;
  private focusRepair: ComposedFocusRepairSnapshot | null = null;
  private readonly previousRoles = new Map<Element, string | null>();
  private readonly roleObserver = new OwnedMutationObserver(this, (records) =>
    this.onRoleMutations(records)
  );
  private connectionGeneration = 0;

  private isCompatibleListItem(element: Element): boolean {
    const existingRole = attributeOf(element, 'role')?.trim();
    const ownsListItem = existingRole === 'listitem' && this.previousRoles.has(element);
    const role = ownsListItem ? undefined : existingRole;
    if (role === 'listitem') return true;
    if (
      role ||
      hasAttributeOf(element, 'tabindex') ||
      (element as HTMLElement).isContentEditable
    )
      return false;
    const localName = localNameOf(element);
    return (
      localName === tag('source-card') ||
      localName === 'div' ||
      localName === 'span'
    );
  }

  // Our own writes happen with observation paused. Any observed role write, even another
  // "listitem" on a child that has since left the slot, transfers ownership to the author.
  private releaseAuthoredRoles(records: MutationRecord[]): void {
    for (const record of records) {
      if (record.attributeName === 'role') this.previousRoles.delete(record.target as Element);
    }
  }

  private onRoleMutations(records: MutationRecord[]): void {
    this.releaseAuthoredRoles(records);
    let assigned: ReadonlySet<Element> | undefined;
    const changed = records.some((record) => {
      const element = record.target as Element;
      return element.parentElement === this
        ? !attributeOf(element, 'slot')
        : (assigned ??= new Set(this.assignedItems())).has(element);
    });
    if (changed) this.reconcileAssignedItems();
  }

  private observeRoleChanges(items: readonly Element[] = []): void {
    if (!this.isConnected) return;
    this.roleObserver.observe(this, {
      attributes: true,
      attributeFilter: ITEM_SEMANTIC_ATTRIBUTES,
      subtree: true,
    });
    // An item forwarded through a slot lives in another host's light DOM, outside this subtree.
    for (const item of items) {
      if (!this.contains(item))
        this.roleObserver.observe(item, { attributes: true, attributeFilter: ITEM_SEMANTIC_ATTRIBUTES });
    }
  }

  private syncItemRoles(elements: Element[]): void {
    this.releaseAuthoredRoles(this.roleObserver.takeRecords());
    this.roleObserver.clear();
    const assigned = new Set(elements);
    // A detached list owns no semantics: writing `listitem` onto children while the role observer
    // is off would later be reconciled against author roles it never saw.
    const hasListSemantics = this.isConnected && elements.every((element) =>
      this.isCompatibleListItem(element)
    );
    const list = this.listElement;
    if (this.isConnected && hasListSemantics)
      list?.setAttribute('role', 'list');
    else list?.removeAttribute('role');
    for (const [element, role] of this.previousRoles) {
      if (
        hasListSemantics &&
        assigned.has(element) &&
        attributeOf(element, 'role') === 'listitem'
      )
        continue;
      this.previousRoles.delete(element);
      // An author may have written another role that the observer has not delivered yet.
      if (attributeOf(element, 'role') !== 'listitem') continue;
      if (role === null) element.removeAttribute('role');
      else element.setAttribute('role', role);
    }
    if (hasListSemantics) {
      for (const element of elements) {
        if (attributeOf(element, 'role')?.trim()) continue;
        if (!this.previousRoles.has(element))
          this.previousRoles.set(element, attributeOf(element, 'role'));
        element.setAttribute('role', 'listitem');
      }
    }
    this.observeRoleChanges(elements);
  }

  /** The default slot's flattened assignment, or `undefined` before the first render. */
  private assignedItems(): Element[] | undefined {
    const slot = this.shadowRoot?.querySelector(
      'slot'
    ) as HTMLSlotElement | null;
    return slot?.assignedElements({ flatten: true });
  }

  private reconcileAssignedItems(): void {
    const elements = this.assignedItems();
    if (!elements) return;
    this.slottedCount = elements.length;
    this.syncItemRoles(elements);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.observeRoleChanges();
    if (this.hasUpdated) {
      const ownerDocument = this.ownerDocument;
      const generation = this.connectionGeneration;
      void this.updateComplete.then(() => {
        if (
          !this.isConnected ||
          this.ownerDocument !== ownerDocument ||
          this.connectionGeneration !== generation
        ) {
          return;
        }
        this.reconcileAssignedItems();
      });
    }
  }

  override disconnectedCallback(): void {
    this.focusRepair = null;
    this.syncItemRoles([]);
    this.roleObserver.disconnect();
    this.connectionGeneration += 1;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.connectionGeneration += 1;
    this.roleObserver.resume();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('expanded') && !this.expanded && this.listElement)
      this.focusRepair = captureComposedFocusRepair(this.listElement, this.headerButton);
    if (!this.hasUpdated) {
      // Must count only children assigned to the *default* slot -- same rule
      // `firstUpdated`/`onSlotChange` apply via `assignedElements()` below --
      // otherwise a direct child carrying a foreign `slot` attribute makes
      // this pre-count disagree with the authoritative one, which schedules
      // a wasted second update (and Lit's dev-mode change-in-update warning).
      // An explicit `slot=""` still assigns to the default slot per the HTML
      // slot algorithm, so check the attribute's value rather than its mere
      // presence.
      const elements = Array.from(this.children).filter(
        (el) => !attributeOf(el, 'slot')
      );
      this.slottedCount = elements.length;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const repair = this.focusRepair;
    this.focusRepair = null;
    if (repair) applyComposedFocusRepair(repair);
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Fallback reconciliation for slot-forwarding / engines that don't fire
    // `slotchange` for content present at parse time -- same idiom as
    // `<lr-empty>`'s `firstUpdated`.
    this.reconcileAssignedItems();
  }

  /** Read-only, live-updated count of the currently-slotted children —
   *  handy for building a `label-plural` string that stays in sync with
   *  what's actually slotted without hand-counting DOM children, e.g.
   *  `list.labelPlural = \`${list.sourceCount} sources\`;`. */
  get sourceCount(): number {
    return this.slottedCount;
  }
  /** Intentionally inert -- `sourceCount` is always derived live from the actual slotted
   *  children. A getter with no setter throws (in strict-mode module code, which every consumer
   *  runs) the moment anything assigns to it, including a stray `.sourceCount=${x}` template
   *  binding; this no-op keeps that assignment harmless instead of throwing from inside
   *  framework internals. */
  set sourceCount(_value: number) {
    // Deliberate no-op; see getter doc comment above.
  }

  /** Focuses the disclosure header. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.headerButton?.focus(options);
  }

  /** Removes focus from the disclosure header. */
  override blur(): void {
    this.headerButton?.blur();
  }

  /** Activates the disclosure header and emits its usual toggle event. */
  override click(): void {
    if (deferClick(this)) return;
    const header = this.headerButton;
    if (header) header.click();
    else super.click();
  }

  private onSlotChange = (e: Event): void => {
    const elements = (e.currentTarget as HTMLSlotElement).assignedElements({
      flatten: true,
    });
    this.slottedCount = elements.length;
    this.syncItemRoles(elements);
  };

  private toggle = (): void => {
    this.expanded = !this.expanded;
    this.emit('lr-toggle', { expanded: this.expanded });
  };

  private onCardToggle = (event: CustomEvent<{ expanded: boolean; itemId: string }>): void => {
    const origin = event.composedPath()[0] as Node | undefined;
    const detail = event.detail;
    // A card forwarded through a slot is an item of this list too, though not a descendant.
    if (!origin || !isElement(origin) || origin.localName !== tag('source-card') ||
      !(this.contains(origin) || (this.assignedItems() ?? []).some((item) => item.contains(origin))) ||
      !detail || typeof detail.expanded !== 'boolean' ||
      typeof detail.itemId !== 'string' || detail.itemId !== cardEventId(origin)) return;
    event.stopPropagation();
    this.emit('lr-toggle', { expanded: detail.expanded, itemId: detail.itemId });
  };

  override render(): TemplateResult {
    // A blank or non-text label-plural falls through to label, and a blank label to the default.
    const headerText =
      normalizeLabel(this.labelPlural) ??
      normalizeLabel(this.label) ??
      this.localize('sourceListDefaultLabel');

    return html`
      <div part="base">
        <button
          part="header"
          type="button"
          aria-label=${headerText}
          aria-expanded=${this.expanded ? 'true' : 'false'}
          aria-controls=${this.listId}
          @click=${this.toggle}
        >
          <span part="toggle" aria-hidden="true">${chevronIcon()}</span>
          <span>${headerText}</span>
        </button>
        <div part="list" id=${this.listId} ?hidden=${!this.expanded}>
          <slot @slotchange=${this.onSlotChange} @lr-toggle=${this.onCardToggle}></slot>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-source-list': LyraSourceList;
  }
}
