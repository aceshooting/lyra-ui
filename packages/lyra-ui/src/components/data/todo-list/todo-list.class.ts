import { html, nothing, type PropertyValues } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { preventHeldPress } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { safeActionLinkHref } from '../../../internal/safe-url.js';
import { styles } from './todo-list.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_todoListEmpty, LYRA_DEFAULT_todoListInfo, LYRA_DEFAULT_todoListNormal, LYRA_DEFAULT_todoListSummary, LYRA_DEFAULT_todoListUrgent } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_stepperStateCompleted, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Priority of an item. Equal priorities retain their input order. */
export type LyraTodoSeverity = 'urgent' | 'normal' | 'info';

/** One caller-owned task. A safe href navigates, otherwise action identifies an application command. */
export interface LyraTodoItem {
  readonly text: string;
  /** Built-in icon name. */
  readonly icon?: string;
  /** SVG path data in a 24 by 24 view box, taking precedence over the icon name. */
  readonly iconPath?: string;
  readonly severity?: LyraTodoSeverity;
  readonly count?: number;
  readonly href?: string;
  readonly action?: string;
  readonly done?: boolean;
}

export interface LyraTodoListEventMap {
  'lr-action': CustomEvent<{ readonly action: string; readonly item: LyraTodoItem }>;
  'lr-toggle': CustomEvent<{ readonly expanded: boolean }>;
}

interface TodoRow {
  readonly item: LyraTodoItem;
  readonly key: string;
}

const priority = { urgent: 0, normal: 1, info: 2 };

function severityOf(item: LyraTodoItem): LyraTodoSeverity {
  return item.severity === 'urgent' || item.severity === 'info' ? item.severity : 'normal';
}

/** A blank icon name or path draws nothing, so it renders no icon at all. */
function iconText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/** One key per item, numbered in the caller's order so that sorting the rows does not change it. The
 *  text tells items apart only where several share an action, so an item with an action of its own
 *  may change its text. */
