import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { tag } from '../../../internal/prefix.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { terminalTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { agentActionButtonStyles } from '../agent-action-button.styles.js';
import {
  Announcer,
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { ansiSegmentStyle, createAnsiParser, type AnsiStyles } from '../../../internal/ansi.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { caseFold } from '../../../internal/search-haystack.js';
import { finiteCount } from '../../../internal/numbers.js';
import {
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import {
  snapshotLyraHighlightAnchorKind,
  snapshotLyraHighlights,
} from '../../../internal/highlight-collection.js';
import {
  observeTextSelection,
  textSelectionShadowRoots,
} from '../../../internal/text-selection-observer.js';
import { downloadBlob } from '../../../internal/download.js';
import type {
  LyraAnchor,
  LyraHighlight,
  LyraHighlightTone,
  HighlightActivateDetail,
  TextSelectDetail,
} from '../../../internal/document-anchors.js';
export type {
  LyraAnchor,
  LyraHighlight,
  LyraHighlightTone,
  HighlightActivateDetail,
  TextSelectDetail,
} from '../../../internal/document-anchors.js';
import { styles } from './terminal.styles.js';
import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import type { LyraVirtualListRange } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { advanceViewerSearchIndex, sameViewerSearchDetail, viewerSearchDetail } from '../../../internal/viewer-search.js';
import { presenceTrueDefaultBooleanConverter as trueDefaultBooleanConverter, blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import type { LyraClipboardWriteFailure, LyraClipboardWriteSuccess } from '../../../internal/clipboard.js';
import { RecordCopyFeedback, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { attributeOf, nodeTypeOf, parentNodeOf, shadowRootHostOf } from '../../../internal/safe-dom-read.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_terminalDownload, LYRA_DEFAULT_terminalHighlightLine, LYRA_DEFAULT_terminalLabel, LYRA_DEFAULT_terminalOutputTruncated } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_copied, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_jumpToLatest, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

interface TerminalRun { start: number; end: number; styles: AnsiStyles }
interface TerminalLine {
  /** Absolute line identity, retained across scrollback trimming. */
  number: number;
  text: string;
  runs: TerminalRun[];
  /** Unicode scalar columns; run offsets and retained-character accounting use UTF-16. */
  columns: number;
}

export interface LyraTerminalOverflowDetail {
  truncated: true;
  inputCharactersDropped: number;
  lineCharactersDropped: number;
  linesDropped: number;
}

const EMPTY_CELL_STYLES: AnsiStyles = {
  bold: false,
  dim: false,
  italic: false,
  underline: false,
  inverse: false,
};

/** Throttle window for the `announce-output` live region -- much shorter than
 *  `<lr-live-region>`'s general-purpose 500ms default. Console/tool output can arrive in rapid,
 *  irregularly-sized bursts (a build log, a streaming agent trace); a short window still coalesces
 *  same-tick chunks into one announcement while keeping a screen-reader user's sense of the log
 *  close to real time, rather than lagging half a second behind the visible text. */
const ANNOUNCE_THROTTLE_MS = 10;
/** A search match currently identifies a line, not a character range. Keep occurrence counting
 * bounded so a single adversarial line cannot allocate an unbounded navigation array. */
const MAX_SEARCH_MATCHES = 10_000;
/** Total input and retained-cell ceilings. These bound work even when output contains no newline,
 * contains only tabs/newlines, or supplies an arbitrarily large finite `maxScrollback`. */
const MAX_INPUT_CHARACTERS = 1_000_000;
const MAX_CELLS_PER_LINE = 20_000;
const MAX_RETAINED_CELLS = 2_000_000;
const MAX_SCROLLBACK_LINES = 10_000;
const SCROLLBACK_PRUNE_BATCH = 256;

const TONE_BACKGROUND_VAR: Record<LyraHighlightTone, string> = {
  accent: 'var(--lr-terminal-highlight-accent-bg, var(--lr-color-brand-quiet))',
  success: 'var(--lr-terminal-highlight-success-bg, var(--lr-color-success-quiet))',
  warning: 'var(--lr-terminal-highlight-warning-bg, var(--lr-color-warning-quiet))',
  danger: 'var(--lr-terminal-highlight-danger-bg, var(--lr-color-danger-quiet))',
  neutral: 'var(--lr-terminal-highlight-neutral-bg, var(--lr-color-surface))',
};

function plainTextOfLine(line: TerminalLine): string { return line.text; }

/** Reads a line-range anchor without invoking accessors or accepting non-integer bounds. */
function readLineRangeAnchor(
  value: unknown,
  knownLineRangeKind = false,
): { start: number; end: number } | undefined {
  if (!isPlainDataRecord(value)) return undefined;
  if (!knownLineRangeKind && readOwnDataValue(value, 'kind') !== 'line-range') return undefined;
  const start = readOwnDataValue(value, 'start');
  if (typeof start !== 'number' || !Number.isSafeInteger(start)) return undefined;
  const endDescriptor = getOwnDataDescriptor(value, 'end');
  if (endDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
  const rawEnd = endDescriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : endDescriptor.value;
  if (rawEnd !== undefined) {
    if (typeof rawEnd !== 'number' || !Number.isSafeInteger(rawEnd) || rawEnd < start) return undefined;
    return { start, end: rawEnd };
  }
  return { start, end: start };
}

/** Resolves a scalar column, counted from the offset `from`, without allocating a character array. */
function columnOffset(text: string, column: number, from = 0): number {
  let offset = from;
  for (let index = 0; index < column && offset < text.length; index++) offset += text.codePointAt(offset)! > 0xffff ? 2 : 1;
  return offset;
}

/** Replaces a text range and clips/shifts only the affected style runs. */
function replaceLineText(line: TerminalLine, start: number, end: number, text: string, styles: AnsiStyles): void {
  if (start === line.text.length && end === start) {
    const previous = line.runs.at(-1);
    if (text && previous && stylesEqual(previous.styles, styles)) previous.end += text.length;
    else if (text) line.runs.push({ start, end: start + text.length, styles });
    line.text += text;
    return;
  }
  const delta = text.length - (end - start);
  const next: TerminalRun[] = [];
  const append = (run: TerminalRun) => {
    if (run.start >= run.end) return;
    const previous = next.at(-1);
    if (previous && previous.end === run.start && stylesEqual(previous.styles, run.styles)) previous.end = run.end;
    else next.push(run);
  };
  for (const run of line.runs) if (run.start < start) append({ start: run.start, end: Math.min(start, run.end), styles: run.styles });
  append({ start, end: start + text.length, styles });
  for (const run of line.runs) if (run.end > end) append({ start: Math.max(end, run.start) + delta, end: run.end + delta, styles: run.styles });
  line.text = line.text.slice(0, start) + text + line.text.slice(end);
  line.runs = next;
}

function stylesEqual(a: AnsiStyles, b: AnsiStyles): boolean {
  return (
    a.bold === b.bold &&
    a.dim === b.dim &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.inverse === b.inverse &&
    a.fg === b.fg &&
    a.bg === b.bg
  );
}

/** The same bounded cursor and ANSI handling serve streamed output and a read of pending content. */
class TerminalBuffer {
  readonly lines: TerminalLine[] = [];
  retainedCellCount = 0;
  private lineSeq = 0;
  private column = 0;
  private readonly ansiParser = createAnsiParser();

  reset(): void {
    this.ansiParser.reset();
    this.lines.length = 0;
    this.retainedCellCount = 0;
    this.lineSeq = 0;
    this.column = 0;
  }

  write(raw: string, max: number): LyraTerminalOverflowDetail {
    const overflow: LyraTerminalOverflowDetail = { truncated: true, inputCharactersDropped: Math.max(0, raw.length - MAX_INPUT_CHARACTERS), lineCharactersDropped: 0, linesDropped: 0 };
    const boundedRaw = raw.slice(0, MAX_INPUT_CHARACTERS);
    if (boundedRaw !== '') {
      const segments = this.ansiParser.push(boundedRaw);
      for (const seg of segments) {
        if (seg.eraseLine !== undefined) this.eraseLine(seg.eraseLine);
        else this.applyChunk(seg.text, seg.styles, max, overflow);
      }
    }
    overflow.linesDropped += this.trim(max);
    return overflow;
  }

  trim(max: number): number {
    const removeCount = Math.max(0, this.lines.length - max);
    const removed = removeCount > 0 ? this.lines.splice(0, removeCount) : [];
    for (const line of removed) this.retainedCellCount -= line.text.length;
    let resourceTrimmed = 0;
    while (this.retainedCellCount > MAX_RETAINED_CELLS && this.lines.length - resourceTrimmed > 1) {
      this.retainedCellCount -= this.lines[resourceTrimmed]!.text.length;
      resourceTrimmed++;
    }
    if (resourceTrimmed > 0) this.lines.splice(0, resourceTrimmed);
    return removed.length + resourceTrimmed;
  }

  private appendLine(max: number, overflow: LyraTerminalOverflowDetail): void {
    this.lines.push({ number: ++this.lineSeq, text: '', runs: [], columns: 0 });
    if (this.lines.length - max >= SCROLLBACK_PRUNE_BATCH) overflow.linesDropped += this.trim(max);
    this.column = 0;
  }

  private putText(text: string, styles: AnsiStyles, max: number, overflow: LyraTerminalOverflowDetail): void {
    if (!text) return;
    if (this.lines.length === 0) this.appendLine(max, overflow);
    const line = this.lines.at(-1)!;
    let accepted = 0;
    let offset = 0;
    while (offset < text.length && this.column + accepted < MAX_CELLS_PER_LINE) {
      offset += text.codePointAt(offset)! > 0xffff ? 2 : 1;
      accepted++;
    }
    if (offset < text.length) overflow.lineCharactersDropped += text.length - offset;
    if (!accepted) return;
    const before = line.text.length;
    if (this.column > line.columns) {
      const padding = ' '.repeat(this.column - line.columns);
      replaceLineText(line, line.text.length, line.text.length, padding, EMPTY_CELL_STYLES);
      line.columns = this.column;
    }
    const start = this.column === line.columns ? line.text.length : columnOffset(line.text, this.column);
    const end = this.column + accepted >= line.columns ? line.text.length : columnOffset(line.text, accepted, start);
    replaceLineText(line, start, end, text.slice(0, offset), styles);
    line.columns = Math.max(line.columns, this.column + accepted);
    this.retainedCellCount += line.text.length - before;
    this.column += accepted;
  }

  private applyChunk(text: string, styles: AnsiStyles, max: number, overflow: LyraTerminalOverflowDetail): void {
    const controls = /[\n\r\b\t]/g;
    let start = 0;
    for (const match of text.matchAll(controls)) {
      this.putText(text.slice(start, match.index), styles, max, overflow);
      const ch = match[0];
      if (ch === '\n') this.appendLine(max, overflow);
      else if (ch === '\r') this.column = 0;
      else if (ch === '\b') this.column = Math.max(0, this.column - 1);
      else this.column = Math.min(MAX_CELLS_PER_LINE, (Math.floor(this.column / 8) + 1) * 8);
      start = match.index + 1;
    }
    this.putText(text.slice(start), styles, max, overflow);
  }

  private eraseLine(mode: 0 | 1 | 2): void {
    const line = this.lines.at(-1);
    if (!line) return;
    const before = line.text.length;
    if (mode === 1) {
      const columns = Math.min(this.column + 1, line.columns);
      replaceLineText(line, 0, columnOffset(line.text, columns), ' '.repeat(columns), EMPTY_CELL_STYLES);
    } else {
      const columns = mode === 2 ? 0 : Math.min(this.column, line.columns);
      replaceLineText(line, columnOffset(line.text, columns), line.text.length, '', EMPTY_CELL_STYLES);
      line.columns = columns;
    }
    this.retainedCellCount += line.text.length - before;
  }
}

interface SearchMatch {
  lineNumber: number;
}

type SearchState = LyraSearchChangeDetail;

export interface LyraTerminalEventMap {
  'lr-overflow': CustomEvent<LyraTerminalOverflowDetail>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  'lr-download-request': CustomEvent<{ filename: string }>;
  'lr-follow-change': CustomEvent<{ following: boolean }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
}

/**
 * `<lr-terminal>` — read-only ANSI console for streamed agent/tool output. Not a PTY: no
 * stdin/keystroke handling, no cursor-addressed full-screen apps. Split ANSI sequences retain at
 * most 4,096 characters; an overlong unterminated control sequence is dropped so later chunks
 * resume without an unbounded hidden carry.
 *
 * `size="s"` tightens the toolbar and line padding for dense transcript rows, and `frame="plain"`
 * removes the outer card chrome when a surrounding container already supplies it — the same pair
 * `lr-result-card`, `lr-stack-trace`, `lr-task-list`, and `lr-thinking-panel` expose.
 *
 * Deliberately no `maxHeight`/`--lr-terminal-max-height` pair (unlike `lr-json-viewer`,
 * `lr-diff-view`, `lr-code-block`, `lr-stack-trace`, and `lr-markdown`): those default to `none`
 * and grow with their content until a caller opts into a cap. This component's `[part="viewport"]`
 * is *always* a fixed-height virtualized scrollback region — `--lr-terminal-height` (default
 * `20rem`) already is that cap, retunable the same way. A second, differently-shaped "grows until
 * capped" property would fight that always-scrolling model rather than complement it.
 *
 * Direction: every line is left-to-right. With `without-wrap`, the scrollport is laid out
 * left-to-right too, so a long line scrolls from its start and, under `dir="rtl"`, the vertical
 * scrollbar sits on the physical right; the toolbar and jump-to-latest control still follow the
 * page direction. By default (lines soft-wrap), the scrollport follows the page direction.
 *
 * @customElement lr-terminal
 * @event lr-overflow - `detail: { truncated: true, inputCharactersDropped, lineCharactersDropped, linesDropped }` — a write/content commit exceeded an input, line, or retained-history limit. Character counts use UTF-16 units; dropped lines include max-scrollback pruning.
 * @event lr-copy - `detail: { ok: true, text }` — the plain-text clipboard write completed.
 * @event lr-copy-error - `detail: { ok: false, text, reason, error }` — typed clipboard failure.
 * @event lr-download-request - `detail: { filename }` — the download button was activated. Cancelable: by
 *   default this component itself builds an in-memory Blob of the current plain-text log and
 *   triggers a browser download via a synthetic `<a download>` click; a host that calls
 *   `preventDefault()` on this event suppresses that built-in download entirely and can substitute
 *   its own handling (e.g. routing a large log through a server-side export instead), mirroring
 *   `<lr-media-card>`'s `lr-media-download-request` convention.
 * @event lr-follow-change - `detail: { following }` — a user viewport/jump action changed
 *   stick-to-bottom. Direct `follow` assignments and imperative navigation do not echo an event.
 * @event lr-search-change - `detail: { query, matchCount, matchCountExact, activeIndex }`.
 *   `matchCountExact` is `false` once a search hits the 10,000-match retention ceiling, marking
 *   `matchCount` as a lower bound rather than an exact total.
 * @event lr-highlight-activate - `detail: { highlightId }` — a highlighted line was
 *   clicked/activated.
 * @event lr-text-select - `detail: { text, anchor, rects }` — fires on key or pointer release, or once a
 *   keyboard or touch selection settles, after a text selection ending inside the viewport. `anchor`
 *   is `null` when either selection endpoint isn't inside a currently-mounted (non-virtualized-out)
 *   line. Ranges outside the viewport are ignored.
 * @csspart base - The outer container.
 * @csspart toolbar - The header row, only rendered when copy/download are enabled.
 * @csspart limit - Localized note shown once input or a line exceeded the size limits and output was omitted.
 * @csspart copy-button - The copy-to-clipboard button.
 * @csspart download-button - The download button.
 * @csspart viewport - The `role="log"` scrollable region wrapping the virtualized line list.
 * @csspart line - One rendered line; carries `data-line-number`, `data-match`, `data-highlight-tone`.
 *   Rendered through `<lr-virtual-list>`'s `renderItem`, so it lives inside that element's own
 *   shadow root rather than this component's -- this component's own stylesheet reaches it via
 *   `lr-virtual-list::part(line)`, one hop of the standard CSS Shadow Parts selector.
 * @csspart line-interactive - Alias on a line that owns an activatable highlight.
 * @csspart line-highlight-accent - Alias on an accent-highlighted line.
 * @csspart line-highlight-success - Alias on a success-highlighted line.
 * @csspart line-highlight-warning - Alias on a warning-highlighted line.
 * @csspart line-highlight-danger - Alias on a danger-highlighted line.
 * @csspart line-highlight-neutral - Alias on a neutral-highlighted line.
 * @csspart line-match - Alias on a line containing a search match.
 * @csspart line-active-match - Alias on the active search-match line.
 * @csspart jump-to-latest - The pill shown while `follow` is disengaged and the buffer holds output.
 * @csspart announcer - The visually-hidden, `aria-hidden` mirror of the text last announced while
 *   `announce-output` is set. The announcement itself lands in the shared light-DOM region
 *   (`acquireAnnouncementSink()` in `internal/announcer.ts`), because a live region inside a shadow
 *   root is not reliably announced; this part is a styling/inspection surface only.
 * @cssprop [--lr-terminal-height=var(--lr-size-20rem)] - Block size of `[part="viewport"]`, the
 *   scrollable log region. Not declared on `:host`, so it is inherited — set it on the host or any
 *   ancestor.
 * @cssprop [--lr-terminal-surface-color=var(--lr-color-surface-raised)] - Card-frame background
 *   and the fallback foreground for inverse ANSI segments without an explicit background. The
 *   `frame="plain"` escape remains transparent.
 * @cssprop [--lr-terminal-toolbar-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background
 *   of `[part="copy-button"]` and `[part="download-button"]`.
 * @cssprop [--lr-terminal-toolbar-button-active-bg=color-mix(in oklab, var(--lr-terminal-toolbar-button-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of the toolbar buttons.
 * @cssprop [--lr-terminal-line-hover-bg=var(--lr-color-brand-quiet)] - Hover background of an
 *   activatable highlighted line.
 * @cssprop [--lr-terminal-line-active-bg=color-mix(in oklab, var(--lr-terminal-line-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of an activatable highlighted line.
 * @cssprop [--lr-terminal-highlight-accent-bg=var(--lr-color-brand-quiet)] - Background of an
 *   `accent`-tone highlighted line. Decoupled from the shared `--lr-color-brand-quiet` token also
 *   used by `[part="copy-button"]`/`[part="download-button"]`'s hover state, and from any
 *   `::part('line')` override (the background is applied inline, so a stylesheet rule can't beat it
 *   without `!important`).
 * @cssprop [--lr-terminal-highlight-success-bg=var(--lr-color-success-quiet)] - Background of a
 *   `success`-tone highlighted line.
 * @cssprop [--lr-terminal-highlight-warning-bg=var(--lr-color-warning-quiet)] - Background of a
 *   `warning`-tone highlighted line.
 * @cssprop [--lr-terminal-highlight-danger-bg=var(--lr-color-danger-quiet)] - Background of a
 *   `danger`-tone highlighted line.
 * @cssprop [--lr-terminal-highlight-neutral-bg=var(--lr-color-surface)] - Background of a
 *   `neutral`-tone highlighted line.
 * @cssprop [--lr-terminal-search-outline-color=var(--lr-color-warning)] - Inset ring color for a
 *   line containing a non-active search match; the outline stays reserved for focus.
 * @cssprop [--lr-terminal-search-active-outline-color=var(--lr-color-brand)] - Inset ring color
 *   for the active search match's line.
 * @cssprop [--lr-terminal-compact-toolbar-padding=var(--lr-space-2xs) var(--lr-space-xs)] -
 *   `[part="toolbar"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-terminal-compact-toolbar-gap=var(--lr-space-2xs)] - Gap between
 *   `[part="toolbar"]`'s buttons while `size` is `s` or smaller.
 * @cssprop [--lr-terminal-compact-line-padding-inline=var(--lr-space-xs)] - Inline padding of each
 *   rendered `[part="line"]` while `size` is `s` or smaller.
 * @cssprop [--lr-terminal-border-color=var(--lr-color-border-subtle)] - Colour of the outer card's
 *   border and of the toolbar/log divider, which `frame="plain"` keeps.
 * @cssprop [--lr-terminal-radius=var(--lr-radius)] - Corner radius of the outer card.
 *   `frame="plain"` still squares the corners.
 * @status stable
 * @since 4.0.0
 */
export class LyraTerminal extends LyraElement<LyraTerminalEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    copied: LYRA_DEFAULT_copied,
    copy: LYRA_DEFAULT_copy,
    copyFailed: LYRA_DEFAULT_copyFailed,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    jumpToLatest: LYRA_DEFAULT_jumpToLatest,
    terminalDownload: LYRA_DEFAULT_terminalDownload,
    terminalHighlightLine: LYRA_DEFAULT_terminalHighlightLine,
    terminalLabel: LYRA_DEFAULT_terminalLabel,
    terminalOutputTruncated: LYRA_DEFAULT_terminalOutputTruncated,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private emitDownloadRequest(detail: LyraTerminalEventMap['lr-download-request']['detail']): CustomEvent {
    const request = this.emit('lr-download-request', Object.freeze(detail), { cancelable: true });
    return request;
  }
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-text-select',
  ]);

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = { withoutCopyButton: { canonical: 'withoutCopy', keepAttribute: true } };

  static override styles = [LyraElement.styles, terminalTokens, agentActionButtonStyles, styles, srOnly];

  /** Text that replaces the buffer whenever it changes. A text that only grew at its end is appended,
   *  as `write()` does. */
  @property({ converter: declaredDefaultConverter('') }) content = '';
  /** Line-count scrollback buffer limit. NaN/negative/oversized (e.g. `Infinity`) normalize to a
   *  1..10,000 range. Retained text is additionally limited to 2,000,000 UTF-16 units, each line
   *  to 20,000 scalar columns, and each write/content commit to 1,000,000 input UTF-16 units.
   *  lr-overflow reports loss; effective retained lines also depend on their lengths. */
  @property({ converter: blankNumberConverter(5000), attribute: 'max-scrollback' }) maxScrollback = 5000;
  /** Keeps the view pinned to the newest output; setting it to `true` scrolls to the latest line at once,
   *  silently. Defaults to `true`; reflects to the `follow` attribute. */
  @property({ type: Boolean, reflect: true, converter: trueDefaultBooleanConverter }) follow = true;
  /** Keeps each line on one row (horizontally scrollable) instead of soft-wrapping it. */
  @property({ type: Boolean, attribute: 'without-wrap', reflect: true }) withoutWrap = false;
  /** Hides the copy-to-clipboard toolbar button. */
  @property({ type: Boolean, attribute: 'without-copy', reflect: true }) withoutCopy = false;
  /** Leaves out the copy button. @deprecated Use `without-copy`. */
  @property({ type: Boolean, attribute: 'without-copy-button' }) withoutCopyButton = false;
  /** Shows a download button that saves the buffer text as a file. Reflects to the `downloadable` attribute. */
  @property({ type: Boolean, reflect: true }) downloadable = false;
  /** File name used for the downloaded buffer text; empty uses `terminal.log`. */
  @property({ converter: declaredDefaultConverter('terminal.log') }) filename = 'terminal.log';
  /** Announces newly written output to assistive technology through a live region. */
  @property({ type: Boolean, attribute: 'announce-output' }) announceOutput = false;
  /** Accessible name for the nested `role="log"`; a non-empty host `aria-label` is forwarded,
   *  while an empty value falls back to the localized terminal-purpose label. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';
  // Keeps the newest assignment when reading an older one runs a computed `id`.
  private readonly highlightsStore = new SnapshotProperty<readonly LyraHighlight[]>(
    snapshotLyraHighlights([]), snapshotLyraHighlights,
  );
  /** Line-range highlights keyed by stable id. Empty/blank ids and highlights with a missing,
   *  malformed, or non-discriminated anchor are omitted (`snapshotLyraHighlights`) before
   *  duplicates normalize first-wins for range ownership, activation, and anchor lookup.
   * @default [] */
  @property({ attribute: false })
  get highlights(): readonly LyraHighlight[] { return this.highlightsStore.read(); }
  set highlights(value: readonly LyraHighlight[]) {
    this.highlightsStore.assign(this, 'highlights', value);
  }
  /** Id of the highlight currently marked active; set when a highlight is activated. */
  @property({ attribute: false }) activeHighlightId: string | null = null;

  private get normalizedHighlights(): readonly LyraHighlight[] {
    return this.highlights;
  }

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the toolbar's
   * padding/gap and each rendered line's inline padding for a terminal embedded in an already-padded
   * transcript row -- same convention as `lr-task-list`'s and `lr-thinking-panel`'s `size`. `m` (the
   * default) and larger keep the full padding. Purely a density knob: the card border and background
   * stay, so use `frame="plain"` to drop the chrome.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps `[part="base"]`'s border, corner radius, and raised surface; `'plain'` removes all
   *  three so a terminal nested inside a container that already draws a border (an agent-run
   *  panel, a message bubble) doesn't double it. Plain keeps the toolbar/log divider and whichever
   *  regular or dense padding applies -- it controls outer chrome only.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  /** Feature-detectable capability mirror -- the same pattern `DocumentAnchorTarget`-adopting
   *  viewers use for their own `anchorKinds` field. This component isn't document-viewer-registry-
   *  routed, so it has no registry `capabilities.anchors` entry to declare this on instead. */
  readonly anchorKinds: readonly LyraAnchor['kind'][] = ['line-range'];

  /** Bumped whenever the buffer changes; `lines` re-snapshots lazily, so a burst of writes copies it once per render. */
  @state() private linesRevision = 0;
  private linesSnapshot: TerminalLine[] | null = [];
  private get lines(): TerminalLine[] {
    void this.linesRevision; // reactive dependency of every render that reads the lines
    return (this.linesSnapshot ??= [...this.output.lines]);
  }
  private invalidateLines(): void {
    this.linesSnapshot = null;
    this.linesRevision += 1;
  }
  @state() private scrollTargetLineNumber: number | null = null;
  @state() private outputOmitted = false;
  private readonly copyFeedback = new RecordCopyFeedback(this, () => this.linesRevision, (outcome) => {
    reportCopyOutcome(
      {
        emit: (name, detail) => {
          if (name === 'lr-copy') this.emit('lr-copy', detail as LyraClipboardWriteSuccess);
          else this.emit('lr-copy-error', detail as LyraClipboardWriteFailure);
        },
        announce: (ok) => this.sink.announcePolite(this.localize(ok ? 'copied' : 'copyFailed')),
      },
      outcome,
    );
  });

  private readonly output = new TerminalBuffer();
  private appliedContent = '';
  /** The `content` that the buffer holds, unless something else was written or cleared since. */
  private parsedContent?: string | undefined;
  /** The scrollback limit it was read with; a larger one can bring lines back. */
  private parsedScrollback = 0;
  /** Counts searches and clears: a `search()` that is no longer the last one resolves 0. */
  private searchRequest = 0;
  /** Counts whatever chooses the active match, so that a call yields to one that a listener made meanwhile. */
  private matchRequest = 0;
  /** Counts whatever chooses the lines on view, for the same reason. */
  private viewRequest = 0;
  /** Plain text appended since the last announcer flush -- coalesced so a burst of small
   *  `write()` chunks (a common line-by-line stdout pattern) becomes one throttled announcement
   *  instead of one per chunk. Reset in the announcer's own `onFlush` callback below, so it always
   *  reflects exactly "what's new since the last thing actually spoken". */
  private pendingAnnounceText = '';
  private announceRegionEl?: HTMLElement;
  /** Handle on the shared light-DOM live region every flush actually announces through -- a region
   *  rendered inside this shadow root is not reliably announced (JAWS with Firefox ignores one
   *  outright), so `[part="announcer"]` below is only an `aria-hidden` mirror. */
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly announcer = new Announcer({
    throttleMs: ANNOUNCE_THROTTLE_MS,
    onFlush: (text) => {
      this.pendingAnnounceText = '';
      this.sink.announcePolite(text);
      if (this.announceRegionEl) this.announceRegionEl.textContent = text;
    },
  });

  private searchQuery = '';
  private searchMatches: SearchMatch[] = [];
  /** `false` once `recomputeSearchMatches()` hits `MAX_SEARCH_MATCHES` -- marks `searchMatches`
   *  as a truthful lower bound rather than the true total. */
  private searchMatchCountExact = true;
  private searchMatchLocale = '';
  private searchActiveIndex = -1;

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcer.setTimerHost(this.ownerDocument.defaultView ?? undefined);
    if (this.hasUpdated) this.bindViewportSelection();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.releaseSelection?.();
    this.releaseSelection = undefined;
    this.downloadGeneration += 1;
    this.cancelPendingAnnouncement();
    this.announcer.setTimerHost(undefined);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
    this.copyFeedback.reset();
    this.downloadGeneration += 1;
    this.announcer.setTimerHost(this.ownerDocument.defaultView ?? undefined);
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // render() always emits the announcer mirror.
    this.announceRegionEl = this.renderRoot.querySelector<HTMLElement>('[part="announcer"]')!;
    this.bindViewportSelection();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.syncBuffer();
    if (changed.has('announceOutput') && !this.announceOutput) this.cancelPendingAnnouncement();
    if (this.followReengaged(changed)) {
      const last = this.output.lines.at(-1);
      this.scrollTargetLineNumber = last ? last.number : null;
    }
  }

  /** `follow` went from `false` to `true` in this update, from any source (a direct write included). */
  private followReengaged(changed: PropertyValues): boolean {
    return changed.has('follow') && this.follow && changed.get('follow') === false;
  }

  // --- Buffer / cursor model -------------------------------------------------

  private resetBuffer(): void {
    this.parsedContent = undefined;
    // A fresh binding forgets the last reported range, so the same range reports again.
    if (this.releaseSelection) this.bindViewportSelection();
    this.output.reset();
    this.invalidateLines();
    this.scrollTargetLineNumber = null;
    this.searchQuery = '';
    this.searchMatches = [];
    this.searchMatchCountExact = true;
    this.searchActiveIndex = -1;
    this.outputOmitted = false;
  }

  private effectiveMaxScrollback(): number {
    return Math.max(1, finiteCount(this.maxScrollback, 5000, MAX_SCROLLBACK_LINES));
  }

  private clampScrollTarget(): void {
    if (
      this.scrollTargetLineNumber !== null &&
      (this.scrollTargetLineNumber < this.output.lines[0]!.number || this.scrollTargetLineNumber > this.output.lines.at(-1)!.number)
    ) {
      this.scrollTargetLineNumber = this.output.lines[0]!.number;
    }
  }

  private writeInternal(raw: string, notifySearch = true): void {
    const previousSearch = this.searchState();
    // A write only edits the cursor line and appends after it; earlier lines stay as they were.
    const startLine = this.output.lines.at(-1);
    const startNumber = startLine?.number ?? 1;
    const announce = this.isConnected && this.hasUpdated && this.announceOutput;
    const startText = announce && startLine ? plainTextOfLine(startLine) : undefined;
    const overflow = this.output.write(raw, this.effectiveMaxScrollback());
    if (overflow.linesDropped) this.clampScrollTarget();
    this.invalidateLines();
    if (this.searchQuery) this.refreshSearchMatchesFrom(startNumber);
    if (this.follow) {
      const last = this.output.lines.at(-1);
      this.scrollTargetLineNumber = last ? last.number : null;
    }
    const visibleAnnouncement = announce ? this.writtenText(startNumber, startText) : '';
    if (visibleAnnouncement !== '') {
      // Always hand the *cumulative* not-yet-spoken text to announce() -- Announcer.announce()
      // overwrites (never appends) its own pending text, and only the onFlush callback above
      // (fired at most once per throttle window) clears pendingAnnounceText, so a burst of small
      // write() chunks inside one throttle window still ends up fully spoken as a single
      // announcement instead of losing every chunk but the last.
      this.pendingAnnounceText += (this.pendingAnnounceText ? '\n' : '') + visibleAnnouncement;
      this.announcer.announce(this.pendingAnnounceText);
    }
    if (overflow.inputCharactersDropped || overflow.lineCharactersDropped) {
      if (!this.outputOmitted && this.hasUpdated) this.sink.announcePolite(this.localize('terminalOutputTruncated'));
      this.outputOmitted = true;
    }
    if (overflow.inputCharactersDropped || overflow.lineCharactersDropped || overflow.linesDropped) this.emit('lr-overflow', overflow);
    if (notifySearch) this.emitSearchChangeIfChanged(previousSearch);
  }

  /** Append streamed output. Escape sequences may split across chunks -- the shared parser buffers
   *  partial sequences internally up to its 4,096-character ceiling, then drops an unterminated
   *  sequence and resumes from a clean boundary on the next write. Input above 1,000,000 UTF-16
   *  units and text above 20,000 scalar columns per line are omitted; lr-overflow reports loss. */
  write(chunk: string): void {
    this.commitPendingContent();
    this.parsedContent = undefined;
    this.writeInternal(typeof chunk === 'string' ? chunk : String(chunk));
  }

  /** Synchronously replaces the buffer and the reactive `content` source. This is the explicit
   *  commit-order primitive for code that mixes replacement with same-turn `write()`/`clear()`. */
  replace(content: string): void {
    this.matchRequest++;
    this.content = typeof content === 'string' ? content : String(content);
    this.commitContent();
  }

  private commitPendingContent(): void {
    if (this.appliedContent === this.content) return;
    const { content, parsedContent } = this;
    // Text that only grew, as a bound log does, continues the parse; anything else starts anew. A
    // character split between two pieces is one cell only when both halves are read together.
    if (!parsedContent || typeof content !== 'string' || content.length > MAX_INPUT_CHARACTERS || !content.startsWith(parsedContent)
      || this.parsedScrollback !== this.effectiveMaxScrollback() || /[\uD800-\uDBFF]$/.test(parsedContent)) {
      this.commitContent();
      return;
    }
    this.appliedContent = content;
    // Before the events of this write, whose listeners may write or clear.
    this.parsedContent = content;
    this.writeInternal(content.slice(parsedContent.length));
  }

  /** Applies a `content` or `maxScrollback` set since the last update. */
  private syncBuffer(): void {
    this.commitPendingContent();
    const previousSearch = this.searchState();
    if (!this.output.trim(this.effectiveMaxScrollback())) return;
    this.parsedContent = undefined;
    this.invalidateLines();
    if (this.searchQuery) this.recomputeSearchMatches();
    this.clampScrollTarget();
    this.emitSearchChangeIfChanged(previousSearch);
  }

  private commitContent(): void {
    const previousSearch = this.searchState();
    this.cancelPendingAnnouncement();
    this.resetBuffer();
    this.appliedContent = this.content;
    this.parsedContent = this.content ?? '';
    this.parsedScrollback = this.effectiveMaxScrollback();
    this.writeInternal(this.content ?? '', false);
    this.emitSearchChangeIfChanged(previousSearch);
  }

  /** Empties the buffer and discards any pending announcement, keeping the current `content` from re-applying. */
  clear(): void {
    this.matchRequest++;
    const previousSearch = this.searchState();
    this.cancelPendingAnnouncement();
    // `clear()` wins over a pending reactive replacement in the same turn; willUpdate sees this
    // marker and cannot resurrect the just-cleared content.
    this.appliedContent = this.content;
    this.resetBuffer();
    this.emitSearchChangeIfChanged(previousSearch);
  }

  /** Returns the buffered output as plain text without styling, one line per buffer line. */
  getPlainText(): string {
    const max = this.effectiveMaxScrollback();
    if (this.appliedContent === this.content) return this.output.lines.slice(-max).map(plainTextOfLine).join('\n');
    // Reading pending content must leave the live cursor, search and announcements untouched.
    const pending = new TerminalBuffer();
    const text = this.content ?? '';
    pending.write(typeof text === 'string' ? text : String(text), max);
    return pending.lines.map(plainTextOfLine).join('\n');
  }

  /** Text a write produced: the start line's new tail (or its whole text if rewritten), then new lines. */
  private writtenText(startNumber: number, startText: string | undefined): string {
    const first = this.output.lines[0]?.number;
    if (first === undefined) return '';
    const pieces: string[] = [];
    for (let index = Math.max(0, startNumber - first); index < this.output.lines.length; index += 1) {
      const line = this.output.lines[index]!; // safe: index < output.lines.length
      const text = plainTextOfLine(line);
      if (line.number === startNumber && startText !== undefined) {
        pieces.push(text.startsWith(startText) ? text.slice(startText.length) : text);
      } else {
        pieces.push(text);
      }
    }
    return pieces.filter((piece) => piece !== '').join('\n');
  }

  /** Scrolls to the newest line and turns `follow` back on. */
  scrollToBottom(): void {
    this.syncBuffer();
    this.viewRequest++;
    this.follow = true;
    const last = this.output.lines.at(-1);
    this.scrollTargetLineNumber = last ? last.number : null;
  }

  private jumpToLatest = (): void => {
    const changed = !this.follow;
    this.scrollToBottom();
    if (changed) this.emit('lr-follow-change', { following: true });
  };

  // --- Search ------------------------------------------------------------

  private recomputeSearchMatches(): void {
    this.searchMatches = [];
    this.searchMatchCountExact = true;
    if (!this.searchQuery) return;
    this.scanSearchMatches(0);
  }

  /** Re-scans only the lines a write touched. A capped previous scan needs a full one, unless every
   *  match it kept lies in lines the write left alone. */
  private refreshSearchMatchesFrom(startNumber: number): void {
    const first = this.output.lines[0]?.number;
    if (
      !this.searchMatchCountExact && first !== undefined && this.searchMatchLocale === this.effectiveLocale
      && this.searchMatches[0]!.lineNumber >= first && this.searchMatches.at(-1)!.lineNumber < startNumber
    ) return;
    if (!this.searchMatchCountExact || first === undefined) {
      this.recomputeSearchMatches();
      return;
    }
    this.searchMatches = this.searchMatches.filter(
      (match) => match.lineNumber >= first && match.lineNumber < startNumber,
    );
    this.scanSearchMatches(Math.max(0, startNumber - first));
  }

  private scanSearchMatches(fromIndex: number): void {
    this.searchMatchLocale = this.effectiveLocale;
    const needle = caseFold(this.searchQuery, this.effectiveLocale);
    for (let index = fromIndex; index < this.output.lines.length; index += 1) {
      const line = this.output.lines[index]!; // safe: index < output.lines.length
      const haystack = caseFold(plainTextOfLine(line), this.effectiveLocale);
      let from = 0;
      for (;;) {
        const idx = haystack.indexOf(needle, from);
        if (idx < 0) break;
        this.searchMatches.push({ lineNumber: line.number });
        if (this.searchMatches.length >= MAX_SEARCH_MATCHES) {
          this.searchMatchCountExact = false;
          break;
        }
        from = idx + needle.length;
      }
      if (this.searchMatches.length >= MAX_SEARCH_MATCHES) break;
    }
    if (this.searchActiveIndex >= this.searchMatches.length) {
      this.searchActiveIndex = this.searchMatches.length > 0 ? 0 : -1;
    }
  }

  private emitSearchChange(): void {
    this.emit('lr-search-change', this.searchState());
  }

  private searchState(): SearchState {
    return viewerSearchDetail(this.searchQuery, this.searchMatches.length, this.searchMatchCountExact, this.searchActiveIndex);
  }

  private emitSearchChangeIfChanged(previous: SearchState): void {
    if (!sameViewerSearchDetail(previous, this.searchState())) {
      this.emitSearchChange();
    }
  }

  private jumpToActiveMatch(): void {
    const match = this.searchMatches[this.searchActiveIndex];
    if (!match) return;
    this.viewRequest++;
    if (this.follow) {
      this.follow = false;
    }
    this.scrollTargetLineNumber = match.lineNumber;
  }

  /** Resolves the retained match count. The emitted `lr-search-change.matchCountExact` is `false`
   *  when that return value is only a lower bound because the 10,000-match retention ceiling was
   *  reached. A query with no matches also clears the previous rendered search markers. */
  async search(query: string): Promise<number> {
    const request = ++this.searchRequest;
    const matchRequest = ++this.matchRequest;
    const { viewRequest } = this;
    this.syncBuffer();
    // New text can announce a change, whose listener has then searched, stepped or cleared.
    if (matchRequest !== this.matchRequest) return 0;
    const previousSearch = this.searchState();
    this.searchQuery = query;
    this.recomputeSearchMatches();
    this.searchActiveIndex = this.searchMatches.length > 0 ? 0 : -1;
    this.emitSearchChangeIfChanged(previousSearch);
    if (viewRequest === this.viewRequest) this.jumpToActiveMatch();
    this.explicitRowRefresh = true;
    this.requestUpdate();
    await this.updateComplete;
    await this.renderRoot.querySelector<HTMLElement & { updateComplete?: Promise<boolean> }>(tag('virtual-list'))?.updateComplete;
    return request === this.searchRequest ? this.searchMatches.length : 0;
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `true` once the
   *  active match moved, `false` when there are no matches -- the shape the shared
   *  `LyraTextViewerTarget` search contract declares, so a find-in-page host can drive every
   *  searchable component through one typed surface. */
  async searchNext(): Promise<boolean> {
    const matchRequest = ++this.matchRequest;
    const { viewRequest } = this;
    this.syncBuffer();
    if (matchRequest !== this.matchRequest || this.searchMatches.length === 0) return false;
    const previousSearch = this.searchState();
    this.searchActiveIndex = advanceViewerSearchIndex(this.searchActiveIndex, this.searchMatches.length, 1);
    this.emitSearchChangeIfChanged(previousSearch);
    if (viewRequest === this.viewRequest) this.jumpToActiveMatch();
    this.explicitRowRefresh = true;
    this.requestUpdate();
    await this.updateComplete;
    await this.renderRoot.querySelector<HTMLElement & { updateComplete?: Promise<boolean> }>(tag('virtual-list'))?.updateComplete;
    return true;
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `true` once the
   *  active match moved, `false` when there are no matches. */
  async searchPrevious(): Promise<boolean> {
    const matchRequest = ++this.matchRequest;
    const { viewRequest } = this;
    this.syncBuffer();
    if (matchRequest !== this.matchRequest || this.searchMatches.length === 0) return false;
    const previousSearch = this.searchState();
    this.searchActiveIndex = advanceViewerSearchIndex(this.searchActiveIndex, this.searchMatches.length, -1);
    this.emitSearchChangeIfChanged(previousSearch);
    if (viewRequest === this.viewRequest) this.jumpToActiveMatch();
    this.explicitRowRefresh = true;
    this.requestUpdate();
    await this.updateComplete;
    await this.renderRoot.querySelector<HTMLElement & { updateComplete?: Promise<boolean> }>(tag('virtual-list'))?.updateComplete;
    return true;
  }

  /** Clears the search query and its matches, emitting a search change when the state differed. */
  clearSearch(): void {
    this.searchRequest++;
    this.matchRequest++;
    const previousSearch = this.searchState();
    this.searchQuery = '';
    this.searchMatches = [];
    this.searchMatchCountExact = true;
    this.searchActiveIndex = -1;
    this.emitSearchChangeIfChanged(previousSearch);
    this.requestUpdate();
  }

  // --- Highlights / anchors ------------------------------------------------

  /** Resolves, in one O(highlights + covered-lines) pass, both (a) `perLine` -- the same winning
   *  highlight a per-line `this.highlights.find(...)` scan would have returned for every line
   *  currently in the buffer, first match in `this.highlights` array order winning any overlap --
   *  and (b) `owners`, the first (lowest-numbered) line each highlight actually wins, i.e. the one
   *  `renderLine()` renders as the highlight's single interactive (`role="button"`) owner.
   *  `this.lines`' numbers are always contiguous (see `appendLine()`),
   *  so a highlight's `[start, end]` range is
   *  clamped to the buffer's actual `[minLine, maxLine]` and then walked directly -- an end far
   *  outside the buffer (or omitted) never costs more than a pass over the lines actually present.
   *  Highlights are processed in array order and a line already claimed by an earlier (higher
   *  priority) highlight is skipped, which reproduces `.find()`'s first-match-wins tie-break
   *  exactly, including when a later-array, wider/earlier-starting highlight would otherwise have
   *  looked like the "obvious" winner by start position alone. */
  private resolvedHighlightLines(): {
    perLine: Map<number, LyraHighlight>;
    owners: Map<LyraHighlight, number>;
  } {
    const perLine = new Map<number, LyraHighlight>();
    const owners = new Map<LyraHighlight, number>();
    const highlights = this.normalizedHighlights;
    if (this.lines.length === 0 || highlights.length === 0) return { perLine, owners };
    const minLine = this.lines[0]!.number;
    const maxLine = this.lines[this.lines.length - 1]!.number;
    const lineCount = this.lines.length;
    // Every line before this one is claimed.
    let firstOpen = minLine;
    for (const highlight of highlights) {
      // Every buffered line is already claimed, so no later highlight can win one.
      if (perLine.size === lineCount) break;
      if (snapshotLyraHighlightAnchorKind(highlight) !== 'line-range') continue;
      const range = readLineRangeAnchor(highlight.anchor, true);
      if (!range) continue;
      const start = Math.max(range.start, firstOpen);
      const end = Math.min(range.end, maxLine);
      for (let lineNumber = start; lineNumber <= end; lineNumber++) {
        if (perLine.has(lineNumber)) continue;
        perLine.set(lineNumber, highlight);
        if (!owners.has(highlight)) owners.set(highlight, lineNumber);
      }
      while (perLine.has(firstOpen)) firstOpen++;
    }
    return { perLine, owners };
  }

  private activateHighlight(h: LyraHighlight): void {
    this.activeHighlightId = h.id;
    this.emit('lr-highlight-activate', { highlightId: h.id });
  }

  private onLineKeyDown = (e: KeyboardEvent, h: LyraHighlight): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.activateHighlight(h);
    }
  };

  /** Scrolls to a line-range anchor or the highlight with that id, turning `follow` off. Resolves `true` once scrolled, `false` when the target is missing or outside the buffer. */
  async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    let range: { start: number; end: number } | undefined;
    if (typeof target === 'string') {
      const highlight = this.normalizedHighlights.find((h) => h.id === target);
      if (highlight && snapshotLyraHighlightAnchorKind(highlight) === 'line-range') {
        range = readLineRangeAnchor(highlight.anchor, true);
      }
    } else {
      range = readLineRangeAnchor(target);
    }
    if (!range) return false;
    this.syncBuffer();
    const start = range.start;
    const found = start >= (this.output.lines[0]?.number ?? Infinity) && start <= (this.output.lines.at(-1)?.number ?? -Infinity);
    if (!found) return false;
    this.viewRequest++;
    if (this.follow) {
      this.follow = false;
    }
    this.scrollTargetLineNumber = start;
    await this.updateComplete;
    return true;
  }

  // --- Copy / download ------------------------------------------------------

  private onCopy = (): void => {
    void this.copyFeedback.write(this.getPlainText());
  };

  private cancelPendingAnnouncement(): void {
    this.pendingAnnounceText = '';
    this.announcer.cancel();
    if (this.announceRegionEl) this.announceRegionEl.textContent = '';
  }

  private downloadDispatching = false;
  private downloadGeneration = 0;
  private onDownload = (): void => {
    if (this.downloadDispatching || !this.isConnected || !this.downloadable) return;
    const generation = this.downloadGeneration;
    this.downloadDispatching = true;
    try {
      const filename = this.filename || 'terminal.log';
      if (this.emitDownloadRequest({ filename }).defaultPrevented) return;
      if (generation !== this.downloadGeneration || !this.isConnected || !this.downloadable) return;
      if (!this.ownerDocument.defaultView) return;
      downloadBlob(this.getPlainText(), filename, 'text/plain', this.ownerDocument);
    } finally {
      this.downloadDispatching = false;
    }
  };

  // --- Follow tracking via virtual-list's visible-range event ---------------

  private stopVirtualScroll = (e: Event): void => {
    e.stopPropagation();
  };

  private onVisibleRangeChanged = (e: CustomEvent<LyraVirtualListRange>): void => {
    e.stopPropagation();
    const committedCount = this.sourceMemo!.source.count;
    const atBottom = committedCount === 0 || e.detail.end >= committedCount - 1;
    if (!atBottom && this.linesSnapshot === null) return;
    if (atBottom !== this.follow) {
      this.follow = atBottom;
      this.emit('lr-follow-change', { following: atBottom });
    }
  };

  private onViewportKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    if (e.key === 'End') this.jumpToLatest();
  };

  private releaseSelection?: () => void;

  /** Binds the shared selection observer to the viewport (re-bound on reconnect). The virtual
   *  list owns the line text, so its shadow root joins the composed-range shadow root list. */
  private bindViewportSelection(): void {
    this.releaseSelection?.();
    const viewport = this.renderRoot.querySelector('[part="viewport"]');
    this.releaseSelection = viewport ? observeTextSelection(this, viewport, (range, text, rects) => {
      const lineNumberOf = (node: Node | null): number | null => {
        let el: Node | null = node;
        while (el) {
          if (nodeTypeOf(el) === 1) {
            const attr = attributeOf(el, 'data-line-number');
            if (attr !== null) return Number(attr);
          }
          el = parentNodeOf(el) ?? shadowRootHostOf(el);
        }
        return null;
      };
      const startLine = lineNumberOf(range.startContainer);
      const endLine = lineNumberOf(range.endContainer);
      const anchor: LyraAnchor | null =
        startLine !== null && endLine !== null
          ? { kind: 'line-range', start: Math.min(startLine, endLine), end: Math.max(startLine, endLine) }
          : null;
      this.emit('lr-text-select', { text, anchor, rects } satisfies TextSelectDetail);
    }, () => {
      const listShadow = this.renderRoot.querySelector(tag('virtual-list'))?.shadowRoot;
      return [...textSelectionShadowRoots(this, viewport), ...(listShadow ? [listShadow] : [])];
    }, { legacyFallback: true }) : undefined;
  }

  // --- Render ------------------------------------------------------------

  /** Per-line state styling (cursor, highlight-tone background) applied inline: a `::part()`
   *  selector cannot take the trailing attribute selector these per-line values would need. */
  private lineStateStyle(
    highlight: LyraHighlight | undefined,
    interactive: boolean,
  ): Record<string, string> {
    return {
      cursor: interactive ? 'pointer' : '',
      background: highlight?.tone ? TONE_BACKGROUND_VAR[highlight.tone] : '',
    };
  }

  private renderLine = (
    line: TerminalLine,
    highlightByLine: Map<number, LyraHighlight>,
    highlightOwnerLines: Map<LyraHighlight, number>,
    matchedLineNumbers: Set<number>,
    activeMatchLineNumber: number | null,
  ): TemplateResult => {
    const isMatchLine = matchedLineNumbers.has(line.number);
    const isActiveMatchLine = activeMatchLineNumber !== null && activeMatchLineNumber === line.number;
    const highlight = highlightByLine.get(line.number);
    const highlightOwner =
      highlight && highlightOwnerLines.get(highlight) === line.number
        ? highlight
        : undefined;
    const tone: LyraHighlightTone | undefined = highlight?.tone;
    // Only a highlight owner is an interactive, labelled row; plain rows skip the label work.
    let highlightLabel = '';
    if (highlightOwner) {
      const lineLabel =
        plainTextOfLine(line).trim() ||
        this.localize('terminalHighlightLine', undefined, {
          line: getPlainNumberFormat(this.effectiveLocale).format(line.number),
        });
      highlightLabel = highlightOwner.label
        ? [
            this.localize('highlightWithLabel', undefined, { label: highlightOwner.label }),
            lineLabel,
          ].join(this.localize('accessibleLabelSeparator'))
        : lineLabel;
    }
    const stateParts = [
      'line',
      highlightOwner ? 'line-interactive' : '',
      tone ? `line-highlight-${tone}` : '',
      isMatchLine ? 'line-match' : '',
      isActiveMatchLine ? 'line-active-match' : '',
    ].filter(Boolean).join(' ');
    return html`
      <div
        part=${stateParts}
        dir="ltr"
        style=${styleMap(this.lineStateStyle(highlight, highlightOwner !== undefined))}
        data-line-number=${line.number}
        data-match=${!isMatchLine ? nothing : isActiveMatchLine ? 'active' : ''}
        data-highlight-tone=${tone ?? nothing}
        tabindex=${highlightOwner ? '0' : nothing}
        role=${highlightOwner ? 'button' : nothing}
        aria-label=${highlightOwner ? highlightLabel : nothing}
        aria-current=${highlightOwner ? (highlightOwner.id === this.activeHighlightId ? 'true' : 'false') : nothing}
        @click=${highlightOwner ? () => this.activateHighlight(highlightOwner) : nothing}
        @keydown=${highlightOwner ? (e: KeyboardEvent) => this.onLineKeyDown(e, highlightOwner) : nothing}
      >${line.runs.map(
        (run) => html`<span style=${styleMap(this.segmentStyle(run.styles))}>${line.text.slice(run.start, run.end)}</span>`,
      )}</div>
    `;
  };

  private segmentStyle(s: AnsiStyles): Record<string, string> {
    return ansiSegmentStyle(s, {
      fg: 'var(--lr-color-text)',
      inverseFg: 'var(--lr-terminal-surface-color, var(--lr-color-surface-raised))',
    });
  }

  private matchSetMemo?: { source: SearchMatch[]; size: number; value: Set<number> };
  private matchedLineNumbers(): Set<number> {
    if (this.matchSetMemo?.source !== this.searchMatches || this.matchSetMemo.size !== this.searchMatches.length) {
      this.matchSetMemo = { source: this.searchMatches, size: this.searchMatches.length, value: new Set(this.searchMatches.map(match => match.lineNumber)) };
    }
    return this.matchSetMemo.value;
  }
  private sourceMemo?: { lines: TerminalLine[]; source: { count: number; itemAt(index: number): TerminalLine; keyAt(index: number): number; indexOfKey(key: string | number): number } };
  private lineSource(): NonNullable<LyraTerminal['sourceMemo']>['source'] {
    const lines = this.lines;
    if (this.sourceMemo?.lines !== lines) {
      this.sourceMemo = {
        lines,
        source: {
          count: lines.length,
          itemAt: index => lines[index]!,
          keyAt: index => lines[index]!.number,
          indexOfKey: (key) => {
            if (typeof key !== 'number' || !Number.isInteger(key) || lines.length === 0) return -1;
            const index = key - lines[0]!.number;
            return index >= 0 && index < lines.length ? index : -1;
          },
        },
      };
    }
    return this.sourceMemo.source;
  }
  private rowRenderState?: { highlightByLine: Map<number, LyraHighlight>; highlightOwnerLines: Map<LyraHighlight, number>; matchedLineNumbers: Set<number>; activeMatchLineNumber: number | null };
  private readonly renderTerminalLine = (item: unknown): TemplateResult => {
    const state = this.rowRenderState!;
    return this.renderLine(item as TerminalLine, state.highlightByLine, state.highlightOwnerLines, state.matchedLineNumbers, state.activeMatchLineNumber);
  };
  private explicitRowRefresh = false;
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.explicitRowRefresh = true;
    super.requestUpdate(...args);
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const explicitRefresh = this.explicitRowRefresh;
    this.explicitRowRefresh = false;
    if (explicitRefresh || ['highlights', 'activeHighlightId', 'locale', 'strings', 'scrollTargetLineNumber'].some(key => changed.has(key))) {
      this.renderRoot.querySelector<HTMLElement & { requestUpdate(name?: PropertyKey): void }>(tag('virtual-list'))?.requestUpdate('renderItem');
    }
    // An unchanged activeItemId does not scroll again. A new one cancels pending corrections
    // and may already look visible at estimated heights. Align the tail explicitly in both cases.
    if (this.followReengaged(changed) && this.output.lines.length) {
      const list = this.renderRoot.querySelector<HTMLElement & {
        updateComplete: Promise<boolean>;
        scrollToIndex(index: number, options?: { align?: 'end'; behavior?: 'auto' }): void;
      }>(tag('virtual-list'));
      // After the list's own pending update, so its geometry already reflects the current rows.
      void list?.updateComplete.then(() => {
        if (this.follow && list.isConnected && this.output.lines.length) list.scrollToIndex(this.lines.length - 1, { align: 'end', behavior: 'auto' });
      });
    }
  }

  override render(): TemplateResult {
    const hasToolbar = !this.withoutCopy || this.downloadable;
    const ariaLabel = normalizeLabel(this.accessibleLabel) ?? this.localize('terminalLabel');
    // Computed once per render, then consumed with O(1) lookups inside renderLine() for every
    // visible row -- rather than each row independently re-scanning `highlights`/`searchMatches`.
    const { perLine: highlightByLine, owners: highlightOwnerLines } = this.resolvedHighlightLines();
    const matchedLineNumbers = this.matchedLineNumbers();
    const activeMatchLineNumber = this.searchMatches[this.searchActiveIndex]?.lineNumber ?? null;
    this.rowRenderState = { highlightByLine, highlightOwnerLines, matchedLineNumbers, activeMatchLineNumber };
    return html`
      <div part="base">
        <div part="announcer" class="sr-only" aria-hidden="true"></div>
        ${hasToolbar
          ? html`
              <div part="toolbar">
                ${!this.withoutCopy
                  ? html`<button part="copy-button" data-agent-action="neutral" type="button" data-copy-status=${this.copyFeedback.status} @click=${this.onCopy}>
                      ${this.copyFeedback.status === 'success'
                        ? this.localize('copied')
                        : this.copyFeedback.status === 'error'
                          ? this.localize('copyFailed')
                          : this.localize('copy')}
                    </button>`
                  : nothing}
                ${this.downloadable
                  ? html`<button part="download-button" data-agent-action="neutral" type="button" @click=${this.onDownload}>
                      ${this.localize('terminalDownload')}
                    </button>`
                  : nothing}
              </div>
            `
          : nothing}
        ${this.outputOmitted ? html`<p part="limit" role="note">${this.localize('terminalOutputTruncated')}</p>` : nothing}
        <div
          part="viewport"
          role="log"
          aria-live="off"
          aria-label=${ariaLabel}
          @keydown=${this.onViewportKeyDown}
        >
          <lr-virtual-list
            exportparts="line:line, line-interactive:line-interactive, line-highlight-accent:line-highlight-accent, line-highlight-success:line-highlight-success, line-highlight-warning:line-highlight-warning, line-highlight-danger:line-highlight-danger, line-highlight-neutral:line-highlight-neutral, line-match:line-match, line-active-match:line-active-match"
            .source=${this.lineSource()}
            .renderItem=${this.renderTerminalLine}
            .activeItemId=${this.scrollTargetLineNumber ?? ''}
            row-height=${this.withoutWrap ? '24' : 'auto'}
            @lr-visible-range-change=${this.onVisibleRangeChanged}
            @lr-virtual-scroll=${this.stopVirtualScroll}
          ></lr-virtual-list>
          ${!this.follow && this.lines.length > 0
            ? html`<button part="jump-to-latest" data-agent-action="brand" type="button" @click=${this.jumpToLatest}>
                ${this.localize('jumpToLatest')}
              </button>`
            : nothing}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-terminal': LyraTerminal;
  }
}
