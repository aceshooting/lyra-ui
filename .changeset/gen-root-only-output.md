---
'@aceshooting/lyra-gen': minor
---

Root-only generation for hosts that own the view envelope (fr_qtoK6rl3QpenW6LzH56FKg). `buildCatalogPrompt({ output: 'root' })` asks for the root node only; `exportCatalogRootSchema(catalog, { extraProperties, extraRequired, inline })` exports `{ root, ...extra }` over the same node definitions; `createAnthropicTool`, `createOpenAiTool` and `createAiSdkTool` take `output: 'root'`, `extraProperties` and `extraRequired` (a host `title`, say) and default their description to the root-only prompt, with `description` still replacing it for hosts that keep the prompt in a cached system message; `createViewFromRoot(catalog, root, { surfaceId, revision? })` wraps the result into a `LyraGenView` to validate. The default output is unchanged.
