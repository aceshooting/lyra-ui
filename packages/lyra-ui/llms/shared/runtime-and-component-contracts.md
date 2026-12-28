# Runtime, theme, testing and component contracts

- **`autoloader-contracts`**
  `AutoloaderErrorEventDetail {
  readonly error: unknown;
  readonly tag: AutoloadableTagName;
  readonly optionalPeers: readonly string[];
}`
  `AutoloaderEventDetail {
  readonly tag: AutoloadableTagName;
  readonly optionalPeers: readonly string[];
}`
  `AutoloaderOptions {
  readonly optionalPeers?: AutoloaderOptionalPeers;
  readonly events?: boolean;
  readonly maxConcurrency?: number;
  readonly maxElements?: number;
  readonly maxRoots?: number;
  readonly maxDepth?: number;
  readonly maxWork?: number;
}`
  `AutoloaderTraversalErrorEventDetail {
  readonly limit: RenderedTreeTraversalLimit;
  readonly maximum: number;
  readonly error: Error;
}`
  `discover(root?: LyraDefinitionRoot | undefined, options?: AutoloaderOptions): Promise<readonly AutoloadableTagName[]>`
  `start(root?: LyraDefinitionRoot | undefined, options?: AutoloaderOptions): Promise<readonly AutoloadableTagName[]>`
  `stop(): void`

- **`custom-elements-jsx-contracts`** — React 19 JSX props by tag.
  `type ButtonProps = LyraReactIntrinsicElements['lr-button']` resolves to `LyraButtonReactProps`,
  including the JSX tag's event handlers and ref.

  `type LyraReactIntrinsicElements = import('@aceshooting/lyra-ui/custom-elements-jsx').LyraReactIntrinsicElements`

  `type LyraReactIntrinsicElementsEntry<Tag extends keyof LyraReactIntrinsicElements> = LyraReactIntrinsicElements[Tag]`

- **`internal-ansi-contracts`**
  `AnsiStyles {
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
  fg?: string;
  bg?: string;
}`

- **`internal-canvas-color-contracts`**
  `resolveCanvasColor(scope: Element, color: string, fallback: string): string`
  `resolveCanvasColors(scope: Element, colors: Iterable<string>, fallback: string): string[]`

- **`internal-document-tokens-contracts`**
  `adoptLyraTokens(root: Document | ShadowRoot): void`
  Adopts the document token layer into a document or shadow root. Idempotent; see "Application
  shadow roots" in the styles and tokens guide for when a root needs it.

- **`internal-theme-scopes-contracts`**
  `findUnscopedThemeInputs(root?: Document | DocumentFragment | Element): Element[]`
  Lists elements that set an inline `--lr-theme-*` input the layer consumes without being a theme
  scope. Reads inline styles only and logs nothing.

- **`internal-localization-runtime-contracts`**
  `getLyraLocaleDirection(locale: string): LyraLocaleDirection`
  `getLyraLocale(): string`
  `getRegisteredLyraLocaleKeys(locale: string): readonly string[]`
  `getRegisteredLyraLocales(): readonly string[]`
  `registerLyraLocale(locale: string, strings: LyraLocaleStrings, meta?: LyraLocaleMeta): void`
  `resolveLyraDirection(host: Element): 'ltr' | 'rtl'`
  `resolveLyraLocale(host: Element): string`
  `setLyraLocale(locale: string): void`
  `subscribeLyraLocaleRegistry(listener: () => void): () => void`
  `registerLyraLocaleDelta(locale: string, parent: string, strings: LyraLocaleStrings, meta?: LyraLocaleMeta): void`

- **`internal-localization-types-contracts`**
  `LyraLocaleMeta {
  dir?: LyraLocaleDirection;
  name?: string;
}`

- **`internal-localization-contracts`**
  `resolveLyraString(host: Element, key: string, overrides?: LyraLocaleStrings, fallback?: string, values?: Record<string, string | number>): string`

- **`locale-names-contracts`**
  `localeNativeName(id: string): string | undefined`
  `localeEnglishName(id: string): string | undefined`
  `localeDefaultRegion(id: string): string | undefined`

- **`internal-node-type-style-contracts`**
  `LyraNodeTypeStyle {
  readonly id: string;
  readonly label: string;
  readonly color?: string;
  readonly shape?: 'circle' | 'square' | 'diamond';
}`

- **`internal-registered-animation-contracts`**
  `RegisteredAnimationSpec {
  keyframes: Keyframe[];
  rtlKeyframes?: Keyframe[] | undefined;
  durationProperties: readonly string[];
  easingProperties?: readonly string[] | undefined;
  fallbackDuration?: number | undefined;
  fallbackEasing?: string | undefined;
  options?: KeyframeAnimationOptions | undefined;
  holdWhilePressed?: boolean | undefined;
}`
  Set `holdWhilePressed` to pause motion while the pointer is down. The animation resumes on release or after two seconds, whichever comes first.

