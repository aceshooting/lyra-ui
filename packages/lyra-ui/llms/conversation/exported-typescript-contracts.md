## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-conversation-chat-message-chat-message-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/chat-message/chat-message.class.js`.
  `ChatMessageToggleDetail {
    expanded: boolean;
  }`

- **`components-conversation-chat-composer-chat-composer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/chat-composer/chat-composer.class.js`.
  `normalizeChatComposerStatus(value: unknown): ChatComposerStatus`

- **`components-conversation-checkpoint-checkpoint-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/checkpoint/checkpoint.class.js`.
  `CheckpointRestoreDetail {
    checkpointId: string;
    label: string;
  }`

- **`components-conversation-code-block-code-block-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-block.class.js`.
  `LyraCodeBlockLoadDetail {
    highlighted: boolean;
  }`

- **`components-conversation-code-block-code-block-shared-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-block.class.js`.
  `LyraCodeBlockToggleDetail {
    expanded: boolean;
  }`
  The `lr-toggle-request`/`lr-toggle` detail of `<lr-code-block>` and `<lr-code-block-core>`.

- **`components-conversation-code-block-code-grammar-registry-contracts`** — The library-level code grammar registry that `<lr-code-block>` consults.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `LyraCodeGrammarOptions {
    aliases?: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `registerCodeGrammar(name: string, grammarOrLoader: ShikiLanguageSource, options?: LyraCodeGrammarOptions): void`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `unregisterCodeGrammar(name: string): void`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `getCodeGrammar(name: string): ShikiLanguageSource | undefined`

- **`components-conversation-code-block-shiki-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  re-exported from `@aceshooting/lyra-ui/components/lr-markdown-core.js`) --
  `shiki-types.js` itself is an internal support module with no package subpath export.
  `setShikiCoreEngine(engine: ShikiEngineOption): void`
  Selects the regex-scanning engine for every `HighlighterCore` built after the call. Cores are
  cached; two engines never share one.
  The shared highlighter behind automatic language loading in `lr-code-block`, `lr-markdown` and
  `lr-code-editor` uses the engine selected when it is first needed, and Shiki's own WebAssembly
  engine if that one cannot load. An engine you select also runs `agda`, `emacs-lisp` and `verse`,
  which otherwise use Shiki's WebAssembly engine.
  `'javascript'` is the default and requires no binary asset. A factory
  is called each time a core is built and may return its engine synchronously or via a promise.
  Equivalent deeply frozen `languages` objects can share a core, and a failed build is tried again
  on the next use. Custom grammars unsupported by the JavaScript engine use the existing plain-text
  fallback. For Oniguruma compatibility, explicitly import `createShikiOnigurumaEngine` from
  `@aceshooting/lyra-ui/components/conversation/code-block/shiki-oniguruma.js` and pass that
  factory to `setShikiCoreEngine()`. This replaces the former `'oniguruma'` string preset.
  The opt-in module owns the separate reviewed binary and fetches it only when called.
  Its license notices and version/hash provenance remain beside the packaged asset.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `ShikiEngineOption = 'javascript' | ShikiRegexEngineFactory`
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `ShikiRegexEngineFactory = () => ShikiRegexEngine | Promise<ShikiRegexEngine>`
  A factory `setShikiCoreEngine()` accepts directly; see there for when it is called.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `resolvedShikiLanguages(languages: Readonly<Record<string, ShikiLanguageSource>>): Record<string, ShikiLanguageInput>`
  The already-resolved subset of a `languages` map that may also contain lazy loaders -- the subset
  a `HighlighterCore` is seeded with at creation. Returns the same object
  unchanged when there is no loader, preserving identity-keyed core reuse for a caller that never
  uses one.
  Import: `@aceshooting/lyra-ui`.
  Lyra re-exports `ShikiHighlighter` as a peer-neutral type from the package root; it does not add
  a runtime Shiki dependency.
  `ShikiHighlighter {
    codeToHtml(code: string, options: Record<string, unknown>): string;
    getLoadedLanguages(): string[];
    loadLanguage(language: string | ShikiLanguageInput): Promise<void>;
  }`
  Import: `@aceshooting/lyra-ui`.
  `ShikiLanguageRegistration {
    name: string;
    scopeName: string;
    displayName?: string;
    aliases?: string[];
    patterns?: unknown[];
    repository?: Record<string, unknown>;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-code-block.js`.
  `ShikiLanguageInput = ShikiLanguageRegistration | readonly ShikiLanguageRegistration[]`
  Import: `@aceshooting/lyra-ui/components/lr-code-block.js` or
  `@aceshooting/lyra-ui/components/lr-code-block-core.js`.
  `ShikiLanguageLoader = () => Promise<ShikiLanguageInput | { default: ShikiLanguageInput }>`
  Called the first time a highlighter needs that language. Concurrent requests share the call and a
  success is kept; after a failure the next request calls it again. May
  return either a grammar directly or an ES module namespace/default-export wrapper around one,
  matching a plain `() => import('@shikijs/langs/<name>')` call site verbatim.
  Import: `@aceshooting/lyra-ui/components/lr-code-block.js` or
  `@aceshooting/lyra-ui/components/lr-code-block-core.js`.
  `ShikiLanguageSource = ShikiLanguageInput | ShikiLanguageLoader`
  One `languages` map entry for core code-block and core Markdown consumers: either an
  already-resolved grammar (seeded eagerly into the `HighlighterCore` at creation) or a lazy
  `ShikiLanguageLoader`. Full code-block and Markdown expose concrete `languages` and separate
  `languageLoaders` maps.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `ShikiRegexEngine {
    createScanner(patterns: readonly (string | RegExp)[]): unknown;
    createString(value: string): unknown;
  }`
  The peer-neutral regex-scanning capability `createHighlighterCore()`'s own `engine` option
  accepts; only ever forwarded through to shiki's own `createHighlighterCore()`, never called
  directly.

