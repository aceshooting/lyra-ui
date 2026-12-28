#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

// Generates the published registration-graph artifact (`registrations.json`): for every stable
// per-tag entry (`src/components/lr-*.ts`, verified by `generate-tag-aliases.mjs`), the complete set of `<lr-*>` tags that importing it defines as a side effect -- its own tag
// plus every composed-child registration its registration entry pulls in transitively. Importing
// `@aceshooting/lyra-ui/components/lr-table.js` also registers `<lr-empty>`, `<lr-pagination>`,
// `<lr-skeleton>` and `<lr-spinner>`, because `lr-table.ts` imports those siblings' own registration
// entries (not their side-effect-free `*.class.js`) through lazy `import()`s the first time the
// table shows one of them. A static import defines its tag at once. `lazyRegisters` names the
// first-use subset, so a reader can tell which tags exist as soon as the import settles.
//
// The transitive-import walk is NOT reimplemented here: it reuses
// `analyzeComponentDependencies()` from `check-component-dependencies.mjs`, which already resolves
// each registration entry's full import closure (static imports, re-exports, and lazy `import()`
// alike) and already separates the tags found there into directly-imported vs. reached-only-
// transitively. This generator's only new work is translating that per-`registrationModule` graph
// onto the stable per-tag entry specifiers, so a
// consumer wanting to statically verify "does importing this specifier register that tag" reads
// one small generated JSON file instead of parsing shipped minified JavaScript for import
// specifiers and `defineElement(...)` call literals.
//
// Two entry shapes:
//  - Per-tag entries (one per `scripts/fixtures/component-inventory.json` component): `tag`,
//    the stable `entry` (`./components/lr-<tag>.js`), `registrationModule` (the `src/` path),
//    `distModule` (the published specifier of that same module, equal to `entry` because the
//    tag-shaped entry is the tag's only registration module), `registers`, `localeKeys`.
//  - Published integration-bridge entries, for a registration specifier that installs an
//    integration (an optional-peer resolver, a lazy document-format registrar) without being any
//    single component's own per-tag alias -- `flag-peer.js`, every document format's
//    `*-viewer-register.js` and the lean or deep `*-register.js` modules. The list is not kept by
//    hand: it is every module below a component directory that `package.json` both publishes and
//    names in `sideEffects`, and that registers a tag, plus each published top-level `lr-*` variant
//    entry (`lr-agent-workspace-core.js`) that registers another entry's tag. These have no owning `tag` (the field is omitted, not defined to
//    `lr-` prefix rules for tags), and `entry`/`distModule` both hold the one published specifier
//    that names them, since there is no separate alias to distinguish from the underlying module.
//    Their `registers`/`localeKeys` are derived from the real transitive import closure of that
//    module -- including the lazy `import()` a document-format registrar uses to load its viewer
//    once a matching file actually appears -- never inferred from the module's file name.
//
// `localeKeys` (both shapes): the `LyraMessageKey`s reachable by every tag the entry registers,
// reusing `reachableCatalogKeys()` from `generate-default-string-slices.mjs` -- the exact per-class
// reachability walk that already derives the tree-shakeable default-string slices, dynamic-key
// (e.g. a `{ triggerKey: 'attachmentTriggerFiles' }`-shaped lookup table) fallback included. Not
// re-derived here: this generator only unions that per-class result across an entry's `registers`.
//
// Not folded into `custom-elements.json`: that manifest declares one custom element per FAMILY
// source module (one `LyraTable` class declaration under `src/components/data/table/`), with no
// field mapping a stable per-tag ENTRY specifier to that declaration and none for the extra tags a
// given entry's side effects register -- decision 22 explicitly forbids adding fields to it for
// this.
//
// Run directly: `node scripts/generate-registration-graph.mjs` (writes), `--check` (verifies
// freshness without writing). Wired into `pnpm run registration-graph` / `check:registration-graph`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEnglishDefaults } from './lib/message-catalog.mjs';
import { parseSync } from 'oxc-parser';
import { runtimeModuleEdges } from './lib/runtime-module-edges.mjs';
import { analyzeComponentDependencies, collectSources, locallyRegisteredTags } from './check-component-dependencies.mjs';
import { DEFAULT_STRING_SLICE_EXCLUSIONS } from './default-string-slice-exclusions.mjs';
import { applyConfiguredExclusions, reachableCatalogKeys } from './generate-default-string-slices.mjs';
import { deriveTagAliases } from './generate-tag-aliases.mjs';
import { compareCodeUnits } from './lib/compare-code-units.mjs';
import { visitAst } from './lib/ast.mjs';