- **`internal-text-viewer-target-contracts`**
  `LyraSearchChangeDetail {
  query: string;
  matchCount: number;
  matchCountExact: boolean;
  activeIndex: number;
}`
  `LyraTextViewerTarget {
  search(query: string): Promise<number>;
  searchNext(): Promise<boolean>;
  searchPrevious(): Promise<boolean>;
  clearSearch(): void;
  highlights: readonly LyraHighlight[];
  activeHighlightId: string | null;
  anchor: LyraAnchor | string | null;
  readonly anchorKinds: readonly LyraAnchorKind[];
  scrollToAnchor(target: LyraAnchor | string): Promise<boolean>;
}`

- **`internal-text-quote-contracts`**
  The searchable text scope a text viewer builds for `search()` and quote anchors; a viewer subclass
  returns it from its protected `buildTextScope()` hook. `truncated` means later content was not
  indexed, so a match count is only a lower bound.

  `TextOffsetMapping {
  text: string;
  expansions: Uint32Array | number[];
}`
  `TextQuoteScope {
  text: string;
  segments: TextQuoteSegment[];
  truncated: boolean;
  globalNormalization?: TextOffsetMapping;
}`

- **`ssr-contracts`**
  `buildLyraSsrStaticSafety(tags: readonly string[], tagCapabilities: Readonly<Record<string, LyraSsrTagCapabilities>>, auditedStaticSafeTags: readonly string[]): LyraSsrStaticSafetyResult`
  Fail-closed classifier behind `LYRA_SSR_STATIC_SAFETY`/`getLyraSsrStaticSafety`: a tag present in
  neither a non-empty `tagCapabilities` entry nor `auditedStaticSafeTags` is reported in the result's
  `unaudited` list instead of silently defaulting to `'static-safe'`. Pure and fixture-friendly --
  `scripts/check-ssr.mjs` calls it with the real inventory, tests call it with small fixture lists.
  `deriveLyraSsrStaticSafety(capabilities: LyraSsrTagCapabilities): LyraSsrStaticSafety`
  Derives static safety from one tag's capability record: any `'after-hydration'`/`'client-only'`
  entry makes it `'hydration-required'`; an empty record defaults to `'static-safe'`. That empty-
  record default is only valid for a record already known to reflect a completed review (as
  `LYRA_SSR_TAG_CAPABILITIES` entries do) -- `buildLyraSsrStaticSafety()` does not rely on it for a
  tag missing from that record entirely, which it instead routes through `auditedStaticSafeTags`.
  `diagnoseLyraHydration(root?: ParentNode): Promise<readonly LyraHydrationDiagnostic[]>`
  `getLyraSsrMode(tagName: string): LyraSsrMode | undefined`
  `getLyraSsrStaticSafety(tagName: string): LyraSsrStaticSafety | undefined`
  Returns the static-safety classification for a `render-and-hydrate` Lyra tag, or `undefined` for a
  tag outside that tier. See "SSR and declarative shadow DOM" above for the full write-up.
  `LyraHydrationDiagnostic {
  element: Element;
  tag: string;
  mode: LyraSsrMode;
  status: LyraHydrationStatus;
  error?: unknown;
}`
  `LyraLitElementRendererConstructor {
  new (tagName: string): object;
  readonly prototype: object;
  matchesClass(constructor: CustomElementConstructor, tagName: string, attributes: Map<string, string>): boolean;
}`
  `LyraSsrClientRenderReason {
  code: LyraSsrClientRenderReasonCode;
  detail: string;
}`
  `LyraSsrStaticSafetyResult {
  classification: Readonly<Record<string, LyraSsrStaticSafety>>;
  unaudited: readonly string[];
}`
  Return shape of `buildLyraSsrStaticSafety()`: `classification` holds one entry per classified tag
  (a tag absent from it was neither capability-bearing nor audited), and a non-empty `unaudited`
  means the check must fail closed.
  `lyraSsrElementRenderers<T extends LyraLitElementRendererConstructor>(litElementRenderer: T): [typeof LyraSsrFallbackRenderer, T]`

- **`svelte-contracts`** — Look up Svelte attributes in `LyraSvelteElements` and the
  concrete element for `bind:this` in `LyraElementTagNameMap`. For example,
  `type Field = LyraElementTagNameMap['lr-input']` and
  `type FieldProps = LyraSvelteElements['lr-input']` resolve to `LyraInput` and
  `LyraInputSvelteProps`. The instance type is `LyraComponentTypeMap[Tag]['element']`.

  `type LyraElementTagNameMap = import('@aceshooting/lyra-ui/svelte').LyraElementTagNameMap`

  `type LyraElementTagNameMapEntry<Tag extends keyof LyraElementTagNameMap> = LyraElementTagNameMap[Tag]`

  `type LyraSvelteElements = import('@aceshooting/lyra-ui/svelte').LyraSvelteElements`

  `type LyraSvelteElementsEntry<Tag extends keyof LyraSvelteElements> = LyraSvelteElements[Tag]`

