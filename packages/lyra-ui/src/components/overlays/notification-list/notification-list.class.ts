import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { isPlainPrimaryClick } from '../../../utilities/plain-click.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { boundedAccessibleContext, contextualActionName, normalizeLabel } from '../../../internal/accessible-name.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { repeat } from 'lit/directives/repeat.js';
import { collectionSupport, getCollectionDateTime } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { resolveDateSource } from '../../../internal/locale-date.js';
import {
  applyComposedFocusRepair, captureComposedFocusRepair, repairComposedFocus, type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { safeLinkHref, safeMediaSrcFor } from '../../../internal/safe-url.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { styles } from './notification-list.styles.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_notificationListEmpty, LYRA_DEFAULT_notificationListMarkAllRead, LYRA_DEFAULT_notificationListMarkRead, LYRA_DEFAULT_notificationListMarkReadFor, LYRA_DEFAULT_notificationListUnread, LYRA_DEFAULT_toastRegion } from '../../../internal/default-strings/overlays.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_mediaCardOpenName, LYRA_DEFAULT_open, LYRA_DEFAULT_showMore, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END



export interface LyraNotificationListItem {
  readonly id: string;
  readonly title: string;
  readonly actor?: string;
  readonly excerpt?: string;
  /** A date, date string or epoch milliseconds. Unparseable timestamps are omitted. */
  readonly createdAt: Date | string | number;
  readonly read: boolean;
  readonly href?: string;
  /** Colors the unread badge, the Open action and an initials or icon avatar. */
  readonly variant?: LyraVariant;
  /** Image shown at the start of the row. An unsafe URL is ignored. */
  readonly avatarSrc?: string;
  /** Initials shown while there is no usable image or `iconName`. */
  readonly avatarInitials?: string;
  /** Registered `<lr-icon>` name shown while there is no usable image. */
  readonly iconName?: string;
  /** Registered `<lr-icon>` library resolving `iconName`. Omitted uses the default set. */
  readonly iconLibrary?: string;
}

export type {
  /** @deprecated Use `LyraNotificationListItem`. */
  LyraNotificationListItem as NotificationListItem,
};

export interface LyraNotificationOpenDetail {
  readonly id: string;
  readonly href?: string;
}

export type {
  /** @deprecated Use `LyraNotificationOpenDetail`. */
  LyraNotificationOpenDetail as NotificationOpenDetail,
};

export interface LyraNotificationReadRequestDetail {
  readonly ids: readonly string[];
}

export type {
  /** @deprecated Use `LyraNotificationReadRequestDetail`. */
  LyraNotificationReadRequestDetail as NotificationReadRequestDetail,
};

export interface LyraNotificationListEventMap {
  'lr-notification-open': CustomEvent<LyraNotificationOpenDetail>;
  'lr-notification-read-request': CustomEvent<LyraEventDetailSnapshot<LyraNotificationReadRequestDetail>>;
}

const notificationId = (item: LyraNotificationListItem): unknown => item.id;
const projectedNotificationId = (entry: ProjectedNotification): unknown => entry.item.id;

/** Rows rendered at first, and added by each "Show more": an oversized feed mounts in steps. */
const RENDERED_NOTIFICATIONS_STEP = 200;

interface ProjectedNotification {
  readonly item: LyraNotificationListItem;
  readonly href: string | null;
  readonly avatarSrc: string | null;
  readonly iconName: string | undefined;
  readonly avatarInitials: string | undefined;
  readonly hasAvatar: boolean;
  readonly dateMs: number | undefined;
}

interface NotificationProjectionCache {
  readonly rows: readonly LyraNotificationListItem[];
  readonly baseUri: string;
  readonly visible: readonly ProjectedNotification[];
  readonly anyAvatar: boolean;
  readonly truncated: boolean;
}

interface NotificationRowCopy {
  readonly openText: string;
  readonly readText: string;
  readonly unreadText: string;
}

