import { LazyPartFailures, renderLoadError } from '../../../internal/lazy-part-failures.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { COPY_BUTTON_RESET, type ResettableCopyButton } from '../../../internal/record-copy-feedback.js';
import type { Citation } from '../../../ai/types.js';
import type { ContextMeterSegment, ContextMeterTone } from '../../data/context-meter/context-meter.class.js';
import type { LyraCitationBadgeEventMap } from '../../retrieval/citation-badge/citation-badge.class.js';
import type { LyraCopyButtonEventMap } from '../../utility/copy-button/copy-button.class.js';
import type {
  LyraExportDecimal,
  LyraExportDelimiter,
  LyraExportFormatOption,
  LyraExportButtonEventMap,
  LyraExportLineEnding,
} from '../../utility/export-button/export-button.class.js';
import { exportDecimalConverter, exportDelimiterConverter, exportLineEndingConverter } from '../../../internal/export-text-converters.js';
import { styles } from './context-inspector.styles.js';
import { firstByIdentity } from '../../../internal/collection-identity.js';
import { overallSemanticLabel, overallSemanticRole } from '../semantic-owner.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_contextInspectorCopyLabel, LYRA_DEFAULT_contextInspectorEmpty, LYRA_DEFAULT_contextInspectorLabel, LYRA_DEFAULT_contextInspectorLimit, LYRA_DEFAULT_contextInspectorRedacted, LYRA_DEFAULT_contextInspectorSegmentTokens, LYRA_DEFAULT_contextInspectorTruncatedCount } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_contextInspectorTruncated, LYRA_DEFAULT_exportButtonLabel, LYRA_DEFAULT_knowledgeBaseAdminInputLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/**
 * One redacted character range within a `ContextInspectorSegment.text`. `start`/`end` are plain
 * UTF-16 offsets, matching `Citation['span']`'s own `{ start; end }` shape (`ai/types.ts`). `text`
 * is expected to already carry a redaction placeholder in that range (e.g. `[REDACTED]`) -- this
 * component only visually/accessibly marks the range, it never receives, un-redacts, or renders
 * the original sensitive content.
 */
export interface ContextInspectorRedaction {
  start: number;
  end: number;
  /** Shown as the marker's `title`/accessible reason. Falls back to a generic localized "Redacted" when unset. */
  reason?: string;
}

/** One piece of the assembled final prompt context, e.g. a system prompt, a retrieved chunk, or one chat-history turn. */
export interface ContextInspectorSegment {
  id: string;
  /** Short heading, e.g. "System prompt", "Retrieved chunk 2". Feeds both this segment's own heading and its `<lr-context-meter>` segment label. */
  label: string;
  /** The segment's final text, exactly as sent to the model (post-redaction/post-truncation). */
  text: string;
  /** Estimated token count. Feeds `<lr-context-meter>`'s segment `value` directly. */
  tokens: number;
  tone?: ContextMeterTone;
  /** Source attribution -- renders a `<lr-citation-badge>` carrying `citation.sourceId`/`citation.label`. */
  citation?: Citation;
  /** True when `text` was cut short of the segment's original content. */
  truncated?: boolean;
  /** Tokens omitted by truncation, shown in the truncation-boundary marker's text when set. */
  omittedTokens?: number;
  /** Character ranges within `text` that are redaction placeholders (see `ContextInspectorRedaction`). */
  redactions?: readonly ContextInspectorRedaction[];
}

interface NormalizedRedaction {
  start: number;
  end: number;
  reason?: string;
}

/**
 * Clamps, sorts, and merges overlapping/inverted/out-of-range ranges in `redactions` against
 * `length` -- bad host data (a dangling span past the end of `text`, a reversed `start`/`end`, two
 * overlapping spans) degrades to a clamped, non-overlapping range list instead of throwing or
 * corrupting the rendered text.
 */
