import { html, nothing, type PropertyValues } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { property } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { safeActionLinkHref } from '../../../internal/safe-url.js';
import { styles } from './todo-list.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_todoListEmpty, LYRA_DEFAULT_todoListInfo, LYRA_DEFAULT_todoListNormal, LYRA_DEFAULT_todoListSummary, LYRA_DEFAULT_todoListUrgent } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_stepperStateCompleted } from '../../../internal/default-strings/shared.generated.js';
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
}

const priority = { urgent: 0, normal: 1, info: 2 };

function severityOf(item: LyraTodoItem): LyraTodoSeverity {
  return item.severity === 'urgent' || item.severity === 'info' ? item.severity : 'normal';
}

/**
 * A disclosure listing actionable items in priority order, with completed items last.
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
 * @csspart empty - The empty state.
 * @event lr-action - The user activated an application command. Detail contains the action and item.
 * @status experimental
 * @since 33.9.0
 */
export class LyraTodoList extends LyraElement<LyraTodoListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    stepperStateCompleted: LYRA_DEFAULT_stepperStateCompleted,
    todoListEmpty: LYRA_DEFAULT_todoListEmpty,
    todoListInfo: LYRA_DEFAULT_todoListInfo,
    todoListNormal: LYRA_DEFAULT_todoListNormal,
    todoListSummary: LYRA_DEFAULT_todoListSummary,
    todoListUrgent: LYRA_DEFAULT_todoListUrgent,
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
      ${typeof item.icon === 'string' || typeof item.iconPath === 'string' ? html`<lr-icon
        aria-hidden="true" name=${ifDefined(typeof item.icon === 'string' ? item.icon : undefined)}
        path=${ifDefined(typeof item.iconPath === 'string' ? item.iconPath : undefined)}></lr-icon>` : nothing}
      <bdi part="text">${item.text}</bdi>
      <span part="severity">${severityLabel}</span>
      ${Number.isSafeInteger(item.count) && typeof item.count === 'number' && item.count >= 0 ? html`<bdi part="count">${this.formatLocaleNumber(item.count)}</bdi>` : nothing}
      ${item.done === true ? html`<span>${this.localize('stepperStateCompleted')}</span>` : nothing}`;
    const href = safeActionLinkHref(item.href);
    const action = item.action;
    return html`<li part="row" data-severity=${severity}>
      ${href ? html`<a part="action" href=${href}>${content}</a>`
        : item.href === undefined && typeof action === 'string' && action.trim()
          ? html`<button type="button" part="action" @click=${() => this.emit('lr-action', { action, item })}>${content}</button>`
          : html`<span class="item">${content}</span>`}
    </li>`;
  }

  private itemsMemo?: {
    source: readonly LyraTodoItem[];
    items: readonly LyraTodoItem[];
    remaining: number;
  };

  private resolvedItems(): { items: readonly LyraTodoItem[]; remaining: number } {
    const source = Array.isArray(this.items) ? this.items : [];
    const memo = this.itemsMemo;
    if (memo && memo.source === source) return memo;
    const items = (source as readonly LyraTodoItem[])
      .filter(item => item && typeof item.text === 'string' && item.text.trim())
      .sort((a, b) => Number(a.done === true) - Number(b.done === true)
        || priority[severityOf(a)] - priority[severityOf(b)]);
    let remaining = 0;
    for (const item of items) if (item.done !== true) remaining += 1;
    this.itemsMemo = { source, items, remaining };
    return this.itemsMemo;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'todo-list');
  }

  override render() {
    const { items, remaining } = this.resolvedItems();
    if (items.length === 0) {
      return html`<div part="base"><div part="empty"><slot name="empty">${this.localize('todoListEmpty')}</slot></div></div>`;
    }
    const summary = this.localize('todoListSummary', undefined, {
      remaining: this.formatLocaleNumber(remaining),
      total: this.formatLocaleNumber(items.length),
    });
    return html`<details part="base" ?open=${this.open}
      @toggle=${(event: Event) => { this.open = (event.currentTarget as HTMLDetailsElement).open; }}>
      <summary part="summary" aria-label=${ifDefined(hostAriaLabel(this) ?? undefined)}>${summary}</summary>
      <ol part="list" role="list">${items.map(item => this.renderItem(item))}</ol>
    </details>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-todo-list': LyraTodoList;
  }
}
