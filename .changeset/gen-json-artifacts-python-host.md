---
"@aceshooting/lyra-gen": minor
---

The package now ships generated JSON artifacts under `artifacts/` for agents that do not run JavaScript: a versioned `index.json`, and for the reviewed catalog, each request preset and the live dashboard starter a prompt, a JSON Schema 2020-12 and a portable catalog file, plus a validated saved-dashboard template that `DashboardStore` accepts. Each file is exported individually, for example `@aceshooting/lyra-gen/artifacts/index.json`, and a freshness check keeps them in step with the catalogs. A standard-library Python agent host example (`examples/python-agent/`) loads the artifacts, validates provider output against a schema and serves answers from a fake provider.
