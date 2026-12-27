#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { isMainModule } from './is-main-module.mjs';
import { hasFlag, syncGeneratedFile } from './lib/checker-cli.mjs';
import { compareCodeUnits } from './lib/compare-code-units.mjs';
const packageDir = fileURLToPath(new URL('..', import.meta.url));
const outputPath = 'src/internal/scoped-definitions.generated.ts';
const quote = (value) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

/** The other tags a scope needs, with those an entry renders without defining them. */
const closure = (entry) => [...new Set([...entry.registers, ...(entry.unregistered ?? [])])].filter((tag) => tag !== entry.tag).sort();

/** The registration graph is the single authority for each root's transitive closure. */
export function generateScopedDefinitions(manifest, graph) {
  const classes = new Set();
  for (const module of manifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.tagName || !declaration.customElement || declaration.kind !== 'class') continue;
      if (!/^src\/components\/[a-z\d/-]+\.class\.ts$/.test(module.path)
        || !/^[A-Za-z_$][A-Za-z\d_$]*$/.test(declaration.name)) {
        throw new Error(`Invalid scoped class module: ${module.path}`);
      }
      if (classes.has(declaration.tagName)) throw new Error(`Duplicate scoped tag ${declaration.tagName}`);
      classes.add(declaration.tagName);
    }
  }
  const entries = [...graph.entries].sort((a, b) => compareCodeUnits(a.tag, b.tag));
  const tags = new Set();
  for (const entry of entries) {
    if (!classes.has(entry.tag)) throw new Error(`Missing scoped class for ${entry.tag}`);
    if (tags.has(entry.tag)) throw new Error(`Duplicate scoped registration ${entry.tag}`);
    tags.add(entry.tag);
    for (const tag of closure(entry)) if (!classes.has(tag)) throw new Error(`Missing scoped dependency ${tag}`);
  }
  return [
    '// GENERATED FILE — do not edit. Regenerate with pnpm run scoped-definitions.',
    '',
    '/** The other tags each tag needs in a scope. A tag without a row needs only itself. */',
    'export const scopedDefinitionClosures: Readonly<Record<string, readonly string[]>> = Object.freeze({',
    ...entries.filter((entry) => closure(entry).length > 0).map((entry) => `  ${quote(entry.tag)}: [${closure(entry).map(quote).join(', ')}],`),
    '});',
    '',
  ].join('\n');
}

export function generate({ check = false } = {}) {
  const manifest = JSON.parse(readFileSync(path.join(packageDir, 'custom-elements.json'), 'utf8'));
  const graph = JSON.parse(readFileSync(path.join(packageDir, 'registrations.json'), 'utf8'));
  const output = generateScopedDefinitions(manifest, graph);
  const target = path.join(packageDir, outputPath);
  syncGeneratedFile(target, output, {
    check,
    staleMessage: `${outputPath} is stale; run pnpm run scoped-definitions.`,
    throwOnStale: true,
  });
  return output;
}
if (isMainModule(import.meta.url)) {
  generate({ check: hasFlag('--check') });
  console.log('Scoped class definitions and dependency closures are current.');
}
