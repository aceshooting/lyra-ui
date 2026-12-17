# CI, lint gates, and release plumbing — lyra-ui agent reference

> Detail behind the "Dev commands and gates" section of [AGENTS.md](../../AGENTS.md). The digest
> there is the contract; this file carries gate lists, ordering rationale and the release procedure.
> Where a script, workflow or JSON file is the authority, this file points at it instead of copying
> its contents; read the source for exact commands, order and numbers.

## `contract-policy` (most of `pnpm lint`'s time)

`pnpm lint` recurses through the workspace. For `@aceshooting/lyra-ui` it expands to
`pnpm run contract-policy && tsc --noEmit -p tsconfig.json && pnpm run test:types && pnpm run
check:test-types`. The ordered chain is `packages/lyra-ui/package.json#scripts.contract-policy`;
keep no second command list in prose. When adding, removing or moving a gate, edit that script
first: local `pnpm lint` and the CI lint sharder both derive their inventory from it.
`ls packages/lyra-ui/scripts/check-*.mjs` is the real inventory of checks.

**Toolchain constraint.** The pinned `typescript@7` root export lacks the legacy compiler API
(`ts.SyntaxKind` and `ts.createProgram` are `undefined`). The declaration-link checker uses the
explicitly unstable `typescript/unstable/sync`, `/fs` and `/ast` interfaces for that one narrow
check; this does not establish compatibility for `type-coverage`, type-aware `typescript-eslint`,
`ts-morph`, Stryker's TypeScript checker or other compiler-API tools. `lit-analyzer` is one of them:
it throws while loading under the pinned package (it needs the legacy `ts.ScriptTarget` API and a
TypeScript 5 program), so Lit templates cannot be checked with it. Verify a proposed tool against
the pinned package first, or use options needing no compiler API: `tsc`'s strict flags, bespoke
`check-*.mjs` scanners, `secretlint`, `knip`, `cspell`, oxlint (its type-aware backend is
typescript-go, which reads the TS 7 `tsconfig.json` natively), Stryker without a checker (the mutated
modules are plain JavaScript). dependency-cruiser does need the legacy API, so `pnpm-workspace.yaml`
(`packageExtensions`) gives it a private `typescript@6`; every other package keeps `typescript@7`.

**Static-analysis gates.** Two `contract-policy` members run third-party analyzers over the sources;
both are also root scripts, and a finding fails `lint`:

- `check:oxlint` (`pnpm lint:oxlint`, about 6 s) runs oxlint with the root `.oxlintrc.json`:
  type-aware over `packages/{lyra-ui,lyra-gen,lyra-3d,lyra-map}/src`, syntax-only over the `.mjs` tooling
  (`scripts/`, `packages/*/scripts`, `benchmarks/`, `.storybook/`); `lyra-docs` runs the type-aware pass
  in its own `lint` script because it needs lyra-ui's built declarations. The config is oxlint's
  `correctness` category plus `no-floating-promises`, `no-misused-promises` and
  `switch-exhaustiveness-check`, minus the rules that fire on idioms this code base uses on purpose
  (each switched-off rule carries its reason in the file). A deliberately unawaited promise is
  `void p`; a callback slot that expects `void` gets `() => void p()`. Shipped component code fixes a
  finding; `// oxlint-disable-line <rule> -- <reason>` is for the tooling and for public type text that
  generated docs quote verbatim (for example a documented return-kind union). Every package source
  directory is linted: `ignorePatterns` excludes only generated, vendored and fixture trees.
  `restrict-template-expressions` (numbers and booleans allowed) keeps a non-string value, such as a
  `CSSResult` or a nullable object, out of a plain template literal.
- The same oxlint run lints Lit templates with `eslint-plugin-lit` and `eslint-plugin-wc` as oxlint
  JS plugins (alpha; pin exact versions). They run on oxlint's own parser, so they need neither
  TypeScript (which rules out `lit-analyzer`) nor ESLint (their `eslint` peer is optional in
  `pnpm-workspace.yaml`). They only treat a class as a Lit element when it is `LitElement`, a
  `@customElement`, or named in `settings.lit/wc.elementBaseClasses`, so a missing name silently
  disables the class-level rules: `check:lit-bases` recomputes the list from the AST and
  `test:lit-lint` seeds one defect per enabled rule in `scripts/fixtures/lit-lint-canary.fixture.ts`
  and fails if any stops firing. Both are `contract-policy` members. The per-file exceptions in the
  config's `overrides` are the reviewed false positives (`html` imported from `lit/static-html.js`,
  hidden-input `.value` order, the documented `currentTime` and `value=` bindings). The plugins
  check only tagged templates named `html`; `svg` and `staticHtml` templates are not analysed.
- `check:architecture` (`pnpm check:architecture`, about 16 s) runs dependency-cruiser with
  `packages/lyra-ui/.dependency-cruiser.cjs` over `src`. Errors: a static or type-only import cycle (the
  contract of `check:cycles`, which stays), a shipped module importing a test, story, fixture or
  `src/testing`, and a shipped module reaching an optional peer through a static edge. Warnings: a
  component directory importing another component's private module, `src/internal` importing a
  component, and an orphaned module. The warnings that exist today are frozen in
  `.dependency-cruiser-known-violations.json`, so a run prints only new ones: fix the import (move the
  shared code to `src/internal`) instead of adding an entry, delete an entry when you remove its
  violation, and refresh the file with `pnpm --filter @aceshooting/lyra-ui run architecture:baseline`.
  The legacy parser misses a few literal `import()` calls in default-parameter initialisers, so peer
  laziness is proven by the esbuild bundle budgets (`bundle-exclusion-claims.json`), not here.

Two silent-failure checks worth knowing:

- `check:component-dependencies` parses every `<lr-*>` start tag in each component's templates
  (including `unsafeStatic(tag('x'))`) and proves each resolves to a registration reachable from
  that component's own registration entry (static, re-export and lazy `import()` alike). The
  class/registration split that makes the package tree-shakeable otherwise lets a class render a
  child nobody registers, an inert element under granular imports that any all-registrations barrel
  hides. Fix with an `import './lr-<dep>.js'` in the _registration entry_, never a side effect in a
  class module. A genuine cycle-bound pair is suppressed there with
  `policy-allow(component-dependency: lr-menu): <reason>`; the reason is mandatory and a suppression
  that silences nothing is itself reported.
- `check:composed-child-contracts` validates static attributes and `.property`/`?attribute`
  bindings in component and Storybook templates (parsed with `oxc-parser`) against
  `custom-elements.json`, following CEM superclass/mixin declarations and the effective
  `DocumentAnchorTarget` surface. It fails closed if it scans zero templates, tags or bindings; its
  self-test uses isolated temporary packages and never rewrites the workspace manifest.

Gates deliberately **outside** `contract-policy` because they read artifacts a static lint does not
produce:

- `check:build-artifacts` is chained into `build` itself, so it runs where `dist/` is present and
  current (and therefore in `prepack` and every tarball). It fails on any `.map` under `dist` or any
  emitted file with a `sourceMappingURL` comment, then runs `scripts/ai-compile-contract.test.mjs`
  (compile-only AI assertions must have no source, emitted module, subpath or tarball entry).
