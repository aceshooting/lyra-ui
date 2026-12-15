import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { PropertyValues } from 'lit';
import { html, nothing, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteCount } from '../../../internal/numbers.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraSize, LyraVariant } from '../../../internal/variants.js';
import {
  LYRA_AVATAR_SHAPE_VALUES,
  LYRA_SIZE_VALUES,
  LYRA_VARIANT_VALUES,
} from '../../../internal/variant-values.js';
import { styles } from './avatar-group.styles.js';
// Type-only import — erased at build. Importing the value module (`lr-avatar.ts`/`lr-avatar.js`) here
// would side-effect-register `<lr-avatar>` just from importing `<lr-avatar-group>`, which this
// component must not do: consumers register `lr-avatar` themselves.
import type { LyraAvatar, LyraAvatarShape } from '../avatar/avatar.class.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_showMoreCollapsed, LYRA_DEFAULT_showMoreOverflowLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const presentationAttributes = ['size', 'shape', 'variant'] as const;
const GROUP_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const GROUP_SHAPE = literalSetConverter<LyraAvatarShape>(LYRA_AVATAR_SHAPE_VALUES, 'circle');
const GROUP_VARIANT = literalSetConverter<LyraVariant>(LYRA_VARIANT_VALUES, 'neutral');
type AvatarPresentationAttribute = (typeof presentationAttributes)[number];
const observedAttributes: Array<AvatarPresentationAttribute | 'hidden' | 'inert'> = ['hidden', 'inert', ...presentationAttributes];

export interface LyraAvatarGroupOverflowDetail {
  readonly hiddenCount: number;
  readonly hiddenAvatars: readonly LyraAvatar[];
}

const OVERFLOW_IDENTITY_DETAIL_PROPERTIES = Object.freeze({
  'lr-overflow-activate': Object.freeze(['hiddenAvatars']),
});

export interface LyraAvatarGroupEventMap {
  /** The overflow badge was activated by pointer or Enter/Space. */
  'lr-overflow-activate': CustomEvent<LyraAvatarGroupOverflowDetail>;
}

