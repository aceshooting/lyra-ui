export type {} from '../../agent-tools/result-card/result-field.class.js';
export type {} from '../../overlays/badge/badge.class.js';
export type {} from '../../overlays/chip/chip.class.js';
export type {} from '../../forms/button/button.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { resolveTitleHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { isNonBlankIdentity, isRecord } from '../retrieval-identity.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import {
  frameConverter,
  requiredSizeConverter,
  type LyraFrame,
  type LyraSize,
} from '../../../internal/variants.js';
import { finiteCount, finiteNumber } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { styles } from './entity-card.styles.js';
import { formatBoundedRetrievalValue } from '../retrieval-value-format.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_entityCardPropertiesLimit, LYRA_DEFAULT_entityCommunity, LYRA_DEFAULT_entityDegree, LYRA_DEFAULT_focusInGraph, LYRA_DEFAULT_focusInGraphWithContext, LYRA_DEFAULT_untitledEntity, LYRA_DEFAULT_valueTruncated } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_noData, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
/** One knowledge-graph entity, as consumed by every knowledge-graph explorer component. Field
 *  names deliberately mirror `lr-graph`'s node shape (`type`, `communityId`), so
 *  `{ ...graphNode, label: graphNode.label ?? graphNode.id }` adapts a graph node into a
 *  `LyraEntity` with no mapping table. */
export interface LyraEntity {
  id: string;
  label: string;
  /** Matches a `nodeTypes[].id` on the paired `lr-graph`. */
  type?: string;
  description?: string;
  /** Key/value dossier rows, rendered in insertion order. */
  properties?: Readonly<Record<string, string | number>>;
  /** Relationship count (in + out). */
  degree?: number;
  communityId?: string;
}

/** Container treatment for `<lr-entity-card>`'s root. The library-wide {@linkcode LyraFrame}
 *  vocabulary under this component's own export name. */
export type EntityCardAppearance = LyraFrame;

export interface LyraEntityCardEventMap {
  /** Canonical name for the "user picked this entity" gesture. */
  'lr-entity-select': CustomEvent<{ entityId: string }>;
}

/** Property rows mounted at once; `[part="limit"]` discloses the rest. */
const MAX_RENDERED_PROPERTIES = 500;

/** The first `limit` own property entries in insertion order, without materializing the rest, and
 *  whether more exist. Values are read as own data, never through an accessor. */
function boundedProperties(
  properties: unknown,
  limit: number
): { readonly rows: readonly (readonly [string, unknown])[]; readonly more: boolean } {
  const rows: (readonly [string, unknown])[] = [];
  if (!isRecord(properties)) return { rows, more: false };
  // `entity` is an owned collection, so `properties` is its frozen snapshot of own data
  // properties: enumerating and reading it runs no caller code and cannot throw.
  for (const key in properties) {
    if (!Object.hasOwn(properties, key)) continue;
    if (rows.length === limit) return { rows, more: true };
    rows.push([key, readOwnDataValue(properties, key)]);
  }
  return { rows, more: false };
}

/** Type identity reader, hoisted so the memoized first-wins projection is reused per snapshot. */
const typeId = (entry: LyraNodeTypeStyle): unknown => entry?.id;

/** Derives themeable `--lr-badge-*` overrides from a data-driven type color -- the same "type
 *  color is data-driven by design" exception `lr-graph`'s `nodeTypes` colors already have,
 *  applied here to the type badge only; every other color in this component comes from tokens. */
function typeBadgeStyle(color: string | undefined): Record<string, string> {
  const safe = color != null ? sanitizeCssColor(color) : undefined;
  if (!safe) return {};
  return {
    // Consumer colors remain an accent rather than becoming the text authority. Extreme valid
    // inputs such as white, black, or a translucent color therefore cannot erase the category
    // label in the opposite theme; the semantic foreground stays token-owned and the border is
    // the persistent non-text color cue (also retained by forced-colors adjustment).
    '--lr-badge-color': 'var(--lr-color-text)',
    '--lr-badge-background': `color-mix(in srgb, ${safe} 12%, var(--lr-color-surface))`,
    '--lr-badge-border': safe,
  };
}

