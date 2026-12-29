<!-- GENERATED from llms/viewers/lr-ebook-viewer.md -->

# `lr-ebook-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-ebook-viewer.js';` (stable alias, registers tag)
- **Class** `LyraEbookViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/ebook-viewer/ebook-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `epubjs` — see `llms/peers.md`
- **Themeable via** 11 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-ebook-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`. Chapter iframes inherit the page's CSP, so allow `blob:` and `data:` in
`img-src`: SVG picture files of a book show from `data:` addresses, its other files from `blob:` ones.

Renders EPUB ebooks through the optional `epubjs` peer. `src` is fetched as an `ArrayBuffer`, and
epub.js renders the reading area into its stable `mount` element, using an internal iframe for
chapter content. A usable book exposes `ready`, `renderTo()`, and `destroy()`, and its rendition
exposes `display()`, `prev()`, `next()`, `on()`, and `annotations.highlight()`/`remove()`; an absent
required capability is terminal. Navigation and spine data are optional.

Genuine native `Selection`/`Range` objects from the current chapter iframe are accepted through
platform accessors, including across document realms. Arbitrary peer-owned accessors remain
uninvoked, and callbacks from replaced or disconnected books cannot emit stale selections.

**Properties:** `src: string = ''`, `links: LyraViewerLinks = 'event'` (`'event'` emits cancelable
`lr-link-activate` without navigating, `'off'` leaves external chapter links inert, and `'native'`
opens an uncanceled external link in a new tab with `noopener,noreferrer`; internal relative chapter
links remain navigable), and `name: string = ''`. A non-empty host `aria-label` names the
host, which takes the `region` role through `ElementInternals`, and the inner reading region then
drops its own `role="region"` and name (the shared viewer rule); an explicitly empty `aria-label=""` still wins over `name` on that region. (There is
no matching JS property: set the attribute.) `maxHeight: string = ''`
(attribute `max-height`) caps the `mount` area epub.js renders into; invalid CSS `max-height`
values, declaration breaks, and `url()` are ignored. `location: string = ''`
(not reflected — CFIs are long) is
a CFI or spine href identifying the current reading position: set before the book finishes
loading it's recorded and applied once ready, set after it applies immediately, and epub.js's own
`relocated` event keeps it in sync with user navigation without re-triggering its own `display()`
call. A controlled `location` assignment made synchronously inside `lr-location-change` wins over
the peer-reported CFI and is displayed. `anchorKinds: readonly LyraAnchorKind[] = ['cfi',
'text-quote']` (this
viewer's supported `LyraAnchor.kind` values for the shared anchor-target contract). A `text-quote`
anchor's trimmed quote is found section by section, its `prefix`/`suffix` picking among repeats.

**Methods:** `getToc()` resolves the EPUB's own navigation document (`book.navigation.toc`,
populated once `book.ready` resolves) flattened into document-ordered `EbookTocItem[]` (`{ id,
label, href, level }`, `level` starting at 1 for a top-level entry, `id` falling back to `href`
when a navigation entry has none), `[]` before a book has loaded (including while a newly assigned
`src` loads) or when navigation is absent. A `location` assigned together with a new `src` is shown in
the new book, never on the previous one. TOC
projection examines at most 10,000 positions, nodes, and depth 100; malformed entries are skipped
without preventing later valid entries. `search(query)` resolves the
match count across every spine section, in document order, via epub.js's own `item.load()`/
`item.find()`/`item.unload()` (empty/whitespace query behaves like `clearSearch()`; a newer
`search()` call or a `src` change aborts an in-flight scan; peer output is capped at 10,000
matches after at most 1,000 spine items and 4,000,000 result code units; queries are capped at 4,096
code units); `searchNext()`/`searchPrevious()`
advance/step back through matches (wrapping, resolving `false` when there are none); `clearSearch()`
clears the query, matches, and painted search annotation. `matchCountExact: false` also reports
malformed or holey spine/find data and failed section load/unload work, not only a search ceiling.

**Events:** `lr-link-activate` (cancelable, `detail: { href }`) when an external HTTP(S) chapter link
is activated while `links` is `'event'` or `'native'`; `lr-render-error` with `detail.error` when fetching, opening, or rendering fails;
`lr-location-change` (`detail: { cfi, href }`) fired from epub.js's own `relocated` event (after a
previous/next chapter button it is also announced politely with the matching table-of-contents
label, or a generic location message);
`lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) from search,
navigation, clear, canonical source reset, and effective-locale re-evaluation; `lr-anchor-result`
(`detail: { found }`) after an anchor is
applied; `lr-highlight-activate` (`detail: { highlightId }`) when a painted CFI highlight is clicked; and
`lr-text-select` (`detail: { text, anchor, rects }`) after selection inside a chapter iframe.
Selection text is capped at 4,096 code units and selection rectangles at 1,000.

**CSS parts:** `base` (explicit `aria-busy="true"|"false"`; visible loading text is ordinary
non-live shadow content and later loading transitions use the shared document-level polite sink),
`toolbar`, `previous-button`, `next-button`, `previous-icon`, `next-icon`,
`mount`, `limit` (localized notice shown while only the first highlights are drawn), `spinner` (the shared loading treatment), and `error` (ordinary visible text; later error transitions use the shared document-level
assertive sink), plus `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest
anchor-jump message; the spoken copy is appended to the shared document-level polite sink only
while the viewer and its composed ancestors are exposed to the accessibility tree). Search state is
exposed through `lr-search-change`; search results are not announced.

