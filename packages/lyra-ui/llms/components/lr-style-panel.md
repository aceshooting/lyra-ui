<!-- GENERATED from llms/utility/lr-style-panel.md -->

# `lr-style-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-style-panel.js';` (stable alias, registers tag)
- **Class** `LyraStylePanel`, unregistered from `@aceshooting/lyra-ui/components/utility/style-panel/style-panel.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `experimental` since `32.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 21 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-style-panel`

Ready-made appearance controls bound to the document style runtime (`setLyraStyle()` /
`getLyraStyle()` from `@aceshooting/lyra-ui/theme.js`), so an application does not hand-build the
same settings panel. It composes `lr-segmented` (colour mode with sun/moon/monitor glyphs, surface,
density), `lr-select` (look), `lr-slider` (glass opacity), `lr-swatch-picker` in `gemstone` mode
(accent) and an `lr-button` reset, all with localized labels.

The `layout` property accepts `LyraStylePanelLayout = 'panel' | 'launcher'`.
Set `layout="launcher"` for a topbar with separate controls in this default order: language, mode,
accent, design, and `end` (reorderable through `launcher-order`). Icon-only launcher buttons expose
keyboard-accessible `<lr-tooltip>` labels rather than native `title` attributes, loaded lazily with
the launcher controls.
The mode button switches directly to the opposite resolved light or dark mode; while `mode` is
`unset` it follows live operating-system scheme changes. The design dialog
holds every other axis plus the reset button, and includes the full mode selector when `axes`
includes `mode`, so System remains available. When `accent` and `mode` are the only axes, as in
`axes="accent mode"`, the launcher renders just the mode button and the accent popover, with no
design dialog and no reset. The accent and design dialogs open in the top layer. The accent popover
fits every gemstone on one row within the available space, compacting swatch spacing below `25rem`
and `18rem` while keeping halo clearance and the 24px target floor; `--lr-style-panel-accent-max-inline-size`
caps it. The accent axis includes a localized "No accent" action (`[part="clear-accent"]`) to clear
`accent` to `null` even when `custom-accent` is omitted, and the launcher's accent label names both
"No accent" and "Custom accent color" through `styleSelectedAccent`. Set `accent-glow` to opt the
launcher's gemstone trigger glyph into the shared selected-gemstone halo and single shine while
an accent is active. The language picker
offers registered locales and applies the selection through `setLyraLocale()`; the panel then emits
`lr-locale-change` so the application can set the document `lang` and `dir`. Import the optional flag resolver to display national
flag artwork (`@aceshooting/lyra-ui/components/media/flag/flag-peer.js`). Supply a control in
`slot="language"` to keep its locale list, loading callback, change listeners and persistence.
For example, `<lr-locale-picker slot="language"></lr-locale-picker>` accepts the same properties
and emits the same events as a standalone picker; the panel emits no `lr-locale-change` for it. Set `without-language` to omit the slot and
fallback picker.
Place application controls inside the same wrapping group with `slot="end"`, for example
`<lr-button slot="end">Account</lr-button>`. They inherit the launchers’ `--lr-icon-button-size-scope`.
Place application actions for the design dialog, such as preset export and import or a reset for an
application's own setting, in `slot="design-actions"`, for example
`<lr-button slot="design-actions">Export</lr-button>`. They render in a wrapping row at the end of the
dialog, after the reset button; the row is hidden while the slot is empty. The design dialog builds
its axis controls when it first opens and keeps them afterwards, as do the accent and light/dark popups, so a launcher that is never opened
renders only its buttons; open it before reading those controls from script.
The default
`layout="panel"` displays the appearance controls inline.

Each control writes its own axis through `setLyraStyle()`, which persists and applies it like any
other caller. A panel that lives in another document than the page that loaded the library, such as an
iframe or a popup, applies its choices to that document only and saves nothing; the style of the
loading page does not change. Look, surface, density and named-accent choices go through `selectLyraLook()` and
`selectLyraStyle()` instead, so a page whose theme bootstrap loads optional stylesheets on demand
(`optionalSheets`) fetches `surfaces/glass.css`, `density.css` or `accents.css` before the choice
applies. A failed load keeps the previous choice, returns the control to it and emits `lr-style-error`
(`detail: { axis, value, error }`, `axis` one of `look`, `surface`, `density`, `accent`) instead of `lr-change`;
`panel.retry(axis?)` tries the failed picks again (a pick that now loads is applied and reported through
`lr-change`). The panel renders no error text of its own, so the host shows its own message and a Retry control.
A failed pick is forgotten, so `retry()` no longer replays it, when the user picks that axis again,
including re-picking the current choice with a click, Enter or Space (focus alone does not count), on a
reset, on `panel.discardFailed(axis?)`, and when the panel moves to another document. The retry of a failed
reset leaves alone what was chosen since. Each time the panel emits `lr-style-error-clear`
(`detail: { axes }`), so the host removes its message and Retry control for those axes, for example
`panel.addEventListener('lr-style-error-clear', (e) => e.detail.axes.forEach(hideRetry))`.
Re-picking the current choice emits it even when the panel remembers no failure for that axis, so a
host that applies styles itself (a preset import, say) and keeps its own retry drops that retry too.
`panel.focus()` focuses the first enabled control, waiting for the first render when needed, so
`<lr-style-panel autofocus>` in a keyboard-opened `lr-popover` takes focus. When
several picks overlap, the newest one wins. The reset button goes through `selectLyraStyleDefaults()`
the same way, so profile defaults that need a sheet load it first, and a failed load leaves the
displayed axes as they were. The panel re-reads the style on every window `lr-style-change`, so another panel, an
application call or an operating-system mode flip updates it too. The glass opacity slider runs
from 0 to 1 in steps of 0.01, the same scale as `surfaceOpacity`, and shows the value as a
percentage; it is disabled while the surface is `solid`. The reset button restores only the fields
of the axes the panel shows (both accent controls reset `accent` and `accentBackground`). A custom accent colour that is
not a named gemstone leaves no swatch selected; a `mode` of `unset` leaves no mode segment selected.

Opt in to `contrast`, `motion`, `shape`, `elevation`, `typography`, `chart-palette`, and
`custom-accent` through `axes`. Contrast and motion follow the system until explicitly selected.
Shape and elevation can follow the look. Automatic typography follows the document language.
The chart palette control includes a preview of the current categorical palette. The custom accent
control edits the same accent as the gemstone picker and offers a no-accent action. Its color
picker registers on the first client render that uses it.

The panel loads its button, segmented, select, option, slider and swatch-picker controls on the first
client render. In Node, `@aceshooting/lyra-ui/components/lr-style-panel.js` resolves to an entry that
registers all of them, the color picker included, so server rendering needs no other import. Only a
server or bundler that ignores the `node` export condition has to import `lr-button.js`,
`lr-segmented.js`, `lr-select.js`, `lr-option.js`, `lr-slider.js` and `lr-swatch-picker.js` itself, and
`lr-color-picker.js` for the `custom-accent` axis; otherwise its HTML contains those controls empty.

**Properties:**

- `axes: string = 'mode look surface surface-opacity density accent'` — space-separated controls
  to render, in order (`LyraStylePanelAxis` names one). Unknown tokens and duplicates are dropped; a
  list with none renders the same six default controls.
- `looks: readonly LyraLookEntry[] = LYRA_LOOKS` (property only) — the looks the look control
  offers. Built-in entries show their localized name through `labelKey`; an application entry
  without `labelKey` shows its `name`. A non-array value falls back to `LYRA_LOOKS`.
- `label?: string` — accessible name of the `role="group"` container and, when non-blank, of the
  launcher design trigger; omitted, the localized "Appearance" (`stylePanelLabel`). An empty string
  is kept on the group. A non-blank host `aria-label` takes precedence on the group.
- `withoutReset: boolean = false` (attribute `without-reset`, reflected) — hides the reset button.
- `withoutLanguage: boolean = false` (attribute `without-language`, reflected) — omits the language control in launcher layout.
- `layout: LyraStylePanelLayout = 'panel'` (reflected) — `launcher` groups the controls in a
  compact topbar with accent, mode, design and language launchers (see above).
- `modeLauncher: LyraStylePanelModeLauncher = 'toggle'` (attribute `mode-launcher`, reflected) —
  `'toggle'` flips directly between light and dark; `'menu'` opens a popover with the full Light /
  Dark / System mode selector (so System remains selectable with `axes="accent mode"`).
- `launcherCollapse: LyraStylePanelLauncherCollapse = 'none'` (attribute `launcher-collapse`,
  reflected) — `'compact'` collapses the built-in appearance launchers (`mode`, `accent`, and
  design) into a single design popover trigger button; `'none'` keeps separate launcher buttons.
- `launcherTrigger: LyraStylePanelLauncherTrigger = 'icon'` (attribute `launcher-trigger`,
  reflected) — `'icon'` renders an `lr-icon-button` with a tooltip for the compact launcher;
  `'button'` renders a labeled `lr-button` (`[part="compact-trigger"]`) when
  `launcher-collapse="compact"`.
- `launcherOrder: string = 'language mode accent design end'` (attribute `launcher-order`) —
  space-separated order of the launcher topbar items (`LyraStylePanelLauncherItem`). Unlisted items
  follow in their default order; unknown tokens and duplicates are dropped.
- `accentGlow: boolean = false` (attribute `accent-glow`, reflected) — opts the launcher's accent
  gemstone glyph into the shared `data-lr-gemstone-selected` glow and shine while an accent is
  active.
- `disabled: boolean = false` (reflected) — disables every control.

**Events:** `lr-change` (`detail: LyraStyleChangeDetail`, `{ style, changed }`) — the user changed the
style through this panel; the same detail as the window `lr-style-change` the change caused. A write
that changes nothing emits nothing. The child controls' own `lr-change`, `lr-input`, `focus`, `blur`, request and
popup events stay inside the panel. `lr-locale-change` (`detail: LyraLocaleChangeDetail`,
`{ value, previousValue, direction }`) — the user picked a language in the built-in launcher picker,
which already applied it through `setLyraLocale()`; set `document.documentElement.lang` and `dir`
from it. A control in `slot="language"` keeps its own events instead. `lr-style-error` (`detail:
LyraStylePanelErrorDetail`, `LyraStylePanelErrorDetail { readonly axis: LyraStylePanelFailureAxis; readonly value: string; readonly error: unknown }`, non-cancelable) — an optional look, surface, density or accent stylesheet
the user picked failed to load, so the control returned to the previous choice; `value` is the
picked value (empty for a reset). Call `retry()` to try the failed picks again.
`lr-style-error-clear` (`detail:
LyraStylePanelErrorClearDetail`, `LyraStylePanelErrorClearDetail { readonly axes: readonly LyraStylePanelFailureAxis[] }`, non-cancelable) — the panel forgot the failed picks of `axes`: a newer
pick on that axis started, a reset ran, or `discardFailed()` was called (each only for failures the
panel remembers), or the user re-picked its current choice, which always emits it so a host drops its
own retry for those axes. A re-picked current choice writes nothing, so no `lr-change` accompanies it.

**Methods:** `openAccentPicker(anchor?: HTMLElement | null): Promise<boolean>` opens the launcher's accent
popover (the design dialog with `launcher-collapse="compact"`) and moves focus to the gemstones. Pass an
anchor, for example the trigger of an overflow menu, to open the popover beside that element and return
focus to it on close; this also works while the panel itself is hidden, for example by `display: none`
in a narrow layout, but not inside a hidden ancestor, and moves nothing around the panel. The popover
closes when the panel or the anchor leaves the document. It resolves to `false` when nothing opened: while
disabled, in panel layout, without the `accent` axis, or when the anchor (without one, the panel's own
button) is not visible. `focus(options?)` focuses the first enabled control. `blur()` removes focus from the
active control inside the style panel, if any. `retry(axis?:
LyraStylePanelFailureAxis)` tries the failed picks again. `discardFailed(axis?:
LyraStylePanelFailureAxis)` forgets the failed picks (all, or one axis) without changing the style
and emits `lr-style-error-clear` for the axes it forgot; with none remembered it does nothing.

**Slots:** `language` replaces the default locale picker in launcher layout. `end` places application controls after the built-in launchers. `design-actions` places application actions at the end of the launcher's design dialog and is absent when the launcher has no design dialog. `axis-actions-{axis}` places per-axis controls (such as an inline reset or retry action) immediately after the named axis control (for example `axis-actions-look` or `axis-actions-accent`) in both panel and launcher layouts. All slots become inert when the panel is disabled; `language`, `end`, and `design-actions` are absent in panel layout. Slotted controls retain their own event targets and labels.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base` (the `role="group"` container), `mode`, `look`, `surface`, `surface-opacity`,
`density` (the child controls themselves), `accent` (the accent row), `accent-label`,
`accent-picker`, `clear-accent`, `compact-trigger` (when `launcher-collapse="compact"` and
`launcher-trigger="button"`), `reset`. Opt-in controls expose `contrast`, `motion`, `shape`,
`elevation`, `typography`, `chart-palette`, `chart-palette-preview`, and `custom-accent`.

