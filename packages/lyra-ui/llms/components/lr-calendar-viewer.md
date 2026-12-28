<!-- GENERATED from llms/viewers/lr-calendar-viewer.md -->

# `lr-calendar-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-calendar-viewer.js';` (stable alias, registers tag)
- **Class** `LyraCalendarViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/calendar-viewer/calendar-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `ical.js` — see `llms/peers.md`
- **Themeable via** 11 parts, 1 custom property — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-calendar-viewer-max-height`; `body`: `--lr-calendar-viewer-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-calendar-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

`maxEvents` (attribute `max-events`) limits the number of events admitted per document (default 250, maximum 2,500). Changing it re-applies the limit to the already-loaded source without issuing a new network request (a new fetch runs only if the source was not read completely, such as after a failed request, or after the viewer was disconnected).

Fetches and parses `.ics` calendars with the optional `ical.js` peer and renders each VEVENT as
plain text, including its title, start/end time, location, and description. RFC 5545 `DATE` values
remain all-day dates rather than fabricated midnight times, and an all-day `DTEND` is displayed as
the exclusive boundary it represents (14–17 renders as 14–16). No HTML is injected.

Valid early all-day dates, including years `0001`, `0099`, and `0100`, retain their UTC calendar
year when parsed through `ical.js`; the exclusive `DTEND` display rule remains unchanged. The peer
may normalize malformed raw date fields before Lyra receives them.

**Plain events:** a host that already holds calendar data assigns `events` (property only, default
`null`) instead of `src`: an array of `{ id?: string; title: string; start: string; end?: string;
allDay?: boolean; location?: string; description?: string }` records
(`LyraCalendarViewerEventRecord`). Records render in array order through the same text-only model,
parts and bounds as parsed `.ics` events (`max-events`, 2 MiB of rendered text) and need no `ical.js`
peer. `start`/`end` are ISO 8601: a `YYYY-MM-DD` value is an all-day date, a date-time without an
offset is local time, and `allDay: true` uses only the leading date with an exclusive `end` (the
day after the last day, as in iCalendar). An invalid, reversed or kind-mismatched date is ignored
for that field only; a non-string or blank `title` shows the localized no-title text; non-object
entries are skipped. A non-array value or too many records renders the localized failure or
resource-limit message and fires `lr-render-error`. Whenever `events` is non-null (including `[]`,
the empty-calendar note) it takes precedence over `src`, which is neither fetched nor parsed, and
any in-flight load is superseded; `null` restores `src`. The array is read once per assignment, so
reassign a new array to change the view.

```ts
calendar.events = [
  { id: 'kickoff', title: 'Kickoff', start: '2026-07-14T14:00:00Z', end: '2026-07-14T15:00:00Z' },
  { title: 'Offsite', start: '2026-07-20', end: '2026-07-22', allDay: true }, // 20 and 21
];
```

**Properties:** `src: string = ''` (ignored while `events` is set), `events:
LyraCalendarViewerEventRecord[] | null = null`, `name: string = ''`, and `maxHeight: string = ''`
(attribute `max-height`); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. A host `aria-label` takes
precedence over `name` by attribute presence, including an explicitly empty value. `highlights`,
`activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`) provide the shared text-viewer contract. Fragment
resolution is an exact DOM `id` lookup, but generated event markup defines no fragment ids, so a
fragment jump reports `found: false`. Use a text-quote anchor for event content.

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and
`scrollToAnchor()` operate on rendered event text and emit `lr-search-change`/`lr-anchor-result`.

**Events:**

- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-render-error` with `detail.error` when fetching or parsing fails.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever rendered-calendar search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
readonly TextSelectRect[] }`) — fired after a selection ends inside the rendered calendar.

`lr-highlight-activate` is not part of this viewer's event contract: painted text highlights are
passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base`, `body`, `event-list`, `event`, `event-summary`, `event-time`, `event-location`,
`event-description`, `spinner`, `error`, and `anchor-live-region` (an aria-hidden, non-live shadow
mirror of the latest anchor-jump message; the spoken copy is appended to the shared document-level
polite sink only while the viewer and its composed ancestors are exposed to the accessibility tree).

**Themeable custom properties:** `--lr-calendar-viewer-max-height` (default `none`) — maximum block
size of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.

**Optional peer dependency:** install `ical.js` with `pnpm add ical.js`. The component registers
`text/calendar` and falls back to matching `.ics` filenames in `<lr-document-viewer>`.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the calendar. The accepted model is further
bounded by `max-events` and 2 MiB of rendered event text. Search, selection and text-quote anchors cover every accepted event.
