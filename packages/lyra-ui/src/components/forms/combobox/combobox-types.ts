import type { LyraSelectionDirection } from '../../../internal/shared-unions.js';
import type { LyraOption } from './option.class.js';

// Public option, source and event types of `lr-combobox`.

export type OptionFilter = (option: LyraOption, query: string) => boolean;

export type LyraComboboxPlacement = 'top' | 'bottom';

/** What a single-select `lr-combobox` pick commits: the option's `value`, or its label as free text. */
export type LyraComboboxCommit = 'value' | 'text';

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

/** Whether a changed query keeps its previous suggestions during the source debounce. */
export type ComboboxStaleResults = 'keep' | 'loading';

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

/** Detail of `lr-filter`: the in-progress filter text, never the committed selection. */
export interface ComboboxFilterDetail {
  query: string;
  /** @deprecated Read `query`, which has the same value. */
  value: string;
}
