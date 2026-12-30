export type {} from '../../overlays/chip/chip.class.js';
export type {} from '../../forms/button/button.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { resolveTitleHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isNonBlankIdentity } from '../retrieval-identity.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import {
  frameConverter,
  isDenseSize,
  requiredSizeConverter,
  type LyraFrame,
  type LyraSize,
} from '../../../internal/variants.js';
import { finiteCount } from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraEntity } from '../entity-card/entity-card.class.js';
export type { LyraEntity } from '../entity-card/entity-card.class.js';
import { styles } from './community-card.styles.js';
import { blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_communityDrillIn, LYRA_DEFAULT_communityDrillInWithContext, LYRA_DEFAULT_communityMemberCount, LYRA_DEFAULT_entityCommunity, LYRA_DEFAULT_untitledCommunity } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_noData, LYRA_DEFAULT_provenanceEntities, LYRA_DEFAULT_showMoreCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraCommunity {
  id: string;
  label: string;
  summary?: string;
  /** Total record count for paged data. Values below the supplied `members.length` cannot reduce
   * the truthful known count; omitted values use `members.length`. */
  memberCount?: number;
}

/** Container treatment for `<lr-community-card>`'s root. The library-wide {@linkcode LyraFrame}
 *  vocabulary under this component's own export name. */
export type CommunityCardAppearance = LyraFrame;

export interface LyraCommunityCardEventMap {
  /** The drill button, header, or overflow chip -- all three mean "show me this whole community". */
  'lr-drill': CustomEvent<{ communityId: string }>;
  'lr-entity-select': CustomEvent<{ entityId: string }>;
}

/** Member identity reader, hoisted so the memoized first-wins projection is reused per snapshot. */
const memberId = (member: LyraEntity): unknown => member?.id;

/**
 * `<lr-community-card>` — a cluster/community summary card (GraphRAG community report): label,
 * LLM summary excerpt, member count, member chips with overflow, and a drill-in action. Doesn't
 * own community rendering on the graph or membership fetching -- `lr-drill` asks the host to
 * load members/subgraph.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-community-card
 * @slot actions - Extra header actions alongside the built-in drill button.
 * @event lr-drill - `detail: { communityId }`.
 * @event lr-entity-select - A member chip was activated. `detail: { entityId }`.
 * @csspart base - The outer bordered container.
 * @csspart header - The header row.
 * @attr {string | number | null} aria-level - Heading level forwarded to the title. An absent, empty or
 *   out-of-range value uses level 3. `heading-level` takes precedence whenever it is set.
 * @csspart title - The community label, `role="heading" aria-level="3"` by default, wrapping a `<button>`.
 * @csspart member-count - The `"{count} members"` text.
 * @csspart summary - The LLM summary excerpt, omitted while `size` is `s` or smaller.
 * @csspart members - The wrapper around member chips, omitted while `size` is `s` or smaller.
 * @csspart member - One member chip button.
 * @csspart overflow - The "+N" overflow chip button.
 * @csspart drill-button - The built-in "Explore community" button.
 * @csspart actions - The wrapper around the `actions` slot and the drill button.
 * @csspart limit - Localized notice shown when an input limit cut `members` or prevented retaining `community`.
 * @csspart empty - The empty state shown when `community` is `null`.
 * @cssprop [--lr-community-card-bg=var(--lr-color-surface)] - Resting background of `[part="base"]`.
 *   `frame="plain"` still paints transparent.
 * @cssprop [--lr-community-card-compact-padding=var(--lr-space-s)] - `[part="base"]` padding while
 *   `size` is `s` or smaller.
 * @cssprop [--lr-community-card-compact-gap=var(--lr-space-xs)] - `[part="base"]` gap while
 *   `size` is `s` or smaller.
 * @status stable
 * @since 4.0.0
 */
