<!-- GENERATED from llms/viewers/lr-diagram-viewer.md -->

# `lr-diagram-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-diagram-viewer.js';` (stable alias, registers tag)
- **Class** `LyraDiagramViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/diagram-viewer/diagram-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `showSource` / `show-source` since `unreleased`; use property `with-source`; removal not before `41.0.0` — Optional parts that are off by default use the with- prefix.
- **Deprecated property** `showToolbar` / `show-toolbar` since `unreleased`; use property `without-toolbar`; removal not before `41.0.0` — Booleans default to false, so an option that is on by default is turned off with a without-* attribute.
- **Optional peers** `dompurify` — see `llms/peers.md`
- **Themeable via** 13 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `source-toggle`: `--lr-diagram-viewer-toggle-active-bg`; `viewport`: `--lr-diagram-viewer-max-height`, `--lr-diagram-viewer-min-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-diagram-viewer`

Sanitized diagram viewer for Mermaid-style flowcharts and sequence diagrams with live light/dark/accent token sync, pan/zoom toolbar, source toggle, clipboard copy, SVG export, and pluggable renderers.

Built-in peer-free SVG renderers handle `flowchart`/`graph` (`[rect]`, `(round)`, `{diamond}`, `-->`, `---`, `-.->`, `==>`, `-->|label|`) and `sequenceDiagram` (`participant`, `actor`, `->>`, `-->>`, `->`, `-->`, self-messages) with zero external diagram peers installed. Custom renderers registered through `registerDiagramRenderer()` — or an optional `mermaid`-compatible peer adapted with `createMermaidDiagramRenderer()` — can handle full Mermaid syntax or custom diagram formats.

All rendered SVG output passes unconditionally through the optional `dompurify` peer (`USE_PROFILES: { svg: true, svgFilters: true }` with `script`, `foreignObject`, `iframe`, `object`, `embed`, `style`, event handlers, and `href`/`xlink:href` stripped) followed by a passive-SVG post-pass and structural element/depth ceilings before insertion into shadow DOM. If `dompurify` is unavailable, syntax is invalid, or a renderer throws, the viewer fails closed with a localized error banner, an assertive screen-reader announcement through the shared document-level live sink, and a raw source fallback.

**Properties and attributes:**

- `code: string = ''` (attribute `code`) — Diagram source text. When empty, the viewer reads a light-DOM `<script type="text/plain">` element or fallback text from the default slot.
- `format: LyraDiagramFormat = 'auto'` (attribute `format`, reflected) — `'auto' | 'mermaid' | 'flowchart' | 'sequence'`. Unsupported attribute values normalize to `'auto'`.
- `zoom: number = 1` (attribute `zoom`) — Current zoom multiplier, clamped to `0.25..4`. Blank attributes restore `1`.
- `withSource: boolean = false` (attribute `with-source`, reflected) — Switches between the rendered SVG canvas and the raw monospace source view. The legacy `showSource` (`show-source`) alias is deprecated.
- `withoutToolbar: boolean = false` (attribute `without-toolbar`, reflected) — Hides the zoom, source-toggle, and copy toolbar. The inverse `showToolbar: boolean = true` (attribute `show-toolbar`) is deprecated; it shares the same state, so the last write wins.
- `label?: string` (attribute `label`) — Accessible label for the diagram region. A host `aria-label` attribute takes precedence.

**Methods:**

- `getSanitizedSvg(): string | null` — Returns the current sanitized SVG markup string, or `null` when empty, loading, or failed.
- `zoomIn(): void` — Increases `zoom` by `0.25` up to `4` and emits `lr-zoom-change`.
- `zoomOut(): void` — Decreases `zoom` by `0.25` down to `0.25` and emits `lr-zoom-change`.
- `resetZoom(): void` — Resets `zoom` to `1` (`100%`), returns the viewport scroll position to the origin (respecting reduced motion), and emits `lr-zoom-change`.
- `toggleSource(): void` — Toggles `withSource`.
- `copySource(): Promise<LyraClipboardWriteOutcome | undefined>` — Copies the active diagram source to the owner window's clipboard and reports the outcome via `lr-copy` / `lr-copy-error`.

**Events:**

- `lr-load` — `CustomEvent<{ readonly format: LyraDiagramResolvedFormat }>`. Fired after a diagram renders and sanitizes cleanly.
- `lr-render-error` — `CustomEvent<{ readonly error: unknown }>`. Fired when parsing, rendering, or sanitization fails.
- `lr-zoom-change` — `CustomEvent<{ readonly zoom: number }>`. Fired when zoom changes via controls, Ctrl/Meta+wheel, keyboard (`+`/`=`/`-`/`_`/`0`), or zoom methods.
- `lr-copy` — `CustomEvent<LyraClipboardWriteSuccess>`. Fired when copying diagram source succeeds (`{ ok: true, text }`).
- `lr-copy-error` — `CustomEvent<LyraClipboardWriteFailure>`. Fired when copying diagram source fails (`{ ok: false, text, reason, error }`).

**Slots:**

- default — Fallback diagram source text or `<script type="text/plain">` element used when `code` is empty.

**CSS parts:**

- `base` — The outer bordered viewer container.
- `toolbar` — The diagram controls toolbar (`role="toolbar"` with roving arrow-key navigation, mirroring horizontal arrows under RTL).
- `zoom-out` — Zoom-out icon button.
- `zoom-reset` — Reset-to-100% zoom button showing the localized current percentage.
- `zoom-in` — Zoom-in icon button.
- `source-toggle` — Toggle button switching between rendered SVG and raw source code. Its label names the view that it shows next.
- `copy-button` — Copy-source button with confirmation feedback.
- `viewport` — The scrollable diagram canvas viewport (supports pointer-drag panning when overflowing, Ctrl/Meta+wheel zoom, and `+`/`-`/`0` keyboard zoom).
- `svg` — The transformed container holding the sanitized SVG output.
- `source` — The raw monospace source code block (shown when `with-source` is active or as error fallback).
- `error` — Localized fail-closed error banner.
- `empty` — Localized empty-state message when no diagram source is provided.
- `spinner` — Visible localized loading indicator during asynchronous renders.

**Themeable custom properties:**

- `--lr-diagram-viewer-min-height` (default `var(--lr-size-10rem)`) — Minimum block size of `[part="viewport"]`.
- `--lr-diagram-viewer-max-height` (default `none`) — Maximum block size of `[part="viewport"]`.
- `--lr-diagram-viewer-action-hover-bg` (default `var(--lr-color-brand-quiet)`) — Hover background of toolbar actions.
- `--lr-diagram-viewer-toggle-active-bg` (default `var(--lr-color-brand-quiet)`) — Background of `[part="source-toggle"]` while the source is shown.
- Shared icon-button hooks: `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, `--lr-icon-button-radius`.