const defaultPackageDir = fileURLToPath(new URL('..', import.meta.url));

function invariant(condition, message) {
  if (!condition) throw new Error(`Invalid registration graph: ${message}`);
}

/**
 * Published modules with side effects that are not per-tag component aliases: below a component
 * directory, named in `package.json#sideEffects` and exported, or a top-level `lr-*` variant entry
 * that registers the tag of another entry. `components/index`-style family entries only re-export
 * the per-tag aliases, so they are not listed.
 */
export function publishedSideEffectModules(packageJson, registrationByModule = new Map()) {
  const nested = packageJson.sideEffects
    .filter((path) => /^\.\/src\/components\/[^/]+\/[^/]+\/[^/]+\.ts$/u.test(path))
    .map((path) => path.slice(2));
  const variants = Object.keys(packageJson.exports)
    .filter((specifier) => /^\.\/components\/lr-[a-z0-9-]+\.js$/u.test(specifier))
    .map((specifier) => `src/${specifier.slice(2).replace(/\.js$/u, '.ts')}`);
  return [...nested, ...variants]
    .filter((path) => !registrationByModule.has(path) && packageJson.exports[publishedSpecifierFor(path)])
    .sort(compareCodeUnits);
}

/** `src/components/<rest>.ts` -> `./components/<rest>.js`, the published specifier an
 *  integration-bridge module ships under in `package.json#exports`. */
function publishedSpecifierFor(registrationModule) {
  const prefix = 'src/components/';
  invariant(registrationModule.startsWith(prefix), `${registrationModule}: expected a src/components/ path`);
  return `./components/${registrationModule.slice(prefix.length).replace(/\.ts$/u, '.js')}`;
}

function parseModule(file, source) {
  const result = parseSync(file, source);
  if (result.errors.length > 0) {
    throw new Error(
      `${file}: registration-graph parser failed: ${result.errors.map((error) => error.message ?? String(error)).join('; ')}`,
    );
  }
  return result.program;
}


/**
 * Every relative specifier a module imports, statically or via a lazy `import()` -- the same
 * import shapes `check-component-dependencies.mjs`'s own `moduleImports()` follows (type-only
 * imports/exports excluded, a dynamic `import('literal')` or single-quasi template counted),
 * scoped down to just the specifier strings this closure walk needs.
 */
function importedSpecifiers(program, { eagerOnly = false } = {}) {
  return runtimeModuleEdges(program)
    .filter(({ kind }) => !eagerOnly || kind !== 'dynamic-import')
    .map(({ specifier }) => specifier);
}

/** Resolve a relative specifier against the same virtual `files` map
 *  `check-component-dependencies.mjs` builds (`.js` -> `.ts`, plus `/index.ts`). */
function resolveRelativeSpecifier(files, fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = posix.normalize(posix.join(posix.dirname(fromFile), specifier));
  const candidates = base.endsWith('.js')
    ? [base.replace(/\.js$/u, '.ts')]
    : [base, `${base}.ts`, posix.join(base, 'index.ts')];
  for (const candidate of candidates) if (files.has(candidate)) return candidate;
  return null;
}

/**
 * The `<lr-*>` tags importing `entryFile` registers, by the same transitive-import-closure rule
 * (static imports, re-exports, and lazy `import()` alike) `check-component-dependencies.mjs` uses
 * for every inventory component's own registration entry -- exposed here for a published
 * registration specifier that is not itself one of the inventory's per-tag components (an
 * integration bridge such as an optional-peer resolver or a lazy document-format registrar).
 */
