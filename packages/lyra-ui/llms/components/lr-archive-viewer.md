<!-- GENERATED from llms/viewers/lr-archive-viewer.md -->

# `lr-archive-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-archive-viewer.js';` (stable alias, registers tag)
- **Class** `LyraArchiveViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/archive-viewer/archive-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 12 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-archive-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Lists entry names and human-readable declared uncompressed sizes inside a `.zip` archive. It is
listing-only: entry content is never inflated, rendered, or previewed, and the component has no
runtime archive-parser dependency. One owned central-directory parser validates local-header
bounds, supported compression methods, entry names, and the 10,000-entry ceiling (nothing is
inflated, so a large declared size is listed; a stored, uncompressed entry whose declared size
differs from its stored bytes is rejected as malformed), then returns the immutable metadata used directly by
the listing. The list composes `<lr-virtual-list>` for large archives.

**Properties:** `src: string = ''`, `name: string = ''`, `maxHeight: string = ''` (attribute
`max-height`), and `maxBytes: number = 26214400` (attribute `max-bytes`, default 25 MiB, effective
range 1–250 MiB) — a host-level `aria-label` takes precedence over `name` by attribute presence,
including an explicitly empty value, when naming the `role="region"` listing. `maxHeight` caps the
scrollable archive body; invalid CSS `max-height` values, declaration breaks, and `url()` are
ignored. The viewer also exposes the shared text-viewer
contract: `highlights`, `activeHighlightId`, `anchor`, and `anchorKinds` (`['text-quote', 'fragment']`).

**Methods:** `search(query)` matches loaded paths case-insensitively and resolves to the match count,
or `0` if a new search or `clearSearch()` replaces its results first. `searchNext()` and `searchPrevious()`
wrap and scroll the active virtualized row into view. Limits are 4,096 code units per query and
4,000,000 per pass. With `matchCountExact: false`, the count is a lower bound. `scrollToAnchor()` resolves text-quote and fragment anchors and emits
`lr-anchor-result`. A fragment id is the exact ZIP entry path. A text quote resolves within one
complete entry path; both forms first mount the absolute virtualized row and only then perform the
shared DOM-level anchor resolution. Quotes, highlights and selections address entry paths only:
the icon and the visually hidden kind and size text are outside the quotable text. Locating a
quote's entry charges each entry path plus the quote's own fields to one 4,000,000 code-unit
pass, so a very long quote over a very large listing can report `found: false`. Replacing or
clearing `src` retires a pending `scrollToAnchor()` retry, which resolves `false`. Rendered rows intentionally do not expose entry paths as DOM
ids; the fragment mapping is resolved against archive metadata. A jump whose archive is replaced
by a concurrent `src` reassignment mid-flight, or whose row cannot be located after the wait,
reports `found: false` rather than a phantom success. A ZIP central directory may legally repeat
an entry path across multiple entries; since a fragment id names only the path, it always
resolves to that path's first central-directory occurrence (the same first-match precedent as
`document.getElementById()`/`:target` for a duplicated DOM id) — a later duplicate is not
independently addressable through the fragment/anchor API. `search()`/`searchNext()`/
`searchPrevious()` are unaffected: they track each occurrence by its true row position, so
navigating search matches (and the resulting active-row highlight) correctly reaches every
duplicate-named entry, not just the first.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching or parsing fails;
`lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) from search,
navigation, clear, canonical source reset, and effective-locale re-evaluation; `lr-text-select`
(`detail: { text, anchor, rects }`) for a selection contained within one
entry path; and `lr-anchor-result` (`detail: { found }`) after anchor resolution.
`lr-highlight-activate` is not part of this viewer's event contract: archive entry-path highlights
are passive and cannot be activated.

**CSS parts:** `base`, `body`, `entry`, `entry-icon`, `entry-kind` (visually hidden "File"/"Folder" text), `entry-name`, `entry-name-dir`, `entry-size`,
`highlight` (the `<mark>` fallback for a painted entry-path quote), `spinner`, `error`, and
`anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest anchor-jump message; the
spoken copy is appended to the shared document-level polite sink only while the viewer and its
composed ancestors are exposed to the accessibility tree). A directory row's name element carries
both `entry-name` and
`entry-name-dir` (a part list), so `::part(entry-name-dir)` selects only directory names while
`::part(entry-name)` still selects every name. Entry rows are rendered into the embedded
`<lr-virtual-list>`'s own shadow root and forwarded with `exportparts`, so
`lr-archive-viewer::part(entry)` (and every other row part above) reaches them from a consuming
stylesheet.

**Themeable custom properties:** `--lr-archive-viewer-max-height` (default `none`) caps the
scrollable `[part="body"]` and is also settable through `maxHeight`/`max-height`. Left unset,
the body itself is uncapped but the virtualized listing inside it still stops at
`--lr-virtual-list-height` (default `24rem`) and scrolls within that height.
`--lr-archive-viewer-highlight-accent-bg`,
`--lr-archive-viewer-highlight-success-bg`,
`--lr-archive-viewer-highlight-warning-bg`,
`--lr-archive-viewer-highlight-danger-bg`, and
`--lr-archive-viewer-highlight-neutral-bg` control tone backgrounds. The neutral default is
`var(--lr-color-surface-raised)`, deliberately not `--lr-color-surface`: entry rows paint no
background of their own and therefore show the viewer's `--lr-color-surface`, so a neutral highlight
falling back to that same token would render as unhighlighted.
`--lr-archive-viewer-highlight-active-bg` and
`--lr-archive-viewer-highlight-active-outline` control the active quote.

**Exports:** `ArchiveEntry` — `{ name: string; dir: boolean; size: number }`.

The lazy registry registers `application/zip` and `application/x-zip-compressed`, with a `.zip`
filename fallback, and imports the viewer only when a matching archive is opened. Both registrations declare
`capabilities: { anchors: ['text-quote', 'fragment'], search: true, textSelect: true }` — sibling to
`load`, not inside it, so feature detection can read the capabilities without paying for the lazy
import. Opening a `.zip` through `<lr-document-viewer>` forwards `anchor`/`highlights` to the mounted
viewer, so a deep link into an entry name survives the registry hop. `.tar`, `.rar`, and other
archive formats fall through to `<lr-document-preview>`'s generic download fallback.

A granular consumer (not importing the `all.js` compatibility bundle) must import
`@aceshooting/lyra-ui/components/viewers/archive-viewer/archive-viewer-register.js` once to install
this registration; without it `<lr-document-viewer>` never recognizes `.zip` files and falls
through to the generic download fallback described above. That entry also exports
`ARCHIVE_VIEWER_TAG` (`'lr-archive-viewer'`) as a stable reference to the tag it eventually
registers.

Remote resources are capped at `maxBytes` (default 25 MiB, configurable up to 250 MiB via
`max-bytes`); exceeding it surfaces the localized `documentPreviewResourceTooLarge` message instead
of the entry listing.
