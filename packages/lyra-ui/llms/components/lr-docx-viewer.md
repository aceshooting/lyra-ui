<!-- GENERATED from llms/viewers/lr-docx-viewer.md -->

# `lr-docx-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-docx-viewer.js';` (stable alias, registers tag)
- **Class** `LyraDocxViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `mammoth` — see `llms/peers.md`
- **Themeable via** 12 parts, 15 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-docx-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`. Embedded raster images also use `img-src data:`.

`data: Blob | ArrayBuffer | null = null` is a property-only source for a Blob, File, or
ArrayBuffer up to 16 MiB. A supplied value takes precedence over `src` and uses the same
validation and parsing as a URL source. Clear it with `null` to resume the current URL.
The viewer copies buffer bytes when the load starts after the reactive update. Pass a Blob
to capture the bytes before then. A replacement source supersedes the pending load.

Reads a `.docx` Word document from `src` or local `data`, converts it to semantic HTML with the optional
`mammoth` peer, sanitizes that HTML through the optional `dompurify` peer, and renders the result.
Mammoth preserves document structure such as headings, paragraphs, lists, tables, and validated
inline raster images; it is not intended to reproduce pixel-exact Word page layout. There is no
unsanitized rendering escape
hatch: if `dompurify` is unavailable, rendering is blocked even when Mammoth converted successfully.
Converted markup then passes through the passive-document profile: form controls, custom elements and,
with `links="off"`, links are unwrapped to ordinary text/children where safe, remote navigation/resource
attributes are removed, and a kept link has no `href` and follows `links`. Images render only inline base64 GIF,
JPEG, PNG, or WebP data; same-document SVG fragment references may remain.

Word 97 to 2003 binary documents (`.doc`, `application/msword`) open in the same viewer through a
built-in reader that loads only for that format and needs neither peer. It shows the main text with
headings, paragraphs, lists (as bullets), simple tables, bold, italic, underline, strikethrough,
superscript, subscript, and inline pictures: PNG, JPEG and BMP, and EMF and WMF drawings with the
limits that `<lr-svg-viewer>` documents for metafiles. Pictures in other formats, such as TIFF and PICT,
headers, footers, footnotes, endnotes, comments, text boxes and other floating shapes,
fonts, colors, list numbers and hyperlink targets are not shown. Text deleted under change tracking
and hidden text are left out. Hyperlink targets are never read, so `links` has no effect.
Headings, anchors, highlights and search work as for `.docx`. Encrypted files, files older than Word 97 and malformed files show
the load error. Input is capped at 16 MiB, 4,000,000 characters, 50,000 paragraphs, 100,000 table
cells and 500 pictures of at most 10 MiB each (40 MiB of stored picture data in total; an EMF or WMF drawing past it is left out). The EMF, WMF and BMP pictures of a
document share 67,108,864 bitmap pixels, 64 MiB of output and five seconds; one past a limit is left out.
DOCX admission now shares the editor's ZIP checks: input and each expanded entry are capped at
16 MiB, with at most 2,048 entries, 64 MiB total expansion, 250,000 XML nodes, and XML depth 128.
The shared `@aceshooting/lyra-ui/utils/docx-zip-admission.js` route exposes the ZIP metadata
boundary to integrations that process DOCX bytes. `inspectDocxZip` checks archive structure,
entry names, declared sizes, and the ZIP byte/count ceilings before expansion; by default it also
requires the package content-types, relationships, and main document parts. Pass `false` for
`requireParts` only when validating a partial ZIP independently of DOCX document admission.
It returns entry metadata rather than expanded content. `validDocxZipName` checks one entry path;
it does not validate an archive. Explicit admission rejections throw `DocxZipAdmissionError` with
code `invalid-document`, `resource-limit`, or `aborted`; a malformed UTF-8 entry name is an
`invalid-document` rejection. An archive whose end-record comment hides another end-record
signature is rejected as `invalid-document`, because ZIP readers that open the last such signature
would otherwise read an archive these checks never inspected. The DOCX, PPTX, XLSX and EPUB viewers
also refuse a ZIP that a sequential and a directory-based reader could read differently: the first
entry must start at byte zero, entries and the central directory must follow each other without gaps,
and local headers and data descriptors must agree with the central directory. `lr-archive-viewer`
still lists an archive with a gap before its directory, such as a signed Android or Java archive.
`DOCX_ZIP_LIMITS` publishes the shared input, entry, expansion, XML, node, and depth ceilings.

