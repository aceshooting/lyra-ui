<!-- GENERATED from llms/layout/lr-widget.md -->

# `lr-widget`

- **Import** `import '@aceshooting/lyra-ui/components/lr-widget.js';` (stable alias, registers tag)
- **Class** `LyraWidget`, unregistered from `@aceshooting/lyra-ui/components/layout/widget/widget.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 36 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `actions`: `--lr-scroll-fade-size`; `backdrop`: `--lr-widget-backdrop-inset`, `--lr-widget-overlay-color`; `collapse-button`: `--lr-widget-collapse-button-hover-bg`, `--lr-widget-collapse-button-hover-color`; `fullscreen-button`: `--lr-widget-fullscreen-button-hover-bg`, `--lr-widget-fullscreen-button-hover-color`; `label-end`: `--lr-widget-label-end-gap`; `title`: `--lr-widget-title-min-inline-size`; `view-toggle`: `--lr-widget-view-toggle-hover-bg`, `--lr-widget-view-toggle-hover-color`; `view-toggles`: `--lr-scroll-fade-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-widget`

Read `omittedViews` after assigning `views` for the number of input positions beyond the 256-position limit.

Fullscreen paints the shared modal surface family (`--lr-overlay-surface`, `--lr-overlay-shadow-modal`, behind `--lr-widget-bg`), like `lr-dialog`. The fullscreen presentation remains interactive when opened outside an existing native `dialog.showModal()`. An internal native modal surface preserves the authored host and content; Escape, close vetoes, and focus return keep their usual behavior.

A titled panel shell with an optional collapse toggle and an optional fullscreen-expand toggle.
First-party invention (no `wa-*`/`sl-*` counterpart). Fullscreen promotes the same host element in
place (a CSS state, not a clone/portal), so slotted content (a chart, a running simulation, scroll
position) survives the transition.

The header takes space only when it has title content, actions, views, or a built-in toggle. An action-only header leaves out the empty title area.
A titled header without slotted `actions` or `views` stays one row: a long `label` truncates with an
ellipsis (its full text is the label's tooltip and still the accessible name), and the collapse and
fullscreen buttons keep their square size at the inline end. Slotted actions or view toggles let the
header wrap. While fullscreen, the body hands its whole height to the visual it holds:
charts, tables (rows scroll inside), heatmaps, treemaps, Sankey diagrams, funnels and gauges fill the
panel's width and height, then return to their previous size on restore.

**Properties:**

- `label: string = ''` — header title; a removed attribute restores `''`. Supplied empty strings remain empty and later values recover normally.
- `headingLevel: LyraHeadingLevel | null = null` (reflected, attribute `heading-level`) —
  set `1`–`6` to include the visible label in the document outline, including while fullscreen.
  The label keeps its typography and tooltip. A native or ARIA heading in the `label` slot
  keeps its own level. Use `none` or remove the attribute to omit the widget's heading semantics.
  A label with no accessible text (a blank `label`, or `label`-slot content that is blank or
  hidden) renders no heading, so the outline never gains an unnamed entry.
- `sublabel: string = ''` — secondary header copy with the same removal, empty-string and recovery
  behavior.
- `collapsible: boolean = false` (reflected — shows the collapse/expand chevron button)
- `collapsed: boolean = false` (reflected)
- `fillBody: boolean = false` (attribute `fill-body`, reflected) — lays `[part="body"]` (and the
  active named view pane when `views` is set) out as a flex column with `min-block-size: 0` so
  full-height content can fill the widget's remaining block size.
- `expandable: boolean = false` (reflected — shows the fullscreen toggle button)
- `fullscreen: boolean = false` (reflected)
- `fullscreenInset: string = ''` (attribute `fullscreen-inset`) — CSS `inset` shorthand applied to
  `[part="base"]` while fullscreen instead of the default per-side
  `max(var(--lr-space-l), <safe-area inset>)`, e.g. `"0 0 0 240px"` to leave a 240px persistent
  sidebar/toolbar visible during fullscreen. Invalid values, declaration-breaking input, and
  `url()` are ignored.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and the smaller
  `xs`/`2xs`) tightens header/body padding for constrained spaces; `m` and larger keep the regular
  padding. Removing the attribute reads back `m`; an unsupported attribute value or property write
  reads back, and reflects, `m`.
- `backdropInset: string = ''` (attribute `backdrop-inset`) — overrides the fullscreen backdrop's
  CSS `inset`; when empty or invalid, the backdrop remains viewport-filling (`0`) independently of
  `fullscreenInset`
- `views: readonly LyraWidgetView[] = []` (attribute: false) — named alternate views for the panel body, e.g. a
  chart/table toggle inside the same card chrome; `LyraWidgetView { viewId: string; label?: string; icon?:
unknown; ariaLabel?: string }` (`icon` takes any decorative Lit content). Each entry gets a header toggle button
  (`[part='view-toggle']`) and a `<slot name="view-${viewId}">`. An icon-only view should set
  `ariaLabel`; if both labels are omitted, the button uses `viewId` as a last-resort accessible name.
  Empty (the default) renders the single unnamed default slot as the sole view.
  Up to 256 valid records are snapshotted; IDs must be unique, nonempty, and whitespace-stable.
  Malformed/hostile entries are ignored without rejecting the component update: a throwing index
  getter costs only that position, and an unreadable `length` yields no views. `omittedViews`
  always describes the snapshot `views` currently returns, even after a write made from inside an
  entry's getter.
- `activeViewId: string = ''` (attribute: false) — the currently active view's `viewId`; defaults to the
  first entry of `views` (or `''` when `views` is empty). Settable directly to control the active
  view externally; also updated internally when a view toggle is clicked. `activeView`, a
  deprecated alias that seeded this property, was removed in 16.0.0 — use `activeViewId`.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the label-derived
  fullscreen dialog name. An explicitly empty value is retained; property, slotted-label, and
  localized fallbacks apply only when it is absent or whitespace-only, and a whitespace-only `label`
  falls through to the slotted label the same way.
- `storageKey?: string` (attribute `storage-key`) — when set, persists `collapsed` to `localStorage`
  under `lr-widget:${storageKey}` and restores it on the next mount, without overwriting a
  `collapsed`/`.collapsed=${…}` binding already assigned on that same mount — including one that
  assigns `false`, the default. The restore runs once, before the first paint, and is skipped for
  any property the consumer assigned; `lr-app-rail` and `lr-table` share the same mechanism. Without
  a `storageKey` there is no persistence and storage is never touched — listen for
  `lr-toggle` and persist the state yourself.

The fullscreen dialog receives the host's `aria-describedby` references, including a target added
after the widget went fullscreen; only the element that owns the dialog role (the native carrier
when one presents the widget, else `[part="base"]`) is described. A fullscreen request
listener can resolve the request by writing `fullscreen` synchronously. A toggle request listener
that detaches, reparents or adopts the widget ends that interaction: `collapsed` keeps its value,
no `lr-toggle` fires and nothing is persisted. Reconnecting a fullscreen widget re-decides its
native carrier for the new position before presenting it again. Collapsing a fullscreen widget
moves focus back into its panel only when the collapse hid focus the widget held and the widget is
the topmost overlay; focus in a stacked overlay above it is left alone, and expanding never moves
focus. The view events carry the
widget's own name, so a view switcher inside the panel body never reaches a
`lr-widget-view-change` listener.

**Events:** `lr-toggle-request` (cancelable; `detail: { expanded }` proposes the inverse of
`collapsed`) and `lr-toggle` (accepted state, same detail) are the shared disclosure pair for the
built-in toggle. Call `preventDefault()` on the request to leave `collapsed` and any persisted state
unchanged. Neither is emitted when a consumer assigns `collapsed` directly. `lr-fullscreen-request` (cancelable; `detail: {
fullscreen }` is the state proposed by the fullscreen toggle, Escape, or a backdrop click. Call
`preventDefault()` to leave `fullscreen` unchanged. Not emitted when a consumer assigns
`fullscreen` directly), `lr-fullscreen-change` (non-cancelable; `detail: { fullscreen }` is the
accepted state — also fired when fullscreen is exited via Escape or a backdrop click, not just the
toggle button. Not emitted when a consumer assigns `fullscreen` directly), `lr-widget-view-change-request`
(cancelable; `detail: { viewId }` is the view proposed by a header view-toggle click. Call
`preventDefault()` to leave `activeViewId` unchanged. Not emitted when a consumer assigns
`activeViewId` directly), `lr-widget-view-change` (non-cancelable; `detail: { viewId }`, the accepted
active view's `viewId`. Also emitted when a `views` reassignment drops the currently-active view,
forcing a fallback to the first remaining view. Not emitted when a consumer sets `activeViewId`
directly, even to a now-invalid id), and
`lr-activate` (non-cancelable; `detail: { value }` — note the key is `value`, not `viewId` — is the
activated view's `viewId`, fired on **every** accepted header view-toggle activation whether or not
`activeViewId` actually moved. `lr-widget-view-change-request` stays the veto point, and a vetoed activation emits
no activation at all. Use it for the repeat pick `lr-widget-view-change` deliberately stays silent for —
"rebuild that view" is a real intent — which is otherwise unobservable, because the toggles live in
this shadow root, so a retargeted `click` names no view. When an activation _does_ move the view,
`lr-widget-view-change-request` and `lr-widget-view-change` are emitted first. Not emitted when a consumer sets
`activeViewId` directly)

**Slots:** default (the panel body, rendered only while `views` is empty), `start` (optional leading
decorative icon in the title row; its flattened subtree is inert and aria-hidden), `label` (rich label content,
overrides the `label` attribute), `sublabel` (rich sublabel content, overrides the `sublabel`
attribute), `label-end` (inline content such as an `lr-help` or a badge right after the label text,
outside the truncated label, so a long title ellipsizes while it stays whole; part `label-end`, row
part `label-row`, token `--lr-widget-label-end-gap`), `actions` (header action controls,
rendered before the collapse/expand buttons), `collapse-icon` (replaces the built-in chevron in the
collapse toggle via native slot fallback; its assigned content is decorative, inert, and aria-hidden
so the outer toggle remains the only action. The whole button rotates while expanded, so use a
collapsed/right-facing baseline for a directional override; only meaningful while `collapsible`),
`fullscreen-icon` (replaces the built-in glyph in the fullscreen toggle — the override replaces
_both_ the "expand" and "exit fullscreen" defaults, so the consumer owns that distinction, e.g. by
reading the `fullscreen` attribute; its assigned content is decorative, inert, and aria-hidden so
the outer toggle remains the only action; only meaningful while `expandable`), and one `view-{viewId}`
slot per `views` entry, used instead of the default slot

**CSS parts:** `base`, `header`, `title`, `icon` (wrapper around the `start` slot, hidden entirely when
empty), `label-group` (wrapper around the label and sublabel), `label-row` (row holding the label and
the `label-end` slot), `label-end` (wrapper around the `label-end` slot, hidden entirely when empty),
`label`, `sublabel`, `actions`,
`view-toggles` (the header toggle-button group, only rendered when `views` is non-empty),
`view-toggle` (a single view toggle button), `view-icon` (a decorative view glyph whose rendered
subtree is inert and aria-hidden, leaving the toggle as the sole action), `view-label`
(a view's visible label), `collapse-button`, `fullscreen-button`, `body`, `backdrop`

Header items wrap when needed to keep ordinary slotted actions at their intrinsic size, while
keeping caller actions, view toggles, and built-in collapse/fullscreen controls grouped together
instead of splitting them across separate rows. Both
header rows (`actions` and `view-toggles`) scroll horizontally on their own when their content is
still too wide, and each independently paints a `--lr-scroll-fade-size` edge fade while — and only
while — it actually overflows, so a clipped row reads as scrollable rather than truncated. The
overflow is measured, not assumed: a row that fits is left unmasked, and adding or removing a
slotted action re-measures the `actions` row even while it stays populated. Under forced colors the
pressed view toggle paints `Highlight`/`HighlightText`, at rest and while held. The panel renders
no template whitespace, so an inherited `white-space: pre*` adds no blank lines to the body or a
view pane.
Forced-colors mode disables those decorative masks while retaining the native scroll owners. The
body is the block-axis scroll owner whenever the widget receives a constrained height, so the
header remains fixed while deep body content scrolls.

For the docked frame, `--lr-widget-bg`, `--lr-widget-border-color` and `--lr-widget-radius`
control the fill, border and corners. `--lr-widget-header-divider` (default `var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`) is the header's bottom rule as a border shorthand; `none` removes it. `--lr-widget-header-align-items` (default `center`) aligns the title and controls across the header's
flex line. `--lr-widget-title-min-inline-size` (default `min(50%, var(--lr-size-8rem))`, or `0`
when actions or view toggles wrap) sets the minimum inline size of `[part="title"]`. The title's
primary label reads `--lr-widget-label-font-size` (default `inherit`),
`--lr-widget-label-font-weight` (default `var(--lr-font-weight-semibold)`),
`--lr-widget-label-line-height` (default `inherit`), and
`--lr-widget-label-white-space` (default `nowrap`). Set white space to `normal` to allow a long
label to wrap (`overflow-wrap: anywhere` keeps unbroken strings inside the header). `--lr-widget-header-padding`, `--lr-widget-body-padding`
and `--lr-widget-gap` override the size tier's padding and header gap. `--lr-widget-body-gap`
(default `normal`) spaces the elements of a `fill-body` body. The selected view has a
visible outline in forced colors. Collapsing a body that held focus returns focus to its toggle.

**Themeable custom properties:** `--lr-widget-overlay-color` (default `var(--lr-color-overlay)` —
the fullscreen backdrop scrim color), `--lr-widget-fullscreen-inset` (default per side
`max(var(--lr-space-l), <safe-area inset>)` — the fullscreen `[part="base"]` inset; the
`fullscreen-inset` attribute overrides it), and `--lr-widget-backdrop-inset` (defaults to `0` so
the modal backdrop covers the viewport; the `backdrop-inset` attribute overrides it), plus shared
tokens (`--lr-space-*`, `--lr-color-border/-border-subtle/-surface/-text-quiet`,
`--lr-radius`, `--lr-shadow`, `--lr-icon-button-size`, `--lr-focus-ring-*`).

Use `--lr-widget-fullscreen-inset-block` and `--lr-widget-fullscreen-inset-inline` for one
value per axis or a start/end pair. Their defaults reserve the larger of `--lr-space-l` and
the corresponding safe area on each side. The individual `--lr-widget-fullscreen-inset-block-start`,
`--lr-widget-fullscreen-inset-block-end`, `--lr-widget-fullscreen-inset-inline-start` and
`--lr-widget-fullscreen-inset-inline-end` properties override their axis values.
Inline edges follow the widget's direction. The physical `--lr-widget-fullscreen-inset` shorthand
takes precedence over every logical edge, including when set via the `fullscreen-inset` attribute.

Three properties style the pressed view toggle: `--lr-widget-view-toggle-active-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-widget-view-toggle-active-color` (default
`var(--lr-color-brand)`), plus `--lr-widget-view-toggle-active-border-color` (default
`transparent`) — the background, text, and border color of the `aria-pressed="true"` toggle. All three
are **state hooks**: declared as inline `var()` fallbacks at the point of use and never on `:host`,
so setting any of them on the element _or on any ancestor_ reaches the toggle. That shape exists because
`::part(view-toggle)[aria-pressed='true']` is not valid CSS — Shadow Parts forbids an attribute
selector after `::part()`.

`--lr-widget-view-toggle-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-widget-view-toggle-hover-color` (default `var(--lr-color-text)`) are the same shape for the
_hover_ state, and the `:hover` rule wraps its selector in `:where()` so a consumer's own
`::part(view-toggle):hover` override wins without `!important`.

`--lr-widget-collapse-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-widget-collapse-button-hover-color` (default `var(--lr-color-brand)`), plus
`--lr-widget-fullscreen-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-widget-fullscreen-button-hover-color` (default `var(--lr-color-brand)`), are
the same inline-`var()`-fallback shape for `[part="collapse-button"]` and `[part="fullscreen-button"]`
respectively; each button's pressed fill mixes from its own `-hover-bg` token. Without them,
retinting the library-wide `--lr-color-brand-quiet`/`--lr-color-brand` tokens to change only the view
toggle's hover (the reason the view-toggle pair above exists) would also repaint these two buttons;
each has its own scoped escape hatch, independent of the other and of the view toggle.

**Optional peer deps:** none.

```html
<lr-widget label="Load profile" sublabel="Last 7 days" collapsible expandable>
  <span slot="actions"><button>Refresh</button></span>
  <div>Panel body content — a chart, a table, anything.</div>
