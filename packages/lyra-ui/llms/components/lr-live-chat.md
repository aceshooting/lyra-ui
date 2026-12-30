<!-- GENERATED from llms/agent-tools/lr-live-chat.md -->

# `lr-live-chat`

- **Import** `import '@aceshooting/lyra-live/live-chat.js';` (registers the tag; ships in `@aceshooting/lyra-live`)
- **Class** `LyraLiveChatElement`, unregistered from `@aceshooting/lyra-live/live-chat.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `experimental` since `0.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** `@aceshooting/lyra-live` [CHANGELOG.md](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 39 parts, 10 custom properties — see `packages/lyra-live/custom-elements.json`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-live-chat`

Companion element from `@aceshooting/lyra-live`: a chat beside a live `lr-gen-view` dashboard canvas, answered by a scripted choice tree (`mode="scripted"`, with Back and Start over), a bring-your-own-key provider running the agent loop in the page (`mode="browser"`; keys stay in session or local storage, never in the DOM, events or history) or a `lyra-live/1` server at `endpoint` (`mode="server"`). Optional `toolLabel`, `toolResultView`, `quickTools`, `exportFormats`, `system` (browser-mode system prompt), `viewOptions.viewStyles`, `fetch`, `liveView` and the `lr-live-tool` and `lr-live-export` events tailor tool steps, the data area and export. Set `without-history` to hide the history panel or `without-usage` to hide token usage. While a reply is awaited, `activity` (`steps` by default, `line`, `dots`, `none`) shows a headline with the seconds and the tool steps in a window of `activity-rows` lines (default 4, 1 to 10) that scrolls; `activity-reasoning-lines` (default 3, 0 hides) limits the reasoning a provider offers, `activity-after` (`collapse` by default, `open`, `hide`) decides what stays once the reply begins, `without-activity-time` leaves out the times, and a `toolLabel` that returns `null` keeps a tool out of both. In browser mode `reasoning` (`off` by default, `titles`, `summary`) asks the provider for the model's reasoning; a server and a `transport` of the page have their own option. Below 45rem `narrow-layout="switch"` (default) shows the conversation or the dashboard with the composer at the bottom, a switch between them and a card that opens the dashboard; `stacked` puts the dashboard below the composer. Set `with-metrics` to show the latest dashboard’s render time in milliseconds. Spacing tokens: `--lr-live-chat-message-gap` (default `var(--lr-space-m)`) between messages and `--lr-live-chat-divider-gap` (default `var(--lr-space-m)`) between each pane and the split divider. Layout: one top bar holds the `header-start` slot, Back and Start over (scripted mode) and the segmented mode switch at the start, and icon buttons with localized names and tooltips for New conversation, Save dashboard (with a dashboard), Export data (with a dashboard or data), Settings (browser mode) and History at the end; below 32rem it keeps one row with short mode labels and a More menu for Save, Export and History, and for more of them while a narrow chat shows its switch between conversation and dashboard there. Scripted choices and example prompts are suggestion chips at the end of the transcript. The composer is a rounded card holding the textarea, compact provider, model and effort selects (filled from the transport's configuration) and a round Send button, with a muted line under it naming the provider; in browser mode Settings opens a dialog with the API key, and opens on its own once when a key is missing. User messages and replies are rounded bubbles with a hover/focus Copy button for their plain text (`--lr-live-chat-assistant-bubble-bg` sets the reply fill; `transparent` unboxes replies); `--lr-live-chat-radius`, `--lr-live-chat-bubble-radius` and `--lr-live-chat-composer-radius` override the corners. Tabular tool results (from `runTool()`, a quick tool or, in browser mode, a tool the model called; a server sends no result data for its turns) format numeric columns for the element's locale. A conversation belongs to one mode and transport: changing `mode`, or the `transport` or `endpoint` in use, starts a new one, so pass a stable `transport` object. `requestContext` holds at most 4 KiB as JSON, 2 KiB in browser mode. Text typed or pasted into the key field and the composer does not bubble out of the element. While the server requires sign-in, a modal "Sign in" dialog holds the `auth` slot and blocks the chat; Cancel switches to scripted mode when offered, otherwise the composer stays disabled with a Sign in button to reopen it. Save dashboard (beside Export data, shown with a dashboard) fires the cancelable `lr-live-save` (`title`, `view`: the complete view, with bindings and actions) and otherwise downloads lyra-gen's saved-dashboard JSON (`format: 'lyra-dashboard'`). A component the canvas isolated stays in the file, which then opens with `recovery="isolate"` only. Errors show localized text for their code, never a provider message; a full conversation offers New conversation instead of Try again. The package root registers nothing; import `@aceshooting/lyra-live/live-chat.js` (chat chrome only; the mode switch, pickers, dialogs, `lr-gen-view` and the default catalog load on first use) (or `@aceshooting/lyra-live/live-chat.class.js` without registration). English strings are `LYRA_LIVE_STRINGS`; other locales ship in the `live-chat` family of `@aceshooting/lyra-translations`. Its attributes, events, slots and parts are in `packages/lyra-live/custom-elements.json` and the generated per-tag page; the package README covers transports, the server handler and the wire protocol.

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

To scaffold a starter app (use `--mode scripted` for a model-free choice tree with no API key or
backend, `--mode browser` for bring-your-own-key, or `--mode server`, the default; add `--smoke`
with `scripted` or `browser` for a Playwright smoke test):

```sh
npx @aceshooting/lyra-live init my-chat --mode scripted
cd my-chat
npm install
npm run dev
```

The element itself defaults to `scripted` and needs a host-supplied transport; see the
[scripted quickstart](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md#quickstart-scripted)
for embedding the choice-tree dashboard in an existing page. Browser keys use `sessionStorage` by
default; local storage requires the visitor to choose "Remember on this device". In server mode, set
`endpoint` to your `lyra-live/1` backend, which holds the provider keys and runs the loop.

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
