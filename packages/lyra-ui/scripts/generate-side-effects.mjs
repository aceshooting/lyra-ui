import { familiesOf, ssrComponentRegistration, ssrFamilyRegistration, VARIANT_ENTRIES } from './lib/ssr-component-registration.mjs';
import { isMainModule } from './is-main-module.mjs';

// Regenerates package.json#sideEffects from the same required-entries derivation
// scripts/check-side-effects.mjs verifies against, so the array is a generated artifact instead
// of 500+ hand-maintained lines. Run after any component add/move/remove, then commit the diff.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';
import { walk } from './lib/fs-walk.mjs';

const defaultPackageDir = fileURLToPath(new URL('..', import.meta.url));

// Public entries whose documented behavior happens at import time. Keep this list deliberately
// small: ordinary exported functions and classes are tree-shakeable and do not belong here.
export const CURATED_PUBLIC_SIDE_EFFECT_ENTRIES = Object.freeze([
  { source: 'src/autoloader-cdn.ts', exportPath: './autoloader-cdn.js' },
  { source: 'src/hydration.ts', exportPath: './hydration.js' },
]);

// These classic scripts execute on import and are emitted directly into dist.
export const GENERATED_THEME_SIDE_EFFECT_ENTRIES = Object.freeze([
  './dist/theme/theme-bootstrap.js',
  './dist/theme/theme-color-bootstrap.js',
]);
// Authored classic script the build copies into dist; a bare import runs it for its effect alone.
const AUTHORED_THEME_SIDE_EFFECT_ENTRIES = Object.freeze([
  {
    source: 'src/theme/optional-look-bootstrap.mjs',
    exportPath: './theme/optional-look-bootstrap.mjs',
    target: './dist/theme/optional-look-bootstrap.mjs',
  },
]);
const themeBootstrapGenerator = 'scripts/generate-theme-bootstrap.mjs';

/** Unwraps `void x()` / `await x()` down to the call it wraps, the two shapes a bare top-level
 * side-effecting statement is written in across this package (`void registerLyraFlagPeer();`,
 * `await someAsyncInstall();`). */
function unwrapVoidAndAwait(expression) {
  let current = expression;
  while (current && (current.type === 'UnaryExpression' || current.type === 'AwaitExpression')) {
    current = current.argument;
  }
  return current;
}

const containsCall = (node) => {
  if (!node || typeof node !== 'object') return false;
  // A callback runs only if the installer calls it, which is the installer's own effect.
  if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') return false;
  if (['CallExpression', 'NewExpression', 'TaggedTemplateExpression', 'ImportExpression'].includes(node.type)) return true;
  return Object.values(node).some((value) => (Array.isArray(value) ? value.some(containsCall) : containsCall(value)));
};

/** `install(Local.prototype, ...)` for a class this module declares: setup of the module's own export,
 * which nothing can observe once that class is unused. Any other call among the arguments disqualifies it. */
function isLocalPrototypeSetup(call, localClasses) {
  const [target, ...rest] = call.type === 'CallExpression' ? call.arguments : [];
  return call.callee.type === 'Identifier' && target?.type === 'MemberExpression' && !target.computed &&
    target.property.name === 'prototype' && target.object.type === 'Identifier' &&
    localClasses.has(target.object.name) && !rest.some(containsCall);
}

/** Names of the classes declared at the top level of `program`. */
function declaredClasses(program) {
  return new Set(program.body
    .map((statement) => (statement.type.startsWith('Export') ? statement.declaration : statement))
    .filter((node) => node?.type === 'ClassDeclaration' && node.id)
    .map((node) => node.id.name));
}

/** The statements a compound statement holds. At the top level of a module they all run at import
 * time: a guard (`if (typeof window !== 'undefined') install();`), a loop over what to register, a
 * `switch`, a label. Undefined for a statement that holds no other. */
