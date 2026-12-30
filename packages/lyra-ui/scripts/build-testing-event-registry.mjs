#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

// Builds `src/testing/lyra-tag-event-map.ts` — the tag-keyed event registry
// `src/testing/event-factory.ts`'s `createLyraEvent()` validates against.
//
// This is deliberately NOT part of the `pnpm run events` pipeline (`generate-event-types.mjs`,
// which owns `src/events.ts`): that file is keyed by EVENT NAME (a union across every component
// that dispatches it), which is the right shape for `element.addEventListener()` but the wrong
// shape for constructing one specific component's event, where the detail shape depends on which
// TAG is asking. Re-running `pnpm run events` never touches this file or vice versa.
//
// Two facts, from two different already-existing analyses, neither reimplemented here:
//   * The TYPE side reuses sourceEventMapReferences() to follow the component's real
//     inheritance chain, including shared base classes without a matching map name.
//   * The RUNTIME side (which of those events are `cancelable`) reuses
//     `eventCancelabilityFromDescription()` (`component-inventory.mjs`) against the manifest's
//     own authored event descriptions — the same text `check-event-contracts.mjs` already
//     cross-checks against every component's real `this.emit()` call sites, so it is accurate
//     even for an event a component only forwards from a composed child (`lr-agent-trace`'s
//     `lr-span-toggle`, actually dispatched by `lr-trace-tree`) or re-derives dynamically at
//     runtime. A per-file source scan of `this.emit()` calls (also available via
//     `check-event-contracts.mjs`'s `runtimeEventCancelabilityFromSource()`) was tried first and
//     rejected: over a fifth of the library's events are declared in one file but actually
//     dispatched from another, which that function does not follow.
//
// Scope: only `lr-*`-named members. The handful of native-named re-emits a few form controls
// list in their own event map (`input`, `change`, `blur`, `focus`, ...) already have real DOM
// event types and dispatch semantics of their own (see `docs/agents/form-controls.md`) that this
// factory does not model; `event-factory.ts`'s `Name` type parameter filters to `lr-${string}`
// regardless of what this file emits, so listing them here would be inert, not wrong.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { sourceEventMapReferences } from './check-event-contracts.mjs';
import { eventCancelabilityFromDescription } from './component-inventory.mjs';
import { expandManifestInheritance } from './manifest-compact.mjs';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const manifestFile = path.join(packageDir, 'custom-elements.json');
const outputFile = path.join(packageDir, 'src', 'testing', 'lyra-tag-event-map.ts');

const byLocale = (a, b) => a.localeCompare(b);

function readManifest() {
  return JSON.parse(readFileSync(manifestFile, 'utf8'));
}

/** tag -> event name -> observed `cancelable`, `lr-*` events only, from the manifest's own prose. */
function resolveTagCancelability(manifest) {
  const result = new Map();
  for (const module of manifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.customElement || !declaration.tagName) continue;
      const events = (declaration.events ?? []).filter((event) => event.name.startsWith('lr-'));
      if (events.length === 0) continue;
      const byName = new Map();
      for (const event of events) {
        const cancelability = eventCancelabilityFromDescription(event.description, 'lyra', event.name);
        byName.set(event.name, cancelability !== 'never');
      }
      result.set(declaration.tagName, byName);
    }
  }
  return result;
}

export function buildRegistrySource() {
  const manifest = expandManifestInheritance(readManifest());
  const tagEventMaps = sourceEventMapReferences(manifest);
  const tagCancelability = resolveTagCancelability(manifest);

  const tags = [...tagEventMaps.keys()].sort(byLocale);
  const importsBySpecifier = new Map();
  for (const { module, name } of tagEventMaps.values()) {
    const specifier = module.replace(/^src\//, '../').replace(/\.ts$/, '.js');
    if (!importsBySpecifier.has(specifier)) importsBySpecifier.set(specifier, new Set());
    importsBySpecifier.get(specifier).add(name);
  }

  const lines = [];
  lines.push(
    '// GENERATED FILE — do not edit by hand.',
    '// Regenerate with `node scripts/build-testing-event-registry.mjs` (repo root: packages/lyra-ui)',
    '// after adding, renaming or re-scoping a component event; `event-factory.test.ts` does not',
    '// gate freshness automatically, so re-run this after any `Lyra*EventMap` change reachable from',
    '// `createLyraEvent()`.',
    '// Consumed by `event-factory.ts` — see that file, and this generator\'s own header comment,',
    '// for what the two exports below mean and where each one\'s data comes from.',
    '',
  );

  for (const [specifier, names] of [...importsBySpecifier].sort(([a], [b]) => byLocale(a, b))) {
    const sortedNames = [...names].sort(byLocale);
    lines.push(`import type { ${sortedNames.join(', ')} } from '${specifier}';`);
  }
  lines.push('');

  lines.push(
    '/** Every `lr-*` custom element tag with at least one documented event, mapped to the',
    " * `Lyra*EventMap` interface that types it -- its own class's, or (for a tag that inherits its",
    ' * event map without redeclaring it) the nearest ancestor\'s that does. Consumed only by',
    " * `createLyraEvent()`'s generic parameters; never imported for its runtime value. */",
    'export interface LyraTagEventTypes {',
  );
  for (const tag of tags) {
    lines.push(`  '${tag}': ${tagEventMaps.get(tag).name};`);
  }
  lines.push('}', '');

  lines.push(
    '/** tag -> event name -> whether that component\'s own `this.emit()` call site passes',
    ' * `{ cancelable: true }`, derived from the same authored event descriptions',
    ' * `check-event-contracts.mjs` already cross-checks against real dispatch call sites.',
    ' * Absent entries (an unlisted tag, or an unlisted event on a listed tag) are never cancelable. */',
    'export const LYRA_EVENT_CANCELABLE: {',
    '  readonly [tag: string]: { readonly [name: string]: boolean } | undefined;',
    '} = {',
  );
  for (const tag of tags) {
    const byName = tagCancelability.get(tag);
    if (!byName) continue;
    const entries = [...byName]
      .filter(([, cancelable]) => cancelable)
      .sort(([a], [b]) => byLocale(a, b));
    if (entries.length === 0) continue;
    const fields = entries.map(([name]) => `'${name}': true`).join(', ');
    lines.push(`  '${tag}': { ${fields} },`);
  }
  lines.push('};', '');

  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

export function main(argv = process.argv.slice(2)) {
  const check = argv.includes('--check');
  const previous = existsSync(outputFile) ? readFileSync(outputFile, 'utf8') : null;
  const text = buildRegistrySource();
  const relative = path.relative(packageDir, outputFile);
  const tagCount = text.match(/^  '[^']+': Lyra/gm)?.length ?? 0;
  if (check) {
    // A check is read-only. Fail closed: a missing file is as stale as a divergent one, since the
    // registry `createLyraEvent()` validates against would then not exist at all.
    if (previous !== text) {
      console.error(
        `${relative} is stale; run \`pnpm run testing-event-registry\` and commit the result.`,
      );
      return 1;
    }
    console.log(`${relative} is fresh (${tagCount} tags).`);
    return 0;
  }
  writeFileSync(outputFile, text);
  console.log(
    `Wrote ${relative} (${tagCount} tags, ${text.split('\n').length} lines).`,
  );
  return 0;
}

if (isMainModule(import.meta.url)) {
  process.exitCode = main();
}
