import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { renderItemLimit } from '../../../internal/item-limit-notice.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { projectFrozenRows, projectStringList, readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { BUILDER_CHILD_EVENTS, BUILDER_CHILD_FOCUS_EVENTS, OWNED_CONTROL_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { boundedRecordString, normalizeLabeledOptions } from '../../../internal/record-normalize.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { live } from 'lit/directives/live.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { noteWrite } from '../../../internal/early-property-writes.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { closeIcon } from '../../../internal/icons.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { bdi } from '../../../internal/bidi.js';
import { captureFocusContinuity, deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { styles } from './graph-query-builder.styles.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import {
  FormAssociated,
  isLiveDisabled,
  type FormSubmissionValue,
  type FormValueAdapter,
} from '../../../internal/form-associated.js';
import { HostDescription } from '../../../internal/host-description.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { StructuredFormValidityController } from '../../../internal/form-validator-runtime.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_graphQueryBuilderLabel, LYRA_DEFAULT_graphQueryDeleteWithContext, LYRA_DEFAULT_graphQueryDirectionLabel, LYRA_DEFAULT_graphQueryEndLabel, LYRA_DEFAULT_graphQueryHopRangeInvalid, LYRA_DEFAULT_graphQueryLoadWithContext, LYRA_DEFAULT_graphQueryMaxHopsLabel, LYRA_DEFAULT_graphQueryMinHopsLabel, LYRA_DEFAULT_graphQueryRelationshipTypeLabel, LYRA_DEFAULT_graphQueryRun, LYRA_DEFAULT_graphQuerySaveButton, LYRA_DEFAULT_graphQuerySaveNameLabel, LYRA_DEFAULT_graphQuerySavedQueriesLabel, LYRA_DEFAULT_graphQueryStartLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_graphQueryNodeTypeLabel, LYRA_DEFAULT_neighborDirectionBoth, LYRA_DEFAULT_neighborDirectionIn, LYRA_DEFAULT_neighborDirectionOut, LYRA_DEFAULT_noData, LYRA_DEFAULT_select, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Traversal direction relative to the matched node(s): `'out'` (outgoing edges), `'in'`
 *  (incoming edges), or `'both'`. */
export type GraphQueryDirection = 'out' | 'in' | 'both';

/** One pickable relationship or node type, as offered to this component's type pickers via
 *  `relationshipTypeOptions`/`nodeTypeOptions`. */
export interface GraphQueryTypeOption {
  readonly value: string;
  /** Display label. Falls back to `value` when omitted. */
  readonly label?: string;
}

/**
 * The serializable query model this component builds and edits -- a single typed relationship/
 * path filter over a knowledge graph, suitable for handing directly to a GraphRAG retrieval or
 * traversal backend. `startId`/`endId` anchor the path (`endId` left empty means "any reachable
 * node" rather than a specific target); `relationshipTypes`/`nodeTypes` constrain which edges/
 * nodes the traversal may pass through (empty arrays mean "any type"); `direction` constrains
 * edge traversal direction; `minHops`/`maxHops` bound the path length, mirroring a graph query
 * language's variable-length path syntax (e.g. Cypher's `-[:REL*1..3]->`).
 *
 * This is deliberately a **flat** shape, not a nested boolean filter tree: a GraphRAG relationship
 * -path query composes by union ("traverse `worksFor` OR `foundedBy`, through `Person` or
 * `Organization` nodes, 1 to 3 hops out from this entity") rather than by nested AND/OR groups --
 * every array field here is implicitly OR'd, and there is exactly one path per query. A branching
 * multi-path/subgraph-pattern query is a different, considerably heavier feature and out of scope.
 */
export interface GraphQuery {
  /** The anchor entity id the traversal starts from. Required for the query to be valid/runnable
   *  -- see `checkValidity()`. */
  readonly startId: string;
  /** An optional specific target entity id ("find a path to this node"). Empty means any
   *  reachable node satisfying the other filters. */
  readonly endId: string;
  /** Relationship (edge) type values to traverse. Empty means any relationship type. */
  readonly relationshipTypes: readonly string[];
  /** Node type values the traversal may pass through. Empty means any node type. */
  readonly nodeTypes: readonly string[];
  readonly direction: GraphQueryDirection;
  /** Minimum path length, inclusive. */
  readonly minHops: number;
  /** Maximum path length, inclusive. Must be `>= minHops` -- see `checkValidity()`. */
  readonly maxHops: number;
}

/** One named, host-persisted query. `id` is assigned by the host (e.g. on `lr-query-save`) --
 *  this component never generates ids itself, the same controlled-list convention every other
 *  Lyra component with a host-owned collection follows. */
export interface GraphQuerySavedItem {
  readonly id: string;
  readonly name: string;
  readonly query: GraphQuery;
}

/** Frozen payload shared by the run request and accepted notification. */
export interface GraphQueryRunDetail {
  readonly query: GraphQuery;
}

/** Frozen payload shared by the save request and accepted notification. */
export interface GraphQuerySaveDetail {
  readonly name: string;
  readonly query: GraphQuery;
}

/** Frozen payload shared by the load request and accepted notification. */
export interface GraphQueryLoadDetail {
  readonly queryId: string;
  readonly query: GraphQuery;
}

/** Frozen payload shared by the delete request and accepted notification. */
export interface GraphQueryDeleteDetail {
  readonly queryId: string;
}


const MAX_TYPES = 500;
const MAX_SAVED_QUERIES = 200;
const MAX_TEXT = 256;
const EMPTY_STRINGS: readonly string[] = Object.freeze([]);
const EMPTY_VALUE: GraphQuery = Object.freeze({
  startId: '',
  endId: '',
  relationshipTypes: EMPTY_STRINGS,
  nodeTypes: EMPTY_STRINGS,
  direction: 'both',
  minHops: 1,
  maxHops: 1,
});
const EMPTY_OPTIONS: readonly GraphQueryTypeOption[] = Object.freeze([]);
const EMPTY_SAVED: readonly GraphQuerySavedItem[] = Object.freeze([]);

function boundedString(value: unknown): string {
  return boundedRecordString(value, MAX_TEXT);
}

// Unchanged filters pass through normalization again on edits, saved queries and resets.
const cutTypeLists = new WeakSet<readonly unknown[]>();

/** Reads at most `MAX_TYPES` own data entries without running accessors, proxy `get` traps or a
 *  species constructor; whitespace-only entries would render blank chips, so they are dropped. */
function stringArray(value: unknown): readonly string[] {
  const entries = projectStringList(value, MAX_TYPES);
  if (!entries) return EMPTY_STRINGS;
  const result = new Set<string>();
  for (const entry of entries) {
    const bounded = boundedString(entry);
    if (bounded.trim()) result.add(bounded);
  }
  const types = Object.freeze([...result]);
  if (isRuntimeArray(value) && ((readOwnArrayLength(value) ?? 0) > MAX_TYPES || cutTypeLists.has(value))) {
    cutTypeLists.add(types);
  }
  return types;
}

/** One descriptor read per hop field, so a reflective record cannot answer two different values. */
function hopCount(record: object, key: 'minHops' | 'maxHops'): number {
  const raw = readOwnDataValue(record, key);
  return finiteInteger(typeof raw === 'number' ? raw : EMPTY_VALUE[key], EMPTY_VALUE[key], 1, 20);
}

function normalizeGraphQuery(value: unknown): GraphQuery {
  const record =
    isSafeNonArrayObject(value) ? value : EMPTY_VALUE;
  const direction = readOwnDataValue(record, 'direction');
  return Object.freeze({
    startId: boundedString(readOwnDataValue(record, 'startId')),
    endId: boundedString(readOwnDataValue(record, 'endId')),
    relationshipTypes: stringArray(readOwnDataValue(record, 'relationshipTypes')),
    nodeTypes: stringArray(readOwnDataValue(record, 'nodeTypes')),
    direction: direction === 'out' || direction === 'in' || direction === 'both' ? direction : 'both',
    minHops: hopCount(record, 'minHops'),
    maxHops: hopCount(record, 'maxHops'),
  });
}

