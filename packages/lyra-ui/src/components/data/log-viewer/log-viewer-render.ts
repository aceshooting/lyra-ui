import { html, nothing, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { isolateText } from '../../../internal/bidi.js';
import {
  checkIcon,
  chevronIcon,
  closeIcon,
  copyIcon,
  downloadIcon,
  searchIcon,
  warningIcon,
} from '../../../internal/icons.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  LOG_LEVELS,
  extractFieldRows,
  findTextMatches,
  formatLogTimestamp,
  type CompiledLogMatcher,
  type LogViewerStringKey,
  type LyraLogLevel,
  type NormalizedLogRecord,
} from './log-viewer-model.js';

export interface LogViewerToolbarContext {
  readonly search: string;
  readonly regex: boolean;
  readonly regexError: boolean;
  readonly wrap: boolean;
  readonly follow: boolean;
  readonly withoutExport: boolean;
  readonly activeLevels: ReadonlySet<LyraLogLevel>;
  readonly levelCounts: Readonly<Record<LyraLogLevel, number>>;
  readonly matchCount: number;
  readonly matchSummary: string;
  readonly searchLabel: string;
  readonly clearLabel: string;
  readonly filteredCount: number;
  readonly localize: (key: LogViewerStringKey, values?: Record<string, string | number>) => string;
  readonly formatNumber: (value: number) => string;
  readonly onSearchInput: (event: Event) => void;
  readonly onSearchKeyDown: (event: KeyboardEvent) => void;
  readonly onSearchClear: () => void;
  readonly onRegexToggle: () => void;
  readonly onPrevMatch: () => void;
  readonly onNextMatch: () => void;
  readonly onLevelToggle: (level: LyraLogLevel) => void;
  readonly onLevelKeyDown: (event: KeyboardEvent, index: number) => void;
  readonly onWrapToggle: () => void;
  readonly onFollowToggle: () => void;
  readonly onExportClick: () => void;
}

export interface LogViewerRowContext {
  readonly record: NormalizedLogRecord;
  readonly index: number;
  readonly isFocused: boolean;
  readonly isSelected: boolean;
  readonly isExpanded: boolean;
  readonly isMatch: boolean;
  readonly isActiveMatch: boolean;
  readonly showSources: boolean;
  readonly withoutCopy: boolean;
  readonly maxFieldLength: number;
  readonly maxFieldDepth: number;
  readonly maxFieldRows: number;
  readonly matcher: CompiledLogMatcher;
  /** Absent while timestamps are hidden. */
  readonly timestampFormatter?: Intl.DateTimeFormat;
  /** Localized severity, or `undefined` for an entry whose source gave none. */
  readonly levelLabel: string | undefined;
  readonly copyState: 'success' | 'error' | null;
  readonly copyLabel: string;
  readonly detailId: string;
  readonly localize: (key: LogViewerStringKey, values?: Record<string, string | number>) => string;
  readonly formatNumber: (value: number) => string;
}

export function localizedLevelLabel(
  level: LyraLogLevel,
  localize: (key: LogViewerStringKey) => string,
): string {
  switch (level) {
    case 'trace': return localize('logViewerLevelTrace');
    case 'debug': return localize('logViewerLevelDebug');
    case 'info': return localize('logViewerLevelInfo');
    case 'warn': return localize('logViewerLevelWarn');
    case 'error': return localize('logViewerLevelError');
    case 'fatal': return localize('logViewerLevelFatal');
  }
}

function levelFilterPart(level: LyraLogLevel, active: boolean): string {
  switch (level) {
    case 'trace': return active ? 'level-filter level-filter-trace level-filter-active' : 'level-filter level-filter-trace';
    case 'debug': return active ? 'level-filter level-filter-debug level-filter-active' : 'level-filter level-filter-debug';
    case 'info': return active ? 'level-filter level-filter-info level-filter-active' : 'level-filter level-filter-info';
    case 'warn': return active ? 'level-filter level-filter-warn level-filter-active' : 'level-filter level-filter-warn';
    case 'error': return active ? 'level-filter level-filter-error level-filter-active' : 'level-filter level-filter-error';
    case 'fatal': return active ? 'level-filter level-filter-fatal level-filter-active' : 'level-filter level-filter-fatal';
  }
}