**Optional peer dependencies:** `dompurify` (required for sanitization; fails closed when absent). For full Mermaid syntax beyond built-in flowcharts and sequence diagrams, pass your own `mermaid` module to `registerDiagramRenderer('mermaid', createMermaidDiagramRenderer(mermaid))`.

**Diagrams inside Markdown:** `createDiagramFenceRenderer(options?: DiagramFenceOptions): MarkdownFenceRenderer`, from `@aceshooting/lyra-ui/components/viewers/diagram-viewer/diagram-fence.js`, renders `mermaid` fences of `<lr-markdown>` in this viewer and keeps the code block when the source is not a supported diagram. Its options are `DiagramFenceOptions { readonly format?: LyraDiagramFormat | undefined; readonly label?: string | undefined; readonly showToolbar?: boolean | undefined }`. See `llms/components/lr-markdown.md`.

**Exported TypeScript contracts:**

`type LyraDiagramFormat = 'auto' | 'mermaid' | 'flowchart' | 'sequence'`

`type LyraDiagramResolvedFormat = 'mermaid' | 'flowchart' | 'sequence'`

`LyraDiagramTheme {
  readonly mode: 'light' | 'dark';
  readonly surface: string;
  readonly surfaceRaised: string;
  readonly text: string;
  readonly textQuiet: string;
  readonly border: string;
  readonly brand: string;
  readonly brandQuiet: string;
  readonly onBrand: string;
  readonly font: string;
  readonly fontMono: string;
}`

`LyraDiagramRenderContext {
  readonly format: LyraDiagramResolvedFormat;
  readonly theme: LyraDiagramTheme;
  readonly direction: 'ltr' | 'rtl';
  readonly locale: string;
  readonly signal?: AbortSignal;
}`

`type LyraDiagramRenderer = (code: string, context: LyraDiagramRenderContext) => string | Promise<string>`

`LyraMermaidLike {
  initialize?(config: Record<string, unknown>): void;
  render(id: string, text: string): Promise<string | { svg: string }> | string | { svg: string };
}`

`LyraDiagramViewerEventMap {
  'lr-load': CustomEvent<{ readonly format: LyraDiagramResolvedFormat }>;
  'lr-render-error': CustomEvent<{ readonly error: unknown }>;
  'lr-zoom-change': CustomEvent<{ readonly zoom: number }>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}`

`registerDiagramRenderer(format: LyraDiagramResolvedFormat, renderer: LyraDiagramRenderer): () => void`

`unregisterDiagramRenderer(format: LyraDiagramResolvedFormat, renderer?: LyraDiagramRenderer): void`

`getDiagramRenderer(format: LyraDiagramResolvedFormat): LyraDiagramRenderer | undefined`

`createMermaidDiagramRenderer(mermaidModule: unknown): LyraDiagramRenderer`

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-diagram-viewer.js';
</script>

<lr-diagram-viewer label="Deploy workflow">
  <script type="text/plain">
    flowchart TD
      A[Build] --> B{Tests Pass?}
      B -->|Yes| C(Deploy)
      B -->|No| D[Alert Team]
  </script>
</lr-diagram-viewer>
```
