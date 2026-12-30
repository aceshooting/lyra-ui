import { html, nothing, type PropertyValues } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { bdi } from '../../../internal/bidi.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { renderItemLimit } from '../../../internal/item-limit-notice.js';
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
  readonly key: number;
}

const priority = { urgent: 0, normal: 1, info: 2 };

function severityOf(item: LyraTodoItem): LyraTodoSeverity {
  return item.severity === 'urgent' || item.severity === 'info' ? item.severity : 'normal';
}

/** A blank icon name or path draws nothing, so it renders no icon at all. */
function iconText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

const commandOf = (item: LyraTodoItem): string => String(item.action ?? item.href ?? item.text);

/** What two rows can have in common, from everything they say down to their command and text. */
const LIKENESS: readonly ((item: LyraTodoItem) => string)[] = [
  item => JSON.stringify(Object.entries(item).map(([name, value]) => [name, typeof value === 'object' ? '' : String(value)])),
  item => JSON.stringify([commandOf(item), item.text, item.count]),
  item => JSON.stringify([commandOf(item), item.text]),
];

/** Whether both say the same, by a look that is far cheaper than the texts of {@link LIKENESS}. */
function saysTheSame(a: LyraTodoItem, b: LyraTodoItem): boolean {
  const names = Object.keys(a) as (keyof LyraTodoItem)[];
  const others = Object.keys(b);
  return names.length === others.length && names.every((name, index) => name === others[index]
    && (a[name] === b[name] || (typeof a[name] === 'object' && typeof b[name] === 'object')));
}

/** The commands that only one of the items has. */
function soleCommands(items: readonly LyraTodoItem[]): ReadonlySet<string> {
  const sole = new Set<string>();
  const seen = new Set<string>();
  for (const command of items.map(commandOf)) {
    if (seen.has(command)) sole.delete(command);
    else sole.add(command);
    seen.add(command);
  }
  return sole;
}

/** Gives each item the row that showed it before, so that its button keeps the focus and a press begun
 *  on it. The most alike go first. An item with a command of its own may change its text. */
function keyRows(items: readonly LyraTodoItem[], previous: readonly TodoRow[], nextKey: () => number): readonly TodoRow[] {
  const keys = new Array<number | undefined>(items.length);
  // Rows alike pair up in their order, so what is unchanged from the start keeps its rows at once.
  let same = 0;
  while (same < items.length && same < previous.length && saysTheSame(items[same]!, previous[same]!.item)) {
    keys[same] = previous[same]!.key;
    same += 1;
  }
  let left = previous.slice(same);
  const match = (likeness: (item: LyraTodoItem) => string, mayMatch: (text: string) => boolean): void => {
    if (left.length === 0) return;
    const rows = new Map<string, TodoRow[]>();
    for (const row of left) {
      const text = likeness(row.item);
      const alike = rows.get(text);
      if (alike) alike.push(row);
      else rows.set(text, [row]);
    }
    const used = new Map<string, number>();
    const taken = new Set<TodoRow>();
    for (const [index, item] of items.entries()) {
      if (keys[index] !== undefined) continue;
      const text = likeness(item);
      const position = used.get(text) ?? 0;
      const row = rows.get(text)?.[position];
      if (!row || !mayMatch(text)) continue;
      used.set(text, position + 1);
      taken.add(row);
      keys[index] = row.key;
    }
    left = left.filter(row => !taken.has(row));
  };
  for (const likeness of LIKENESS) match(likeness, () => true);
  if (left.length > 0) {
    const [before, after] = [soleCommands(previous.map(row => row.item)), soleCommands(items)];
    match(commandOf, command => before.has(command) && after.has(command));
  }
  return items.map((item, index) => ({ item, key: keys[index] ?? nextKey() }));
}

/** Whether one item before and one after an update must be the same: all it says, its command and text,
 *  or its command alone occur once in both. */
function isCertain(item: LyraTodoItem, lists: readonly (readonly LyraTodoItem[])[]): boolean {
  return [LIKENESS[0]!, LIKENESS[2]!, commandOf].some(likeness => {
    const text = likeness(item);
    return lists.every(list => list.filter(other => likeness(other) === text).length === 1);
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

  constructor() {
    super();
    repairControlFocusOnUpdate(this, () => [this.renderRoot.querySelector<HTMLElement>('summary'), this.renderRoot.querySelector<HTMLElement>('[part="base"]')], { nearest: true });
  }

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);
  static override styles = [LyraElement.styles, styles];

  /** Assign an array of items. Blank labels and invalid records are skipped. */
  @property({ attribute: false }) items: readonly LyraTodoItem[] = [];

  /** Whether the disclosure is open. */
  @property({ type: Boolean, reflect: true }) open = false;

  /** The row where a press began, or `null` once an update left open which item it meant. */
  private pressedKey: number | null | undefined;

  private onActionKeyDown(event: KeyboardEvent, key: number): void {
    preventHeldPress(event);
    if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) this.pressedKey = key;
  }

  private runAction(action: string, item: LyraTodoItem): void {
    const dropped = this.pressedKey === null;
    this.pressedKey = undefined;
    if (!dropped) this.emit('lr-action', { action, item });
  }

  private renderItem({ item, key }: TodoRow) {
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
          ? html`<button type="button" part="action" @pointerdown=${() => { this.pressedKey = key; }}
            @keydown=${(event: KeyboardEvent) => this.onActionKeyDown(event, key)} @click=${() => this.runAction(action, item)}>${content}</button>`
          : html`<span class="item">${content}</span>`}
    </li>`;
  }

  private lastKey = 0;
  private itemsMemo?: {
    source: readonly LyraTodoItem[];
    /** In the order of the caller, then in the order shown. */
    keyed: readonly TodoRow[];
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
    const keyed = keyRows(items, memo?.keyed ?? [], () => ++this.lastKey);
    const pressed = keyed.find(row => row.key === this.pressedKey);
    if (pressed && memo && !isCertain(pressed.item, [items, memo.keyed.map(row => row.item)])) this.pressedKey = null;
    const rows = [...keyed]
      .sort(({ item: a }, { item: b }) => Number(a.done === true) - Number(b.done === true)
        || priority[severityOf(a)] - priority[severityOf(b)]);
    let remaining = 0;
    let hasIcons = false;
    for (const item of items) {
      if (item.done !== true) remaining += 1;
      hasIcons ||= hasIcon(item);
    }
    this.itemsMemo = { source, keyed, rows, remaining, hasIcons };
    return this.itemsMemo;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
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
    const limit = renderItemLimit(this, publicCollectionTruncation(this, 'items')?.retained);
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
      <summary part="summary">${bdi(summary)}</summary>
      <ol part="list" role="list">${repeat(rows, row => row.key, row => this.renderItem(row))}</ol>
    </details>${limit}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-todo-list': LyraTodoList;
  }
}