function entryLevelPart(level: LyraLogLevel | undefined): string {
  switch (level) {
    case undefined: return 'entry';
    case 'trace': return 'entry entry-level-trace';
    case 'debug': return 'entry entry-level-debug';
    case 'info': return 'entry entry-level-info';
    case 'warn': return 'entry entry-level-warn';
    case 'error': return 'entry entry-level-error';
    case 'fatal': return 'entry entry-level-fatal';
  }
}

function badgeLevelPart(level: LyraLogLevel): string {
  switch (level) {
    case 'trace': return 'level level-trace';
    case 'debug': return 'level level-debug';
    case 'info': return 'level level-info';
    case 'warn': return 'level level-warn';
    case 'error': return 'level level-error';
    case 'fatal': return 'level level-fatal';
  }
}

function buildRowPartNames(
  level: LyraLogLevel | undefined,
  isSelected: boolean,
  isMatch: boolean,
  isActiveMatch: boolean,
  hasFields: boolean,
): string {
  const parts: string[] = ['row'];
  switch (level) {
    case undefined: break;
    case 'trace': parts.push('row-level-trace'); break;
    case 'debug': parts.push('row-level-debug'); break;
    case 'info': parts.push('row-level-info'); break;
    case 'warn': parts.push('row-level-warn'); break;
    case 'error': parts.push('row-level-error'); break;
    case 'fatal': parts.push('row-level-fatal'); break;
  }
  if (isSelected) parts.push('row-selected');
  if (isActiveMatch) parts.push('row-active-match');
  else if (isMatch) parts.push('row-match');
  if (hasFields) parts.push('row-expandable');
  return parts.join(' ');
}

/** Splits text into alternating plain and `<mark part="match">` segments. */
function renderHighlightedText(
  text: string,
  matcher: CompiledLogMatcher,
  marksActive: boolean,
): TemplateResult | string {
  if (!matcher.active || !text) return text;
  const ranges = findTextMatches(text, matcher);
  if (ranges.length === 0) return text;

  const segments: Array<string | TemplateResult> = [];
  let cursor = 0;
  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index]!;
    if (range.start > cursor) segments.push(text.slice(cursor, range.start));
    const piece = text.slice(range.start, range.end);
    segments.push(
      html`<mark part=${marksActive && index === 0 ? 'match match-active' : 'match'}>${piece}</mark>`,
    );
    cursor = range.end;
  }
  if (cursor < text.length) segments.push(text.slice(cursor));
  return html`${segments}`;
}