/**
 * Displays an inbox of controlled notification records in their supplied order.
 * Blank IDs are ignored and the first occurrence of each ID wins. Reassign
 * items to reflect changes from the application.
 *
 * With `row-activation`, each row is one link (or one button without an accepted URL) named by
 * its title and described by its unread state, actor and time. A visible read action stays a
 * separate control beside it. An item's `avatarSrc`, `iconName` or `avatarInitials` adds a decorative
 * avatar at the start of the row; once any row has one, every row reserves its width so titles align.
 *
 * A long list shows its first 200 rows and a localized "Show more" button that adds 200 at a time.
 * `unreadCount` and the bulk read action always cover every item.
 *
 * @customElement lr-notification-list
 * @event lr-notification-open - Cancelable activation with `detail: { id, href? }`.
 *   Prevent default to handle navigation in the application. When a safe destination is
 *   provided, the native link handles navigation by default. With `row-activation`, modified and
 *   middle clicks on a link keep their browser behavior and do not emit this event.
 * @event lr-notification-read-request - Requests that the host mark the unread IDs in
 *   frozen `detail: { ids }` read. Both the individual and bulk actions use this event.
 * @slot empty - Replaces the default empty-state text.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - Outer notification panel.
 * @csspart header - Panel heading and bulk action.
 * @csspart label - Visible panel label.
 * @csspart list - Notification list.
 * @csspart item - Notification row.
 * @csspart item-unread - An unread row, also carrying the item part.
 * @csspart item-action - The link or button covering a row, only rendered with `row-activation`.
 * @csspart avatar - Decorative wrapper around a row's avatar, empty for a row without one. Only
 *   rendered while at least one row has an avatar.
 * @csspart title - Notification title.
 * @csspart metadata - Actor and relative time.
 * @csspart excerpt - Notification excerpt.
 * @csspart unread-marker - Visible unread badge.
 * @csspart limit - Localized notice shown when an input limit cut `items`.
 * @csspart empty - Empty-state container.
 * @cssprop [--lr-avatar-size=var(--lr-size-2rem)] - Diameter of the row avatars and the width
 *   every row reserves for one.
 * @status experimental
 * @since 35.0.0
 */
