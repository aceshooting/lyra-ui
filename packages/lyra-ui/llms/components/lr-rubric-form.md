<!-- GENERATED from llms/forms/lr-rubric-form.md -->

# `lr-rubric-form`

- **Import** `import '@aceshooting/lyra-ui/components/lr-rubric-form.js';` (stable alias, registers tag)
- **Class** `LyraRubricForm`, unregistered from `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 24 parts, 25 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-rubric-form`

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

A configurable annotation rubric (LangSmith annotation-queue style): score, category, and
freeform-comment keys with a submit-and-next flow for working through an eval queue. Each
`RubricKey.type` routes to an existing sibling control: `score` renders `<lr-segmented>` or
`<lr-slider>`; `category` renders `<lr-select>` or `<lr-checkbox-group>` (`multiple`); `comment`
renders `<lr-textarea>`. Importing the element registers the score and comment controls; the
select and checkbox controls register when a category key first renders, and `updateComplete`
waits for them, so a score-and-comment rubric never downloads them. The `base` part is an accessible `role="group"`: aggregate label, hint,
and error chrome is linked to that same-shadow role. A host `aria-label` wins by attribute presence
(including an explicitly empty value), while each key retains its field-level name.
Both score branches format visible numeric labels with the effective locale (including non-Latin
digits); segmented item values and submitted rubric values remain stable raw numbers/strings.
A multi-point score renders segmented only when its bounds are safe integers; bounds past
`Number.MAX_SAFE_INTEGER` render the slider, since neighbouring scores would collide. A disabled rubric disables the segmented group itself, so its `role="radiogroup"`
reports `aria-disabled="true"`.

Host `aria-describedby` references resolve in the host's root and precede local hint/error guidance
on that aggregate group. Target replacement, removal, reinsertion, reconnection and document
adoption keep the relationship current. Aggregate guidance is not copied to every child field; each
retains its own description/error ownership. Removing `label` or `hint` removes the copy; the
property then reads `''`.

Assigning the same `value` object again after a user edit changes nothing; assign a new object to
replace the answers. Replacing `value` after a multiple-category user edit reconciles the actual checkbox checked states,
group value and submitted JSON, including when replacement happens in the same task. These parent
writes use live child state, leave child reset-default/dirty semantics intact, and emit no user-edit
events.
When replacing `keys` together with `value` or `defaultValue`, the form applies the replacement
schema regardless of the order of the bindings.

**Properties:** `keys: readonly RubricKey[] = []` (attribute: false), where the exported immutable
discriminated union is `ScoreRubricKey | CategoryRubricKey | CommentRubricKey`. Keys use nonblank
first-wins identity and retained valid spelling is not rewritten. Shared fields are
`key`, `label?`, `description?`, and `required?`; only scores expose `min?`/`max?`/`step?`, only
categories expose readonly `RubricKeyOption[]` plus `multiple?`, and only comments expose
`placeholder?`. Each `RubricKeyOption` also accepts an optional `icon?: unknown` -- a decorative
leading visual rendered into `<lr-option>`'s `start` slot in the single-select branch, or inline
before the label in the multiple-select `<lr-checkbox>` branch, inert and `aria-hidden` either way,
matching `LyraFilterBarOption.icon`. Runtime schema normalization retains the first occurrence of each nonempty key and
rejects malformed rows. At most the first 500 valid keys are admitted (from the first 10,000 source
positions): `keys` reads back that admitted schema, values for discarded fields are dropped like any
undeclared field, and a localized `limit` notice follows the fields. `value: RubricValue = {}` is a defensive readonly snapshot and
`defaultValue: RubricValue = {}` is its explicit form-reset baseline (both attribute: false).
`itemId: string = ''`
(attribute `item-id`, reflected; an empty id and an empty `name` leave no attribute),
`hasNext: boolean = false` (attribute `has-next`, reflected), `skippable:
boolean = false`, aggregate `label: string = ''`, `labelDisplay: 'visible' | 'hidden' = 'visible'`
(attribute `label-display`, reflected), `labelPlacement: 'top' | 'start' = 'top'` (attribute
`label-placement`, reflected), `hint: string = ''`, `errorText: string = ''` (attribute
`error-text`), SSR presence hints `withLabel: boolean = false` / `withHint: boolean = false`
(attributes `with-label` / `with-hint`), and the shared form properties `name` and `disabled`.
`errors: Readonly<Record<string, string>>` is a frozen effective validation-message snapshot:
intrinsic messages use their rubric key and a consumer-owned whole-form rejection uses `base`.
Intrinsic messages, `validationMessage` and the rendered field errors follow `locale`/`lang`,
registered catalog and `strings` changes.
`customError: string | null` reflects through `custom-error` for that rejection.

