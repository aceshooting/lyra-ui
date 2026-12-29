<!-- GENERATED from llms/viewers/lr-email-viewer.md -->

# `lr-email-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-email-viewer.js';` (stable alias, registers tag)
- **Class** `LyraEmailViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `postal-mime` — see `llms/peers.md`
- **Themeable via** 26 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-email-viewer-max-height`; `body`: `--lr-email-viewer-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-email-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Action backgrounds accept `--lr-email-viewer-action-bg`, `--lr-email-viewer-action-hover-bg` and `--lr-email-viewer-action-active-bg`.

Fetches and parses `.eml` messages with the optional `postal-mime` peer and Outlook `.msg`
(OLE2/CFBF) messages with a built-in, zero-dependency, lazy-loaded parser (enforcing hard byte,
sector, directory, cycle, and attachment ceilings). HTML message bodies are
sanitized through the existing optional `dompurify` peer before rendering; plain-text messages
remain available without DOMPurify. Header values, attachment filenames and plain-text bodies use
`dir="auto"`, so caller text keeps its own direction under an RTL host. Attachments are listed as filename and size only (the parsed
`mimeType` never reaches the DOM) and their content is never rendered by this component. Each
attachment row is a real `<button>` that emits `lr-attachment-open` with an immutable Blob snapshot
of the decoded bytes; opening, downloading, or object-URL'ing them is the host's job (e.g.
`URL.createObjectURL(content)` → `<lr-document-viewer>` with the event's `mimeType` → revoke on
`lr-close`). The Blob's own `type` is kept for raster images, audio and video; any other content is
`application/octet-stream`, so read the declared type from `mimeType`.
The attachment action’s accessible name includes the visible filename and formatted size.
An attachment with no filename uses the localized `emailViewerUnnamedAttachment` fallback
(`"Unnamed attachment"` in English) for its visible name, open-button accessible name, and
`lr-attachment-open` detail. The fallback resolves while rendering, so changing the locale or
per-instance `strings` after the message loads updates it without reparsing the message.

When `foldQuotes` is enabled, `search(query)` reveals matching supported plain-text and HTML quoted
replies before navigating. Reveal uses the shared text index's Unicode normalization, whitespace
collapse, soft-hyphen removal, locale matching, and query/work bounds, so padded or normalized
queries reveal the same quote as ordinary matching text. Each outermost quote is scanned once, and a
match opens every quote enclosing it, so nested replies are not re-scanned. Folding remains opt-in.
Changing `src` retires a pending `anchor` retry aimed at the previous message.

Parser output is admitted through a bounded direct-data projection: malformed optional fields,
recipients, and attachment entries are omitted without discarding later valid siblings. Accepted
string, `Uint8Array` (identified by its internal type, not `Symbol.toStringTag`, so a `DataView`
or another typed array is omitted), and `ArrayBuffer` attachment bytes are copied before use, and every
`lr-attachment-open` creates a fresh Blob, so later source mutation cannot change event bytes.

Sanitized HTML uses the passive-document profile: form controls, custom elements and, with `links="off"`, links are
unwrapped to ordinary text/children where safe, remote navigation/resource attributes are removed,
and a kept link has no `href` and follows `links`. Images render only inline base64 GIF, JPEG, PNG, or WebP data;
same-document SVG fragment references may remain.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the message.

**Properties:** `src: string = ''`, `links: LyraViewerLinks = 'event'` (`'off'` unwraps links passively,
`'event'` retains neutralized HTTP(S) links in HTML bodies that emit cancelable `lr-link-activate`,
and `'native'` opens uncanceled links in a new tab with `noopener,noreferrer`), `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. `foldQuotes: boolean = false`
(attribute `fold-quotes`) — collapses trailing quoted-reply text/HTML behind a
localized quoted-text disclosure whose visible name (`emailViewerQuotedText`, `Quoted text`) stays
constant while `aria-expanded` reports the state. `false` (the default) preserves the full body rendering. A nonempty
host `aria-label` makes the host the sole named semantic owner (the host takes the `region` role
through `ElementInternals`); an explicitly empty host label
keeps the shadow `region` with an empty name, and an absent host label falls back to `name` or the
localized label. `highlights`, `activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`) provide the shared text-viewer contract. A fragment is
an exact DOM `id` lookup: Lyra generates no ids for message headers or a plain-text body, while an
HTML message can resolve only an id retained from its sanitized body. Without such an id the jump
reports `found: false`; text-quote anchors use the rendered message body.

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and
`scrollToAnchor()` operate on the rendered message body and emit the shared search/anchor events.

