import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const upstreamRoot = dirname(fileURLToPath(import.meta.resolve('maplibre-gl/package.json')));
export const upstreamSrc = resolve(upstreamRoot, 'src');

/** Returns a POSIX path relative to `root` when `id` is strictly inside `root`, or undefined. */
export function relativeSourcePath(id, root = upstreamSrc) {
  if (typeof id !== 'string') return undefined;
  const rel = relative(root, id);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return undefined;
  return rel.replaceAll('\\', '/');
}

/** Replaces an exact expected number of occurrences, failing closed on upstream anchor drift. */
export function replaceExact(code, before, after, count = 1, label = before.slice(0, 80)) {
  const actual = code.split(before).length - 1;
  if (actual !== count) throw new Error(`Patch mismatch: ${label} (anchor changed: match count ${actual}, expected ${count})`);
  return code.split(before).join(after);
}
