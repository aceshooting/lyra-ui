<!-- GENERATED from llms/viewers/lr-openapi-viewer.md -->

# `lr-openapi-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-openapi-viewer.js';` (stable alias, registers tag)
- **Class** `LyraOpenapiViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/openapi-viewer/openapi-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `katex`, `marked`; `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 24 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-openapi-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

The `hashPrefix` property (`hash-prefix` attribute) namespaces operation and tag fragments. A `/` in
it is kept, so it can be the route of a hash router: `hash-prefix="/reference"` gives
`#/reference/GET%20%2Fbooks` for an operation and `#/reference/tag/Library` for a tag. Links written
with the whole prefix percent-encoded (`#%2Freference/...`) still open. Closing the operation sets the
fragment to the prefix alone. Opening a link, on load or later, expands its operation and scrolls to
it, without animation under reduced motion. Tag headings are links only while a prefix is set.

By default the viewer keeps one history entry. With `hash-history="push"` it adds one whenever the
reader opens or closes an operation or jumps to a tag, so the Back button returns to the previous one.

**Properties:** `spec: unknown` (property only; takes precedence over `src`, and a `src` change is
ignored while it is set), `src: string = ''`, `maxBytes: number = 26214400` (attribute `max-bytes`), `hashPrefix: string = ''` (attribute `hash-prefix`),
`hashHistory: LyraOpenapiHashHistory = 'replace'` (attribute `hash-history`; `'replace' | 'push'`),
`indentJson: boolean = false` (attribute `indent-json` — shows a complete JSON answer with line breaks
and indentation; its values and a saved file stay as sent, and cut or invalid JSON is shown as it arrived),
`links: LyraViewerLinks = 'event'` (`'event' | 'off' | 'native'` — external HTTP(S) hyperlink policy
inside Markdown descriptions: `'event'` emits cancelable `lr-link-activate`, `'off'` keeps links
passive, and `'native'` opens uncanceled links in a new tab with `noopener,noreferrer`),
`withNavigation: boolean = false` (attribute `with-navigation`, reflected — shows a tag navigation
sidebar marking the entry in view), `maxResponseBytes: number = 65536` (attribute `max-response-bytes`; 1 byte
through 16 MiB), `maxBodyLength: number = 16384` (attribute `max-body-length`; 1 through 1,048,576 characters),
`operationFetcher?: LyraOpenapiOperationFetcher` (property only) and `clients?: readonly string[]`
(property only; copied and frozen on assignment, keeping at most 8 own string entries of up to 64
characters, so later mutation has no effect; a non-array value, or an array with an accessor entry,
is ignored).

**Methods:** `focusSearch(options?: FocusOptions): void` focuses the search field, for example from
an application shortcut. It does nothing while no operation is available.

**CSS parts:** `base` wraps the reference, `overview` wraps the optional `info.description` area,
`description` is the lazily loaded sanitized `<lr-markdown-core>` rendering `info.description`,
`navigation` wraps the opt-in sidebar (`with-navigation`), `navigation-toggle` is its disclosure
button in a narrow container, `navigation-list` is its scrolling list, and `nav-item`, `nav-toggle`
and `nav-operation` are the tag, show-operations and operation buttons in it. `content` wraps the
main search and operations column, `search-input` is the search field, `tag-link` is the link of a tag heading, `tag-description` holds
the description of a tag, `error` shows the localized load error and, above the content,
the notice that a part of the viewer could not be loaded, `spinner` exposes the
loading indicator, and `operation` contains the selected endpoint. Inside it, `security` holds the
authorization line, `headers` the documented headers of a response, `schema-more` is the button for the
next part of a large schema, and `limit` shows the localized notice when a display cap omits
additional specification items. `response` holds a **Try it** result, with `response-note` (cut notice),
`response-save` (download button) and `response-headers`.

**CSS custom properties:** `--lr-openapi-viewer-scroll-offset` (default `0px`) is the space kept free
above the sticky navigation and above an entry it jumps to; set it to the height of a fixed page
header. `--lr-openapi-viewer-navigation-max-block-size` (default `100dvh`) limits the navigation list;
set it when the viewer scrolls inside a shorter container.

### Navigation

With `with-navigation`, each tag lists its operations. The active tag is open; others open with their
own button. The list stays in view while the page scrolls, scrolls by itself, and marks the tag and
operation in view, whichever element scrolls. In a container narrower than 30rem it becomes one
button that discloses the list and closes after a jump.

