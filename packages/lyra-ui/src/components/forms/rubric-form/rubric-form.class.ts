export type {} from '../../layout/segmented/segmented.class.js';
export type {} from '../slider/slider.class.js';
export type {} from '../textarea/textarea.class.js';
import { activeFocusFromHost, deepActiveElementIn } from '../../../internal/active-element.js';
import { ownRegistry } from '../../../internal/definition-registry.js';
import { StructuredFormValidityController } from '../../../internal/form-validator-runtime.js';
import { isHandledOrComposingKey, isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import {
  BUILDER_CHILD_EVENTS,
  BUILDER_CHILD_FOCUS_EVENTS,
  containShadowChildEvents,
} from '../../../internal/child-event-containment.js';
import { omittedEmptyStringConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { guard } from 'lit/directives/guard.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { noteWrite, writeDefault } from '../../../internal/early-property-writes.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import { styles } from './rubric-form.styles.js';
import { agentActionButtonStyles } from '../../agent-tools/agent-action-button.styles.js';
import type { LyraSegmentedItem } from '../../layout/segmented/segmented.class.js';
import type { LyraSelect } from '../select/select.class.js';
import {
  FormAssociated,
  isLiveDisabled,
  type FormSubmissionValue,
  type FormValueAdapter,
} from '../../../internal/form-associated.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteMidpoint } from '../../../internal/numbers.js';
import { clampSteppedValue } from '../../../internal/step-value.js';
import {
  getOwnDataDescriptor,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { awaitLazyChildren, ensureLazyChildren, hasMissingLazyChildren } from '../../../internal/lazy-children.js';
import { renderLoadNotice } from '../../../internal/load-notice.js';
import { loadNoticeStyles } from '../../../internal/load-notice.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_rubricKeysLimit, LYRA_DEFAULT_rubricSkip, LYRA_DEFAULT_rubricSubmit, LYRA_DEFAULT_rubricSubmitAndNext } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_schemaViewerRequired, LYRA_DEFAULT_unsupportedFieldType, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

// Category criteria register their controls the first time a criterion of that kind renders.
const RUBRIC_CHILDREN = {
  select: () => import('../../lr-select.js'),
  option: () => import('../../lr-option.js'),
  checkbox: () => import('../../lr-checkbox.js'),
  'checkbox-group': () => import('../../lr-checkbox-group.js'),
};

// Value, request, popup, focus and validity events of the rubric's own composed controls; the rubric
// re-emits its aggregate value events from the host instead.
const RUBRIC_CHILD_EVENTS = Object.freeze([
  ...BUILDER_CHILD_EVENTS,
  ...BUILDER_CHILD_FOCUS_EVENTS,
  'lr-change-request',
]);
const TRAILING_STOPS = new Set(['.', '。', '۔']);

// A registry may wait forever for a child definition. Only the rubric owns the focus request.
function weakFocusRequest(request: WeakRef<() => void>): () => void {
  return () => request.deref()?.();
}

function stripTrailingStops(text: string): string {
  let end = text.length;
  while (end > 0 && TRAILING_STOPS.has(text[end - 1]!)) end -= 1;
  return text.slice(0, end);
}

export interface RubricKeyOption {
  readonly value: string;
  readonly label?: string;
  readonly description?: string;
  /** Optional decorative leading visual, rendered into `<lr-option>`'s `start` slot (single-select)
   *  or inline before the label (multiple-select). Deliberately general Lit content rather than an
   *  icon-name string, matching `LyraFilterBarOption.icon`/`LyraSegmentedItem.icon`. Rendered
   *  inert and `aria-hidden`, so it never contributes to the option's accessible name. */
  readonly icon?: unknown;
}

interface RubricKeyBase {
  readonly key: string;
  readonly label?: string;
  readonly description?: string;
  readonly required?: boolean;
}

export interface ScoreRubricKey extends RubricKeyBase {
  readonly type: 'score';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

export interface CategoryRubricKey extends RubricKeyBase {
  readonly type: 'category';
  readonly options?: readonly RubricKeyOption[];
  readonly multiple?: boolean;
}

export interface CommentRubricKey extends RubricKeyBase {
  readonly type: 'comment';
  readonly placeholder?: string;
}

/** Discriminated, immutable field schema; each variant exposes only meaningful configuration. */
export type RubricKey = ScoreRubricKey | CategoryRubricKey | CommentRubricKey;
export type RubricValue = Readonly<Record<string, number | string | readonly string[] | undefined>>;

const EMPTY_KEYS: readonly RubricKey[] = [];
const EMPTY_VALUE: RubricValue = {};
const MAX_RUBRIC_COLLECTION_ENTRIES = 10_000;
/** Fields admitted from `keys`. Every admitted field renders a composed control and is re-rendered
 * and re-validated on each edit, so the schema stays far below the generic collection ceiling. */
const MAX_RUBRIC_KEYS = 500;

function cloneRubricValue(value: RubricValue): RubricValue {
  return Object.freeze(
    Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, Array.isArray(entry) ? Object.freeze([...entry]) : entry]),
  )
  );
}

function projectRubricStringArray(value: unknown): readonly string[] | undefined {
  try {
    if (!Array.isArray(value)) return undefined;
    const length = readOwnArrayLength(value);
    if (length === undefined) return undefined;
    const values: string[] = [];
    for (let index = 0; index < Math.min(length, MAX_RUBRIC_COLLECTION_ENTRIES); index += 1) {
      const entry = getOwnDataDescriptor(value, String(index));
      if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
      if (typeof entry.value === 'string') values.push(entry.value);
    }
    return Object.freeze(values);
  } catch {
    return undefined;
  }
}

function projectRubricOptions(value: unknown): readonly RubricKeyOption[] {
  try {
    if (!Array.isArray(value)) return Object.freeze([]);
    const length = readOwnArrayLength(value);
    if (length === undefined) return Object.freeze([]);
    const options: RubricKeyOption[] = [];
    for (let index = 0; index < Math.min(length, MAX_RUBRIC_COLLECTION_ENTRIES); index += 1) {
      const candidate = getOwnDataDescriptor(value, String(index));
      if (
        candidate === MISSING_OWN_DATA_DESCRIPTOR ||
        candidate === UNSAFE_OWN_DATA_DESCRIPTOR ||
        candidate.value === null ||
        typeof candidate.value !== 'object' ||
        Array.isArray(candidate.value)
      )
        continue;
      const optionValue = getOwnDataDescriptor(candidate.value, 'value');
      const label = getOwnDataDescriptor(candidate.value, 'label');
      const description = getOwnDataDescriptor(candidate.value, 'description');
      const icon = getOwnDataDescriptor(candidate.value, 'icon');
      if (
        optionValue === MISSING_OWN_DATA_DESCRIPTOR ||
        optionValue === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof optionValue.value !== 'string'
      )
        continue;
      const labelValue = label === MISSING_OWN_DATA_DESCRIPTOR || label === UNSAFE_OWN_DATA_DESCRIPTOR
        ? undefined
        : typeof label.value === 'string'
          ? label.value
          : undefined;
      const descriptionValue = description === MISSING_OWN_DATA_DESCRIPTOR || description === UNSAFE_OWN_DATA_DESCRIPTOR
        ? undefined
        : typeof description.value === 'string'
          ? description.value
          : undefined;
      const iconValue =
        icon === MISSING_OWN_DATA_DESCRIPTOR || icon === UNSAFE_OWN_DATA_DESCRIPTOR
          ? undefined
          : icon.value;
      options.push(Object.freeze({
        value: optionValue.value,
        ...(typeof labelValue === 'string' && !labelValue.trim() || labelValue === undefined ? {} : { label: labelValue }),
        ...(descriptionValue === undefined ? {} : { description: descriptionValue }),
        ...(iconValue === undefined ? {} : { icon: iconValue }),
      }));
    }
    return Object.freeze(options);
  } catch {
    return Object.freeze([]);
  }
}

function projectRubricKey(candidate: unknown, seen: ReadonlySet<string>): RubricKey | undefined {
  try {
    if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) return undefined;
    const key = getOwnDataDescriptor(candidate, 'key');
    const type = getOwnDataDescriptor(candidate, 'type');
    const label = getOwnDataDescriptor(candidate, 'label');
    const description = getOwnDataDescriptor(candidate, 'description');
    const required = getOwnDataDescriptor(candidate, 'required');
    if (
      key === MISSING_OWN_DATA_DESCRIPTOR ||
      key === UNSAFE_OWN_DATA_DESCRIPTOR ||
      type === UNSAFE_OWN_DATA_DESCRIPTOR ||
      label === UNSAFE_OWN_DATA_DESCRIPTOR ||
      description === UNSAFE_OWN_DATA_DESCRIPTOR ||
      required === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof key.value !== 'string' ||
      key.value.trim().length === 0 ||
      seen.has(key.value)
    )
      return undefined;
    const typeValue = type === MISSING_OWN_DATA_DESCRIPTOR ? '' : type.value;
    if (typeof typeValue !== 'string') return undefined;
    const labelValue = label === MISSING_OWN_DATA_DESCRIPTOR ? undefined : label.value;
    const descriptionValue = description === MISSING_OWN_DATA_DESCRIPTOR ? undefined : description.value;
    const requiredValue = required === MISSING_OWN_DATA_DESCRIPTOR ? undefined : required.value;
    const common = {
      key: key.value,
      ...(typeof labelValue === 'string' && labelValue.trim() ? { label: labelValue } : {}),
      ...(typeof descriptionValue === 'string' ? { description: descriptionValue } : {}),
      ...(typeof requiredValue === 'boolean' ? { required: requiredValue } : {}),
    };
    if (typeValue === 'score') {
      const min = getOwnDataDescriptor(candidate, 'min');
      const max = getOwnDataDescriptor(candidate, 'max');
      const step = getOwnDataDescriptor(candidate, 'step');
      if (
        min === UNSAFE_OWN_DATA_DESCRIPTOR ||
        max === UNSAFE_OWN_DATA_DESCRIPTOR ||
        step === UNSAFE_OWN_DATA_DESCRIPTOR
      )
        return undefined;
      return Object.freeze({
        ...common,
        type: 'score',
        ...(min !== MISSING_OWN_DATA_DESCRIPTOR && typeof min.value === 'number' ? { min: min.value } : {}),
        ...(max !== MISSING_OWN_DATA_DESCRIPTOR && typeof max.value === 'number' ? { max: max.value } : {}),
        ...(step !== MISSING_OWN_DATA_DESCRIPTOR && typeof step.value === 'number' ? { step: step.value } : {}),
      });
    }
    if (typeValue === 'category') {
      const options = getOwnDataDescriptor(candidate, 'options');
      const multiple = getOwnDataDescriptor(candidate, 'multiple');
      if (options === UNSAFE_OWN_DATA_DESCRIPTOR || multiple === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
      return Object.freeze({
        ...common,
        type: 'category',
        options: options === MISSING_OWN_DATA_DESCRIPTOR ? Object.freeze([]) : projectRubricOptions(options.value),
        ...(multiple !== MISSING_OWN_DATA_DESCRIPTOR && typeof multiple.value === 'boolean'
          ? { multiple: multiple.value }
          : {}),
      });
    }
    if (typeValue === 'comment') {
      const placeholder = getOwnDataDescriptor(candidate, 'placeholder');
      if (placeholder === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
      return Object.freeze({
        ...common,
        type: 'comment',
        ...(placeholder !== MISSING_OWN_DATA_DESCRIPTOR && typeof placeholder.value === 'string'
          ? { placeholder: placeholder.value }
          : {}),
      });
    }
    // Runtime callers can still violate the static discriminant. Preserve one defensive row so
    // the visible unsupported-type fallback and invalid state remain fail-closed.
    return Object.freeze({ ...common, type: typeValue } as unknown as RubricKey);
  } catch {
    return undefined;
  }
}

interface NormalizedRubricKeys {
  readonly keys: readonly RubricKey[];
  /** Source positions when valid fields past {@link MAX_RUBRIC_KEYS} were discarded. */
  readonly truncatedFrom?: number;
}

const NO_RUBRIC_KEYS: NormalizedRubricKeys = Object.freeze({ keys: EMPTY_KEYS });

function normalizeRubricKeys(next: unknown): NormalizedRubricKeys {
  try {
    if (!Array.isArray(next)) return NO_RUBRIC_KEYS;
    const length = readOwnArrayLength(next);
    if (length === undefined) return NO_RUBRIC_KEYS;
    const seen = new Set<string>();
    const normalized: RubricKey[] = [];
    for (let index = 0; index < Math.min(length, MAX_RUBRIC_COLLECTION_ENTRIES); index += 1) {
      const candidate = getOwnDataDescriptor(next, String(index));
      if (candidate === MISSING_OWN_DATA_DESCRIPTOR || candidate === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
      const key = projectRubricKey(candidate.value, seen);
      if (!key) continue;
      if (normalized.length === MAX_RUBRIC_KEYS)
        return Object.freeze({ keys: Object.freeze(normalized), truncatedFrom: length });
      seen.add(key.key);
      normalized.push(key);
    }
    return Object.freeze({ keys: Object.freeze(normalized) });
  } catch {
    return NO_RUBRIC_KEYS;
  }
}

function scoreDomain(key: ScoreRubricKey): { min: number; max: number; step: number;
} {
  const min = Number.isFinite(key.min) ? key.min! : 0;
  const rawMax = Number.isFinite(key.max) ? key.max! : 5;
  const max = Math.max(min, rawMax);
  const step = Number.isFinite(key.step) && key.step! > 0 ? key.step! : 1;
  return { min, max, step };
}

function isSegmentedScoreKey(key: ScoreRubricKey): boolean {
  if (key.step !== undefined && (!Number.isFinite(key.step) || key.step <= 0)) return false;
  if (Number.isFinite(key.min) && Number.isFinite(key.max) && key.max! < key.min!) return false;
  const { min, max, step } = scoreDomain(key);
  if (!Number.isInteger(min) || !Number.isInteger(max) || !Number.isInteger(step)) return false;
  const count = (max - min) / step;
  if (!Number.isInteger(count) || count < 0 || count > 10) return false;
  // Beyond the safe-integer range neighbouring scores collide, so several segments would repeat
  // one value; a single-point domain has nothing to collide with.
  return count === 0 || (Number.isSafeInteger(min) && Number.isSafeInteger(max));
}

function canonicalScore(value: unknown, key: ScoreRubricKey): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const { min, max, step } = scoreDomain(key);
  return clampSteppedValue(value, min, max, step);
}

function normalizeRubricValue(value: unknown, keys: readonly RubricKey[]): RubricValue {
  const source = value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value
    : EMPTY_VALUE;
  const normalized: Record<string, number | string | readonly string[] | undefined> = Object.create(null);
  for (const key of keys) {
    const descriptor = getOwnDataDescriptor(source, key.key);
    if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const hasEntry = descriptor !== MISSING_OWN_DATA_DESCRIPTOR;
    const entry = descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
    if (key.type === 'score') {
      const { min, max } = scoreDomain(key);
      const score = canonicalScore(
        hasEntry ? entry : isSegmentedScoreKey(key) ? undefined : finiteMidpoint(min, max),
        key,
      );
      if (score !== undefined) normalized[key.key] = score;
    } else if (key.type === 'category') {
      if (!hasEntry) continue;
      const allowed = key.options!.map((option) => option.value);
      if (key.multiple) {
        const entries = projectRubricStringArray(entry);
        if (!entries) continue;
        const remaining = new Map<string, number>();
        for (const option of allowed) remaining.set(option, (remaining.get(option) ?? 0) + 1);
        const selected: string[] = [];
        for (const candidate of entries) {
          const count = remaining.get(candidate) ?? 0;
          if (count <= 0) continue;
          selected.push(candidate);
          remaining.set(candidate, count - 1);
        }
        normalized[key.key] = selected;
      } else if (typeof entry === 'string' && entry !== '' && allowed.includes(entry)) {
        normalized[key.key] = entry;
      }
    } else if (key.type === 'comment' && hasEntry && typeof entry === 'string') {
      normalized[key.key] = entry;
    }
  }
  return normalized;
}

export interface LyraRubricFormEventMap {
  'lr-invalid': CustomEvent<null>;
  'lr-input': CustomEvent<Readonly<{ value: RubricValue; previousValue?: RubricValue }>>;
  'lr-change': CustomEvent<Readonly<{ value: RubricValue; previousValue?: RubricValue }>>;
  input: Event;
  change: Event;
  'lr-validity-change': CustomEvent<{
    readonly valid: boolean;
    readonly errors: Readonly<Record<string, string>>;
  }>;
  'lr-submit': CustomEvent<Readonly<{ value: RubricValue; itemId: string }>>;
  'lr-skip': CustomEvent<{ itemId: string }>;
}

class LyraRubricFormBase extends LyraFormControlElement<LyraRubricFormEventMap> {}

function sameErrorMessages(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.hasOwn(b, key) || a[key] !== b[key]) return false;
  }
  return true;
}