</lr-widget>
```

While `fullscreen`, `[part="base"]` (not the host itself; an internal native dialog when the widget opens
outside an existing native modal) takes `role="dialog"` + `aria-modal="true"`
(with `aria-label`, including an explicitly empty value, taking precedence; otherwise the `label`
property, slotted label, then `"Fullscreen panel"` supply the name), document scroll is locked
(ref-counted, safe with multiple simultaneously-fullscreen widgets), and Tab/Shift+Tab are bounded
to the panel's own focusable content (`actions` slot → view toggles → collapse/fullscreen buttons → body slot,
matching visual tab order — resolved shadow-piercingly, so a slotted custom element's real
focusable target inside its own shadow root is found too) so keyboard focus can't escape to page
content hidden behind the backdrop. Escape or clicking the backdrop exits fullscreen and returns
focus to whichever button triggered it. Set `fullscreen-inset` (e.g. `"0 0 0 240px"`) to reserve
panel space for a persistent sidebar/toolbar while the default backdrop still covers the complete
viewport. Set `backdrop-inset` explicitly only when the scrim should leave the same frame open. Set
`size="s"` for tighter header/body padding.

The collapse-button `aria-label` is one constant name in both states, with `aria-expanded`
carrying the state: `appRailItemToggle` (`'Toggle {label}'`) with the widget's `aria-label`,
`label` or slotted label text, or `panelToggle` (`'Toggle panel'`) for an unlabeled widget. The
fullscreen button is qualified the same way through `widgetExpandToFullscreenWithLabel` (`'Expand
{label} to fullscreen'`) and `widgetExitFullscreenWithLabel` (`'Exit fullscreen: {label}'`),
falling back to `widgetExpandToFullscreen`/`widgetExitFullscreen` without a label, so several
widgets on one dashboard expose distinguishable controls.

**Known gotchas:**

- entering fullscreen records the document and every scrolling ancestor's position (shadow roots
  included); leaving restores them with `behavior: 'instant'`, so a page that reflows behind the
  top layer does not strand the reader elsewhere. The slotted content's own scroll is untouched.
- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if `fullscreen` was still `true`
  across the move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no update in
  between, so `willUpdate()` alone wouldn't otherwise notice.
- `collapsed` hides the body via `hidden` rather than an animated height transition — collapsing is
  instant, not a slide.
- an explicit `collapsed` assignment before the first update — an attribute, a property, or a
  framework binding, including one that pins the property to its own default `false` — always wins
  over a `storageKey`-restored value for that mount, and skips the restore entirely. For
  uncontrolled persistence, don't bind `collapsed`: read the restored value back after
  `updateComplete` and track further changes from `lr-toggle`, pushing the property down
  imperatively only for later external changes.

**Additional API surface:**

- `part="view-icon"` — Decorative icon content inside a view toggle.
- `part="view-label"` — Visible label text inside a view toggle.

---