**CSS custom properties:** `--lr-style-panel-gap` (default `var(--lr-space-m)`) — space between the
controls. `--lr-style-panel-columns` (default `1`) — the most columns the default `layout="panel"`
and the design dialog of `layout="launcher"` lay their controls out in; the accent row, the reset
button and the design actions span every column. Unset, both keep a single column. `--lr-style-panel-column-min-inline-size` (default `var(--lr-size-12rem)`) —
the narrowest a column may get: as the panel's own width shrinks it drops columns, down to one, so
`--lr-style-panel-columns: 2` gives two columns in a wide panel and one in a narrow one with no
container query of your own, for example
`lr-style-panel { --lr-style-panel-columns: 2; --lr-style-panel-column-min-inline-size: 14rem; }`.
In `layout="launcher"` the design dialog is capped at `--lr-style-panel-dialog-max-inline-size`
(default `var(--lr-size-20rem)`; an explicit `--lr-overlay-max-inline-size` on the launcher still
takes precedence), which is narrower than two default columns, so raise it with the column count, for example
`lr-style-panel { --lr-style-panel-columns: 2; --lr-style-panel-dialog-max-inline-size: 30rem; }`;
the available space still caps the dialog on narrow screens and it drops columns to fit.
`--lr-style-panel-accent-max-inline-size` (default `100vi`) — maximum inline size of the
launcher's accent popover. The accent caption reads `--lr-form-control-label-font-size`, `-font-weight` and `-color`
like the other captions. In `layout="launcher"` the accent, light/dark and design dialog buttons are `lr-icon-button`s: the
`--lr-icon-button-*` colour, border and radius tokens set on the host reach them, an inherited `--lr-icon-size` sizes
their built-in glyphs, which need no `lr-icon` registration (default `1em`), and their minimum size follows
`--lr-style-panel-launcher-size` (defaulting to any host/ancestor `--lr-icon-button-size-scope`, then the
touch-target minimum). `--lr-style-panel-launcher-justify` (default `flex-start`) controls `justify-content` on
the launcher row.

