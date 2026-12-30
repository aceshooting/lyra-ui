import { html, nothing } from 'lit';
import { OwnedIntersectionObserver } from '../../../internal/owned-observer.js';
import { minusIcon, plusIcon } from '../../../internal/icons.js';
import type { OpenapiViewContext } from './openapi-context.js';
import { operationKey, stringField, type Operation } from './openapi-reference.js';

export type OperationGroup = readonly [group: string, items: readonly Operation[]];

export interface NavigationModel {
  readonly groups: readonly OperationGroup[];
  readonly activeTag: string;
  readonly activeOperation: string;
  /** Whether the list is disclosed in a narrow container; a wide one always shows it. */
  readonly open: boolean;
  readonly expanded: (group: string) => boolean;
  readonly onToggleList: () => void;
  readonly onToggleGroup: (group: string) => void;
  readonly onTag: (group: string) => void;
  readonly onOperation: (key: string, group: string) => void;
}

/** Tags with their operations, preceded by the disclosure a narrow container shows instead. */
export function renderNavigation(context: OpenapiViewContext, model: NavigationModel) {
  const label = (group: string): string => group || context.localize('otherCategory');
  return html`<nav part="navigation" aria-label=${context.localize('navigation')}>
    <button type="button" part="navigation-toggle" aria-expanded=${String(model.open)} aria-controls="navigation-list"
      @click=${model.onToggleList}><span>${context.localize('navigation')}</span> <span class="current">${label(model.activeTag)}</span></button>
    <div part="navigation-list" id="navigation-list" ?data-open=${model.open}>
      ${model.groups.map(([group, items], index) => {
        const expanded = model.expanded(group);
        return html`<div class="nav-row"><button type="button" part="nav-item"
            aria-current=${group === model.activeTag ? 'true' : nothing}
            @click=${() => model.onTag(group)}>${label(group)}</button><button type="button" part="nav-toggle"
            aria-expanded=${String(expanded)} aria-controls=${expanded ? `navigation-group-${index}` : nothing}
            aria-label=${context.localize('openapiViewerTagOperations', undefined, { tag: label(group) })}
            @click=${() => model.onToggleGroup(group)}><span aria-hidden="true">${expanded ? minusIcon() : plusIcon()}</span></button></div>
          ${expanded ? html`<ul id=${`navigation-group-${index}`}>${items.map(item => {
            const key = operationKey(item);
            return html`<li><button type="button" part="nav-operation" aria-current=${key === model.activeOperation ? 'true' : nothing}
              @click=${() => model.onOperation(key, group)}><code>${item.method}</code> ${stringField(item.operation['summary']) || html`<code>${item.path}</code>`}</button></li>`;
          })}</ul>` : nothing}`;
      })}
    </div>
  </nav>`;
}

/** Scrolls the list, and nothing outside it, until its innermost current entry is visible. */
export function revealCurrentEntry(root: ParentNode): void {
  const list = root.querySelector<HTMLElement>('[part="navigation-list"]');
  const current = [...list?.querySelectorAll<HTMLElement>('[aria-current]') ?? []].at(-1);
  if (!list || !current) return;
  const box = list.getBoundingClientRect();
  const entry = current.getBoundingClientRect();
  if (entry.top < box.top) list.scrollTop -= box.top - entry.top;
  else if (entry.bottom > box.bottom) list.scrollTop += Math.min(entry.bottom - box.bottom, entry.top - box.top);
}

/** How long a requested entry may take to scroll into view before scrolling decides again. */
const PIN_TIMEOUT_MS = 2000;

/**
 * Reports the first tag heading or operation in view. Intersections cover every scroller around the
 * viewer, the page or an application's own, without listening to any of them.
 */
export class OperationScrollSpy {
  private observer: OwnedIntersectionObserver | undefined;
  private entries: readonly Element[] = [];
  private readonly visible = new Set<Element>();
  private pinned: { readonly target: Element; readonly until: number; seen: boolean } | undefined;

  constructor(private readonly host: HTMLElement, private readonly onActive: (entry: Element) => void) {}

  /** Observes exactly `entries`, given in document order. */
  observe(entries: readonly Element[]): void {
    if (entries.length === this.entries.length && entries.every((entry, index) => entry === this.entries[index])) return;
    const next = new Set(entries);
    for (const entry of this.entries) {
      if (next.has(entry)) continue;
      this.observer?.unobserve(entry);
      this.visible.delete(entry);
    }
    const known = new Set(this.entries);
    this.entries = entries;
    if (!entries.length) {
      this.clear();
      return;
    }
    this.observer ??= new OwnedIntersectionObserver(this.host, records => this.read(records), { rootMargin: this.margin(entries[0]!) });
    for (const entry of entries) if (!known.has(entry)) this.observer.observe(entry);
  }

  /** Keeps `target` active until it has scrolled into view and out again. */
  pin(target: Element): void {
    this.pinned = { target, until: performance.now() + PIN_TIMEOUT_MS, seen: this.visible.has(target) };
  }

  resume(): void {
    this.observer?.resume();
  }

  disconnect(): void {
    this.observer?.disconnect();
  }

  clear(): void {
    this.observer?.clear();
    this.observer = undefined;
    this.entries = [];
    this.visible.clear();
    this.pinned = undefined;
  }

  /** Leaves out the strip a fixed page header covers, which is where a jump stops too. */
  private margin(entry: Element): string {
    const view = this.host.ownerDocument.defaultView;
    const inset = Number.parseFloat(view?.getComputedStyle(entry).scrollMarginTop ?? '');
    return `${-(Number.isFinite(inset) ? Math.max(0, Math.round(inset)) : 0) - 1}px 0px 0px 0px`;
  }

  private read(records: readonly IntersectionObserverEntry[]): void {
    for (const record of records) {
      if (record.isIntersecting) this.visible.add(record.target);
      else this.visible.delete(record.target);
    }
    const pinned = this.pinned;
    if (pinned) {
      if (this.visible.has(pinned.target)) {
        pinned.seen = true;
        return;
      }
      if (!pinned.seen && performance.now() < pinned.until) return;
      this.pinned = undefined;
    }
    const active = this.entries.find(entry => this.visible.has(entry));
    if (active) this.onActive(active);
  }
}
