import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

/** Read the value immediately following a `--flag <value>` argument, or `undefined` if absent. */
export function optionValue(name, argv = process.argv) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

/** Whether a boolean flag is present in `argv`. */
export function hasFlag(name, argv = process.argv) {
  return argv.includes(name);
}

/**
 * Resolve the source directories to scan for a package.
 * For `lyra-ui` (which contains `src/components`), scans `[src/components, src/internal]` so
 * non-component roots like `src/translations` and `src/testing` stay out of scope. For companion
 * packages without `src/components`, falls back to `[src]` so `--package-dir` scans companion code
 * instead of scanning zero files.
 */
export function resolvePackageSourceRoots(packageDir) {
  const absolutePackageDir = path.resolve(packageDir);
  const componentsDir = path.join(absolutePackageDir, 'src', 'components');
  const internalDir = path.join(absolutePackageDir, 'src', 'internal');
  const srcDir = path.join(absolutePackageDir, 'src');
  if (fs.existsSync(componentsDir)) {
    return [componentsDir, internalDir].filter((root) => fs.existsSync(root));
  }
  return fs.existsSync(srcDir) ? [srcDir] : [];
}

/** Parse standard AST policy-checker CLI arguments. */
export function parseCheckerCliOptions(defaultPackageDir, argv = process.argv) {
  const packageDir = path.resolve(optionValue('--package-dir', argv) ?? defaultPackageDir);
  const baselineArg = optionValue('--baseline', argv);
  const writeBaselineArg = optionValue('--write-baseline', argv);
  return {
    packageDir,
    baselinePath: baselineArg ? path.resolve(process.cwd(), baselineArg) : undefined,
    writeBaselinePath: writeBaselineArg ? path.resolve(process.cwd(), writeBaselineArg) : undefined,
    reportOnly: hasFlag('--report', argv),
  };
}

/**
 * Shared `--check` vs write helper for deterministic text generators.
 * Returns `true` when up to date (or written), or throws/returns `false` when stale in `--check` mode.
 */
export function syncGeneratedFile(filePath, expected, { check = false, staleMessage, throwOnStale = false } = {}) {
  if (check) {
    const current = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
    if (current !== expected) {
      const message = staleMessage ?? `${filePath} is stale.`;
      if (throwOnStale) throw new Error(message);
      return { fresh: false, message };
    }
    return { fresh: true };
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, expected);
  return { fresh: true };
}

/** A scan of nothing is an error: a mistyped or moved directory must not read as a clean package. */
export function requireScannedFiles(files, packageDir) {
  if (files.length === 0) throw new Error(`No source file to check in ${path.join(packageDir, 'src')}.`);
  return files;
}