function normalizeTypeOptions(value: unknown, cut: (limit: number) => void): readonly GraphQueryTypeOption[] {
  if (!isRuntimeArray(value)) return EMPTY_OPTIONS;
  const options = normalizeLabeledOptions(value, MAX_TYPES, MAX_TEXT);
  if ((readOwnArrayLength(value) ?? 0) > MAX_TYPES) cut(options.length || MAX_TYPES);
  return options;
}

/** The saved-query row actions that can own focus when their row is removed. */
type SavedQueryAction = 'saved-load-button' | 'saved-delete-button';

function sameMessages(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** Descriptor-only, bounded projection: the first `MAX_SAVED_QUERIES` entries, first id wins. */
function normalizeSavedQueries(value: unknown, cut: (limit: number) => void): readonly GraphQuerySavedItem[] {
  const rows = projectFrozenRows<GraphQuerySavedItem>(
    value,
    (candidate) => {
      if (!isSafeNonArrayObject(candidate)) return undefined;
      const id = boundedString(readOwnDataValue(candidate, 'id'));
      if (id.trim().length === 0) return undefined;
      return Object.freeze({
        id,
        name: boundedString(readOwnDataValue(candidate, 'name')),
        query: normalizeGraphQuery(readOwnDataValue(candidate, 'query')),
      });
    },
    MAX_SAVED_QUERIES,
    EMPTY_SAVED,
    (item) => item.id
  );
  if (isRuntimeArray(value) && (readOwnArrayLength(value) ?? 0) > MAX_SAVED_QUERIES) cut(rows.length || MAX_SAVED_QUERIES);
  return rows;
}

export interface LyraGraphQueryBuilderEventMap {
  'lr-invalid': CustomEvent<null>;
  'lr-input': CustomEvent<LyraEventDetailSnapshot<{ readonly value: GraphQuery }>>;
  'lr-change': CustomEvent<LyraEventDetailSnapshot<{ readonly value: GraphQuery }>>;
  input: Event;
  change: Event;
  'lr-validity-change': CustomEvent<{
    readonly valid: boolean;
    readonly errors: Readonly<Record<string, string>>;
  }>;
  /** Canonical name for the run veto point. */
  'lr-query-run-request': CustomEvent<LyraEventDetailSnapshot<GraphQueryRunDetail>>;
  'lr-query-run': CustomEvent<LyraEventDetailSnapshot<GraphQueryRunDetail>>;
  /** Canonical name for the save veto point. */
  'lr-query-save-request': CustomEvent<LyraEventDetailSnapshot<GraphQuerySaveDetail>>;
  'lr-query-save': CustomEvent<LyraEventDetailSnapshot<GraphQuerySaveDetail>>;
  /** Canonical name for the load veto point. */
  'lr-query-load-request': CustomEvent<LyraEventDetailSnapshot<GraphQueryLoadDetail>>;
  'lr-query-load': CustomEvent<LyraEventDetailSnapshot<GraphQueryLoadDetail>>;
  /** Canonical name for the delete veto point. */
  'lr-query-delete-request': CustomEvent<GraphQueryDeleteDetail>;
  'lr-query-delete': CustomEvent<GraphQueryDeleteDetail>;
}

class LyraGraphQueryBuilderBase extends LyraFormControlElement<LyraGraphQueryBuilderEventMap> {}

const graphQueryFormValueAdapter: FormValueAdapter<GraphQuery> = {
  empty: EMPTY_VALUE,
  toFormValue: (value) => {
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  },
  toFormState: (value) => {
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  },
  isEmpty: () => false,
};

/**
 * `<lr-graph-query-builder>` — an editor for a single typed relationship/path filter
 * (`GraphQuery`) over a knowledge graph: start/end entity anchors, relationship-type and
 * node-type pickers with a removable active-filter chip display, a traversal direction, a
 * min/max hop range, validation, and a host-persisted saved-query list -- a serializable query
 * model for GraphRAG workflows (feed the `value`/`lr-query-run` payload straight to a retrieval
 * or traversal backend).
 *
 * Composes `<lr-select>` for every closed-choice picker (relationship type, node type,
 * direction, hop counts) and `<lr-input>` for the free-text entity ids -- the relationship/
 * node-type pickers are "add" selects: choosing an option appends it to the corresponding
 * array and the picker itself resets to its placeholder, so the *current* selection is shown
 * separately as a row of removable `<lr-chip>`s inside an `<lr-chip-group>` (click a chip's
 * remove button to drop that one type). A type value present in `value` but missing from
 * `relationshipTypeOptions`/`nodeTypeOptions` (e.g. a saved query referencing a type that was
 * since renamed/removed from the picker's own option list) still renders as a chip, labeled with
 * its raw value, rather than being silently dropped.
 * Removing a focused filter chip moves focus to its adjacent survivor or the matching add picker.
 * When the host applies a focused saved-query deletion, focus follows the adjacent delete action
 * or the stable save-name input; unrelated controlled updates never steal external focus.
 *
 * **Form association:** uses the shared `FormAssociated` mixin with a structured-query value
 * adapter: `value` round-trips through `JSON.stringify()` as the submitted form value, and a
 * consumer that never places this inside a `<form>` loses nothing.
 * The normalized initial `value` is captured as the reset default; `form.reset()` restores that
 * model, clears interaction/touched state and the save-name draft, resets every nested field's own
 * interaction and user-invalid state, and preserves a caller-set custom validity message like a
 * native control. While disabled (including a disabling `<fieldset>` that has not yet reached
 * `formDisabledCallback()`), `errors` is empty, field blurs are not interaction, and edits,
 * including the save-name draft, are ignored.
 * The start-entity input carries native `required`, matching the aggregate builder's
 * `valueMissing` rule. Host `focus()`/`click()` reach the first rendered field, and `blur()`
 * releases whichever nested field owns deep focus.
 * An unavailable DOM focus getter skips restoration without preventing chip removal or saved-query
 * updates. Ordinary focused removal still follows the adjacent control and leaves outside focus alone.
 *
 * Run, save, load, and delete use the same two-phase action contract: a cancelable
 * `lr-query-*-request` request precedes any local effect, followed by a non-cancelable
 * `lr-query-*` accepted notification. Vetoing a request suppresses its accepted notification; for
 * save it also preserves the draft name, and for load it preserves the current `value`.
 *
 * **Accessible name:** a host-level `aria-label` wins. Otherwise an authored `label` slot or
 * property names the region (`role="group"`) through the same visible label element that renders
 * it, so visible and announced names cannot diverge. Without an authored label, the region carries
 * the localized default as its `aria-label`, so an associated external `<label for>` names it
 * instead of being shadowed by that fallback. The same region carries explicit
 * `aria-invalid="true"|"false"` from the complete builder's effective intrinsic/custom validity.
 *
 * @customElement lr-graph-query-builder
 * @slot actions - Extra host controls rendered in the footer beside the Run button.
 * @slot label - Visible label for the complete form control.
 * @slot hint - Supporting text for the complete form control.
 * @slot error - Error text for the complete form control.
 * @event {Event} input - Native notification after a user edits the aggregate value.
 * @event {Event} change - Native notification after a user commits an aggregate value edit.
 * @event lr-change - A user committed an edit; detail is `{ value }` with the complete value snapshot.
 * @event lr-input - `detail: { value }` — any field changed; the full current query, once per edit.
 *   Child controls' native/prefixed value and listbox lifecycle events are contained.
 * @event lr-validity-change - Frozen `detail: { valid, errors }` from effective native validity,
 *   including custom errors and validation barring; fired only on an actual change.
 * @event lr-query-run-request - Cancelable request emitted after `reportValidity()` passes, before
 *   accepting Run. Frozen `detail: { query }`; vetoing it suppresses `lr-query-run`. This is the
 *   sole veto point for the gesture.
 * @event lr-query-run - Non-cancelable accepted Run notification. Frozen `detail: { query }`.
 * @event lr-query-save-request - Cancelable save request with frozen `detail: { name, query }`.
 *   Vetoing it preserves the draft name and suppresses `lr-query-save`. This is the sole veto
 *   point for the gesture.
 * @event lr-query-save - Non-cancelable accepted Save notification. Frozen
 *   `detail: { name, query }`; the host assigns an id and appends to `savedQueries`.
 * @event lr-query-load-request - Cancelable load request with frozen `detail: { queryId, query }`,
 *   emitted before `value` changes. Vetoing it preserves the current query. This is the sole veto
 *   point for the gesture.
 * @event lr-query-load - Non-cancelable accepted Load notification emitted after `value` changes.
 *   Frozen `detail: { queryId, query }` contains the accepted query.
 * @event lr-query-delete-request - Cancelable delete request with frozen `detail: { queryId }`.
 *   Vetoing it suppresses `lr-query-delete`. This is the sole veto point for the gesture.
 * @event lr-query-delete - Non-cancelable accepted Delete notification. Frozen
 *   `detail: { queryId }`; the host removes the matching entry from `savedQueries`.
 * @event lr-invalid - Cancelable alias when the complete builder fails native validity; vetoing it
 *   also suppresses the native invalid default.
 * @csspart base - The outer wrapper; its one child is `form-control`.
 * @csspart form-control - The inner form-control layout wrapper around label, fields, error and hint.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of the builder.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the builder: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the builder, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the builder.
 * @cssprop [--lr-form-control-label-font-size=inherit] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 * `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 * other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 * themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * required marker.
 * @csspart form-control-label - Visible label for the complete form control; shares the same
 *   node as the `label` compatibility alias.
 * @csspart label - Compatibility alias for `form-control-label`.
 * @csspart hint - Supporting text for the complete form control.
 * @csspart error - Error text for the complete form control.
 * @csspart path-fields - The row wrapping the start/end entity inputs and hop-count selects.
 * @csspart start-input - The start-entity `<lr-input>`.
 * @csspart end-input - The end-entity `<lr-input>`.
 * @csspart min-hops - The minimum-hops `<lr-select>`.
 * @csspart max-hops - The maximum-hops `<lr-select>`.
 * @csspart filter-group - One type-filter section (relationship or node type). Absent while
 *   the section has neither options nor selected types.
 * @csspart relationship-picker - The "add a relationship type" `<lr-select>`.
 * @csspart relationship-chips - The `<lr-chip-group>` listing currently active relationship types.
 * @csspart node-type-picker - The "add a node type" `<lr-select>`.
 * @csspart node-type-chips - The `<lr-chip-group>` listing currently active node types.
 * @csspart direction - The traversal-direction `<lr-select>`.
 * @csspart footer - The row containing the actions slot and the Run button.
 * @csspart run-button - The Run button.
 * @csspart saved-queries - The wrapper around the save row and the saved-query list.
 * @csspart saved-queries-label - The saved-queries section heading.
 * @csspart save-row - The row containing the save-name input and Save button.
 * @csspart save-name-input - The new-saved-query name `<lr-input>`.
 * @csspart save-button - The Save button.
 * @csspart limit - Localized notice under a type filter or the saved queries when only their first entries are kept.
 * @csspart saved-empty - The message shown when `savedQueries` has no entries.
 * @csspart saved-list - The list of saved queries.
 * @csspart saved-item - One saved query's row.
 * @csspart saved-load-button - A saved query row's Load button.
 * @csspart saved-delete-button - A saved query row's delete button.
 * @cssprop [--lr-graph-query-builder-run-bg=var(--lr-color-brand)] - Run button resting background.
 * @cssprop [--lr-graph-query-builder-run-border-color=var(--lr-color-brand)] - Run button resting border color.
 * @cssprop [--lr-graph-query-builder-run-color=var(--lr-color-on-brand)] - Run button resting foreground.
 * @cssprop --lr-graph-query-builder-run-hover-bg - Run button hover background; defaults to the
 *   current brand hover mix.
 * @cssprop --lr-graph-query-builder-run-active-bg - Run button pressed background; defaults to the
 *   current brand active mix.
 * @cssprop [--lr-graph-query-builder-save-bg=var(--lr-color-surface)] - Save button resting background.
 * @cssprop [--lr-graph-query-builder-save-border-color=var(--lr-color-border)] - Save button resting border color.
 * @cssprop [--lr-graph-query-builder-save-color=var(--lr-color-text)] - Save button resting foreground.
 * @cssprop [--lr-graph-query-builder-save-hover-bg=var(--lr-color-brand-quiet)] - Save button hover background.
 * @cssprop --lr-graph-query-builder-save-active-bg - Save button pressed background; defaults to
 *   the active mix of the Save hover background.
 * @cssprop [--lr-graph-query-builder-saved-load-color=var(--lr-color-text)] - Saved-query Load button foreground.
 * @cssprop --lr-graph-query-builder-saved-load-active-bg - Saved-query Load button pressed
 *   background; defaults to the current surface active mix.
 * @cssprop [--lr-graph-query-builder-saved-delete-color=var(--lr-color-text-quiet)] - Saved-query delete foreground.
 * @cssprop [--lr-graph-query-builder-saved-delete-hover-color=var(--lr-color-danger)] - Saved-query delete hover foreground.
 * @cssprop --lr-graph-query-builder-saved-delete-active-color - Saved-query delete pressed
 *   foreground; defaults to the current danger active mix.
 * @cssprop [--lr-graph-query-builder-saved-delete-active-bg=var(--lr-color-danger-quiet)] - Saved-query delete pressed background.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Always matches. This control's one constraint is unconditional — a query
 * with no start anchor is not runnable — so it always demands something of the user, which is what
 * `lr-graph-query-builder:state(required)` asks.
 * @cssstate optional - Never matches, for the same reason: the complement of `required`.
 * @cssstate valid - Matches while the query satisfies both constraints (a non-empty `startId` and
 * `minHops <= maxHops`), whether or not the user has touched anything.
 * @cssstate invalid - Matches while it does not — from the very first render, before any
 * interaction, since an empty query has no start anchor.
 * @cssstate user-valid - `valid`, and the user has interacted: an edit to any field, a blur of
 * the start-entity input, `reportValidity()` (what the Run button runs), or a submission
 * attempt. Not after a silent `checkValidity()` alone.
 * @cssstate user-invalid - `invalid` after that same interaction. A pristine empty query is
 * invalid but deliberately does not match this, so a consumer's `:state(user-invalid)` styling
 * cannot paint the form red before the user has typed anything. A form reset makes it pristine
 * again.
 * @cssprop [--lr-icon-button-bg=transparent] - Control background in the resting state.
 * @cssprop [--lr-icon-button-border=0] - Control border in the resting state.
 * @cssprop [--lr-icon-button-color=var(--lr-graph-query-builder-saved-delete-color, var(--lr-color-text-quiet))] - Control foreground color in the resting state.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius-xs)] - Control corner radius.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the icon-only saved-query delete buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the icon-only saved-query delete buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the icon-only saved-query delete buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the icon-only saved-query delete buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the icon-only saved-query delete buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the icon-only saved-query delete buttons.
 * @status stable
 * @since 4.1.0
 */
export class LyraGraphQueryBuilder extends FormAssociated(
  LyraGraphQueryBuilderBase,
  graphQueryFormValueAdapter,
  ['defaultValue', 'required'],
) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    graphQueryBuilderLabel: LYRA_DEFAULT_graphQueryBuilderLabel,
    graphQueryDeleteWithContext: LYRA_DEFAULT_graphQueryDeleteWithContext,
    graphQueryDirectionLabel: LYRA_DEFAULT_graphQueryDirectionLabel,
    graphQueryEndLabel: LYRA_DEFAULT_graphQueryEndLabel,
    graphQueryHopRangeInvalid: LYRA_DEFAULT_graphQueryHopRangeInvalid,
    graphQueryLoadWithContext: LYRA_DEFAULT_graphQueryLoadWithContext,
    graphQueryMaxHopsLabel: LYRA_DEFAULT_graphQueryMaxHopsLabel,
    graphQueryMinHopsLabel: LYRA_DEFAULT_graphQueryMinHopsLabel,
    graphQueryNodeTypeLabel: LYRA_DEFAULT_graphQueryNodeTypeLabel,
    graphQueryRelationshipTypeLabel: LYRA_DEFAULT_graphQueryRelationshipTypeLabel,
    graphQueryRun: LYRA_DEFAULT_graphQueryRun,
    graphQuerySaveButton: LYRA_DEFAULT_graphQuerySaveButton,
    graphQuerySaveNameLabel: LYRA_DEFAULT_graphQuerySaveNameLabel,
    graphQuerySavedQueriesLabel: LYRA_DEFAULT_graphQuerySavedQueriesLabel,
    graphQueryStartLabel: LYRA_DEFAULT_graphQueryStartLabel,
    neighborDirectionBoth: LYRA_DEFAULT_neighborDirectionBoth,
    neighborDirectionIn: LYRA_DEFAULT_neighborDirectionIn,
    neighborDirectionOut: LYRA_DEFAULT_neighborDirectionOut,
    noData: LYRA_DEFAULT_noData,
    select: LYRA_DEFAULT_select,
    treeLimit: LYRA_DEFAULT_treeLimit,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-input',
    'lr-change',
    'lr-query-run-request',
    'lr-query-run',
    'lr-query-save-request',
    'lr-query-save',
    'lr-query-load-request',
    'lr-query-load',
  ]);

  static override properties = {
    value: { attribute: false, noAccessor: true },
  };

  private readonly relationshipTypeOptionsSnapshot = new SnapshotProperty(EMPTY_OPTIONS, normalizeTypeOptions);
  /** Clone-owned, bounded pickable relationship types offered by the "add" picker. */
  @property({ attribute: false })
  get relationshipTypeOptions(): readonly GraphQueryTypeOption[] {
    return this.relationshipTypeOptionsSnapshot.read();
  }
  set relationshipTypeOptions(value: readonly GraphQueryTypeOption[]) {
    this.relationshipTypeOptionsSnapshot.assign(this, 'relationshipTypeOptions', value);
  }
  private readonly nodeTypeOptionsSnapshot = new SnapshotProperty(EMPTY_OPTIONS, normalizeTypeOptions);
  /** Clone-owned, bounded pickable node types offered by the node-type "add" picker. */
  @property({ attribute: false })
  get nodeTypeOptions(): readonly GraphQueryTypeOption[] {
    return this.nodeTypeOptionsSnapshot.read();
  }
  set nodeTypeOptions(value: readonly GraphQueryTypeOption[]) {
    this.nodeTypeOptionsSnapshot.assign(this, 'nodeTypeOptions', value);
  }
  private readonly savedQueriesSnapshot = new SnapshotProperty(EMPTY_SAVED, normalizeSavedQueries);
  /** Clone-owned, bounded host-persisted saved queries. Controlled -- this component never mutates
   *  this array itself; accepted `lr-query-save`/`lr-query-delete` notifications tell the host when
   *  to act. Applying an accepted deletion from the focused row restores focus to the nearest
   *  survivor or save input. */
  @property({ attribute: false })
  get savedQueries(): readonly GraphQuerySavedItem[] {
    return this.savedQueriesSnapshot.read();
  }
  set savedQueries(value: readonly GraphQuerySavedItem[]) {
    this.savedQueriesSnapshot.assign(this, 'savedQueries', value);
  }
  /** Upper bound (inclusive) offered by the minimum/maximum hop selects. Sanitized to a finite
   *  integer in `[1, 20]`, falling back to `6`. */
  @property({ attribute: 'hop-limit', converter: blankNumberConverter(6) }) hopLimit = 6;

  /** Semantic level of the saved-queries heading: `1`-`6` expose it as a heading at that level
   *  (default `3`), `none` renders plain text so it stays out of the document outline. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('3') }) headingLevel: LyraHeadingLevel = '3';
  /** Accessible name for the whole component; falls back to the localized `graphQueryBuilderLabel`.
   *  A host-level `aria-label` attribute wins over both this property and the localized default --
   *  see the class doc's "Accessible name" note. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually; hint, error and required semantics are unaffected. Reflected so styles
   * and `[label-display]` selectors match.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the builder, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the builder. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the builder. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  /** Supporting text rendered below the outer label. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /** Caller-supplied outer error text. Field-level validation remains on the affected controls. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';

  @state() private _errors: Record<string, string> = {};
  @state() private touchedFields = new Set<string>();
  @state() private saveName = '';
  /** Defers mounting unselected `<lr-option>` children for fixed selects until interaction. */
  @state() private hydratedPickers = new Set<'min-hops' | 'max-hops' | 'direction'>();
  private readonly slotPresence = new SlotPresenceController(this);

  private readonly labelId = 'graph-query-builder-label';
  private readonly supportingId = 'graph-query-builder';

  /** Observes every `value` write, including one an `lr-query-load-request` listener makes. */
  private readonly valueGuard = new VetoWriteGuard();
  private readonly valueSnapshot = new SnapshotProperty(EMPTY_VALUE, normalizeGraphQuery);
  private defaultQuerySnapshot: GraphQuery = normalizeGraphQuery(EMPTY_VALUE);
  private defaultValueCaptured = false;
  private readonly validitySnapshot = new StructuredFormValidityController(this, {
    baseErrorMessage: () => this.customValidityMessage,
    fieldErrors: () => this._errors,
    reportValidity: (prepare) => this.reportValidityWith(prepare),
    reveal: () => {
      if (!this.validationBarred) this.setInteracted(true);
      this.syncFormState();
      if (!this.validationBarred && Object.keys(this._errors).length) {
        this.touchedFields = new Set([...this.touchedFields, ...Object.keys(this._errors)]);
      }
    },
    emit: snapshot => this.emit('lr-validity-change', snapshot),
    barred: () => this.validationBarred,
  });
  private pendingRemovalFocus?:
    | {
        kind: 'chip';
        retainsFocus: () => boolean;
        group: 'relationship' | 'node-type';
        targetValue?: string;
      }
    | { kind: 'saved'; action: SavedQueryAction; targetId?: string; retainsFocus: () => boolean };
  private removalFocusGeneration = 0;
  private readonly description = new HostDescription(this, () => this.renderRoot.querySelector('[part="base"]'));

  constructor() {
    super();
    this.syncFormState();
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.description.pending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.description.sync();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.description.adopted();
  }

  override disconnectedCallback(): void {
    this.removalFocusGeneration++;
    this.pendingRemovalFocus = undefined;
    super.disconnectedCallback();
  }

  private get currentQuery(): GraphQuery {
    return this.valueSnapshot.read();
  }

  /** The complete controlled query model, detached and deeply frozen with at most 500 relationship
   *  and node type entries, read from own data properties only; whitespace-only type entries are
   *  dropped. Reassign a new model after changes. Its normalized value at the first
   *  update is the form reset default; later property writes and user edits change only the live
   *  value. */
  override get value(): GraphQuery {
    return this.currentQuery;
  }
  override set value(next: GraphQuery | null) {
    this.valueSnapshot.assign(this.valueUpdateHost, 'value', next ?? EMPTY_VALUE);
    markVetoGuardWrite(this.valueGuard);
  }

  private readonly valueUpdateHost = {
    requestUpdate: (name?: PropertyKey, previous?: unknown) => {
      this.syncFormState();
      this.requestUpdate(name, previous);
    },
  };

  /** The current effective validation errors. Intrinsic errors are keyed by their field part;
   *  a caller-supplied custom validity message is keyed by the whole-control `base` part. */
  get errors(): Readonly<Record<string, string>> {
    return this.validitySnapshot.errors;
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    const firstInvalidPart = Object.keys(this._errors)[0];
    if (!firstInvalidPart || !this.renderRoot) return null;
    return this.renderRoot.querySelector<HTMLElement>(`[part="${firstInvalidPart}"]`);
  }

  protected override countsAsInteraction(): boolean {
    return false;
  }

  protected reportsRequired(): boolean {
    return true;
  }

  protected override updateValidity(): void {
    if (!this.valueSnapshot || !this.validitySnapshot) return;
    this.syncFormState();
  }

  private computeValidation(): {
    errors: Record<string, string>;
    flags: ValidityStateFlags;
  } {
    const errors: Record<string, string> = {};
    const flags: ValidityStateFlags = {};
    if (!this.currentQuery.startId.trim()) {
      errors['start-input'] = this.localize('fieldRequired');
      flags.valueMissing = true;
    }
    if (this.currentQuery.minHops > this.currentQuery.maxHops) {
      errors['max-hops'] = this.localize('graphQueryHopRangeInvalid');
      flags.rangeUnderflow = true;
    }
    return { errors, flags };
  }

  private syncFormState(): void {
    const { errors, flags } = this.computeValidation();
    if (!sameMessages(this._errors, errors)) this._errors = errors;
    this.commitFormValue(this.currentQuery);
    if (this.validationBarred || Object.keys(flags).length === 0) {
      this[SET_ANCHORED_VALIDITY]({});
    } else {
      const message = Object.values(errors)[0] ?? '';
      this[SET_ANCHORED_VALIDITY](flags, message);
    }
    this.validitySnapshot.publish();
  }

  /** Resynchronizes validity without revealing inline errors. */
  override checkValidity(): boolean {
    return this.checkValidityWith(() => this.syncFormState());
  }

  /** Reveals every current field error and returns overall validity -- the hook Run calls before
   *  acting, mirroring a native `<form>`'s `reportValidity()`. */
  override reportValidity(): boolean {
    return this.validitySnapshot.reportValidity();
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a server-side
   * rejection ("no graph is loaded for that tenant") that neither of this control's own two
   * constraints can express. A non-empty `message` raises `customError` and becomes
   * `validationMessage`, so the builder fails `checkValidity()`, blocks submission, and matches
   * `:state(invalid)`; `''` clears it.
   *
   * Clearing restores the control's own computed validity rather than forcing it valid: a query
   * with no `startId` stays `valueMissing`. The custom error also survives every intrinsic
   * recomputation in between (each field edit re-runs `syncFormState()`) and a `form.reset()` —
   * matching a native control, where only another `setCustomValidity('')` clears it.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here. It is
   * whole-control state and lands in `errors.base`, keyed to the complete control's `base` part.
   */
  override setCustomValidity(message: string): void {
    super.setCustomValidity(message ?? '');
    this.validitySnapshot.publish();
  }

  override formResetCallback(): void {
    // A reset control is pristine again, so user-valid/user-invalid must drop off it. Republished
    // explicitly: a repeat reset reassigns the same default source, which the value setter treats
    // as no change and would otherwise leave the previous interaction states in place.
    this.setInteracted(false);
    this.resetNestedControls();
    this.captureDefaultValue();
    this.value = this.defaultQuerySnapshot;
    this.syncFormState();
    this.touchedFields = new Set();
    this.saveName = '';
    // The nested fields now hold their own defaults; the `live()` bindings write the builder's
    // restored model back into them on this render.
    this.requestUpdate();
    noteWrite(this, 'value', () => {
      // This reset came before an early value could become the default.
      const empty = JSON.stringify(normalizeGraphQuery(EMPTY_VALUE));
      if (JSON.stringify(this.defaultQuerySnapshot) === empty) this.defaultValueCaptured = false;
      LyraGraphQueryBuilder.prototype.formResetCallback.call(this);
    });
  }

  /** Shadow fields have no form owner, so a form reset never reaches them: cascade it, clearing
   *  their own interaction and user-invalid state. */
  private resetNestedControls(): void {
    if (!this.renderRoot) return;
    const controls = this.renderRoot.querySelectorAll<HTMLElement & { formResetCallback?: () => void }>(
      `${tag('input')}, ${tag('select')}`,
    );
    for (const control of controls) {
      if (typeof control.formResetCallback === 'function') control.formResetCallback();
    }
  }

  private captureDefaultValue(): void {
    if (this.defaultValueCaptured) return;
    this.defaultQuerySnapshot = normalizeGraphQuery(this.currentQuery);
    this.defaultValueCaptured = true;
  }

  override formStateRestoreCallback(state: FormSubmissionValue, _mode?: 'restore' | 'autocomplete'): void {
    let restored: GraphQuery = EMPTY_VALUE;
    if (typeof state === 'string') {
      try {
        const parsed: unknown = JSON.parse(state);
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
          restored = normalizeGraphQuery(parsed);
        }
      } catch {
        // Invalid persisted state restores the safe empty value.
      }
    }
    this.value = restored;
  }

  private focusFirstControl(options?: FocusOptions): void {
    if (!this.renderRoot || isLiveDisabled(this)) return;
    const control =
      this.renderRoot.querySelector<HTMLElement>('[part="start-input"]') ||
      this.renderRoot.querySelector<HTMLElement>('[part="end-input"]') ||
      this.renderRoot.querySelector<HTMLElement>('[part="min-hops"]') ||
      this.renderRoot.querySelector<HTMLElement>('[part="max-hops"]') ||
      this.renderRoot.querySelector<HTMLElement>('[part="direction"]') ||
      this.renderRoot.querySelector<HTMLElement>('[part="save-name-input"]');
    control?.focus(options);
  }

  /** Moves focus to the first rendered field while the aggregate control is enabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.focusFirstControl(options);
  }

  /** Blurs whichever nested editing owner currently holds focus. */
  override blur(): void {
    const active = deepActiveElementIn(this.isConnected ? this.shadowRoot : null);
    if (active && typeof (active as HTMLElement).blur === 'function') {
      (active as HTMLElement).blur();
    }
  }

  /** Forwards host clicks to the first rendered control so callers can interact with this wrapper
   *  as if it exposed a single root control. */
  override click(): void {
    if (!isLiveDisabled(this)) this.focus();
  }

  private setValue(next: GraphQuery, committed = true): void {
    if (isLiveDisabled(this)) return;
    // Set before the `value` assignment, whose setter republishes the custom states.
    this.setInteracted(true);
    this.value = next;
    const detail = Object.freeze({ value: this.currentQuery });
    emitValueEvents(this, 'input', detail, detail => this.emit('lr-input', detail));
    if (committed) emitValueEvents(this, 'change', detail, detail => this.emit('lr-change', detail));
  }

  private onValueCommit = (event: Event): void => {
    event.stopPropagation();
    if (!isLiveDisabled(this)) emitValueEvents(this, 'change', Object.freeze({ value: this.currentQuery }), detail => this.emit('lr-change', detail));
  };

  private addRelationshipType(type: string): void {
    const { relationshipTypes } = this.currentQuery;
    if (!type || relationshipTypes.length >= MAX_TYPES || relationshipTypes.includes(type)) return;
    this.captureFullPickerFocus('relationship', type, relationshipTypes.length + 1);
    this.setValue({
      ...this.currentQuery,
      relationshipTypes: [...relationshipTypes, type],
    });
  }
  private removeRelationshipType(type: string): void {
    if (isLiveDisabled(this)) return;
    this.captureChipRemovalFocus('relationship', type, this.currentQuery.relationshipTypes);
    this.setValue({
      ...this.currentQuery,
      relationshipTypes: this.currentQuery.relationshipTypes.filter((t) => t !== type),
    });
  }
  private addNodeType(type: string): void {
    const { nodeTypes } = this.currentQuery;
    if (!type || nodeTypes.length >= MAX_TYPES || nodeTypes.includes(type)) return;
    this.captureFullPickerFocus('node-type', type, nodeTypes.length + 1);
    this.setValue({
      ...this.currentQuery,
      nodeTypes: [...nodeTypes, type],
    });
  }
  private removeNodeType(type: string): void {
    if (isLiveDisabled(this)) return;
    this.captureChipRemovalFocus('node-type', type, this.currentQuery.nodeTypes);
    this.setValue({
      ...this.currentQuery,
      nodeTypes: this.currentQuery.nodeTypes.filter((t) => t !== type),
    });
  }

  /** The last type that fits disables the picker, so a focused picker hands its focus to the new chip. */
  private captureFullPickerFocus(group: 'relationship' | 'node-type', targetValue: string, count: number): void {
    if (count < MAX_TYPES || shadowFocusTarget(this)?.getAttribute('part') !== `${group}-picker`) return;
    this.pendingRemovalFocus = { kind: 'chip', group, targetValue, retainsFocus: captureFocusContinuity(this) };
    this.removalFocusGeneration++;
  }

  private captureChipRemovalFocus(group: 'relationship' | 'node-type', value: string, selected: readonly string[]): void {
    const active = shadowFocusTarget(this) as HTMLElement | null;
    const expectedPart = group === 'relationship' ? 'relationship-chips' : 'node-type-chips';
    if (
      active?.localName !== tag('chip') ||
      active.getAttribute('value') !== value ||
      active.closest<HTMLElement>(tag('chip-group'))?.getAttribute('part') !== expectedPart
    )
      return;
    const index = selected.indexOf(value);
    const survivors = selected.filter((candidate) => candidate !== value);
    const targetValue = survivors[Math.min(Math.max(index, 0), survivors.length - 1)];
    this.pendingRemovalFocus = { kind: 'chip', group, targetValue, retainsFocus: captureFocusContinuity(this) };
    this.removalFocusGeneration++;
  }

  private markTouched(part: string): void {
    // A disabling `<fieldset>` blurs the focused field before `formDisabledCallback()` can run;
    // that blur is not user interaction and must not reveal errors once the builder is re-enabled.
    if (isLiveDisabled(this)) return;
    // Leaving a field is interaction even if the user changed nothing, so this runs before the
    // early return below — and republishes explicitly, since nothing here touches validity.
    this.setInteracted(true);
    if (this.touchedFields.has(part)) return;
    this.touchedFields = new Set(this.touchedFields).add(part);
  }

  private runQuery(): void {
    if (isLiveDisabled(this)) return;
    if (!this.reportValidity()) return;
    const detail = Object.freeze({ query: this.currentQuery });
    const request = this.emit('lr-query-run-request', detail, { cancelable: true });
    if (request.defaultPrevented || isLiveDisabled(this) || !this.isConnected) return;
    this.emit('lr-query-run', detail);
  }

  private saveQuery(): void {
    if (isLiveDisabled(this)) return;
    const draft = this.saveName;
    const name = draft.trim();
    if (!name) return;
    const detail = Object.freeze({ name, query: this.currentQuery });
    const request = this.emit('lr-query-save-request', detail, { cancelable: true });
    if (request.defaultPrevented || isLiveDisabled(this) || !this.isConnected) return;
    if (this.saveName === draft) this.saveName = '';
    this.emit('lr-query-save', detail);
  }

  private loadQuery(item: GraphQuerySavedItem): void {
    if (isLiveDisabled(this)) return;
    // `savedQueries` already holds each query as a normalized, frozen snapshot, so the request and
    // its accepted notification share one frozen payload.
    const detail: GraphQueryLoadDetail = Object.freeze({ queryId: item.id, query: item.query });
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) => this.emit('lr-query-load-request', requestDetail, init),
      guard: this.valueGuard,
      commit: () => {
        if (isLiveDisabled(this) || !this.isConnected || !this.savedQueries.includes(item)) return;
        this.setValue({ ...EMPTY_VALUE, ...item.query });
        this.emit('lr-query-load', detail);
      },
    });
  }

  private deleteQuery(item: GraphQuerySavedItem): void {
    if (isLiveDisabled(this)) return;
    const detail = (): GraphQueryDeleteDetail => Object.freeze({ queryId: item.id });
    const request = this.emit('lr-query-delete-request', detail(), { cancelable: true });
    if (request.defaultPrevented || isLiveDisabled(this) || !this.isConnected) return;
    this.emit('lr-query-delete', detail());
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) this.captureDefaultValue();
    // Validation messages are localized. The first computation runs in the constructor, before
    // `locale`, `.strings` or an inherited language exist, and a later locale or catalog change
    // edits no value, so republish whenever the current wording differs from the published one.
    if (!sameMessages(this.computeValidation().errors, this._errors)) this.syncFormState();
    if (!changed.has('savedQueries')) return;
    const active = shadowFocusTarget(this) as HTMLElement | null;
    const action = active?.getAttribute('part');
    if (action !== 'saved-delete-button' && action !== 'saved-load-button') return;
    const focusedId = active!.closest<HTMLElement>('[data-query-id]')?.dataset['queryId'];
    if (!focusedId || this.savedQueries.some((item) => item.id === focusedId)) return;
    const previous = (changed.get('savedQueries') as
        | readonly GraphQuerySavedItem[] | undefined) ?? [];
    const index = previous.findIndex((item) => item.id === focusedId);
    const target = this.savedQueries[Math.min(Math.max(index, 0), this.savedQueries.length - 1)];
    this.pendingRemovalFocus = { kind: 'saved', action, targetId: target?.id, retainsFocus: captureFocusContinuity(this) };
    this.removalFocusGeneration++;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.description.sync();
    this.validitySnapshot.publish();
    const pending = this.pendingRemovalFocus;
    if (!pending) return;
    this.pendingRemovalFocus = undefined;
    const generation = this.removalFocusGeneration;
    this.scheduleAfterUpdate(() => {
      if (generation !== this.removalFocusGeneration || !pending.retainsFocus()) return;
      if (pending.kind === 'chip') {
        if (pending.targetValue) {
          const part = pending.group === 'relationship' ? 'relationship-chips' : 'node-type-chips';
          const chip = [...this.renderRoot.querySelectorAll<HTMLElement>(`[part="${part}"] ${tag('chip')}`)].find(
            (candidate) => candidate.getAttribute('value') === pending.targetValue
          );
          if (chip) {
            chip.focus();
            return;
          }
        }
        const pickerPart = pending.group === 'relationship' ? 'relationship-picker' : 'node-type-picker';
        const fallback = this.shadowRoot?.querySelector<HTMLElement>(`[part="${pickerPart}"]`)
          ?? this.shadowRoot?.querySelector<HTMLElement>('[part="direction"], [part="start-input"]');
        fallback?.focus();
        return;
      }
      if (pending.targetId) {
        const item = [...this.renderRoot.querySelectorAll<HTMLElement>('[data-query-id]')].find(
          (candidate) => candidate.dataset['queryId'] === pending.targetId
        );
        const action = item?.querySelector<HTMLElement>(`[part="${pending.action}"]`);
        if (action) {
          action.focus();
          return;
        }
      }
      this.shadowRoot?.querySelector<HTMLElement>('[part="save-name-input"]')?.focus();
    }, 'graph-query-removal-focus');
  }

  private hydratePicker(picker: 'min-hops' | 'max-hops' | 'direction'): void {
    if (this.hydratedPickers.has(picker)) return;
    const next = new Set(this.hydratedPickers);
    next.add(picker);
    this.hydratedPickers = next;
  }

  private hopOptionsFor(picker: 'min-hops' | 'max-hops', active: number): number[] {
    if (this.hydratedPickers.has(picker) || this.hasAttribute('hop-limit') || this.hopLimit !== 6) {
      return this.hopOptions();
    }
    return [active];
  }

  private directionOptions(active: GraphQueryDirection): readonly GraphQueryDirection[] {
    if (this.hydratedPickers.has('direction') || (this.strings && Object.keys(this.strings).length > 0)) {
      return ['out', 'in', 'both'];
    }
    return [active];
  }

  private directionLabel(direction: GraphQueryDirection): string {
    if (direction === 'out') return this.localize('neighborDirectionOut');
    if (direction === 'in') return this.localize('neighborDirectionIn');
    return this.localize('neighborDirectionBoth');
  }

  private hopOptions(): number[] {
    const limit = finiteInteger(this.hopLimit, 6, 1, 20);
    const options = new Set<number>(Array.from({ length: limit }, (_, i) => i + 1));
    // A caller-supplied value.minHops/maxHops outside [1, hopLimit] (e.g. a saved query loaded via
    // loadQuery()/the value setter, authored against a different hop-limit) is still a valid
    // GraphQuery per normalizeGraphQuery's own [1, 20] clamp -- but without a matching <lr-option>,
    // the hop <lr-select> can't mark anything selected (see select.class.ts's reflectSelected()),
    // desyncing the picker from a value that render() itself is displaying as current. Widening the
    // option set to always include the live value keeps the two in sync.
    options.add(this.currentQuery.minHops);
    options.add(this.currentQuery.maxHops);
    return [...options].sort((a, b) => a - b);
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, [
      ...BUILDER_CHILD_EVENTS,
      ...BUILDER_CHILD_FOCUS_EVENTS,
      ...OWNED_CONTROL_EVENTS,
    ]);
    return root;
  }

  private readonly typeFilterMemo = new Map<
    'relationship' | 'node-type',
    {
      options: readonly GraphQueryTypeOption[];
      selected: readonly string[];
      selectedValues: ReadonlySet<string>;
      available: readonly GraphQueryTypeOption[];
      selectedLabels: ReadonlyMap<string, string | undefined>;
    }
  >();

  private readonly onPickerInteraction = (event: Event): void => {
    const target = event.target as Element | null;
    const select = target?.closest?.<HTMLElement>(tag('select'));
    const part = select?.getAttribute('part');
    if (part === 'min-hops' || part === 'max-hops' || part === 'direction') {
      this.hydratePicker(part);
    }
  };

  private readonly onStartInput = (event: CustomEvent<{ value: string }>): void => {
    event.stopPropagation();
    this.setValue({ ...this.currentQuery, startId: event.detail.value }, false);
  };

  private readonly onStartBlur = (): void => {
    this.markTouched('start-input');
  };

  private readonly onEndInput = (event: CustomEvent<{ value: string }>): void => {
    event.stopPropagation();
    this.setValue({ ...this.currentQuery, endId: event.detail.value }, false);
  };

  private readonly onMinHopsChange = (event: Event): void => {
    event.stopPropagation();
    this.setValue({
      ...this.currentQuery,
      minHops: Number((event.target as LyraSelect).value),
    });
    // The range error lives on max-hops; a committed minimum is enough to reveal it.
    this.markTouched('max-hops');
  };

  private readonly onMaxHopsChange = (event: Event): void => {
    event.stopPropagation();
    this.setValue({
      ...this.currentQuery,
      maxHops: Number((event.target as LyraSelect).value),
    });
    this.markTouched('max-hops');
  };

  private readonly onMaxHopsBlur = (): void => {
    this.markTouched('max-hops');
  };

  private readonly onDirectionChange = (event: Event): void => {
    event.stopPropagation();
    this.setValue({
      ...this.currentQuery,
      direction: (event.target as LyraSelect).value as GraphQueryDirection,
    });
  };

  private readonly onRunClick = (): void => {
    this.runQuery();
  };

  private readonly onSaveNameInput = (event: CustomEvent<{ value: string }>): void => {
    event.stopPropagation();
    if (isLiveDisabled(this)) return;
    this.saveName = boundedString(event.detail.value);
    // A cut that leaves an already full name unchanged must still rewrite the field.
    if (this.saveName !== event.detail.value) this.requestUpdate();
  };

  private readonly onSaveClick = (): void => {
    this.saveQuery();
  };

  private readonly onSavedListClick = (event: MouseEvent): void => {
    const rawTarget = event.target as Partial<Node> | null;
    const element = isElementNode(rawTarget) ? rawTarget : rawTarget?.parentElement ?? null;
    const button = element?.closest<HTMLButtonElement>('[part="saved-load-button"], [part="saved-delete-button"]');
    if (!button || button.getRootNode() !== this.renderRoot || button.disabled) return;
    const queryId = button.closest<HTMLElement>('[data-query-id]')?.dataset['queryId'];
    if (!queryId) return;
    const item = this.savedQueries.find((candidate) => candidate.id === queryId);
    if (!item) return;
    if (button.getAttribute('part') === 'saved-load-button') this.loadQuery(item);
    else this.deleteQuery(item);
  };

  private readonly onRelationshipPickerChange = (event: Event): void => {
    event.stopPropagation();
    const el = event.target as LyraSelect;
    // `value` widened to `string | string[]` when `<lr-select>` gained `multiple`; this
    // picker is single-select, so take the first entry rather than stringifying an array.
    this.addRelationshipType(Array.isArray(el.value) ? el.value[0] ?? '' : el.value);
    el.value = '';
  };

  private readonly onNodeTypePickerChange = (event: Event): void => {
    event.stopPropagation();
    const el = event.target as LyraSelect;
    this.addNodeType(Array.isArray(el.value) ? el.value[0] ?? '' : el.value);
    el.value = '';
  };

  private chipValueFromRemoveEvent(event: Event): string | null {
    const rawTarget = event.target as Partial<Node> | null;
    const element = isElementNode(rawTarget) ? rawTarget : rawTarget?.parentElement ?? null;
    const chip = element?.closest<HTMLElement>(tag('chip'));
    if (!chip || chip.getRootNode() !== this.renderRoot || chip.hasAttribute('disabled')) return null;
    return chip.getAttribute('value');
  }

  private readonly onRelationshipChipRemove = (event: Event): void => {
    event.stopPropagation();
    const value = this.chipValueFromRemoveEvent(event);
    if (value) this.removeRelationshipType(value);
  };

  private readonly onNodeTypeChipRemove = (event: Event): void => {
    event.stopPropagation();
    const value = this.chipValueFromRemoveEvent(event);
    if (value) this.removeNodeType(value);
  };

  private renderTypeFilter(
    kind: 'relationship' | 'node-type',
    options: readonly GraphQueryTypeOption[],
    selected: readonly string[],
    disabled: boolean,
    emptyLimits: number[]
  ): TemplateResult | typeof nothing {
    const { cutAt } = kind === 'relationship' ? this.relationshipTypeOptionsSnapshot : this.nodeTypeOptionsSnapshot;
    const selectedLimit = cutTypeLists.has(selected) ? selected.length || MAX_TYPES : undefined;
    if (options.length === 0 && selected.length === 0) {
      // No picker separates these notices. Both empty prefixes name the same scan limit.
      if (cutAt || selectedLimit) emptyLimits.push(MAX_TYPES);
      return nothing;
    }
    const pickerPart = kind === 'relationship' ? 'relationship-picker' : 'node-type-picker';
    const chipsPart = kind === 'relationship' ? 'relationship-chips' : 'node-type-chips';
    const pickerLabel =
      kind === 'relationship'
        ? this.localize('graphQueryRelationshipTypeLabel')
        : this.localize('graphQueryNodeTypeLabel');
    let memo = this.typeFilterMemo.get(kind);
    if (!memo || memo.options !== options || memo.selected !== selected) {
      const selectedValues = new Set(selected);
      const selectedLabels = new Map<string, string | undefined>();
      const available = options.filter((option) => {
        const value = option.value;
        if (!selectedValues.has(value)) return true;
        if (!selectedLabels.has(value)) selectedLabels.set(value, option.label);
        return false;
      });
      memo = { options, selected, selectedValues, available, selectedLabels };
      this.typeFilterMemo.set(kind, memo);
    }
    const { selectedValues, available, selectedLabels } = memo;
    const onSelectChange = kind === 'relationship' ? this.onRelationshipPickerChange : this.onNodeTypePickerChange;
    const onRemove = kind === 'relationship' ? this.onRelationshipChipRemove : this.onNodeTypeChipRemove;
    return html`<div part="filter-group" data-kind=${kind}><lr-select
          .strings=${this.strings}
          part=${pickerPart}
          label=${pickerLabel}
          placeholder=${this.localize('select')}
          .value=${live('')}
          ?disabled=${disabled || selected.length >= MAX_TYPES}
          @change=${onSelectChange}
        >${available.map((o) => html`<lr-option value=${o.value}>${o.label ?? o.value}</lr-option>`)}</lr-select>${selectedValues.size > 0
          ? html`<lr-chip-group .strings=${this.strings} part=${chipsPart} @lr-remove=${onRemove}>${repeat(
              selectedValues,
              (t) => t,
              (t) => html`<lr-chip
                .strings=${this.strings}
                ?removable=${!disabled}
                value=${t}
                >${selectedLabels.get(t) ?? t}</lr-chip
              >`
            )}</lr-chip-group>`
          : nothing}${renderItemLimit(this, cutAt, selectedLimit)}</div>`;
  }

  override render(): TemplateResult {
    const disabled = this.effectiveDisabled;
    const value = this.currentQuery;
    const emptyLimits: number[] = [];
    const minHopsList = this.hopOptionsFor('min-hops', value.minHops);
    const maxHopsList = this.hopOptionsFor('max-hops', value.maxHops);
    const directions = this.directionOptions(value.direction);
    // A barred (disabled) builder reports no failure, so its fields show no inline error either.
    const barred = this.validationBarred;
    const hasStartError = !barred && this.touchedFields.has('start-input') && Boolean(this._errors['start-input']);
    const hasHopError = !barred && this.touchedFields.has('max-hops') && Boolean(this._errors['max-hops']);
    const rawHostLabel = this.getAttribute('aria-label');
    const hostLabel = rawHostLabel === '' ? '' : normalizeLabel(rawHostLabel) ?? null;
    const authoredLabel = normalizeLabel(this.label);
    // An authored label (property or slot) names the region through the visible label element. The
    // localized default is a plain `aria-label` instead, so an external `<label for>` (which the
    // shared label bridge applies as `aria-label`) is not shadowed by an `aria-labelledby` fallback.
    const labelledByVisible = hostLabel === null && (authoredLabel !== undefined || this.slotPresence.has('label'));
    const fallbackLabel = this.localize('graphQueryBuilderLabel');
    // No `help-text` compatibility slot is rendered, so content assigned to it must not reveal an empty hint.
    const supporting = { idPrefix: this.supportingId, presence: this.slotPresence, hint: this.hint, errorText: this.errorText, helpTextSlot: false };
    const { hasHint, hasError, describedBy } = formControlSupportingState(supporting);
    const hopNumber = getPlainNumberFormat(this.effectiveLocale);
    const savedHeadingLevel = resolveHeadingLevel(this.headingLevel);

    return html`<div
        part="base"
        role="group"
        aria-label=${hostLabel ?? (labelledByVisible ? nothing : fallbackLabel)}
        aria-labelledby=${labelledByVisible ? this.labelId : nothing}
        aria-describedby=${describedBy || nothing}
        aria-invalid=${barred || this.internals.validity.valid ? 'false' : 'true'}
        @pointerdown=${this.onPickerInteraction}
        @focusin=${this.onPickerInteraction}
        @keydown=${this.onPickerInteraction}
        @lr-show=${this.onPickerInteraction}
      ><div part="form-control"><div part="form-control-label label" id=${this.labelId}><slot name="label">${authoredLabel ?? fallbackLabel}</slot></div>${renderFormControlHintError({ ...supporting, hasHint, hasError })}<div class="builder-body"><div part="path-fields"><lr-input
            .strings=${this.strings}
            part="start-input"
            label=${this.localize('graphQueryStartLabel')}
            .value=${live(value.startId)}
            .required=${true}
            error-text=${hasStartError ? this._errors['start-input'] : ''}
            ?disabled=${disabled}
            @lr-change=${this.onValueCommit}
            @lr-input=${this.onStartInput}
            @blur=${this.onStartBlur}
          ></lr-input><lr-input
            .strings=${this.strings}
            part="end-input"
            label=${this.localize('graphQueryEndLabel')}
            .value=${live(value.endId)}
            ?disabled=${disabled}
            @lr-change=${this.onValueCommit}
            @lr-input=${this.onEndInput}
          ></lr-input><lr-select
            .strings=${this.strings}
            part="min-hops"
            label=${this.localize('graphQueryMinHopsLabel')}
            .value=${live(String(value.minHops))}
            ?disabled=${disabled}
            @change=${this.onMinHopsChange}
          >${repeat(minHopsList, (n) => n, (n) => html`<lr-option value=${String(n)}>${hopNumber.format(n)}</lr-option>`)}</lr-select><lr-select
            .strings=${this.strings}
            part="max-hops"
            label=${this.localize('graphQueryMaxHopsLabel')}
            .value=${live(String(value.maxHops))}
            error-text=${hasHopError ? this._errors['max-hops'] : ''}
            ?disabled=${disabled}
            @change=${this.onMaxHopsChange}
            @blur=${this.onMaxHopsBlur}
          >${repeat(maxHopsList, (n) => n, (n) => html`<lr-option value=${String(n)}>${hopNumber.format(n)}</lr-option>`)}</lr-select></div>${this.renderTypeFilter(
          'relationship',
          this.relationshipTypeOptions,
          value.relationshipTypes,
          disabled,
          emptyLimits
        )}${this.renderTypeFilter(
          'node-type',
          this.nodeTypeOptions,
          value.nodeTypes,
          disabled,
          emptyLimits
        )}${renderItemLimit(this, ...emptyLimits)}<lr-select
          .strings=${this.strings}
          part="direction"
          label=${this.localize('graphQueryDirectionLabel')}
          .value=${live(value.direction)}
          ?disabled=${disabled}
          @change=${this.onDirectionChange}
        >${repeat(directions, (dir) => dir, (dir) => html`<lr-option value=${dir}>${this.directionLabel(dir)}</lr-option>`)}</lr-select><div part="footer"><slot name="actions"></slot><button part="run-button" type="button" ?disabled=${disabled} @click=${this.onRunClick}>${this.localize('graphQueryRun')}</button></div><div part="saved-queries"><div
            part="saved-queries-label"
            role=${savedHeadingLevel ? 'heading' : nothing}
            aria-level=${savedHeadingLevel ?? nothing}
          >${this.localize('graphQuerySavedQueriesLabel')}</div><div part="save-row"><lr-input
              .strings=${this.strings}
              part="save-name-input"
              label=${this.localize('graphQuerySaveNameLabel')}
              .value=${live(this.saveName)}
              ?disabled=${disabled}
              @lr-input=${this.onSaveNameInput}
            ></lr-input><button
              part="save-button"
              type="button"
              ?disabled=${disabled || !this.saveName.trim()}
              @click=${this.onSaveClick}
            >${this.localize('graphQuerySaveButton')}</button></div>${this.savedQueries.length === 0
            ? html`<p part="saved-empty">${this.localize('noData')}</p>`
            : html`<ul part="saved-list" @click=${this.onSavedListClick}>${repeat(
                  this.savedQueries,
                  (item) => item.id,
                  (item) => {
                  // A blank saved name would leave an empty button and a dangling contextual name.
                  const name = normalizeLabel(item.name) ?? item.id;
                  return html`<li part="saved-item" data-query-id=${item.id}><button
                      part="saved-load-button"
                      type="button"
                      ?disabled=${disabled}
                      aria-label=${this.localize('graphQueryLoadWithContext', undefined, { name })}
                    >${bdi(name)}</button><button
                      part="saved-delete-button"
                      type="button"
                      ?disabled=${disabled}
                      aria-label=${this.localize('graphQueryDeleteWithContext', undefined, { name })}
                    >${closeIcon()}</button></li>`;
                }
                )}</ul>`}${renderItemLimit(this, this.savedQueriesSnapshot.cutAt)}</div></div></div></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-graph-query-builder': LyraGraphQueryBuilder;
  }
}
