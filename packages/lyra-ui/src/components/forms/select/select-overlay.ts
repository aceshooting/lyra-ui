import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { revealRow } from '../../../internal/reveal-row.js';
import type { LyraOption } from '../combobox/option.class.js';
import {
  computeVirtualScrollTopForEntry,
  type VirtualSelectProjection,
} from './select-catalog.js';

/** Writes each adornment's inline size as a private inset read by the `multiple` chip-row rules. */
export function measureSelectAdornmentInsets(renderRoot: ParentNode): void {
  const control = renderRoot.querySelector<HTMLElement>('.control');
  if (!control) return;
  for (const name of ['start', 'end'] as const) {
    const node = renderRoot.querySelector<HTMLElement>(`[part="${name}"]`);
    const size = node && !node.hidden ? layoutAxisExtent(node, 'width').size : 0;
    const gap = 'var(--lr-select-gap, var(--_lr-select-gap))';
    control.style.setProperty(
      `--_lr-select-${name}-inset`,
      size > 0 ? `calc(${size}px + ${gap}${name === 'end' ? ` + ${gap}` : ''})` : '0px',
    );
  }
}

/** Measures the virtualized listbox viewport height and rendered option row height. */
export function measureVirtualListboxGeometry(
  listbox: HTMLElement | null,
  currentViewportHeight: number,
  currentRowHeight: number,
): { readonly viewportHeight: number; readonly rowHeight: number } {
  if (!listbox) {
    return { viewportHeight: currentViewportHeight, rowHeight: currentRowHeight };
  }
  const clientHeight = listbox.clientHeight;
  const firstRow = listbox.querySelector<HTMLElement>('[part="option"]');
  const measuredRow = firstRow ? firstRow.offsetHeight : 0;
  return {
    viewportHeight: clientHeight > 0 ? clientHeight : currentViewportHeight,
    rowHeight: measuredRow > 0 ? measuredRow : currentRowHeight,
  };
}

/** Reveals the currently active option inside the listbox without scrolling page ancestors.
 *  In virtualized mode, computes and applies the required `scrollTop` when the row is outside
 *  the mounted window, returning the updated `scrollTop` if changed. */
export function revealSelectActiveOption(params: {
  readonly listbox: HTMLElement | null;
  readonly activeId: string | null;
  readonly virtualize: boolean;
  readonly activeOption: LyraOption | undefined;
  readonly projection: VirtualSelectProjection | undefined;
  readonly viewportHeight: number;
  readonly rowHeight: number;
}): number | null {
  const { listbox, activeId, virtualize, activeOption, projection, viewportHeight, rowHeight } = params;
  if (!listbox) return null;
  if (virtualize && activeOption && projection) {
    const entryIndex = projection.optionEntryIndex.get(activeOption);
    if (entryIndex !== undefined) {
      const nextScroll = computeVirtualScrollTopForEntry(
        entryIndex,
        listbox.scrollTop,
        viewportHeight,
        rowHeight,
      );
      if (nextScroll !== null) {
        listbox.scrollTop = nextScroll;
        return listbox.scrollTop;
      }
    }
  }
  const row = listbox.querySelector<HTMLElement>('[part="option"][data-active]');
  if (row && activeId && row.id === activeId) revealRow(listbox, row);
  return null;
}

/** Callbacks and live state required to dispatch trigger keyboard navigation on `<lr-select>`. */
export interface SelectKeyDownContext {
  readonly open: boolean;
  readonly multiple: boolean;
  readonly hasVisibleSelection: boolean;
  readonly activeIndex: number;
  readonly onlyOption: LyraOption | undefined;
  readonly navigable: LyraOption[];
  readonly canEscapeClose: boolean;
  readonly acceptsTypeAhead: (event: KeyboardEvent) => boolean;
  readonly selectOption: (option: LyraOption) => void;
  readonly show: () => void;
  readonly hide: () => void;
  readonly setActiveIndex: (next: number, navigable: LyraOption[]) => void;
  readonly removeLastSelection: () => void;
  readonly typeAhead: (key: string) => void;
}

/** Handles keyboard interaction on `<lr-select>`'s trigger button. */
export function handleSelectTriggerKeyDown(
  event: KeyboardEvent,
  ctx: SelectKeyDownContext,
): void {
  if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
  const move = (): number | null =>
    resolveListMove(event, {
      count: ctx.navigable.length,
      current: ctx.activeIndex,
      orientation: 'vertical',
      wrap: false,
      clamp: true,
      backwardFromMissing: 'first',
    });

  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      event.preventDefault();
      if (ctx.onlyOption) {
        ctx.selectOption(ctx.onlyOption);
        return;
      }
      if (!ctx.open) {
        ctx.show();
        return;
      }
      ctx.setActiveIndex(move() ?? -1, ctx.navigable);
      break;
    case 'Enter':
    case ' ':
      if (ctx.open) {
        event.preventDefault();
        const active = ctx.navigable[ctx.activeIndex];
        if (ctx.activeIndex >= 0 && active) ctx.selectOption(active);
        else ctx.hide();
      }
      break;
    case 'Escape':
      if (ctx.open && ctx.canEscapeClose) {
        event.preventDefault();
        ctx.hide();
      }
      break;
    case 'Home':
    case 'End':
      if (ctx.open) {
        event.preventDefault();
        ctx.setActiveIndex(move() ?? -1, ctx.navigable);
      }
      break;
    case 'Backspace':
    case 'Delete':
      if (ctx.multiple && ctx.hasVisibleSelection) {
        event.preventDefault();
        ctx.removeLastSelection();
      }
      break;
    default:
      if (ctx.acceptsTypeAhead(event)) {
        event.preventDefault();
        ctx.typeAhead(event.key);
      }
      break;
  }
}