- **`testing-theme-bootstrap-contracts`** — Run the first-paint script in a synthetic document.
  Import: `@aceshooting/lyra-ui/testing`.
  `RunLyraThemeBootstrapOptions extends Omit<LyraThemeBootstrapOptions, 'themeColorMeta'> {
    defaults?: LyraThemeBootstrapOptions['defaults'];
    storage?: LyraThemeBootstrapOptions['storage'];
    storageKey?: LyraThemeBootstrapOptions['storageKey'];
    restore?: LyraThemeBootstrapOptions['restore'];
    stored?: unknown;
    readStorage?: ((key: string) => string | null) | undefined;
    storageDenied?: boolean | undefined;
    systemDark?: boolean | undefined;
  }`
  `runLyraThemeBootstrap({ stored, readStorage, storageDenied, systemDark, ...bootstrapOptions }?: RunLyraThemeBootstrapOptions): Record<string, string>`

- **`testing-event-factory-contracts`**
  `createLyraEvent<Tag extends keyof LyraTagEventTypes, Name extends LyraFactoryEventName<Tag>>(tag: Tag, name: Name, detail?: LyraFactoryDetail<LyraTagEventTypes[Tag][Name]>): LyraTagEventTypes[Tag][Name]`
  See "Constructing a validated test event: `createLyraEvent()`" above for the full contract.

- **`testing-happy-dom-shims-contracts`**
  `installHappyDomFormAssociatedShims(): void`
  `installHappyDomShadowFocusShim(): () => void`
  `flattenCascadeLayers(css: string): string`
  `installHappyDomAriaControlsShim(proto: object | undefined = globalThis.Element?.prototype): void`
  `installHappyDomCascadeLayerShim(proto: SheetTextMethods | undefined = globalThis.CSSStyleSheet?.prototype, misbehaves: () => boolean = cascadeLayerRulesDropped): () => void`
  `installHappyDomResponseBytesShim(proto: BytesBody | undefined = globalThis.Response?.prototype as BytesBody | undefined): () => void`
  `installHappyDomShims(): void`
  `installStubInternalsForTest(host: Element): StubElementInternals`
  `StubElementInternals {
  form: HTMLFormElement | null;
  labels: NodeList;
  states: Set<string>;
  validity: { valid: boolean };
  validationMessage: string;
  willValidate: boolean;
  setFormValue(value: string | File | FormData | null, state?: string | FormData | null): void;
  checkValidity(): boolean;
  reportValidity(): boolean;
  setValidity(flags?: Partial<ValidityStateFlags>, message?: string, anchor?: HTMLElement): void;
}`

- **`testing-jsdom-shims-contracts`**
  `JsdomAdoptedStyleSheetsTargets {
  documentPrototype?: object;
  shadowRootPrototype?: object;
  styleSheetPrototype?: object;
  isJsdom?: () => boolean;
}`
  `installJsdomAdoptedStyleSheetsShim(targets?: JsdomAdoptedStyleSheetsTargets): () => void`
  `JsdomFormAssociatedTargets {
  internalsPrototype?: object;
  elementPrototype?: object;
  isJsdom?: () => boolean;
}`
  `installJsdomFormAssociatedShim(targets?: JsdomFormAssociatedTargets): () => void`
  `installJsdomShims(options?: JsdomShimOptions): () => void`
  `JsdomShimOptions { browserApis?: boolean | undefined }`
  `installJsdomBrowserApiShims(window?: object): () => void`
  See "jsdom: `installJsdomShims()`" above for the full contract.

- **`testing-interaction-drivers-contracts`**
  `typeIntoControl(control: LyraInput | LyraNumberInput | LyraNativeTimeInput | LyraRecurrenceInput | LyraTextarea | LyraDateTimeInput, text: string): Promise<void>`
  `typeIntoSearch(host: HTMLElement & { updateComplete: Promise<unknown>; renderRoot?: ParentNode; effectiveDisabled?: boolean }, text: string): Promise<void>`
  `chooseFiles(control: LyraFileInput, files: readonly File[]): Promise<void>`
  `chooseRadio(group: LyraRadioGroup, value: string): Promise<void>`
  `setChecked(checkbox: LyraCheckbox, checked: boolean): Promise<void>`
  `chooseOption(owner: LyraOptionListElement, value: string): Promise<void>`
  `submitConfirmDecision(owner: LyraConfirmBar | LyraToolApprovalDialog, decision: ApprovalDecision): Promise<void>`
  `toggleSwitch(switchEl: LyraSwitch): Promise<void>`
  `activateStep(stepper: LyraStepper, target: number | string): Promise<void>`
  `chooseSwatch(picker: LyraSwatchPicker, value: string): Promise<void>`
  `chooseCurrency(picker: LyraCurrencyPicker, code: string): Promise<void>`
  `PopoverDriverOptions {
  timeoutMs?: number;
}`
  `ClosePopoverOptions {
  via?: 'escape' | 'trigger';
  timeoutMs?: number;
}`
  `openPopover(popover: LyraPopover, options: PopoverDriverOptions = {}): Promise<void>`
  `closePopover(popover: LyraPopover, options: ClosePopoverOptions = {}): Promise<void>`
  See "Driving a component's real activation path: interaction drivers" above for the full contract.

