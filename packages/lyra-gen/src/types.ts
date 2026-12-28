/** Serializable values admitted at the generated-content boundary. */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | readonly JsonValue[] | JsonObject;
export interface JsonObject { readonly [key: string]: JsonValue }

interface SchemaAnnotations {
  readonly description?: string;
  readonly enum?: readonly JsonPrimitive[];
  readonly default?: JsonValue;
}

/** A deliberately bounded JSON Schema subset; no executable validators or references. */
export type LyraGenSchema = SchemaAnnotations & (
  | {
    readonly type: 'string'; readonly minLength?: number; readonly maxLength?: number;
    /**
     * Unanchored ECMAScript pattern (`u` flag) of at most 256 characters; a mismatch reports
     * `schema.pattern`. Backreferences and repeated groups holding a variable quantifier or an
     * alternation are refused, so such a schema is invalid and a catalog using it throws.
     */
    readonly pattern?: string;
  }
  | { readonly type: 'number' | 'integer'; readonly minimum?: number; readonly maximum?: number }
  | { readonly type: 'boolean' | 'null' }
  | { readonly type: 'array'; readonly items: LyraGenSchema; readonly minItems?: number; readonly maxItems?: number }
  | { readonly type: 'object'; readonly properties: Readonly<Record<string, LyraGenSchema>>; readonly required?: readonly string[]; readonly additionalProperties?: false }
  | LyraGenMapSchema
  | { readonly anyOf: readonly LyraGenSchema[] }
);

/**
 * A bounded map-like object: declared `properties` keep their own schemas and every other key is
 * validated by `additionalProperties`. `maxProperties` (all keys, declared ones included) and
 * `propertyNames.maxLength` are required, so a generated map can never be wider or carry longer
 * keys than the host admitted; prototype-related keys are always refused.
 */
export interface LyraGenMapSchema extends SchemaAnnotations {
  readonly type: 'object';
  readonly properties: Readonly<Record<string, LyraGenSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties: LyraGenSchema;
  readonly minProperties?: number;
  readonly maxProperties: number;
  readonly propertyNames: { readonly type?: 'string'; readonly minLength?: number; readonly maxLength: number };
}

export interface LyraGenLimits {
  readonly maxBytes: number;
  readonly maxDepth: number;
  /** JSON value count per input or schema snapshot, and schema validation work ceiling; not a rendered component count. */
  readonly maxNodes: number;
  /** Maximum catalog component occurrences in a view, including expanded block children. */
  readonly maxComponents?: number;
  /** Maximum component nesting levels; the root is level one. */
  readonly maxComponentDepth?: number;
  readonly maxStringLength: number;
  readonly maxArrayLength: number;
  readonly maxObjectKeys: number;
  readonly maxDiagnostics: number;
}

export interface LyraGenSourceRange { readonly start: number; readonly end: number }
export interface LyraGenDiagnostic {
  readonly code: string;
  /** JSON Pointer into the supplied value; the empty string denotes its root. */
  readonly path: string;
  readonly message: string;
  readonly severity: 'error' | 'warning';
  /** Offsets in original UTF-16 source, when available. */
  readonly source?: LyraGenSourceRange;
  readonly hint?: string;
}
export type LyraGenResult<T> =
  | { readonly ok: true; readonly value: T; readonly diagnostics: readonly LyraGenDiagnostic[] }
  | { readonly ok: false; readonly diagnostics: readonly LyraGenDiagnostic[] };

/** `'strict'` (default) rejects any error; `'isolate'` contains component-local errors in place. */
export type LyraGenRecoveryMode = 'strict' | 'isolate';
/** One subtree replaced by an isolation marker; its diagnostics are also reported as warnings. */
export interface LyraGenIsolation {
  readonly nodeId: string;
  /** JSON Pointer of the isolated node in the supplied view. */
  readonly path: string;
  readonly diagnostics: readonly LyraGenDiagnostic[];
}
/**
 * View validation result; `isolated` is present only in `'isolate'` mode when a subtree was contained.
 * `storable` is present only when `validateView()` ran with `keepDefective: true` and succeeded.
 */