Every value path — direct writes, child edits, schema changes, state restoration, reset, events,
rendering, validity, and FormData — uses one canonical object. Finite scores clamp and snap to the
current range/step; a wide slider score without an explicit default records its rendered, snapped
midpoint in both `defaultValue` and the pristine live value, while segmented scores remain
unselected. Nonfinite scores are absent; categories retain only current option values (and their
available occurrence counts); comments must be strings; undeclared keys are dropped. This prevents
a rendered value, public readout, validity result, and submitted JSON from disagreeing.
`form.reset()` restores a fresh clone of `defaultValue`, clears touched/error-reveal state, and
preserves any consumer `setCustomValidity()` message. Changing `defaultValue` updates a pristine
live value but never overwrites a dirty edit.

**Slots:** `label` — aggregate rubric label before the fields; `hint` — aggregate supporting text;
`error` — aggregate validation content; `actions` —
extra host controls rendered in the footer beside Submit/Skip.

**Rebinding:** re-binding the same `keys`, `value` or `defaultValue` object (every Lit parent render does) is ignored, so the reviewer's entries survive; assign a new object to replace the value.

**Events:** rubric-owned native `input` and `change` notifications precede their `lr-input`
and `lr-change` aliases. Both carry `{ value, previousValue }` snapshots of the aggregate form.
The native events carry no detail, so read the aggregate `event.target.value`.
`lr-validity-change` (frozen
`detail: { valid, errors }`, deduplicated on effective native validity including consumer custom
errors and own/fieldset validation barring), `lr-submit` (`detail: { value, itemId }`), and `lr-skip`
(`detail: { itemId }`, `skippable` only). `lr-invalid` (no detail) is the one bubbling/composed,
cancelable alias emitted when the complete rubric fails a native validity check; preventing it also
suppresses the native event's default validation UI.
Native and prefixed input/change events from the composed child controls are contained, as are their
relayed `focus` and `blur` events (use `focusin` and `focusout`), their
`lr-change-request` proposals, the category select's popup
`lr-show`/`lr-after-show`/`lr-hide`/`lr-after-hide` lifecycle and child `lr-invalid` events; consumers
above the rubric receive only the rubric-owned aggregate event shape. Ctrl/Cmd+Enter submits only
while the rubric is enabled and has fields, and is otherwise left to other listeners.

**Methods:** `getForm()` returns the owning form. `setCustomValidity(message)` sets or clears a
form-level error no per-key rule can
express ("this item was already annotated by someone else"): a non-empty message raises
`customError` and blocks submission, `''` restores the rubric's own computed validity — unanswered
required keys, and any key with an unsupported `type`, still hold it invalid. It is whole-control
state exposed as `errors.base`, rather than being attributed to one rubric key. It survives every
`value`/`keys` write and a form reset. When
`errorText` is empty, the current custom-validity message is rendered in the aggregate error region;
clearing it hides that region unless the `error` slot supplies other content. While the rubric is
barred from validation (own `disabled` or a disabled ancestor fieldset) it shows no custom-validity
message or field errors, `errors` is empty, and `reportValidity()` reveals nothing and does not count
as interaction. `reportValidity()` on a validating rubric always counts as interaction, so
`:state(user-valid)` and `:state(user-invalid)` follow for a valid rubric and for one held invalid
only by a custom error; a new `itemId` or a form reset makes it pristine again.
`resetValidity()` clears only the consumer custom error and recomputes intrinsic validity.
`click()` forwards to the active field (the same one a submit-and-next transition auto-focuses):
the first field that renders something focusable, skipping unsupported fields and an option-less
multiple category, and waiting for a newly rendered or still-registering control before focusing it
unless focus moved elsewhere, the rubric was disabled, moved or adopted, or a newer focus request
started meanwhile. The host therefore behaves like a single control under both
a `<label>`-driven and a programmatic click.
`focus(options?)` moves focus to that same active field, matching `click()`'s target; this is also
what lets the native `autofocus` attribute reach the rubric. Call `blur()` to release focus from
the currently focused editor.