/**
 * `<lr-entity-card>` — a dossier card for one `LyraEntity`: type badge, description, key/value
 * property rows, degree, community chip, plus a built-in "focus in graph" action. Never fetches or
 * focuses a graph itself — `lr-entity-select` is a request a host routes into `lr-graph`'s
 * `focusNode(id, { zoom? })`.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Property values render text verbatim and numbers locale-formatted; any other runtime value
 * (a nested record or list, a boolean) renders through a bounded, localized formatter instead of
 * being coerced, so a nested or null-prototype record never throws or reads `[object Object]`. At
 * most the first 500 properties render as rows; `[part="limit"]` discloses the rest.
 *
 * @customElement lr-entity-card
 * @attr {string | number | null} aria-level - Heading level forwarded to the title. An absent, empty or
 *   out-of-range value uses level 3. `heading-level` takes precedence whenever it is set.
 * @slot - Extra body content below the property rows (e.g. a `lr-neighbor-list`).
 * @slot actions - Extra header actions alongside the built-in focus button.
 * @event lr-entity-select - The built-in focus button was activated. `detail: { entityId }`.
 * @csspart base - The outer bordered container.
 * @csspart header - The header row wrapping the type badge, title, and actions.
 * @csspart type-badge - The resolved entity-type badge.
 * @csspart title - The entity's label, `role="heading" aria-level="3"` by default. The host's
 *   existing `aria-level` override updates live; removing it restores level 3.
 * @csspart description - The entity's description text.
 * @csspart properties - The wrapper around every property/degree/community row.
 * @csspart property - One key/value dossier row.
 * @csspart limit - Localized notice shown when `entity.properties` has more than 500 entries.
 * @csspart degree - The relationship-count row.
 * @csspart community - The community-chip row.
 * @csspart actions - The wrapper around the `actions` slot and the built-in focus button.
 * @csspart focus-button - The built-in "Focus in graph" button.
 * @csspart empty - The empty state shown when `entity` is `null`.
 * @cssprop [--lr-entity-card-bg=var(--lr-color-surface)] - Resting background of `[part="base"]`.
 *   `frame="plain"` still paints transparent.
 * @cssprop [--lr-entity-card-compact-padding=var(--lr-space-s)] - `[part="base"]` padding while
 *   `size` is `s` or smaller.
 * @cssprop [--lr-entity-card-compact-gap=var(--lr-space-xs)] - Gap between `[part="base"]`'s rows
 *   while `size` is `s` or smaller.
 * @status stable
 * @since 4.0.0
 */