export type LyraGenValidationResult = LyraGenResult<LyraGenView> & {
  readonly isolated?: readonly LyraGenIsolation[];
  /**
   * The admitted input view (normalized when `normalize` was requested), before block expansion and
   * isolation, with every defective subtree still in place: frozen plain JSON for storage or
   * transport. Validating it again with the same catalog, limits and `recovery` returns an equal
   * `value` and an equal `isolated` list, whose `path`s address the defective subtrees in it.
   */
  readonly storable?: LyraGenView;
};

export interface LyraGenDataReference { readonly $ref: string }
export interface LyraGenActionBinding { readonly name: string; readonly payload?: JsonValue }
export interface LyraGenNode {
  readonly id: string;
  readonly type: string;
  readonly props?: Readonly<Record<string, JsonValue>>;
  readonly children?: readonly LyraGenNode[];
  readonly text?: string;
  readonly slot?: string;
  /** Component property to local-state JSON Pointer. */
  readonly bindings?: Readonly<Record<string, string>>;
  /**
   * Component property read from local state: property to the JSON Pointer of a state path that a
   * binding in the same view owns (or a path inside it). The read value replaces `props[property]`
   * while it exists and satisfies the property schema; otherwise `props[property]` applies. Reads
   * never write state, and URL sinks cannot be read.
   */
  readonly reads?: Readonly<Record<string, string>>;
  /**
   * Component property shown from host-published live data (`lr-gen-view.liveData`): property to
   * a JSON Pointer into that data. The live value replaces `props[property]` while it exists and
   * satisfies the property schema; generated content can only choose what to display, never
   * publish or write live data. URL sinks cannot be live.
   */
  readonly liveReads?: Readonly<Record<string, string>>;
  /**
   * A host-declared catalog query this node displays. `params` are literal arguments and
   * `paramReads` map argument names to owned local-state pointers (filters, selection, time range),
   * so the query re-runs when they change. The node's `liveReads` then read from this query's
   * result instead of `lr-gen-view.liveData`. The host executes queries; generated content never does.
   */
  readonly dataQuery?: LyraGenDataQuery;
  /**
   * Repeat this node's single child (the item template) once per item of an array: `items` points into
   * host live data (or this node's `dataQuery` result) by default, or into owned local state with
   * `from: 'state'`; `key` points inside each item to a string or safe-integer identity. Rendered
   * items keep their elements and focus across updates and reorders; templates cannot bind state,
   * start actions, run queries or repeat. A value that is not a list, or live data that cannot be
   * read, shows no items, and `lr-gen-warning` reports it as `live.refused` unless it is
   * missing or `null`.
   */
  readonly repeat?: LyraGenRepeat;
  /** Inside a repeat template: a declared, non-URL property shown from the current item (pointer relative to the item; '' is the item). */
  readonly itemReads?: Readonly<Record<string, string>>;
  /** Show this node only while the condition holds; a hidden node keeps its element, identity and state. */
  readonly visible?: LyraGenCondition;
  /** Every condition must hold, otherwise a role with a `disabled` property is rendered disabled (for example a submit button). */
  readonly checks?: readonly LyraGenCondition[];
  /** Declared, non-URL properties computed by a host-registered pure function from referenced values; a failure keeps `props`. */
  readonly computes?: Readonly<Record<string, LyraGenComputation>>;
  /**
   * Per-node accessibility: `label` fills the role's own accessible-name property when the node does
   * not set it, `description` becomes `aria-description`, and on non-interactive roles `live` sets a
   * polite or off live region and `hidden` removes decorative content from the accessibility tree.
   * Validation drops `hidden` (warning `a11y.hidden-focus`) from a node that is or holds focusable content.
   */
  readonly a11y?: LyraGenNodeAccessibility;
  readonly action?: LyraGenActionBinding;
}
/** A value read from owned local state, host live data or the current repeat item. */
export interface LyraGenValueRef { readonly source: 'state' | 'live' | 'item'; readonly pointer: string }
export type LyraGenConditionOperator = 'truthy' | 'falsy' | 'equals' | 'notEquals' | 'in' | 'gt' | 'gte' | 'lt' | 'lte';
export interface LyraGenCondition extends LyraGenValueRef {
  readonly op: LyraGenConditionOperator;
  /** Compared literal; `in` takes an array of at most 64 literals. */
  readonly value?: JsonValue;
}
/** A literal computation argument: exactly one `value` member. */
export interface LyraGenLiteralArgument { readonly value: JsonValue }
export interface LyraGenComputation {
  /** Name of a function in the host registry (`lr-gen-view.functions`). */
  readonly fn: string;
  /**
   * One argument reference, a literal `{ value }`, or an array of up to 32 entries mixing references
   * and literals. An array reaches the function as one array in entry order; an unresolved reference
   * entry becomes `null`.
   */
  readonly arg: LyraGenValueRef | LyraGenLiteralArgument | readonly (LyraGenValueRef | LyraGenLiteralArgument)[];
  /** Displays a finite numeric result as localized text in the view's locale; other results pass unchanged. */
  readonly format?: LyraGenNumberFormat;
}
/**
 * The shared bounded number format of every numeric role, computation and `stat`: an
 * `Intl.NumberFormat` subset plus two clock styles. `currency` (ISO 4217) and `currencyDisplay`
 * belong only to the currency style and `unit`/`unitDisplay` to the unit style; `percent` expects a
 * ratio (0.25 shows 25%). `time` shows a fractional `unit` (hour by default; hour, minute or second)
 * as a locale clock time of day, and `duration` shows it as an elapsed span (unit millisecond to day)
 * styled by `unitDisplay`.
 */