- **`testing-wait-for-mount-contracts`**
  `waitForLyraElement<T extends Element = HTMLElement>(selector: string, options: WaitForLyraElementOptions<T> = {}): Promise<T>`
  `WaitForLyraElementOptions {
  root?: Node & ParentNode;
  match?: (element: T) => boolean;
  timeoutMs?: number;
}`
  `waitForToast(match?: ToastMatch, options: Omit<WaitForLyraElementOptions<LyraToastItem>, 'match'> = {}): Promise<LyraToastItem>`
  See "Awaiting a lazily registered mount: `waitForLyraElement()` and `waitForToast()`" above for the
  full contract.

- **`theme-gemstones-data-contracts`**
  `GemstoneAccent {
  key: GemstoneKey;
  fill: string;
  deep: string;
}`

- **`theme-gemstones-contracts`**
  `gemstoneGlyph(color = 'currentColor'): TemplateResult`
  `gemstoneSelectedGlyphStyles: CSSResult` — the shared "selected" halo/shine presentation for a
  rendered `gemstoneGlyph()`, applied via the `data-lr-gemstone-selected` boolean attribute on the
  element wrapping the glyph. `lr-swatch-picker mode="gemstone"` includes this exact stylesheet in
  its own `static styles` for its checked swatch's automatic glyph rather than keeping a private
  copy, so a glyph rendered anywhere else on the page can match it exactly by consuming the same
  export and attribute.