function normalizeRedactions(
  redactions: readonly ContextInspectorRedaction[] | undefined,
  length: number,
): NormalizedRedaction[] {
  if (!Array.isArray(redactions) || redactions.length === 0) return [];
  const clamped = redactions
    .filter((r) => r !== null && typeof r === 'object')
    .map((r) => ({
      start: finiteCount(Math.min(r.start, r.end), 0, length),
      end: finiteCount(Math.max(r.start, r.end), 0, length),
      reason: r.reason,
    }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start);
  const merged: NormalizedRedaction[] = [];
  for (const r of clamped) {
    const prev = merged[merged.length - 1];
    if (prev && r.start < prev.end) {
      prev.end = Math.max(prev.end, r.end);
      continue;
    }
    merged.push({ ...r });
  }
  return merged;
}


function sameCopyContent(
  previous: readonly ContextInspectorSegment[],
  next: readonly ContextInspectorSegment[],
): boolean {
  if (previous === next) return true;
  if (previous.length !== next.length) return false;
  for (let i = 0; i < previous.length; i += 1) {
    const a = previous[i]!;
    const b = next[i]!;
    if (a === b) continue;
    if (String(a.label) !== String(b.label) || String(a.text) !== String(b.text)) return false;
  }
  return true;
}

/** Ceiling on segment rows actually mounted into the DOM, matching this family's established
 *  `MAX_RENDERED_*` convention (`trace-tree`/`span-waterfall`'s `MAX_RENDERED_LYRA_SPANS`,
 *  `subagent-panel`'s `MAX_RENDERED_RUNS`, `tool-timeline`'s `MAX_RENDERED_ENTRIES`). The embedded
 *  `lr-context-meter`, the copy/export payloads, and the citation index still derive from every
 *  segment in `segments`, not just the rendered subset -- only the segment row DOM is capped. */
const MAX_RENDERED_SEGMENTS = 500;

export interface LyraContextInspectorEventMap
  extends LyraCitationBadgeEventMap,
    Omit<LyraCopyButtonEventMap, 'lr-error'>,
    LyraExportButtonEventMap {}

/**
 * `<lr-context-inspector>` — an inspection view of the exact context assembled for a model call:
 * per-segment token estimates via `<lr-context-meter>`, source attribution via
 * `<lr-citation-badge>`, and copy/export affordances via `<lr-copy-button>`/`<lr-export-button>`.
 * Truncation-boundary and redaction-marker rendering are this component's own minimal
 * presentational logic (see `ContextInspectorSegment`'s `truncated`/`omittedTokens`/`redactions`
 * fields) — no existing primitive covers "show where this got cut off / redacted", so this stays a
 * small, purpose-built rendering step rather than a general text-annotation system.
 *
 * Pure projection: never fetches, estimates tokens, or performs redaction itself — `segments` is
 * expected to already carry each field's final, already-processed value (e.g. `text` already has
 * any redaction placeholders substituted in; this component never sees or renders the original
 * unredacted content). Duplicate segment ids normalize before totals, exports, rendering, and
 * citation events; the first occurrence wins.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-context-inspector
 * @event lr-copy - `detail: { ok: true, text }`, surfaced by the embedded `lr-copy-button` copying the
 *   assembled context text (every segment's `label` + `text`, in order). Bubbles + composed
 *   already; not re-emitted, so exactly one event reaches a host listener.
 * @event lr-copy-error - A clipboard write failed in the embedded copy control.
 *   `detail: { ok: false, text, reason, error }`.
 * @event lr-toolbar-actions-change - No-detail coordination event surfaced unchanged from the
 *   embedded copy button when its logical toolbar action changes availability or backing trigger.
 * @event lr-export-request - `detail: { format }`, surfaced by the embedded `lr-export-button`, one row
 *   per segment. Cancelable — see that component's own contract for substituting a
 *   server-generated export.
 * @event lr-export-complete - `detail: { format }`, fired after a non-cancelled export completes.
 * @event lr-export-error - The embedded export control could not complete the requested export.
 * @event lr-show - The embedded export format menu opened.
 * @event lr-hide - The embedded export format menu closed.
 * @event lr-citation-activate - `detail: { sourceId, index }`, surfaced by a segment's embedded
 *   `lr-citation-badge` — the "jump to this source" signal a host wires to scrolling/highlighting
 *   the matching `lr-source-card`.
 * @event lr-citation-open - `detail: { sourceId, index, href }`, this component's "full preview"
 *   signal, surfaced the same way.
 * @csspart base - The `role="group"` wrapper.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart meter - The embedded `lr-context-meter`. Omitted (replaced by `empty`) when `segments` is empty.
 * @csspart toolbar - The wrapper around the copy/export affordances. Omitted when `segments` is empty.
 * @csspart copy-button - The embedded `lr-copy-button`.
 * @csspart export-button - The embedded `lr-export-button`.
 * @csspart segments - The `role="list"` wrapper around all segments. Omitted (replaced by `empty`) when `segments` is empty.
 * @csspart segment - One segment's wrapper (`role="listitem"`).
 * @csspart segment-header - A segment's label/token-count/citation row.
 * @csspart segment-label - A segment's visible label text.
 * @csspart segment-tokens - A segment's visible token-estimate text.
 * @csspart citation - A segment's embedded `lr-citation-badge`, rendered only when it carries a `citation`.
 * @csspart segment-text - A segment's text body, carrying any `redaction` marks and its own trailing `truncation-boundary` marker.
 * @csspart redaction - One redacted range within a segment's text (a `<mark>`).
 * @csspart truncation-boundary - The marker appended after a `truncated` segment's text.
 * @csspart empty - The empty state, shown when `segments` is empty.
 * @csspart limit - Localized notice shown when `segments` exceeds the 500-row render ceiling or an input limit cut `segments` or `exportFormats`.
 *   The meter, copy and export use only the retained segments.
 * @status stable
 * @since 4.1.0
 */
export class LyraContextInspector extends LyraElement<LyraContextInspectorEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    contextInspectorCopyLabel: LYRA_DEFAULT_contextInspectorCopyLabel,
    contextInspectorEmpty: LYRA_DEFAULT_contextInspectorEmpty,
    contextInspectorLabel: LYRA_DEFAULT_contextInspectorLabel,
    contextInspectorLimit: LYRA_DEFAULT_contextInspectorLimit,
    contextInspectorRedacted: LYRA_DEFAULT_contextInspectorRedacted,
    contextInspectorSegmentTokens: LYRA_DEFAULT_contextInspectorSegmentTokens,
    contextInspectorTruncated: LYRA_DEFAULT_contextInspectorTruncated,
    contextInspectorTruncatedCount: LYRA_DEFAULT_contextInspectorTruncatedCount,
    exportButtonLabel: LYRA_DEFAULT_exportButtonLabel,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['segments', 'exportFormats']);

  static override styles = [LyraElement.styles, srOnly, styles];

  private readonly limitAnnouncements = new AnnouncementSinkController(this, { eager: ['polite'] });

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.limitAnnouncements.adopted();
  }

  private limitText(numberFormat?: Intl.NumberFormat): string {
    return this.normalizedSegments.length > MAX_RENDERED_SEGMENTS
      ? this.localize('contextInspectorLimit', undefined, {
          count: (numberFormat ?? getNumberFormat(this.effectiveLocale)).format(MAX_RENDERED_SEGMENTS),
        })
      : '';
  }

  private readonly lazyParts = new LazyPartFailures(this, () => this.limitAnnouncements, () => this.localize('agentQuestionFormLoadFailed'));

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private lastCopySource?: ContextInspectorSegment[];

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    void this.lazyParts.children('context-inspector');
    const source = this.derivedViews.source;
    if (this.lastCopySource !== undefined && !sameCopyContent(this.lastCopySource, source)) {
      const copyButton = this.renderRoot.querySelector<HTMLElement & Partial<ResettableCopyButton>>('[part="copy-button"]');
      copyButton?.[COPY_BUTTON_RESET]?.();
    }
    this.lastCopySource = source;
    const text = this.limitText();
    this.limitAnnouncements.transition('limit', text ? 'limited' : 'complete', text, 'polite');
  }

  /** The assembled context, one entry per piece (system prompt, retrieved chunk, history turn,
   *  ...). Empty/blank ids are omitted and duplicates normalize first-wins before metering,
   *  rendering, export, and events. A valid-id streaming row whose text has not arrived yet is
   *  retained with an empty text body. */
  @property({ attribute: false }) segments: readonly ContextInspectorSegment[] = [];

  /** The full token budget `segments` are measured against — passed straight through to `<lr-context-meter>`'s own `total`. */
  @property({ converter: blankNumberConverter(0) }) total = 0;

  /** Accessible group name, and the embedded `<lr-context-meter>`'s own visible caption, e.g. "128K context window". */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Export format(s) offered by the embedded `<lr-export-button>` — a single id renders a plain button, more than one a format-choice menu. */
  @property({ attribute: false }) exportFormats: readonly LyraExportFormatOption[] = ['json'];

  /** Download filename (no extension) passed through to `<lr-export-button>`. */
  @property({ attribute: 'export-filename', converter: declaredDefaultConverter('context') }) exportFilename = 'context';

  /** CSV field separator passed through to `<lr-export-button>`'s `delimiter`: `','` (default),
   *  `';'`, `'\t'` (attribute `tab`) or `'auto'`. Applies only to a CSV entry in `exportFormats`. */
  @property({ attribute: 'export-delimiter', converter: exportDelimiterConverter })
  exportDelimiter: LyraExportDelimiter = ',';

  /** CSV decimal mark passed through to `<lr-export-button>`'s `decimal`: `'.'`, `','` or
   *  `'auto'`. Unset (the default) follows `exportDelimiter`: the locale's mark with `'auto'`,
   *  otherwise `'.'`. Applies only to a CSV entry in `exportFormats`. */
  @property({ attribute: 'export-decimal', converter: exportDecimalConverter })
  exportDecimal?: LyraExportDecimal;

  /** CSV row terminator passed through to `<lr-export-button>`'s `lineEnding`: `'\r\n'` (default,
   *  attribute `crlf`) or `'\n'` (attribute `lf`). Applies only to a CSV entry in `exportFormats`. */
  @property({ attribute: 'export-line-ending', converter: exportLineEndingConverter })
  exportLineEnding: LyraExportLineEnding = '\r\n';

  /** Prepends a UTF-8 byte-order mark to the CSV download, passed through to
   *  `<lr-export-button>`'s `bom`. Defaults to `false`; never applies to JSON. */
  @property({ attribute: 'export-bom', type: Boolean }) exportBom = false;

  private normalizedFor?: readonly ContextInspectorSegment[];
  private normalizedCache: ContextInspectorSegment[] = [];
  private readonly renderedRedactions = new WeakMap<ContextInspectorSegment, NormalizedRedaction[]>();

  private get normalizedSegments(): ContextInspectorSegment[] {
    if (this.normalizedFor !== this.segments) {
      this.normalizedFor = this.segments;
      this.normalizedCache = firstByIdentity(Array.isArray(this.segments) ? this.segments : [], (segment) => segment.id)
        .map((segment) => (typeof segment.text === 'string' ? segment : { ...segment, text: '' }));
    }
    return this.normalizedCache;
  }

  /** Meter segments, copy source and export rows, rebuilt only when the normalized segments change. */
  private derived?: { source: ContextInspectorSegment[]; meter: ContextMeterSegment[]; copyText: () => string; rows: Record<string, unknown>[] };

  private get derivedViews(): NonNullable<typeof this.derived> {
    const source = this.normalizedSegments;
    if (this.derived?.source !== source) {
      this.derived = {
        source,
        meter: source.map((s) => ({ label: s.label, value: s.tokens, ...(s.tone ? { tone: s.tone } : {}) })),
        // Every segment's `label` + `text`, in order, joined only when somebody copies.
        copyText: () => source.map((s) => `${s.label}\n${s.text}`).join('\n\n'),
        // One flat row per segment for `<lr-export-button>`; `redactions` is summarized as a count
        // so every export format (including CSV) stays well-formed.
        rows: source.map((s) => ({
          id: s.id,
          label: s.label,
          tokens: s.tokens,
          truncated: !!s.truncated,
          omittedTokens: s.omittedTokens ?? null,
          sourceId: s.citation?.sourceId ?? null,
          redactionCount: Array.isArray(s.redactions) ? s.redactions.length : 0,
          text: s.text,
        })),
      };
    }
    return this.derived;
  }

  private get safeTotal(): number {
    return finiteCount(this.total);
  }

  private renderSegmentText(segment: ContextInspectorSegment): TemplateResult {
    const text = segment.text;
    let redactions = this.renderedRedactions.get(segment);
    if (!redactions) {
      redactions = normalizeRedactions(segment.redactions, text.length);
      this.renderedRedactions.set(segment, redactions);
    }
    if (redactions.length === 0) return html`${text}`;
    const nodes: unknown[] = [];
    let cursor = 0;
    for (const r of redactions) {
      if (r.start > cursor) nodes.push(text.slice(cursor, r.start));
      nodes.push(
        html`<span class="sr-only">${this.localize('contextInspectorRedacted')}</span
          ><mark part="redaction" title=${r.reason || this.localize('contextInspectorRedacted')}
            >${text.slice(r.start, r.end)}</mark
          >`,
      );
      cursor = r.end;
    }
    if (cursor < text.length) nodes.push(text.slice(cursor));
    return html`${nodes}`;
  }

  private renderTruncationBoundary(segment: ContextInspectorSegment, numberFormat: Intl.NumberFormat): TemplateResult {
    let text: string;
    if (segment.omittedTokens != null) {
      const count = finiteCount(segment.omittedTokens);
      text = this.localize('contextInspectorTruncatedCount', undefined, {
        count: numberFormat.format(count),
        pluralCount: count,
      });
    } else {
      text = this.localize('contextInspectorTruncated');
    }
    return html`<div part="truncation-boundary" role="note">${text}</div>`;
  }

  private renderSegment(
    segment: ContextInspectorSegment,
    citationIndex: number,
    numberFormat: Intl.NumberFormat,
  ): TemplateResult {
    const tokens = finiteCount(segment.tokens);
    const tokensText = this.localize('contextInspectorSegmentTokens', undefined, {
      tokens: numberFormat.format(tokens),
      pluralCount: tokens,
    });
    return html`
      <div part="segment" role="listitem">
        <div part="segment-header">
          <span part="segment-label">${segment.label}</span>
          <span part="segment-tokens">${tokensText}</span>
          ${segment.citation
            ? html`<lr-citation-badge .strings=${this.strings} part="citation" source-id=${segment.citation.sourceId ?? ''} index=${citationIndex}
                >${segment.citation.label ?? ''}</lr-citation-badge
              >`
            : nothing}
        </div>
        <div part="segment-text"
          >${this.renderSegmentText(segment)}${segment.truncated ? this.renderTruncationBoundary(segment, numberFormat) : nothing}</div
        >
      </div>
    `;
  }

  override render(): TemplateResult {
    const groupLabel = overallSemanticLabel(
      this,
      this.label ?? this.localize('contextInspectorLabel'),
    );
    const groupRole = overallSemanticRole(this, 'group');

    const segments = this.normalizedSegments;
    if (segments.length === 0) {
      return html`
        <div part="base" role=${groupRole ?? nothing} aria-label=${groupLabel ?? nothing}>
          ${renderLoadError(this.lazyParts)}
          <lr-empty part="empty" heading=${this.localize('contextInspectorEmpty')}></lr-empty>
          ${renderInputLimit(this, 'segments', () => this.localize('contextInspectorLabel'))}
        </div>
      `;
    }

    const numberFormat = getNumberFormat(this.effectiveLocale);
    let citationIndex = 0;
    const limit = this.limitText(numberFormat);
    return html`
      <div part="base" role=${groupRole ?? nothing} aria-label=${groupLabel ?? nothing}>
          ${renderLoadError(this.lazyParts)}
        <lr-context-meter .strings=${this.strings} part="meter" .segments=${this.derivedViews.meter} .total=${this.safeTotal} label=${this.label ?? ''}></lr-context-meter>
        <div part="toolbar">
          <lr-copy-button .strings=${this.strings}
            part="copy-button"
            .valueProvider=${this.derivedViews.copyText}
            data-detailed-error-only
            aria-label=${this.localize('contextInspectorCopyLabel')}
          ></lr-copy-button>
          <lr-export-button .strings=${this.strings}
            part="export-button"
            .rows=${this.derivedViews.rows}
            .formats=${this.exportFormats}
            filename=${this.exportFilename}
            .delimiter=${this.exportDelimiter}
            .decimal=${this.exportDecimal}
            .lineEnding=${this.exportLineEnding}
            ?bom=${this.exportBom}
          ></lr-export-button>
        </div>
        <div part="segments" role="list">
          ${segments.slice(0, MAX_RENDERED_SEGMENTS).map((segment) => {
            if (segment.citation) citationIndex += 1;
            return this.renderSegment(segment, citationIndex, numberFormat);
          })}
        </div>
        ${limit
          ? html`<p part="limit" role="note">${limit}</p>`
          : nothing}
        ${renderInputLimit(this, ['segments', 'exportFormats'], (property) =>
          this.localize(property === 'segments' ? 'contextInspectorLabel' : 'exportButtonLabel'))}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-context-inspector': LyraContextInspector;
  }
}