export class LyraCommunityCard extends LyraElement<LyraCommunityCardEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    communityDrillIn: LYRA_DEFAULT_communityDrillIn,
    communityDrillInWithContext: LYRA_DEFAULT_communityDrillInWithContext,
    communityMemberCount: LYRA_DEFAULT_communityMemberCount,
    entityCommunity: LYRA_DEFAULT_entityCommunity,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    noData: LYRA_DEFAULT_noData,
    provenanceEntities: LYRA_DEFAULT_provenanceEntities,
    showMoreCount: LYRA_DEFAULT_showMoreCount,
    untitledCommunity: LYRA_DEFAULT_untitledCommunity,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'community',
    'members',
  ]);

  static override styles = [LyraElement.styles, styles];

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'aria-level'];
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'aria-level' && oldValue !== value) this.requestUpdate();
  }

  /** Semantic level of the title heading, matching the other retrieval panels; `none` keeps the
   *  visible title without heading semantics. Unset, the host `aria-level` (or level 3) applies. */
  @property({ attribute: 'heading-level', converter: optionalStringConverter }) headingLevel?: LyraHeadingLevel;

  /** `null` renders the `noData` empty state. */
  @property({ attribute: false }) community: LyraCommunity | null = null;
  /** Rendered as chips. */
  @property({ attribute: false }) members: readonly LyraEntity[] = [];
  /** Visible member chips before the "+N" overflow chip. */
  @property({ converter: blankNumberConverter(8), attribute: 'max-members' }) maxMembers = 8;
  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) renders the single-row
   * layout (title + member count + drill button, no summary/chips) with tighter `[part="base"]`
   * padding/gap — same convention as the sibling `lr-entity-card`'s `size`. `m` (the default) and
   * larger render the full card.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';

  /** Whether `size` selects the dense tier (`s` or smaller). */
  private get dense(): boolean {
    return isDenseSize(this.size);
  }
  /** Container treatment, in the shared `LyraFrame` vocabulary — the same property this
   *  component's sibling `lr-entity-card` carries. `'card'` (the default) keeps the bordered,
   *  filled, padded box. `'plain'` removes the border, background, and padding, so a card nested
   *  inside a container that already draws a border doesn't double it.
   * @default 'card' */
  @property({ reflect: true, converter: frameConverter }) frame: LyraFrame = 'card';

  /** `maxMembers` normalized to a finite, non-negative integer count -- passed straight to
   *  `Array.prototype.slice()` below, which would otherwise silently misbehave on a non-finite or
   *  negative input (e.g. a negative `end` slices from the far end of the array instead of
   *  limiting how many members show). */
  private get effectiveMaxMembers(): number {
    return finiteCount(this.maxMembers, 8);
  }

  private onDrill = (): void => {
    if (this.community && isNonBlankIdentity(this.community.id)) {
      this.emit('lr-drill', { communityId: this.community.id });
    }
  };

  override render(): TemplateResult {
    if (!this.community || !isNonBlankIdentity(this.community.id)) {
      return html`<div part="base">
        <lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>
        ${renderInputLimit(this, 'community', () => this.localize('entityCommunity'))}
      </div>`;
    }
    const community = this.community;
    const members = firstByIdentityMemo(this.members, memberId);
    const titleText = isNonBlankIdentity(community.label) ? community.label : this.localize('untitledCommunity');
    const suppliedMemberCount = community.memberCount;
    const memberCount = Math.max(
      members.length,
      suppliedMemberCount !== undefined &&
        Number.isSafeInteger(suppliedMemberCount) &&
        suppliedMemberCount >= 0
        ? suppliedMemberCount
        : members.length
    );
    const visibleMembers = members.slice(0, this.effectiveMaxMembers);
    const overflowCount = Math.max(0, memberCount - visibleMembers.length);
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    const titleLevel = resolveTitleHeadingLevel(this.headingLevel, this.getAttribute('aria-level'));

    return html`<div part="base">
        <div part="header">
          <span part="title" role=${titleLevel ? 'heading' : nothing} aria-level=${titleLevel ?? nothing}
            ><button type="button" @click=${this.onDrill}>${titleText}</button></span
          >
          <span part="member-count"
            >${this.localize('communityMemberCount', undefined, {
              count: numberFormat.format(memberCount),
              pluralCount: memberCount,
            })}</span
          >
          <div part="actions">
            <slot name="actions"></slot>
            <lr-button
              .strings=${this.strings}
              part="drill-button"
              size="s"
              aria-label=${this.localize('communityDrillInWithContext', undefined, { label: titleText })}
              @click=${this.onDrill}
              >${this.localize('communityDrillIn')}</lr-button
            >
          </div>
        </div>
        ${!this.dense && isNonBlankIdentity(community.summary)
          ? html`<p part="summary">${community.summary}</p>`
          : nothing}
        ${!this.dense
          ? html`<div part="members">
              ${repeat(visibleMembers, (m) => m.id,
                (m) => html`<button
                  part="member"
                  type="button"
                  @click=${() => this.emit('lr-entity-select', { entityId: m.id })}
                >
                  <lr-chip .strings=${this.strings}>${isNonBlankIdentity(m.label) ? m.label : m.id}</lr-chip>
                </button>`
              )}
              ${overflowCount > 0
                ? html`<button
                    part="overflow"
                    type="button"
                    @click=${this.onDrill}
                  >
                    <lr-chip
                      .strings=${this.strings}
                      >${this.localize('showMoreCount', undefined, {
                        count: numberFormat.format(overflowCount),
                      })}</lr-chip
                    >
                  </button>`
                : nothing}
            </div>`
          : nothing}
        ${renderInputLimit(this, 'members', () => this.localize('provenanceEntities'))}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-community-card': LyraCommunityCard;
  }
}
