import { isRuntimeArray } from '../../../internal/object-guards.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard, markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import { observeValidatorAttributes, runFormValidators } from '../../../internal/form-validator-runtime.js';
import { isCatalogOptionAvailable, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { authoredDefaultOptions, capOptionRows } from '../../../internal/option-selection.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { AutocorrectState, installNativeInputModeAliases, setNativeRangeText, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { acquireNativeControlDescription, type NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { sanitizeComboboxOptionHtml } from './combobox-option-html.js';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import {
  loadAnchoredOverlayRuntime,
  syncTopLayerRelease,
  topLayerPlacement,
} from '../../../internal/anchored-overlay-runtime.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { chevronIcon, closeIcon, spinnerIcon } from '../../../internal/icons.js';
import {
  VALIDITY_ANCHOR,
  type IntrinsicValidityMessage,
} from '../../../internal/anchored-validity.js';
import {
  setCustomState,
  syncValidityStates,
} from '../../../internal/custom-states.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import { finiteCount, finiteDuration } from '../../../internal/numbers.js';
import {
  OccurrenceQueue,
  OptionAdornmentCache,
  OptionCatalogMemo,
  SelectedWriteQueue,
  resolveMultipleSelectedWrites,
  resolveSingleSelectedWrite,
} from '../../../internal/option-catalog-host.js';
import { PopupController, emitPopupEvent, outsidePressHandler } from '../../../internal/popup-controller.js';
import { revealRow } from '../../../internal/reveal-row.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraAppearance, LyraSize, LyraLabelDisplay, LyraLabelPlacement } from '../../../internal/variants.js';
import type { LyraSelectionDirection } from '../../../internal/shared-unions.js';
import { styles } from './combobox.styles.js';
import type { LyraOption } from './option.class.js';
import {
  declaredDefaultConverter,
  autocorrectConverter,
  literalSetConverter,
  optionalLiteralSetConverter,
  omittedEmptyStringConverter,
  spellcheckConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import type { PlaceStrategy, PlaceSync } from '../../../internal/positioner.js';
import { PositioningStrategyState, positioningStrategyConverter, resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/form-associated.js';
import { tag } from '../../../internal/prefix.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import type {
  LyraPickerDetailValue,
  LyraPickerValue,
} from '../../../internal/picker-value.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import {
  isOptionSelectedDirty,
  isOptionSelectedWrite,
  wasOptionInitiallySelected,
  RESET_OPTION_SELECTED_FROM_OWNER,
  SET_OPTION_SELECTED_FROM_OWNER,
  isOptionElement as isLyraOptionElement,
  normalizeSelectionValues,
} from '../../../internal/option-selection.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { bdi } from '../../../internal/bidi.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_comboboxCreate, LYRA_DEFAULT_comboboxLabel, LYRA_DEFAULT_comboboxLoadError, LYRA_DEFAULT_comboboxOverflow, LYRA_DEFAULT_comboboxRequired, LYRA_DEFAULT_comboboxRichContentUnavailable, LYRA_DEFAULT_comboboxSelectedOverflow } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_notInCatalog, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_retry, LYRA_DEFAULT_tableLoadFailed, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

export type OptionFilter = (option: LyraOption, query: string) => boolean;

export type LyraComboboxPlacement = 'top' | 'bottom';
/** What a single-select `lr-combobox` pick commits: the option's `value`, or its label as free text. */
export type LyraComboboxCommit = 'value' | 'text';
const NO_SELECTION: readonly string[] = Object.freeze([]);
const COMBOBOX_COMMIT = literalSetConverter<LyraComboboxCommit>(['value', 'text'], 'value');
const COMBOBOX_SYNC = optionalLiteralSetConverter<PlaceSync>(['width', 'height', 'both']);
const COMBOBOX_PLACEMENT = literalSetConverter<LyraComboboxPlacement>(['top', 'bottom'], 'bottom');

/** The full shared `LyraAppearance` vocabulary, matching `<lr-select>`'s trigger. A value outside
 *  this set -- a typo, or any other unsupported string -- clamps to the documented `'outlined'`
 *  default; see `appearance`'s own doc comment. */