/** Renders the search, match navigation, level filters, and action toggles toolbar. */
export function renderLogToolbar(ctx: LogViewerToolbarContext): TemplateResult {
  const showMatchNav = ctx.search.length > 0;

  return html`
    <div part="toolbar" role="toolbar" aria-label=${ctx.localize('logViewerToolbar')}>
      <div part="search-group">
        <span part="search-icon" aria-hidden="true">${searchIcon()}</span>
        <input
          part="search-input"
          type="search"
          .value=${live(ctx.search)}
          placeholder=${ctx.localize('logViewerSearchPlaceholder')}
          aria-label=${ctx.searchLabel}
          aria-invalid=${ctx.regexError ? 'true' : 'false'}
          @input=${ctx.onSearchInput}
          @keydown=${ctx.onSearchKeyDown}
        />
        ${ctx.search.length > 0
          ? html`
              <button
                part="search-clear"
                type="button"
                aria-label=${ctx.clearLabel}
                @click=${ctx.onSearchClear}
              >${closeIcon()}</button>
            `
          : nothing}
        <button
          part=${ctx.regex ? 'regex-toggle regex-toggle-active' : 'regex-toggle'}
          type="button"
          aria-pressed=${ctx.regex ? 'true' : 'false'}
          aria-label=${ctx.localize('logViewerRegex')}
          title=${ctx.localize('logViewerRegex')}
          @click=${ctx.onRegexToggle}
        >.*</button>
      </div>

      ${showMatchNav
        ? html`
            <div part="match-nav">
              <span part="match-count">${ctx.matchSummary}</span>
              <button
                part="prev-match"
                type="button"
                ?disabled=${ctx.matchCount === 0}
                aria-label=${ctx.localize('logViewerPreviousMatch')}
                @click=${ctx.onPrevMatch}
              ><span class="match-prev-glyph" aria-hidden="true">${chevronIcon()}</span></button>
              <button
                part="next-match"
                type="button"
                ?disabled=${ctx.matchCount === 0}
                aria-label=${ctx.localize('logViewerNextMatch')}
                @click=${ctx.onNextMatch}
              ><span class="match-next-glyph" aria-hidden="true">${chevronIcon()}</span></button>
            </div>
          `
        : nothing}

      <div part="level-filters" role="group" aria-label=${ctx.localize('logViewerLevelFilters')}>
        ${LOG_LEVELS.map((level, index) => {
          const active = ctx.activeLevels.has(level);
          const count = ctx.levelCounts[level];
          const label = localizedLevelLabel(level, ctx.localize);
          return html`
            <button
              part=${levelFilterPart(level, active)}
              type="button"
              data-level=${level}
              aria-pressed=${active ? 'true' : 'false'}
              @click=${() => ctx.onLevelToggle(level)}
              @keydown=${(event: KeyboardEvent) => ctx.onLevelKeyDown(event, index)}
            >
              <span class="level-dot" data-level=${level} aria-hidden="true"></span>
              <span class="level-label">${label}</span>
              <span part="level-count">${ctx.formatNumber(count)}</span>
            </button>
          `;
        })}
      </div>

      <div part="actions">
        <button
          part=${ctx.wrap ? 'wrap-toggle wrap-toggle-active' : 'wrap-toggle'}
          type="button"
          aria-pressed=${ctx.wrap ? 'true' : 'false'}
          @click=${ctx.onWrapToggle}
        >${ctx.localize('logViewerWrap')}</button>
        <button
          part=${ctx.follow ? 'follow-toggle follow-toggle-active' : 'follow-toggle'}
          type="button"
          aria-pressed=${ctx.follow ? 'true' : 'false'}
          @click=${ctx.onFollowToggle}
        >${ctx.localize('logViewerFollow')}</button>
        ${ctx.withoutExport
          ? nothing
          : html`
              <button
                part="export-button"
                type="button"
                ?disabled=${ctx.filteredCount === 0}
                @click=${ctx.onExportClick}
              >
                <span class="action-icon" aria-hidden="true">${downloadIcon()}</span>
                <span>${ctx.localize('logViewerExport')}</span>
              </button>
            `}
      </div>
    </div>
  `;
}

/** Renders the inline localized warning note when regex syntax is invalid or unsafe. */
export function renderRegexWarning(message: string): TemplateResult {
  return html`
    <p part="regex-warning">
      <span class="warning-icon" aria-hidden="true">${warningIcon()}</span>
      <span>${message}</span>
    </p>
  `;
}

/** Renders the structured key/value detail table for an expanded log row. */
function renderFieldInspector(
  fields: Readonly<Record<string, unknown>>,
  { detailId, localize, formatNumber, maxFieldLength, maxFieldDepth, maxFieldRows }: LogViewerRowContext,
): TemplateResult {
  const { rows, truncated } = extractFieldRows(
    fields, localize('logViewerCircular'), maxFieldLength, maxFieldDepth, maxFieldRows,
  );
  return html`
    <div id=${detailId} part="detail" role="region" aria-label=${localize('logViewerEntryDetails')}>
      <table part="fields-table">
        <thead>
          <tr>
            <th scope="col" class="sr-only">${localize('logViewerFieldKey')}</th>
            <th scope="col" class="sr-only">${localize('logViewerFieldValue')}</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(
            (row) => html`
              <tr part="field-row">
                <th
                  scope="row"
                  part="field-key"
                  style=${styleMap({ '--_lr-log-field-depth': String(row.depth) })}
                >${isolateText(row.key, 'ltr')}</th>
                <td part="field-value" data-value-type=${row.valueKind} dir="auto">${row.valueText}${row.cut
                  ? html`<span part="field-value-truncated">${localize('logViewerValueTruncated', {
                      shown: formatNumber(row.cut.shown),
                      total: formatNumber(row.cut.total),
                    })}</span>`
                  : nothing}</td>
              </tr>
            `,
          )}
        </tbody>
      </table>
      ${truncated ? html`<p part="fields-truncated">${localize('logViewerFieldsTruncated')}</p>` : nothing}
    </div>
  `;
}

