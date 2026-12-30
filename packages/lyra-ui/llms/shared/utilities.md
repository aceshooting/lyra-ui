# Shared utilities

## Shared helpers: `utilities/`

Not custom elements — infrastructure the components compose, curated into a supported public
surface. Importable one module per helper, e.g.
`@aceshooting/lyra-ui/utilities/positioner.js` — the `.js` is required — or as a whole from the extensionless
`@aceshooting/lyra-ui/utilities`.

`@aceshooting/lyra-ui/internal/*` is not a published subpath. The helpers below are the supported
public utility surface and are covered by semver. Each subpath and the extensionless barrel use
explicit named exports, so an implementation helper added to `internal/` does not silently become
public:

```ts
// Public utility import
import { place } from "@aceshooting/lyra-ui/utilities/positioner.js";
```

If you were importing something from `internal/` that is not listed below, it was never a supported
entry point. After getting the user's explicit agreement, submit a capability request through the
feature-request API described in "When no component fits" so it can be promoted deliberately.

- **`LyraElement`** — the base class. `static styles = [tokens]`;
  subclasses prepend `LyraElement.styles` to their own `static styles`. Supplies `emit()` (see
  "Events"), the typed `addEventListener` overload (see "TypeScript"), `locale`/`strings` (see
  "Localization"), and protected `localize()` / `effectiveLocale` / `effectiveDirection`, all
  memoized once per update cycle. `LyraEmitOptions { cancelable?: boolean | undefined }` is the public options
  object accepted by `emit()`; set `cancelable` only for a real, branch-on-veto operation.
  A subclass declaring `protected static deprecatedAliases` must call
  `installDeprecatedAliases()` once in a static block. Import the installer from its granular
  `@aceshooting/lyra-ui/utilities/deprecated-aliases.js` route:

  ```ts
  import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
  import { installDeprecatedAliases } from '@aceshooting/lyra-ui/utilities/deprecated-aliases.js';

  class MyElement extends LyraElement {
    static { installDeprecatedAliases(); }
    protected static override deprecatedAliases = { oldName: 'newName' };
  }
  ```

  The installer adds alias synchronization to the base-class hooks; classes without alias tables
  do not need it.
- **`utilities-deprecated-aliases-contracts`** — The opt-in installer for a subclass's
  `deprecatedAliases` table. Call it once from a static block on that subclass; it installs
  property/attribute synchronization on the shared element hooks.
  `installDeprecatedAliases(): void`
  Import: `@aceshooting/lyra-ui/utilities/deprecated-aliases.js`.
- **`catalog` → `LyraCatalogEntry` and `LyraCatalog<T>`** — type-only shared vocabulary for model,
  voice, and future catalog-backed controls. Import it from
  `@aceshooting/lyra-ui/utilities/catalog.js`; both types are also available from the package root
  and the model-select/voice-picker granular entries. The exact contracts are `LyraCatalogEntry {
id: string; label: string }` and `LyraCatalog<T extends LyraCatalogEntry = LyraCatalogEntry> =
readonly string[] | readonly T[]`. A catalog is homogeneous: use string shorthand (the same
  string becomes both id and label) or typed object rows, never a mixed array. Readonly tuples and
  arrays are accepted, and object catalogs retain an extended row type such as
  `LyraModelCatalogEntry` or `LyraVoiceCatalogEntry`.
- **`anchor-target` → `LyraAnchorTarget` and `LyraAnchorTargetEventMap`** — type-only structural
  contracts for viewers that expose Lyra's shared document-anchor surface. Import them from
  `@aceshooting/lyra-ui/utilities/anchor-target.js` when a host, adapter, or external viewer needs
  to accept or implement `highlights`, `activeHighlightId`, `anchor`, `anchorKinds`, and
  `scrollToAnchor(target)` without importing the internal mixin. The event map types the shared
  `lr-highlight-activate`, `lr-text-select`, and `lr-anchor-result` listener vocabulary; a concrete
  viewer can support only the events it actually emits, as documented on that component.
  Every jump emits exactly one `lr-anchor-result`, and `scrollToAnchor()` resolves to its `found`.
  A jump that a search, a page change or another move ends reports `found: false`. A jump that a
  newer jump, a newly assigned `anchor`, a new source or a disconnect replaces resolves `false`
  without an event.
  The exact structural contract is `LyraAnchorTarget { highlights: readonly LyraHighlight[];
activeHighlightId: string | null; anchor: LyraAnchor | string | null; readonly anchorKinds:
readonly LyraAnchorKind[]; scrollToAnchor(target: LyraAnchor | string): Promise<boolean> }`.
  Assigning `highlights` synchronously creates a frozen array of copied, frozen highlight records;
  malformed records without a non-empty string `anchor.kind` are omitted, while each accepted
  record's otherwise-opaque `anchor` retains caller identity so reference-based anchor jumps still
  work.