function nestedStatements(statement) {
  switch (statement.type) {
    case 'BlockStatement': return statement.body;
    case 'IfStatement': return [statement.consequent, statement.alternate];
    case 'TryStatement': return [statement.block, statement.handler?.body, statement.finalizer];
    case 'ForStatement':
    case 'ForOfStatement':
    case 'ForInStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'LabeledStatement': return [statement.body];
    case 'SwitchStatement': return statement.cases.flatMap((branch) => branch.consequent);
    default: return undefined;
  }
}

/** Whether evaluating `expression` for its effect alone makes a call: `foo()`, `foo?.()`, `ready && foo()`,
 * `ready ? foo() : bar()`, `(foo(), bar())`. */
function isEffectCall(expression, localClasses) {
  const node = unwrapVoidAndAwait(expression);
  switch (node?.type) {
    case 'CallExpression':
    case 'NewExpression': return !isLocalPrototypeSetup(node, localClasses);
    case 'ChainExpression':
    case 'ParenthesizedExpression': return isEffectCall(node.expression, localClasses);
    case 'LogicalExpression': return [node.left, node.right].some((part) => isEffectCall(part, localClasses));
    case 'ConditionalExpression': return [node.test, node.consequent, node.alternate].some((branch) => isEffectCall(branch, localClasses));
    case 'SequenceExpression': return node.expressions.some((part) => isEffectCall(part, localClasses));
    default: return false;
  }
}

/** A bare top-level `foo();` (or `void foo();` / `await foo();`) -- a statement whose entire
 * reason to exist is the call's own effect, not a value anything reads -- at any depth of the
 * compound statements around it. */
function isBareTopLevelCallStatement(statement, localClasses) {
  const nested = nestedStatements(statement);
  if (nested) return nested.some((child) => child && isBareTopLevelCallStatement(child, localClasses));
  return statement.type === 'ExpressionStatement' && isEffectCall(statement.expression, localClasses);
}

/** Whether a statement exports anything that exists at runtime; `export { type X }` does not. */
function exportsValue(statement) {
  if (!statement.type.startsWith('Export') || statement.exportKind === 'type') return false;
  return statement.type !== 'ExportNamedDeclaration' || Boolean(statement.declaration) ||
    statement.specifiers.some((specifier) => specifier.exportKind !== 'type');
}

/** A same-package relative `export * from '<specifier>'` / `export { x } from '<specifier>'`
 * (never a type-only one) or bare `import '<specifier>'`, resolved from `<file>.js` back to the `<file>.ts` source path it
 * forwards to -- so a barrel that only re-exports a side-effecting sibling is still discovered as
 * side-effecting itself, without hand-naming that barrel shape (`index.ts` and the stable
 * `lr-*.ts` tag aliases both work this way). */
function reexportSourceTargets(program, file) {
  const targets = [];
  // A module with exports of its own is kept, together with what it imports, once one is used. One
  // without exports exists only for its imports.
  const bareImports = program.body.every((statement) => !exportsValue(statement));
  for (const statement of program.body) {
    const bareImport = bareImports && statement.type === 'ImportDeclaration' && statement.specifiers.length === 0;
    if (
      (!bareImport && statement.type !== 'ExportAllDeclaration' && statement.type !== 'ExportNamedDeclaration') ||
      typeof statement.source?.value !== 'string' ||
      // Only a statement-level `export type` is erased: under `verbatimModuleSyntax`,
      // `export { type X } from` is emitted as `export {} from` and still evaluates its target.
      statement.exportKind === 'type'
    ) continue;
    const specifier = statement.source.value;
    if (!specifier.startsWith('.')) continue;
    const resolved = join(file, '..', specifier);
    targets.push(resolved.endsWith('.js') ? `${resolved.slice(0, -3)}.ts` : resolved);
  }
  return targets;
}