export class LyraEntityCard extends LyraElement<LyraEntityCardEventMap> {
  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    withoutFocusButton: 'withoutFocus',
  };
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    entityCardPropertiesLimit: LYRA_DEFAULT_entityCardPropertiesLimit,
    entityCommunity: LYRA_DEFAULT_entityCommunity,
    entityDegree: LYRA_DEFAULT_entityDegree,
    focusInGraph: LYRA_DEFAULT_focusInGraph,
    focusInGraphWithContext: LYRA_DEFAULT_focusInGraphWithContext,
    noData: LYRA_DEFAULT_noData,
    untitledEntity: LYRA_DEFAULT_untitledEntity,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
    valueTruncated: LYRA_DEFAULT_valueTruncated,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'aria-level'];
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'aria-level' && oldValue !== value) this.requestUpdate();
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'entity',
    'types',
  ]);

  static override styles = [LyraElement.styles, styles];

  /** Semantic level of the title heading, matching the other retrieval panels; `none` keeps the
   *  visible title without heading semantics. Unset, the host `aria-level` (or level 3) applies. */
  @property({ attribute: 'heading-level' }) headingLevel?: LyraHeadingLevel;

  /** `null` renders the shared `lr-empty` `noData` state. */
  @property({ attribute: false }) entity: Readonly<LyraEntity> | null = null;
  /** `lr-graph` `nodeTypes` pass-through used to resolve the type badge's label and swatch
   *  color; an unresolvable `entity.type` renders as its raw id in a neutral badge. */
  @property({ attribute: false }) types: readonly LyraNodeTypeStyle[] = [];
  /** Display label for `entity.communityId`'s chip; falls back to the raw id. */
  @property({ attribute: 'community-label' }) communityLabel = '';
  /** Hides the built-in focus action, for pages with no graph. */
  @property({ type: Boolean, reflect: true, attribute: 'without-focus' })
  withoutFocus = false;
  /** Hides the built-in focus action. @deprecated Use `without-focus`. */
  @property({ type: Boolean, attribute: 'without-focus-button' })
  withoutFocusButton = false;

  private readonly slotPresence = new SlotPresenceController(this);

  private _size: LyraSize = 'm';
  private _frame: LyraFrame = 'card';
  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the root padding
   * and row gap for dense contexts (a dossier rendered in a sidebar or a result list) -- same
   * convention as this component's sibling `lr-community-card`. `m` (the default) and larger keep
   * the full card padding. Purely a density knob: the border and background stay, so use
   * `frame="plain"` to drop the chrome entirely.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  /** Container treatment, in the shared `LyraFrame` vocabulary. `'card'` (the default) keeps the
   *  bordered, filled, padded box. `'plain'` removes the border, background, padding and corner
   *  radius, so a card nested inside a container that already draws a border doesn't double it.
   *  `plain` wins over the dense `size` tier when both are set (nothing left to tighten).
   * @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame { return this._frame; }
  set frame(next: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', next);
    const old = this._frame;
    if (old === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', old);
  }

  private resolvedType(type: string): LyraNodeTypeStyle | undefined {
    return firstByIdentityMemo(this.types, typeId).find((entry) => entry.id === type);
  }

  private onFocusClick = (): void => {
    if (this.entity && isNonBlankIdentity(this.entity.id)) {
      this.emit('lr-entity-select', { entityId: this.entity.id });
    }
  };

  /** One property value as row text: verbatim text, a locale-formatted number, or the bounded
   *  formatter's rendering of anything else. */
  private propertyText(value: unknown, numberFormat: Intl.NumberFormat): string {
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return numberFormat.format(finiteNumber(value, 0));
    return formatBoundedRetrievalValue(value, {
      locale: this.effectiveLocale,
      invalid: this.localize('valueInvalid'),
      truncated: this.localize('valueTruncated'),
    });
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'entity-card');
  }

  override render(): TemplateResult {
    if (!this.entity || !isNonBlankIdentity(this.entity.id)) {
      return html`<div part="base">
        <lr-empty part="empty" .strings=${this.strings} heading=${this.localize('noData')}></lr-empty>
      </div>`;
    }
    const entity = this.entity;
    const titleText = isNonBlankIdentity(entity.label) ? entity.label : this.localize('untitledEntity');
    const type = isNonBlankIdentity(entity.type) ? entity.type : undefined;
    const resolved = type ? this.resolvedType(type) : undefined;
    const badgeLabel = isNonBlankIdentity(resolved?.label) ? resolved.label : type;
    const { rows: properties, more: moreProperties } = boundedProperties(entity.properties, MAX_RENDERED_PROPERTIES);
    const communityId = isNonBlankIdentity(entity.communityId) ? entity.communityId : undefined;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const titleLevel = resolveTitleHeadingLevel(this.headingLevel, this.getAttribute('aria-level'));

    // The degree/community rows route their localized labels through `lr-result-field`'s
    // `label` prop, exactly like the plain `property` rows above: the label/value separator is
    // presentation that belongs to `lr-result-field` (a single, locale-adjustable place), not a
    // literal joined into this template. The community *value* stays slotted because it's rich
    // content (a chip), which the default slot handles by design.
    return html`<div part="base">
        <div part="header">
          ${badgeLabel
            ? html`<lr-badge
                part="type-badge"
                .strings=${this.strings}
                style=${styleMap(typeBadgeStyle(resolved?.color))}
                >${badgeLabel}</lr-badge
              >`
            : nothing}
          <span part="title" role=${titleLevel ? 'heading' : nothing} aria-level=${titleLevel ?? nothing}
            >${titleText}</span
          >
          <div part="actions" ?hidden=${this.withoutFocus && !this.slotPresence.has('actions')}>
            <slot name="actions"></slot>
            ${!this.withoutFocus
              ? html`<lr-button
                  part="focus-button"
                  size="s"
                  .strings=${this.strings}
                  aria-label=${this.localize('focusInGraphWithContext', undefined, { label: titleText })}
                  @click=${this.onFocusClick}
                  >${this.localize('focusInGraph')}</lr-button
                >`
              : nothing}
          </div>
        </div>
        ${isNonBlankIdentity(entity.description)
          ? html`<p part="description">${entity.description}</p>`
          : nothing}
        ${properties.length > 0 || entity.degree != null || communityId
          ? html`<div part="properties">
          ${repeat(
            properties,
            ([key]) => key,
            ([key, value]) => html`<lr-result-field
              part="property"
              .strings=${this.strings}
              label=${key}
              value=${this.propertyText(value, numberFormat)}
            ></lr-result-field>`
          )}
          ${moreProperties
            ? html`<p part="limit" role="note">${this.localize('entityCardPropertiesLimit', undefined, {
                count: numberFormat.format(MAX_RENDERED_PROPERTIES),
              })}</p>`
            : nothing}
          ${entity.degree != null
            ? html`<lr-result-field
                part="degree"
                .strings=${this.strings}
                label=${this.localize('entityDegree')}
                value=${numberFormat.format(finiteCount(entity.degree))}
              ></lr-result-field>`
            : nothing}
          ${communityId
            ? html`<lr-result-field
                part="community"
                .strings=${this.strings}
                label=${this.localize('entityCommunity')}
                ><lr-chip .strings=${this.strings}
                  >${isNonBlankIdentity(this.communityLabel) ? this.communityLabel : communityId}</lr-chip
                ></lr-result-field
              >`
            : nothing}
        </div>`
          : nothing}
        <slot></slot>
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-entity-card': LyraEntityCard;
  }
}
