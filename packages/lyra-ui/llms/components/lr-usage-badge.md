<!-- GENERATED from llms/conversation/lr-usage-badge.md -->

# `lr-usage-badge`

- **Import** `import '@aceshooting/lyra-ui/components/lr-usage-badge.js';` (stable alias, registers tag)
- **Class** `LyraUsageBadge`, unregistered from `@aceshooting/lyra-ui/components/conversation/usage-badge/usage-badge.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 7 parts, 6 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-usage-badge`

Compact, static resource strip for one message or run — tokens in/out, cost, latency — with a
hover or keyboard-focus tooltip breakdown. Purely formatting: computes no counts, rates, or prices; every segment
is independently optional, and with nothing set, nothing renders at all (not even a focusable shell).
The tooltip reuses `lr-tool-call-chip`'s hover/keyboard-focus/Escape/`aria-describedby` contract
wholesale; focus of any kind describes the badge, and a host `aria-describedby` is merged with it.
Not `lr-context-meter` (occupancy of a fixed capacity); not `lr-generation-metrics` (live, with a
Stop button) — this is static after the fact.

Removing `cost-text` or `summary` safely omits that content; explicit empty values remain empty and
later values restore it. An open tooltip participates in shared Escape ordering even while only
hovered, and dismissal preserves focus elsewhere.

**Properties:** `tokensIn?: number` (attribute `tokens-in`) — input tokens, normalized to a
non-negative integer, locale-formatted; segment omitted while unset/non-finite. `tokensOut?: number`
(attribute `tokens-out`) — same rules. `costText: string = ''` (attribute `cost-text`) —
pre-formatted cost (e.g. `"$0.012"`), rendered verbatim. `latencyMs?: number` (attribute
`latency-ms`) — formatted with the shared duration algorithm (`820 -> "820ms"`, `1500 -> "1.5s"`), or
`formatLatency` when set. `formatLatency?: (ms: number) => string` — overrides the built-in duration
algorithm (which has no minutes/hours tier) in both the visible strip and the tooltip row; mirrors
`lr-activity-feed`'s `formatTimestamp` convention, including the fallback to the built-in text
when it throws or returns `null`/`undefined`. `abbreviate: boolean = false` (reflected) — token
counts render via `Intl.NumberFormat` `notation: 'compact'` (`12345 -> "12K"`); the tooltip always
shows full grouped figures. This badge has no density mode: use `abbreviate` for compact counts; a `compact` attribute is inert. `summary: string =
''` supplies visible fallback text when no built-in segment is present. `topLayer: boolean = false`
(attribute `top-layer`, reflected) — shows the open breakdown tooltip in the browser top layer,
placed `fixed`, so it paints above a sibling surface stacked higher than a `z-index`ed fixed or
sticky header, toolbar or rail it sits in; no DOM node moves, it leaves the top layer once it
closes, applies live while open, and without Popover API support keeps its ordinary `z-index`. The
tooltip stacks at the badge's leased `--lr-overlay-stack-index`, falling back to `--lr-layer-dropdown`.

**Slots:** `summary` — visible summary when no built-in segment is set (takes precedence over the
property); `details` — extra rows appended below the built-in tooltip breakdown (e.g. cache-read
tokens). Interactive descendants are inert because this is a tooltip, while their accessible text
(the first 64 slotted nodes, up to 4,096 characters) is mirrored into the trigger description. Details without a visible summary remain non-focusable.

**CSS parts:** `base` (a focusable non-button `role="group"` only when content is both visible and
describable), `summary`, `tokens-in`, `tokens-out`, `cost`, `latency`, `tooltip`.

The anchored breakdown tooltip is a floating surface and paints from the **shared overlay-surface
family** (16.0.0): `--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`),
`--lr-overlay-border` (default `var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default
`var(--lr-shadow-m)`). None is declared on `:host`, so one declaration on `:root` — or on any
ancestor, to scope it — retints this surface together with every other floating surface in the
library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` (16.0.0) — the breakdown tooltip reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-usage-badge>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset usage badge beneath it.

`--lr-usage-badge-hover-bg` (default `var(--lr-color-surface-raised)`) is the hover background of a
focusable badge.

```html
<lr-chat-message message-role="assistant" status="sent">
  <lr-usage-badge
    slot="badges"
    tokens-in="1204"
    tokens-out="386"
    cost-text="$0.012"
    latency-ms="2350"
  ></lr-usage-badge>
  <lr-markdown></lr-markdown>
</lr-chat-message>
<script type="module">
  document.querySelector("lr-chat-message lr-markdown").content = answer;
</script>
```