**CSS parts:** `base` (the outer `role="group"` wrapper), `form-control` (aggregate chrome wrapper),
`aggregate-label` / `form-control-label`, `fields` / `form-control-input`, `aggregate-hint` /
`form-control-help-text` / `hint` (canonical form-control alias on the aggregate hint wrapper), `aggregate-error` / `form-control-error` / `error`, `field` (one key's wrapper),
`label`, `description`, `scale` (the
rendered score/category/comment control's wrapper), `error` (a field-level validation message, and the aggregate one: style that apart with a later `::part(aggregate-error)` rule),
`footer`, `submit`, `skip` (only rendered when `skippable`), `empty` (shown when `keys` has no
entries), `limit` (the notice shown when `keys` holds more than 500 valid fields), and `unsupported`
(the fallback note for a key whose `type` is outside the three supported ones). `load-error` and its
`load-retry` button appear when the code of the category controls cannot be loaded.

Field-level `error` content is ordinary visible validation text, not a shadow live region. Score
controls compose the current message into the semantic control's accessible name; category/comment
controls use their own same-shadow label/error plumbing. `reportValidity()` therefore reveals and
focuses the error once without an additional `role="alert"` announcement.

**The required marker.** Required score and unsupported fields own their visible label, so the
shared marker is rendered there. Required category and comment fields retain the marker from their
own `lr-select`/`lr-checkbox-group` or `lr-textarea` label instead; the rubric never adds a second
glyph. `--lr-form-control-required-content` (a quoted CSS `content` string; `''` suppresses it),
`--lr-form-control-required-color` (default `var(--lr-color-danger)`), and
`--lr-form-control-required-offset` (default `0`) retune the same marker across every required
field.

**Themeable custom properties:** Submit rest uses `--lr-rubric-form-submit-bg`,
`--lr-rubric-form-submit-border-color`, and `--lr-rubric-form-submit-color`; its hover and pressed
paint use `--lr-rubric-form-submit-hover-bg`, `--lr-rubric-form-submit-hover-border-color`,
`--lr-rubric-form-submit-active-bg`, and `--lr-rubric-form-submit-active-border-color`. Skip rest uses
`--lr-rubric-form-skip-bg`, `--lr-rubric-form-skip-border-color`, and
`--lr-rubric-form-skip-color`, with `--lr-rubric-form-skip-hover-bg` and
`--lr-rubric-form-skip-active-bg` for its pointer states. All preserve the existing shared-token
and color-mix treatments as fallbacks. Disabled actions still dim through `--lr-opacity-disabled`,
the same library-wide token every other disabled control reads.

Further custom properties:

- `--lr-form-control-height`: Single-line field height; a start-placed label aligns to the first line of the fields.
- `--lr-form-control-label-inline-size` (default `30%`): Label column width while `label-placement="start"`; `auto` sizes the column to the label text.
- `--lr-form-control-label-gap`: Space between the label and the fields (column gap in `start` placement, default `var(--lr-space-m)`; block gap above the fields in `top` placement or a collapsed start row, default `var(--lr-space-xs)`).
- `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`): Control width below which `label-placement="start"` returns the label above the fields.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
