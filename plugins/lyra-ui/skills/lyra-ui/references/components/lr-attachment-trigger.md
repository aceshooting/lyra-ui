<!-- GENERATED from llms/media/lr-attachment-trigger.md -->

# `lr-attachment-trigger`

- **Import** `import '@aceshooting/lyra-ui/components/lr-attachment-trigger.js';` (stable alias, registers tag)
- **Class** `LyraAttachmentTrigger`, unregistered from `@aceshooting/lyra-ui/components/media/attachment-trigger/attachment-trigger.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-attachment-trigger`

A compact attach affordance designed for a chat composer's start slot (see `lr-chat-composer`'s
own `start` slot, which this drops straight into, though it has no code dependency on it). First-
party invention (no Web Awesome equivalent). Its shape adapts to how many attachment `capabilities`
are configured: exactly one renders a single plain icon button; more than one renders a small
anchored menu (composed from `lr-dropdown`/`lr-menu`/`lr-menu-item`) listing each
capability as a row. The default entry registers `lr-dropdown` and `lr-menu-item` the first time a
trigger offers more than one capability; `updateComplete` waits for that registration and the child's first render.

**Properties:**

- `capabilities: readonly LyraAttachmentCapability[] = ['files']` (property only, no attribute) —
  which capabilities to offer, in display order. `LyraAttachmentCapability = 'files' | 'image' |
'camera' | 'audio'`; `LyraFileBackedCapability = 'files' | 'image'` (the two that actually open
  the file picker). Writes inspect at most the first 64 candidates and normalize to a frozen,
  deduplicated, at-most-four entry snapshot. Unknown values and duplicates do not consume that
  four-entry output budget; hostile/invalid collections fail closed to the default.
- `accept: string = ''` — a native-file-input-style accept string (e.g. `'image/*'` or
  `'.pdf,.docx'`), forwarded to the hidden file input for the `files`/`image` capabilities. `image`
  defaults it to `'image/*'` unless this prop overrides it; `files` always uses it as-is (empty
  means "any file type").
- Host `aria-label` attribute (default absent) — overrides the localized accessible name on the
  single-capability button or multi-capability menu trigger. An explicitly empty value is ignored,
  so the control keeps its localized name.
- `cameraCapture?: LyraAttachmentCameraCapture` (attribute `camera-capture`; `'user' |
  'environment'`, default unset) — opt-in system-camera capture for the `camera` capability. On an
  engine that supports the native `capture` attribute (phones and tablets), activating `camera`
  opens the hidden file input with `accept="image/*"` and this `capture` value synchronously inside
  the same user gesture, and the photo arrives as `lr-files` with `capability: 'camera'` (non-image
  picks move to `rejected`). Where `capture` is unsupported (desktop browsers, which would only show
  a file picker), `camera` keeps firing `lr-camera-request`, so a host can keep its own
  `getUserMedia` dialog there. Unset or any other value: unchanged request-only behavior.
- `multiple: boolean = false` (reflected) — forwarded to the hidden file input. Bare `multiple`
  opts into batches; `multiple="false"` remains false and removal restores single-file mode.
- `disabled: boolean = false` (reflected)
- `triggerTitle?: string` (attribute `trigger-title`) — forwards a sighted-user hover tooltip to
  both the single-capability and multi-capability trigger buttons
- `appearance: LyraAppearance = 'plain'` (reflected) — how the trigger fills itself, from the
  library's shared `accent`/`filled`/`outlined`/`filled-outlined`/`plain` vocabulary. Removing the attribute
  restores `'plain'`
- `size: LyraSize = 'm'` (reflected) — size on the shared six-step ladder, accepting the
  `small`/`medium`/`large` spellings too. The tier scales the **glyph**, never the tappable box:
  `--lr-icon-button-size` is an accessibility floor and the ladder's tightest steps resolve below
  WCAG 2.5.8's minimum. To make that trade-off explicitly, set `--lr-icon-button-size-scope` on
  this element or an ancestor (or `--lr-theme-icon-button-size` application-wide); the composed
  button re-declares `--lr-icon-button-size` itself, so that name set on this host never reaches
  it. Removing the attribute restores `'m'`

`maxFileSize` (`max-file-size`) and `maxTotalSize` (`max-total-size`) limit bytes per file and
per selection. `maxFiles` (`max-files`) limits the number of accepted files.
`heldFileCount` (`held-file-count`) and `heldTotalSize` (`held-total-size`) supply the externally
held baseline for the two aggregate limits. `allowedMimeTypes` and `forbiddenMimeTypes` accept
arrays of exact MIME types, snapshotted on assignment (assign a new array to change them). The
denylist takes precedence. All numeric limits default to `0` for unlimited intake. Rejections use `size`, `maxTotalSize`, or `maxFiles`.