/**
 * `<lr-avatar-group>` — stacks a set of slotted `<lr-avatar>` children into a single
 * overlapping row (negative-margin overlap, ring border so each circle reads as distinct) and,
 * past a configurable `max` count, collapses the excess into a "+N" overflow badge. First-party
 * invention (no Web Awesome equivalent), composed over `<lr-avatar>` rather than reimplementing
 * it — plain light-DOM slotted content is the group's items, the same shape `<lr-multi-split>`'s
 * panels / `<lr-source-list>`'s cards / `<lr-chip-group>`'s chips already use, not a
 * `.items` array prop.
 *
 * `size`/`shape`/`variant` provide defaults to assigned avatars that omit the corresponding
 * attribute. Explicit child attributes always win; group-owned defaults are removed on disconnect
 * or removal without overwriting later author writes.
 *
 * **Deliberate divergence from `<lr-chip-group>`'s overflow pattern.** Chip-group's overflow
 * indicator is a disclosure toggle that reveals the excess children in place (`aria-expanded`,
 * a "Show less" relabel). This component's overflow badge does not do that — unstacking N more
 * circles back into the row would defeat the entire point of a compact identity stack. Instead,
 * `lr-overflow-activate` is a pure notification hook: the component keeps rendering the same
 * collapsed stack + badge regardless of whether anyone listens, and a consumer typically wires
 * the event to open their own popover/dialog/tooltip listing the hidden members (out of scope for
 * this component — no popover dependency is introduced here). There is no `expanded` state, no
 * `aria-expanded`, and the badge never changes its own text/label on click.
 *
 * **No roving-tabindex / arrow-key composite-widget behavior applies here, and this is
 * intentional, not an oversight.** Avatars are non-interactive per `<lr-avatar>`'s own
 * established contract (purely presentational, no built-in interactivity), so this is not a
 * listbox/toolbar/grid needing `ArrowLeft`/`ArrowRight` roving focus — the overflow badge is the
 * only interactive element, and as a native `<button>` it's automatically part of the normal Tab
 * sequence with no custom keyboard handling required.
 *
 * @customElement lr-avatar-group
 * @slot - Direct or forwarded `<lr-avatar>` elements. Other assigned elements are ignored and
 * remain untouched.
 * @event lr-overflow-activate - The overflow badge was activated (click, or Enter/Space while
 * focused — native `<button>` behavior). `detail: { hiddenCount, hiddenAvatars }` where
 * `hiddenAvatars` is a fresh readonly snapshot of eligible avatars hidden past `max`.
 * Non-cancelable — informational hook, no default action to veto.
 * @csspart base - The outer inline-flex container (holds the slot and the overflow badge).
 * @csspart overflow-badge - The "+N" button. Only rendered while `max` is actively causing an
 * overflow.
 * @csspart overflow-badge-visual - The avatar-sized painted disc inside the `--lr-icon-button-size`
 * minimum action surface.
 * @cssprop [--lr-avatar-group-avatar-size=var(--lr-size-3rem)] - Sizes the overflow badge to
 * match the slotted avatars, tier for tier with `<lr-avatar>`'s own `--lr-avatar-size`.
 * @cssprop [--lr-avatar-group-overlap=var(--lr-size-neg-6px)] - Horizontal overlap between
 * consecutive avatars (a logical `margin-inline-start`, so it auto-mirrors under `dir="rtl"`).
 * Setting this to `0` or a positive length is a supported escape hatch that turns the stack into
 * normal, non-overlapping spacing.
 * @cssprop [--lr-avatar-group-ring-color=var(--lr-color-surface)] - The cutout-style ring
 * drawn around every avatar and the overflow badge.
 * @cssprop [--lr-avatar-group-ring-width=var(--lr-border-width-medium)] - Ring thickness.
 * @cssprop [--lr-avatar-group-badge-bg=var(--lr-color-neutral-fill-quiet)] - Overflow badge background.
 * Its private default follows `variant`; the public value remains authoritative.
 * @cssprop [--lr-avatar-group-badge-hover-ring-color=var(--lr-color-brand)] - Ring color of the
 * overflow badge while hovered or pressed.
 * @cssprop [--lr-avatar-group-badge-color=var(--lr-color-text)] - Overflow badge text color.
 * Its private default follows `variant`; the public value remains authoritative.
 * @cssprop [--lr-avatar-group-badge-font-size=var(--lr-font-size-m)] - Font size of the "+N"
 * badge label. `size` steps its private default across the same six-step ladder as `<lr-avatar>`'s
 * own `--lr-avatar-font-size`, so the badge and the avatars it caps read at the same optical weight.
 * @cssprop [--lr-avatar-group-radius=var(--lr-radius-pill)] - Corner radius of the slotted
 * avatars' ring and of the overflow badge's painted disc. `shape` steps the private default
 * (`var(--lr-radius-pill)` for `circle`, `var(--lr-radius)` for `rounded`, `0` for `square`); an
 * inherited or direct public value overrides both uniformly, mirroring `<lr-avatar>`'s own
 * `--lr-avatar-radius`. A per-avatar `shape` override still wins for that individual avatar's own
 * ring, matching the existing mixed-shape-group support.
 * @status stable
 * @since 4.0.0
 */
