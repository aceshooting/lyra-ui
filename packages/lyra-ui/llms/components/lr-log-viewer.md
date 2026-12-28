<!-- GENERATED from llms/data/lr-log-viewer.md -->

# `lr-log-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-log-viewer.js';` (stable alias, registers tag)
- **Class** `LyraLogViewer`, unregistered from `@aceshooting/lyra-ui/components/data/log-viewer/log-viewer.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `search` / `search` since `unreleased`; use property `query`; removal not before `41.0.0` — Searchable data components share the query property for the active filter string.
- **Deprecated property** `showSources` / `show-sources` since `unreleased`; use property `without-sources`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Deprecated property** `showTimestamps` / `show-timestamps` since `unreleased`; use property `without-timestamps`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** none
- **Themeable via** 77 parts, 17 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `viewport`: `--lr-log-viewer-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-log-viewer`

A peer-free, virtualized structured log viewer for observability feeds, CI pipelines, and AI agent runtime logs. Supports windowed rendering for up to 10,000 retained entries, live-tail auto-scroll with automatic pause on scroll-up, severity filter pills with live counts, substring and ReDoS-safe regex search with match navigation, inline cycle-safe key/value field inspection, per-row clipboard copy, and JSONL export. Rows are measured, so wrapped messages and opened details keep scrolling, jumps and following exact, and the first visible entry stays in place while entries are appended or evicted.

**Properties:**

- `entries: readonly LyraLogEntry[]` (attribute: false; defaults to `[]`; clone-owned, bounded, frozen snapshot retaining the newest entries up to `maxEntries`; reassign or use `append()` for incremental streaming updates)
- `levels: readonly LyraLogLevel[] = []` (attribute: false; active severity filter; empty array shows all levels)
- `query: string = ''` (attribute `query`; case-insensitive substring or safe regex when `regex` is set)
- `search: string = ''` (attribute `search`, deprecated) — deprecated alias of `query`.
- `regex: boolean = false` (attribute `regex`, reflected; invalid or ReDoS-risk regex patterns fail closed to literal substring matching and show `[part="regex-warning"]`. A pattern may hold up to 256 characters and one open-ended quantifier (`+`, `*` or `{n,}`), so `user=\w+` works and `user=\w+ status=\d+` does not; bound the others, as in `user=\w{1,40} status=\d+`. Lookaround, a repeated group that itself repeats, alternates or nests a group, and a pattern that can split the same text in too many ways, such as `a{0,99}a+!`, are rejected too. A search that takes longer than one second over the retained entries falls back in the same way. A regular expression reads the first 4,096 characters of each message and source; a plain search reads all of them)
- `follow: boolean = false` (attribute `follow`, reflected; sticks to the newest log entry on append and pauses automatically when the user scrolls away from the bottom, surfacing `[part="jump-to-latest"]`)
- `wrap: boolean = false` (attribute `wrap`, reflected; wraps long log lines instead of scrolling horizontally)
- `withoutTimestamps: boolean = false` (attribute `without-timestamps`; leaves out the locale-formatted timestamps)
- `timestampFormat: LyraLogTimestampFormat = 'time'` (attribute `timestamp-format`; `time` shows the time of day, `datetime` the date as well; the copied text uses the same format, and `[part="timestamp"]` is a `<time>` with the exact moment in `datetime`)
- `withoutSources: boolean = false` (attribute `without-sources`; leaves out the entry source labels)
- `showTimestamps: boolean = true` (attribute `show-timestamps`) and `showSources: boolean = true` (attribute `show-sources`) are deprecated; use the two properties above, which have the opposite meaning
- `maxEntries: number = 10000` (attribute `max-entries`; retention cap clamped to `1..10,000`)
- `maxFieldLength: number = 2000` (attribute `max-field-length`; characters of one string value shown in the details, clamped to `1..100,000`; a longer value is cut and marked with `[part="field-value-truncated"]`; copy and export keep the whole value)
- `maxFieldDepth: number = 6` (attribute `max-field-depth`; levels of nested values shown in the details below the first, clamped to `0..12`; a deeper value is shown as `{…}` or `[…]`)
- `maxFieldRows: number = 200` (attribute `max-field-rows`; rows shown in the details of one entry, clamped to `1..5,000`)
- `withoutExport: boolean = false` (attribute `without-export`; leaves out the export control; `exportJsonl()` stays available to the application)
- `withoutCopy: boolean = false` (attribute `without-copy`, reflected; leaves out the copy button of every entry)
- `withoutToolbar: boolean = false` (attribute `without-toolbar`, reflected; leaves out search, level filters, wrap, follow and export controls; the matching properties keep working, and Escape does not clear a `query` the application set)
- `label?: string` (attribute `label`; accessible region label; host `aria-label` wins)
- `emptyLabel?: string` (attribute `empty-label`; custom empty-state copy)

**Methods:**

- `append(entries: LyraLogEntry | readonly LyraLogEntry[]): void` — O(k) incremental append honoring `maxEntries` and `follow`.
- `clear(): void` — clears all retained entries, selection, expansion, and scroll state.
- `scrollToLatest(): void` — scrolls to the latest visible entry and re-enables `follow`.
- `exportJsonl(): string` — returns newline-delimited JSON for all currently filtered entries.

**Types & event payloads:**
- `LyraLogEntry { readonly id?: string; readonly timestamp?: string | number | Date; readonly level?: LyraLogLevel; readonly source?: string; readonly message: string; readonly note?: string; readonly fields?: Readonly<Record<string, unknown>> }`
- `LyraLogTimestampFormat = 'time' | 'datetime'`
- `LyraLogSelectDetail { readonly entry: LyraLogEntry; readonly index: number; readonly expanded: boolean }`
- `LyraLogFollowChangeDetail { readonly following: boolean }`
- `LyraLogFilterChangeDetail { readonly levels: readonly LyraLogLevel[]; readonly query: string; readonly search: string; readonly regex: boolean; readonly regexError: boolean; readonly matchCount: number; readonly filteredCount: number }`
- `LyraLogCopyDetail extends LyraClipboardWriteSuccess { readonly ok: true; readonly text: string; readonly entry: LyraLogEntry }`
- `LyraLogCopyErrorDetail extends LyraClipboardWriteFailure { readonly ok: false; readonly text: string; readonly reason: LyraCopyErrorReason; readonly error: unknown; readonly entry: LyraLogEntry }`
- `LyraClipboardWriteSuccess { readonly ok: true; readonly text: string }`
- `LyraClipboardWriteFailure { readonly ok: false; readonly text: string; readonly reason: LyraCopyErrorReason; readonly error: unknown }`
- `LyraLogExportDetail { readonly format: 'jsonl'; readonly count: number; readonly content: string }`

**Entries without a level:** an entry whose `level` is missing or not one of the six levels is shown without a severity badge. Its `entry` in events and `entries`, its copied text and its JSONL line have no level either. No level filter counts it, and it is hidden while `levels` selects at least one level.

**Rows and details:** the text of a row can be selected; dragging, double-clicking or Shift-clicking over it selects text and leaves the row as it was. A double-click cannot be known at its first click, so on an entry with `fields` it sends `lr-log-select` twice, once for opening and once for closing the details; an entry without `fields` sends it once. A plain click, Enter or Space selects the row and toggles its `fields`; `[part="expand-button"]` is the separate disclosure button for the same details. A row is named by its time, level, source and note, and described by its message. With `wrap`, a long `source` wraps too and a message without enough room beside it starts on its own line.

**Notes:** `note` is a short remark about an entry, for example `2 fields withheld`. It appears in the row before the message, is part of the row's accessible name, and is included in the copied text and the JSONL line. Search does not match it.

**Withheld data:** `without-export` and `without-copy` remove controls; they do not protect data. Text can still be selected in the browser, so remove protected fields from the entries on the server and say so in `note`.

**Events:** `lr-log-select` (`detail: LyraLogSelectDetail`), `lr-follow-change` (`detail: LyraLogFollowChangeDetail`), `lr-filter-change` (`detail: LyraLogFilterChangeDetail`), `lr-copy` (`detail: LyraLogCopyDetail { ok: true, text, entry }`), `lr-copy-error` (`detail: LyraLogCopyErrorDetail { ok: false, text, reason, error, entry }`), and cancelable `lr-export-request` (`detail: LyraLogExportDetail { format: 'jsonl', count, content }`; `preventDefault()` replaces the download).

**Slots:** `empty` — custom empty-state content.

**CSS parts:** `base`, `toolbar`, `search-group`, `search-icon`, `search-input`, `search-clear`, `regex-toggle`, `regex-toggle-active`, `match-nav`, `match-count`, `prev-match`, `next-match`, `level-filters`, `level-filter`, `level-filter-trace`, `level-filter-debug`, `level-filter-info`, `level-filter-warn`, `level-filter-error`, `level-filter-fatal`, `level-filter-active`, `level-count`, `actions`, `wrap-toggle`, `wrap-toggle-active`, `follow-toggle`, `follow-toggle-active`, `export-button`, `regex-warning`, `limit`, `viewport-wrap`, `viewport`, `list`, `entry`, `entry-level-trace`, `entry-level-debug`, `entry-level-info`, `entry-level-warn`, `entry-level-error`, `entry-level-fatal`, `row-header`, `row`, `row-level-trace`, `row-level-debug`, `row-level-info`, `row-level-warn`, `row-level-error`, `row-level-fatal`, `row-selected`, `row-match`, `row-active-match`, `row-expandable`, `expand-button`, `expand-icon`, `timestamp`, `level`, `level-trace`, `level-debug`, `level-info`, `level-warn`, `level-error`, `level-fatal`, `source`, `note`, `message`, `match`, `match-active`, `copy-button`, `detail`, `fields-table`, `field-row`, `field-key`, `field-value`, `field-value-truncated`, `fields-truncated`, `empty`, and `jump-to-latest`.

**Themeable custom properties:** `--lr-log-viewer-height` (default `var(--lr-size-24rem)`), `--lr-log-viewer-surface-color`, `--lr-log-viewer-toolbar-bg`, `--lr-log-viewer-border-color`, `--lr-log-viewer-radius`, `--lr-log-viewer-row-border-color`, `--lr-log-viewer-row-hover-bg`, `--lr-log-viewer-row-active-bg`, `--lr-log-viewer-row-selected-bg`, `--lr-log-viewer-warn-row-bg`, `--lr-log-viewer-error-row-bg`, `--lr-log-viewer-button-hover-bg`, `--lr-log-viewer-button-active-bg`, `--lr-log-viewer-toggle-active-bg`, `--lr-log-viewer-jump-bg`, `--lr-log-viewer-jump-hover-bg`, and `--lr-log-viewer-jump-active-bg`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-log-viewer.js';
</script>

<lr-log-viewer id="logs" follow></lr-log-viewer>
<script type="module">
  const logs = document.getElementById('logs');
  logs.append([
    { level: 'info', source: 'worker', message: 'Job started', fields: { jobId: 'job_42' } },
    { level: 'error', source: 'worker', message: 'Timeout contacting upstream', fields: { retries: 3 } },
  ]);
</script>
```

A read-only timeline for readers with different rights, exported by the server instead:

```html
<lr-log-viewer id="timeline" wrap without-export without-copy></lr-log-viewer>
<script type="module">
  document.getElementById('timeline').entries = [
    { message: 'Job accepted', source: 'queue' },
    { level: 'warn', message: 'Retrying upload', note: '2 fields withheld', fields: { attempt: 2 } },
  ];
</script>
```
