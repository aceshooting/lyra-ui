<!-- GENERATED from llms/agent-tools/lr-tool-call-chip.md -->

# `lr-tool-call-chip`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tool-call-chip.js';` (stable alias, registers tag)
- **Class** `LyraToolCallChip`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/tool-call-chip/tool-call-chip.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 11 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tool-call-chip`

Event details include `invocationId` alongside `callId` for correlation.

A compact inline pill representing one tool/function call an agent made mid-conversation, e.g.
`web_search: Searching web…` with a `running` spinner. First-party invention (no Web Awesome
equivalent). It owns no detail surface of its own — activating it (click or Enter/Space while
focused) fires `lr-tool-call-chip-select`; a consumer wires that to opening a
`<lr-tool-result-dialog>` (or anything else) at the call site, keeping the chip reusable wherever
a compact call summary is useful, with or without a detail surface behind it.

Removing `category` or `summary` hides that optional text; assigning either attribute again restores
its content.

**Properties:**

- `name: string = ''` — the tool/function name, e.g. `web_search`
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the chip's button in place
  of its computed name (category, name, summary, status and duration); an empty or whitespace-only
  value keeps the computed name, since the button must stay named
- `displayName?: string` (attribute `display-name`, 21.1.0) — the application's own,
  already-translated label for the tool (e.g. `Lecture d’un fichier`). It replaces `name` in the
  visible `name` part and the chip's accessible name only; `lr-tool-call-chip-select` still reports
  the raw `name`. Unset or empty shows `name`
- `category: string = ''` — optional grouping label, e.g. `research`
- `status: 'pending'|'running'|'success'|'error'|'denied'|'incomplete' = 'pending'` (reflected) —
  drives the glyph, accent color, and `status-text`; same status vocabulary as
  `<lr-tool-result-dialog>` so a call's chip and its detail dialog always agree; `incomplete`
  (21.1.0) is a call that ended without a result (an interrupted stream, a cancelled run) and reads
  `Incomplete` (`statusIncomplete`) with its own static glyph in the neutral `pending` tone; an
  unknown value normalizes and reflects as `pending`
- `summary: string = ''` — short human-readable status text, e.g. `Searching web…`
- `durationMs?: number` (attribute `duration-ms`) — how long the call took, in milliseconds; the
  `duration` part is omitted entirely when unset
- `icon: string = ''` — literal icon hint (e.g. an emoji) rendered when the `status-icon` slot is empty;
  ignored once anything is assigned to `slot="status-icon"`
- `callId: string = ''` (attribute `call-id`) — unique identifier for this invocation, echoed back
  in `lr-tool-call-chip-select`'s detail so a listener can correlate the click with the call it fired for
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — shows the open detail tooltip in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in. No DOM node moves; it leaves the top
  layer once it settles closed, applies live while open, and without Popover API support keeps its
  ordinary `z-index`.
  The tooltip stacks at the chip's leased `--lr-overlay-stack-index`, falling back to
  `--lr-layer-dropdown`

**Events:** `lr-tool-call-chip-select` (`detail: { name: string; callId: string; invocationId: string }`) — fired on
click or Enter/Space activation of the pill, exactly once per activation.
It is the only event of an activation.

**Methods:** `focus(options?)`, `blur()`, and `click()` delegate to the internal native chip
button, so programmatic focus/activation reaches the same semantic owner as pointer and keyboard
interaction.

**Slots:** default (rich tooltip/detail content — e.g. the tool's raw arguments or a short preview —
shown in a floating tooltip on hover or keyboard focus (the focused control matches `:focus-visible` and no pointer press preceded it); nothing renders at all, no hover affordance, when this
slot is empty), `status-icon` (overrides the built-in per-status glyph; otherwise the `icon` prop or
built-in glyph appears)

**CSS parts:** `base` (the clickable `<button>`), `icon`, `label` (wrapper around `category`, `name`,
`summary`), `category`, `name` (the tool name, or `display-name` when set), `summary`, `meta` (wrapper around `status-text` and `duration`),
`status-text`, `duration`, `tooltip` (the floating detail popup, only meaningful while open)

**Themeable custom properties:** `--lr-tool-call-chip-spin` (default `var(--lr-duration-ambient) linear`,
i.e. `1.8s linear` at the shipped token value and `0.001ms linear` under
`prefers-reduced-motion` — running-icon animation duration/timing) and `--lr-transition-ambient`
(default `1.8s ease-in-out` — pending-icon pulse duration/timing).
`--lr-tool-call-chip-accent`, `--lr-tool-call-chip-bg`, and `--lr-tool-call-chip-border` are public
component hooks whose private defaults follow `status` (e.g. `pending` and `incomplete` →
`--lr-color-text-quiet`/`--lr-color-surface`/`--lr-color-border`; `running` → brand; `success` →
success; `error` → danger; `denied` → warning). Set them on an ancestor to retheme a subtree or
directly on one chip; either public value remains authoritative in every status. Shared tokens
referenced: `--lr-color-text-quiet`, `--lr-color-surface`, `--lr-color-border`,
`--lr-color-brand`/`-brand-quiet`, `--lr-color-success`/`-success-quiet`,
`--lr-color-danger`/`-danger-quiet`, `--lr-color-warning`/`-warning-quiet`, `--lr-color-text`,
`--lr-space-xs/-s/-m`, `--lr-radius-pill`, `--lr-shadow-m`, `--lr-focus-ring-*`,
`--lr-transition-interactive`.

> Retheming a group of chips from outside `<lr-tool-call-chip>` (e.g. per-tool or per-status
> colors)? Set the component hooks above on their ancestor wrapper. Use `--lr-theme-*` instead only
> when changing a shared semantic palette input for the entire subtree.

The anchored detail tooltip is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` (16.0.0) — the detail tooltip reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-tool-call-chip>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset chip beneath it.

