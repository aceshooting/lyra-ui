---
'@aceshooting/lyra-ui': patch
---

Keep unused render branches out of initial browser loads. Tool calls register argument and result views only for expanded sections that use them. Tool results register only the fallback or loading child they render. Evaluation examples load their own Markdown, code, grounding and tool-trace views, and a failed download only affects examples that need it. Entity dossiers mount evidence panels when first selected and retain their state across tab switches. Swatch pickers load the automatic gemstone glyph and animation only when an item uses them. Server rendering retains synchronous registrations through the same public component imports.

Import standalone tool renderers where you use them. In the browser, `lr-tool-call-block.js` defers `lr-json-viewer.js` and `lr-tool-result-view.js`, and `lr-tool-result-view.js` defers `lr-copy-button.js`, `lr-json-viewer.js`, and `lr-skeleton.js`.
