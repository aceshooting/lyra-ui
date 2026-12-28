## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-utility-diff-view-diff-line-diff-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `computeLineDiff(oldLines: string[], newLines: string[]): LyraDiffOp[]`
  Import: `@aceshooting/lyra-ui`.
  `LyraDiffOp {
    type: 'equal' | 'add' | 'remove';
    text: string;
  }`

- **`components-utility-export-button-csv-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `buildCsv(rows: readonly Readonly<Record<string, unknown>>[], columns: readonly LyraCsvColumn[], options?: LyraBuildCsvOptions): string`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `downloadBlob(content: string | ArrayBuffer | ArrayBufferView<ArrayBuffer> | Blob, filename: string, mime?: string, ownerDocument?: Document, options?: { readonly revokeDelayMs?: number | undefined }): void`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `escapeCsvField(value: unknown): string`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `LyraBuildCsvOptions {
    readonly bom?: boolean;
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimal;
    readonly lineEnding?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `LyraCsvColumn {
    readonly key: string;
    readonly label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `LyraCsvDecimal = '.' | ','` — the decimal mark for finite numbers passed to `buildCsv()`.

- **`components-utility-export-button-export-button-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/export-button/export-button.class.js`.
  `LyraExportDecimal = '.' | ',' | 'auto'` — the built-in CSV download's decimal mark.
  `'auto'` uses the effective locale.
  Import: `@aceshooting/lyra-ui/components/utility/export-button/export-button.class.js`.
  `LyraExportFormatDescriptor {
    readonly formatId: string;
    readonly label: string;
    readonly description?: string;
    readonly extension?: string;
  }`

- **`components-utility-icon-icon-library-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `getIconLibrary(name: string): LyraIconLibrary | undefined`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `LyraIconLibrary extends LyraIconLibraryOptions {
    readonly name: string;
    // Inherited from LyraIconLibraryOptions.
    resolver: LyraIconLibraryResolver;
    mutator?: LyraIconLibraryMutator;
    spriteSheet?: boolean;
    inlineSvg?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `LyraIconLibraryOptions {
    resolver: LyraIconLibraryResolver;
    mutator?: LyraIconLibraryMutator;
    spriteSheet?: boolean;
    inlineSvg?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `registerIconLibrary(name: string, options: LyraIconLibraryOptions): void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `unregisterIconLibrary(name: string): void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `getDefaultIconFamily(): string`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `getDefaultIconVariant(): string`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `setDefaultIconFamily(family: string, variant?: string): void`

- **`components-utility-icon-icon-library-bootstrap-contracts`** — The opt-in Bootstrap Icons preset.
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `LyraBootstrapIconLibraryOptions {
    name?: string;
    basePath?: string;
    version?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `registerBootstrapIconLibrary(options?: LyraBootstrapIconLibraryOptions): () => void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `createBootstrapIconResolver(options?: LyraBootstrapIconLibraryOptions): LyraIconLibraryResolver`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `bootstrapIconMutator(svg: SVGElement): void`

- **`components-utility-icon-icon-library-font-awesome-contracts`** — The opt-in Font Awesome preset.
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `LyraFontAwesomeIconLibraryOptions {
    name?: string;
    kitCode?: string;
    basePath?: string;
    version?: string;
    defaultFamily?: LyraFontAwesomeFamily;
    defaultVariant?: LyraFontAwesomeVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `registerFontAwesomeIconLibrary(options?: LyraFontAwesomeIconLibraryOptions): () => void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `createFontAwesomeIconResolver(options?: LyraFontAwesomeIconLibraryOptions): LyraIconLibraryResolver`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `fontAwesomeIconFolder(family: string, variant?: string): string`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `fontAwesomeIconMutator(svg: SVGElement): void`

- **`components-utility-icon-icon-library-lucide-contracts`** — The opt-in Lucide Icons preset.
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-lucide.js`.
  `LyraLucideIconLibraryOptions {
    name?: string | undefined;
    baseUrl?: string | undefined;
    basePath?: string | undefined;
    version?: string | undefined;
    resolver?: LyraIconLibraryResolver | undefined;
    mutator?: LyraIconLibraryMutator | undefined;
    strokeWidth?: number | undefined;
    inlineSvg?: boolean | undefined;
    spriteSheet?: boolean | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-lucide.js`.
  `registerLucideIconLibrary(options?: LyraLucideIconLibraryOptions): () => void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-lucide.js`.
  `createLucideIconResolver(options?: LyraLucideIconLibraryOptions): LyraIconLibraryResolver`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-lucide.js`.
  `normalizeLucideIconName(name: string): string`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-lucide.js`.
  `lucideIconMutator(svg: SVGElement): void`

- **`components-utility-known-date-known-date-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/known-date/known-date.class.js`.
  `LyraKnownDateEventDetail {
    value: string;
    day: string;
    month: string;
    year: string;
    field: LyraKnownDateField;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/known-date/known-date.class.js`.
  `LyraKnownDateParts {
    day: string;
    month: string;
    year: string;
  }`

- **`components-utility-mention-popover-mention-popover-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js`.
  `LyraMentionFocusOptions {
    readonly ownsFocus?: () => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js`.
  `LyraMentionItem {
    readonly suggestionId: string;
    readonly label: string;
    readonly description?: string;
    readonly icon?: string;
    readonly disabled?: boolean;
    readonly insertText?: string;
    readonly replaceTrigger?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js`.
  `LyraMentionSelectDetail {
    readonly suggestionId: string;
    readonly index: number;
    readonly label: string;
  }`

- **`components-utility-tour-tour-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/tour/tour.class.js`.
  `LyraTourStep {
    readonly stepId: string;
    readonly target: LyraTourTarget;
    readonly heading: string;
    readonly content?: string;
    readonly placement?: Placement;
    readonly spotlightPadding?: number;
    readonly interactiveTarget?: boolean;
    readonly hidePrevious?: boolean;
  }`

- **`internal-clipboard-contracts`** — Shared utility contracts.
  Import: `@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js`.
  `LyraClipboardWriteFailure {
    readonly ok: false;
    readonly text: string;
    readonly reason: LyraCopyErrorReason;
    readonly error: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js`.
  `LyraClipboardWriteSuccess {
    readonly ok: true;
    readonly text: string;
  }`

`lr-known-date` also emits typed `lr-input` and `lr-change` after its corresponding native events.
Both carry `LyraKnownDateEventDetail`, including `value`. The native events carry no detail of their own.