export interface LyraGenNumberFormat {
  readonly style: 'decimal' | 'currency' | 'percent' | 'unit' | 'time' | 'duration';
  readonly currency?: string;
  readonly currencyDisplay?: 'symbol' | 'narrowSymbol' | 'code' | 'name';
  readonly unit?: 'percent' | 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year' | 'millisecond' | 'byte' | 'kilobyte' | 'megabyte' | 'gigabyte' | 'terabyte' | 'meter' | 'kilometer' | 'mile' | 'kilogram' | 'gram' | 'celsius' | 'fahrenheit' | 'liter';
  readonly unitDisplay?: 'short' | 'long' | 'narrow';
  /** 0 to 20. */
  readonly minimumFractionDigits?: number;
  /** 0 to 20; a value below `minimumFractionDigits` rises to it. */
  readonly maximumFractionDigits?: number;
  readonly notation?: 'standard' | 'compact';
  /** Time style only: 12-hour or 24-hour clock, otherwise the locale's own. */
  readonly hourCycle?: 'h12' | 'h23';
}
export interface LyraGenNodeAccessibility {
  readonly label?: string;
  readonly description?: string;
  readonly live?: 'off' | 'polite';
  readonly hidden?: boolean;
}
export interface LyraGenRepeat {
  readonly items: string;
  readonly key: string;
  readonly from?: 'live' | 'state';
  /** At most this many items render (default and ceiling 200). */
  readonly max?: number;
}
export interface LyraGenDataQuery {
  readonly name: string;
  readonly params?: Readonly<Record<string, JsonValue>>;
  readonly paramReads?: Readonly<Record<string, string>>;
}
export interface LyraGenCatalogReference { readonly id: string; readonly version: string }
export interface LyraGenView {
  readonly version: '1';
  readonly catalog: LyraGenCatalogReference;
  readonly surfaceId: string;
  readonly revision: number;
  readonly root: LyraGenNode;
}