const rubricFormValueAdapter: FormValueAdapter<RubricValue> = {
  empty: EMPTY_VALUE,
  toFormValue: (value) => JSON.stringify(value),
  fromFormState: (state) => {
    if (typeof state === 'string') {
      try {
        const parsed: unknown = JSON.parse(state);
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as RubricValue;
        }
      } catch {
        // Invalid persisted state restores the safe empty object.
      }
    }
    return EMPTY_VALUE;
  },
};

/**
 * `<lr-rubric-form>` — a configurable annotation rubric (LangSmith
 * annotation-queue style): score, category, and freeform-comment keys with
 * a submit-and-next flow for working through an eval queue.
 *
 * Each `RubricKey.type` routes to an existing sibling control: `score`
 * renders `<lr-segmented>` when its `[min, max]`/`step` domain has 10 or
 * fewer integer steps, or `<lr-slider>` otherwise; `category` renders
 * `<lr-select>` (single) or `<lr-checkbox-group>` (`multiple`); `comment`
 * renders `<lr-textarea>`. The registration entry defines the score and comment controls; the
 * select and checkbox controls register the first time a category key renders, and
 * `updateComplete` waits for them. Both score branches format visible numeric labels with the effective
 * locale; segmented item values and submitted rubric values remain stable raw numbers/strings.
 * A key whose `type` is none of the three renders
 * a visible "Unsupported field type" note instead of silently dropping it,
 * and marks the form invalid — the same defensive shape as
 * `<lr-tool-param-form>`'s own unsupported-property fallback.
 * The exported key model is a readonly discriminated union. Live/default/restored values are
 * canonicalized once against that current schema before render, validity, events, or FormData:
 * scores clamp/snap to their domain, categories retain only declared option occurrences,
 * comments require strings, and undeclared fields are discarded. A wide slider score without a
 * supplied default records its rendered, snapped midpoint in both the default and live value;
 * segmented scores remain unselected. `defaultValue` is the explicit reset baseline; reads return
 * defensive snapshots.
 * At most the first 500 valid, uniquely named keys are admitted: `keys` reads back that admitted
 * schema, values for discarded fields are dropped like any undeclared field, and a localized
 * `[part="limit"]` notice follows the fields. Only the first 10,000 source positions are inspected.
 * Replacing the parent value reconciles live multiple-category checkbox state, even immediately
 * after a user edit, without changing child reset defaults or emitting user-edit events.
 *
 * Optional native `<form>` participation is implemented via the shared
 * `FormAssociated` mixin with a structured-rubric value adapter — the same
 * shape `<lr-tool-param-form>` uses. This is a nice-to-have layered on top
 * of the primary integration contract (`value` +
 * `lr-input`/`lr-validity-change`/`lr-submit`/`lr-skip`), not a
 * requirement: a consumer that never puts this inside a `<form>` loses
 * nothing.
 * Aggregate `label`, `hint`, and `errorText` properties have matching slots and
 * same-shadow ARIA links on the outer `base` role="group". A host `aria-label` wins by attribute
 * presence (including an explicitly empty value), while each rubric field keeps its own
 * field-level name. When `errorText` is empty, a consumer `setCustomValidity()` message is rendered
 * in the aggregate error region so a blocking whole-form error is never silent.
 * Host-root external descriptions precede the aggregate hint/error guidance and follow live source
 * identity changes, reconnection and adoption. They stay on the aggregate group; child fields keep
 * their own guidance. Removing label or hint removes that copy and restores the empty
 * default.
 *
 * @customElement lr-rubric-form
 * @slot label - Aggregate rubric label rendered before all fields.
 * @slot hint - Aggregate supporting text rendered after all fields.
 * @slot error - Aggregate validation text; supplements `errorText` or the current custom error.
 * @slot actions - Extra host controls rendered in the footer beside Submit/Skip.
 * @event {Event} input - Native notification after a user edits the aggregate value.
 * @event {Event} change - Native notification after a user commits an aggregate value edit.
 * @event lr-change - A user committed an edit; detail carries `{ value, previousValue }` snapshots.
 * @event lr-input - A field edit with `{ value, previousValue }` snapshots of the rubric.
 * @event lr-validity-change - `detail: { valid, errors }` — fired only on an actual change.
 * @event lr-submit - `detail: { value, itemId }` — Submit clicked or Ctrl/Cmd+Enter, after validity passes.
 * @event lr-skip - `detail: { itemId }` — Skip activated (`skippable` only); no validation.
 * @event lr-invalid - The complete rubric form failed a validity check. Cancelable; preventing it
 *   also prevents the native `invalid` event's default validation UI.
 * @csspart base - The outer wrapper around all fields.
 * @csspart form-control - Aggregate form-control wrapper around label, fields, hint, and error.
 * @csspart aggregate-label - Aggregate rubric label; separate from per-field `label` parts.
 * @cssprop [--lr-form-control-label-font-size=inherit] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of the fields.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the fields: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the fields, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the fields.
 * @csspart form-control-label - Shared form-control alias on the aggregate label.
 * @csspart fields - Wrapper around every rubric field or the empty state.
 * @csspart form-control-input - Shared form-control alias on the fields wrapper.
 * @csspart aggregate-hint - Aggregate supporting text; also carries `form-control-help-text`.
 * @csspart form-control-help-text - Shared form-control alias on the aggregate hint.
 * @csspart aggregate-error - Aggregate error text; also carries `form-control-error`.
 * @csspart form-control-error - Shared form-control alias on the aggregate error.
 * @csspart hint - Canonical form-control alias on the aggregate hint wrapper.
 * @csspart field - One key's wrapper (label + control + description + error).
 * @csspart label - A field's label.
 * @csspart description - A field's helper text.
 * @csspart scale - The rendered score/category/comment control's wrapper.
 * @csspart error - Aggregate error wrapper (`aggregate-error`) and ordinary field-level validation
 *   text composed into each control's accessible name/description; it is not a live region,
 *   avoiding duplicate report-validity announcements.
 * @csspart footer - The row containing the actions slot and Submit/Skip buttons.
 * @csspart submit - The Submit button.
 * @csspart skip - The Skip button (only rendered when `skippable`).
 * @csspart empty - The message shown when `keys` has no entries.
 * @csspart load-error - Notice that an inner control could not be loaded.
 * @csspart load-retry - Button that loads the missing control again.
 * @csspart limit - Localized notice shown when `keys` holds more than the 500 admitted fields.
 * @csspart unsupported - The fallback note for a key whose `type` is outside the three supported ones.
 * @cssprop [--lr-rubric-form-submit-bg=var(--lr-color-brand)] - Submit-button background.
 * @cssprop [--lr-rubric-form-submit-border-color=var(--lr-color-brand)] - Submit-button border.
 * @cssprop [--lr-rubric-form-submit-color=var(--lr-color-on-brand)] - Submit-button text color.
 * @cssprop [--lr-rubric-form-submit-hover-bg=color-mix(...)] - Submit background while hovered.
 * @cssprop [--lr-rubric-form-submit-hover-border-color=color-mix(...)] - Submit border while
 * hovered.
 * @cssprop [--lr-rubric-form-submit-active-bg=color-mix(...)] - Submit background while pressed.
 * @cssprop [--lr-rubric-form-submit-active-border-color=color-mix(...)] - Submit border while
 * pressed.
 * @cssprop [--lr-rubric-form-skip-bg=var(--lr-color-surface)] - Skip-button background.
 * @cssprop [--lr-rubric-form-skip-border-color=var(--lr-color-border)] - Skip-button border.
 * @cssprop [--lr-rubric-form-skip-color=var(--lr-color-text)] - Skip-button text color.
 * @cssprop [--lr-rubric-form-skip-hover-bg=var(--lr-color-brand-quiet)] - Skip background while
 * hovered.
 * @cssprop [--lr-rubric-form-skip-active-bg=color-mix(...)] - Skip background while pressed.
 * @cssprop [--lr-form-control-required-content=' *'] - Required-field marker after rubric-owned
 *   score and unsupported-field labels. Set it to `''` to suppress the marker, or to any other
 *   quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 *   independently retunable from field errors.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and marker.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while at least one `RubricKey` is `required` — this control has no
 *   `required` property of its own, so "required" means the rubric cannot be submitted empty.
 * @cssstate optional - Matches while no key is required (the complement of `required`).
 * @cssstate valid - Matches while every required key is answered and no key has an unsupported
 *   `type`.
 * @cssstate invalid - Matches while it does not — including a pristine rubric with unanswered
 *   required keys, exactly like native `:invalid`.
 * @cssstate user-valid - `valid`, but only after the user has interacted: visited a field, been
 *   through a `reportValidity()`/Submit attempt (which reveals every outstanding error), or a
 *   form submission attempt. Not after a silent `checkValidity()` alone.
 * @cssstate user-invalid - `invalid`, but only after that same interaction — a rubric nobody has
 *   touched yet is invalid without being styled as an error.
 * @status stable
 * @since 4.0.0
 */