- **`theme-theme-contracts`**
  `createLyraThemeBootstrap(options?: LyraThemeBootstrapOptions): string`
  `LyraStyleCookieStorage {
    type: 'cookie';
    domain?: string | undefined;
    path?: string | undefined;
    sameSite?: 'Strict' | 'Lax' | 'None' | undefined;
    secure?: boolean | undefined;
    maxAge?: number | undefined;
  }`
  `LyraStyleStorageAdapter { get(key: string): string | null; set?(key: string, value: string): void }`
  `LyraThemeBootstrapOptions {
  storage?: LyraStyleCookieStorage | undefined;
  themeColorMeta?: LyraThemeColorMeta | undefined;
  defaults?: Pick<LyraStyleChoices, LyraStyleAxis | 'surfaceOpacity'> | undefined;
  storageKey?: string;
  restore?: LyraStyleRestore;
}`
  `LyraThemeColorMeta = boolean | 'surface' | { readonly token: string }`
  `LyraStyleRestore = 'all' | LyraStyleAxis | readonly ('all' | LyraStyleAxis)[]`
  `LyraStyleStartOptions {
  storage?: LyraStyleCookieStorage | LyraStyleStorageAdapter | undefined;
  themeColorMeta?: LyraThemeColorMeta | undefined;
  defaults?: Pick<LyraStyleChoices, LyraStyleAxis | 'surfaceOpacity'> | undefined;
  storageKey?: string;
  restore?: LyraStyleRestore;
}`
  `LyraThemeSemanticRole = 'brand' | 'success' | 'warning' | 'danger' | 'neutral'`
  `LyraThemeAccentValue = string | null | { light?: string | null; dark?: string | null }`
  `LyraThemeAccent = string | null | Partial<Record<LyraThemeSemanticRole, LyraThemeAccentValue>>`
  ``LyraThemeTokenName = `--lr-theme-${string}```
  `LyraThemeTokenValue = string | { light?: string | null; dark?: string | null }`
  `LyraThemeTokens = Readonly<Record<LyraThemeTokenName, LyraThemeTokenValue>>`
  `LyraStyleOptions {
  contrast?: LyraContrastPreference | undefined;
  motion?: LyraMotionPreference | undefined;
  shape?: LyraShapePresetName | null | undefined;
  elevation?: LyraElevationPresetName | null | undefined;
  typography?: LyraTypographyPresetName | 'automatic' | undefined;
  chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
}`
  `LyraStyleAxis = 'look' | 'surface' | 'density' | 'mode' | 'accent' | keyof LyraStyleOptions`
  `LyraStyleField = LyraStyleAxis | 'accentBackground' | 'overrides' | 'surfaceOpacity'`
  `LyraLookId = 'lyra' | 'shadcn' | 'material' | (string & {})`
  `LyraSurface = 'solid' | 'glass'`
  `LyraDensity = 'compact' | 'comfortable' | 'touch'`
  `LyraMode = 'light' | 'dark' | 'system' | 'unset'`
  `LyraAccentName = 'emerald' | 'peridot' | 'topaz' | 'ruby' | 'tourmaline' | 'amethyst' | 'aquamarine' | 'sapphire' | 'hematite'`
  `LyraAccent = LyraAccentName | LyraThemeAccent`
  `LyraAccentBackground = string | { light?: string | null; dark?: string | null } | null`
  `StyleModeColorInput = LyraAccentBackground | { readonly light?: string | null | undefined; readonly dark?: string | null | undefined }`
  `StyleAccentInput = LyraAccent | { readonly [role in LyraThemeSemanticRole]?: StyleModeColorInput }`
  `StyleTokenInputs = LyraThemeTokens | { readonly [name: LyraThemeTokenName]: Exclude<StyleModeColorInput, null> }`
  (the three `Style…` names above are not exported; use for example `LyraStyleChoices['accent']`)
  `applyLyraStyleScope(element: Element, choices: LyraStyleScopeChoices | null): void`
  `defineLyraLook<const Look extends LyraLook>(look: Look): Readonly<Look>`
  `getLyraStyle(): Readonly<LyraStyle>`
  `exportLyraStyle(): string`
  `importLyraStyle(json: string): Readonly<LyraStyle>`
  `lyraThemeBootstrap: string`
  `LYRA_LOOKS: readonly LyraLookEntry[]`
  `LyraLookEntry {
  readonly id: LyraLookId;
  readonly name: string;
  readonly labelKey?: LyraMessageKey;
  readonly optional: boolean;
  readonly stylesheet: string | null;
}`
  `LyraLook {
  readonly id: LyraLookId;
  readonly tokens: LyraThemeTokens;
}`
  `lyraStyleAttributes(style: { readonly [Field in keyof LyraStyle]?: LyraStyle[Field] | undefined }): Readonly<Record<string, string>>`
  `LyraStyleChangeDetail {
  readonly style: Readonly<LyraStyle>;
  readonly changed: readonly (LyraStyleField | 'resolvedMode')[];
}`
  `LyraStyleFallback {
  readonly axis: 'look' | 'surface' | 'density' | 'accent';
  readonly requested: string;
  readonly applied: string | null;
  readonly error: Error;
}`
  `getLyraStyleFallbacks(): readonly LyraStyleFallback[]`
  `retryLyraStyle(axis?: LyraStyleFallback['axis']): Promise<readonly LyraStyleFallback[]>`
  `LyraStyleChoices {
  contrast?: LyraContrastPreference | undefined;
  motion?: LyraMotionPreference | undefined;
  shape?: LyraShapePresetName | null | undefined;
  elevation?: LyraElevationPresetName | null | undefined;
  typography?: LyraTypographyPresetName | 'automatic' | undefined;
  chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
  look?: LyraLookId | LyraLook | null | undefined;
  surface?: LyraSurface | null | undefined;
  density?: LyraDensity | null | undefined;
  mode?: LyraMode | null | undefined;
  accent?: StyleAccentInput | undefined;
  accentName?: LyraAccentName | null | undefined;
  accentBackground?: StyleModeColorInput | undefined;
  overrides?: StyleTokenInputs | null | undefined;
  surfaceOpacity?: number | null | undefined;
}`
  A mode-specific color input may omit or pass `undefined` for `light` or `dark`.
  The same applies to colors in semantic accent maps and in theme token overrides. The style APIs
  normalize these inputs before publishing a `LyraStyle`.
  `LyraStyle {
  readonly contrast?: LyraContrastPreference | undefined;
  readonly motion?: LyraMotionPreference | undefined;
  readonly shape?: LyraShapePresetName | null | undefined;
  readonly elevation?: LyraElevationPresetName | null | undefined;
  readonly typography?: LyraTypographyPresetName | 'automatic' | undefined;
  readonly chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
  readonly look: LyraLookId;
  readonly lookForm: 'stylesheet' | 'runtime';
  readonly surface: LyraSurface;
  readonly density: LyraDensity;
  readonly mode: LyraMode;
  readonly accent: LyraAccent;
  readonly accentName: LyraAccentName | null;
  readonly accentBackground: LyraAccentBackground;
  readonly overrides?: LyraThemeTokens;
  readonly surfaceOpacity: number;
  readonly resolvedMode: 'light' | 'dark' | null;
}`
  `LyraStyleScopeChoices {
  contrast?: LyraContrastPreference | undefined;
  motion?: LyraMotionPreference | undefined;
  shape?: LyraShapePresetName | null | undefined;
  elevation?: LyraElevationPresetName | null | undefined;
  typography?: LyraTypographyPresetName | 'automatic' | undefined;
  chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
  look?: LyraLookId | LyraLook | undefined;
  surface?: LyraSurface | undefined;
  density?: LyraDensity | undefined;
  mode?: 'light' | 'dark' | 'system' | undefined;
  accent?: StyleAccentInput | undefined;
  accentName?: LyraAccentName | null | undefined;
  accentBackground?: StyleModeColorInput | undefined;
  overrides?: StyleTokenInputs | undefined;
  surfaceOpacity?: number | undefined;
}`
  `parseLyraStyleRecord(value: unknown): Readonly<LyraStyle>`
  `resetLyraStyle(fields?: readonly LyraStyleField[]): Readonly<LyraStyle>`
  `setLyraStyle(choices: LyraStyleChoices, options?: Pick<LyraStyleStartOptions, 'themeColorMeta' | 'storage' | 'storageKey'>): Readonly<LyraStyle>`
  `selectLyraStyle(choices: LyraStyleChoices): Promise<Readonly<LyraStyle>>`
  `selectLyraStyleDefaults(fields?: readonly LyraStyleField[]): Promise<Readonly<LyraStyle>>`
  `selectLyraLook(look: LyraLookId): Promise<Readonly<LyraStyle>>`
  `startLyraStyle(options?: LyraStyleStartOptions): Readonly<LyraStyle>`

