import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { waitForTransitionSettle } from '../../../internal/css-motion-time.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { declaredDefaultConverter, optionalLiteralSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import {
  optionalSizeConverter,
  type LyraAppearance,
  type LyraSize,
} from '../../../internal/variants.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  deferredPlaceReady as place,
  syncTopLayerRelease,
  topLayerPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { downloadIcon } from '../../../internal/icons.js';
import { nextId } from '../../../internal/a11y.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { buildCsv, resolveCsvTextOptions, type LyraCsvColumn } from '../../../internal/csv.js';
import { downloadBlob } from '../../../internal/download.js';
import {
  exportDecimalConverter,
  exportDelimiterConverter,
  exportLineEndingConverter,
} from '../../../internal/export-text-converters.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { styles } from './export-button.styles.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { acquireResolvedAriaRelationship, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { acquireNativeControlDescription, type NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { PopupController } from '../../../internal/popup-controller.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_exportButtonLabel, LYRA_DEFAULT_exportFailed } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_exportFormatMenuLabel } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraExportFormat = 'csv' | 'json';

/** Field separator of the built-in CSV download; `'auto'` picks `';'` when the effective locale's decimal separator is a comma, else `','`. */
export type LyraExportDelimiter = ',' | ';' | '\t' | 'auto';

/** Decimal mark of numbers in the built-in CSV download; `'auto'` uses the effective locale's. */
export type LyraExportDecimal = '.' | ',' | 'auto';

/** Row terminator of the built-in CSV download. */
export type LyraExportLineEnding = '\n' | '\r\n';

/** The export trigger's compact treatments. Unset preserves its established chrome. */
export type LyraExportButtonAppearance = Extract<LyraAppearance, 'outlined' | 'plain'> | 'quiet';

const EXPORT_BUTTON_APPEARANCE = optionalLiteralSetConverter<LyraExportButtonAppearance>([
  'outlined',
  'quiet',
  'plain',
]);

export interface LyraExportFormatDescriptor {
  /** Stable format id carried through `lr-export-request`. */
  readonly formatId: string;
  /** Consumer-supplied, already-localized menu label. */
  readonly label: string;
  /** Optional consumer-supplied secondary menu text. */
  readonly description?: string;
  /** Optional metadata for the external export handler. */
  readonly extension?: string;
}

export type LyraExportFormatOption = LyraExportFormat | LyraExportFormatDescriptor;

/** A format accepted by the setter. Its normalized snapshot omits unspecified metadata. */
export type LyraExportFormatInput = LyraExportFormatOption | (Pick<LyraExportFormatDescriptor, 'formatId' | 'label'> & {
  readonly description?: string | undefined;
  readonly extension?: string | undefined;
});

/** Most choices a format menu takes. Holes and rejected entries do not count. */
const MAX_EXPORT_FORMATS = 10_000;

function queueDocumentMicrotask(ownerDocument: Document, callback: VoidFunction): void {
  const ownerWindow = ownerDocument.defaultView;
  if (ownerWindow) {
    ownerWindow.queueMicrotask(callback);
    return;
  }
  void Promise.resolve().then(callback);
}

/** Longest export array walked index by index; a longer one is walked by its present index keys, so
 *  a huge declared length costs only the entries that exist. No entry is dropped either way. */
const MAX_INDEXED_EXPORT_SCAN = 1_000_000;

/** Visits candidate indexes of a caller array in ascending order. May include holes. */
function visitExportIndexes(value: readonly unknown[], length: number, visit: (index: number) => void): void {
  if (length <= MAX_INDEXED_EXPORT_SCAN) {
    for (let index = 0; index < length; index += 1) visit(index);
    return;
  }
  const indexes: number[] = [];
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string') continue;
    const index = Number(key);
    if (Number.isInteger(index) && index >= 0 && index < length && String(index) === key) indexes.push(index);
  }
  // A proxy may report its keys in any order.
  for (const index of indexes.sort((a, b) => a - b)) visit(index);
}

function snapshotExportArray<T>(
  value: unknown,
  project: (entry: unknown) => T | undefined,
): { readonly items: readonly T[]; readonly sourceLength: number } {
  const items: T[] = [];
  const sourceLength = isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
  if (sourceLength > 0) {
    const source = value as readonly unknown[];
    try {
      visitExportIndexes(source, sourceLength, (index) => {
        const descriptor = getOwnDataDescriptor(source, String(index));
        if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return;
        const item = project(descriptor.value);
        if (item !== undefined) items.push(item);
      });
    } catch {
      // A hostile key enumeration contributes no entries.
    }
  }
  return { items: Object.freeze(items), sourceLength };
}

function projectExportRow(value: unknown): Readonly<Record<string, unknown>> | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  try {
    const keys = Object.getOwnPropertyNames(value);
    const projected: Record<string, unknown> = {};
    for (const key of keys) {
      const descriptor = getOwnDataDescriptor(value, key);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        !descriptor.enumerable
      )
        continue;
      Object.defineProperty(projected, key, {
        value: descriptor.value,
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
    return Object.freeze(projected);
  } catch {
    return undefined;
  }
}

function projectExportColumn(value: unknown): Readonly<LyraCsvColumn> | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  const key = getOwnDataDescriptor(value, 'key');
  const label = getOwnDataDescriptor(value, 'label');
  if (
    key === MISSING_OWN_DATA_DESCRIPTOR ||
    key === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof key.value !== 'string'
  )
    return undefined;
  // The key is the allow-list entry; a missing or unusable label only falls back to the key as
  // the header, never drops the column (dropping every column would widen the export).
  const header =
    label !== MISSING_OWN_DATA_DESCRIPTOR && label !== UNSAFE_OWN_DATA_DESCRIPTOR && typeof label.value === 'string'
      ? label.value
      : key.value;
  return Object.freeze({ key: key.value, label: header });
}

/** Projects the fields that menu rendering and export events subsequently consume. */
function projectExportFormat(value: unknown): LyraExportFormatOption | undefined {
  if (value === 'csv' || value === 'json') return value;
  if (value === null || typeof value !== 'object') return undefined;
  const formatId = getOwnDataDescriptor(value, 'formatId');
  const label = getOwnDataDescriptor(value, 'label');
  if (
    formatId === MISSING_OWN_DATA_DESCRIPTOR ||
    formatId === UNSAFE_OWN_DATA_DESCRIPTOR ||
    label === MISSING_OWN_DATA_DESCRIPTOR ||
    label === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof formatId.value !== 'string' ||
    formatId.value.trim().length === 0 ||
    typeof label.value !== 'string' ||
    label.value.trim().length === 0
  )
    return undefined;
  const description = getOwnDataDescriptor(value, 'description');
  const extension = getOwnDataDescriptor(value, 'extension');
  return Object.freeze({
    formatId: formatId.value,
    label: label.value,
    ...(description !== MISSING_OWN_DATA_DESCRIPTOR &&
    description !== UNSAFE_OWN_DATA_DESCRIPTOR &&
    typeof description.value === 'string'
      ? { description: description.value }
      : {}),
    ...(extension !== MISSING_OWN_DATA_DESCRIPTOR &&
    extension !== UNSAFE_OWN_DATA_DESCRIPTOR &&
    typeof extension.value === 'string'
      ? { extension: extension.value }
      : {}),
  });
}

export interface LyraExportButtonEventMap {
  'lr-export-request': CustomEvent<{ readonly format: string }>;
  'lr-export-complete': CustomEvent<{ readonly format: LyraExportFormat }>;
  'lr-export-error': CustomEvent<{ readonly format: LyraExportFormat; readonly error: unknown }>;
  'lr-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
}
/**
 * `<lr-export-button>` — a CSV/JSON download button, single-format or a
 * format-choice menu. First-party invention; consolidates the ad-hoc
 * "export CSV" button pattern common across dashboard UIs.
 * Format ids are unique, nonempty occurrence identities. Malformed options and later duplicate
 * ids are omitted before menu state, focus reconciliation, or export events; the first wins.
 *
 * Data reaches a built-in CSV/JSON download two ways, both resolved at download time rather than
 * at assignment time: the eager `rows` property (read after the cancelable `lr-export-request`,
 * so a listener may assign it from inside its own handler) and the lazy `getRows`
 * callback, which
 * replaces `rows` for that download and lets a consumer export a collection it already holds --
 * an `<lr-table>`'s `viewRows`, for instance -- without materializing a second copy here.
 *
 * @customElement lr-export-button
 * @event lr-export-request - `detail: { format }`, cancelable — call `preventDefault()`
 *   to substitute the built-in client-side download with a server-generated one. A listener that
 *   lets the built-in download proceed may still supply its data from inside the handler: the rows
 *   are read *after* this dispatch, so assigning `.rows` here is honoured, and a `getRows`
 *   callback is consulted at the same point.
 * @event lr-export-complete - Fired after a non-cancelled download completes. `detail: { format }`.
 * @event lr-export-error - Fired when a built-in CSV/JSON export cannot be serialized or
 *   downloaded. `detail: { format, error }`. The same failure is also announced through the
 *   shared light-DOM live region and marks the trigger with the `trigger-error` part token, so a
 *   screen-reader user and a sighted user both learn the export failed without needing to listen
 *   for this event.
 * @event lr-show - The format menu is about to open, however `open` became true. Cancelable —
 *   `preventDefault()` leaves it closed. Not fired for markup that renders open from the start.
 * @event lr-hide - The format menu is about to close. Cancelable on the same terms as `lr-show`.
 *   A close this component imposes on itself (disablement, `loading`, or a format list collapsing
 *   to one entry) emits no lifecycle event and therefore offers no veto point.
 * @slot icon - Decorative trigger glyph. An icon-only trigger uses a download glyph by default.
 * @cssprop --lr-export-button-menu-item-hover-bg - Hover fill of the menu-item control.
 * @cssprop --lr-export-button-menu-item-hover-color - Hover text color of the menu-item control.
 * @cssprop --lr-export-button-menu-item-active-bg - Active fill of the menu-item control.
 * @cssprop --lr-export-button-menu-item-active-color - Active text color of the menu-item control.
 * @attr {string | null} aria-labelledby - Host IDREFs that name the trigger button. They win over `aria-label` and `label`.
 * @csspart trigger - The button that triggers the export (or opens the format menu).
 * @csspart trigger-error - Present alongside `trigger` after a built-in CSV/JSON export fails,
 *   until the next export attempt. Style with `::part(trigger-error)`.
 * @csspart menu - The format-choice menu, shown when more than one format is configured.
 * @csspart menu-item - A single format option inside the menu.
 * @csspart format-label - A format option's primary label.
 * @csspart format-description - A custom format option's optional secondary text.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the menu popup.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 * colour, on the menu popup.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on
 * the menu popup.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the format
 *   menu's `fixed` default, read from computed style when it is (re)positioned. Set it once on
 *   `:root`, a theme, or one clipping ancestor to change every unset export button beneath it; an
 *   unrecognized value falls back to `fixed`.
 * @cssprop --lr-export-button-bg - Trigger fill at rest. Overrides whatever the current
 *   `appearance` resolves to, leaving every other paint untouched.
 * @cssprop --lr-export-button-color - Trigger label and icon colour at rest. The escape hatch for
 *   `appearance="outlined"`, which paints the label `--lr-color-brand` and has no `variant` of its
 *   own to return it to neutral text.
 * @cssprop --lr-export-button-border - Trigger edge colour at rest.
 * @cssprop --lr-export-button-hover-bg - Trigger fill on hover.
 * @cssprop --lr-export-button-hover-color - Trigger label and icon colour on hover.
 * @cssprop --lr-export-button-hover-border-color - Trigger edge colour on hover.
 * @cssprop --lr-export-button-active-bg - Trigger fill while pressed.
 * @cssprop --lr-export-button-active-color - Trigger label and icon colour while pressed.
 * @cssprop --lr-export-button-active-border-color - Trigger edge colour while pressed.
 * @cssprop [--lr-export-button-text-transform=none] - Trigger label casing.
 * @cssprop [--lr-export-button-letter-spacing=normal] - Trigger label tracking.
 * @cssprop --lr-export-button-font-size - Trigger font size. Unset, the trigger inherits the host
 *   font size, or takes the `size` tier's when one is set; menu rows keep their own.
 * @cssprop [--lr-export-button-font-weight=inherit] - Trigger font weight.
 * @cssprop [--lr-export-button-padding-inline=var(--lr-space-m)] - Trigger inline padding, also over
 *   the `size` tier's; an `icon-only` trigger stays a padding-free square.
 * @cssprop [--lr-export-button-gap=var(--lr-space-xs)] - Gap between the trigger's icon and label.
 *   Constant across the `size` ladder's tiers.
 * @cssprop [--lr-export-button-radius=var(--lr-radius)] - Trigger corner radius. Retune it without
 *   a `::part(trigger)` rule.
 * @property size - Optional density on the shared `2xs` through `xl` ladder, including the
 *   `small`/`medium`/`large` aliases. It changes the trigger and menu-row typography and padding;
 *   the `--lr-icon-button-size` hit-area floor remains in place. Unset preserves the established geometry.
 * @property appearance - Optional `outlined`, `quiet`, or borderless `plain` trigger treatment. Unset preserves the
 *   established surface, border, and text colors.
 * @status stable
 * @since 4.0.0
 */
export class LyraExportButton extends LyraElement<LyraExportButtonEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    exportButtonLabel: LYRA_DEFAULT_exportButtonLabel,
    exportFailed: LYRA_DEFAULT_exportFailed,
    exportFormatMenuLabel: LYRA_DEFAULT_exportFormatMenuLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    new GlassScrollLayer(this, '[part="menu"]', () => this.open);
  }

  static override styles = [LyraElement.styles, sizes, styles];

  static override properties = {
    rows: { attribute: false, noAccessor: true },
    columns: { attribute: false, noAccessor: true },
    formats: { attribute: false, noAccessor: true },
  };

  private _rows: readonly Readonly<Record<string, unknown>>[] = Object.freeze([]);
  private rowsSource?: unknown;

  /** Shallow frozen row snapshots. Nested cell values remain caller-owned opaque data. Assigning
   *  the same array again is ignored; assign a new array to change the data.
   *
   *  Read late, not early: the built-in download serializes whatever this holds *after* the
   *  cancelable `lr-export-request` event has been dispatched, so a listener may assign `.rows`
   *  synchronously inside its own handler and that assignment is the data that gets downloaded.
   *  A consumer that would rather not keep an eagerly-materialized copy in the element at all
   *  sets {@link getRows} instead, which is consulted at the same point. */
  get rows(): readonly Readonly<Record<string, unknown>>[] {
    return this._rows;
  }

  set rows(next: readonly Readonly<Record<string, unknown>>[]) {
    if (next === this.rowsSource || next === this._rows) return;
    this._rows = snapshotExportArray(next, projectExportRow).items;
    this.rowsSource = next;
  }

  private _columns: readonly Readonly<LyraCsvColumn>[] = Object.freeze([]);
  private columnsSource?: unknown;
  private columnsFailClosed = false;

  /** Column allow-list (and CSV header labels) for both export formats. Left
   *  at its default empty array, both formats fall back to the union of the
   *  rows' own keys instead (see `effectiveColumns()`). Assigning the
   *  same array again is ignored. */
  get columns(): readonly Readonly<LyraCsvColumn>[] {
    return this._columns;
  }

  set columns(next: readonly LyraCsvColumn[]) {
    if (next === this.columnsSource || next === this._columns) return;
    const { items, sourceLength } = snapshotExportArray(next, projectExportColumn);
    this._columns = items;
    this.columnsSource = next;
    // A non-empty allow-list whose entries are all unusable exports no columns rather than
    // falling back to every row key.
    this.columnsFailClosed = items.length === 0 && sourceLength > 0;
  }

  /** Lazy row source, consulted only when a built-in CSV/JSON download is actually about to be
   *  built -- after the cancelable `lr-export-request` event was not prevented, and never for a custom
   *  format this component does not serialize itself. When set, it fully replaces {@link rows}
   *  for that download (the eager property is not merged into or read alongside it), so a
   *  consumer holding a large or derived collection elsewhere -- an `<lr-table>`'s `viewRows`,
   *  say -- can export exactly what is on screen without copying it into this element first and
   *  keeping it live there:
   *
   *  ```ts
   *  exportButton.getRows = () => table.viewRows as readonly Record<string, unknown>[];
   *  ```
   *
   *  A non-array return is treated as no rows, matching how `rows` normalizes one; holes and
   *  non-object entries are left out of both. A callback
   *  that throws is reported through `lr-export-error` and the shared failure announcement, the
   *  same as any other export that could not be produced -- an export whose data could not be
   *  collected has failed, and silently downloading an empty file would hide that. */
  @property({ attribute: false }) getRows?: () => readonly Record<string, unknown>[];

  /** Base name of the downloaded file, without extension; the chosen format is appended (`export.csv`, `export.json`). Defaults to `export`. */
  @property({ converter: declaredDefaultConverter('export') }) filename = 'export';
  /** Prepends a UTF-8 byte-order mark (U+FEFF) to the built-in CSV download only. Excel on
   *  Windows ignores a downloaded file's MIME charset and decodes a BOM-less CSV with the
   *  system ANSI code page, so accented, Arabic, CJK, and typographic characters render as
   *  mojibake; the BOM makes Excel detect UTF-8 and decode correctly. Google Sheets,
   *  LibreOffice, and Numbers already sniff UTF-8 correctly with or without it. Never applies to
   *  the built-in JSON download -- RFC 8259 forbids a BOM there. */
  @property({ type: Boolean, reflect: true }) bom = false;
  /** Field separator of the built-in CSV download: `','` (default), `';'`, `'\t'` (attribute `tab`)
   *  or `'auto'` (`';'` when the effective locale's decimal separator is a comma, else `','`).
   *  A field containing the active delimiter, a quote, CR or LF is quoted. Unknown values behave
   *  as `','`. Never applies to JSON. */
  @property({ converter: exportDelimiterConverter }) delimiter: LyraExportDelimiter = ',';
  /** Decimal mark of numbers in the built-in CSV download: `'.'`, `','` or `'auto'` (the effective
   *  locale's, the same lookup `delimiter="auto"` uses). Unset (the default; also a blank or
   *  unknown value) follows `delimiter`: `'auto'` with the auto delimiter, otherwise `'.'`, so an
   *  explicit delimiter keeps its established output. Only finite numbers in `rows` change: they
   *  are written without digit grouping and stay numeric cells (a negative is never formula
   *  guarded); strings are written as given. A comma decimal under a comma delimiter is quoted.
   *  Never applies to JSON. */
  @property({ converter: exportDecimalConverter }) decimal?: LyraExportDecimal | undefined;
  /** Row terminator of the built-in CSV download: `'\r\n'` (default, attribute `crlf`) or `'\n'`
   *  (attribute `lf`). Never applies to JSON. */
  @property({ attribute: 'line-ending', converter: exportLineEndingConverter }) lineEnding: LyraExportLineEnding = '\r\n';
  private _formats: readonly LyraExportFormatOption[] = Object.freeze(['csv']);
  private formatsSource?: unknown;

  /** Format choices keyed by unique, nonempty `formatId`; the first duplicate wins. An empty or
   * fully rejected list disables the trigger because there is no export action to perform.
   * Assigning the same array again is ignored. */
  get formats(): readonly LyraExportFormatOption[] {
    return this._formats;
  }

  set formats(next: readonly LyraExportFormatInput[]) {
    if (next === this.formatsSource || next === this._formats) return;
    this.formatsSource = next;
    const previous = this._formats;
    const formats = new Map<string, LyraExportFormatOption>();
    snapshotExportArray(next, (entry) => {
      if (formats.size >= MAX_EXPORT_FORMATS) return undefined;
      const snapshot = projectExportFormat(entry);
      const id = typeof snapshot === 'object' ? snapshot.formatId : snapshot;
      if (snapshot && id && !formats.has(id)) formats.set(id, snapshot);
      return undefined;
    });
    this._formats = Object.freeze([...formats.values()]);
    this.requestUpdate('formats', previous);
  }

  /** Optional density tier on the shared ladder. Omission preserves the original trigger geometry. */
  @property({ reflect: true, converter: optionalSizeConverter }) size: LyraSize | undefined;

  /** Optional compact trigger treatment. Omission preserves the original trigger chrome. */
  @property({ reflect: true, converter: EXPORT_BUTTON_APPEARANCE }) appearance: LyraExportButtonAppearance | undefined;

  /** Disables the trigger and closes the menu so no export can start. Reflects to the `disabled` attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Controlled busy state for async/server-generated exports. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Visible trigger button text. It also feeds the format menu's `aria-label` when no host
   * `aria-label` supplies a more specific name. `undefined` uses the localized default; every
   * supplied string, including `''` and `'Export'`, is caller-owned visible copy. An empty or
   * whitespace-only visible label retains the localized default as the trigger's accessible name. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Renders a square trigger with a download glyph or the decorative icon slot.
   * The trigger retains its name from `aria-label`, `label`, or the localized default. */
  @property({ attribute: 'icon-only', type: Boolean, reflect: true }) iconOnly = false;
  /** Accessible name forwarded from the host to the native trigger button.
   * When unset, a nonempty visible `label` provides the name; an empty visible label uses the
   * localized default. An explicit empty `aria-label` remains authoritative by presence. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  private _open = false;
  private openGeneration = 0;

  /** Whether the format menu is open. Reflects to the `open` attribute; only opens when more than one format is available.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    if (normalized === this._open) return;
    const previous = this._open;
    this._open = normalized;
    this.openGeneration += 1;
    this.requestUpdate('open', previous);
  }
  /**
   * Shows the open format menu in the browser top layer wherever the native Popover API exists, so
   * it paints above every page layer whatever the stacking contexts around it. Use it for a button
   * inside a fixed or sticky header, toolbar or rail with its own `z-index` that a sibling surface
   * stacked higher would otherwise cover: such an ancestor is only a stacking context, not a
   * containing block, so the automatic top-layer escape never applies, and no `z-index` on the
   * menu can lift it out of that ancestor's context. While set, the menu is placed with the
   * `fixed` strategy whatever `--lr-positioning-strategy` resolves to; no DOM node moves, so
   * anchoring, focus, Escape and the show/hide transition are unchanged. It stays promoted through
   * its hide transition and leaves the top layer once it settles closed. Stacking contexts are
   * deliberately not detected automatically. Without native Popover API support the menu keeps
   * its ordinary `z-index` stacking. Same contract as `<lr-dropdown>`'s `top-layer`. Changes
   * apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;

  @query('[part~="trigger"]') private triggerEl?: HTMLButtonElement;
  @query('[part="menu"]') private menuEl?: HTMLElement;

  /** True from a failed built-in CSV/JSON export until the next export attempt starts; drives
   *  the visible `trigger-error` part token. */
  @state() private exportFailed = false;
  /** Removes the settled-closed format menu from layout (`[hidden]` -> `display:none`) so its
   *  stale placed coordinates and full-content box stop contributing to whatever ancestor
   *  establishes its CSS containing block. Starts `true`, clears as soon as `open` becomes true --
   *  before `syncMenuOverlay()`'s deferred placement runs, so the menu is still a real, measurable
   *  box -- and is set back only once the CSS opacity/transform exit transition has actually
   *  finished playing (`settleMenuHidden()`), preserving the existing fade in the meantime. */
  @state() private menuHidden = true;
  private menuHideToken = 0;
  private menuHideSettle?: { cancel(): void };
  /** Handle on the shared light-DOM live region export outcomes announce through -- a region
   *  rendered inside this shadow root is not reliably announced. Acquired on connect, not on the
   *  first failure, so assistive tech is already observing before any text arrives. */
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });

  private readonly menuId = nextId('export-menu');
  private cleanup?: DeferredOperationHandle;
  private overlay?: OverlayHandle;
  /** Reactive so the CSS `[data-positioned]` gate (export-button.styles.ts) can defer the
   *  opacity/transform open transition one render past the `hidden` -> unhidden one -- see that
   *  rule's own comment. */
  @state() private menuPositioned = false;
  private readonly popupController = new PopupController({ host: this, onPointer: event => this.#onDocPointer(event) });
  private connectionGeneration = 0;
  private connectedDocument?: Document;
  private pendingDisconnectDocument?: Document;
  private _isFirstUpdate = true;
  private openVetoed = false;
  /** Which menu item to focus the next time `open` flips true; reset after use. */
  private pendingMenuFocusIndex = 0;
  private formatsFocusSnapshot?: { index: number; id: string };
  private forcedMenuClose?: 'invalid-open' | 'formats' | 'state';
  /** Tracks only the temporary focus-rescue tabindex this component added itself. */
  private injectedHostTabIndex = false;
  /** Whether focus was moved to the host because the focused trigger or menu item became unusable;
   *  independent of the tabindex, which an author may own. */
  private parkedHostFocus = false;
  private restoreFocusOnMenuClose = false;

  override connectedCallback(): void {
    const pendingDisconnectDocument = this.pendingDisconnectDocument;
    this.pendingDisconnectDocument = undefined;
    this.connectionGeneration += 1;
    this.connectedDocument = this.ownerDocument;
    super.connectedCallback();
    // The leases were released on disconnect; a reconnect without a render projects them again.
    if (this.hasUpdated) this.#syncHostRelationships();
    if (pendingDisconnectDocument && pendingDisconnectDocument === this.ownerDocument) {
      this.#forceMenuClosed();
      return;
    }
    if (this.hasUpdated && this.open) {
      this.menuHidden = false;
      this.scheduleAfterUpdate(this.syncMenuOverlay, 'export-button-menu-overlay');
    }
  }

  override disconnectedCallback(): void {
    const generation = ++this.connectionGeneration;
    const connectedDocument = this.connectedDocument;
    const disconnectDocument = connectedDocument ?? this.ownerDocument;
    this.pendingDisconnectDocument = disconnectDocument;
    super.disconnectedCallback();
    this.descriptionLease?.release();
    this.descriptionLease = undefined;
    this.labelLease?.release();
    this.labelLease = undefined;
    this.cleanup?.();
    this.cleanup = undefined;
    this.menuPositioned = false;
    this.popupController.unbindPointer();
    this.overlay?.suspend();
    this.restoreFocusOnMenuClose = false;
    // A pending settle must not outlive the detached element; cut straight to hidden rather than
    // waiting on a transition a disconnected element may never finish painting.
    this.menuHideToken++;
    this.#cancelMenuHideSettle();
    this.menuHidden = true;
    queueDocumentMicrotask(disconnectDocument, () => {
      if (
        this.connectionGeneration !== generation ||
        this.isConnected ||
        this.pendingDisconnectDocument !== disconnectDocument
      )
        return;
      this.pendingDisconnectDocument = undefined;
      this.#forceMenuClosed();
    });
  }

  /** Closes the menu for a reason this component imposes (losing its document), which offers no
   *  `lr-hide` veto: no listener may keep a menu open that has no live overlay behind it. */
  #forceMenuClosed(): void {
    this.#deactivateMenuOverlay(false);
    this.restoreFocusOnMenuClose = false;
    if (!this.open) return;
    this.forcedMenuClose = 'state';
    this.open = false;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
    this.cleanup?.();
    this.cleanup = undefined;
    this.popupController.unbindPointer();
    this.overlay?.suspend();
    this.menuHideToken++;
    this.#cancelMenuHideSettle();
    if (!this.open) this.menuHidden = true;
  }

  #onDocPointer(e: PointerEvent): void {
    if (e.composedPath().includes(this)) return;
    if (this.overlay?.isActive()) this.overlay.dismissBackdrop();
    else this.#closeMenu();
  }

  #openMenu(): void {
    if (this.open) return;
    this.open = true;
  }

  #closeMenu(restoreFocus = false): void {
    if (!this.open) return;
    this.restoreFocusOnMenuClose ||= restoreFocus;
    this.open = false;
  }

  #activateMenuOverlay(): void {
    if (this.overlay?.isActive()) {
      this.overlay.resume();
      return;
    }
    this.overlay = activateNonmodalOverlay({
      host: this,
      panel: () => this.menuEl ?? null,
      onEscape: () => this.#closeMenu(true),
      onBackdrop: () => this.#closeMenu(),
      onTab: () => this.#closeMenu(),
      restoreFocusTo: () => this.triggerEl ?? null,
    });
  }

  #deactivateMenuOverlay(restoreFocus: boolean): void {
    const overlay = this.overlay;
    this.overlay = undefined;
    overlay?.deactivate({ restoreFocus });
    this.popupController.unbindPointer();
  }

  private syncMenuOverlay = (): void => {
    this.cleanup?.();
    this.cleanup = undefined;
    this.menuPositioned = false;
    this.popupController.unbindPointer();
    if (!this.open || !this.isConnected) {
      const restoreFocus = this.restoreFocusOnMenuClose;
      this.restoreFocusOnMenuClose = false;
      this.#deactivateMenuOverlay(restoreFocus);
      void this.#settleMenuHidden();
      return;
    }
    this.menuHideToken++;
    this.#cancelMenuHideSettle();
    this.#activateMenuOverlay();
    this.popupController.bindPointer();
    this.#placeMenu(true);
  };

  /** Places the open menu; `focusOnPlaced` moves focus to the pending item once it is placed. */
  #placeMenu(focusOnPlaced: boolean): void {
    const anchor = this.triggerEl;
    const menu = this.menuEl;
    const ownerDocument = this.ownerDocument;
    if (!anchor || !menu) return;
    this.placedTopLayer = syncTopLayerRelease(menu, this.placedTopLayer, this.topLayer);
    const placement = place(anchor, menu, {
      ...topLayerPlacement(this.topLayer, resolveEffectivePositioningStrategy(this, undefined, 'fixed')),
    });
    this.cleanup = placement;
    void placement.ready.then((positioned) => {
      if (
        this.cleanup !== placement ||
        !this.open ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      )
        return;
      if (!positioned) {
        this.forcedMenuClose = 'state';
        this.open = false;
        return;
      }
      this.menuPositioned = true;
      if (!focusOnPlaced) return;
      this.#focusMenuItem(this.pendingMenuFocusIndex);
      this.pendingMenuFocusIndex = 0;
    });
  }

  #cancelMenuHideSettle(): void {
    const settle = this.menuHideSettle;
    this.menuHideSettle = undefined;
    settle?.cancel();
  }

  /** Removes the menu from layout only once its CSS opacity/transform exit transition has
   *  actually finished playing -- or immediately when there is none to wait for (reduced motion,
   *  a collapsed `formats` list with no menu element at all, or a `--lr-transition-fast` override
   *  of `0s`), matching this component's own transition-duration custom property rather than a
   *  hardcoded guess. A safety timeout covers a browser that never dispatches the end event.
   *  Superseded by a fresh close (a new token) or a reopen (`this.open` true again) at either
   *  await point. */
  async #settleMenuHidden(): Promise<void> {
    this.#cancelMenuHideSettle();
    const token = ++this.menuHideToken;
    await this.updateComplete;
    if (token !== this.menuHideToken || this.open) return;
    const settle = waitForTransitionSettle(this.menuEl ?? null, this, {
      reducedMotion: prefersReducedMotion(this),
    });
    this.menuHideSettle = settle;
    await settle.finished;
    if (this.menuHideSettle === settle) this.menuHideSettle = undefined;
    if (token !== this.menuHideToken || this.open) return;
    this.menuHidden = true;
  }

  #menuItemEls(): HTMLButtonElement[] {
    return Array.from(this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="menu-item"]'));
  }

  /** Focuses the menu item at `index` (clamped), if the menu is already open and rendered. */
  #focusMenuItem(index: number): void {
    const items = this.#menuItemEls();
    if (items.length === 0) return;
    items[Math.max(0, Math.min(items.length - 1, index))]?.focus();
  }

  /** Opens the menu (if closed) and focuses `index`, or moves focus there directly if already open. */
  #focusMenuItemOnOpen(index: number): void {
    if (this.open && this.menuPositioned) {
      this.#focusMenuItem(index);
    } else {
      this.pendingMenuFocusIndex = index;
      if (!this.open) this.#openMenu();
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e) || e.shiftKey) return;
    if (this.formats.length <= 1 || this.disabled || this.loading) return;

    const items = this.#menuItemEls();
    const currentIndex = items.indexOf(e.target as HTMLButtonElement);

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        this.#focusMenuItemOnOpen(currentIndex === -1 ? 0 : currentIndex + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.#focusMenuItemOnOpen(currentIndex === -1 ? items.length - 1 : currentIndex - 1);
        break;
      case 'Home':
        if (this.open) {
          e.preventDefault();
          this.#focusMenuItem(0);
        }
        break;
      case 'End':
        if (this.open) {
          e.preventDefault();
          this.#focusMenuItem(items.length - 1);
        }
        break;
    }
  };

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.renderRoot.addEventListener('keydown', this.onKeyDown as EventListener);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this._isFirstUpdate = !this.hasUpdated;
    this.setAttribute('aria-busy', String(this.loading));
    if (
      (changed.has('disabled') || changed.has('loading') || changed.has('formats')) &&
      this.#triggerUnavailable()
    ) {
      // The focused trigger or menu item is about to be disabled or removed: park focus on the
      // host so it is not dropped to the document, and hand it back once the trigger returns.
      // Before the first render there is no trigger, so an unfocused host (no shadow focus target)
      // must not match the missing trigger and pull focus onto itself.
      const active = shadowFocusTarget(this);
      if (
        active &&
        (active === this.triggerEl || active.getAttribute('part') === 'menu-item')
      ) {
        if (!this.hasAttribute('tabindex')) {
          this.tabIndex = -1;
          this.injectedHostTabIndex = true;
        }
        const ownerHTMLElement = this.ownerDocument?.defaultView?.HTMLElement;
        const nativeFocus = ownerHTMLElement
          ? Reflect.get(ownerHTMLElement.prototype, 'focus', this)
          : undefined;
        if (typeof nativeFocus === 'function') {
          nativeFocus.call(this, { preventScroll: true });
          this.parkedHostFocus = true;
        }
      }
    }
    if ((changed.has('disabled') || changed.has('loading')) && (this.disabled || this.loading) && this.open) {
      this.open = false;
      this.forcedMenuClose = 'state';
    }
    if (changed.has('formats')) {
      const active = shadowFocusTarget(this);
      const items = active ? this.#menuItemEls() : [];
      const index = active ? items.indexOf(active as HTMLButtonElement) : -1;
      const previousFormats = changed.get('formats') as readonly LyraExportFormatOption[] | undefined;
      const previous = previousFormats?.[index];
      this.formatsFocusSnapshot =
        index >= 0 && previous ? { index, id: this.formatId(previous) } : undefined;
    }
    if (this.open && this.formats.length <= 1) {
      const previousOpen = changed.get('open');
      this.forcedMenuClose =
        changed.has('formats') && (changed.get('formats') as readonly LyraExportFormatOption[] | undefined)?.length
          ? 'formats'
          : previousOpen === false || previousOpen === undefined
            ? 'invalid-open'
            : 'state';
      this.open = false;
    }
    this.#announceMenuTransition(changed);
    // `menuHidden` gates the settled-closed `[hidden]` attribute. Cleared here, after
    // `announceMenuTransition()` has settled this update's final `open` value (a veto flips it
    // back), rather than from `updated()` -- avoids scheduling a second render and Lit's
    // change-in-update warning.
    if (this.open && this.isConnected) this.menuHidden = false;
    // `menuPositioned` gates the CSS `[data-positioned]` opacity/transform transition (see
    // export-button.styles.ts). `syncMenuOverlay()` (called from `updated()`, synchronously for
    // this same open/close transition) also resets it, but only that call ever runs from inside
    // `updated()` -- resetting it here first, same as `menuHidden` just above, means that later
    // write is already a same-value no-op and never itself trips the change-in-update warning.
    if (!this.open) this.menuPositioned = false;
  }

  /**
   * Emits the cancelable `lr-show`/`lr-hide` veto point for this update's `open` transition.
   *
   * It runs at the end of `willUpdate()` -- after the forced closes above, and still ahead of
   * render and attribute reflection -- so restoring `open` on a veto leaves the menu, the
   * reflected attribute and the property agreeing without a visible open-then-close flash. A close
   * this component imposed on itself (disablement, loading, or a format list collapsing to one
   * entry) is never offered as a veto: no listener may hold a menu open that has nothing to show.
   */
  #announceMenuTransition(changed: PropertyValues): void {
    this.openVetoed = false;
    if (!changed.has('open') || this._isFirstUpdate || this.forcedMenuClose || !this.isConnected) return;
    const previousOpen = Boolean(changed.get('open'));
    const opening = this._open;
    if (previousOpen === opening) {
      // Opened and closed again (or the reverse) before this update: nothing to announce or to sync.
      this.openVetoed = true;
      return;
    }
    const generation = this.openGeneration;
    const name = opening ? 'lr-show' : 'lr-hide';
    const prevented = this.emit(name, null, { cancelable: true }).defaultPrevented;
    const canStayOpen = this.isConnected && !this.disabled && !this.loading && this.formats.length > 1;
    if (prevented && this.openGeneration === generation && (opening || canStayOpen)) {
      this._open = !opening;
      this.openGeneration += 1;
    }
    if (this._open && !canStayOpen) {
      this._open = false;
      this.openGeneration += 1;
      if (previousOpen) this.forcedMenuClose = 'state';
    }
    this.openVetoed = this._open === previousOpen;
  }

  private descriptionLease?: NativeControlDescriptionLease;
  private labelLease?: ResolvedAriaRelationshipLease;

  /** Projects the host's `aria-describedby` and `aria-labelledby` onto the native trigger; IDREFs
   *  cannot cross the shadow root. */
  #syncHostRelationships(): void {
    const target = this.isConnected ? this.triggerEl : undefined;
    if (!target) return;
    if (this.descriptionLease) this.descriptionLease.update(target);
    else this.descriptionLease = acquireNativeControlDescription(this, target, () => '');
    if (this.labelLease) this.labelLease.update(target);
    else this.labelLease = acquireResolvedAriaRelationship(this, target, 'aria-labelledby');
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#syncHostRelationships();
    if (
      (changed.has('disabled') || changed.has('loading') || changed.has('formats')) &&
      !this.#triggerUnavailable() &&
      (this.injectedHostTabIndex || this.parkedHostFocus)
    ) {
      const parked = this.parkedHostFocus &&
        activeFocusFromHost(this) === this && !shadowFocusTarget(this);
      if (this.injectedHostTabIndex && this.getAttribute('tabindex') === '-1') this.removeAttribute('tabindex');
      this.injectedHostTabIndex = false;
      this.parkedHostFocus = false;
      if (parked) this.triggerEl?.focus({ preventScroll: true });
    }
    const forcedMenuClose = this.forcedMenuClose;
    this.forcedMenuClose = undefined;
    // A vetoed transition already put `open` back during willUpdate(), so `changed` still names it
    // while nothing actually moved; rebuilding the popup machinery here would undo the veto.
    if (
      (changed.has('open') || forcedMenuClose === 'formats' || forcedMenuClose === 'state') &&
      !this.openVetoed
    ) {
      this.syncMenuOverlay();
    } else if (this.openVetoed) {
      // A vetoed close remains a live menu and keeps its existing overlay handle/return target.
      this.restoreFocusOnMenuClose = false;
      this.pendingMenuFocusIndex = 0;
    } else if (changed.has('topLayer') && this.open && this.cleanup) {
      // Re-place the already open menu in or out of the top layer without moving focus.
      this.cleanup();
      this.cleanup = undefined;
      this.#placeMenu(false);
    }
    if (changed.has('formats') && this.formatsFocusSnapshot) {
      const { index, id } = this.formatsFocusSnapshot;
      this.formatsFocusSnapshot = undefined;
      // Collapsing to one format changes the reactive open property. Defer the whole focus
      // restoration until this update completes so closeMenu() cannot schedule an update from
      // inside updated() and trigger Lit's change-in-update warning.
      this.scheduleAfterUpdate(() => {
        if (this.formats.length <= 1) {
          this.#closeMenu();
          this.triggerEl?.focus();
        } else if (this.open) {
          const nextIndex = this.formats.findIndex((format) => this.formatId(format) === id);
          this.#focusMenuItemOnOpen(nextIndex >= 0 ? nextIndex : index);
        }
      });
    }
  }

  /** The built-in CSV download's delimiter and decimal mark, with `'auto'` resolved. */
  private resolveCsvOptions(): { delimiter: string; decimal: '.' | ',' } {
    const d = this.delimiter;
    const decimal = this.decimal;
    return resolveCsvTextOptions({
      delimiter: d === ';' || d === '\t' || d === 'auto' ? d : ',',
      decimal: decimal === '.' || decimal === ',' || decimal === 'auto' ? decimal : undefined,
    }, this.effectiveLocale);
  }

  /** Falls back to the union of the rows' own keys when `columns` is left at
   *  its default empty array, so an unconfigured export still produces a
   *  proper header + data file instead of blank lines. Takes the rows the current download resolved rather than
   *  reading `this.rows`, so a lazy `getRows` source derives its own header row instead of one
   *  built from a stale eager property. `failClosed` is read together with `columns`, so a
   *  `getRows` callback that reassigns `columns` cannot widen the export already under way. */
  private effectiveColumns(
    rows: readonly Readonly<Record<string, unknown>>[],
    columns: readonly LyraCsvColumn[],
    failClosed: boolean,
  ): readonly LyraCsvColumn[] {
    if (columns.length > 0 || failClosed) return columns;
    const keys = new Set<string>();
    for (const row of rows) for (const key of Object.keys(row)) keys.add(key);
    return Array.from(keys, (key) => ({ key, label: key }));
  }

  /** The rows one download serializes: the lazy {@link getRows} source when set, otherwise the
   *  eagerly-assigned {@link rows}. Called from inside `doExport()`'s try block, so a throwing
   *  callback lands on the existing `lr-export-error` path rather than escaping the click
   *  handler. A non-array return normalizes to no rows exactly as the `rows` setter does, and
   *  holes and non-object entries are left out, so the result is dense. */
  private rowsToExport(): readonly Readonly<Record<string, unknown>>[] {
    if (this.getRows === undefined) return this.rows;
    const supplied = this.getRows();
    const rows: Readonly<Record<string, unknown>>[] = [];
    if (!isRuntimeArray(supplied)) return rows;
    visitExportIndexes(supplied, supplied.length, (index) => {
      if (!Object.hasOwn(supplied, index)) return;
      const row = supplied[index];
      if (isSafeNonArrayObject(row)) rows.push(row as Readonly<Record<string, unknown>>);
    });
    return rows;
  }

  /** Applies the same `columns` allow-list CSV exports use, so JSON can't leak fields CSV hides.
   *  A column named after an `Object.prototype` member (`constructor`, `toString`, ...) reads only an
   *  own value; any other key reads through the row, so class-instance getters still export. */
  private rowsForExport(
    rows: readonly Readonly<Record<string, unknown>>[],
    columns: readonly Readonly<LyraCsvColumn>[],
  ): Record<string, unknown>[] {
    const keys = columns.map((c) => c.key);
    return rows.map((row) => {
      const picked = Object.create(null) as Record<string, unknown>;
      for (const key of keys) {
        picked[key] = Object.hasOwn(row, key) || !(key in Object.prototype) ? row[key] : undefined;
      }
      return picked;
    });
  }

  private formatId(format: LyraExportFormatOption): string {
    return typeof format === 'string' ? format : format.formatId;
  }

  private formatLabel(format: LyraExportFormatOption): string {
    return typeof format === 'string' ? format.toUpperCase() : format.label;
  }

  /** Closes the menu after a choice and returns focus to the trigger, unless a request listener has
   *  already moved focus elsewhere, for example into a dialog. WebKit focuses no button on a pointer
   *  press, so focus on the page itself also counts as not moved. */
  #finishMenuChoice(): void {
    const active = activeFocusFromHost(this);
    const unmoved = !active || active === this.ownerDocument.body || this.renderRoot.contains(active);
    // A refused `lr-hide` keeps the menu and the focus in it, so the focus returns once the menu has closed.
    if (this.open) this.#closeMenu(unmoved);
    else if (unmoved) this.triggerEl?.focus();
  }

  private doExport(formatOption: LyraExportFormatOption, choices = this.formats): void {
    if (!this.isConnected || this.disabled || this.loading) return;
    const generation = this.connectionGeneration;
    const format = this.formatId(formatOption);
    // A menu click can precede the render for new formats. Only rescan a replaced snapshot.
    const available = (snapshot: readonly LyraExportFormatOption[]) =>
      snapshot === this.formats || this.formats.some(option => this.formatId(option) === format);
    if (!available(choices)) return;
    const requestedFormats = this.formats;
    // Every attempt clears an earlier failure, also one that a listener takes over or refuses.
    this.exportFailed = false;
    const request = this.emit('lr-export-request', Object.freeze({ format }), { cancelable: true });
    if (!this.isConnected || generation !== this.connectionGeneration || this.disabled || this.loading) return;
    // A prevented request is still a completed choice: the application supplies its own download.
    this.#finishMenuChoice();
    if (!this.isConnected || generation !== this.connectionGeneration || this.disabled || this.loading) return;
    // A custom format is handled entirely by the request listener.
    if (request.defaultPrevented || (format !== 'csv' && format !== 'json') || !available(requestedFormats)) return;
    try {
      // Resolved inside the try, and only here: the rows a built-in download serializes are read
      // after the veto point, so both a late `.rows` assignment from an `lr-export-request` listener and a
      // `getRows` callback see the same "collected at download time" contract.
      const csv = format === 'csv';
      const configuredColumns = this.columns;
      const columnsFailClosed = this.columnsFailClosed;
      const csvOptions = csv ? {
        bom: this.bom,
        ...this.resolveCsvOptions(),
        lineEnding: this.lineEnding === '\n' ? '\n' : '\r\n',
      } : undefined;
      const filename = typeof this.filename === 'string' && this.filename.trim() ? this.filename : 'export';
      const rows = this.rowsToExport();
      if (generation !== this.connectionGeneration) return;
      const columns = this.effectiveColumns(rows, configuredColumns, columnsFailClosed);
      const picked = this.rowsForExport(rows, columns);
      const contents = csv ? buildCsv(picked, columns, csvOptions) : JSON.stringify(picked, null, 2);
      if (generation !== this.connectionGeneration) return;
      downloadBlob(
        contents,
        `${filename}.${format}`,
        csv ? 'text/csv;charset=utf-8;' : 'application/json',
        this.ownerDocument,
      );
      this.emit('lr-export-complete', Object.freeze({ format }));
    } catch (error) {
      if (generation !== this.connectionGeneration) return;
      this.exportFailed = true;
      this.sink.announcePolite(this.localize('exportFailed'));
      this.emit('lr-export-error', Object.freeze({ format, error }));
    }
  }

  /** Whether the trigger is disabled: by `disabled`, by `loading`, or by having no format to export. */
  #triggerUnavailable(): boolean {
    return this.disabled || this.loading || this.formats.length === 0;
  }

  #onTriggerClick(): void {
    if (this.#triggerUnavailable()) return;
    if (this.formats.length === 1) this.doExport(this.formats[0]!);
    else this.open ? this.#closeMenu() : this.#openMenu();
  }

  /** Focuses the native trigger button. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.triggerEl?.focus(options);
  }

  /** Removes focus from the native trigger button. */
  override blur(): void {
    this.triggerEl?.blur();
  }

  /** Activates the native trigger button. */
  override click(): void {
    if (this.loading || deferClick(this)) return;
    this.triggerEl?.click();
  }

  /** Resolves `label`'s effective text: an explicit override wins verbatim; left at the
   *  built-in default it instead routes through `this.localize()` so a locale/`.strings`
   *  override applies without requiring `label` itself to be set. */
  get #effectiveLabel(): string {
    return this.label == null ? this.localize('exportButtonLabel') : this.label;
  }

  override render(): TemplateResult {
    const { formats } = this;
    const label = this.#effectiveLabel;
    const labelNamesTrigger = label.trim().length > 0;
    const accessibleLabel =
      this.accessibleLabel ?? (labelNamesTrigger ? label : this.localize('exportButtonLabel'));
    const triggerAriaLabel =
      this.iconOnly || this.accessibleLabel !== null || !labelNamesTrigger ? accessibleLabel : nothing;
    // An explicit empty host name stays authoritative on the trigger but cannot name the menu.
    const menuFallbackLabel = labelNamesTrigger ? label : this.localize('exportButtonLabel');
    return html`<button
      part=${this.exportFailed ? 'trigger trigger-error' : 'trigger'}
      type="button"
      ?disabled=${this.#triggerUnavailable()}
      aria-label=${triggerAriaLabel}
      aria-busy=${this.loading ? 'true' : 'false'}
      aria-haspopup=${formats.length > 1 ? 'menu' : nothing}
      aria-expanded=${formats.length > 1 ? (this.open ? 'true' : 'false') : nothing}
      aria-controls=${formats.length > 1 ? this.menuId : nothing}
      @click=${this.#onTriggerClick}
    ><span class="trigger-icon" aria-hidden="true"><slot name="icon">${this.iconOnly ? downloadIcon() : nothing}</slot></span>${this.iconOnly ? nothing : label}</button>${formats.length > 1
      ? html`<div
          id=${this.menuId}
          part="menu"
          ?hidden=${this.menuHidden}
          ?data-positioned=${this.menuPositioned}
          role="menu"
          aria-label=${this.localize('exportFormatMenuLabel', undefined, {
            label: accessibleLabel.trim() ? accessibleLabel : menuFallbackLabel,
          })}
        ><span class="glass-scroll-layer" aria-hidden="true"></span>${repeat(
          formats,
          (format) => this.formatId(format),
          (f) =>
            html`<button
              part="menu-item"
              role="menuitem"
              type="button"
              tabindex="-1"
              ?disabled=${this.disabled || this.loading}
              @click=${() => this.doExport(f, formats)}
            ><span part="format-label">${this.formatLabel(f)}</span>${typeof f !== 'string' && f.description
              ? html`<span part="format-description">${f.description}</span>`
              : nothing}</button>`,
        )}</div>`
      : nothing}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-export-button': LyraExportButton;
  }
}