**Events:**

- `lr-link-activate` — cancelable, `detail: { href: string }`, emitted when an external HTTP(S)
  hyperlink in a sanitized HTML body is activated while `links` is `'event'` or `'native'`.
- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-render-error` with `detail.error` when fetching or parsing fails.
- `lr-attachment-open` — recursively frozen `detail: { attachment: { filename, mimeType,
  content?: Blob } }`; call `content.arrayBuffer()` to read the immutable copied bytes.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever message-body search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
readonly TextSelectRect[] }`) — fired after a selection ends inside the rendered message.

`lr-highlight-activate` is not part of this viewer's event contract: painted text highlights are
passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base`, `headers`, `from-label`, `from`, `to-label`, `to` (the To and Cc addresses;
ends with a localized `+N` when recipients exceed the 10,000-position ceiling), `subject-label`, `subject`,
`date-label`, `date`, `body`, `body-html`, `body-text`, `attachments`, `attachments-label`,
`attachment-list`, `attachment-item`, `attachment-button` (an attachment's open button, inside its
`attachment-item`), `attachment-name` (an attachment's filename, inside `attachment-button`),
`attachment-size` (an attachment's formatted file size, inside `attachment-button`),
`attachments-limit` (a localized note when more than the first 200 retained attachments exist; only
those 200 render as rows), `quoted` (a
folded quoted-text block, hidden until expanded, only while `foldQuotes`), `quote-toggle` (the
quoted-text disclosure button, only while `foldQuotes`), `spinner`, `error`, and
`anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest anchor-jump message; the
spoken copy is appended to the shared document-level polite sink only while the viewer and its
composed ancestors are exposed to the accessibility tree).

**Themeable custom properties:** `--lr-email-viewer-max-height` (default `none`) — maximum block size
of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.
`--lr-email-viewer-action-bg`, `--lr-email-viewer-action-hover-bg` and
`--lr-email-viewer-action-active-bg` are the resting, hover and pressed backgrounds of the viewer's
actions (attachment buttons and quote toggles).

**Granular registration:** `lr-email-viewer.js` registers the element and its document-viewer
renderer. To let `<lr-document-viewer>` open `.eml` and `.msg` files without loading this element
eagerly, import `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer-register.js`
once; it installs the registration lazily and exports `EMAIL_VIEWER_TAG` (`'lr-email-viewer'`) as
a stable reference to the tag it eventually registers.

**Optional peer dependencies:** install `postal-mime` (for `.eml`) and `dompurify` (for HTML
bodies in `.eml` and `.msg`) with `pnpm add postal-mime dompurify`. The component registers
`message/rfc822` and `application/vnd.ms-outlook`, and falls back to matching `.eml` and `.msg`
filenames in `<lr-document-viewer>`. `.msg` files are parsed by the built-in lazy OLE2/CFBF parser
without requiring `postal-mime`. Fail-closed behavior is explicit: an absent
`postal-mime` renders `[part="error"]` with the localized
`emailViewerMissingParser` message for `.eml` files, and an HTML-only `.eml` or `.msg` message
(no plain-text alternative) with `dompurify` absent renders the localized
`documentViewerMissingSanitizer` message rather than silently showing an empty body.
