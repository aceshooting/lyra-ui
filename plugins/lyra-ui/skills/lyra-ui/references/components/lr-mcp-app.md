<!-- GENERATED from llms/agent-tools/lr-mcp-app.md -->

# `lr-mcp-app`

- **Import** `import '@aceshooting/lyra-ui/components/lr-mcp-app.js';` (stable alias, registers tag)
- **Class** `LyraMcpApp`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 4 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-mcp-app`

The loading message overlays the frame. Set `--lr-mcp-app-frame-height` to override the negotiated frame height.

Sandbox host for executable MCP App-style resources. Inline documents run in a unique-origin iframe
with a trusted CSP meta placed before every caller-controlled HTML token; comment and script-text
head decoys therefore cannot bypass the policy. Remote documents accept only relative or HTTP(S)
URLs and use a fixed `no-referrer` policy; active-document `data:` and `blob:` URLs are rejected.
The frame can only request tool calls, messages, navigation, logs, and clamped resizing through
typed events. Browser API permissions are denied unless explicitly enabled in `resource.permissions`.

`protocol: 'mcp-apps' | 'legacy' = 'mcp-apps'` selects the message protocol of the app. The default
is the supported JSON-RPC host subset of the
[MCP Apps 2026-01-26 protocol](https://github.com/modelcontextprotocol/ext-apps/blob/v2.0.3/specification/2026-01-26/apps.mdx).
The wire contract is pinned against the public `@modelcontextprotocol/ext-apps` 2.0.3 types.
An SDK-built interoperability fixture exercises initialization, tools, resources, context, text messages,
links, inline display fallback, cancellation, error responses and teardown with `App` from the pinned
SDK. This is a bounded host implementation, not a claim of full MCP Apps conformance: server
connections and discovery execution belong to the embedding application; sampling, downloads,
fullscreen/PiP presentation and host calls into app-exposed tools are unsupported. Unsupported
optional host capabilities are omitted from the initialization result, even if untyped input offers
them; their incoming requests fail with method-not-found and do not dispatch host work. App-exposed
tools use the separate app capability direction: advertising them does not grant server-tool access,
and this host does not discover or invoke them.

Set `protocol="legacy"` for an app written against Lyra's own nonce and port envelope, which was the
earlier default. Only that bridge dispatches `lr-mcp-tool-call` and `lr-mcp-send-message`, uses
`postToolResult()` and works without `hostCapabilities`. An app that speaks one protocol gets no
answer from the other:

```html
<lr-mcp-app protocol="legacy"></lr-mcp-app>
```

**Official protocol mode:**

- `hostCapabilities: McpAppHostCapabilities = {}` (attribute: false) is a clone-owned grant snapshot.
  Supported grants are `serverTools: {}`, `serverResources: {}`, `openLinks: {}`, `logging: {}`,
  `message: { text: {} }`, and
  `updateModelContext: { text?: {}, structuredContent?: {} }`. Unadvertised methods return JSON-RPC
  method-not-found. Changing capabilities or protocol remounts the app and cancels pending work.
- The app sends `ui/initialize`; the host returns the pinned revision, host identity, supported
  capabilities, locale and inline display context. The app's `ui/notifications/initialized`
  notification emits `lr-mcp-initialized` with `{ uri, frameGeneration }`. Host notifications are
  rejected before that point; `lr-mcp-ready` alone only reports frame load.
- `lr-mcp-request` carries `{ requestId, requestToken, method, params, frameGeneration, signal }` for `tools/call`,
  `tools/list`, `resources/list`, `resources/templates/list`, `resources/read`, `ui/message`,
  `ui/open-link`, and `ui/update-model-context`. IDs retain their string
  or numeric type, including `0`. The host authorizes and executes each request. Links must be
  absolute HTTP(S) or mailto; message content supports text blocks only. Resource methods delegate
  authorization and actual server reads to the host listener; they never fetch on their own.
- `ui/request-display-mode` accepts the standard mode vocabulary and returns `{ mode: "inline" }`,
  the only display mode advertised by this host, including when the app requests fullscreen or PiP.
- `postMcpResponse(requestId, options): boolean` requires `{ frameGeneration, requestToken, result }` or
  `{ frameGeneration, requestToken, error: { code, message, data? } }`. Results are objects. Unknown, duplicate,
  cancelled, timed-out and stale replies return `false`. Each event has a fresh opaque `requestToken`;
  return it unchanged so a late reply cannot answer a newer request that reuses the same wire ID.
  No external action is automatic.
- `postMcpNotification(method, params, frameGeneration): boolean` supports
  `ui/notifications/tool-input`, `tool-input-partial`, `tool-result`, `tool-cancelled` and
  `host-context-changed` under that same prefix. Keep the initialized event's generation for
  asynchronous deliveries. `postHostContext()` sends a context-changed notification in this mode.
- `teardownApp(): Promise<boolean>` sends `ui/resource-teardown` and waits at most one second for
  acknowledgement. Await it before removing the resource when graceful cleanup is needed. The
  session closes regardless of acknowledgement. Abrupt removal closes immediately.
- Each pending request has a 30-second deadline; cancellation, timeout and teardown abort its
  `signal`. There are at most 64 pending requests; messages are bounded to 10,000 values, 32 nesting
  levels and 1,048,576 UTF-16 code units across keys and strings. This bounds processing and retained requests, not the
  browser's initial structured-clone allocation. Optional undefined object members are omitted
  during bounded JSON normalization; sparse/undefined arrays, cyclic values and accessors are rejected.

In official mode, inline resources can load external JavaScript and stylesheets only from the
HTTP(S) origins explicitly granted in `resource.csp.resourceDomains`. The embedding host must vet
those origins before assigning the resource; server-provided metadata is not itself authorization.
Empty, malformed and unmatched origins do not enable external assets. This adds no evaluation,
blob-script or wildcard allowances. Legacy mode keeps script and stylesheet execution inline-only,
even when its resource domains permit images, fonts or media. Remote `src` resources still follow
the remote server's own CSP rather than receiving an injected policy.

The official app runs in an inner opaque-origin iframe within a trusted outer sandbox proxy.
The trusted proxy enforces an ancestor CSP: inline app navigation is limited to the explicitly
approved `frameDomains` (none by default), including redirects. For remote `src`, the ancestor
permits only its initial HTTP(S) origin. This blocks unapproved destinations before a network
request is sent; the inner document cannot remove or relax the ancestor policy. Inline srcdoc
frames inherit the approved policy, including any approved nested-frame origins.
The app uses standard parent-window JSON-RPC messages; the proxy checks the app window and opaque
origin and relays through the host's document-bound message port. Loaded inner-frame navigation
closes that relay and remounts the sandbox. Treat all app documents and navigations as untrusted;
window transport does not authenticate a document during the interval before a permitted navigation
loads. The origin allowlist constrains that interval but does not prove document identity. Do not deliver credentials or secrets as host context or tool data.

```ts
element.hostCapabilities = { serverTools: {} };
element.addEventListener("lr-mcp-request", async event => {
  const { requestId, requestToken, method, params, frameGeneration, signal } = event.detail;
  if (method !== "tools/call") {
    element.postMcpResponse(requestId, {
      frameGeneration, requestToken, error: { code: -32601, message: "Unsupported method" }
    });
    return;
  }
  const result = await callAuthorizedTool(params, { signal });
  element.postMcpResponse(requestId, { frameGeneration, requestToken, result });
});
```

**Properties:**

- `resource: McpAppResource | null = null` (attribute: false) — a non-empty logical `uri` plus
  exactly one executable source: `{ uri, html, src?: never, csp?, ... }` for inline content or
  `{ uri, src, html?: never, csp?: never, ... }` for a relative/HTTP(S) document URL (a remote
  document follows its own server's CSP). Shared optional fields are `title`, `permissions`, and
  `metadata`. Runtime validation enforces the non-empty identity, exact-one-source invariant, and
  remote URL scheme even for untyped JavaScript callers. CSP domain arrays accept HTTP(S) origins
  with a plain DNS or IP host only. The resource and nested CSP arrays are clone-owned, bounded,
  and frozen; reassign a new resource record after changes (an equal record keeps the frame).
  Permissions are optional booleans for camera, microphone, geolocation, clipboard read, and
  clipboard write.
- `height: number | string = 320`, `maxHeight: number | string = 800` (attribute `max-height`) —
  requested and maximum frame heights: a number of pixels, or a CSS length in `px`, `rem`, `em`,
  `vw` or `vh` (resolved when set; a numeric attribute stays a number). Runtime values and resize
  requests clamp to 120–10,000 pixels; an unresolvable length uses the default.
- `label: string = ''`; `accessibleLabel: string | null = null` (attribute `aria-label`). A present
  host `aria-label` stays on the custom-element host as its overall name instead of being cloned
  inward. The iframe title uses `label`, then resource title, then the localized fallback; an
  explicitly empty host label does not suppress those fallbacks, so the executable frame remains
  named. A direct non-empty `accessibleLabel` property value names the frame when no host attribute
  is present.

**Methods:** `postHostContext(context: unknown): void` posts host state into the active frame;
`postToolResult(requestId: string, options: McpAppToolResultOptions): void` resolves a prior tool
request with exactly one of `{ frameGeneration, result }` or `{ frameGeneration, error }`. Missing,
stale, or ambiguous correlation fails closed. Both methods are no-ops before a frame exists.

In legacy mode, the initial `host-context` message includes a document-bound nonce and transfers a `MessagePort` to
the executable document; that port is the only channel (window messages are ignored). A same-frame
navigation closes the port, invalidates the nonce and generation, and mounts a fresh sandbox before
host data can be delivered.

**Exported types:** `McpAppResource`, `McpAppCsp`, `McpAppPermissions`,
`McpAppToolCallDetail`, `McpAppToolResultOptions`, `McpAppProtocol`, `McpAppHostCapabilities`,
`McpAppRequestId`, `McpAppRequestMethod`, `McpAppRequestDetail`, `McpAppResponseOptions`,
`McpAppNotificationMethod`, and `LyraMcpAppEventMap`.

**Events:** `lr-mcp-ready` (`{ uri }`), `lr-mcp-initialized` (`{ uri, frameGeneration }`),
`lr-mcp-request` (`{ requestId, requestToken, method, params, frameGeneration, signal }`), `lr-mcp-tool-call`
(`{ requestId?, name, args, frameGeneration }`), `lr-mcp-send-message` (`{ message }`),
`lr-mcp-open-link` (`{ href }`, an absolute http(s) or mailto URL), `lr-mcp-log`
(`{ level, value }`), and `lr-mcp-resize` (`{ height }`). These are host-authorized requests; the
component does not execute tools, send messages, or navigate itself.

Changing `resource` to a different document, adopting the host into another document, or
reconnecting it mounts a fresh iframe/window generation; messages from the prior `contentWindow` are ignored even when two
opaque-origin inline documents otherwise look alike.

The host-to-frame direction is correlated the same way. `lr-mcp-tool-call`'s
`detail.frameGeneration` is an opaque id for the frame generation that raised the request; passing
it in `postToolResult()`'s required options makes the component drop a reply whose generation no
longer matches the mounted frame. That matters because a tool call is inherently asynchronous — the
host does real work before replying, and a conversation UI can replace or reconnect `resource` on
the same element meanwhile. An uncorrelated reply would otherwise reach a completely unrelated app.

```ts
element.addEventListener("lr-mcp-tool-call", async (event) => {
  const { requestId, name, args, frameGeneration } = event.detail;
  if (!requestId) return;
  const result = await runTool(name, args);
  element.postToolResult(requestId, { frameGeneration, result });
});
```

Changing only `height`/`maxHeight` updates frame geometry without returning an already-ready frame
to its loading state. The initial host context reports `effectiveLocale`, so inherited/document
locale and per-element locale overrides follow the same precedence as the rest of Lyra UI.

Loading and unavailable messages remain ordinary visible text. After the initial baseline, adding
or replacing a valid resource announces the localized loading state through the shared polite
light-DOM sink; changing from an available resource to no resource announces unavailability through
the shared assertive sink. Initial and reconnect renders stay silent.

**CSS parts:** `base`, `frame`, `loading`, `error`.

**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-mcp-app.js";
```
