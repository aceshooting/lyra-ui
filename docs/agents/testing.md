# Testing conventions — lyra-ui agent reference

> Detail behind the "Testing conventions" digest in [AGENTS.md](../../AGENTS.md).

Native mouse tests import `sendMouse`, `resetMouse`, `sendWheel` and `hoverUntilMatched` from
`packages/lyra-ui/test/wtr-mouse.ts` through their relative `.js` path. The shared helper orders
native actions, tracks held buttons and rounds every position to whole pixels (the command rejects a
fractional one), so aim a point at least one pixel inside its target. `resetMouse()` releases only those buttons, then moves the
pointer to the origin; it preserves keyboard focus and does not synthesize idle button releases.
An unpressed middle-button release can paste Linux primary-selection text into a focused input.
Do not mix the shared helper with `@web/test-runner-commands` mouse imports, which bypass its
button tracking. Keyboard commands such as `sendKeys` continue using that package.

Shared helpers live in `packages/lyra-ui/test/`; look there before writing one.
`check:test-assertions` (`check-test-helper-definitions.mjs`) fails a local copy of the names it
lists, a raw mouse import, and a test file that moves the mouse without calling `resetMouse()`. It also
fails a new fixed wait of 100 ms or more without a `wait-reason:` comment. Those most often
re-invented:

- `roundedCenterOf()` (`geometry.ts`): an element's centre in whole pixels, as `sendMouse()` takes it.
- `withClipboard()` / `stubClipboard()` (`clipboard.ts`): replace `navigator.clipboard` and restore it.
- `enterForcedColors()` (`wtr-media.ts`): returns `false` where the engine cannot emulate forced
  colors, so the test skips; after `true`, restore with `setForcedColors('none')`.
- `restoreLyraLocaleAfterEach()` (`active-locale.ts`): call once at the top level of a file that uses
  `setLyraLocale()`, so a failing test cannot leak its locale.
- `withSelectedRange()` (`shadow-selection.ts`): a programmatic selection inside a shadow tree, on
  every engine.
- `expectDevWarning()`, `captureDevWarnings()` and `rearmDevWarnings()` (`expected-dev-warnings.ts`):
  seed, capture or re-arm a once-per-page development warning. Deprecations have
  their own pair, described below.

- **Stack:** `@web/test-runner` (`wtr`) + `@web/test-runner-playwright` (Chromium launcher) +
  `@open-wc/testing` (`fixture`, `expect`, `oneEvent`, and axe accessibility assertions via
  `expect(el).to.be.accessible()`).
- **TDD, failing-test-first.** Every behavior change starts with a test that fails for the right
  reason. Commit after each green step.
- Test files are colocated siblings:
  `src/components/<family>/<name>/<name>.test.ts`. Run via `pnpm test` from repo root (fans out to
  every package) or `packages/lyra-ui/` for just this package;
  `pnpm test:watch` for iteration.
- **The complete test tree is a blocking strict-TypeScript surface.** Run `pnpm run
  check:test-types` from `packages/lyra-ui/`; it covers every colocated test, ambient declaration,
  and shared `test/**/*.ts` helper under `tsconfig.test.json`. Fix diagnostics with the real
  browser/test contract: complete platform fakes, explicit runtime guards, and precise private-seam
  interfaces. Do not make a red gate disappear with blanket casts, suppressions, relaxed compiler
  options, or narrower include/exclude patterns.
