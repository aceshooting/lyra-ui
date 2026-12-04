---
'@aceshooting/lyra-gen': minor
---

`mediaCatalog(base, { assets })` offers a host-reviewed asset map (fr_u314fl6EqdpXuJWIl7q13A). Each asset is `{ src, kind, alt?, filename? }` under a lowercase id; the `media-card` role then takes an `asset` id enum (plus optional `alt` and `frame`) and the trusted adapter supplies `src`, `kind` and `filename`, so `src` may be a same-origin path or any reviewed canonical HTTPS URL and the model never writes an address. `LyraGenUrlSink` gains `urls` (exact reviewed URLs, usable on a `hostProperties` entry with empty `origins`); the asset URLs stay out of the prompt and JSON Schema. `{ origins }` behaves as before and is exclusive with `assets`.