- **`positioner` → `place(anchor, popup, options?): () => void`, `trackRect(target, onUpdate(rect)): () =>
void`, and `virtualAnchorFromRect()`** — thin wrapper over `@floating-ui/dom`'s
  `computePosition` + `autoUpdate`. Defaults to `strategy: 'fixed'` (matching the
  popup's own `position: fixed` CSS — otherwise it lands offset by the page scroll) and honors an
  explicit `strategy: 'absolute'` for a popup that scrolls with a positioned ancestor, middleware
  `offset(opts.offset ?? 4)`, `flip()`, `shift({ padding: 8 })`, default `placement: 'bottom-start'`.
  Returns a cleanup function that stops observation and queued updates — call it in `disconnectedCallback()`.
  For `place()`, element-resize notifications and ancestor or visual-viewport scrolling coalesce
  into the next animation frame; initial computation, viewport resizes and layout-shift updates
  begin immediately. Cleanup cancels a pending scroll or resize frame.
  `trackRect()` reports the target's initial viewport rect exactly once before returning, follows
  later layout/viewport changes, and returns the same cleanup shape.
  `virtualAnchorFromRect()` snapshots static `{ x, y, width?, height? }` values into a fixed rectangle
  behind the exported `VirtualAnchor` contract (build a new anchor when the point moves); `PlaceOptions` and its closed-set placement/sizing types are exported for typed wrappers.
  The structural result is `PlacementResult { placement: Placement; arrow?: { x?: number;
y?: number } }`, where `arrow`
  contains its resolved coordinates when supplied. `VirtualAnchor` exposes
  `getBoundingClientRect()` and optional `contextElement`; `virtualAnchorFromRect({ x, y, width?,
height?, contextElement? })` builds one. `PlaceOptions` exposes `placement`, `strategy`, `offset`,
  `skidding`, `boundary`, `flip`, `flipFallbackPlacements`, `flipFallbackStrategy`, `flipBoundary`,
  `flipPadding`, `shift`, `shiftCrossAxis`, `shiftBoundary`, `shiftPadding`, `padding`, `autoSize`,
  `autoSizeBoundary`, `autoSizePadding`, `sync`, `arrow`, `arrowPadding`, `hoverBridge`, and
  `onPlaced(result)`.
  `shiftCrossAxis` defaults to `false`: shifting normally preserves the chosen side of the
  anchor. Set it to `true` to also move along the placement direction and keep a popup inside its
  clipping boundary even when the anchor lies outside that boundary. This can overlap the anchor;
  it has no effect when `shift` is `false`.
  Exact authoring contracts are `VirtualAnchor { getBoundingClientRect(): DOMRect;
contextElement?: Element }`, `virtualAnchorFromRect(rect: { x: number; y: number;
width?: number | undefined; height?: number | undefined; contextElement?: Element | undefined }):
VirtualAnchor`, and `PlaceOptions { placement?:
Placement; strategy?: PlaceStrategy; offset?: number; skidding?: number; boundary?:
PlaceBoundary; flip?: boolean; flipFallbackPlacements?: Placement[]; flipFallbackStrategy?:
PlaceFlipFallbackStrategy; flipBoundary?: PlaceBoundary; flipPadding?: number; shift?: boolean;
shiftCrossAxis?: boolean;
shiftBoundary?: PlaceBoundary; shiftPadding?: number; padding?: number; autoSize?: PlaceAutoSize;
autoSizeBoundary?: PlaceBoundary; autoSizePadding?: number; sync?: PlaceSync; arrow?: HTMLElement;
arrowPadding?: number; hoverBridge?: HTMLElement; onPlaced?: (result: PlacementResult) => void }`.
  `place()` and `virtualAnchorFromRect()` throw `RangeError` before registering observers, invoking
  callbacks, or writing styles when coordinates/options are non-finite, dimensions or padding are
  negative; finite signed `offset`/`skidding` stay valid. If a previously valid live anchor later
  returns invalid geometry, positioning stops and rolls back without publishing partial state or a
  placement callback.
  Used by `lr-combobox`, `lr-select`, `lr-date-input`, `lr-export-button`, `lr-model-select`,
  `lr-mention-popover`, `lr-tool-call-chip`, `lr-citation-badge`, and `lr-menu`.
- **`prefix`** — `LYRA_PREFIX = 'lr'`; `tag(name)` → `` `lr-${name}` ``; `defineElement(name, ctor)`,
  an idempotent `customElements.define` that is safe if a module is evaluated twice.
  Exact callable contracts are `tag(name: string): string` and
  `defineElement(name: string, ctor: CustomElementConstructor): void`.
- **`a11y`** — `nextId(scope)`, a monotonic id generator (`nextId('combobox-list')` →
  `"lr-combobox-list-3"`); `srOnly`, a visually-hidden-but-AT-visible class. The callable contract
  is `nextId(scope: string): string`.
- **`icons`** — the shared inline-SVG set (`calendarIcon`, `chevronIcon`, `closeIcon`, `expandIcon`,
  `eyeIcon`, `eyeOffIcon`, `fileIcon`, `folderIcon`, `pauseIcon`, `pencilIcon`, `playIcon`, and `spinnerIcon`).
  One 24×24 viewBox per icon, rendered at `1em` so each inherits the
  caller's font size; none bakes in a direction — callers rotate the wrapping `part` via CSS.
  Each is a zero-argument template factory: `calendarIcon(): SVGTemplateResult`,
  `chevronIcon(): SVGTemplateResult`, `closeIcon(): SVGTemplateResult`,
  `expandIcon(): SVGTemplateResult`, `eyeIcon(): SVGTemplateResult`,
  `eyeOffIcon(): SVGTemplateResult`, `fileIcon(): SVGTemplateResult`,
  `folderIcon(): SVGTemplateResult`, `pauseIcon(): SVGTemplateResult`,
  `pencilIcon(): SVGTemplateResult`, `playIcon(): SVGTemplateResult`, and `spinnerIcon(): SVGTemplateResult`.
- **`scroll-lock` → `lockScroll(doc = document): () => void`** — ref-counted
  page scroll lock (used by `lr-widget`'s fullscreen mode); safe to acquire/release concurrently,
  restores the original `overflow` only when the last lock releases. It sets `overflow: hidden` on
  `doc.body` when the root element leaves its own overflow `visible` and no scrollbar width has to be
  compensated for, and on `doc.documentElement` otherwise.
- **`form-summary` → `collectFormErrors(form)`, `focusFormError(entry)`, and
  `FormErrorSummaryController`** — collects invalid native and form-associated `lr-*` controls from
  an `HTMLFormElement` in document order (cross-realm and DOM-clobbering safe), pairs each with its
  accessible label and `validationMessage`, and focuses the control (scrolling it into view while
  honoring `prefers-reduced-motion`). `DEFAULT_FORM_SUMMARY_MAX_CONTROLS` (`10_000`) bounds each
  scan. `FormErrorSummaryController(form, options?)` observes `invalid`/`lr-invalid` and clears
  resolved controls on `input`/`lr-input`/`change`/`lr-change`/`reset` (`connected`, `errors`,
  `count`, `hasErrors`, `connect()`, `disconnect()`, `collect()`, `clear()`, and
  `focusError(target?, options?)`). After a reset, `onChange` runs when no listener can cancel the reset
  any more: in a microtask after `form.reset()`, in a task after a click on a reset button. Reading
  `errors` after `form.reset()` is up to date at once. Import from `@aceshooting/lyra-ui/utilities/form-summary.js`.
  Exact contracts are `FormErrorSummaryEntry { readonly element: HTMLElement; readonly name:
string; readonly label: string; readonly message: string }`, `CollectFormErrorsOptions {
readonly maxControls?: number | undefined }`, `FocusFormErrorOptions { readonly scroll?: boolean |
undefined; readonly block?: ScrollLogicalPosition | undefined; readonly behavior?: ScrollBehavior |
undefined; readonly preventScroll?: boolean | undefined }`, `FormErrorSummaryControllerOptions {
readonly onChange?: ((errors: readonly FormErrorSummaryEntry[]) => void) | undefined; readonly
suppressNativeValidation?: boolean | undefined; readonly maxControls?: number | undefined }`,
  `collectFormErrors(form: HTMLFormElement, options?: CollectFormErrorsOptions): readonly
FormErrorSummaryEntry[]`, and `focusFormError(target: FormErrorSummaryEntry | HTMLElement | null |
undefined, options?: FocusFormErrorOptions): boolean`.
- **`data-preparation` → `prepareLyraSeriesData()`, `countPreparedSeriesEntries()`,
  `prepareLyraCategoryData()`, `prepareLyraHistogram()`, `prepareLyraWordCloud()`, and
  `prepareLyraWaveform()`** — chunked, extrema-preserving overview preparation for large datasets.
  Pass `maxTotalEntries` to `prepareLyraSeriesData()` to cap combined sample and interior
  `breakBefore` gap-separator entries. `<lr-lite-chart max-records>` reserves two of its entries for
  an exact point and admits at most 8,999 samples, so pass `maxTotalEntries: maxRecords - 2` and
  verify that `countPreparedSeriesEntries()` returns no more: every series keeps at least its two
  endpoints, which can exceed a very small cap. The count includes line-gap separators, which a bar
  chart does not need. The lowest and highest sample of a series stay while the cap has room. Import from
  `@aceshooting/lyra-ui/utilities/data-preparation.js`.
- **`form-associated` → `FormAssociated(Base)`**, plus `attachInternalsSafely()` and
  `createFallbackInternals()` — the mixin documented under "Form association" above, exposed so an
  application can build its **own** form-associated control alongside Lyra's and have it
  participate in a form, restore on reset, and report validity the same way every `lr-` control
  does. Reach for it instead of hand-rolling `attachInternals()` when a bespoke control has to sit
  in the same `<form>` as these. `attachInternalsSafely()` inspects own and inherited data
  descriptors without reading accessors, calls an eligible implementation once, and returns the
  fallback internals for a missing, accessor-backed, non-callable, or throwing capability.
  The free-function signatures are `attachInternalsSafely(host)`,
  `createStringArrayFormDataState(name, values)`, `readStringArrayFormDataState(state)`, and
  `FormAssociated(Base, valueAdapter?)`. For a non-string value, pass a typed
  `FormValueAdapter<T>` as that `valueAdapter`;
  `FormSubmissionValue`, `createStringArrayFormDataState()`,
  `readStringArrayFormDataState()`, `isEmptyFormValue()`, and `stringFormValueAdapter` are the
  retained adapter-building seams. Form-owner mutation, validity barring, anchor installation, and
  other mixin implementation helpers are deliberately not exported.
  `FormValueAdapter<T>` has readonly `empty`, required `toFormValue(value)`, and optional
  `toFormState(value)`, `isEmpty(value)`, `fromAttribute(attribute)`, `toAttribute(value)`, and
  `fromFormState(state)`. `FormAssociatedInterface<T>` exposes `internals`; the `name` getter/setter
  (`next`); the `value` getter/setter (`next`); `defaultValue`; `customError`; `disabled`; `required`; readonly
  `effectiveDisabled`; the `form` getter/setter (`owner`); readonly `labels`, `validity`,
  `validationMessage`, and `willValidate`; `setFormValue(next)`; `getForm()`; `checkValidity()`;
  `reportValidity()`; `setCustomValidity(message)`; `resetValidity()`; `formResetCallback()`;
  `formDisabledCallback(disabled)`; and
  `formStateRestoreCallback(state, reason)`.
  Writing `null` to `defaultValue` removes its markup value and resets the default to the adapter's
  empty value; reading it still returns `TValue`. This does not overwrite a dirty live value.
  The exact callable signatures are `attachInternalsSafely(host: HTMLElement): ElementInternals`,
  `createFallbackInternals(): ElementInternals`, `createStringArrayFormDataState(name: string,
values: readonly string[]): FormData`, `readStringArrayFormDataState(state: string | File |
FormData | null): string[]`, `isEmptyFormValue(value: unknown): boolean`, and
  `FormAssociated<T extends Constructor<LitElement>, TValue = string, TName extends string | null = string>(Base: T, valueAdapter?:
FormValueAdapter<TValue>): T & Constructor<FormAssociatedInterface<TValue, TName> &
FormAssociatedSubclassInterface<TValue>>`.
  The exact adapter records are `FormValueAdapter<TValue> { readonly empty: TValue;
toFormValue(value: TValue): FormSubmissionValue; toFormState?(value: TValue):
FormSubmissionValue; isEmpty?(value: TValue): boolean; fromAttribute?(attribute: string): TValue;
toAttribute?(value: TValue): string | null; fromFormState?(state: FormSubmissionValue): TValue }`
  and the member groups `FormAssociatedCoreInterface<TName extends string | null> { get name(): TName; set
name(next: string | null); get customError(): string | null; set customError(next: string | null);
get disabled(): boolean; set disabled(next: boolean); get effectiveDisabled(): boolean; get form():
HTMLFormElement | null; set form(owner: FormOwnerValue); readonly labels: NodeList; readonly
validity: ValidityState; readonly validationMessage: string; readonly willValidate: boolean;
getForm(): HTMLFormElement | null; checkValidity(): boolean; reportValidity(): boolean;
setCustomValidity(message: string): void; resetValidity(): void; formResetCallback(): void;
formDisabledCallback(disabled: boolean): void; formStateRestoreCallback(state: FormSubmissionValue,
reason: 'autocomplete' | 'restore'): void }`,
  `FormAssociatedValueMember<TValue> { get value(): TValue; set value(next: TValue | null) }`,
  `FormAssociatedDefaultValueMember<TValue> { get defaultValue(): TValue; set defaultValue(next: TValue | null) }` and
  `FormAssociatedRequiredMember { get required(): boolean; set required(next: boolean) }`. They make up
  `FormAssociatedInterface<TValue = string, TName extends string | null = string> { internals: ElementInternals; get name(): TName; set
name(next: string | null); get value(): TValue; set value(next: TValue | null); get defaultValue(): TValue;
set defaultValue(next: TValue | null); get customError(): string | null; set customError(next: string | null);
get disabled(): boolean; set disabled(next: boolean); get required(): boolean; set required(next: boolean); get effectiveDisabled(): boolean; get form():
HTMLFormElement | null; set form(owner: FormOwnerValue); readonly labels: NodeList; readonly
validity: ValidityState; readonly validationMessage: string; readonly willValidate: boolean;
setFormValue(next: TValue): void; getForm(): HTMLFormElement | null; checkValidity(): boolean;
reportValidity(): boolean; setCustomValidity(message: string): void; resetValidity(): void;
formResetCallback(): void; formDisabledCallback(disabled: boolean): void;
formStateRestoreCallback(state: FormSubmissionValue, reason:
'autocomplete' | 'restore'): void }`. The exported subclass seam is
  `FormAssociatedSubclassInterface<TValue> { protected captureLiveValueCheckpoint(): { readonly
value: TValue; readonly dirty: boolean }; protected restoreLiveValueCheckpoint(checkpoint: {
readonly value: TValue; readonly dirty: boolean }): void; protected commitFormValue(value: TValue):
void; protected isMissingValue(): boolean; protected get hasInteracted(): boolean; protected
setInteracted(next: boolean): void; protected interactionChanged(): void; protected
publishCustomStates(): void }`. `hasInteracted` gates the `user-*` states, `setInteracted()`
  records or clears it, `interactionChanged()` is the hook a subclass that renders from the flag
  overrides, and an override of `publishCustomStates()` calls `super`.
  This utility does not export the checkbox-, switch- and radio-shaped variant Lyra's own toggles
  use: there the string `value` (default `'on'`) is submitted only while `checked`, `checked` has
  native dirty/default semantics, reset and state restore round-trip it, and `required` means
  "must be checked". Its type, `CheckedFormAssociatedInterface { checked: boolean; get
defaultChecked(): boolean; set defaultChecked(next: boolean) }`, is exported from the package
  root for typing those controls.
- **`group-by-recency` → `groupByRecency(items, options?)`** — buckets dated items into
  Today / Yesterday / Previous 7 Days / Older, on **local calendar-day boundaries** ("yesterday" is
  the previous calendar date, not 24–48 hours ago). Plain data in, plain data out — no DOM.
  `getTimestamp` extracts the date (default: the item _is_ a `Date`; a returned number is epoch
  **milliseconds**), `now` fixes the reference instant for deterministic tests or an "as of" report,
  and `labels` overrides any of the four English defaults — the strings are yours, so localize them
  through your own catalog. Empty buckets are omitted, order within a bucket is the input's, a
  future timestamp lands in Today and an unparseable one in Older. Exposed because an application
  rendering its own list beside `lr-thread-list` needs bucketing that agrees with the component's;
  reimplementing "this week" is how two lists on one page start disagreeing about what day it is.
  The typed records are `RecencyLabels { today?; yesterday?; previousWeek?; older? }`,
  `GroupByRecencyOptions<T> { getTimestamp?(item); now?; labels? }`, and
  `RecencyBucket<T> { label; items }`.
  The callable signature is `groupByRecency<T>(items: T[], options?:
GroupByRecencyOptions<T>): RecencyBucket<T>[]`.
- **`allDefined({ match?, additionalElements?, root?, timeout? })`** — options form of the helper
  below. Without `match` it waits like the root form; with `match` it waits for every undefined
  element under `root` (default `document`) whose lowercase tag the function accepts.
  `additionalElements` (a tag or tags) names elements that may not be on the page yet. After
  `timeout` ms (default `2000`, `Infinity` disables it) it logs a console warning listing the tags
  still undefined and resolves anyway. A negative or `NaN` timeout throws `RangeError`. The
  `(root, options)` form never times out.
- **`form` → `serialize(form): Record<string, FormDataEntryValue | FormDataEntryValue[]>`** — a
  form's successful controls as a plain object; a name that occurs more than once becomes an array
  in document order (`serializeFormData(formData: FormData): Record<string, FormDataEntryValue |
  FormDataEntryValue[]>` is the same fold over any `FormData`). The result
  has a `null` prototype, so a field named `__proto__` is just a key.
- **`defined` → `allDefined(root?, options?): Promise<void>`** — iteratively waits for every
  currently rendered, inventory-known Lyra tag below a `Document`, `DocumentFragment`/open
  `ShadowRoot`, or `Element` to be defined in its owning/scoped registry. It also waits for each
  available `updateComplete`, then repeats so tags created by that first render are included. Open
  shadow roots are traversed without recursive calls; unknown `lr-*` names are ignored instead of
  hanging. `AllDefinedOptions` bounds the complete operation with `maxElements` (default `10_000`),
  `maxRoots` (`2_000`), `maxDepth` (`256`), `maxWork` (`100_000`), and `maxPasses` (`100`). Invalid
  limits throw `RangeError`; exceeding a limit rejects instead of resolving with a partial
  readiness result. Consumer-owned elements with throwing registry or update-completion accessors
  are treated as unavailable while valid siblings continue. With no browser document or registry
  it resolves immediately. It **does not import or define components**: pair it with explicit
  registration imports, `discover()`, or
  `start()` when bootstrap/tests need a readiness barrier.
  The exact options record is `AllDefinedOptions { readonly maxPasses?: number; readonly
maxElements?: number; readonly maxRoots?: number; readonly maxDepth?: number; readonly maxWork?:
number }`.
  The options form takes `AllDefinedWaitOptions { readonly match?: (tagName: string) => boolean;
  readonly additionalElements?: string | readonly string[]; readonly root?: LyraDefinitionRoot;
  readonly timeout?: number }`.
- **`adopted-styles`** exposes `adoptStyles(root: Document | ShadowRoot, cssText: string): boolean`
  for constructing and sharing a stylesheet in the target document.
- **`style-map`** exposes the CSSOM-backed `styleMap` Lit directive. Its declarations use
  `StyleInfo { [name: string]: string | number | undefined | null }`.

- **`css-length` → `resolveCssLength(value, options?)`** — resolves finite numbers and CSS
  `px`/`rem`/`em`/`%`/`vw`/`vh` lengths to pixels without allocating DOM. Supply `host` for live
  font and owner-realm context, `percentBase` for percentages, and an optional `viewportBasis` for
  deterministic viewport-unit resolution: either a `Window` or `{ inlineSize, blockSize }`.
  Unsupported expressions and unavailable context return `undefined`; range policy remains the
  caller's responsibility.
  Its exact signatures are `resolveCssLength(value: number | string | undefined, options?:
ResolveCssLengthOptions): number | undefined` and `ResolveCssLengthOptions { readonly host?:
Element; readonly percentBase?: number; readonly viewportBasis?: Window | Readonly<{
inlineSize: number; blockSize: number }> }`.
- **`event-target`** exposes
  `getLyraEventTarget<Class extends abstract new () => HTMLElement>(event: Event, elementClass: Class): InstanceType<Class> | null`.
  Pass the component class to read its typed properties from a native or prefixed event.
  The helper returns the listener-visible target when it matches that class.
- **`plain-click` → `isPlainPrimaryClick(event)`** — true only for an unhandled primary-button
  click with no Ctrl, Meta, Shift or Alt key: the clicks a single-page application routes on the
  client, leaving new-tab, download and already-handled clicks to the browser. Side-effect free; see
  the client-side routing recipe in the forms and accessibility guide.
  Its exact signatures are `isPlainPrimaryClick(event: LyraPlainClickInput): boolean` and
  `LyraPlainClickInput = Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'>`.
- **`follow-tail` → `FollowTailController`** — a Lit reactive controller for a scroller that shows
  its newest entry until the reader scrolls up, as `lr-activity-feed` and `lr-thinking-panel` do.
  Construct it with the host and `{ scroller(): HTMLElement | null; shouldFollow?(): boolean; nearPx?: number }`.
  In your scroll listener read `atTail` (within `nearPx`, 48 by default, of the end) to decide whether
  to keep following; after new entries call `scrollToTail()`, or `scheduleScrollToTail()` for at most one jump per frame.
  `pending` tells whether such a jump waits and `cancel()` drops it.
- **`element-from-point` → `deepElementFromPoint(x, y, options?)`, `composedParentElement(element)`**
  — the deepest element painted at a viewport point, found through open shadow roots and slots
  (`document.elementFromPoint()` stops at the outermost shadow host), with `exclude` making
  overlays and their composed subtrees transparent; and one step up the composed tree (assigned
  slot, else parent, else shadow host). `lr-element-picker` is built on them; see the utility
  family reference. Their exact signatures are
  `deepElementFromPoint(x: number, y: number, options?: LyraDeepElementFromPointOptions): Element | null`,
  `composedParentElement(element: Element): Element | null`,
  `LyraDeepElementFromPointOptions { readonly exclude?: LyraDeepHitExclude | undefined; readonly root?: DocumentOrShadowRoot | undefined }`
  and `LyraDeepHitExclude = Iterable<Element | null | undefined> | ((element: Element) => boolean)`.
- **`format` → `formatNumber(value, locale?, options?)`, `formatDate(value, locale?, options?)`,
  `formatDuration(seconds, locale?, options?)`, `formatRelativeTime(value, locale?, options?)`, and `formatBytes(value, locale?, options?)`** —
  pure, string-returning wrappers over the same memoized `Intl` formatter cache and locale
  resolution `<lr-format-number>`, `<lr-format-date>`, `<lr-relative-time>`, and `<lr-format-bytes>`
  render through. Reach for these when you need a formatted **string** rather than a rendered
  element: interpolating into a message template, populating a text-only property on another
  component (a stat tile's value, a chart tick label, a badge's cost text), building a search
  predicate, or composing an accessibility announcement.
  An omitted `locale` (or the explicit `'auto'` sentinel) on each formatter resolves to the page's
  active `setLyraLocale()` locale, exactly like a rendered `<lr-*>` component with no closer
  `locale`/`lang` override — not a hardcoded `'en'`. It falls back to `'en'` only once no active
  locale has ever been set, so an app that never calls `setLyraLocale()` sees no change. An
  explicit BCP-47 tag always stays authoritative over the active locale.
  `formatDuration(seconds, locale?, { style, largestUnit, smallestUnit, maxUnits })` formats elapsed
  seconds with localized day, hour, minute and second units. Choose `long`, `short` (default), or
  `narrow`. The range defaults to `day` through `second`. Larger units roll into `largestUnit`.
  Smaller units and units beyond `maxUnits` truncate toward zero. `maxUnits` counts nonzero units
  and defaults to four. A result below the selected precision displays zero in the smallest unit.
  Non-finite values return `undefined`. `formatBytes(value, locale, { per: 'second' })` formats a throughput rate;
  `minute` and `hour` are also supported. Supply the quantity measured per the selected interval.

  `formatScaledUnit(value, { unit, locale?, minPrefix?, maxPrefix?, unitSeparator?, ...digits })`
  from `@aceshooting/lyra-ui/utilities/format.js` (or the `@aceshooting/lyra-ui/utilities` barrel)
  formats custom unit symbols such as Wh and var.
  Inputs accept a number, bigint, or decimal string. The helper keeps exact decimal digits during
  scaling and returns `undefined` for invalid input, blank units, or invalid prefix bounds.
  Pass `{ minorUnits: 2 }` to `formatNumber()` to format integer cents as major units. The scale must be a nonnegative safe integer. Invalid scaled inputs produce the locale’s NaN text. Integer strings and integral scaled amounts retain the bigint range. Fractional amounts follow the native `Intl.NumberFormat` decimal-string exponent range and display precision.
  `formatNumber()` and `formatBytes()` accept a `bigint` or a decimal/integer string, not just a
  `number`, for exact-precision input (large ids, monetary amounts, exact byte counts) — a plain
  `number` is a float64 and cannot exactly represent an integer beyond `Number.MAX_SAFE_INTEGER` or
  most decimal fractions. `formatBytes()` selects the unit from the numeric approximation. With an
  integer unit step, it computes the displayed amount using exact `bigint` division and rounds to
  the requested display precision. Fractional steps use numeric scaling. `formatDate()` and `formatRelativeTime()` accept the same
  date sources as `<lr-format-date>`/`<lr-relative-time>`'s `date` property (an ISO/date string,
  epoch milliseconds, or a `Date`) and return `undefined` for an unresolvable source instead of
  throwing; `formatBytes()` likewise returns `undefined` for a non-finite or unparseable `value`.
  `formatNumber()` and invalid `options` on any of the four throw the same error
  `Intl.NumberFormat`/`Intl.DateTimeFormat`/`Intl.RelativeTimeFormat`'s own constructor would.
  `formatRelativeTime()`'s `options.unit` accepts an explicit unit or `'auto'` (default) to pick
  the largest unit the magnitude clears, matching `<lr-relative-time unit="auto">`'s heuristic;
  `options.now` fixes the reference instant for a deterministic test or an "as of" report. It is a
  one-shot computation — pair it with your own timer, or use `<lr-relative-time sync>`, for text
  that must stay current while displayed.
  The exact signatures are `formatNumber(value: number | bigint | string, locale?: string,
options?: LyraFormatNumberOptions): string`, `formatDate(value: string | number | Date, locale?:
string, options?: Intl.DateTimeFormatOptions): string | undefined`,
  `formatRelativeTime(value: string | number | Date, locale?: string,
options?: LyraFormatRelativeTimeOptions): string | undefined`, and `formatBytes(value: number |
bigint | string, locale?: string, options?: LyraFormatBytesOptions): string | undefined`.
  `LyraFormatNumberOptions { readonly minorUnits?: number | undefined }` extends `Intl.NumberFormatOptions`.
  `LyraFormatRelativeTimeOptions { readonly unit?: LyraRelativeTimeUnit | 'auto'; readonly format?:
LyraFormatDisplay; readonly numeric?: LyraRelativeTimeNumeric; readonly now?: number }` and
  `LyraFormatBytesOptions { readonly unit?: LyraFormatBytesUnit; readonly display?:
LyraFormatDisplay; readonly unitStep?: number; readonly decimals?: number; readonly per?: LyraFormatBytesPer;
readonly unitNames?: LyraFormatBytesUnitNames }`. Choose `unitNames: 'iec'` for binary scaling and IEC unit symbols.
  The scaled-unit helper takes `formatScaledUnit(value: LyraFormattableNumber, options: LyraScaledUnitOptions): string | undefined`.
  `LyraSiPrefix = '' | 'k' | 'M' | 'G' | 'T'` limits the decimal prefix.
  `LyraScaledUnitOptions {
    readonly unit: string;
    readonly locale?: string | undefined;
    readonly minPrefix?: LyraSiPrefix | undefined;
    readonly maxPrefix?: LyraSiPrefix | undefined;
    readonly unitSeparator?: string | undefined;
    minimumIntegerDigits?: number;
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
    minimumSignificantDigits?: number;
    maximumSignificantDigits?: number;
    useGrouping?: Intl.NumberFormatOptions['useGrouping'];
    signDisplay?: Intl.NumberFormatOptions['signDisplay'];
  }`
  The elapsed-time helper takes `formatDuration(seconds: number, locale?: string, options?: LyraFormatDurationOptions): string | undefined`.
  Its options are `LyraFormatDurationOptions { readonly style?: LyraFormatDisplay; readonly largestUnit?: LyraDurationUnit; readonly smallestUnit?: LyraDurationUnit; readonly maxUnits?: number }`.

  ```ts
  import { formatBytes, formatRelativeTime } from "@aceshooting/lyra-ui/utilities/format.js";

  const size = formatBytes(12_345_678_901_234_567_890n, "en-US"); // exact, no float rounding
  const updated = formatRelativeTime(item.updatedAt, "en-US"); // "3 days ago"
  ```
- **`layered-layout` → `layeredLayout()`** — the deterministic, dependency-free layered-DAG
  ("Sugiyama-lite") layout `lr-flow-canvas` draws with: cycle handling, longest-path layering,
  barycenter crossing reduction, and coordinates assigned along the block axis so the result is
  RTL-neutral. `fixedPositions` entries keep their given coordinates: their combined inline extent
  is reserved before computed boxes, and a fixed layer's block extent advances every later layer,
  so fixed and computed boxes retain `gapX`/`gapY` separation without moving the anchors. Two
  conflicting caller-fixed boxes are deliberately kept verbatim. Node dimensions, gaps, and fixed
  coordinates must be finite, non-negative values no greater than `Number.MAX_SAFE_INTEGER`; bad
  geometry throws `RangeError` before graph traversal. Traversal is iterative, and
  `maxVirtualWaypoints` sets the nonnegative integer routing budget (default 10,000; invalid values
  use the default, negative values clamp to zero, and fractions truncate). The returned
  `LayeredLayoutResult` contains readonly `positions`, `virtualWaypointCount`, and `truncated`;
  when truncated, long edges influence ordering through their real endpoints instead of allocating
  every intermediate layer. Positions are raw box centers; the first computed layer starts at
  `y = 0`, so its centers are offset by half that layer's height. Centering the drawing in your own
  canvas is yours.
  Its exact data contracts are `LayeredLayoutNode { id; width; height }`,
  `LayeredLayoutEdge { source; target }`, `LayeredLayoutOptions { fixedPositions?:
ReadonlyMap<string, Readonly<{ x: number; y: number }>>; gapX?: number; gapY?: number;
maxVirtualWaypoints?: number }`, and `LayeredLayoutResult { readonly positions:
ReadonlyMap<string, Readonly<{ x: number; y: number }>>; readonly truncated: boolean; readonly
virtualWaypointCount: number }`. The callable contract is `layeredLayout(input: { nodes: readonly
LayeredLayoutNode[]; edges: readonly LayeredLayoutEdge[]; options?: LayeredLayoutOptions | undefined }):
LayeredLayoutResult`. Call `layeredLayout(input)` with `input.nodes`, `input.edges`, and
  optional `input.options`; the result's `positions` map contains readonly `{ x, y }` coordinates.
- **`animation-registry` → `setDefaultAnimation(animationName, animation)`,
  `setAnimation(element, animationName, animation)`, and
  `getAnimation(element, animationName, options?)`** — public
  motion overrides in native Web Animations API vocabulary. Resolution is per-element first,
  page-wide default second, then the component's token-derived fallback. `rtlKeyframes` supplies a
  logical-direction alternative; `getAnimation()` infers computed direction unless `options.dir`
  is explicit. Passing `null` disables visible motion without skipping the owning component's
  events or promise lifecycle. Each setter returns an idempotent cleanup that restores the previous
  stacked registration; element registrations live in a `WeakMap`, so neither the registry nor a
  retained cleanup keeps a detached element alive. Each registration takes a bounded shallow
  frozen snapshot of its readonly keyframe arrays, keyframe records, and options, so later caller
  mutation cannot alter another component's motion; `getAnimation()` returns a fresh readonly
  frozen snapshot. Each logical direction retains at most 512 keyframes, a keyframe may carry at
  most 256 enumerable own fields, and the options record may carry at most 64. An oversized or
  getter-throwing JavaScript record is retained as an inert override: resolution uses the caller's
  valid bounded fallback, or the zero-duration disabled result when no valid fallback exists.
  Reduced motion is respected by default by
  flattening delay/duration/end-delay to zero and iterations to one while preserving the resolved
  end frame; only a caller with a stronger policy should pass `respectReducedMotion: false`.
  The exact records are `LyraElementAnimation { readonly keyframes: readonly Readonly<Keyframe>[];
readonly rtlKeyframes?: readonly Readonly<Keyframe>[]; readonly options?:
Readonly<KeyframeAnimationOptions> }`, `LyraResolvedElementAnimation { readonly keyframes:
readonly Readonly<Keyframe>[]; readonly options: Readonly<KeyframeAnimationOptions> }`, and
  `LyraGetAnimationOptions { readonly dir?: 'ltr' | 'rtl'; readonly fallback?:
LyraElementAnimation | null; readonly respectReducedMotion?: boolean }`. The callable contracts are
  `setDefaultAnimation(animationName: string, animation: LyraElementAnimation | null):
LyraAnimationCleanup`, `setAnimation(element: Element, animationName: string, animation:
LyraElementAnimation | null): LyraAnimationCleanup`, and `getAnimation(element: Element,
animationName: string, options?: LyraGetAnimationOptions): LyraResolvedElementAnimation`.

  ```ts
  import {
    setAnimation,
    type LyraElementAnimation,
  } from "@aceshooting/lyra-ui/utilities/animation-registry.js";

  const dialog = document.querySelector("lr-dialog");
  const enter: LyraElementAnimation = {
    keyframes: [{ opacity: 0 }, { opacity: 1 }],
    options: { duration: 180 },
  };
  const release = setAnimation(dialog, "dialog.show", enter);
  // release() restores the previous registration.
  ```

- **`FocusReturnTarget`** — type-only export from `@aceshooting/lyra-ui` for the
  `returnFocusTo` property and options of dialog, drawer, popover and tooltip. Supply an
  `HTMLElement` or a callback returning `HTMLElement | null | undefined`. The overlay calls the
  callback when returning focus, so it can find a replacement element.

- **`overlay-manager` → `activateOverlay(options): OverlayHandle` and
  `suspendLyraModalsFor(externalModal): () => void`** — per-`Document` coordination used by Lyra's
  modal and focus-returning overlay surfaces, including dialogs/drawers, Page/app navigation,
  command/tool surfaces, lightbox/tour, and responsive/floating/fullscreen panels. Components and
  utility imports must use [one application-owned runtime per document](./imports-and-registration.md#one-runtime-per-document),
  including lazy chunks; equal versions do not make separate package copies coordinate.
  In development builds, `[lr-runtime-duplicate]` detects unsupported split-runtime use without merging its state.
  All entries in the supported runtime share
  one topmost stack: only the top entry handles Escape, Tab
  trapping, and backdrop dismissal. Content outside the active modal's composed path is inert,
  including lower overlays and page content added while it is open. Focus traversal crosses slots
  and open shadow roots; activation preserves focus already inside but pulls outside focus in, and
  closing restores the still-connected opener. Nested closes restore into the surviving overlay
  before returning to the original trigger. `OverlayActivationOptions.lockScroll` gives the manager
  document-scoped, ref-counted ownership of scroll locking for the entry's registered lifetime; it
  releases that ownership during disconnect or rendered suspension. `suspendWhenUnrendered` defaults
  to `false`. When enabled, an active entry whose resolved panel generates no CSS layout box —
  including because `display: none` is set on the host or an ancestor — releases inerting,
  focus-trap/stack ownership, and manager-owned scroll lock without changing the component's logical
  open state. It resumes in its original stack order when rendered again.
  `deactivate`'s `deferScrollLockRelease` option (default `false`) skips releasing the entry's
  scroll lock as part of deactivation and instead returns the release function, so a component with
  a visible exit animation can hold the lock until that animation actually finishes rather than the
  instant it starts closing; it is ignored (returns `undefined`) when the entry never requested
  `lockScroll`. `scrollbarWidth` optionally passes the document's scrollbar width in pixels
  (`innerWidth` minus the root element's `clientWidth`) when the caller already read it in the same
  task, which saves a layout on the first lock.
  `OverlayActivationOptions` exposes `host`, `panel`, optional `modalRoot`, `auxiliaryRoots`, `modal`, `lockScroll`, `scrollbarWidth`,
  `suspendWhenUnrendered`, `onEscape`, `onBackdrop`, `preferredInitialFocus`,
  `beforeInitialFocus`, `restoreFocusTo`, `trapFocus`, `onTab`, and `deferredReturn` (resolved after
  the synchronous focus return of a restoring close: a deferred pass for a target the host only
  re-shows afterward, or `undefined` to skip it; every activation and deactivation abandons a pass
  still pending for the host). `OverlayHandle` exposes
  `focusInitial()`, `focusAutofocus()`, `updateRestoreFocusTo(target)`,
  `deactivate({ restoreFocus?, deferScrollLockRelease? }?)`, `suspend()`, `resume()`, `isTopmost()`,
  `isActive()`, and `dismissBackdrop()`; the deactivate argument is the exported
  `OverlayDeactivateOptions` record, and its return value is the deferred scroll-lock release
  function (or `undefined`).
  `deactivate({ restoreFocus: false })` on the topmost entry hands focus to the overlay now on top
  only when the closing panel held focus or that overlay traps focus (a modal); focus that sat
  elsewhere, such as a field the user moved to while a hover panel was open, stays put.
  `auxiliaryRoots` resolves additional component-owned roots to include in a modal's interactive
  allowance and focus traversal; initial focus still targets the primary panel.
  `preferredInitialFocus()` returns the element that gets the first focus.
  Exact records are `OverlayActivationOptions { host: HTMLElement; panel: () => HTMLElement |
null; modalRoot?: (() => HTMLElement | null) | undefined; auxiliaryRoots?: (() => readonly HTMLElement[]) | undefined; onEscape: () => void; onBackdrop?: (() => void) | undefined;
preferredInitialFocus?: (() => HTMLElement | null) | undefined; beforeInitialFocus?: (() => boolean) | undefined;
restoreFocusTo?: OverlayRestoreFocusTarget | undefined; modal?: boolean | undefined; trapFocus?: boolean | undefined; onTab?: (() =>
void) | undefined; suspendWhenUnrendered?: boolean | undefined; lockScroll?: boolean | undefined; scrollbarWidth?: number | undefined; deferredReturn?: (() =>
DeferredFocusReturnPass | undefined) | undefined }`, `OverlayDeactivateOptions {
restoreFocus?: boolean; deferScrollLockRelease?: boolean }`, and `OverlayHandle { focusInitial():
void; focusAutofocus(): boolean; updateRestoreFocusTo(target: OverlayRestoreFocusTarget): void;
deactivate(options?: OverlayDeactivateOptions): (() => void) | undefined; suspend(): void;
resume(): void; isTopmost(): boolean; isActive(): boolean; dismissBackdrop(): boolean }`.
  When a third-party modal must open above a Lyra modal, call the public helper after its root is
  connected, then release it when that modal closes:

  ```ts
  import { suspendLyraModalsFor } from "@aceshooting/lyra-ui/utilities/overlay-manager.js";

  const externalModal = document.querySelector<HTMLElement>("#vendor-modal")!;
  const release = suspendLyraModalsFor(externalModal);
  release(); // idempotent
  ```

  The handle is document-scoped and nestable. While any
  such handle is active, Lyra yields Escape/Tab ownership and keeps only the external modal paths
  non-inert; disconnecting or adopting the external root releases its handle automatically.

- **`announcer` → `Announcer` and `acquireAnnouncementSink()`** — throttled live-region
  announcements, paired with `lr-live-region`. `Announcer` is the DOM-free coalescing engine;
  `acquireAnnouncementSink(politeness, options?)` hands back the ref-counted, visually hidden region
  in the **host document's light DOM** that every Lyra announcement lands in (a live region inside a
  shadow root is not reliably announced). The module also exports `ANNOUNCEMENT_SINK_ATTRIBUTE` —
  the `data-lr-live-region` marker those regions carry — so a consumer's DOM diffing, snapshot
  testing, or `MutationObserver` can recognize and ignore them. Both are documented in full in
  `llms/components/lr-live-region.md`.
  The constructor accepts `AnnouncerOptions { throttleMs?; onFlush(text); timerHost? }`; each call
  accepts `AnnounceOptions { force? }`; and `AnnouncerTimerHost` provides `setTimeout(handler,
timeout)` plus `clearTimeout(handle)`. `AnnouncementSinkOptions` exposes `document`, `source`, and
  `messageTtlMs`; its `AnnouncementSink` handle exposes readonly `element` and `politeness`, mutable
  `messageTtlMs`, `announce(text)`, and `release()`. `announce()` returns `true` when the message is
  accepted (appended or queued) and `false` when it is dropped: empty text, a released handle, no
  mount target, an invisible source, or a source behind an active native modal.
  Exact sink contracts are `acquireAnnouncementSink(politeness: AnnouncementPoliteness, options?:
AnnouncementSinkOptions): AnnouncementSink`, `AnnouncementSinkOptions { document?: Document;
source?: Element; messageTtlMs?: number }`, `AnnouncementSink { readonly element: HTMLElement;
readonly politeness: AnnouncementPoliteness; messageTtlMs: number; announce(text: string): boolean;
release(): void }`, and `AnnouncerTimerHost { setTimeout(handler: () => void, timeout: number):
number; clearTimeout(handle: number): void }`.
  The same module exports `AnnouncementSinkController`, the reactive controller a component or
  companion adds with `new AnnouncementSinkController(host, { register?, eager? })` to own its shared
  handles across connect, disconnect and document adoption: `announce(message, politeness?)`,
  `announcePolite()`, `announceAssertive()`, `transition(channel, state, message)` (first observation
  silent), `forget(channel)`, `adopted()` from `adoptedCallback`, and `releaseChannel()`.
- **`download` → `downloadBlob(content: DownloadContent, filename: string, mime?: string, ownerDocument: Document = document, options?: { readonly revokeDelayMs?: number | undefined }): void`** — starts a browser
  download of a string, `ArrayBuffer`, typed array or `Blob`/`File` (`DownloadContent`; a Blob keeps its
  own type when `mime` is omitted) through a temporary object URL in `ownerDocument`'s realm
  (revoked after `options.revokeDelayMs`, defaulting to `5000` ms) and throws when the document has no browsing context. Import it from
  `@aceshooting/lyra-ui/utilities/download.js`; the existing `export-button/csv.js` and root exports
  keep working.
- **`localization` → `subscribeLyraLocale(listener): () => void` and
  `bridgeLyraLocale(options?): () => void`** — the _active-locale_ half of the locale runtime.
  Import these helpers from the side-effect-free `@aceshooting/lyra-ui/localization.js` entry.
  The catalog factory is available from both `@aceshooting/lyra-ui/localization.js` and
  `@aceshooting/lyra-ui/locale-loader.js`.
  `createLocaleLoader(loaders: Readonly<Record<string, () => Promise<unknown>>>, options?: LyraLocaleLoaderOptions): LyraLocaleLoader`
  `LyraLocaleLoaderOptions { readonly aliases?: Readonly<Record<string, string>> | undefined }`
  The full catalog loader `loadLyraLocale(locale: string): Promise<void>` ships on
  `@aceshooting/lyra-ui/locale-loader.js`. The extensionless `@aceshooting/lyra-ui/utilities`
  barrel also exports the active-locale helpers. `subscribeLyraLocale()` is distinct from
  `subscribeLyraLocaleRegistry()`, which answers a different question — see "Localization".
  `subscribeLyraLocale()` fires whenever the active selection changes, and when a newly registered
  or extended catalog can alter that selection's messages or direction. Registrations unrelated to
  the active lookup chain are filtered. An application can therefore re-render its **own**
  locale-dependent output in step with the components without reacting to every lazy catalog.

  `bridgeLyraLocale()` mirrors the active locale's canonical public tag onto an element's `lang`
  and — unless `direction: false` — its `dir`, resolved through `getLyraLocaleDirection()`.
  `setLyraLocale()`
  only tells _this library_ which locale is in force; `:lang()` selectors, hyphenation and quote
  marks, spelling dictionaries, a screen reader's pronunciation of untranslated prose and every
  third-party widget all read the platform `lang`/`dir` cascade instead, so an application that
  switches locale at runtime has to write those attributes itself. This is that glue, in one
  supported place. `target` defaults to `document.documentElement`; pass an application root to
  scope it to a subtree. It is strictly opt-in — importing the module does nothing, and the library
  never calls it for you. While no locale is active it leaves the target's authored `lang`/`dir`
  alone rather than blanking them. Multiple bridges on the same target share one subscription and
  authored-state snapshot; cleanup handles can release in any order, and the last release restores
  exactly what the target carried before the first bridge, including an attribute that was absent.
  Direction remains mirrored while any active handle leaves `direction` enabled.
  Its exact options record is `LyraLocaleBridgeOptions { target?: Element; direction?: boolean }`.

  ```ts
  import { bridgeLyraLocale, setLyraLocale } from "@aceshooting/lyra-ui/localization.js";
  import "@aceshooting/lyra-translations/ar.js";

  const stop = bridgeLyraLocale(); // mirrors onto <html>
  setLyraLocale("ar"); // <html lang="ar" dir="rtl">
  stop(); // restores whatever <html> carried before
  ```

  `localizedGemstoneName(host: Element, gemstone: GemstoneKey, overrides?: LyraLocaleStrings): string`
  resolves a named accent using the host locale. Use the resulting name as the `name` value of
  `styleSelectedAccent` when rendering a selected-accent caption.

  `resolveLyraScopedString(host: Element, key: string, defaults: Readonly<LyraLocaleStrings>, overrides?: LyraLocaleStrings, fallback?: string, values?: Record<string, string | number>): string` is a scoped variant of `resolveLyraString()` (see "Localization"): the same
override → fallback → registered-locale-catalog resolution chain, but against a caller-supplied
`defaults` record instead of the complete `LYRA_DEFAULT_STRINGS` catalog, so resolving a handful
of an application's own messages never needs the full compatibility catalog — pass a small
`defaults` object of just the keys used. `@aceshooting/lyra-ui/localization.js` is side-effect-free,
so a bundler drops the unused catalog; an unbundled graph that imports it still loads the catalog.

  ```ts
  import { resolveLyraScopedString } from "@aceshooting/lyra-ui/localization.js";

  const label = resolveLyraScopedString(host, "save", { save: "Save" });
  ```

**Known gotchas:**

- `formResetCallback()` restores the _content attribute_ default, so `el.value = 'x'` never redefines
  what `form.reset()` restores to (native `defaultValue`/`defaultSelected` semantics).

### Dynamic styling under a strict Content Security Policy

Use the public `styleMap` directive for client-side Lit bindings under
`style-src 'self'; style-src-attr 'none'`. Supply the entire attribute value as one expression.
Keys may be camelCase, dash-case, or custom property names. Use units for lengths and numbers for
unitless properties. A removed key, `null`, or `undefined` removes its declaration on the next render.

~~~ts
import { html } from 'lit';
import { styleMap, type StyleInfo } from '@aceshooting/lyra-ui/utilities/style-map.js';
import { adoptStyles } from '@aceshooting/lyra-ui/utilities/adopted-styles.js';

const marker = (position: number) => {
  const declarations: StyleInfo = { insetInlineStart: `${position}%`, flexGrow: 1 };
  return html`<span class="marker" style=${styleMap(declarations)}></span>`;
};

adoptStyles(document, '.marker { position: absolute; }');
~~~

The directive writes through `element.style` from its first client render. Server rendering
serializes those declarations as a style attribute. For styling that must apply before hydration
under the same policy, deliver a permitted external stylesheet and render classes.

`adoptStyles(root: Document | ShadowRoot, cssText: string): boolean` appends a constructed
sheet, preserving previously adopted sheets. Use it for trusted, reusable stylesheet text.
A document shares a sheet across its shadow roots and repeated calls adopt it once per root.
The return value is `false` when the environment cannot construct or adopt the sheet.

### Shared simulation clock and irregular time indices

These granular modules are registration-free and require no map or 3D engine:

- `@aceshooting/lyra-ui/simulation-clock.js`: `createSimulationClock(options, capabilities?)`,
  `SimulationClockError`; types `SimulationClock`, `SimulationClockOptions`,
  `SimulationClockCapabilities`, `ClockScheduler`, `ClockSnapshot`, `SimulationClockMode`,
  `SimulationClockReason`, `SimulationClockErrorCode`.
- `@aceshooting/lyra-ui/time-index.js`: `createTimeIndex(timestamps)`, `TimeIndexError`;
  types `TimeIndex`, `TimeLocation`, `TimeIndexErrorCode`.
- `@aceshooting/lyra-ui/sequence-time-binding.js`: `bindSequencePlayback(control, clock, index,
  options?)`, `SequenceTimeBindingError`; types `SequenceTimeBindingOptions`,
  `SequenceTimeBindingErrorCode`. Register the sequence control separately.
- `@aceshooting/lyra-ui/map-camera-session.js`: `createMapCameraSession(map, options?)`,
  `MapCameraSessionError`; saved viewpoints, tours sampled from a shared clock and scene-object
  following for a ready `lr-map`. Register the map separately.

#### Clock contract

`SimulationClockOptions` has readonly `range: readonly [number, number]`, `instant: number` and
optional `rate: number` (default 1). Numbers are epoch milliseconds within ±8.64e15; fractional
milliseconds are allowed. Range start must not exceed end. Instants clamp to range; rates must be
finite and positive, without a fixed maximum. Plain records and tuples reject accessors/invalid
structure. Optional second-argument `SimulationClockCapabilities` carries the deliberately trusted
`scheduler?: ClockScheduler` and `onSubscriberError?: (error: unknown) => void` callbacks separately
from plain data. Scheduler methods are `monotonicNow(): number`, `epochNow(): number`,
`requestFrame(callback: () => void): unknown`, `cancelFrame(handle: unknown): void`.

`clock.snapshot` is immutable `ClockSnapshot { instant, range, mode, playing, rate, revision, reason }`.
`mode` is `'replay' | 'live'`. `reason` is
`'initial' | 'tick' | 'seek' | 'play' | 'pause' | 'rate' | 'range' | 'mode' | 'live'`.
`currentInstant()` samples current time without notification. `play()`, `pause()`, `seek(instant)`,
`stepTo(instant)`, `setRate(rate)`, `setRange(range)`, `setMode(mode)` update shared state.
Seek pauses and enters replay; stepTo preserves replay playing unless clamped at end, and leaves
live for paused replay. Play from live starts replay at current live instant; play at end does not
rewind. Pause from live freezes replay. Selecting an already-current mode does nothing. No looping
or reverse playback is implied. Live follows clamped wall time, including wall-clock corrections;
rate affects replay only. Applications own rolling ranges and incoming data.

`subscribe(listener, { signal? })` immediately supplies caught-up state and returns an idempotent
release function. Each registration is independent, including repeated use of one callback.
Reentrant writes coalesce into one later desired-state delivery. Listener errors are isolated.
Every subscriber in a fan-out sees the same instant/revision, not a promise of simultaneous paint.
Use revision checks before committing asynchronous map/chart work. Time zones/locales belong to
`Intl.DateTimeFormat` presentation and never change the shared instant.

Replay derives from a monotonic anchor rather than counting frames. Hidden/background documents
skip intermediate frames and catch up; they do not pause analytical replay or burst old updates.
No subscribers means no delivery scheduling, while replay still advances analytically. Import,
construction and paused use are SSR-safe and side-effect free; replay/live needs a usable injected
time source in SSR even without subscribers. Browser delivery uses one owner-realm animation-frame
chain. `dispose()` cancels jobs, clears subscribers and silently releases bindings. It is idempotent;
final getters remain readable, while later mutation/subscribe throws `disposed`.

`SimulationClockError(code, message?)` exposes readonly `code`:
`'invalid-options' | 'invalid-instant' | 'invalid-range' | 'invalid-rate' |
'invalid-capabilities' | 'invalid-listener' | 'disposed'`. Failures leave rejected commands
unpublished. Developer diagnostics are not localized product copy; applications localize by code.

#### Time index contract

`createTimeIndex` snapshots and freezes at most 10,000 strictly increasing timestamps. Empty and
singleton inputs are legal. Duplicate, descending, sparse, accessor, nonfinite and out-of-Date-range
values fail rather than sorting, truncating or reindexing. `TimeIndex` exposes readonly
`timestamps`, `length`, `instantAt(index): number`, and `locate(instant): TimeLocation | undefined`.
`TimeLocation` has readonly `lowerIndex`, `upperIndex`, `nearestIndex`, `fraction`; exact samples
have equal indices/fraction zero, endpoint queries clamp, nearest ties choose lower. Empty indices
return undefined. Consumers explicitly select hold/nearest/linear interpretation; the utility never
interpolates application records, geographic wrapping, categories or physical trajectories.
`TimeIndexError(code, message?)` codes are
`'invalid-timestamps' | 'invalid-instant' | 'invalid-index'`.

Binding signature: `bindSequencePlayback(control: HTMLElement, clock: SimulationClock,
index: TimeIndex, options?: SequenceTimeBindingOptions): () => void`; options has readonly
`signal?: AbortSignal`. Clock/index must come from these factories in the same package module graph.
`SequenceTimeBindingError(code, message?)` codes are `'unsupported-control' | 'inactive-control' |
'already-bound' | 'invalid-clock' | 'invalid-index' | 'invalid-options'`. A disposed clock raises
`SimulationClockError('disposed')`. Abort signals are trusted lifecycle capabilities; a preaborted
signal performs no attachment. Releasing never pauses other consumers.



- **`simulation-clock-contracts`** — Shared replay and live time.
  Import: `@aceshooting/lyra-ui/simulation-clock.js`.
  `createSimulationClock(options: SimulationClockOptions, capabilities?: SimulationClockCapabilities): SimulationClock`
  `SimulationClockOptions {
    readonly range: readonly [number, number];
    readonly instant: number;
    readonly rate?: number;
  }`
  `ClockScheduler {
    monotonicNow(): number;
    epochNow(): number;
    requestFrame(callback: () => void): unknown;
    cancelFrame(handle: unknown): void;
  }`
  `SimulationClockCapabilities {
    readonly scheduler?: ClockScheduler;
    readonly onSubscriberError?: (error: unknown) => void;
  }`
  `ClockSnapshot {
    readonly instant: number;
    readonly range: readonly [number, number];
    readonly mode: SimulationClockMode;
    readonly playing: boolean;
    readonly rate: number;
    readonly revision: number;
    readonly reason: SimulationClockReason;
  }`
  `SimulationClock {
    readonly snapshot: ClockSnapshot;
    currentInstant(): number;
    seek(instant: number): void;
    stepTo(instant: number): void;
    play(): void;
    pause(): void;
    setRate(rate: number): void;
    setRange(range: readonly [number, number]): void;
    setMode(mode: SimulationClockMode): void;
    subscribe(listener: (snapshot: ClockSnapshot) => void, options?: { readonly signal?: AbortSignal }): () => void;
    dispose(): void;
  }`

- **`time-index-contracts`** — Immutable irregular timestamp indices.
  Import: `@aceshooting/lyra-ui/time-index.js`.
  `createTimeIndex(timestamps: readonly number[]): TimeIndex`
  `TimeLocation {
    readonly lowerIndex: number;
    readonly upperIndex: number;
    readonly nearestIndex: number;
    readonly fraction: number;
  }`
  `TimeIndex {
    readonly timestamps: readonly number[];
    readonly length: number;
    locate(instant: number): TimeLocation | undefined;
    instantAt(index: number): number;
  }`

- **`sequence-time-binding-contracts`** — Shared time binding for a registered sequence control.
  Import: `@aceshooting/lyra-ui/sequence-time-binding.js`.
  `bindSequencePlayback(control: HTMLElement, clock: SimulationClock, index: TimeIndex, options?: SequenceTimeBindingOptions): () => void`
  `SequenceTimeBindingOptions { readonly signal?: AbortSignal; }`

- **`map-camera-session-contracts`** — Saved viewpoints, clock-driven tours and object following
  for a ready `lr-map`; see the `lr-map` camera sessions section of the media reference.
  Import: `@aceshooting/lyra-ui/map-camera-session.js`.
  `createMapCameraSession(map: HTMLElement, options?: MapCameraSessionOptions): MapCameraSession`
  `MapCameraSessionOptions { readonly signal?: AbortSignal; }`
  `MapViewpoint {
    readonly center: readonly [number, number];
    readonly zoom: number;
    readonly bearing: number;
    readonly pitch: number;
  }`
  `MapCameraTransition {
    readonly kind?: 'jump' | 'ease' | 'fly';
    readonly duration?: number;
  }`
  `MapCameraKeyframe {
    readonly instant: number;
    readonly view: MapViewpoint;
    readonly interpolation?: 'linear' | 'hold';
  }`
  `MapCameraTour { readonly keyframes: readonly MapCameraKeyframe[]; }`
  `MapCameraFollowOptions {
    readonly objectId: string;
    readonly mode: 'ground';
    readonly zoom?: number;
    readonly bearing?: number;
    readonly pitch?: number;
  }`
  `MapCameraSession {
    readonly snapshot: MapCameraSessionSnapshot;
    capture(): MapViewpoint;
    restore(viewpoint: MapViewpoint, transition?: MapCameraTransition): void;
    tour(clock: SimulationClock, tour: MapCameraTour): void;
    follow(options: MapCameraFollowOptions): void;
    stop(): void;
    subscribe(listener: (snapshot: MapCameraSessionSnapshot) => void, options?: MapCameraSessionOptions): () => void;
    dispose(): void;
  }`
  `MapCameraSessionError(code)` exposes `code: MapCameraSessionErrorCode`. Snapshot, reason, mode
  and tracking types are `MapCameraSessionSnapshot`, `MapCameraSessionReason`, `MapCameraSessionMode`,
  `MapCameraTrackingStatus` and `MapCameraTrackingIssue`.

- **`map-custom-layers-contracts`** — Trusted custom WebGL2 layers (beams, coverage cones, clouds,
  particles) on a connected `lr-map`, sharing its context, camera and depth; see the `lr-map` custom
  3D layers section of the media reference. Import: `@aceshooting/lyra-ui/map-custom-layers.js`.
  `addMapCustomLayer(map: HTMLElement, layer: LyraMapCustomLayer, options?: LyraMapCustomLayerOptions): LyraMapCustomLayerHandle`
  `LyraMapCustomLayer {
    readonly id: string;
    readonly label: string;
    readonly before?: string | undefined;
    create(context: LyraMapCustomLayerContext): LyraMapCustomLayerInstance;
  }`
  `LyraMapCustomLayerContext {
    readonly gl: WebGL2RenderingContext;
    readonly signal: AbortSignal;
    readonly geographic: LyraMapGeographicServices;
    requestRender(): void;
    reportState(state: 'ready' | 'loading' | 'unavailable', code?: 'terrain' | 'resource'): void;
  }`
  `LyraMapCustomLayerFrame {
    readonly revision: number;
    readonly time: number;
    readonly width: number;
    readonly height: number;
    readonly pixelRatio: number;
    readonly reducedMotion: boolean;
    readonly geographic: LyraMapGeographicFrame;
  }`
  `LyraMapCustomLayerInstance {
    prerender?(frame: LyraMapCustomLayerFrame): void;
    render(frame: LyraMapCustomLayerFrame): void;
    dispose(): void;
    pick?(point: readonly [x: number, y: number], revision: number): Promise<LyraMapCustomLayerPick | null>;
  }`
  `LyraMapCustomLayerPick { readonly id: string; readonly position?: LyraMapPosition; }`
  `LyraMapCustomLayerOptions { readonly onStateChange?: (status: LyraMapCustomLayerStatus) => void; }`
  `LyraMapCustomLayerStatus { readonly state: LyraMapCustomLayerState; readonly code?: LyraMapCustomLayerCode; }`
  `LyraMapCustomLayerHandle {
    readonly id: string;
    readonly status: LyraMapCustomLayerStatus;
    requestRender(): void;
    setVisible(visible: boolean): void;
    pick(point: readonly [x: number, y: number]): Promise<LyraMapCustomLayerPick | null>;
    remove(): void;
  }`
  `LyraMapGeographicServices {
    readonly limits: Readonly<Record<string, number>>;
    resolve(position: LyraMapPosition): LyraMapResolvedPosition;
    frameFor(position: LyraMapPosition): LyraMapGeographicOrigin;
    fromEnu(origin: Extract<LyraMapResolvedPosition, { status: 'resolved' }>, point: readonly [east: number, north: number, up: number]): LyraMapPosition;
  }`
  `LyraMapGeographicFrame {
    resolve(position: LyraMapPosition): LyraMapResolvedPosition;
    project(position: LyraMapPosition): LyraMapProjectedPosition;
    encode(position: LyraMapResolvedPosition, origin: LyraMapGeographicOrigin): readonly [number, number, number];
    shader(origin: LyraMapGeographicOrigin): LyraMapGeographicShader;
  }`
  `LyraMapGeographicOrigin { readonly tile: { readonly z: number; readonly x: number; readonly y: number; readonly wrap: number }; readonly key: string; }`
  `LyraMapProjectedPosition {
    readonly point?: readonly [number, number];
    readonly visible: boolean;
    readonly status: 'resolved' | 'terrain-pending' | 'terrain-unavailable' | 'visibility-pending' | 'clipped' | 'occluded';
  }`
  `LyraMapGeographicShader {
    readonly key: string;
    readonly vertexPrelude: string;
    readonly fragmentPrelude: string;
    readonly defines: string;
    readonly positionEncoding: 'tile-xy-meters-z';
    readonly projectFunction: 'lrProjectPosition';
    readonly horizonPositionFunction: 'lrHorizonPosition';
    readonly horizonOccludedFunction: 'lrHorizonOccluded';
    readonly horizonMode: 'none' | 'sphere';
    readonly uniforms: readonly LyraMapGeographicUniform[];
  }`
  `LyraMapGeographicUniform`, `LyraMapResolvedPosition`, `LyraMapCustomLayerState`
  (`'loading' | 'ready' | 'unavailable' | 'removed'`) and `LyraMapCustomLayerCode`
  (`'engine' | 'render' | 'invalid' | 'context-lost' | 'terrain' | 'resource'`) complete the types.
