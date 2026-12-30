import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { html, nothing, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { isDefaultLabelNode } from '../../../internal/default-label-forwarding.js';
import { HostGroupRole, slottedActionLabel } from '../../../internal/slotted-action-label.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  repairComposedFocus,
} from '../../../internal/focus-navigation.js';
import { nearestExternalFocusTarget } from '../../../internal/focus-traversal.js';
import { literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { SEMANTIC_VARIANT_VALUES } from '../../../internal/semantic-variant.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { closeIcon } from '../../../internal/icons.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { variants } from '../../../internal/variants.styles.js';
import { LyraBadge, type BadgeVariant } from './badge.class.js';
import { styles as badgeStyles } from './badge.styles.js';
import { styles as tagStyles } from './tag.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_remove, LYRA_DEFAULT_removeWithContext } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraTagEventMap {
  'lr-remove': CustomEvent<{ value?: string }>;
}

/** Badge tones plus Shoelace's tag-only plain-text treatment. */
export type TagVariant = BadgeVariant | 'text';

const TAG_VARIANT = literalSetConverter<TagVariant>([...SEMANTIC_VARIANT_VALUES, 'text'], 'neutral');

/** `<lr-tag>` — the compact badge treatment with tag semantics: the same `variant`/`size`/
 * `appearance`/`pill`/`attention` surface as `<lr-badge>`, plus an optional remove affordance for
 * a tag standing in for a dismissible selection, filter, or keyword.
 *
 * Like `<lr-chip>`, removal is controlled: activating the remove action emits one notification and
 * leaves the tag connected. The consumer updates its own source state and removes the tag.
 * A host `aria-label` names one aggregate `role="group"`; the nested remove button retains a
 * purpose-specific name derived from visible tag text or the localized remove fallback.
 *
 * @customElement lr-tag
 * @slot - Tag content. A removable tag keeps its action name synchronized with visible accessible
 * label text through forwarding slots.
 * @slot start - Decorative content placed before the label, typically an icon. Its subtree stays
 * visible but is inert and aria-hidden.
 * @slot end - Content placed after the label, such as a count or an icon. It stays in the
 * accessibility tree; mark purely decorative content `aria-hidden`.
 * @event lr-remove - Noncancelable notification that the remove button was activated (click, or
 * Enter/Space while focused — native `<button>` behavior). The consumer owns the state update and
 * DOM removal. Only rendered, and therefore only fired, while `withRemove` or its
 * Shoelace-compatible `removable` alias is set. The event's `target` is the tag.
 * `detail: { value }` echoes the tag's `value` (`undefined` when never set), like `<lr-chip>`.
 * @csspart base - The tag surface.
 * @csspart start - Inert, aria-hidden wrapper around the `start` slot. Hidden entirely while empty.
 * @csspart content - Wrapper around the default slot; the part that truncates with an ellipsis.
 * @csspart end - Wrapper around the `end` slot. Hidden entirely while empty.
 * @csspart remove-button - The remove affordance, only rendered while `withRemove`.
 * @csspart remove-button__base - Shoelace-compatible alias for `remove-button`; both names are on
 *   the same node.
 * @csspart remove-button__button - Upstream name for the native remove button; on the same node as
 *   `remove-button`.
 * @cssprop [--lr-tag-remove-radius=var(--lr-badge-radius)] - Corner radius of the remove button,
 * defaulting to the tag's own corner so retuning one retunes both.
 * @cssprop [--lr-tag-remove-hover-bg=color-mix(in srgb, currentColor 16%, transparent)] -
 * Background of the remove button on hover.
 * @status stable
 * @since 4.0.0
 */
