# Lyra Live companion

`@aceshooting/lyra-live` (0.x; peers lyra-ui and lyra-gen) adds what talks to a model: `fetch`
connectors, a stateless agent loop, a `lyra-live/1` server handler and `<lr-live-chat>` (chat beside
a live `lr-gen-view` canvas). Lyra Gen stays network-free. Read the installed `README.md`,
`docs/api.md`, `docs/security.md` and, for other backends, `docs/protocol.md`.

- Granular imports: `live-chat.js` registers the element; `transports.js`, `providers.js`,
  `server.js` (`createLiveChatHandler`, `toNodeListener`), `open-data.js`, `testing.js` (fakes).
  Starters: `npx @aceshooting/lyra-live init [--mode server|browser|scripted]`.
- Modes: `scripted` (no model, key or backend; tree of 3–256 reachable steps, 2–16 choices each or
  none at branch ends), `browser` (visitor's key in `sessionStorage`; `remember-key` adds local
  storage), `server` (`endpoint`; keys stay in server connectors; `providers: {}` plus `tools` is
  tools-only). Attributes: `without-history`, `without-usage`, `with-metrics`.
- Never put a key in markup, events, logs or non-provider requests; never hard-code a model id
  (`models: 'list'`); always set `anthropic-version`; add no provider headers (CORS). Ollama and
  vLLM need no key; browser mode needs their CORS flags; add custom origins to CSP `connect-src`.
- `authorize` admits only exactly `true`; add `rateLimit` and `allowedOrigins` for public pages. Host
  data reaches the model via `remoteTool()`; show errors by code only.
- Other backends implement the protocol, validate with `protocol/` and run
  `npx @aceshooting/lyra-live check-server <url>`.
