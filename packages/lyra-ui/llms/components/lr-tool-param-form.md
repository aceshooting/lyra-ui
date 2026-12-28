<!-- GENERATED from llms/agent-tools/lr-tool-param-form.md -->

# `lr-tool-param-form`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tool-param-form.js';` (stable alias, registers tag)
- **Class** `LyraToolParamForm`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/tool-param-form/tool-param-form.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 14 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `label`: `--lr-form-control-required-content`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tool-param-form`

Set `.strings` on the host to override messages in its composed fields as well as its own controls.

Parameter inputs use the shared form-control sizing tokens. Validation messages update with the active locale or `.strings` override.

JSON Schema numeric editors use the effective locale for digit and decimal entry and apply finite `minimum` and `maximum` to the edited field. Integer bounds are rounded inward to the nearest admissible integer.

Its supported schema subset includes: `minLength`/`maxLength` (Unicode code points), bounded safe
ECMA-262 `pattern` regular expressions, `format: 'email' | 'uri' | 'date' | 'date-time'`, finite
inclusive `minimum`/`maximum`, `enumNames`, string `oneOf: [{ const, title }]`, bounded string-enum
multi-select arrays (`items: { type:'string', enum:[...] }` or `{ anyOf:[{ const,title }] }`),
repeatable `type:'array'` items (with add/remove rows and focus continuity), bounded nested
`type:'object'` fieldsets (with declared `properties` and `required`), and local `#/$defs/...` /
`#/definitions/...` `$ref` pointers (RFC 6901 unescaping, sibling annotation overrides, cycle-safe).
`minItems`/`maxItems` constrain array item counts; duplicate selections in choice arrays are invalid.
Malformed constraints, invalid/cyclic `$ref` pointers, or depth/size limit overflows fail closed even
on absent optional fields. Defaults populate all supported shapes, including nested objects. Open-ended
`type:'object'` without `properties`, arbitrary combinators, external `$ref` URIs, and schema-valued
`additionalProperties` remain outside its scope. `lr-agent-question` keeps the flat elicitation subset
and rejects unknown keywords before rendering.