Every rendered heading's slug (the same GitHub-slugger-style algorithm `<lr-markdown>` uses) is
stamped as its `id` and cached into `getHeadingTree()`'s document-ordered outline. Duplicate
headings receive monotonic `-1`, `-2`, … suffixes; used suffixes are never re-probed for the same
base, so one bounded heading pass performs linear aggregate dedupe work. Adopts
`DocumentAnchorTarget`: `fragment` anchors resolve against that outline, `text-quote` anchors via
the shared quote-scoping helpers; `highlights` re-resolve by quote after every render. Native
keyboard actions are exposed only for highlights whose quote resolves in the currently loaded
document; unresolved highlights and idle/loading/error states never expose an enabled no-op.

**Properties:** `src: string = ''`, `links: LyraViewerLinks = 'event'` (`'off'` unwraps links passively,
`'event'` retains neutralized HTTP(S) links that emit cancelable `lr-link-activate`, and `'native'`
opens uncanceled links in a new tab with `noopener,noreferrer`), `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`). A nonempty host `aria-label` makes the host the sole named semantic owner: the host takes the
viewer's role through `ElementInternals` and the shadow owner drops its role and name. With an
explicitly empty host label, the shadow document keeps `role="document"` and an empty accessible
name; when the attribute is absent, `name` and the localized label are fallbacks. `maxHeight` caps the
scrollable document body; invalid CSS `max-height` values, declaration breaks, and `url()` are
ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set; give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. The inherited anchor-target properties are `highlights: readonly LyraHighlight[] = []` (property
only; reassign after mutation), `activeHighlightId: string | null = null` (attribute
`active-highlight-id`), `anchor: LyraAnchor | string | null = null` (property only), and
`anchorKinds: readonly LyraAnchorKind[] = ['fragment', 'text-quote']` (this viewer's supported
`LyraAnchor.kind` values).

**Methods:** `getHeadingTree()` returns the document-ordered outline as `DocxHeadingItem[]` (`{ id,
label, level }`), cached on every successful load and empty from the moment its source is replaced,
after a failure, once the source is cleared, and after a disconnect. Replacing or clearing the source retires a pending
`scrollToAnchor()` retry, which resolves `false`. `search(query)` resolves the match count via a
case-insensitive substring search over the rendered content's text (empty/whitespace query, or a
non-string one, behaves like `clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches
(wrapping, resolving `false` when there are none). A new search ends one that has not finished, which then
resolves `0` without an event. When jumps, searches, steps and highlight actions overlap, the one started last
decides the place; an assigned `anchor` counts from its assignment. `clearSearch()` clears the query, matches, and
painted marks. It indexes at most 1,000,000 code units/20,000 text nodes per content generation,
accepts at most 4,096 query code units, scans at most 4,000,000 code units, retains 1,000 matches,
and paints a 200-range search window.

**Events:** `lr-link-activate` (cancelable, `detail: { href }`) when an external HTTP(S) hyperlink is
activated while `links` is `'event'` or `'native'`. `lr-render-error` with `detail.error` only when fetching, conversion, or sanitization
fails terminally. Non-fatal Mammoth conversion messages emit `lr-viewer-diagnostic` instead;
`detail.diagnostic` is readonly `{ code: 'docx-conversion-message', severity: 'warning', fatal:
false, source: 'mammoth', cause }`. `lr-search-change` (`detail: { query, matchCount,
matchCountExact, activeIndex }`) — from search/navigation/clear, canonical source reset, and
effective-locale re-evaluation.
`lr-highlight-activate` (`detail: { highlightId }`) — a painted `text-quote` highlight was clicked or its
resolved keyboard action was activated.
`lr-text-select` (`detail: { text, anchor, rects }`) — fired on selection end inside the rendered
content. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call.

Mammoth's conversion result is usable only when it has own-data `value: string` and an own-data
`messages` array; an unusable primary result is terminal. From a usable result, the first 100
message positions are considered, malformed entries are omitted, and valid opaque causes are
retained in their diagnostics. Sanitized document content remains visible while those non-fatal
diagnostics are emitted.

**CSS parts:** `base`, `body`, `content`, `limit` (localized notice shown while only the first highlights are drawn), `spinner`, `error` (also the notice, above the content, that a
part of the viewer could not be loaded), `highlight` (a painted `text-quote`
highlight), `highlight-actions` (keyboard-accessible actions for resolved highlights),
`highlight-action` (one native highlight activation button), `search-match` (a painted in-document
search match), and `search-match-active` (the currently active search match, also carries
`search-match`; under forced colors both keep system mark/highlight colors with an outline), plus `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest
anchor-jump message; the spoken copy is appended to the shared document-level polite sink only
while the viewer and its composed ancestors are exposed to the accessibility tree).