- `check:coverage-floors` reads a finished coverage report ([Coverage floors](#coverage-floors-scriptscoverage-floorsjson)).

## `pnpm regen`: the single regeneration command

`contract-policy` pairs a committed artifact with a freshness gate many times over (manifest,
framework types, events, testing event registry, component metadata and inventory, tag entries,
registration artifacts, autoloader manifest, default-string and translation slices, palettes, design
tokens, reservation styles...). **`pnpm run regen`** (`packages/lyra-ui/package.json#scripts.regen`)
chains every generator's own named script in dependency order; read that script for the order, and
never re-spell it as `node scripts/...` paths or copy it into prose.

Two steps are deliberately **not** in `regen` and run afterwards, in this order:

1. **`pnpm build`, then `component-quality`** (`generate-component-quality.mjs --write
   --measure-gzip`). It measures the _built_ `dist/` gzip size and reads `src/**/*.test.ts` for
   test-quality scoring, so it needs a fresh build and must run **last**, after every generator
   that writes into `src/` (for example `default-string-slices` rewrites class files).
2. **`./package.sh`.** It regenerates `packages/lyra-ui/llms/` itself, then repackages
   `plugins/lyra-ui/skills/lyra-ui/references/` and the `skills/*.skill` archives. CI's
   `static-checks` diffs the text outputs and compares the archives by content.

Rules that follow from `component-quality`'s inputs:

- Any change under `src/`, test-only edits included, owes a rebuild and a regeneration of
  `component-quality` before commit. A byte-identical `pnpm manifest` is no evidence that it is
  clean; CI's `lint` reports `component-qualification.json: stale or missing` otherwise.
- The gzip bytes are Node-patch-sensitive (Node's bundled zlib differs between patches).
  Regenerate under the exact `.nvmrc` patch (`nvm use`); a remote build box usually has a different
  one.

`scripts/check-regen-coverage.mjs` (with `check-regen-coverage.test.mjs`, both in `contract-policy`)
keeps `regen` from falling behind. It derives the required generators from the gates themselves (a
same-file `--check`/write argument pair, a gate's backtick-quoted `pnpm run <name>` remedy text, or
a gate importing/naming a generator file) and requires each to be reachable from `regen` or to
carry a one-line reasoned entry in its `EXEMPTIONS` map; an exemption without a reason fails the
gate. It also requires every generator `regen` reaches to be reached by `scripts/regen.sh` and
`scripts/upgrade.sh`. Read `EXEMPTIONS` for the current list and reasons.

### Hosted preparation (`prepare-artifacts.yml`)

- **Immutable candidate source.** Dispatch on `main` with optional `candidateSha` set to a full
  lowercase commit SHA from this repository, containing the dispatch's current main commit.
  Candidate preparation requires source mode, no publication capture and no dependency upgrade.
  A fresh isolated namespace of origin branch heads must contain the candidate; shared Git objects
  or fork-only commits are insufficient. The trusted main verifier checks ancestry and that everything
  preparation installs or executes is unchanged: every package's `scripts/` and `bin/`, root and
  package tool configuration, `.storybook` executables other than stories, the lockfile, workspace and
  npm settings, `patches/`, `.nvmrc`, and the install and script fields of every `package.json`. Tests
  are included; fixture JSON, sources, stories and docs may change. It
  rechecks the checkout and tooling bytes/modes before enrollment and bundling using a frozen
  verifier. Tooling changes must qualify and merge separately first. The artifact's `baseCommit`
  identifies the candidate; `preparation` retains the trusted workflow commit/ref, source and
  candidate commits, mode and source-contract request digest. Artifact names use the candidate
  SHA. There is no automatic source-delta applier: the maintainer must review the complete delta
  and verify every before hash/mode against that candidate before applying it;
  preparation is not feature or release qualification. An empty candidate preserves main/release
  preparation. Candidate builds execute maintainer-reviewed same-repository source; this is not
  a hostile-code sandbox. The workflow retains read-only contents permission and never changes Git refs
  remotely, publishes packages or relaxes the hosted/main/source enrollment guards.

- **Reviewed source-contract enrollment.** The optional `sourceContracts` JSON input (source mode
  only) has `schemaVersion: 1` and any of: `updates` (`{ module, exportName, kind,
  expectedFingerprint }`: an existing documented owner and its exact old census fingerprint),
  `enrollments` (`{ module, exportName, kind, document, family, locator }`: a new public contract and
  its authored locator) and `relocations` (`{ module, toModule, exportName, kind,
  expectedFingerprint }`, moving a declaration into a shared module while keeping its public
  re-exports), `removals` (`{ module, exportName, kind, expectedFingerprint }`: a documented owner
  whose declaration is no longer exported anywhere) and `retiredRoutes` (canonical `src/**/*.ts`
  paths of deleted modules: each must be recorded by a documented owner, reach no live owner and no
  longer exist; it is dropped from every owner before the other operations, keeping requests for a
  removed registration layer within the dispatch input limit). At least one owner is required, and the authored documentation is committed and
  reviewed first. After canonical regeneration the updater derives fingerprints and routes with the
  existing scanner, preserves existing routes and locators, and rejects legacy owners, stale
  preimages, unchanged requests and unrelated drift; the complete census and the authored docs must
  pass their gap checks before the fixture is written. Review the before/after owner log; this is
  not a blanket rebaseline.
- An update may add `additionalRoutes` and/or `removedRoutes` (unique canonical `src/**/*.ts`
  paths, never both for one route): the live routes must equal the existing routes minus exactly the
  removed ones plus exactly the added ones, at least one route must remain, and the request still
  names the exact old fingerprint. Without either an update must change the fingerprint and keep the
  routes. A relocation keeps fingerprint and routes
  unless it pins `expectedTargetFingerprint` (dependency ownership participates in the fingerprint,
  so a pure move can change it); the old preimage and target hash must both match and differ.
  Neither enrollments nor relocations accept `additionalRoutes`; source and target owners cannot
  overlap another operation.
- **Hosted dependency refresh.** `mode=source` with `upgradeDependencies=true` (publication and
  source-contract inputs empty) runs `VERIFY=0 ./scripts/upgrade.sh` and then the complete
  canonical regeneration, build, measurements and source checks, under the exact Node and package
  manager. Review the artifact's manifest, lockfile, current-peer profile and derived changes and
  commit the verified update before dispatching release preparation. No refs are pushed.
- In release mode the workflow keeps its detached checkout and creates a local `main` ref at the
  dispatch SHA for Changesets' base branch (a mismatched existing `main` is rejected); it does not
  filter pending changesets or replace release preparation's `origin/main` ancestry check.
  It verifies the provisioned browsers in the pinned Playwright image and runs the complete
  `pnpm release:budgets` before returning the reviewed source delta. The budget transcript retains
  the exact UI estimate and actual archive measurements even when a ceiling fails.

### Composable styling and the token grammar

Author theme inputs in `tokens/canonical-tokens.json`, looks in `tokens/looks/*.json`, density in
`tokens/density.json` and glass in `tokens/surfaces/glass.json`. `pnpm run style-axes` generates the
production theme, optional look/surface/density/accent stylesheets, runtime look definitions and
`src/theme/style-model.generated.ts`; `check:style-axes` fails when any projection is stale. Edit the
sources and regenerate; never hand-edit outputs. The runtime API is
`setLyraStyle()`/`getLyraStyle()`/`resetLyraStyle()` plus `defineLyraLook()`; there is no theme-preset
generator or facade.

The token grammar has one source, `scripts/fixtures/theme-token-grammar.json`: `theme-tokens.ts`
(runtime) and `before-paint.ts` (self-contained bootstrap) carry literal copies, and `scripts/theme-token-grammar.mjs` builds
the generator validator from the fixture. `scripts/theme-token-grammar.test.mjs` (in `test:tooling`)
fails when either copy or the mode-default reference colours drift. The bootstrap's shipped bytes
have their own ceiling, `scripts/theme-bootstrap-budget.json`, enforced by `check:theme-bootstrap`
(chained into `build`) with an inline-script safety check (`</`, `<!--`, `<script`, raw
U+2028/U+2029). It is not in `bundle-budgets.json` (that script re-minifies); raising it needs a
reviewed re-measurement.

## CI: `.github/workflows/ci.yml` is authoritative

`ci.yml` is the authoritative gate list and reproduction sequence: read it, and reproduce a CI
failure locally with the same commands in the same order. A `changes` job first classifies the pushed
paths (`scripts/ci-change-scope.mjs`; an unknown path or unreadable diff runs everything), and an
aggregate accepts a skipped lane only when that job ruled it out. Six primary check families are split
along real data dependencies, so a red check names the phase to reproduce:

1. **`lint`** aggregates three `lint / lane N/3` runners, each running
   `pnpm --filter @aceshooting/lyra-ui run lint:ci-shard --shard N/3`: a deterministic weighted
   partition of the `contract-policy` commands plus the three type-check suffixes, read directly from
   `package.json`. One runner per lane (instead of three lanes contending for one runner's cores)
   keeps the gate at its slowest lane. Occurrence ordinals keep the
   split disjoint and exhaustive, per-command costs in `scripts/fixtures/lint-command-costs.json`
   weight it (a new command gets unit cost), and each lane keeps original policy order. The lanes use
   a full-history checkout because the component-metadata gate reads tags. Remeasure costs from the
   `lint-timing-<lane>` artifacts with `node packages/lyra-ui/scripts/ci-costs.mjs lint <files>`.
   Local `pnpm lint` stays complete and sequential. `pnpm lint:parallel` with `CI_JOBS` set runs CI's
   three-lane partition on one host; without it, every inventory command becomes its own job,
   longest measured first, on every core but two (`scripts/local-parallelism.mjs`, capped at 2 GiB
   of available memory per worker), printing failing output whole and reporting every failure in
   one pass. No lane needs Playwright or lyra-ui's `dist/`; each CI lane first builds only the map and
   3D companions.
2. **`static-checks`** builds neither the library nor the docs; it downloads the shared library and map
   `dist/` for the companion packages' tests and lint. It runs workflow syntax and security,
   spelling, Markdown link, shell script, workspace-dependency, lockfile and SBOM-generator checks ([below](#repository-hygiene-checks)),
   the generated release-qualification manifest, release-integrity, public-API, pinned-upstream,
   other-package, dead-code and secret checks, then regenerate-and-diff of registrations, the manifest, editor data,
   README status, plugin references, skill archives and Storybook theme contracts. Copy the failing
   job's steps from `ci.yml`. `pnpm readme:check` covers root `README.md` and
   `packages/lyra-ui/README.md` (the npm page): element totals, the family inventory and package
   versions; keep their badge rows in sync by hand and state only
   a count derived from `custom-elements.json` ("N custom elements"), never a second hand-bumped
   "components" number.
3. **`build-and-coverage`** shares one build and fans out: `build_and_coverage_build` (`pnpm build`)
   uploads the library, map and 3D `dist/` directories, which every later job downloads instead of
   rebuilding (`lint_lane` runs beside it and builds its own); `_quality` (`check:component-quality:built`, `check:bundle-size`,
   `codecov:bundle`) and `_ssr_hydration` (`test:ssr`, `test:hydration`, then the three-engine
   `test:hydration-fixtures`) consume it;
   `_coverage_shard` is an eight-leg matrix, each worker running
   `node scripts/coverage-shard-runner.mjs --shard N` in the pinned Playwright image and uploading one
   `coverage/shards/coverage-shard-N` artifact (`if-no-files-found: error`); `_coverage` runs
   when the shards finished, passing or failing, merges (`--merge`), enforces `check:coverage-floors` on the merged report, and does the
   non-fatal Codecov uploads. The runner refuses a missing `coverage-final.json`, `junit.xml` or
   `test-files.json` and proves the eight test manifests are disjoint, exhaustive and the
   deterministic partition of the inventory; the job separately rejects any non-success shard.
   The partition is cost-balanced from `scripts/fixtures/test-file-costs.json`, which is measured
   from these coverage shards (the merge job's `lyra-ui-test-timing` artifact), so it needs no
   separate coverage table ([below](#scheduled-full-firefoxwebkit-suite)). Shard-to-shard spread on
   one run is mostly runner speed, not the partition: the same partition has measured 352 s and
   471 s for one shard on two runs, and container initialization (the image pull) occasionally
   takes minutes instead of 20 s.
   Each worker runs one browser file at a time (determinism); only workers run concurrently. Each
   shard also bounds its browser sessions to 140 files and merges their raw reports. Local
   `pnpm --filter @aceshooting/lyra-ui test:coverage` stays complete and sequential (all eight shards,
   merge, cleanup); `scripts/ci.sh` and `scripts/test.sh` use that default. This is the one run of
   lyra-ui's own Chromium suite in push CI. Browser lanes use the Playwright image pinned in the
   workflow.
4. **`packed-consumer`** aggregates independent phases. The `packed_consumer_contract` matrix
   checks checksum-verified tarballs (lyra-ui from the ATTW package producer, the companion packages
   from the companion-packages job) and never builds or packs. Its two legs run in parallel on the
   same selected tarballs: `packed-consumer / contract` runs `pnpm check:packed-consumer:contracts`
   (`check-packed-consumer.mjs --skip-attw`: required files, the packed
   install/import/migration/runtime-singleton/declaration/bundle contracts and packed-size budget,
   about 2.8 minutes) and uploads the migration evidence; `packed-consumer / peers-and-frameworks`
   runs `pnpm check:packed-consumer:frameworks` (packed tooling tests, framework types, framework
   recipes) and then the four peer-compatibility profiles against the downloaded
   `packed-attw-tarball`, after binding it to this checkout's name and version and to its
   `SHA256SUMS` line (about 1.8 minutes). One job ran both in about 7 minutes.
   ATTW export entries (from the current exports map, excluding CSS and the classic-script bootstrap)
   are sorted and round-robin partitioned across four jobs. One producer runs real `pnpm pack`,
   verifies tracked-source freshness and the archive's size and contents against the budgets, and
   uploads the tarball with its SHA-256; every worker verifies those bytes and the packed name,
   version and ordered exports before choosing its partition. The public-API lane consumes the shared
   dist and runs the networked semver gate. Locally `pnpm check:packed-consumer` is complete and
   unsharded; `check:packed-consumer:contracts` plus `check:packed-consumer:frameworks` are the
   CI-only split that skips ATTW.

   `packages/lyra-ui/tsconfig.json` sets `"stripInternal": true`: a declaration whose JSDoc carries
   `@internal` (anywhere in the block, prose included) is erased from the emitted `.d.ts` even when a
   public property's type alias points at it. Lint, build, test and manifest compile the source tree
   and stay green; only this job compiles a real consumer against the tarball and surfaces
   `TS2305: has no exported member`.
5. **`docs-and-storybook`**: `docs_build` builds the packages needed by the map worker and document
   engine stories, runs `pnpm docs:build` once, verifies the generated sitemap is fresh and uploads
   `storybook-static/`. The Storybook contract crawl and two Show Code shards run against that
   artifact. The existing theme-builder job owns Show Code shard 1 plus the Firefox theme check; the
   show-code job owns the lighter shard 2 plus the Chromium and WebKit theme checks, which keeps the
   two jobs within a few seconds of each other (about 5.5 minutes of work each). Each job runs its tasks
   sequentially, retaining the crawl's four-page default. The stable `docs-and-storybook` aggregate
   requires all three jobs. `DOCS_CHECK_SHARD_INDEX` and `DOCS_CHECK_SHARD_TOTAL` select disjoint,
   exhaustive partitions of sorted docs IDs; missing coordinates, duplicates, empty shards and
   combinations with manual `--start`/`--end` ranges fail. The ordinary local command remains complete.
6. **`visual-regression`** is blocking (baselines and determinism notes:
   `packages/lyra-ui/visual-baselines/README.md`). Stories expand to axis-level captures, some
   compared with tracked baselines and some evidence-only, lexically sorted and round-robin
   partitioned across a three-leg matrix; each leg downloads the `docs_build` artifact, runs
   `test:visual`, and uploads a uniquely named diff artifact. A `visual-regression` aggregate keeps the
   stable branch-protection name.

   ```bash
   VISUAL_SHARD_INDEX=1 VISUAL_SHARD_TOTAL=3 pnpm --filter @aceshooting/lyra-ui test:visual
   ```

   Sharding is applied after an optional `--filter`, at capture granularity; an unsharded local run
   exercises every capture.

A separate `platform-contracts` matrix runs the curated `test:platform` subset in six Node 22 legs:
Firefox in two shards, and Chromium, Chrome, Edge and Safari (WebKit) in one each. Four legs use the
pinned Playwright image; branded Chrome and Edge use the runner VM with bounded browser setup. Every
leg installs with `--frozen-lockfile` and enables strict browser console checking. The packed-consumer
jobs cover the Node floor, declarations, tree shaking and framework recipes without repeating that
matrix per browser. The explicit `docx_browser` assignment runs Chromium DOCX on the Chromium leg,
Firefox DOCX on Firefox shard 2 and WebKit DOCX on Firefox shard 1, using the image's bundled engines.
Every DOCX engine keeps its own evidence artifact. Generated-view qualification stays on Chromium,
Firefox shard 2 and Safari; their shared UI build download also covers the WebKit DOCX owner.
Node 22 uses `package.json#packageManager` (`pnpm@12.29.0`).

### Package coverage reporting

`companion_coverage` is a release-required six-leg matrix for lyra-3d, lyra-map, lyra-flags,
lyra-ide, lyra-translations and lyra-cdn. Each runs its existing complete `test:coverage` command and its
whole-source floors; the Map, 3D and CDN commands include their Chromium portions, so only those three
legs run in the Playwright image; the Node-only flags, IDE and translations legs run on the hosted VM and
pay no container pull or teardown. The Chromium DOCX platform leg owns the seventh companion report. Ordinary companion tests and package checks remain
separate gates. Reports and metadata are retained per package, and missing report artifacts fail.

Each of the eight packages has one explicit Codecov flag in `codecov.yml`. UI's flag covers its
`src/`; companion flags cover their own package trees, with their existing coverage censuses
deciding which original runtime and tooling files are measured. Generated catalog, asset and
renderer data do not become measured code merely because their package has a flag.
`scripts/prepare-codecov-lcov.mjs <package-name>` writes a separate `coverage/codecov.lcov` whose
source paths are canonical repository-relative package paths. It rejects missing or outside
sources, duplicate aliases, incomplete records and inconsistent line counts, preserving every
coverage counter. This avoids confusing identical package-local paths such as
`scripts/check-package.mjs` across packages.

Every upload names only that prepared report and its matching flag, disables report discovery and
file fixes, and leaves Codecov outages informational. Local coverage commands and floors remain
blocking.

Native V8 reports retain function ownership when combining browser realms, test sessions and
shards: an imported module cannot supply hits to an idle callback. The pinned runner patches enforce
that boundary. The `v8-to-istanbul` patch also retains an observed whole-script counter over its
single source map's mapped extent when generated helpers or a source-map trailer have unmapped
endpoints. It preserves the native count and child ranges; it does not create module counters absent
from a snapshot. `scripts/coverage-realms.test.mjs` verifies these rules with precise V8 execution,
real TypeScript transformation, both merge orders and unexecuted callback branches.

The complete UI report combines all eight browser shards with `test:coverage:ssr`. This additional
capture runs the document-less SSR import/render matrix in default and development conditions,
including its isolated child processes. A Node loader compiles the corresponding TypeScript with
the browser runner's installed compiler and configuration; published-artifact SSR and hydration
checks still run separately. Conversion verifies the exact compiled bytes, source maps and native
ranges. The portable SSR artifact includes report, source and input digests; missing evidence or
changed sources, tests, compiler configuration or dependencies fail the complete merge. The default
local coverage command and `scripts/test.sh` collect the same evidence as CI.

README badges never request Codecov's own badge image: GitHub serves README images through a proxy
that gives up after about four seconds, and Codecov needs longer than that to render a flagged badge
(it recomputes the flag on every request), so those images rendered broken. The `Deploy docs`
workflow (`.github/workflows/deploy-docs.yml`) instead waits up to fifteen minutes for Codecov to
merge the CI run's uploads, reads each flag's `hits` and `lines` for that commit from Codecov's REST
API, and publishes `badges/coverage-<flag>.json` (a shields.io endpoint document) beside the
Storybook. The root README and `packages/lyra-ui/README.md` point `img.shields.io/endpoint` at the
`lyra-ui` file; each companion README points at its own flag's file. Badges carry the Codecov logo
and `CodeCov` label. The percentage is
`hits / lines` truncated to two decimals, never rounded up; colour is brightgreen from 99.74%, then
green from 99, yellowgreen from 98, yellow from 95, orange from 90 and red below. A flag without a
merged upload for the commit (a docs-only push skips the lyra-ui coverage job), an unreachable API
or an unusable answer republishes the figure the live site already serves (`unknown` on lightgrey
when there is none) and annotates the run with the flag; the step cannot fail the deploy. The
workflow's flag list must equal `codecov.yml`'s (`scripts/ci-workflow-policy.test.mjs` checks it).
A badge can therefore repeat an earlier figure: it is never evidence for a particular commit.

A release commit's complete Codecov `lyra-ui` flag result must be at least the previous release
commit's, independently of the repository-wide
combined percentage; each release aims to add about 0.1 percentage point, and 99.74%, then 99.80%,
remain the long-term targets. The existing local UI line and statement floors remain stronger. Check
the complete merged report and the same commit's flagged Codecov result before claiming that
metric.

## Scheduled upstream drift watch

`.github/workflows/upstream-watch.yml` is one short Ubuntu job (no install, no matrix; Node from
`.nvmrc`) that runs weekly and on `workflow_dispatch`. It runs `scripts/check-upstream-drift.mjs`,
which compares the newest stable `@awesome.me/webawesome` and `@shoelace-style/shoelace` releases with
the reviewed `upstream-package-pins.json` and keeps one open issue per drifting package, whose title
(`Upstream drift: <pkg> <pinned> -> <latest>`) and body follow the newest release (`issues: write` and `contents: read` only). It is
informational: it never fails on drift, is not in `contract-policy`, and never edits the pin. Its
offline unit test, `test:upstream-drift`, is a `contract-policy` member. Details:
[upstream-parity](upstream-parity.md).

## Scheduled full Firefox/WebKit suite

`.github/workflows/full-engine.yml` runs the complete non-coverage `src/**/*.test.ts` suite in
Firefox and WebKit weekly and on `workflow_dispatch`, Firefox in ten and WebKit in six cost-balanced
shards under Node 22. The runner discovers and lexically sorts the live inventory, so every file runs
exactly once without a second allowlist. Shards (these and the eight coverage shards) are packed
longest-first onto the least-loaded shard from the committed per-file seconds in
`scripts/fixtures/test-file-costs.json`; a file it does not list costs the table's median. Regenerate
the table from several runs' `lyra-ui-test-timing` artifacts (median per file, so one slow runner
never dominates): `node packages/lyra-ui/scripts/ci-costs.mjs tests <timing.jsonl>...`, and refresh
it whenever the unlisted share grows (a tooling test fails below 85% listed). Each coverage shard runs
its files in sessions of at most 140, and the last file of every session also absorbs about 10 s of
session teardown; drop those observations (the last line of each consecutive session-sized slice of a
shard's sorted `timing.jsonl`) before regenerating, or the table charges that overhead to whichever
files happened to end a session. Full-engine shards keep a `full-engine-timing-<browser>-<shard>`
artifact (Firefox runs one page at a time, so its lines are exact per-file seconds) for measuring
engine-specific costs. The assignment depends
only on the inventory and the table, so a failing CI shard reproduces as the same-numbered local
shard. Every shard builds first (`package-entrypoints.test.ts` imports `dist/`; the package's
`pretest` gives a clean `pnpm test` the same guarantee) and runs with strict browser-console handling.

Scale with *more shards*, not more concurrency per shard: raising a lane's `WTR_CONCURRENCY` from 4
to 10 broke hover assertions in `lr-span-waterfall` and `lr-test-results`, because pointer and paint
timing degrade under CPU contention regardless of core count. (The coarser `platform-contracts`
matrix is the opposite trade: its small subset loses to per-job overhead when split finer.)

On Linux, Firefox full-engine shards run headed under `xvfb-run` so software WebGL2 remains available;
install Xvfb before running them. A focused direct WTR invocation that exercises native maps needs
`WTR_HEADED=1 xvfb-run -a` before its command as well.

`test:platform` remains the blocking pull-request contract and does not substitute for this sweep.
Releases require a manual-dispatch run from `main` with every shard for both browsers successful on
the exact release commit. Reproduce one shard locally (run `pnpm build` first when it includes
package-entrypoint tests; sharding logic is covered by `test:tooling`):

```bash
WTR_BROWSER=firefox WTR_STRICT_CONSOLE=1 \
  WTR_SHARD_INDEX=1 WTR_SHARD_TOTAL=10 \
  pnpm --filter @aceshooting/lyra-ui test:full-engine-shard
```

## Manually dispatched browser suite

`.github/workflows/test-all-browsers.yml` runs the complete non-coverage suite in Chromium, Chrome and
Edge by default (its `browsers` input also accepts Firefox and Safari, whose complete suites are
release-required through `full-engine.yml` instead). One shared build feeds four deterministic shards
per browser on independent runners through `scripts/test_all_browsers.sh`; browser-named aggregate
jobs keep the release check names stable and the worker names expose the failed shard. Subset runs
are for diagnosis only: the generated qualification manifest requires the Chromium, Chrome and Edge
aggregates from one successful `workflow_dispatch` run whose `head_branch` is `main` and whose
`head_sha` is the release commit, so a subset run cannot qualify a release. A shard's timeout is per
browser: 25 minutes for Chromium, Chrome and Edge (6-10 minutes measured) and 45 for a four-way Firefox
or Safari shard (about 20), so a hung shard frees its runner instead of holding it for an hour.

## Quality tools (`quality-tools.yml`)

`.github/workflows/quality-tools.yml` is release qualification, exactly like `test-all-browsers.yml`
and `full-engine.yml`: its four jobs carry `# release-qualification: required` markers, the generated
`.github/release-qualification.json` lists them under `qualityTools`, and `release-integrity.mjs
wait-quality-tools` requires one successful `workflow_dispatch` run from `main` on the exact release
commit with every job successful (a skipped job fails the check, so a run with the benchmark switched off
cannot qualify). Each job fails on a real problem and writes everything else to its job summary and to an
artifact kept for seven days. Every job can be started by hand; the schedules are a nightly flake hunt and
a Monday pass (full mutation run, bundle composition) that give early warning on `main` but never
qualify a release, because the waits accept dispatched runs only.

| Job | Fails when | Reports | Locally |
| --- | --- | --- | --- |
| flake hunt | a test fails its first attempt in 2 or more of the 3 runs (broken), a run loses a file (the harness crashed), or the tool breaks | Every test of the 40 most expensive files (from `scripts/fixtures/test-file-costs.json`) that fails a first attempt over three Chromium runs with `WTR_RETRIES=0`; a test failing once is flaky and is a `::warning` annotation, not a failure. | `pnpm --filter @aceshooting/lyra-ui exec node scripts/flake-hunt.mjs --runs 3` (`--engine firefox\|webkit`, `--broken-after n`, `--fail-on-failure` to fail on a flake too) |
| mutation testing | Stryker or its sandbox breaks, or the report is missing, empty or holds no testable mutant | Stryker's score and surviving mutants for `packages/lyra-map`'s own logic modules (`stryker.config.mjs` lists them; the generated renderer and the three code-emitting transforms are out of scope because their mutants only show in a browser). Every mutant runs (`--force`) and no earlier result is reused, so the run always covers the commit it ran on; the score is a worklist, never a failure. | `pnpm --filter @aceshooting/lyra-map test:mutation` (incremental locally), then `node scripts/mutation-summary.mjs` |
| bundle composition | the report cannot be built (a missing or unbuildable entry) | Minified and gzip size of representative built entries attributed to the modules that make them up, the modules nearly every component entry shares, and the esbuild metafiles for [esbuild's analyzer](https://esbuild.github.io/analyze/). Complements `check:bundle-size`, which only compares totals with budgets. | `node scripts/bundle-composition-report.mjs` after a build |
| A/B benchmark | the 95% interval of a workload's slowdown lies entirely above 10%, or a workload produced no interval | tachometer (locked in `benchmarks/ab-tools/`, never a workspace dependency) interleaves the built package and the latest published release in one browser session and samples until the interval is bounded within 5% either way or the timeout passes: 1,000 `lr-button`, a 10,000-row `lr-data-grid`, a 10,000-item `lr-virtual-list`. An interval that reaches past 10% but includes smaller values is inconclusive and warns. `benchmarks/` stays the phase-level regression gate; this is the second opinion against the last release. | `pnpm benchmark:ab` on a quiet machine (`--fail-above 10`) |

The A/B launcher installs its tools into the run's own directory from the committed npm lockfile in
`benchmarks/ab-tools/` with lifecycle scripts off, then runs only chromedriver's installer, for the
version of the configured Chromium binary, and checks the version the driver reports. A stable or
cached driver therefore cannot lag behind Playwright's Chromium after dependency upgrades. Both variants
use that same browser and driver. The published baseline must be the exact registry archive, checked against the
registry's SHA-512 integrity.

The A/B limit is `DEFAULT_FAIL_ABOVE_PERCENT` in `benchmarks/ab.mjs` (10, passed explicitly by the
workflow). Tachometer's `percentChange` interval is (local - published) / published, so positive means the
built package is slower; the gate compares its lower bound with the limit, which is the statistically
significant regression beyond the threshold. Raising the limit is a reviewed policy change, like a bundle
budget.

`WTR_RETRIES=0` is the only way a lane sees a test that passes on its retry, so only this workflow sets
it; `ci.yml`, `full-engine.yml` and `test-all-browsers.yml` keep mocha's default of one retry (a policy
test enforces it). `WTR_FAILURE_REPORT=<file>` makes the runner append one JSON line per failed test,
per file-level error and per completed file; the flake hunt reads it, and an incomplete run (files that
never reported) fails the job rather than counting as clean.

**Release rule.** On the release commit, dispatch the three on-demand qualification workflows together
(default inputs; the Quality tools run must include the A/B benchmark):

```bash
gh workflow run test-all-browsers.yml --ref main
gh workflow run full-engine.yml --ref main
gh workflow run quality-tools.yml --ref main
```

`release.yml` then requires push CI plus all three, and the publish verification repeats the check. Run
the workflow once on the release candidate before `pnpm release:prepare` too, so a finding is still a
plain commit rather than a requalification of the version bump. Resolve findings like this:

- a broken test is a bug; a flaky one is fixed, or quarantined with a tracked reason;
- a surviving mutant in `lyra-map` gets a test, or a recorded reason it is equivalent (the score itself
  does not fail the job, but the worklist is not for ignoring);
- a bundle entry that grew is explained by the composition table (or fixed) before `release:budgets`;
- an A/B regression above the limit is fixed, or the limit is raised in a reviewed change that explains
  it in the changeset like any material benchmark regression (see Runtime comparison below). A slowdown
  below the limit is reported in the table and handled the same way when it is material.

Commits that resolve a finding land first, and the dependency freeze applies as usual: the qualifying
run is the one on the commit that will be released. Re-run a red job (`gh run rerun <id> --failed`) only
when the failure is infrastructure (a lost runner, a registry timeout, tachometer or Stryker crashing
before they measure); re-rolling to get past a broken test or a benchmark interval defeats the gate.

## Local aggregate: `scripts/ci.sh`

`./scripts/ci.sh` consolidates the six primary jobs into one Node 22/Chromium run. It requires the exact Node patch recorded in `.nvmrc` and pnpm to match `package.json#packageManager`, so a green run under another patch is not mistaken for CI; run `nvm use` first. It reuses one install, one library build and one Storybook build, and omits the external Codecov and artifact-upload actions (the blocking local equivalents of bundle-size, coverage and visual regression still run; `codecov:bundle` is reporting only). It includes the networked, content-addressed pinned-upstream-manifest check (an unavailable registry or changed artifact fails the run rather than falling back to a clone-generated manifest), the checksum-pinned actionlint workflow gate and the [repository hygiene checks](#repository-hygiene-checks).

The local aggregate also runs all seven complete companion coverage commands and prepares all eight
Codecov reports to check source ownership; it does not upload them.

- `./scripts/ci.sh --platform` adds the unsharded `test:platform` browser sweep under the active
  Node 22/pnpm 12 toolchain. The 5-browser Node 22 sweep is Firefox, Chromium, Chrome, Edge, and
  Safari. It covers every installed browser in an unsharded run.
- Firefox runs one test page per browser process whatever `WTR_CONCURRENCY` requests, because its
  native pointer capture crosses browser contexts and concurrent page gestures release or intercept
  each other's input; process shards keep parallelism. With no explicit concurrency, Chromium keeps
  its automatic default and WebKit/Safari use the smaller of four pages or half the CPUs. The
  aggregate runner budgets shard pages from Firefox's one-page and WebKit's four-page allocations.
- `./scripts/ci.sh --platform-matrix` (or `--all`) runs the primary aggregate and the same six
  Node 22 browser/shard legs as CI. Node 22 needs pnpm 12.29.0.
  Its 6 legs are source-derived: Node 22 runs Chromium (1 shard), Chrome (1 shard), Edge (1 shard), Firefox (2 shards), and Safari (1 shard).
  `CI_SH_NODE22_BIN` and `CI_SH_PNPM22_BIN` accept explicit executable paths; the selected Node
  must match the exact `.nvmrc` patch.
- `CI_SH_SKIP_INSTALL=1` skips only the primary dependency installation and Chromium download;
  platform modes still install their own dependencies and requested engines.
- `--keep-going` aggregates only generated-artifact freshness failures; real lint, build, test,
  docs, visual, packed-consumer and platform failures stay fail-fast.
- `ci.sh` is Chromium-only and cannot see a contract absent on another engine; see
  [testing.md](testing.md#pointer-driven-state) for when a `WTR_BROWSER=firefox|webkit` run is required.

## One scheduled pool on a big host: `pnpm ci:local`

`pnpm ci:local` (`scripts/ci-local.mjs`) runs `ci.yml`'s workload as one job pool sized to the host
(the cgroup CPU quota, else every core but two; `CI_LOCAL_CORES` overrides): the lint inventory,
static checks, coverage shards and merge, platform browser legs, companion suites, docs/Storybook
and visual checks, and the packed-consumer contracts. Ready jobs start longest critical path first
whenever their cores fit (two cores per browser page), so a large host stays busy until the last
job. The main checkout builds once and runs only read-only suites; four detached worktree
snapshots of the same content (HEAD plus uncommitted changes) under
`../<checkout>_worktrees/ci-local-<stamp>/` hold the lint lanes (no library build, as in CI), the
regenerate-and-diff writers, the real prepack tarball with the jobs that rebuild packages, and the
companion tarballs (packed from the main build, as CI's job downloads it). Browser jobs need
sans-serif to resolve to DejaVu, as CI pins it; the run refuses to start otherwise. A job
that exceeds three times its cost or whose process tree uses no CPU for two minutes is killed and
reported by name; every job log, `timings.jsonl` and a failure summary stay in that directory.
`--list` prints the plan, `--only <names>` runs the jobs whose ids start with one of the `|`- or `,`-separated names (a
trailing `$` means an exact id; plain text, not a regex) plus their dependencies,
`--fail-fast` stops scheduling at the first failure. On hosts of 48 or more cores coverage shards
run four pages each and Firefox's platform suite six shards (`CI_LOCAL_COVERAGE_PAGES`,
`CI_LOCAL_FIREFOX_SHARDS`), so shard numbers differ from CI's there. It needs the Playwright
browsers plus Chrome and Edge, as `ci.yml`'s platform matrix does; it is not a substitute for the
release workflows.

## Full local test sweep: `scripts/test.sh`

`./scripts/test.sh` runs the complete discovered suite (not the `test:platform` subset, which is a
strict subset of it) on Chromium, Firefox and WebKit, plus SSR/hydration, visual regression and the
other workspace packages' tests, i.e. what `full-engine.yml` covers weekly. It excludes
`ci.sh`'s lint, artifact-freshness, docs-freshness and packed-consumer gates: `ci.sh` is the
per-commit equivalent, `test.sh` the pre-publish cross-browser sweep (not per commit).

Five lanes (`chromium`, `firefox`, `webkit`, `visual`, `workspace`) run as parallel background
processes after one shared `pnpm build` when the host can fit them. A low page budget or
`--serial` runs the lanes one at a time. Lane steps keep their
order (the `chromium` lane is `check:component-quality:built` -> `test:ssr` -> `test:hydration` ->
`test:hydration-fixtures` -> `test:coverage` -> `check:coverage-floors` -> `test:scale` ->
`check:scale-budgets`). Each lane logs to its own file (path printed at start)
and the end of a failing lane's log is printed after the summary. Interrupting the sweep stops every lane
with its browsers and servers and keeps the logs.

The `firefox`/`webkit` lanes run `test:full-engine-shard` with `WTR_SHARD_INDEX=1 WTR_SHARD_TOTAL=1`
(the complete suite in one process) when the host affords one engine shard. The sweep budgets every
core but two at two cores and 1 GiB of available memory per browser page. It reserves a page each
for visual and workspace checks. Hydration fixtures use one page per engine and share the Chromium
lane's capacity with coverage because the phases run in sequence. A two-page host runs the fixture
engines one at a time. By default the sweep uses the remaining budget for Firefox and WebKit
shards and runs up to eight coverage shards concurrently. `TEST_SH_ENGINE_SHARDS=<n>` sets the
engine shard count and clamps oversized requests to the page budget. Match the count for the
relevant CI engine to reproduce its shard numbering.

## Release integrity

### Dependency security patches

`pnpm check:dependency-security` runs exploit regressions and a registry audit. It accepts a
locally patched advisory only for its reviewed package/version, patch registration and file digest,
and installed source digests. Unknown advisories, changed patch contents, unpatched copies, and audit
errors fail the check. Both CI and `scripts/ci.sh` run this gate.

Per-patch scope is recorded in `patches/` and `osv-scanner.toml`. GitHub withdrew the
[braces advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) on 2026-10-23. The braces patch
remains as hardening and bounds parser and AST traversal depth. Every registered patch
still requires verified evidence, including when the registry no longer reports its advisory. A
version-only `pnpm audit` can report the original metadata for locally patched packages.

Workspace patches do not propagate through published npm packages. A consumer that installs an
affected dependency must apply the patch in its own package-manager configuration and verify the
installed result, or use an upstream release that fixes the issue.

### Release procedure

Releases run in four steps; nothing is tagged or published from a workstation.

**Before every release**, run `./scripts/upgrade.sh` with the exact `.nvmrc` Node patch (an
author-run upgrade for this release satisfies this: wait for it, then review its output rather than
running a duplicate or concurrent one). Dependencies in the root and every workspace package go to
their latest stable versions, including the latest tested optional peers. Review manifest, lockfile,
compatibility-profile and generated changes, fix compatibility failures and commit that update before
preparing the version. Keep supported consumer peer ranges unless a reviewed, semver-appropriate
change is needed (testing the latest peer does not justify dropping an older supported one); if a
latest version cannot be supported, document the concrete blocker. Reviewed source inputs are an
exception to automatic version changes: the MapLibre renderer and DOCX engine must retain the exact
versions admitted by their source locks until their source, transformations and provenance are reviewed
together. The upgrade script excludes those inputs; changing a package version alone is insufficient.
Native MapLibre development consumers still update, and renderer-owned declaration dependencies use
scoped overrides matching `packages/lyra-map/UPSTREAM.json`.
After the dependency refresh the script runs `./scripts/regen.sh`, the one ordered list of generated
artifacts. Any dependency change after qualification needs a new commit and fresh qualification, and an existing
tag is never rewritten.

**First package publication.** Use the normal changeset flow (including any dependent bump), then
verify packed exports and dependencies against the versions actually on npm; workspace source at a
matching version is no evidence a registry dependency works. npm needs a package to exist before its
trusted publisher can be configured, so for the first publication of `@aceshooting/lyra-docs`,
`@aceshooting/lyra-gen`, `@aceshooting/lyra-ide`, `@aceshooting/lyra-translations`, `@aceshooting/lyra-map`, `@aceshooting/lyra-3d` or `@aceshooting/lyra-cdn`, provide a short-lived granular npm token
(`@aceshooting` read/write direct publish, Bypass 2FA) as the `NPM_BOOTSTRAP_TOKEN` secret in the
protected `npm-publish` environment and dispatch
`gh workflow run release.yml --ref main -f package=<lyra-docs|lyra-gen|lyra-ide|lyra-translations|lyra-map|lyra-3d|lyra-cdn> -f first_package_bootstrap=true`.
Both workflows reject the flag for other packages, for a package already on the registry, and on an
ambiguous registry response. After environment approval the protected job uses the token only for the
verified tarball and publishes with provenance. Then configure the trusted publisher for
`.github/workflows/publish.yml` and the `npm-publish` environment and remove the secret; later
releases use OIDC without the flag. Exact-commit qualification, protected approval and provenance
apply to a first publication too. See
[npm trust prerequisites](https://docs.npmjs.com/cli/v11/commands/npm-trust/#prerequisites) and
[npm access-token permissions](https://docs.npmjs.com/about-access-tokens/).

**Explicit token authentication for an existing package.** OIDC remains the default. To enable the
protected `NPM_BOOTSTRAP_TOKEN` for one existing package, manually dispatch Release with matching
`package` and `token_auth_package` choices (for example, both `lyra-gen`), or dispatch Publish on the
qualified tag with `tag=<tag>` and `token_auth_package=<package>`. This requires the same protected
`npm-publish` approval, exact-commit qualifications, verified tarball and provenance as ordinary
publishing. It rejects `all`, mismatched or multiple tags, a package absent from npm, dry runs and
`first_package_bootstrap=true`. The token must permit direct publication of the selected package;
it is exposed only to the protected publish step and is never extracted for workstation publishing.
Remove or rotate the secret when no longer needed. The pinned npm CLI attempts OIDC before
configured token authentication, so this option enables the token fallback without forcing
precedence over a working trusted publisher. See [npm authentication behavior](https://docs.npmjs.com/trusted-publishers/)
and [token publishing with provenance](https://docs.npmjs.com/generating-provenance-statements/).
The option must exist in the qualified tagged workflow; a later workflow cannot replace an immutable
tag's publishing procedure. Successful publishing still requires the registry's canonical tarball
bytes and integrity to match the verified release archive.

**Runtime comparison.** Before preparing a release, run the quick Chromium benchmark on a stable
workstation with the pinned Node and built package:
`pnpm benchmark --profile quick --browsers chromium --output benchmarks/results/<version>.json`.
Validate the result with `node benchmarks/schema.mjs --validate <result.json>`, then use
`pnpm benchmark:compare <baseline.json> <result.json>` against a reviewed baseline. Both runs must
use the same harness, fixtures, environment and configuration. If those changed, measure the prior
released package with the current harness using `--package-dir` before measuring the candidate;
an incompatible comparison is incomplete evidence. A material regression (more than 15% and 1 ms
in median or p95) requires an explanation in the changeset before release. Wall-clock measurements
remain advisory evidence; the deterministic scale counters are the automated regression gate.

For a hosted run, dispatch `release-quick-benchmark.yml` on `main` before version preparation and again on the versioned release commit using
the preceding published UI version and verified tarball SHA-256. The job runs the same quick
profile for both packages on one runner with the frozen comparison dependencies. Review the
raw results, comparison and exact source receipt. The receipt identifies both measured package versions and records a compatible material
timing finding as `regression`, which still requires an explanation before release. This does
not replace the separate Quality tools A/B job.


1. **Prepare locally.** `pnpm release:prepare` (`scripts/release-prepare.mjs`) requires the exact
   `.nvmrc` Node patch, a clean tree and a HEAD containing `origin/main`. It fetches `origin/main` and
   tags (refusing to overwrite conflicting local tags), runs `pnpm changeset version`, refreshes the
   lockfile, then follows `PACKAGE_GENERATORS` for the exact generation order (preserve tagged
   history, stamp metadata, regenerate the API manifest and editor data, build and measure each
   released package). A lyra-ui release also syncs the plugin versions and runs `./package.sh` so
   the generated reference index includes the fresh component size measurements.
   `node scripts/update-readme-status.mjs` runs last.
   When UI or Gen releases, preparation builds Gen against the final UI output and refreshes its
   bundle version stamps only after the existing byte ceilings and dependency inventories pass.
   It never lints, tests, packs, commits, tags or pushes. Then run `pnpm release:budgets`
   (`check:bundle-size`, Gen's build and `check:bundles`, the UI estimate and actual UI and companion
   archives via `scripts/check-companion-package-sizes.mjs --include-ui`, and
   `check-packed-consumer.mjs --skip-attw`). The archive checker reports every size before
   returning an aggregate failure. The bump
   changes version-stamped bytes, so a budget overrun surfaces before the release commit instead of
   as budget-only follow-ups after CI. The hosted equivalent is `prepare-artifacts.yml` on `main`
   with `mode=release`; its artifact contains the generated source delta after budgets pass.
   Changesets can auto-expand a release to a
   publishable dependent: the package-version delta, not the changeset list, is the release set. Only
   stable `major.minor.patch` versions are accepted.
2. **Commit and qualify.** Review, commit as `chore(release): <pkg>@<version>`, push to main. Push CI
   runs on that commit; dispatch `test-all-browsers.yml` (default browsers), `full-engine.yml` and
   `quality-tools.yml` (default inputs, so the A/B benchmark runs) on main for the same commit, all three
   together. Fix any failure with a new commit and requalify the new HEAD.
3. **Release on GitHub.** `gh workflow run release.yml --ref main` plans one `<directory>@<version>`
   tag per publishable package whose committed version is untagged (a named `package` input must be
   unreleased) and requires, through `release-integrity.mjs`, the exact-SHA `push`/`main` CI run and
   `workflow_dispatch`/`main` runs of the two browser workflows and of Quality tools. A credential-free job packs each
   tarball with the pinned Node and pnpm (the same command publish verification rebuilds with) and
   fails if packing changes tracked files. A job with no checkout then pushes the annotated tags
   atomically, creates each GitHub Release with the tarball, canonical source archive, `CHANGELOG.md` and the
   package's CycloneDX SBOM (plus `custom-elements.json`, `llms.txt` and `llms-full.txt` for packages
   with a manifest generator) and dispatches `publish.yml` per tag. A release made with `GITHUB_TOKEN` emits no `release: published`
   event, so that dispatch is the only publish trigger.
4. **Publish.** Approve the `npm-publish` environment on each Publish run. UI releases also need a
   website deployment so `release-feed-freshness.yml` can confirm the upgrade feed matches npm;
   document-companion releases skip that automatic check.

   If npm accepted the tarball and only the read-only `confirm-registry` job timed out, wait
   for the exact version to appear and rerun that failed job within the verified artifact's
   retention period. GitHub retains the successful publish job's outputs and reruns dependent
   jobs, including eligible feed checks. A new dispatch starts a new publication attempt.

The read-only publish verification job rejects a lightweight tag, verifies the annotated tag's peeled
commit is both the checkout and the invocation ref/SHA, then waits for one successful `push`/`main`
`ci.yml` run and successful `workflow_dispatch`/`main` runs of `test-all-browsers.yml`,
`full-engine.yml` and `quality-tools.yml`, all with that `head_sha`. A manual invocation must therefore be dispatched on the
tag itself (`gh workflow run publish.yml --ref <tag> -f tag=<tag>`). Each run must contain successful
results for every job marked `release-qualification: required` or `release-qualification: matrix`,
and every job present must succeed, so a new gate cannot become non-blocking by accident. The exact
expanded job names live in `.github/release-qualification.json`; `generate-release-qualification.mjs
--check` derives them from all four workflow files, making matrix or display-name drift a freshness
failure. The browser run must contain Chromium, Chrome and Edge, the full-engine run every
Firefox and WebKit shard, and the Quality tools run its flake hunt, mutation, bundle composition and
A/B benchmark jobs (a dispatch with `ab_benchmark` off has a skipped job and fails the check). The helper reads the named runs and their jobs, not every check on the
commit (that would include the running publish job and deadlock). Its state-machine, tag and tarball
checks are tested in `scripts/release-integrity.test.mjs`.

The `npm-publish` environment is an external repository setting and must retain required reviewers;
verify with `gh api repos/aceshooting/lyra-ui/environments/npm-publish`. Credentials are minted only
after that gate. Before it, a read-only job requires exactly one `.tgz`, validates its identity,
rebuilds the tagged source, byte-compares both tarballs and uploads the verified bytes plus digest as
a 14-day artifact. The protected job has no checkout, install, lifecycle or repository-script
execution: it rechecks the digest and peeled remote tag, clobbers and round-trips the GitHub Release
tarball to close the approval-window mutation gap, then attests and `npm publish`es those same bytes.
A manual dry run passes the existing release asset to `npm publish --dry-run` without attesting or
publishing. Provenance keeps the action's Sigstore-bundle form (one compact bundle per line, wrapping
the in-toto statement) and is uploaded byte-identically as `.sigstore.json` for Sigstore tooling and
`.intoto.jsonl` for OpenSSF Scorecard discovery; verify with
`gh attestation verify <tarball> --bundle <file> --repo aceshooting/lyra-ui`.

`publish.yml` and the manual `sign-release.yml` recovery path both call `release-verification.yml`,
the single rebuild/byte-verification implementation; recovery keeps the same artifact handoff,
protected signer, post-approval tag check and asset round-trip, and is dispatched on the requested
tag, never on `main`.

### Delayed npm availability

When the tagged Publish run completed its protected npm write and the registry confirmation step was its only failure, the read-only `verify-delayed-publication.yml` workflow can verify the release of any publishable package after npm makes it available. Dispatch the verifier on `main` with the reviewed stable tag, annotated tag object SHA, peeled source SHA, original Publish run ID and attempt, and the SHA-256 from its verified build. Both original verified artifacts must still be available during their 14-day retention.

The verifier binds the original tag, successful qualification and protected publication evidence, compares all release payloads with the original artifacts, and verifies every GitHub provenance sidecar. It then checks the canonical npm bytes and npm provenance for the exact source. Record the original failed run and the separate successful recovery run together. After verified UI or flags publication, dispatch `release-feed-freshness.yml` on `main` with the verified `published_tag` to check the upgrade feed.

### Verify signed release downloads

For releases containing the complete-asset signing workflow, the canonical signed source
archive is `<package>-<version>-source.tar` (for example, `lyra-ui-<version>-source.tar`). It is a
Git archive of the exact tagged commit, prefixed `lyra-ui-<source-sha>/`. GitHub's automatic
"Source code (zip)" and "Source code (tar.gz)" links are separate downloads and are not covered by
these attestations. Git tags themselves remain unsigned.

Every release payload has `.sigstore.json` and `.intoto.jsonl` sidecars: the package `.tgz`, canonical
source `.tar`, `CHANGELOG.md`, the CycloneDX SBOM `<package>-<version>.cdx.json`, and, for packages
with a manifest generator, `custom-elements.json`, `llms.txt` and `llms-full.txt`. The standalone
assets byte-match their committed versions at the qualified source SHA. The SBOM is not committed:
`scripts/release-artifacts.mjs` derives it from the tagged checkout (`pnpm sbom --prod` for the
package, sorted, with a serial number and timestamp taken from the commit), so the pack job writes it
and the read-only verification job regenerates it and compares bytes like every other payload. The
verifier rejects missing or unknown payloads and accepts sidecars only for declared payloads.
Additional files require an explicit inventory change and qualification.

The shared read-only verifier recreates the source archive, compares standalone downloads and
transfers them with a SHA-256 manifest bound to a job output. Both protected jobs validate that
manifest before interpreting filenames, restore and round-trip all verified payloads after approval,
and recheck the source tag, complete release inventory, standalone bytes and tarball digest before
uploading the standalone bundles. They do not execute
or extract the source archive. A dry run validates existing downloads without uploading assets or
attestations. The existing tarball rebuild, approval and npm integrity checks continue to apply.

To verify a download, select the release tag, expected source commit and filename from a trusted
release review. Use `publish.yml` for normal publishing or `sign-release.yml` for an explicitly
reviewed recovery signature. Do not obtain the expected signer identity or commit solely from an
untrusted bundle:

```sh
TAG='lyra-ui@<version>'
SOURCE_SHA='<reviewed full source commit SHA>'
FILE='lyra-ui-<version>-source.tar'
WORKFLOW='publish.yml'
mkdir -p release-verification
gh release download "$TAG" --repo aceshooting/lyra-ui \
  --pattern "$FILE" --pattern "$FILE.sigstore.json" --dir release-verification
sha256sum "release-verification/$FILE"
gh attestation verify "release-verification/$FILE" \
  --bundle "release-verification/$FILE.sigstore.json" \
  --repo aceshooting/lyra-ui \
  --cert-identity "https://github.com/aceshooting/lyra-ui/.github/workflows/$WORKFLOW@refs/tags/$TAG" \
  --cert-oidc-issuer https://token.actions.githubusercontent.com \
  --signer-digest "$SOURCE_SHA" --format json
```

Repeat for every independently downloaded payload. The displayed SHA-256 identifies the bytes;
the attestation verifier checks that digest against the signed subject and validates the expected
workflow certificate and transparency evidence. A checksum alone does not establish a trusted
signer. The public bundle contains verification material, not a private signing key; GitHub OIDC
supplies the existing keyless signing identity. See the
[GitHub CLI verification reference](https://cli.github.com/manual/gh_attestation_verify) and
[attestation action](https://github.com/actions/attest).

This extension applies only to tags whose commit contains the complete-asset workflow. Dispatching
recovery on an older tag runs the older code; dispatching on `main` to sign that tag remains rejected
by source binding. Do not rewrite historical tags or claim their unsigned source/standalone assets
are covered. Releases from `lyra-ui@30.0.0` contain this workflow; complete signing of a release is
demonstrated only by successful verification of every payload on that release.

Component release history needs a non-shallow clone with tags (`fetch-depth: 0` in every lint
worker). `history.taggedCurrent` preserves the immutable current-version tag record while the mutable
`history.current` evolves; APIs added after that tag are `unreleased` until the exact tag snapshot
rolls into `history.releases`.

The packed-consumer job runs the networked `check:public-api`: it downloads the latest published
package, safely unpacks it, and normalizes the CEM, wildcard exports, framework declarations, named
export declaration graphs, reachable event-detail types and documented event cancelability.
Removals, narrowing and default/reflection/event changes need a major bump; additive or widening
changes need at least a minor. Pending changesets must meet that minimum unless an exact, reviewed
entry in `scripts/public-api-semver-exceptions.json` matches the before/after values. Parser and
semver logic stay network-free under `test:public-api`.

Dependency planning: `.changeset/config.json`'s `"updateInternalDependencies": "patch"` controls
internal dependency-range updates. A peer's version change that satisfies the declared range does
not by itself force a dependent version bump. When a peer moves outside that range, Changesets can
add a dependent release; inspect the full `pnpm changeset status` plan before `pnpm release:prepare`
rather than inferring the release set from the pending changesets alone.

Companion peer floors: the same in-range rule never raises lyra-ui's `workspace:^x.y.z` floor on
lyra-flags, lyra-map or lyra-3d, and a `workspace:^<next>` floor cannot be written before the
companion is versioned (pnpm cannot resolve it). `check:companion-peer-floors` (contract-policy;
needs release tags) resolves every companion subpath imported by shipped lyra-ui source against the
`exports` of each floor's release tag. A floor missing an imported subpath fails unless the
workspace companion exports it and both the companion and lyra-ui have pending changesets; then
`pnpm release:prepare` raises the floor to the bumped companion version right after
`changeset version`. The writer requires both versions to have increased and preserves the
original caret or tilde compatibility line. Other ranges require a hand edit.

## Coverage floors (`scripts/coverage-floors.json`)

`web-test-runner.config.js` reads blocking per-metric thresholds from
`packages/lyra-ui/scripts/coverage-floors.json`, generated by
`node scripts/write-coverage-floors.mjs --write-floors` (from `packages/lyra-ui`, after a
`test:coverage` run wrote `coverage/`): each metric becomes `floor(measured − margin)` (default
margin 1.5 points) and the measurement and date are recorded beside it. Use `--minimum-lines <n>
--minimum-statements <n>` when a complete measurement supports reviewed minima; the generator refuses
a minimum above the measured result, needs the exact JSON summary for a statement minimum, and keeps
the minima on later refreshes (branch and function floors keep measured margins unless already
higher). It prefers `coverage/coverage-summary.json`, falling back to `coverage/lcov.info`, which has
no statement records (the statements figure then reuses lines, and the script says so).

- `pnpm --filter @aceshooting/lyra-ui check:coverage-floors` is the non-mutating mode (locally after
  `test:coverage`; in CI after the shard merge). It fails both ways: a floor above the measurement (the
  suite cannot pass) and a floor more than 5 points below it (it stopped gating anything).
- `--write-floors` never lowers a floor without `--allow-lower`, so a regression is an explicit diff
  line rather than a silent re-baseline.
- A floor only gates while it sits just under the measurement, which holds only if refreshing it is one
  mechanical command with a reviewable diff. The mirror failure is a threshold set _tighter_ than
  measurement from day one: red on arrival, it trains everyone to ignore the gate. Start every new
  budget or threshold (package size, qualification axe evidence, floors) from a measured baseline.

## Package-delivery budget

`pnpm --filter @aceshooting/lyra-ui check:package-size` reports the `npm pack --dry-run --json
--ignore-scripts` estimate after a build and checks its inventory against
`scripts/package-budgets.json`; `node packages/lyra-ui/scripts/check-package-size.mjs --tarball
<archive.tgz>` checks an existing archive (CI runs it right after the ATTW producer's real `pnpm
pack`), reading actual compressed size and validating the exact package name/version, unpacked sizes,
file count, required files and artifact hygiene. The dry-run figure is labelled an estimate because
package-manager compression can differ.

The pre-push hook (`scripts/check-push.mjs --hook`) plans three per-commit checks: `spelling`, `ide`
and `provenance`. The provenance check reuses `check-provenance.mjs` on the committed blobs of the
files each pushed commit changed (the whole tree for a new branch) and also rejects request-id
fragments in `.changeset/` file names; it names `file:line` and the rule. Run
`pnpm check:push --check provenance` to try it on the checked-out commit.

The pre-push IDE check packs committed editor data with the pinned toolchain and checks the
result against the same archive budget as CI. Run `pnpm check:push --check ide` to measure
the checked-out commit. In CI the companion job checks every budgeted tarball it produced and
reports all findings before returning a failure. Fix the listed archives together, then review
any intentional size increases against their measured output.

- The compressed download ceiling is strictly below 10 MB decimal (a 9,999,999-byte tarball passes,
  10,000,000 fails); `packedBudgetPolicy` names it and `maximum.packedBytes` is bound to it. There is
  no percentage-reduction target for packed size.
- The unpacked ceiling targets a 25% reduction from the historical baseline recorded in the budget
  file. When the measured size of required published artifacts exceeds that target, a reviewed
  exception records the exact unpacked measurement with at most 0.5% headroom. Editor data
  (`@aceshooting/lyra-ide`), locale catalogs (`@aceshooting/lyra-translations`), and the
  single-script-tag bundle (`@aceshooting/lyra-cdn`) ship in companion packages. Each companion has
  hard ceilings under `companions` (check with
  `check-package-size.mjs --package <name> --tarball <archive>`). The CDN smoke test
  (`pnpm --filter @aceshooting/lyra-cdn test`) uses Playwright Chromium.
- The file ceiling is derived exactly: base artifacts, one emitted JavaScript file per stable
  registration alias, a measured entry-point remainder and a seven-file reserve for the next component
  scaffold, below the historical file count. Validation requires the exact derivation.
- Required consumer docs, declarations, CSS and runtime artifacts stay required; the full manifest,
  editor data and non-pseudo `dist/translations` must not appear in the lyra-ui tarball (the slim
  `custom-elements.slim.json` discovery manifest is a required artifact). Deleting public
  artifacts is not a size fix. Source, map, fixture, test and story rejection is independent of every
  size ceiling.
- `check:bundle-size` (`scripts/check-bundle-size.mjs`) bundles the published entry points after a
  build and fails gzip regressions against `scripts/bundle-budgets.json`; it re-measures every
  component entry so `scripts/bundle-stats.json` (README size badges, the website hero) cannot go
  stale (`--write-stats` refreshes). Every hard entry and aggregate ceiling is paired with its exact
  reviewed gzip measurement; the schema fails closed if either side is missing, a ceiling is below its
  measurement, or it carries more than 4% headroom. `--print-budget-review` emits a read-only
  proposal once the source set is final and never writes or loosens policy. Reviewed raises use
  `floor(measuredBytes * 1.02)` (JavaScript) or the next 64-byte boundary, CSS `floor(measuredBytes *
  1.04)`; a tighter existing canary stays tighter unless separately reviewed. Direct-entry bundles
  (all exports, relative dynamic imports inlined) and the side-effect-only, split-chunk consumer
  measurement answer different questions; neither replaces the other. Measurement options, optional-peer
  exclusions and the representative shell are changed only deliberately and stated with the change.
  Record reasons for any raised ceiling in the changeset; do not raise a budget merely to pass.

## `tsconfig.build.json` and dist hygiene

`pnpm --filter @aceshooting/lyra-ui build` is `scripts/build.mjs`, which runs
`tsc -p tsconfig.build.json`, not `tsconfig.json`. The build config turns `sourceMap` and
`declarationMap` off because `package.json#files` publishes `dist` and not `src`: maps pointed at
`src/**/*.ts` paths absent from an install (about 13 MB of tarball), and `declarationMap` also
misrouted Go-to-Definition away from the readable `.d.ts`. Maps stay on in `tsconfig.json`, so local
type-checking, `tsconfig.type-tests.json` and docs are unaffected.
`scripts/check-build-artifacts.mjs` asserts the result on emitted bytes (any `.map` under `dist`; any
`.js`/`.d.ts`/`.css` with a `sourceMappingURL` comment) so it survives changes in how the build is
spelled.

## `prepack` and editor data

`prepack` (`packages/lyra-ui/package.json#scripts.prepack`; read it for the chain) runs under
`npm pack`/`npm publish` and determines tarball contents. It starts with `package-metadata` so a
version bump cannot pack stale runtime version constants and includes `generate-editor-data`, which
regenerates `vscode-html-data.json`, `vscode-css-data.json`, `web-types.json` and the slim
`custom-elements.slim.json` (lyra-ui's own `customElements` target, `scripts/slim-manifest.mjs`) from
`custom-elements.json`. The slim file is a derivative for discovery tooling: the public API gate and
every generator read the full manifest, and `public-api-diff.mjs` refuses a slim-only package. In `static-checks` the manifest is regenerated and diffed before editor data
(a stale manifest reddens the first diff, then editor data is generated from the corrected one); framework
type and LLM freshness are enforced inside `pnpm lint`. Whenever you touch the public surface (JSDoc,
attributes, parts, CSS properties), run `pnpm regen` and commit the whole set; one generator alone
leaves downstream outputs stale.

### Published manifest

Every published package's `prepack` ends with `packed-manifest.mjs strip` and its `postpack` is
`packed-manifest.mjs restore` (`packages/lyra-ui/scripts/packed-manifest.mjs`). pnpm re-reads
`package.json` after `prepack`, so the archive carries it without `scripts`, `devDependencies`,
`packageManager`, `devEngines` or `pnpm`; the original bytes wait under
`node_modules/.cache/lyra-packed-manifest/` and come back on `postpack`. `pnpm pack --dry-run` and a
failed pack skip `postpack`, so `strip` also leaves a detached guard that restores the checkout once
the packing pnpm exits; a later `strip` recovers a kept original too. A pack with
`--config.ignore-scripts=true` (CI's companion archives) skips both and keeps the full manifest:
only real-prepack archives are published. `release-integrity.mjs validate-tarball` (release pack
and tagged rebuild) and `check-package-size.mjs --tarball` (lyra-ui) reject a manifest that still
carries those fields or lost or changed any other source field. A new package wires both hooks
(`test:package-size` checks every `packages/*/package.json`).
`release.yml` also rejects a lyra-ui or budgeted companion archive that exceeds its size budget before it
collects release assets.

## Repository hygiene checks

Eight root scripts cover what the package gates cannot see: workflow security, spelling, links, shell
scripts, file sizes, workspace dependencies, the lockfile and the release SBOM generator. They are repo-wide, so
like `check:workflows` and `check:secrets` they run in `static-checks` and `scripts/ci.sh` (about ten
seconds together), not in `contract-policy`. Each exits non-zero on any finding; fix the finding, and
extend a config only for a reviewed exception with its reason beside it. The scanners that take their files
from Git (secrets, links, shell) fail when Git cannot list any, instead of passing on an empty list.

| Script | Tool | Config and scope |
|---|---|---|
| `check:workflow-security` | zizmor (offline, default persona) | `.github/zizmor.yml`; `.github/workflows`. Reviewed exceptions live in the config, each with its reason. |
| `check:spelling` | typos | `_typos.toml`; the tracked tree. Excludes translation catalogs and generated outputs, allows domain terms, and scopes foreign-language and deliberately misspelled strings to tests and stories (`[type.fixtures]`). |
| `check:links` | lychee (offline) | `lychee.toml`; tracked `*.md`. Relative links, root-relative links and heading fragments must resolve, which includes the generated `llms/` and plugin reference pages: fix such a link in the authored `llms/<family>/<tag>.md` or the generator, never in the output. |
| `check:shell` | shellcheck | Tracked `*.sh`/`*.bash` and extensionless shell-shebang scripts. An exception is an inline `# shellcheck disable=SCxxxx` with its reason. |
| `check:file-sizes` | `check-file-sizes.mjs` | Authored file size in bytes: see [File size](coding-conventions.md#file-size). `--list` names the files outside the soft range; `--write-baseline` lowers ceilings. |
| `check:workspace-deps` | sherif | `package.json#sherif`. One dependency range per workspace dependency (Node types follow the oldest supported Node major), sorted dependency blocks. `maplibre-gl` is ignored on purpose: lyra-map pins the exact release it is built from. |
| `check:lockfile` | `pnpm dedupe --check`, `pnpm peers check` | `pnpm-workspace.yaml`. The reviewed peer and deprecation exceptions live there with their reasons. |
| `check:sbom` | `pnpm sbom` through `scripts/release-artifacts.mjs` | Every publishable package: the release SBOM generator runs on the installed workspace, describes the package and gives identical bytes twice, so a pnpm update cannot break the release path unseen. |

zizmor, typos, lychee and shellcheck are not npm packages. `scripts/lib/pinned-tool.mjs` pins the
version, URL and SHA-256 of each Linux x86_64 release archive, downloads it once into
`~/.cache/lyra-ui-tools` (`LYRA_TOOLS_CACHE` overrides), verifies the checksum before unpacking
anything, and prefers an installed copy that reports the exact pinned version (other platforms
install that version themselves, as for actionlint). To bump one, change its version, URL and
SHA-256 together; GitHub lists each asset's SHA-256 on the release page. sherif is a root
devDependency, so the lockfile pins it.

`zizmor` runs offline so a push never depends on a token or the network, which skips its few audits
that query GitHub (impostor commits, known-vulnerable actions); Dependabot keeps action versions
current. The config holds two reviewed exceptions: the `self-repository` rule is off because actionlint
1.7.12 rejects its `$/` spelling, and `deploy-docs.yml` keeps its `workflow_run` trigger behind an `if`
that accepts only a successful `push` run of CI on `main` from this repository (asserted in
`scripts/release-integrity.test.mjs`).

`.github/workflows/external-links.yml` runs `node scripts/check-links.mjs --external` weekly (and on
demand): it requests every http(s) link, so a third-party outage surfaces there, never in a push.

## Other package-local gates

Defer to `ci.yml` and `package.json#scripts` for when each runs.

- `check:source-policy` fails on banned source patterns (including the `localize()` literal-fallback
  mistake in [i18n-rtl-theming.md](i18n-rtl-theming.md)).
- `check:border-subtle` fails any literal `--lr-color-border-subtle` or
  `--lr-theme-color-surface-border-subtle` in `src/components/forms/**` or
  `src/internal/form-control.styles.ts`: that tier is decorative and may sit below the 3:1 a control
  boundary needs (WCAG 2.2 SC 1.4.11).
- `check:hit-area` (WCAG 2.5.8 target size) and `check:numeric-guards` (finite-number guards) are
  blocking parts of `contract-policy`.
- A generator orders its output with `compareCodeUnits()` (`scripts/lib/compare-code-units.mjs`), never
  `localeCompare()`, whose order depends on the machine's locale.
- `style-policy` and `check:interaction-states` read the stylesheets of lyra-ui, lyra-gen and
  lyra-docs. `style-policy` rejects raw colours and dimensions, a documented custom property declared
  by the component itself, an inline-size query container without `contain-intrinsic-inline-size`, a
  forced-colors `:hover`/`:active` outline that does not exclude `:focus-visible`, a
  `--lr-transition-*` token in a `*-duration` property, and a second timing function beside such a
  token. Only the condition of an `@media`/`@container` rule is exempt from the literal checks. The
  interaction-state rules are in [a11y-responsive-motion.md](a11y-responsive-motion.md) and
  [coding-conventions.md](coding-conventions.md).
- `check:dead-code` runs knip twice, over the production graph and then the whole workspace. A file
  that is started by name, copied or spawned is an `entry` in `knip.config.js`; an exception there
  carries its reason in a comment.
- `skill:check` also enforces `scripts/task-context-budgets.json`, a UTF-8 byte ceiling for each
  documentation route an agent reads (`scripts/check-task-context-budgets.mjs` defines the routes).
  When reviewed reference text outgrows a ceiling, set it to the exact new measurement and state the
  reason in that route's `$comment`.
- lyra-translations exports name exactly the catalogs that `locales.json` lists. After adding a locale
  or family, run `pnpm --filter @aceshooting/lyra-translations sync-exports`; the package's `lint`
  fails on a stale list.
- `check:duplication` accepts another patch release of `jscpd`; a minor or major one needs a reviewed
  baseline.
- `check:script-paths` fails a `package.json` script that names a literal source path which no longer
  exists. It exists because `wtr` silently drops unresolved paths: after a directory restructure
  `test:platform` ran one file of 21 for a long time while the matrix reported green.
- `pnpm test:visual` runs the visual-regression suite against `visual-baselines/`.

## Dev command reference

The runnable command list is in [AGENTS.md](../../AGENTS.md#dev-commands-and-gates). Additional
notes: `pnpm build` runs `scripts/build.mjs` for lyra-ui (see above); `pnpm test` builds lyra-ui
first because its entrypoint tests import `dist/`; package-local forms exist under
`packages/lyra-ui/` (plus `pnpm test:watch`).

## `./package.sh` and the packaged references

`./package.sh` regenerates `packages/lyra-ui/llms/` itself before packaging, so after a doc change
run it directly rather than `pnpm run llms` then `./package.sh`: `pnpm lint` checks `llms/` but not the
packaged copy under `plugins/`. CI's `static-checks` runs it and `git diff --exit-code`s
`plugins/lyra-ui/skills/lyra-ui/CHANGELOG.md`, `plugins/lyra-ui/skills/lyra-ui/references/` and
`packages/lyra-ui/skills/`, then runs `scripts/check-skill-bundles.mjs` on `skills/lyra-ui.skill` and
`skills/compose-lyra-interfaces.skill`, which compares each rebuilt archive with its `HEAD` blob by
sorted entry names plus a sha256 per entry, never by bytes: deflate output depends on the zlib build
(Python linked against zlib-ng writes different bytes than stock zlib for identical content), so a
byte diff failed on a runner whose zlib differed from the committer's. Those paths are GENERATED; never
hand-edit them. `packages/lyra-ui/llms-full.txt` is the GENERATED concatenation of the authored
`llms/<family>/<tag>.md`, `llms/shared/*.md` (through the generated `llms/shared.md` compatibility
assembly) and `llms/00-*.md` sources (`pnpm run llms`); it is a repository archive, not an npm package
path, and `package.sh` ships the focused shared routes in the standalone reference tree as well.

## CI topology at a glance

Six check families (`lint`, `static-checks`, `build-and-coverage`, `packed-consumer`,
`docs-and-storybook`, `visual-regression`) plus the `platform-contracts` matrix run on every push;
`full-engine.yml` (weekly and manual) and `test-all-browsers.yml` (manual) are the complete-suite
sweeps; `quality-tools.yml` (manual for qualification, nightly and weekly for early warning) runs the flake
hunt, mutation testing, bundle composition and the published-release benchmark
([Quality tools](#quality-tools-quality-toolsyml)). Releases require the push CI, the Chromium/Chrome/Edge
Test All Browsers aggregates, every full-engine shard (Firefox and WebKit) and all four Quality tools jobs
to succeed on the exact main commit before any tag is created.

**Runner budget.** The account has 20 concurrent hosted runners. On a release commit, push CI (about
215 runner-minutes), CodeQL (about 18), Test All Browsers (about 100), the full-engine suite (about 115)
and Quality tools (about 21) share them, so the qualification wall time is set by the total
runner-minutes, not by any one workflow's critical path: a new job, shard or duplicated build lengthens
every release, and a split pays only when it removes more queued minutes than its per-job setup (about
one minute) adds. Every hosted job declares `timeout-minutes` at roughly 2.5x its measured length, so a
stalled job releases its runner (`ci-workflow-policy.test.mjs` enforces it); the two exceptions are
`release-verification.yml`'s `verify`, whose qualification waits may legitimately last hours, and the
minimal Scorecard workflow. An environment-approval wait (`npm-publish`) happens before the job starts
and never counts against its timeout.

### Deterministic scale budgets

Outside `contract-policy`, the Chromium-only `scale-budgets / run` CI job consumes the built artifacts,
runs `pnpm --filter @aceshooting/lyra-ui test:scale` without coverage instrumentation, then
`pnpm --filter @aceshooting/lyra-ui check:scale-budgets`. The completed run is uploaded as
`coverage/scale-measurements.jsonl`. Missing scenarios, counters, budgets, incomplete runs and
counter regressions fail closed. Wall time and memory remain advisory. The required `scale-budgets` check
is a separate job that always reports: it passes when the run succeeded, or was skipped because the change
cannot affect the runtime, and fails otherwise.
The Chromium lane in `scripts/test.sh` runs the same pair. The component quality dashboard marks
each tag as `measured` or `unmeasured` from its recorded counter budgets; a measured tag has evidence
for the named scenarios, while the scale gate supplies current pass/fail results.

After a complete run, `pnpm --filter @aceshooting/lyra-ui scale-budgets` writes ceilings at
`ceil(measured * (1 + margin))` (default margin 10%). Existing ceilings never increase without
an explicit `--allow-higher` and review of the fixture diff. A ceiling above twice its current
measurement fails as stale; regenerate it to tighten the gate. Deleting a budgeted scenario requires
an explicit fixture edit; the writer does not silently remove missing measurements.
