<!-- GENERATED from llms/media/lr-file-input.md -->

# `lr-file-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-file-input.js';` (stable alias, registers tag)
- **Class** `LyraFileInput`, unregistered from `@aceshooting/lyra-ui/components/media/file-input/file-input.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 22 parts, 42 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `dropzone-icon`: `--lr-file-input-dropzone-icon-size`; `file`: `--lr-file-input-file-radius`, `--lr-file-input-file-bg`, `--lr-file-input-file-border-color`; `file-input`: `--lr-file-input-dropzone-padding`, `--lr-file-input-radius`, `--lr-file-input-compact-padding`, `--lr-file-input-accept-border-color`, `--lr-file-input-accept-bg`, `--lr-file-input-reject-border-color`, `--lr-file-input-reject-bg`; `file-thumbnail`: `--lr-file-input-thumbnail-size`; `form-control-label`: `--lr-form-control-required-content`; `remove-button`: `--lr-file-input-remove-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-file-input`

Image files in the first 50 selected rows receive thumbnail previews. Later rows use the file icon and keep their name, size and actions. At most the first 200 held files render as rows; `[part="file-more"]` gives the localized count of the rest, which stay in `files` and the form value.

The field label accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

A form-associated drag-drop + click-to-browse file dropzone. It stores and renders raw `File[]`;
no client-side CSV/XLSX/etc. parsing is performed (that's left entirely to the host).

Removing `label` or `hint` resets the property to `''`. Empty strings count as absent. Text chrome and
label/description associations disappear when
no corresponding slot or explicit presence hint remains, and a later value restores them. The
form label (`label`) and the dropzone instruction are independent surfaces: setting, clearing or
removing `label` never changes the dropzone text. Disabled file removal buttons,
including fieldset disablement, retain resting foreground and background under hover and press;
enabled buttons retain pointer feedback.

The auto-sized host includes the label, dropzone, selected files and visible feedback, including
inside intrinsic grid rows. A definite host height (such as an absolutely positioned full-area
drop target) gives the dropzone the remaining space after the other field content; leave enough
height for that content and the dropzone's minimum size.

The shared file-intake event detail and rejection types are available as type-only root exports.

`FileIntakeDetail {
  readonly files: readonly File[];
  readonly rejected: readonly FileIntakeRejected[];
  readonly remainingFiles: number | null;
  readonly remainingTotalSize: number | null;
}`

`FileIntakeRejected {
  readonly file: File;
  readonly reason: 'type' | 'count' | 'size' | 'directory' | 'read' | 'limit' | 'maxFiles' | 'maxTotalSize';
}`

**Properties:**

- `multiple: boolean = false` (reflected) — `multiple="false"` reads as false, like
  `lr-drop-zone` and `lr-attachment-trigger`; bare `multiple` opts into batches.
  The selection shrinks to the first file only when both `multiple` and `directory` are false.
  The change is silent. Await `updateComplete` before reading `files`.
- `disabled: boolean = false` (reflected)
- `files: File[] = []` — selected files; programmatic writes are event-silent and immediately
  synchronize rendering, validity, and form submission. Only genuine `File` entries among the first
  10,000 are kept; a non-array, or one whose entries cannot be read, selects no files. A selection that
  would hold more than 10,000 files rejects the rest with the reason `maxFiles`, unless `non-retaining`
  is set. A picker, drop or paste selection runs `validators` once, against the files it leaves behind
- `readonly fileCount: number` and `readonly dragging: boolean` — derived state. Assigning `files`
  updates the selected-file count. Drag events update `dragging`; an assignment to it is ignored.
- `name: string | null = null`, `required: boolean = false`, `form`, `labels`, `validity`,
  `validationMessage`, and `willValidate` — standard form-associated surface.
  The selection is `files`; there is no `value`, and a form reset empties it. One file submits as a
  `File`; `multiple` submits repeated entries under `name`
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message;
  a non-empty value blocks submission until cleared with `setCustomValidity('')` or
  `resetValidity()`
- `accept: string = ''` — a native-`accept`-style string (`.csv,.xlsx`, `text/csv`, `image/*`, or any
  comma-separated mix); now enforced on **both** the native picker dialog and the drag-drop path, see
  gotchas
- `capture: '' | 'user' | 'environment' = ''` — forwarded to the native file picker
- `allowedMimeTypes: readonly string[] = []` (attribute: false) — exact MIME-string allowlist
- `forbiddenMimeTypes: readonly string[] = []` (attribute: false) — exact MIME-string denylist,
  checked **before** (and taking precedence over) `allowedMimeTypes`. Both properties take frozen
  snapshots, retain valid string entries, and inspect at most 10,000 candidates per assignment;
  update them by assigning a new collection.
- `maxFileSize: number = 0` (attribute `max-file-size` — bytes; `0` disables the check)
- `maxFiles: number = 0` (attribute `max-files`) — largest total file count accepted, counting
  retained files (unless `nonRetaining`; a single-file input replaces its file, so it retains
  none) plus `heldFileCount` plus the current batch; `0` disables the check. An excess file in the batch is rejected with reason `'maxFiles'`, in the same
  `[part="rejection"]` shape as `maxFileSize`.
- `maxTotalSize: number = 0` (attribute `max-total-size`) — largest combined byte size accepted,
  summing retained files (unless `nonRetaining` or a single-file input) plus `heldTotalSize` plus
  the current batch; `0` disables the check. Same rejection-UI shape and fail-safe invalid-override behavior as
  `maxFileSize` (see gotchas).
- `heldFileCount: number = 0` (attribute `held-file-count`) — externally held file count added to
  the running count `maxFiles` evaluates against, in both retaining and `nonRetaining` modes — the
  numeric counterpart of `valuePresent`, for a cumulative cap (e.g. a server-backed upload limit)
  that spans separate picker sessions rather than resetting to what this control alone can see. `0`
  (the default) means "nothing held". A negative, `NaN`, or
  `Infinity` override is normalized to `0` via `finiteCount` rather than corrupting every later
  comparison or permanently blocking every future file.
- `heldTotalSize: number = 0` (attribute `held-total-size`) — externally held byte total added to
  the running size `maxTotalSize` evaluates against, in both retaining and `nonRetaining` modes.
  Same contract, default, and invalid-input normalization as `heldFileCount`.
- `nonRetaining: boolean = false` (reflected, attribute `non-retaining`) — opt-in mode where an
  accepted selection still fires `lr-files`/`input`/`change` but is never written to `files` or
  rendered as a built-in `[part="file"]` row. For a host that persists files elsewhere and renders
  its own list, so assigning `files` (even to reset it) never fights that host-owned rendering.
  `required` validity and the `blank` custom state then read `valuePresent` instead of
  `files.length`. Does not affect `formStateRestoreCallback()` or a direct `files` assignment, both
  of which still retain.
- `valuePresent: boolean = false` (reflected, attribute `value-present`) — external "a value is
  present" signal a `nonRetaining` host sets once it has taken ownership of the selected files, so
  `required` validity and the `blank` state reflect externally-held files. Ignored while
  `nonRetaining` is `false`.
- `directory: boolean = false` (reflected) — enables native directory selection where supported
- `withoutPaste: boolean = false` (reflected, attribute `without-paste`) — ignores files pasted
  into the dropzone, which are otherwise accepted.
- `label: string = ''` — form-control label, rendered in `form-control-label` and naming the dropzone
  button unless the host has a nonblank `aria-label`. It never replaces the dropzone
  instruction — customize that with the `dropzone` slot or the `fileInputDefaultLabel` string.
  Omitted, `''` and whitespace-only values render identically: no visible label, and the button is
  named by the localized instruction. `hint: string = ''`
  remains empty when omitted and can be supplied through the named slot as well
- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) —
  `'hidden'` removes the label visually while keeping it as the accessible name; hint, error and
  required semantics are unaffected
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected; an unsupported
  value or a removed attribute reads back as `top`) — `start` puts the
  label in an inline-start column beside the field, with the hint and error aligned under it, and
  collapses back above the field below `--lr-form-control-label-collapse-inline-size`; see the
  [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement). The selected-file list wraps under the field like the hint
- `errorText: string = ''` (attribute `error-text`) — plain-text owned validation feedback. When
  it is empty, a `customError` message is rendered when present; otherwise an intrinsic validation
  message appears after the control has been interacted with. Rich `error` slot content renders
  alongside `errorText` via the shared form-control hint/error chrome.
- `withLabel: boolean = false`, `withHint: boolean = false`, and `withError: boolean = false`
  (attributes `with-label`, `with-hint`, and `with-error`) — SSR slot-presence hints. Use
  `with-error` when the rich `error` slot is populated in initial declarative-shadow-DOM output,
  before hydration can observe the assigned light-DOM content.
- `size: LyraSize = 'm'` (reflected; an unsupported value or a removed attribute reads back as `m`,
  and a foreign token is repaired) — tier for the whole dropzone (see the custom properties
  below); `s` and the steps below it give a denser dropzone for constrained spaces (a toolbar, a
  table cell).
- `validators: LyraFileInputValidator[] = []` (attribute: false) — additional JavaScript
  constraints, run after the intrinsic `required` check. It implements the same contract as `lr-date-input`/`lr-combobox`:
  - a function `(files: File[], input: LyraFileInput) => void | boolean | string | ValidityStateFlags`
    — `undefined`/`true` passes, a string is the validation message (raising `customError`), `false`
    is a generic failure using the localized `valueInvalid` string, and a `ValidityStateFlags` object
    names the flags to raise;
  - an object with `validate(files, input)` returning the same shapes;
  - the mapped object-validator shape `{ observedAttributes?, checkValidity(input), message? }`,
    whose `checkValidity()` returns `{ isValid, invalidKeys, message }`. Unrecognized `invalidKeys`
    are dropped, and an empty mapped set synthesizes `customError`. The message falls back from the
    result's own `message` to the validator's static or function `message`, then to the localized
    default. Attributes listed in `observedAttributes` are watched on the host and revalidate live.
    Validators run in order and the first failure wins. A validator that throws fails closed with the
    localized generic message rather than escaping into the caller. Unreadable proxy-backed
    validator collections/results are contained too: a collection or result trap fails closed,
    returned validity flags are copied through the native flag vocabulary, and an unreadable
    `observedAttributes` list is skipped without rejecting the component's update. The public array
    remains the live mutable mirrored contract; each validation/observer pass takes only a transient
    iteration snapshot. `checkValidity()` and `reportValidity()` recompute at call time, so a
    validator that starts failing without any host property changing is still seen. Own or
    fieldset-cascaded `disabled` bars configured validators exactly as it bars the intrinsic
    constraint. Exported types:
    `LyraFileInputValidator`, `LyraFileInputValidatorResult`, `LyraFileInputObjectValidator`,
    `LyraFileInputObjectValidatorResult`.
- `validationTarget: HTMLElement | undefined` — the focusable base of the dropzone control after
  first render. Assign another shadow descendant to override where native constraint-validation UI
  is anchored; assign `undefined` to restore the default focusable base
- `acceptedMessage?: string` (attribute `accepted-message`) — live-region message after an
  accepted selection; `{count}` is replaced with the accepted count. Absence uses the localized
  plural `fileInputAccepted` default. Every explicit string,
  including empty and the former `'{count} file(s) added.'` English default, wins verbatim.
- `rejectedMessage?: string` (attribute `rejected-message`) — live-region message after rejected
  files; `{count}` is replaced with the rejected count. Absence uses the localized plural
  `fileInputRejected` default. Every explicit string, including empty
  and the former `'{count} file(s) rejected.'` English default, wins verbatim.
- `withoutAnnouncements: boolean = false` (reflected, attribute `without-announcements`) —
  suppresses both selection-outcome announcements (the polite accepted/rejected summary and the
  assertive rejection reasons), for an application that validates further and announces the
  outcome itself. The `lr-files` detail, the selected files, the `[part="status"]` text and the
  visible rejection list are unchanged, and the drag instruction is still announced.

**Methods:** `openPicker()` programmatically opens the native file dialog; `focus(options?)`,
`blur()`, and `click()` forward to the interactive dropzone. `relativePathOf(file)` returns a
file's `/`-separated path relative to its selection root, or `''` for a loose file: a file from a
dropped folder reports the path from the drop root, starting with the folder's own name
(`photos/2024/beach.jpg`), the same shape a `directory` picker selection carries in
`File.webkitRelativePath` (returned for any other file). It also accepts a test environment's
substitute `File` (happy-dom, jsdom) or another well-formed file-like object, reading only its
metadata. The `File` objects and the form value are never modified:

```js
input.addEventListener('lr-files', (event) => {
  for (const file of event.detail.files) upload(file, input.relativePathOf(file));
});
```

Standard FACE methods are
`getForm()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, and
`resetValidity()`; reset clears only consumer custom validity and restores current intrinsic
`required` validity.

Every completed selection announces its outcome, including consecutive selections of the same count.
The `fileInputAccepted` and `fileInputRejected` messages are plural messages (`one` / `other`
forms) selected with the numeric count.

**Events:** a user selection or removal emits native bubbling/composed `input`, `lr-input`,
native `change`, then `lr-change`; the typed pair carries `{ value: readonly File[] }` with a frozen
snapshot of the retained files. In `nonRetaining` mode, `value` contains the accepted batch. Each
`File` retains its identity. Programmatic `files` writes are silent. `lr-files` (`detail:
LyraFileInputFilesDetail`, with fresh frozen readonly `files` and `rejected` arrays and frozen
rejected-file records, plus `remainingFiles`/`remainingTotalSize` reporting the allowance still left
under `maxFiles`/`maxTotalSize` after this batch (`null` while that limit is unset), fired on both
drop and manual file-picker selection; immutable `File` objects retain identity) — typed as
`LyraFileInputFilesEvent`, so `event.target`/`event.currentTarget` are `LyraFileInput` without a
cast; `event.currentTarget` is `null` after an `await`. `LyraFileInputRejectedFile = { readonly file: File; readonly reason:
'type' | 'count' | 'size' | 'directory' | 'read' | 'limit' | 'maxFiles' | 'maxTotalSize' }`: `'type'`
from `accept`/`allowedMimeTypes`/`forbiddenMimeTypes`, `'count'` when a single-file input
(neither `multiple` nor `directory`) receives more than one file (in which case _all_ files are rejected, none
accepted), `'size'` from `maxFileSize`, `'maxFiles'`/`'maxTotalSize'` from the two aggregate limits,
`'directory'` for a dropped folder in single-file mode, `'read'` when a file/directory reader fails,
or `'limit'` when folder traversal exceeds its bounded entry budget. Read/limit failures reject the
complete selection atomically; lifecycle cancellation and supersession stay silent. `focus`/`blur`
fire when the semantic dropzone (the actual keyboard-focusable element, not the hidden native
`<input>`) gains/loses focus. `lr-invalid` is the bubbling/composed alias of native invalidity.

The first 20 rejections appear in `[part="rejection"]`. The localized `fileInputRejectionsMore`
message reports the remaining count, and `lr-files` carries every rejection. Each visible row names
the file and the reason via one of eight locale keys: `fileInputRejectedType` (default
`'{filename}: this file type is not accepted.'`), `fileInputRejectedSize` (default
`'{filename}: this file is too large.'`), `fileInputRejectedCount` (default `'{filename}: only one
file can be selected at a time.'`), `fileInputRejectedMaxFiles` (default `'{filename}: the maximum
number of files has been reached.'`), `fileInputRejectedMaxTotalSize` (default `'{filename}: adding
this file would exceed the total size limit.'`), and — for `'directory'` — the pre-existing
`fileInputFolderRejected` (default `'Folders are not accepted here.'`, reused verbatim, so it has no
`{filename}` placeholder). Terminal traversal failures use `fileInputRejectedRead` (default
`'{filename}: the file could not be read.'`) and `fileInputRejectedLimit` (default
`'{filename}: the folder contains too many entries.'`). The filename is interpolated as
caller-supplied data, never localized itself. The same per-reason text is announced assertively;
the region is cleared (and unrendered) as soon as a subsequent selection rejects nothing.

**Slots:** `dropzone` (with the default slot retained as its fallback) supplies custom dropzone
content; `label`, `hint`, and `error` supply form chrome. Slotted dropzone content does not name the
control. The semantic button and native file input use the first available name from the host's
nonblank `aria-label`, the form label (`label` or the `label` slot), or the localized dropzone
instruction. Slotted content is a sibling of
the button rather than nested inside it: links, buttons, inputs, and other interactive slotted
controls keep their own activation and do not also open the picker; clicking non-interactive custom
content still activates the dropzone.

**Form label vs. dropzone instruction.** The two are separate surfaces; pick one of these patterns:

- `label` plus the default instruction: `<lr-file-input label="Reference files">` shows the form
  label above the localized drop-or-browse text.
- `label` plus a custom instruction: add `<span slot="dropzone">Drop PDFs here or browse</span>`.
- App-wide or per-instance copy: override `fileInputDefaultLabel` through `registerLyraLocale()` or
  `.strings`.
- Icon-only: a slotted glyph plus a host `aria-label` (the `AccessibleNameOverride` story).

Custom slotted text without a `label` should carry a matching host `aria-label`, so the accessible
name contains the visible text. A component that renders `lr-file-input` inside its own shadow root
must slot that copy itself, because per-instance `.strings` does not cascade into nested components;
`lr-eval-dataset` is the in-library example.

The semantic button describes its rendered owned error and hint in that order. A supplied
`errorText` or `error` slot marks it `aria-invalid="true"`; a required intrinsic message appears
after interaction, while a custom validity message is immediately visible and survives native form
reset until `resetValidity()` or `setCustomValidity('')` clears it.

**CSS parts:** `file-input` (the native dropzone button, visually behind but semantically beside
the slotted content) and `form-control` (the complete form-control
frame), `form-control-label`, `hint`, `error`, `dropzone`, `dropzone-icon`, `dropzone-text`,
`input`, `file-list`, `file`, `file-more`, `file-thumbnail`, `file-image`, `file-icon`,
`file-details`, `file-name`, `file-size`, `remove-button`, `status` (a visually-hidden,
`aria-hidden` mirror of the drag accept/reject state and the aggregate accepted/rejected count),
`rejection` (a **visible** region, rendered only while a rejection exists, listing each
currently-rejected file next to a per-reason message — in addition to, never in place of, the
sr-only `status` mirror above)

**Both live regions moved out of the shadow root (public surface change).** Neither `status` nor
`rejection` carries a live-region role any more: `status` is an `aria-hidden` mirror, and
`rejection` is plain visible text. A live region inside a shadow root is not reliably announced
(JAWS with Firefox ignores one outright), so the announcements now go to the library's shared
**light-DOM** regions appended to the consumer's `<body>` and marked
`data-lr-live-region="polite"` / `data-lr-live-region="assertive"` — the drag/selection summary
politely, and a rejection assertively, so it still interrupts.

What this changes for you:

- **Nothing about what the visible text says or where it renders.** `[part="rejection"]`'s text is
  ordinary visible content and stays in the accessibility tree, so a user who reaches it reads it
  normally. Both parts remain the right styling hooks.
- **Read announcements from the shared light-DOM region** — query
  `[data-lr-live-region="assertive"]` or `[data-lr-live-region="polite"]` in the document rather
  than the styling parts.

Further CSS parts: `remove-button__button`: Web Awesome-named alias on the same remove button.

**CSS custom states:** `blank`, `dragging` and `disabled`, plus the shared validity states `required`,
`optional`, `valid`, `invalid`, `user-valid`, and `user-invalid`. As on every other form-associated
control, `valid`/`invalid` and `user-valid`/`user-invalid` stop matching entirely while the control
is barred from constraint validation (its own `disabled`, or an ancestor `<fieldset disabled>`),
matching native `:invalid`; `required`/`optional` keep publishing.

**The required marker.** With `required` set and a populated `label`, `[part="form-control-label"]`
paints the library's shared required marker — the same `::after` rule every labelled control in
the library uses, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. See `llms/shared/forms-and-accessibility.md` → "The required-field marker".

**Themeable custom properties:** `--lr-file-input-gap` (default `var(--lr-space-xs)`) — gap between
the dropzone's slotted children; `--lr-file-input-radius` (default `var(--lr-radius)`) — corner
radius of `[part='file-input']`. At `size="s"` or `size="small"`,
`--lr-file-input-compact-padding`, `--lr-file-input-compact-gap`, and
`--lr-file-input-compact-font-size` optionally override the padding, content gap, and instruction
font size. They take precedence over the corresponding dropzone padding/font and general gap
properties; when omitted, the ordinary small-size geometry stays unchanged. They do not affect
unset, medium, or other sizes. `--lr-file-input-font-size` (default
`var(--lr-form-control-font-size)`) controls the label and selected-filename text size.

`size` retunes the whole dropzone, not just its label: `--lr-file-input-dropzone-font-size`
(default `var(--lr-font-size-md-sm)`) for the instructional text,
`--lr-file-input-dropzone-icon-size` (default `var(--lr-font-size-xl)`) for `[part='dropzone-icon']`,
`--lr-file-input-dropzone-padding` (default `var(--lr-space-l)`) for the dropzone's own padding, and
`--lr-file-input-detail-font-size` (default `var(--lr-font-size-sm)`) for the secondary text (hint,
validation error, each file's formatted size). Each documented default is the `m`/`medium` tier, and
each is re-declared per `size` tier — so an unset or default-size control keeps those defaults,
while `size="xl"` scales the dropzone coherently instead of enlarging the label alone. The drag accept/reject
highlight on `[part='file-input'][data-drag-state='accept'|'reject']` is independently overridable too:
`--lr-file-input-accept-border-color` (default `var(--lr-color-success)`) and
`--lr-file-input-accept-bg` (default `color-mix(in srgb, var(--lr-color-success) 8%, transparent)`)
for the drag-accept state; `--lr-file-input-reject-border-color` (default `var(--lr-color-danger)`)
and `--lr-file-input-reject-bg` (default `color-mix(in srgb, var(--lr-color-danger) 8%,
transparent)`) for drag-reject. All four are inline `var()` fallbacks at the point of use, settable
on the element or any ancestor, so a consumer can retint just this dropzone's drag highlight without
hijacking the shared `--lr-color-success`/`--lr-color-danger` tokens used elsewhere.
During accept and reject states the drop instruction and icon use `--lr-color-text` for
contrast over the tinted surface.

The **resting** dropzone — the state it spends most of its life in — has the same three hooks: `--lr-file-input-dropzone-fill` (default `var(--lr-color-surface)`),
`--lr-file-input-dropzone-border-color` (default `var(--lr-color-border)`; the dashed border style
itself is unchanged), and `--lr-file-input-dropzone-hover-border-color` (default
`var(--lr-color-brand)`), which recolours the edge whether the pointer is over the button or over
the content stacked on it. The shared field halo `--lr-form-control-focus-shadow` (default `none`)
paints a `box-shadow` while the dropzone holds focus; it is additive, so the
`[part='file-input']:focus-visible` outline is untouched. Plus shared
tokens — `--lr-space-xs`, `--lr-space-l`,
`--lr-color-border`, `--lr-color-border-subtle` (the selected-file rows' edge), `--lr-radius`,
`--lr-color-surface`, `--lr-color-text-quiet`,
`--lr-focus-ring-width/-color/-offset` (`[part="file-input"]:focus-visible` outline),
`--lr-opacity-disabled` (`:host(:disabled)` dimming).

**Optional peer deps:** none.

```html
<lr-file-input id="dataset-files" multiple accept=".csv,.xlsx"></lr-file-input>
<script>
  const input = document.querySelector("#dataset-files");
  input.allowedMimeTypes = ["text/csv"];
  input.addEventListener("lr-files", (e) => {
    console.log("accepted:", e.detail.files, "rejected:", e.detail.rejected); // rejected[i].reason
  });
</script>
```

Note: `allowedMimeTypes`/`forbiddenMimeTypes` are complex properties (`attribute: false`) — set
them via JS (`el.allowedMimeTypes = [...]`), not as a JSON string attribute.

`internal/file-accept.ts` exports `matchesAccept(file, accept, assumeExtensionMatch?)` (internal — not
re-exported from the package root) — parses the same three `accept` forms the browser's native
picker accepts (extension, exact MIME, `type/*` wildcard) and reports whether a `File` matches. Used
both for the drop path's real rejection and for the dragenter preview, where a `DataTransferItem` (no
`.name`, only `.type`) can't evaluate an extension pattern yet — `assumeExtensionMatch: true` treats
that as a possible match during preview so the drag-over UI doesn't flash a false "reject" state for
an extension-only `accept` list.

**Known gotchas:**

- Image thumbnails are shown through `URL.createObjectURL`, which needs `blob:` in the page's
  Content-Security-Policy `img-src`. Without it the thumbnails fail to load; the rows, names, sizes
  and the form value still work.
- Paste-from-clipboard **is** supported and on by default: a `paste` event on the dropzone reads
  `e.clipboardData.files` and routes it through the same accept/reject classification as a drop.
  Set `without-paste` (or `.withoutPaste = true`) to opt out.
- Dragged folders are traversed recursively in `multiple` mode with a 10,000-entry budget. A read
  failure or over-budget traversal rejects the complete drop atomically and emits one `lr-files`
  result with `rejected[].reason === 'read'` or `'limit'`, plus dedicated visible and assertive
  localized feedback. Lifecycle cancellation and supersession remain silent and emit no partial
  result. Each traversed file keeps its path from the drop root through `relativePathOf(file)`. In
  single-file mode a folder is reported as `rejected[].reason === 'directory'` (paired
  with a synthetic zero-byte `File` carrying the folder name).
- `maxFileSize` fails safe rather than open: `0` (the default) or `Infinity` mean "no limit", but a
  `NaN`/negative value — an unparsable `max-file-size` attribute, or a config that hasn't loaded
  yet — falls back to a 25 MiB cap (exported as `DEFAULT_MAX_FILE_SIZE_BYTES`) instead of disabling
  the check. `maxFiles` and `maxTotalSize` fail safe the identical way, falling back to
  `DEFAULT_MAX_FILES` (100) and `DEFAULT_MAX_TOTAL_SIZE_BYTES` (250 MiB) respectively.
- `maxFileSize`/`accept` extension patterns can't be evaluated during the dragenter preview (no real
  `File.size`/`.name` available yet from a `DataTransferItem`) — the live preview state (border/
  background color, `status` announcement) is therefore only a best-effort hint; the authoritative
  accept/reject decision (and `rejected[].reason`) is always the one made at actual drop time.
- the click/keyboard-to-browse path is correctly operable (`role="button"`, `tabindex` 0/-1 by
  disabled, `aria-disabled`, Enter/Space handling).

Use `--lr-file-input-dropzone-active-border-color` and `--lr-file-input-dropzone-active-bg` for the pressed field. `--lr-file-input-file-radius` sets the row radius, `--lr-file-input-file-bg` (default `var(--lr-color-surface-raised)`) and `--lr-file-input-file-border-color` (default `var(--lr-color-border-subtle)`) paint it, and `--lr-file-input-remove-hover-bg` (default `var(--lr-color-brand-quiet)`) / `--lr-file-input-remove-active-bg` tint its remove button. `--lr-file-input-thumbnail-size` and `--lr-file-input-thumbnail-radius` size and round its preview.

Further custom properties:

- `--lr-form-control-label-gap` (default `var(--lr-space-xs)`): Space between the label above the field and the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-form-control-height`: Field height the `label-placement="start"` label aligns its first line with.
- `--lr-form-control-label-inline-size` (default `30%`): Label column width while `label-placement="start"`; `auto` sizes the column to the label text.
- `--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`): Resting dropzone border while the control matches `:state(user-invalid)` and no drag is in progress; shared by every field. A drag's accept/reject border, and the resting hover and press borders, take precedence.

---
