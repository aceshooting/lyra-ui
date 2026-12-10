---
"@aceshooting/lyra-ui": minor
---

`lr-code-editor` gains opt-in syntax highlighting. Set `syntax-highlighting` with a `language` (for example `sql`, `json` or `yaml`) to paint tokens from the optional `shiki` peer on a layer behind the native textarea, so caret, selection, input methods, spellcheck and undo stay native. New `languages` and `languageLoaders` properties supply grammars without shiki's full language table. The highlighting code loads lazily, and the editor stays plain text when the peer is missing, the language is unknown or the source exceeds 8,192 code units. Unset, the editor renders and loads exactly as before.