A document of 64 or more top-level blocks loads and resizes faster with `max-height` set to a length
such as `40rem` or `80dvh`: blocks outside the visible part then skip layout until they are needed.
This does not apply to percentages, to `fill`, or to a cap set only through the custom property.

**Themeable custom properties:** `--lr-docx-viewer-max-height` (default `none`) — maximum block size
of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.
`--lr-docx-viewer-table-header-bg` (default `var(--lr-color-brand-quiet)`) retints a
rendered document table's header row (`th`), independent of the highlight backgrounds below.
Highlight backgrounds are independently themeable with
`--lr-docx-viewer-highlight-accent-bg`,
`--lr-docx-viewer-highlight-success-bg`,
`--lr-docx-viewer-highlight-warning-bg`,
`--lr-docx-viewer-highlight-danger-bg`, and
`--lr-docx-viewer-highlight-neutral-bg`, defaulting to the matching quiet color tokens --
except neutral, which defaults to `var(--lr-color-surface-raised)`: `[part='content']` paints no
background of its own and therefore shows `[part='base']`'s `--lr-color-surface`, so a neutral
highlight falling back to that same token would render as unhighlighted.
`--lr-docx-viewer-highlight-active-bg` and
`--lr-docx-viewer-highlight-active-outline` style the active host highlight.
`--lr-docx-viewer-search-match-bg`,
`--lr-docx-viewer-search-match-active-bg`, and
`--lr-docx-viewer-search-match-active-color` style resting and active search matches.
Highlight action buttons accept `--lr-docx-viewer-action-bg` (default `var(--lr-color-surface)`), `--lr-docx-viewer-action-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-docx-viewer-action-active-bg`.

**Optional peer dependencies:** install `mammoth` and `dompurify` with `pnpm add mammoth dompurify`
for `.docx` files. Word 97–2003 binary documents (`.doc`) use a built-in reader that loads on demand
and needs neither peer. The component registers eager `application/vnd.openxmlformats-officedocument.wordprocessingml.document`
and `application/msword` renderers with `<lr-document-viewer>` (plain `render` hooks, no `load()`
hook — importing this module defines `<lr-docx-viewer>` immediately; only `mammoth`/`dompurify` or
the built-in `.doc` reader load on demand) and matches `.docx` and `.doc` filenames when the MIME
type is generic.

A granular consumer (not importing the `all.js` compatibility bundle) who wants `<lr-docx-viewer>`'s
own class module deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer-register.js`, which installs the
same registration lazily and exports `DOCX_VIEWER_TAG` (`'lr-docx-viewer'`) as a stable reference to
the tag it eventually registers.

DOCX resources are capped at 16 MiB, and a remote body stops streaming at that ceiling. Exceeding
the limit surfaces the localized
`documentPreviewResourceTooLarge` message. So does a document that becomes too large when it is
converted: a note, link address, style name or picture counts at every place that uses it, up to
250,000 elements, 64 MiB of text at two bytes a character, and 64 MiB of pictures. A Mammoth style map embedded in the file is not applied.

```html
<lr-docx-viewer
  src="/files/report.docx"
  name="report.docx"
  max-height="32rem"
></lr-docx-viewer>
```