export class LyraNotificationList extends LyraElement<LyraNotificationListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    mediaCardOpenName: LYRA_DEFAULT_mediaCardOpenName,
    notificationListEmpty: LYRA_DEFAULT_notificationListEmpty,
    notificationListMarkAllRead: LYRA_DEFAULT_notificationListMarkAllRead,
    notificationListMarkRead: LYRA_DEFAULT_notificationListMarkRead,
    notificationListMarkReadFor: LYRA_DEFAULT_notificationListMarkReadFor,
    notificationListUnread: LYRA_DEFAULT_notificationListUnread,
    open: LYRA_DEFAULT_open,
    showMore: LYRA_DEFAULT_showMore,
    toastRegion: LYRA_DEFAULT_toastRegion,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);
  protected static override readonly immutableEventDetails = Object.freeze(['lr-notification-read-request']);

  /** Owned snapshot of the displayed notifications. */
  @property({ attribute: false }) items: readonly LyraNotificationListItem[] = [];

  /** Optional visible and accessible panel label. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Makes each whole row one link, or one button without an accepted `href`, in place of the
   *  separate Open action. Row text is not selectable in this mode. */
  @property({ type: Boolean, attribute: 'row-activation', reflect: true }) rowActivation = false;

  /** Leaves out the individual and bulk read actions. Unread markers stay visible. */
  @property({ type: Boolean, attribute: 'without-read-actions', reflect: true }) withoutReadActions = false;

  private focusRepair: ComposedFocusRepairSnapshot | null = null;
  private focusedRowId?: string | undefined;
  private projectionCache?: NotificationProjectionCache;
  @state() private renderLimit = RENDERED_NOTIFICATIONS_STEP;

  private get rows(): readonly LyraNotificationListItem[] {
    return firstByIdentityMemo(this.items, notificationId);
  }

  private projectedRows(): NotificationProjectionCache {
    const rows = this.rows;
    const baseUri = this.ownerDocument?.baseURI ?? '';
    const count = Math.min(rows.length, this.renderLimit);
    const previous = this.projectionCache;
    const cached = previous?.rows === rows && previous.baseUri === baseUri ? previous : undefined;
    if (cached?.visible.length === count) return cached;
    // The limit only grows, so with the same input we can keep every already-projected row.
    const visible = cached?.visible.slice() ?? [];
    let anyAvatar = cached?.anyAvatar ?? false;
    for (let index = visible.length; index < count; index += 1) {
      const item = rows[index]!;
      const avatarSrc = safeMediaSrcFor(this, item.avatarSrc);
      const iconName = normalizeLabel(item.iconName);
      const avatarInitials = normalizeLabel(item.avatarInitials);
      const hasAvatar = avatarSrc !== null || iconName !== undefined || avatarInitials !== undefined;
      if (hasAvatar) anyAvatar = true;
      const source = item.createdAt;
      const epoch = source && typeof source === 'object' ? getCollectionDateTime(source) : source;
      const dateMs = epoch == null ? undefined : resolveDateSource(epoch)?.getTime();
      visible.push({
        item,
        href: safeLinkHref(item.href),
        avatarSrc,
        iconName,
        avatarInitials,
        hasAvatar,
        dateMs,
      });
    }
    const next: NotificationProjectionCache = {
      rows, baseUri, visible, anyAvatar, truncated: count < rows.length,
    };
    this.projectionCache = next;
    return next;
  }

  /** Number of unread notifications in `items`, including rows not shown yet. */
  get unreadCount(): number {
    return this.rows.reduce((count, item) => count + (item.read ? 0 : 1), 0);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.renderRoot) return;
    const heading = this.renderRoot.querySelector<HTMLElement>('[part="label"]');
    if (changed.has('items')) this.repairItemFocus(heading);
    // Switching a mode, or a row between link and button, replaces the focused control.
    this.focusRepair = captureComposedFocusRepair(this, heading);
    const active = this.focusRepair ? shadowFocusTarget(this) : null;
    // The last "Show more" goes away with its own click: reading continues at the first added row.
    this.focusedRowId = active?.hasAttribute('data-show-more')
      ? this.rows[this.projectionCache?.visible.length ?? 0]?.id
      : active?.closest<HTMLElement>('[data-notification-id]')?.dataset['notificationId'];
  }

  private repairItemFocus(heading: HTMLElement | null): void {
    const active = shadowFocusTarget(this);
    if (!active) {
      // Slotted empty-state content (a reload action) leaves the flat tree once rows replace it.
      const empty = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="empty"]');
      const focused = empty && this.rows.length ? activeFocusFromHost(this) : null;
      if (focused && empty?.assignedElements({ flatten: true }).some((node) => composedContains(node, focused))) {
        repairComposedFocus(this, heading);
      }
      return;
    }
    const row = active.closest<HTMLElement>('[data-notification-id]');
    const item = row && this.rows.find(({ id }) => id === row.dataset['notificationId']);

    if ((row && !item) || (active.hasAttribute('data-read-all') && !this.unreadCount)) {
      repairComposedFocus(active, heading);
    } else if (item?.read && active.hasAttribute('data-read-one')) {
      repairComposedFocus(active, [row?.querySelector<HTMLElement>('[data-open]'), heading]);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const repair = this.focusRepair;
    this.focusRepair = null;
    if (repair && !repair.activeElement.isConnected) {
      const row = Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[data-notification-id]'))
        .find(element => element.dataset['notificationId'] === this.focusedRowId);
      const action = row?.querySelector<HTMLElement & { readonly hasUpdated?: boolean; readonly updateComplete?: Promise<unknown> }>('[data-open]');
      const restore = (): void => void applyComposedFocusRepair(repair, [action, repair.candidate]);
      // The button of a row this update added takes no focus before its own first render.
      if (action?.hasUpdated === false) void action.updateComplete!.then(restore);
      else restore();
    }
    if (this.rows.length > 0) ensureLazyChildren(this, 'notification-list', true);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private readonly showMore = (): void => {
    this.renderLimit += RENDERED_NOTIFICATIONS_STEP;
  };

  private requestRead(id?: string): void {
    // The buttons of the last render are still there until the next one.
    if (this.withoutReadActions) return;
    const ids = this.rows.filter(item => !item.read && (id === undefined || item.id === id)).map(item => item.id);
    if (ids.length) this.emit('lr-notification-read-request', { ids });
  }

  private requestOpen(event: MouseEvent, id: string, href: string | null): void {
    if (event.defaultPrevented || (event.type === 'auxclick' && (event.button !== 1 || !href))) return;
    const current = this.rows.find(item => item.id === id);
    if (!current || safeLinkHref(current.href) !== href) {
      event.preventDefault();
      return;
    }

    const detail = href ? { id, href } : { id };
    const request = this.emit('lr-notification-open', detail, { cancelable: true });
    const destinationStillCurrent = this.rows.some(item => item.id === id && safeLinkHref(item.href) === href);
    if (request.defaultPrevented || !this.isConnected || !destinationStillCurrent) event.preventDefault();
  }

  private renderAvatar(entry: ProjectedNotification, locale: string): TemplateResult {
    const { item, avatarSrc, iconName, avatarInitials, hasAvatar } = entry;
    return html`<span part="avatar" aria-hidden="true">${hasAvatar ? html`
      <lr-avatar size="xs" loading="lazy" .variant=${item.variant ?? 'neutral'}
        .locale=${locale} .strings=${this.strings}
        image=${avatarSrc ?? nothing}
        initials=${avatarInitials ?? nothing}>${iconName === undefined ? nothing : html`
          <lr-icon slot="icon" .locale=${locale} .strings=${this.strings} name=${iconName} library=${ifDefined(item.iconLibrary)}></lr-icon>`}</lr-avatar>` : nothing}</span>`;
  }

  /** The row's own link or button. Its generated overlay covers the row, so nothing nests inside it. */
  private renderRowAction(
    item: LyraNotificationListItem, href: string | null, describedBy: string, open: (event: MouseEvent) => void,
  ): TemplateResult {
    const title = html`<bdi part="title">${item.title}</bdi>`;
    const name = normalizeLabel(item.title) === undefined ? item.id : nothing;
    const activate = (event: MouseEvent): void => {
      if (href === null || isPlainPrimaryClick(event)) open(event);
    };
    // hit-area-exempt: the ::after overlay stretches the target over the row, which has the minimum size.
    return href === null
      ? html`<button type="button" part="item-action" data-open aria-label=${name}
          aria-describedby=${describedBy || nothing} @click=${activate}>${title}</button>`
      : html`<a part="item-action" data-open href=${href} aria-label=${name}
          aria-describedby=${describedBy || nothing} @click=${activate}>${title}</a>`;
  }

  private renderItem(
    entry: ProjectedNotification,
    index: number,
    avatars: boolean,
    copy: NotificationRowCopy,
    locale: string,
  ): TemplateResult {
    const { item, href, dateMs } = entry;
    const open = (event: MouseEvent): void => this.requestOpen(event, item.id, href);
    // Caller titles are bounded so a long record never makes each action announce all of it, and
    // the visible action text always leads the name (label in name) whatever a catalog does.
    const context = boundedAccessibleContext(item.title) || item.id;
    const readable = !item.read && !this.withoutReadActions;
    const metadata = Boolean(item.actor || dateMs !== undefined);
    const unreadId = this.rowActivation && !item.read ? `unread-${index}` : undefined;
    const metadataId = this.rowActivation && metadata ? `metadata-${index}` : undefined;
    return html`
      <li part=${item.read ? 'item' : 'item item-unread'} data-notification-id=${item.id}>
        ${avatars ? this.renderAvatar(entry, locale) : nothing}
        <div class="body">
          <div class="summary">
            <div class="subject">
              ${this.rowActivation
                ? this.renderRowAction(item, href, [unreadId, metadataId].filter(Boolean).join(' '), open)
                : html`<bdi part="title">${item.title}</bdi>`}
              ${item.read ? nothing : html`
                <lr-badge part="unread-marker" id=${ifDefined(unreadId)} size="s" appearance="filled" .variant=${item.variant ?? 'brand'} .locale=${locale} .strings=${this.strings} wrap>${copy.unreadText}</lr-badge>`}
            </div>
            ${metadata ? html`
              <div part="metadata" id=${ifDefined(metadataId)}>
                ${item.actor ? html`<bdi>${item.actor}</bdi>` : nothing}
                ${dateMs !== undefined ? html`<lr-relative-time .date=${dateMs} .locale=${locale} .strings=${this.strings} sync></lr-relative-time>` : nothing}
              </div>` : nothing}
            ${item.excerpt ? html`<p part="excerpt"><bdi>${item.excerpt}</bdi></p>` : nothing}
          </div>
          ${this.rowActivation && !readable ? nothing : html`
            <div class="actions">
              ${this.rowActivation ? nothing : html`
                <lr-button data-open size="s" appearance="plain" .href=${href ?? undefined}
                  .variant=${item.variant ?? 'neutral'} .locale=${locale} .strings=${this.strings}
                  aria-label=${contextualActionName(copy.openText, this.localize('mediaCardOpenName', undefined, { name: context }))}
                  @click=${open} @auxclick=${open} wrap>${copy.openText}</lr-button>`}
              ${readable ? html`
                <lr-button data-read-one size="s" appearance="plain" .locale=${locale} .strings=${this.strings}
                  aria-label=${contextualActionName(copy.readText, this.localize('notificationListMarkReadFor', undefined, { title: context }))}
                  @click=${() => this.requestRead(item.id)} wrap>${copy.readText}</lr-button>` : nothing}
            </div>`}
        </div>
      </li>`;
  }

  override render(): TemplateResult {
    const label = this.label ?? this.localize('toastRegion');
    // A host aria-label names the region; a blank visible label falls back to the localized name.
    const name = normalizeLabel(hostAriaLabel(this)) ??
      (normalizeLabel(label) === undefined ? this.localize('toastRegion') : undefined);
    const projection = this.projectedRows();
    const locale = this.renderMessageLocale;
    const copy: NotificationRowCopy = {
      openText: this.localize('open'),
      readText: this.localize('notificationListMarkRead'),
      unreadText: this.localize('notificationListUnread'),
    };
    return html`
      <section part="base" aria-labelledby=${name === undefined ? 'notification-label' : nothing}
        aria-label=${name ?? nothing}>
        <div part="header">
          <span id="notification-label" part="label" tabindex="-1">${label}</span>
          ${!this.withoutReadActions && this.unreadCount ? html`
            <lr-button data-read-all size="s" appearance="plain" .locale=${locale} .strings=${this.strings}
              @click=${() => this.requestRead()} wrap>${this.localize('notificationListMarkAllRead')}</lr-button>` : nothing}
        </div>
        ${renderMissingNotice(this)}${projection.visible.length ? html`
          <ul part="list" role="list" ?data-avatars=${projection.anyAvatar}>
            ${repeat(projection.visible, projectedNotificationId, (entry, index) => this.renderItem(entry, index, projection.anyAvatar, copy, locale))}
          </ul>${projection.truncated ? html`
            <p class="limit" role="note">${this.localize('treeLimit', undefined, { count: this.formatLocaleNumber(projection.visible.length) })}</p>
            <div class="more"><lr-button data-show-more size="s" appearance="plain" .locale=${locale} .strings=${this.strings}
              @click=${this.showMore} wrap>${this.localize('showMore')}</lr-button></div>` : nothing}` : html`
          <div part="empty"><slot name="empty">${this.localize('notificationListEmpty')}</slot></div>`}${renderInputLimit(this, 'items', () => this.localize('toastRegion'))}
      </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-notification-list': LyraNotificationList;
  }
}