/** `'value'` (default) is a field the reader fills in; `'selection'` is a pick on a display role. */
export type LyraGenBindingKind = 'value' | 'selection';
export interface LyraGenBindingDefinition {
  readonly event: string;
  /** Property read from the control after its declared event. */
  readonly property: string;
  /**
   * `'selection'` marks an opt-in reader selection on a display role (a bar, row, cell, point or
   * category). Declaring it never makes the role a collecting field, and the role counts as
   * interactive only on nodes that bind it.
   */
  readonly kind?: LyraGenBindingKind;
  /**
   * Trusted adapter for an element that reports the reader's choice in its event instead of
   * writing `property` itself (a controlled selection). It receives the event and the current
   * bound value, and returns the next value, which is validated against the property schema like
   * any bound value. Returning `undefined` leaves state unchanged; a throw is reported and ignored.
   */
  readonly fromEvent?: (event: Event, current: JsonValue | undefined) => unknown;
}
export interface LyraGenAccessibleName {
  readonly required: boolean;
  readonly properties?: readonly string[];
  readonly text?: boolean;
  /**
   * Roles whose own accessible name may stand in for this node's: the requirement is also met when
   * the nearest ancestor of one of these roles is named (for example a titled `panel` around a chart).
   * `lr-gen-view` then fills the first `properties` entry from that ancestor's name unless the node
   * set its own. Static export still needs the node's own name.
   */
  readonly fromAncestor?: readonly string[];
}
/** Trusted collection intent, never inferred from generated labels. */
export type LyraGenFieldPurpose = 'general' | 'password' | 'one-time-code' | 'payment-card' | 'secret';
export interface LyraGenApprovedField {
  readonly surfaceId: string;
  /** The complete reviewed field node, including presentation, state paths and actions. */
  readonly node: LyraGenNode;
  readonly purpose: LyraGenFieldPurpose;
  readonly allowSensitive?: boolean;
}
export interface LyraGenFieldPolicy {
  /** Require an exact host-approved declaration for every collecting node. */
  readonly requireApprovedFields?: boolean;
  readonly approvedFields?: readonly LyraGenApprovedField[];
}
export interface LyraGenUrlPolicy {
  /** Exact canonical HTTPS origins; no wildcard, relative URL or inherited origin authority. */
  readonly origins: readonly string[];
}
export interface LyraGenUrlSink extends LyraGenUrlPolicy {
  /** Direct navigation is intentionally outside the declarative property profile. */
  readonly kind: 'media';
  /**
   * Exact host-reviewed URLs accepted verbatim in addition to `origins`: canonical HTTPS URLs or
   * same-origin paths (one leading `/`). A sink with `urls` may be a `hostProperties` entry that only
   * `prepareProperties` supplies, and then `origins` may be empty.
   */
  readonly urls?: readonly string[];
}

/** A role's rule that several datasets keep their legend; see `LyraGenComponent.seriesKey`. */
export interface LyraGenSeriesKey {
  readonly property: string;
  readonly keep: boolean;
  readonly collection: string;
}