- **`vue-contracts`** — Vue's global component declarations by tag.
  `type Button = LyraVueGlobalComponents['lr-button']` resolves to `LyraButtonVueProps`,
  a constructor type for template checking. Its `$props` and `$emit` metadata exist only
  in the type system.

  `type LyraVueGlobalComponents = import('@aceshooting/lyra-ui/vue').LyraVueGlobalComponents`

  `type LyraVueGlobalComponentsEntry<Tag extends keyof LyraVueGlobalComponents> = LyraVueGlobalComponents[Tag]`

- **`components-agent-tools-background-runs-background-runs-contracts`** — `components/agent-tools/background-runs/background-runs.class.js`.
  `BackgroundRun {
  id: string;
  label: string;
  description?: string;
  status: BackgroundRunStatus;
}`

- **`components-agent-tools-change-review-change-review-contracts`** — `components/agent-tools/change-review/change-review.class.js`.
  `ChangeReviewFile {
  id: string;
  path: string;
  previousPath?: string;
  hunks: readonly ChangeReviewHunk[];
}`
  `ChangeReviewHunk {
  id: string;
  label?: string;
  before: string;
  after: string;
  decision?: ChangeReviewDecision;
}`

- **`components-agent-tools-connector-manager-connector-manager-contracts`** — `components/agent-tools/connector-manager/connector-manager.class.js`.
  `AgentConnector {
  id: string;
  name: string;
  description?: string;
  kind: AgentConnectorKind;
  status: AgentConnectorStatus;
  error?: string;
}`

- **`components-agent-tools-permission-rules-permission-rules-contracts`** — `components/agent-tools/permission-rules/permission-rules.class.js`.
  `PermissionRule {
  id: string;
  label: string;
  description?: string;
  scope: string;
  decision: PermissionRuleDecision;
}`

- **`components-agent-tools-tool-approval-dialog-tool-approval-dialog-contracts`** — `components/agent-tools/tool-approval-dialog/tool-approval-dialog.class.js`.
  `LyraToolApprovalDialogCloseDetail {
  reason: ToolApprovalDialogCloseReason;
}`

- **`components-agent-tools-tool-param-form-tool-param-types-contracts`** — `components/agent-tools/tool-param-form/tool-param-types.ts`, re-exported by `components/agent-tools/tool-param-form/tool-param-form.class.js`.
  String choices use either an `enum` of stored strings or titled `anyOf` entries in array items. Titles are already-localized caller data; `const` is the stored value. See the tool parameter form guide for the flat schema limits and validation behavior.

  `ToolParamEnumItems {
  readonly type?: 'string';
  readonly enum?: readonly string[];
  readonly anyOf?: readonly ToolParamEnumOption[];
}`
  `ToolParamEnumOption {
  readonly const: string;
  readonly title: string;
}`

- **`components-agent-tools-tool-result-dialog-tool-result-dialog-contracts`** — `components/agent-tools/tool-result-dialog/tool-result-dialog.class.js`.
  `LyraToolResultDialogCloseDetail {
  reason: ToolResultDialogCloseReason;
}`

- **`components-agent-tools-tool-select-dialog-tool-select-dialog-contracts`** — `components/agent-tools/tool-select-dialog/tool-select-dialog.class.js`.
  `LyraToolSelectDialogCloseDetail {
  reason: ToolSelectDialogCloseReason;
}`

- **`components-layout-command-palette-command-palette-contracts`** — `components/layout/command-palette/command-palette.class.js`.
  `LyraCommandPaletteCloseDetail {
  reason: LyraCommandPaletteCloseReason;
}`

- **`components-layout-responsive-panel-responsive-panel-contracts`** — `components/layout/responsive-panel/responsive-panel.class.js`.
  `LyraResponsivePanelCloseDetail {
  reason: LyraResponsivePanelCloseReason;
}`