export class LyraTag extends LyraBadge<LyraTagEventMap, TagVariant> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    remove: LYRA_DEFAULT_remove,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, variants, badgeStyles, tagStyles];

  static override properties = {
    withRemove: { attribute: 'with-remove', type: Boolean, noAccessor: true },
    removable: { attribute: 'removable', type: Boolean, noAccessor: true },
  };

  /** Semantic palette plus Shoelace's tag-only `'text'` treatment. Unsupported values normalize
   * to `'neutral'`.
   * @default 'neutral' */
  @property({ reflect: true, converter: TAG_VARIANT })
  override get variant(): TagVariant {
    return super.variant;
  }
  override set variant(next: TagVariant) {
    super.variant = next;
  }

  protected override normalizeVariant(next: unknown): TagVariant {
    return TAG_VARIANT.normalizeReflected(this, 'variant', next);
  }

  protected override get effectiveVariant(): LyraVariant {
    return this.variant === 'text' ? 'neutral' : super.effectiveVariant;
  }

  /** Opaque consumer bookkeeping value, echoed verbatim in `lr-remove`'s detail (`undefined` when
   *  never set) -- never read, validated or rendered by the tag itself. */
  @property({ converter: optionalStringConverter }) value?: string;

  /** Disables the remove button and suppresses `lr-remove`; a plain tag has no action to gate. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  private removeEnabled = false;
  private changingRemoveAliasAttribute = false;

  /** Renders the remove affordance. Either mirrored attribute enables the shared state; assigning
   * false through either property clears both attributes so the write reads back truthfully. */
  get withRemove(): boolean {
    return this.removeEnabled;
  }
  set withRemove(next: boolean) {
    this.setRemoveEnabled(Boolean(next), 'with-remove');
  }

  /** Shoelace-compatible alias for `withRemove`, backed by the same authority. */
  get removable(): boolean {
    return this.removeEnabled;
  }
  set removable(next: boolean) {
    this.setRemoveEnabled(Boolean(next), 'removable');
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    const isRemoveAlias = name === 'with-remove' || name === 'removable';
    if (isRemoveAlias) this.changingRemoveAliasAttribute = true;
    try {
      super.attributeChangedCallback(name, oldValue, value);
    } finally {
      if (isRemoveAlias) this.changingRemoveAliasAttribute = false;
    }
  }

  private setRemoveEnabled(next: boolean, preferredAttribute: 'with-remove' | 'removable'): void {
    const old = this.removeEnabled;
    if (this.changingRemoveAliasAttribute) {
      this.removeEnabled = this.hasAttribute('with-remove') || this.hasAttribute('removable');
    } else if (next) {
      this.setAttribute(preferredAttribute, '');
      this.removeEnabled = true;
    } else {
      this.removeAttribute('with-remove');
      this.removeAttribute('removable');
      this.removeEnabled = false;
    }
    if (old === this.removeEnabled) return;
    this.requestUpdate('withRemove', old);
    this.requestUpdate('removable', old);
  }

  // The remove button's accessible name is derived from the light-DOM label, which a consumer can
  // rewrite at any time without touching a reactive property -- nothing would otherwise re-render
  // the button and the name would go stale. Only wired while the button exists, so a bulk list of
  // plain tags pays nothing for it.
  // `'slot'` widens the shared content-node filter: only the default slot's content names the
  // remove button, so a light-DOM child moving to or from the decorative `start`/`end` slots
  // changes the name.
  private readonly labelTextObserver = new AccessibleTextController(
    this, [''], () => {
      this.syncHostActionRole();
      this.updateBrowserDerivedState(() => this.recomputeLabelText());
    }, ['slot', 'role'], false, true,
  );
  private readonly actionGroupRole = new HostGroupRole(this);
  // A server renderer cannot inspect projected light DOM. Cache the browser-derived label so a
  // hydrating mount can reproduce the server's bare remove name first, then add context without
  // replacing the action node on the corrective update.
  @state() private labelText = '';
  /** A child element can name the button through a slot that does not feed the label. */
  private readonly onLabelSlotChange = (event: Event): void => {
    if (!this.withRemove || !this.firstElementChild) return;
    const target = event.target as Element | null;
    if (target?.nodeType !== 1 || target.localName !== 'slot') return;
    this.labelTextObserver.bind();
    this.updateBrowserDerivedState(() => this.recomputeLabelText());
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('slotchange', this.onLabelSlotChange);
    this.syncLabelObserver();
    // The first mount seeds from willUpdate() once `withRemove` is known; a plain tag never reads
    // its label.
    if (!this.hasUpdated) return;
    if (this.withRemove) this.recomputeLabelText(true);
    this.ownerDocument.defaultView?.queueMicrotask(() => {
      if (this.isConnected && this.withRemove) this.recomputeLabelText();
    });
  }

  override disconnectedCallback(): void {
    this.removeEventListener('slotchange', this.onLabelSlotChange);
    this.actionGroupRole.release();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.labelTextObserver.adopted();
  }

  private syncLabelObserver(): void {
    this.labelTextObserver.setEnabled(this.withRemove);
  }

  // Only the default slot's own content names the remove button -- text living in the decorative
  // `start`/`end` slots, or in a named slot this tag does not render, must not leak into
  // "Remove {label}". When a consumer interpolates the label through a lit-html expression, the
  // marker comment beside the text is bookkeeping, not label content; the shared extraction counts
  // only Text and Element nodes. A first-render or reconnect sample can precede layout, so it
  // reads light DOM without requiring rendered boxes, and the ordinary rendered sample replaces it
  // on slotchange.
  private recomputeLabelText(preferLightDom = false): void {
    const renderRoot = (this as unknown as { renderRoot?: ParentNode }).renderRoot;
    const slot = renderRoot?.querySelector<HTMLSlotElement>('slot:not([name])');
    const lightDomNodes = (this as unknown as { childNodes?: NodeListOf<ChildNode> }).childNodes;
    const nodes = slot
      ? slot.assignedNodes()
      : Array.from(lightDomNodes ?? []).filter(isDefaultLabelNode);
    this.labelText = slottedActionLabel(this, renderRoot, nodes, preferLightDom);
  }

  private get accessibleRemoveLabel(): string {
    const text = this.labelText;
    return text ? this.localize('removeWithContext', undefined, { label: text }) : this.localize('remove');
  }

  private onRemoveClick = (): void => {
    if (!this.withRemove || this.disabled) return;
    const repair = captureComposedFocusRepair(this, () => nearestExternalFocusTarget(this));
    this.emit('lr-remove', { value: this.value });
    if (repair && (!this.isConnected || !this.withRemove)) applyComposedFocusRepair(repair);
  };

  // Only ever present while `withRemove` -- see renderTrailing() below.
  @query('[part~="remove-button"]') private removeButtonEl?: HTMLButtonElement;

  /** Moves focus to the live remove button; a plain tag has no delegated focus target. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.withRemove) return;
    this.removeButtonEl?.focus(options);
  }

  /** Removes focus from the live remove button. */
  override blur(): void {
    this.removeButtonEl?.blur();
  }

  /** Forwards host activation to the remove button while removable. A plain tag retains the
   *  native host `HTMLElement.click()` behavior. */
  override click(): void {
    if (!this.withRemove) {
      super.click();
      return;
    }
    if (!deferClick(this)) this.removeButtonEl?.click();
  }

  /** A removable tag owns an action inside its surface, so it never takes the badge base's
   *  dot-only `role="img"`, which would make the remove button presentational. */
  protected override get allowsDotImageRole(): boolean {
    return !this.withRemove;
  }

  private get needsActionGroup(): boolean {
    return this.withRemove && this.hasAttribute('aria-label');
  }

  protected override willUpdate(changed: PropertyValues): void {
    // Release a group role that no longer applies before the badge base settles its own host role,
    // so a tag that stops being removable can take the dot-only image role in the same update.
    if (!this.needsActionGroup) this.actionGroupRole.release();
    super.willUpdate(changed);
    // A name-only render leaves the slot and the observed label sources in place.
    if (this.hasUpdated && changed.size === 1 && changed.has('labelText')) {
      this.labelTextObserver.preserveBindingForNextUpdate();
    }
    if ((changed.has('withRemove') && !this.withRemove) || (changed.has('disabled') && this.disabled)) {
      const button = this.removeButtonEl;
      if (button) repairComposedFocus(button, () => [nearestExternalFocusTarget(this)]);
    }
    if (changed.has('withRemove')) {
      this.syncLabelObserver();
      if (!this.withRemove) this.labelText = '';
      else if (this.hasUpdated) this.recomputeLabelText();
      else this.seedFirstRenderState(() => this.recomputeLabelText(true));
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncHostActionRole();
  }

  private syncHostActionRole(): void {
    this.actionGroupRole.sync(this.needsActionGroup);
  }

  protected override renderTrailing(): unknown {
    if (!this.withRemove) return nothing;
    return html`<button
      part="remove-button remove-button__base remove-button__button"
      type="button"
      ?disabled=${this.disabled}
      aria-label=${this.accessibleRemoveLabel}
      @click=${this.onRemoveClick}
    >
      ${closeIcon()}
    </button>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-tag': LyraTag;
  }
}