- **`components-conversation-conversation-item-conversation-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/conversation-item/conversation-item.class.js`.
  `ConversationItemRenameDetail {
    conversationId: string;
    label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/conversation-item/conversation-item.class.js`.
  `ConversationItemSelectDetail {
    conversationId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/conversation-item/conversation-item.class.js`.
  `ConversationItemStatus = 'idle' | 'running' | 'waiting' | 'error'`

- **`components-conversation-markdown-katex-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `KatexApi {
    renderToString(tex: string, options?: Record<string, unknown>): string;
  }`

- **`components-conversation-markdown-markdown-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `MarkdownVariantContext {
    readonly tag: 'lr-markdown' | 'lr-markdown-core';
    readonly connectedInstances: Set<MarkdownRuntimeBase>;
    readonly sharedParser: MarkdownParserController;
    readonly katexState: MarkdownKatexState;
  }`

- **`components-conversation-markdown-parser-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js` or
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`; also exported from the package root.
  The type of the readonly `marked` property.
  `LyraMarkedParser {
    readonly defaults: Record<string, unknown>;
    use(...extensions: MarkedExtension[]): LyraMarkedParser;
    parse(source: string, options: Record<string, unknown> & {
      async: false;
    }): string;
    parse(source: string, options?: Record<string, unknown>): string | Promise<string>;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js` or
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`; also exported from the package root.
  The result of `preloadMarkdown()`; a half is `undefined` when its optional peer is unavailable.
  `MarkdownDeps {
    marked: MarkedModule | undefined;
    DOMPurify: HtmlSanitizer | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js` or
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`; also exported from the package root.
  `MarkedExtension {
    renderer?: Partial<MarkedRenderer>;
    extensions?: unknown[];
    [key: string]: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js` or
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`; also exported from the package root.
  `MarkedModule {
    Marked: new () => LyraMarkedParser;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js` or
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`; also exported from the package root.
  `MarkedParserContext {
    parser: {
      parse(tokens: unknown[]): string;
      parseInline(tokens: unknown[], renderer?: unknown): string;
      textRenderer: unknown;
    };
    listitem(token: unknown): string;
    tablecell(token: unknown): string;
    tablerow(token: {
      text: string;
    }): string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js` or
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`; also exported from the package root.
  `MarkedRenderer {
    heading(this: MarkedParserContext, token: MarkedTokenBase & {
      depth: number;
    }): string;
    paragraph(this: MarkedParserContext, token: MarkedTokenBase): string;
    list(this: MarkedParserContext, token: {
      ordered: boolean;
      start: number;
      items: unknown[];
    }): string;
    code(this: MarkedParserContext, token: {
      lang?: string;
      text: string;
      escaped: boolean;
    }): string;
    codespan(this: MarkedParserContext, token: {
      text: string;
    }): string;
    blockquote(this: MarkedParserContext, token: MarkedTokenBase): string;
    table(this: MarkedParserContext, token: {
      header: Array<MarkedTokenBase & {
        align?: string | null;
      }>;
      rows: Array<Array<MarkedTokenBase & {
        align?: string | null;
      }>>;
    }): string;
    link(this: MarkedParserContext, token: MarkedTokenBase & {
      href: string;
      title?: string | null;
    }): string;
    image(this: MarkedParserContext, token: MarkedTokenBase & {
      href: string;
      title?: string | null;
    }): string;
    html(this: MarkedParserContext, token: {
      text: string;
    }): string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js`.
  `preloadMarkdown(): Promise<MarkdownDeps>`

- **`components-conversation-markdown-markdown-shared-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `MarkdownKatexState {
    getIfLoaded(): KatexApi | null;
    isConfirmedMissing(): boolean;
    startLoad(onResolved: () => void): void;
  }`
  Import: `@aceshooting/lyra-ui`.
  `PendingHighlight {
    key: string;
    lang: string;
    code: string;
  }`

- **`components-conversation-message-actions-toolbar-actions-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/message-actions/toolbar-actions.js`.
  `isLyraToolbarActionProvider(value: unknown): value is LyraToolbarActionProvider`
  Import: `@aceshooting/lyra-ui/components/conversation/message-actions/toolbar-actions.js`.
  `LyraToolbarAction {
    readonly id: string;
    readonly disabled: boolean;
    focus(options?: FocusOptions): void;
    setTabIndex(tabIndex: 0 | -1): void;
    releaseTabIndex?(): void;
    matchesEventPath(path: readonly EventTarget[]): boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-actions/toolbar-actions.js`.
  `LyraToolbarActionProvider {
    getToolbarActions(): readonly LyraToolbarAction[];
  }`

- **`components-conversation-message-feedback-message-feedback-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackDetailConfiguration {
    readonly reasons?: readonly MessageFeedbackReason[];
    readonly commentable?: boolean;
    readonly reasonSelection?: MessageFeedbackReasonSelection;
    readonly commentMaxLength?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackDetailByRating {
    readonly up?: MessageFeedbackDetailConfiguration;
    readonly down?: MessageFeedbackDetailConfiguration;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackReason {
    readonly id: string;
    readonly label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackSubmitDetail {
    rating: MessageFeedbackValue;
    reasonIds: string[];
    comment: string;
    readonly stage?: MessageFeedbackSubmitStage; // 'rating' | 'details'
    readonly submissionId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackWithdrawDetail {
    readonly rating: MessageFeedbackRating;
    readonly submissionId: string;
  }`

- **`components-conversation-model-select-model-select-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/model-select/model-select.class.js`.
  `LyraModelCatalogEntry extends LyraCatalogEntry {
    icon?: string;
    // Inherited from LyraCatalogEntry.
    id: string;
    label: string;
    disabled?: boolean;
  }`

- **`components-conversation-model-settings-panel-model-settings-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/model-settings-panel/model-settings-panel.class.js`.
  `ModelSettingsChangeDetail {
    model: string;
    inCatalog: boolean;
    temperature: number;
  }`

- **`components-conversation-prompt-input-prompt-input-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-input/prompt-input.class.js`.
  `LyraPromptInputAttachment extends Omit<DocumentRef, 'id'> {
    attachmentId: string;
    file?: File;
    bytes?: number;
    status?: LyraAttachmentUploadStatus;
    progress?: number;
    // Inherited from Omit<DocumentRef, 'id'>.
    name: string;
    mimeType?: string;
    uri?: string;
    version?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-input/prompt-input.class.js`.
  `LyraPromptSuggestion extends LyraMentionItem {
    insertText?: string;
    // Inherited from LyraMentionItem.
    readonly suggestionId: string;
    readonly label: string;
    readonly description?: string;
    readonly icon?: string;
    readonly disabled?: boolean;
    readonly replaceTrigger?: boolean;
  }`

- **`components-conversation-prompt-queue-prompt-queue-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-queue/prompt-queue.class.js`.
  `PromptQueueChangeDetail {
    items: PromptQueueItem[];
    reason: PromptQueueChangeReason;
    itemId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-queue/prompt-queue.class.js`.
  `PromptQueueItem {
    id: string;
    value: string;
    attachments?: readonly DocumentRef[];
    createdAt?: number;
    metadata?: Record<string, unknown>;
  }`

- **`components-conversation-selection-toolbar-selection-toolbar-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/selection-toolbar/selection-toolbar.class.js`.
  `SelectionActionDetail {
    readonly action: SelectionAction;
    readonly text: string;
    readonly anchor: DocumentLocator | null;
  }`

- **`components-conversation-streaming-text-streaming-text-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/streaming-text/streaming-text.class.js`
  (also re-exported from `@aceshooting/lyra-ui/components/conversation/streaming-text/streaming-text-core.class.js`)
  — `streaming-text-base.class.js` itself is an internal support module shared by both
  `<lr-streaming-text>` and `<lr-streaming-text-core>`, with no package subpath export of its own.
  `looksLikeMarkdown(text: string): boolean`

- **`components-conversation-suggestion-chips-suggestion-chips-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/suggestion-chips/suggestion-chips.class.js`.
  `LyraChatSuggestion {
    suggestionId: string;
    label: string;
    icon?: string;
    iconName?: string;
    iconLibrary?: string;
    detail?: string;
    disabled?: boolean;
  }`

- **`components-conversation-thread-list-thread-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/thread-list/thread-list.class.js`.
  `ThreadListSourcePageChangeDetail {
    readonly pageNumber: number;
  }`
  `ThreadRowDragDetail {
    readonly conversationId: string;
    readonly dataTransfer: DataTransfer;
  }`

- **`components-conversation-transcript-feed-transcript-feed-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/transcript-feed/transcript-feed.class.js`.
  `LyraTranscriptEntry {
    id: string;
    speaker?: string;
    text: string;
    interim?: boolean;
    timestamp?: LyraTimestamp;
  }`

- **`components-conversation-voice-picker-voice-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/voice-picker/voice-picker.class.js`.
  `LyraVoiceCatalogEntry extends LyraCatalogEntry {
    language?: string;
    description?: string;
    previewUrl?: string;
    icon?: string;
    // Inherited from LyraCatalogEntry.
    id: string;
    label: string;
    disabled?: boolean;
  }`

- **`internal-catalog-picker-contracts`** — Shared utility contracts.
  Import: `@aceshooting/lyra-ui/components/conversation/model-select/model-select.class.js`.
  `LyraCatalogEntry {
    id: string;
    label: string;
    disabled?: boolean;
  }`

`MarkdownStreamingRender = 'plain' | 'progressive'` is the canonical streaming mode type;
`MarkdownStreamingRenderMode` remains an equivalent compatibility export.

Markdown, Markdown Core and Message Parts use `lr-link-activate`; thread-list retries use
`lr-retry-request`; and message feedback uses `lr-feedback-submit-request`.

- **`components-conversation-code-block-shiki-oniguruma-contracts`** — Explicit binary-backed regex engine.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/shiki-oniguruma.js`.
  `createShikiOnigurumaEngine(): Promise<ShikiRegexEngine>`
  Pass this factory to `setShikiCoreEngine()` before rendering a fine-grained highlighter that
  requires Oniguruma regex behavior. Importing the module performs no fetch; calling the factory
  loads the optional peer engine and the reviewed binary. It rejects if the peer or binary is
  unavailable; the highlighter loader preserves its existing plain-text fallback. This opt-in
  entry is independent of default component imports and does not register any custom elements.