**Events:** `lr-files` (`detail: { capability: LyraAttachmentFilesCapability; files, rejected,
remainingFiles, remainingTotalSize }`, the same shape as `lr-file-input`'s;
`LyraAttachmentFilesCapability = 'files' | 'image' | 'camera'`, `'camera'` only while
`camera-capture` routed a capture through the system camera) — fired once a file-backed
capability's hidden input produces a real selection. `files` are the picks matching `accept` as a fresh frozen
owner-realm array snapshot, not a live reference to the input's own `.files`; picks the OS dialog's
"All files" filter let through that do not match `accept` are listed in `rejected` with reason
`'type'`. The `remaining*` fields report the unused aggregate limits, or `null` for an unlimited count or size. `lr-camera-request`
and `lr-audio-request`
(both no detail — `detail` is `null`, not `undefined`, per the DOM spec's `CustomEventInit`
default) — fired when the `camera` / `audio` capability is activated (for `camera`, unless
`camera-capture` opened the system camera instead); this component implements no
capture UI of its own, the host owns everything from here (there's no single right answer for
`getUserMedia` vs. `<input capture>` vs. a native wrapper's own camera API; for `audio` the
typical host response is opening `<lr-push-to-talk>` in an overlay, then handing the resulting
blob to `<lr-attachment-chip>`). `focus`/`blur` from the active single- or multi-capability trigger
are relayed exactly once as owner-realm native `FocusEvent`s (bubbling and composed, preserving
`relatedTarget`); the hidden file input is not the focus owner.
The composed dropdown/menu implementation lifecycle, item-state, and selection events are
contained inside the trigger. Only the attachment events listed above cross the host boundary.

**Slots:** none — capabilities are configured entirely via the `capabilities` prop.

**CSS parts:** `error` (the notice that the capability menu could not be loaded; the next click tries
again), `trigger` (the single-capability button, only rendered when
`capabilities.length === 1`), `menu` (the `lr-dropdown` shell, only rendered when
`capabilities.length > 1`, after the first opening), `menu-trigger` (the multi-capability button slotted into `lr-dropdown`'s
`trigger` slot, only rendered when `capabilities.length > 1`), `expand-icon` (the disclosure chevron
inside the multi-capability trigger button, only rendered when `capabilities.length > 1`),
`trigger-control` / `menu-trigger-control` (each trigger's own native `<button>` —
both triggers are composed `<lr-icon-button>`s, so `trigger`/`menu-trigger` name those hosts and the
painted surface sits one boundary deeper),
`hidden-input` (the internal native `<input type="file">` that actually opens the OS file picker;
hidden via CSS by default, exposed as a part only so a consumer can override that with
`::part(hidden-input)` in the unlikely case their integration needs to).

**An ancestor's public border wins over this component's own relayed default, not just its
absence.** Unlike most composing components, the `outlined`/`filled-outlined` appearances here DO
relay a non-zero `--_lr-icon-button-border-default` (a themed edge) into the trigger's private
fallback tier. That does not change the resolution order: `--lr-icon-button-border` (and its
`-hover`/`-active` variants) is still the FIRST arm of the token chain, read by the composed
trigger ahead of whatever this component relays, so setting it on this element or an ancestor
overrides the outlined edge exactly as it overrides the `plain`/`filled`/`accent` appearances'
zero default. The private relay is only this component's own default opinion, never a gate the
public token must pass through. Size remains the one exception that does not cross this way: use
`--lr-icon-button-size-scope` (or `--lr-theme-icon-button-size`), never `--lr-icon-button-size`,
as noted under `size` above.

**Themeable custom properties:** shared tokens only — `--lr-space-xs`, `--lr-color-text`/
`-text-quiet`, `--lr-icon-button-size-scope`, `--lr-theme-icon-button-size`, `--lr-focus-ring-*`,
`--lr-opacity-disabled`, `--lr-radius`, `--lr-transition-interactive`.

**Optional peer deps:** none.

```html
<lr-attachment-trigger accept=".pdf,.docx"></lr-attachment-trigger>
<script type="module">
  const trigger = document.querySelector("lr-attachment-trigger");
  trigger.capabilities = ["files", "image", "camera"];
  trigger.addEventListener("lr-files", (e) => queueFiles(e.detail.capability, e.detail.files));
  trigger.addEventListener("lr-camera-request", openCameraFlow);
</script>

<!-- Phones open the rear camera and report the photo as lr-files (capability "camera");
     desktop browsers keep firing lr-camera-request for a custom camera dialog. -->
<lr-attachment-trigger id="camera" camera-capture="environment"></lr-attachment-trigger>
<script type="module">
  document.querySelector("#camera").capabilities = ["camera"];
</script>
```

**Known gotchas:**

- `HTMLInputElement.files` is a _live_ view in most browsers — clearing `input.value` after reading
  `.files` (needed so re-picking the exact same file still fires another `change` event next time)
  mutates that exact `FileList` object back to empty in place, not just detaches a stale reference.
  A consumer reading `lr-files` later would otherwise observe an empty list — this component
  copies into a fresh frozen `File[]` before clearing the native input.
- The `camera`/`audio` capabilities never touch the hidden `<input type="file">` by default — both
  are scope-limited to firing `lr-camera-request`/`lr-audio-request`. The one exception is
  `camera-capture` on a capture-capable engine (see above). The hidden input is only rendered when
  `capabilities` contains `files` or `image`, or `camera` with a valid `camera-capture`.
- A capture input has to open inside the user's own gesture, which is why `camera-capture` exists:
  a host that opened its own hidden `<input capture>` from an asynchronous `lr-camera-request`
  handler could lose the gesture. Support is detected from the engine's `capture` IDL attribute,
  not from the pointer type.
- Setting `disabled` closes an open capability menu, disables its items as well as the trigger, and
  discards a native file selection that arrives after the component became disabled.

**Additional API surface:**

- `click()` — Activates the internal attachment trigger.
- `focus(options?)` — Focuses the rendered trigger (single-capability or menu); a call made by a
  connected element before its first render is replayed once it renders.
- `blur()` — Removes focus from the rendered trigger.

---
