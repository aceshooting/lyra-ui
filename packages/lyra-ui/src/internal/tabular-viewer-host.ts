import type { ReactiveControllerHost } from 'lit';
import { parseCellRange, type ParsedCellRange } from './cell-range.js';
import { readOwnDataValue } from './data-descriptors.js';
import type { LyraAnchor } from './document-anchors.js';
import { isResourceLimitError } from './resource-loader.js';
import type { TabularInputLimits, TabularInputSnapshot } from './tabular-viewer-target.js';
import type { LyraSearchChangeDetail } from './text-viewer-target.js';
import { resolveViewerSourceError } from './viewer-failure-message.js';
import { ViewerSourceController, type ViewerSourceToken } from './viewer-source-controller.js';

/** Row count above which tabular viewers expose an indexed source instead of slicing row arrays. */
export const TABULAR_INDEXED_ROW_THRESHOLD = 10_000;

export interface TabularIndexedRows {
  readonly count: number;
  itemAt(index: number): unknown;
  keyAt(index: number): number;
  indexOfKey(key: string | number): number;
}

/** Tight-loop column-count scan avoiding per-row closures across 100k-row sheets. */
export function tabularMaxRowColumns(rows: readonly unknown[][]): number {
  let max = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const length = rows[index]!.length;
    if (length > max) max = length;
  }
  return max;
}

/** Wraps a large body slice (`rows[offset..]`) as an indexed virtual-list source without copying. */
export function createLargeTabularIndexedRows(
  rows: readonly unknown[],
  offset = 0,
): TabularIndexedRows | undefined {
  const bodyLength = Math.max(0, rows.length - offset);
  if (bodyLength <= TABULAR_INDEXED_ROW_THRESHOLD) return undefined;
  return Object.freeze({
    count: bodyLength,
    itemAt: (index: number) => rows[index + offset],
    keyAt: (index: number) => index,
    indexOfKey: (key: string | number) => (typeof key === 'number' ? key : -1),
  });
}

/** Stable module-level `<lr-virtual-list>.keyFunction` for indexed tabular body rows. */
export function tabularIndexKey(_item: unknown, index: number): number {
  return index;
}

/** Contains internal child lifecycle events (`lr-virtual-scroll`, `lr-tab-show`, etc.) inside a viewer. */
export const stopTabularInternalEvent = (event: Event): void => {
  event.stopPropagation();
};

/** Input property names currently superseded by a higher-precedence tabular input. */
export function supersededTabularInputs(
  dataSource: unknown,
  ownInput: unknown,
  ownInputKey: string,
): readonly string[] {
  if (dataSource !== undefined) return ['src', ownInputKey];
  if (ownInput !== undefined) return ['src'];
  return [];
}

/** Generation guard ensuring only the newest in-flight cell jump may mutate scroll/active state. */
export class TabularJumpTracker {
  private generation = 0;
  private searches = 0;
  private moving = 0;
  /** The `anchorMark()` of the newest search or step, its place in the order among anchor jumps. */
  mark = 0;
  /** Set while a query runs again for new content; it keeps the place of the original search. */
  replaying = false;

  /** Starts a search or step: the jump of an older one ends, whether or not this one finds a match. */
  beginSearch(mark: number): void {
    this.searches += 1;
    if (!this.replaying) this.mark = mark;
    this.replaying = false; // a search that a listener starts now is a new one
  }

  /** New content loads: a jump that moved the old content no longer outranks the query that runs again. */
  keepSearch(movedAnchor: number): void {
    this.mark = Math.max(this.mark, movedAnchor);
  }

  /**
   * Runs the jump of the newest search or step, unless a later anchor jump has `movedAnchor` already.
   * `go` asks `claim` right before the table moves: content assigned in the same task replaces the
   * match first, and must not cost an anchor its jump.
   */
  async moveForSearch(movedAnchor: number, claim: () => boolean, go: (wanted: () => boolean) => Promise<boolean>): Promise<boolean> {
    if (movedAnchor > this.mark) return false;
    const search = this.searches;
    this.moving = search;
    try {
      return await go(() => search === this.searches && claim());
    } finally {
      if (this.moving === search) this.moving = 0;
    }
  }

