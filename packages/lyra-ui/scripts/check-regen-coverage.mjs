import { isMainModule } from './is-main-module.mjs';

// Guards against the exact defect that motivated it: ~20 generators each write a committed
// artifact, `pnpm lint`'s `contract-policy` chain has a matching freshness gate for each one, and
// nothing ever forced `package.json#scripts.regen` to actually reach all of them. `registration-
// graph` and `testing-event-registry` both went stale this way in the same session -- neither
// shares a naming convention with anything else, so a hand-kept "here is the list" table would
// have needed a human to remember them, which is precisely how they were forgotten the first time.
//
// So the ground truth is derived from the GATE side, not a table: every freshness gate reachable
// from `contract-policy` announces its own remedy, in one of three mechanical shapes this file
// detects without ever naming a generator or a gate by hand:
//
//   1. SELF-PAIRING. The same `scripts/<file>.mjs` is invoked elsewhere in package.json with a
//      DIFFERENT argument signature -- a `--check`/write flag pair on one script
//      (`generate-registration-graph.mjs` alone vs. `--check`, `build-testing-event-registry.mjs`
//      alone vs. `--check`). Found by scanning every `package.json` script for
//      `node scripts/<file>.mjs [args]` and grouping by file regardless of which script name each
//      variant lives under.
//   2. REMEDY TEXT. A gate's own failure message names its fix as a backtick-quoted pnpm command
//      (pnpm run <name>, or pnpm --filter <pkg> <name>) -- check-event-types.mjs telling a caller
//      to run its events script, check-manifest.mjs telling a caller to run its manifest script by
//      package filter. The named script is resolved back to whichever scripts/*.mjs file it
//      (recursively expanding any further pnpm-run alias) ultimately invokes.
//   3. REFERENCE SCAN. A gate that regenerates-and-diffs internally, or imports a generator's pure
//      functions to validate against, names the generator file directly -- as an import specifier
//      (`check-tag-aliases.mjs` importing `./generate-tag-aliases.mjs`) or a quoted
//      `scripts/generate-*.mjs` path (`check-palette-freshness.mjs`'s `PALETTE_GENERATORS` array).
//
// Every generator file surfaced by any of the three must then be reachable by recursively
// expanding `pnpm run <name>` references from `regen` -- or carry a reasoned exemption below.
// A generator with NO gate opinion (nothing above ever names it) is invisible to this checker by
// design: the point is closing the gap between what the gates already demand and what `regen`
// actually does, not inventing new demands.
//
// Run: node scripts/check-regen-coverage.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const scriptsDir = path.join(packageDir, 'scripts');

const PNPM_RUN_RE = /^pnpm run ([\w:-]+)$/;
const NODE_SCRIPT_RE = /^node(?:\s+(--test))?\s+scripts\/([\w.-]+\.mjs)\b(.*)$/;
const REMEDY_RE = /`pnpm(?: --filter [^\s`]+)? (?:run )?([A-Za-z][\w:-]*)`/g;
const REFERENCE_RE = /(?:from\s+['"]\.\/|['"](?:\.\/)?(?:scripts\/)?)((?:generate|build)-[\w-]+\.mjs)['"]/g;

/** Top-level `&&`-separated commands. Every script in this package chains steps this way; none use
 * `||` or `;`, so a more elaborate shell-aware split would be untested complexity. */
export function splitCommand(command) {
  return command.split('&&').map((segment) => segment.trim()).filter(Boolean);
}

/** One `&&`-segment, classified as a same-package script alias, a direct `node scripts/*.mjs`
 * invocation (file + trailing arguments, verbatim, with explicit test-runner mode preserved), or
 * something this checker does not model (a raw `tsc`, an `mkdir`, ...). */
export function parseSegment(segment) {
  const pnpmRun = segment.match(PNPM_RUN_RE);
  if (pnpmRun) return { type: 'pnpm-run', name: pnpmRun[1] };
  const nodeScript = segment.match(NODE_SCRIPT_RE);
  if (nodeScript) {
    return {
      type: 'node-script',
      isTest: nodeScript[1] === '--test',
      file: nodeScript[2],
      args: nodeScript[3].trim(),
    };
  }
  return { type: 'other', raw: segment };
}

