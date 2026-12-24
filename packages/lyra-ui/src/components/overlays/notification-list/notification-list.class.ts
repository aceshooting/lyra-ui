import { deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { isPlainPrimaryClick } from '../../../utilities/plain-click.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { boundedAccessibleContext, contextualActionName, normalizeLabel } from '../../../internal/accessible-name.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { repeat } from 'lit/directives/repeat.js';
import { collectionSupport, getCollectionDateTime } from '../../../internal/collection-snapshot.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { resolveDateSource } from '../../../internal/locale-date.js';
import {
  applyComposedFocusRepair, captureComposedFocusRepair, repairComposedFocus, type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { safeLinkHref, safeMediaSrcFor } from '../../../internal/safe-url.js';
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
 * With `row-activation`, each row is one link (or one button without an accepted URL) named by
 * its title and described by its unread state, actor and time. A visible read action stays a
 * separate control beside it. An item's `avatarSrc`, `iconName` or `avatarInitials` adds a decorative
 * avatar at the start of the row; once any row has one, every row reserves its width so titles align.
 *
 * @customElement lr-notification-list
 * @event lr-notification-open - Cancelable activation with `detail: { id, href? }`.
 *   Prevent default to handle navigation in the application. When a safe destination is
 *   provided, the native link handles navigation by default. With `row-activation`, modified and
 *   middle clicks on a link keep their browser behavior and do not emit this event.
 * @event lr-notification-read-request - Requests that the host mark the unread IDs in
 *   frozen `detail: { ids }` read. Both the individual and bulk actions use this event.
 * @slot empty - Replaces the default empty-state text.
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

  /** Makes each whole row one link, or one button without an accepted `href`, in place of the
   *  separate Open action. Row text is not selectable in this mode. */
  @property({ type: Boolean, attribute: 'row-activation', reflect: true }) rowActivation = false;

  /** Leaves out the individual and bulk read actions. Unread markers stay visible. */
  @property({ type: Boolean, attribute: 'without-read-actions', reflect: true }) withoutReadActions = false;

  private focusRepair: ComposedFocusRepairSnapshot | null = null;
  private focusedRowId?: string | undefined;

  private get rows(): readonly NotificationListItem[] {
    return firstByIdentityMemo(this.items, notificationId);
  }

  /** Number of unread notifications in the displayed snapshot. */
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
    this.focusedRowId = this.focusRepair
      ? shadowFocusTarget(this)?.closest<HTMLElement>('[data-notification-id]')?.dataset['notificationId']
      : undefined;
  }

  private repairItemFocus(heading: HTMLElement | null): void {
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
    const repair = this.focusRepair;
    this.focusRepair = null;
    if (repair && !repair.activeElement.isConnected) {
      const row = Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[data-notification-id]'))
        .find(element => element.dataset['notificationId'] === this.focusedRowId);
      applyComposedFocusRepair(repair, [row?.querySelector<HTMLElement>('[data-open]'), repair.candidate]);
    }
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

  private hasAvatar(item: NotificationListItem): boolean {
    return safeMediaSrcFor(this, item.avatarSrc) !== null ||
      (normalizeLabel(item.iconName) ?? normalizeLabel(item.avatarInitials)) !== undefined;
  }

  private renderAvatar(item: NotificationListItem): TemplateResult {
    const iconName = normalizeLabel(item.iconName);
    return html`<span part="avatar" aria-hidden="true">${this.hasAvatar(item) ? html`
      <lr-avatar size="xs" loading="lazy" .variant=${item.variant ?? 'neutral'}
        image=${safeMediaSrcFor(this, item.avatarSrc) ?? nothing}
        initials=${normalizeLabel(item.avatarInitials) ?? nothing}>${iconName === undefined ? nothing : html`
          <lr-icon slot="icon" .strings=${this.strings} name=${iconName} library=${ifDefined(item.iconLibrary)}></lr-icon>`}</lr-avatar>` : nothing}</span>`;
  }

  /** The row's own link or button. Its generated overlay covers the row, so nothing nests inside it. */
  private renderRowAction(
    item: NotificationListItem, href: string | null, describedBy: string, open: (event: MouseEvent) => void,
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

  private renderItem(item: NotificationListItem, index: number, avatars: boolean): TemplateResult {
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
    const readable = !item.read && !this.withoutReadActions;
    const metadata = Boolean(item.actor || date);
    const unreadId = this.rowActivation && !item.read ? `unread-${index}` : undefined;
    const metadataId = this.rowActivation && metadata ? `metadata-${index}` : undefined;
    return html`
      <li part=${item.read ? 'item' : 'item item-unread'} data-notification-id=${item.id}>
        ${avatars ? this.renderAvatar(item) : nothing}
        <div class="body">
          <div class="summary">
            <div class="subject">
              ${this.rowActivation
                ? this.renderRowAction(item, href, [unreadId, metadataId].filter(Boolean).join(' '), open)
                : html`<bdi part="title">${item.title}</bdi>`}
              ${item.read ? nothing : html`
                <lr-badge part="unread-marker" id=${ifDefined(unreadId)} size="s" appearance="filled" .variant=${item.variant ?? 'brand'} wrap>${this.localize('notificationListUnread')}</lr-badge>`}
            </div>
            ${metadata ? html`
              <div part="metadata" id=${ifDefined(metadataId)}>
                ${item.actor ? html`<bdi>${item.actor}</bdi>` : nothing}
                ${date ? html`<lr-relative-time .date=${date.getTime()} .locale=${this.renderMessageLocale} sync></lr-relative-time>` : nothing}
              </div>` : nothing}
            ${item.excerpt ? html`<p part="excerpt"><bdi>${item.excerpt}</bdi></p>` : nothing}
          </div>
          ${this.rowActivation && !readable ? nothing : html`
            <div class="actions">
              ${this.rowActivation ? nothing : html`
                <lr-button data-open size="s" appearance="plain" .href=${href ?? undefined}
                  .variant=${item.variant ?? 'neutral'}
                  aria-label=${contextualActionName(openText, this.localize('mediaCardOpenName', undefined, { name: context }))}
                  @click=${open} @auxclick=${open} wrap>${openText}</lr-button>`}
              ${readable ? html`
                <lr-button data-read-one size="s" appearance="plain"
                  aria-label=${contextualActionName(readText, this.localize('notificationListMarkReadFor', undefined, { title: context }))}
                  @click=${() => this.requestRead(item.id)} wrap>${readText}</lr-button>` : nothing}
            </div>`}
        </div>
      </li>`;
  }

  override render(): TemplateResult {
    const label = this.label ?? this.localize('toastRegion');
    // A host aria-label names the region; a blank visible label falls back to the localized name.
    const name = normalizeLabel(hostAriaLabel(this)) ??
      (normalizeLabel(label) === undefined ? this.localize('toastRegion') : undefined);
    const avatars = this.rows.some(item => this.hasAvatar(item));
    return html`
      <section part="base" aria-labelledby=${name === undefined ? 'notification-label' : nothing}
        aria-label=${name ?? nothing}>
        <div part="header">
          <span id="notification-label" part="label" tabindex="-1">${label}</span>
          ${this.unreadCount && !this.withoutReadActions ? html`
            <lr-button data-read-all size="s" appearance="plain"
              @click=${() => this.requestRead()} wrap>${this.localize('notificationListMarkAllRead')}</lr-button>` : nothing}
        </div>
        ${this.rows.length ? html`
          <ul part="list" role="list" ?data-avatars=${avatars}>
            ${repeat(this.rows, notificationId, (item, index) => this.renderItem(item, index, avatars))}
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