### Authorization and descriptions

An operation's own `security` replaces the document's; an empty array shows that no authorization is
required. Several entries are listed as alternatives, and schemes of one entry are joined with `+`.
Schemes resolve from `components.securitySchemes`. The viewer never collects or sends credentials.
Descriptions of tags, operations, parameters, headers, bodies and responses that contain Markdown use the
same sanitized `<lr-markdown-core>` as `info.description` with `withoutImages` enabled (images
are never shown) and the `links` external-link policy; plain sentences stay plain paragraphs. The
first 200 tags take Markdown.

A host `aria-label` names the viewer, which is then exposed as a region; without one, `[part="base"]` exposes a region named by the document title or the localized viewer fallback. Composed events from the
embedded schema and code-block views, and `input` events from its search, parameter and body
fields, stay inside the viewer. Local JSON pointers may address array items by index. While a
request is pending, keyboard focus on **Try it** moves to **Cancel**, and back to **Try it** when the
request settles or is cancelled. A response whose `status` is not an integer from 0 to 999 is shown
as a failure. Every execution outcome and every failed source is announced, even when it repeats.
A same-task DOM move keeps the loaded reference, search, expanded operation and pending request;
`hash-prefix` adds a `hashchange` listener only while it is set.

The optional request handler uses `LyraOpenapiOperationFetcher = (request: LyraOpenapiOperationRequest) => Response | Promise<Response>`.
Its request is `LyraOpenapiOperationRequest { readonly method: string; readonly path: string; readonly operationId: string;
readonly parameters: readonly LyraOpenapiOperationParameter[];
readonly body: string; readonly contentType?: string; readonly data?: FormData | Blob;
readonly signal: AbortSignal }`
  (deprecated name with the same fields: `OpenapiOperationRequest { readonly method: string; readonly path: string; readonly operationId: string;
readonly parameters: readonly LyraOpenapiOperationParameter[];
readonly body: string; readonly contentType?: string; readonly data?: FormData | Blob;
readonly signal: AbortSignal }`). A parameter is `LyraOpenapiOperationParameter { readonly name: string;
readonly location: string; readonly value: string; readonly schema?: unknown; readonly style?: string;
readonly explode?: boolean }`.

`value` is the text as typed. `schema` has its local references resolved; `style` and `explode` are
those of the document or the defaults of the specification, and are absent for a parameter described by
`content`. They are enough to build a query with repeated names:

```js
function queryOf(parameters) {
  const query = new URLSearchParams();
  for (const { name, location, value, schema, explode } of parameters) {
    if (location !== 'query' || !value) continue;
    const values = schema?.type === 'array' && explode ? value.split(',') : [value];
    for (const item of values) query.append(name, item);
  }
  return query;
}
```

`body` is always the text of the body, including `application/x-www-form-urlencoded` fields. A
`multipart/form-data` body or a chosen file arrives in `data` instead, with an empty `body`.
`contentType` is the media type chosen in the form; it is absent when the document names none or only a
wildcard. Send a `FormData` body without a `Content-Type` header of your own, so the browser adds the boundary:

```js
viewer.operationFetcher = ({ method, path, body, contentType, data, signal }) => fetch('/api' + path, {
  method, signal, body: data ?? (body || undefined),
  headers: contentType && !(data instanceof FormData) ? { 'Content-Type': contentType } : {},
});
```

The form offers a choice for enum (up to 200 values) and boolean parameters and fields, starts from schema
defaults, and prefills the body from the first example. Object and array fields take JSON; an array is
sent as one part per item. An `encoding` content type makes a text field a typed part. Empty optional
fields and `readOnly` properties are left out. A form shows up to 64 fields.