/**
 * Recursively expands `pnpm run <name>` references starting at `entry`, collecting every
 * `scripts/<file>.mjs` invocation reached along the way (with the exact argument string each
 * reached call site used). `files` retains test-runner invocations for gate source scanning;
 * `writeFiles` excludes explicit `node --test` calls for generator discovery and reachability.
 * This is the one function both "does regen reach it" and "does a `pnpm run <name>` remedy
 * resolve to a file" are built from, so a nested alias
 * (`regen` -> `registrations` -> `tag-aliases` -> `generate-tag-aliases.mjs`) is not a special case.
 *
 * @param {string} entry
 * @param {Record<string, string>} scripts
 * @returns {{ scriptNames: Set<string>, files: Map<string, Set<string>>, writeFiles: Map<string, Set<string>> }}
 */
export function expandScript(entry, scripts) {
  const scriptNames = new Set();
  const files = new Map();
  const writeFiles = new Map();
  const queue = [entry];
  while (queue.length > 0) {
    const name = queue.shift();
    if (scriptNames.has(name)) continue;
    scriptNames.add(name);
    const command = scripts[name];
    if (!command) continue;
    for (const segment of splitCommand(command)) {
      const parsed = parseSegment(segment);
      if (parsed.type === 'pnpm-run') {
        queue.push(parsed.name);
      } else if (parsed.type === 'node-script') {
        if (!files.has(parsed.file)) files.set(parsed.file, new Set());
        files.get(parsed.file).add(parsed.args);
        if (!parsed.isTest) {
          if (!writeFiles.has(parsed.file)) writeFiles.set(parsed.file, new Set());
          writeFiles.get(parsed.file).add(parsed.args);
        }
      }
    }
  }
  return { scriptNames, files, writeFiles };
}

/**
 * Every non-test `scripts/<file>.mjs` invocation across ALL `package.json` scripts, regardless of
 * reachability from anywhere -- keyed by file, then by the exact argument string, to whichever
 * script name(s) use it. Explicit `node --test` invocations are excluded because they do not write
 * generated artifacts. A file with more than one distinct argument string is a self-`--check`/
 * write pair; that is how mechanism 1 finds `generate-registration-graph.mjs` alone (regen) vs.
 * `--check` (the gate) without either script naming the other.
 *
 * @param {Record<string, string>} scripts
 * @returns {Map<string, Map<string, Set<string>>>}
 */
export function collectFileInvocations(scripts) {
  const invocations = new Map();
  for (const [name, command] of Object.entries(scripts)) {
    for (const segment of splitCommand(command)) {
      const parsed = parseSegment(segment);
      if (parsed.type !== 'node-script' || parsed.isTest) continue;
      if (!invocations.has(parsed.file)) invocations.set(parsed.file, new Map());
      const byArgs = invocations.get(parsed.file);
      if (!byArgs.has(parsed.args)) byArgs.set(parsed.args, new Set());
      byArgs.get(parsed.args).add(name);
    }
  }
  return invocations;
}

/** Distinct backtick-quoted `` `pnpm run <name>` ``/`` `pnpm --filter <pkg> <name>` `` remedy
 * names a gate's own source announces. */
export function extractRemedyNames(source) {
  return [...new Set([...source.matchAll(REMEDY_RE)].map((match) => match[1]))];
}

/** Distinct `generate-*.mjs`/`build-*.mjs` filenames `source` names directly, as an import
 * specifier or a quoted `scripts/`-relative path, excluding a self-reference to `ownFile`. */
export function extractReferencedGeneratorFiles(source, ownFile) {
  const files = new Set();
  for (const match of source.matchAll(REFERENCE_RE)) {
    if (match[1] !== ownFile) files.add(match[1]);
  }
  return [...files];
}

/** Names that resolve to another gate rather than a remedy (`check:event-contracts`, `lint`,
 * `contract-policy` itself) -- real generator scripts in this package never use these prefixes. */
function isGateName(name) {
  return /^(check[:-]|test:)/.test(name) || name === 'contract-policy' || name === 'lint';
}

