## `lr-openapi-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

The `hashPrefix` property (`hash-prefix` attribute) namespaces operation fragments.

**Properties:** `spec: unknown` (property only; takes precedence over `src`, and a `src` change is
ignored while it is set), `src: string = ''`, `maxBytes: number = 26214400` (attribute `max-bytes`), `hashPrefix: string = ''` (attribute `hash-prefix`),
`withNavigation: boolean = false` (attribute `with-navigation`, reflected — shows a tag navigation
sidebar marking the active section), `operationFetcher?: OpenapiOperationFetcher` (property only) and `clients?: readonly string[]`
(property only; copied and frozen on assignment, keeping at most 8 own string entries of up to 64
characters, so later mutation has no effect; a non-array value, or an array with an accessor entry,
is ignored). Experimental.

**CSS parts:** `base` wraps the reference, `overview` wraps the optional `info.description` area,
`description` is the lazily loaded sanitized `<lr-markdown-core>` rendering `info.description`,
`navigation` and `nav-item` expose the opt-in tag sidebar (`with-navigation`), `content` wraps the
main search and operations column, `error` shows the localized load error, `spinner` exposes the
loading indicator, and `operation` contains the selected endpoint.

A host `aria-label` names the viewer, which is then exposed as a region; without one, `[part="base"]` exposes a region named by the document title or the localized viewer fallback. Composed events from the
embedded schema and code-block views, and `input` events from its search, parameter and body
fields, stay inside the viewer. Local JSON pointers may address array items by index. While a
request is pending, keyboard focus on **Try it** moves to **Cancel**, and back to **Try it** when the
request settles or is cancelled. A response whose `status` is not an integer from 0 to 999 is shown
as a failure. Every execution outcome and every failed source is announced, even when it repeats.
A same-task DOM move keeps the loaded reference, search, expanded operation and pending request;
`hash-prefix` adds a `hashchange` listener only while it is set.

The optional request handler uses `OpenapiOperationFetcher = (request: OpenapiOperationRequest) => Response | Promise<Response>`.
Its request is `OpenapiOperationRequest { readonly method: string; readonly path: string; readonly operationId: string;
readonly parameters: readonly Readonly<{ name: string; location: string; value: string }>[];
readonly body: string; readonly signal: AbortSignal }`.

Import `@aceshooting/lyra-ui/components/lr-openapi-viewer.js` to browse an OpenAPI 3 JSON reference inside a shadow root. Supply an object through `.spec` or a document URL through `src`. A defined `spec` takes precedence. URL loading uses the viewer URL policy and the browser's default same-origin credentials. Search by method, path, operation ID, summary, or first tag, then expand an operation to inspect parameters, request and response schemas, JSON examples, and authored `x-codeSamples`. Set `.clients` to an array of sample language names to filter those samples. Set `hash-prefix="reference"` to share an expanded operation using a URL fragment such as `#reference/GET%20%2Fbooks`. Local JSON pointers resolve at path item, parameter, request, response, example, and nested schema
entry points lazily when an operation is expanded (with cycle protection and bounded materialization);
a pointer to an array stays a literal reference. External references remain text. When
`info.description` is present, it renders safely in `[part="overview"]` via lazily registered
`<lr-markdown-core>` (sanitized Markdown with plain-text fallback). `.strings` forwards to composed
`<lr-json-schema-viewer>`, `<lr-code-block-core>`, and `<lr-markdown-core>` children. Browsing is passive. To enable **Try it**, provide a property-only `operationFetcher(request)` that returns a `Response` or a promise of one. Submission passes the method, path template, operation ID, named parameter values (including their location), raw request body and abort signal. The host chooses destinations, substitutes parameters, applies authorization and sends the request. Each parameter accepts 2,048 characters and the body accepts 16,384. The viewer displays the HTTP status and up to 64 KiB of response text; oversized responses display an error. Cancellation, switching operations, replacing the source or handler, and disconnecting invalidate the pending result.

```js
viewer.operationFetcher = ({ method, path, signal }) => {
  if (method === 'GET' && path === '/books') return fetch('/books', { signal });
  return new Response(null, { status: 403 });
};
```

With `.clients = ['http', 'javascript', 'curl']`, missing authored samples are filled by generated method/path templates targeting `example.invalid`, with path parameters left as `{name}` for the reader to fill in. Other languages require an authored sample. With no client list, the viewer shows authored samples, or an HTTP template when none are supplied.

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

**Events:** `lr-error` fires once after a source failure renders its localized message. It bubbles,
is composed and is noncancelable. `event.detail.reason` is `'size-limit'` for a source limit above or
`'load-error'` for other failures such as invalid JSON or a disallowed URL. **Try it** failures and
display limits below do not trigger this event.

### Display limits

Each operation displays up to 64 inherited and 64 operation parameters, 32 responses, 12 media types per body, four named examples per media type, and eight code samples. Oversized or cyclic examples have no preview.
