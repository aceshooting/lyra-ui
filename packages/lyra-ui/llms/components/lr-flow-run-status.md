<!-- GENERATED from llms/data/lr-flow-run-status.md -->

# `lr-flow-run-status`

- **Import** `import '@aceshooting/lyra-ui/components/lr-flow-run-status.js';` (stable alias, registers tag)
- **Class** `LyraFlowRunStatus`, unregistered from `@aceshooting/lyra-ui/components/data/flow-run-status/flow-run-status.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `9.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 4 parts, 6 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-flow-run-status`

Execution-state presentation for a `lr-flow-canvas`: pushes a `FlowRunDecorations` map into the
resolved canvas (the canvas itself renders the node/edge paint) and renders a compact run-summary
strip. Summary/count text and slotted host chrome wrap within narrow allocations. Does not execute,
poll, or time anything — pure pushed state; `durationMs` is host-computed.

**Properties:**

- `for: string = ''` — id of the target `lr-flow-canvas`; empty resolves to the nearest ancestor
- `decorations: FlowRunDecorations = {}` (attribute: false) — a detached, deeply frozen readonly
  record bounded to 10,000 keys plus finite nested depth/entry budgets and pushed onto the resolved
  canvas; invalid statuses and records with unreadable `status`, `progress`, `durationMs` or `detail` fields are omitted independently, retaining valid neighbors, and consumers reassign the record after changes.
  Each `FlowRunDecoration` may also carry `statusVariant` (a host-defined state key, same rules as
  `lr-flow-node`'s `status-variant`) and `statusLabel` (its localized name); an invalid key or a
  blank label is dropped while the entry is kept
- `withoutSummary: boolean = false` (attribute `without-summary`) — omits the "{done} of {total}
  steps complete" strip, keeping only the decoration push. With nothing slotted either, the empty
  `base` drops its card chrome instead of painting an empty bordered strip.
- `label: string = ''` — accessible name for the summary strip
- `frame: 'card'|'plain' = 'card'` (reflected) — container treatment, on the library-wide `frame`
  vocabulary. `'plain'` removes the border, background, shadow, padding and radius, so a summary
  strip dropped straight into a host toolbar that already draws its own frame does not double it.
  `'card'` is the standalone floating-strip presentation. The canonical type is `LyraFrame`; there
  is no component-local appearance alias.

**Events:** none dispatched directly.

**Slots:** default — extra host chrome appended to the strip (e.g. a cancel button or a usage
badge).

**CSS parts:** `base`, `summary` (the "{done} of {total} steps complete" line), `count` (one per
status present, text + tone dot, never color-only; a decoration with a `statusVariant` counts under
its own chip after the built-in ones, named by its first `statusLabel`), `live-region` (a
visually-hidden, `aria-hidden` mirror of the last step-transition announcement).

`live-region` carries no live-region role of its own — it is a styling and inspection surface. The
announcement itself goes to the library's shared **light-DOM** polite region, appended to the
consumer's `<body>` and marked `data-lr-live-region="polite"`, because a live region inside a
shadow root is not reliably announced (JAWS with Firefox ignores one outright). Assert against that
document-level region rather than `::part(live-region)`. Each step is named like the canvas names
it (a non-blank `accessibleLabel`, then a non-blank `data.label`, then the id); more than five
simultaneous step changes are announced as the run summary instead of a list. A disconnected
element announces nothing, so the mirror keeps the last text actually announced.

**Themeable custom properties:** shared `--lr-flow-status-color` and the explicit
`--lr-flow-status-pending-color`, `--lr-flow-status-running-color`,
`--lr-flow-status-success-color`, `--lr-flow-status-error-color`, and
`--lr-flow-status-denied-color` hooks, also consumed by `lr-flow-node` and `lr-flow-minimap`.
Set the palette on a canvas/theme ancestor to keep all three presentations in sync. A
`statusVariant` paints from `--lr-flow-status-<variant>-color` (for example
`--lr-flow-status-skipped-color`) on all three, falling back to its `status` color while unset.
Under forced colors the count dots use `CanvasText`, beside their always-present text.

**Optional peer deps:** none.

```html
<lr-flow-canvas id="canvas" style="height:480px">
  <lr-flow-run-status slot="top-start" for="canvas"></lr-flow-run-status>
</lr-flow-canvas>
<script>
  document.querySelector("lr-flow-run-status").decorations = {
    a: { status: "success", durationMs: 820 },
    b: { status: "running", progress: 40 },
  };
</script>
```

**Known gotchas:**

- Purely a pushed-state conduit: it never starts, stops, or times a run itself — the host recomputes
  `decorations` (including `durationMs`) on whatever cadence its own execution engine ticks at.
- `for` resolution matches `lr-flow-minimap`/`lr-flow-controls`. A `for` written before the first
  update (a pre-upgrade property or a write right after `append()`) is still resolved and watched.
- Done-ness, the edge tone and the node's base paint always follow the built-in `status`; a
  variant only refines the name and color. Steps are announced by their `statusLabel` when they
  have one, and a variant or label change under an unchanged status is announced too. A host
  `aria-describedby` reaches the summary group.

```js
run.decorations = {
  fetch: { status: "success", statusVariant: "skipped", statusLabel: "Skipped" },
  approve: { status: "pending", statusVariant: "waiting", statusLabel: "Waiting for approval" },
};
// CSS: lr-flow-canvas { --lr-flow-status-skipped-color: var(--lr-color-neutral-fill-loud); }
```
- The public identity is `lr-flow-run-status` / `LyraFlowRunStatus`. The former overlay name is
  removed rather than retained as a second runtime tag or public type.

---
