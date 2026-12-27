<!-- GENERATED from llms/conversation/lr-streaming-text-core.md -->

# `lr-streaming-text-core`

- **Import** `import '@aceshooting/lyra-ui/components/lr-streaming-text-core.js';` (stable alias, registers tag)
- **Class** `LyraStreamingTextCore`, unregistered from `@aceshooting/lyra-ui/components/conversation/streaming-text/streaming-text-core.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `16.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 25 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-streaming-text-core`

In Markdown mode, `lr-render-error` bubbles from the renderer with the original `{ error }` detail.

A build-lean `<lr-streaming-text>` variant for a consumer whose fenced-code `languages` map already
covers every language it will ever stream, or who never renders fenced code at all. Every
capability — token coalescing, `contentMode` auto-detection, the blinking cursor, the
`lr-content-settled` event, the `languages` property, and the full forwarded Markdown configuration
surface (`tabSize`, `htmlMode`, `withoutGfm`, `withoutImages`, `linkTarget`, `linkSchemes`, `internalLinkPrefix`, `headingOffset`,
`withoutSyntaxHighlighting`, `headingAnchors`, `math`, `mathFilter`, `maxHeight`) — is identical to `<lr-streaming-text>`;
only which Markdown element Markdown mode composes differs: this variant renders
`<lr-markdown-core>` (`components/lr-markdown-core.js`) instead of `<lr-markdown>`, so importing this
entry point instead of `components/lr-streaming-text.js` never references `<lr-markdown>`'s ~200-language
dynamic-import table at all. A fenced code block whose language is absent from both `languages` and `languageLoaders`
renders the plain-text fallback — there is no default/full-table highlighter here to fall back to,
mirroring `<lr-markdown-core>`'s own contract.

Direction behaves exactly as described for `<lr-streaming-text>` (**Direction** above).

**Properties:** `content: string = ''` — the full current text so far, identical contract to
`<lr-streaming-text>`'s own; `streaming: boolean = false` (reflected); `coalesceMs: number = 50`
(attribute `coalesce-ms`) — same trailing-edge coalesce window described in
`llms/components/lr-streaming-text.md`; `contentMode: StreamingTextContentMode = 'auto'` (attribute
`content-mode`, reflected) — `auto`
uses `looksLikeMarkdown`, `plain`/`markdown` force their named paths; `languages?:
Readonly<Record<string, ShikiLanguageInput>>` (property only) — forwarded verbatim to the composed
`<lr-markdown-core>`'s own `languages` instead of `<lr-markdown>`'s (defaulting the composed
element's own `languages` to `{}` when unset, unlike the full variant's `undefined`).
`languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>` adds lazy loaders with the same
concrete-grammar priority and combined-map reuse as `<lr-streaming-text>`. The rest of
`<lr-markdown-core>`'s configuration surface forwards verbatim too, sharing the same properties,
attribute names, and defaults described under `<lr-streaming-text>`'s own **Properties** above:
`tabSize: number = 4` (attribute `tab-size`); `htmlMode: 'sanitize' | 'escape' | 'trusted' =
'sanitize'` (attribute `html-mode`); `withoutGfm: boolean = false` (attribute `without-gfm`);
`withoutImages: boolean = false` (attribute `without-images`); `linkTarget: string | null = '_blank'`
(attribute `link-target`, still guarded by the composed element's own
`rel="noopener noreferrer"` whenever a `target` is emitted); `linkSchemes?: string` (attribute
`link-schemes`); `fenceRenderers?: MarkdownFenceRenderers` (attribute: false);
`internalLinkPrefix: string = ''`
(attribute `internal-link-prefix`); `headingOffset: number = 0` (attribute `heading-offset`);
`streamingRender: MarkdownStreamingRender = 'progressive'` (attribute `streaming-render`, not reflected);
`codeBlockHeader: boolean = false` (attribute `code-block-header`); `withoutSyntaxHighlighting: boolean = false` (attribute
`without-syntax-highlighting`); `headingAnchors: boolean = false` (attribute `heading-anchors`);
`math: boolean = false`; `mathFilter?: MarkdownMathFilter` (attribute: false); `maxHeight: string = ''` (attribute `max-height`). All are forwarded to
the composed `<lr-markdown-core>`, with matching behavior and defaults. `streamingRender` controls
progressive output, and `codeBlockHeader` enables the localized
code label and source-copy action.

**Exported helper:** `looksLikeMarkdown(text: string): boolean` — the same standalone heuristic
`<lr-streaming-text>` exports and documents, in `llms/components/lr-streaming-text.md`; both tags
share one implementation.

**Events:** `lr-content-settled` (`detail: null`, composed, bubbling) — identical contract to
`<lr-streaming-text>`'s own, including the markdown-mode double-fire avoidance (here the composed
`<lr-markdown-core>` emits it instead of `<lr-markdown>`).
The forwarded Markdown surface also emits `lr-copy` and `lr-copy-error` for code-block clipboard
outcomes. With `internal-link-prefix` set, its intercepted links also pass through
`lr-link-activate` (`detail: { href: string }`); navigation is prevented. `lr-render-error`
(`detail: { error: unknown }`) reports a Markdown rendering failure.

**Slots:** none — content renders from `content`, not a slot.

**CSS parts:** `base`, `cursor` (only rendered while `streaming` is `true`), plus every part
`<lr-markdown-core>` documents forwarded verbatim from the composed `<lr-markdown-core>` in
Markdown mode via `exportparts`: `content`, `heading`, `paragraph`, `list`, `task-item`,
`code-block`, `code-block-header`, `code-block-language`, `code-block-copy`, `inline-code`, `link`,
`table-wrapper`, `table`, `blockquote`, `img`, `math`, `task-list`, `task-item-checked`,
`task-checkbox`, `code-block-frame`, `code-block-copy-success`, `code-block-copy-error`,
`streaming-tail` — the identical forwarded list
`<lr-streaming-text>` documents, since `<lr-markdown>` and `<lr-markdown-core>` share the same
documented part vocabulary.

**Themeable custom properties:** `--lr-inline-cursor-width` (default `var(--lr-size-0-125rem)`) and
`--lr-inline-cursor-height` (default `var(--lr-size-1em)`) — the same shared inline-cursor tokens
`<lr-streaming-text>`/`<lr-typing-indicator>` use, plus the same `--lr-space-xs`/
`--lr-transition-ambient` fallbacks described in `llms/components/lr-streaming-text.md`.

Every other capability — token coalescing mechanics, the first-assignment/`streaming`-transition
immediate-flush rules, the reduced-motion cursor degradation, and the known gotchas — is identical
to `<lr-streaming-text>`; see `llms/components/lr-streaming-text.md` for the full write-up of
shared behavior.

```html
<lr-streaming-text-core id="out" streaming></lr-streaming-text-core>
<script type="module">
  import typescript from "shiki/langs/typescript.mjs";
  const out = document.getElementById("out");
  out.languages = { typescript };
  out.content = "```typescript\nconst x = 1;\n```";
</script>
```

---
