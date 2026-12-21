# Lyra Live (`@aceshooting/lyra-live` 0.x)

`@aceshooting/lyra-live` is the experimental chat-and-dashboard companion: `<lr-live-chat>` beside a
live `lr-gen-view` canvas, in scripted, bring-your-own-key (`mode="browser"`) or server mode. The
server side is the `lyra-live/1` wire protocol, with JSON schemas, conformance transcripts and the
`check-server` probe ([README](../../packages/lyra-live/README.md#use-with-a-non-node-backend)), so
any backend can drive the element; the Node handler is one implementation of it.

## Next minor

- [ ] **Chat layout.** Mode switch on the top row beside "New conversation", scripted questions
  above the transcript, provider/model/effort/key in a settings dialog that opens when a key is
  needed, a blocking sign-in dialog with Cancel, and "Save dashboard" beside "Export data".
- [ ] **Hosted providers.** Qualify every configured server provider end to end (configuration,
  picker, one streamed turn, usage), with keys only in server configuration.
- [x] **Non-Node reference backend.** A Rust server, outside the npm tarball, that passes the
  published schemas, the conformance transcripts and `check-server --chat`, proving the protocol
  is sufficient without the Node handler, and that serves the hosted demo on lyra-ui.com.

## Following minors

- [ ] **Open saved dashboards.** Load a saved dashboard (file or history) into the canvas and
  continue the conversation about it.

## Toward 1.0.0

- [ ] Freeze `lyra-live/1` and the element's public surface after the above ship and at least one
  non-Node backend runs in production.