function registeredTagsFrom(entryFile, { files, registrationByModule, knownTags, eagerOnly = false, scans = new Map() }) {
  const seen = new Set([entryFile]);
  const queue = [entryFile];
  const registered = new Set();
  while (queue.length > 0) {
    const file = queue.pop();
    const source = files.get(file);
    invariant(source !== undefined, `${entryFile}: ${file} is not part of the shipped source tree`);
    const tag = registrationByModule.get(file);
    if (tag) registered.add(tag);
    // Every entry walks a large slice of the same module graph; parse each module once per derivation.
    let scan = scans.get(file);
    if (!scan) {
      const program = parseModule(file, source);
      scan = {
        localTags: locallyRegisteredTags(source, file),
        eager: importedSpecifiers(program, { eagerOnly: true }),
        all: importedSpecifiers(program),
      };
      scans.set(file, scan);
    }
    for (const local of scan.localTags) {
      if (knownTags.has(local)) registered.add(local);
    }
    for (const specifier of eagerOnly ? scan.eager : scan.all) {
      const resolved = resolveRelativeSpecifier(files, file, specifier);
      if (!resolved || seen.has(resolved)) continue;
      seen.add(resolved);
      queue.push(resolved);
    }
  }
  return [...registered].sort(compareCodeUnits);
}

/** Source modules of the component classes that the classes of `classModule` extend, directly or through a mixin. */
function superclassModules(classModule, source) {
  const { program } = parseSync(classModule, source);
  const bases = new Set();
  visitAst(program, (node) => {
    if (node.type === 'ClassDeclaration' && node.superClass) {
      visitAst(node.superClass, ({ type, name }) => void (type === 'Identifier' && bases.add(name)));
    }
  });
  return program.body
    .filter((node) => node.type === 'ImportDeclaration' && /^\..*(?:\.class|-shared)\.js$/u.test(node.source.value)
      && node.specifiers.some(({ local }) => bases.has(local.name)))
    .map((node) => posix.join(posix.dirname(classModule), node.source.value).replace(/\.js$/u, '.ts'));
}

/**
 * `{ entries, findings }` for the real component tree under `packageDir`. `findings` are
 * `analyzeComponentDependencies`'s own component-dependency findings, forwarded rather than
 * swallowed: `check:component-dependencies` is the gate that fails the build on them, this
 * generator only lets a caller (the test suite, `checkRegistrationGraph`) see what it saw while
 * deriving the graph, rather than silently trusting a possibly-incomplete registration entry.
 *
 * @param {{schemaVersion: 1, components: Array<{tag: string, classModule: string,
 *   registrationModule: string}>}} inventory
 */
