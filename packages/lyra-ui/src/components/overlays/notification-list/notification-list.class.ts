import { deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { boundedAccessibleContext, contextualActionName, normalizeLabel } from '../../../internal/accessible-name.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { collectionSupport, getCollectionDateTime } from '../../../internal/collection-snapshot.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { resolveDateSource } from '../../../internal/locale-date.js';
import { repairComposedFocus } from '../../../internal/focus-navigation.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { styles } from './notification-list.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_notificationListEmpty, LYRA_DEFAULT_notificationListMarkAllRead, LYRA_DEFAULT_notificationListMarkRead, LYRA_DEFAULT_notificationListMarkReadFor, LYRA_DEFAULT_notificationListUnread, LYRA_DEFAULT_toastRegion } from '../../../internal/default-strings/overlays.generated.js';
import { LYRA_DEFAULT_mediaCardOpenName, LYRA_DEFAULT_open } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface NotificationListItem {
  readonly id: string;
  readonly title: string;
  readonly actor?: string;
  readonly excerpt?: string;
  /** A date, date string or epoch milliseconds. Unparseable timestamps are omitted. */
  readonly createdAt: Date | string | number;
  readonly read: boolean;
  readonly href?: string;
  readonly variant?: LyraVariant;
}

export interface NotificationOpenDetail {
  readonly id: string;
  readonly href?: string;
}

export interface NotificationReadRequestDetail {
  readonly ids: readonly string[];
}

export interface LyraNotificationListEventMap {
  'lr-notification-open': CustomEvent<NotificationOpenDetail>;
  'lr-notification-read-request': CustomEvent<LyraEventDetailSnapshot<NotificationReadRequestDetail>>;
}

const notificationId = (item: NotificationListItem): unknown => item.id;

/**
 * Displays an inbox of controlled notification records in their supplied order.
 * Blank IDs are ignored and the first occurrence of each ID wins. Reassign
 * items to reflect changes from the application.
 *
 * @customElement lr-notification-list
 * @event lr-notification-open - Cancelable activation with `detail: { id, href? }`.
 *   Prevent default to handle navigation in the application. When a safe destination is
 *   provided, the native link handles navigation by default.
 * @event lr-notification-read-request - Requests that the host mark the unread IDs in
 *   frozen `detail: { ids }` read. Both the individual and bulk actions use this event.
 * @slot empty - Replaces the default empty-state text.
 * @csspart base - Outer notification panel.
 * @csspart header - Panel heading and bulk action.
 * @csspart label - Visible panel label.
 * @csspart list - Notification list.
 * @csspart item - Notification row.
 * @csspart item-unread - An unread row, also carrying the item part.
 * @csspart title - Notification title.
 * @csspart metadata - Actor and relative time.
 * @csspart excerpt - Notification excerpt.
 * @csspart unread-marker - Visible unread badge.
 * @csspart empty - Empty-state container.
 * @status experimental
 * @since 35.0.0
 */
