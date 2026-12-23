import { html, nothing, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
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
  readonly showTimestamps: boolean;
  readonly showSources: boolean;
  readonly matcher: CompiledLogMatcher;
  readonly locale: string;
  readonly copyState: 'success' | 'error' | null;
  readonly copyLabel: string;
  readonly detailId: string;
  readonly localize: (key: LogViewerStringKey, values?: Record<string, string | number>) => string;
  readonly onRowActivate: (index: number) => void;
  readonly onRowFocus: (index: number) => void;
  readonly onRowKeyDown: (event: KeyboardEvent, index: number) => void;
  readonly onCopyClick: (event: Event, record: NormalizedLogRecord) => void;
}

function localizedLevelLabel(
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

function entryLevelPart(level: LyraLogLevel): string {
  switch (level) {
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
  level: LyraLogLevel,
  isSelected: boolean,
  isMatch: boolean,
  isActiveMatch: boolean,
  hasFields: boolean,
): string {
  const parts: string[] = ['row'];
  switch (level) {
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
  isActiveRow: boolean,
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
      html`<mark part=${isActiveRow && index === 0 ? 'match match-active' : 'match'}>${piece}</mark>`,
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
        <button
          part="export-button"
          type="button"
          ?disabled=${ctx.filteredCount === 0}
          @click=${ctx.onExportClick}
        >
          <span class="action-icon" aria-hidden="true">${downloadIcon()}</span>
          <span>${ctx.localize('logViewerExport')}</span>
        </button>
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
  detailId: string,
  localize: (key: LogViewerStringKey) => string,
): TemplateResult {
  const { rows, truncated } = extractFieldRows(fields, localize('logViewerCircular'));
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
                >${row.key}</th>
                <td part="field-value" data-value-type=${row.valueKind} dir="auto">${row.valueText}</td>
              </tr>
            `,
          )}
        </tbody>
      </table>
      ${truncated ? html`<p part="fields-truncated">${localize('logViewerFieldsTruncated')}</p>` : nothing}
    </div>
  `;
}

/** Renders one virtualized log entry row and its optional expanded structured fields inspector. */
export function renderLogRow(ctx: LogViewerRowContext): TemplateResult {
  const { record, index, isFocused, isSelected, isExpanded, isMatch, isActiveMatch } = ctx;
  const level = record.level;
  const levelLabel = localizedLevelLabel(level, ctx.localize);
  const timestamp = ctx.showTimestamps ? formatLogTimestamp(record, ctx.locale) : '';
  const rowParts = buildRowPartNames(level, isSelected, isMatch, isActiveMatch, record.hasFields);

  return html`
    <div
      part=${entryLevelPart(level)}
      role="listitem"
      data-index=${index}
      data-level=${level}
    >
      <div part="row-header">
        <button
          part=${rowParts}
          type="button"
          tabindex=${isFocused ? '0' : '-1'}
          aria-expanded=${ifDefined(record.hasFields ? (isExpanded ? 'true' : 'false') : undefined)}
          aria-controls=${ifDefined(record.hasFields && isExpanded ? ctx.detailId : undefined)}
          data-row-index=${index}
          @click=${() => ctx.onRowActivate(index)}
          @focus=${() => ctx.onRowFocus(index)}
          @keydown=${(event: KeyboardEvent) => ctx.onRowKeyDown(event, index)}
        >
          ${record.hasFields
            ? html`<span part="expand-icon" class=${isExpanded ? 'expanded' : ''} aria-hidden="true">${chevronIcon()}</span>`
            : html`<span class="expand-spacer" aria-hidden="true"></span>`}
          ${ctx.showTimestamps && timestamp
            ? html`<span part="timestamp">${timestamp}</span>`
            : nothing}
          <span part=${badgeLevelPart(level)}>${levelLabel}</span>
          ${ctx.showSources && record.source
            ? html`<span part="source" dir="auto">${renderHighlightedText(record.source, ctx.matcher, isActiveMatch)}</span>`
            : nothing}
          <span part="message" dir="auto">${renderHighlightedText(record.message, ctx.matcher, isActiveMatch)}</span>
        </button>
        <button
          part="copy-button"
          type="button"
          tabindex=${isFocused ? '0' : '-1'}
          aria-label=${ctx.copyLabel}
          data-copy-state=${ifDefined(ctx.copyState ?? undefined)}
          @click=${(event: Event) => ctx.onCopyClick(event, record)}
          @keydown=${(event: KeyboardEvent) => ctx.onRowKeyDown(event, index)}
        >${ctx.copyState === 'success' ? checkIcon() : copyIcon()}</button>
      </div>
      ${record.hasFields && isExpanded && record.fields
        ? renderFieldInspector(record.fields, ctx.detailId, ctx.localize)
        : nothing}
    </div>
  `;
}
