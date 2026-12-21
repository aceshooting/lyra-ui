# Changelog

## 0.1.1

### Patch Changes

- 69f4528: Trim trailing slashes from caller-supplied base URLs, paths and origins with a linear scan instead of a backtracking regular expression, so a long run of slashes can no longer slow down a connector, transport, history store or server handler.

## 0.1.0

### Minor Changes

- 8150994: First release of `@aceshooting/lyra-live`: live chat dashboards for Lyra UI. `<lr-live-chat>` puts a chat beside a validated `lr-gen-view` dashboard canvas and runs in three modes: `scripted` (a choice tree with Back and Start over, no model or key), `browser` (each visitor brings their own key, kept in session storage unless they choose to remember it) and `server` (your server holds the keys). Provider connectors over plain `fetch` cover Anthropic, OpenAI, Mistral, OVHcloud AI Endpoints, Google Gemini (native or OpenAI-compatible) and local OpenAI-compatible servers such as Ollama and vLLM, with no provider SDK. Pieces load lazily, so a scripted-only page stays small. `createLiveChatHandler` from `server.js` is a Fetch API handler for the documented `lyra-live/1` wire protocol, with several server-held providers (or none, for a tools-only server), remote tools, optional history routes, a Node listener adapter and authorize, identify (string or object owners), public tool access, rate-limit, pricing and logging hooks; backends in other languages can implement the protocol from its JSON schemas and conformance fixtures and verify themselves with `npx @aceshooting/lyra-live check-server <url>`. Also included: a stateless agent loop with bounded rounds and dashboard repair, a conversation history contract, keyless open-data example tools, strings in every Lyra UI locale, `testing.js` fake provider streams for app tests, and `npx @aceshooting/lyra-live init` to scaffold a server or browser starter.