Renders one form control per top-level property of a JSON Schema object, for ad hoc tool invocation or
approval-editing UIs (e.g. "the agent wants to call `create_event(title, attendees, allDay)` — let the
user tweak the arguments before running it"). First-party invention (no Web Awesome equivalent).
With no host name, the `base` part is the accessible `role="group"`; a native external `<label for>`
can name the form-associated host. A non-empty host `aria-label` is forwarded onto the `base`
`role="group"` so the fieldset group carries the author's name. The individual generated fields
keep their own purpose-specific names in every case.

Choosing Boolean Unset keeps an explicit `undefined` value when a schema default exists; deleting
that key or replacing the value with an absent key restores default materialization. Without a
schema default, Unset removes the key.

**Supported schema subset:** an object whose properties use string, number, integer, boolean,
bounded arrays of string-enum choices, repeatable `type: 'array'` items, bounded nested
`type: 'object'` fieldsets (with declared `properties`), or local `#/$defs/...` /
`#/definitions/...` `$ref` pointers. String fields support `enum`/`enumNames`, titled `oneOf`
choices, Unicode `minLength`/`maxLength`, safe ECMA-262 `pattern`, and `email`, `uri`, `date`, or
`date-time` formats; numeric fields support finite inclusive `minimum`/`maximum`; choice arrays
support `items.enum` or titled `items.anyOf` plus `minItems`/`maxItems`; repeatable arrays render
per-item controls with Add/Remove buttons, `minItems`/`maxItems` bounds, and focus continuity.
`required`, primitive `const`, and `title`/`description`/`default` annotations are supported at root
and nested object levels. Free-form string inputs may forward native `autocomplete`, `spellcheck`,
`autocapitalize`, `autoCorrect`, `inputMode`, and `enterKeyHint` hints. Open-ended `type: 'object'`
without `properties`, arbitrary type unions/`allOf`, external `$ref` URIs, and schema-valued
`additionalProperties` are not interpreted. An unsupported property type renders a visible fallback
and makes the form invalid instead of being silently accepted. Schemas are bounded to 100 fields per
object, 200 cumulative fields across nested groups, depth 6, and 500 choices per field; exceeding a
ceiling or encountering a cyclic/invalid `$ref` fails the form closed with a localized form-wide
error. A `value` that exceeds 50,000 entries once the defaults are filled in is not shortened: the
form reports a form-wide error and submits nothing. A null, array, or other malformed property definition is a schema-shape error, never
misreported as a value-serialization failure.

**Exported types:**

- `ToolParamFormPropertyType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object'` —
  the supported leaf, array, and nested-object property types
- `ToolParamFormPrimitive = string | number | boolean` — values accepted by the supported `const`
- `ToolParamStringFormat = 'email' | 'uri' | 'date' | 'date-time'` — the supported string formats.
- `ToolParamEnumOption` and `ToolParamEnumItems` — titled string constants for a single-select
  `oneOf` or array `items.anyOf`, and the supported string-enum array item shape, respectively.
- `ToolParamFormProperty { readonly type?: ToolParamFormPropertyType; readonly $ref?: string;
  readonly enum?: readonly string[]; readonly enumNames?: readonly string[];
  readonly oneOf?: readonly ToolParamEnumOption[];
  readonly items?: ToolParamEnumItems | ToolParamFormProperty;
  readonly properties?: Readonly<Record<string, ToolParamFormProperty>>;
  readonly required?: readonly string[];
  readonly minLength?: number; readonly maxLength?: number; readonly pattern?: string;
  readonly format?: ToolParamStringFormat; readonly minimum?: number; readonly maximum?: number;
  readonly minItems?: number; readonly maxItems?: number; readonly description?: string;
  readonly title?: string; readonly default?: unknown; readonly const?: ToolParamFormPrimitive;
  readonly autocomplete?: string; readonly spellcheck?: boolean; readonly autocapitalize?: string;
  readonly autoCorrect?: string; readonly inputMode?: string; readonly enterKeyHint?: string }` —
  one `schema.properties` entry. `enum`/`enumNames` describe string select options; `oneOf` uses
  titled constants; array `items` renders either a multi-select (`enum`/`anyOf`) or repeatable item
  rows; nested `object` properties render grouped `<fieldset>` sections; `$ref` resolves local
  `#/$defs/...` or `#/definitions/...` entries with sibling overrides. `const` enforces one exact
  primitive value. `title` is the display label, `description` helper text, and `default` pre-fills
  a field when `value` has no corresponding key. String length limits count Unicode code points;
  patterns, formats, and inclusive numeric/item-count bounds are validated. `const` locks string
  (non-enum), number, and integer controls to its value, taking precedence over `default`; for
  boolean and enum selects it is validated after the field is touched. For free-form text inputs,
  the native editing hints are forwarded when supplied; `spellcheck` defaults to `true`.
- `FlatToolParamSchema { readonly type: 'object'; readonly $schema?: string; readonly properties:
  Readonly<Record<string, ToolParamFormProperty>>; readonly required?: readonly string[];
  readonly $defs?: Readonly<Record<string, ToolParamFormProperty>>;
  readonly definitions?: Readonly<Record<string, ToolParamFormProperty>> }` — the supported schema
  shape this component renders; `$schema` identifies a dialect without expanding the keyword subset.
- `ToolParamFormValue = Readonly<Record<string, unknown>>` — the clone-owned argument model.

**Properties:**

- `schema: FlatToolParamSchema = { type: 'object', properties: {} }` (attribute: false) — a
  detached, deeply frozen assignment snapshot, capped at 100 fields and required keys and 500 enum
  choices per field. Exceeding a cap keeps the bounded prefix but fails validation closed. Create
  and reassign a new schema after changes; mutating the caller's prior object has no effect. A
  structurally different schema starts a fresh form (visited fields and revealed errors clear, so a
  same-named field stays quiet until touched); an identical rebuilt object keeps them.
- `value: ToolParamFormValue = {}` (attribute: false) — a detached, deeply frozen assignment
  snapshot, capped at 10,000 entries per array/plain record, 50,000 total nodes, and 16 nested
  levels. Unsafe or oversized assignments fail serialization closed. Create and reassign a new
  value after changes; mutating the caller's prior object has no effect. It represents exactly
  what the consumer last assigned. A new object that leaves a number field's value unchanged (such
  as writing `lr-input`'s `detail.value` back) keeps the partial or unparseable text being typed
  there. A changed value for that field replaces it, including a schema `default` that applies
  because the new object omits the key, and so does an object that cannot be retained. Every control
  shows the assigned value, even when it is assigned from an `lr-input` listener to reject the edit.
  A field with no entry in `value` but a schema `default` _displays_ (and is _emitted_, via
  `lr-input`) as that default, but the `value` property itself is left alone until the user actually
  edits that field. JSON Schema ordinarily treats `default` as an annotation; this renderer
  deliberately materializes it before validation/submission, so a valid default can satisfy
  `required`. A `const` on a `'string'` (non-enum) or `'number'`/`'integer'` field takes priority
  over `default` for this same materialization, and additionally renders that field's control
  `readonly` so the locked value is visible and submitted but not editable.
- `name: string = ''` — submission key for optional native `<form>` participation
- A form reset restores the `value` of the first render. Requiredness comes per property from
  `schema.required`; the form has no `defaultValue` or `required` of its own.
- `disabled: boolean = false` (reflected)
- `customError: string | null = null` (attribute `custom-error`) — reflected consumer validation
  message
- `form: HTMLFormElement | null = null` — browser-resolved owner (and an assignable external owner);
  readonly `labels: NodeList`, `validity: ValidityState`, `validationMessage: string`,
  `willValidate: boolean`, and `effectiveDisabled: boolean` expose the native FACE state

**Getters:**

- `effectiveValue: ToolParamFormValue` — a detached, deeply frozen `value` snapshot with every
  property missing from it filled in
  from `schema`'s own `const` (when present on a non-enum string, number or integer field) or `default`; this is what actually renders and what
  `lr-input`'s detail carries.
  A key the user has explicitly cleared (a real own property set to `undefined`) stays cleared rather
  than snapping back to its `const`/default — only a key genuinely absent from `value` falls back.
- `errors: Readonly<Record<string, string>>` — a frozen effective validation-error snapshot.
  Top-level fields keep their literal names. Nested fields use paths such as `address.street`
  and `lines[0].qty`. When several paths read alike, the first one in schema order among those
  with the fewest segments keeps the key. Each other path uses the JSON text of its segments.
  If a literal name or another dotted or indexed path already uses that text, the form adds
  leading `#` characters until the key is free. For example, with literal fields `a.b` and
  `["a","b"]`, the nested field `b` under `a` uses `#["a","b"]`.
  A schema-wide error, serialization error or consumer custom-validity message uses `base`,
  the whole-control part. The snapshot is independent of which fields have been visited.
- `formError: string` — a schema-wide/JSON-serialization error that has no honest field key; empty
  when the current effective value is safe to submit.

**Methods:**

- `getForm(): HTMLFormElement | null` — returns the browser-resolved owning form.
- `checkValidity(): boolean` — synchronously updates `ElementInternals` from the current assigned
  snapshots and returns validity without revealing inline errors.
- `reportValidity(): boolean` — performs the same synchronization, reveals all current field/root
  errors, focuses the first invalid generated field when one exists, and delegates to native
  `ElementInternals.reportValidity()`. If `required` contains an unmet key absent from
  `properties`, there is no generated control to focus, so a localized, programmatically focusable
  root error names that dangling key instead.
- `setCustomValidity(message: string): void` — the standard channel for a rejection the schema
  cannot express ("the tool rejected these arguments"). A non-empty `message` raises `customError`
  and becomes `validationMessage`, so the form fails `checkValidity()`, blocks submission, and
  matches `:state(invalid)`; `''` clears it. A disabled form matches `:state(disabled)`. Two independent layers: this control already raises
  `customError` intrinsically for a malformed schema or an unsupported field type, and
  `setCustomValidity('')` clears only the consumer's layer — a still-malformed schema stays invalid
  with its own message restored, and clearing never forces a form with an unmet `required` property
  valid. The consumer's error survives every intrinsic recomputation in between (each field edit
  re-runs the validity sync) and a `form.reset()`, matching a native control. The message is
  whole-control state exposed as `errors.base`; it is caller-supplied content and is used verbatim,
  never localized.