Import `@aceshooting/lyra-ui/components/lr-openapi-viewer.js` to browse an OpenAPI 3 JSON reference inside a shadow root. Supply an object through `.spec` or a document URL through `src`. A defined `spec` takes precedence. URL loading uses the viewer URL policy and the browser's default same-origin credentials. Search by method, path, operation ID, summary, description, first tag, or the name of a component schema that the parameters, body or responses refer to, then expand an operation to inspect parameters, request and response schemas, JSON examples, and authored `x-codeSamples`. Set `.clients` to an array of sample language names to filter those samples. Set `hash-prefix="reference"` to share an expanded operation using a URL fragment such as `#reference/GET%20%2Fbooks`. Local JSON pointers resolve at path item, parameter, request, response, example, and nested schema
entry points lazily when an operation is expanded (with cycle protection and bounded materialization);
a pointer to an array stays a literal reference. External references remain text. When
`info.description` is present, it renders safely in `[part="overview"]` via lazily registered
`<lr-markdown-core>` (sanitized Markdown with plain-text fallback). `.strings` forwards to composed
`<lr-json-schema-viewer>`, `<lr-code-block-core>`, and `<lr-markdown-core>` children. Browsing is passive. To enable **Try it**, provide a property-only `operationFetcher(request)` that returns a `Response` or a promise of one. Submission passes the method, path template, operation ID, named parameter values (including their location), raw request body and abort signal. The host chooses destinations, substitutes parameters, applies authorization and sends the request. Each parameter accepts 2,048 characters and the text body accepts `maxBodyLength`, as does each text or JSON field of a form body. An option that the document offers is sent in full. The viewer displays the HTTP status, up to 64 response headers and up to `maxResponseBytes` of response text, never as markup. Longer text is cut with a note. A binary, cut or attached answer can be downloaded while it is no larger than 25 MiB (or `maxResponseBytes`, when higher). A `text/event-stream` answer is shown as it arrives until the limit; **Cancel** stops it and keeps the text. Cancellation, switching operations, replacing the source or handler, and disconnecting invalidate the pending result.

```js
viewer.operationFetcher = ({ method, path, signal }) => {
  if (method === 'GET' && path === '/books') return fetch('/books', { signal });
  return new Response(null, { status: 403 });
};
```

With `.clients = ['http', 'javascript', 'python', 'curl']`, missing authored samples are generated. The HTTP one is the request line. The others contain:

- the first server of the operation, its path or the document, with the defaults of its variables. A relative server is resolved against `src`. User name, password, query and fragment are removed. Without a usable `http` or `https` server the address is `example.invalid`;
- required query and header parameters, path parameters and the headers of the first authorization alternative, always as `{name}` placeholders. A sample never contains a secret or anything typed into the form;
- `Accept` and `Content-Type`, and a body from the first example, or from the schema for JSON. Files are placeholders (`@file`, `fileInput.files[0]`). `GET` and `HEAD` samples have no body, and one over 8,192 characters is left out.

The Python sample uses `requests`. Other languages require an authored sample. With no client list, the viewer shows authored samples, or an HTTP template when none are supplied.

### Source limits and failures

- `maxBytes` applies only to `src`. The default is 25 MiB. The viewer clamps the limit to 1 byte
  through 250 MiB and checks both the declared and actual response size before parsing JSON.
  Changing the limit reloads an active URL. A response stream may contain up to 65,536 chunks.
- Both sources use a frozen snapshot of the entire document, including unused schemas. The viewer
  accepts up to 150,000 distinct objects and arrays in total, 50,000 slots per array and 100 levels
  of nesting below the root. The snapshot budget is 600,000 work units, one per enumerable key
  inspected plus one per array slot allocated, including holes. Raising `maxBytes` leaves these
  limits in place. Replace `.spec` with a new object to display edits.
- The viewer admits up to 1,000 operations with paths up to 4,096 characters long. It resolves
  details when you expand an operation. Local reference chains stop after 16 hops, and pointers
  longer than 4,096 characters remain literal.

**Events:**

- `lr-error` fires once after a source failure renders its localized message. It bubbles,
  is composed and is noncancelable. `event.detail.reason` is `'size-limit'` for a source limit above or
  `'load-error'` for other failures such as invalid JSON or a disallowed URL. **Try it** failures and
  display limits below do not trigger this event.
- `lr-link-activate` — cancelable, bubbling, composed; `detail: { href: string }`. Fired when an
  external HTTP(S) hyperlink inside a Markdown description is activated while `links` is `'event'`
  or `'native'`. Calling `preventDefault()` stops `'native'` mode from opening a new browsing context.

### Display limits

Each operation displays up to 64 inherited and 64 operation parameters, 32 responses, 12 media types per body, four named examples per media type, and eight code samples. It also shows 32 headers per response, 16 security alternatives of 16 schemes with 64 scopes each, and up to 4,500 nodes of a schema, 450 at a time. Oversized or cyclic examples have no preview.