  /** Whether the anchor jump of `generation` has to wait for the jump of a search that is newer. */
  precedes(generation: number): boolean {
    return this.moving !== 0 && this.moving === this.searches && generation <= this.mark;
  }

  begin(): number {
    this.generation += 1;
    return this.generation;
  }

  cancel(): void {
    this.generation += 1;
  }

  isCurrent(generation: number): boolean {
    return generation === this.generation;
  }
}

export interface TabularViewerErrorHost extends ReactiveControllerHost, HTMLElement {
  readonly src: string;
}

/** Shared `ViewerSourceController` factory bridging fetch errors to localized state + `lr-render-error`. */
export function createTabularViewerTransport(
  host: TabularViewerErrorHost,
  options: {
    lastLoadSrc(): string;
    load(response: Response, token: ViewerSourceToken): Promise<void>;
    localize(key: string): string;
    onError(failure: unknown, message: () => string): void;
  },
): ViewerSourceController {
  return new ViewerSourceController(host, {
    keepSource: true,
    load: (response, token) => options.load(response, token),
    isSuperseded: () => host.src !== options.lastLoadSrc(),
    onError: (error) => {
      const { failure, message } = resolveViewerSourceError(error, options.localize);
      options.onError(failure, message);
    },
  });
}

export interface TabularViewerHostElement extends HTMLElement {
  readonly src: string;
  readonly dataSource: unknown;
  readonly scrollMode: 'self' | 'page';
  readonly renderRoot: DocumentFragment | HTMLElement;
  readonly updateComplete: Promise<boolean>;
  search(query: string): Promise<number>;
}

function replaySearch(host: Pick<TabularViewerHostElement, 'search'>, jump: TabularJumpTracker, query: string): Promise<number> {
  jump.replaying = true;
  try {
    return host.search(query); // ranks and jumps before it returns
  } finally {
    jump.replaying = false;
  }
}

/** Shared `TableViewerController` hooks adapter across tabular viewers. */
export function createTabularViewerHooks<M>(
  host: TabularViewerHostElement,
  options: {
    repaint(): void;
    emitSearch(detail: LyraSearchChangeDetail): void;
    emitActivate(highlightId: string): void;
    localize(key: string, fallback?: string, values?: Record<string, string | number>): string;
    locale(): string;
    schedule(callback: () => void, key?: string): void;
    load(limitsOnly?: boolean): Promise<void>;
    jump(match: M, current: () => boolean): Promise<unknown>;
    tracker(): TabularJumpTracker;
    teardown(): void;
    ownInput(): unknown;
    ownInputKey: string;
  },
): {
  repaint(): void;
  emitSearch(detail: LyraSearchChangeDetail): void;
  emitActivate(highlightId: string): void;
  localize(key: string, fallback?: string, values?: Record<string, string | number>): string;
  locale(): string;
  pageScroll(): boolean;
  schedule(callback: () => void, key?: string): void;
  load(limitsOnly?: boolean): Promise<void>;
  research(query: string): Promise<number>;
  jump(match: M, current: () => boolean): Promise<unknown>;
  teardown(): void;
  supersededInputs(): readonly string[];
} {
  return {
    repaint: options.repaint,
    emitSearch: options.emitSearch,
    emitActivate: options.emitActivate,
    localize: options.localize,
    locale: options.locale,
    pageScroll: () => host.scrollMode === 'page',
    schedule: options.schedule,
    load: options.load,
    // A re-search scheduled for a legacy document must not query a dataSource assigned since.
    research: (query) => (host.dataSource === undefined ? replaySearch(host, options.tracker(), query) : Promise.resolve(0)),
    jump: options.jump,
    teardown: options.teardown,
    supersededInputs: () => supersededTabularInputs(host.dataSource, options.ownInput(), options.ownInputKey),
  };
}