- `resetValidity(): void` — clears only the consumer custom error and recomputes intrinsic schema/value validity.
- `click(): void` — forwards a host click to the first generated field's control, so the form
  behaves like a single control under both a `<label>`-driven and a programmatic click; a no-op
  while `disabled`.
- `focus(options?: FocusOptions): void` — moves focus to the first generated field's control,
  mirroring `click()`; a no-op while `disabled`.
- `blur(): void` — blurs whichever generated field currently holds focus.

**Events:** `lr-input` (deeply frozen `detail: { value: ToolParamFormValue }` — the full detached
current value snapshot, every property with defaults resolved, not just the field that changed),
`lr-validity-change` (deeply frozen
`detail: { valid: boolean; errors: Readonly<Record<string, string>> }` — deduplicated on
effective native validity, including consumer custom errors and own/fieldset validation barring;
fired once up front at connect time and after every effective change; serialization-only failures
publish their root message as `errors.base` and `formError`), `lr-change` (same deeply frozen
`detail: { value: ToolParamFormValue }` on committed field changes), native `input`/`change`
re-dispatches, and no-detail `focus`/`blur` events for generated text inputs. The composed
`<lr-select>` and `<lr-number-input>` controls already bubble their own focus/blur bridges through the host.
Nested control events (`lr-show`/`lr-after-show`/`lr-hide`/`lr-after-hide`, and option mutation) are
contained at the form boundary; consumers receive the form-level `lr-input`/`lr-change` contract.
`lr-invalid` (no detail) is the bubbling/composed, cancelable alias emitted when the complete
parameter form fails a native validity check; preventing it also prevents the native `invalid`
event's default validation UI.

