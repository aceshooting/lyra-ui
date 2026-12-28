// Every publishable workspace package specifier that a SHIPPED file tells a reader to import must
// actually resolve through that package's `package.json#exports`. An exports map blocks everything
// it does not list, so a documented-but-unlisted specifier is not a soft docs bug -- it is a hard
// build error in the consumer, with the package's own docs as the thing that caused it.
//
// This exists because that happened twice, silently:
//   * `flag-peer-bulk.js` -- 11.2.0's headline <lr-flag> entry point, named by the changelog, by
//     `llms/components/lr-flag.md` and by `flag.class.d.ts`, shipped with no export route at all.
//     `findUnclassifiedHelperModules()` is supposed to make that impossible, and missed it because
//     a qualified suffix (`-peer-bulk`) is not the bare suffix (`-peer`).
//   * `flow-canvas/flow-types.js` -- named as an import in `llms/data.md` and the generated
//     `llms/components/lr-flow-canvas.md`, likewise unlisted. Nothing in the naming convention
//     would ever have caught this one.
//
// The lesson both share is that a naming convention over the SOURCE tree cannot see a promise made
// in prose. This check reads the promises instead: it starts from what is written down, not from
// what the file tree happens to look like, so it catches the next one whatever it is called.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { walk } from './lib/fs-walk.mjs';
import { resolveExportEntry } from './lib/package-exports.mjs';

const defaultPackageDir = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** Every published package of the workspace; each ships docs that may name any of the others. */
export function workspacePackageDirs(packagesDir = dirname(defaultPackageDir)) {
  return readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(packagesDir, entry.name, 'package.json')))
    .map((entry) => join(packagesDir, entry.name))
    .filter((directory) => JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')).private !== true)
    .sort();
}

/**
 * Specifiers that appear inside a real import statement in a shipped file and are nonetheless
 * expected NOT to resolve. Each needs a reason; "it's fine" is not one. Keep this list tiny -- an
 * entry here is a promise this check has agreed not to keep, so an entry no shipped file still
 * documents is reported as stale.
 */
export const DOC_SPECIFIER_EXCEPTIONS = Object.freeze([]);

const SCANNED_ROOTS = Object.freeze(['llms', 'src']);
const SCANNED_FILES = Object.freeze(['README.md', 'llms.txt', 'llms-full.txt']);