**Themeable custom properties:** `--lr-ebook-viewer-max-height` (default `none`) — maximum block
size of `[part="mount"]` before it scrolls internally; also settable via the `max-height` property,
which writes this token inline. Painted highlights read `--lr-ebook-viewer-highlight-accent-bg`,
`--lr-ebook-viewer-highlight-success-bg`, `--lr-ebook-viewer-highlight-warning-bg`,
`--lr-ebook-viewer-highlight-danger-bg` and `--lr-ebook-viewer-highlight-neutral-bg` (each falling back to the matching
shared quiet token, and neutral to `--lr-color-surface-raised`), `--lr-ebook-viewer-highlight-active-outline` (the active highlight's stroke)
and `--lr-ebook-viewer-search-match-bg`. A host with a definite height gives the reading area the
remaining height; an auto-height host keeps the `10rem` minimum. The chapter iframes epub.js creates
carry a `title` taken from `name` (or the localized region name). Changing `src` clears `location`
unless the same update assigns a new one; a reconnect keeps it.

`--lr-viewer-pager-button-hover-bg` (default `var(--lr-color-brand-quiet)`) sets the chapter
buttons' hover fill and the base for their pressed fill.

The toolbar buttons use the component-specific localized labels `ebookViewerPreviousChapter` and
`ebookViewerNextChapter` (English: “Previous chapter” / “Next chapter”), so they remain
unambiguous beside other previous/next controls and are overridable through `.strings`.

**Reparenting:** a synchronous same-task reparent (`append()` of the connected element) reloads the book,
because it destroys the chapter iframes epub.js renders into; use `moveBefore()` to keep the book and its position.

**Optional peer dependency:** install `epubjs` with `pnpm add epubjs`. The document-viewer registry
matches `application/epub+zip` and `.epub` filenames, declaring `{ anchors: ['cfi', 'text-quote'],
search: true, textSelect: true }` capabilities and forwarding `anchor`/`highlights` to the mounted
viewer. The peer loader requires the callable EPUB factory; malformed module shapes fail closed.
Importing `@aceshooting/lyra-ui/components/lr-ebook-viewer.js` installs this registration. To load the
viewer only when an EPUB is opened, import
`@aceshooting/lyra-ui/components/viewers/ebook-viewer/ebook-viewer-register.js` instead, before the
`<lr-document-viewer>` is created. That entry also
exports `EBOOK_VIEWER_TAG` (`'lr-ebook-viewer'`) as a stable reference to the tag it eventually
registers.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the ebook.

Adopts the shared anchor-target contract (`highlights`, `activeHighlightId`, `scrollToAnchor()`,
events `lr-highlight-activate`/`lr-text-select`/`lr-anchor-result`): a `cfi` anchor displays
directly via `rendition.display()`; a `text-quote` anchor resolves by scanning the spine with
epub.js's own `item.find()`, since chapter content lives inside epub.js-owned iframes rather than
this component's own shadow DOM — `lr-text-select` mirrors epub.js's own `selected` event for the
same reason. `highlights` (kind `cfi`) paint via `rendition.annotations.highlight()` and are
re-applied whenever the rendition is recreated (a `src` change, or a reconnect remount), since
epub.js doesn't persist annotations across a fresh `renderTo()`.

Rejected or synchronous failures from display, previous/next navigation, search annotation, or
anchor application enter the localized error state and emit `lr-render-error`. Anchor failures
emit one `{ found: false }`, and superseded async anchor/search work cannot mutate the current book.
A book epub.js cannot open (a missing container or package document, which it reports through its
`openFailed` event without settling `ready`) likewise enters the error state instead of staying busy.
Replacing or clearing `src` cancels a pending `scrollToAnchor()` retry, which then resolves `false`
without `lr-anchor-result`; an anchor applied after a same-task `src` change never navigates the
outgoing book. A `location` assigned while the first chapter is still displaying is shown once that
display finishes.

Files of the book keep their type as raster images, audio, video and style sheets; any other file has
the type `application/octet-stream`. A chapter whose SVG `<use>` and paint references would render
more than 100,000 elements shows its inline drawings empty and keeps its text.

Every serialized chapter starts with the viewer's chapter Content-Security-Policy `<meta>` (no
network access, only archived `blob:`/`data:` resources and inline styles, plus `base-uri 'none'`
and `form-action 'none'`), added after epub.js's archive-resource substitution. Chapter parsing also
removes `<base>` elements, strips form `action`/`formaction`/`target`/`formtarget` attributes, and
neutralizes `<area>`, SVG `<a>`, and external or unsafe HTML `<a>` navigation targets so external
HTTP(S) links are gated by `links` and `lr-link-activate` while internal relative chapter links keep
working without breaking out of the frame. A misplaced or nested `<head>`, an SVG or namespace-prefixed root, or
a manifest path that rewrites chapter markup therefore cannot displace or disable the policy.
