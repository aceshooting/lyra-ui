<!-- GENERATED from llms/viewers/lr-html-viewer.md -->

# `lr-html-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-html-viewer.js';` (stable alias, registers tag)
- **Class** `LyraHtmlViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/html-viewer/html-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify` — see `llms/peers.md`
- **Themeable via** 6 parts, 1 custom property — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-html-viewer-max-height`; `body`: `--lr-html-viewer-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-html-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Fetches an HTML document, sanitizes it with the optional `dompurify` peer, and renders the safe markup
inside a bounded, scrollable body.
Its passive-document profile is network-silent: form controls, custom elements and, with `links="off"`, links
are unwrapped to their ordinary text/children where safe; remote navigation and resource
attributes are removed. Images load only inline base64 GIF, JPEG, PNG, or WebP data, while
same-document SVG fragment references may remain; a kept link has no `href` and follows `links`. Fetched `<slot>` and `<marquee>` elements are unwrapped to their text, image-map `<area>`
elements are removed, and `slot` and `inert` attributes are dropped, so a document can neither
project the viewer's own children nor hide its text from assistive technology.

**Properties:** `src: string = ''`, `links: LyraViewerLinks = 'event'` (`'off'` unwraps links passively,
`'event'` retains neutralized HTTP(S) links that emit cancelable `lr-link-activate`, and `'native'`
opens uncanceled links in a new tab with `noopener,noreferrer`), `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set; give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. A nonempty host `aria-label`
makes the host the sole named semantic owner (the host takes the `document` role through
`ElementInternals`); an explicitly empty host label keeps the shadow
`document` role with an empty name, and an absent host label falls back to `name` or the localized
label. `highlights`, `activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`) provide the shared text-viewer contract.

The viewer body becomes a keyboard scroll region named by the localized `scrollerLabel`
("Scrollable content") while its content exceeds its allocation, so it never repeats the viewer's
own name. It leaves the tab order when the content fits.

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and
`scrollToAnchor()` operate on sanitized HTML text and emit the shared search/anchor events.

**Events:**

- `lr-link-activate` — cancelable, `detail: { href: string }`, emitted when an external HTTP(S)
  hyperlink is activated while `links` is `'event'` or `'native'`.
- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-render-error` with `detail.error` when fetching or sanitizing fails.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever rendered-document search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
readonly TextSelectRect[] }`) — fired after a selection ends inside the rendered document.

`lr-highlight-activate` is not part of this viewer's event contract: painted sanitized-text
highlights are passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base`, `body`, `html`, `spinner`, `error`, and `anchor-live-region` (an aria-hidden,
non-live shadow mirror of the latest anchor-jump message; the spoken copy is appended to the shared
document-level polite sink only while the viewer and its composed ancestors are exposed to the
accessibility tree).

**Themeable custom properties:** `--lr-html-viewer-max-height` (default `none`) — maximum block size
of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.

**Optional peer dependency:** `dompurify`. The registry matches `text/html` and `.htm`/`.html`
filenames, declaring `{ anchors: ['text-quote', 'fragment'], search: true, textSelect: true }`
capabilities and forwarding `anchor`/`highlights` onto the created element, so a deep link opened
through `<lr-document-viewer>` survives the registry hop.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the document.