// Only real module specifiers count. Bare prose mentions of a directory (`@aceshooting/lyra-ui/
// components/`), and namespaced identifier strings that merely borrow the package name
// (`Symbol.for('@aceshooting/lyra-ui/markdown-katex-override')`, the toast-region protocol ids),
// are not instructions to import anything.
//
// Two shapes count, and BOTH are needed. A code-fence `import ... from '<specifier>'` is the
// obvious one, and it is how `flow-types.js` was promised. It is NOT how `flag-peer-bulk.js` was
// promised: `llms/components/lr-flag.md` says "Alternatively, import `<specifier>` instead of ..."
// in running prose. A reader acts on that sentence exactly as readily as on a fenced example, so a
// check that only understood fenced imports would have re-shipped the very bug that motivated it.
const IMPORT_PATTERNS = Object.freeze([
  /\bfrom\s*(['"])([^'"]+)\1/g,
  /\bimport\s*(['"])([^'"]+)\1/g,
  /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
  /\bexport\s*\*\s*from\s*(['"])([^'"]+)\1/g,
]);

// A concrete module path anywhere -- prose, backticks, a JSDoc line. Requiring a real file
// extension is what keeps directory prose and `Symbol.for()` namespaces out. The trailing
// `(?![A-Za-z0-9])` is load-bearing: without it the `js` alternative matches the first three
// characters of `.json` and reports a `custom-elements.js` nobody ever wrote.
function concreteModulePattern(packageName) {
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `(?<!node_modules/)${escaped}/[A-Za-z0-9._/-]+\\.(?:[cm]?js|css|json)(?![A-Za-z0-9])`,
    'g',
  );
}

function scannedFiles(packageDir) {
  const files = [];
  for (const name of SCANNED_FILES) {
    const path = join(packageDir, name);
    try {
      if (statSync(path).isFile()) files.push(path);
    } catch {
      // Optional: llms-full.txt is generated and may legitimately be absent mid-build.
    }
  }
  for (const root of SCANNED_ROOTS) {
    const path = join(packageDir, root);
    try {
      if (!statSync(path).isDirectory()) continue;
    } catch {
      continue;
    }
    for (const file of walk(path)) {
      if (file.endsWith('.test.ts') || file.endsWith('.stories.ts')) continue;
      if (file.endsWith('.md') || file.endsWith('.ts') || file.endsWith('.txt')) files.push(file);
    }
  }
  return files;
}

/**
 * Every distinct specifier of `packageName` (the package itself by default) that a file shipped by
 * `packageDir` tells a reader to import.
 */
export function collectDocumentedSpecifiers(
  packageDir = defaultPackageDir,
  packageName = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')).name,
) {
  if (typeof packageName !== 'string' || packageName.length === 0) {
    throw new Error(`${join(packageDir, 'package.json')} has no package name.`);
  }
  const concretePattern = concreteModulePattern(packageName);
  const found = new Map();
  for (const file of scannedFiles(packageDir)) {
    // A migration table row of kind `module` names the FORMER specifier a consumer should stop
    // importing (it deliberately no longer resolves), so those rows are not instructions to import.
    const contents = readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => !line.startsWith('| module |'))
      .join('\n');
    for (const pattern of IMPORT_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(contents)) !== null) {
        // Bundlers resolve the path without its query (`x.css?inline`, `x.svg?url`), which only picks a transform.
        const specifier = match[2].replace(/[?#].*$/u, '');
        if (specifier !== packageName && !specifier.startsWith(`${packageName}/`)) continue;
        // `<entry>` is a placeholder for any route, not a specifier a reader can copy.
        if (/<[^>]*>/.test(specifier)) continue;
        if (!found.has(specifier)) found.set(specifier, new Set());
        found.get(specifier).add(relative(packageDir, file).replaceAll('\\', '/'));
      }
    }
    concretePattern.lastIndex = 0;
    let concrete;
    while ((concrete = concretePattern.exec(contents)) !== null) {
      const specifier = concrete[0];
      if (!found.has(specifier)) found.set(specifier, new Set());
      found.get(specifier).add(relative(packageDir, file).replaceAll('\\', '/'));
    }
  }
  return found;
}

function resolvesThroughExports(specifier, exportsMap, packageName) {
  const subpath = specifier === packageName ? '.' : `./${specifier.slice(packageName.length + 1)}`;
  return resolveExportEntry(exportsMap, subpath) !== null;
}

/** The subpath map of `package.json#exports`, or `null` when the package publishes every file. */
function packageExportsMap(pkg) {
  if (pkg.exports === undefined) return null;
  const isSubpathMap = pkg.exports && typeof pkg.exports === 'object' && !Array.isArray(pkg.exports)
    && Object.keys(pkg.exports).every((key) => key.startsWith('.'));
  return isSubpathMap ? pkg.exports : { '.': pkg.exports };
}

// Abbreviated module routes in prose: `components/<...>.js` without the package prefix,
// `.../<dir>/<file>.js`, `../<dir>/<file>.js`, and a bare `<name>.js`. A reader resolves each against
// the package as readily as a full specifier, so a route the exports map does not list is the same
// hard failure. The bare form is only judged when `<name>` is a component directory, because that is
// exactly the per-directory registration module shape the package no longer ships; any other bare
// file name is not claimed to be a module of this package at all.
const ABBREVIATED_ROUTE_PATTERN = /`((?:\.\.\.\/|\.\.\/|components\/)?(?:[a-z0-9-]+\/)*([a-z0-9][a-z0-9-]*)\.js)`/g;

/**
 * Bare `<name>.js` file names that coincide with a component directory but name something else.
 * Each entry states what it names.
 */
export const BARE_ROUTE_EXCEPTIONS = Object.freeze(
  new Map([['chart.js', 'the Chart.js peer library, not a module of this package']]),
);

/** Component directory names (`src/components/<family>/<dir>/`) of a package, or an empty set. */
export function componentDirectoryNames(packageDir) {
  const names = new Set();
  const root = join(packageDir, 'src', 'components');
  let families;
  try {
    families = readdirSync(root, { withFileTypes: true });
  } catch {
    return names;
  }
  for (const family of families) {
    if (!family.isDirectory()) continue;
    for (const entry of readdirSync(join(root, family.name), { withFileTypes: true })) {
      if (entry.isDirectory()) names.add(entry.name);
    }
  }
  return names;
}

/**
 * Reports abbreviated `.js` routes in `documents` (`[label, text]` pairs) that no
 * `package.json#exports` key provides. `exportsMap` is the package's exports map and
 * `componentDirectories` the names `componentDirectoryNames()` returns.
 */
export function abbreviatedRouteFindings(documents, exportsMap, componentDirectories) {
  const keys = Object.keys(exportsMap)
    .filter((key) => exportsMap[key] !== null)
    .map((key) => key.replace(/^\.\//, ''));
  const listed = (route) => resolveExportEntry(exportsMap, `./${route}`) !== null;
  const findings = [];
  for (const [label, text] of documents) {
    text.split('\n').forEach((line, index) => {
      if (line.startsWith('| module |')) return;
      for (const match of line.matchAll(ABBREVIATED_ROUTE_PATTERN)) {
        const [, route, stem] = match;
        let resolved;
        if (route.startsWith('components/')) {
          resolved = listed(route);
        } else if (route.startsWith('.../') || route.startsWith('../')) {
          const tail = route.replace(/^\.{2,3}\//, '');
          resolved = keys.some((key) => key === tail || key.endsWith(`/${tail}`));
        } else if (route.includes('/')) {
          continue;
        } else {
          resolved = !componentDirectories.has(stem) || BARE_ROUTE_EXCEPTIONS.has(route);
        }
        if (resolved) continue;
        findings.push(
          `${label}:${index + 1} names \`${route}\`, which no package.json#exports route provides; `
          + 'registration entries are `components/lr-<tag>.js`',
        );
      }
    });
  }
  return findings;
}

export function checkDocumentedSpecifiers(
  packageDir = defaultPackageDir,
  exceptionList = DOC_SPECIFIER_EXCEPTIONS,
  workspaceDirs = [],
) {
  const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  const packageName = pkg.name;
  if (typeof packageName !== 'string' || packageName.length === 0) {
    throw new Error(`${join(packageDir, 'package.json')} has no package name.`);
  }
  const exportsMap = packageExportsMap(pkg);
  const exceptions = exceptionList.filter(
    (entry) => entry.specifier === packageName || entry.specifier.startsWith(`${packageName}/`),
  );
  const excused = new Set(exceptions.map((entry) => entry.specifier));
  const findings = [];

  for (const entry of exceptions) {
    if (exportsMap && !resolvesThroughExports(entry.specifier, exportsMap, packageName)) continue;
    // A stale exception is as much a silent gap as a missing one: it excuses a specifier that no
    // longer needs excusing, and would go on excusing a genuinely-broken future namesake.
    findings.push(
      `${entry.specifier} is listed in DOC_SPECIFIER_EXCEPTIONS but now resolves through `
      + 'package.json#exports -- drop the exception',
    );
  }

  const documented = collectDocumentedSpecifiers(packageDir);
  for (const entry of exceptions) {
    if (documented.has(entry.specifier)) continue;
    // The resolve check above cannot see this case: the specifier is still dead, but the document
    // that needed the exception is gone, so the entry would excuse the next edit that reintroduces
    // the dead specifier.
    findings.push(
      `${entry.specifier} is listed in DOC_SPECIFIER_EXCEPTIONS but no shipped file documents it `
      + '-- drop the exception',
    );
  }

  for (const [specifier, files] of [...documented].sort()) {
    if (excused.has(specifier)) continue;
    if (!exportsMap || resolvesThroughExports(specifier, exportsMap, packageName)) continue;
    findings.push(
      `${specifier} is documented as an import in ${[...files].sort().join(', ')} but does not `
      + 'resolve through package.json#exports',
    );
  }
  for (const siblingDir of workspaceDirs) {
    const sibling = JSON.parse(readFileSync(join(siblingDir, 'package.json'), 'utf8'));
    const siblingExports = packageExportsMap(sibling);
    if (sibling.name === packageName || !siblingExports) continue;
    for (const [specifier, files] of [...collectDocumentedSpecifiers(packageDir, sibling.name)].sort()) {
      if (resolvesThroughExports(specifier, siblingExports, sibling.name)) continue;
      findings.push(
        `${specifier} is documented as an import in ${[...files].sort().join(', ')} of ${packageName} but does `
        + `not resolve through the package.json#exports of ${sibling.name}`,
      );
    }
  }
  const componentDirectories = componentDirectoryNames(packageDir);
  if (exportsMap && componentDirectories.size > 0) {
    const documents = scannedFiles(packageDir).map((file) => [
      relative(packageDir, file).replaceAll('\\', '/'),
      readFileSync(file, 'utf8'),
    ]);
    findings.push(...abbreviatedRouteFindings(documents, exportsMap, componentDirectories));
  }
  return { findings };
}

export function checkWorkspaceDocumentedSpecifiers(packageDirs = workspacePackageDirs()) {
  const present = packageDirs.filter((packageDir) => existsSync(join(packageDir, 'package.json')));
  const findings = present.flatMap(
    (packageDir) => checkDocumentedSpecifiers(packageDir, DOC_SPECIFIER_EXCEPTIONS, present).findings,
  );
  return { findings: findings.sort() };
}

if (isMainModule(import.meta.url)) {
  const { findings } = checkWorkspaceDocumentedSpecifiers();
  if (findings.length > 0) {
    console.error('Documented package specifiers that do not resolve:');
    for (const finding of findings) console.error(`  - ${finding}`);
    console.error(
      '\nAn exports map blocks every subpath it does not list, so each of these is a hard build '
      + 'error for a consumer following the docs. Add the route (scripts/generate-package-exports.mjs) '
      + 'or correct the documentation.',
    );
    process.exit(1);
  }
  console.log('documented package specifiers all resolve through package.json#exports.');
}
