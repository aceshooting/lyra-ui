# Python agent host

[`lyra_gen_agent.py`](lyra_gen_agent.py) is a minimal agent host written with the Python standard
library only (Python 3.9 or later). It reads the package's [generated JSON artifacts](../../docs/artifacts.md),
asks a provider for a view, checks the answer against the exported JSON Schema and the host-issued
identities, and serves it from a loopback HTTP endpoint. The default provider is an **in-process
fake**: no network request, model, credential or tokenizer is involved. It is application code to
adapt, not a supported runtime API.

```sh
python3 node_modules/@aceshooting/lyra-gen/examples/python-agent/lyra_gen_agent.py --once "Show the contact form"
python3 node_modules/@aceshooting/lyra-gen/examples/python-agent/lyra_gen_agent.py --port 4180
```

The server accepts `POST /answer` with `{"question": "..."}` and returns `{"ok": true, "view": ...}`
or `{"ok": false, "code": "..."}` with `Cache-Control: no-store`. `--catalog` selects another
artifact catalog that has a sample view; `--artifacts` points at another artifact directory.

## Replace the fake provider

Implement `generate(request)` and return `GenerationResult(value, tokens_used)`. The request
carries the artifact prompt text, the JSON Schema for the provider's structured-output mode, the
user question, the host-issued `surface_id` and `revision`, and `max_tokens`. `value` is the parsed
view candidate; `tokens_used` is the provider's reported total usage. Verify that the provider
accepts the schema, or a documented subset, before relying on constrained decoding.

`AnswerHost` owns the catalog, identities and limits. The client supplies only a question. The host
rejects a missing or over-long question, a provider failure, missing or over-budget usage, a
non-JSON or oversized value, a schema violation and a catalog, surface or revision mismatch, each
with a fixed code and no caught exception text. Pass `authorize` to check the caller's session
before any provider call; the default permits everything.

## Limits of this example

The schema covers structure only. The browser must still validate each view with
`validateView()` or `lr-gen-view`, which also checks references, accessible names and other
cross-field rules. `SchemaValidator` implements the JSON Schema 2020-12 keywords the artifacts emit
and raises on any other keyword rather than skipping it. The loopback server has no
authentication, TLS, rate limits or concurrency limits; production hosts add them. No provider,
model quality or deployment is qualified by this example.
