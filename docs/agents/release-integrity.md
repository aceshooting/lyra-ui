# Release integrity

See [CI and gates](ci-and-gates.md) for the checks, build outputs and package budgets.

## Dependency security patches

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

## Release procedure

Releases run in four steps; nothing is tagged or published from a workstation.

**Before every release**, run `./scripts/upgrade.sh` with the exact `.nvmrc` Node patch (an
author-run upgrade for this release satisfies this: wait for it, then review its output rather than
running a duplicate or concurrent one). Dependencies in the root and every workspace package go to
their latest stable versions, including the latest tested optional peers, and so do the Rust packages of
every `Cargo.toml` within its `rust-version` (the script needs `cargo`). Review manifest, lockfile,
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
`@aceshooting/lyra-gen`, `@aceshooting/lyra-live`, `@aceshooting/lyra-ide`, `@aceshooting/lyra-translations`, `@aceshooting/lyra-map`, `@aceshooting/lyra-3d` or `@aceshooting/lyra-cdn`, provide a short-lived granular npm token
(`@aceshooting` read/write direct publish, Bypass 2FA) as the `NPM_BOOTSTRAP_TOKEN` secret in the
protected `npm-publish` environment and dispatch
`gh workflow run release.yml --ref main -f package=<lyra-docs|lyra-gen|lyra-live|lyra-ide|lyra-translations|lyra-map|lyra-3d|lyra-cdn> -f first_package_bootstrap=true`.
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
   (`check:bundle-size`, Gen's and Live's builds and `check:bundles`, the UI estimate and actual
   UI and companion archives via `scripts/check-companion-package-sizes.mjs --include-ui`, and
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
   package's CycloneDX SBOM (plus `custom-elements.json`, `llms.txt` and `llms-full.txt` for `lyra-ui`
   and `custom-elements.json` for `lyra-live`) and dispatches `publish.yml` per tag. A release made with `GITHUB_TOKEN` emits no `release: published`
   event, so that dispatch is the only publish trigger.
4. **Publish.** Approve the `npm-publish` environment on each Publish run. UI and flag releases also need a
   website deployment so `release-feed-freshness.yml` can confirm the upgrade feed matches npm;
   the other companions skip that automatic check.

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

## Delayed npm availability

When the tagged Publish run completed its protected npm write and the registry confirmation step was its only failure, the read-only `verify-delayed-publication.yml` workflow can verify the release of any publishable package after npm makes it available. Dispatch the verifier on `main` with the reviewed stable tag, annotated tag object SHA, peeled source SHA, original Publish run ID and attempt, and the SHA-256 from its verified build. Both original verified artifacts must still be available during their 14-day retention.

The verifier binds the original tag, successful qualification and protected publication evidence, compares all release payloads with the original artifacts, and verifies every GitHub provenance sidecar. It then checks the canonical npm bytes and npm provenance for the exact source. Record the original failed run and the separate successful recovery run together. After verified UI or flags publication, dispatch `release-feed-freshness.yml` on `main` with the verified `published_tag` to check the upgrade feed.

## Verify signed release downloads

For releases containing the complete-asset signing workflow, the canonical signed source
archive is `<package>-<version>-source.tar` (for example, `lyra-ui-<version>-source.tar`). It is a
Git archive of the exact tagged commit, prefixed `lyra-ui-<source-sha>/`. GitHub's automatic
"Source code (zip)" and "Source code (tar.gz)" links are separate downloads and are not covered by
these attestations. Git tags themselves remain unsigned.

Every release payload has `.sigstore.json` and `.intoto.jsonl` sidecars: the package `.tgz`, canonical
source `.tar`, `CHANGELOG.md`, the CycloneDX SBOM `<package>-<version>.cdx.json`, and the reference files that
`REFERENCE_ASSETS` in `scripts/release-artifacts.mjs` lists for the package. The standalone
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
