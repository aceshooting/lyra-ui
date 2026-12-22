import {
  firstInteractiveCalendarCell, firstInteractiveMatrixCell,
  nextInteractiveCalendarCell, nextInteractiveMatrixCell,
} from './heatmap-grid-navigation.js';
import type { PropertyValues } from 'lit';
import { isRepeatedActivationKey } from '../../../internal/list-navigation.js';
import { captureFocusContinuity, mayRestoreHostFocus } from '../../../internal/active-element.js';
import { MAX_ACCESSIBLE_HEATMAP_CELLS } from './heatmap-limits.js';
import { ARROW_KEYS, ignoresGridKey, GRID_KEYS } from './heatmap-config.js';
import type { CellPos } from './heatmap-model.js';
import { cellKey, cellIdentity, samePos, type HeatmapCells } from './heatmap-cells.js';
import type { HeatmapLayout } from './heatmap-layout.js';
import type { HeatmapSelection } from './heatmap-selection.js';

interface FocusHost extends HTMLElement {
  readonly accessibleCells: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
}

interface FocusSnapshot {
  identity: string | undefined;
  index: number;
}

interface FocusActions {
  focused: CellPos | null;
  setLiveText(text: string): void;
  text(pos: CellPos): string;
  announce(pos: CellPos, selected?: boolean): void;
  afterUpdate(callback: () => void, key: string): void;
}

/** Keyboard navigation, roving tab stop and focus continuity across grid changes. */
export class HeatmapFocus {
  constructor(
    private readonly host: FocusHost,
    private readonly cells: HeatmapCells,
    private readonly layout: HeatmapLayout,
    private readonly selection: HeatmapSelection,
    private readonly actions: FocusActions,
  ) {}

  private pending: CellPos | 'base' | 'canvas' | undefined;
  private origin: Element | undefined;
  private restoring = false;
  private generation = 0;
  /** The accessible-focus restore waiting for its after-update turn (see `updated()`). */
  private queued?: { pending: CellPos | 'base' | 'canvas'; origin: Element | undefined; generation: number };

  /** Home/End target: first/last interactive cell of the focused row, or of the grid with Ctrl/Meta. */
  private edgeCell(e: KeyboardEvent): CellPos | null {
    if (e.key !== 'Home' && e.key !== 'End') return null;
    const row = this.actions.focused && !(e.ctrlKey || e.metaKey) ? this.selection.coordinates(this.actions.focused).row : undefined;
    const cells = this.cells.positions();
    const step = e.key === 'Home' ? 1 : -1;
    for (let i = step === 1 ? 0 : cells.length - 1; i >= 0 && i < cells.length; i += step) {
      const pos = cells[i]!;
      if (row === undefined || this.selection.coordinates(pos).row === row) return pos;
    }
    return null;
  }

  onKeyDown = (e: KeyboardEvent): void => {
    if (this.selection.keyDown(e, this.actions.focused)) return;
    if (ignoresGridKey(e)) return;
    this.navigateGridKey(e);
  };

  /** Moves the focused cell for a grid key the caller already admitted (and may have claimed). */
  private navigateGridKey(e: KeyboardEvent): void {
    const previous = this.actions.focused;
    const edge = this.edgeCell(e);
    if (edge) {
      e.preventDefault();
      this.actions.focused = edge;
      this.layout.scrollCellIntoView(edge);
    } else this.moveOrActivate(e);
    // Announce only after extending a keyboard range. Its proposed keys are authoritative
    // until the controlled selectedCells property catches up.
    if ((edge || ARROW_KEYS.has(e.key)) && this.actions.focused) {
      const proposedKeys = this.selection.extend(previous, this.actions.focused, e.shiftKey);
      this.actions.announce(
        this.actions.focused,
        proposedKeys?.has(cellKey(this.actions.focused))
      );
    }
  }

