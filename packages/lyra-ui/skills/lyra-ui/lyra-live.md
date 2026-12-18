# Lyra Live companion

`@aceshooting/lyra-live` (0.x, independently versioned; required peers lyra-ui and lyra-gen) adds
what talks to a model: provider connectors over `fetch`, a stateless agent loop, a `lyra-live/1`
server handler and `<lr-live-chat>` (chat beside a live `lr-gen-view` canvas). Lyra Gen stays
network-free; use it alone when the host owns model calls and chat UI. Read the installed
`README.md`, `docs/api.md`, `docs/security.md` and, for non-Node backends, `docs/protocol.md`.

- Granular imports only: `live-chat.js` registers the element; `transports.js`
  (`scriptedTransport`), `providers.js` (`createConnector`), `server.js`
  (`createLiveChatHandler`), `open-data.js`. Starters: `npx @aceshooting/lyra-live init`.
- Modes: `scripted` (host choice tree, no key; the element adds Back and Start over), `browser` (visitor's key in `sessionStorage`,
  local storage only with `remember-key`), `server` (`endpoint`; keys stay in server connectors).
- Never put a key in markup, events, logs, records or any non-provider request; never hard-code a
  model id (`models: 'list'`); always set `anthropic-version`; add no provider headers (CORS).
  Ollama needs `OLLAMA_ORIGINS`, vLLM `--allowed-origins` and a tool-call parser for browser mode.
- `authorize` must admit only real users (exactly `true`); add `rateLimit` and `allowedOrigins` for
  public pages. Host data reaches the model through `remoteTool()`; show errors by code only.
- Other backends implement the protocol, validate with `protocol/` schemas and fixtures, and run
  `npx @aceshooting/lyra-live check-server <url>`.
