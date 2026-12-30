import { keyed } from 'lit/directives/keyed.js';
import { ViewerLinks, type LyraViewerLinks } from '../../../internal/viewer-links.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';
import { scrollRegion } from './scroll-region-directive.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { templateContent } from 'lit/directives/template-content.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { terminalTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { DocumentAnchorTargetBase as DocumentAnchorTarget, prioritizedHighlightCandidates, type LyraAnchorTargetEventMap } from '../../../internal/anchor-target-base.js';
import type { LyraAnchor, LyraAnchorKind, LyraHighlight } from '../../../internal/document-anchors.js';
import { DEFAULT_MAX_RESOURCE_BYTES, isResourceLimitError, LyraResourceLimitError, LyraUserFacingError } from '../../../internal/resource-loader.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import { finiteCount } from '../../../internal/numbers.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { ansiSegmentStyle, createAnsiParser } from '../../../internal/ansi.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { styles } from './notebook-viewer.styles.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { sanitizePassiveMarkupFragment } from '../../../internal/passive-markup.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { resolveViewerSource, type LyraViewerSource } from '../viewer-source.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { boundedViewerSearchQuery, VIEWER_SEARCH_QUERY_LIMIT, ViewerSearchWorkBudget } from '../viewer-search-limits.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { renderHighlightLimit } from '../../../internal/highlight-limit-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_imageViewerHighlightsLimited, LYRA_DEFAULT_loading, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_documentViewerMissingSanitizer, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_notebookViewerCodeCell, LYRA_DEFAULT_notebookViewerErrorOutput, LYRA_DEFAULT_notebookViewerFullOutput, LYRA_DEFAULT_notebookViewerInPrompt, LYRA_DEFAULT_notebookViewerInPromptEmpty, LYRA_DEFAULT_notebookViewerInvalid, LYRA_DEFAULT_notebookViewerLabel, LYRA_DEFAULT_notebookViewerMarkdownCell, LYRA_DEFAULT_notebookViewerRawCell, LYRA_DEFAULT_notebookViewerTooManyCells, LYRA_DEFAULT_notebookViewerUnrenderedOutput, LYRA_DEFAULT_notebookViewerUnsupportedVersion } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const MAX_CELLS = 2000;
const MAX_OUTPUTS = 20_000;
const MAX_JSON_NODES = 100_000;
const SUPPORTED_MAJOR = 4;
const SUPPORTED_MINORS = [0, 1, 2, 3, 4, 5];
/** Cells painted per `repaintHighlights()` pass. */
const MAX_NOTEBOOK_PAINTED_HIGHLIGHTS = 100;

interface NotebookOutput {
  readonly output_type: 'stream' | 'error' | 'display_data' | 'execute_result';
  readonly name?: 'stdout' | 'stderr';
  readonly text?: string | readonly string[];
  readonly ename?: string;
  readonly evalue?: string;
  readonly traceback?: readonly string[];
  readonly data?: Readonly<Record<string, unknown>>;
}
interface NotebookCell {
  readonly cell_type: 'markdown' | 'code' | 'raw';
  readonly id?: string;
  readonly source: string | readonly string[];
  readonly execution_count?: number | null;
  readonly outputs?: readonly NotebookOutput[];
  readonly metadata?: Readonly<{ language_info?: unknown }>;
}
interface NotebookDoc {
  readonly nbformat: number;
  readonly nbformat_minor: number;
  readonly cells: readonly NotebookCell[];
  readonly metadata?: Readonly<{
    language_info?: Readonly<{ name?: string }>;
    kernelspec?: Readonly<{ language?: string }>;
  }>;
}

const OMIT_NOTEBOOK_SNAPSHOT = Symbol('omit-notebook-snapshot');

function invalidNotebookSnapshot(): NotebookDoc {
  return Object.freeze({}) as NotebookDoc;
}

interface NotebookSnapshotTask {
  readonly source: object;
  readonly target: unknown[] | Record<string, unknown>;
  readonly keys: readonly string[];
  readonly array: boolean;
}

function isNotebookRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    // A revoked proxy throws from Array.isArray(); it is no notebook.
    return false;
  }
}

/** Custom-prototype JSON records are valid notebook payloads, but class/platform instances are
 * not. Admit an ordinary/null-prototype record or one data-only prototype layer; the prototype's
 * keys are never enumerated or copied. */
function isNotebookDataRecord(value: object): boolean {
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === null) return true;
    const parent = Object.getPrototypeOf(prototype);
    const constructor = Object.getOwnPropertyDescriptor(prototype, 'constructor');
    if (parent === null) {
      return !constructor || (
        'value' in constructor &&
        typeof constructor.value === 'function' &&
        constructor.value.name === 'Object'
      );
    }
    if (constructor) return false;
    const parentConstructor = Object.getOwnPropertyDescriptor(parent, 'constructor');
    return Boolean(
      Object.getPrototypeOf(parent) === null &&
      parentConstructor &&
      'value' in parentConstructor &&
      typeof parentConstructor.value === 'function' &&
      parentConstructor.value.name === 'Object'
    );
  } catch {
    return false;
  }
}

/** Notebook assignments need their own schema-domain budget: unlike the generic public collection
 * boundary, nbformat explicitly permits custom-prototype JSON records and validates up to 100,000
 * JSON nodes. Reflection stays local to this opt-in boundary; values are read only from own data
 * descriptors, traversal is iterative, repeated object references fail atomically, and every
 * admitted container is frozen before the setter publishes it. */
