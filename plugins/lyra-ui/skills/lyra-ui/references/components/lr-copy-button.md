<!-- GENERATED from llms/utility/lr-copy-button.md -->

# `lr-copy-button`

- **Import** `import '@aceshooting/lyra-ui/components/lr-copy-button.js';` (stable alias, registers tag)
- **Class** `LyraCopyButton`, unregistered from `@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 14 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-copy-button`

For delegated copy failures, listen for `lr-copy-error`. A slotted icon can also emit `lr-error`.
Compare `event.composedPath()[0]` with the copy button to identify its own detail-less notification.

A standalone copy-to-clipboard affordance for a plain text `value` or a source element selected by
`from`. Its built-in icon button swaps to a confirmation or failure glyph once the Clipboard API
settles; a consumer-provided default-slot trigger can replace that button. The component takes no
positioning opinion of its own.

The CopyFailure example temporarily supplies a denied clipboard operation during click capture,
including after a held pointer press, then restores the original own property descriptor or removes
its temporary override when the clipboard was inherited. Pointer gestures that end without a click
do not install an override. This example does not change the clipboard contract of ordinary copy
buttons.

**Properties:**

- `value: string = ''` — the plain text to copy.
- `valueProvider?: () => string | Promise<string>` (property only) — generates text on activation
  when both `from` and `value` are empty. The trigger shows a busy indicator while the provider
  and clipboard write are pending and ignores repeated activation. A provider returning a
  promise uses a promise-backed `ClipboardItem` when supported, so the clipboard write can start
  during activation. Otherwise the button tries `writeText()` after the value resolves, subject to
  the browser's clipboard permission and activation rules. A rejected or empty result uses the
  same localized failure feedback and events as other copy failures.
- `from: string = ''` — source expression that takes precedence over `value`. `id` copies the
  element's `textContent`, `id[attribute]` copies an attribute, and `id.property` copies a property.
  Resolution prefers an element in the button's own root, then falls back to the owner document;
  a duplicate same-root id therefore wins without preventing a shadow-contained button from
  targeting an otherwise valid document-owned source.
- `copyLabel?: string` (attribute `copy-label`) — built-in button accessible name and resting
  tooltip text; omission uses localized `copy`, while an explicit empty string suppresses it.
- `successLabel?: string` (attribute `success-label`) — confirmation name/tooltip text; omission
  uses localized `copied`, while an explicit empty string suppresses it and keeps the tooltip closed.
- `errorLabel?: string` (attribute `error-label`) — failure name/tooltip text; omission uses
  localized `copyFailed`, while an explicit empty string suppresses it and keeps the tooltip closed.
- `tooltip: 'full' | 'copy' | 'none' = 'full'` (reflected) — `full` shows the resting tooltip on
  hover or keyboard focus (the focused control matches `:focus-visible` and no pointer press preceded it) and feedback after activation, `copy` shows feedback only, and `none` disables it.
- `tooltipPlacement: 'top' | 'right' | 'bottom' | 'left' = 'top'` (attribute
  `tooltip-placement`, reflected).
- `positioningStrategy: PlaceStrategy = 'absolute'` (attribute `positioning-strategy`, reflected) —
  CSS positioning scheme for the composed tooltip (`'absolute' | 'fixed'`), matching `lr-popover`,
  `lr-dropdown`, and `lr-tooltip`. `'absolute'` stays in the local scrolling context; `'fixed'`
  escapes clipped containers. When unset on the instance, `--lr-positioning-strategy` cascades to
  the tooltip.
- `hoist: boolean = false` (reflected) — retained boolean alias of `positioningStrategy`
  (`hoist` ⇔ `positioning-strategy="fixed"`).
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the localized
  built-in button name while leaving tooltip/feedback labels unchanged; retained Lyra alias.
  An empty or whitespace-only value falls back to the localized state label so the built-in
  icon-only trigger always remains named; remove the attribute or assign `null` for the same
  fallback.
- `disabled: boolean = false` (reflected)
- `size?: LyraSize` (reflected) — optional built-in trigger density on the shared `2xs` through
  `xl` ladder; `small`/`medium`/`large` alias `s`/`m`/`l`. Scales the minimum hit area, glyph font
  and corner radius. Unset preserves the established icon-button footprint and inherited font;
  custom default-slot triggers keep their own geometry.