export async function deriveRegistrationGraph(inventory, { packageDir = defaultPackageDir } = {}) {
  invariant(inventory?.schemaVersion === 1, 'schemaVersion must be 1');
  invariant(Array.isArray(inventory.components), 'components must be an array');

  const components = inventory.components.map(({ tag, classModule, registrationModule }) => ({
    tag,
    classModule,
    registrationModule,
  }));
  const files = collectSources(join(packageDir, 'src'), new Map());
  const { findings, graph } = analyzeComponentDependencies({ components, files });
  const byTag = new Map(graph.map((component) => [component.tag, component]));
  const aliases = deriveTagAliases(inventory);

  const registrationByModule = new Map(components.map((component) => [component.registrationModule, component.tag]));
  const knownTags = new Set(components.map((component) => component.tag));
  const scans = new Map();
  const classModuleByTag = new Map(components.map((component) => [component.tag, component.classModule]));
  const packageJson = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));

  const catalogKeys = new Set(readEnglishDefaults(packageDir).raw.keys());
  const sourceRoot = join(packageDir, 'src');
  const sourceCache = new Map();
  const localeKeysByModule = new Map();
  function localeKeysForTag(tag) {
    const classModule = classModuleByTag.get(tag);
    invariant(classModule, `${tag}: missing classModule for locale-key reachability`);
    return localeKeysForModule(classModule);
  }
  async function localeKeysForModule(classModule) {
    if (localeKeysByModule.has(classModule)) return localeKeysByModule.get(classModule);
    const promise = (async () => {
      const file = join(packageDir, classModule);
      const source = files.get(classModule);
      invariant(source !== undefined, `${classModule}: missing from the shipped source tree`);
      const discovered = await reachableCatalogKeys(file, catalogKeys, sourceRoot, sourceCache);
      // Same conservative-discovery-then-validated-exclusion narrowing
      // generateDefaultStringSlices() applies to its own per-class slice, so `localeKeys` matches
      // the keys the registered class's real `defaultStrings` block ships, not the more
      // conservative raw whole-graph walk.
      const own = applyConfiguredExclusions({
        packageDir,
        file,
        source,
        keys: discovered,
        catalogKeys,
        exclusions: DEFAULT_STRING_SLICE_EXCLUSIONS,
      });
      // That slice leaves out what the class inherits through `super.defaultStrings`.
      const inherited = await Promise.all(superclassModules(classModule, source).map(localeKeysForModule));
      return [...new Set([...own, ...inherited.flat()])];
    })();
    localeKeysByModule.set(classModule, promise);
    return promise;
  }
  async function localeKeysForRegisters(registers) {
    const perTag = await Promise.all(registers.map((tag) => localeKeysForTag(tag)));
    return [...new Set(perTag.flat())].sort(compareCodeUnits);
  }

  // The subset of `registers` that importing the module does NOT define at evaluation time: tags
  // reached only through a lazy `import()` (a composed child registered on first use, a document
  // format's viewer loaded once a matching file appears). Everything else in `registers` is
  // defined by the time the import settles.
  function reachableFrom(registrationModule) {
    return new Set(registeredTagsFrom(registrationModule, { files, registrationByModule, knownTags, scans }));
  }
  function lazyRegistersFrom(registrationModule, registers) {
    const context = { files, registrationByModule, knownTags, scans };
    const eager = new Set(registeredTagsFrom(registrationModule, { ...context, eagerOnly: true }));
    const reachable = reachableFrom(registrationModule);
    return registers.filter((tag) => reachable.has(tag) && !eager.has(tag));
  }

  function assertPublished(specifier) {
    invariant(packageJson.exports?.[specifier] !== undefined, `${specifier}: not a published package.json#exports entry`);
  }

  const entries = await Promise.all(
    aliases.map(async (alias) => {
      const component = byTag.get(alias.tag);
      invariant(component, `${alias.tag}: missing from the component-dependency graph`);
      const reachable = reachableFrom(alias.registrationModule);
      const composed = [
        ...new Set([alias.tag, ...component.directComponents, ...component.transitiveComponents]),
      ].sort(compareCodeUnits);
      // An entry may leave a rendered tag to its host on purpose (`lr-menu-item` renders `lr-menu`):
      // it needs that tag, but importing it does not define it.
      const registers = composed.filter((tag) => reachable.has(tag));
      const unregistered = composed.filter((tag) => !reachable.has(tag));
      assertPublished(alias.exportPath);
      const distModule = alias.exportPath;
      const localeKeys = await localeKeysForRegisters(registers);
      const lazyRegisters = lazyRegistersFrom(alias.registrationModule, registers);
      return {
        tag: alias.tag,
        entry: alias.exportPath,
        registrationModule: alias.registrationModule,
        distModule,
        registers,
        lazyRegisters,
        ...(unregistered.length > 0 ? { unregistered } : {}),
        localeKeys,
      };
    }),
  );

  const integrationEntries = await Promise.all(
    publishedSideEffectModules(packageJson, registrationByModule).map(async (registrationModule) => {
      invariant(files.has(registrationModule), `${registrationModule}: missing from the shipped source tree`);
      const distModule = publishedSpecifierFor(registrationModule);
      assertPublished(distModule);
      const registers = registeredTagsFrom(registrationModule, { files, registrationByModule, knownTags, scans });
      if (registers.length === 0) return null;
      const localeKeys = await localeKeysForRegisters(registers);
      return {
        entry: distModule,
        registrationModule,
        distModule,
        registers,
        lazyRegisters: lazyRegistersFrom(registrationModule, registers),
        localeKeys,
      };
    }),
  );
  const integrations = integrationEntries.filter((entry) => entry !== null);
  integrations.sort((left, right) => compareCodeUnits(left.entry, right.entry));

  // Integration bridges are kept OUT of `entries`. Every `entries` member has always carried a
  // `tag`, and a reader written against the first shape of this artifact keys by it; mixing in
  // tag-less rows would silently hand such a reader `undefined`. A separate array is additive, so
  // the schema stays at version 1.
  return { entries, integrations, findings };
}