export interface TabularTableControllerLike {
  lastLoadSrc: string;
  activeRowKey: number | '';
  readonly search: { readonly query: string; readonly revision: number };
  replaySearch(): void;
  showColumn(scope: unknown, col: number, scroller: Element | null): Promise<void>;
  revealCell(cell: HTMLElement | undefined): boolean;
  setActiveRow(key: number | ''): void;
  scrollColumnIntoView(root: ParentNode, listSelector: string, col: number): Promise<void>;
  step(delta: 1 | -1): Promise<boolean>;
  clearSearch(): void;
}

export interface TabularSourceProviderLike {
  revealAnchor(anchor: LyraAnchor, wanted: () => boolean): Promise<boolean>;
  step(delta: 1 | -1): Promise<boolean>;
  clearSearch(): void;
}

/** Releases in-flight work, cached fetch state, and active row state on disconnect or dataSource handoff. */
export function releaseTabularDocument(options: {
  jump: TabularJumpTracker;
  transport: ViewerSourceController;
  table: Pick<TabularTableControllerLike, 'activeRowKey'>;
  resetState(): void;
  onCleared?: () => void;
}): void {
  options.jump.cancel();
  options.transport.cancel();
  options.resetState();
  options.table.activeRowKey = '';
  options.onCleared?.();
}

/** Shared owned-input admission and remote-source load coordinator across tabular viewers. */
export async function runTabularViewerLoad<T extends object>(options: {
  dataSource: unknown;
  src: string;
  limitsOnly: boolean;
  limits: TabularInputLimits;
  input: TabularInputSnapshot<T>;
  transport: ViewerSourceController;
  table: Pick<TabularTableControllerLike, 'lastLoadSrc' | 'replaySearch'>;
  localize(key: 'documentPreviewResourceTooLarge' | 'documentPreviewFailedToLoad'): string;
  onRelease(): void;
  onAdmitted(admitted: T): void;
  onInputError(error: unknown, message: () => string): void;
  onBeginSrc(src: string): void;
}): Promise<void> {
  if (options.dataSource !== undefined) {
    options.onRelease();
    return;
  }
  options.table.lastLoadSrc = options.src;
  if (options.input.value !== undefined) {
    options.transport.cancel();
    try {
      const admitted = options.input.admitted(options.limits)!;
      options.onAdmitted(admitted);
      options.table.replaySearch();
    } catch (error) {
      const message = isResourceLimitError(error)
        ? () => options.localize('documentPreviewResourceTooLarge')
        : () => options.localize('documentPreviewFailedToLoad');
      options.onInputError(error, message);
    }
    return;
  }
  options.onBeginSrc(options.src);
  await (options.limitsOnly
    ? options.transport.reload(options.src)
    : options.transport.begin(options.src));
}

/** Replays an active legacy search query after a remote tabular document finishes loading. */
export async function replayTabularSearchAfterLoad(options: {
  host: Pick<TabularViewerHostElement, 'updateComplete' | 'search'>;
  jump: TabularJumpTracker;
  table: Pick<TabularTableControllerLike, 'search'>;
  transport: ViewerSourceController;
  token: ViewerSourceToken;
  awaitRender?: boolean;
}): Promise<boolean> {
  const { query, revision } = options.table.search;
  if (!query) return !options.transport.isStale(options.token);
  if (options.awaitRender) {
    await options.host.updateComplete;
    if (options.transport.isStale(options.token)) return false;
    // An `lr-load` listener has already searched or cleared the new document: its action stands.
    if (revision !== options.table.search.revision) return true;
  }
  await replaySearch(options.host, options.jump, query);
  return !options.transport.isStale(options.token);
}