**Optional peer deps:** none.

```html
<lr-tool-call-chip
  name="web_search"
  category="research"
  status="running"
  summary="Searching web…"
  duration-ms="820"
  call-id="call_123"
>
  <code>{"query": "lyra ui components"}</code>
</lr-tool-call-chip>
<script type="module">
  document
    .querySelector("lr-tool-call-chip")
    .addEventListener("lr-tool-call-chip-select", (e) => openDetail(e.detail.callId));
</script>
```

The default slot's tooltip uses `'top-start'` placement, and
appears/disappears instantly
on hover or keyboard focus, and on blur/mouseleave, with no fade transition and no "pointer moved into the tooltip"
tracking — it's documented as read-only preview content, not an interactive surface meant to retain
focus of its own. `denied` gets its own warning-toned glyph and color (a policy rejection, not a
runtime failure) distinct from `error`'s danger tone, matching `<lr-tool-result-dialog>`'s
identical status vocabulary so a call reads the same way in both places. Duration formatting is
sub-1000ms `"820ms"`, else trimmed to at most one decimal of seconds (`"1.5s"`, `"2s"`).

**Known gotchas:**

- meaningful default-slot text or element content enables the preview tooltip; whitespace-only
  text does not. A text preview needs no wrapper, and the preview remains inert and noninteractive
- the native button keeps its purpose-specific generated name (`"name — summary — Status —
duration"`) unless a non-empty host `aria-label` replaces it (see `accessibleLabel`); an
  explicit empty host label never leaves the actionable button unnamed
- the `status-icon` slot is decorative by contract. Its wrapper is both `aria-hidden` and `inert`, so do
  not place links, buttons, or other controls there; use the chip activation or detail slot instead
- Escape only dismisses the tooltip when it's open; it does not fire any event or otherwise affect
  `status`/`open` state, since the chip has no "open" state of its own beyond the tooltip
- An open tooltip participates in shared Escape ordering even while only hovered, deferring to a
  genuinely topmost overlay opened on top of it

---

**Pointer-state tokens:** `--lr-tool-call-chip-hover-border-color` (default `var(--lr-color-brand)`).