function renderTimestamp(record: NormalizedLogRecord, id: string, text: string): TemplateResult {
  return record.timestampMs === undefined
    ? html`<span id=${id} part="timestamp" dir="auto">${text}</span>`
    : html`<time id=${id} part="timestamp" dir="auto" datetime=${new Date(record.timestampMs).toISOString()}>${text}</time>`;
}

/** Renders one virtualized log entry row and its optional expanded structured fields inspector. */
export function renderLogRow(ctx: LogViewerRowContext): TemplateResult {
  const { record, index, isFocused, isSelected, isExpanded, isMatch, isActiveMatch } = ctx;
  const level = record.level;
  const timestamp = ctx.timestampFormatter ? formatLogTimestamp(record, ctx.timestampFormatter) : '';
  const rowParts = buildRowPartNames(level, isSelected, isMatch, isActiveMatch, record.hasFields);
  const source = ctx.showSources ? record.source : undefined;
  // The first match of the active row is the active one: in the source, else in the message.
  const activeInSource = isActiveMatch && !!source && findTextMatches(source, ctx.matcher).length > 0;
  const id = (name: string): string => `${name}-${record.key}`;
  // The short facts name the row and the message describes it, so its text is not one long name.
  const facts = [timestamp && 'time', level && 'level', source && 'source', record.note && 'note'];
  const name = facts.flatMap((fact) => (fact ? id(fact) : [])).join(' ');

  return html`
    <div
      part=${entryLevelPart(level)}
      role="listitem"
      data-index=${index}
      data-level=${ifDefined(level)}
    >
      <div part="row-header">
        <div
          part=${rowParts}
          role="group"
          tabindex=${isFocused ? '0' : '-1'}
          aria-labelledby=${name || id('message')}
          aria-describedby=${ifDefined(name ? id('message') : undefined)}
          data-row-index=${index}
        >
          ${record.hasFields
            ? html`<button
                part="expand-button"
                type="button"
                tabindex=${isFocused ? '0' : '-1'}
                aria-label=${ctx.localize('logViewerEntryDetails')}
                aria-expanded=${isExpanded ? 'true' : 'false'}
                aria-controls=${ifDefined(isExpanded ? ctx.detailId : undefined)}
                data-row-index=${index}
              ><span part="expand-icon" class=${isExpanded ? 'expanded' : ''} aria-hidden="true">${chevronIcon()}</span></button>`
            : html`<span class="expand-spacer" aria-hidden="true"></span>`}
          <div class="row-content">
            ${timestamp ? renderTimestamp(record, id('time'), timestamp) : nothing}
            ${level ? html`<span id=${id('level')} part=${badgeLevelPart(level)}>${ctx.levelLabel}</span>` : nothing}
            ${source
              ? html`<span id=${id('source')} part="source" dir="auto">${renderHighlightedText(source, ctx.matcher, activeInSource)}</span>`
              : nothing}
            ${record.note ? html`<span id=${id('note')} part="note" dir="auto">${record.note}</span>` : nothing}
            <span id=${id('message')} part="message" dir="auto">${renderHighlightedText(record.message, ctx.matcher, isActiveMatch && !activeInSource)}</span>
          </div>
        </div>
        ${ctx.withoutCopy
          ? nothing
          : html`
              <button
                part="copy-button"
                type="button"
                tabindex=${isFocused ? '0' : '-1'}
                data-row-index=${index}
                aria-label=${ctx.copyLabel}
                data-copy-state=${ifDefined(ctx.copyState ?? undefined)}
              >${ctx.copyState === 'success' ? checkIcon() : copyIcon()}</button>
            `}
      </div>
      ${record.hasFields && isExpanded && record.fields
        ? renderFieldInspector(record.fields, ctx)
        : nothing}
    </div>
  `;
}