/** Scrolls a loaded tabular coordinate into view with generation/realm/state invalidation guards. */
export async function jumpTabularCell(options: {
  host: Pick<TabularViewerHostElement, 'isConnected' | 'ownerDocument' | 'renderRoot' | 'updateComplete'>;
  table: Pick<TabularTableControllerLike, 'showColumn' | 'revealCell' | 'setActiveRow'>;
  jump: TabularJumpTracker;
  isStateCurrent(): boolean;
  bodyIndex: number;
  col: number;
  columnScope: unknown;
  scrollerSelector: string;
  headerRowSelector: string;
  scrollColumn(): Promise<void>;
  beforeUpdate?: () => void;
  beforeActiveRow?: () => void;
}): Promise<boolean> {
  const ownerDocument = options.host.ownerDocument;
  const generation = options.jump.begin();
  const isCurrent = (): boolean =>
    options.jump.isCurrent(generation)
    && options.host.isConnected
    && options.host.ownerDocument === ownerDocument
    && options.isStateCurrent();
  options.beforeUpdate?.();
  await options.host.updateComplete;
  if (!isCurrent()) return false;
  await options.table.showColumn(
    options.columnScope,
    options.col,
    options.host.renderRoot.querySelector(options.scrollerSelector),
  );
  if (!isCurrent()) return false;
  if (options.bodyIndex < 0) {
    return options.table.revealCell(
      options.host.renderRoot
        .querySelector(options.headerRowSelector)
        ?.querySelector(`[aria-colindex="${options.col + 1}"]`) as HTMLElement | undefined,
    );
  }
  options.beforeActiveRow?.();
  options.table.setActiveRow(options.bodyIndex);
  await options.host.updateComplete;
  if (!isCurrent()) return false;
  await options.scrollColumn();
  return isCurrent();
}

/** Parse jumps and highlights alike. Only a workbook can resolve a sheet name in either form. */
export function parseTabularAnchor(anchor: unknown, allowSheet = false): ParsedCellRange | null {
  if (anchor === null || typeof anchor !== 'object' || readOwnDataValue(anchor, 'kind') !== 'cell-range') return null;
  const range = readOwnDataValue(anchor, 'range');
  const sheet = readOwnDataValue(anchor, 'sheet');
  if (typeof range !== 'string' || (sheet !== undefined && typeof sheet !== 'string')) return null;
  const parsed = parseCellRange(range);
  if (!parsed || (!allowSheet && (sheet || parsed.sheet))) return null;
  if (sheet !== undefined) parsed.sheet = sheet;
  return parsed;
}

/** Shared `applyAnchor()` dispatcher handling `dataSource` delegation and own `cell-range` parsing. */
export async function applyTabularCellRangeAnchor(options: {
  anchor: LyraAnchor;
  dataSource: unknown;
  provider: Pick<TabularSourceProviderLike, 'revealAnchor'>;
  /** Whether the jump may still move the table; asked right before it does. */
  wanted: () => boolean;
  allowSheet?: boolean;
  onParsed(parsed: ParsedCellRange, sheet: string | undefined): Promise<boolean>;
}): Promise<boolean> {
  if (options.dataSource !== undefined) return options.provider.revealAnchor(options.anchor, options.wanted);
  const parsed = parseTabularAnchor(options.anchor, options.allowSheet);
  return parsed ? options.onParsed(parsed, parsed.sheet) : false;
}

/** Advances or wraps tabular search matches across either `dataSource` or legacy loaded content. */
export function stepTabularSearch(
  dataSource: unknown,
  provider: Pick<TabularSourceProviderLike, 'step'>,
  table: Pick<TabularTableControllerLike, 'step'>,
  delta: 1 | -1,
): Promise<boolean> {
  if (dataSource !== undefined) return provider.step(delta);
  return table.step(delta);
}

/** Clears tabular search state and cancels any pending cell jump from the prior query. */
export function clearTabularSearch(
  dataSource: unknown,
  provider: Pick<TabularSourceProviderLike, 'clearSearch'>,
  table: Pick<TabularTableControllerLike, 'clearSearch'>,
  jump: TabularJumpTracker,
): void {
  if (dataSource !== undefined) {
    provider.clearSearch();
    return;
  }
  jump.cancel();
  table.clearSearch();
}

/** Frozen diagnostic payload emitted when a delimited parse recovers with non-fatal warnings. */
export function createDelimitedParseDiagnostic<T>(cause: T): Readonly<{
  readonly code: 'delimited-parse-diagnostic';
  readonly severity: 'warning';
  readonly fatal: false;
  readonly source: 'papaparse';
  readonly cause: T;
}> {
  return Object.freeze({
    code: 'delimited-parse-diagnostic',
    severity: 'warning',
    fatal: false,
    source: 'papaparse',
    cause,
  } as const);
}
