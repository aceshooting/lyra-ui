---
"@aceshooting/lyra-ui": minor
---

`lr-code-block`, `lr-markdown` and `lr-code-editor` highlight code faster and no longer load WebAssembly for it.

Languages loaded automatically now use Shiki's JavaScript regex engine, as `lr-code-block-core` already did. A Content Security Policy without `'wasm-unsafe-eval'` therefore no longer turns highlighting off. `agda`, `emacs-lisp` and `verse` keep Shiki's WebAssembly engine, which loads only when one of them is shown. `setShikiCoreEngine()` now also applies to these components when it is called before the first highlighted code.

In Safari, the first highlighted block of a language with a large grammar, such as TypeScript, appears sooner with `lr-code-block-core` and `lr-markdown-core` too. A block whose grammar takes longer than half a second to prepare no longer stays plain or loses the colours of its last part.

Code with brackets nested more than 200 deep blocks the page for a much shorter time in `lr-code-block`. It keeps its theme colours, but the per-category custom properties such as `--keyword-color` do not apply to it.