`lr-tool-param-form` publishes native `input` and typed `lr-input` after live field edits, followed
by native `change` and typed `lr-change` when an edit commits. Discrete choices publish both pairs.
The typed events contain the complete effective `{ value }` snapshot, including schema defaults;
child value events remain contained. Programmatic value changes and form reset remain silent.

**Slots:** none.

**The required marker.** A field whose key is listed in `schema.required` marks its `[part="label"]`
with the library's shared required marker — the same `::after` rule and the same three properties
every labelled control in the library uses (`--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset`), so retuning or
suppressing the marker application-wide reaches this form's fields
too (see `llms/shared/forms-and-accessibility.md` → "The required-field marker"). Requiredness here is **per field**, not per host:
the host carries no `required` attribute, so the marker keys off a `data-required` attribute the
component sets on each `[part="field"]` wrapper. That attribute is component-owned bookkeeping —
never write it, and note that `::part(field)[data-required]` is invalid CSS (an attribute selector
cannot follow `::part()`), so it is not a selector hook you can use from outside. Enum and boolean
fields render as `<lr-select>` controls (number fields as `<lr-number-input>`) with their own
label, hint and error, so `description`/`error` parts belong to text fields and the form. A choice
error lists the displayed labels of up to 10 single-choice options, else a short invalid-selection
message. Required fields set the nested control’s `required` property, which paints its marker and
exposes `aria-required="true"` on the inner control. Use the aggregate form’s `checkValidity()` to
validate JSON Schema property presence. A blank field title falls back to its property key.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base` (the aggregate `role="group"`), `field`, `label`, `control`, `description`,
`error`, `unsupported`, `empty`, `group` (nested object `<fieldset>`), `array` (repeatable array
`<fieldset>`), `array-item` (one repeatable row), `array-add` (append-row button), `array-remove`
(remove-row button).
`control` is the native `<input>` for a `'string'` (non-enum) field or the composed `<lr-number-input>`
for a `'number'`/`'integer'` field — one shared part name across both text and number inputs, and
deliberately _not_ present on the `'boolean'`/enum (`<lr-select>`), or unsupported-type fallback
branches, which are composed components with their own part surfaces rather than raw natives. It is
purely an additive external theming hook: the internal `.control` class the stylesheet targets is unchanged.

**Themeable custom properties:** `--lr-tool-param-form-invalid-border-color` (default
`var(--lr-color-danger)`) — border color of an invalid generated native text input (number fields
inherit `--lr-input-*` / `--lr-color-danger` through `<lr-number-input>`).
This component-scoped indirection retints invalid borders without changing error text, required
markers, or other danger-coloured surfaces. Shared tokens remain available for the rest of the
form: `--lr-space-l/-xs/-s`, `--lr-color-border`, `--lr-radius`, `--lr-color-surface`,
`--lr-color-danger`, `--lr-color-text-quiet`, `--lr-focus-ring-width/-color/-offset`,
`--lr-opacity-disabled`.

**Optional peer deps:** none — internally renders `<lr-select>`, `<lr-option>`, and `<lr-number-input>`,
all part of this package. They register when a schema first needs them, so import their own entries if
your markup uses them too. In Node they register with the form.

```html
<lr-tool-param-form></lr-tool-param-form>
<script type="module">
  const form = document.querySelector("lr-tool-param-form");
  form.schema = {
    type: "object",
    properties: {
      title: { type: "string", title: "Title" },
      attendees: { type: "string", enum: ["team", "everyone"], default: "team" },
      allDay: { type: "boolean", title: "All day" },
    },
    required: ["title"],
  };
  form.value = draftArgs;
  form.addEventListener("lr-input", (e) => (draftArgs = e.detail.value));
  form.addEventListener("lr-validity-change", (e) => (formIsValid = e.detail.valid));
