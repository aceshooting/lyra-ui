# AGENTS.md — contributor guide for AI coding agents working ON this repo

> **Scope:** agents modifying lyra-ui's own source; apps that only *depend on*
> `@aceshooting/lyra-ui` read `packages/lyra-ui/llms.txt` and `llms/` instead.
>
> Each section links a `docs/agents/` file with the full normative detail (patterns, incidents,
> rationale). **Read it before working in that area**; these one-liners are reminders only.

## What this is

`@aceshooting/lyra-ui` (version: `packages/lyra-ui/package.json`) is a free, clean-room Lit 3
web-component library: an open-source companion to Web Awesome reimplementing several WA **Pro**
components plus original extras. Non-negotiable:

- **Clean-room.** No WA Pro source was ever available or copied; behavior is original, seeded only
  from this org's own pre-existing hand-rolled components.
- **API-mirroring.** A component with a WA counterpart mirrors its public surface 1:1 under `lr-`,
  so migration is a mechanical `wa-` → `lr-` rename; others follow this library's conventions.
  `pnpm run migrate-wa` (`packages/lyra-ui/scripts/migrate-wa.mjs`, `test:migrate-wa`) is a
  best-effort consumer codemod, not a guaranteed 1:1 match.
- **Non-goals:** no WA fork, `wa-` prefix or WA branding; no React wrappers (the stack is unifying
  on Lit; React 19 runs custom elements).

## Workspace hygiene

Work in the primary checkout by default. Keep private coordination, repository names, local
workspace paths, customer information and host details out of tracked files, generated public
artifacts and publication metadata.

- Create temporary Git worktrees only under `../lyra-ui_worktrees/<name>` (for example,
  `git worktree add --detach ../lyra-ui_worktrees/<name>`) — never inside this checkout, as any
  other sibling of it, or under `/tmp/`. Keep dependency trees, builds and browser artifacts
  off RAM-backed temporary storage. Remove each task-owned worktree after integrating its work.

## Monorepo layout

Use the pnpm version pinned in [`package.json`](package.json). The published package supports
Node ≥ 22. Contributor generation, measured-quality, release and primary CI work use the exact
Node pinned in [`.nvmrc`](.nvmrc). Run `nvm use` first.

```
packages/lyra-ui/                 @aceshooting/lyra-ui, the library
  src/internal/                   LyraElement, FormAssociated, positioner, tokens, prefix, a11y
  src/components/<family>/<name>/ 11 family dirs (agent-tools, charts, conversation, data, forms,
                                  layout, media, overlays, retrieval, utility, viewers); not flat
  src/lyra.ts | src/all.ts        pure curated root barrel | generated registration side effects
  llms.txt                        consumer entry index
  llms/<family>/<tag>.md          AUTHORED, one file per component section; edit these and list new ones
                                  in <family>/order.json
  llms/shared/*.md                AUTHORED focused cross-cutting guides; build-llms writes
                                  llms/shared.md, an index that keeps its old anchors
  llms/00-*                       AUTHORED generated-reference intro prose
  llms-full.txt, llms/{index,tokens,peers,migration,<family>}.md, llms/components/<tag>.md
                                  GENERATED; never edit, CI diffs them
packages/lyra-flags/              optional <lr-flag> SVG companion (Noto Emoji, Public Domain)
packages/lyra-docs/               public experimental editor companion; viewers stay in lyra-ui for now
packages/lyra-gen/                catalog, generated-view and saved-dashboard companion (3.x stable; A2UI candidate experimental)
packages/lyra-live/               provider connectors, agent loop, <lr-live-chat>, server handler; no provider SDKs
packages/lyra-map/                optional modular map renderer and shared module worker; generated from pinned source
packages/lyra-3d/                 optional WebGL engines (three.js) behind opted-in 3D views; loaded lazily
packages/lyra-ide/                editor data (custom-elements/web-types/vscode-*-data json), copied from lyra-ui at prepack
packages/lyra-cdn/                single-script-tag build (lit/tslib/floating-ui bundled, no import map); bundled from lyra-ui's dist; `pnpm --filter @aceshooting/lyra-cdn test` is its Playwright smoke test
packages/lyra-translations/       the 81 locale catalogs, assembled from lyra-ui's dist/translations (pseudo stay in lyra-ui)
docs/agents/                      detail behind this file's digests
.storybook/ | .agents/            Storybook docs site | Codex skill links + marketplace metadata
plugins/lyra-ui/                  AUTHORED skills + commands (single source); shared Codex/Claude
                                  plugin; skills/lyra-ui/references/ GENERATED
packages/lyra-ui/skills/          GENERATED npm-bundled skills for `npx --package @aceshooting/lyra-ui lyra-ui init-agents`, from
                                  plugins/lyra-ui (scripts/build-skill-bundle.mjs); refs -> llms/
skills/*.skill                    packaged skill bundles, GENERATED (all by ./package.sh)
```

