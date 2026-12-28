<!-- GENERATED from llms/overlays/lr-skeleton.md -->

# `lr-skeleton`

- **Import** `import '@aceshooting/lyra-ui/components/lr-skeleton.js';` (stable alias, registers tag)
- **Class** `LyraSkeleton`, unregistered from `@aceshooting/lyra-ui/components/overlays/skeleton/skeleton.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 2 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-skeleton`

Loading placeholder mirroring the Web Awesome/Shoelace skeleton surface under the `lr-` prefix,
with `text`/`circle`/`rect` geometry and opt-in `pulse`/`sheen` effects.

**Properties:**

- `shape: 'text'|'circle'|'rect' = 'text'` (reflected) — the canonical geometry vocabulary;
  exported as `LyraSkeletonShape`.
- `effect: 'pulse'|'sheen'|'none' = 'none'` (not reflected; the live value is exposed as
  `data-effect` on `[part~="base"]`) — animation is opt-in.
- `width?: string` and `height?: string` — CSS lengths; any other value is ignored
- `label?: string` — text announced when `announce` is set. Only absence uses the localized
  loading default; every explicit caller value—including `label="Loading…"`—is preserved
  literally. Prefer a description of what's actually loading, e.g. `label="Loading chart"`.
- `announce: boolean = false` (reflected) — opt one meaningful placeholder into a polite
  announcement of its label through the shared light-DOM sink (once after it mounts, and again
  when `label` changes), the same mechanism as `lr-callout`/`lr-empty`. The false default
  preserves the decorative bare Web Awesome/Shoelace skeleton contract and prevents repeated
  placeholders from producing duplicate announcements. The component adds no host role or shadow
  text; an author-supplied role remains authoritative.

**Events:** none.

**Slots:** none.

**CSS parts:** `base` and `indicator` are aliases on the same placeholder/animation surface.

**Themeable custom properties:** `--lr-skeleton-w`, `--lr-skeleton-h` (set/cleared by the
`width`/`height` properties; defaults `100%` / `var(--lr-size-1em)`),
`--lr-skeleton-color` (default `var(--lr-color-neutral-fill-normal)`), `--lr-skeleton-sheen-color` (default
`var(--lr-color-surface)`), `--lr-skeleton-border-radius` (default `var(--lr-radius)` for text and
rectangle shapes); upstream `--color`, `--sheen-color`, and `--border-radius` feed those same
values. The shared `--lr-transition-ambient` (default `1.8s ease-in-out`) controls the pulse/sheen
timing.

**Optional peer deps:** none.

```html
<lr-skeleton
  shape="circle"
  effect="pulse"
  width="3rem"
  height="3rem"
></lr-skeleton>
<lr-skeleton
  announce
  shape="text"
  effect="sheen"
  label="Loading name"
></lr-skeleton>
```

**Known gotchas:**

- Bare skeletons are decorative. In a repeated layout, set `announce` only on one meaningful
  placeholder or provide one parent status; leave every other child unannounced.
- no `lines`/`count` shorthand for "N lines of skeleton text" — stamp out N elements
  yourself.
- Respects `prefers-reduced-motion` and the application reduced-motion preference (both effects;
  a stopped sheen leaves no static highlight band) — safe to leave as-is for that concern. Under
  forced colors the placeholder keeps a `CanvasText` inset edge.

---