function rowKeys(items: readonly LyraTodoItem[]): readonly string[] {
  const identity = (item: LyraTodoItem) => String(item.action ?? item.href ?? item.text);
  const uses = new Map<string, number>();
  for (const item of items) uses.set(identity(item), (uses.get(identity(item)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return items.map(item => {
    const own = identity(item);
    const key = uses.get(own)! > 1 ? JSON.stringify([own, item.text]) : own;
    const occurrence = seen.get(key) ?? 0;
    seen.set(key, occurrence + 1);
    return `${occurrence}:${key}`;
  });
}

function hasIcon(item: LyraTodoItem): boolean {
  return iconText(item.icon) !== undefined || iconText(item.iconPath) !== undefined;
}

/**
 * A disclosure listing actionable items in priority order, with completed items last.
 *
 * The disclosure control is always named by its visible remaining and total counts. A host
 * `aria-label` names the disclosure group around it instead of replacing those counts. Each row
 * carries `data-severity` (`urgent`, `normal` or `info`) and sets `data-done` when completed for
 * styling. When `items` exceeds the collection limit, the retained items render with a localized
 * notice.
 *
 * @customElement lr-todo-list
 * @slot empty - Content displayed when the list has no valid items.
 * @csspart base - The disclosure or empty-state container.
 * @csspart summary - The disclosure control.
 * @csspart list - The ordered list.
 * @csspart row - An item in the list.
 * @csspart action - A navigation link or command button.
 * @csspart text - Caller-supplied item text.
 * @csspart severity - The visible priority label.
 * @csspart count - The optional formatted count.
 * @csspart done - The visible completed marker of a done item.
 * @csspart empty - The empty state.
 * @csspart limit - The notice shown when the item collection limit was reached.
 * @cssprop [--lr-todo-list-bg=transparent] - Background of the disclosure or empty-state container.
 * @cssprop [--lr-todo-list-border=none] - Border shorthand of the disclosure or empty-state container.
 * @cssprop [--lr-todo-list-radius=0] - Corner radius of the disclosure or empty-state container.
 * @cssprop [--lr-todo-list-padding=0] - Padding of the disclosure or empty-state container.
 * @cssprop [--lr-todo-list-summary-padding=var(--lr-space-xs)] - Padding of the disclosure summary control.
 * @cssprop [--lr-todo-list-summary-color=inherit] - Text color of the disclosure summary control.
 * @cssprop [--lr-todo-list-summary-font-weight=inherit] - Font weight of the disclosure summary control.
 * @cssprop [--lr-todo-list-summary-hover-bg=var(--lr-color-neutral-fill-quiet)] - Hover background of the disclosure summary control.
 * @cssprop --lr-todo-list-summary-active-bg - Pressed background of the disclosure summary control; defaults to an active mix of `--lr-todo-list-summary-hover-bg`.
 * @cssprop [--lr-todo-list-list-columns=auto] - CSS `columns` shorthand for multi-column list flow; each row uses `break-inside: avoid`.
 * @cssprop [--lr-todo-list-list-column-gap=var(--lr-space-m)] - Gap between columns when `--lr-todo-list-list-columns` creates multiple columns.
 * @cssprop [--lr-todo-list-list-gap=0] - Gap between rows in the ordered list.
 * @cssprop [--lr-todo-list-list-padding=0] - Padding of the ordered list.
 * @cssprop [--lr-todo-list-action-padding=var(--lr-space-xs)] - Padding of each row action link or button.
 * @cssprop [--lr-todo-list-action-radius=0] - Corner radius of each row action link or button.
 * @cssprop [--lr-todo-list-action-font-size=inherit] - Font size of each row action link or button.
 * @cssprop [--lr-todo-list-action-hover-bg=var(--lr-color-neutral-fill-quiet)] - Hover background of each row action link or button.
 * @cssprop --lr-todo-list-action-active-bg - Pressed background of each row action link or button; defaults to an active mix of `--lr-todo-list-action-hover-bg`.
 * @cssprop [--lr-todo-list-severity-padding=0] - Padding of the severity badge.
 * @cssprop [--lr-todo-list-severity-radius=0] - Corner radius of the severity badge.
 * @cssprop [--lr-todo-list-severity-font-weight=inherit] - Font weight of the severity badge.
 * @cssprop [--lr-todo-list-urgent-bg=var(--lr-color-danger-fill-quiet)] - Background of an `urgent` severity label.
 * @cssprop [--lr-todo-list-urgent-color=var(--lr-color-danger-on-quiet)] - Text color of an `urgent` severity label.
 * @cssprop [--lr-todo-list-normal-bg=transparent] - Background of a `normal` severity label.
 * @cssprop [--lr-todo-list-normal-color=inherit] - Text color of a `normal` severity label.
 * @cssprop [--lr-todo-list-info-bg=transparent] - Background of an `info` severity label.
 * @cssprop [--lr-todo-list-info-color=inherit] - Text color of an `info` severity label.
 * @event lr-action - The user activated an application command. Detail contains the action and item.
 * @event lr-toggle - The user opened or closed the disclosure. `detail: { expanded }`; assigning
 *   `open` does not echo it.
 * @status experimental
 * @since 33.9.0
 */
export class LyraTodoList extends LyraElement<LyraTodoListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    stepperStateCompleted: LYRA_DEFAULT_stepperStateCompleted,
    todoListEmpty: LYRA_DEFAULT_todoListEmpty,
    todoListInfo: LYRA_DEFAULT_todoListInfo,
    todoListNormal: LYRA_DEFAULT_todoListNormal,
    todoListSummary: LYRA_DEFAULT_todoListSummary,
    todoListUrgent: LYRA_DEFAULT_todoListUrgent,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);
  static override styles = [LyraElement.styles, styles];

  /** Assign an array of items. Blank labels and invalid records are skipped. */
  @property({ attribute: false }) items: readonly LyraTodoItem[] = [];

  /** Whether the disclosure is open. */
  @property({ type: Boolean, reflect: true }) open = false;

  private renderItem(item: LyraTodoItem) {
    const severity = severityOf(item);
    const severityLabel = severity === 'urgent' ? this.localize('todoListUrgent')
      : severity === 'info' ? this.localize('todoListInfo') : this.localize('todoListNormal');
    const content = html`
      ${hasIcon(item) ? html`<lr-icon
        aria-hidden="true" .locale=${this.renderMessageLocale} .strings=${this.strings}
        name=${ifDefined(iconText(item.icon))}
        path=${ifDefined(iconText(item.iconPath))}></lr-icon>` : nothing}
      <bdi part="text" title=${item.text}>${item.text}</bdi>
      <span part="severity">${severityLabel}</span>
      ${typeof item.count === 'number' && Number.isSafeInteger(item.count) && item.count >= 0 ? html`<bdi part="count">${this.formatLocaleNumber(item.count)}</bdi>` : nothing}
      ${item.done === true ? html`<span part="done">${this.localize('stepperStateCompleted')}</span>` : nothing}`;
    const href = safeActionLinkHref(item.href);
    const action = item.action;
    return html`<li part="row" data-severity=${severity} ?data-done=${item.done === true}>
      ${href ? html`<a part="action" href=${href}>${content}</a>`
        : item.href === undefined && typeof action === 'string' && action.trim()
          ? html`<button type="button" part="action" @keydown=${preventHeldPress} @click=${() => this.emit('lr-action', { action, item })}>${content}</button>`
          : html`<span class="item">${content}</span>`}
    </li>`;
  }

  private itemsMemo?: {
    source: readonly LyraTodoItem[];
    rows: readonly TodoRow[];
    remaining: number;
    hasIcons: boolean;
  };

  private resolvedItems(): { rows: readonly TodoRow[]; remaining: number } {
    const source = Array.isArray(this.items) ? this.items : [];
    const memo = this.itemsMemo;
    if (memo && memo.source === source) return memo;
    const items = (source as readonly LyraTodoItem[])
      .filter(item => item && typeof item.text === 'string' && item.text.trim());
    const keys = rowKeys(items);
    const rows = items.map((item, index) => ({ item, key: keys[index]! }))
      .sort(({ item: a }, { item: b }) => Number(a.done === true) - Number(b.done === true)
        || priority[severityOf(a)] - priority[severityOf(b)]);
    let remaining = 0;
    let hasIcons = false;
    for (const item of items) {
      if (item.done !== true) remaining += 1;
      hasIcons ||= hasIcon(item);
    }
    this.itemsMemo = { source, rows, remaining, hasIcons };
    return this.itemsMemo;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  /** Moving a row drops the focus of its action. Only a keyboard user is scrolled along with it. */
  protected override update(changed: PropertyValues): void {
    const focused = shadowFocusTarget(this) as HTMLElement | null;
    const byKeyboard = focused?.matches(':focus-visible') === true;
    const retainsFocus = captureFocusContinuity(this);
    super.update(changed);
    if (focused?.isConnected && shadowFocusTarget(this) !== focused && retainsFocus()) {
      focused.focus({ preventScroll: !byKeyboard });
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.itemsMemo?.hasIcons) ensureLazyChildren(this, 'todo-list');
  }

  /** The native toggle also follows an assigned `open`; only a differing state is the user's. */
  private onToggle = (event: Event): void => {
    const expanded = (event.currentTarget as HTMLDetailsElement).open;
    if (expanded === this.open) return;
    this.open = expanded;
    this.emit('lr-toggle', { expanded });
  };

  override render() {
    const { rows, remaining } = this.resolvedItems();
    const truncation = publicCollectionTruncation(this, 'items');
    const limit = truncation ? html`<p part="limit">${this.localize('treeLimit', undefined, {
      count: this.formatLocaleNumber(truncation.retained),
    })}</p>` : nothing;
    if (rows.length === 0) {
      return html`<div part="base"><div part="empty"><slot name="empty">${this.localize('todoListEmpty')}</slot></div></div>${limit}`;
    }
    const summary = this.localize('todoListSummary', undefined, {
      remaining: this.formatLocaleNumber(remaining),
      total: this.formatLocaleNumber(rows.length),
    });
    // The host name labels the disclosure group, so the control keeps its visible counts as its name.
    return html`<details part="base" .open=${liveBooleanProperty(this.open)} aria-label=${ifDefined(normalizeLabel(hostAriaLabel(this)))}
      @toggle=${this.onToggle}>
      <summary part="summary">${summary}</summary>
      <ol part="list" role="list">${repeat(rows, row => row.key, ({ item }) => this.renderItem(item))}</ol>
    </details>${limit}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-todo-list': LyraTodoList;
  }
}