/**
 * Behavior-based replacement for the three filename shapes (`*-register.ts`, `*-peer(-*).ts`,
 * `index.ts`, a top-level `lr-*.ts` alias) this used to hand-match: a component-tree `.ts` module
 * requires a `package.json#sideEffects` entry when either (a) it has its own top-level
 * side-effecting call -- `flag-peer.ts`'s `setFlagUrlResolver(...)`, an `-register.ts`'s
 * `registerDocumentRenderer(...)`, but not setup of a class the module itself declares
 * (`installAccessors(LyraInputShared.prototype)`) -- or (b) it re-exports (`export ... from`) another module that does, or has no
 * exports and bare-imports one, directly or transitively (an `index.ts` barrel, a stable `lr-*.ts` alias). Neither
 * condition names a file; a future side-effect-only module survives discovery under any name.
 *
 * `.class.ts` (and `-core.class.ts`) modules are the one deliberate exception: their whole
 * contract is a plain class export, always referenced (and so always evaluated) by their sibling
 * registration entry's `defineElement()` call, and the codebase leans on exactly that property to
 * keep them independently tree-shakeable (see `installFormControlLabelSupport`'s doc comment in
 * `src/internal/form-control-labels.ts`) -- a handful legitimately also make a top-level call of
 * their own (a shared-hook installer) that must not, by itself, force the file into this array.
 *
 * @param {string} componentsRoot
 * @returns {string[]} `.ts` files, relative to `componentsRoot`, POSIX-separated
 */
export function discoverComponentSideEffectModules(componentsRoot) {
  const files = walk(componentsRoot).filter(
    (file) => file.endsWith('.ts') && !file.endsWith('.d.ts') && !file.endsWith('.test.ts') && !file.endsWith('.stories.ts'),
  );
  const directlySideEffecting = new Set();
  const reexportTargets = new Map();

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const result = parseSync(file, source);
    if (result.errors.length > 0) {
      const detail = result.errors.slice(0, 3).map((error) => error.message).join('; ');
      throw new Error(`${relative(componentsRoot, file)}: sideEffects discovery parser failed: ${detail}`);
    }
    const eligibleForDirectCall = !file.endsWith('.class.ts');
    const localClasses = declaredClasses(result.program);
    let direct = false;
    for (const statement of result.program.body) {
      if (eligibleForDirectCall && isBareTopLevelCallStatement(statement, localClasses)) direct = true;
    }
    if (direct) directlySideEffecting.add(file);
    reexportTargets.set(file, reexportSourceTargets(result.program, file));
  }

  // Fixed-point closure: a re-export barrel picks up requiredness from whatever it forwards to,
  // which may itself only be required because IT forwards further (a family `index.ts` re-
  // exporting a component's `lr-*.ts`-shaped registration entry one level down).
  let changed = true;
  while (changed) {
    changed = false;
    for (const [file, targets] of reexportTargets) {
      if (directlySideEffecting.has(file)) continue;
      if (targets.some((target) => directlySideEffecting.has(target))) {
        directlySideEffecting.add(file);
        changed = true;
      }
    }
  }

  return [...directlySideEffecting]
    .map((file) => relative(componentsRoot, file).replaceAll('\\', '/'))
    .sort();
}

