## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-viewers-archive-viewer-archive-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/archive-viewer/archive-viewer.class.js`.
  `ArchiveEntry {
    name: string;
    dir: boolean;
    size: number;
  }`

- **`components-viewers-calendar-viewer-calendar-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `clearIcalCache(): void`
  Not importable by name; it describes what `loadIcal()` resolves to.
  `IcalApi {
    parse(source: string): unknown;
    Component: new (data: unknown) => IcalComponentApi;
    Event: new (component: unknown) => IcalEventApi;
  }`
  Not importable by name; it describes what `loadIcal()` resolves to.
  `IcalComponentApi {
    getAllSubcomponents(name: string): unknown[];
  }`
  Not importable by name; it describes what `loadIcal()` resolves to.
  `IcalEventApi {
    uid?: string;
    summary?: string;
    startDate?: IcalTimeApi;
    endDate?: IcalTimeApi;
    location?: string;
    description?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `IcalTimeApi {
    toJSDate(): Date;
    isDate?: boolean;
    year?: number;
    month?: number;
    day?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `loadIcalDeps(importIcal?: () => Promise<unknown>): Promise<IcalApi | null>`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `loadIcal(): Promise<IcalApi | null>`

- **`components-viewers-calendar-viewer-calendar-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/calendar-viewer/calendar-viewer.class.js`.
  `ParsedCalendarEvent {
    uid: string;
    summary: string;
    start: Date | null;
    end: Date | null;
    startKind: ParsedCalendarTimeKind | null;
    endKind: ParsedCalendarTimeKind | null;
    location: string;
    description: string;
  }`
  `LyraCalendarViewerEventRecord {
    id?: string;
    title: string;
    start: string;
    end?: string;
    allDay?: boolean;
    location?: string;
    description?: string;
  }`

- **`components-viewers-contact-viewer-vcard-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `parseVCards(text: string, options?: number | ParseVCardsOptions): VCardContact[]`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `ParseVCardsOptions {
    maxContacts?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardAddress {
    poBox: string;
    extendedAddress: string;
    streetAddress: string;
    locality: string;
    region: string;
    postalCode: string;
    country: string;
    types: string[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardContact {
    fn: string;
    n?: VCardName;
    org: string[];
    tel: VCardTypedValue[];
    email: VCardTypedValue[];
    adr: VCardAddress[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardName {
    familyNames: string;
    givenNames: string;
    additionalNames: string;
    honorificPrefixes: string;
    honorificSuffixes: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardTypedValue {
    value: string;
    types: string[];
  }`

- **`components-viewers-dataset-viewer-dataset-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/dataset-viewer/dataset-viewer.class.js`.
  `DatasetTable {
    fields: string[];
    rows: Record<string, string>[];
  }`

- **`components-viewers-document-compare-document-compare-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/document-compare/document-compare.class.js`.
  `DocumentCompareVersion extends DocumentRef {
    readonly text?: string;
    readonly highlights?: readonly LyraHighlight[];
    // Inherited from DocumentRef.
    id: string;
    name: string;
    mimeType?: string;
    uri?: string;
    version?: string;
  }`

- **`components-viewers-document-viewer-anchors-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `AnchorResultDetail {
    found: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `AnchorTargetCapabilities {
    anchors?: LyraAnchorKind[];
    search?: boolean;
    textSelect?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `HighlightActivateDetail {
    highlightId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `LyraHighlight {
    readonly id: string;
    readonly anchor: LyraAnchor;
    readonly label?: string;
    readonly note?: string;
    readonly tone?: LyraHighlightTone;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `TextSelectDetail {
    readonly text: string;
    readonly anchor: LyraAnchor | null;
    readonly rects: readonly TextSelectRect[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `TextSelectRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  }`

- **`components-viewers-document-viewer-registry-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `adaptDocumentRenderer(candidate: LyraResolvedDocumentRendererDefinition, file: LyraDocumentFile, supplied?: LyraDocumentRendererPayload): LyraAdaptedDocumentRenderer`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `clearDocumentRenderers(): void`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `createDocumentRendererAdapter<K extends LyraDocumentRendererPayloadKind>(definition: LyraDocumentRendererAdapterDefinition<K>): LyraDocumentRendererAdapter`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `createDocumentRendererRegistry(overrides?: Iterable<readonly [string, LyraDocumentRendererDefinition]>): DocumentRendererRegistry`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `DirectDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly render: (file: LyraDocumentFile) => unknown;
    readonly capabilities?: AnchorTargetCapabilities;
    readonly adapter?: never;
    readonly load?: never;
    readonly rendererKind?: never;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `findDocumentRenderer(file: LyraDocumentFile, registry?: DocumentRendererRegistry): LyraDocumentRendererDefinition | undefined`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `getDefaultDocumentRendererRegistry(): DocumentRendererRegistry`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LazyAdaptedDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly render?: never;
    readonly adapter?: never;
    readonly capabilities?: never;
    readonly rendererKind: 'adapted';
    readonly load: () => Promise<LyraAdaptedDocumentRendererDefinition | {
      default: LyraAdaptedDocumentRendererDefinition;
    }>;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LazyDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly render?: never;
    readonly adapter?: never;
    readonly rendererKind?: never;
    readonly capabilities?: AnchorTargetCapabilities;
    readonly load: () => Promise<DirectDocumentRendererDefinition | {
      default: DirectDocumentRendererDefinition;
    }>;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `loadDocumentRenderer(candidate: DirectDocumentRendererDefinition | LazyDocumentRendererDefinition): Promise<DirectDocumentRendererDefinition>;
  loadDocumentRenderer(candidate: LyraAdaptedDocumentRendererDefinition | LazyAdaptedDocumentRendererDefinition): Promise<LyraAdaptedDocumentRendererDefinition>;
  loadDocumentRenderer(candidate: LyraDocumentRendererDefinition): Promise<LyraResolvedDocumentRendererDefinition>;`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraAdaptedDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly adapter: LyraDocumentRendererAdapter;
    readonly render?: never;
    readonly capabilities?: never;
    readonly load?: never;
    readonly rendererKind?: never;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraAdaptedDocumentRenderer {
    readonly payload: LyraDocumentRendererPayload;
    readonly capabilities?: AnchorTargetCapabilities;
    readonly render: () => unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraAvDocumentRendererPayload {
    readonly kind: 'av';
    readonly file: LyraDocumentFile;
    readonly cues: readonly LyraAvCue[];
    readonly tracks: readonly LyraAvTrack[];
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraDocumentFile {
    readonly name: string;
    readonly mimeType: string;
    readonly src: string;
    readonly data?: Blob;
    readonly workerSrc?: string;
    readonly fit?: LyraPdfViewerFit;
    readonly toolbar?: LyraPdfViewerToolbar;
    readonly fill?: boolean;
    readonly anchor?: LyraAnchor | string;
    readonly highlights?: readonly LyraHighlight[];
    readonly alt?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraDocumentRendererAdapterDefinition<K extends LyraDocumentRendererPayloadKind> {
    readonly kind: K;
    readonly adapt: (file: LyraDocumentFile, supplied?: LyraDocumentRendererPayload) => LyraDocumentRendererPayloadFor<K>;
    readonly capabilities: (payload: LyraDocumentRendererPayloadFor<K>) => AnchorTargetCapabilities | undefined;
    readonly render: (payload: LyraDocumentRendererPayloadFor<K>) => unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraDocumentRendererAdapter {
    readonly kind: LyraDocumentRendererPayloadKind;
    readonly [DOCUMENT_RENDERER_ADAPTER]: true;
    adapt(file: LyraDocumentFile, supplied?: LyraDocumentRendererPayload): LyraDocumentRendererPayload;
    capabilities(payload: LyraDocumentRendererPayload): AnchorTargetCapabilities | undefined;
    render(payload: LyraDocumentRendererPayload): unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraGenericDocumentRendererPayload {
    readonly kind: 'document';
    readonly file: LyraDocumentFile;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraModelDocumentRendererPayload {
    readonly kind: 'model';
    readonly file: LyraDocumentFile;
    readonly format?: LyraModelFormat;
    readonly camera?: LyraModelCamera;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `registerDocumentRenderer(key: string, definition: DirectDocumentRendererDefinition | LazyDocumentRendererDefinition): void;
  registerDocumentRenderer(key: string, definition: LyraAdaptedDocumentRendererDefinition | LazyAdaptedDocumentRendererDefinition): void;
  registerDocumentRenderer(key: string, definition: LyraDocumentRendererDefinition): void;`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `snapshotLyraDocumentRendererPayload(value: LyraDocumentRendererPayload): LyraDocumentRendererPayload;
  snapshotLyraDocumentRendererPayload(value: LyraDocumentRendererPayloadInput): LyraDocumentRendererPayload;`
  The input accepts the same payload kinds as `LyraDocumentRendererPayload`. Each kind also accepts
  a `file` with optional `src` and required `data: Blob | ArrayBuffer`. The snapshot gives renderer
  callbacks a string `src` and stores supplied local bytes as a `Blob`.

- **`utils-docx-zip-admission-contracts`** — Shared DOCX ZIP admission metadata and validation.
  Import: `@aceshooting/lyra-ui/utils/docx-zip-admission.js`.
  `DocxZipEntry { name: string; size: number; packed: number; crc: number; method: number; flags: number; offset: number; start: number; end: number }`
  `inspectDocxZip(bytes: Uint8Array, signal?: AbortSignal, requireParts?: boolean): DocxZipEntry[]`
  `validDocxZipName(name: string): boolean`

- **`components-viewers-docx-viewer-docx-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `clearDocxDepsCache(): void`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `DocxDeps {
    mammoth: MammothApi | undefined;
    DOMPurify: HtmlSanitizer | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `getDocxDepsIfLoaded(): DocxDeps | undefined`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `loadDocxDeps(): Promise<DocxDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `loadMammothAndSanitizer(importMammoth?: () => Promise<unknown>, importDompurify?: () => Promise<unknown>): Promise<DocxDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `MammothApi {
    convertToHtml(input: {
      arrayBuffer: ArrayBuffer;
    }): Promise<{
      value: string;
      messages: unknown[];
    }>;
  }`

- **`components-viewers-docx-viewer-docx-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js`.
  `DocxHeadingItem {
    id: string;
    label: string;
    level: number;
  }`

- **`components-viewers-ebook-viewer-ebook-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/ebook-viewer/ebook-viewer.class.js`.
  `EbookTocItem {
    id: string;
    label: string;
    href: string;
    level: number;
  }`

- **`components-viewers-email-viewer-email-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `clearEmailDepsCache(): void`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `EmailDeps {
    PostalMime: PostalMimeApi | undefined;
    DOMPurify: HtmlSanitizer | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `getEmailDepsIfLoaded(): EmailDeps | undefined`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `loadEmailAndSanitizer(importPostalMime?: () => Promise<unknown>, importDompurify?: () => Promise<unknown>): Promise<EmailDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `loadEmailDeps(): Promise<EmailDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalAddressApi {
    name?: string;
    address?: string;
    group?: PostalAddressApi[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalAttachmentApi {
    filename?: string | null;
    mimeType?: string;
    content: ArrayBuffer | Uint8Array | string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalMessageApi {
    html?: string;
    text?: string;
    from?: PostalAddressApi;
    to?: PostalAddressApi[];
    subject?: string;
    date?: string;
    attachments?: PostalAttachmentApi[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalMimeApi {
    parse(input: ArrayBuffer): Promise<PostalMessageApi>;
  }`

- **`components-viewers-email-viewer-email-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js`.
  `LyraEmailAttachmentOpenDetail {
    readonly attachment: Readonly<{
      filename: string;
      mimeType: string;
      content?: Blob;
    }>;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js`.
  `ParsedEmailAttachment {
    filename: string;
    mimeType: string;
    size: number;
    content?: Uint8Array;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js`.
  `ParsedEmail {
    from: string;
    to: string;
    subject: string;
    date: string;
    bodyHtml: string | null;
    bodyText: string | null;
    attachments: ParsedEmailAttachment[];
  }`

- **`components-viewers-highlight-layer-highlight-layer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/highlight-layer/highlight-layer.class.js`.
  `HighlightLayerItem {
    readonly id: string;
    readonly rects: readonly Readonly<{
      x: number;
      y: number;
      width: number;
      height: number;
    }>[];
    readonly label?: string;
    readonly tone?: LyraHighlightTone;
  }`

- **`components-viewers-include-include-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/include/include.class.js`.
  `LyraIncludeErrorDetail {
    status: number;
    reason: LyraIncludeErrorReason;
    error?: unknown;
  }`

- **`components-viewers-model-viewer-contracts`** — Supporting data types for `<lr-model-viewer>`.
  Import: `@aceshooting/lyra-ui/components/viewers/model-viewer/model-viewer.class.js`.
  `LyraModelCamera {
    readonly yaw: number;
    readonly pitch: number;
    readonly distance: number;
    readonly target: { readonly x: number; readonly y: number; readonly z: number };
  }`
  `LyraModelFormat` is `'gltf' | 'glb' | 'stl' | 'obj' | 'ply' | 'xyz' | 'pcd'`, and
  `LyraModelFormatPreference` is `'auto' | LyraModelFormat`. `LyraModelViewerEventMap` types the four
  events above.
  `Engine3dFallbackDetail` (documented with the shared optional-renderer contracts in `retrieval.md`)
  types the `lr-engine-fallback` detail.

- **`components-viewers-page-rail-page-rail-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `LyraPageViewerSnapshot {
    readonly identity: number;
    readonly status: LyraPageViewerStatus;
    readonly page: number;
    readonly pageCount: number;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `LyraPageViewerStateChangeDetail {
    readonly snapshot: LyraPageViewerSnapshot;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `PageThumbnailRenderHandle {
    dispose(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `PageThumbnailSource extends EventTarget {
    page: number;
    readonly pageViewerSnapshot?: LyraPageViewerSnapshot;
    renderPageThumbnail?(page: number, canvas: HTMLCanvasElement, options?: {
      width?: number;
    }): Promise<boolean>;
    renderPageThumbnailToContainer?(page: number, container: HTMLElement, options?: {
      width?: number;
    }): Promise<PageThumbnailRenderHandle | false>;
  }`

- **`components-viewers-pdf-viewer-pdf-annotation-model-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-pdf-viewer.js` (re-exported from the annotation model).
  `LyraPdfAnnotation {
    readonly id: string;
    readonly kind: LyraPdfAnnotationKind;
    readonly page: number;
    readonly text?: string | undefined;
    readonly rects?: readonly LyraPdfRect[] | undefined;
    readonly rect?: LyraPdfRect | undefined;
    readonly point?: LyraPdfPoint | undefined;
    readonly strokes?: readonly (readonly LyraPdfPoint[])[] | undefined;
    readonly field?: string | undefined;
  }` where `LyraPdfAnnotationKind = 'highlight' | 'ink' | 'rect' | 'note' | 'signature'`,
  `LyraPdfPoint = readonly [number, number]` and `LyraPdfRect = readonly [number, number, number, number]`.

- **`components-viewers-pdf-viewer-pdf-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/pdf-viewer/pdf-viewer.class.js`.
  `PdfOutlineItem {
    title: string;
    page?: number;
    children?: PdfOutlineItem[];
  }`
  `LyraPdfAnnotationRequestDetail {
    readonly annotation: LyraPdfAnnotation;
    readonly previous?: LyraPdfAnnotation | undefined;
    readonly source: LyraPdfAnnotationRequestSource;
    readonly image?: string | undefined;
  }` where `LyraPdfAnnotationRequestSource = 'user' | 'undo' | 'redo'`.
  `LyraPdfAnnotationChangeDetail {
    readonly annotations: readonly LyraPdfAnnotation[];
    readonly action: 'create' | 'update' | 'delete';
    readonly annotation: LyraPdfAnnotation;
    readonly source: LyraPdfAnnotationRequestSource;
  }`
  `LyraPdfFormFieldChangeDetail {
    readonly name: string;
    readonly value: LyraPdfFormValue;
    readonly values: LyraPdfFormValues;
  }` where `LyraPdfFormValue = string | boolean | readonly string[]` and
  `LyraPdfFormValues = Readonly<Record<string, LyraPdfFormValue>>`.
  `PdfSignatureRequestState {
    readonly page: number;
    readonly rect: LyraPdfRect;
    readonly field?: string | undefined;
    readonly opener: HTMLElement | null;
    readonly mode: 'annotate' | 'forms';
    open: boolean;
  }`

- **`components-viewers-pptx-viewer-pptx-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `adaptPptxViewer(value: unknown): PptxViewerAdapter | null`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `getPptxRenderer(): Promise<PptxRendererModule | null>`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `loadPptxRenderer(importer?: () => Promise<unknown>): Promise<PptxRendererModule | null>`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxRendererModule {
    PptxViewer: {
      open(input: ArrayBuffer, container: HTMLElement, options?: Record<string, unknown>): Promise<PptxViewerApi>;
    };
    RECOMMENDED_ZIP_LIMITS: Readonly<PptxZipLimits>;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxSearchHighlightHandle {
    dispose(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxTextSearchResult {
    readonly slideIndex: number;
    readonly nodeId: string;
    readonly matchStart: number;
    readonly matchEnd: number;
    readonly text: string;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxThumbnailHandle {
    readonly ready: Promise<void>;
    dispose(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxViewerAdapter {
    readonly slideCount: number;
    readonly currentSlideIndex: number;
    goToSlide(index: number, scrollOptions?: ScrollIntoViewOptions): Promise<void>;
    slidePaths?(): readonly string[] | null;
    searchText(query: string, options?: {
      matchCase?: boolean;
    }): PptxTextSearchResult[];
    highlightSearchResult(result: PptxTextSearchResult, options?: {
      scrollIntoView?: boolean | ScrollIntoViewOptions;
    }): Promise<PptxSearchHighlightHandle | null>;
    renderThumbnailToContainer(index: number, container: HTMLElement, options?: {
      width?: number;
    }): PptxThumbnailHandle | null;
    clearSearchHighlights(): void;
    subscribe(listener: (event: PptxViewerAdapterEvent) => void): () => void;
    setFitMode?(mode: PptxFitMode): Promise<boolean>;
    setZoom?(percent: number): Promise<boolean>;
    destroy(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxViewerApi extends EventTarget {
    slideCount: number;
    currentSlideIndex: number;
    goToSlide(index: number, scrollOptions?: ScrollIntoViewOptions): Promise<void> | void;
    readonly presentationData?: {
      readonly slides?: unknown;
    } | null;
    searchText(query: string, options?: {
      matchCase?: boolean;
    }): PptxTextSearchResult[];
    highlightSearchResult(result: PptxTextSearchResult, options?: {
      scrollIntoView?: boolean | ScrollIntoViewOptions;
    }): Promise<PptxSearchHighlightHandle | null>;
    renderThumbnailToContainer(index: number, container: HTMLElement, options?: {
      width?: number;
    }): PptxThumbnailHandle | null;
    clearSearchHighlights(): void;
    destroy(): void;
    setZoom?(percent: number): Promise<void> | void;
    setFitMode?(mode: PptxFitMode): Promise<void> | void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxZipLimits {
    maxEntries: number;
    maxEntryUncompressedBytes: number;
    maxTotalUncompressedBytes: number;
    maxMediaBytes: number;
    maxConcurrency: number;
  }`

- **`components-viewers-spreadsheet-viewer-spreadsheet-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `clearSheetJsCache(): void`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `loadSheetJsCached(): Promise<SheetJsApi | null>`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `loadSheetJs(importXlsx?: () => Promise<unknown>): Promise<SheetJsApi | null>`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `SheetJsApi {
    read(input: ArrayBuffer, options?: Record<string, unknown>): SheetJsWorkbook;
    utils: {
      sheet_to_json(sheet: unknown, options?: Record<string, unknown>): unknown;
    };
  }`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `SheetJsWorkbook {
    SheetNames: string[];
    Sheets: Record<string, unknown>;
  }`

- **`components-viewers-spreadsheet-viewer-spreadsheet-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/spreadsheet-viewer/spreadsheet-viewer.class.js`.
  `SpreadsheetViewerWorkbook {
    sheets: {
      name: string;
      rows: unknown[][];
    }[];
  }`

- **`components-viewers-viewer-diagnostics-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js`.
  `LyraViewerDiagnosticEventDetail {
    readonly diagnostic: LyraViewerDiagnostic;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js`.
  `LyraViewerDiagnostic {
    readonly code: LyraViewerDiagnosticCode;
    readonly severity: LyraViewerDiagnosticSeverity;
    readonly fatal: boolean;
    readonly source: 'dompurify' | 'maplibre-gl' | 'mammoth' | 'papaparse' | 'pdfjs-dist' | 'pptx-renderer';
    readonly cause: unknown;
    readonly page?: number;
    readonly nodeId?: string;
  }`