After a doc change run `./package.sh` directly (it regenerates `llms/` first); `pnpm lint` misses
the packaged copy, CI's `static-checks` diffs it ([detail](docs/agents/ci-and-gates.md)).

## Dev commands and gates

From repo root; package-local forms in `packages/lyra-ui/`. Annotated commands, gate lists,
ordering, incidents: **[docs/agents/ci-and-gates.md](docs/agents/ci-and-gates.md)**.

```bash
pnpm install        # workspace install
pnpm build          # lyra-ui (with its map and 3D companions) first, then the other packages
pnpm test           # -r; builds lyra-ui first, then wtr
pnpm lint           # -r; full contract-policy chain + every tsc contract
pnpm lint:oxlint    # oxlint: type-aware over src, syntax-only over the .mjs tooling (also a contract-policy gate)
pnpm check:architecture # dependency-cruiser layering rules (also a contract-policy gate)
pnpm manifest       # custom-elements.json
pnpm registrations  # verify lr-<tag>.ts entries; all.ts imports, allowlist, sideEffects, exports
pnpm plugin:sync    # lyra-ui version -> agent manifests + Claude marketplace entry
pnpm release:prepare # consume changesets, regenerate version-derived files; no commit/tag/push
pnpm docs           # Storybook on localhost:6006
pnpm create:component --family utility --name status-panel  # validated scaffold
./scripts/test.sh   # complete 3-engine + SSR/visual sweep; before publishing, not per commit
```

The scaffold takes an unprefixed name, enrolls every authored inventory/docs surface, and runs a
three-engine baseline: **[docs/agents/component-scaffold.md](docs/agents/component-scaffold.md)**.

Qualification ledger and evidence rules: **[docs/agents/component-qualification.md](docs/agents/component-qualification.md)**.

- `packages/lyra-ui/package.json#scripts.contract-policy` and `.github/workflows/ci.yml` are the
  authoritative gate lists; reproduce CI failures in that order, never from a prose copy.