function snapshotNotebookDocument(value: unknown): NotebookDoc | typeof OMIT_NOTEBOOK_SNAPSHOT {
  if (!isNotebookRecord(value))
    return OMIT_NOTEBOOK_SNAPSHOT;

  let remaining = MAX_JSON_NODES;
  const seen = new WeakSet<object>();
  const created: Array<unknown[] | Record<string, unknown>> = [];
  const pending: NotebookSnapshotTask[] = [];

  const createContainer = (
    source: object
  ): unknown[] | Record<string, unknown> | typeof OMIT_NOTEBOOK_SNAPSHOT => {
    let array = false;
    try {
      array = Array.isArray(source);
    } catch {
      return OMIT_NOTEBOOK_SNAPSHOT;
    }
    let keys: string[];
    let target: unknown[] | Record<string, unknown>;
    if (array) {
      let lengthDescriptor: PropertyDescriptor | undefined;
      try {
        lengthDescriptor = Object.getOwnPropertyDescriptor(source, 'length');
      } catch {
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (
        !lengthDescriptor ||
        !('value' in lengthDescriptor) ||
        typeof lengthDescriptor.value !== 'number' ||
        !Number.isSafeInteger(lengthDescriptor.value) ||
        lengthDescriptor.value < 0 ||
        lengthDescriptor.value > remaining
      )
        return OMIT_NOTEBOOK_SNAPSHOT;
      keys = Array.from({ length: lengthDescriptor.value }, (_, index) => String(index));
      target = new Array(lengthDescriptor.value) as unknown[];
    } else {
      if (!isNotebookDataRecord(source)) return OMIT_NOTEBOOK_SNAPSHOT;
      try {
        // Own-key reflection is intentionally confined to this notebook-specific boundary. The
        // generic LyraElement snapshot rejects custom prototypes because no incremental own-key
        // reflection API exists; nbformat's 100k domain budget governs the resulting projection.
        keys = Object.keys(source);
      } catch {
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (keys.length > remaining) return OMIT_NOTEBOOK_SNAPSHOT;
      target = {};
    }
    seen.add(source);
    created.push(target);
    pending.push({ source, target, keys, array });
    return target;
  };

  remaining -= 1;
  const root = createContainer(value);
  if (root === OMIT_NOTEBOOK_SNAPSHOT) return root;

  while (pending.length) {
    const task = pending.pop()!;
    for (const key of task.keys) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(task.source, key);
      } catch {
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (!descriptor) {
        if (task.array) continue;
        return OMIT_NOTEBOOK_SNAPSHOT;
      }
      if (!descriptor.enumerable || !('value' in descriptor))
        return OMIT_NOTEBOOK_SNAPSHOT;
      if (remaining <= 0) return OMIT_NOTEBOOK_SNAPSHOT;
      remaining -= 1;
      const entry = descriptor.value as unknown;
      let snapshot = entry;
      if (entry !== null && (typeof entry === 'object' || typeof entry === 'function')) {
        if (typeof entry === 'function' || seen.has(entry))
          return OMIT_NOTEBOOK_SNAPSHOT;
        snapshot = createContainer(entry);
        if (snapshot === OMIT_NOTEBOOK_SNAPSHOT) return snapshot;
      }
      Object.defineProperty(task.target, key, {
        value: snapshot,
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
  }

  for (let index = created.length - 1; index >= 0; index -= 1)
    Object.freeze(created[index]!);
  return root as unknown as NotebookDoc;
}

/** Rendered cells passed `isNotebookShape()`, which requires a text `source`. */
function joinSource(source: string | readonly string[]): string {
  return typeof source === 'string' ? source : source.join('');
}

function isDenseArray(value: readonly unknown[]): boolean {
  for (let index = 0; index < value.length; index++) {
    if (!Object.prototype.hasOwnProperty.call(value, index)) return false;
  }
  return true;
}

function joinText(text: unknown): string {
  if (typeof text === 'string') return text;
  return Array.isArray(text) && isDenseArray(text) && text.every((item) => typeof item === 'string')
    ? text.join('')
    : '';
}

/** A traceback as lines; a single string (accepted by validation) is one line, not characters. */
function tracebackLines(traceback: unknown): readonly string[] {
  if (typeof traceback === 'string') return [traceback];
  return Array.isArray(traceback) ? traceback as readonly string[] : [];
}

/** Whether a MIME payload is non-empty text, without joining its chunks. */
function hasMimeText(data: Readonly<Record<string, unknown>>, mime: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(data, mime)) return false;
  const value = data[mime];
  if (typeof value === 'string') return value !== '';
  return Array.isArray(value) && isDenseArray(value) && value.every((item) => typeof item === 'string')
    && value.some((item) => item !== '');
}

/** The joined text of a text-bearing MIME payload, or '' when it is absent or not text. */
function mimeText(data: Readonly<Record<string, unknown>>, mime: string): string {
  return Object.prototype.hasOwnProperty.call(data, mime) ? joinText(data[mime]) : '';
}

/** Reads up to `maxLength` code units of a text-bearing MIME payload without joining past the budget. */
function boundedMimeText(
  data: Readonly<Record<string, unknown>>,
  mime: string,
  maxLength: number,
): { text: string; truncated: boolean } {
  const value = data[mime];
  if (typeof value === 'string') {
    return value.length > maxLength
      ? { text: value.slice(0, maxLength), truncated: true }
      : { text: value, truncated: false };
  }
  const chunks: string[] = [];
  let length = 0;
  for (const part of value as readonly string[]) {
    if (length + part.length > maxLength) {
      chunks.push(part.slice(0, maxLength - length));
      return { text: chunks.join(''), truncated: true };
    }
    chunks.push(part);
    length += part.length;
  }
  return { text: chunks.join(''), truncated: false };
}

/** Keys and primitive values of a validated JSON output, the text `lr-json-viewer` shows. */
function* jsonSearchParts(value: unknown, budget: ViewerSearchWorkBudget, inspection: ViewerSearchWorkBudget): Generator<string> {
  const pending: unknown[] = [value];
  while (pending.length) {
    const current = pending.pop();
    // An empty container yields no text, so each visited node is charged on its own.
    if (!inspection.consume('')) {
      budget.complete = false;
      return;
    }
    if (current === null || typeof current !== 'object') {
      yield String(current);
      yield ' ';
      continue;
    }
    if (Array.isArray(current)) {
      for (let index = current.length - 1; index >= 0; index--) pending.push(current[index]);
      continue;
    }
    const entries = Object.entries(current as Record<string, unknown>);
    // A key is a string, so it pops (and is searched) just ahead of its own value.
    for (let index = entries.length - 1; index >= 0; index--) pending.push(entries[index]![1], entries[index]![0]);
  }
}

function* notebookSearchTextParts(text: unknown): Generator<string> {
  if (typeof text === 'string') {
    yield text;
    return;
  }
  if (!Array.isArray(text) || !isDenseArray(text)) return;
  for (const part of text) if (typeof part === 'string') yield part;
}

const OUTPUT_BLOCKS = new Set([
  'address', 'article', 'aside', 'blockquote', 'br', 'caption', 'dd', 'div', 'dl', 'dt', 'figcaption',
  'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol',
  'p', 'pre', 'section', 'table', 'td', 'text', 'th', 'tr', 'ul',
]);

/** Read the passive fragment without changing the renderer's template. Inline runs stay joined
 *  and the browser has already decoded character references. Avoid recursion on deep outputs. */
function visibleMarkupText(root: DocumentFragment): string {
  let text = '';
  let separator = false;
  let node: Node | null = root.firstChild;
  while (node && node !== root) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (separator && text) text += ' ';
      text += node.textContent;
      separator = false;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as Element;
      if (!element.hasAttribute('hidden')) {
        if (OUTPUT_BLOCKS.has(element.localName)) separator = true;
        if (element.firstChild) {
          node = element.firstChild;
          continue;
        }
      }
    }
    while (!node.nextSibling && node.parentNode !== root) {
      node = node.parentNode!;
      if (OUTPUT_BLOCKS.has((node as Element).localName)) separator = true;
    }
    node = node.nextSibling;
  }
  return text;
}

/** Searches only what `renderOutput()` shows for each output.
 *  `budget` charges the visible text a pass folds and matches; `inspection` separately charges the
 *  raw input stripped before it (markup, ANSI escapes, JSON structure), so neither can exceed the
 *  per-pass ceiling and exhausting either reports a lower bound. */
function* notebookOutputSearchParts(
  outputs: readonly NotebookOutput[],
  budget: ViewerSearchWorkBudget,
  inspection: ViewerSearchWorkBudget,
  markupText: (output: NotebookOutput, text: string, mime: string, truncated: boolean) => string,
): Generator<string> {
  for (const output of outputs) {
    if (output.output_type === 'stream' || output.output_type === 'error') {
      const parser = createAnsiParser();
      const parts = output.output_type === 'stream'
        ? notebookSearchTextParts(output.text)
        : [`${output.ename ?? ''}: ${output.evalue ?? ''}`, ...tracebackLines(output.traceback)];
      let first = true;
      for (const part of parts) {
        if (!first && output.output_type === 'error') yield '\n';
        first = false;
        for (let offset = 0; offset < part.length; offset += 4096) {
          // Escape sequences are stripped before the joined text is charged, so charge the raw input.
          const chunk = part.slice(offset, offset + 4096);
          if (!inspection.consume(chunk)) {
            budget.complete = false;
            return;
          }
          for (const segment of parser.push(chunk)) yield segment.text;
        }
      }
      yield ' ';
      continue;
    }
    const data = output.data;
    if (data && Object.prototype.hasOwnProperty.call(data, 'text/plain')) {
      yield* notebookSearchTextParts(data['text/plain']);
      yield ' ';
    }
    if (data && !hasMimeText(data, 'image/png') && !hasMimeText(data, 'image/jpeg')) {
      const mime = hasMimeText(data, 'image/svg+xml')
        ? 'image/svg+xml'
        : hasMimeText(data, 'text/html') ? 'text/html' : '';
      if (mime) {
        // Tags, comments and script/style text are stripped before the joined text is charged, so
        // the raw markup this pass inspects is charged to the inspection ceiling.
        const { text, truncated } = boundedMimeText(data, mime, Math.min(budget.remainingWork, inspection.remainingWork));
        if (text) inspection.consume(text);
        if (text) yield markupText(output, text, mime, truncated);
        if (truncated) budget.complete = false;
      } else if (Object.prototype.hasOwnProperty.call(data, 'application/json')) {
        const json = data['application/json'];
        if (typeof json === 'string') yield json;
        else yield* jsonSearchParts(json, budget, inspection);
      }
    }
    yield ' ';
  }
}

function isTextValue(value: unknown): value is string | readonly string[] {
  return typeof value === 'string' ||
    (Array.isArray(value) && isDenseArray(value) && value.every((item) => typeof item === 'string'));
}

function isJsonValue(value: unknown): boolean {
  const pending: unknown[] = [value];
  let nodes = 0;
  while (pending.length) {
    const current = pending.pop();
    if (++nodes > MAX_JSON_NODES) return false;
    if (current === null || typeof current === 'string' || typeof current === 'boolean') continue;
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) return false;
      continue;
    }
    if (Array.isArray(current)) {
      if (current.length > MAX_JSON_NODES - nodes - pending.length) return false;
      for (let index = current.length - 1; index >= 0; index--) pending.push(current[index]);
      continue;
    }
    if (typeof current !== 'object') return false;
    for (const key in current) {
      if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
      if (pending.length >= MAX_JSON_NODES - nodes) return false;
      pending.push((current as Record<string, unknown>)[key]);
    }
  }
  return true;
}

function isNotebookOutput(value: unknown): value is NotebookOutput {
  if (typeof value !== 'object' || value === null) return false;
  const output = value as Record<string, unknown>;
  if (!['stream', 'error', 'display_data', 'execute_result'].includes(output['output_type'] as string)) return false;
  if (output['text'] !== undefined && !isTextValue(output['text'])) return false;
  if (output['traceback'] !== undefined && !isTextValue(output['traceback'])) return false;
  if (output['ename'] !== undefined && typeof output['ename'] !== 'string') return false;
  if (output['evalue'] !== undefined && typeof output['evalue'] !== 'string') return false;
  if (output['name'] !== undefined && output['name'] !== 'stdout' && output['name'] !== 'stderr') return false;
  const data = output['data'];
  if (data === undefined) return true;
  if (!isNotebookRecord(data)) return false;
  const mimeData = data;
  for (const [mime, payload] of Object.entries(mimeData)) {
    if (mime === 'application/json') {
      if (typeof payload === 'string') {
        try {
          if (!isJsonValue(JSON.parse(payload))) return false;
        } catch {
          return false;
        }
      } else if (!isJsonValue(payload)) return false;
    } else if (!isTextValue(payload) && !isJsonValue(payload)) {
      return false;
    }
  }
  return true;
}

