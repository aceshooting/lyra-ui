# Lyra Live starter (server mode)

A chat that answers with live Lyra UI dashboards. The page (`index.html`, `main.js`) runs
`<lr-live-chat mode="server">`; `server.mjs` holds the provider keys, runs the agent loop and its
tools, and speaks the `lyra-live/1` protocol on `/api/live`.

## Run it

```sh
npm install
cp .env.example .env     # then fill in at least one provider
npm run server           # terminal 1: http://127.0.0.1:8787/api/live
npm run dev              # terminal 2: open the URL Vite prints
```

Check the server at any time with `npm run check` (add `-- --chat` to send one short test prompt).
`LYRA_LIVE_PORT` and `LYRA_LIVE_HOST` in `.env` move the server; `address.mjs` reads them for the
server, the Vite proxy and the check.

## Providers

Each `LYRA_LIVE_<PROVIDER>_API_KEY` in `.env` (Anthropic, OpenAI, Mistral, DeepSeek, Kimi, Gemini,
OVHcloud) adds a provider to the picker; `LYRA_LIVE_OLLAMA_URL`, `LYRA_LIVE_VLLM_URL` and
`LYRA_LIVE_CUSTOM_URL` add local or self-hosted OpenAI-compatible model servers, which need no key. The model picker lists what
the provider reports, or only the ids in `LYRA_LIVE_<PROVIDER>_MODELS`. `LYRA_LIVE_DEFAULT_PROVIDER`
picks the one selected first.

Keys never leave the server: `/config` lists provider ids and labels only, and errors carry a code,
never a provider message. The page shows a notice for providers that send questions and tool
results off this machine; a local model on a loopback URL shows none.

Dashboards need a model that supports tool calls. For vLLM, start it with
`--enable-auto-tool-choice --tool-call-parser <parser>`.

## Who may call the server

`authorize()` in `server.mjs` admits requests from this machine only, which suits local
development (keep Vite on `127.0.0.1`, since proxied requests come from this machine too). It
refuses what a reverse proxy or tunnel passes on, by its `Host` or forwarding headers, but cannot
notice a proxy that hides both. Before you expose the server, replace it with your session check;
the comment above it shows a shared password. Only the exact value `true` admits a request, and a
refusal answers 401 before the request body is read. The page then fires `lr-live-unauthorized`;
call `chat.retry()` after your login flow to resend the pending prompt.

Everyone `authorize()` admits shares one history: `server.mjs` says so with `sharedHistory: true`, and
the handler does not start without that line or a hook that names callers. When several people sign
in, replace the line with an `identify(request)` hook that returns the user's id: each of them then lists, reads, exports and
deletes only their own conversations. Conversations stored before that have no owner and stay
visible only to callers the hook does not name.

## Tools

`openDataTools()` gives the model keyless public data (weather, World Bank indicators, FAO
agriculture, crypto prices, German football). `sample-tool.mjs` shows how to expose your own data:
a name, a description, an input schema and a `run` function. Tool output goes to the model provider,
so return only what a dashboard needs. When a tool fails, the model and the page only learn that it
did; `server.mjs` logs the reason. Throw a `LiveToolError` from `@aceshooting/lyra-live/tools.js` for
a message the model should act on.

## History

`history-store.mjs` keeps each conversation as a JSON file in `LYRA_LIVE_HISTORY_DIR`, bounded to
the most recently stored conversations and turns, with atomic writes. It implements the `ConversationStore`
interface from `@aceshooting/lyra-live/history.js`; replace it with your database when you need to.
Conversations are private data: protect the directory and its backups.

## Bring-your-own-key instead

To let each visitor use their own key without this server, set `mode="browser"` and
`anthropic-version="2023-06-01"` on `<lr-live-chat>` in `index.html`, remove `endpoint`, and see the browser starter (`npx lyra-live init --mode browser`). Keys then live in the visitor's
browser storage and requests go straight from the page to the provider.

## Production

Build the page with `npm run build` and serve `dist/` and `/api/live` from one origin (a reverse
proxy in front of `server.mjs`, with response buffering off for `/api/live/chat`), so the browser
needs no CORS. The server writes an empty line after 15 seconds of silence, so a proxy timeout of 30
seconds or more is enough for long turns. Any backend that implements the `lyra-live/1` protocol can replace `server.mjs`; see
`docs/protocol.md` in `@aceshooting/lyra-live` and check it with `npx lyra-live check-server`.