/** Compact single-line JSON, trailing newline -- same shape as `custom-elements.json`. */
export function renderRegistrationGraph(entries, integrations = []) {
  const artifact = {
    $comment:
      'Generated registration-graph metadata. `entries` has one row per stable alias '
      + '`./components/lr-<tag>.js`, always carrying `tag`. `integrations` lists the published '
      + 'integration-bridge specifiers -- an optional-peer resolver, a lazy document-format '
      + 'registrar -- that install an integration without being any single component\'s own '
      + 'alias, so they carry no `tag`. For every row, `registers` lists every <lr-*> tag that '
      + 'importing `entry` defines, direct or transitive, at import time or on first use (e.g. '
      + 'lr-table.js also registers lr-empty/lr-number-input/lr-pagination/lr-skeleton/lr-spinner); '
      + '`lazyRegisters` is the subset defined only on first use, through a lazy import (lr-table.js '
      + 'defines all five when those children first render), so '
      + 'every other `registers` tag is defined once the import settles; `distModule` is that '
      + 'retained published deep specifier, or `entry` when no separate deep route is exported '
      + '(also equal to `entry` for an integration bridge); `localeKeys` lists every LyraMessageKey '
      + 'the registered tags can reach, from the '
      + 'same reachability analysis generate-default-string-slices.mjs uses for the tree-shakeable '
      + 'locale slices. `integrations`, `distModule`, `lazyRegisters` and `localeKeys` are additive to schema '
      + 'version 1. Run `pnpm run registration-graph` (scripts/generate-registration-graph.mjs) to '
      + 'refresh.',
    schemaVersion: 1,
    entries,
    integrations,
  };
  return `${JSON.stringify(artifact)}\n`;
}

function artifactPath(packageDir) {
  return join(packageDir, 'registrations.json');
}

function readInventory(packageDir) {
  return JSON.parse(
    readFileSync(join(packageDir, 'scripts', 'fixtures', 'component-inventory.json'), 'utf8'),
  );
}

/** `{ stale, expected, path, entries, findings }` without writing anything. */
export async function checkRegistrationGraph(packageDir = defaultPackageDir) {
  const { entries, integrations, findings } = await deriveRegistrationGraph(readInventory(packageDir), { packageDir });
  const expected = renderRegistrationGraph(entries, integrations);
  const path = artifactPath(packageDir);
  const stale = !existsSync(path) || readFileSync(path, 'utf8') !== expected;
  return { stale, expected, path, entries, integrations, findings };
}

export async function generateRegistrationGraph(packageDir = defaultPackageDir) {
  const { entries, integrations, findings } = await deriveRegistrationGraph(readInventory(packageDir), { packageDir });
  writeFileSync(artifactPath(packageDir), renderRegistrationGraph(entries, integrations));
  return { entries, integrations, findings };
}

async function run(argv) {
  const unknown = argv.filter((argument) => argument !== '--check');
  if (unknown.length > 0) {
    console.error(`Unknown option(s): ${unknown.join(', ')}`);
    process.exitCode = 1;
    return;
  }

  if (argv.includes('--check')) {
    const { stale, entries, findings, path } = await checkRegistrationGraph();
    if (stale) {
      console.error(`${path} is stale; run \`pnpm run registration-graph\`.`);
      process.exitCode = 1;
      return;
    }
    console.log(
      `Registration graph is fresh (${entries.length} entries, ${findings.length} component-dependency finding(s)).`,
    );
    return;
  }

  const { entries, findings } = await generateRegistrationGraph();
  console.log(
    `Registration graph generated (${entries.length} entries, ${findings.length} component-dependency finding(s)).`,
  );
}

if (isMainModule(import.meta.url)) await run(process.argv.slice(2));