/**
 * Every generator file a `contract-policy`-reachable freshness gate names as its own remedy,
 * mapped to the reason(s) it was flagged. See the file header for the three detection mechanisms.
 *
 * @param {{ scripts: Record<string, string>, readScriptSource: (file: string) => string | null,
 *   contractPolicyEntry?: string }} options
 * @returns {Map<string, Set<string>>}
 */
export function computeRequiredGenerators({ scripts, readScriptSource, contractPolicyEntry = 'contract-policy' }) {
  const contractReach = expandScript(contractPolicyEntry, scripts);
  const fileInvocations = collectFileInvocations(scripts);
  const required = new Map();
  const addRequired = (file, reason) => {
    if (!required.has(file)) required.set(file, new Set());
    required.get(file).add(reason);
  };

  for (const file of contractReach.files.keys()) {
    const source = readScriptSource(file);
    if (source == null) continue;

    const invocations = fileInvocations.get(file);
    if (invocations && invocations.size > 1) {
      const variants = [...invocations.keys()].map((args) => args || '(no args)');
      addRequired(file, `${file} is self-check-paired (argument variants: ${variants.join(' | ')})`);
    }

    for (const name of extractRemedyNames(source)) {
      if (isGateName(name) || !scripts[name]) continue;
      for (const targetFile of expandScript(name, scripts).writeFiles.keys()) {
        if (targetFile === file) continue;
        if (readScriptSource(targetFile) == null) continue; // not this package's scripts/ (e.g. a repo-root tool)
        addRequired(targetFile, `${file} names \`pnpm run ${name}\` as its remedy`);
      }
    }

    for (const referenced of extractReferencedGeneratorFiles(source, file)) {
      if (readScriptSource(referenced) == null) continue; // same repo-root-vs-package scoping guard
      addRequired(referenced, `${file} references ${referenced} directly`);
    }
  }
  return required;
}

/**
 * The full pass/fail decision, as data so it is testable without a real `package.json` or a real
 * `scripts/` directory.
 *
 * @param {{ scripts: Record<string, string>, readScriptSource: (file: string) => string | null,
 *   exemptions: Record<string, string>, regenEntry?: string, contractPolicyEntry?: string }} options
 */
export function computeCoverage({
  scripts,
  readScriptSource,
  exemptions,
  regenEntry = 'regen',
  contractPolicyEntry = 'contract-policy',
}) {
  const invalidExemptions = Object.entries(exemptions)
    .filter(([, reason]) => !reason || !reason.trim())
    .map(([key]) => key);

  const required = computeRequiredGenerators({ scripts, readScriptSource, contractPolicyEntry });
  const regenReach = expandScript(regenEntry, scripts);

  const violations = [];
  for (const [file, reasons] of required) {
    if (exemptions[file]) continue;
    if (regenReach.writeFiles.has(file)) continue;
    violations.push({ file, reasons: [...reasons] });
  }

  return {
    ok: violations.length === 0 && invalidExemptions.length === 0,
    violations,
    invalidExemptions,
    requiredCount: required.size,
    exemptedCount: [...required.keys()].filter((file) => exemptions[file]).length,
  };
}

/** Every non-gate `package.json` script name whose own expansion invokes `file` with one of the
 * exact argument strings in `targetArgs` -- not just the terminal leaf alias `regen` happens to use
 * (`registrations`, which never itself names `generate-tag-aliases.mjs`, still genuinely
 * regenerates it via its own nested `tag-aliases` alias, so a root script hand-invoking
 * `registrations` must count as reaching it too). `check:*`/`test:*`/`contract-policy`/`lint`
 * names are excluded by construction: this checker's job is proving a WRITE step is reachable, and
 * nothing here should treat a maintainer hand-invoking a CHECK name as regenerating anything, even
 * in the (never true today) case that name happened to expand to the same file and args. */
function scriptNamesReachingFile(file, scripts, targetArgs) {
  const names = new Set();
  for (const name of Object.keys(scripts)) {
    if (isGateName(name)) continue;
    const reached = expandScript(name, scripts).writeFiles.get(file);
    if (!reached) continue;
    for (const args of targetArgs) {
      if (reached.has(args)) {
        names.add(name);
        break;
      }
    }
  }
  return names;
}