- **Scoping `wtr` to specific files needs the flag repeated, not comma-joined.** `pnpm test
  --files "a.test.ts,b.test.ts"` and `pnpm test -- --files "..."` both silently report "Could not
  find any test files." Working forms: repeat `--files` once per file (`pnpm test --files
  "a.test.ts" --files "b.test.ts"`), or bare positional args (`pnpm test -- a.test.ts
  b.test.ts`, matching `test:platform`'s own convention).
- Calling `oneEvent()` *after* a synchronous `dispatchEvent()` races and hangs — always set up
  the `oneEvent()` listener *before* triggering the dispatch.
- **Focus-modality tests use `test/wtr-focus.ts`** (`focusByKeyboard()` / `focusAfterPointer()`).
  Programmatic `.focus()` inherits the previous focus's `:focus-visible` state and the window's
  last recorded input, so it is order-dependent in a shared wtr page. Synthetic focus events never
  open a keyboard-gated surface (the focused-element check rejects them); a test whose subject is
  not focus drives the ungated hover path (`mouseenter`/`pointerenter`) instead. A test that spies
  on `window.addEventListener` must pre-arm with `trackInputModality(document)` or connect a
  fixture first, because the first connected Lyra element arms permanent window listeners.
- Every component gets at least one axe check in addition to behavior tests, **run against the
  exact instance of its own tag mounted by that test** — not a sibling or a separate fixture.
  `check:qualification` enforces same-test, same-instance evidence, or a narrowly scoped recorded
  exception for a component with no distinct data-bearing/open state.
- **Run axe against a verified populated/open state, not just the empty default render.** The DOM
  carrying most a11y risk — open dialog chrome, data rows, an expanded listbox,
  highlight/overlay layers, status footers — often doesn't exist in a freshly-constructed
  component. Two traps make an
  empty-state pass extra hollow: the chai assertion surfaces only axe *violations* and silently
  discards `incomplete` ("needs review") results (e.g. a prohibited `aria-label` on a role-less
  element is a hard violation only while that element has no text content), and a fixture that
  never actually reached the intended state passes vacuously. So: build the populated state,
  assert the state-specific part/element actually rendered, then
  `await expect(el).to.be.accessible()` — see the populated axe test in
  `src/components/data/table/table.test.ts` for the pattern. The coverage gate's substring check
  proves neither the own-tag instance nor the populated/open state.
- **A test that probes a shared global must scope its evidence to the component under test.**
  Patching a prototype hook (the `LitElement.prototype.willUpdate`/`updated` trick used to prove a
  component chains to `super`) and recording a bare `called = true` boolean is vacuous: almost every
  component mounts other Lit elements in its own shadow root (`lr-button`, `lr-live-region`,
  `lr-icon`, …), and any one of them trips the flag (a super-chain test then passes with and
  without the `super` calls). Record *which* element called
  (`calledBy[hook].add(this.localName)`, then assert the tag you care about) or capture the instance
  and compare identity. The same reasoning applies to any spy on a shared global — `Intl`,
  `matchMedia`, `ResizeObserver`, `DOMParser`, `fetch`: attribute each call to a caller before
  asserting on the count.
- **WebGL2-dependent cases gate through `requireWebgl2` (`test/webgl2.ts`).** Use
  `before(requireWebgl2)` or `requireWebgl2.call(this)`, never an inline `getContext('webgl2')`
  probe: it probes once per page, skips where WebGL2 is missing, and fails instead under
  `WTR_REQUIRE_WEBGL2=1`, which the headed Linux Firefox full-engine shards set.
- **"Module not fetched" checks use `fetchedModule()` (`test/resource-entries.ts`) with a
  `control`.** Resource timing silently stops recording once its buffer fills, so an absence check
  names a module the file certainly loaded and throws when that control is missing.
- **Prove every regression test discriminates.** A test written against an already-fixed defect is
  worth nothing, and the failure mode is silent. Temporarily revert the source change, re-run, watch
  it go red *for the stated reason*, then restore — and prefer reverting via the real source rather
  than a stubbed shortcut, so the revert exercises the same path the fix does. For a pure refactor
  with no observable behavior change, no discriminating test is possible; say so explicitly and lean
  on the existing suite passing unchanged instead of inventing a hollow one.
- **Adversarial fixtures.** Happy-path fixtures hide recurring bug classes; each interaction
  shape gets its matching hostile fixture:
  - Keyboard activation (Enter/Space) is asserted to act on the element that actually has focus,
    not on a hover-synced active index — hover moving an internal index otherwise silently
    redirects keyboard activation to the wrong item.
  - Direction-sensitive arrow-key handling gets a `dir="rtl"` fixture assertion — an LTR-only
    test passes even when the RTL arrow swap is missing or inverted.
  - Order-dependent components get an UNSORTED-input fixture — a pre-sorted fixture cannot tell
    "sorts correctly" apart from "assumes sorted input".
  - Reference-following components (idrefs, item keys, anchor targets) get a dangling-reference
    fixture — a missing target must degrade gracefully, not throw or emit broken ARIA wiring.
  - Roving-tabindex components get a fixture where the data shrinks below the focused index —
    the roving index must clamp, or the tab stop lands on an item that no longer exists.
  - Pointer-gesture components get a pointercancel-path test — real devices interrupt drags
    (touch scrolling, palm rejection), and an interrupted gesture must not leave stuck state.
  - Global reconnect/leak coverage lives in `src/lifecycle-contracts.test.ts`, but a component
    with nontrivial post-reconnect behavior still needs its own assertion — the global suite
    proves reconnect doesn't leak or throw, not that component-specific state resumes correctly.
- **A red test is reproducible, not noise:** the runner retries each failed test once (mocha
  `retries` in `web-test-runner.config.js`), so a failure that reaches the report already failed
  twice in a row. Flaky tests get fixed, or explicitly quarantined with a tracked reason — never
  re-run until green and shrugged at. The retry also hides a test that only passes on its second
  attempt; `WTR_RETRIES=0` switches it off (default 1), and the flake hunt
  (`scripts/flake-hunt.mjs`, [Quality tools](ci-and-gates.md#quality-tools-quality-toolsyml)) is the
  only lane that sets it. Reproduce a
  candidate with `WTR_RETRIES=0 pnpm exec wtr --files <file>`, repeatedly and under CPU pressure
  (`taskset`, below).
- **Reproducing a CI-only timing flake:** `taskset -c 0,1 <command>` (or similar CPU-count
  pinning) approximates GitHub Actions' constrained runners on a full-core dev machine — useful
  when two subsystems only race under CPU pressure. Separately, if a fix's own CI run fails on a
  *different* error than the one it targeted, check whether the job simply progressed further and
  hit the next unrelated pre-existing bug (`gh run view <id> --log-failed`, and `gh run list`
  against commits predating the fix) before assuming the fix itself was wrong.
- **Firefox native pointer tests require one page per browser process.** Separate browser contexts
  still share native pointer capture: a sibling page's mouse release can end another page's drag,
  and a sibling capture can receive another page's press. The runner enforces a one-page Firefox
  ceiling even with `WTR_CONCURRENCY`; use independent process shards for parallelism. WebKit/Safari
  retain the smaller of four pages or half the available CPUs by default. Their pointer commands
  do not force foreground because stealing it can suspend a sibling page's animation frames.
- **`noUnusedLocals`/`noUnusedParameters` can't see a field only read by a test.**
  `tsconfig.json` excludes `src/**/*.test.ts` from the strict-flags program, so a class field that
  looks write-only to `tsc` may be a colocated test's only observability seam. Before deleting a
  flagged field, grep the sibling `*.test.ts` for the same identifier — assert on observable
  output (or a shared cache/loader) instead of deleting the field and silently breaking the
  test's only assertion.
- For a role/control inside shadow DOM, assert accessible-name/state attributes on the actual
  semantic descendant as well as running axe. Include the false state for stateful ARIA and prove
  that any public host naming path reaches that descendant.
- Native-wrapper tests cover relevant attribute forwarding, form/reset/validity behavior, public
  focus/editing methods, and the exact bubbling/composed event contract. A rendered private
  native element is not proof that the host API works.
- **Rendered template whitespace: `renderedTemplateWhitespace(root, { allow })`** from
  `packages/lyra-ui/test/rendered-whitespace.ts` returns one string descriptor per
  template-formatting whitespace run that actually renders, walking `root` and every open shadow
  root below it (strings, never nodes, so a failing assertion stays cheap). A `Text` node is
  reported when all five criteria hold: (1) its style parent (assigned slot, else parent element,
  else shadow host) computes a preserving `white-space-collapse` (`preserve`, `preserve-breaks`,
  `preserve-spaces`, `break-spaces`; `white-space` `pre`/`pre-wrap`/`pre-line`/`break-spaces`
  where the longhand is missing); (2) it contains a segment break and is whitespace-only or starts
  or ends with a break run; (3) it has at least one client rect, so runs a flex or grid container
  drops and `display: none` subtrees are skipped; (4) its previous sibling is not a Lit child-part
  start marker (empty comment, `?lit$N$`, or SSR `lit-part`), so committed values that start or end
  with a newline are never reported; (5) `allow` does not accept it. Known limits: `unsafeHTML`
  output carries no marker, so Markdown assertions whose fixture has a fenced block pass
  `{ allow: inMarkdownCodeBlock }` (text under `pre[part~="code-block"]`); static text directly
  after a marker is skipped too; and only the rendered state under test is checked. Assert
  `.to.deep.equal([])` on the state a change fixes, including under a
  `<div style="white-space: pre-wrap">` wrapper for composers. The fourth lifecycle contract
  (`template-whitespace-contract` in `src/lifecycle-contracts.test.ts`) runs it on every root-barrel
  tag's default state.
- **A *failing* assertion whose `actual`/`expected` is a DOM node, `NodeList`, or any other
  non-structured-cloneable value hangs the whole test file** under `wtr`. Cause: `@web/test-runner-mocha`'s `collectTestResults` copies
  `err.actual`/`err.expected` *verbatim* into the `wtr-session-finished` message;
  `@web/dev-server-core`'s browser `sendMessage` serializes it with `stable()`, whose very first
  statement is `structuredClone(obj)`; `structuredClone` throws `DataCloneError` on any DOM
  value, so the message is never sent, the session never finishes, and the file reports
  `0 passed, 0 failed` only when the per-file `testsFinishTimeout` expires, with no per-test detail. Chai's own message formatting is fine (~2 ms), and deleting
  `actual`/`expected` off the caught `AssertionError` before rethrowing makes the identical
  failure report instantly. **Never assert on a DOM node/NodeList directly unless the assertion
  is guaranteed to pass** — compare an id, a tag name or a
  count instead. Every matcher that leaves the asserted object as chai's `actual` has
  the same effect (`.to.equal()`, `expect(node).to.exist`, `.to.not.exist`, `.to.be.null`,
  `.to.be.undefined`, `.to.deep.equal(...)`); `.to.have.lengthOf(n)` and asserting `.length` are
  safe because chai passes a *number* as `actual`. The trap bites only during a TDD red phase —
  the assertion passes fine once the behaviour is right — so a hang immediately after writing a
  new test is almost always this, not the code under test. If a test file hangs with no
  informative output: bisect it (binary-split the `it()` blocks into scratch files until you
  isolate the one test), then either fix the underlying wrong expectation or restructure the
  assertion to compare something other than the DOM elements directly (e.g. an id/attribute). Two
  concrete traps that produce this: comparing `document.activeElement` against an element inside
  a shadow root (`document.activeElement` never drills into an *open* shadow root — compare
  against `theHost.shadowRoot.activeElement` instead, walking one `.shadowRoot` level per nesting
  depth); and asserting `outerShadowRoot.activeElement` equals an element nested *two* shadow
  roots deep (an outer component's own `shadowRoot.activeElement` only resolves as far as the
  *host* of a further-nested shadow tree, never the real focused descendant inside it — only
  `document.activeElement` walked all the way down, or a component's own shadow-piercing
  `getActiveElement()`-style helper, sees the true target).
- **WebKit silently drops a programmatic `window.getSelection().addRange(range)`** when the
  range's boundary nodes live inside a shadow tree — `rangeCount` stays `0`, no error. Chromium
  and Firefox both accept it, and `ShadowRoot.getSelection()` is Chromium-only, so there's no
  native WebKit equivalent; only real drag-selection works there. Run the assertion inside
  `withSelectedRange()` (`test/shadow-selection.ts`), which stands in a selection reporting the range
  when the engine refuses it, or guard with `if (selection.rangeCount === 0) this.skip()` (see
  `archive-viewer.test.ts`); otherwise the WebKit CI jobs redden.
- **`Blob.text()` silently strips a leading UTF-8 BOM, so it cannot verify one is present.** It
  decodes through the WHATWG Encoding Standard's UTF-8 decoder, whose default `ignoreBOM: false`
  removes a genuine `U+FEFF` at the start of the stream. A test asserting on `await blob.text()`
  therefore reads identical output whether the BOM was written or not — it cannot tell a working
  implementation from a broken one, and will happily go green against code that never wrote the mark.
  Decode with `new TextDecoder('utf-8', { ignoreBOM: true })` over `await blob.arrayBuffer()`, and
  cross-check the raw byte length (a 3-byte BOM plus the payload). This is only a test-observation
  trap, never a product bug (Excel reads raw bytes), but it makes the proving test vacuous.
- **WebKit implements `enterkeyhint`/`inputmode` as HTML attributes but leaves the matching IDL
  properties (`el.enterKeyHint`, `el.inputMode`) undefined.** A test that reads the JS property to
  confirm forwarding passes on Chromium/Firefox and silently proves nothing on WebKit — assert the
  rendered *attribute*, not the IDL property, when testing native-attribute forwarding across
  engines.
- **A `?bool-attr=${false}` binding can never set a reactive
  boolean property back to `false` once that property's own default is `true`** — Lit's
  boolean-attribute binding only *toggles the attribute's presence*, and removing an attribute
  that was never present fires no `attributeChangedCallback`, so the property stays at its
  constructor default. Assign `false` from a template with a **property** binding: `.boolProp=${false}`.
  A literal `bool-attr="false"` works on properties that use `trueDefaultBooleanConverter`; keep it
  where the markup contract is what you test. Grep for `?` bindings against any property whose class-field default is `true`
  before trusting a `?attr=${false}` test setup at face value. The authoring-side fix is a custom
  converter — see the `true`-defaulting boolean rule in
  [coding-conventions.md](coding-conventions.md).
- `@sinonjs/fake-timers` is **not supported or installed** in this test environment. Its CJS-only
  package fails under `wtr`'s browser-native ESM pipeline. Timer-driven tests use real timers with
  short, generously-margined thresholds; see `stream-status.test.ts` for the pattern. Add an
  ESM-compatible timer harness only when a future test genuinely cannot be reliable with real
  timers.
- **`waitUntil` polls every 10 ms here, not the helper's 50 ms.** `web-test-runner.config.js`
  rewrites the default `interval` of `@open-wc/testing-helpers` (an explicit `interval` still wins),
  because a condition that turns true just after a check otherwise costs a full 50 ms and the suite
  has thousands of waits. A predicate therefore runs up to five times as often: keep it free of side
  effects and cheap (no layout reads you would not want repeated); pass a longer `interval` when it
  is expensive.
- **A test that stubs a browser global saves and restores it** — `window.matchMedia`,
  `window.ResizeObserver`, `window.IntersectionObserver`, `window.MediaRecorder`,
  `window.AudioContext`, `navigator.mediaDevices.getUserMedia`. There is no sinon/fake-timers
  sandbox in this repo to auto-restore a monkey-patched global, so every author hand-rolls
  save/restore: assign inside a `try` block whose `finally` restores the saved original (or
  restore in `afterEach`). A leaked stub bleeds into later, unrelated tests and produces
  state-dependent failures.
- **Deprecated usage is seeded or captured, never left to warn.** A component that observes a
  deprecated usage (property/attribute set, tag connect, alias veto; never slotted content, because
  that detection would ship in every production bundle) calls `warnDeprecatedUsage(host, kind, name, replacement)`
  (`src/internal/dev-mode-attribute-warning.ts`; `kind`/`name` are the deprecation record's). The
  WTR page always installs Lit's dev-mode store, and under `WTR_STRICT_CONSOLE=1` — set by the
  full-engine, Test All Browsers and platform lanes, not by a plain local `wtr` run — the first
  `console.warn` of a page throws. The warning is once per page, so an unseeded file fails only in
  whichever shard happens to render the deprecated form first. `test/expected-deprecations.ts`
  covers both needs:
  - `expectDeprecatedUsage(tag, kind, name)` at module scope, before any fixture mounts, in every
    test file that still exercises the deprecated form (the compatibility tests an alias keeps
    until its removal). It seeds exactly that key into the existing store — the
    `expectStaleAttribute()` pattern — and leaves every other diagnostic armed.
  - `captureDeprecationWarnings([{ tag, kind, name }], async () => { ...; await el.updateComplete; })`
    to assert the warning itself. It re-arms the listed keys, returns every deprecation warning
    issued inside the body as `{ key, message }` (so `expect(captured).to.have.length(1)` also
    catches an extra one from a composed child), passes any other `console.warn` through so strict
    lanes still fail on it, and restores `console.warn` and the seeds even when the body throws.
    Pair each warns-once test with a replacement-spelling case that captures nothing.

  Reproduce with `WTR_STRICT_CONSOLE=1 WTR_BROWSER=<engine> pnpm exec wtr --files <file>`; a green
  plain local run proves nothing about these lanes.
- **Only the merged coverage summary is the library-wide headline.** `pnpm test:coverage` runs ten
  sequential shards, and Web Test Runner prints a `Code coverage: X %` line for each partial shard.
  Each such line is the arithmetic mean of that shard's statements/branches/functions/lines, not
  the complete suite. After the runner merges the shards, compute the release-wide mean from
  `coverage/coverage-summary.json#total`; `check:coverage-floors` separately enforces every merged
  per-metric floor. Because functions are a much smaller population than branches library-wide,
  one newly-covered function moves the merged mean roughly 5x more than one covered branch arm —
  sweep uncovered functions first when asked to raise "coverage." Some gaps are uncoverable by
  design (e.g. `ElementInternals` shim methods a component only attaches for the
  `<fieldset disabled>` cascade and never calls, or `toAttribute` converters on properties without
  `reflect: true`, which Lit never invokes) — don't chase those.