  private moveOrActivate(e: KeyboardEvent): void {
    const calendar = this.cells.mode === 'calendar';
    const rows = calendar ? 7 : this.cells.matrix.rowLabels.length;
    const cols = calendar ? this.cells.calendar.weekCount : this.cells.matrix.colLabels.length;
    if (rows === 0 || cols === 0) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (this.actions.focused && !isRepeatedActivationKey(e)) this.selection.emitCellClick(this.actions.focused, 'keyboard');
      return;
    }
    if (!ARROW_KEYS.has(e.key)) return;
    e.preventDefault();
    // policy-allow(rtl-arrow-keys): both heatmap grids pin column/week zero at the physical left
    // (`direction: ltr` on [part='cells']), so horizontal arrows stay physical under RTL.
    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    const focused = this.actions.focused;
    const { interactive, calendarPos } = this.cells;
    if (calendar) {
      const next = focused && 'week' in focused
        ? nextInteractiveCalendarCell(focused.week, focused.weekday, dx, dy, cols, calendarPos, interactive)
        : firstInteractiveCalendarCell(cols, calendarPos, interactive);
      if (next) this.actions.focused = next;
    } else {
      const next = focused && 'row' in focused
        ? nextInteractiveMatrixCell(focused.row, focused.col, dy, dx, rows, cols, interactive)
        : firstInteractiveMatrixCell(rows, cols, interactive);
      if (!next) return;
      this.actions.focused = next;
      this.layout.scrollCellIntoView(next);
    }
  }

  /** Moves focus to `pos`'s cell button once the window that contains it has rendered -- unless
   *  the host disconnected, a later key press moved the cursor on, or focus left for another
   *  destination in the meantime. */
  focusCell(pos: CellPos | null): void {
    if (!pos) return;
    const generation = this.generation;
    const retainsFocus = captureFocusContinuity(this.host);
    void this.host.updateComplete.then(() => {
      if (
        generation !== this.generation ||
        !this.host.isConnected ||
        !samePos(this.actions.focused, pos) ||
        !retainsFocus()
      )
        return;
      this.host.shadowRoot
        ?.querySelector<HTMLButtonElement>(`[part="cell"][data-cell-key="${cellKey(pos)}"]`)
        ?.focus();
    });
  }

  onCellFocus = (e: FocusEvent): void => {
    if (this.restoring) return;
    const key = (e.currentTarget as HTMLElement).dataset['cellKey'];
    const pos = key ? this.cells.atKey(key) : null;
    if (!pos) return;
    if (!samePos(pos, this.actions.focused)) this.selection.anchorAt(pos);
    this.actions.focused = pos;
    this.actions.announce(pos);
  };

  onCellClick = (e: MouseEvent): void => {
    if (this.selection.consumeClick(e)) return;
    const key = (e.currentTarget as HTMLElement).dataset['cellKey'];
    const pos = key ? this.cells.atKey(key) : null;
    if (!pos) return;
    this.actions.focused = pos;
    this.actions.announce(pos);
    this.selection.emitCellClick(pos, e.detail === 0 ? 'keyboard' : 'pointer');
  };

  onCellKeyDown = (e: KeyboardEvent): void => {
    const key = (e.currentTarget as HTMLElement).dataset['cellKey'];
    const pos = key ? this.cells.atKey(key) : null;
    if (!pos) return;
    if (this.selection.keyDown(e, pos)) return;
    if (!GRID_KEYS.has(e.key) || ignoresGridKey(e)) return;
    e.preventDefault();
    this.actions.focused = pos;
    this.navigateGridKey(e);
    this.focusCell(this.actions.focused);
  };

  windowStart(): number {
    if (!this.host.accessibleCells) return 0;
    const { positions, byKey } = this.cells.index();
    const focusIndex = this.actions.focused ? byKey.get(cellKey(this.actions.focused)) ?? 0 : 0;
    return Math.max(0, Math.min(Math.max(0, positions.length - MAX_ACCESSIBLE_HEATMAP_CELLS), focusIndex - Math.floor(MAX_ACCESSIBLE_HEATMAP_CELLS / 2)));
  }

  syncTabStop(): void {
    if (!this.host.accessibleCells) return;
    const target = this.actions.focused ?? this.cells.positions()[0];
    const key = target ? cellKey(target) : undefined;
    const previous = this.host.renderRoot.querySelector<HTMLElement>('[part="cell"][tabindex="0"]');
    if (previous?.dataset['cellKey'] === key) return;
    previous?.setAttribute('tabindex', '-1');
    if (key) this.host.renderRoot.querySelector<HTMLElement>(`[data-cell-key="${key}"]`)?.setAttribute('tabindex', '0');
  }

  disconnect(): void {
    this.generation++;
    this.pending = undefined;
    this.origin = undefined;
    this.queued = undefined;
    this.restoring = false;
  }

  restorePendingFocus(): void {
    const pending = this.pending;
    if (pending === undefined) return;
    this.pending = undefined;
    const origin = this.origin;
    this.origin = undefined;
    // One keyed callback per drain reads the newest restore target.
    this.queued = { pending, origin, generation: this.generation };
    this.actions.afterUpdate(() => {
      const queued = this.queued;
      this.queued = undefined;
      if (!queued) return;
      const { pending, origin, generation } = queued;
      try {
        if (generation !== this.generation || !this.host.isConnected)
          return;
        if (origin && !mayRestoreHostFocus(this.host, origin)) return;
        if (pending === 'base') {
          this.host.shadowRoot?.querySelector<HTMLElement>('[part="base"]')?.focus();
          return;
        }
        if (pending === 'canvas') {
          this.host.shadowRoot
            ?.querySelector<HTMLCanvasElement>('[part="canvas"]')
            ?.focus();
          return;
        }
        const identity = cellIdentity(pending);
        const target = [
          ...(this.host.shadowRoot?.querySelectorAll<HTMLButtonElement>(
            '[part="cell"]'
          ) ?? []),
        ].find((candidate) => candidate.dataset['cellIdentity'] === identity);
        target?.focus();
      } finally {
        this.restoring = false;
      }
    }, 'heatmap-accessible-focus');
  }

  snapshot(
    changed: boolean,
    activeRenderedControl: HTMLElement | null,
    activeAccessibleCell: HTMLElement | null,
  ): FocusSnapshot | undefined {
    // Until restoration runs, a reused button's dataset can already describe a different cell.
    // Trust the queued target.
    if (!changed) return undefined;
    const queuedTarget = this.queued?.pending;
    const queuedCell = typeof queuedTarget === 'object' ? queuedTarget : undefined;
    // Positions are resolved against the full grid index the overlay was rendered from, never the
    // button's index inside the bounded rendered window.
    const fullIndex = (key: string | undefined): number =>
      (key === undefined ? undefined : this.cells.accessibleIndex?.byKey.get(key)) ?? 0;
    if (queuedCell && (activeAccessibleCell || !activeRenderedControl)) {
      return { identity: cellIdentity(queuedCell), index: fullIndex(cellKey(queuedCell)) };
    }
    if (!activeAccessibleCell) return undefined;
    return { identity: activeAccessibleCell.dataset['cellIdentity'], index: fullIndex(activeAccessibleCell.dataset['cellKey']) };
  }

  private restore(target: CellPos | null, origin: Element | null): void {
    this.actions.focused = target;
    this.actions.setLiveText(target ? this.actions.text(target) : '');
    this.pending = target ?? 'base';
    this.origin = origin ?? this.queued?.origin;
    this.restoring = true;
    this.generation++;
  }

  reconcile(
    snapshot: FocusSnapshot | undefined,
    accessibleModeChanged: boolean,
    changed: PropertyValues,
    activeRenderedControl: HTMLElement | null,
    activeAccessibleCell: HTMLElement | null,
  ): void {
    if (snapshot) {
      const positions = this.cells.positions();
      const retained = snapshot.identity == null
        ? undefined
        : positions.find((pos) => cellIdentity(pos) === snapshot.identity);
      const target = retained ?? positions[Math.min(Math.max(snapshot.index, 0), positions.length - 1)] ?? null;
      this.restore(target, activeAccessibleCell);
    }
    if (accessibleModeChanged) {
      const previouslyAccessible = changed.get('accessibleCells') === true;
      if (
        previouslyAccessible &&
        !this.host.accessibleCells &&
        activeAccessibleCell
      ) {
        const key = activeAccessibleCell.dataset['cellKey'];
        const target = key ? this.cells.atKey(key) : null;
        if (target) {
          this.actions.focused = target;
          this.actions.setLiveText(this.actions.text(target));
        }
        this.pending = 'canvas';
        this.origin = activeAccessibleCell;
        this.restoring = true;
        this.generation++;
      } else if (
        !previouslyAccessible &&
        this.host.accessibleCells &&
        activeRenderedControl?.matches('[part="canvas"]')
      ) {
        const positions = this.cells.positions();
        const target = this.actions.focused
          ? positions.find((pos) => samePos(pos, this.actions.focused)) ??
            positions[0] ??
            null
          : positions[0] ?? null;
        this.restore(target, activeRenderedControl);
      }
    }
  }
}
