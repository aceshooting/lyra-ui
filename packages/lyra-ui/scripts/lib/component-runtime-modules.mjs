import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { walk } from './fs-walk.mjs';

const EXCLUDED_SUFFIX_RE = /\.(?:test|stories|styles|d)\.ts$/;
const FIXTURES_SEGMENT_RE = /(?:^|[\\/])fixtures(?:[\\/]|$)/;

/**
 * True when `filePath` is a production runtime TypeScript module (excluding tests, stories,
 * stylesheets, declaration files, and `fixtures/` directories).
 */
export function isComponentRuntimeModule(filePath) {
  return (
    filePath.endsWith('.ts') &&
    !EXCLUDED_SUFFIX_RE.test(filePath) &&
    !FIXTURES_SEGMENT_RE.test(filePath)
  );
}

/**
 * Returns every production runtime TypeScript module under `directory`.
 * By default scans only `directory` itself (one component directory); pass `{ recursive: true }`
 * to walk a root such as `src/components`.
 */
export function componentRuntimeModules(directory, { recursive = false } = {}) {
  if (!existsSync(directory)) return [];
  if (recursive) {
    return walk(directory).filter(isComponentRuntimeModule).sort();
  }
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(directory, entry.name))
    .filter(isComponentRuntimeModule)
    .sort();
}
