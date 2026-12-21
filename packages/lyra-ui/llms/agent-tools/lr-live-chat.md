## `lr-live-chat`

Companion element from `@aceshooting/lyra-live`: a chat beside a live `lr-gen-view` dashboard canvas, answered by a scripted choice tree (`mode="scripted"`, with Back and Start over), a bring-your-own-key provider running the agent loop in the page (`mode="browser"`; keys stay in session or local storage, never in the DOM, events or history) or a `lyra-live/1` server at `endpoint` (`mode="server"`). Optional `toolLabel`, `toolResultView`, `quickTools`, `exportFormats`, `hide-usage`, `hide-history`, `system` (browser-mode system prompt), `viewOptions.viewStyles`, `fetch`, `liveView` and the `lr-live-tool` and `lr-live-export` events tailor tool steps, the data area and export. Spacing tokens: `--lr-live-chat-message-gap` (default `var(--lr-space-m)`) between messages and `--lr-live-chat-divider-gap` (default `var(--lr-space-m)`) between each pane and the split divider. Layout: the top row holds the segmented mode switch (with two or more `modes`), Settings, History and New conversation; the provider, model and effort pickers (filled from the transport's configuration) are compact selects in the composer's toolbar beside Send, with a muted line under the composer naming the provider; in browser mode Settings opens a dialog with the API key, and opens on its own once when a key is missing. User messages are rounded bubbles and the composer a rounded card; `--lr-live-chat-radius`, `--lr-live-chat-bubble-radius` and `--lr-live-chat-composer-radius` override the corners. Tabular tool results format numeric columns for the element's locale. Scripted choices (with Back and Start over) and example chips form the top row of the composer card. While the server requires sign-in, a modal "Sign in" dialog holds the `auth` slot and blocks the chat; Cancel switches to scripted mode when offered, otherwise the composer stays disabled with a Sign in button to reopen it. Save dashboard (beside Export data, shown with a dashboard) fires the cancelable `lr-live-save` (`title`, `view`) and otherwise downloads lyra-gen's saved-dashboard JSON (`format: 'lyra-dashboard'`). Errors show localized text for their code, never a provider message. The package root registers nothing; import `@aceshooting/lyra-live/live-chat.js` (chat chrome only; the mode switch, pickers, dialogs, `lr-gen-view` and the default catalog load on first use) (or `@aceshooting/lyra-live/live-chat.class.js` without registration). English strings are `LYRA_LIVE_STRINGS`; other locales ship in the `live-chat` family of `@aceshooting/lyra-translations`. Its attributes, events, slots and parts are in `packages/lyra-live/custom-elements.json` and the generated per-tag page; the package README covers transports, the server handler and the wire protocol.

### Install and start

Lyra Live requires both `@aceshooting/lyra-ui` and `@aceshooting/lyra-gen`. Package tooling needs
Node.js 22 or later. In an existing app:

```sh
npm install @aceshooting/lyra-live @aceshooting/lyra-ui @aceshooting/lyra-gen
```

```js
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-live/live-chat.js';
```

To scaffold a browser app where each visitor supplies their own provider key:

```sh
npx @aceshooting/lyra-live init my-chat --mode browser
cd my-chat
npm install
npm run dev
```

The scaffold accepts `--mode browser` or `--mode server` (the default). The element itself defaults
to `scripted`, which needs a host-supplied transport; use the
[scripted quickstart](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md#quickstart-scripted)
for a model-free demo. Browser keys use `sessionStorage` by default; local storage requires the
visitor to choose "Remember on this device". In server mode, set `endpoint` to your `lyra-live/1`
backend, which holds the provider keys and runs the loop.

### Focused references

Prefer the corresponding files in the installed `node_modules/@aceshooting/lyra-live/` package
to match its version; Live has its own 0.x version line.

- [README](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md): mode choice,
  runnable examples and how Live builds on Lyra Gen's network-free catalogs and validation.
- [API](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/api.md): exported
  subpaths, connectors, transports, tools and `createLiveChatHandler`.
- [Wire protocol](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/protocol.md):
  routes and streaming events for any backend language. JSON schemas and conformance fixtures ship
  in `protocol/`; `npx @aceshooting/lyra-live check-server <url>` checks a running backend.
- [Custom Elements Manifest](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/custom-elements.json):
  machine-readable element properties, events, slots and parts.
