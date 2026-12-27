# Support policy

What "supported" means for `@aceshooting/lyra-ui`: which browsers, which Node versions, which
assistive technologies, and what evidence stands behind each answer.

Two categories run through this page and they are not the same thing:

- **Proven** — a CI job runs on it, on every commit, and a failure blocks the merge. The job is
  named.
- **Supported** — inside the compatibility window: a bug report against it is a bug we intend to
  fix. Not the same as tested.

Nothing on this page is proven by a human using the software. See
[`docs/accessibility.md`](accessibility.md) for the accessibility half of that admission.

---

## Browsers

| Engine | Supported from | Proven by CI |
|---|---|---|
| Chrome / Edge (Chromium) | **120** | Current Playwright Chromium — full suite; Chrome and Edge channels — contract subset |
| Firefox (Gecko) | **125** | Current stable — contract subset (CI `platform-contracts`) |
| Safari (WebKit) | **17** | Current stable — contract subset (CI `platform-contracts`) |
| Anything without native Custom Elements v1 + Shadow DOM (Internet Explorer, legacy Edge) | Not supported | — |

Mobile equivalents track their desktop engine: Chrome for Android ≥ 120, Safari on iOS ≥ 17.

**The floor is derived, not tested.** CI only ever runs the engines' *current stable* builds. The
version numbers above come from the platform features this library's source actually uses — Lyra
ships untranspiled ES2022 modules with no polyfills and no build-time downleveling, so a runtime
feature the source uses is a hard floor:

| Feature | Use in the shipped source | Raises the floor to |
|---|---|---|
| `color-mix()` | shared interaction and semantic-color layers | Chrome 111 · Safari 16.2 · Firefox 113 |
| `:dir()` | component direction and logical-control styling | **Chrome 120** · Safari 16.4 · Firefox 49 |
| `:has()` | component state and authored-content styling | Chrome 105 · Safari 15.4 · **Firefox 121** |
| `@container` / `container-type` | allocation-responsive component layouts | Chrome 105 · **Safari 16** · Firefox 110 |
| `ElementInternals` form association | form-associated controls | Chrome 77 · **Safari 16.4** · Firefox 98 |
| Popover API | native top-layer popup and focus behavior | Chrome 114 · Safari 17 · Firefox 125 |
| `Intl.Segmenter` | text search and quotes, toast, chart and gauge labels | Chrome 87 · Safari 14.1 · **Firefox 125** |
| Media query `change` events (`matchMedia().addEventListener`) | reduced motion and color scheme changes | Chrome 39 · Safari 14 · Firefox 55 |
| `inert` | widely, incl. the overlay manager | Chrome 102 · Safari 15.5 · Firefox 112 |
| `@layer` | the token cascade | Chrome 99 · Safari 15.4 · Firefox 97 |
| ES2022 output (`tsconfig` `target`) | the whole package | Chrome 94 · Safari 15.4 · Firefox 93 |

`Popover API` raises the Firefox and Safari floors; `Intl.Segmenter` needs the same Firefox version;
`:dir()` sets the Chromium floor.
Any change to the required platform features must update this support window in the same release.

There is deliberately **no `browserslist` field** in any published package. A browserslist implies a build
step that targets it; this package has none, so the field would describe nothing and drift silently.
This table is the support window.

`Intl.Segmenter` and media query `change` events have no fallback, which also affects two
environments that are not browsers:

- A custom Node build without `Intl.Segmenter` can no longer run the text code that splits
  characters. The official Node builds include it.
- A `matchMedia` test double that offers only `addListener` no longer reports changes. Give it
  `addEventListener` and `removeEventListener`.

### What the CI matrix actually runs

`.github/workflows/ci.yml` is authoritative:

- **`build-and-coverage`** — the complete `@web/test-runner` suite on Chromium (Playwright's pinned
  build), plus coverage floors, SSR render matrix, and DSD hydration.
- **`platform-contracts`** — a source-defined matrix running the curated `test:platform` subset.
  Node 22 covers Chromium, Chrome, Edge, Firefox, and Safari (WebKit). The exact browser/shard
  matrix lives in `.github/workflows/ci.yml`, and the exact test inventory is the `test:platform`
  script entry in `packages/lyra-ui/package.json` — those sources, not this summary, are the
  definition.
  The primary Node 22 packed-consumer jobs cover install, import, types, styles, tree shaking
  and framework recipes at the supported Node floor.

Every named browser therefore has blocking per-push contract coverage; Playwright Chromium also
runs the complete suite per push. Firefox and WebKit run the complete non-coverage suite weekly
through `.github/workflows/full-engine.yml`; before release, that workflow, the manually
dispatched `.github/workflows/test-all-browsers.yml` and the manually dispatched
`.github/workflows/quality-tools.yml` (flake hunt, mutation testing, bundle composition and the
published-release benchmark) must pass for the exact release commit, with
the browser workflow running the complete suite in all five named browsers. One known, deliberate gap remains:
WebKit silently drops a programmatic `addRange()` into a shadow tree, so cross-shadow text
selection is unverified there. A selection-dependent test added to `test:platform` needs the
documented WebKit guard first.

---

## Node