export class LyraRubricForm extends FormAssociated(
  LyraRubricFormBase,
  rubricFormValueAdapter,
  ['required'],
) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    rubricKeysLimit: LYRA_DEFAULT_rubricKeysLimit,
    rubricSkip: LYRA_DEFAULT_rubricSkip,
    rubricSubmit: LYRA_DEFAULT_rubricSubmit,
    rubricSubmitAndNext: LYRA_DEFAULT_rubricSubmitAndNext,
    schemaViewerRequired: LYRA_DEFAULT_schemaViewerRequired,
    unsupportedFieldType: LYRA_DEFAULT_unsupportedFieldType,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, agentActionButtonStyles, loadNoticeStyles, styles];

  static override properties = {
    keys: { attribute: false, noAccessor: true },
    value: { attribute: false, noAccessor: true },
    defaultValue: { attribute: false, noAccessor: true },
    itemId: { attribute: 'item-id', reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
    hasNext: { type: Boolean, attribute: 'has-next', reflect: true, noAccessor: true },
    skippable: { type: Boolean, noAccessor: true },
  };

  /** Aggregate label for the complete rubric. Rich content can use the matching slot. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Whether the aggregate `label` renders on screen. `hidden` keeps the label as the accessible
   * name but removes it visually; hint and error semantics are unaffected.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the aggregate label sits: `top` (default) above the fields, or `start` in an
   * inline-start column of `--lr-form-control-label-inline-size`, with hint and error aligned
   * under the fields. Below `--lr-form-control-label-collapse-inline-size` the label returns above
   * the fields.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  /** Aggregate supporting text. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /** Aggregate visible error text. A consumer custom-validity message is shown when this is empty. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** SSR label-presence hint; hydrated instances also discover populated slots. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR hint-presence hint; hydrated instances also discover a populated hint slot. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;

  @state() private _errors: Record<string, string> = {};
  @state() private touchedFields = new Set<string>();
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }

  private baseId = 'rubric-form';
  private aggregateLabelId = `${this.baseId}-label`;
  private _keys: readonly RubricKey[] = EMPTY_KEYS;
  private _keysTruncatedFrom: number | undefined;
  private _value: RubricValue = EMPTY_VALUE;
  private _defaultValue: RubricValue = EMPTY_VALUE;
  // The pre-normalization input behind `_value`/`_defaultValue`, retained so a later `.keys`
  // assignment can re-normalize from the caller's *original* data instead of from the already-
  // narrowed `_value`/`_defaultValue` -- otherwise `.value`/`.defaultValue` assigned before
  // `.keys` normalizes against an empty schema and permanently discards every field.
  private _rawValue: unknown = EMPTY_VALUE;
  private _rawDefaultValue: unknown = EMPTY_VALUE;
  // The last host-bound objects: re-binding the same reference must not discard the reviewer's entries.
  private _boundKeys?: readonly RubricKey[];
  private _boundValue?: unknown;
  private _valueDirty = false;
  private _itemId = '';
  private _hasNext = false;
  private _skippable = false;
  private readonly structuredValidity = new StructuredFormValidityController(this, {
    baseErrorMessage: () => this.customValidityMessage,
    fieldErrors: () => this._errors,
    reportValidity: (prepare) => this.reportValidityWith(prepare),
    reveal: () => {
      this.syncFormState();
      this.markInteracted();
    },
    emit: snapshot => this.emit('lr-validity-change', snapshot),
    barred: () => this.validationBarred,
  });
  private pendingFocusFirst = false;
  private pendingControlFocus?: () => void;

  constructor() {
    super();
    this.addEventListener('keydown', this.onFormKeyDown as EventListener);
    this.syncFormState();
  }

  private get interacted(): boolean {
    return this.hasInteracted;
  }
  private set interacted(next: boolean) {
    this.setInteracted(next);
  }

  protected override countsAsInteraction(): boolean {
    return false;
  }

  protected reportsRequired(): boolean {
    return Boolean(this._keys?.some((key) => Boolean(key.required)));
  }

  protected override interactionChanged(): void {
    this.requestUpdate();
  }

  protected override onInvalidInteraction(): void {
    this.markInteracted();
  }

  protected override commitFormValue(value: RubricValue): void {
    const formValue = rubricFormValueAdapter.toFormValue(value);
    this.internals.setFormValue(formValue, formValue);
  }

  protected override updateValidity(): void {
    if (!this._keys) return;
    this.syncFormState();
  }

  /** Rubric fields to render; each admitted key becomes a composed control and the value is an object keyed by them. */
  get keys(): readonly RubricKey[] {
    return this._keys;
  }
  set keys(next: readonly RubricKey[]) {
    // The getter's own snapshot is the admitted schema itself; assigning it back changes nothing.
    if (next === this._boundKeys || next === this._keys) return;
    this._boundKeys = next;
    this.commentBaseline = undefined;
    const old = this._keys;
    // Recover an answer bound in the same update against the replacement schema. Later schema
    // changes continue to narrow settled answers, so removed fields do not reappear.
    const recoverFromRaw = old.length === 0;
    const normalized = normalizeRubricKeys(next ?? EMPTY_KEYS);
    this._keys = normalized.keys;
    this._keysTruncatedFrom = normalized.truncatedFrom;
    const oldDefault = this._defaultValue;
    const oldValue = this._value;
    this._defaultValue = normalizeRubricValue(
      recoverFromRaw || this.defaultBindingPending ? this._rawDefaultValue : this._defaultValue,
      this._keys,
    );
    this._value = this._valueDirty
      ? normalizeRubricValue(recoverFromRaw || this.valueBindingPending ? this._rawValue : this._value, this._keys)
      : cloneRubricValue(this._defaultValue);
    this.syncFormState();
    this.requestUpdate('keys', old);
    // Derived from the new keys, not written: a value from before the definition still applies.
    writeDefault(this, () => {
      this.requestUpdate('defaultValue', oldDefault);
      this.requestUpdate('value', oldValue);
    });
  }

  /** Canonical live structured value. Reads are defensive snapshots; writes are normalized against
   * the current discriminated schema before rendering, validity, events, and form submission. */
  override get value(): RubricValue {
    return cloneRubricValue(this._value);
  }
  override set value(next: RubricValue | null) {
    if (next !== this._boundValue) {
      this._boundValue = next;
      this.setLiveValue(next, true);
      this.valueBindingPending = true;
    }
    noteWrite(this, 'value', () => { this.value = next; });
  }

  /** Explicit native form-reset baseline. Changing it updates pristine live state only. */
  override get defaultValue(): RubricValue {
    return cloneRubricValue(this._defaultValue);
  }
  override set defaultValue(next: RubricValue | null) {
    if (next === this._rawDefaultValue) return;
    const old = this._defaultValue;
    this.defaultBindingPending = true;
    this._rawDefaultValue = next ?? EMPTY_VALUE;
    this._defaultValue = normalizeRubricValue(this._rawDefaultValue, this._keys);
    if (!this._valueDirty) {
      this._boundValue = undefined;
      writeDefault(this, () => this.setLiveValue(this._defaultValue, false));
    }
    this.requestUpdate('defaultValue', old);
  }

  private defaultBindingPending = false;
  private valueBindingPending = false;

  private setLiveValue(next: unknown, dirty: boolean): void {
    this.valueBindingPending = false;
    this.commentBaseline = undefined;
    const old = this._value;
    this._rawValue = next ?? EMPTY_VALUE;
    this._value = normalizeRubricValue(this._rawValue, this._keys);
    this._valueDirty = dirty;
    this.syncFormState();
    this.requestUpdate('value', old);
  }

  /** Identifier of the item being rubric-scored, reflected to `item-id` and echoed in `lr-submit` and `lr-skip`. Changing it resets the touched state and moves focus to the first field. */
  get itemId(): string {
    return this._itemId;
  }
  set itemId(next: string) {
    const old = this._itemId;
    this._itemId = next ?? '';
    if (old !== this._itemId) {
      this.touchedFields = new Set();
      this.interacted = false;
      this.syncValidityStates();
      // Only steal focus on a genuine item-to-item transition -- `hasUpdated`
      // (inherited from ReactiveElement, and still reliably `false` here: it
      // only flips to `true` inside the first `performUpdate()`, which can't
      // have run yet for a property set during upgrade/initial-template
      // commit) distinguishes that from the component's very first
      // assignment, e.g. a consumer declaring `item-id="..."` directly in
      // markup to use this as a single static form rather than a queue.
      if (this.hasUpdated) this.pendingFocusFirst = true;
    }
    if (this._itemId) this.setAttribute('item-id', this._itemId);
    else this.removeAttribute('item-id');
    this.requestUpdate('itemId', old);
  }

  /** Whether another item follows in the queue; the submit button then reads `Submit & next`. Reflects to `has-next`. */
  get hasNext(): boolean {
    return this._hasNext;
  }
  set hasNext(next: boolean) {
    const old = this._hasNext;
    this._hasNext = Boolean(next);
    this.toggleAttribute('has-next', this._hasNext);
    this.requestUpdate('hasNext', old);
  }

  /** Shows a Skip button that emits `lr-skip` without validating. */
  get skippable(): boolean {
    return this._skippable;
  }
  set skippable(next: boolean) {
    const old = this._skippable;
    this._skippable = Boolean(next);
    this.requestUpdate('skippable', old);
  }

  override get disabled(): boolean {
    return super.disabled;
  }
  override set disabled(next: boolean) {
    super.disabled = next;
    if (this._keys) this.syncFormState();
  }

  /** The current effective validation errors. Intrinsic errors are keyed by their rubric key;
   *  a caller-supplied custom validity message is keyed by the whole-control `base` part. */
  get errors(): Readonly<Record<string, string>> {
    return this.structuredValidity.errors;
  }

  private fieldElement(key: string): HTMLElement | null {
    const root = this.renderRoot;
    const ownerCss = this.ownerDocument.defaultView?.CSS;
    if (typeof ownerCss?.escape === 'function') {
      try {
        const candidate = root.querySelector<HTMLElement>(`[part="field"][data-key="${ownerCss.escape(key)}"]`);
        if (candidate?.getAttribute('data-key') === key) return candidate;
      } catch {
        // A partial DOM can expose CSS.escape while rejecting selector construction.
      }
    }
    return (
      Array.from(root.querySelectorAll<HTMLElement>('[part="field"][data-key]')).find(
        (candidate) => candidate.getAttribute('data-key') === key
      ) ?? null
    );
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | undefined {
    const firstInvalidKey = Object.keys(this._errors)[0];
    // `renderRoot` doesn't exist until `connectedCallback()` runs -- a `keys`/`value` assignment
    // committed while this element is still detached (e.g. as part of assembling a template
    // fragment before it's inserted into the document) must not crash here.
    if (!firstInvalidKey || !this.renderRoot) return undefined;
    const field = this.fieldElement(firstInvalidKey);
    return (
      (field?.querySelector('.control') as HTMLElement | null) ?? undefined
    );
  }

  private isSegmentedScore(k: ScoreRubricKey): boolean {
    return isSegmentedScoreKey(k);
  }

  private scoreValues(k: ScoreRubricKey): number[] {
    if (!this.isSegmentedScore(k)) return [];
    const { min, max, step } = scoreDomain(k);
    const count = Math.round((max - min) / step);
    return Array.from({ length: count + 1 }, (_, index) =>
      index === count ? max : min + index * step);
  }

  private computeValidation(): { errors: Record<string, string>; flags: ValidityStateFlags;
  } {
    const errors: Record<string, string> = Object.create(null);
    const flags: ValidityStateFlags = {};
    for (const k of this._keys) {
      if (k.type !== 'score' && k.type !== 'category' && k.type !== 'comment') {
        const unsupported = k as unknown as { key: string; type: string };
        errors[unsupported.key] = this.localize('unsupportedFieldType', undefined, {
          type: unsupported.type,
        });
        flags.customError = true;
        continue;
      }
      if (!k.required) continue;
      const v = Object.hasOwn(this._value, k.key) ? this._value[k.key] : undefined;
      const present =
        k.type === 'category' && k.multiple ? Array.isArray(v) && v.length > 0 : v !== undefined && v !== '';
      if (!present) {
        errors[k.key] = this.localize('fieldRequired');
        flags.valueMissing = true;
      }
    }
    return { errors, flags };
  }

  private syncFormState(): void {
    const { errors, flags } = this.computeValidation();
    if (!sameErrorMessages(this._errors, errors)) this._errors = errors;
    this.commitFormValue(this._value);
    if (this.validationBarred || Object.keys(flags).length === 0) {
      this[SET_ANCHORED_VALIDITY]({});
    } else {
      const message = Object.values(errors)[0]!;
      this[SET_ANCHORED_VALIDITY](flags, message);
    }
    this.structuredValidity?.publish();
  }

  // A native `invalid` event only ever fires for a control that is currently invalid, so this
  // mirrors the reveal branch of `reportValidity()` below: a form submission attempt reveals every
  // outstanding error exactly like an explicit Submit-triggered `reportValidity()` call would.
  private markInteracted = (): void => {
    // A barred rubric reports nothing, so a report or submit attempt reveals nothing either.
    if (this.validationBarred) return;
    this.interacted = true;
    const keys = Object.keys(this._errors);
    if (keys.length > 0) this.touchedFields = new Set([...this.touchedFields, ...keys]);
    this.syncValidityStates();
  };

  /** Resynchronizes validity without revealing inline errors. */
  override checkValidity(): boolean {
    return this.checkValidityWith(() => this.syncFormState());
  }

  /**
   * Reveals every current field error (as if each field had been visited)
   * and returns overall validity -- the hook Submit calls before acting,
   * mirroring a native `<form>`'s `reportValidity()`. It counts as interaction for
   * `:state(user-valid|user-invalid)` even when only a custom error (or nothing) is wrong; a
   * disabled or fieldset-disabled rubric reveals nothing and stays pristine.
   */
  override reportValidity(): boolean {
    return this.structuredValidity.reportValidity();
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a server-side
   * rejection ("this item was already annotated by someone else") that no per-key rule can
   * express. A non-empty `message` raises `customError` and becomes `validationMessage`, so the
   * rubric fails `checkValidity()`, blocks form submission, and matches `:state(invalid)`; `''`
   * clears it.
   *
   * Clearing restores the rubric's own computed validity rather than forcing it valid: unanswered
   * required keys (and any key with an unsupported `type`) still hold it invalid. The custom error
   * also survives every intrinsic recomputation in between (each `value`/`keys` write re-runs
   * `syncFormState()`) and a form reset, exactly like a native control — only another
   * `setCustomValidity('')` clears it.
   *
   * The message is form-level and is exposed as `errors.base`, keyed to this control's `base`
   * part. It is caller-supplied content, so it is used verbatim and never localized here.
   */
  override setCustomValidity(message: string): void {
    super.setCustomValidity(message);
    this.structuredValidity.publish();
    this.requestUpdate();
  }

  override formResetCallback(): void {
    this._boundValue = undefined;
    this.setLiveValue(this._defaultValue, false);
    noteWrite(this, 'value', () => LyraRubricForm.prototype.formResetCallback.call(this));
    // Pristine again, so the `user-*` states stop matching even though a rubric with required keys
    // is immediately invalid once more. Ordered after the `value` write (which runs
    // `syncFormState()`), so the republish below sees the cleared set.
    this.touchedFields = new Set();
    this.interacted = false;
  }
  override formStateRestoreCallback(state: FormSubmissionValue, _mode?: 'restore' | 'autocomplete'): void {
    const restored = rubricFormValueAdapter.fromFormState!(state);
    this._boundValue = undefined;
    this.setLiveValue(restored, true);
  }
  override formDisabledCallback(disabled: boolean): void {
    const wasDisabled = this.effectiveDisabled;
    super.formDisabledCallback(disabled);
    if (wasDisabled === this.effectiveDisabled) return;
    this.syncFormState();
  }

  private onFormKeyDown = (e: KeyboardEvent): void => {
    if (isHandledOrComposingKey(e) || e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
    // The shortcut belongs to the Submit action, which a disabled or field-less rubric does not offer.
    if (isLiveDisabled(this) || this._keys.length === 0) return;
    e.preventDefault();
    if (!isRepeatedActivationKey(e)) this.submit();
  };

  private commentBaseline?: RubricValue;

  private setFieldValue(key: string, val: number | string | string[], committed = true): void {
    if (isLiveDisabled(this)) return;
    const previousValue = this.value;
    const baseline = this.commentBaseline ?? previousValue;
    this.setLiveValue({ ...this._value, [key]: val }, true);
    if (!committed) this.commentBaseline = baseline;
    const detail = Object.freeze({ value: this.value, previousValue });
    emitValueEvents(this, 'input', detail, detail => this.emit('lr-input', detail));
    if (committed) emitValueEvents(this, 'change', detail, detail => this.emit('lr-change', detail));
  }

  private onValueCommit = (event: Event): void => {
    event.stopPropagation();
    if (!isLiveDisabled(this)) {
      const value = this.value;
      const detail = Object.freeze({ value, previousValue: this.commentBaseline ?? value });
      this.commentBaseline = undefined;
      emitValueEvents(this, 'change', detail, snapshot => this.emit('lr-change', snapshot));
    }
  };

  private markTouched(key: string): void {
    // `:disabled` leads `effectiveDisabled` while a fieldset's forced blur is being delivered.
    if (isLiveDisabled(this) || this.touchedFields.has(key)) return;
    this.interacted = true;
    this.touchedFields = new Set(this.touchedFields).add(key);
    // The first visited field is what turns the `user-*` states on, and it has to happen
    // synchronously — `:state(user-invalid)` must be true the instant that field reports.
    this.syncValidityStates();
  }

  private submit(): void {
    if (isLiveDisabled(this)) return;
    if (!this.reportValidity()) return;
    this.emit('lr-submit',
      Object.freeze({ value: cloneRubricValue(this._value), itemId: this.itemId })
    );
  }

  private skip(): void {
    if (isLiveDisabled(this)) return;
    this.emit('lr-skip', { itemId: this.itemId });
  }

  /** Focuses the first field that renders something focusable. Each composed control's own
   *  `focus()` waits for its first render and skips its disabled parts; a category control that is
   *  still registering is focused once defined, unless focus has moved on in the meantime. */
  private focusFirstControl(options?: FocusOptions): void {
    this.pendingControlFocus = undefined;
    if (!this.isConnected || isLiveDisabled(this)) return;
    for (const key of this._keys) {
      // A checkbox group without options has no box to focus.
      if (key.type === 'category' && key.multiple && key.options!.length === 0) continue;
      const control = this.fieldElement(key.key)?.querySelector<HTMLElement>('.control');
      if (!control) continue;
      if (control.matches(':defined')) control.focus(options);
      else this.focusWhenDefined(control, options);
      return;
    }
  }

  private focusWhenDefined(control: HTMLElement, options?: FocusOptions): void {
    const ownerDocument = this.ownerDocument;
    const registry = ownRegistry(control);
    if (!registry) return;
    const origin = activeFocusFromHost(this);
    const resume = (): void => {
      if (this.pendingControlFocus !== resume) return;
      this.pendingControlFocus = undefined;
      // A newer focus request, a move, an adoption, a re-render or disablement retires this one.
      if (
        !this.isConnected || this.ownerDocument !== ownerDocument ||
        !control.isConnected || !this.renderRoot.contains(control) || isLiveDisabled(this)
      ) return;
      const active = activeFocusFromHost(this);
      if (active !== origin && active !== null && active !== ownerDocument.body) return;
      control.focus(options);
    };
    this.pendingControlFocus = resume;
    void registry.whenDefined(control.localName).then(weakFocusRequest(new WeakRef(resume)));
  }

  /** Moves focus to the first field with a focusable control, matching {@link click}'s target -- the same forwarder
   *  every other Lyra form control uses so the global `autofocus` attribute reaches it too. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.focusFirstControl(options);
  }

  /** Blurs the focused editor inside the rubric. */
  override blur(): void {
    const active = deepActiveElementIn(this.shadowRoot) as HTMLElement | null;
    active?.blur();
  }

  /** Forwards host clicks to the first field with a focusable control, so programmatic and `<label>`-driven
   *  interactions target the active rubric field. */
  override click(): void {
    if (!isLiveDisabled(this)) this.focus();
  }

  private readonly description = new HostDescriptionController(this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="base"][role="group"]'));

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.pendingControlFocus = undefined;
    this.description.adopted();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.pendingControlFocus = undefined;
    this.pendingFocusFirst = false;
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, RUBRIC_CHILD_EVENTS);
    return root;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private validationLocale = '';
  private validationCatalog = '';

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Field errors and `validationMessage` are localized copy: re-resolve them whenever the
    // effective locale, its registered catalog or a `strings` override changes.
    const locale = this.renderMessageLocale;
    const catalog = lyraLocaleCatalogVersion(locale);
    if (locale !== this.validationLocale || catalog !== this.validationCatalog || changed.has('strings')) {
      this.validationLocale = locale;
      this.validationCatalog = catalog;
      this.syncFormState();
    }
  }

  protected override updated(changed: PropertyValues): void {
    this.defaultBindingPending = false;
    this.valueBindingPending = false;
    super.updated(changed);
    if (this._keys.some((key) => key.type === 'category')) ensureLazyChildren(this, RUBRIC_CHILDREN, true);
    this.structuredValidity.publish();
    if (this.pendingFocusFirst) {
      this.pendingFocusFirst = false;
      this.focusFirstControl();
    }
  }

  private renderScoreControl(k: ScoreRubricKey, fieldId: string, current: unknown, hasError: boolean): TemplateResult {
    const { min, max, step } = scoreDomain(k);
    const disabled = this.effectiveDisabled;
    // Slider/segmented own their roles inside their own shadow roots, so the
    // rubric's outer sibling description/error cannot describe those roles
    // through an idref. Include that context in the composed control's own
    // accessible label while retaining the visible outer field chrome. Neither control forwards
    // `aria-required` (the slider role never supports it), so a required score names that state.
    const separator = this.localize('chartSummarySeparator');
    const labelParts = [
      k.label ?? k.key,
      k.required ? this.localize('schemaViewerRequired') : undefined,
      k.description,
      hasError ? this._errors[k.key] : undefined,
    ]
      .map((value) => value?.trim())
      .filter((value): value is string => Boolean(value));
    const accessibleLabel = labelParts.reduce((acc, part, index) => {
      if (index === 0) return part;
      const trimmed = stripTrailingStops(acc);
      return `${trimmed}${separator}${part}`;
    }, '');
    if (this.isSegmentedScore(k)) {
      const locale = this.effectiveLocale;
      const value = typeof current === 'number' ? String(current) : '';
      return html`<lr-segmented .strings=${this.strings}
        id=${fieldId}
        class="control"
        part="scale"
        size="s"
        .items=${guard([k, locale, disabled], (): LyraSegmentedItem[] => {
          const formatter = getNumberFormat(locale, { maximumFractionDigits: 20 });
          return this.scoreValues(k).map(score => ({
            value: String(score),
            label: formatter.format(score),
            disabled,
          }));
        })}
        .value=${live(value)}
        ?disabled=${disabled}
        label=${accessibleLabel}
        @lr-change=${(e: CustomEvent<{ value: string }>) => {
          e.stopPropagation();
          this.setFieldValue(k.key, Number(e.detail.value));
        }}
      ></lr-segmented>`;
    }
    const numeric = typeof current === 'number' ? current : finiteMidpoint(min, max);
    return html`<lr-slider .strings=${this.strings}
      id=${fieldId}
      class="control"
      part="scale"
      min=${min}
      max=${max}
      step=${step}
      with-value
      aria-label=${accessibleLabel}
      .value=${live(numeric)}
      ?disabled=${disabled}
      @lr-change=${(e: CustomEvent<{ value: number }>) => {
        e.stopPropagation();
        this.setFieldValue(k.key, e.detail.value);
      }}
    ></lr-slider>`;
  }

  private renderCategoryControl(k: CategoryRubricKey, fieldId: string, current: unknown, hasError: boolean): TemplateResult {
    const options = k.options!;
    const disabled = this.effectiveDisabled;
    const label = k.label ?? k.key;
    const description = k.description ? html`<span slot="hint" part="description">${k.description}</span>` : nothing;
    const error = hasError ? html`<span slot="error" part="error">${this._errors[k.key]}</span>` : nothing;
    if (k.multiple) {
      const selected: readonly string[] = Array.isArray(current) ? (current as string[])
        : [];
      const remaining = new Map<string, number>();
      for (const value of selected) remaining.set(value, (remaining.get(value) ?? 0) + 1);
      const checked = (value: string): boolean => {
        const count = remaining.get(value) ?? 0;
        if (count === 0) return false;
        remaining.set(value, count - 1);
        return true;
      };
      return html`<lr-checkbox-group .strings=${this.strings}
        id=${fieldId}
        class="control"
        part="scale"
        ?disabled=${disabled}
        ?required=${Boolean(k.required)}
        @lr-change=${(e: CustomEvent<{ value: string[] }>) => {
          e.stopPropagation();
          this.setFieldValue(k.key, e.detail.value);
        }}
      >
        <span slot="label" part="label">${label}</span>
        ${description} ${error}
        ${options.map(
          (opt) =>
            html`<lr-checkbox .strings=${this.strings} value=${opt.value} .checked=${live(checked(opt.value))} ?disabled=${disabled}
              >${opt.icon == null ? nothing : renderInertPresentation(opt.icon)}<span
                >${opt.label ?? opt.value}${opt.description
                  ? html`<small class="option-description">${opt.description}</small>`
                  : nothing}</span
              ></lr-checkbox
            >`
        )}
      </lr-checkbox-group>`;
    }
    const value = typeof current === 'string' ? current : '';
    return html`<lr-select .strings=${this.strings}
      id=${fieldId}
      class="control"
      part="scale"
      .value=${live(value)}
      ?disabled=${disabled}
      ?required=${Boolean(k.required)}
      @change=${(e: Event) => {
        e.stopPropagation();
        this.setFieldValue(k.key, (e.target as LyraSelect).value);
      }}
    >
      <span slot="label" part="label">${label}</span>
      ${description} ${error}
      ${options.map(
        (opt) => html`<lr-option value=${opt.value} .sub=${opt.description ?? ''}
          >${opt.icon == null ? nothing : html`<span slot="start" aria-hidden="true" inert>${opt.icon}</span>`}${opt.label ?? opt.value}</lr-option
        >`
      )}
    </lr-select>`;
  }

  private renderCommentControl(k: CommentRubricKey, fieldId: string, current: unknown, hasError: boolean): TemplateResult {
    const value = typeof current === 'string' ? current : '';
    const label = k.label ?? k.key;
    return html`<lr-textarea .strings=${this.strings}
      id=${fieldId}
      class="control"
      part="scale"
      placeholder=${k.placeholder ?? ''}
      .value=${live(value)}
      ?disabled=${this.effectiveDisabled}
      ?required=${Boolean(k.required)}
      @lr-change=${this.onValueCommit}
      @lr-input=${(e: CustomEvent<{ value: string }>) => {
        e.stopPropagation();
        this.setFieldValue(k.key, e.detail.value, false);
      }}
    >
      <span slot="label" part="label">${label}</span>
      ${k.description ? html`<span slot="hint" part="description">${k.description}</span>` : nothing}
      ${hasError ? html`<span slot="error" part="error">${this._errors[k.key]}</span>` : nothing}
    </lr-textarea>`;
  }

  private renderField(k: RubricKey, index: number): TemplateResult {
    const fieldId = `${this.baseId}-f${index}`;
    const required = Boolean(k.required);
    const ownsFieldLabel = k.type !== 'category' && k.type !== 'comment';
    const hasError = !this.validationBarred && this.touchedFields.has(k.key) && Boolean(this._errors[k.key]);
    const errId = hasError ? `${fieldId}-err` : '';
    const label = k.label ?? k.key;
    const current = this._value[k.key];

    let control: TemplateResult;
    if (k.type === 'score') control = this.renderScoreControl(k, fieldId, current, hasError);
    else if (k.type === 'category') control = this.renderCategoryControl(k, fieldId, current, hasError);
    else if (k.type === 'comment') control = this.renderCommentControl(k, fieldId, current, hasError);
    else {
      control = html`<p part="unsupported" id=${fieldId}>${this.localize('unsupportedFieldType', undefined, {
          type: String((k as { type: string }).type),
        })}</p>`;
    }

    return html`<div
        part="field"
        data-key=${k.key}
        ?data-required=${ownsFieldLabel && required}
        @focusout=${() => this.markTouched(k.key)}
      >
        ${!ownsFieldLabel
          ? nothing
          : k.type === 'score' && !this.isSegmentedScore(k)
            ? html`<label part="label" for=${fieldId}>${label}</label>`
            : html`<span part="label">${label}</span>`}
        ${control} ${k.type === 'score' && k.description ? html`<p part="description">${k.description}</p>` : nothing}
        ${k.type === 'score' && hasError ? html`<p part="error" id=${errId}>${this._errors[k.key]}</p>` : nothing}
      </div>`;
  }

  override render(): TemplateResult {
    const hasNamedLabel = this.hasLabelSlot || Boolean(normalizeLabel(this.label));
    const hasLabel = this.withLabel || hasNamedLabel;
    const barred = this.validationBarred;
    // A barred rubric reports no validity, so a custom error is withheld until it validates again.
    const aggregateError = this.errorText || (barred ? '' : this.customError) || '';
    const { hasHint, hasError, describedBy } = formControlSupportingState({
      presence: this.slotPresence,
      idPrefix: this.baseId,
      hint: this.hint,
      errorText: aggregateError,
      withHint: this.withHint,
      helpTextSlot: false,
    });
    const hostLabel = hostAriaLabel(this);
    return html`<div
        part="base"
        role="group"
        aria-label=${hostLabel ?? nothing}
        aria-labelledby=${hostLabel === null && hasNamedLabel ? this.aggregateLabelId : nothing}
        aria-describedby=${describedBy ?? nothing}
        aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
        aria-invalid=${hasError || (!barred && this.interacted && !this.internals.validity.valid) ? 'true' : 'false'}
      >
        <div part="form-control">
          <div
            id=${this.aggregateLabelId}
            part="aggregate-label form-control-label"
            ?hidden=${!hasLabel}
          >${this.label}<slot name="label"></slot></div>
          <div part="fields form-control-input">${this._keys.length === 0
              ? html`<p part="empty">${this.localize('noData')}</p>`
              : repeat(this._keys, key => key.key, (key, index) => this.renderField(key, index))}${this._keysTruncatedFrom === undefined
              ? nothing
              : html`<p part="limit" role="note">${this.localize('rubricKeysLimit', undefined, {
                  count: this.formatLocaleNumber(this._keys.length),
                  total: this.formatLocaleNumber(this._keysTruncatedFrom),
                })}</p>`}${hasMissingLazyChildren(this) ? renderLoadNotice((key) => this.localize(key), () => { this.requestUpdate(); }, () => this, () => isLiveDisabled(this)) : nothing}</div>
          ${renderFormControlHintError({
            idPrefix: this.baseId,
            hint: this.hint,
            errorText: aggregateError,
            hasHint,
            hasError,
            helpTextSlot: false,
            errorPart: 'error aggregate-error form-control-error',
            hintPart: 'hint aggregate-hint form-control-help-text',
          })}
        </div>
        ${this._keys.length > 0
          ? html`<div part="footer">
              <slot name="actions"></slot>
              ${this._skippable
                ? html`<button part="skip" data-agent-action="neutral" type="button" ?disabled=${this.effectiveDisabled} @click=${() => this.skip()}
                  >${this.localize('rubricSkip')}</button>`
                : nothing}
              <button part="submit" data-agent-action="brand" type="button" ?disabled=${this.effectiveDisabled} @click=${() => this.submit()}
              >${this.localize(this._hasNext ? 'rubricSubmitAndNext' : 'rubricSubmit')}</button>
            </div>`
          : nothing}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-rubric-form': LyraRubricForm;
  }
}
