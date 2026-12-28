# Lyra Live starter (browser mode)

A static page where each visitor brings their own provider key and chats with a model that answers
with live Lyra UI dashboards. There is no server of yours: `<lr-live-chat mode="browser">` runs the
agent loop in the page and calls the provider directly.

## Run it

```sh
npm install
npm run dev        # open the URL Vite prints, pick a provider and enter a key
npm run build      # dist/ is a static site any host can serve
npm run preview    # serves dist/ on 127.0.0.1 (vite preview --host 127.0.0.1 --strictPort)
```

`main.js` loads the element after the first paint, so the page shell appears before the provider and
dashboard code arrives; keep that dynamic `import()` when you extend the page.

## Content Security Policy

`index.html` carries a policy meta tag: scripts, styles, images and workers come from your own origin
(plus `data:`/`blob:` for images and workers), and `connect-src` lists only the provider origins the
key dialog offers plus the local servers `http://localhost:11434` (Ollama) and `http://localhost:8000`
(vLLM). Lyra styles itself with constructed stylesheets, so no inline style is needed. Add the origin
of a `custom` provider to `connect-src`, and remove the entries for providers you do not offer.
`npm run dev` serves the page without the tag (the dev server injects inline styles and a reload
socket); the built page and `npm run preview` enforce it.

## Testing the page with Playwright

Scaffold with `npx lyra-live init --mode browser --smoke` to get `playwright.config.ts` and
`tests/smoke.spec.ts`. The test fakes an OpenAI-compatible provider with `page.route`, sends one turn,
checks that a dashboard renders, that the (fake) key only travels to the provider, and that no
Content Security Policy violation is logged. Run it against the built page:

```sh
npm run build
npx playwright install chromium   # keep this browser download on the version of @playwright/test in package.json
npm test                          # playwright serves `vite preview --host 127.0.0.1 --strictPort` itself
```

## Where keys are kept

- A key lives in the visitor's own browser only. It is sent to the chosen provider and nowhere else;
  it never appears in the page's DOM, events or stored history.
- By default the key is kept in `sessionStorage`: it is gone when the tab closes.
- Add `remember-key` to `<lr-live-chat>` in `index.html` to offer "Remember on this device". It moves
  the key to `localStorage`, so it survives restarts on that browser.
  Turning remember off removes the stored copy; "forget key" clears both storages.
- `chat.storageNamespace` (set in `main.js`) prefixes the storage entries, so two apps on one origin
  do not share keys. Anyone who can run script on your origin can read the keys: serve the page from
  an origin you control, with a strict Content Security Policy and no third-party scripts.
- Requests are billed to the visitor's account at the provider. For keys you pay for, use the server
  starter (`npx lyra-live init --mode server`), which keeps keys on a server.

## Providers and CORS

The page calls the provider from the browser, so the provider must accept cross-origin requests.
The hosted presets (Anthropic, OpenAI, Mistral, Gemini, OVHcloud) are set up for that; the element
sends Anthropic's direct-browser-access header itself. Set `anthropic-version` on the element to the
Anthropic API version you target.

Local models are OpenAI-compatible servers the visitor runs, so the key is optional:

- **Ollama** (`http://localhost:11434/v1`): a page not served from localhost must be allowed with
  the `OLLAMA_ORIGINS` environment variable, for example
  `OLLAMA_ORIGINS=https://your-app.example ollama serve`.
- **vLLM** (`http://localhost:8000/v1`): start it with `--allowed-origins '["https://your-app.example"]'`,
  and with `--enable-auto-tool-choice --tool-call-parser <parser>` so the model can call tools.
- **Custom**: any other OpenAI-compatible base URL, with the same CORS requirement.

A page on a public site that calls a server on the visitor's own machine or network may also be
blocked by the browser's private-network protections; the element then shows a connection error.
Serve the page from localhost for local models, or use the server starter.

Dashboards need a model that supports tool calls. Questions and tool results go to the provider the
visitor picks; for a local model on a loopback URL they stay on the visitor's machine.

## Hosting a server later

Switch `mode="browser"` to `mode="server"` and set `endpoint` to a backend that implements the
`lyra-live/1` protocol (`docs/protocol.md` in `@aceshooting/lyra-live`); the server starter is one,
and `npx lyra-live check-server <url>` checks any other.