- `feedbackDuration: number = 1000` (attribute `feedback-duration`) — milliseconds before the
  confirmation **or** the failure state returns to the copy icon; the default matches
  `wa-copy-button` and `sl-copy-button`. A non-finite value falls back to `1000` rather than
  leaving the state stuck; a negative one clamps to `0`.

**Methods:** `focus(options?)`, `blur()` and `click()` forward to the active built-in or custom
trigger. `getToolbarActions(): readonly LyraToolbarAction[]` implements the public logical-toolbar
provider protocol with one stable action whose id is `copy`; its focus, roving tab index, disabled
state, and composed-event matching follow the active trigger without exposing that node. Its
`releaseTabIndex()` action method lets a parent stop managing its tab index on disconnect, adoption,
trigger replacement, and parent departure: an untouched author-supplied `tabindex` is restored,
while a newer author change is never overwritten.

**Events:**

- `lr-copy` (`detail: LyraClipboardWriteSuccess`, `{ ok: true; text: string }`) — fires only after
  the owning browsing context's clipboard write fulfills. The detail is a frozen shared outcome.
- `lr-error` (no detail) — bubbling, composed, non-cancelable notification that source resolution
  or clipboard writing failed.
- `lr-copy-error` (`detail: LyraClipboardWriteFailure`,
  `{ ok: false; text: string; reason: LyraCopyErrorReason; error: unknown }`) — the frozen detailed
  failure outcome. `reason` is `'unsupported'` (no Clipboard API), `'denied'`
  (`NotAllowedError`/`SecurityError`) or `'failed'` (including a missing/empty source and other
  platform failures); the error field contains the original platform or component-created error.
- `lr-toolbar-actions-change` (no detail) — bubbling/composed coordination event emitted when the
  logical action's disabled state or backing trigger changes, so an enclosing
  `<lr-message-actions>` can repair its roving tab stop.

The nested tooltip's `lr-show`/`lr-after-show`/`lr-hide`/`lr-after-hide` lifecycle is internal
implementation detail and is contained at the copy-button boundary; it is not part of this event
surface and cannot be canceled through an ancestor of `<lr-copy-button>`.

**Slots:** default custom trigger, plus `copy-icon`, `success-icon`, and `error-icon` overrides for
the built-in button. Exactly one named icon is rendered at a time.

**CSS parts:**

- `base` / `button` — the built-in trigger, a composed `<lr-icon-button>`. It owns the
  accessible name, the activation and every state part below; its background, radius, hover/press
  mixes, focus ring and hit-area floor come from `--lr-icon-button-*`.
- `base-control` — the composed `<lr-icon-button>`'s own native `<button>`. A rule that set
  `background`/`border`/`padding` through `::part(base)` moves here, or onto the token.
- `base-success` — added to the button's part list while the confirmation shows
  (`part="base button base-success"`).
- `base-error` — the same while the failure state shows (`part="base button base-error"`).
- `copy-icon`, `success-icon`, `error-icon` — the resting, confirmation and failure glyphs. Exactly
  one is rendered at a time; all three are `aria-hidden`.
- `feedback` — the visually hidden, `aria-hidden` mirror of the outcome text. Empty at rest, so
  nothing is announced before a real outcome. It carries no live-region role of its own: the
  announcement goes to the library's shared **light-DOM** polite region, appended to the consumer's
  `<body>` and marked `data-lr-live-region="polite"`, because a live region inside a shadow root is
  not reliably announced (JAWS with Firefox ignores one outright). Assert against that
  document-level region rather than `::part(feedback)`; the part is a styling and inspection
  surface, and still tells you what the button last announced.
- `copy-button` — the Web Awesome-named outer wrapper (the nested tooltip element holding the trigger).
- `tooltip__base`, `tooltip__base__popup`, `tooltip__base__arrow`, `tooltip__body` — exported nested
  tooltip parts.

**CSS custom states:** `success` and `error`. The retained `base-success`/`base-error` part names
remain available for shadow-part styling.

**Themeable custom properties:** `--success-color` (default `var(--lr-color-success)`),
`--error-color` (default `var(--lr-color-danger)`), and `--lr-positioning-strategy` (cascading
`'absolute'`/`'fixed'` override for `positioningStrategy`/`hoist`), plus shared hit-area, text,
focus, transition, and disabled-opacity tokens.