- **`components-media-lightbox-lightbox-contracts`** — `components/media/lightbox/lightbox.class.js`.
  `LyraLightboxCloseDetail {
  reason: LyraLightboxCloseReason;
}`

- **`components-overlays-callout-callout-contracts`** — `components/overlays/callout/callout.class.js`.
  `LyraCalloutCloseDetail {
  reason: 'close-button';
}`

- **`components-overlays-dialog-dialog-contracts`** — `components/overlays/dialog/dialog.class.js`.
  `LyraDialogCloseDetail {
  reason: DialogCloseReason;
}`

- **`components-retrieval-research-progress-research-progress-contracts`** — `components/retrieval/research-progress/research-progress.class.js`.
  `ResearchStep {
  id: string;
  label: string;
  description?: string;
  status: ResearchStepStatus;
  sources?: number;
}`

- **`components-viewers-document-viewer-document-viewer-contracts`** — `components/viewers/document-viewer/document-viewer.class.js`.
  `LyraDocumentViewerCloseDetail {
  reason: DocumentViewerCloseReason;
}`

- **`theme-chart-palette-contracts`** — `theme/chart-palette.js`.
  The explicit mode chooses the fallback palette (default `lyra`). A scope resolves live chart tokens for SVG/canvas; `null` uses DOM-free palette data. Scale positions clamp to 0–1, non-finite values use zero, and 0.5 returns the middle stop. Sampling uses sRGB interpolation; DOM-free non-hex colors fall back to the nearest stop. Domain normalization remains caller-owned.

  `LyraChartPaletteOptions {
  readonly mode: LyraChartPaletteMode;
  readonly palette?: LyraChartPaletteName;
}`
  `resolveLyraChartPalette(scope: Element | null, options: LyraChartPaletteOptions): LyraChartPalette`
  `sampleLyraChartScale(scope: Element | null, scale: LyraChartScale, position: number): string`

- **`theme-look-css-contracts`** — `theme/look-css.js`.
  Serialize a validated look without DOM access or global registration. Install the returned CSS alongside `theme.css` in each relevant tree. Optional `modeAliases` enables `.light`/`.dark` below that look; explicit Lyra mode attributes take precedence.

  `lyraLookCss(input: LyraLook, options?: LyraLookCssOptions): string`
  `LyraLookCssOptions {
  readonly modeAliases?: boolean;
}`

- **`theme-options-charts-contracts`** — `theme/options/charts.js`.
  Choose `lyra`, `shadcn`, or `material` palettes in light/dark mode. Categorical colors identify series; three-stop sequential/diverging scales encode magnitude in labeled or bounded fills and are not foreground/text contrast guarantees. Token maps provide both modes. Series cues cycle through eight marker/dash combinations; finite indices are floored and clamped to zero, non-finite indices use zero. Pair cues with visible labels and accessible data.

  `getLyraChartPaletteTokens(name: LyraChartPaletteName): LyraThemeTokens`
  `getLyraChartSeriesCue(index: number): LyraChartSeriesCue`
  `LyraChartPalette {
  readonly categorical: readonly string[];
  readonly sequential: LyraChartScale;
  readonly diverging: LyraChartScale;
}`
  `LyraChartSeriesCue {
  readonly marker: LyraChartMarker;
  readonly dash: readonly number[];
}`

- **`theme-preferences-contracts`** — `theme/preferences.js`.
  Contrast accepts `system` or `more`; motion accepts `system` or `reduce`. Omitted fields inherit. Attribute serialization validates input and works during SSR. Applying preferences replaces the helper-owned scope values; omitted fields or `null` restore prior values while preserving intervening application writes. Reads return requested and effective values; SSR defaults are system requests with false effective flags. Persistence is application-owned.

  `applyLyraPreferences(scope: Element, preferences: LyraPreferences | null): void`
  `getLyraPreferences(scope?: Element): ResolvedLyraPreferences`
  `lyraPreferenceAttributes(preferences: LyraPreferences): Partial<Record<'data-lr-contrast' | 'data-lr-motion', string>>`
  `LyraPreferences {
  contrast?: LyraContrastPreference;
  motion?: LyraMotionPreference;
}`
  `ResolvedLyraPreferences {
  contrast: LyraContrastPreference;
  motion: LyraMotionPreference;
  increasedContrast: boolean;
  reducedMotion: boolean;
}`

