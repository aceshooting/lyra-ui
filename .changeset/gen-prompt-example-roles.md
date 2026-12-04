---
'@aceshooting/lyra-gen': minor
---

`buildCatalogPrompt({ examples })` accepts a role list as well as a boolean (fr_LRHsatj6zuZPCyiTpNXY9Q): `examples: ['board', 'panel', 'series-chart']` includes only those roles' examples in the JSON, Markup and signature prompts, an empty list means none, and an unknown role throws a `RangeError`. `true`, `false` and the profile defaults are unchanged, and naming every role equals `true`. `createAnthropicTool`, `createOpenAiTool` and `createAiSdkTool` pass it through `prompt.examples`.