**Optional peer deps:** none.

```html
<code id="install-command">npm install @aceshooting/lyra-ui</code>
<lr-copy-button
  from="install-command"
  copy-label="Copy install command"
  success-label="Install command copied"
  tooltip-placement="right"
  hoist
></lr-copy-button>
```

Handling the failure path — the button already shows and announces it, so a listener is only needed
for an application-level fallback:

```html
<lr-copy-button
  id="copy"
  value="npm install @aceshooting/lyra-ui"
></lr-copy-button>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-copy-button.js";

  const button = document.getElementById("copy");
  button.addEventListener("lr-copy", (event) =>
    trackCopySuccess(event.detail.text)
  );
  button.addEventListener("lr-error", () => showCopyFallback());
  button.addEventListener("lr-copy-error", (event) => {
    // event.detail.reason is 'unsupported' | 'denied' | 'failed'
    if (event.detail.reason === "unsupported")
      selectTextForManualCopy(event.detail.text);
  });
</script>
```

The closed-set and error-reason types are exported alongside the class:

```ts
import type {
  LyraClipboardWriteFailure,
  LyraClipboardWriteOutcome,
  LyraClipboardWriteSuccess,
  LyraCopyButtonTooltip,
  LyraCopyButtonTooltipPlacement,
  LyraCopyErrorReason,
} from "@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js";
```

**Known gotchas:**

- The button enters "Copied" only after `navigator.clipboard.writeText()` resolves. A rejection
  renders the failure glyph, announces the localized failure text through the shared polite region
  mirrored by `[part="feedback"]`, and emits `lr-error` plus `lr-copy-error`. `lr-copy` is the
  success-only outcome; track activation attempts from the initiating click.
- An empty `value`, missing `from` target/member, or empty resolved source is an error; no clipboard
  write is attempted. `from` always wins over `value`, including when it is invalid.
- `navigator.clipboard` is absent in insecure contexts/older browsers, and some engines throw
  synchronously rather than rejecting. Both arrive at the same failure path (`unsupported` for the
  missing API, `denied`/`failed` for a real rejection) — there is no silent success left.
- Changing `value`/`from`, or disconnecting, clears any in-progress confirmation/failure
  immediately. A write that settles after that change, or after the button was disabled, is
  discarded.
- Host `aria-describedby`/`aria-labelledby` are projected onto the built-in button and restored
  after the button is moved or reconnected.
- A custom default-slot trigger supplies its own semantics and accessible name; built-in icon
  slots, `button`/`base` parts, and `aria-label` forwarding apply only to the built-in button.
- The failure is signalled on four channels — a different glyph, a different accessible name, the
  live-region announcement, and only then colour — so it survives a monochrome or high-contrast
  rendering.
- Copy affordance strings are localizable: `copy` (`'Copy'`), `copied` (`'Copied!'`) and
  `copyFailed` (`'Copy failed'`), overridable per instance through `.strings` or app-wide through
  `registerLyraLocale()` (see `llms/shared/localization-and-rtl.md`). Explicit `*-label` properties take precedence.
- Native `dir`/`lang` remain inherited global attributes. The component is not form-associated.
- Use `size="2xs"` or `size="xs"` for dense metadata or action rows. A selected tier follows the
  shared form-control height, font and radius inputs (`--lr-theme-form-control-height-<tier>`,
  `--lr-theme-font-size-*`, `--lr-theme-form-control-radius`); larger icon content still grows the
  trigger beyond its minimum box. The composed icon button retains its coarse-pointer/no-hover
  floor of 2.75rem/44px for every tier. Public `--lr-icon-button-*` paint tokens and
  `::part(base-control)` still reach the native control.
- With `size` unset, the built-in trigger uses the shared `--lr-icon-button-size` floor
  (2.25rem by default). Ancestor `--lr-icon-button-size-scope` or `--lr-theme-icon-button-size`
  inputs keep working; setting `--lr-icon-button-size` on the copy-button host does not cross the
  composed child's token declaration. Removing `size` or assigning an unsupported value restores
  that established geometry and ancestor override behavior.

---
