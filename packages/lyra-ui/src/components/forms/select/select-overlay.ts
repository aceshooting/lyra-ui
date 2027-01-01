import type { Placement } from '@floating-ui/dom';
import type { AdornmentInsetConfig } from '../../../internal/adornment-insets.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { positionIndex } from '../../../internal/keyed-index.js';
import {
  isCatalogOptionAvailableWithinOwner,
  isCatalogOwnerInertOrHidden,
  resolveListMove,
} from '../../../internal/list-navigation.js';
import { isRepeatedActivationKey, preventHeldPress, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { revealRow } from '../../../internal/reveal-row.js';
import type { LyraOption } from '../combobox/option.class.js';
import {
  computeVirtualScrollTopForEntry,
  type VirtualSelectProjection,
} from './select-catalog.js';

/** An invalid placement resolves to the declared default. */
export const SELECT_PLACEMENT = literalSetConverter<Placement>([
  'top', 'top-start', 'top-end', 'right', 'right-start', 'right-end',
  'bottom', 'bottom-start', 'bottom-end', 'left', 'left-start', 'left-end',
], 'bottom');

/** Inset token config for `<lr-select>`'s `multiple` chip-row adornment offsets. */
export const SELECT_ADORNMENT_INSET_CONFIG: AdornmentInsetConfig = Object.freeze({
  propertyPrefix: '--_lr-select',
  gapValue: 'var(--lr-select-gap, var(--_lr-select-gap))',
  extraEndGap: true,
});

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
  readonly virtualize: boolean;
  readonly hasVisibleSelection: boolean;
  readonly activeIndex: number;
  readonly activeOption: LyraOption | undefined;
  readonly owner: Element;
  readonly listboxOptions: readonly LyraOption[];
  readonly onlyOption: LyraOption | undefined;
  readonly getNavigable: () => LyraOption[];
  readonly canEscapeClose: boolean;
  readonly acceptsTypeAhead: (event: KeyboardEvent) => boolean;
  readonly selectOption: (option: LyraOption) => void;
  readonly show: () => void;
  readonly hide: () => void;
  readonly setActiveIndex: (next: number, navigable: LyraOption[]) => void;
  readonly setVirtualActive: (rawIndex: number, option: LyraOption | undefined) => void;
  readonly removeLastSelection: () => void;
  readonly typeAhead: (key: string) => void;
}

/** Resolves the next available virtualized option without scanning the full catalog. */
function moveVirtualSelection(event: KeyboardEvent, ctx: SelectKeyDownContext): void {
  const options = ctx.listboxOptions;
  if (options.length === 0 || isCatalogOwnerInertOrHidden(ctx.owner)) {
    ctx.setVirtualActive(-1, undefined);
    return;
  }
  const current = ctx.activeOption ? (positionIndex(options).get(ctx.activeOption) ?? -1) : -1;
  const nextRaw = resolveListMove(event, {
    count: options.length,
    current,
    orientation: 'vertical',
    wrap: false,
    clamp: true,
    backwardFromMissing: 'first',
    isAvailable: (index) => isCatalogOptionAvailableWithinOwner(options[index]!, ctx.owner),
  });
  if (nextRaw === null) ctx.setVirtualActive(-1, undefined);
  else ctx.setVirtualActive(nextRaw, options[nextRaw]);
}

/** Handles keyboard interaction on `<lr-select>`'s trigger button. */
export function handleSelectTriggerKeyDown(
  event: KeyboardEvent,
  ctx: SelectKeyDownContext,
): void {
  if (shouldIgnoreNavigationKey(event)) return;
  // One press opens the native trigger or activates a row, never both.
  preventHeldPress(event);
  if (event.defaultPrevented) return;
  const move = (navigable: LyraOption[]): number | null =>
    resolveListMove(event, {
      count: navigable.length,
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
        if (!isRepeatedActivationKey(event)) ctx.selectOption(ctx.onlyOption);
        return;
      }
      if (!ctx.open) {
        ctx.show();
        return;
      }
      if (ctx.virtualize) {
        moveVirtualSelection(event, ctx);
        return;
      }
      {
        const navigable = ctx.getNavigable();
        ctx.setActiveIndex(move(navigable) ?? -1, navigable);
      }
      break;
    case 'Enter':
    case ' ':
      if (ctx.open) {
        event.preventDefault();
        if (ctx.virtualize) {
          const active = ctx.activeOption;
          if (
            active &&
            positionIndex(ctx.listboxOptions).has(active) &&
            !isCatalogOwnerInertOrHidden(ctx.owner) &&
            isCatalogOptionAvailableWithinOwner(active, ctx.owner)
          ) {
            ctx.selectOption(active);
          } else {
            ctx.hide();
          }
          break;
        }
        const navigable = ctx.getNavigable();
        const active = navigable[ctx.activeIndex];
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
        if (ctx.virtualize) {
          moveVirtualSelection(event, ctx);
          return;
        }
        const navigable = ctx.getNavigable();
        ctx.setActiveIndex(move(navigable) ?? -1, navigable);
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