**Localization:** `stylePanelLabel`, `stylePanelMode`, `stylePanelModeLight`, `stylePanelModeDark`,
`stylePanelModeSystem`, `stylePanelLook`, `stylePanelSurface`, `stylePanelSurfaceSolid`,
`stylePanelSurfaceGlass`, `stylePanelSurfaceOpacity`, `stylePanelDensity`,
`stylePanelDensityCompact`, `stylePanelDensityComfortable`, `stylePanelDensityTouch`,
`stylePanelAccent`, `styleSelectedAccent` (the launcher's accent button name, `{name}` the selected
gemstone), `stylePanelReset`, the gemstone names `styleAccentEmerald` … `styleAccentHematite`
and the look names `styleLookShadcn` … `styleLookHighContrast`. The opt-in controls use
`stylePanelContrast`, `stylePanelContrastMore`, `stylePanelMotion`, `stylePanelMotionReduce`, `stylePanelShape`,
`stylePanelShapeRounded`, `stylePanelShapeSquare`, `stylePanelElevation`,
`stylePanelElevationFlat`, `stylePanelElevationRaised`, `stylePanelElevationTonal`,
`stylePanelTypography`, `stylePanelChartPalette`, `stylePanelCustomAccent`,
`stylePanelNoAccent`, `stylePanelAutomatic`, and `stylePanelLookDefault`. The typography
control names language and script presets using `Intl.DisplayNames` in the panel locale.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-style-panel.js';
</script>

<lr-style-panel></lr-style-panel>
<lr-style-panel axes="mode accent" without-reset></lr-style-panel>
<lr-style-panel axes="contrast motion shape elevation typography chart-palette custom-accent"></lr-style-panel>
```