export class LyraNotificationList extends LyraElement<LyraNotificationListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    mediaCardOpenName: LYRA_DEFAULT_mediaCardOpenName,
    notificationListEmpty: LYRA_DEFAULT_notificationListEmpty,
    notificationListMarkAllRead: LYRA_DEFAULT_notificationListMarkAllRead,
    notificationListMarkRead: LYRA_DEFAULT_notificationListMarkRead,
    notificationListMarkReadFor: LYRA_DEFAULT_notificationListMarkReadFor,
    notificationListUnread: LYRA_DEFAULT_notificationListUnread,
    open: LYRA_DEFAULT_open,
    toastRegion: LYRA_DEFAULT_toastRegion,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);
  protected static override readonly immutableEventDetails = Object.freeze(['lr-notification-read-request']);

  /** Owned snapshot of the displayed notifications. */
  @property({ attribute: false }) items: readonly NotificationListItem[] = [];

  /** Optional visible and accessible panel label. */
  @property() label?: string;

  private get rows(): readonly NotificationListItem[] {
    return firstByIdentityMemo(this.items, notificationId);
  }

  /** Number of unread notifications in the displayed snapshot. */
  get unreadCount(): number {
    return this.rows.reduce((count, item) => count + (item.read ? 0 : 1), 0);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!changed.has('items') || !this.renderRoot) return;
    const heading = this.renderRoot.querySelector<HTMLElement>('[part="label"]');
    const active = shadowFocusTarget(this);
    if (!active) {
      // Slotted empty-state content (a reload action) leaves the flat tree once rows replace it.
      const empty = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="empty"]');
      const focused = empty && this.rows.length ? deepActiveElementIn(this.ownerDocument) : null;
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
    if (this.rows.length > 0) ensureLazyChildren(this, 'notification-list');
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private requestRead(id?: string): void {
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

  private renderItem(item: NotificationListItem): TemplateResult {
    const source = item.createdAt;
    const epoch = source && typeof source === 'object' ? getCollectionDateTime(source) : source;
    const date = epoch == null ? undefined : resolveDateSource(epoch);
    const href = safeLinkHref(item.href);
    const open = (event: MouseEvent): void => this.requestOpen(event, item.id, href);
    // Caller titles are bounded so a long record never makes each action announce all of it, and
    // the visible action text always leads the name (label in name) whatever a catalog does.
    const context = boundedAccessibleContext(item.title) || item.id;
    const openText = this.localize('open');
    const readText = this.localize('notificationListMarkRead');
    return html`
      <li part=${item.read ? 'item' : 'item item-unread'} data-notification-id=${item.id}>
        <div class="summary">
          <div class="subject">
            <bdi part="title">${item.title}</bdi>
            ${item.read ? nothing : html`
              <lr-badge part="unread-marker" size="s" appearance="filled" .variant=${item.variant ?? 'brand'} wrap>${this.localize('notificationListUnread')}</lr-badge>`}
          </div>
          ${item.actor || date ? html`
            <div part="metadata">
              ${item.actor ? html`<bdi>${item.actor}</bdi>` : nothing}
              ${date ? html`<lr-relative-time .date=${date.getTime()} .locale=${this.renderMessageLocale} sync></lr-relative-time>` : nothing}
            </div>` : nothing}
          ${item.excerpt ? html`<p part="excerpt"><bdi>${item.excerpt}</bdi></p>` : nothing}
        </div>
        <div class="actions">
          <lr-button data-open size="s" appearance="plain" .href=${href ?? undefined}
            .variant=${item.variant ?? 'neutral'}
            aria-label=${contextualActionName(openText, this.localize('mediaCardOpenName', undefined, { name: context }))}
            @click=${open} @auxclick=${open} wrap>${openText}</lr-button>
          ${item.read ? nothing : html`
            <lr-button data-read-one size="s" appearance="plain"
              aria-label=${contextualActionName(readText, this.localize('notificationListMarkReadFor', undefined, { title: context }))}
              @click=${() => this.requestRead(item.id)} wrap>${readText}</lr-button>`}
        </div>
      </li>`;
  }

  override render(): TemplateResult {
    const label = this.label ?? this.localize('toastRegion');
    // A host aria-label names the region; a blank visible label falls back to the localized name.
    const name = normalizeLabel(hostAriaLabel(this)) ??
      (normalizeLabel(label) === undefined ? this.localize('toastRegion') : undefined);
    return html`
      <section part="base" aria-labelledby=${name === undefined ? 'notification-label' : nothing}
        aria-label=${name ?? nothing}>
        <div part="header">
          <span id="notification-label" part="label" tabindex="-1">${label}</span>
          ${this.unreadCount ? html`
            <lr-button data-read-all size="s" appearance="plain"
              @click=${() => this.requestRead()} wrap>${this.localize('notificationListMarkAllRead')}</lr-button>` : nothing}
        </div>
        ${this.rows.length ? html`
          <ul part="list" role="list">
            ${repeat(this.rows, notificationId, item => this.renderItem(item))}
          </ul>` : html`
          <div part="empty"><slot name="empty">${this.localize('notificationListEmpty')}</slot></div>`}
      </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-notification-list': LyraNotificationList;
  }
}