export class LyraAvatarGroup extends LyraElement<LyraAvatarGroupEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    showMoreCollapsed: LYRA_DEFAULT_showMoreCollapsed,
    showMoreOverflowLabel: LYRA_DEFAULT_showMoreOverflowLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-overflow-activate',
  ]);
  // Typed as the baseline single-key shape; the enrolled `lr-overflow-activate` key is additive at
  // runtime, where the base class reads the table as a string-keyed record.
  protected static override readonly identityEventDetailProperties: Readonly<{
  }> = OVERFLOW_IDENTITY_DETAIL_PROPERTIES;

  static override styles = [LyraElement.styles, styles];

  private _max?: number;
  /** Maximum number of assigned children shown before the rest collapse behind a "+N" badge.
   *  Flattened slot-forwarded children count the same as direct light-DOM children. Unset (the
   *  default) means no limit — every child is always shown. Any explicitly assigned value is
   *  sanitized to a finite, non-negative integer via `finiteCount` — this feeds the
   *  `hasOverflow`/`syncChildVisibility`/`onOverflowClick` index math below directly, so a
   *  NaN/negative value must never reach it. */
  @property({ converter: blankNumberConverter(undefined) })
  get max(): number | undefined {
    return this._max;
  }
  set max(next: number | undefined | null) {
    const old = this._max;
    this._max = next == null ? undefined : finiteCount(next);
    this.requestUpdate('max', old);
  }

  // Normalized synchronously in the setters: slot changes, reconnects and child attribute
  // observers hand these values to assigned avatars outside the update cycle, so an unsupported
  // value must never be readable, even for one task.
  constructor() {
    super();
    // The defaults live in private storage, so record them as changed once: the first update
    // reflects them for the host attribute selectors, as plain reactive fields did.
    this.requestUpdate('size', undefined);
    this.requestUpdate('shape', undefined);
    this.requestUpdate('variant', undefined);
  }

  private _size: LyraSize = 'm';
  /** Shared size default for the badge and avatars that omit their own `size`. Unsupported values
   *  (including a removed attribute) read as `'m'`. */
  @property({ reflect: true, converter: GROUP_SIZE })
  get size(): LyraSize { return this._size; }
  set size(value: LyraSize) {
    const old = this._size;
    this._size = GROUP_SIZE.normalizeReflected(this, 'size', value);
    this.requestUpdate('size', old);
  }

  private _shape: LyraAvatarShape = 'circle';
  /** `'circle'` (the default), `'rounded'`, or `'square'`. Also provides the default to assigned
   * avatars that omit their own `shape`. Unsupported values read as `'circle'`. */
  @property({ reflect: true, converter: GROUP_SHAPE })
  get shape(): LyraAvatarShape { return this._shape; }
  set shape(value: LyraAvatarShape) {
    const old = this._shape;
    this._shape = GROUP_SHAPE.normalizeReflected(this, 'shape', value);
    this.requestUpdate('shape', old);
  }

  private _variant: LyraVariant = 'neutral';
  /** Recolors the overflow badge and defaults avatars that omit their own `variant`.
   * `'neutral'` (the default) reads as a plain, unaccented badge; unsupported values read as it. */
  @property({ reflect: true, converter: GROUP_VARIANT })
  get variant(): LyraVariant { return this._variant; }
  set variant(value: LyraVariant) {
    const old = this._variant;
    this._variant = GROUP_VARIANT.normalizeReflected(this, 'variant', value);
    this.requestUpdate('variant', old);
  }

  /** The group's own accessible name (`role="group"`'s `aria-label`). A host-level `aria-label`
   *  wins if both are set. Unset (the default) renders no `aria-label` at all — a screen reader
   *  announces "group" with no name, then reads each avatar's own accessible name in turn. A blank
   *  or whitespace-only value is the same as unset, and removing the attribute restores `''`. */
  @property({ useDefault: true }) label = '';

  @state() private eligibleAvatarCount = 0;
  @state() private overflowHiddenAvatars: readonly LyraAvatar[] = Object.freeze(
    []
  );
  // The default (unnamed) slot carrying `<lr-avatar>` children -- read once more from
  // `firstUpdated()` in addition to its own `@slotchange` listener; see
  // `collectInitialSlotAssignment`'s own doc.
  @query('slot:not([name])') private avatarsSlot?: HTMLSlotElement;
  private assignedAvatars: readonly LyraAvatar[] = Object.freeze([]);
  private readonly observedAvatars = new Set<LyraAvatar>();
  private avatarObserver?: MutationObserver;
  private avatarObserverWindow?: Window;
  private readonly defaultOwnership = new Map<
    LyraAvatar,
    Map<AvatarPresentationAttribute, string>
  >();
  private readonly pendingOwnedAttributeWrites = new WeakMap<
    LyraAvatar,
    Map<AvatarPresentationAttribute, number>
  >();

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      this.seedFirstRenderState(() => {
        this.assignedAvatars = Object.freeze(
          Array.from(this.children).filter((element): element is LyraAvatar =>
            this.isAvatar(element)
          )
        );
        this.recomputeWindow();
      });
    } else if (changed.has('max')) {
      this.recomputeWindow();
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Resolve forwarded slots after the first render, outside Lit's update cycle.
    const slot = this.avatarsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => this.onSlotChangeFromSlot(s));
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.hasUpdated) return;
    const slot = this.avatarsSlot;
    if (slot) this.reconcileAvatars(slot.assignedElements({ flatten: true }));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.connectAvatarObserver(this.assignedAvatars);
    this.applyGroupDefaults();
    this.applyVisibilityMarkers();
  }

  override disconnectedCallback(): void {
    this.disconnectAvatarObserver();
    this.restoreOwnedState();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.disconnectAvatarObserver();
    // Before the first render there is no slot yet; its first slotchange reconciles the avatars.
    if (!this.isConnected || !this.hasUpdated) return;
    const slot = this.avatarsSlot;
    if (slot) this.reconcileAvatars(slot.assignedElements({ flatten: true }));
  }

  private get hasOverflow(): boolean {
    const max = this.max;
    return max != null && this.eligibleAvatarCount > max;
  }

  private get hiddenCount(): number {
    return this.overflowHiddenAvatars.length;
  }

  private isAvatar(element: Element): element is LyraAvatar {
    return element.localName === tag('avatar');
  }

  private sameAvatars(
    a: readonly LyraAvatar[],
    b: readonly LyraAvatar[]
  ): boolean {
    return (
      a.length === b.length && a.every((avatar, index) => avatar === b[index])
    );
  }

  private reconcileAvatars(elements: readonly Element[]): void {
    if (!this.isConnected) return;
    const next = Object.freeze(
      elements.filter((element): element is LyraAvatar =>
        this.isAvatar(element)
      )
    );
    const nextSet = new Set(next);
    for (const avatar of this.assignedAvatars) {
      if (!nextSet.has(avatar)) this.restoreAvatarState(avatar);
    }
    this.assignedAvatars = next;
    this.connectAvatarObserver(next);
    this.applyGroupDefaults();
    this.recomputeWindow();
    this.applyVisibilityMarkers();
  }

  private recomputeWindow(): void {
    const eligible = this.assignedAvatars.filter(
      (avatar) =>
        !avatar.hasAttribute('hidden') && !avatar.hasAttribute('inert')
    );
    const hidden = this.max == null ? [] : eligible.slice(this.max);
    if (this.eligibleAvatarCount !== eligible.length)
      this.eligibleAvatarCount = eligible.length;
    if (!this.sameAvatars(this.overflowHiddenAvatars, hidden)) {
      this.overflowHiddenAvatars = Object.freeze([...hidden]);
    }
  }

  private connectAvatarObserver(avatars: readonly LyraAvatar[]): void {
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow) return;
    const identitiesChanged = avatars.length !== this.observedAvatars.size || avatars.some(avatar => !this.observedAvatars.has(avatar));
    if (
      !identitiesChanged &&
      this.avatarObserverWindow === ownerWindow &&
      this.avatarObserver
    )
      return;
    this.disconnectAvatarObserver();
    for (const avatar of avatars) this.observedAvatars.add(avatar);
    this.avatarObserverWindow = ownerWindow;
    const observer = new ownerWindow.MutationObserver((records) => {
      if (
        this.avatarObserver !== observer ||
        !this.isConnected ||
        this.ownerDocument.defaultView !== ownerWindow
      )
        return;
      let externalChange = false;
      for (const record of records) {
        const attribute = record.attributeName as (typeof observedAttributes)[number];
        if (attribute === 'inert' || attribute === 'hidden') {
          externalChange = true;
          continue;
        }
        const avatar = record.target as LyraAvatar;
        if (this.consumeOwnedAttributeWrite(avatar, attribute)) continue;
        externalChange = true;
        const ownership = this.defaultOwnership.get(avatar);
        ownership?.delete(attribute);
        if (ownership?.size === 0) this.defaultOwnership.delete(avatar);
      }
      if (!externalChange) return;
      this.applyGroupDefaults();
      this.recomputeWindow();
      this.applyVisibilityMarkers();
    });
    this.avatarObserver = observer;
    for (const avatar of avatars) {
      observer.observe(avatar, {
        attributes: true,
        attributeFilter: observedAttributes,
      });
    }
  }

  private disconnectAvatarObserver(): void {
    this.avatarObserver?.disconnect();
    for (const avatar of this.observedAvatars)
      this.pendingOwnedAttributeWrites.delete(avatar);
    this.avatarObserver = undefined;
    this.avatarObserverWindow = undefined;
    this.observedAvatars.clear();
  }

  private markOwnedAttributeWrite(
    avatar: LyraAvatar,
    attribute: AvatarPresentationAttribute
  ): void {
    if (!this.observedAvatars.has(avatar)) return;
    let writes = this.pendingOwnedAttributeWrites.get(avatar);
    if (!writes) {
      writes = new Map();
      this.pendingOwnedAttributeWrites.set(avatar, writes);
    }
    writes.set(attribute, (writes.get(attribute) ?? 0) + 1);
  }

  private consumeOwnedAttributeWrite(
    avatar: LyraAvatar,
    attribute: AvatarPresentationAttribute
  ): boolean {
    const writes = this.pendingOwnedAttributeWrites.get(avatar);
    const count = writes?.get(attribute) ?? 0;
    if (count === 0) return false;
    if (count === 1) writes!.delete(attribute);
    else writes!.set(attribute, count - 1);
    if (writes!.size === 0) this.pendingOwnedAttributeWrites.delete(avatar);
    return true;
  }

  private applyGroupDefaults(): void {
    const values = {
      size: this.size,
      shape: this.shape,
      variant: this.variant,
    } as const;
    for (const avatar of this.assignedAvatars) {
      let ownership = this.defaultOwnership.get(avatar);
      for (const attribute of presentationAttributes) {
        const applied = ownership?.get(attribute);
        if (applied != null && avatar.getAttribute(attribute) !== applied) {
          ownership!.delete(attribute);
        }
        if (!avatar.hasAttribute(attribute)) {
          ownership ??= new Map();
          ownership.set(attribute, values[attribute]);
          this.markOwnedAttributeWrite(avatar, attribute);
          avatar.setAttribute(attribute, values[attribute]);
        } else if (
          ownership?.has(attribute) &&
          avatar.getAttribute(attribute) === applied &&
          applied !== values[attribute]
        ) {
          ownership.set(attribute, values[attribute]);
          this.markOwnedAttributeWrite(avatar, attribute);
          avatar.setAttribute(attribute, values[attribute]);
        }
      }
      if (ownership?.size) this.defaultOwnership.set(avatar, ownership);
      else this.defaultOwnership.delete(avatar);
    }
  }

  private applyVisibilityMarkers(): void {
    const hidden = new Set(this.overflowHiddenAvatars);
    const firstVisible = this.assignedAvatars.find(
      (avatar) =>
        !avatar.hasAttribute('hidden') &&
        !avatar.hasAttribute('inert') &&
        !hidden.has(avatar)
    );
    for (const avatar of this.assignedAvatars) {
      if (hidden.has(avatar))
        avatar.setAttribute('data-lr-avatar-group-hidden', '');
      else avatar.removeAttribute('data-lr-avatar-group-hidden');
      if (avatar === firstVisible)
        avatar.setAttribute('data-lr-avatar-group-first', '');
      else avatar.removeAttribute('data-lr-avatar-group-first');
    }
  }

  private restoreAvatarState(avatar: LyraAvatar): void {
    avatar.removeAttribute('data-lr-avatar-group-hidden');
    avatar.removeAttribute('data-lr-avatar-group-first');
    const ownership = this.defaultOwnership.get(avatar);
    if (ownership) {
      for (const [attribute, applied] of ownership) {
        if (avatar.getAttribute(attribute) === applied)
          avatar.removeAttribute(attribute);
      }
      this.defaultOwnership.delete(avatar);
    }
  }

  private restoreOwnedState(): void {
    for (const avatar of this.assignedAvatars) this.restoreAvatarState(avatar);
    this.assignedAvatars = Object.freeze([]);
    this.overflowHiddenAvatars = Object.freeze([]);
    this.eligibleAvatarCount = 0;
  }

  private onSlotChange = (e: Event): void => {
    this.onSlotChangeFromSlot(e.target as HTMLSlotElement);
  };

  /**
   * Reads the default slot's currently assigned children (flattened through any forwarding
   * `<slot>`) and reconciles the avatar list -- wired as the `slotchange` handler (via
   * `onSlotChange`) for every later mutation, and called once more from `firstUpdated()` (see
   * `collectInitialSlotAssignment`) to cover a slot-forwarding host, or an environment, where the
   * default slot's initial assignment never fires `slotchange`. `reconcileAvatars()` is already
   * idempotent over an unchanged assigned-element set (it diffs by identity and guards every
   * `@state` write with an equality check), so a real browser firing both this and the following
   * genuine `slotchange` contributes no duplicate side effect.
   */
  private onSlotChangeFromSlot(slot: HTMLSlotElement): void {
    this.updateBrowserDerivedState(() => {
      if (!this.isConnected) return;
      this.reconcileAvatars(slot.assignedElements({ flatten: true }));
    });
  }

  private onOverflowClick = (): void => {
    const hiddenAvatars = Object.freeze([...this.overflowHiddenAvatars]);
    this.emit(
      'lr-overflow-activate',
      Object.freeze({
        hiddenCount: hiddenAvatars.length,
        hiddenAvatars,
      })
    );
  };

  override render(): TemplateResult {
    const overflowing = this.hasOverflow;
    const hiddenCount = this.hiddenCount;
    // The badge is the first *visible* element in the row only when every avatar is hidden
    // (max <= 0) — there's no selector that can express "first visible thing regardless of DOM
    // position", so the margin override is computed here instead of in CSS.
    const badgeIsFirstVisible =
      overflowing && hiddenCount === this.eligibleAvatarCount;
    const accessibleLabel = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? nothing;
    // Formatted only while the badge renders it.
    const localizedHiddenCount = overflowing
      ? getNumberFormat(this.effectiveLocale).format(hiddenCount)
      : '';
    // The visible "+N" leads the accessible name so speech users can say what they see.
    const collapsedText = overflowing
      ? this.localize('showMoreCollapsed', undefined, { count: localizedHiddenCount })
      : '';

    return html`
      <div part="base" role="group" aria-label=${accessibleLabel}>
        <slot @slotchange=${this.onSlotChange}></slot>
        ${overflowing
          ? html`<button
              part="overflow-badge"
              type="button"
              ?data-first-visible=${badgeIsFirstVisible}
              aria-label=${this.localize('showMoreOverflowLabel', undefined, {
                visible: collapsedText,
                count: localizedHiddenCount,
              })}
              @click=${this.onOverflowClick}
            >
              <span part="overflow-badge-visual" aria-hidden="true"
                >${collapsedText}</span
              >
            </button>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-avatar-group': LyraAvatarGroup;
  }
}