const APPEARANCE = literalSetConverter<LyraAppearance>(
  ['accent', 'filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined'
);
export type LyraComboboxTagRenderer = (
  option: LyraOption,
  index: number
) => unknown;

/** What a `validators` entry may return: nothing/`true` passes, a string is the message, `false` is
 *  a generic failure, and an object of {@linkcode ValidityStateFlags} names the flags to raise. */
export type LyraComboboxValidatorResult =
  | void
  | boolean
  | string
  | ValidityStateFlags;
/** Result shape accepted from object validators used by the upstream form-control contract. */
export interface LyraComboboxObjectValidatorResult {
  message: string;
  isValid: boolean;
  invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
}
/** Structural compatibility shape for an object validator. The `never` callback input is
 * intentional: it lets an array typed by another custom-element package remain assignable while
 * Lyra invokes the callback with this host at runtime. Author new Lyra validators with the
 * strongly typed function or `validate()` branches of {@linkcode LyraComboboxValidator}. */
export interface LyraComboboxObjectValidator {
  /** Host attributes that trigger a fresh validity check when they change. */
  observedAttributes?: string[];
  checkValidity: (input: never) => LyraComboboxObjectValidatorResult;
  message?: string | ((input: never) => string);
}
export type LyraComboboxValidator =
  | ((
      value: string | string[],
      input: LyraCombobox
    ) => LyraComboboxValidatorResult)
  | {
      validate(
        value: string | string[],
        input: LyraCombobox
      ): LyraComboboxValidatorResult;
    }
  | LyraComboboxObjectValidator;

/** Let Lit's `useDefault` restore this component's false default on attribute removal. The shared
 * native converter intentionally treats a missing attribute as true for true-default controls. */
const comboboxSpellcheckConverter = {
  ...spellcheckConverter,
  fromAttribute: (value: string | null, type?: unknown): boolean | undefined =>
    value === null
      ? undefined
      : spellcheckConverter.fromAttribute?.(value, type),
};

/**
 * Wraps a string or number row adornment in its own span. The `option-start`/`option-end` parts are
 * centred flex containers, so a bare text node there is an anonymous flex item that is clipped on
 * both sides; an element child gets the part's `> *` ellipsis rule. Nodes and templates pass
 * through unchanged, so icon adornments gain no extra box.
 */
function adornmentContent(value: unknown): unknown {
  return typeof value === 'string' || typeof value === 'number' ? html`<span>${value}</span>` : value;
}

export interface ComboboxSourceRow {
  readonly value: string;
  readonly label: string;
  readonly sub?: string;
  /** Optional rich markup shown in place of the plain label text. It always passes through the
   *  optional `dompurify` peer (plus a passive-content pass that drops interactive, network and
   *  styling hooks) before rendering. While the peer loads, or when it is missing or fails, the
   *  row shows the plain `label`. `label` stays the accessible name, filter text and committed
   *  text either way. At most 4,096 UTF-16 code units; longer markup is ignored. The markup renders
   *  in the component's shadow root, so `id`, `class`, `slot`, `name` and id-reference attributes
   *  are removed as well. */
  readonly html?: string;
  /** Optional decorative leading visual. Its rendered subtree is inert and aria-hidden. Text over
   *  4,096 UTF-16 code units or a list over 64 items is dropped; adornment text counts toward the
   *  source text ceiling. The same bounds apply to `start` and `end`. */
  readonly icon?: unknown;
  /** Leading adornment, mirroring `<lr-option>`'s `start`/`prefix` slots. Inert and aria-hidden,
   *  like `icon`, so it never joins the option's accessible name. */
  readonly start?: unknown;
  /** Trailing adornment, mirroring `<lr-option>`'s `end`/`suffix` slots. */
  readonly end?: unknown;
  /** Optional trailing metadata badge. */
  readonly badge?: string | number;
  /** Tooltip text for the rendered row; never part of the accessible name. */
  readonly title?: string;
  /** Spoken option label when the visible row needs additional context. */
  readonly accessibleLabel?: string;
  /** Opaque application payload retained in `selectedRows`. */
  readonly data?: unknown;
  readonly dotColor?: string;
  readonly group?: string;
  readonly disabled?: boolean;
  /** @internal Marks the synthetic, cancelable "create this value" action row. */
  readonly createInput?: string;
  /** @internal Marks the synthetic row standing in for a committed value no option or async row
   *  claims -- see `<lr-combobox>`'s `withUnknownOption`. */
  readonly unknownValue?: string;
}

/** Bounded async response envelope. `total` is the provider-side match count before its own cap. */
export interface ComboboxSourceResult {
  readonly rows: readonly ComboboxSourceRow[];
  readonly total?: number;
}

type ComboboxOccurrence = LyraOption | ComboboxSourceRow;

/** Whether a changed query keeps its previous suggestions during the source debounce. */
export type ComboboxStaleResults = 'keep' | 'loading';
const STALE_RESULTS = literalSetConverter<ComboboxStaleResults>(['keep', 'loading'], 'keep');

/** Async row provider for a remote-backed combobox. Receives the current query and an options bag
 *  carrying an `AbortSignal` and the component's hard row ceiling. Forward the signal to
 *  `fetch(url, { signal })` and honor `limit` when practical. A legacy bare row array remains valid;
 *  `{ rows, total }` exposes provider-side truncation truthfully.
 *  The options parameter is required by the exported type so implementations can consume the
 *  cancellation signal. A one-parameter `(query) => …` function remains assignable under
 *  TypeScript's ordinary function-parameter compatibility rules. */
export type ComboboxSource = (
  query: string,
  options: { signal: AbortSignal; limit: number }
) => Promise<readonly ComboboxSourceRow[] | ComboboxSourceResult>;
export type LyraComboboxSelectionDirection = LyraSelectionDirection;

/** One debounced `source()` call, captured when it was armed rather than read back when it fires:
 *  the query text, the generation `token` that decides whether its result is still the current
 *  one, the realm it must run (and abort) in, and the exact `source` function installed at the
 *  time -- a later `source` assignment supersedes it through the token, and must not retroactively
 *  redirect a call the consumer already triggered. */
interface ComboboxSourceRequest {
  readonly query: string;
  readonly token: number;
  /** `Window & typeof globalThis`, not a bare `Window`: the realm is captured so the request can
   *  construct its `AbortController` *in that realm*, and the global constructors live on the
   *  `typeof globalThis` half. A bare `Window` drops them and the `new owner.AbortController()`
   *  below stops compiling (TS2339). */
  readonly owner: Window & typeof globalThis;
  /** `null` for a `server`-mode request, which only announces itself through `lr-options-request`. */
  readonly source: ComboboxSource | null;
}

const MAX_SOURCE_ROWS = 2_000;
const MAX_SOURCE_TEXT_UNITS = 250_000;
const MAX_SOURCE_FIELD_UNITS = 4_096;
const MAX_RENDER_ROWS = 1_000;
const TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false" i])';

/** The single argument a {@link LyraCombobox.dataSource} provider receives: the query text and an
 *  `AbortSignal` that aborts when a newer request supersedes this one. */
export interface ComboboxRequest {
  readonly query: string;
  readonly signal: AbortSignal;
}

/** One option object a `dataSource` provider may return. Every other `ComboboxSourceRow` field
 *  is accepted too. */
export interface ComboboxOption {
  readonly value: string;
  readonly label: string;
  /** Optional sanitized rich content for the row; `label` stays its accessible name. See
   *  {@link ComboboxSourceRow.html}. */
  readonly html?: string;
  readonly disabled?: boolean;
}

/** What a `dataSource` provider may return: option objects, option elements, a `{ rows, total }`
 *  envelope, or a string of option markup. Elements and markup are read for their `value`, label
 *  text and `disabled` state only -- markup is parsed into an inert document and never inserted, so
 *  nothing in it runs. */
export type ComboboxOptions =
  | readonly (ComboboxOption | ComboboxSourceRow | Element)[]
  | ComboboxSourceResult
  | string;

/** An upstream-shaped async option provider: one `{ query, signal }` argument, options or a
 *  promise of them back. */
export type ComboboxDataSource = (
  request: ComboboxRequest
) => Promise<ComboboxOptions> | ComboboxOptions;

const MAX_DATA_SOURCE_MARKUP_UNITS = MAX_SOURCE_TEXT_UNITS * 4;

/** Reads an option element as a plain row: its `value` attribute, a string `label` property or
 *  attribute, else its trimmed text, and its `disabled` attribute. Nothing else is retained. */
function rowFromOptionElement(element: Element): ComboboxOption {
  const own = (element as { label?: unknown }).label;
  const label =
    typeof own === 'string' && own !== ''
      ? own
      : element.getAttribute('label') ?? element.textContent!.trim();
  const value = element.getAttribute('value') ?? '';
  return {
    value,
    label: label || value,
    ...(element.hasAttribute('disabled') ? { disabled: true } : {}),
  };
}

/** Converts a `dataSource` result into the row shape `normalizeSourceResult()` validates. */
function dataSourceResultToRows(result: unknown, owner: Window & typeof globalThis): unknown {
  if (typeof result === 'string') {
    if (result.length > MAX_DATA_SOURCE_MARKUP_UNITS)
      throw new TypeError('Combobox dataSource markup exceeds the size limit');
    // A parsed document has no browsing context: scripts never run, handlers never fire and no
    // resource loads. Only text and attributes are read back out of it.
    const parsed = new owner.DOMParser().parseFromString(result, 'text/html');
    // Only option elements (`<option>` or any `*-option` tag) become rows; other markup is dropped.
    const options = Array.from(parsed.body.children)
      .filter((element) => element.localName === 'option' || element.localName.endsWith('-option'));
    return cappedRows(options, options.length);
  }
  // Only the rows the ceiling can keep are converted; `total` still reports the full count.
  if (Array.isArray(result)) return cappedRows(result, result.length);
  return result;
}

/** Converts at most `MAX_SOURCE_ROWS` items, each in isolation: one throwing element drops only
 *  its own row. */
function cappedRows(items: readonly unknown[], total: number): ComboboxSourceResult {
  const rows: unknown[] = [];
  const limit = Math.min(total, MAX_SOURCE_ROWS);
  for (let index = 0; index < limit; index++) {
    try {
      const item: unknown = items[index];
      rows.push(isElementNode(item) ? rowFromOptionElement(item) : item);
    } catch {
      rows.push(null);
    }
  }
  return { rows: rows as ComboboxSourceRow[], total };
}

/** Upper bound on the items of one array-valued row adornment. */
const MAX_RENDERABLE_ITEMS = 64;

/** Text units a renderable adornment contributes, or `-1` when Lit cannot render `value` as a
 *  child within the per-field bounds: text up to the field ceiling, a DOM node, a genuine template
 *  result, or a flat list of at most `MAX_RENDERABLE_ITEMS` of those. */
function renderableUnits(value: unknown, nested = false): number {
  if (typeof value === 'number') return String(value).length;
  if (typeof value === 'string') return value.length <= MAX_SOURCE_FIELD_UNITS ? value.length : -1;
  if (typeof value !== 'object' || value === null) return -1;
  if (Array.isArray(value)) {
    if (nested || value.length > MAX_RENDERABLE_ITEMS) return -1;
    let units = 0;
    for (let index = 0; index < value.length; index++) {
      const item = renderableUnits(value[index], true);
      if (item < 0) return -1;
      units += item;
    }
    return units <= MAX_SOURCE_FIELD_UNITS ? units : -1;
  }
  const { nodeType, cloneNode, strings } = value as Record<string, unknown>;
  return (typeof nodeType === 'number' && typeof cloneNode === 'function') || (Array.isArray(strings) && Object.hasOwn(strings, 'raw'))
    ? 0
    : -1;
}

function normalizeSourceResult(input: unknown): {
  rows: ComboboxSourceRow[];
  total: number;
  truncated: boolean;
} {
  let candidateRows: unknown;
  let candidateTotal: unknown;
  try {
    if (Array.isArray(input)) {
      candidateRows = input;
    } else if (typeof input === 'object' && input !== null) {
      candidateRows = (input as { rows?: unknown }).rows;
      candidateTotal = (input as { total?: unknown }).total;
    }
  } catch {
    throw new TypeError('Invalid combobox source result');
  }
  if (!Array.isArray(candidateRows))
    throw new TypeError('Invalid combobox source result');

  const providerTotal =
    typeof candidateTotal === 'number' &&
    Number.isFinite(candidateTotal) &&
    candidateTotal >= 0
      ? Math.trunc(candidateTotal)
      : candidateRows.length;
  const rows: ComboboxSourceRow[] = [];
  let textUnits = 0;
  const limit = Math.min(candidateRows.length, MAX_SOURCE_ROWS);
  for (let index = 0; index < limit; index++) {
    try {
      // Read once: a proxy or getter-backed array must not answer differently per field.
      const candidate: unknown = candidateRows[index];
      if (typeof candidate !== 'object' || candidate === null) continue;
      const source = candidate as Record<string, unknown>;
      const value = source['value'];
      const label = source['label'];
      if (
        typeof value !== 'string' ||
        typeof label !== 'string' ||
        value.length > MAX_SOURCE_FIELD_UNITS ||
        label.length > MAX_SOURCE_FIELD_UNITS
      ) {
        continue;
      }
      const optionalText = (key: string): string | undefined => {
        const candidate = source[key];
        return typeof candidate === 'string' &&
          candidate.length <= MAX_SOURCE_FIELD_UNITS
          ? candidate
          : undefined;
      };
      let adornmentUnits = 0;
      const content = (key: string): unknown => {
        const candidate = source[key];
        const units = renderableUnits(candidate);
        if (units < 0) return undefined;
        adornmentUnits += units;
        return candidate;
      };
      const icon = content('icon');
      const start = content('start');
      const end = content('end');
      const sub = optionalText('sub');
      const markup = optionalText('html');
      const accessibleLabel = optionalText('accessibleLabel');
      const dotColor = optionalText('dotColor');
      const title = optionalText('title');
      const group = optionalText('group');
      const badgeCandidate = source['badge'];
      const badge =
        typeof badgeCandidate === 'string' &&
        badgeCandidate.length <= MAX_SOURCE_FIELD_UNITS
          ? badgeCandidate
          : typeof badgeCandidate === 'number' &&
            Number.isFinite(badgeCandidate)
          ? badgeCandidate
          : undefined;
      const units =
        adornmentUnits +
        value.length +
        label.length +
        (sub?.length ?? 0) +
        (markup?.length ?? 0) +
        (accessibleLabel?.length ?? 0) +
        (dotColor?.length ?? 0) +
        (title?.length ?? 0) +
        (group?.length ?? 0) +
        (typeof badge === 'string' ? badge.length : 0);
      if (textUnits + units > MAX_SOURCE_TEXT_UNITS) break;
      textUnits += units;
      rows.push({
        value,
        label,
        ...(sub === undefined ? {} : { sub }),
        ...(markup === undefined ? {} : { html: markup }),
        ...(icon === undefined ? {} : { icon }),
        ...(start === undefined ? {} : { start }),
        ...(end === undefined ? {} : { end }),
        ...(badge === undefined ? {} : { badge }),
        ...(accessibleLabel === undefined ? {} : { accessibleLabel }),
        ...(source['data'] === undefined ? {} : { data: source['data'] }),
        ...(dotColor === undefined ? {} : { dotColor }),
        ...(title === undefined ? {} : { title }),
        ...(group === undefined ? {} : { group }),
        ...(typeof source['disabled'] === 'boolean'
          ? { disabled: source['disabled'] }
          : {}),
      });
    } catch {
      // A hostile getter invalidates only its row; valid siblings remain usable.
    }
  }
  const total = Math.max(providerTotal, candidateRows.length);
  return { rows, total, truncated: total > rows.length };
}

/** Detail of `lr-filter`: the in-progress filter text, never the committed selection. */
export interface ComboboxFilterDetail {
  value: string;
}

export type { LyraPickerDetailValue, LyraPickerValue };

export interface LyraComboboxEventMap<Multiple extends boolean = boolean> {
  'lr-invalid': CustomEvent<null>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-clear': CustomEvent<null>;
  'lr-create': CustomEvent<{ inputValue: string }>;
  'lr-filter': CustomEvent<ComboboxFilterDetail>;
  /** `detail.data` is index-aligned with `detail.value`: `data[i]` is the opaque `data` payload
   *  behind `value[i]` (light-DOM `<lr-option data>` or an async source row's own `data`), by
   *  reference and never deep-cloned, or `undefined` for a value resolving to no live row/option. */
  'lr-input': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  /** Same detail as `lr-input`. */
  'lr-change': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  'lr-change-request': LyraComboboxEventMap<Multiple>['lr-change'];
  'lr-select': CustomEvent<Readonly<{ value: string; row: ComboboxSourceRow; data: unknown }>>;
  'lr-activate': CustomEvent<{ value: string }>;
  'lr-source-error': CustomEvent<{ error: unknown; query: string }>;
  /** A `source` call is about to be made; `signal` aborts when the request is superseded. */
  'lr-options-request': CustomEvent<{ query: string; signal: AbortSignal }>;
  /** A `source` call rejected; same moment as `lr-source-error`, in the upstream detail shape. */
  'lr-options-error': CustomEvent<{ error: unknown; request: { query: string } }>;
  'lr-retry-request': CustomEvent<null>;
  input: Event;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}
/**
 * Stable per-event aliases, so a host can name one event's type without restating the detail
 * schema (or re-deriving it from `LyraComboboxEventMap`). Each narrows with the same `Multiple`
 * parameter the component does: `LyraComboboxChangeEvent<false>`'s `detail.value` is a `string`.
 * `LyraComboboxInputEvent` names the native `input` event; typed selection details are
 * available through `LyraComboboxEventMap['lr-input']`.
 */
export type LyraComboboxChangeEvent<Multiple extends boolean = boolean> =
  LyraComboboxEventMap<Multiple>['lr-change'];
export type LyraComboboxInputEvent<Multiple extends boolean = boolean> =
  LyraComboboxEventMap<Multiple>['input'];
export type LyraComboboxSourceErrorEvent =
  LyraComboboxEventMap['lr-source-error'];

/**
 * `<lr-combobox>` — a filterable single/multi select that combines a text
 * input with a listbox. Mirrors the core `<wa-combobox>` API under `lr-`.
 *
 * Programmatic option `selected` writes update the option immediately and reconcile parent
 * selection once in the next microtask, without emitting parent value-change events.
 *
 * Options are `<lr-option value>` children. Emits native-style `change`/`input`
 * (like Web Awesome) plus `lr-show`/`lr-hide`/`lr-clear`.
 * Enter commits the highlighted option while the listbox has one; with nothing highlighted it
 * performs the implicit form submission a native text field would (see
 * `internal/submit-on-enter.ts` — the internal input is in a shadow root and has no form owner, so
 * the platform can never do it here).
 * Standard size tiers share their outer control height with sibling Lyra controls; the decorative
 * expand icon scales inside that allocation without creating an independent action target.
 * If local options or async rows change while a row is keyboard-active, the active descendant
 * clamps to the nearest enabled survivor and clears when none remain.
 * An async `source` failure renders as a disabled listbox row, not a shadow-root live region; each
 * current post-mount rejection appends the localized `comboboxLoadError` message to the shared
 * light-DOM assertive announcement sink. Raw caught error text is never exposed to users.
 * An async row (from `source` or `dataSource`) may carry `html`, rich markup rendered in place of
 * its label text as the `option-html` part. The markup always passes through the optional
 * `dompurify` peer, then a passive-content pass that removes interactive elements, network and
 * styling attributes and custom elements; a superseded result is never applied. The row keeps its
 * text `label` as its accessible name, filter text and committed text, and the rich content is
 * `aria-hidden`. While the peer loads, every row shows its plain label. When the peer is missing,
 * unusable or throws, rows stay on their plain labels (never raw markup), the listbox shows the
 * localized `comboboxRichContentUnavailable` note as `option-html-fallback`, and the same message
 * is announced once through the shared polite announcement sink.
 * The floating listbox is a nonmodal shared-overlay-manager entry. Visual stack order, Escape,
 * outside-pointer dismissal, and focus handoff are therefore owned by only the newest Lyra
 * overlay, including when another popup such as `lr-color-picker` remains open underneath it.
 * The editable combobox input exposes explicit stateful `aria-invalid`: visible error chrome wins
 * immediately, while intrinsic/custom invalidity is exposed only after interaction.
 *
 * Host `aria-describedby` targets (or, where the browser reflects ARIA element references, host
 * `ariaDescribedByElements`) supplement internal hint/error guidance on the semantic control,
 * including live target replacement and document adoption. Removing label, hint, or
 * error attributes safely omits their content while retaining native null property readback.
 * Mounted option `selected` writes immediately update the live value and submission silently;
 * reset defaults stay independent, and later default changes preserve a dirty selection.
 *
 * Composing keys stay with text editing. Options with `disabled`, `aria-disabled="true"`, `hidden`
 * or inherited or explicit inertness are unavailable through popup rows.
 * Single mode exposes one selected occurrence while retaining backing multiple-selection history.
 * In multiple mode, activating a suggestion toggles its value across equal-valued rows.
 *
 * Assigning `undefined` or `null` to `value` clears the selection. In single mode an empty
 * string selects a matching local option or async row when available and otherwise leaves the
 * control blank. A nonempty unmatched key still commits and shows a localized
 * `[part='unknown-value']` badge. The badge is suppressed until an async `source` has settled
 * for this element, or while the public `loading` property is set (for a consumer mounting
 * `<lr-option>` children asynchronously itself, with no `source` involved), and never shown for an
 * `allowCustomValue` commit, which is a sanctioned unmatched value, not a stale one. Over that same
 * unresolved window the raw value itself is withheld too -- the trigger (and any `multiple`-mode
 * tag for the same value) shows the `loadingText` placeholder instead of the raw string, since it
 * is not yet knowable whether the value is even unmatched.
 * With local options and no loading state, an unobserved slot (including SSR) renders the raw
 * committed value without an unknown badge, synthetic option or custom unknown label. The first
 * browser slot observation enables ordinary matched/unmatched presentation, even for an empty slot.
 *
 * @customElement lr-combobox
 * @slot - `<lr-option>` elements.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot help-text - Additional supporting text alongside the hint.
 * @slot error - Custom error content.
 * @slot start - Adornment at the inline-start of the trigger row, before the selected-value tags
 *   and the filter input. Slotted content is decorative chrome, not an option: `collectOptions()`
 *   only ever collects `<lr-option>` elements from the default slot.
 * @slot end - Adornment after the filter input and the built-in clear action, and before the
 *   expand icon — so consumer content never sits outboard of the dropdown chevron.
 * @slot clear-icon - Replaces the clear button's built-in icon.
 * @slot expand-icon - Replaces the dropdown indicator's built-in icon.
 * @slot empty - Replaces the status row shown while no option is available and nothing has been
 *   typed. Falls back to `empty-text`, else the localized `noMatches` copy.
 * @slot no-results - Replaces the status row shown while the typed query matches nothing. Falls
 *   back to `empty-text`, else the localized `noMatches` copy.
 * @slot loading - Replaces the status row shown while options are loading. Falls back to
 *   `loading-text`, else the localized `loading` copy.
 * @event {Event} input - Bubbling, composed, non-cancelable native input notification for filter
 * edits or selection changes.
 * @event {Event} change - Bubbling, composed, non-cancelable native notification that the user
 * committed a selection change.
 * @event lr-input - Selection changed; detail is `{ value, previousValue, data }`. Values narrow
 * with `multiple`; `data` is index-aligned with `value`, retaining each caller payload by identity.
 * @event lr-change-request - Cancelable selection proposal with `{ value, previousValue, data }`. Veto it or write the controlled value to handle the change.
 * @event lr-change - Selection committed, with the same detail as `lr-input`. Programmatic
 * writes and filter edits do not emit selection events.
 * @event lr-select - A clear-on-select row action was accepted. Detail contains the row value, row, and its data.
 * @event lr-activate - Fired on every activation of an available listbox row -- a click, or
 *   Enter on the active row -- whether or not the selection actually moved. `detail: { value }`
 *   carries the activated option's own value, always a single string even in `multiple` mode.
 *   Bubbling and composed, so a host outside the shadow tree receives it. Not cancelable: it is a
 *   notification that the user picked a row, not a veto point, and nothing in this component
 *   branches on it. In single-select mode, re-picking the already-selected row is the case
 *   `change`/`lr-change` deliberately stay silent for -- "re-run that filter" is a real intent --
 *   and it is otherwise unobservable, because the rows live in this shadow root, so a retargeted
 *   `click` names no option and a keyboard commit produces no click at all. When an activation does
 *   move the selection, `input`/`change`/`lr-change` are emitted first. Not fired for typing, for a
 *   committed custom value that matches no row, for the clear button, or for a programmatic `value`
 *   assignment.
 * @event lr-source-error - An async `source` call rejected. `detail: { error, query }` carries the
 *   raw rejection, so a host can log or report it (the rendered copy stays localized and never
 *   shows it), plus the exact query string that call was made with -- the rejected call's own
 *   query, not necessarily `this.query`/`inputValue`, which may have moved on (or been cleared by
 *   closing the listbox) by the time the rejection settles. Not cancelable — the failure has
 *   already happened and the error row is already what rendered, so there is nothing to veto.
 * @event lr-options-request - A `source`/`dataSource` call is about to be made, or a `server`-mode
 *   request starts, once per call and after the
 *   debounce. `detail: { query, signal }`; `signal` is the same `AbortSignal` the source receives and
 *   aborts when a newer request supersedes this one, when `source` is reassigned, or when the control
 *   is disconnected or adopted. Not cancelable. Emitted only while the call is still current.
 * @event lr-options-error - An async `source` call rejected; fires with `lr-source-error`.
 *   `detail: { error, request: { query } }`. Not cancelable.
 * @event lr-retry-request - Cancelable retry proposal before the default retry action. `detail: null`.
 *   The failed-load state's `[part='retry-button']` was activated. Cancelable —
 *   the built-in action calls `refresh()`, and `preventDefault()` leaves the failure on screen for
 *   a host that owns its own retry timing.
 * @method reload - `reload(): void` -- alias of `refresh()`, which in `server` mode also
 *   announces a fresh `lr-options-request`.
 * @method refresh - `refresh(): void` — re-runs the current `source` query without changing the
 *   source's identity, its debounce controller, or its delay. Queues for the next open when the
 *   listbox is closed; does not call a source while the query is below `minQueryLength`, and
 *   does nothing without a `source`.
 * @slot source-error - Replaces the built-in failed-`source` state, retry control included. Named
 *   apart from the form-control `error` slot deliberately: they are different failures and a
 *   control has to be able to show both.
 * @event lr-show - The listbox is about to open, however `open` became true. Cancelable —
 *   `preventDefault()` leaves it closed and the reflected attribute untouched.
 * @event lr-after-show - The listbox finished opening and its transition settled.
 * @event lr-hide - The listbox is about to close, however `open` became false. Conditionally
 *   cancelable: connected transitions can be vetoed on the same terms as `lr-show`; an
 *   already-removed element closing on disconnect, a failed positioning runtime, or an enforced
 *   minimum-query close cannot honour a veto. Vetoing an ordinary connected dismissal preserves the live filter query, active
 *   option, and async rows exactly.
 * @event lr-after-hide - The listbox finished closing and its transition settled.
 * @event lr-clear - The value was cleared.
 * @event {CustomEvent<{ inputValue: string }>} lr-create - Cancelable request to create a
 *   nonmatching input value. Prevent the event to supply a normalized option/value yourself.
 * @event {CustomEvent<ComboboxFilterDetail>} lr-filter - The in-progress filter text changed
 * through user input. `detail.value` is the live filter string, which is not the same thing as the
 * host's `value` (the committed selection). User-input only: typing and the clear button announce
 * it. Programmatic edits, including `setRangeText()`, are silent. `setRangeText()` preserves
 * the replaced filter text and synchronizes its query/options without changing selected value.
 * Picking a row, resetting the form, and ordinary dismissal also update the filter silently.
 * A minimum-query close instead preserves the typed filter.
 * @event {FocusEvent} blur - Re-dispatched from the internal native input as a bubbling, composed,
 * non-cancelable event.
 * @event {FocusEvent} focus - Re-dispatched from the internal native input as a bubbling, composed,
 * non-cancelable event.
 * @event lr-invalid - The combobox failed a validity check. Cancelable: calling
 * `preventDefault()` also cancels the native `invalid` event behind it, suppressing the
 * browser's own validation bubble so an app can present the failure its own way.
 * @csspart form-control - The outer wrapper around label, combobox, listbox, error and hint.
 * @cssprop [--lr-select-listbox-padding=var(--lr-space-xs)] - Inset space of the listbox.
 * @cssprop --lr-select-option-padding - Option padding, defaulting to the control's size treatment.
 * @cssprop --lr-select-option-min-block-size - Minimum option block size, defaulting to the control's size treatment.
 * @cssprop [--lr-select-option-radius=var(--lr-radius)] - Option corner radius.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the editable text
 *   surface under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Resting border while the
 *   field matches `:state(user-invalid)`; shared by every field, overridden by a component-specific
 *   invalid border where one exists.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for the control text.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - The `<label>` element.
 * @csspart label - Compatibility wrapper around the visible label content.
 * @csspart form-control-input - Compatibility wrapper around the editable control.
 * @csspart combobox - The input container (positioning anchor).
 * @csspart combobox-input - The text input.
 * @csspart start - Wrapper around the `start` adornment slot; `hidden` while nothing is slotted.
 * @csspart end - Wrapper around the `end` adornment slot; `hidden` while nothing is slotted.
 * @csspart listbox - The managed nonmodal options popover; its stack depth comes from
 *   `--lr-overlay-stack-index` with `--lr-layer-dropdown` as the standalone fallback.
 * @csspart group-label - The heading of an option group (rows sharing a `group`), named as on
 *   `lr-select` and `lr-emoji-picker` so one rule can style every grouped list.
 * @csspart option - An option row.
 * @csspart option-dot - An option row's leading status dot (when `dot-color` is set).
 * @csspart option-start - An option row's leading adornment, cloned from the source
 *   `<lr-option>`'s `start`/`prefix` slot (or an async row's `start`). Inert and aria-hidden.
 * @csspart option-end - An option row's trailing adornment, cloned from the source
 *   `<lr-option>`'s `end`/`suffix` slot (or an async row's `end`). Inert and aria-hidden.
 * @csspart option-icon - An async option row's optional decorative leading visual. Its rendered
 *   subtree remains visible but is inert and hidden from assistive technology.
 * @csspart option-label - An option row's label/sub wrapper.
 * @csspart option-sub - An option row's secondary line (when `sub` is set).
 * @csspart option-badge - An async option row's optional trailing metadata badge, and the
 *   localized "not in catalog" badge on a synthetic unmatched-value row (`with-unknown-option`).
 * @csspart option-overflow - The "+N more" indicator shown when rows are capped by `maxRender`.
 * @csspart option-html - The sanitized rich content of an async row carrying `html`; hidden from
 *   assistive technology, which reads the row's text `label` instead.
 * @csspart option-html-fallback - The localized note shown when rows carry `html` but the optional
 *   `dompurify` peer is missing or failed, so they fall back to their plain labels.
 * @csspart unknown-value - Badge shown next to the closed single-select input, or a `multiple`-mode
 *   tag, when the committed value matches no current option/row (see `isUnknownValue()`).
 * @csspart tags - The multi-select tag container.
 * @csspart tag - An individual selected tag. The "+N" overflow indicator carries both `tag` and
 *   `tag-overflow`, so `::part(tag)` styles every chip and `::part(tag-overflow)` only that one --
 *   mirrors `<lr-select>`'s identical two-part overflow chip.
 * @csspart tag-label - The wrapping/ellipsis-safe selected-tag label.
 * @csspart tag__content - Compatibility wrapper around a selected tag's visible content.
 * @csspart tag__remove-button - A tag's remove button.
 * @csspart tag__remove-button__base - Compatibility name on a tag's remove button.
 * @csspart tag__remove-button__button - Web Awesome-named alias on the same remove button.
 * @csspart tag-overflow - The "+N" indicator standing in for the selections past
 *   `max-options-visible`.
 * @csspart clear-button - The clear button.
 * @csspart expand-icon - The dropdown indicator.
 * @csspart error - Ordinary form-validation text referenced by the internal input; it is not a
 *   live region, avoiding a second announcement alongside native validation/focus feedback.
 * @csspart status - The status row shown in place of options; it also carries `empty`,
 *   `no-results` or `loading` naming which state it reports.
 * @csspart empty - The status row shown while no option is available and nothing is typed.
 * @csspart no-results - The status row shown while the typed query matches nothing.
 * @csspart loading - The status row shown while options are loading.
 * @csspart spinner - The decorative in-field spinner shown while options load and the listbox is
 *   not showing its own loading row.
 * @csspart source-error-row - The listbox row holding the failed-`source` state.
 * @csspart source-error - The shared failed-load state itself, with `source-error-base`,
 *   `source-error-icon`, `source-error-heading`, `source-error-description` and
 *   `source-error-actions` forwarded from the composed `<lr-empty>`.
 * @csspart retry-button - The retry control inside the failed-load state.
 * @csspart hint - The hint message.
 * @csspart form-control-help-text - Alias for the hint container.
 * @cssprop --lr-form-control-padding-block - Size-tier block padding used by the default input container padding.
 * @cssprop --lr-combobox-trigger-padding - Padding inside the input container.
 * @cssprop [--lr-combobox-color=inherit] - Trigger text color. Defaults to the inherited text
 *   color, and to `--lr-color-on-brand` under `appearance="accent"`.
 * @cssprop [--lr-combobox-trigger-min-height=var(--lr-form-control-height)] - Minimum
 *   input-container block size. Reads the shared form-control height ladder, so retuning
 *   `--lr-theme-form-control-height-*` moves this control and every sibling field together.
 * @cssprop --lr-combobox-trigger-height - Exact input-container height. Unset by default, which
 *   leaves `--lr-combobox-trigger-min-height` as a floor only; set it to a length to both floor and
 *   cap the row (e.g. to pixel-match `<lr-input>`/`<lr-select>` in the same toolbar). Because it is
 *   never declared by the component itself, it can be set from an ancestor or an outer-tree rule as
 *   well as inline on the element. Intended for a single-row combobox: in `multiple` mode a tag row
 *   long enough to wrap overflows the pinned box visibly (nothing is clipped or made unreachable),
 *   so leave it unset there.
 * @cssprop [--lr-combobox-font-size=var(--lr-form-control-font-size)] - Input text size, from the
 *   shared form-control size ladder.
 * @cssprop --lr-combobox-tag-padding - Selected-tag padding.
 * @cssprop --lr-combobox-tag-font-size - Selected-tag text size.
 * @cssprop [--lr-combobox-tag-bg=var(--lr-color-brand-quiet)] - Selected-tag background. Scoped
 *   independently of every other use of the shared `--lr-color-brand-quiet` token in this file.
 * @cssprop [--lr-combobox-tag-color=var(--lr-color-text)] - Selected-tag text color.
 * @cssprop [--lr-combobox-tag-radius=var(--lr-radius)] - Selected-tag corner radius.
 * @cssprop [--lr-combobox-unknown-value-border-style=dashed] - Border style of a `multiple`-mode
 *   tag whose committed value matches no current option/row.
 * @cssprop [--lr-combobox-unknown-value-border-color=var(--lr-color-border)] - Border color of the
 *   same unknown-value tag.
 * @cssprop --lr-combobox-expand-size - Decorative expand-icon box size, scaled by `size`.
 * @cssprop [--lr-combobox-gap=var(--lr-space-xs)] - Gap between the start/end adornments, tags,
 *   and filter input inside the trigger row. Unlike the size knobs above it does not vary by
 *   `size` tier. Override it to retune without a `::part(combobox)` rule.
 * @cssprop [--lr-combobox-radius=var(--lr-form-control-radius)] - Corner radius of the trigger row
 *   (`[part='combobox']`). Defaults to the shared form-control radius, which the `2xs`/`xs`
 *   tiers tighten; the `pill` attribute swaps it for `--lr-radius-pill`.
 * @cssprop [--lr-combobox-option-active-bg=var(--lr-color-brand-quiet)] - Background of a hovered
 *   or keyboard-active option row.
 * @cssprop [--lr-combobox-option-selected-bg=transparent] - Background of the currently-selected
 *   option row. Not declared on `:host`; retheme without hijacking `--lr-color-brand`.
 * @cssprop [--lr-combobox-option-selected-border-color=var(--lr-color-brand)] - Border color of the
 *   selected option row.
 * @cssprop [--lr-combobox-option-selected-color=var(--lr-color-brand)] - Text color of the
 *   selected option row.
 * @cssprop [--lr-combobox-option-selected-font-weight=var(--lr-font-weight-semibold)] - Font
 *   weight of the selected option row.
 * @cssprop [--lr-combobox-option-badge-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `[part='option-badge']` trailing metadata badge, and the "not in catalog" badge on a
 *   synthetic unmatched-value row (`with-unknown-option`).
 * @cssprop [--tag-max-size=var(--lr-size-12rem)] - Maximum inline size of a built-in selected tag.
 * @cssprop [--show-duration=var(--lr-transition-fast)] - Listbox enter-transition duration.
 * @cssprop [--hide-duration=var(--lr-transition-fast)] - Listbox exit-transition duration.
 * @cssprop [--lr-combobox-fill=var(--lr-color-surface)] - Resting background of the trigger row.
 * The `filled`/`filled-outlined` treatments default it to `--lr-color-surface-raised`; a value set
 * here wins over every treatment.
 * @cssprop [--lr-combobox-border-color=var(--lr-color-border)] - Resting border color of the
 * trigger row, `transparent` by default on the `filled` treatment.
 * @cssprop [--lr-combobox-open-border-color=var(--lr-color-brand)] - Border color of the trigger
 * row while it holds focus — the state the listbox opens in. Bound to `:focus-within` rather than to
 * `open`, so it paints on a focused row whose listbox is closed too; the name is symmetric with
 * `lr-select`'s `--lr-select-open-border-color`, which is gated on `open` itself.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` while this control is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the focus outline and
 * border cue are the accessibility answer to focus and are never replaced by it.
 * @cssprop [--lr-form-control-transition=none] - Opt-in `transition` for this field's border and halo (for
 * example `border-color 150ms, box-shadow 150ms`). Unset, nothing animates; reduced motion always disables it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 * `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 * other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 * themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * required marker.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the listbox popup. This is the public arm the popup never had: retinting it no longer means
 * retinting the page surface every card and input reads.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared floating-surface edge colour, on
 * the listbox popup. Unlike a floating panel's decorative edge, it defaults to
 * the control tier: this popup belongs to the control it opens from.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 * listbox popup.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored listbox
 * popup.
 * @cssstate blank - Matches while no value is selected.
 * @cssstate disabled - Matches while disabled directly or by an ancestor fieldset.
 * @cssstate loading - Matches while options are loading: `loading` is set or a `source` or
 *   `dataSource` request is in flight.
 * @cssstate showing-loading-row - Matches while the open listbox shows its loading row, which is
 *   when the in-field spinner is hidden.
 * @cssstate required - Matches while `required` is set, so a consumer can mark the field without
 *   duplicating that flag in their own markup.
 * @cssstate optional - Matches while `required` is not set (the complement of `required`).
 * @cssstate valid - Matches while the control satisfies its constraints.
 * @cssstate invalid - Matches while it does not — including a pristine required-and-empty
 *   combobox, exactly like native `:invalid`.
 * @cssstate user-valid - `valid`, but only after the user has interacted: blurred the filter
 *   input, committed a selection, `reportValidity()`, or a submission attempt. Not after a
 *   silent `checkValidity()` alone.
 * @cssstate user-invalid - `invalid`, but only after that same interaction — a required combobox
 *   nobody has touched yet is invalid without being styled as an error.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}, read from computed style when the listbox is positioned. Set it
 *   once on `:root`, a theme, or one clipping ancestor to change every unset combobox beneath it
 *   instead of authoring `positioning-strategy` on each instance; an explicit value on the
 *   instance always wins over it.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 *   scrolling `listbox`; set on `:root` or any ancestor to retune every internal scroll container.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the
 *   scrolling `listbox`; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by the scrolling `listbox`; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraCombobox<
  Multiple extends boolean = boolean,
> extends LyraFormControlElement<LyraComboboxEventMap<Multiple>> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    comboboxCreate: LYRA_DEFAULT_comboboxCreate,
    comboboxLabel: LYRA_DEFAULT_comboboxLabel,
    comboboxLoadError: LYRA_DEFAULT_comboboxLoadError,
    comboboxOverflow: LYRA_DEFAULT_comboboxOverflow,
    comboboxRequired: LYRA_DEFAULT_comboboxRequired,
    comboboxRichContentUnavailable: LYRA_DEFAULT_comboboxRichContentUnavailable,
    comboboxSelectedOverflow: LYRA_DEFAULT_comboboxSelectedOverflow,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    notInCatalog: LYRA_DEFAULT_notInCatalog,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    retry: LYRA_DEFAULT_retry,
    tableLoadFailed: LYRA_DEFAULT_tableLoadFailed,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-select': Object.freeze(['row', 'data']),
  });
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-select',
    'lr-input',
    'lr-change',
    'lr-change-request',
  ]);
  /** `data` carries opaque per-row caller payload -- preserve each item's identity through the
   *  frozen event envelope instead of recursively cloning unknown data, the same policy
   *  `<lr-prompt-queue>`'s `lr-queue-change` detail uses for its own `items`. */
  protected static override readonly identityEventDetailCollectionItems = Object.freeze({
    'lr-input': Object.freeze(['data']),
    'lr-change': Object.freeze(['data']),
    'lr-change-request': Object.freeze(['data']),
  });

  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, styles, srOnly];

  static override properties = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    multiple: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    value: { noAccessor: true },
    defaultValue: { attribute: 'default-value', noAccessor: true },
    name: {
      reflect: true,
      noAccessor: true,
      converter: omittedEmptyStringConverter,
    },
    maxOptionsVisible: {
      converter: blankNumberConverter(3),
      attribute: 'max-options-visible',
      noAccessor: true,
    },
    maxRender: { converter: blankNumberConverter(200), attribute: 'max-render', noAccessor: true },
    sourceDelay: { converter: blankNumberConverter(200), attribute: 'source-delay', noAccessor: true },
    // numeric-guard-exempt: alias that reads and writes sourceDelay, whose setter guards the value.
    filterDebounce: { converter: blankNumberConverter(200), attribute: 'filter-debounce', noAccessor: true },
    minQueryLength: { converter: blankNumberConverter(0), attribute: 'min-query-length', noAccessor: true },
  };

  /** Placeholder shown in the filter input while empty; hidden once a single-select value is chosen. */
  @property() placeholder = '';
  @property() label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: declaredDefaultConverter<LyraLabelDisplay>('visible') })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: declaredDefaultConverter<LyraLabelPlacement>('top') })
  labelPlacement: LyraLabelPlacement = 'top';
  @property() hint = '';
  /** Supporting text used when the hint property is empty. */
  @property({ attribute: 'help-text' }) helpText = '';
  @property({ attribute: 'error-text' }) errorText = '';
  /** Whether the listbox is open. Disabled, readonly, or below-minimum queries reject direct
   * reopen attempts, including a synchronous fieldset cascade. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const old = this._open;
    this._open = Boolean(next) && !this.readonly && !isLiveDisabled(this) && this.meetsMinimumQuery(this.query);
    if (this._open === old) {
      if (next && !this._open && this.hasAttribute('open'))
        this.removeAttribute('open');
      return;
    }
    this.requestUpdate('open', old);
  }
  /** Allows a nonmatching query to be created as a new option through the cancelable `lr-create`
   * veto point. The default action appends and selects an `<lr-option>`. */
  @property({ type: Boolean, attribute: 'allow-create' }) allowCreate = false;
  /** Treats single-select row picks as actions. Reports the pick and clears the query and selection.
   * Free-text commits and multiple selection keep their usual behavior. */
  @property({ type: Boolean, attribute: 'clear-on-select' }) clearOnSelect = false;
  /** Lets a single-select combobox commit arbitrary text without adding an option. */
  @property({ type: Boolean, attribute: 'allow-custom-value' })
  allowCustomValue = false;
  /**
   * What a single-select pick commits. `'value'` (the default) commits the picked option's
   * `value`. `'text'` turns the control into a free-text field with suggestions: a pick writes the
   * option's label into `value` (so the form value is the text) and reports the option's `data` in
   * the `lr-change` detail, typed text is committed on Enter or when focus leaves, and the text is
   * kept after blur and is editable in place when the list reopens. `'text'` already accepts any
   * text, so it needs no `allow-custom-value`. An empty-string `value` is no value in this mode.
   * Ignored while `multiple` is set. Unsupported values normalize to `'value'`.
   * @default 'value'
   */
  @property({ converter: COMBOBOX_COMMIT, reflect: true })
  get commit(): LyraComboboxCommit {
    return this._commit;
  }
  set commit(next: LyraComboboxCommit) {
    const normalized = COMBOBOX_COMMIT.normalizeReflected(this, 'commit', next);
    const old = this._commit;
    if (old === normalized) return;
    this._commit = normalized;
    if (this.commitsText && this.requestedValues.includes('')) this.setValue([], false);
    this.requestUpdate('commit', old);
  }
  private _commit: LyraComboboxCommit = 'value';
  /**
   * Appends every committed value that no option or async row claims to the end of the listbox as
   * a synthetic, re-selectable row badged with the localized `notInCatalog` text -- the policy
   * `<lr-model-select>` already ships.
   *
   * Off by default, because it adds a row to a listbox that has always rendered only real options.
   * Turn it on wherever a stored value can outlive its catalog entry: without it, the out-of-list
   * value is visible on the trigger but absent from the listbox, so a user who opens the listbox
   * has no way back to the value they arrived with.
   * @default false
   */
  @property({ type: Boolean, attribute: 'with-unknown-option', reflect: true })
  withUnknownOption = false;
  /**
   * Renders the label for a committed value that matches no option or row.
   *
   * The existing tag/option renderers cannot serve this case: they are handed a matched option,
   * which by definition does not exist here, so the raw value string was the only thing left to
   * render. This hook applies everywhere that value's label appears -- the trigger, a `multiple`
   * tag, and the synthetic listbox row -- and is used only while the value is genuinely unmatched,
   * so it can never override a real option's own label. A blank return falls back to the raw
   * value, exactly as no hook at all would, and so does a non-string return or a throw. Caller-supplied text: it is not localized here. Not
   * consulted while an async `source` fetch has never yet resolved for this element, or while
   * `loading` is `true` -- the value is not yet known to be unmatched at all, so `loadingText`
   * renders instead (see `isUnknownValue()`).
   */
  @property({ attribute: false }) getUnknownLabel?: (value: string) => string;
  /**
   * Whether a committed value's real label may still be pending -- e.g. the `<lr-option>` catalog
   * behind it is still being fetched/mounted asynchronously (with no `source` involved) and simply
   * hasn't arrived yet. Mirrors `<lr-select>`'s own `loading` property. While `true`, a committed
   * value that currently matches no option/row (the same condition `isUnknownValue()` tests)
   * renders the localized `loadingText` placeholder in the trigger label or the relevant `multiple`
   * tag instead of the raw value, and is not flagged with the dashed/italic
   * `notInCatalog`/`[part='unknown-value']` badge a genuinely unmatched value gets -- "not yet
   * resolved" is a different state from "known to be missing". The open listbox shows the same
   * loading row a `source` fetch in flight shows. Independent of `source`'s own async lifecycle:
   * either condition alone is enough to suppress the unknown-value presentation. Never mutates
   * `value`/`selectedOptions` itself, and does not itself disable the trigger. Reflected so
   * `:host([loading])` is available as a styling hook.
   * @default false
   */
  @property({ type: Boolean, reflect: true }) loading = false;

  private _appearance: LyraAppearance = 'outlined';
  /**
   * Visual treatment shared with other Lyra form controls -- the full five-value `LyraAppearance`
   * vocabulary, matching `<lr-select>`'s trigger (its nearest sibling, sharing `<lr-option>`
   * children). A raw attribute/property write outside this set, including a typo, clamps to the
   * `'outlined'` default rather than silently rendering unstyled.
   * @default 'outlined'
   */
  @property({ converter: APPEARANCE, reflect: true })
  get appearance(): LyraAppearance {
    return this._appearance;
  }
  set appearance(next: LyraAppearance) {
    const normalized = APPEARANCE.normalizeReflected(this, 'appearance', next);
    const old = this._appearance;
    this._appearance = normalized;
    if (normalized === old) return;
    this.requestUpdate('appearance', old);
  }
  /** Preferred vertical side for the floating listbox. An unsupported attribute value, or removing
   * the attribute, restores `bottom`; any value other than `top` places it below. */
  @property({ reflect: true, converter: COMBOBOX_PLACEMENT })
  placement: LyraComboboxPlacement = 'bottom';
  /**
   * Copies the trigger's width, height, or both onto the listbox -- the same property
   * `<lr-dropdown>`/`<lr-popup>` spell. Unset (the default), the listbox sizes to its own content,
   * clamped between `--lr-size-12rem` and `--lr-size-28rem`. Set `sync="width"`
   * so a full-width trigger with short option labels gets a listbox that aligns to its own edges
   * instead of floating narrower in the middle -- the width clamp described above no longer
   * applies while this is set, since the anchor's own width is now the intentional bound. Changes
   * apply live while the listbox is open. An unsupported value, or removing the attribute, unsets it.
   * @default undefined
   */
  @property({ reflect: true, converter: COMBOBOX_SYNC })
  get sync(): PlaceSync | undefined { return this._sync; }
  set sync(next: PlaceSync | undefined) {
    const normalized = COMBOBOX_SYNC.normalizeReflected(this, 'sync', next);
    const old = this._sync;
    if (old === normalized) return;
    this._sync = normalized;
    this.requestUpdate('sync', old);
  }
  private _sync?: PlaceSync;
  private readonly strategy = new PositioningStrategyState(this, 'fixed');
  /**
   * CSS positioning scheme the listbox is laid out with -- the property `<lr-select>`,
   * `<lr-popover>`, `<lr-dropdown>`, `<lr-tooltip>` and `<lr-color-picker>` all spell the same way.
   * `fixed` (this control's default, and what it has always rendered) positions against the
   * viewport and escapes most clipping ancestors, which is why it suits a typeahead list that
   * usually lives inside a scrollable region; `absolute` positions against the nearest containing
   * block and scrolls with it. An unsupported value resolves back to the default. Like
   * `placement`, a change takes effect the next time the listbox opens.
   *
   * This reports only the instance's own authored value (or the default). When the instance sets
   * nothing, the listbox is placed with the `--lr-positioning-strategy` cascading custom property
   * honoured ahead of that default -- see that `@cssprop`.
   *
   * No `hoist` alias, deliberately, unlike `<lr-select>`. There it is Shoelace's established
   * spelling; here it would be a boolean whose default is `true`, so the attribute could only ever
   * express the value the control already has. Use `positioning-strategy="absolute"` to opt out.
   * @default 'fixed'
   */
  @property({
    attribute: 'positioning-strategy',
    reflect: true,
    converter: positioningStrategyConverter,
  })
  get positioningStrategy(): PlaceStrategy {
    return this.strategy.value;
  }
  set positioningStrategy(next: PlaceStrategy) {
    this.strategy.set(next);
  }
  /**
   * Shows the open listbox in the browser top layer wherever the native Popover API exists, so it
   * paints above every page layer whatever the stacking contexts around it. Use it inside a fixed
   * or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked higher
   * would otherwise cover: such an ancestor is only a stacking context, not a containing block, so
   * the automatic top-layer escape never applies, and no `z-index` on the listbox can lift it out
   * of that ancestor's context. While set, the listbox is placed with the `fixed` strategy
   * whatever `positioning-strategy` resolves to; no DOM node moves, so anchoring, RTL placement,
   * focus, Escape and the show/hide transition are unchanged. It stays promoted through its hide
   * transition and leaves the top layer once it settles closed. Stacking contexts are deliberately
   * not detected automatically. Without native Popover API support the listbox keeps its ordinary
   * `z-index` stacking. Same contract as `<lr-popover>`'s `top-layer`. Changes apply live while
   * open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  /** Visual size — the library-wide `2xs`–`xl` ladder shared with `lr-input`/`lr-select`. The
   *  Web Awesome / Shoelace spellings `small`/`medium`/`large` are accepted for `s`/`m`/`l`, so a
   *  migration is a tag rename with no attribute rewrite. Removing the attribute restores `m`. */
  @property({ reflect: true, converter: declaredDefaultConverter<LyraSize>('m') }) size: LyraSize = 'm';
  /** Rounds the trigger row's corners to a full pill, mirroring `lr-input`'s own `pill`. It is a
   *  single override of `--lr-combobox-radius`, so a consumer setting that property directly still
   *  wins for a bespoke shape. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Show a clear button while the combobox has something to clear on either axis: a committed
   *  selection, or visible filter text (the open listbox in single-select, any time in `multiple`
   *  mode — a closed single-select shows the selected label, not the query, so a stale query alone
   *  never surfaces the button). Clearing a selection emits `input`/`change`/`lr-clear`; clearing
   *  filter text emits `lr-filter` with an empty `value`; each fires only for the axis that
   *  actually changed. Named after Shoelace's `clearable`; Web Awesome spells the same idea
   *  `with-clear`, which is accepted as an alias so either migration keeps working. */
  @property({ type: Boolean, reflect: true }) clearable = false;
  /** Web Awesome's spelling of {@link clearable}, accepted so a mechanical `wa-` → `lr-` rename
   *  does not silently drop the clear button. Prefer `clearable` in new code. */
  @property({ type: Boolean, attribute: 'with-clear' }) withClear = false;
  /** SSR slot-presence hint for label content. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for hint content. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** Custom selected-tag renderer in multiple mode. Returned strings stay text, never markup. */
  @property({ attribute: false }) getTag?: LyraComboboxTagRenderer;
  /** Additional JavaScript validators run after the intrinsic `required` constraint — the same
   * contract `lr-date-input` implements. Accepts a function, an object with
   * `validate(value, input)`, or the mapped object-validator shape with `checkValidity(input)` and
   * `{ isValid, message, invalidKeys }` results. Object validators can list host
   * `observedAttributes` that should trigger live revalidation. */
  @property({ attribute: false }) validators: LyraComboboxValidator[] = [];
  /** Native editing-assistance attributes forwarded to the wrapped input. */
  @property({ useDefault: true }) autocomplete = 'off';
  @property({ attribute: 'inputmode' }) override inputMode = '';
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Native spellchecking forwarded to the filter input. Attribute removal restores this
   * component's declared `false` default instead of the converter's native-HTML `true` fallback. */
  @property({ converter: comboboxSpellcheckConverter, useDefault: true })
  override spellcheck = false;
  @property() override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Optional no-match copy override. Omission localizes `noMatches`; a supplied string, including
   * `"No matches"` or `""`, renders verbatim. */
  @property({ attribute: 'empty-text' }) emptyText?: string;
  /** Optional loading-copy override. Omission localizes `loading`; a supplied string, including
   * `"Loading…"` or `""`, renders verbatim. Shown both in the listbox's own loading row and, for a
   * committed value a `source` fetch has never resolved (see `labelFor()`), in place of the raw
   * value on the trigger/tags -- the same key covers both spots. */
  @property({ attribute: 'loading-text' }) loadingText?: string;
  /** Optional capped-list copy override. Omission localizes `comboboxOverflow`; a supplied string,
   * including the built-in English template or `""`, wins verbatim after `{n}` interpolation. */
  @property({ attribute: 'overflow-text' }) overflowText?: string;
  /** Custom predicate `(option, query) => boolean` that replaces the built-in text match when set; `null` uses the built-in folded match. */
  @property({ attribute: false }) filter: OptionFilter | null = null;
  /** Optional bounded async row source. Receives `{ signal, limit: 2000 }`; may return a legacy
   * readonly row array or `{ rows, total? }`. Results are clone-normalized under row/text ceilings. */
  @property({ attribute: false }) source: ComboboxSource | null = null;

  /** How source suggestions behave during a changed query's debounce. `keep` retains them until
   * the request starts. `loading` immediately replaces them with the loading status and prevents
   * activation of the old rows. Applies to `source` and `dataSource`. An unsupported attribute
   * value, or removing the attribute, restores `keep`.
   * @default 'keep' */
  @property({ attribute: 'stale-results', converter: STALE_RESULTS }) staleResults: ComboboxStaleResults = 'keep';

  /**
   * Async option provider in the single-argument call shape: it receives `{ query, signal }` and
   * returns options, or a promise of them. Accepted results are option objects
   * (`{ value, label, disabled? }`, plus any other `source` row field), option elements, a
   * `{ rows, total }` envelope, or a string of option markup. Elements and markup contribute only
   * their `value` attribute, label text and `disabled` state; markup is parsed into an inert
   * document and is never inserted, so it cannot run script; only its top-level `<option>` or
   * `*-option` elements become rows. Only the first 2,000 elements or markup options are read
   * (the reported total counts them all), and an element whose reads throw drops only its own
   * row. Results then pass the same row and text ceilings as `source`.
   *
   * It drives the same async pipeline as {@link source} -- debounce, `lr-options-request`,
   * cancellation, the loading and failed states -- and assigning either provider replaces the
   * other: this property reads `null` once `source` is assigned. `source` keeps its own
   * `(query, { signal, limit })` call shape.
   * @default null
   */
  @property({ attribute: false })
  get dataSource(): ((request: ComboboxRequest) => Promise<ComboboxOptions> | ComboboxOptions) | null {
    return this.dataSourceAdapter !== null && this.source === this.dataSourceAdapter
      ? this._dataSource
      : null;
  }
  set dataSource(next: ((request: ComboboxRequest) => Promise<ComboboxOptions> | ComboboxOptions) | null) {
    if (typeof next !== 'function') {
      if (this.dataSourceAdapter !== null && this.source === this.dataSourceAdapter) this.source = null;
      this._dataSource = null;
      this.dataSourceAdapter = null;
      return;
    }
    const provider = next;
    const adapter: ComboboxSource = (query, { signal }) => {
      const owner = this.ownerDocument.defaultView ?? window;
      return Promise.resolve(provider({ query, signal })).then(
        (result) => dataSourceResultToRows(result, owner) as readonly ComboboxSourceRow[] | ComboboxSourceResult
      );
    };
    this._dataSource = provider;
    this.dataSourceAdapter = adapter;
    this.source = adapter;
  }
  private _dataSource: ComboboxDataSource | null = null;
  private dataSourceAdapter: ComboboxSource | null = null;
  /**
   * Server mode without a provider function: client-side filtering is switched off (`filter` is
   * ignored and every `<lr-option>` child is shown), and each request is announced through
   * `lr-options-request` instead. Typing requests after the `source-delay`/`filter-debounce`
   * wait; opening the listbox and `reload()` request at once. Scheduling a request sets `loading`;
   * the host replaces the `<lr-option>` children for `detail.query` and then sets `loading` back to
   * `false`. A request whose `detail.signal` has aborted was superseded, so its answer should be
   * dropped. While `loading` is set and options are already shown, they stay visible and the
   * in-field `spinner` reports the request; the `loading` row appears only while no option is shown.
   * A `source` or `dataSource` provider takes precedence over this flag.
   * @default false
   */
  @property({ type: Boolean, reflect: true }) server = false;

  /**
   * The option the keyboard is currently on (the `aria-activedescendant` row), or `undefined`
   * while no row is active, the listbox is closed, or the active row has no `<lr-option>` behind
   * it -- an async `source`/`dataSource` row or a synthetic create/unknown-value row. It becomes
   * `undefined` as soon as that option stops being available, for example when a response removes
   * it, and Enter then does nothing to it.
   *
   * Assigning an option moves the keyboard highlight to its row while the listbox is open and the
   * option is shown and available; assigning anything else, including `undefined`, clears the
   * highlight. The write selects nothing and emits no event.
   */
  get currentOption(): LyraOption | undefined {
    if (!this.open || this.activeIndex < 0 || !this.listboxRendered) return undefined;
    const row = this.navigableRows(this.renderedRows.rows)[this.activeIndex];
    return row && !row.createInput && row.unknownValue === undefined
      ? this.sourceOptionsByRow.get(row)
      : undefined;
  }
  set currentOption(next: LyraOption | undefined) {
    const navigable =
      this.open && this.listboxRendered && next ? this.navigableRows(this.renderedRows.rows) : [];
    this.activeIndex = navigable.findIndex((row) => this.sourceOptionsByRow.get(row) === next);
  }

  /** Server mode without a provider: requests are announced, never answered here. */
  private get serverRequests(): boolean {
    return this.server && !this.source;
  }

  /** Web Awesome's boolean `autocorrect` IDL; its HTML attribute uses `on`/`off`. */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean) {
    this.autocorrectState.set(next);
  }
  /** Lowercase mapped IDL aliases for the remaining camel-case native spellings. */
  declare inputmode: string;
  declare enterkeyhint: string;

  /** Live text in the native filter input. Programmatic writes are event-silent.
   * @default '' */
  get inputValue(): string {
    return this.query;
  }
  set inputValue(next: string) {
    this.explicitInputValue = true;
    this.query = next ?? '';
    // A user edit can leave the native field away from the text Lit last committed, and Lit skips
    // a binding whose value is unchanged since that commit (a filter listener restoring the
    // previous text, say). The programmatic write is authoritative for the field, like
    // `setRangeText()`.
    const input = this.inputEl;
    if (input && input.value !== this.query) input.value = this.query;
    this.activeIndex = -1;
    if (this.source || this.serverRequests) this.runSource(this.query);
    this.requestUpdate();
  }

  // The in-progress filter text. Public read access is the `lr-filter` event
  // rather than a property, so consumers never have to reach into the shadow
  // input for it. Exactly two writers are user-driven and therefore emit:
  // `onInput()` (typing) and `clear()` (the clear button, but only when the
  // query it blanks was actually non-empty). Every other assignment below --
  // `setRangeText()` (a programmatic editing API; native
  // `<input>.setRangeText()` likewise fires no `input` event),
  // `formResetCallback()`, `hide()`, and `pickRow()`'s two commit resets -- is
  // the component blanking its own filter, never the user driving it, so none
  // of them emit.
  private _query = '';
  @state()
  private get query(): string { return this._query; }
  private set query(next: string) {
    const old = this._query;
    if (next === old) return;
    this._query = next;
    this.requestUpdate('query', old);
    this.enforceMinimumQuery(true);
  }
  /** Public `inputValue` and `setRangeText()` writes remain visible while closed; stale user filter
   * text left behind by a direct `open = false` write does not. */
  private explicitInputValue = false;
  /** `commit="text"`: the user has edited the text since the last commit or close. */
  private textEdited = false;
  @state() private activeIndex = -1;
  @state() private options: LyraOption[] = [];
  @state() private optionsObserved = false;
  // Set on the combobox input's first `blur`; gates the `data-invalid`
  // reflection below so validity styling never flashes on first render.
  @state() private touched = false;
  // Bumped whenever validity is recomputed outside a property write (an observed-attribute change
  // seen by a `validators` entry), so `updated()`'s `data-invalid` reflection re-runs for it.
  // oxlint-disable-next-line no-unused-private-class-members -- each bump schedules a render; tests read the count to prove revalidation ran.
  @state() private validityRevision = 0;
  private validatorAttributeObserver?: () => void;
  // Applies to `form-control-label` too: leaving that box visible would orphan its required
  // asterisk. The default option slot keeps its identity-aware collection handler below.
  private readonly slotPresence = new SlotPresenceController(this);
  /** True while a `source` fetch is actively in flight. Distinct from the public {@link loading}
   *  property, which a consumer sets directly; combined with it wherever a loading state is read. */
  @state() private sourceLoading = false;
  /**
   * True while the last `source` call rejected and the popup shows the retry state instead of rows.
   *
   * The popup swaps `role="listbox"` for `role="dialog"` (and the input gains the matching
   * `aria-haspopup="dialog"`) for exactly that span, because the failure state's retry `button` is
   * not a valid listbox child -- axe's `aria-required-children` fails outright on it. `dialog` is
   * one of the four popup roles WAI-ARIA allows a `role="combobox"` to own, so the still-expanded
   * `aria-controls` target keeps a valid owner; `role="presentation"` would leave the expanded
   * popup with none. `aria-activedescendant` is dropped over the same span: no option row renders
   * while the failure state is the only content, so any retained active index would be a dangling
   * idref.
   */
  @state() private sourceFailed = false;
  private sourceResult?: { query: string; source: ComboboxSource };

  private get hidesStaleSourceResults(): boolean {
    return Boolean(this.source) && this.staleResults === 'loading';
  }

  private get sourceRowsAreStale(): boolean {
    return this.hidesStaleSourceResults &&
      (this.sourceResult?.source !== this.source || this.sourceResult?.query !== this.query);
  }

  private get sourceErrorShown(): boolean {
    return this.sourceFailed && !this.sourceRowsAreStale;
  }

  private get pending(): boolean {
    if (this.loading || this.sourceLoading) return true;
    if (!this.sourceRowsAreStale) return false;
    const request = this.sourceDebounce.pendingValue;
    return request?.source === this.source && request?.query === this.query;
  }

  /**
   * True once a `source` call has settled at least once (success or rejection) since the last
   * time `source` itself was assigned. Distinguishes "not yet known" (this stays `false`, from
   * mount through the debounce delay and the in-flight call) from "genuinely unknown" (a real
   * settle happened and the value still matched nothing) -- see `isUnknownValue()` and
   * `labelFor()`, which both key off it instead of the narrower `loading` flag so the raw value
   * never leaks, badged or not, before the first real answer comes back.
   */
  @state() private sourceEverSettled = false;
  @state() private asyncRows: ComboboxSourceRow[] = [];
  private _sourceTotal = 0;
  private _sourceTruncated = false;
  private readonly sourceErrorAnnouncements = new AnnouncementSinkController(this, { eager: ['assertive'] });
  /** Sanitized `html` markup for the current async rows, keyed by row identity. A row absent here
   *  renders its plain `label`: the fail-closed default while the sanitizer loads or after it fails. */
  @state() private rowHtml: ReadonlyMap<ComboboxSourceRow, string> = new Map();
  /** True when the current rows carry `html` the sanitizer peer could not render. */
  @state() private rowHtmlUnavailable = false;
  @query('[part="combobox-input"]') private inputEl?: HTMLInputElement;
  // The default (unnamed) slot carrying `<lr-option>` children -- read once from `firstUpdated()`
  // in addition to its own `@slotchange` listener; see `collectInitialSlotAssignment`'s doc.
  @query('slot:not([name])') private optionsSlot?: HTMLSlotElement;
  /** The debounced `source()` call. Scheduled on -- and cancelled through -- the realm this
   *  combobox lives in at the time, so a combobox adopted into another document neither leaves a
   *  task behind on the old realm nor loses the ability to cancel the new one. */
  private readonly sourceDebounce = new DebounceController<ComboboxSourceRequest>(
    0,
    (request) => this.runSourceRequest(request),
    () => this.ownerDocument.defaultView,
  );
  private sourceToken = 0;
  /** A `refresh()` asked for while the listbox was closed. Held rather than run, because a closed
   *  combobox deliberately does not fetch -- the same convention that already governs the
   *  open-driven first query -- and replayed on the next open. */
  private refreshQueued = false;
  /** Aborted when a newer query supersedes the in-flight one, or on disconnect, so the source's
   *  own `fetch` can cancel. */
  private sourceAbort?: AbortController;
  // Guards the proactive `asyncRows` warm-up in `willUpdate()` below so it
  // fires at most once per mount instead of re-running (and endlessly
  // resetting the debounce timer) on every subsequent render while the fetch
  // is still in flight.
  private _sourceWarmed = false;
  private _selectedLabelCache = new Map<string, string>();
  private _selectedRowCache = new Map<string, ComboboxSourceRow>();
  /** A structured selection assigned before local options or async rows became available. */
  private pendingSelectedRowValues?: string[];
  /** The rows of the latest render, indexed by each option's `data-index` for the delegated click. */
  private _renderedRows: readonly ComboboxSourceRow[] = [];

  private internals: ElementInternals;
  private _open = false;
  private validityController: FormControlController;
  /** Consumer-supplied validation message reflected through `custom-error`. */
  declare customError: string | null;
  // Tracked separately from the consumer's own `disabled` -- a native
  // `<input>`'s own `disabled` IDL property/attribute is never mutated by
  // fieldset cascading, so a consumer's explicit `disabled` must survive the
  // fieldset re-enabling (see `formDisabledCallback` below).
  private _fieldsetDisabled = false;
  private listId = nextId('combobox-list');
  private inputId = nextId('combobox-input');
  private cleanup?: () => void;
  @state() private listboxPositioned = false;
  private positioningGeneration = 0;
  private positioningReady: Promise<boolean> = Promise.resolve(false);
  private resolvePositioningReady?: (positioned: boolean) => void;
  private overlayHandle?: OverlayHandle;
  private restoreFocusOnClose = true;
  private restoringOverlayFocus = false;
  private readonly popupController = new PopupController({
    host: this,
    popup: () => this.renderRoot.querySelector('[part="listbox"]'),
    emit: (name, cancelable) => emitPopupEvent(this, name, cancelable),
    onPointer: outsidePressHandler(this, {
      overlay: () => this.overlayHandle,
      dismiss: () => {
        this.restoreFocusOnClose = false;
        void this.hide();
      },
    }),
  });
  @state() private listboxHidden = true;
  /** Rows mount on first open, so a closed picker with hundreds of options stays cheap. */
  @state() private listboxRendered = false;

  private _isFirstUpdate = true;
  private openVetoed = false;
  /** A positioning failure cannot keep the listbox open, even if ordinary dismissal is vetoed. */
  private closeAfterPositioningFailure = false;
  private minimumQueryClosePending = false;
  private minimumQueryCloseUnpainted = false;
  /** Set only by `hide()`. Cleanup is applied in `willUpdate()` after `lr-hide` accepts the close,
   * so a veto remains an atomic no-op for the query, active row, and async result set. */
  private closeCleanupPending = false;
  private requestedValues: string[] = [];
  /** Keep an empty binding available to options arriving after the property was assigned. */
  private get _selected(): readonly string[] {
    if (!this.requestedValues.includes('')) return this.requestedValues;
    const matched = this.source
      ? this.asyncIndex.has('') || this._selectedRowCache.has('')
      : this.optionIndex.values.has('');
    if (matched) return this.requestedValues;
    if (!this.multiple) return NO_SELECTION;
    return this.requestedValues.filter((value) => value !== '');
  }
  private multiplePreferences: readonly (ComboboxOccurrence | undefined)[] = [];
  private singleSelectedOption?: LyraOption;
  private readonly sourceOptionsByRow = new WeakMap<ComboboxSourceRow, LyraOption>();
  private _valueDirty = false;
  private _multiple = false;
  private _disabled = false;
  private _required = false;
  private _readonly = false;
  // What `form.reset()` restores to. Captured exactly once, from whatever
  // `<lr-option selected>` markup was present the first time slotted
  // options are collected (mirrors native `<select><option selected>`) —
  // never from the `value` setter, so a user picking an option (even the
  // very first pick on an initially-unselected combobox) can't itself
  // become the reset default (native `defaultValue`/`defaultSelected`
  // semantics: only declarative/attribute state feeds the default, plain
  // property assignment never does).
  private _defaultSelected: string[] = [];
  private _defaultCaptured = false;
  private explicitDefault = false;
  // A restored value must win over declarative selected markup collected by
  // the first asynchronous slotchange. Cleared by the next ordinary value write.
  private _restoredStateActive = false;

  // Hand-written accessor (mirrors the `value` accessor below, and the
  // `FormAssociated.name` in `../../internal/form-associated.ts`): a
  // form-associated custom element's submitted entry name is resolved by the
  // browser from the live `name` *content attribute*, read synchronously at
  // FormData-construction/submit time (see `syncFormValue()` below) -- Lit's
  // async (microtask-deferred) `reflect: true` alone would leave a
  // property-only assignment like `el.name = 'b'` invisible to a same-tick
  // `new FormData(form)`/submit, so the attribute write happens here instead.
  private _name = '';
  private validationTargetOverride?: HTMLElement;
  // `noAccessor` hand-rolled accessors (mirrors `name`/`multiple`/etc. above): these feed
  // virtualization/render-limiting logic (`shownTags.slice`, `renderedRows`'s cap) directly, so a
  // NaN/negative value must never reach it -- sanitized synchronously here via `finiteCount`
  // rather than left for Lit's default async field setter to hand through unchecked.
  /**
   * Bounds the popup to roughly this many option rows, leaving the rest reachable by scrolling.
   *
   * This is the third and last of three similarly-named caps, which is exactly the confusion this
   * property exists to end -- each does something different:
   * - `visibleOptions` (this one) caps how many suggestion rows are **visible** at once. Purely
   *   presentational: every row is still rendered and still reachable by scrolling.
   * - `maxOptionsVisible` caps how many **selected tags** are shown in multi-select before the
   *   "+N" summary. Nothing to do with the suggestion list.
   * - `maxRender` caps how many suggestion rows are **rendered into the DOM at all**, as a
   *   performance ceiling; rows past it do not exist and are summarized by `option-overflow`.
   *
   * Unset imposes no bound of its own, leaving the listbox's existing max-height behavior exactly
   * as it was. Zero, negative, and non-finite values normalize to unset rather than collapsing the
   * popup.
   */
  @property({ converter: blankNumberConverter(undefined), attribute: 'visible-options' }) visibleOptions?: number;

  private _maxOptionsVisible = 3;
  private _maxRender = 200;
  private _sourceDelay = 200;
  private _minQueryLength = 0;

  constructor() {
    super();
    // The accessor-backed default still reflects, as it did as a plain reflected field.
    this.requestUpdate('commit', undefined);
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    new GlassScrollLayer(this, '[part="listbox"]', () => this.open);

  }

  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** Native element used as the constraint-validation focus anchor. */
  get validationTarget(): HTMLElement | undefined {
    return this.validationTargetOverride ?? this.inputEl ?? undefined;
  }
  set validationTarget(next: HTMLElement | undefined) {
    this.validationTargetOverride = next ?? undefined;
    this.validityController.refreshAnchor();
  }

  /** Clears consumer-supplied validity and restores the current intrinsic constraints. */
  resetValidity(): void {
    this.validityController.setCustomValidity('');
    this.updateValidity();
  }

  /** The internal native filter input, for direct DOM access when needed. */
  get input(): HTMLInputElement | null {
    return this.inputEl ?? null;
  }

  get selectionStart(): number | null {
    return this.inputEl?.selectionStart ?? null;
  }

  set selectionStart(value: number | null) {
    if (this.inputEl) this.inputEl.selectionStart = value;
  }

  get selectionEnd(): number | null {
    return this.inputEl?.selectionEnd ?? null;
  }

  set selectionEnd(value: number | null) {
    if (this.inputEl) this.inputEl.selectionEnd = value;
  }

  get selectionDirection(): LyraComboboxSelectionDirection | null {
    // Preserve the published pre-render sentinel while keeping the established accessor type.
    return this.inputEl?.selectionDirection as LyraComboboxSelectionDirection | null;
  }

  set selectionDirection(value: LyraComboboxSelectionDirection | null) {
    if (this.inputEl) this.inputEl.selectionDirection = value;
  }


  /** A disabled or readonly control cannot stay open, so closing it is policy, not a request. */
  private get interactionBarred(): boolean {
    return isLiveDisabled(this) || this.readonly;
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.inputEl?.focus(options);
  }

  override blur(): void {
    this.inputEl?.blur();
  }

  /** Activates the trigger the same way a real mouse click on `[part='combobox']` would --
   *  focuses the filter input and opens the listbox (mirrors `onComboMouseDown` below). Without
   *  this override, `HTMLElement.prototype.click()` on the host is a no-op: a custom element has
   *  no native click activation behavior of its own, so a generic form-submit helper, test
   *  utility, or automation script calling `.click()` on `<lr-combobox>` directly (rather than on
   *  its shadow-internal parts) would otherwise silently do nothing. */
  override click(): void {
    if (isLiveDisabled(this)) return;
    this.inputEl?.focus();
    void this.show();
  }

  /** Selects all text in the filter input. */
  select(): void {
    this.input?.select();
  }

  /** Sets the native filter input selection. */
  setSelectionRange(start: number | null, end: number | null, direction: LyraComboboxSelectionDirection = 'none'): void {
    this.input?.setSelectionRange(start, end, direction);
  }

  setRangeText(replacement: string): void;
  setRangeText(
    replacement: string,
    start: number,
    end: number,
    selectMode?: SelectionMode
  ): void;
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectMode?: SelectionMode
  ): void {
    const input = this.inputEl;
    if (!input) return;
    setNativeRangeText(input, replacement, start, end, selectMode);
    this.explicitInputValue = true;
    this.query = input.value;
    this.activeIndex = -1;
    if (this.source || this.serverRequests) this.runSource(this.query);
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | undefined {
    return this.validationTarget;
  }

  private localDescriptionIds = '';
  private externalDescriptionLease?: NativeControlDescriptionLease;

  private syncExternalDescription(): void {
    if (!this.isConnected) return;
    const target = this.renderRoot.querySelector<HTMLElement>('[part="combobox-input"]');
    if (!target) return;
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(target);
    else this.externalDescriptionLease = acquireNativeControlDescription(this, target, () => this.localDescriptionIds);
  }

  private releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncExternalDescription();
    this.updateValidity();
    // A reconnect rebuilds the observer against the (possibly new) owning document.
    if (this.hasUpdated) this.syncValidatorAttributeObserver();
    if (this.hasUpdated) {
      queueMicrotask(() => {
        if (this.open) this.reconnectOpenPopup();
        else if (
          this.source &&
          this.requestedValues.length &&
          this.asyncRows.length === 0
        ) {
          this.runSource('');
        }
      });
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.popupController.cancel();
    this.releaseExternalDescription();
    if (this.hasUpdated) this.syncExternalDescription();
    this.listboxPositioned = false;
    this.invalidateListboxPositioning();
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    this.clearSourceTimer();
    this.sourceToken += 1;
    this.sourceLoading = false;
    this.sourceAbort?.abort();
    this.sourceAbort = undefined;
    this.sourceErrorAnnouncements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed); // no-op in LyraElement/ReactiveElement today, but a future mixin's
    // willUpdate() layered under this class must still run.
    // `hasUpdated` flips to `true` before `updated()` even sees its first
    // call, so it can't distinguish "just mounted" from "just changed" there
    // -- capture that distinction here, while it's still reliable, for
    // `updated()`'s `open`-handling below to consult.
    this._isFirstUpdate = !this.hasUpdated;
    this.enforceMinimumQuery(false);
    this.announceOpenTransition(changed);
    // Rows public loading hid do not keep a stale highlight for the list that returns.
    if (changed.has('loading')) this.normalizeActiveIndex();
    if (this.open) {
      this.listboxHidden = false;
      this.listboxRendered = true;
    } else if (changed.has('open') && this.interactionBarred) this.listboxHidden = true;
    if (changed.has('open') && !this.openVetoed) this.listboxPositioned = false;
    if (changed.has('open') && this.openVetoed) {
      this.closeCleanupPending = false;
    } else if (changed.has('open') && !this.open) {
      let abort: AbortController | undefined;
      if (this.hidesStaleSourceResults && changed.get('open') === true) {
        this.clearSourceTimer();
        abort = this.sourceAbort;
        this.sourceAbort = undefined;
        this.sourceToken++;
        this.sourceLoading = false;
      }
      this.finalizeCloseState();
      abort?.abort();
    }
    if (changed.has('server') && !this.source && changed.get('server') !== undefined) {
      // Leaving or entering server mode retires any request the previous mode had in flight.
      this.clearSourceTimer();
      this.sourceAbort?.abort();
      this.sourceAbort = undefined;
      this.sourceToken++;
    }
    if (changed.has('source')) {
      this.clearSourceTimer();
      this.sourceAbort?.abort();
      this.sourceAbort = undefined;
      this.sourceToken++;
      this.sourceLoading = false;
      this.sourceFailed = false;
      this.sourceEverSettled = false;
      this.sourceResult = undefined;
      this.asyncRows = [];
      this.rowHtml = new Map();
      this.rowHtmlUnavailable = false;
      if (!this.multiple) {
        this._selectedRowCache.delete('');
        this._selectedLabelCache.delete('');
      }
      this.multiplePreferences = [];
      this._sourceTotal = 0;
      this._sourceTruncated = false;
      this.activeIndex = -1;
      this._sourceWarmed = false;
      if (this.source && this.open) this.runSource(this.query);
    }
    if (!this.multiple && this.requestedValues[0] === '' &&
      (changed.has('options') || changed.has('asyncRows') || changed.has('source'))) {
      this.syncFormValue();
      this.updateValidity();
      this.validityRevision++;
    }
    // In source (async) mode, `labelFor()` can only resolve a programmatically
    // -set value's label from `asyncRows` -- and nothing normally populates
    // `asyncRows` until the listbox is actually opened. Fire the fetch once,
    // independent of `open`, so the closed input / multi-select tag chips can
    // already show the real label the very first time they render (the
    // common "edit an existing record" case) instead of the raw value string.
    if (
      !this._sourceWarmed &&
      this.source &&
      (this.requestedValues.length > 0 ||
        (this.pendingSelectedRowValues?.length ?? 0) > 0) &&
      this.asyncRows.length === 0
    ) {
      this._sourceWarmed = true;
      this.runSource(this.hidesStaleSourceResults && this.open ? this.query : '');
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed); // no-op in LyraElement/ReactiveElement today, but a future
    // mixin's firstUpdated() layered under this class must still run.
    // happy-dom (through at least 20.14.5) never fires the default slot's INITIAL `slotchange` --
    // see `collectInitialSlotAssignment`'s own doc -- so an <lr-combobox> whose <lr-option>
    // children already exist at connect (the ordinary "render once data is ready" Lit pattern)
    // would otherwise render zero options under it. Collect once here too, from the slot's current
    // assignment; `collectOptionsFromSlot()` is idempotent (identity-diffed against the previous
    // option set), so a real browser firing the initial event as well contributes no duplicate
    // selection-seeding side effect. Skipped when nothing is assigned yet: an empty result has no
    // default to seed, and capturing now would flip `_defaultCaptured` before options appended
    // later through a genuine `slotchange` get their normal first-pass handling.
    // Deferred a microtask: `options` is reactive, so writing it (and any selection it seeds)
    // synchronously inside `firstUpdated()` -- after this same update has already been marked
    // complete -- trips Lit's "scheduled an update after an update completed" dev warning. A real
    // `slotchange` event runs this same collection from a task/microtask entirely outside the
    // update cycle, which never trips it; queuing a microtask here reproduces that same
    // "outside the cycle" timing instead of writing `options` from inside it. Still guaranteed to
    // land before any caller's own `await el.updateComplete` continuation: that continuation is
    // queued only once this update's promise resolves, later in this same synchronous turn, so it
    // always joins the microtask queue behind the one queued here.
    const slot = this.optionsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => {
        this.optionsObserved = true;
        if (s.assignedElements({ flatten: true }).some(isLyraOptionElement)) {
          this.collectOptionsFromSlot(s);
        }
      });
    });
  }

  /** Submitted field name.
   * @default '' */
  get name(): string {
    return this._name;
  }
  set name(next: string | null) {
    const old = this._name;
    this._name = next ?? '';
    reflectFormName(this, this._name);
    this.syncFormValue();
    this.requestUpdate('name', old);
  }

  /** Enables multiple selection.
   * @default false */
  get multiple(): boolean {
    return this._multiple;
  }
  set multiple(next: boolean) {
    const old = this._multiple;
    this._multiple = Boolean(next);
    this.toggleAttribute('multiple', this._multiple);
    this.reflectSelected();
    this.syncFormValue();
    this.updateValidity();
    this.requestUpdate('multiple', old);
  }

  /** Disables every interactive sub-control.
   * @default false */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    if (this._disabled) void this.hide();
    // Disabling bars constraint validation, so the violation itself is recomputed here -- not just
    // the states republished.
    this.updateValidity();
    this.requestUpdate('disabled', old);
  }

  /** Requires at least one committed selection.
   * @default false */
  get required(): boolean {
    return this._required;
  }
  set required(next: boolean) {
    const old = this._required;
    this._required = Boolean(next);
    this.toggleAttribute('required', this._required);
    this.updateValidity();
    this.requestUpdate('required', old);
  }

  /** Forwards native read-only behavior to the internal filter input: the committed value stays
   *  fixed and still submits with the form, the control remains focusable, selectable and
   *  copyable, but no popup opens and no edit -- typed, picked, or a tag/clear-button removal --
   *  can change it. Mirrors `<lr-input>`'s own `readonly`; bars constraint validation exactly like
   *  `disabled` -- see `isBarredFromValidation()`. A `setCustomValidity()` error is kept but not
   *  enforced while barred, and `reportValidity()` then does not mark the control interacted.
   * @default false */
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(next: boolean) {
    const old = this._readonly;
    this._readonly = Boolean(next);
    this.toggleAttribute('readonly', this._readonly);
    if (this._readonly) void this.hide();
    this.updateValidity();
    this.requestUpdate('readonly', old);
  }

  /** The selected value(s): a string in single mode, a string[] in `multiple` mode.
   *
   *  Assigning `undefined` or `null` clears the selection. In single mode, `''` selects a
   *  matching empty-valued option or async row when available. Without one it leaves the
   *  placeholder visible and a required control reports `valueMissing`. Nonempty unmatched
   *  strings still commit. Under `commit="text"`, empty text always clears the selection.
   *
   *  `LyraPickerValue<Multiple>` narrows to `string` on a `LyraCombobox<false>` and `string[]` on a
   *  `LyraCombobox<true>`; the unnarrowed default resolves to the published union below, which is
   *  why the manifest type is pinned here rather than left to the inferred alias name.
   *  @type {string | string[]} */
  get value(): LyraPickerValue<Multiple> {
    return (
      this.multiple ? [...this._selected] : this._selected[0] ?? ''
    ) as LyraPickerValue<Multiple>;
  }
  set value(next: LyraPickerValue<Multiple> | null | undefined) {
    // A newer value write supersedes a deferred `selectedRows` write still waiting for its rows.
    this.pendingSelectedRowValues = undefined;
    this.setValue(next, true);
  }

  /** The form reset selection. A pristine combobox tracks changes to this value.
   * @default ''
   * @type {string | string[]} */
  get defaultValue(): LyraPickerValue<Multiple> {
    return (this.multiple ? [...this._defaultSelected] : this._defaultSelected[0] ?? '') as LyraPickerValue<Multiple>;
  }
  set defaultValue(next: LyraPickerValue<Multiple> | null | undefined) {
    const old = this.defaultValue;
    this.explicitDefault = true;
    const values = normalizeSelectionValues(next);
    this._defaultSelected = this.multiple ? values : values.slice(0, 1);
    if (!this._valueDirty && !this._restoredStateActive) {
      this.setValue(this._defaultSelected, false);
    }
    this.requestUpdate('defaultValue', old);
  }

  private readonly selectionGuard = new VetoWriteGuard();
  private requestingSelection = false;
  private previousSelection: readonly string[] = [];

  private setValue(
    next: string | string[] | null | undefined,
    dirty: boolean,
    preferred?: LyraOption,
    multiplePreferences: readonly (ComboboxOccurrence | undefined)[] = [],
    pickedRow?: ComboboxSourceRow,
  ): void {
    markVetoGuardWrite(this.selectionGuard);
    this.selectedWrites.clear();
    const old = this._selected;
    this.previousSelection = old;
    this.singleSelectedOption = preferred;
    if (dirty) {
      this._restoredStateActive = false;
      this._valueDirty = true;
    }
    // A free-text field has no empty-string "selection": commitText() already commits '' as [],
    // and a programmatic '' must agree, or the placeholder hides and `required` is satisfied.
    const values = normalizeSelectionValues(next);
    this.requestedValues = this.commitsText ? values.filter((value) => value !== '') : values;
    this.multiplePreferences = multiplePreferences;
    const selected = new Set(this._selected);
    if (selected.size > 0) {
      const rows = this.rowsByValue(selected);
      for (const value of selected) {
        // A picked row stays authoritative over the first row sharing its value.
        const row = pickedRow?.value === value ? pickedRow : rows.get(value);
        if (row) this._selectedRowCache.set(value, row);
      }
    }
    for (const value of this._selectedRowCache.keys()) {
      if (!selected.has(value)) this._selectedRowCache.delete(value);
    }
    // `_selectedLabelCache` gets the identical treatment -- otherwise it
    // grows by one permanent entry per distinct value ever selected over the
    // element's lifetime, unlike `_selectedRowCache` above which is already
    // pruned back to the live selection on every write.
    for (const value of this._selectedLabelCache.keys()) {
      if (!selected.has(value)) this._selectedLabelCache.delete(value);
    }
    this.syncFormValue();
    this.reflectSelected();
    this.updateValidity();
    this.requestUpdate('value', old);
  }

  /** Maximum number of selected-value **tags** shown before the rest collapse behind a "+N" tag
   *  (multi-select only). Sanitized to a finite, non-negative integer.
   *
   *  Not to be confused with the two caps on the suggestion list: `visibleOptions` bounds how many
   *  suggestion rows are visible at once, and `maxRender` bounds how many are rendered at all.
   *  This one only ever concerns the tags for values already chosen.
   * @default 3 */
  get maxOptionsVisible(): number {
    return this._maxOptionsVisible;
  }
  set maxOptionsVisible(next: number) {
    const old = this._maxOptionsVisible;
    this._maxOptionsVisible = finiteCount(next, 3);
    this.requestUpdate('maxOptionsVisible', old);
  }

  /** Maximum number of suggestion rows **rendered into the DOM at all** before the rest collapse
   *  behind the overflow indicator. Selected and active rows share an absolute 1,000-row ceiling;
   *  the active row has priority, so oversized selections cannot all remain mounted. This
   *  is a performance ceiling, not a visible-height affordance: rows past it do not exist and
   *  cannot be scrolled to. Use `visibleOptions` to bound the popup's height while keeping every
   *  row reachable, and `maxOptionsVisible` for the selected-tag cap. Sanitized to a finite,
   *  non-negative integer capped at 1,000.
   *
   *  Rows render in full rather than as a recycled scroll window, because the filter input's
   *  `aria-activedescendant` is an IDREF and can only resolve within its own tree scope — rows
   *  hosted inside a nested windowing element would sit one shadow root deeper than the input
   *  that must point at them. Raising this to cover a few-hundred-entry list (countries,
   *  currencies, time zones) is the intended use; past roughly a thousand rows, `source` narrows
   *  the set before it becomes DOM and is the better tool. */
  get maxRender(): number {
    return this._maxRender;
  }
  /** Debounce (ms) between the last keystroke and the `source` call. Sanitized to a finite
   *  duration clamped to `[0, browser-timer-ceiling]`; `0` fires on every keystroke, a
   *  non-finite value falls back to the `200` default. */
  get sourceDelay(): number {
    return this._sourceDelay;
  }
  set sourceDelay(next: number) {
    const old = this._sourceDelay;
    this._sourceDelay = finiteDuration(next, 200);
    this.requestUpdate('sourceDelay', old);
  }

  /**
   * Alias of {@link sourceDelay} (attribute `filter-debounce`): the typing debounce before a
   * `source`/`dataSource` call or a `server`-mode request. Its default stays `200`, this
   * component's established typing debounce, where Web Awesome waits `250`; set
   * `filter-debounce="250"` to match that timing exactly.
   * @default 200
   */
  get filterDebounce(): number {
    return this.sourceDelay;
  }
  set filterDebounce(next: number) {
    this.sourceDelay = next;
  }

  /** Minimum Unicode code points in the trimmed query before suggestions or source calls are
   * allowed. Counting never changes the displayed or provider query. Zero preserves unrestricted
   * opening and selected-value source warmup; positive values also gate that empty-query warmup.
   * @default 0 */
  get minQueryLength(): number { return this._minQueryLength; }
  set minQueryLength(next: number) {
    const old = this._minQueryLength;
    this._minQueryLength = finiteCount(next);
    this.enforceMinimumQuery(this.open || this.explicitInputValue);
    this.requestUpdate('minQueryLength', old);
  }

  private meetsMinimumQuery(query: string): boolean {
    const minimum = this._minQueryLength;
    if (minimum === 0) return true;
    const trimmed = query.trim();
    let count = 0;
    for (let index = 0; index < trimmed.length; index += trimmed.codePointAt(index)! > 0xffff ? 2 : 1) {
      if (++count >= minimum) return true;
    }
    return false;
  }

  /** A threshold close keeps the editing draft; ordinary dismissal has different reset semantics. */
  private enforceMinimumQuery(preserveDraft: boolean): void {
    if (this.meetsMinimumQuery(this.query)) return;
    this.clearSourceTimer();
    const abort = this.sourceAbort;
    this.sourceAbort = undefined;
    const token = ++this.sourceToken;
    this.refreshQueued = false;
    this.sourceLoading = false;
    this.sourceFailed = false;
    this.sourceResult = undefined;
    if (this.asyncRows.length) this.asyncRows = [];
    if (this.rowHtml.size) this.rowHtml = new Map();
    this._sourceTotal = 0;
    this._sourceTruncated = false;
    this.activeIndex = -1;
    abort?.abort();
    // Retire old transient state before an abort listener can install newer work.
    if (token !== this.sourceToken || this.meetsMinimumQuery(this.query)) return;
    this.closeCleanupPending = false;
    if (preserveDraft) this.explicitInputValue = true;
    this.minimumQueryClosePending ||= this.open;
    this.open = false;
    this.listboxHidden = true;
    this.listboxRendered = false;
    this.listboxPositioned = false;
    this.popupController.cancel();
  }

  set maxRender(next: number) {
    const old = this._maxRender;
    this._maxRender = Math.min(finiteCount(next, 200), MAX_RENDER_ROWS);
    this.requestUpdate('maxRender', old);
  }

  /** Provider-side match count for the latest accepted source response, before component caps. */
  get sourceTotal(): number {
    return this._sourceTotal;
  }

  /** Whether the latest response contained or reported more rows than the bounded retained set. */
  get sourceTruncated(): boolean {
    return this._sourceTruncated;
  }

  /** Structured rows corresponding to the current selection, including opaque async-row data.
   * Assigning rows from the current local or async source maps their stable `value` fields back to
   * controlled selection. Detached values are ignored, duplicates collapse, single mode keeps the
   * first row, and the write is silent like `value`. A property binding that arrives before local
   * options or async rows is deferred until that source resolves; a later `value` write, user
   * commit or form reset drops the deferred write. Read rows remain detached snapshots. */
  get selectedRows(): ComboboxSourceRow[] {
    return this.resolveSelectedRowSlots()
      .filter((row): row is ComboboxSourceRow => row != null)
      .map((row) => {
        const option = this.sourceOptionsByRow.get(row);
        return { ...row, ...(option ? this.adornments.get(option) : {}) };
      });
  }

  /** Same lookup as `selectedRows`, but keeps one slot per `_selected` entry -- `undefined` where
   *  nothing resolves -- so a caller needing index alignment with `value` (the `data` field of
   *  `input`/`change`/`lr-change`'s detail) never has to guess which value a dropped row
   *  belonged to. */
  private resolveSelectedRowSlots(
    values: readonly string[] = this.committed,
    proposed?: ComboboxSourceRow,
  ): Array<ComboboxSourceRow | undefined> {
    if (values === this._selected && this.multiple && proposed === undefined) {
      return this.multipleOccurrences.map((occurrence, index) => this.rowForOccurrence(occurrence, values[index]!));
    }
    let rows: Map<string, ComboboxSourceRow> | undefined;
    return values.map(value => {
      if (proposed?.value === value) return proposed;
      if (!this.source && !this.multiple && this.singleSelectedOption?.value === value) {
        return this.rowForOption(this.singleSelectedOption, false);
      }
      return this._selectedRowCache.get(value) ?? (rows ??= this.rowsByValue(new Set(values))).get(value);
    });
  }

  private get multipleOccurrences(): readonly (ComboboxOccurrence | undefined)[] {
    const catalog = this.source ? this.asyncRows : this.options;
    return this.memo.get('multipleOccurrences', [catalog, this._selected, this.multiplePreferences], () => {
      if (!this._selected.length) return [];
      const requested = new Set(this._selected);
      const queue = new OccurrenceQueue<ComboboxOccurrence>(catalog, row => row.value, { accept: value => requested.has(value) });
      const preferred = this._selected.map((value, index) => {
        const occurrence = this.multiplePreferences[index];
        if (occurrence?.value !== value) return undefined;
        if (queue.claim(occurrence)) return occurrence;
        if (!this.source || isLyraOptionElement(occurrence)) return undefined;
        const match = queue.remaining(value).find(row => row.label === occurrence.label && Object.is(row.data, occurrence.data));
        if (match) queue.claim(match);
        return match ?? occurrence;
      });
      return this._selected.map((value, index) => preferred[index] ?? queue.take(value));
    });
  }

  private rowForOccurrence(
    occurrence: ComboboxOccurrence | undefined,
    value: string,
  ): ComboboxSourceRow | undefined {
    if (isLyraOptionElement(occurrence)) return this.rowForOption(occurrence, false);
    return occurrence ?? this._selectedRowCache.get(value);
  }

  /** Every value in `multiple` mode, else only the first: earlier multiple history stays hidden. */
  private get committed(): readonly string[] {
    return this.multiple ? this._selected : this._selected.slice(0, 1);
  }

  /** The first current row per value, independent of the current suggestion filter. */
  private rowsByValue(values: ReadonlySet<string>): Map<string, ComboboxSourceRow> {
    const rows = this.source
      ? new Map<string, ComboboxSourceRow>()
      : this.localRowsByValue(values, this.options);
    for (const row of this.asyncRows) {
      if (values.has(row.value) && !rows.has(row.value)) rows.set(row.value, row);
    }
    return rows;
  }

  /** Resolve first occurrences using cheap value reads; only requested rows need full snapshots. */
  private localRowsByValue(values: ReadonlySet<string>, options: readonly LyraOption[]): Map<string, ComboboxSourceRow> {
    const rows = new Map<string, ComboboxSourceRow>();
    if (values.size === 0) return rows;
    for (const option of options) {
      const value = option.value;
      if (values.has(value) && !rows.has(value)) rows.set(value, this.rowForOption(option, false));
    }
    return rows;
  }

  set selectedRows(next: readonly ComboboxSourceRow[]) {
    markVetoGuardWrite(this.selectionGuard);
    const values: string[] = [];
    const seen = new Set<string>();
    if (isRuntimeArray(next)) {
      for (const candidate of next) {
        let value: unknown;
        try {
          value = candidate?.value;
        } catch {
          continue;
        }
        if (typeof value !== 'string' || seen.has(value)) continue;
        seen.add(value);
        values.push(value);
      }
    }
    if (values.length > 0 && !this.hasSelectionSourceRows) {
      this.pendingSelectedRowValues = values;
      if (this.source && this.isConnected) {
        this._sourceWarmed = true;
        this.runSource('');
      }
      return;
    }
    this.pendingSelectedRowValues = undefined;
    this.applySelectedRowValues(values);
  }

  /** Shared with every other form control: disabled (own or fieldset-cascaded) bars validation. */
  private get barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  private syncValidatorAttributeObserver(): void {
    this.validatorAttributeObserver?.();
    this.validatorAttributeObserver = this.isConnected
      ? observeValidatorAttributes(this, this.validators, () => {
          this.updateValidity();
          this.validityRevision++;
        })
      : undefined;
  }

  private updateValidity(): void {
    if (this.barredFromValidation) {
      // A barred control reports no violation at all, exactly like a native disabled `<select>` --
      // leaving `valueMissing` raised is what leaked `:state(invalid)` onto disabled required
      // comboboxes, and with it the documented `:state(user-invalid)` error styling. Configured
      // validators are barred with it, exactly as the intrinsic constraint is.
      this.validityController.setValidity({});
      this.syncCustomStates();
      return;
    }
    const flags: ValidityStateFlags = {};
    let message: IntrinsicValidityMessage = '';
    if (this.required && this._selected.length === 0) {
      flags.valueMissing = true;
      message = () => this.localize('comboboxRequired');
    }
    const configured = runFormValidators(this.validators, this.value, this, () => this.localize('valueInvalid'));
    if (configured.flags) Object.assign(flags, configured.flags);
    if (configured.message) message = configured.message;
    this.validityController.setValidity(flags, message);
    this.syncCustomStates();
  }

  /**
   * Publishes the six validity custom states (`:state(required)`/`optional`, `valid`/`invalid`,
   * `user-valid`/`user-invalid`). The implementation is shared with every other form-associated
   * control in the library — see `internal/custom-states.ts`; this component drives
   * `ElementInternals` directly rather than through the `FormAssociated` mixin (its value is a
   * `string[]` in `multiple` mode, which that string-value mixin cannot carry), so it calls the
   * helper itself. `touched` is this component's own interaction flag, already set by the filter
   * input's blur, so the `user-*` pair stays off a pristine control the way native
   * `:user-invalid` does.
   */
  private syncCustomStates(): void {
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.touched,
      barred: this.barredFromValidation,
    });
    setCustomState(this.internals, 'blank', this._selected.length === 0);
    setCustomState(this.internals, 'disabled', this.effectiveDisabled);
    this.syncLoadingStates();
  }

  /** Whether the latest render showed the listbox's loading row (`showing-loading-row`). */
  private loadingRowShown = false;

  private syncLoadingStates(): void {
    setCustomState(this.internals, 'loading', this.pending);
    setCustomState(this.internals, 'showing-loading-row', this.loadingRowShown);
  }

  private syncFormValue(): void {
    const state = JSON.stringify(this._selected);
    if (this.multiple) {
      // A FormData form value submits under the keys baked into the FormData
      // itself, bypassing the element's own `name` the way a plain string
      // value would use it -- so an unnamed multi-select must contribute
      // nothing (matching a nameless native `<select multiple>`) rather than
      // inventing a shared key that would merge with any other unnamed
      // combobox in the same form.
      if (!this.name) {
        this.internals.setFormValue(null, state);
        return;
      }
      const fd = new FormData();
      for (const v of this._selected) fd.append(this.name, v);
      this.internals.setFormValue(fd, state);
    } else {
      this.internals.setFormValue(this._selected[0] ?? '', state);
    }
  }

  /** Effective disabled state: this element's own `disabled` OR an ancestor
   *  `<fieldset disabled>`'s inherited state -- mirrors native `<input>`, whose
   *  own `disabled` IDL property/attribute is never mutated by a fieldset. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  formResetCallback(): void {
    // A reset form is pristine again, so the `user-*` states stop matching even though a required
    // combobox is immediately invalid once more. The `value` write below re-runs updateValidity()
    // (and therefore syncCustomStates()) with this flag already cleared.
    this.touched = false;
    this._restoredStateActive = false;
    this._valueDirty = false;
    // A deferred `selectedRows` write waiting for its rows is superseded by the reset selection.
    this.pendingSelectedRowValues = undefined;
    const resetValues =
      this.explicitDefault || this._defaultSelected.length > 0
        ? this._defaultSelected
        : this.options
            .filter((option) => wasOptionInitiallySelected(option))
            .map((option) => option.value);
    if (this._defaultSelected.length === 0 && resetValues.length > 0)
      this._defaultSelected = [...resetValues];
    const defaultOptions = this.explicitDefault ? [] : this.options.filter(
      (option) => option.defaultSelected || wasOptionInitiallySelected(option),
    );
    this.setValue(
      this.multiple ? resetValues : resetValues.slice(0, 1),
      false,
      defaultOptions[0],
      defaultOptions,
    );
    for (const option of this.options) {
      option[RESET_OPTION_SELECTED_FROM_OWNER](option.selected);
    }
    this.query = '';
    this.explicitInputValue = false;
    this.textEdited = false;
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    let selected: string[] = [];
    if (typeof state === 'string') {
      try {
        const parsed: unknown = JSON.parse(state);
        if (
          Array.isArray(parsed) &&
          parsed.every((value) => typeof value === 'string')
        )
          selected = parsed;
      } catch {
        // Malformed persisted state restores an empty selection.
      }
    }
    // `.slice(0, 1)` -- not `selected[0] ?? ''` -- so "nothing was ever submitted" stays an empty
    // array (clear) rather than the sentinel `''`, which is now a real candidate value.
    this.assignValue(this.multiple ? selected : selected.slice(0, 1));
    this._restoredStateActive = true;
  }
  /**
   * Called by the browser when an ancestor `<fieldset disabled>` toggles.
   * Tracked separately from the consumer's own `disabled` (see
   * `effectiveDisabled`) so a consumer's explicit `disabled` survives the
   * fieldset re-enabling instead of being permanently overwritten.
   */
  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    if (disabled) void this.hide();
    // Cascaded disablement bars constraint validation exactly like the control's own `disabled`.
    this.updateValidity();
    this.requestUpdate();
  }
  private markInteracted = (): void => {
    if (this.touched) return;
    this.touched = true;
    this.updateValidity();
    this.syncCustomStates();
  };
  checkValidity(): boolean {
    // Recomputed at call time, like a native control: `validators` is a plain JS array whose
    // entries can start failing without any property on this host changing, so a check that read
    // only the last published state would answer from a stale snapshot.
    return this.validityController.checkValidity(() => this.updateValidity());
  }
  reportValidity(): boolean {
    return this.validityController.reportValidity(() => {
      // A control barred from constraint validation (disabled, readonly) reports valid without a
      // submit-style interaction, so it is not marked interacted either.
      if (!this.barredFromValidation) this.touched = true;
      this.updateValidity();
      this.syncCustomStates();
    });
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a rejection no
   * client-side constraint can express ("that option is no longer available"). A non-empty
   * `message` raises `customError` and becomes `validationMessage`, so the control fails
   * `checkValidity()`, blocks submission, and matches `:state(invalid)`; `''` clears it.
   *
   * Clearing restores the control's own computed validity rather than forcing it valid: a
   * `required` combobox with nothing chosen stays `valueMissing`. The custom error also survives
   * every intrinsic recomputation in between (each selection/`required` change re-runs
   * `updateValidity()`) and a `form.reset()` — matching a native control, where only another
   * `setCustomValidity('')` clears it.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here.
   */
  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.syncCustomStates();
  }

  override disconnectedCallback(): void {
    markVetoGuardWrite(this.selectionGuard);
    this.selectedWrites.clear();
    this.listboxHidden = true;
    this.releaseExternalDescription();
    this.popupController.cancel();
    this.listboxPositioned = false;
    this.validatorAttributeObserver?.();
    this.validatorAttributeObserver = undefined;
    super.disconnectedCallback();
    this.invalidateListboxPositioning();
    this.clearSourceTimer();
    this.sourceToken += 1;
    this.sourceLoading = false;
    // Cancel any in-flight source request so its fetch is aborted on disconnect.
    this.sourceAbort?.abort();
    this.sourceAbort = undefined;
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    // Reset so a reconnect (e.g. a drag-drop reparent) re-triggers
    // `updated()`'s `open`-driven branch -- without this, `open` stays
    // `true` across the disconnect/reconnect and `changed.has('open')` never
    // fires again, leaving the listbox rendered open with no positioning and
    // no outside-click listener.
    this.open = false;
  }

  private collectOptions = (e: Event): void => {
    this.collectOptionsFromSlot(e.target as HTMLSlotElement);
  };

  /**
   * Reads the default slot's currently assigned `<lr-option>` elements and applies them --
   * wired as the `slotchange` handler (via `collectOptions`) for every later mutation, and called
   * once more from `firstUpdated()` (see `collectInitialSlotAssignment`) to cover an environment,
   * or a real-browser timing race, where the slot's initial assignment never fires `slotchange`.
   * Idempotent over an unchanged assigned-element set: `previous` below is an identity set of the
   * options already applied, so a second call that reads back the same elements finds nothing new
   * to seed and falls through to the harmless `reflectSelected()` re-sync at the end.
   */
  private collectOptionsFromSlot(slot: HTMLSlotElement): void {
    const previous = new Set(this.options);
    this.optionsObserved = true;
    this.options = slot
      .assignedElements({ flatten: true })
      .filter(isLyraOptionElement);
    this.adornments.clear();
    this.normalizeActiveIndex();
    this.applyPendingSelectedRows();
    if (this.explicitDefault) {
      this.reflectSelected();
      return;
    }
    if (!this._defaultCaptured) {
      this._defaultCaptured = true;
      const allLive = this.options.filter((option) => option.selected);
      const defaults = authoredDefaultOptions(this.options, this.multiple);
      const live = this.multiple ? allLive : allLive.slice(0, 1);
      const initialLive = this.options
        .filter((option) => wasOptionInitiallySelected(option));
      const optionDirty = this.options.some((option) =>
        isOptionSelectedDirty(option)
      );
      const dirtySelected = this.options.filter(
        (option) => isOptionSelectedDirty(option) && option.selected
      );
      this._defaultSelected = (defaults.length > 0
        ? defaults
        : initialLive.length > 0 ? initialLive : live).map((option) => option.value);
      const fromDefaults = defaults.length > 0;
      const initial = optionDirty
        ? this.multiple
          ? allLive
          : dirtySelected.length > 0
          ? dirtySelected.slice(-1)
          : live
        : fromDefaults
        ? defaults
        : live;
      if (initial.length && !this._restoredStateActive && !this._valueDirty) {
        this.setValue(initial.map((option) => option.value), !fromDefaults || optionDirty, initial[0], initial);
        return;
      }
      if (optionDirty) this._valueDirty = true;
    } else {
      // Options slotted in after the first pass (e.g. a lazily-populated
      // list appended post-connect) still declare selection the same way a
      // native `<select><option selected>` would -- seed newly-arrived ones
      // into the live selection instead of letting reflectSelected() below
      // strip their `selected` attribute back off.
      const newDefaults = this.options.filter(
        (option) => !previous.has(option) && option.defaultSelected
      );
      const newLive = this.options.filter(
        (option) =>
          !previous.has(option) && option.selected && !option.defaultSelected
      );
      this.refreshOptionDefaults();
      const eligible = this._restoredStateActive ? [] : [
        ...(!this._valueDirty ? newDefaults : []),
        ...newLive,
      ];
      if (eligible.length) {
        if (this.multiple) {
          const occurrences = this.multipleOccurrences;
          const selected = new Set(occurrences);
          const additions = eligible.filter((option) => !selected.has(option));
          this.setValue(
            [...this._selected, ...additions.map((option) => option.value)],
            newLive.length > 0,
            undefined,
            [...occurrences, ...additions],
          );
        } else {
          const newest = eligible[eligible.length - 1]!;
          this.setValue(newest.value, newLive.length > 0, newest);
        }
        return;
      }
    }
    this.reflectSelected();
  }

  private refreshOptionDefaults(): void {
    if (this.explicitDefault) return;
    const defaults = authoredDefaultOptions(this.options, this.multiple);
    this._defaultSelected = defaults.map((option) => option.value);
    if (!this._valueDirty && !this._restoredStateActive) {
      this.setValue(this._defaultSelected, false, defaults[0], defaults);
    }
  }

  private callbackRefreshEpoch = 0;
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.callbackRefreshEpoch = (this.callbackRefreshEpoch ?? 0) + 1;
    super.requestUpdate(...args);
  }
  private readonly memo = new OptionCatalogMemo();
  private readonly adornments = new OptionAdornmentCache<LyraOption>();

  private get selectedLabels(): string {
    return this.memo.get('selectedLabels', [
      this._selected, this.options, this.asyncRows, this.source, this.sourceEverSettled, this.optionsObserved,
      this.getUnknownLabel, this.loading, this.effectiveLocale, this.strings, this.callbackRefreshEpoch,
    ], () => getListFormat(this.effectiveLocale, { type: 'unit' }).format(this._selected.map((value, index) => this.labelFor(value, index))));
  }

  private get optionIndex() {
    return this.memo.get('index', [this.options], () => {
      const values = new Map<string, LyraOption>();
      for (const option of this.options) if (!values.has(option.value)) values.set(option.value, option);
      return { values, members: new Set(this.options) };
    });
  }
  private get asyncIndex() {
    return this.memo.get('asyncIndex', [this.asyncRows], () => {
      const values = new Map<string, ComboboxSourceRow>();
      for (const row of this.asyncRows) if (!values.has(row.value)) values.set(row.value, row);
      return values;
    });
  }
  private get searchCorpus() {
    // Option text is read defensively: a script write of `null` must not break filtering.
    const text = (candidate: unknown): string => (typeof candidate === 'string' ? candidate : '');
    return this.memo.get('corpus', [this.options, this.effectiveLocale], () => this.options.map(option => ({
      label: foldSearchText(text(option.label), this.effectiveLocale),
      search: foldSearchText(text(option.searchText), this.effectiveLocale),
      value: foldSearchText(text(option.value), this.effectiveLocale),
    })));
  }
  private readonly selectedWrites = new SelectedWriteQueue<LyraOption>(writes => {
    if (!this.isConnected) return;
    const members: ReadonlySet<ComboboxOccurrence> = this.optionIndex.members;
    if (this.multiple) {
      const next = resolveMultipleSelectedWrites(this._selected, this.multipleOccurrences, writes, option => members.has(option));
      this.setValue(next.values, true, undefined, next.occurrences);
    } else {
      const { value, option } = resolveSingleSelectedWrite(
        { value: this._selected[0], option: this.singleSelectedOption }, writes, candidate => members.has(candidate),
      );
      this.setValue(value === undefined ? [] : value, true, option);
    }
  });

  private optionRefreshPending = false;

  private onOptionChange = (e: Event): void => {
    e.stopPropagation();
    const option = e.composedPath().find(isLyraOptionElement);
    if (isOptionSelectedWrite(e) && isLyraOptionElement(option) && this.optionIndex.members.has(option)) {
      this._valueDirty = true; this._restoredStateActive = false;
      markVetoGuardWrite(this.selectionGuard);
      this.selectedWrites.record(option, { selected: option.selected, value: option.value });
      return;
    }
    if (isLyraOptionElement(option)) this.adornments.refresh(option);
    // Many options notify together during mounting or a catalog metadata refresh. Reconcile the
    // complete catalog once per microtask batch; live selected writes use their own batched reconciliation.
    if (this.optionRefreshPending) return;
    this.optionRefreshPending = true;
    queueMicrotask(() => {
      this.optionRefreshPending = false;
      this.options = [...this.options];
      this.refreshOptionDefaults();
      this.reflectSelected();
      this.normalizeActiveIndex();
    });
  };

  private reflectSelected(): void {
    const value = this._selected[0];
    const first = this.multiplePreferences[0];
    if (!this.multiple && isLyraOptionElement(first) && first.value === value && this.optionIndex.members.has(first)) {
      this.singleSelectedOption = first;
    }
    if (!this.singleSelectedOption || !this.optionIndex.members.has(this.singleSelectedOption) || this.singleSelectedOption.value !== value) {
      this.singleSelectedOption = value === undefined ? undefined : this.optionIndex.values.get(value);
    }
    const selected = this.multiple ? new Set(this._selected) : undefined;
    for (const option of this.options) {
      option[SET_OPTION_SELECTED_FROM_OWNER](selected ? selected.has(option.value) : option === this.singleSelectedOption);
    }
  }

  private labelFor(value: string, occurrenceIndex?: number): string {
    // Free-text mode commits the text itself, so the value is its own label.
    if (this.commitsText) return value;
    // An explicitly blank (or whitespace-only) label carries no useful information -- fall
    // through to the next candidate (ultimately the raw value) exactly as a missing label would,
    // rather than rendering/announcing an empty segment.
    const nonBlank = (label: string | undefined): string | undefined =>
      label !== undefined && label.trim().length > 0 ? label : undefined;
    // The unmatched-value hook wins outright, and only for a value that is genuinely unmatched:
    // `getTag` cannot serve this case because it is handed a matched option, which by definition
    // does not exist here. It stays ahead of the label cache so the hook can never be shadowed by
    // a cached raw string -- `pickRow()` keeps a synthetic row out of that cache precisely so the
    // two can never disagree about whether a value is unmatched.
    if (this.getUnknownLabel && this.isUnknownValue(value)) {
      // Caller code: a throwing hook or a non-string return falls back like a blank one.
      let candidate: unknown;
      try {
        candidate = this.getUnknownLabel(value);
      } catch {
        candidate = undefined;
      }
      const override = typeof candidate === 'string' ? nonBlank(candidate) : undefined;
      if (override !== undefined) return override;
    }
    // Checked in order: an explicit pick's own label (works even after the
    // source rows backing it have since changed), a slotted `<lr-option>`
    // (local mode), then the last-fetched async row set (source mode) -- a
    // value set programmatically (e.g. `el.value = 'b'` before the listbox
    // has ever been opened) has no chance to have populated the first two,
    // so without this last fallback it would render as the raw value string
    // instead of its label.
    //
    // One fallback still sits ahead of the raw value itself: a `source` combobox whose async
    // catalogue has never resolved even once (see `sourceEverSettled`) has no way yet to know
    // whether `value` matches anything, so showing the raw value here -- machine key, numeric id,
    // whatever it is -- would be exactly the untranslated flash the unknown-value badge exists to
    // avoid, just without the badge (`isUnknownValue()` also suppresses over this same window, so
    // the badge cannot compensate). A resolved-but-still-unmatched value falls all the way through
    // to the raw value below, same as always.
    return (
      (occurrenceIndex === undefined ? undefined : nonBlank(this.multipleOccurrences[occurrenceIndex]?.label)) ??
      (!this.source && !this.multiple && this.singleSelectedOption?.value === value ? nonBlank(this.singleSelectedOption.label) : undefined) ??
      nonBlank(this._selectedLabelCache.get(value)) ??
      nonBlank(this.optionIndex.values.get(value)?.label) ??
      nonBlank(this.asyncIndex.get(value)?.label) ??
      (!this.multiple && value === '' && this.source ? nonBlank(this._selectedRowCache.get(value)?.label) : undefined) ??
      (this.loading || (this.source && !this.sourceEverSettled)
        ? this.statusText('loading', this.loadingText)
        : undefined) ??
      value
    );
  }

  /**
   * Whether a committed value matches no currently-known row -- a stale value from before its
   * option/row disappeared, or a programmatic `value` assignment that never matched anything.
   * Drives the dashed/italic "not in catalog" presentation in `render()`, so a genuinely
   * unresolved value never leaks its raw string with no explanation, while `labelFor()` keeps the
   * raw value itself fully reachable.
   *
   * Suppressed entirely until a `source` combobox's async fetch has settled at least once (see
   * `sourceEverSettled`): from mount through the debounce delay and the in-flight call itself,
   * simply hasn't had a chance to populate `asyncRows` yet, which is "not yet known", not
   * "genuinely unknown" -- the private `sourceLoading` flag alone would miss the debounce-delay
   * span before the request even starts, which is exactly the window `labelFor()`'s own
   * loading-placeholder fallback needs this to agree with. Also suppressed while the public
   * `loading` property is `true`, for a consumer mounting `<lr-option>` children asynchronously
   * itself with no `source` involved -- see `loading`.
   *
   * Checked against the same four sources as `labelFor()`, but as a plain existence test rather
   * than a label lookup, so a real match with a deliberately blank label is never misreported as
   * unknown. `_selectedLabelCache` also covers `allowCustomValue`'s committed text (cached against
   * itself in `commitCustomValue()`) -- a sanctioned "not from the option list" value, not a stale
   * one, so it must never show this badge.
   */
  private isUnknownValue(value: string): boolean {
    if (this.commitsText || value === '' || (!this.source && !this.optionsObserved)) return false;
    if (this.loading || (this.source && !this.sourceEverSettled)) return false;
    return !(
      (!this.source && !this.multiple && this.singleSelectedOption?.value === value) ||
      this._selectedLabelCache.has(value) ||
      this.optionIndex.values.has(value) ||
      this.asyncIndex.has(value)
    );
  }

  private rowForOption(option: LyraOption, withAdornments = true): ComboboxSourceRow {
    const adornments = withAdornments ? this.adornments.get(option) : {};
    const row: ComboboxSourceRow = {
      value: option.value,
      label: option.label || option.value,
      sub: option.sub || undefined,
      dotColor: option.dotColor || undefined,
      title: option.title || undefined,
      group: option.group || undefined,
      disabled: !isCatalogOptionAvailable(option, this),
      // By reference, never cloned -- `option.data` is opaque caller payload, the light-DOM
      // counterpart to an async source row's own `data` field.
      data: option.data,
      ...(adornments.start === undefined ? {} : { start: adornments.start }),
      ...(adornments.end === undefined ? {} : { end: adornments.end }),
    };
    this.sourceOptionsByRow.set(row, option);
    return row;
  }

  private get hasSelectionSourceRows(): boolean {
    return (this.source ? this.asyncRows.length : this.options.length) > 0;
  }

  private applySelectedRowValues(values: readonly string[]): void {
    const requested = new Set(values);
    const rowsByValue = this.source
      ? this.rowsByValue(requested)
      : this.localRowsByValue(requested, this.options);
    const rows = values
      .map((value) => rowsByValue.get(value))
      .filter((row): row is ComboboxSourceRow => row !== undefined);
    // `limited` is already capped to at most one row in single mode, so mapping it directly --
    // rather than `limited[0]?.value ?? ''` -- commits an empty array, not the sentinel `''`, when
    // nothing matched.
    const limited = this.multiple ? rows : rows.slice(0, 1);
    this.assignValue(limited.map((row) => row.value));
    for (const row of limited) this._selectedRowCache.set(row.value, row);
  }

  private applyPendingSelectedRows(acceptEmptySource = false): boolean {
    if (
      this.pendingSelectedRowValues === undefined ||
      (!acceptEmptySource && !this.hasSelectionSourceRows)
    ) {
      return false;
    }
    const values = this.pendingSelectedRowValues;
    this.pendingSelectedRowValues = undefined;
    this.applySelectedRowValues(values);
    return true;
  }

  /**
   * Synthetic rows standing in for committed values that no option or async row claims.
   *
   * Opt-in, and derived fresh from the current `value` on every render -- never stored -- so the
   * row appears exactly while the value is genuinely unmatched and vanishes the moment a real row
   * claims it. Without it, a committed out-of-list value is visible on the trigger but absent from
   * the listbox, so a user who opens the listbox has no way back to the value they arrived with.
   *
   * Filtered by the active query, exactly like `createRow` is: a row that survives a query it does
   * not match would both mislead (the user typed `zzz` and is shown `ghost`) and suppress the
   * "no matches" copy forever, since `render()` derives that branch from the rendered row count.
   * An empty query keeps every unmatched value's row. The fold is the default substring one rather
   * than the author's `filter` hook, which is typed against a real `<lr-option>` this row has none
   * of.
   */
  private get unknownRows(): ComboboxSourceRow[] {
    if (!this.withUnknownOption) return [];
    const locale = this.effectiveLocale;
    const query = prepareNeedle(this.query, locale);
    return this.committed
      .flatMap((value) => {
        if (!this.isUnknownValue(value)) return [];
        const row = {
          value,
          label: this.labelFor(value),
          badge: this.localize('notInCatalog'),
          unknownValue: value,
        };
        return [row];
      })
      .filter(
        (row) =>
          !query ||
          foldSearchText(row.label, locale).includes(query) ||
          foldSearchText(row.value, locale).includes(query)
      );
  }

  /** Synthetic action shown only when the current nonempty query has no exact label/value match. */
  private get createRow(): ComboboxSourceRow | undefined {
    if (!this.allowCreate) return undefined;
    const inputValue = this.query.trim();
    if (!inputValue) return undefined;
    const locale = this.effectiveLocale;
    const folded = foldSearchText(inputValue, locale);
    const exact = this.source
      ? this.memo.get('asyncExact', [this.asyncRows, locale], () => new Set(this.asyncRows.flatMap(row => [foldSearchText(row.value, locale), foldSearchText(row.label, locale)]))).has(folded)
      : this.searchCorpus.some(row => row.value === folded || row.label === folded);
    if (exact) return undefined;
    return {
      value: inputValue,
      label: this.localize('comboboxCreate', undefined, { value: inputValue }),
      createInput: inputValue,
    };
  }

  /** Cap source identities before projecting local option data and cloning adornments. */
  private capRows<T extends ComboboxOccurrence>(all: readonly T[], activeValue?: string): { rows: readonly T[]; overflow: number } {
    const occurrences = this.multiple ? this.multipleOccurrences : undefined;
    return this.memo.get('capRows', [all, this.maxRender, this._selected, occurrences, activeValue], () => {
      const selected = new Set(this.committed);
      const selectedOccurrences = new Set(occurrences);
      const retained = occurrences
        ? all.filter(row => selectedOccurrences.has(row))
        : all.filter(row => selected.has(row.value));
      const active = activeValue === undefined ? undefined : all.find(row => row.value === activeValue);
      return capOptionRows(all, this.maxRender, active ? [active, ...retained] : retained);
    });
  }

  private navigableRows(rows: readonly ComboboxSourceRow[]): readonly ComboboxSourceRow[] {
    return this.memo.get('navigableRows', [rows], () => rows.filter(row => !row.disabled));
  }

  /** Filtered suggestions capped to `maxRender`, keeping the current selection visible. */
  private lastRenderedRows: readonly ComboboxSourceRow[] = [];
  private get renderedRows(): { rows: readonly ComboboxSourceRow[]; overflow: number } {
    // A server request keeps its slotted options visible. Other pending lists render only status.
    if (this.sourceErrorShown || this.sourceRowsAreStale || (!this.serverRequests && this.pending)) {
      return { rows: [], overflow: 0 };
    }
    const active = this.navigableRows(this.lastRenderedRows)[this.activeIndex]?.value;
    const result = this.memo.get('renderedRows', [this.callbackRefreshEpoch, this.options, this.asyncRows, this.source, this.query,
      this._selected, this.multiple, this.multiplePreferences, this.maxRender, this._sourceTotal, this.withUnknownOption,
      this.allowCreate, this.filter, this.server, this.getUnknownLabel, this.loading, this.sourceEverSettled,
      this.effectiveLocale, this.strings, active], () => this.computeRenderedRows(active));
    this.lastRenderedRows = result.rows;
    return result;
  }

  private computeRenderedRows(active?: string): { rows: readonly ComboboxSourceRow[]; overflow: number } {
    let rows: ComboboxSourceRow[];
    let overflow: number;
    if (this.source) {
      const capped = this.capRows(this.asyncRows, active);
      rows = [...capped.rows]; overflow = capped.overflow;
      overflow += Math.max(0, this._sourceTotal - this.asyncRows.length);
    } else {
      const capped = this.capRows(this.filtered, active);
      rows = capped.rows.map((option) => this.rowForOption(option));
      overflow = capped.overflow;
    }
    const create = this.createRow;
    // Synthetic committed values and the create action do not consume the suggestion cap.
    rows.push(...this.unknownRows);
    if (create) rows.push(create);
    const selected = new Set(this.committed);
    const retained = rows.filter(row => selected.has(row.value));
    const activeRow = rows.find(row => row.value === active);
    const bounded = capOptionRows(rows, MAX_RENDER_ROWS, activeRow ? [activeRow, ...retained] : retained);
    return { rows: bounded.rows, overflow: overflow + bounded.overflow };
  }

  /** Keeps the roving index inside the current source-agnostic enabled-row set without turning an
   *  untouched `-1` cursor into an implicit selection. Local slot refreshes, option property
   *  changes, and async responses all pass through this one clamp. */
  private normalizeActiveIndex(): void {
    if (this.activeIndex < 0) return;
    const navigableCount = this.navigableRows(this.renderedRows.rows).length;
    this.activeIndex = Math.min(this.activeIndex, navigableCount - 1);
  }

  private get filtered(): LyraOption[] {
    // Server mode: the host already filtered the options it mounted for the current query.
    if (this.server) return this.options;
    const locale = this.effectiveLocale;
    const q = this.filter ? this.query.trim().toLocaleLowerCase(locale) : prepareNeedle(this.query, locale);
    const selectedLabel = !this.multiple && this._selected[0] !== undefined
      ? this.labelFor(this._selected[0])
      : '';
    const foldedLabel = this.filter ? selectedLabel.toLocaleLowerCase(locale) : foldSearchText(selectedLabel, locale);
    const effective = q === foldedLabel ? '' : q;
    if (!effective) return this.options;
    return this.memo.get('filtered', [this.options, this.filter, effective, locale, this.callbackRefreshEpoch], () => {
      const filter = this.filter;
      if (filter) return this.options.filter(option => filter(option, effective));
      const corpus = this.searchCorpus;
      return this.options.filter((_option, index) => corpus[index]!.label.includes(effective) || corpus[index]!.search.includes(effective));
    });
  }

  /** Whether picks and typed text commit the text itself (`commit="text"`, single-select). */
  private get commitsText(): boolean {
    return this.commit === 'text' && !this.multiple;
  }

  private get displayValue(): string {
    if (this.multiple || this.open || this.explicitInputValue)
      return this.query;
    return this._selected[0] !== undefined ? this.labelFor(this._selected[0]) : '';
  }

  /**
   * Emits the cancelable `lr-show`/`lr-hide` veto point for this update's `open` transition.
   *
   * It lives here rather than in `updated()` because a veto has to be answered *before* anything
   * observable happens: `willUpdate()` still runs ahead of render and attribute reflection, so
   * restoring `open` here leaves the listbox, the reflected attribute and the property agreeing
   * with each other without a visible open-then-close flash. Keeping it on the `open` transition
   * (rather than inside `show()`/`hide()`) preserves the existing rule that the lifecycle fires
   * however `open` changed, including a direct `el.open = true` that bypasses both methods.
   */
  private announceOpenTransition(changed: PropertyValues): void {
    this.openVetoed = false;
    this.minimumQueryCloseUnpainted = false;
    const minimumClose = this.minimumQueryClosePending;
    this.minimumQueryClosePending = false;
    if (minimumClose && !this.open) {
      if (!this._isFirstUpdate && changed.has('open') && changed.get('open') === true && this.isConnected) {
        emitPopupEvent(this, 'lr-hide', false);
        // A hide listener may explicitly start a new eligible opening.
        if (!this.open) return;
      } else {
        this.minimumQueryCloseUnpainted = true;
        return;
      }
    }
    const closeAfterPositioningFailure = !this.open && this.closeAfterPositioningFailure;
    this.closeAfterPositioningFailure = false;
    if (!changed.has('open') || this._isFirstUpdate || (!this.open && this.interactionBarred)) return;
    // Removal and failed positioning cannot honour a veto: neither can keep a usable listbox open.
    if (!this.isConnected || closeAfterPositioningFailure) {
      emitPopupEvent(this, 'lr-hide', false);
      return;
    }
    this.openVetoed = this.popupController.announce(this.open, () => {
      this.open = !this.open;
    });
  }

  /** The query an opening filters by. Free-text mode reopens on the committed text, so the field
   * stays editable in place rather than blanking into an empty filter. */
  private get openingQuery(): string {
    return this.commitsText && !this.textEdited && !this.explicitInputValue ? this._selected[0] ?? '' : this.query;
  }

  /** Opens the listbox and resolves after `lr-after-show`; a below-minimum query resolves
   * immediately without starting an opening. */
  show(): Promise<void> {
    if (this.open || this.interactionBarred) return Promise.resolve();
    const openingQuery = this.openingQuery;
    if (this.query !== openingQuery) {
      this.query = openingQuery;
      if (this.source || this.serverRequests) this.runSource(this.query);
    }
    if (!this.meetsMinimumQuery(this.query)) return Promise.resolve();
    const settled = this.popupController.wait(true);
    this.open = true;
    if (!this.open) this.popupController.release('lr-after-show');
    return settled;
  }
  /** Closes the listbox and resolves after `lr-after-hide`. */
  hide(): Promise<void> {
    if (!this.open) return Promise.resolve();
    const settled = this.popupController.wait(false);
    this.closeCleanupPending = true;
    this.open = false;
    return settled;
  }

  private finalizeCloseState(): void {
    if (!this.closeCleanupPending) return;
    this.closeCleanupPending = false;
    this.activeIndex = -1;
    // Single-select mode only shows `query` while `open` (see `displayValue`
    // above) -- but dismissing without picking a row (blur, Escape, or an
    // outside click) previously left an abandoned filter string sitting in
    // `query` forever, so the *next* reopen would reappear with stale text
    // and re-filter the list from it. Multiple mode is unaffected: its input
    // always shows `query` regardless of `open`, by design (a persistent
    // search box next to the tags).
    if (!this.multiple) {
      const queryChanged = this.query !== '';
      this.query = '';
      this.explicitInputValue = false;
      this.textEdited = false;
      if (queryChanged && this.source) {
        this.sourceResult = undefined;
        this.asyncRows = [];
        if (this.rowHtml.size) this.rowHtml = new Map();
        this.sourceFailed = false;
        this._sourceTotal = 0;
        this._sourceTruncated = false;
      }
    }
  }

  private activateListboxOverlay(): void {
    this.invalidateListboxPositioning();
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.restoreFocusOnClose = true;
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () =>
        this.renderRoot.querySelector('[part="listbox"]') as HTMLElement | null,
      onEscape: () => void this.hide(),
      onBackdrop: () => {
        this.restoreFocusOnClose = false;
        void this.hide();
      },
      restoreFocusTo: this.inputEl ?? null,
    });
    this.popupController.bindPointer();
    this.beginListboxPositioning();
  }

  private beginListboxPositioning(): void {
    const anchor = this.renderRoot.querySelector(
      '[part="combobox"]'
    ) as HTMLElement | null;
    const listbox = this.renderRoot.querySelector(
      '[part="listbox"]'
    ) as HTMLElement | null;
    if (anchor && listbox) {
      const generation = this.positioningGeneration;
      this.positioningReady = new Promise<boolean>((resolve) => {
        this.resolvePositioningReady = resolve;
      });
      void this.startListboxPositioning(generation, anchor, listbox);
    }
  }

  private invalidateListboxPositioning(): void {
    this.positioningGeneration++;
    this.cleanup?.();
    this.cleanup = undefined;
    this.resolvePositioningReady?.(false);
    this.resolvePositioningReady = undefined;
  }

  private resolveCurrentPositioning(positioned: boolean): void {
    const resolve = this.resolvePositioningReady;
    this.resolvePositioningReady = undefined;
    resolve?.(positioned);
  }

  private async startListboxPositioning(
    generation: number,
    anchor: HTMLElement,
    listbox: HTMLElement,
  ): Promise<void> {
    try {
      const runtime = await loadAnchoredOverlayRuntime();
      const { place } = runtime;
      if (
        generation !== this.positioningGeneration ||
        !this.open ||
        !this.isConnected ||
        this.renderRoot.querySelector('[part="combobox"]') !== anchor ||
        this.renderRoot.querySelector('[part="listbox"]') !== listbox
      ) {
        return;
      }
      this.placedTopLayer = syncTopLayerRelease(
        listbox, this.placedTopLayer, this.topLayer, runtime,
      );
      const cleanup = place(anchor, listbox, {
        placement: `${this.placement === 'top' ? 'top' : 'bottom'}-start`,
        ...topLayerPlacement(
          this.topLayer,
          resolveEffectivePositioningStrategy(this, this.strategy.authored, 'fixed'),
        ),
        sync: this.sync,
        onPlaced: () => {
          if (generation !== this.positioningGeneration) return;
          this.listboxPositioned = true;
          void this.updateComplete.then(() => {
            if (generation !== this.positioningGeneration || !this.open) return;
            this.resolveCurrentPositioning(true);
          });
        },
      });
      if (generation !== this.positioningGeneration) cleanup();
      else this.cleanup = cleanup;
    } catch {
      if (generation !== this.positioningGeneration || !this.open) return;
      this.resolveCurrentPositioning(false);
      this.closeAfterPositioningFailure = true;
      void this.hide();
    }
  }

  private teardownListboxOverlay(
    restoreFocus = this.restoreFocusOnClose
  ): void {
    this.invalidateListboxPositioning();
    this.restoringOverlayFocus = restoreFocus;
    try {
      this.overlayHandle?.deactivate({ restoreFocus });
    } finally {
      this.restoringOverlayFocus = false;
    }
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    this.restoreFocusOnClose = true;
  }

  private reconnectOpenPopup(): void {
    if (!this.isConnected || !this.open) return;
    this.activateListboxOverlay();
    if (this.source && (this.asyncRows.length === 0 || this.sourceRowsAreStale)) this.runSource(this.query);
  }

  /**
   * Applies `visibleOptions` as an inline `max-block-size` on the listbox.
   *
   * Measured rather than computed from a token, because a row's height varies with `sub` lines,
   * adornments, and group labels -- an estimate would cut a row in half. Measuring where row N
   * *starts* also naturally accounts for the listbox's own padding.
   *
   * The inline value keeps the positioner clamp inside its own `min()` rather than overriding the
   * stylesheet's: an inline declaration beats the shadow stylesheet outright, so writing a bare
   * pixel length here would let a capped listbox overflow the space the positioner actually has.
   * The property is removed entirely when the cap is unset, normalizes away, or is not exceeded, so
   * the stylesheet's own expression is what applies and behavior is unchanged.
   *
   * Deliberately NOT a custom property: `check-style-policy` forbids component runtime code writing
   * a documented `@cssprop`, and rightly so -- a documented hook is consumer-owned.
   */
  private syncVisibleOptionsCap(): void {
    const listbox = (this.renderRoot as ShadowRoot | undefined)?.querySelector<HTMLElement>(
      '[part="listbox"]',
    );
    if (!listbox) return;
    const clear = (): void => {
      listbox.style.removeProperty('max-block-size');
    };
    const requested =
      typeof this.visibleOptions === 'number' ? finiteCount(this.visibleOptions, 0) : 0;
    if (requested <= 0) return clear();
    const rows = listbox.querySelectorAll<HTMLElement>('[part="option"]');
    if (rows.length <= requested) return clear();
    const boundary = rows[requested]!;
    // Measured in the listbox's unscrolled layout coordinates: a scrolled list moves its rows up,
    // and an ancestor `transform: scale()` scales the rects but not `scrollTop` or the cap itself.
    const cap =
      (boundary.getBoundingClientRect().top - listbox.getBoundingClientRect().top) /
        layoutAxisExtent(listbox, 'height').scale + listbox.scrollTop;
    if (!Number.isFinite(cap) || cap <= 0) return clear();
    listbox.style.setProperty(
      'max-block-size',
      `min(${Math.ceil(cap)}px, var(--lr-positioner-available-block-size, var(--lr-size-18rem)))`,
    );
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed); // no-op in LyraElement/ReactiveElement today, but a future mixin's
    // updated() layered under this class must still run.
    this.syncExternalDescription();
    this.syncLoadingStates();
    // Every state that changes which rows render or how tall they are re-measures the cap: async
    // source status reveals rows after `asyncRows` already landed, and sanitized rich row markup
    // arrives after the rows it restyles. A highlight-only update deliberately does not.
    if (changed.has('visibleOptions') || changed.has('open') || changed.has('query') ||
        changed.has('options') || changed.has('asyncRows') || changed.has('maxRender') ||
        changed.has('value') || changed.has('listboxPositioned') || changed.has('strings') ||
        changed.has('lang') || changed.has('size') || changed.has('filter') ||
        changed.has('allowCreate') || changed.has('withUnknownOption') || changed.has('rowHtml') ||
        changed.has('rowHtmlUnavailable') || changed.has('sourceLoading') || changed.has('sourceFailed') ||
        changed.has('loading')) this.syncVisibleOptionsCap();
    // A vetoed transition already put `open` back during willUpdate(), so `changed` still names it
    // while nothing about the state actually moved: tearing down and rebuilding the popup
    // machinery here would undo the veto it was meant to honour.
    if (changed.has('open') && !this.openVetoed) {
      // All `open`-driven side effects (positioning and the click-outside listener) live here
      // rather than in show()/hide() so they run however `open` became true -- via
      // show()/hide()'s own user-interaction paths, or a consumer/test
      // setting `el.open` directly, which bypasses both entirely. The lr-show/lr-hide veto point
      // itself runs one step earlier, in willUpdate().
      if (this.open && this.isConnected) {
        this.activateListboxOverlay();
        // Don't settle a "show" transition for markup that's simply
        // rendering open for the first time (e.g. `<lr-combobox open>`) --
        // only for an actual closed-to-open transition.
        if (!this._isFirstUpdate) {
          void this.settleTransition('lr-after-show');
        }
        // Both branches go through the DEBOUNCED path on purpose: this runs inside updated(), and
        // the immediate path writes `loading` synchronously, which is a Lit change-in-update.
        if (this.refreshQueued) {
          this.refreshQueued = false;
          this.runSource(this.query);
        } else if (this.source && (this.asyncRows.length === 0 || this.sourceRowsAreStale)) {
          this.runSource(this.query);
        } else if (this.serverRequests) {
          // Opening requests at once rather than after the typing debounce. Deferred a microtask
          // because a server request writes `loading`, which would be a change-in-update here.
          queueMicrotask(() => {
            if (this.open && this.serverRequests) this.runSource(this.query, { immediate: true });
          });
        }
      } else if (!this.open) {
        this.teardownListboxOverlay();
        if (this.interactionBarred || this.minimumQueryCloseUnpainted) {
          this.popupController.cancel();
        } else if (!this._isFirstUpdate) {
          void this.settleTransition('lr-after-hide');
        }
      } else {
        this.teardownListboxOverlay(false);
      }
    } else if (changed.has('open') && this.openVetoed) {
      this.restoreFocusOnClose = true;
    }
    // `sync` is the one placement option that writes inline sizing onto the listbox, so a live
    // change has to re-run placement: the positioner releases the width it owns on the next setup.
    if ((changed.has('topLayer') || changed.has('sync')) && (!changed.has('open') || this.openVetoed) && this.open && this.isConnected) {
      this.invalidateListboxPositioning();
      this.beginListboxPositioning();
    }
    if (changed.has('name')) this.syncFormValue();
    if (changed.has('validators')) {
      this.updateValidity();
      this.syncValidatorAttributeObserver();
    }
    this.toggleAttribute(
      'data-invalid',
      !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid
    );
    if (changed.has('activeIndex') || changed.has('listboxPositioned')) {
      const listbox = this.renderRoot.querySelector<HTMLElement>('[part="listbox"]');
      const row = listbox?.querySelector<HTMLElement>('[part="option"][data-active]');
      if (listbox && row) revealRow(listbox, row);
    }
  }

  private settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    return this.popupController.settle(event, {
      waitForPosition: async (stale) => {
        while (this.open && !this.listboxPositioned) {
          const readiness = this.positioningReady;
          const positioned = await readiness;
          if (stale()) return false;
          if (positioned) break;
          if (readiness === this.positioningReady) return false;
        }
        return true;
      },
      conceal: () => { this.listboxHidden = true; this.listboxRendered = false; },
    });
  }

  /** Native notifications use Event; typed selection details belong to the lr-prefixed pair.
   * Text editing retains the original InputEvent metadata. */
  private emitValueEvents(rowData?: readonly unknown[], action?: { value: string; previousValue: string }): void {
    // Pinned to the un-narrowed class. Inside the class body `Multiple` is an unresolved type
    // parameter, which leaves the detail type an unresolved conditional that no concrete argument
    // list can be checked against -- the same reason `<lr-popover>`'s own lifecycle emits resolve
    // against its base event map. The constraint already guarantees the payload's shape.
    const self = this as unknown as LyraCombobox<boolean>;
    const data = rowData ? [...rowData] : this.resolveSelectedRowSlots().map((row) => row?.data);
    const previousValue = (this.multiple ? [...this.previousSelection] : this.previousSelection[0] ?? '') as LyraPickerDetailValue<boolean>;
    const detail = { value: action?.value ?? self.value, previousValue: action?.previousValue ?? previousValue, data };
    emitValueEvents(self, 'input', detail, detail => self.emit('lr-input', detail));
    emitValueEvents(self, 'change', detail, detail => self.emit('lr-change', detail));
  }

  /**
   * This component's own channel for writing `value`.
   *
   * The public accessor is narrowed by `Multiple`, and inside the class body that parameter is
   * unresolved -- so no concrete `string` or `string[]` is assignable to it, even though every
   * value written here is one of the two. One documented cast in one place, rather than a dozen at
   * the call sites; the runtime path is the public setter, unchanged.
   */
  private assignValue(next: string | string[] | null | undefined): void {
    this.value = next as LyraPickerValue<Multiple> | null | undefined;
  }

  private acceptsSelection(
    values: string[],
    row?: ComboboxSourceRow,
    occurrences?: readonly (ComboboxOccurrence | undefined)[],
  ): boolean {
    if (this.requestingSelection) return false;
    const self = this as unknown as LyraCombobox<boolean>;
    const { multiple, open, source, sourceToken, commitsText, clearOnSelect } = this;
    const proposedRows = occurrences
      ? occurrences.map((occurrence, index) => this.rowForOccurrence(occurrence, values[index]!))
      : this.resolveSelectedRowSlots(values, row);
    const data = proposedRows.map(option => option?.data);
    const option = row && this.sourceOptionsByRow.get(row);
    let accepted = false;
    this.requestingSelection = true;
    try {
      requestThenCommit({
        requestDetail: { value: multiple ? values : values[0] ?? '', previousValue: self.value, data },
        emitRequest: (detail, init: { cancelable: true }) => self.emit('lr-change-request', detail, init),
        guard: this.selectionGuard,
        commit: () => {
          if (this.interactionBarred || this.multiple !== multiple || this.open !== open ||
              this.source !== source || this.sourceToken !== sourceToken || this.commitsText !== commitsText || this.clearOnSelect !== clearOnSelect) return;
          if (option && (!this.renderRoot.querySelector<HTMLSlotElement>('slot:not([name])')?.assignedElements({ flatten: true }).includes(option) ||
              !isCatalogOptionAvailable(option, this) || option.value !== row?.value || !Object.is(option.data, row?.data))) return;
          accepted = true;
        },
      });
    } finally {
      this.requestingSelection = false;
    }
    return accepted;
  }

  /** Runs the cancelable option-creation contract, then performs its default append/select behavior. */
  private createOption(inputValue: string): void {
    if (isLiveDisabled(this) || this.readonly) return;
    const event = this.emit('lr-create', { inputValue }, { cancelable: true });
    if (event.defaultPrevented || isLiveDisabled(this) || this.readonly || !this.allowCreate) return;
    const option = this.ownerDocument.createElement(
      tag('option')
    ) as LyraOption;
    option.setAttribute('value', inputValue);
    option.textContent = inputValue;
    this.pickRow({ value: inputValue, label: inputValue }, option);
  }

  /** Commits arbitrary text in the single-select custom-value mode without adding an option. */
  private commitCustomValue(inputValue: string): void {
    if (isLiveDisabled(this) || this.readonly || this.multiple || !inputValue) return;
    const selectionChanged = this._selected[0] !== inputValue;
    if (selectionChanged && (!this.acceptsSelection([inputValue]) || !this.allowCustomValue)) return;
    this.touched = true;
    this._selectedLabelCache.set(inputValue, inputValue);
    this.assignValue(inputValue);
    this.query = '';
    this.explicitInputValue = false;
    void this.hide();
    if (selectionChanged) this.emitValueEvents();
  }

  /** `commit="text"`: commits `text` as the value, reporting a picked row's `data` when given.
   *  Returns whether the commit went ahead (a vetoed or withdrawn pick returns false). */
  private commitText(text: string, row?: ComboboxSourceRow, createdOption?: LyraOption): boolean {
    const changed = (this._selected[0] ?? '') !== text;
    const values = text ? [text] : [];
    if (changed && !this.acceptsSelection(values, row, row && [row])) return false;
    if (createdOption) {
      if (!this.allowCreate) return false;
      this.append(createdOption);
    }
    this.touched = true;
    this.assignValue(values);
    this.query = '';
    this.explicitInputValue = false;
    this.textEdited = false;
    void this.hide();
    if (changed) this.emitValueEvents(row && [row.data]);
    return true;
  }

  private pickRow(row: ComboboxSourceRow, createdOption?: LyraOption): void {
    const sourceOption = this.sourceOptionsByRow.get(row);
    if (isLiveDisabled(this) || this.readonly || row.disabled || (sourceOption && !isCatalogOptionAvailable(sourceOption, this))) return;
    if (row.createInput !== undefined) {
      this.createOption(row.createInput);
      return;
    }
    if (this.clearOnSelect && !this.multiple) {
      const value = this.commitsText ? row.label : row.value;
      const previousValue = this._selected[0] ?? '';
      if (!this.acceptsSelection([value], row, [row])) return;
      if (createdOption) {
        if (!this.allowCreate) return;
        this.append(createdOption);
      }
      this.touched = true;
      this.setValue([], true);
      this.query = '';
      this.explicitInputValue = false;
      this.textEdited = false;
      void this.hide();
      if (this.source || this.serverRequests) this.runSource(this.query);
      this.emitValueEvents([row.data], { value, previousValue });
      this.emit('lr-select', { value: row.value, row: Object.freeze({ ...row }), data: row.data });
      this.emit('lr-activate', { value: row.value });
      return;
    }
    if (this.commitsText) {
      if (this.commitText(row.label, row, createdOption)) this.emit('lr-activate', { value: row.value });
      return;
    }
    const values = this.multiple ? [...new Set(this._selected)] : [row.value];
    const index = this.multiple ? values.indexOf(row.value) : -1;
    let occurrences: (ComboboxOccurrence | undefined)[] | undefined;
    if (this.multiple) {
      const selected = this.multipleOccurrences;
      const firstOccurrenceByValue = new Map<string, ComboboxOccurrence | undefined>();
      for (const [position, value] of this._selected.entries()) {
        if (!firstOccurrenceByValue.has(value)) firstOccurrenceByValue.set(value, selected[position]);
      }
      occurrences = values.map((value) => firstOccurrenceByValue.get(value));
      if (index >= 0) {
        values.splice(index, 1);
        occurrences.splice(index, 1);
      } else {
        values.push(row.value);
        occurrences.push(sourceOption ?? row);
      }
    }
    const changed = this.multiple || this._selected[0] !== row.value;
    if (changed && !this.acceptsSelection(values, row, occurrences)) return;
    if (createdOption) {
      if (!this.allowCreate) return;
      this.append(createdOption);
      if (occurrences) occurrences[occurrences.length - 1] = createdOption;
    }
    this.touched = true;
    if (index >= 0 && !values.includes(row.value)) this._selectedRowCache.delete(row.value);
    else if (index < 0 && row.unknownValue === undefined) {
      this._selectedLabelCache.set(row.value, row.label);
      if (!this.multiple) this._selectedRowCache.clear();
      this._selectedRowCache.set(row.value, row);
    }
    this.setValue(values, true, sourceOption, occurrences,
      index < 0 && row.unknownValue === undefined ? row : undefined);
    this.query = '';
    this.explicitInputValue = false;
    if (!this.multiple) void this.hide();
    // The query resets to '' above but `asyncRows` doesn't refresh on its
    // own -- re-run `source` so the listbox (still open in multiple mode,
    // and whatever `asyncRows` holds for the next time it reopens in single
    // mode) matches the now-empty input instead of the stale prior query.
    if (this.source || this.serverRequests) this.runSource(this.query);
    if (changed) this.emitValueEvents();
    // Every activation of an available row reports, including the re-pick of the current selection
    // that `change`/`lr-change` are defined to stay silent for. See the class doc's `lr-activate`
    // entry.
    this.emit('lr-activate', { value: row.value });
  }

  /**
   * Removes exactly the occurrence at `index`, never every row sharing its public string value --
   * `multiple` mode's committed `value` can legitimately hold a repeated string (the `value`
   * setter never dedupes), and `shownTags` renders one tag per occurrence, so a value-keyed removal
   * would delete every duplicate in one click. Mirrors `<lr-select>`'s `removeValueAt()`.
   */
  private removeValueAt(index: number): void {
    if (isLiveDisabled(this) || this.readonly) return;
    if (index < 0 || index >= this._selected.length) return;
    const next = this._selected.filter((_, i) => i !== index);
    const occurrences = this.multipleOccurrences.filter((_, i) => i !== index);
    if (!this.acceptsSelection(next, undefined, occurrences)) return;
    this.touched = true;
    this.setValue(next, true, undefined, occurrences);
    this.emitValueEvents();
  }

  /**
   * The clear button clears both axes the control owns — the committed selection and the
   * in-progress filter text — but each announces only its own change. A query-only clear must stay
   * silent on `input`/`change`/`lr-clear` (there is no selection transition to report; that early
   * return is why the button used to be gated on the selection alone), while a selection-only clear
   * must stay silent on `lr-filter` (the filter text never moved).
   */
  private clear(): boolean {
    if (isLiveDisabled(this) || this.readonly) return false;
    const hadSelection = this._selected.length > 0;
    const queryChanged = this.query !== '';
    if (!hadSelection && !queryChanged) return false;
    if (hadSelection && !this.acceptsSelection([])) return false;
    if (hadSelection) {
      this.touched = true;
      this.assignValue([]);
    }
    this.query = '';
    this.explicitInputValue = false;
    this.textEdited = false;
    if (this.source || this.serverRequests) this.runSource(this.query);
    if (hadSelection) {
      this.emitValueEvents();
      this.emit('lr-clear');
    }
    if (queryChanged) this.emit('lr-filter', { value: this.query });
    return true;
  }

  private onInput = (e: Event): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    this.explicitInputValue = false;
    this.textEdited = this.commitsText;
    this.query = (e.target as HTMLInputElement).value;
    this.activeIndex = -1;
    void this.show();
    if (this.source || this.serverRequests) this.runSource(this.query);
    // One of the two user-driven `query` writers that announce the new filter text (the other is
    // the clear button, via `clear()`) -- see the `query` declaration above.
    this.emit('lr-filter', { value: this.query });
  };

  /**
   * Re-runs the current `source` query.
   *
   * The gap it closes: nothing else could invalidate a *stable* `source`. Reassigning the property
   * is the only other route, and that is a source-IDENTITY change -- it clears `asyncRows`, the
   * totals, and the pending-selection cache, which is the correct reaction to a genuinely
   * different provider and the wrong one for "ask the same provider again". `refresh()` therefore
   * changes nothing about the source, the debounce controller, or its delay: it simply issues one
   * more request for the text already typed, bypassing the debounce wait (the caller IS the
   * intent; there is no keystroke burst to coalesce).
   *
   * Called while the listbox is closed, it queues for the next open rather than fetching, matching
   * the component's existing "only queries while open" behaviour. Without a `source` it does
   * nothing at all -- local `<lr-option>` children are already live DOM.
   */
  refresh(): void {
    if (!this.source && !this.serverRequests) return;
    if (!this.open) {
      this.refreshQueued = true;
      return;
    }
    this.refreshQueued = false;
    this.runSource(this.query, { immediate: true });
  }

  /** Alias of {@link refresh}. */
  reload(): void {
    this.refresh();
  }

  private runSource(query: string, options?: { immediate?: boolean }): void {
    const source = this.source;
    if (!source && !this.serverRequests) return;
    if (!this.meetsMinimumQuery(query) || !this.meetsMinimumQuery(this.query)) {
      this.enforceMinimumQuery(false);
      return;
    }
    this.clearSourceTimer();
    const abort = this.sourceAbort;
    this.sourceAbort = undefined;
    const token = ++this.sourceToken;
    abort?.abort();
    if (token !== this.sourceToken || source !== this.source || !this.meetsMinimumQuery(this.query)) return;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!this.isConnected || !ownerWindow) return;
    const request = { query, token, owner: ownerWindow, source };
    // Server mode reports a scheduled request straight away, debounce wait included; the host
    // clears `loading` once it has replaced the options.
    if (!source) this.loading = true;
    if (options?.immediate) {
      // Straight through the same settle callback the debounce would have called, so the token
      // guard, abort wiring and result handling stay in exactly one place.
      this.runSourceRequest(request);
      return;
    }
    this.sourceDebounce.delayMs = this._sourceDelay;
    this.sourceDebounce.push(request);
    if (this.sourceRowsAreStale && !this.isUpdatePending) {
      // Opening can schedule from updated(), after the current render. Paint the status without
      // scheduling a Lit update from inside that completed render.
      queueMicrotask(() => {
        if (this.sourceDebounce.pendingValue === request) this.requestUpdate();
      });
    }
  }

  /** Runs one debounced `source()` call. The generation `token` is the guard that keeps a stale
   *  result from overwriting a newer one: it is re-checked here and again in every continuation
   *  below, because each `await` is another chance for a newer query, a re-parent, or a disconnect
   *  to have superseded this request while it was in flight. */
  private runSourceRequest({
    query,
    token,
    owner: ownerWindow,
    source,
  }: ComboboxSourceRequest): void {
    const isCurrent = () =>
      token === this.sourceToken &&
      source === this.source &&
      (source !== null || this.server) &&
      this.meetsMinimumQuery(query) &&
      this.meetsMinimumQuery(this.query) &&
      this.isConnected &&
      this.ownerDocument.defaultView === ownerWindow;
    if (!isCurrent()) return;
    const controller = new ownerWindow.AbortController();
    this.sourceAbort = controller;
    if (!source) {
      // Server mode: the host answers by replacing the light-DOM options, so there is no result
      // to await -- only the announcement, from the same microtask a provider call would get.
      void Promise.resolve().then(() => {
        if (isCurrent()) this.emit('lr-options-request', { query, signal: controller.signal });
      });
      return;
    }
    this.sourceLoading = true;
    this.sourceFailed = false;
    // `Promise.resolve().then(() => source(query, ...))` moves the call
    // itself inside a `.then()` callback, so a *synchronous* throw from
    // `source(query)` becomes a normal promise rejection the
    // following `.catch()` handles, instead of escaping this debounced
    // settle callback as an uncaught exception.
    Promise.resolve()
      .then(() => {
        if (!isCurrent()) return undefined;
        this.emit('lr-options-request', { query, signal: controller.signal });
        if (!isCurrent()) return undefined;
        return source(query, { signal: controller.signal, limit: MAX_SOURCE_ROWS });
      })
      .then((result) => {
        if (!isCurrent()) return;
        const normalized = normalizeSourceResult(result);
        if (!isCurrent()) return;
        this.sourceResult = { query, source };
        this._sourceTotal = normalized.total;
        this._sourceTruncated = normalized.truncated;
        this.asyncRows = normalized.rows;
        void this.sanitizeRowHtml(normalized.rows, isCurrent);
        this.sourceFailed = false;
        this.sourceEverSettled = true;
        this.applyPendingSelectedRows(true);
        const selected = new Set(this._selected);
        // Rows can share a value: refresh a selection with the row that still matches its cached
        // label and data, else with the first row carrying that value.
        const prior = new Map(this._selectedRowCache);
        const refreshed = new Set<string>();
        for (const row of normalized.rows) {
          if (!selected.has(row.value)) continue;
          const cached = prior.get(row.value);
          if (refreshed.has(row.value) &&
              !(cached && cached.label === row.label && Object.is(cached.data, row.data))) continue;
          this._selectedRowCache.set(row.value, row);
          refreshed.add(row.value);
        }
      })
      .catch((err) => {
        if (!isCurrent()) return;
        this.sourceEverSettled = true;
        this.sourceResult = { query, source };
        // Either outcome retires the previous query's rows: they never answered this one.
        this.asyncRows = [];
        if (this.rowHtml.size) this.rowHtml = new Map();
        this._sourceTotal = 0;
        this._sourceTruncated = false;
        this.activeIndex = -1;
        // A superseded request already failed isCurrent(). An AbortError that still reaches this
        // point left the current query unanswered, so it is a failure like any other rejection.
        this.sourceFailed = true;
        this.sourceErrorAnnouncements.announceAssertive(
          this.localize('comboboxLoadError')
        );
        // Non-cancelable: the failure has already happened and the error row is already the
        // rendered outcome, so there is nothing here for a listener to veto. It carries the raw
        // rejection so a host can log or report it -- the rendered copy stays localized and never
        // leaks the message.
        this.emit('lr-source-error', { error: err, query });
        this.emit('lr-options-error', { error: err, request: { query } });
        if (DEV_DIAGNOSTICS) devWarnOnce('lr-combobox-source-rejected', '<lr-combobox> source() rejected:', err);
      })
      .finally(() => {
        if (token === this.sourceToken) {
          this.sourceLoading = false;
          this.normalizeActiveIndex();
        }
      });
  }

  /** Sanitizes the optional `html` of one settled result. Every await is followed by the request's
   *  own generation check plus a row-identity check, so a slower sanitizer pass for a superseded
   *  result never writes over a newer one. A missing, unusable or throwing sanitizer leaves every
   *  row on its plain label and surfaces the localized fallback note and one announcement. */
  private async sanitizeRowHtml(rows: readonly ComboboxSourceRow[], isCurrent: () => boolean): Promise<void> {
    this.rowHtml = new Map();
    const pending = rows.filter((row) => row.html !== undefined);
    if (pending.length === 0) {
      this.rowHtmlUnavailable = false;
      return;
    }
    const isStale = () => !isCurrent() || this.asyncRows !== rows;
    let next: Map<ComboboxSourceRow, string> | null = null;
    try {
      const result = await sanitizeComboboxOptionHtml(pending, this.ownerDocument, isStale);
      if (result === 'stale') return;
      next = result;
    } catch {
      next = null;
    }
    if (isStale()) return;
    if (next) {
      this.rowHtml = next;
      this.rowHtmlUnavailable = false;
      return;
    }
    if (!this.rowHtmlUnavailable)
      this.sourceErrorAnnouncements.announcePolite(this.localize('comboboxRichContentUnavailable'));
    this.rowHtmlUnavailable = true;
  }

  private clearSourceTimer(): void {
    // Cancel, never dispose: a disconnect may be a re-parent, and the combobox must still be able
    // to debounce a later query. The controller clears through the realm that scheduled the work.
    this.sourceDebounce.cancel();
  }

  private onInputBlur = (event: FocusEvent): void => {
    // A blur the platform forces when this focused native input becomes
    // `disabled` (see the `?disabled=${this.effectiveDisabled}` binding above) is not a real user
    // interaction -- marking `touched` for it could reenter an in-flight Lit update and trip Lit's
    // dev-mode "scheduled an update after an update completed" warning.
    if (!isLiveDisabled(this)) this.touched = true;
    // Synchronously, not from `updated()`: `:state(user-invalid)` has to be true the moment focus
    // leaves, the same instant native `:user-invalid` starts matching.
    this.syncCustomStates();
    this.onComboFocusOut(event);
    relayNativeEvent(this, event);
  };

  private onComboFocusOut = (event: FocusEvent): void => {
    // Moving from the input to a trigger control must preserve the query until that control
    // activates. In particular, closing on input blur would remove a query-only clear button
    // before its native click. Tab still dismisses when focus leaves the whole trigger.
    if (this.containsControlFocus(event.relatedTarget)) return;
    this.dismissOnFocusExit();
  };

  /** Focus left the whole control: free text is committed, then the popup closes. */
  private dismissOnFocusExit(): void {
    this.restoreFocusOnClose = false;
    if (this.commitsText && this.textEdited && !isLiveDisabled(this) && !this.readonly) this.commitText(this.query);
    void this.hide();
  }

  /**
   * Whether `target` keeps focus inside this control: the trigger row always, and the listbox
   * while it shows the failed-source dialog, whose retry control (or replacement `source-error`
   * content) is reachable with Tab. A focus move between those surfaces is not a dismissal.
   */
  private containsControlFocus(target: EventTarget | null): boolean {
    if (!target || typeof (target as Node).nodeType !== 'number') return false;
    const node = target as Node;
    const trigger = this.renderRoot.querySelector('[part="combobox"]');
    if (trigger?.contains(node)) return true;
    if (!this.sourceErrorShown) return false;
    const listbox = this.renderRoot.querySelector('[part="listbox"]');
    if (!listbox) return false;
    // Slotted `source-error` content can be light DOM of this element or of a wrapper forwarding it.
    return isElementNode(node) && composedContains(listbox, node);
  }

  private onListboxFocusOut = (event: FocusEvent): void => {
    if (!this.open || this.containsControlFocus(event.relatedTarget)) return;
    this.dismissOnFocusExit();
  };

  /** Focuses the filter input without the focus handler's implicit open. */
  private focusInputSilently(): void {
    const restoringFocus = this.restoringOverlayFocus;
    this.restoringOverlayFocus = true;
    try {
      this.inputEl?.focus();
    } finally {
      this.restoringOverlayFocus = restoringFocus;
    }
  }

  /** The retry control unmounts when the retried request starts, so a focused retry hands focus
   *  back to the filter input instead of dropping it on the document. */
  private retrySource(): void {
    const focused = shadowFocusTarget(this);
    const retryFocused = Boolean(focused && this.renderRoot.querySelector('[part="listbox"]')?.contains(focused));
    this.refresh();
    if (retryFocused) this.focusInputSilently();
  }

  private onInputFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    if (!this.restoringOverlayFocus) void this.show();
    relayNativeEvent(this, event);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e) || isLiveDisabled(this) || this.readonly) return;
    // Shift+Arrow/Home/End extend the text selection of the filter input; they are not listbox moves.
    if (e.shiftKey && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const navigable = ['ArrowDown', 'ArrowUp', 'Enter', 'Home', 'End'].includes(e.key)
      ? this.navigableRows(this.renderedRows.rows)
      : [];
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (!this.meetsMinimumQuery(this.open ? this.query : this.openingQuery)) return;
        e.preventDefault();
        if (!this.open) {
          // Open first: show() aligns the query (free-text mode reopens on the committed text), and
          // the highlighted row must index the rows that opening actually renders.
          void this.show();
          const opened = this.navigableRows(this.renderedRows.rows);
          const selected = new Set(this.committed);
          // Free-text mode commits a label, not an option value.
          this.activeIndex = opened.findIndex(row => selected.has(this.commitsText ? row.label : row.value));
          return;
        }
        if (e.key === 'ArrowDown') {
          this.activeIndex = Math.min(navigable.length - 1, this.activeIndex + 1);
          break;
        }
        this.activeIndex = navigable.length ? Math.max(0, this.activeIndex - 1) : -1;
        break;
      case 'Enter': {
        const activeRow = navigable[this.activeIndex];
        if (this.open && activeRow) {
          e.preventDefault();
          this.pickRow(activeRow);
          break;
        }
        if (this.commitsText && this.textEdited) {
          const wasOpen = this.open;
          this.commitText(this.query);
          if (wasOpen) {
            e.preventDefault();
            break;
          }
        }
        const create = this.open && this.allowCreate && navigable.find(row => row.createInput)?.createInput;
        if (create) {
          e.preventDefault();
          this.createOption(create);
          break;
        }
        if (
          this.open &&
          this.allowCustomValue &&
          !this.multiple &&
          this.query.trim()
        ) {
          e.preventDefault();
          this.commitCustomValue(this.query.trim());
          break;
        }
        // Nothing highlighted to commit, so the keystroke means what it means in any other text
        // field: implicit submission of the ancestor form. The internal input lives in a shadow
        // root and has no form owner, so the platform can never do it here.
        submitOnEnter(this, e);
        break;
      }
      case 'Escape':
        if (
          this.open &&
          (!this.overlayHandle?.isActive() || this.overlayHandle.isTopmost())
        ) {
          e.preventDefault();
          void this.hide();
        }
        break;
      case 'Home':
      case 'End':
        if (this.open) {
          e.preventDefault();
          this.activeIndex = e.key === 'Home' && navigable.length ? 0 : navigable.length - 1;
        }
        break;
      case 'Backspace':
        if (this.multiple && !this.query && this._selected.length) {
          this.removeValueAt(this._selected.length - 1);
        }
        break;
    }
  };

  private onComboMouseDown = (e: MouseEvent): void => {
    // Secondary and middle presses keep their native meaning (context menu, paste, autoscroll).
    if (isLiveDisabled(this) || e.button !== 0) return;
    // The free-text input owns the browser's native caret placement and Shift-selection defaults.
    // A mousedown whose real target is the input itself (not just something inside it -- there is
    // nothing inside it) must therefore remain uncancelled; preventing it here would strip basic
    // text editing from the combobox's own input. Its own `focus` handler (`onInputFocus`) already
    // opens the listbox, so nothing else needs to run on this path. Mirrors
    // `internal/catalog-picker.ts`'s `handleComboMouseDown`.
    if (e.composedPath()[0] === this.inputEl) {
      // A press on the already-focused input gets no new focus event, so reopen here.
      if (shadowFocusTarget(this) === this.inputEl && !this.open && !this.readonly) void this.show();
      return;
    }
    // A text node target (synthetic dispatch on slotted text) resolves through its parent element.
    const origin = e.target as Node | null;
    const target = isElementNode(origin) ? origin : origin?.parentElement;
    if (target?.closest('button')) return;
    e.preventDefault();
    this.inputEl?.focus();
    void this.show();
  };

  // Delegated onto [part="listbox"] (see render()) rather than one closure
  // pair allocated per option per render -- the click handler resolves the
  // target row via closest('[part="option"]') + its data-index.
  //
  // mousedown must be cancelled for ANY press inside the listbox, not just on
  // option rows: the browser's default action moves focus to the pressed
  // element, so a drag on the listbox scrollbar, a press on a group label, or
  // the overflow row would blur the input, whose blur handler hides the
  // dropdown mid-interaction. Cancelling mousedown does not suppress the
  // subsequent click, so option selection still lands in onListboxClick.
  private onListboxMouseDown = (e: MouseEvent): void => {
    // A text field in replacement `source-error` content needs the press to place its caret and
    // take focus; focus moving there keeps the listbox open (see containsControlFocus()).
    if (this.sourceErrorShown && e.composedPath().some((node) => isElementNode(node) && node.matches(TEXT_ENTRY_SELECTOR))) return;
    e.preventDefault();
  };

  private onListboxClick = (e: MouseEvent): void => {
    if (this.hidesStaleSourceResults && (!this.open || this.sourceRowsAreStale || this.pending)) return;
    const origin = e.target as Node | null;
    const optionEl = (isElementNode(origin) ? origin : origin?.parentElement)?.closest<HTMLElement>(
      '[part="option"]'
    ) ?? null;
    const row = this._renderedRows[Number(optionEl?.dataset['index'])];
    if (row) this.pickRow(row);
  };

  private renderRows(
    rows: readonly ComboboxSourceRow[],
    activeId: string
  ): TemplateResult[] {
    const out: TemplateResult[] = [];
    let currentGroup: string | undefined;
    let currentGroupRows: TemplateResult[] = [];
    let groupIndex = 0;
    const selectedSet = new Set(this.committed);
    const flushGroup = (): void => {
      if (!currentGroupRows.length) return;
      if (currentGroup) {
        const labelId = `${this.listId}-group-${groupIndex++}`;
        out.push(html`<div role="group" aria-labelledby=${labelId}>
          <div id=${labelId} part="group-label" class="group-label">${currentGroup}</div>
          ${currentGroupRows}
        </div>`);
      } else {
        out.push(...currentGroupRows);
      }
      currentGroupRows = [];
    };
    rows.forEach((o, i) => {
      if (o.group !== currentGroup) {
        flushGroup();
        currentGroup = o.group;
      }
      const id = `${this.listId}-opt-${i}`;
      const sourceOption = this.sourceOptionsByRow.get(o);
      const richHtml = this.rowHtml.get(o);
      const selected = this.multiple || this.source || o.unknownValue !== undefined
        ? selectedSet.has(o.value)
        : this.singleSelectedOption !== undefined && sourceOption === this.singleSelectedOption;
      if (selected && !this.multiple) selectedSet.delete(o.value);
      currentGroupRows.push(
        html`<div
          part="option"
          id=${id}
          role="option"
          data-index=${i}
          data-value=${o.value}
          ?data-create=${o.createInput !== undefined}
          ?data-unknown-value=${o.unknownValue !== undefined}
          title=${o.title || nothing}
          aria-selected=${selected ? 'true' : 'false'}
          aria-disabled=${o.disabled ? 'true' : 'false'}
          aria-label=${o.accessibleLabel || nothing}
          ?data-active=${id === activeId}
        >
          ${o.start
            ? renderInertPresentation(adornmentContent(o.start), { part: 'option-start' })
            : ''}
          ${o.icon
            ? renderInertPresentation(o.icon, { part: 'option-icon' })
            : ''}
          ${o.dotColor
            ? html`<span
                part="option-dot"
                style=${styleMap({ background: sanitizeCssColor(o.dotColor) ?? 'transparent' })}
              ></span>`
            : ''}
          <span part="option-label">
            ${richHtml === undefined
              ? html`<span>${bdi(o.label)}</span>`
              : html`<span class="sr-only">${bdi(o.label)}</span
                ><span part="option-html" aria-hidden="true" dir="auto">${unsafeHTML(richHtml)}</span>`}
            ${o.sub ? html`<span part="option-sub">${bdi(o.sub)}</span>` : ''}
          </span>
          ${o.badge != null
            ? html`<span part="option-badge">${o.badge}</span>`
            : ''}
          ${o.end
            ? renderInertPresentation(adornmentContent(o.end), { part: 'option-end' })
            : ''}
        </div>`
      );
    });
    flushGroup();
    return out;
  }

  /** One built-in selected chip, or the consumer's safe Lit/DOM/text replacement. */
  private renderTag(value: string, index: number): unknown {
    const occurrence = this.multipleOccurrences[index];
    const option = isLyraOptionElement(occurrence) ? occurrence : this.optionIndex.values.get(value);
    if (this.getTag && option) return this.getTag(option, index);
    const label = this.labelFor(value, index);
    const unknown = this.isUnknownValue(value);
    return html`<span part="tag" title=${option?.title || nothing} ?data-unknown-value=${unknown}>
      <span part="tag-label"
        ><span part="tag__content" aria-hidden="true">${label}</span
        >${unknown
          ? html`<span part="unknown-value">${this.localize('notInCatalog')}</span>`
          : ''}</span
      >
      <button
        part="tag__remove-button tag__remove-button__button"
        type="button"
        ?disabled=${this.effectiveDisabled || this.readonly}
        aria-label=${this.localize('removeWithContext', undefined, { label })}
        @click=${(event: Event) => {
          event.stopPropagation();
          // Guards a stale closed-over `index`/`value` pair: a second click on this same button,
          // fired before Lit re-renders the tag row away, would otherwise remove whatever
          // occurrence now sits at `index` after the first click shifted the array.
          if (this._selected[index] !== value) return;
          const button = event.currentTarget as HTMLButtonElement;
          const retainsFocus = button.matches(':focus') ? captureFocusContinuity(this) : undefined;
          this.removeValueAt(index);
          if (retainsFocus) {
            // The tag row renders by position, so removing the last chip removes the focused
            // button itself: move focus to the chip now at its place, else to the input.
            void this.updateComplete.then(() => {
              if (!retainsFocus() || (button.isConnected && shadowFocusTarget(this) === button)) return;
              const buttons = this.renderRoot.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]');
              const next = buttons[Math.min(index, buttons.length - 1)];
              // Falling back to the input must not open a listbox the removal left closed.
              if (next) next.focus();
              else this.focusInputSilently();
            });
          }
        }}
      >
        <span part="tag__remove-button__base">${closeIcon()}</span>
      </button>
    </span>`;
  }

  private statusText(
    key: string,
    override: string | undefined,
    values?: Record<string, string | number>
  ): string {
    if (override == null) return this.localize(key, undefined, values);
    if (values === undefined) return override;
    return override.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = values[name];
      return typeof value === 'string' || typeof value === 'number' ? String(value) : match;
    });
  }

  override render(): TemplateResult {
    const { rows, overflow } = this.listboxRendered ? this.renderedRows : { rows: [], overflow: 0 };
    this._renderedRows = rows;
    const navigable = this.navigableRows(rows);
    const active = navigable[this.activeIndex];
    const activeId = active ? `${this.listId}-opt-${rows.indexOf(active)}` : '';

    const shownTags = this.multiple
      ? this._selected.slice(0, this.maxOptionsVisible)
      : [];
    const extra = this.multiple ? this._selected.length - shownTags.length : 0;
    const hasValue = this._selected.length > 0;
    // Only when displayValue actually renders the resolved label: while open, in multiple mode, or
    // after an explicit inputValue/setRangeText() write, the input shows the query/text instead
    // (see displayValue below), and a multi-mode unknown value is flagged per chip by renderTag()
    // instead.
    const singleValueUnknown =
      !this.multiple &&
      !this.open &&
      !this.explicitInputValue &&
      hasValue &&
      this.isUnknownValue(this._selected[0]!);
    // The clear button covers both axes, so it also has to render for a filter-only state.
    // `displayValue` only surfaces `query` while the listbox is open (single-select) or in
    // `multiple` mode -- outside those, a closed single-select shows the *selected label*, so a
    // button gated on the bare `query !== ''` would offer to clear text the user cannot see.
    const hasVisibleQuery = this.query !== '' && (this.open || this.multiple);
    const supporting = formControlSupportingState({
      presence: this.slotPresence, idPrefix: 'combobox', hint: this.hint,
      errorText: this.errorText, withHint: this.withHint, helpText: this.helpText,
    });
    const hasLabel =
      this.withLabel || this.slotPresence.has('label') || (this.label ?? '').length > 0;
    const describedBy = this.localDescriptionIds = [
      this.multiple && hasValue ? 'combobox-value' : '',
      supporting.describedBy,
    ]
      .filter(Boolean)
      .join(' ');
    const invalid =
      supporting.hasError ||
      (!this.barredFromValidation && this.touched && !this.internals.validity.valid);
    const pending = this.pending;
    const sourceErrorShown = this.sourceErrorShown;
    const showLoadingRow = pending && rows.length === 0;
    this.loadingRowShown = this.listboxRendered && this.open && showLoadingRow;

    return html`
      <div part="form-control">
        <label
          part="form-control-label"
          for=${this.inputId}
          ?hidden=${!hasLabel}
        >
          <span part="label">${this.label}<slot name="label"></slot></span>
        </label>
        <div
          part="combobox"
          @mousedown=${this.onComboMouseDown}
          @focusout=${this.onComboFocusOut}
        >
          <span part="form-control-input" class="control-contents">
            <span part="start" ?hidden=${!this.slotPresence.has('start')}>
              <slot name="start"></slot>
            </span>
            <div part="tags">
              ${shownTags.map((value, index) => this.renderTag(value, index))}
              ${extra > 0
                ? html`<span part="tag tag-overflow" aria-hidden="true"
                    >${this.localize('comboboxSelectedOverflow', undefined, {
                      n: getNumberFormat(this.effectiveLocale).format(extra),
                    })}</span
                  >`
                : ''}
            </div>
            ${this.multiple && hasValue
              ? html`<span id="combobox-value" class="sr-only"
                  >${this.selectedLabels}</span
                >`
              : ''}
            <input
              id=${this.inputId}
              part="combobox-input"
              dir=${this.displayValue ? 'auto' : nothing}
              role="combobox"
              aria-label=${hostAriaLabel(this) ??
              (hasLabel
                ? nothing
                : this.placeholder || this.localize('comboboxLabel'))}
              aria-describedby=${describedBy || nothing}
              aria-expanded=${this.open ? 'true' : 'false'}
              aria-controls=${this.listId}
              aria-haspopup=${sourceErrorShown ? 'dialog' : nothing}
              aria-activedescendant=${activeId || nothing}
              aria-autocomplete="list"
              aria-required=${this.required ? 'true' : 'false'}
              aria-invalid=${invalid ? 'true' : 'false'}
              autocomplete=${this.autocomplete || nothing}
              inputmode=${this.inputMode || nothing}
              enterkeyhint=${this.enterKeyHint || nothing}
              spellcheck=${this.spellcheck}
              autocapitalize=${this.autocapitalize || nothing}
              autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
              .value=${live(this.displayValue)}
              placeholder=${hasValue && !this.multiple ? '' : this.placeholder}
              ?disabled=${this.effectiveDisabled}
              ?readonly=${this.readonly}
              ?data-unknown-value=${singleValueUnknown}
              @input=${this.onInput}
              @keydown=${this.onKeyDown}
              @focus=${this.onInputFocus}
              @blur=${this.onInputBlur}
            />
            ${singleValueUnknown
              ? html`<span part="unknown-value">${this.localize('notInCatalog')}</span>`
              : ''}
            ${(this.clearable || this.withClear) &&
            (hasValue || hasVisibleQuery)
              ? html`<span class="clear-action"><button
                  part="clear-button"
                  type="button"
                  ?disabled=${this.effectiveDisabled || this.readonly}
                  aria-label=${this.localize('clear')}
                  @mousedown=${(e: MouseEvent) => e.preventDefault()}
                  @click=${(e: Event) => {
                    e.stopPropagation();
                    const retainsFocus = captureFocusContinuity(this);
                    if (!this.clear() && !retainsFocus()) return;
                    // Clearing can remove this focused button; return focus without reopening
                    // a listbox that was already closed.
                    this.focusInputSilently();
                  }}
                >
                  <span aria-hidden="true" inert
                    ><slot name="clear-icon">${closeIcon()}</slot></span
                  >
                </button></span>`
              : ''}
            ${pending && !this.loadingRowShown
              ? html`<span part="spinner" aria-hidden="true" inert>${spinnerIcon()}</span>`
              : ''}
            <span part="end" ?hidden=${!this.slotPresence.has('end')}>
              <slot name="end"></slot>
            </span>
            <span part="expand-icon" aria-hidden="true" inert
              ><slot name="expand-icon">${chevronIcon()}</slot></span
            >
          </span>
        </div>
        <div
          part="listbox"
          ?hidden=${this.listboxHidden}
          ?data-positioned=${this.listboxPositioned}
          id=${this.listId}
          role=${sourceErrorShown ? 'dialog' : 'listbox'}
          aria-busy=${this.hidesStaleSourceResults ? String(pending) : nothing}
          aria-label=${sourceErrorShown ? this.localize('comboboxLoadError') : nothing}
          aria-multiselectable=${sourceErrorShown
            ? nothing
            : this.multiple
            ? 'true'
            : 'false'}
          @mousedown=${this.onListboxMouseDown}
          @focusout=${this.onListboxFocusOut}
          @click=${this.onListboxClick}
        >
          <span class="glass-scroll-layer" aria-hidden="true"></span>
          ${!this.listboxRendered
            ? nothing
            : showLoadingRow
            ? html`<div class="loading" part="status loading" role="option" aria-selected="false" aria-disabled="true"
                ><slot name="loading">${this.statusText('loading', this.loadingText)}</slot></div
              >`
            : sourceErrorShown
            ? html`<div class="source-error" part="source-error-row" role="presentation">
                ${renderDataState(
                  this,
                  {
                    loading: false,
                    error: true,
                    empty: false,
                    // The component's own catalog key, resolved here so adopting the shared
                    // renderer does not change a single word of the shipped copy.
                    errorHeading: this.localize('comboboxLoadError'),
                    compact: true,
                    // A listbox may not own a document-outline heading -- the renderer's own doc
                    // comment names this exact position as the case to opt out in.
                    headingLevel: 'none',
                    onRetry: () => this.retrySource(),
                    emitRetryRequest: (detail, init: { cancelable: true }) => this.emit('lr-retry-request', detail, init),
                    // `error` is already this form control's validation-message slot; see the
                    // renderer's `slotNames` doc for why that collision has to be renamed here.
                    slotNames: { error: 'source-error' },
                  },
                  { error: 'source-error' },
                  'lr-retry-request'
                )}
              </div>`
            : rows.length === 0
            ? this.query === ''
              ? html`<div class="empty" part="status empty" role="option" aria-selected="false" aria-disabled="true"
                  ><slot name="empty">${this.statusText('noMatches', this.emptyText)}</slot></div
                >`
              : html`<div class="empty" part="status no-results" role="option" aria-selected="false" aria-disabled="true"
                  ><slot name="no-results">${this.statusText('noMatches', this.emptyText)}</slot></div
                >`
            : html`${this.renderRows(rows, activeId)}
              ${overflow > 0
                ? html`<div part="option-overflow">${this.statusText(
                      'comboboxOverflow',
                      this.overflowText,
                      {
                        n: getNumberFormat(this.effectiveLocale).format(overflow),
                      }
                    )}</div>`
                : ''}
              ${this.rowHtmlUnavailable && rows.some((row) => row.html !== undefined)
                ? html`<div part="option-html-fallback">${this.localize('comboboxRichContentUnavailable')}</div>`
                : ''}`}
        </div>
        ${renderFormControlHintError({
          ...supporting, idPrefix: 'combobox', hint: this.hint || this.helpText,
          errorText: this.slotPresence.has('error') ? '' : this.errorText, helpTextSlot: true,
        })}
      </div>
      <slot
        @slotchange=${this.collectOptions}
        @lr-option-change=${this.onOptionChange}
        hidden
      ></slot>
    `;
  }
}

installNativeInputModeAliases(LyraCombobox.prototype);

declare global {
  interface HTMLElementTagNameMap {
    'lr-combobox': LyraCombobox;
  }
}