function isNotebookShape(value: unknown): value is NotebookDoc {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (!Number.isInteger(v['nbformat']) || !Number.isInteger(v['nbformat_minor']) || !Array.isArray(v['cells'])) return false;
  const metadata = v['metadata'];
  if (metadata !== undefined) {
    if (!isNotebookRecord(metadata)) return false;
    for (const [section, field] of [['language_info', 'name'], ['kernelspec', 'language']] as const) {
      const entry = metadata[section];
      if (entry === undefined) continue;
      if (!isNotebookRecord(entry)) return false;
      const language = entry[field];
      if (language !== undefined && typeof language !== 'string') return false;
    }
  }
  const cells = v['cells'];
  let outputCount = 0;
  for (let index = 0; index < cells.length; index++) {
    if (!Object.prototype.hasOwnProperty.call(cells, index)) return false;
    const value = cells[index];
    if (typeof value !== 'object' || value === null) return false;
    const cell = value as Record<string, unknown>;
    if (!['markdown', 'code', 'raw'].includes(cell['cell_type'] as string)) return false;
    if (!isTextValue(cell['source'])) return false;
    if (cell['id'] !== undefined && typeof cell['id'] !== 'string') return false;
    if (cell['execution_count'] !== undefined && cell['execution_count'] !== null &&
        (!Number.isInteger(cell['execution_count']) || (cell['execution_count'] as number) < 0)) return false;
    if (cell['outputs'] === undefined) continue;
    if (!Array.isArray(cell['outputs'])) return false;
    if (!isDenseArray(cell['outputs'])) return false;
    outputCount += cell['outputs'].length;
    if (outputCount > MAX_OUTPUTS || !cell['outputs'].every(isNotebookOutput)) return false;
  }
  return true;
}

type NotebookState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; doc: NotebookDoc; src: string }
  | { kind: 'error'; message: () => string };

/** Which DOMPurify profile to sanitize an embedded output under -- `svg` output enables the
 *  `svg`/`svgFilters` profiles, `html` uses DOMPurify's default profile. */
type SanitizeProfile = 'svg' | 'html';

/** Effective source authority. Inline values win by presence (including an empty string); clearing
 *  them returns authority to the already configured URL without requiring a `src` reassignment. */
export type LyraNotebookViewerSource = LyraViewerSource<NotebookDoc | string>;

export interface LyraNotebookViewerEventMap extends LyraAnchorTargetEventMap {
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-load': CustomEvent<{ cellCount: number; language: string }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
}

class LyraNotebookViewerBase extends LyraElement<LyraNotebookViewerEventMap> {}

/**
 * `<lr-notebook-viewer>` — read-only Jupyter notebook (nbformat 4.x) renderer, composing existing
 * components per cell. Execution is a hard non-goal.
 *
 * Markdown cells render through `<lr-markdown>`, code cells through `<lr-code-block>` (using the
 * notebook's kernel language for syntax highlighting), and raw cells as plain preformatted text. A
 * code cell's `execute_result`/`display_data` outputs prefer, in order, `image/png`, `image/jpeg`,
 * `image/svg+xml` (sanitized), `text/html` (sanitized), `application/json` (via `<lr-json-viewer>`),
 * then `text/plain`. Stream/error outputs (tinted `danger` for stderr/tracebacks) interpret embedded
 * ANSI SGR color/style escapes via the shared `internal/ansi.ts` parser, same as `<lr-terminal>`.
 * Sanitizing raw HTML/SVG
 * output markup lazy-loads the optional peer dependency `dompurify` via `dompurify-loader.ts`; when
 * that peer isn't installed, the output renders a localized notice instead of raw markup.
 * Sanitized `text/html` output uses the passive-document profile: form controls and
 * custom elements are unwrapped to ordinary text/children where safe, remote navigation/resource
 * attributes are removed, and only inline base64 raster image sources render. Sanitized
 * `image/svg+xml` output is likewise network-silent: animation is removed and
 * only same-document fragment references or inline base64 raster image references survive.
 * Markdown, HTML and SVG links go through the viewer's link policy without live href attributes.
 *
 * Cells are virtualized through `<lr-virtual-list>` so a notebook with many cells stays cheap to
 * scroll. `node-path` anchors resolve `path[0]` as a cell index; `fragment` anchors resolve a cell's
 * own `id`.
 *
 * Identified virtual cells use the same key for active paint and navigation. Repeating an anchor
 * returns to that cell after manual scrolling; max-height also bounds the virtual scroll viewport.
 * Adopts `DocumentAnchorTarget`: `scrollToAnchor()`/the declarative `anchor` property resolve
 * through the cell-granularity model above, and `highlights`/`activeHighlightId` resolve through
 * that exact same model (`resolveAnchorCellIndex()`), not a pixel-precise text range within a
 * cell's own rendered markdown/code/output -- this viewer's addressable unit is the cell, matching
 * its `anchorKinds`. A `highlights` entry whose anchor resolves paints its matched cell with a
 * `cell-highlighted` part plus a tone-specific `cell-highlighted-<tone>` part (`accent` default,
 * `success`, `warning`, `danger`, `neutral`); the entry whose `id` equals `activeHighlightId`
 * additionally carries `cell-highlight-active`. Unlike docx-viewer/ebook-viewer there is no raw
 * markup to imperatively wrap or annotate -- cells are already declaratively re-rendered by Lit on
 * every `highlights`/`activeHighlightId`/load-state change, so `repaintHighlights()` just recomputes
 * that per-cell mapping ahead of the next render pass. `lr-highlight-activate` and `lr-text-select`
 * are present on this component's event map only because it's inherited, structurally, from the
 * shared `LyraAnchorTargetEventMap` every `DocumentAnchorTarget` adopter carries -- neither is
 * actually emitted by this viewer: there is no keyboard-accessible highlight-activation surface
 * (docx-viewer's/ebook-viewer's own click-to-activate needs a raw content DOM to hit-test or an
 * annotation-click callback, neither of which this cell-level model has). Selections within cell
 * content do not identify a whole cell, so they do not produce a selection anchor.
 *
 * `search()`/`searchNext()`/`searchPrevious()`/`clearSearch()` follow the shared viewer search
 * contract (`internal/text-viewer-target.ts`'s `LyraTextViewerTarget`): `search()` resolves the
 * match count and the two navigation methods resolve `true` once the active match moved, `false`
 * when there is nothing to move to. A find-in-page host can therefore drive this viewer through the
 * same typed surface as every other one.
 *
 * Parsed `notebook` assignments are synchronously clone-owned and recursively frozen. Mutate a
 * copy and reassign it to update the viewer; later changes to the source object are not observed.
 *
 * @customElement lr-notebook-viewer
 * @event lr-link-activate - Cancelable. A document link was activated. `detail: { href: string }`
 *   contains the resolved HTTP(S) destination. Cancel to veto opening in native mode.
 * @event lr-load - Fired once a notebook has been parsed and validated. `detail: { cellCount,
 *   language }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes, including source-reset and effective-locale re-evaluation. `detail: { query,
 *   matchCount, matchCountExact, activeIndex }`. Notebook validation caps the corpus at 2,000
 *   cells and search retains at most one match per cell. Search accepts at most 4,096 query code
 *   units and scans at most 4,000,000 source/output code units; a false `matchCountExact` makes the
 *   returned count a lower bound after either ceiling is reached.
 * @event lr-viewer-diagnostic - Reports a recoverable dompurify failure or an over-limit rich output
 *   (`notebook-sanitizer-unavailable`, `notebook-output-too-large`) while the fallback remains visible.
 * @event lr-render-error - Fired when fetching, parsing, or validating the notebook fails.
 *   `detail: { error }`.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. Non-cancelable. `detail: { found }`.
 * @csspart base - The root scroll container.
 * @csspart cell - One cell row (`data-cell-type`, `data-active`, `data-highlighted`).
 * @csspart cell-active - Added alongside `cell` on the cell currently targeted by an anchor or the
 *   active search match. A second part name rather than an attribute selector, because Shadow Parts
 *   forbids an attribute selector after `::part()`.
 * @csspart cell-highlighted - Added alongside `cell` on a cell matched by a `highlights` entry.
 *   Always paired with a tone-specific `cell-highlighted-<tone>` part below (a second part name
 *   rather than an attribute selector, for the same Shadow Parts reason as `cell-active`).
 * @csspart cell-highlighted-accent - Tone-specific highlight styling hook (the default tone).
 * @csspart cell-highlighted-success - Tone-specific highlight styling hook.
 * @csspart cell-highlighted-warning - Tone-specific highlight styling hook.
 * @csspart cell-highlighted-danger - Tone-specific highlight styling hook.
 * @csspart cell-highlighted-neutral - Tone-specific highlight styling hook.
 * @csspart cell-highlight-active - Added alongside `cell-highlighted`/`cell-highlighted-<tone>` when
 *   the matched highlight's `id` equals `activeHighlightId`.
 * @csspart cell-gutter - The `In [n]`/`Out [n]` label column.
 * @csspart cell-source - A cell's source content.
 * @csspart raw-source - A horizontally scrollable raw-cell source surface; a tab stop only while it
 *   overflows, so a keyboard user can scroll it.
 * @csspart outputs - The wrapper around a code cell's outputs.
 * @csspart output - One output (`data-output-type`, `data-stream`).
 * @csspart output-error - Added alongside `output` on a stderr stream or an error output.
 * @csspart error-output-label - The label introducing an error output's traceback.
 * @csspart output-image - Raster image output; shrinks to the cell width.
 * @csspart output-loading - Visually hidden loading text shown while sanitized output resolves.
 * @csspart output-stream-label - Visually hidden "Error output" prefix on a stderr stream.
 * @csspart output-toggle - Expands/collapses a long text output; its visible name stays
 *   constant (`notebookViewerFullOutput`) while `aria-expanded` reports the state.
 * @csspart error - The error region, and the notice, above the content, that a part of the viewer could not be loaded.
 * @csspart spinner - Visible ordinary loading content with a motion-safe progress indicator.
 * @csspart limit - Localized notice shown while only the first highlights are drawn.
 * @cssprop [--lr-notebook-viewer-max-height=none] - Maximum block size of the scrollable body
 *   before it scrolls internally. Also settable via the `max-height` property. Unset, the cell
 *   list still scrolls internally past `--lr-virtual-list-height` (`24rem` by default); an explicit
 *   `none` removes that cap.
 * @cssprop [--lr-notebook-viewer-active-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `[part="cell"]` currently targeted by an anchor or the active search match.
 * @cssprop [--lr-notebook-viewer-highlight-accent-bg=var(--lr-color-brand-quiet)] -
 *   Background of an `accent`-tone (the default) highlighted cell.
 * @cssprop [--lr-notebook-viewer-highlight-success-bg=var(--lr-color-success-quiet)] -
 *   Background of a `success`-tone highlighted cell.
 * @cssprop [--lr-notebook-viewer-highlight-warning-bg=var(--lr-color-warning-quiet)] -
 *   Background of a `warning`-tone highlighted cell.
 * @cssprop [--lr-notebook-viewer-highlight-danger-bg=var(--lr-color-danger-quiet)] -
 *   Background of a `danger`-tone highlighted cell.
 * @cssprop [--lr-notebook-viewer-highlight-neutral-bg=var(--lr-color-surface-raised)] -
 *   Background of a `neutral`-tone highlighted cell.
 * @cssprop [--lr-notebook-viewer-highlight-active-outline=var(--lr-focus-ring-color)] - Outline of
 *   the highlighted cell whose highlight `id` equals `activeHighlightId`.
 * @status stable
 * @since 4.0.0
 */