export interface LyraGenComponent {
  /** Trusted custom-element or structural tag, never supplied by generated content. */
  readonly tag: string;
  readonly properties: Readonly<Record<string, LyraGenSchema>>;
  readonly required?: readonly string[];
  /**
   * Host-owned default property values, applied under the node's `props` before bindings, reads and
   * `prepareProperties` (the node wins), so a prop the model omits still reaches the element. Each
   * key is a declared property and each value satisfies its schema. A default also appears as the
   * property's `default` annotation in prompts and the JSON Schema unless it is listed in `hostOwned`.
   */
  readonly defaults?: Readonly<Record<string, JsonValue>>;
  /**
   * Keys of `defaults` the host owns outright: the value always wins over the node's own, and the
   * property is left out of prompts, `describeCatalogRole()` and the exported JSON Schema so it costs
   * no tokens. Stored views that still set one keep validating. A hostOwned property must not be
   * required or bound.
   */
  readonly hostOwned?: readonly string[];
  /**
   * Declared properties that carry host runtime state rather than authored content, such as a
   * loading flag, a failed-load message or a server validation error. They have no fixed value (unlike
   * `hostOwned`), so the host or live data sets them while the view runs. They are left out of
   * `buildCatalogPrompt()`, `buildRefinementPrompt()`, `describeCatalogRole()`,
   * `exportCatalogArtifact()` and the exported JSON Schemas (including provider tools) unless those
   * are called with `includeHostState: true`, so a model is never invited to author them. Validation
   * is unchanged: stored views and hosts that set them keep validating. Each name is a declared
   * property that is not required, bound or `hostOwned`.
   */
  readonly hostState?: readonly string[];
  /**
   * Declared properties whose value the element only shows as data, such as the document of a JSON or
   * OpenAPI viewer. Keys of their open maps may then be named like a URL (`url`, `href`, `src`),
   * which is refused everywhere else. Name a property only when the element never loads, navigates to
   * or links a value because of its key. Each name is a declared property that is not bound, not a
   * URL sink and not named like a URL itself.
   */
  readonly displayData?: readonly string[];
  readonly slots?: readonly string[];
  /** Allowed child catalog types; true allows all types in the active catalog. */
  readonly children?: boolean | readonly string[];
  /**
   * The subset of the listed `children` roles that this component renders fine without. A subset
   * catalog may leave an optional child role out; it is then removed from the allowed children, so
   * generated content placing it under this parent is rejected. Every other listed child is required
   * and fails `subsetCatalog()` with `catalog.dependency` when unselected.
   */
  readonly optionalChildren?: readonly string[];
  /** Fewest and most children a node may have (non-negative integers, `min <= max`); needs `children`. Violations are `children.min` / `children.max` errors, shown in prompts and the JSON Schema. */
  readonly minChildren?: number;
  readonly maxChildren?: number;
  /**
   * Bounds on how many children of one role a node may have; each key is a role in `children`.
   * Violations are `children.role-min` / `children.role-max` errors.
   */
  readonly childLimits?: Readonly<Record<string, LyraGenChildLimit>>;
  readonly text?: boolean;
  readonly interactive?: boolean;
  /** Trusted intent for any role that accepts user input, even without state bindings. */
  readonly fieldPurpose?: LyraGenFieldPurpose;
  /** Reviewed URL sinks by top-level property; bindings to these properties are forbidden. */
  readonly urlSinks?: Readonly<Record<string, LyraGenUrlSink>>;
  readonly accessibleName?: LyraGenAccessibleName;
  /** Only these native/component events can initiate this node's declared action. */
  readonly events?: readonly string[];
  readonly bindings?: Readonly<Record<string, LyraGenBindingDefinition>>;
  /**
   * Trusted host adapter deriving an action payload from the event that initiated it (for example an
   * embedded app's tool request). Its result replaces the node's generated payload and is validated
   * against the action schema like any payload; returning `undefined` keeps the generated one, and a
   * throw denies the action.
   */
  readonly eventPayload?: (event: Event) => JsonValue | undefined;
  /**
   * Element properties only `prepareProperties` may supply, such as host callbacks or locale-bound
   * formatters. The view assigns them from the adapter's output, but they are never part of
   * `properties`: generated content cannot set or bind them, and `buildCatalogPrompt()`,
   * `exportCatalogArtifact()` and `exportCatalogJsonSchema()` omit them. Requires
   * `prepareProperties`. A name also declared in `properties` belongs to the host alone and leaves the
   * generated schema; required, bound and URL/navigation properties cannot be reserved this way.
   */
  readonly hostProperties?: readonly string[];
  /**
   * Names the element uses for properties the schema calls something else, such as
   * `{ selected: 'selectedKey' }`. Views, bindings, prompts and exported schemas keep the schema name;
   * the renderer and the static export read and write the element's. Each key is a generated or host
   * property. Each target is a plain, non-URL name that is no other property of the role.
   */
  readonly elementProperties?: Readonly<Record<string, string>>;
  /**
   * Trusted cross-field checks the bounded schema cannot express, such as a currency format that
   * needs a currency code or a region id the host declared. Runs during validation once the node's
   * properties satisfy their schemas, and again on the values a node renders; every problem is
   * reported as an isolatable `props.invalid` at the node's `props` path plus the problem's
   * `path`, so a repair or `recovery="isolate"` addresses exactly that node. Values this check
   * accepts must not make `prepareProperties` throw.
   */
  readonly validateProperties?: (props: Readonly<Record<string, JsonValue>>) => readonly LyraGenPropertyProblem[];
  /**
   * Trusted normalizer for stored views written against an earlier shape of this role, such as a
   * renamed property or a value a later release requires. It runs only through
   * `validateView(view, catalog, { legacy: true })`, before validation, on the stored node as plain
   * JSON, and returns the node in the current shape or `undefined` to keep it. The result must keep
   * the node's `id` and is then validated like any node, and each rewrite is reported as a
   * `node.legacy` warning. Models never see it: `buildCatalogPrompt()` and the exported schemas
   * describe only the current shape.
   */
  readonly legacy?: (node: JsonObject, context: LyraGenLegacyContext) => JsonObject | undefined;
  /**
   * For a role that plots several series: while `collection` (a property holding the datasets)
   * has more than one entry, `property` is kept at `keep` (`true` for a `with...` flag, `false`
   * for a `without...` flag), so readers can always tell the series apart. The renderer applies it
   * to every view, `validateView()` reports a `props.series-key` warning where it applies, and
   * `validateView(..., { normalize: true })` also repairs the value.
   */
  readonly seriesKey?: LyraGenSeriesKey;
  /**
   * Properties (generated or host-only) the renderer assigns when the node is created or their
   * authored value changes, then leaves to the control, so a reader's own change (for example a
   * clicked table sort or a closed alert) survives later renders of the view. They are assigned
   * together: when one authored value changes, all of them are applied again. Each name must be in
   * `properties` or `hostProperties`. Other properties are re-applied on every render, except the
   * value of a `bindings` property the node does not bind: once the reader changes it, it too stays
   * until its authored value changes or its form is reset.
   */
  readonly initialProperties?: readonly string[];
  /** Trusted host-only adaptation after JSON validation; never supplied by generated content. */
  readonly prepareProperties?: (props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string }) => Readonly<Record<string, unknown>>;
  readonly load?: () => Promise<unknown>;
  /**
   * Trusted block expansion. Called only after the node's own properties validate; returns the
   * primitive replacement node (same `id`, children ids derived as `<id>--<index>`), which is then
   * validated like any generated node.
   */
  readonly expand?: (node: LyraGenNode) => LyraGenNode;
  readonly minimumBlockSize?: string;
  readonly description?: string;
  readonly useWhen?: string;
  /**
   * One-line purpose (at most 120 characters, about 80 recommended) shown for this role when a
   * `buildCatalogPrompt({ fullRoles })` prompt lists it in its index tier as `role -- summary`.
   * Without it the index uses the first sentence of `useWhen` (or `description`), shortened at a
   * word boundary. Published roles carry one.
   */
  readonly summary?: string;
  /**
   * Group label (at most 32 characters, such as `Charts` or `Inputs`). Index-tier roles that share
   * a family are listed on one line, `Family: role, role (hint), ...`, instead of one line each.
   */
  readonly family?: string;
  /** A short gloss (at most 48 characters) after a non-obvious role name in a family index line. */
  readonly indexHint?: string;
  readonly examples?: readonly LyraGenNode[];
  readonly documentation?: string;
}
/** What a `LyraGenComponent.legacy` normalizer may consult besides the stored node. */
export interface LyraGenLegacyContext {
  /** The stored parent node, already normalized, for example a panel whose label can name its chart. */
  readonly parent?: JsonObject;
}
/** One cross-field property problem found by `LyraGenComponent.validateProperties`. */
export interface LyraGenPropertyProblem {
  /** JSON Pointer relative to the node's `props`, for example `/columns/0/format`; `''` is `props` itself. */
  readonly path: string;
  readonly message: string;
  /** A short repair instruction for a model, shown by `formatRepairMessage()`. */
  readonly hint?: string;
}
export interface LyraGenChildLimit { readonly min?: number; readonly max?: number }
export interface LyraGenActionDefinition {
  readonly payload: LyraGenSchema;
  /** Host-owned policy; generated documents cannot override it. */
  readonly confirm?: boolean;
  readonly description?: string;
}
/** A host data query generated content may name; the host's query provider executes it. */
export interface LyraGenQueryDefinition {
  /** Object schema every resolved argument set must satisfy before the host is asked to run it. */
  readonly params: LyraGenSchema;
  /** Optional schema the result must satisfy before nodes may display it. */
  readonly result?: LyraGenSchema;
  readonly description?: string;
}
export interface LyraGenCatalog extends LyraGenCatalogReference {
  readonly components: Readonly<Record<string, LyraGenComponent>>;
  readonly actions?: Readonly<Record<string, LyraGenActionDefinition>>;
  /** Host-allowlisted data queries; generated nodes reference them by name through `dataQuery`. */
  readonly queries?: Readonly<Record<string, LyraGenQueryDefinition>>;
  readonly fieldPolicy?: LyraGenFieldPolicy;
}
export interface LyraGenAction {
  readonly surfaceId: string;
  readonly nodeId: string;
  readonly revision: number;
  readonly name: string;
  readonly payload: JsonValue;
}
