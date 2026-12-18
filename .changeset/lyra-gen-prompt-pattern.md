---
"@aceshooting/lyra-gen": minor
---

Add the `@aceshooting/lyra-gen/dashboard-prompt.js` subpath. `buildDashboardAgentPrompt(catalog, options)` returns a provider-neutral system prompt for a dashboard agent: reply, working, layout, composition and untrusted-content rules, an optional worked example validated against the catalog, then the root-output signature catalog prompt. The render and docs tool names, an opening `preamble`, web-tool rules, the example and the role tiers (`DASHBOARD_FULL_ROLES`, `DASHBOARD_EXAMPLE_ROLES`) are options.

String schemas accept a bounded `pattern`: at most 256 characters, compiled once with the `u` flag, matched as an unanchored search, reported as `schema.pattern` with a hint on mismatch, and passed through exported JSON Schemas, provider tools and signature prompts. A pattern that does not compile, uses a backreference or repeats a group holding a variable quantifier or an alternation makes the schema invalid and `createCatalog()` throw. `compileSchemaPattern()` and `SCHEMA_PATTERN_MAX_LENGTH` are exported from `schema.js`.