</script>
```

This component owns no Submit/Cancel/Approve chrome — a consumer composes it inside their own dialog
(e.g. `<lr-tool-approval-dialog>`) and reads `.value`/`.errors`/`checkValidity()` (or calls
`reportValidity()` right before acting). Fields render in `Object.keys(schema.properties)` order
(insertion order). A `'string'` property with a non-empty `enum` renders as a `<lr-select>` of
`<lr-option>`s; a plain `'string'` renders a text `<input>`; `'number'`/`'integer'` render a localized
`<lr-number-input>` (`step="1"` for integer, `step="any"` for number); `'boolean'` renders a
tri-state `<lr-select>` with localized Unset/True/False choices. This preserves the semantic
difference between an absent optional property and an explicit `false`. Enum and boolean
descriptions/errors flow through `<lr-select>`'s `.hint`/`.errorText` control chrome. The outer
component owns JSON Schema validity: `required` means an own property is present, so `''`, `0`, and
`false` are valid present values. Use `{ type: 'boolean', const: true }` together with `required`
for a must-confirm field. The outer validator enforces both presence and the exact `true` value.

Visible field and root validation errors remain ordinary descriptive text. When user interaction or
`reportValidity()` makes one or more new errors visible, their distinct messages are coalesced into
one addition to the shared assertive light-DOM announcement sink. Initial and reconnect renders
establish a silent baseline, so pre-existing validation state is not replayed.

Optional native `<form>` participation is implemented via `ElementInternals` attached directly in the
constructor (`static formAssociated = true`) rather than a string-value mixin, since this component's
value is a whole object: the value present at the first render is captured as the native default, and
`formResetCallback()` restores a fresh clone of that default while clearing touched/interaction state.
Consumer-set custom validity remains in force until explicitly cleared, matching native controls. The
`formDisabledCallback(disabled)` tracks inherited fieldset state separately from the author-owned
`disabled` property. JSON serialization is guarded: circular values, `BigInt`, throwing getters/`toJSON`, and
non-finite numbers cannot escape from an assignment or leave stale form data; the form entry is
temporarily removed and `formError`/custom validity are set until a serializable value replaces it.
This is layered on top of the primary `value` + `lr-input`/`lr-validity-change` contract.
The same safe serialized object is used as session-history/autofill state. Restoration accepts only
a JSON object, falls back to `{}` for malformed/non-object state, and does not emit `lr-input`.

**Known gotchas:**

- a schema property whose `type` isn't `'string'`/`'number'`/`'integer'`/`'boolean'`/`'array'`, or `'object'` with
  its own `properties`, renders an inline
  "Unsupported field type" message exposed as `[part="unsupported"]` and fails closed with custom
  validity instead of throwing or being silently dropped.
- inline per-field errors only render once a field has been visited (`focusout`) at least once, or
  after an explicit `reportValidity()` call — `checkValidity()` alone never reveals them, matching
  every other form control in this library (`<lr-select>`/`<lr-combobox>`/`<lr-model-select>`
  all avoid flashing red before the user has touched anything).
- a key listed in `required` but absent from the `properties` beside it, at the root, in a nested
  object or in a row, still fails closed. Because
  no field exists for that dangling reference, `reportValidity()` renders and focuses a localized
  root error naming the key's path rather than leaving an invisible, unreachable validity failure.
- `effectiveValue` distinguishes "key absent from `value`" (falls back to `default`) from "key present
  but `undefined`" (stays cleared and counts as absent for `required`) via `hasOwnProperty`, not an
  `=== undefined` fallback check.
- additional value keys are retained and submitted (matching JSON Schema's default open-object
  behavior), but schema-valued/false `additionalProperties` is outside this renderer's subset.
- `value` and `schema` are detached, deeply frozen assignment-time snapshots. Reassign either
  property after changing caller-owned input; direct in-place mutation cannot alter the component,
  and neither its own `checkValidity()`/`reportValidity()` nor native form validation resnapshots the
  original object. Re-assigning the same object is not a change (a parent re-render keeps the user's
  edits); assign a new object to discard them.
- `lr-validity-change` fires once immediately at connect time even before any user interaction, so a
  form with an unmet required field announces `valid: false` on mount, not only after the first edit.

---

**Pointer-state tokens:** `--lr-tool-param-form-control-hover-border-color` (default `var(--lr-color-brand)`).