| | |
|---|---|
| Supported | **≥ 22** for every published package and contributor tooling |
| Proven by CI | Node 22 on primary and platform-contract jobs, including packed consumers |
| Module format | ESM only. No CommonJS entry point, no `require()` path. |

Node matters for building/testing this repository and for server-side rendering. The SSR
entry points (`@aceshooting/lyra-ui/ssr.js` and `ssr/all.js`) are exercised on Node by
`test:ssr`; `test:hydration` verifies the browser handoff. Browser-only capabilities begin
after hydration.

When a Node major reaches end-of-life upstream, dropping it here is a **semver-major** change for the
package, made together with an `engines.node` bump and an entry in this document.

---

## Assistive technology

| Assistive technology | Pairing | Verified |
|---|---|---|
| NVDA | Firefox / Chrome on Windows | **No** |
| JAWS | Chrome / Edge on Windows | **No** |
| VoiceOver | Safari on macOS / iOS | **No** |
| Narrator | Edge on Windows | **No** |
| Orca | Firefox on Linux | **No** |
| TalkBack | Chrome on Android | **No** |
| Dragon / voice control | any | **No** |
| Windows High Contrast (`forced-colors`) | Edge / Chrome / Firefox | **No** |

**No assistive technology has been verified against this library, in any pairing, and no such
verification is on record.** That is the complete state of it — not "pending", not "informal",
not "spot-checked". No screen reader runs in CI, and axe-core is a static rule engine that does not
approximate one.

What exists instead is documented in [`docs/accessibility.md`](accessibility.md): per-component
axe-core assertions, contrast and target-size gates, and a written role/name/state contract. Those
raise the floor; they do not substitute for a row in the table above.

**Changing a row to "Yes" requires a record**, not a recollection: the AT version, the browser
version, the OS, the date, the components exercised, and the findings — published here. Until a
release carries that record, the honest answer stays "No", and the project makes no screen-reader
support claim in its README, marketing, or release notes.

If you use one of these pairings, a bug report from you is the only mechanism that currently exists
for finding these defects. See "Reporting an accessibility bug" in
[`docs/accessibility.md`](accessibility.md#reporting-an-accessibility-bug).

---

## Engines outside the window

For a browser older than the floor above, or one with no native custom elements at all:

- **No fix is guaranteed.** An issue may be closed as out of window.
- **No polyfills ship.** The package will not add `@webcomponents/webcomponentsjs`, a `color-mix()`
  shim, or a transpiled legacy build. Applications that need one load it themselves, before Lyra's
  modules.
- **A pull request is welcome only if it is free** for in-window engines: no extra bytes in the
  default path, no extra runtime branch on a hot path, no second code path to maintain. A CSS
  `@supports` fallback usually qualifies. A JavaScript feature test usually does not.
- **Reporting still helps.** A report that names the exact failing feature is how the floor above
  gets corrected when it is wrong.

### When a `@supports` fallback may be dropped

A `@supports` guard exists to keep something usable on an engine that lacks the feature. It may be
removed when — and only when — **every engine in the support window above supports the guarded
feature unprefixed and unflagged**, i.e. the feature's support floor is at or below the Chrome 120 /
Firefox 125 / Safari 17 line.

Concretely:

1. Check the feature's per-engine availability (MDN's browser-compatibility table or the Baseline
   status; cite it in the pull request).
2. If any of the three window floors predates that availability, the guard **stays**. Raising the
   window to justify removing a guard is a legitimate move, but it is the window change that must be
   argued and versioned, not the guard removal.
3. If all three clear it, drop the guard and say so in the changeset. This is not a breaking change
   for in-window engines — by construction nothing rendered by them changes — so it belongs in a
   minor or patch release.
4. Never replace a `@supports` guard with a JavaScript feature test to sidestep this rule. The guard
   is cheaper and it fails in the right direction.

Do not add a `@supports` guard for a feature every in-window engine already has: it is dead weight
that reads as a live compatibility concern. Feature guards preserve usable fallbacks:
`lr-responsive-panel` retains a viewport-height cap when `dvh` is unavailable, and glass surfaces
retain an opaque fill unless standard or prefixed backdrop filtering is supported. The `dvh` unit
fails at computed-value time on engines that lack it, resetting `max-block-size` to `none` rather
than falling back gracefully.

---

## Changing this window

Raising any floor in the browser table, or `engines.node`, is a **semver-major** change for the
affected package. It lands with:

- the version bump and a changeset entry saying which engines left the window and why;
- this document updated in the same pull request;
- the root README's "Browser & Node support" section updated to match.

Lowering a floor (widening support) is a minor change and needs whatever guard or fallback makes the
claim true, plus a test that proves it.

---

## Related

- [`docs/accessibility.md`](accessibility.md) — what is enforced mechanically, what is not, and how
  to report an accessibility bug.
- [`SECURITY.md`](../SECURITY.md) — which released versions receive security fixes, and how to
  report a vulnerability privately.
- [`packages/lyra-ui/llms/shared/imports-and-registration.md`](../packages/lyra-ui/llms/shared/imports-and-registration.md#component-status-versioning-and-deprecation)
  — component status, semver, and the deprecation window.
- [`docs/agents/component-qualification.md`](agents/component-qualification.md) — the internal
  evidence a component must show before claiming `stable`.
- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — the authoritative job list behind every
  "Proven by CI" cell above.
