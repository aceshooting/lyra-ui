<!-- GENERATED from llms/retrieval/lr-research-progress.md -->

# `lr-research-progress`

- **Import** `import '@aceshooting/lyra-ui/components/lr-research-progress.js';` (stable alias, registers tag)
- **Class** `LyraResearchProgress`, unregistered from `@aceshooting/lyra-ui/components/retrieval/research-progress/research-progress.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-research-progress`

The default `limit` notice says that some earlier steps are not shown, without a count; an override of `researchProgressLimit` still receives `{count}`.

The shared `--lr-progress-track-color`, `--lr-progress-track-radius`, `--lr-progress-indicator-color`, and `--lr-progress-indicator-variant-color` hooks control the progress track and indicator.

`lr-research-progress` presents a read-only ordered list of host-owned research steps and an
aggregate completion progressbar. Each step has a stable `id`, visible `label`, optional
`description`. It renders its own `role="progressbar"` element and a native list, so a small
progress display need not load full control components. Its track and fill honor `--lr-progress-track-color`,
`--lr-progress-track-radius`, and `--lr-progress-indicator-color`; percentage formatting shares the
progress controls’ locale behavior. Shared row styling and status helpers keep its presentation aligned
with neighboring agent-work lists. Each step also has a
`status` of `pending`, `running`, `completed`, `failed`, or `incomplete` (a step that stopped
without finishing, such as a cancelled run; it shows the localized `statusIncomplete` text and is not
counted as completed; `cancelled` maps to this state), and an optional
nonnegative finite `sources` count. Source counts are displayed as supplied. The
shared success spellings `success`, `done`, and `complete` map to `completed`, and `error` maps to
`failed`. An unrecognized status renders as localized neutral “Unknown” rather than dropping the
step. The component keeps its research-specific status wording and `.strings` overrides. The
component does not search or infer state. Assign a new `.steps` array after host updates. The
component snapshots collection data, omits blank or duplicate identities after the first valid
record, and renders at most 100 steps: the newest running and failed steps first, then the newest others, and a `role="note"` limit notice reports the cut. An assignment over the shared collection limits keeps its newest steps, and the same notice reports that loss. `label` sets the visible group heading and names the group
unless a non-empty host `aria-label` owns it; the progressbar is always named from the label (the
localized default for an empty one). The `headingLevel` property and `heading-level` attribute
(`'2'` by default; `'none'` keeps the text without heading semantics) set the heading's level.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the `base` padding; `m` and larger keep the full padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `'card'` keeps the panel's bordered box; `'plain'` removes the border, corner radius and padding from `base`, for use inside an already-bordered container.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Semantic group containing the progress and step list. |
| `label` | Visible group heading. |
| `progress` | Aggregate completion progressbar. |
| `progress-label` | Localized completion percentage. |
| `list` | Ordered list of research steps. |
| `step` | One host-supplied step, keyed by `data-step-id`. |
| `step-label` | Host-supplied step label. |
| `step-copy` | Step label and optional description. |
| `description` | Optional host-supplied step description. |
| `status` | Localized controlled status. |
| `sources` | Localized source count for a step. |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid steps were supplied, or that the assignment lost steps. |

```ts
import '@aceshooting/lyra-ui/components/lr-research-progress.js';
import type { ResearchStep } from '@aceshooting/lyra-ui/components/retrieval/research-progress/research-progress.class.js';

const steps: ResearchStep[] = [
  { id: 'search', label: 'Search the library', status: 'completed', sources: 8 },
  { id: 'synthesize', label: 'Synthesize findings', status: 'running' },
];
element.steps = steps;
```
