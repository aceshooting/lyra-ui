import { readdirSync } from 'node:fs';
import { stripJsComments } from './lib/source-text.mjs';

/** Whether `tag` has the shape of a BCP 47 tag, which also keeps it a single path segment. */
export function isLocaleTag(tag) {
  return /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/u.test(tag);
}

/** The catalog slice modules of a locale directory, sorted, without its colocated tests. */
export function translationSliceFiles(directory) {
  return readdirSync(directory).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts')).sort();
}

/** Whether a catalog module registers only its differences from a base locale. */
export function registersLocaleDelta(source) {
  return /\bregisterLyraLocaleDelta\s*\(/u.test(stripJsComments(source));
}

/** The existing slice files that a reshape emitting `sliceNames` no longer produces. */
export function obsoleteSliceFiles(existing, sliceNames) {
  const emitted = new Set(sliceNames.map((name) => `${name}.ts`));
  return existing.filter((name) => !emitted.has(name));
}