- **`utilities-scoped-registry-loader-contracts`** — `utilities/scoped-registry-loader.js`.
  Optional catalog-driven loading of requested full tags and their registration dependencies into one native scope. Unknown tags or unsupported environments reject the promise. This does not register global tags or install peer integration bridges; supply optional peers separately. The explicit registry helper does not import this catalog.

  `loadScopedRegistry(tags: readonly string[], options?: {
    document?: Document | undefined;
}): Promise<LyraLoadedScopedRegistry>`
  `LyraLoadedScopedRegistry extends LyraScopedRegistry<LyraScopedDefinitions> {
  readonly registry: CustomElementRegistry;
  readonly creationScope: LyraScopedCreationScope;
  attachShadow(host: HTMLElement, options?: ShadowRootInit): ShadowRoot;
  define(name: string, constructor: LyraScopedAcceptedConstructor): void;
  createElement<Tag extends Extract<keyof HTMLElementTagNameMap, `lr-${string}`>>(name: Tag): LyraScopedElement<HTMLElementTagNameMap[Tag]>;
  createElement(name: string): LyraElement<any>;
}`
  A tag whose component types the program includes gives that element type; any other tag gives `LyraElement`.

- **`utilities-scoped-registry-contracts`** — `utilities/scoped-registry.js`.
  Native, document-bound isolation with class-only definitions. Unsupported/SSR environments report false from feature detection and throw on creation; no polyfill or global fallback is installed. Same-constructor definitions are idempotent; conflicts, unknown tags in your own templates, and cross-document usage fail; a library component renders without an `lr-*` element that the scope lacks and reports it with `console.error`. See [native scoped registry composition](imports-and-registration.md#optional-native-scoped-registries) for parser, Lit creation-scope, and shadow-root usage.

  `createScopedRegistry<Definitions extends Readonly<Record<string, LyraScopedAcceptedConstructor>>>(definitions: Definitions, options?: {
    document?: Document | undefined;
}): LyraScopedRegistry<Definitions>`
  `LyraScopedCreationScope {
  importNode<T extends Node>(node: T, deep?: boolean): T;
}`
  `LyraScopedRegistry<Definitions extends Readonly<Record<string, LyraScopedAcceptedConstructor>> = Readonly<Record<string, LyraScopedAcceptedConstructor>>> {
  readonly registry: CustomElementRegistry;
  readonly creationScope: LyraScopedCreationScope;
  createElement<Name extends keyof Definitions & string>(name: Name): LyraScopedElement<InstanceType<Definitions[Name]>>;
  createElement(name: string): LyraElement<any>;
  attachShadow(host: HTMLElement, options?: ShadowRootInit): ShadowRoot;
  define(name: string, constructor: LyraScopedAcceptedConstructor): void;
}`
  `LyraScopedElement<T> = T extends LyraElement<any> ? T : T & LyraElement<any>`
  `LyraScopedAcceptedConstructor = { new (): AcceptedInstance; readonly prototype: AcceptedInstance }`, where the
  instance is an `HTMLElement` with `locale`, `strings`, `requestUpdate` and `updateComplete` of `LyraElement`. A
  subclass that narrows a protected member is accepted.
  `supportsScopedRegistries(): boolean`

- **`framework-types-contracts`** — The opt-in, type-only component metadata map from
  `@aceshooting/lyra-ui/framework-types`. Its keys are the complete supported tag space, including
  registration aliases. The generated per-component references document individual members;
  indexed types retain the exact component-specific unions without copying them into application
  declarations. Importing these types does not register components or load framework wrappers.

  `LyraComponentTypeMap = import('@aceshooting/lyra-ui/framework-types').LyraComponentTypeMap`

  `LyraComponentTypeMapEntry<Tag extends keyof LyraComponentTypeMap> = LyraComponentTypeMap[Tag]`

  Each entry exposes these exact indexed contracts:

  - `LyraComponentTypeMap[Tag]['element']` — the component's concrete element class.
  - `LyraComponentTypeMap[Tag]['properties']` — optional property bindings, with manifest overrides
    for properties whose framework input differs from the class member type.
  - `LyraComponentTypeMap[Tag]['events']` — the component event map; components without events use
    an empty object.
  - `LyraComponentTypeMap[Tag]['eventNames']` — documented event-name literals, or `never`.
  - `LyraComponentTypeMap[Tag]['cssNames']` — supported CSS custom-property names, or `never`.
  - `LyraComponentTypeMap[Tag]['attributeAliases']` — optional native/dashed attribute bindings,
    each with its corresponding component property's value type.

  ```ts
  import type { LyraComponentTypeMap } from "@aceshooting/lyra-ui/framework-types";

  type Tag = keyof LyraComponentTypeMap;
  type ElementFor<T extends Tag> = LyraComponentTypeMap[T]["element"];
  type BindingsFor<T extends Tag> = LyraComponentTypeMap[T]["properties"];
  type ButtonBindings = BindingsFor<"lr-button">;
  type ButtonElement = ElementFor<"lr-button">;
  ```

Native `focus` and `blur` bridges preserve `FocusEvent.relatedTarget` and bubble across boundaries
once on command-palette, conversation-item, thread-list, message-feedback, known-date, table,
eval-dataset, prompt-studio, tool-approval-dialog, tool-param-form and tool-select-dialog.
Read native focus properties instead of custom `detail`. For value changes, use `lr-input`
and `lr-change` for typed `{ value }` details.