- Before every release, run `./scripts/upgrade.sh` with the pinned Node (reuse the author's completed
  run for this release; never run it concurrently), commit the verified dependency update, then
  `pnpm release:prepare`. No dependency changes after release qualification
  ([detail](docs/agents/ci-and-gates.md#release-integrity)).
- **Quality tools** (`quality-tools.yml`) is release qualification, like Test All Browsers and the
  full-engine suite: flake hunt (a test failing its first attempt in 2 of 3 runs fails; one failure
  warns), a full Stryker run over `lyra-map`, bundle composition, and the tachometer A/B benchmark
  against the latest published release (fails when a workload's 95% interval lies entirely above a 10%
  slowdown). Dispatch it once on the release candidate before `pnpm release:prepare` to see problems
  while a fix is still a plain commit; the run that qualifies is the one on the release commit
  ([detail](docs/agents/ci-and-gates.md#quality-tools-quality-toolsyml)).
- **Public head-to-head benchmark suite:**
  [`aceshooting/lyra-ui-benchmarks`](https://github.com/aceshooting/lyra-ui-benchmarks) runs
  reproducible Chromium CDP runtime, memory, and esbuild gzip/brotli bundle comparisons against 14
  pinned open-source libraries plus 10k–100k stress sweeps. Set `LYRA_UI_REPO=<path>` to benchmark an
  unreleased built checkout locally, and refresh the published-package report after each release
  ([detail](docs/agents/ci-and-gates.md#quality-tools-quality-toolsyml)).
- Release flow: `pnpm release:prepare`, `pnpm release:budgets` (version-stamped size budgets), review,
  commit `chore(release): <pkg>@<version>`, push to main, then dispatch `test-all-browsers.yml`,
  `full-engine.yml` and `quality-tools.yml` together on main for that exact commit (default inputs:
  the Quality tools run must include the A/B benchmark). Push CI, all Test All Browsers aggregates,
  all full-engine shards and all four Quality tools jobs must pass on that exact commit; then
  `gh workflow run release.yml --ref main` requires all of them, tags, releases and dispatches
  `publish.yml` (approve `npm-publish` per package; lyra-ui, lyra-ide, lyra-translations and lyra-cdn version
  together, so each lyra-ui release publishes all four). Nothing is tagged or published locally
  ([release integrity](docs/agents/ci-and-gates.md#release-integrity)).
- `./scripts/test.sh` sizes engine and coverage shards to every core but two; pin
  `TEST_SH_ENGINE_SHARDS` (a count) so a failing CI shard reproduces as the same-numbered local
  shard. `pnpm lint:parallel` without `CI_JOBS` likewise runs one job per lint command on CPU − 2.
- `prepack` stamps version metadata and regenerates editor data; CI freshness-checks it too.
- `check:hit-area` and `check:numeric-guards` block `pnpm lint`;
  `ls packages/lyra-ui/scripts/check-*.mjs` is the real inventory.
- Outside `contract-policy`: `check:build-artifacts` (in `build`; no maps in `dist`) and
  `check:coverage-floors` (after `test:coverage`; regenerate with `--write-floors`).
- Repo-wide hygiene runs in `static-checks` and `scripts/ci.sh`, not `pnpm lint`:
  `check:workflow-security`, `check:spelling`, `check:links`, `check:shell`, `check:file-sizes`,
  `check:workspace-deps`, `check:lockfile` and `check:sbom`. Fix the finding; extend
  `_typos.toml` only for a real domain term
  ([detail](docs/agents/ci-and-gates.md#repository-hygiene-checks)).

## Coding conventions — digest

Full rules: **[docs/agents/coding-conventions.md](docs/agents/coding-conventions.md)**.

- **File size: aim for 500 to 10k tokens** (2 to 40 KiB) per authored file. `check:file-sizes` fails above
  20k of code without comments (80 KiB; files recorded in `scripts/file-size-baseline.json` may only shrink) and fails a source
  module under 250 (1 KiB) that has one importer and no reason to be separate. Split by responsibility,
  never by line count or into a base-class chain; put a re-export, constant or single-use helper beside
  its only user ([bands and exemptions](docs/agents/coding-conventions.md#file-size)).
- Extend `LyraElement` (`src/internal/lyra-element.ts`), never `LitElement`.
- A deliberately unawaited promise is `void p` (`lint:oxlint` fails a floating or misused one). Code
  two components share lives in `src/internal`, never in one component's directory
  (`check:architecture` reports new cross-component imports).
- Never hard-code `"lr-"`: `tag()` / `defineElement()` (`src/internal/prefix.ts`).
- Inline styles go through the CSSOM so a `style-src` CSP without `'unsafe-inline'` holds: bind
  `styleMap()` from `src/internal/style-map.ts` (Lit's own writes the attribute on first render),
  adopt constructed sheets (`src/internal/adopted-styles.ts`); never `setAttribute('style')`, a
  template `style="..."`, or a created `<style>` (`check:source-policy` rule `inline-style`).
- Style values are `--lr-*` tokens (`internal/tokens.styles.ts`); raw hex/px only for
  algorithm literals, tokenized when data-driven.
- A `true`-defaulting boolean `@property` uses `trueDefaultBooleanConverter`.
- Numeric props reaching layout/`Intl`/canvas/timers use the `finiteNumber` family
  (`src/internal/numbers.ts`), never bare `isNaN()`.
- Attribute-backed numeric props use `converter: blankNumberConverter(<default>)` instead of
  `type: Number`, so a blank attribute keeps the default (`check:blank-numeric-attributes`).
- Closed string sets are colocated exported literal unions, never a TS `enum`; name a repeated
  union.
- Single-quoted literals outside templates (`check:source-policy`); printed types feed
  `check:pinned-upstream-manifests` verbatim.
- An interactive element with `part=` gets a `--lr-icon-button-size` min hit area; an icon-only one
  takes `iconCentring` (`check:icon-centring`).
- `rel` is settable, but the `target`-derived guard is not removable: merge author tokens, always
  strip `opener`, and force-add `noopener noreferrer` whenever `target` is set (reverse-tabnabbing
  vector otherwise). Never let `target` alone produce an anchor with no guard. Call
  `resolveGuardedRel()` (`src/internal/link-rel.ts`); never re-type the merge.
- Resolve canvas colors via `getComputedStyle` first; resolve token units live (`rem` → root,
  `em` → own `fontSize`), never `* 16`.
- Never `createElementNS` a custom element when cloning; check `localName.includes('-')`.
- Template nodes: `parentNode`, never `parentElement` (null under a `ShadowRoot`);
  `insertBefore()` in place still drops focus, so check position first.
- Reset transient open `@state` in `disconnectedCallback`.
- Escape/focus-return overlays use `activateOverlay()` (`src/internal/overlay-manager.ts`),
  never a raw `document` keydown listener.
- `this.emit()` (bubbles + composed); `{ cancelable: true }` only where code branches on
  `defaultPrevented`; library events are `lr-`-prefixed.
- Sibling `*.styles.ts`; `static styles = [LyraElement.styles, styles]`.
- `css`/`html` template comments are template text: no backtick, `${` or prose `*/`.
- Bind flush (`>${x}</tag>`) inside any element whose computed `white-space` preserves breaks;
  assert with `renderedTemplateWhitespace()` (`test/rendered-whitespace.ts`), never template text.
- Composed-child `exportparts` is on-demand: only the primary surface a consumer must style, with a
  collision-resistant prefix; never speculatively.
- A state paints from its own private var (public token folded in), never through the resting
  public token, and mixes hover/press from its own fill; an unqualified pointer token applies in
  every state, a state-named one owns its state (`check-interaction-states` rule 4,
  `state-fallback-ok:`). A press mixes from the public `*-hover-bg` token its hover paints (rule 5,
  `press-base-ok:`).
- Assert rendered CSS (`getComputedStyle`/hit test), never stylesheet text; only pseudo-classes
  follow `::part(x)`, so encode state in the part name; recursive self-rendering forwards every
  documented part via `exportparts`.
- Class modules stay side-effect-free; the one registration module per tag is
  `src/components/lr-<tag>.ts`; `pnpm registrations`
  generates root imports, both `sideEffects` forms and subpath exports; named root exports stay
  hand-curated.
- `FormAssociated` plus value adapters for value/default tracking; `FormControlController` for
  controls with their own checked, aggregate, or submitter lifecycle.
- JSDoc sits DIRECTLY above `export class Lyra*` or `cem` empties the entry; check
  `custom-elements.json`.
- Full/lean pairs (`x.class.ts`/`x-core.class.ts`) share logic via `x-shared.ts`.
- Never reference internal process (audits, codenames, severity ratings, client names, local
  paths) in comments or shipped docs; the npm tarball publishes them.
- License: MIT. TypeScript strict.

## Upstream parity and the shared vocabulary — digest

Binds components whose README `Mirrors` cell names a `wa-*`/`sl-*` tag, plus the shared
vocabulary. Full rules: **[docs/agents/upstream-parity.md](docs/agents/upstream-parity.md)**.

- Mirroring obliges the whole documented surface; each omission states a reason (class JSDoc, or
  `noCounterpart` in `scripts/fixtures/upstream-tags.json`).
- Never rename a mirrored member; add the upstream name as a second token/alias.
- The mirror covers an upstream's current API, not names upstream itself deprecated (wa `base`
  parts, `auto-width`): those are not kept; a `parts`/`attributes` rewrite in the mapping migrates
  them.
- Where upstreams disagree (`with-clear`/`clearable`), accept both, deprecate neither, test both.
- Never invert polarity (gated by `check-migration-coverage.mjs`) or change a default (ungated).
- README `Mirrors` cells are executable rewrite rules (`buildMirrorMap`), gated by
  `check-migration-coverage.mjs`.
- A Lyra-only deprecation record removed in a migration profile's `aliasRemovalMajor` lands with its
  `scripts/fixtures/lyra-renames.json` entry — `renames` only for an exact alias whose rewrite
  keeps a site's reach, otherwise `reviews` (`slotContent` for slot content) — or
  `check-migration-coverage.mjs` fails `pnpm lint` ([RFC 0003](docs/rfcs/0003-lyra-v21-migration-profile.md)).
- A capability an upstream exposes publicly never lives only in `src/internal/`.
- Refresh `upstream-tags.json` from upstream's published manifest with the pin bump; only names,
  versions and behavior prose cross over.
- `src/internal/variants.ts` owns `variant`/`appearance`/`frame`/`size`; never re-declare a
  shared member set locally (`check-style-vocabulary.mjs`).
- Slots `start`/`end`, form chrome `label`/`hint`, glyphs `<purpose>-icon`, everywhere.
- A surface change lands JSDoc + test + story + `llms/<family>/<tag>.md` + manifest/editor data together;
  `check-component-coverage.mjs` covers only the tag.
- Documented `llms/<family>/<tag>.md` defaults must match the manifest (`check:llms-defaults`,
  `llms-default-exempt:`).

## i18n, RTL, and theming — digest

A gap is a bug. Full rules: **[docs/agents/i18n-rtl-theming.md](docs/agents/i18n-rtl-theming.md)**.

- User-facing strings (incl. `aria-*`, `title`, `placeholder`, `alt`) go through
  `this.localize()`; caller data does not.
- Reuse `DEFAULT_STRINGS` keys; a component-prefixed key beats bending a generic one.
- Never a literal/unconditional 2nd-arg fallback for a `DEFAULT_STRINGS` key; it defeats
  `registerLyraLocale()` and the grep misses conditional-looking variants.
- Never show a raw caught `error.message` in an alert/status region (`LyraUserFacingError` aside).
- Interpolate via the 3rd `values` arg; never concatenate translated text.
- `Intl.*`/`toLocaleString` get `this.effectiveLocale`, never `'en'` or bare `undefined` (ungated).
- Never set `dir`; use `this.effectiveDirection` and logical CSS (`:host(:dir(rtl))` as escape).
- ArrowLeft/ArrowRight swap under RTL wherever the layout mirrors (a plot that keeps
  left-to-right order keeps visual arrows); glyphs mirror via the wrapping part, not the icon.
- Test the unregistered English fallback and that a `.strings` override reaches the DOM.

## Form-control completeness and native passthrough — digest

Full rules: **[docs/agents/form-controls.md](docs/agents/form-controls.md)**.

- Form-associated controls ship `label`/`hint`/`errorText` props + slots + parts like `lr-select`,
  unless documented as a bare primitive.
- A host `aria-label` wins over any computed internal accessible name.
- Native resizable text wrappers expose the resize vocabulary (incl. auto-grow) or document why not.
- Forward `spellcheck`/`autocapitalize`/`autocorrect`/`wrap`; re-emit internal `blur`/`focus`.
- Style `:host(:disabled)`, never `:host([disabled])`.
- Overriding `focus()`/`blur()` means also forwarding host `click()`.
- `disabled` gates every self-rendered sub-control.
- The required asterisk is `formControlRequiredMarker` (`src/internal/form-control.styles.ts`),
  never a re-typed `::after` or literal `<span>`.
- `formResetCallback()` restores the default, clears dirty flags, re-syncs validity; never blanks;
  `setCustomValidity()` survives it.
- `type="submit"|"reset"` needs `static formAssociated`, `attachInternals()`, and
  `requestFormSubmit()`/`resetForm()` on the owning form (`getForm()`).

## Optional peers and remote content — digest

Security-sensitive; ungated. Full rules:
**[docs/agents/peers-and-remote-content.md](docs/agents/peers-and-remote-content.md)**.

- Consumer `src`: `safeFetchUrlFor(this, url)` (judged by the owner document, never the global
  `location`) → `readResponseArrayBuffer`/`readResponseText` byte ceilings
  and entry/row caps → unconditional `DOMPurify.sanitize()` → generation-token guard after every
  `await`.
- Peer loaders validate the needed capability (named API, then default; `mod.default ?? mod`); a
  wrong sanitizer normalization silently no-ops.
- Load failure fails closed with a visible localized fallback and a separate light-DOM
  announcement; empty-but-valid is its own state, never the error path.
- New optional peer: `peerDependencies` + `peerDependenciesMeta.optional` + `devDependencies`.

## Accessibility, native contracts, responsive layout, motion, docs — digest

Release blockers for new components, bugs in existing ones. Full rules:
**[docs/agents/a11y-responsive-motion.md](docs/agents/a11y-responsive-motion.md)**.

- Name the element that owns the role; host `aria-label` and idrefs don't cross shadow roots.
- Stateful ARIA renders `"true"` and `"false"`; never Lit `?aria-*=` for it.
- Decorative icons `aria-hidden`; icon-only actions get localized names.
- Live-region announcements from `updated()`/`willUpdate()` guard the first update (`isMounting`).
- Roving tabindex skips disabled and inert (`closest('[inert]')`) targets, never zero tab stops.
- Tooltip-class disclosures open on keyboard focus only (`isKeyboardFocusEvent()`), described on
  any focus; editing popups, self-reveals, value feedback exempt.
- Announce via `AnnouncementSinkController` (`src/internal/announcer.ts`), never a shadow-root
  live region.
- Native wrappers forward meaningful native attributes, expose focus/selection/editing methods
  that keep value/validity in sync, and specify the event contract before implementation.
- Every `:focus-visible`/`cursor: pointer` part has a `:hover` rule (the most-repeated defect in
  this library's history).
- Internal state qualifiers go in `:where()`; target the node that receives the state.
- Respond to allocation: container queries (with `container-type` + tokenized
  `contain-intrinsic-inline-size`), 320px/long-content/shrink-to-fit coverage; dark mode keys off
  tokens/`data-*`, `prefers-color-scheme` only as fallback.
- Motion uses tokens and stops under `prefers-reduced-motion`; test both branches.
- API changes: JSDoc + tests + story + `llms/<family>/<tag>.md` + `pnpm manifest`, editor data,
  `./package.sh`; verify numbers by hand; helper examples import granular subpaths, never the root
  barrel.
- New or changed events: `pnpm run events` + `pnpm run framework-types` (`check:event-types`,
  `check:framework-types`).
- New `@deprecated`: a `component-metadata.json#deprecations` record (`kind: 'slot-content'` for
  deprecated content in a surviving slot, whose description must not start with "Deprecated"); a
  deprecated entry point or exported type goes in `#exportDeprecations`. This JSON is generated:
  author member records in `scripts/fixtures/component-metadata/families/<family>.json` and export
  records in the adjacent `exports.json`, then run `pnpm component-metadata`. A record after the current
  release tag uses `since: 'unreleased'` (stamped on the version bump; otherwise `since` ≤ current
  version); `removalNotBefore` clears one whole later major; no doc, JSDoc or message names the
  pending version.
- Cheaply observable deprecated usage (property/attribute set, tag connect, alias veto — never
  slotted content or styling hooks, which would ship in every bundle) calls `warnDeprecatedUsage()`
  (`src/internal/dev-mode-attribute-warning.ts`); tests seed or capture it with
  `test/expected-deprecations.ts` ([testing.md](docs/agents/testing.md)).

## Testing conventions — digest

Full rules and incidents: **[docs/agents/testing.md](docs/agents/testing.md)**.

- `wtr` + Playwright Chromium + `@open-wc/testing`; TDD failing-test-first; colocated
  `<name>.test.ts`.
- Local `pnpm test` is Chromium-only: use `WTR_BROWSER=firefox|webkit` for iframes, re-emitted
  events, pointer/`:active` state.
- Pointer state after `sendMouse` is racy per engine: `hoverUntilMatched()`
  (`packages/lyra-ui/test/wtr-mouse.ts`), then `waitUntil`; never read `:state(x)` synchronously
  after a press.
- After ANY `src/` change, tests included: rebuild, then
  `node packages/lyra-ui/scripts/generate-component-quality.mjs --write --measure-gzip`.
- Set up `oneEvent()` BEFORE the dispatch, or the test hangs.
- Move focus via `test/wtr-focus.ts` (`focusByKeyboard`/`focusAfterPointer`), never bare
  `.focus()` or synthetic focus events; window spies pre-arm `trackInputModality(document)`.
- Axe-check each component on its own tag AND populated/open states.
- Adversarial fixtures: focused keyboard activation, `dir="rtl"`, unsorted, dangling refs,
  shrinking data, pointercancel, reconnect.
- A reported failure already failed twice: fix or quarantine, never re-run and shrug.
  `WTR_RETRIES=0` shows first-attempt failures (only the flake hunt of Quality tools sets it).
- Pure validators, parsers and numeric helpers get a colocated `<name>.property.test.ts` (fast-check
  with `test/property-options.ts`: fixed seed, 200 runs, plain-data generators only).
- Never let a failing assertion carry a DOM node (the file hangs); compare ids/lengths.
- `?attr=${false}` can't reset a `true` default; use `.prop=${false}`.
- No `@sinonjs/fake-timers` under wtr; real timers with margins.
- Save and restore any stubbed browser global; use the shared `test/` helpers (`withClipboard()`,
  `enterForcedColors()`, `restoreLyraLocaleAfterEach()`), never a local copy
  (`check:test-assertions`).
- A new opt-in property gets an explicit unset-regression test.
- SSR-relevant behavior gets a hydrated case in `test/hydration/` via `ssrFixture()` (import it first;
  `pnpm build` then `pnpm test:hydration-fixtures`, three engines); unfixed defects use `knownDefect`.

## Process for multi-step work

Non-trivial work goes spec → plan → tasks: an approved spec (goals, non-goals, naming, success
criteria) precedes the plan; the plan has numbered tasks with checkbox steps, file lists and
interfaces; each task is implemented, then reviewed for spec compliance and quality until clean.
Specs, plans and ledgers stay out of version control.