export class LyraNotebookViewer extends DocumentAnchorTarget(LyraNotebookViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    documentViewerMissingSanitizer: LYRA_DEFAULT_documentViewerMissingSanitizer,
    imageViewerHighlightsLimited: LYRA_DEFAULT_imageViewerHighlightsLimited,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    notebookViewerCodeCell: LYRA_DEFAULT_notebookViewerCodeCell,
    notebookViewerErrorOutput: LYRA_DEFAULT_notebookViewerErrorOutput,
    notebookViewerFullOutput: LYRA_DEFAULT_notebookViewerFullOutput,
    notebookViewerInPrompt: LYRA_DEFAULT_notebookViewerInPrompt,
    notebookViewerInPromptEmpty: LYRA_DEFAULT_notebookViewerInPromptEmpty,
    notebookViewerInvalid: LYRA_DEFAULT_notebookViewerInvalid,
    notebookViewerLabel: LYRA_DEFAULT_notebookViewerLabel,
    notebookViewerMarkdownCell: LYRA_DEFAULT_notebookViewerMarkdownCell,
    notebookViewerRawCell: LYRA_DEFAULT_notebookViewerRawCell,
    notebookViewerTooManyCells: LYRA_DEFAULT_notebookViewerTooManyCells,
    notebookViewerUnrenderedOutput: LYRA_DEFAULT_notebookViewerUnrenderedOutput,
    notebookViewerUnsupportedVersion: LYRA_DEFAULT_notebookViewerUnsupportedVersion,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'notebook',
  ]);
  // The generic collection snapshot rejects any custom-prototype record (including a benign
  // one-data-only-prototype-layer JSON payload nested inside `outputs[].data`), which would
  // silently reduce a well-formed notebook to an empty/invalid shape before this class's own
  // `notebook` setter ever runs. `notebook`'s own setter already performs its own schema-aware,
  // recursively-frozen clone (`snapshotNotebookDocument`) with its own bounded traversal, so the
  // raw object identity is preserved here and handed to that setter untouched.
  protected static override readonly identityCollectionObjectProperties =
    Object.freeze(['notebook']);

  static override styles = [LyraElement.styles, terminalTokens, styles, viewerLoadingStyles];

  /** URL to fetch and parse as a notebook. Ignored while `notebook` is present. */
  @property({ converter: declaredDefaultConverter('') }) src = '';

  /** Document links emit only (`event`, default), are inert (`off`), or open in a new tab
   * after an uncanceled activation (`native`). */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';

  private readonly documentLinks = new ViewerLinks(this, () =>
    this.loadState.kind === 'loaded' && (this.#_notebook !== undefined || this.loadState.src === this.src)
      ? this.loadState.doc : undefined,
    href => !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented);

  /** A parsed notebook document, or its raw JSON text. Presence wins over `src` (including `''`)
   *  and is parsed synchronously. Assigning `undefined` clears inline authority, invalidates its
   *  rendering/sanitization work, and immediately resumes the already configured `src`.
   *  Re-assigning the same document is a no-op. */
  @property({ attribute: false })
  get notebook(): NotebookDoc | string | undefined {
    return this.#_notebook;
  }
  set notebook(value: NotebookDoc | string | undefined) {
    if (value !== undefined && (value === this.#notebookSource || value === this.#_notebook)) return;
    this.#notebookSource = value;
    const old = this.#_notebook;
    const next = typeof value === 'string' || value === undefined
      ? value
      : (() => {
        const snapshot = snapshotNotebookDocument(value);
        return snapshot === OMIT_NOTEBOOK_SNAPSHOT
          ? invalidNotebookSnapshot()
          : snapshot;
      })();
    if (Object.is(old, next)) return;
    this.#_notebook = next;
    this.requestUpdate('notebook', old);
    if (next === undefined) {
      // A navigation started against the previous document must never land in the next one.
      this.cancelPendingAnchor();
      this.#beginSourceTransition(this.src ? 'loading' : 'idle');
      if (this.isConnected) this.#scheduleSourceLoad();
    } else {
      this.parseInline();
    }
  }
  #_notebook?: NotebookDoc | string;
  #notebookSource?: NotebookDoc | string;

  /** Readonly discriminated snapshot of the effective source authority. */
  get source(): LyraNotebookViewerSource {
    return resolveViewerSource(this.src, this.#_notebook);
  }
  /** Intentionally inert -- `source` is always derived live from `src`/`notebook`. A getter with
   *  no setter throws (in strict-mode module code, which every consumer runs) the moment
   *  anything assigns to it, including a stray `.source=${x}` template binding; this no-op keeps
   *  that assignment harmless instead of throwing from inside framework internals. */
  set source(_value: LyraNotebookViewerSource) {
    // Deliberate no-op; see getter doc comment above.
  }

  /** Display name used as the viewer's accessible label. */
  @property({ converter: declaredDefaultConverter('') }) name = '';

  /** A plain-text output longer than this many lines renders collapsed behind a toggle. `0`
   *  disables collapsing. */
  @property({ converter: blankNumberConverter(40), attribute: 'output-collapse-lines' }) outputCollapseLines = 40;

  /** A CSS length (e.g. `"30rem"`) or `"none"`. Unset, the cell list scrolls internally past
   *  `--lr-virtual-list-height` (`24rem` by default); setting a length caps the viewer there, and
   *  `"none"` removes that cap. Invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';

  /** Anchor kinds this component resolves via `scrollToAnchor()`. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['node-path', 'fragment'];

  @state() private loadState: NotebookState = { kind: 'idle' };
  /** Keyed by `${cellIndex}:${outputIndex}` (a colon-separated string, not a packed number) --
   *  `cellIndex * 1000 + outputIndex` would collide once a cell holds >= 1000 outputs (e.g.
   *  cell 0's output 1000 and cell 1's output 0 both reduced to 1000). */
  @state() private expandedOutputs = new Set<string>();
  @state() private activeCellIndex: number | null = null;
  @state() private searchQuery = '';
  @state() private searchMatches: number[] = [];
  private searchMatchCountExact = true;
  @state() private activeSearchIndex = -1;
  @query(tag('virtual-list')) private virtualListEl?: LyraVirtualList;
  /** Ids that name exactly one cell. A repeated or empty id keys its rows by index instead, so
   *  every row key (and the active-row id derived from it) stays unique. */
  #uniqueCellIds: ReadonlySet<string> = new Set();
  /** First cell index per id, so a fragment anchor resolves without scanning every cell. */
  #firstCellIndexById: ReadonlyMap<string, number> = new Map();
  readonly #cellKey = (item: unknown, index: number): string | number => {
    const id = (item as NotebookCell).id;
    return id !== undefined && this.#uniqueCellIds.has(id) ? id : index;
  };
  /** Cell index -> the highest-priority `highlights` entry resolved against it, recomputed by
   *  `repaintHighlights()` (called from `willUpdate()`, ahead of the render pass that same property
   *  change already triggers -- a plain field, not `@state()`, is enough since nothing else needs to
   *  independently schedule an update for it). */
  private highlightedCells: ReadonlyMap<number, LyraHighlight> = new Map();
  private highlightTotal = 0;

  private get generation(): number { return this.#sourceHost.generation; }
  readonly #sourceHost = new ViewerSourceHostController<string>(this, {
    localize: this.localize.bind(this),
    initialSource: '',
    currentSource: () => this.src,
    load: (response, token) => this.#readDocument(response, token),
    onError: ({ failure, message }) => {
      this.loadState = { kind: 'error', message };
      this.emit('lr-render-error', { error: failure });
    },
    onDetached: () => this.#releaseDetachedNotebook(),
  });
  readonly #lazyParts = new LazyPartFailures(this, () => this.#sourceHost.announcements, () => this.localize('agentQuestionFormLoadFailed'));
  #lastSearchLocale = '';
  #sanitizerGeneration = 0;
  #sanitizerFailureReported = false;
  #oversizedOutputReported = false;
  #sourceLoadScheduled = false;

  /** `outputCollapseLines`, normalized to a finite non-negative integer (falling back to the
   *  property's own default of `40`) -- a raw `NaN` (e.g. an invalid `output-collapse-lines`
   *  attribute) would otherwise make `lines.length > outputCollapseLines` always false, silently
   *  disabling collapsing instead of falling back to the default threshold. */
  get #effectiveOutputCollapseLines(): number {
    return finiteCount(this.outputCollapseLines, 40);
  }

  #ensureNotebookCellChildren(): void {
    const list = this.renderRoot.querySelector<Element & { updateComplete?: Promise<unknown> }>(tag('virtual-list'));
    if (!list) return;
    if (list.shadowRoot) void this.#lazyParts.children('notebook-viewer', list.shadowRoot);
    const deferred = Promise.resolve(list.updateComplete).then(() => {
      if (!this.isConnected || !list.shadowRoot) return;
      return this.#lazyParts.children('notebook-viewer', list.shadowRoot);
    });
    trackLazyChildLoad(this, deferred);
  }

  readonly #onNotebookVisibleRange = (event: Event): void => {
    this.#stopOwnedEvent(event);
    const list = event.currentTarget as (Element & { shadowRoot: ShadowRoot | null }) | null;
    if (list?.shadowRoot) void this.#lazyParts.children('notebook-viewer', list.shadowRoot);
  };

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.loadState.kind === 'loaded') this.#ensureNotebookCellChildren();
    else this.#lazyParts.forget('children');
    this.#sourceHost.announceLoad(this.loadState);
    if (changed.has('src') && this.#_notebook === undefined) this.#scheduleSourceLoad();
    const locale = this.effectiveLocale;
    if (locale !== this.#lastSearchLocale) {
      const shouldRecompute = this.searchQuery !== '';
      this.#lastSearchLocale = locale;
      if (shouldRecompute) {
        this.scheduleAfterUpdate(() => {
          void this.search(this.searchQuery);
        }, 'search');
      }
    }
  }

  protected override anchorSource(): unknown { return this.#_notebook ?? this.src; }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('src') && this.#_notebook === undefined) {
      this.#beginSourceTransition(this.src ? 'loading' : 'idle');
    }
    if (changed.has('highlights') || changed.has('activeHighlightId') || changed.has('loadState')) {
      this.repaintHighlights();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const moved = this.#sourceHost.connect();
    if (moved && this.loadState.kind !== 'loading') return;
    if (this.hasUpdated && this.src && this.#_notebook === undefined) {
      this.#scheduleSourceLoad();
    }
    if (this.hasUpdated && this.#_notebook !== undefined && this.loadState.kind === 'loaded') {
      // A genuine disconnect cleared sanitizer results: repaint so visible outputs re-sanitize.
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    if (this.#_notebook === undefined && this.loadState.kind === 'loading') this.#sourceHost.cancel();
    this.#sourceHost.disconnect();
    super.disconnectedCallback();
    this.#sourceHost.scheduleDetach();
  }

  #releaseDetachedNotebook(): void {
    this.#sourceHost.cancel();
    this.#searchGeneration++;
    this.#sanitizerGeneration++;
    this.#sanitizedOutputCache = new WeakMap();
    this.sanitizationTasks.clear();
    this.#sanitizerFailureReported = false;
    this.#oversizedOutputReported = false;
    this.#sourceLoadScheduled = false;
    if (this.#_notebook === undefined) this.loadState = { kind: 'idle' };
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#sourceHost.adopted(); // a move into another document reloads there
  }

  private parseInline(): void {
    if (this.#_notebook === undefined) return;
    this.cancelPendingAnchor();
    this.#sourceHost.cancel();
    const generation = this.#sourceHost.generation;
    this.#resetParsedState();
    if (generation !== this.generation) return;
    this.loadState = { kind: 'idle' };
    if (typeof this.#_notebook === 'string' && this.#_notebook.length > DEFAULT_MAX_RESOURCE_BYTES) {
      // The same ceiling a fetched notebook gets, before any parse allocates for it.
      const error = new LyraResourceLimitError();
      this.loadState = { kind: 'error', message: () => this.localize('documentPreviewResourceTooLarge') };
      this.emit('lr-render-error', { error });
      return;
    }
    try {
      const raw = typeof this.#_notebook === 'string' ? JSON.parse(this.#_notebook) : this.#_notebook;
      this.setDoc(raw, generation);
    } catch (error) {
      this.loadState = { kind: 'error', message: () => this.localize('notebookViewerInvalid') };
      this.emit('lr-render-error', { error });
    }
  }

  #resetParsedState(): void {
    const shouldEmitSearchReset = this.searchQuery !== ''
      || this.searchMatches.length > 0
      || !this.searchMatchCountExact
      || this.activeSearchIndex !== -1;
    this.#sanitizerGeneration++;
    this.#sanitizedOutputCache = new WeakMap();
    this.sanitizationTasks.clear();
    this.#sanitizerFailureReported = false;
    this.#oversizedOutputReported = false;
    this.expandedOutputs = new Set();
    this.#clearSearchState();
    this.activeCellIndex = null;
    if (shouldEmitSearchReset) this.#emitSearchChange();
  }

  #beginSourceTransition(kind: 'idle' | 'loading'): void {
    this.#sourceHost.cancel();
    const generation = this.generation;
    this.#resetParsedState();
    if (generation !== this.generation) return;
    this.loadState = { kind };
  }

  #scheduleSourceLoad(): void {
    if (this.#sourceLoadScheduled) return;
    this.#sourceLoadScheduled = true;
    this.scheduleAfterUpdate(() => {
      this.#sourceLoadScheduled = false;
      if (this.isConnected && this.#_notebook === undefined) void this.loadFromSrc();
    });
  }

  private async loadFromSrc(): Promise<void> {
    if (!this.isConnected || this.#_notebook !== undefined) return;
    this.loadState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    await this.#sourceHost.begin(this.src);
  }

  async #readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const text = await this.#sourceHost.readText(response);
    if (this.#sourceHost.isStale(token)) return;
    this.setDoc(JSON.parse(text), token.generation);
  }

  private setDoc(raw: unknown, generation: number): void {
    if (generation !== this.generation) return;
    if (!isNotebookShape(raw)) {
      this.loadState = { kind: 'error', message: () => this.localize('notebookViewerInvalid') };
      this.emit('lr-render-error', { error: new Error('invalid notebook shape') });
      return;
    }
    if (raw.nbformat !== SUPPORTED_MAJOR || !SUPPORTED_MINORS.includes(raw.nbformat_minor)) {
      const version = `${raw.nbformat}.${raw.nbformat_minor}`;
      this.loadState = {
        kind: 'error',
        message: () => this.localize('notebookViewerUnsupportedVersion', undefined, { version }),
      };
      this.emit('lr-render-error', { error: new Error('unsupported nbformat version') });
      return;
    }
    if (raw.cells.length > MAX_CELLS) {
      this.loadState = { kind: 'error', message: () => this.localize('notebookViewerTooManyCells') };
      this.emit('lr-render-error', { error: new Error('too many cells') });
      return;
    }
    this.#resetParsedState();
    if (generation !== this.generation) return;
    const seen = new Set<string>();
    const repeated = new Set<string>();
    const firstIndex = new Map<string, number>();
    for (const [index, cell] of raw.cells.entries()) {
      if (!cell.id) continue;
      if (seen.has(cell.id)) repeated.add(cell.id);
      else firstIndex.set(cell.id, index);
      seen.add(cell.id);
    }
    for (const id of repeated) seen.delete(id);
    this.#uniqueCellIds = seen;
    this.#firstCellIndexById = firstIndex;
    this.loadState = { kind: 'loaded', doc: raw, src: this.src };
    const language = raw.metadata?.language_info?.name ?? raw.metadata?.kernelspec?.language ?? '';
    this.emit('lr-load', { cellCount: raw.cells.length, language });
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const index = this.#resolveAnchorCellIndex(anchor);
    if (index < 0) return false;
    return this.#activateCell(index, 'start');
  }

  /** `wanted` reports whether the search that asked for the cell is still the newest action. */
  async #activateCell(index: number, align: 'start' | 'auto', wanted: () => boolean = () => true): Promise<boolean> {
    const generation = this.generation;
    const ownerDocument = this.ownerDocument;
    this.activeCellIndex = index;
    if (!this.isConnected) return false;
    await this.updateComplete;
    if (!this.isConnected || this.ownerDocument !== ownerDocument || generation !== this.generation || this.activeCellIndex !== index) return false;
    const list = this.virtualListEl;
    if (!list) return false;
    await list.updateComplete;
    if (!this.isConnected || this.ownerDocument !== ownerDocument || generation !== this.generation || this.activeCellIndex !== index || !wanted()) return false;
    // An explicit jump also scrolls when the target is already active and has no reactive change.
    list.scrollToIndex(index, { align, behavior: 'auto' });
    await list.updateComplete;
    return this.isConnected && this.ownerDocument === ownerDocument && generation === this.generation && this.activeCellIndex === index;
  }

  /** Resolves an anchor to a cell index using this viewer's own addressable units -- `node-path`
   *  treats `path[0]` as a cell index, `fragment` matches a cell's own `id`. Shared by
   *  `applyAnchor()` (`scrollToAnchor()`/the declarative `anchor` property) and
   *  `repaintHighlights()` (`highlights` painting), since both resolve against the exact same
   *  cell-granularity anchor model. `-1` when nothing is loaded, the anchor kind isn't one of this
   *  viewer's `anchorKinds`, or the resolved index is out of range. */
  #resolveAnchorCellIndex(anchor: LyraAnchor): number {
    if (this.loadState.kind !== 'loaded') return -1;
    const cells = this.loadState.doc.cells;
    let index = -1;
    if (anchor.kind === 'node-path' && Number.isInteger(anchor.path[0])) index = anchor.path[0] as number;
    else if (anchor.kind === 'fragment') index = this.#firstCellIndexById.get(anchor.id) ?? -1;
    else return -1;
    if (index < 0 || index >= cells.length) return -1;
    return index;
  }

  /** Re-resolves every `highlights` entry against `resolveAnchorCellIndex()` and records, per
   *  matched cell index, the highest-priority entry targeting it (`prioritizedHighlightCandidates()`
   *  always orders an `activeHighlightId` match first, so it wins any same-cell collision).
   *  `renderCell()` reads this map to paint `cell-highlighted`/`cell-highlighted-<tone>`/
   *  `cell-highlight-active`. At most
   *  `MAX_NOTEBOOK_PAINTED_HIGHLIGHTS` cells are painted per pass; unresolved or colliding entries
   *  do not count toward that cap, and each entry resolves in constant time. Only `node-path`/
   *  `fragment` highlight anchors -- this viewer's own `anchorKinds` -- ever resolve; any other kind
   *  (e.g. a `text-quote` highlight authored for a different viewer) is silently skipped, exactly
   *  like that same anchor kind fed to `scrollToAnchor()`. */
  private repaintHighlights(): void {
    if (this.loadState.kind !== 'loaded') {
      if (this.highlightedCells.size > 0) this.highlightedCells = new Map();
      return;
    }
    const next = new Map<number, LyraHighlight>();
    let omitted: Set<number> | undefined;
    let limited = false;
    const candidates = prioritizedHighlightCandidates(this.highlights, this.activeHighlightId, kind => {
      if (kind === 'node-path' || kind === 'fragment') limited = true;
    });
    for (const highlight of candidates) {
      if (limited && next.size >= MAX_NOTEBOOK_PAINTED_HIGHLIGHTS) break;
      const index = this.#resolveAnchorCellIndex(highlight.anchor);
      if (index < 0 || next.has(index)) continue;
      if (next.size < MAX_NOTEBOOK_PAINTED_HIGHLIGHTS) next.set(index, highlight);
      else (omitted ??= new Set<number>()).add(index);
    }
    this.highlightTotal = limited ? Infinity : next.size + (omitted?.size ?? 0);
    this.highlightedCells = next;
  }

  /** Case-insensitive substring search over every accepted cell's joined source text and
   *  text-bearing outputs -- at most one match per cell. Queries are capped at 4,096 code units
   *  and one pass scans at most 4,000,000 source/output code units; `matchCountExact=false`
   *  identifies a truncated lower bound. */
  async search(query: string): Promise<number> {
    // A blank query is a cleared search, which a language change does not run again. One over the
    // length limit stays a rejected query.
    if (typeof query === 'string' && !query.trim() && query.length <= VIEWER_SEARCH_QUERY_LIMIT) query = '';
    // Caller data: a non-string query searches for nothing rather than throwing.
    if (typeof query !== 'string') query = '';
    const boundedQuery = boundedViewerSearchQuery(query, this.effectiveLocale);
    const q = boundedQuery.needle;
    const generation = ++this.#searchGeneration;
    const wasConnected = this.isConnected;
    this.searchQuery = query;
    this.#lastSearchLocale = this.effectiveLocale;
    this.searchMatchCountExact = boundedQuery.accepted;
    this.searchMatches = [];
    this.activeSearchIndex = -1;
    if (this.loadState.kind === 'loaded' && q && boundedQuery.accepted) {
      const cells = this.loadState.doc.cells;
      const needsMarkup = cells.some(cell => cell.outputs?.some(({ data }) =>
        data && (data['text/html'] !== undefined || data['image/svg+xml'] !== undefined)));
      const sanitizer = needsMarkup ? await loadDompurify() : null;
      if (generation !== this.#searchGeneration || (wasConnected && !this.isConnected)) return 0;
      const budget = new ViewerSearchWorkBudget();
      const inspection = new ViewerSearchWorkBudget();
      const markupText = (output: NotebookOutput, text: string, mime: string, truncated: boolean): string => {
        const cached = this.#sanitizedOutputCache.get(output);
        if (typeof cached === 'string') return '';
        if (cached && !truncated) return visibleMarkupText(cached.content);
        if (!sanitizer) return '';
        // Offscreen cells have no rendered template. Apply the same passive profile to only
        // the admitted input, without retaining a second DOM for virtualized outputs.
        try {
          return visibleMarkupText(sanitizePassiveMarkupFragment(sanitizer, text, this.ownerDocument,
            mime === 'image/svg+xml' ? 'passive-svg' : 'passive-document', { captureLinks: true }));
        } catch {
          return '';
        }
      };
      const matches: number[] = [];
      for (let index = 0; index < cells.length; index++) {
        const cell = cells[index]!;
        const sourceParts = typeof cell.source === 'string' ? [cell.source] : cell.source;
        const sourceMatch = budget.includesJoined(sourceParts, q, this.effectiveLocale);
        const outputMatch = sourceMatch
          ? false
          : budget.includesJoined(notebookOutputSearchParts(cell.outputs ?? [], budget, inspection, markupText), q, this.effectiveLocale);
        if (generation !== this.#searchGeneration) return 0;
        if (sourceMatch || outputMatch) matches.push(index);
        if (!budget.complete) {
          this.searchMatchCountExact = false;
          break;
        }
      }
      this.searchMatches = matches;
    }
    const count = this.searchMatches.length;
    this.activeSearchIndex = count ? 0 : -1;
    await this.#activateSearchMatch();
    // A newer search, a cleared search, a disconnect or a replaced document owns the outcome now.
    if (generation !== this.#searchGeneration || (wasConnected && !this.isConnected)) return 0;
    this.#emitSearchChange();
    return count;
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `true` once the
   *  active match moved, `false` (no-op) when there are no matches -- the same shape every other
   *  viewer's `searchNext()` resolves, so a find-in-page host can drive them all through the shared
   *  `LyraTextViewerTarget` surface. */
  async searchNext(): Promise<boolean> {
    if (!this.searchMatches.length) return false;
    this.activeSearchIndex = (this.activeSearchIndex + 1) % this.searchMatches.length;
    return this.#settleSearchMove();
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `true` once the
   *  active match moved, `false` (no-op) when there are no matches. */
  async searchPrevious(): Promise<boolean> {
    if (!this.searchMatches.length) return false;
    this.activeSearchIndex = (this.activeSearchIndex - 1 + this.searchMatches.length) % this.searchMatches.length;
    return this.#settleSearchMove();
  }

  /** Clears the query, matches, and active index, and resets `lr-search-change` to a
   *  0-match/no-active-index state. */
  clearSearch(): void {
    this.#clearSearchState();
    this.#emitSearchChange();
  }

  #clearSearchState(): void {
    this.#searchGeneration++;
    this.searchQuery = '';
    this.searchMatches = [];
    this.searchMatchCountExact = true;
    this.activeSearchIndex = -1;
  }

  #searchGeneration = 0;

  /** Navigates to the active match; `false` once superseded or when the cell could not be shown. */
  async #settleSearchMove(): Promise<boolean> {
    const wasConnected = this.isConnected;
    const generation = ++this.#searchGeneration;
    const moved = await this.#activateSearchMatch();
    if (generation !== this.#searchGeneration || (wasConnected && !this.isConnected)) return false;
    this.#emitSearchChange();
    return moved;
  }

  async #activateSearchMatch(): Promise<boolean> {
    const index = this.searchMatches[this.activeSearchIndex];
    const generation = this.#searchGeneration;
    return index !== undefined && this.#activateCell(index, 'auto', () => generation === this.#searchGeneration);
  }

  #emitSearchChange(): void {
    this.emit('lr-search-change', { query: this.searchQuery, matchCount: this.searchMatches.length, matchCountExact: this.searchMatchCountExact, activeIndex: this.activeSearchIndex });
  }

  #toggleOutput(index: string): void {
    const next = new Set(this.expandedOutputs);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    this.expandedOutputs = next;
  }

  /** Feeds `text` through a fresh, one-shot ANSI parser (this is always a complete, already-final
   *  string -- never a live stream chunk -- so there is no parser state to persist across renders,
   *  unlike `<lr-terminal>`'s incremental `push()` usage) and renders the resulting segments as
   *  styled spans, same color/style token mapping `<lr-terminal>` uses. */
  #renderAnsiText(text: string): TemplateResult {
    const segments = createAnsiParser().push(text);
    return html`${segments.map((seg) => html`<span style=${styleMap(ansiSegmentStyle(seg.styles))}>${seg.text}</span>`)}`;
  }

  #renderTextOutput(index: string, text: string, tone?: 'danger'): TemplateResult {
    const part = tone === 'danger' ? 'output output-error' : 'output';
    return html`<div part=${part} data-output-type="stream" data-stream=${tone === 'danger' ? 'stderr' : 'stdout'}
      >${this.#renderTextOutputBody(index, text, tone)}</div
    >`;
  }

  /** The label, ANSI text and collapse toggle of a text output, without its own output wrapper --
   *  a rich output's plain-text fallback renders inside that output's existing wrapper. */
  #renderTextOutputBody(index: string, text: string, tone?: 'danger'): TemplateResult {
    const lines = text.split('\n');
    const outputCollapseLines = this.#effectiveOutputCollapseLines;
    const collapsible = outputCollapseLines > 0 && lines.length > outputCollapseLines;
    const expanded = this.expandedOutputs.has(index) || !collapsible;
    const shown = expanded ? text : lines.slice(0, outputCollapseLines).join('\n');
    return html`${tone === 'danger' ? html`<span part="output-stream-label">${this.localize('notebookViewerErrorOutput')}</span>` : nothing}${this.#renderAnsiText(shown)}${collapsible
        ? html`<button
            part="output-toggle"
            type="button"
            aria-expanded=${expanded ? 'true' : 'false'}
            @click=${() => this.#toggleOutput(index)}
          >${this.localize('notebookViewerFullOutput')}</button>`
        : nothing}`;
  }

  #renderOutput(cellIndex: number, output: NotebookOutput, outputIndex: number): TemplateResult | typeof nothing {
    const key = `${cellIndex}:${outputIndex}`;
    if (output.output_type === 'stream') {
      return this.#renderTextOutput(key, joinText(output.text), output.name === 'stderr' ? 'danger' : undefined);
    }
    if (output.output_type === 'error') {
      const text = [`${output.ename ?? ''}: ${output.evalue ?? ''}`, ...tracebackLines(output.traceback)].join('\n');
      // The localized label sits in its own block element rather than being
      // string-joined onto the traceback, so the label's position relative to
      // the data never depends on the sentence order of any one language.
      return html`<div part="output output-error" data-output-type="error"
        ><span part="error-output-label">${this.localize('notebookViewerErrorOutput')}</span>${this.#renderAnsiText(text)}</div
      >`;
    }
    const data = output.data ?? {};
    const mediaName =
      joinText(data['text/plain']) ||
      this.localize('notebookViewerCodeCell', undefined, {
        index: getNumberFormat(this.effectiveLocale).format(cellIndex + 1),
      });
    // MIME payloads are chosen by their own non-empty text, so a wrong-typed or empty payload
    // falls through to the next representation instead of rendering a broken one.
    const png = mimeText(data, 'image/png');
    if (png) {
      return html`<div part="output" data-output-type=${output.output_type}><img part="output-image" src="data:image/png;base64,${png}" alt=${mediaName} /></div>`;
    }
    const jpeg = mimeText(data, 'image/jpeg');
    if (jpeg) {
      return html`<div part="output" data-output-type=${output.output_type}><img part="output-image" src="data:image/jpeg;base64,${jpeg}" alt=${mediaName} /></div>`;
    }
    if (hasMimeText(data, 'image/svg+xml')) {
      // Name the sanitized image while keeping loading and fallback text readable.
      const svg = this.#renderSanitized(output, data['image/svg+xml'], 'svg', key, joinText(data['text/plain']));
      const cachedSvg = this.#sanitizedOutputCache.get(output);
      const named = typeof cachedSvg === 'object' && cachedSvg.content.hasChildNodes();
      return named
        ? html`<div part="output" data-output-type=${output.output_type} role=${cachedSvg.content.querySelector('a') ? 'group' : 'img'} aria-label=${mediaName} ${this.documentLinks.surface('output')}>${svg}</div>`
        : html`<div part="output" data-output-type=${output.output_type}>${svg}</div>`;
    }
    if (hasMimeText(data, 'text/html')) {
      return html`<div part="output" data-output-type=${output.output_type} ${this.documentLinks.surface('output')}>${this.#renderSanitized(output, data['text/html'], 'html', key, joinText(data['text/plain']))}</div>`;
    }
    if (Object.prototype.hasOwnProperty.call(data, 'application/json')) {
      const parsed = typeof data['application/json'] === 'string' ? this.#parsedJsonOutput(output, data['application/json']) : data['application/json'];
      return html`<div part="output" data-output-type=${output.output_type}><lr-json-viewer
        .data=${parsed}
        .strings=${this.strings}
        expand-depth="1"
        @lr-copy=${this.#stopOwnedEvent}
        @lr-error=${this.#stopOwnedEvent}
        @lr-copy-error=${this.#stopOwnedEvent}
        @lr-search-change=${this.#stopOwnedEvent}
      ></lr-json-viewer></div>`;
    }
    const plain = mimeText(data, 'text/plain');
    if (plain) return this.#renderTextOutput(key, plain);
    return html`<div part="output" data-output-type=${output.output_type}>${this.localize('notebookViewerUnrenderedOutput')}</div>`;
  }

  #sanitizedOutputCache = new WeakMap<
    NotebookOutput,
    HTMLTemplateElement | 'missing-sanitizer' | 'too-large'
  >();
  readonly #jsonOutputs = new WeakMap<object, unknown>();

  #parsedJsonOutput(output: object, text: string): unknown {
    // The frozen snapshot was validated as parseable.
    if (!this.#jsonOutputs.has(output)) this.#jsonOutputs.set(output, JSON.parse(text));
    return this.#jsonOutputs.get(output);
  }

  private sanitizationTasks = new Map<NotebookOutput, Promise<void>>();

  #reportSanitizerFailure(failure?: { error: unknown }): void {
    if (this.#sanitizerFailureReported) return;
    this.#sanitizerFailureReported = true;
    const message = this.localize('documentViewerMissingSanitizer');
    this.#sourceHost.announcements.announceAssertive(message);
    const error = failure ? failure.error : new LyraUserFacingError(message);
    this.emit('lr-viewer-diagnostic', {
      diagnostic: { code: 'notebook-sanitizer-unavailable', severity: 'warning', fatal: false, source: 'dompurify', cause: error },
    });
  }

  /** One recoverable diagnostic per load for rich outputs refused by the passive-markup limits;
   *  every other output keeps rendering. */
  #reportOversizedOutput(error: unknown): void {
    if (this.#oversizedOutputReported) return;
    this.#oversizedOutputReported = true;
    this.emit('lr-viewer-diagnostic', {
      diagnostic: { code: 'notebook-output-too-large', severity: 'warning', fatal: false, source: 'dompurify', cause: error },
    });
  }

  async #ensureSanitized(output: NotebookOutput, raw: unknown, profile: SanitizeProfile): Promise<void> {
    const existing = this.sanitizationTasks.get(output);
    if (existing) return existing;
    const generation = this.#sanitizerGeneration;
    const task = (async () => {
      try {
        const sanitizer = await loadDompurify();
        if (!this.isConnected || generation !== this.#sanitizerGeneration) return;
        let clean: HTMLTemplateElement | 'missing-sanitizer' = 'missing-sanitizer';
        if (sanitizer) {
          clean = this.ownerDocument.createElement('template');
          clean.content.append(sanitizePassiveMarkupFragment(sanitizer, joinText(raw),
            this.ownerDocument, profile === 'svg' ? 'passive-svg' : 'passive-document', { captureLinks: true }));
        }
        if (!this.isConnected || generation !== this.#sanitizerGeneration) return;
        this.#sanitizedOutputCache.set(output, clean);
        this.requestUpdate();
        if (!sanitizer) this.#reportSanitizerFailure();
      } catch (error) {
        if (!this.isConnected || generation !== this.#sanitizerGeneration) return;
        const tooLarge = isResourceLimitError(error);
        this.#sanitizedOutputCache.set(output, tooLarge ? 'too-large' : 'missing-sanitizer');
        this.requestUpdate();
        if (tooLarge) this.#reportOversizedOutput(error);
        else this.#reportSanitizerFailure({ error });
      } finally {
        if (generation === this.#sanitizerGeneration) this.sanitizationTasks.delete(output);
      }
    })();
    this.sanitizationTasks.set(output, task);
    return task;
  }

  #renderSanitized(
    output: NotebookOutput,
    raw: unknown,
    profile: SanitizeProfile,
    outputKey: string,
    textFallback: string,
  ): TemplateResult {
    const cached = this.#sanitizedOutputCache.get(output);
    if (cached === undefined) {
      void this.#ensureSanitized(output, raw, profile);
      return html`<span part="output-loading">${this.localize('loadingDocument')}</span>`;
    }
    if (typeof cached === 'string') {
      // A failed optional peer or resource-limited output fails closed visibly with localized
      // ordinary text. No `part` here on purpose -- these per-output notices render inside
      // <lr-virtual-list>'s shadow root, so the document-level `error` part name would collide.
      return textFallback
        ? this.#renderTextOutputBody(outputKey, textFallback)
        : html`<p>${cached === 'too-large'
            ? this.localize('documentPreviewResourceTooLarge')
            : this.localize('documentViewerMissingSanitizer')}</p>`;
    }
    return html`${templateContent(cached)}`;
  }

  #renderCell = (cell: unknown, index: number): TemplateResult => {
    const c = cell as NotebookCell;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const inCount = c.execution_count == null
      ? this.localize('notebookViewerInPromptEmpty')
      : this.localize('notebookViewerInPrompt', undefined, { count: numberFormat.format(c.execution_count) });
    const rowLabel = c.cell_type === 'code'
      ? this.localize('notebookViewerCodeCell', undefined, { index: numberFormat.format(index + 1) })
      : c.cell_type === 'markdown'
        ? this.localize('notebookViewerMarkdownCell', undefined, { index: numberFormat.format(index + 1) })
        : this.localize('notebookViewerRawCell', undefined, { index: numberFormat.format(index + 1) });
    const active = this.activeCellIndex === index;
    const highlight = this.highlightedCells.get(index);
    const highlighted = highlight !== undefined;
    const parts = ['cell'];
    if (active) parts.push('cell-active');
    if (highlighted) {
      parts.push('cell-highlighted', `cell-highlighted-${highlight.tone ?? 'accent'}`);
      if (highlight.id === this.activeHighlightId) parts.push('cell-highlight-active');
    }
    return html`<div part=${parts.join(' ')} role="group" aria-label=${rowLabel} data-cell-type=${c.cell_type} ?data-active=${active} ?data-highlighted=${highlighted}>
      <div part="cell-gutter">${c.cell_type === 'code' ? inCount : ''}</div>
      <div part="cell-source">
        ${c.cell_type === 'markdown'
          ? keyed(c, html`<lr-markdown ${this.documentLinks.surface('markdown')}
              .content=${joinSource(c.source)}
              html-mode="sanitize"
              .withoutImages=${true}
              .strings=${this.strings}
              @lr-render-error=${this.#stopOwnedEvent}
              @lr-link-activate=${this.#stopOwnedEvent}
              @lr-copy=${this.#stopOwnedEvent}
              @lr-copy-error=${this.#stopOwnedEvent}
              @lr-error=${this.#stopOwnedEvent}
              @lr-content-settled=${this.#stopOwnedEvent}
              @lr-highlight-activate=${this.#stopOwnedEvent}
              @lr-text-select=${this.#stopOwnedEvent}
              @lr-anchor-result=${this.#stopOwnedEvent}
            ></lr-markdown>`)
          : c.cell_type === 'code'
            ? html`<lr-code-block
                .code=${joinSource(c.source)}
                language=${this.notebookLanguage()}
                line-numbers
                .strings=${this.strings}
                @lr-load=${this.#stopOwnedEvent}
                @lr-copy=${this.#stopOwnedEvent}
                @lr-error=${this.#stopOwnedEvent}
                @lr-copy-error=${this.#stopOwnedEvent}
                @lr-toggle-request=${this.#stopOwnedEvent}
                @lr-toggle=${this.#stopOwnedEvent}
                @lr-line-activate=${this.#stopOwnedEvent}
                @lr-text-select=${this.#stopOwnedEvent}
              ></lr-code-block>`
            : html`<pre part="raw-source" ${scrollRegion({ role: false })}>${joinSource(c.source)}</pre>`}
        ${c.cell_type === 'code' && c.outputs?.length
          ? html`<div part="outputs">${c.outputs.map((o, i) => this.#renderOutput(index, o, i))}</div>`
          : nothing}
      </div>
    </div>`;
  };

  private notebookLanguage(): string {
    return this.loadState.kind === 'loaded'
      ? (this.loadState.doc.metadata?.language_info?.name ?? this.loadState.doc.metadata?.kernelspec?.language ?? '')
      : '';
  }

  #stopOwnedEvent(event: Event): void {
    event.stopPropagation();
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    const uncapped = maxHeight !== undefined
      && /^(?:none|min-content|max-content|fit-content(?:\(|$)|stretch)$/i.test(maxHeight.trim());
    const label = viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('notebookViewerLabel'));
    return html`<div
      part="base"
      style=${styleMap(maxHeight
        ? {
            '--lr-notebook-viewer-max-height': maxHeight,
            ...(uncapped ? { '--_lr-notebook-viewer-list-max-height': maxHeight } : {}),
          }
        : {})}
      role=${viewerSemanticRole(this, 'region') ?? nothing}
      aria-label=${label ?? nothing}
      aria-busy=${this.loadState.kind === 'loading' ? 'true' : 'false'}
    >
      ${this.#lazyParts.render()}${this.loadState.kind === 'loaded'
        // Rows read viewer state (expanded outputs, highlights, sanitizer status, strings) while the
        // cells array is unchanged, so a fresh renderItem is the list's per-render invalidation.
        ? html`<lr-virtual-list
            exportparts="cell:cell, cell-active:cell-active, cell-highlighted:cell-highlighted, cell-highlighted-accent:cell-highlighted-accent, cell-highlighted-success:cell-highlighted-success, cell-highlighted-warning:cell-highlighted-warning, cell-highlighted-danger:cell-highlighted-danger, cell-highlighted-neutral:cell-highlighted-neutral, cell-highlight-active:cell-highlight-active, cell-gutter:cell-gutter, cell-source:cell-source, raw-source:raw-source, outputs:outputs, output:output, output-error:output-error, output-loading:output-loading, output-image:output-image, output-stream-label:output-stream-label, error-output-label:error-output-label, output-toggle:output-toggle"
            .items=${this.loadState.doc.cells}
            .renderItem=${(cell: unknown, index: number) => this.#renderCell(cell, index)}
            .keyFunction=${this.#cellKey}
            .activeItemId=${this.activeCellIndex === null ? '' : this.#cellKey(this.loadState.doc.cells[this.activeCellIndex], this.activeCellIndex)}
            @lr-visible-range-change=${this.#onNotebookVisibleRange}
            @lr-virtual-scroll=${this.#stopOwnedEvent}
          ></lr-virtual-list>`
        : this.loadState.kind === 'loading'
          ? renderViewerLoading(this.localize('loadingDocument'))
          : this.loadState.kind === 'error'
            ? html`<div part="error">${this.loadState.message()}</div>`
            : html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`}
      ${this.loadState.kind === 'loaded' ? renderHighlightLimit(this, this.highlightedCells.size, this.highlightTotal) : nothing}${this.renderAnchorLiveRegion()}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-notebook-viewer': LyraNotebookViewer;
  }
}