export function deriveSideEffects(packageDir = defaultPackageDir) {
  const sourceRoot = join(packageDir, 'src');
  const componentsRoot = join(sourceRoot, 'components');
  const translationsRoot = join(sourceRoot, 'translations');
  const inventoryPath = join(packageDir, 'scripts', 'fixtures', 'component-inventory.json');
  const packageJsonPath = join(packageDir, 'package.json');
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
  const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  if (inventory.schemaVersion !== 1 || !Array.isArray(inventory.components)) {
    throw new Error('component-inventory.json uses an unsupported schema; expected schemaVersion 1 with components[]');
  }
  const registrationModules = inventory.components.map((component) => component.registrationModule);
  if (registrationModules.some((module) => typeof module !== 'string' || !module.startsWith('src/components/') || !module.endsWith('.ts'))) {
    throw new Error('component-inventory.json contains an invalid registrationModule');
  }
  if (new Set(registrationModules).size !== registrationModules.length) {
    throw new Error('component-inventory.json contains duplicate registrationModule entries');
  }

  // The two compatibility entries are the modules whose documented behavior *is* an import-time
  // side effect (they register every component). The package root (`src/lyra.ts`) is deliberately
  // absent: it is registration-free from 8.0.0 onward, and declaring a pure re-export barrel as
  // side-effectful would force bundlers to evaluate it — and therefore every module it re-exports
  // from — defeating the tree-shaking the registration-free root exists to enable.
  const required = new Set(['./src/all.ts', './dist/all.js', './src/ssr/all.ts', './dist/ssr/all.js']);

  if (!existsSync(join(packageDir, themeBootstrapGenerator))) {
    throw new Error(`public side-effect generator is missing: ${themeBootstrapGenerator}`);
  }
  for (const target of GENERATED_THEME_SIDE_EFFECT_ENTRIES) {
    const exportPath = target.replace('./dist/theme/', './');
    if (pkg.exports?.[exportPath] !== target) {
      throw new Error(`${exportPath} must export generated script ${target}`);
    }
    required.add(target);
  }

  for (const { source, exportPath, target } of AUTHORED_THEME_SIDE_EFFECT_ENTRIES) {
    // Small synthetic package fixtures ship neither the script nor its route.
    if (!existsSync(join(packageDir, source))) {
      if (pkg.exports?.[exportPath] === undefined) continue;
      throw new Error(`public side-effect script is missing: ${source}`);
    }
    if (pkg.exports?.[exportPath] !== target) throw new Error(`${exportPath} must export script ${target}`);
    required.add(`./${source}`);
    required.add(target);
  }

  for (const entry of CURATED_PUBLIC_SIDE_EFFECT_ENTRIES) {
    const sourcePath = join(packageDir, entry.source);
    if (!existsSync(sourcePath)) {
      throw new Error(`curated public side-effect source is missing: ${entry.source}`);
    }
    const distTarget = `./dist/${entry.source.slice('src/'.length).replace(/\.ts$/, '.js')}`;
    const declarationTarget = distTarget.replace(/\.js$/, '.d.ts');
    const packageExport = pkg.exports?.[entry.exportPath];
    const actualDefault =
      typeof packageExport === 'string' ? packageExport : packageExport?.default;
    const actualTypes = typeof packageExport === 'object' ? packageExport?.types : undefined;
    if (actualDefault !== distTarget || actualTypes !== declarationTarget) {
      throw new Error(
        `${entry.exportPath} must export types ${declarationTarget} and default ${distTarget}`,
      );
    }
    required.add(`./${entry.source}`);
    required.add(distTarget);
  }

  const staticImports = new Map();
  const names = [...inventory.components.map((component) => component.tag), ...Object.keys(VARIANT_ENTRIES)];
  for (const wrapper of [
    ...names.map((name) => ssrComponentRegistration(name, packageDir, staticImports)),
    ...familiesOf(packageDir).map((family) => ssrFamilyRegistration(family, packageDir, staticImports)),
  ]) {
    if (!wrapper) continue;
    required.add(`./${wrapper}`);
    required.add(`./${wrapper.replace(/^src\//, 'dist/').replace(/\.ts$/, '.js')}`);
  }
  for (const registrationModule of registrationModules) {
    const sourceEntry = `./${registrationModule.replaceAll('\\', '/')}`;
    required.add(sourceEntry);
    required.add(sourceEntry.replace(/^\.\/src\//, './dist/').replace(/\.ts$/, '.js'));
  }

// Side-effect-only modules with no inventory registration of their own have to be derived from
// the file tree directly. This used to hand-match three filename shapes (a `*-register.ts` --
// archive-viewer / ebook-viewer register a document-viewer renderer rather than a custom element;
// a `*-peer(-*).ts` -- flag-peer installs an optional-peer resolver via `setFlagUrlResolver()`,
// and a QUALIFIED variant like `flag-peer-bulk.ts` is the same kind of module; a per-family
// `index.ts` barrel; a stable one-tag `lr-*.ts` alias). A name is not a behavior, though: 11.2.0
// shipped `flag-peer-bulk.js` as its headline <lr-flag> entry point and the bare-suffix pattern
// here could not see it, so a bundler honouring `sideEffects` dropped the module outright --
// quieter than the missing export route it shipped alongside, since the import still compiled and
// then simply did nothing at runtime. `discoverComponentSideEffectModules` replaces the name match
// with the actual behavior every one of those shapes shares: a top-level side-effecting call, or a
// re-export chain that reaches one, so a future side-effect-only module survives discovery under
// any name.
  for (const relPath of discoverComponentSideEffectModules(componentsRoot)) {
    required.add(`./src/components/${relPath}`);
    required.add(`./dist/components/${relPath.replace(/\.ts$/, '.js')}`);
  }

  // Locale modules register themselves with the global locale registry at import time, so the
  // source paths used by repository-local bundlers need explicit retention.
  for (const file of walk(translationsRoot)) {
    if (!file.endsWith('.ts') || file.endsWith('.d.ts') || file.endsWith('.test.ts')) continue;
    const relPath = relative(sourceRoot, file).replaceAll('\\', '/');
    required.add(`./src/${relPath}`);
    // Real catalogs publish from @aceshooting/lyra-translations; only pseudo-locales stay in dist.
    if (relPath.startsWith('translations/pseudo/')) required.add(`./dist/${relPath.replace(/\.ts$/, '.js')}`);
  }

  // A bare CSS import exists solely for its style side effect. Derive every shipped source CSS
  // asset instead of naming theme.css specially so future opt-in bundles cannot be added to the
  // exports map without also becoming tree-shaking-safe.
  for (const file of walk(sourceRoot)) {
    if (!file.endsWith('.css')) continue;
    const relPath = relative(sourceRoot, file).replaceAll('\\', '/');
    required.add(`./src/${relPath}`);
    required.add(`./dist/${relPath}`);
  }

  // These families are uniform import-time registration modules. A glob keeps the same source
  // and published coverage while avoiding hundreds of repeated manifest entries. Tiny synthetic
  // fixtures retain exact entries so their missing-file behavior remains easy to inspect.
  const groups = [
    { pattern: './src/translations/**/*.ts', match: /^\.\/src\/translations\/.*\.ts$/u },
    { pattern: './src/components/lr-*.ts', match: /^\.\/src\/components\/lr-[^/]+\.ts$/u },
    { pattern: './src/ssr/*.ts', match: /^\.\/src\/ssr\/[^/]+\.ts$/u },
    { pattern: './dist/ssr/*.js', match: /^\.\/dist\/ssr\/[^/]+\.js$/u },
    { pattern: './dist/components/lr-*.js', match: /^\.\/dist\/components\/lr-[^/]+\.js$/u },
  ];
  for (const { pattern, match } of groups) {
    const entries = [...required].filter((entry) => match.test(entry));
    if (entries.length < 16) continue;
    for (const entry of entries) required.delete(entry);
    required.add(pattern);
  }

  return [...required].sort();
}

export function generateSideEffects(packageDir = defaultPackageDir) {
  const packageJsonPath = join(packageDir, 'package.json');
  const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  pkg.sideEffects = deriveSideEffects(packageDir);
  writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2) + '\n');
  return pkg.sideEffects;
}

if (isMainModule(import.meta.url)) {
  const entries = generateSideEffects();
  console.log(`package.json#sideEffects regenerated: ${entries.length} entries.`);
}