- **A test fixture with a missing required field can pass under `wtr` while failing `tsc`.**
  `wtr`'s esbuild pipeline strips TypeScript types at transform time, so an incomplete DTO fixture
  (e.g. missing a required `mimeType`) can run and pass the test while still failing `pnpm lint`'s
  `tsc --noEmit`. Type-check a batch of new test fixtures before committing, not just run them.
- **A failing coverage run points at `scripts/coverage-floors.json`.** A red "coverage threshold" line
  names the metric that dropped; cover the code you just added rather than editing the number. Floors
  are generated (`pnpm run coverage-floors`), never hand-written, and lowering one needs
  `--allow-lower`; see [Coverage floors](ci-and-gates.md#coverage-floors-scriptscoverage-floorsjson).
- **A newly-added opt-in property gets an explicit unset-regression test.** When an
  already-shipped component gains a new opt-in `@property`/attribute, add a test proving that,
  left unset, the component's rendered DOM/events/behavior are unchanged from before the property
  existed — don't just infer this from the property having a default value. Nothing automated
  catches the omission, and new-feature work naturally focuses on exercising the new behavior
  rather than proving the absence of a behavior change; `multi-split.test.ts`'s
  `'defaults to "container", leaving committed behavior unchanged'` and `heatmap.test.ts`'s
  equivalent are the pattern to match.

## Property tests (fast-check)

Pure validators, parsers, normalizers and numeric helpers get a colocated `<name>.property.test.ts`
beside their example tests. A property states
what must hold for every input ("splitting the stream anywhere never changes the output", "a clamped
value stays on its step grid", "an unterminated string cannot swallow later output") and fast-check
searches for the input that breaks it, which is how it finds the classes of input a hand-written table
forgets.

- Pass `propertyRuns()` from `test/property-options.ts` to `fc.assert`: a fixed seed makes every run
  replay the same inputs, so a failure reproduces anywhere and can never present as flake, and 200 runs
  keep the whole property suite near two seconds. fast-check prints the seed, the path and the shrunk
  counterexample on failure; while investigating, pass a larger `numRuns` or another seed in a scratch
  run, then fix the code and keep the counterexample as a plain example test too (a table of concrete
  inputs documents the bug, the property keeps the whole class closed).
- Await or return every `fc.assert` (also `fc.check`, `fc.sample`, `fc.statistics`), and every helper that
  runs one: fast-check reports a failure through a promise even when the predicate is synchronous, so a
  floating call passes while its property fails. `forEach` and `describe` drop the promise of their
  callback; use `for...of`. `check:test-assertions` (`check-awaited-properties.mjs`) covers every package.
- Generate plain data only. A failing assertion must never carry a DOM node (the file hangs), so do not
  aim `fc.anything()` at a component; test the pure function underneath.
- Compare against an independent oracle (a naive reference, an exact formulation, the browser's own
  answer), never a copy of the code under test. The mistakes to avoid when writing one: `0` and `-0`
  (compare with `===`), a non-finite ratio falls back to `0` rather than clamping, midpoint symmetry needs
  a floor of one subnormal step, and a tolerance must scale with the operands, not the cancelled result.

## Pointer-driven state

- **The local gate is Chromium-only and cannot see a contract that is absent on another engine.**
  Run `WTR_BROWSER=firefox|webkit pnpm exec wtr --files <path>` for anything touching an `<iframe>`,
  a re-emitted non-composed native event, or pointer/`:active` state — a full local single-engine
  sweep also catches what CI's *sharding* hides. (Firefox dispatches neither `focus` nor `focusin`
  on an `<iframe>` element for a programmatic `.focus()`; the element still becomes
  `shadowRoot.activeElement`, so a test that only asserts focus _moved_ passes with the events missing.)
- **Reading a pointer-driven `:hover`/`:active` state, or a transitioning paint, straight after
  `sendMouse` is racy per engine.** `sendMouse()` resolves when the synthesized command completes,
  which does not mean the browser has processed the resulting native pointer event — and a late
  layout settle can move the target out from under an already-dispatched position. Land the pointer
  with `hoverUntilMatched()` (`packages/lyra-ui/test/wtr-mouse.ts`), which re-reads the rect and
  re-dispatches until `:hover` actually matches, then poll the rendered result with `waitUntil`
  and/or zero `--lr-transition-fast` on the fixture. It reproduces mainly under `Test All Browsers`, whose higher per-process
  page count the sharded gates never create.
  A component-managed `:state(x)` is the strictest case: it needs the event dispatched, the handler
  run *and* the `CustomStateSet` updated, so never read one synchronously after a press
  (`image-comparer.test.ts`'s drag assertion is the reference). Find offenders by grepping for an
  `expect(` within three lines of a mouse `down`.

## Scale tests

Colocate `<name>-scale.test.ts` with the component, using fixed-size fixtures and stable scenario
names such as `mount@10000`. Run `pnpm exec wtr src/components/<family>/<name>/<name>-scale.test.ts`
while developing; run `pnpm test:scale` for the complete Chromium measurement report. The scale group
rejects coverage instrumentation and other engines. Ordinary per-file runs do not overwrite the report.

Import `recordScaleMeasurement`, `measureScale`, `countCalls`, `renderedNodeCount`, or the array
probe helpers from `test/scale-budgets.js`. `measureScale(host, { update, settle })` counts layout and
style reads, property definitions, Intl constructions, and rendered elements including nested shadow
roots. It restores global spies on both success and rejection. Omit memory fields when choosing
blocking counters. Use attributed private-method or array probes for mechanism-specific costs.
`countCalls(target, key)` returns a `calls` getter and `restore()`; always restore in `finally`.

`recordScaleMeasurement('lr-table', 'mount@10000', { domNodes: count })` records finite nonnegative
integer counters. An optional fourth `advisory` argument carries timing or memory data. Each
component/scenario pair must be unique across the complete run. Assertions retain semantic contracts
(retained records, disclosure, rendered cap); reviewable JSON ceilings enforce operation counts.
`check:scale-budgets` fails when a recorded counter has no budget or a budget has no measurement.
The complete run must succeed before its report can be checked or used to write budgets.

## Hydrated SSR fixtures

`test/hydration/*.hydration.test.ts` is a curated cross-family subset that runs server-rendered
instead of client-rendered. ``ssrFixture(html`...`)`` (`test/wtr-ssr-fixture.ts`) serializes the
template to a wtr plugin (`scripts/wtr-ssr-fixture-plugin.mjs`), whose worker renders it with
`@lit-labs/ssr` and the built registrations; the browser parses the response with
`Document.parseHTMLUnsafe()` so the engine itself attaches the declarative shadow roots, moves it
into the page, hydrates it with `@lit-labs/ssr-client`, and returns the first element once every
update has settled. Import the helper **first** in the file (it re-exports `html`): Lit's
hydration support must load before anything evaluates `lit`, and the fixture rejects the wrong order.

The fixture rejects, naming the cause, when hydration logs a warning or error, throws, or leaves a
rejected update; an element keeps `defer-hydration` or never completes an update; a server node is
re-created instead of adopted (a removed progressive fallback with no replacement is allowed); or
the hydrated tree's outline differs from a client-only render of the same template. That last check
catches what Lit accepts silently: hydration adopts a server text or boolean attribute without
re-checking it, so a server/client state difference otherwise persists until the next change.
Generated id values, server `<style>` blocks and SSR-serialized native `value`/`checked`
attributes are normalized out; live form values are compared.

Template values must be plain data, nested `html` templates or `nothing`; attach listeners after
the fixture resolves. Use render-and-hydrate tags only (`getLyraSsrMode()`); a client-render tag
is rejected. A reproduced but unfixed defect takes `knownDefect: { matches, reason }`: every problem
must match and at least one must, so the allowance fails as soon as the fix lands. Remove it with
the fix. `allowReplacedServerNodes` and `skipClientRenderComparison` likewise take a reason.

Translated output: `catalogs: ['fr']` registers the built `dist/translations/<tag>.js` on the
server and in the browser, and `serverLocale: 'fr'` sets the server render's active locale (the
per-request `setLyraLocale()` a real server uses, since the server never sees an ancestor `lang`).
``ssrStaticDocument(html`...`, { catalogs, serverLocale })`` returns the server response loaded
into a script-less iframe: the no-JavaScript page, with no definitions, that client-render tags may
appear in. Assert there what a visitor sees before (or without) hydration, such as a visible label
or translated text, and use `ssrFixture()` for the hydrated result.

Run `pnpm build` first, then `pnpm test:hydration-fixtures` (Chromium, Firefox and WebKit
concurrently; `HYDRATION_FIXTURE_BROWSERS=webkit` narrows it) or
`pnpm exec wtr --files test/hydration/<file>.hydration.test.ts` for one file on one engine. The
group is outside the default `files`, so `pnpm test` and coverage shards never need `dist`. Add a
component when it has SSR-relevant logic (slot presence, locale, property-bound models, form state,
nested hosts); `test:hydration` remains the exhaustive single-engine inventory crawl.