/** Matches `token` only as a whole identifier -- never as a bare substring of a longer word,
 * filename, or prose sentence (`gen` inside `regeneration`, `llms` inside `llms-full.txt`). `.`
 * joins the disallowed boundary characters alongside `\w`, `:`, and `-` so a script alias
 * (`translation-slices`) and a generator filename (`generate-widget.mjs`) are both matched as one
 * token, without also matching a truncated prefix of either. */
function wholeTokenPattern(token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(?<![\\w.:-])${escaped}(?![\\w.:-])`, 'u');
}

/** A root regeneration shell entry only reaches a filename token outside explicit `node --test`
 * commands. Keep the existing token-based check for its supported script aliases while preventing
 * a test invocation from satisfying the write-coverage contract by naming the generator file. */
function containsWriteToken(source, token) {
  const withoutTestCommands = source.replace(/\bnode\s+--test\b[^\n;|&]*/gu, '');
  return wholeTokenPattern(token).test(withoutTestCommands);
}

/**
 * Checks that each of a set of ROOT (repository-level, outside this package's own `package.json`)
 * shell entry points -- `scripts/regen.sh`, `scripts/upgrade.sh` -- reaches every required
 * generator `computeCoverage` already proves `pnpm run regen` reaches. Those two scripts hand-list
 * individual `pnpm --filter @aceshooting/lyra-ui <name>` / `... exec node scripts/<file>.mjs` /
 * `node packages/lyra-ui/scripts/<file>.mjs` steps instead of delegating to `regen` wholesale, so a
 * generator this file already proves `regen` reaches can still silently go missing from one of
 * THOSE hand-kept lists -- invisible to `computeCoverage`, which never reads outside this package's
 * own `package.json` and `scripts/`. This is the SAME derivation (ground truth from the gate side,
 * not a hand-kept table): a generator counts as reached in a root script's source when either its
 * own `<file>.mjs` basename or any non-gate script alias name that would invoke it with matching
 * arguments (see `scriptNamesReachingFile`) appears as a whole token in that script's source. A
 * root entry point that itself only delegates to a further script (`./package.sh`) should be
 * checked against that further script's source folded in too -- the caller decides what belongs in
 * each entry's `rootScripts` value; this function only scans whatever text it is given.
 *
 * @param {{ scripts: Record<string, string>, readScriptSource: (file: string) => string | null,
 *   exemptions: Record<string, string>, rootScripts: Record<string, string | null | undefined>,
 *   regenEntry?: string, contractPolicyEntry?: string }} options
 */
export function computeRootScriptCoverage({
  scripts,
  readScriptSource,
  exemptions,
  rootScripts,
  regenEntry = 'regen',
  contractPolicyEntry = 'contract-policy',
}) {
  const required = computeRequiredGenerators({ scripts, readScriptSource, contractPolicyEntry });
  const regenReach = expandScript(regenEntry, scripts);

  const violations = [];
  for (const [file, reasons] of required) {
    if (exemptions[file]) continue;
    const targetArgs = regenReach.writeFiles.get(file) ?? new Set(['']);
    const tokens = [file, ...scriptNamesReachingFile(file, scripts, targetArgs)];
    for (const [script, source] of Object.entries(rootScripts)) {
      const reached = tokens.some((token) => containsWriteToken(source ?? '', token));
      if (!reached) violations.push({ file, script, reasons: [...reasons] });
    }
  }

  return { ok: violations.length === 0, violations };
}

// Deliberate exclusions, each with the one-line reason a bare glob or a --write/--refresh flag
// cannot express on its own. A suppression that stops matching anything real is harmless (it just
// never fires) -- unlike the gate this file itself guards, going quiet is not this map's failure
// mode; a MISSING reason is, and that is what `computeCoverage` fails closed on.
export const EXEMPTIONS = Object.freeze({
  'check-host-token-declarations.mjs':
    'a gate, not a generator: `--stylesheets` checks shipped source stylesheets inside contract-policy, ' +
    'and the argument-free form checks the BUILT shadow sheets inside check:build-artifacts; neither ' +
    'writes a file.',
  'check-forced-colors-contrast.mjs':
    'a gate, not a generator: `--package-dir` names the companion package whose stylesheets it ' +
    'checks; it writes no file.',
  'check-import-cycles.mjs':
    'a gate, not a generator: the argument names the companion package whose modules it checks; ' +
    'it writes no file.',
  'check-interaction-states.mjs':
    'a gate, not a generator: the argument names the companion package whose styles it checks; it ' +
    'writes no file.',
  'check-live-and-strings.mjs':
    'a gate, not a generator: `--package-dir` names the companion package whose templates it ' +
    'checks; it writes no file.',
  'check-reflected-converters.mjs':
    'a gate, not a generator: `--package-dir` names the companion package whose properties it ' +
    'checks; it writes no file.',
  'check-style-policy.mjs':
    'a gate, not a generator: the argument names the companion package whose styles it checks; it ' +
    'writes no file.',
  'generate-component-quality.mjs':
    'measures BUILT dist/ output (gzip size) and test quality, so it must run after `pnpm build`; ' +
    'documented as the one step run separately after `regen`, not inside it (docs/agents/ci-and-gates.md).',
  'build-migration-runtime.mjs':
    'assembles dist/cli inside build.mjs (buildMigrationRuntime), so it runs with every `pnpm build`; ' +
    'it writes only ignored dist/ output, never a tracked source artifact.',
  'build.mjs':
    'the build step itself, a prerequisite for `component-quality`, not a source-artifact generator; ' +
    'run `pnpm build` separately before `component-quality` (docs/agents/ci-and-gates.md).',
  'check-build-artifacts.mjs':
    'a dist/ hygiene check chained inside `build` itself (see the "build" script), reached only ' +
    'because a remedy names `pnpm run build`; it verifies build output, it does not generate a ' +
    'committed source artifact.',
  'ai-compile-contract.test.mjs':
    'chained inside check:build-artifacts, itself chained inside `build`; same reasoning as ' +
    'check-build-artifacts.mjs above.',
  'theme-bootstrap-build-check.test.mjs':
    'chained inside check:build-artifacts, itself chained inside `build`; same reasoning as ' +
    'check-build-artifacts.mjs above.',
  'generate-component-inventory.mjs':
    'a library CLI that requires explicit --webawesome-manifest/--shoelace-manifest paths and has no ' +
    'package.json script of its own; the committed component-inventory.json is regenerated by the ' +
    'network-verified `component-inventory` script (check-pinned-upstream-manifests.mjs ' +
    '--write-inventory), which calls this module\'s generateInventory() internally with the pinned, ' +
    'verified manifests.',
  'generate-docx-fixture.mjs':
    'a manual, occasional fixture regeneration tool per its own header comment; committed only when ' +
    'the fixture intentionally changes, and verified by viewer-fixture-generators.test.mjs\'s ' +
    'determinism check, not a contract-policy freshness gate against a committed artifact.',
  'generate-ebook-fixture.mjs':
    'same shape and reason as generate-docx-fixture.mjs: a manual, occasional fixture tool, not a ' +
    'freshness-gated generator.',
  'generate-theme-bootstrap.mjs':
    'writes dist/theme/theme-bootstrap.js, a BUILD OUTPUT regenerated automatically inside ' +
    'scripts/build.mjs itself; verified by check:theme-bootstrap, which is chained into `build` ' +
    '(like check:build-artifacts), never into contract-policy, so there is no committed source ' +
    'artifact for `regen` to refresh.',
  'generate-shiki-wasm.mjs':
    'writes the reviewed WASM binary, license and provenance only to dist/ inside scripts/build.mjs; ' +
    'check:build-artifacts verifies those build outputs, and there is no committed source artifact ' +
    'for `regen` to refresh.',
  'generate-side-effects.mjs':
    'its generateSideEffects() is invoked internally by generate-registration-artifacts.mjs, which ' +
    '`registrations` (already in `regen`) runs; the standalone CLI is a manual escape hatch for the ' +
    'same output, not a second committed artifact.',
  'component-metadata:history':
    'a manual, occasional git-history reconciliation (--refresh-history) for the release-history ' +
    'record, run around a release rather than after an ordinary source change (docs/agents/ci-and-gates.md).',
  'coverage-floors':
    'write-coverage-floors.mjs --write-floors encodes reviewed coverage-floor exceptions derived from ' +
    'a finished `test:coverage` run, not from source; check:coverage-floors also sits outside ' +
    'contract-policy for the same reason (docs/agents/ci-and-gates.md\'s "Coverage floors" section).',
});

// Root (repository-level) entry points that separately hand-list individual regeneration steps
// instead of delegating to this package's own `regen` script -- see `computeRootScriptCoverage`'s
// own doc comment. Each maps to the OTHER script source(s) folded into its check, for an entry
// that itself only delegates further (`scripts/regen.sh` ends by running `./package.sh`, which is what actually
// reaches the `llms` generator, and `scripts/upgrade.sh` runs `scripts/regen.sh` for every step).
export const ROOT_SCRIPT_DELEGATES = Object.freeze({
  'scripts/regen.sh': Object.freeze(['package.sh']),
  'scripts/upgrade.sh': Object.freeze(['scripts/regen.sh', 'package.sh']),
});
const repositoryRoot = path.join(packageDir, '..', '..');

function readRootScriptCoverageSources() {
  const readRootFile = (relativePath) => {
    try {
      return fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8');
    } catch {
      return null;
    }
  };
  return Object.fromEntries(
    Object.entries(ROOT_SCRIPT_DELEGATES).map(([relativePath, delegates]) => [
      relativePath,
      [readRootFile(relativePath), ...delegates.map(readRootFile)].filter((text) => text != null).join('\n'),
    ]),
  );
}

if (isMainModule(import.meta.url)) {
  const packageJson = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8'));
  const readScriptSource = (file) => {
    try {
      return fs.readFileSync(path.join(scriptsDir, file), 'utf8');
    } catch {
      return null;
    }
  };

  const result = computeCoverage({ scripts: packageJson.scripts, readScriptSource, exemptions: EXEMPTIONS });
  const rootResult = computeRootScriptCoverage({
    scripts: packageJson.scripts,
    readScriptSource,
    exemptions: EXEMPTIONS,
    rootScripts: readRootScriptCoverageSources(),
  });

  if (result.invalidExemptions.length > 0) {
    console.error(
      `check-regen-coverage: exemption(s) with no stated reason: ${result.invalidExemptions.join(', ')}`,
    );
  }
  if (result.violations.length > 0) {
    console.error(
      `\`pnpm regen\` does not reach ${result.violations.length} generator(s) a contract-policy gate requires:`,
    );
    for (const { file, reasons } of result.violations) {
      console.error(`- ${file}`);
      for (const reason of reasons) console.error(`    ${reason}`);
    }
    console.error(
      '\nAdd the missing generator to the `regen` chain in package.json (via its own `pnpm run <name>` ' +
        'script, not a re-spelled `node scripts/...` path), or add a reasoned exemption to EXEMPTIONS in ' +
        'scripts/check-regen-coverage.mjs.',
    );
  }
  if (rootResult.violations.length > 0) {
    console.error(
      `${rootResult.violations.length} root-script generator gap(s) -- a generator \`pnpm run regen\` ` +
        'reaches, but that a repo-root regeneration entry point does not:',
    );
    for (const { file, script, reasons } of rootResult.violations) {
      console.error(`- ${file} (missing from ${script})`);
      for (const reason of reasons) console.error(`    ${reason}`);
    }
    console.error(
      '\nAdd the missing generator step to the named root script (../../scripts/regen.sh or ' +
        '../../scripts/upgrade.sh), or add a reasoned exemption to EXEMPTIONS in ' +
        'scripts/check-regen-coverage.mjs.',
    );
  }

  if (!result.ok || !rootResult.ok) {
    process.exitCode = 1;
  } else {
    console.log(
      `regen coverage verified: ${result.requiredCount} gate-required generator(s) reachable from ` +
        `\`pnpm run regen\` (${result.exemptedCount} exempted), and from every root regeneration entry ` +
        'point (scripts/regen.sh, scripts/upgrade.sh).',
    );
  }
}
