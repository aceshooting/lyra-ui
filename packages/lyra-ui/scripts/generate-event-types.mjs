#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

// Generates `src/events.ts` — the package's global typed-event surface.
// Why generated rather than authored: the library dispatches hundreds of events across ~200
// components, and a hand-maintained global map would drift on the first component that renamed a
// detail field. Everything here is derived from two artifacts that already exist and are already
// gated:
//   * the per-component `export interface Lyra*EventMap` declarations (checked for reachability by
//     `check-event-barrel.mjs` and for parity with the JSDoc/manifest/docs by
//     `check-event-contracts.mjs`) — these carry the real TypeScript detail types, so they stay
//     the precise, per-element source of truth and are referenced by indexed access rather than
//     copied;
//   * `custom-elements.json` — the tag inventory. It supplies the `<lr-*>` names quoted in the
//     generated doc comments and acts as the completeness cross-check: every element event the
//     manifest advertises must be typed here, or generation fails.
// The output is deterministic (stable sort order, no timestamps, no absolute paths) so
// `check-event-types.mjs` can regenerate it in memory and diff.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProgram } from './lib/ast.mjs';
import { proseBubbledEventsFromProse } from './event-contract-drift.mjs';
import { expandManifestInheritance } from './manifest-compact.mjs';
import { walk } from './lib/fs-walk.mjs';
import { compareCodeUnits } from './lib/compare-code-units.mjs';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sourceDir = path.join(packageDir, 'src');
const outputFile = path.join(sourceDir, 'events.ts');
const classesFile = path.join(sourceDir, 'event-classes.ts');
const manifestFile = path.join(packageDir, 'custom-elements.json');
const prefixFile = path.join(sourceDir, 'internal', 'prefix.ts');

// Component event maps use the Lyra* convention. The side-effect-free autoloader is a public
// free-function entry rather than a custom element, so its one map is the deliberate exception.
const EVENT_MAP_NAME_RE = /^(?:Lyra\w*EventMap|AutoloaderEventMap)$/;
const EVENT_MAP_DECLARATION_RE = /export\s+interface\s+(?:Lyra\w*EventMap|AutoloaderEventMap)\b/;
const DOC_WIDTH = 96;


// The generated file itself lives under src/ and declares `LyraGlobalEventMap`, which matches the
// same naming convention this script scans for — reading it back would fold the previous run's
// output into the next one and grow the file on every regeneration (i.e. destroy determinism).
const isShippedSource = (file) =>
  file !== outputFile &&
  file !== classesFile &&
  file.endsWith('.ts') &&
  !file.endsWith('.test.ts') &&
  !file.endsWith('.stories.ts') &&
  !file.endsWith('.d.ts');

/**
 * The tag prefix is a single constant in `src/internal/prefix.ts`; read it rather than hard-coding
 * it, so a rename regenerates a correct file instead of silently producing a dead map. (The
 * generated output naturally contains the literal event names — that is the point of it.)
 */
function readTagPrefix() {
  const source = readFileSync(prefixFile, 'utf8');
  const match = source.match(/export const LYRA_PREFIX\s*=\s*'([^']+)'/);
  if (!match) {
    throw new Error(
      'src/internal/prefix.ts no longer declares `export const LYRA_PREFIX = \'…\'`; ' +
        'update scripts/generate-event-types.mjs to read the tag prefix from its new home.',
    );
  }
  return match[1];
}

function propertyKey(node) {
  if (!node) return undefined;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'Identifier') return node.name;
  return undefined;
}

function moduleSpecifier(file) {
  const relative = path.relative(sourceDir, file).replaceAll(path.sep, '/');
  return `./${relative.replace(/\.ts$/, '.js')}`;
}

/** Maps a module adds to the global `WindowEventMap`: their events are dispatched on `window` and do not bubble. */
export function windowEventMapNames(program) {
  return new Set(program.body
    .filter((statement) => statement.type === 'TSGlobalDeclaration' ||
      (statement.type === 'TSModuleDeclaration' && (statement.kind === 'global' || statement.id?.name === 'global')))
    .flatMap((statement) => statement.body?.body ?? [])
    .filter((member) => member.type === 'TSInterfaceDeclaration' && member.id.name === 'WindowEventMap')
    .flatMap((member) => (member.extends ?? []).map((heritage) => propertyKey(heritage.expression))));
}

/**
 * Every exported public event-map interface in the shipped source, with the event names it declares
 * *directly*. Inherited members are deliberately not resolved: an inherited name is declared
 * directly by the base interface, which this scan visits in its own right, so the union assembled
 * per event name already covers it — without this script needing to re-implement the heritage
 * resolution (`extends` / `Omit` / `Pick`) that `check-event-contracts.mjs` owns.
 */
export function collectEventMaps({ excludeFiles = [] } = {}) {
  const excludedFiles = new Set([outputFile, classesFile, ...excludeFiles].map((file) => path.resolve(file)));
  const maps = [];
  for (const file of walk(sourceDir)
    .filter(
      (candidate) => isShippedSource(candidate) && !excludedFiles.has(path.resolve(candidate)),
    )
    .sort(compareCodeUnits)) {
    const source = readFileSync(file, 'utf8');
    if (!EVENT_MAP_DECLARATION_RE.test(source)) continue;

    const program = parseProgram(path.relative(packageDir, file), source);
    const windowMaps = windowEventMapNames(program);

    for (const statement of program.body) {
      if (statement.type !== 'ExportNamedDeclaration') continue;
      const declaration = statement.declaration;
      if (declaration?.type !== 'TSInterfaceDeclaration') continue;
      const name = declaration.id.name;
      if (!EVENT_MAP_NAME_RE.test(name)) continue;

      const events = [];
      for (const member of declaration.body.body) {
        if (member.type !== 'TSPropertySignature') continue;
        const key = propertyKey(member.key);
        if (key !== undefined) events.push(key);
      }
      const extendsNames = [];
      for (const heritage of declaration.extends ?? []) {
        const baseName = propertyKey(heritage.expression);
        if (!baseName) continue;
        if (baseName === 'Omit' || baseName === 'Pick') {
          const arg = heritage.typeArguments?.params?.[0];
          if (arg?.type === 'TSTypeReference' && arg.typeName?.type === 'Identifier') {
            extendsNames.push(arg.typeName.name);
          }
        } else {
          extendsNames.push(baseName);
        }
      }
      maps.push({ name, specifier: moduleSpecifier(file), events, ...(extendsNames.length ? { extends: extendsNames } : {}), ...(windowMaps.has(name) ? { window: true } : {}) });
    }
  }

  const duplicates = maps
    .map(({ name }) => name)
    .filter((name, index, names) => names.indexOf(name) !== index);
  if (duplicates.length > 0) {
    throw new Error(
      `event-map interface name declared in more than one module: ${[...new Set(duplicates)].sort(compareCodeUnits).join(', ')}`,
    );
  }
  return maps;
}

function readManifest() {
  return JSON.parse(readFileSync(manifestFile, 'utf8'));
}

function proseBubbledEventsInDescription(description, prefix) {
  return [...proseBubbledEventsFromProse(description, prefix)];
}

/** Effective tag/event contracts after standard superclass inheritance is expanded. */
function manifestEventContracts(manifest, prefix = 'lr') {
  const expanded = expandManifestInheritance(manifest);
  const tagByClassName = new Map();
  const classNameByTag = new Map();
  const manifestEvents = new Set();
  const emittersByEvent = new Map();
  const manifestTags = new Set();
  const proseBubbledByTag = new Map();
  for (const module of expanded.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.customElement || !declaration.tagName) continue;
      manifestTags.add(declaration.tagName);
      tagByClassName.set(declaration.name, declaration.tagName);
      classNameByTag.set(declaration.tagName, declaration.name);
      const ownEvents = new Set();
      for (const event of declaration.events ?? []) {
        ownEvents.add(event.name);
        manifestEvents.add(event.name);
        if (!emittersByEvent.has(event.name)) emittersByEvent.set(event.name, new Set());
        emittersByEvent.get(event.name).add(declaration.tagName);
      }
      const proseEvents = proseBubbledEventsInDescription(declaration.description, prefix)
        .filter((event) => !ownEvents.has(event));
      if (proseEvents.length > 0) {
        proseBubbledByTag.set(declaration.tagName, proseEvents);
      }
    }
  }
  for (const [tag, events] of proseBubbledByTag) {
    const filtered = events.filter((event) => !manifestTags.has(event) || manifestEvents.has(event));
    if (filtered.length > 0) proseBubbledByTag.set(tag, filtered);
    else proseBubbledByTag.delete(tag);
  }
  return { tagByClassName, classNameByTag, manifestEvents, emittersByEvent, proseBubbledByTag };
}

function aliasTypeName(eventName, prefix) {
  const segments = eventName.slice(prefix.length + 1).split('-');
  if (segments.some((segment) => segment === '')) {
    throw new Error(`event name ${JSON.stringify(eventName)} has an empty name segment`);
  }
  const pascal = segments.map((segment) => segment[0].toUpperCase() + segment.slice(1)).join('');
  return `Lyra${pascal}Event`;
}

/** Greedy fixed-width wrap so a long emitter list stays deterministic and readable. */
function wrap(text, width) {
  const lines = [];
  let current = '';
  for (const word of text.split(' ')) {
    if (current === '') current = word;
    else if (`${current} ${word}`.length <= width) current = `${current} ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current !== '') lines.push(current);
  return lines;
}

function docComment(paragraphs, indent = '') {
  const lines = [`${indent}/**`];
  paragraphs.forEach((paragraph, index) => {
    if (index > 0) lines.push(`${indent} *`);
    for (const line of wrap(paragraph, DOC_WIDTH)) lines.push(`${indent} * ${line}`);
  });
  lines.push(`${indent} */`);
  return lines;
}

export function generateEventTypeSource({ prefix, maps, manifest }) {
  if (typeof prefix !== 'string' || prefix.length === 0) {
    throw new TypeError('event type generation requires a non-empty tag prefix');
  }
  if (!Array.isArray(maps)) throw new TypeError('event type generation requires event maps');
  const eventPrefix = `${prefix}-`;
  const { tagByClassName, classNameByTag, manifestEvents, emittersByEvent, proseBubbledByTag } = manifestEventContracts(manifest, prefix);

  const mapByName = new Map(maps.map((map) => [map.name, map]));

  /** Resolve a map's effective events across `extends` links when all bases are known in `maps`. */
  function effectiveMapEvents(mapName, seen = new Set()) {
    if (seen.has(mapName)) return { complete: true, events: new Set() };
    const map = mapByName.get(mapName);
    if (!map) return { complete: false, events: new Set() };
    const nextSeen = new Set(seen).add(mapName);
    const events = new Set(map.events);
    let complete = true;
    for (const baseName of map.extends ?? []) {
      const base = effectiveMapEvents(baseName, nextSeen);
      if (!base.complete) complete = false;
      for (const event of base.events) events.add(event);
    }
    return { complete, events };
  }

  // Fail closed on prose-only bubbling claims in manifest descriptions that are backed by neither
  // manifest `@event` declarations nor the component's own EventMap.
  const proseOnly = [...proseBubbledByTag.entries()]
    .map(([tag, events]) => {
      const className = classNameByTag.get(tag);
      const ownMapName = className ? `${className}EventMap` : undefined;
      const ownEvents = ownMapName && mapByName.has(ownMapName)
        ? effectiveMapEvents(ownMapName).events
        : new Set();
      return [tag, events.filter((event) => !ownEvents.has(event))];
    })
    .filter(([, events]) => events.length > 0)
    .sort(([a], [b]) => compareCodeUnits(a, b))
    .map(([tag, events]) => `${tag}: ${events.sort(compareCodeUnits).join(', ')}`);
  if (proseOnly.length > 0) {
    throw new Error(
      `custom-elements.json descriptions claim bubbled event(s) without declaring them in events: ` +
        `${proseOnly.join('; ')}. Add @event tags and EventMap entries before regenerating event types.`,
    );
  }

  /** event name -> declaring event-map interface names (sorted). */
  const declarers = new Map();
  const nativeEventNames = new Set();
  for (const map of maps) {
    for (const event of map.events) {
      if (!event.startsWith(eventPrefix)) {
        nativeEventNames.add(event);
        continue;
      }
      if (!declarers.has(event)) declarers.set(event, new Set());
      declarers.get(event).add(map.name);
    }
  }

  // A manifest event this file cannot type is a real hole in the surface, not a formatting nit.
  const untyped = [...manifestEvents]
    .filter((event) => event.startsWith(eventPrefix) && !declarers.has(event))
    .sort(compareCodeUnits);
  if (untyped.length > 0) {
    throw new Error(
      `custom-elements.json advertises ${untyped.length} event(s) that no Lyra*EventMap declares: ` +
        `${untyped.join(', ')}. Add them to the owning component's event map first ` +
        '(`pnpm run check:event-contracts` explains where).',
    );
  }

  // Also fail when a component that owns a dedicated `<ClassName>EventMap` (with a closed `extends`
  // chain) advertises a prefixed event in CEM that its own map omits, even if another component declares it.
  const unownedByComponent = [];
  for (const [event, tags] of emittersByEvent) {
    if (!event.startsWith(eventPrefix)) continue;
    for (const tag of [...tags].sort(compareCodeUnits)) {
      const className = classNameByTag.get(tag);
      const ownMapName = className ? `${className}EventMap` : undefined;
      if (!ownMapName || !mapByName.has(ownMapName)) continue;
      const effective = effectiveMapEvents(ownMapName);
      if (effective.complete && !effective.events.has(event)) {
        unownedByComponent.push(`${tag}#${event} (missing from ${ownMapName})`);
      }
    }
  }
  if (unownedByComponent.length > 0) {
    throw new Error(
      `custom-elements.json advertises event(s) missing from their owning component EventMap: ` +
        `${unownedByComponent.sort(compareCodeUnits).join(', ')}.`,
    );
  }

  const labelFor = (mapName) => {
    const className = mapName.slice(0, -'EventMap'.length);
    const tag = tagByClassName.get(className);
    return tag ? `\`<${tag}>\`` : `\`${mapName}\``;
  };

  const eventNames = [...declarers.keys()].sort(compareCodeUnits);
  const entries = eventNames.map((event) => {
    const owners = [...declarers.get(event)].sort(compareCodeUnits);
    const alias = aliasTypeName(event, prefix);
    const manifestLabels = [...(emittersByEvent.get(event) ?? [])]
      .map((tag) => `\`<${tag}>\``)
      .sort(compareCodeUnits);
    const labels = manifestLabels.length > 0
      ? manifestLabels
      : [...new Set(owners.map(labelFor))].sort(compareCodeUnits);
    return { event, owners, alias, labels };
  });

  const aliasDuplicates = entries
    .map(({ alias }) => alias)
    .filter((alias, index, all) => all.indexOf(alias) !== index);
  if (aliasDuplicates.length > 0) {
    throw new Error(
      `two event names collapse to the same alias type: ${[...new Set(aliasDuplicates)].sort(compareCodeUnits).join(', ')}`,
    );
  }

  // Only interfaces that actually contribute a prefixed event get imported — an unused import
  // would fail `noUnusedLocals`.
  const usedMaps = [...new Set(entries.flatMap(({ owners }) => owners))]
    .map((name) => mapByName.get(name))
    .sort((a, b) => compareCodeUnits(a.specifier, b.specifier) || compareCodeUnits(a.name, b.name));
  const importsBySpecifier = new Map();
  for (const map of usedMaps) {
    if (!importsBySpecifier.has(map.specifier)) importsBySpecifier.set(map.specifier, []);
    importsBySpecifier.get(map.specifier).push(map.name);
  }

  // Only the four-line banner is a leading `//` comment: those survive into the emitted `.js`.
  // Everything else is a doc comment on a type declaration, which is erased with the declaration,
  // keeping the compiled module down to `export {};`.
  const lines = [];
  lines.push(
    '// GENERATED FILE — do not edit by hand. Global typed-event surface for this library.',
    '// Regenerate with `pnpm --filter @aceshooting/lyra-ui run events`',
    '// (`node scripts/generate-event-types.mjs`); `scripts/check-event-types.mjs` gates freshness.',
    '// Types only — this module compiles to `export {};` and costs zero runtime bytes.',
    '',
  );

  for (const [specifier, names] of [...importsBySpecifier].sort(([a], [b]) => compareCodeUnits(a, b))) {
    const sortedNames = [...names].sort(compareCodeUnits);
    const single = `import type { ${sortedNames.join(', ')} } from '${specifier}';`;
    // A one-name import always stays on one line: breaking it buys no width back, since the
    // module specifier is what makes these lines long.
    if (sortedNames.length === 1 || single.length <= 110) {
      lines.push(single);
      continue;
    }
    lines.push('import type {');
    for (const name of sortedNames) lines.push(`  ${name},`);
    lines.push(`} from '${specifier}';`);
  }
  lines.push('');

  for (const { event, alias, labels, owners } of entries) {
    const emitters =
      labels.length === 1
        ? `dispatched by ${labels[0]}`
        : `dispatched by ${labels.length} components: ${labels.join(', ')}`;
    const detail =
      owners.length === 1
        ? `\`${owners[0]}['${event}']\``
        : `union of ${owners.length}, e.g. \`${owners[0]}['${event}']\``;
    lines.push(...docComment([`\`${event}\` — ${emitters}; detail ${detail}.`]));
    if (owners.length === 1) {
      lines.push(`export type ${alias} = ${owners[0]}['${event}'];`);
    } else {
      lines.push(`export type ${alias} =`);
      owners.forEach((owner, index) => {
        lines.push(`  | ${owner}['${event}']${index === owners.length - 1 ? ';' : ''}`);
      });
    }
    lines.push('');
  }

  lines.push(
    ...docComment([
      `Every \`${eventPrefix}*\` event this library dispatches, keyed by event name. Mixed into the global ` +
        'event maps below; also exported so an application can write its own typed helper — e.g. ' +
        '`function on<K extends keyof LyraGlobalEventMap>(target: EventTarget, type: K, listener: ' +
        '(event: LyraGlobalEventMap[K]) => void)`.',
      'Component events bubble and are `composed: true`, so they reach ancestors, `document`, and ' +
        '`window` — but a listener attached there has no element type to key off and would otherwise ' +
        'receive a bare `Event`. Augmenting `GlobalEventHandlersEventMap` types all of those in one ' +
        'place.',
      'The per-component `Lyra*EventMap` interfaces stay the precise source of truth, and are ' +
        'referenced by indexed access here rather than copied. A lyra element reference resolves its ' +
        'own map first (`LyraElement` overrides `addEventListener`), so ' +
        "`tabGroup.addEventListener('lr-tab-show', …)` is typed by `LyraTabGroupEventMap` and is " +
        'unaffected by anything here. This global map is the fallback for a delegating ancestor, ' +
        '`document`/`window`, or an untyped `HTMLElement` handle — and because one event name can be ' +
        'dispatched by several components with different details, each entry is the *union* of those ' +
        "components' own entries.",
      `Native-named events some form controls re-emit (${[...nativeEventNames]
        .sort(compareCodeUnits)
        .map((name) => `\`${name}\``)
        .join(', ')}) are intentionally absent: they already exist in the DOM's own event maps with ` +
        'their standard types, and redeclaring them globally would either conflict or widen a ' +
        'built-in. Those stay typed per component through the component\'s own event map.',
    ]),
    'export interface LyraGlobalEventMap {',
  );
  for (const { event, alias } of entries) lines.push(`  '${event}': ${alias};`);
  lines.push('}', '');

  lines.push('declare global {');
  lines.push(
    ...docComment(
      [
        'Extended rather than re-declared member by member so `LyraGlobalEventMap` remains the one ' +
          'definition. `HTMLElementEventMap`, `DocumentEventMap`, `WindowEventMap`, and ' +
          '`SVGElementEventMap` all extend this interface, so a single augmentation types ' +
          '`element.addEventListener`, `document.addEventListener`, and `window.addEventListener` alike.',
      ],
      '  ',
    ),
  );
  lines.push('  interface GlobalEventHandlersEventMap extends LyraGlobalEventMap {}');
  lines.push('}', '');

  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

/**
 * `src/event-classes.ts` — one class per event name, so `event instanceof LyraChangeEvent` works.
 * The classes never reach the components: `emit()` dispatches the shared `LyraEvent` base and each
 * class recognises its events by name (`LyraEvent[Symbol.hasInstance]`), which keeps the module
 * side-effect free and fully tree-shakable.
 */
export function generateEventClassSource({ prefix, maps }) {
  if (typeof prefix !== 'string' || prefix.length === 0) {
    throw new TypeError('event class generation requires a non-empty tag prefix');
  }
  const eventPrefix = `${prefix}-`;
  const names = [
    ...new Set(maps.flatMap((map) => map.events).filter((event) => event.startsWith(eventPrefix))),
  ].sort(compareCodeUnits);
  const bubbling = new Set(maps.filter((map) => !map.window).flatMap((map) => map.events));
  const lines = [
    '// GENERATED FILE — do not edit by hand. Per-event classes for `instanceof` narrowing.',
    '// Regenerate with `pnpm --filter @aceshooting/lyra-ui run events`',
    '// (`node scripts/generate-event-types.mjs`); `scripts/check-event-types.mjs` gates freshness.',
    '// Side-effect free: components dispatch the shared `LyraEvent`, never these classes.',
    '',
    "import { LyraEvent } from './internal/lyra-event.js';",
    "import type { LyraEventDetailOf, LyraEventOptions } from './internal/lyra-event.js';",
    "import type { LyraGlobalEventMap } from './events.js';",
    '',
    "export { LyraEvent } from './internal/lyra-event.js';",
    "export type { LyraEventDetailOf, LyraEventOptions } from './internal/lyra-event.js';",
    '',
  ];
  for (const event of names) {
    const alias = aliasTypeName(event, prefix);
    const className = alias;
    lines.push(
      ...docComment([
        `Class of every \`${event}\` event; \`event instanceof ${className}\` is true for the events ` +
          (bubbling.has(event)
            ? 'components dispatch and narrows `detail`.'
            : 'dispatched on `window` and narrows `detail`. It does not bubble.'),
      ]),
      `export class ${className} extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['${event}']>> {`,
      // A getter, not a field: a compiled static field is an assignment that stops a bundler from
      // dropping the class, so one imported event class would retain every other one.
      `  static override get eventName(): '${event}' { return '${event}'; }`,
      `  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['${event}']>, options?: LyraEventOptions) {`,
      `    super('${event}', detail, options${bubbling.has(event) ? '' : ', false'});`,
      '  }',
      '}',
      '',
    );
  }
  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

export function generate({ write = true } = {}) {
  const prefix = readTagPrefix();
  const maps = collectEventMaps();
  const text = generateEventTypeSource({
    prefix,
    maps,
    manifest: readManifest(),
  });
  const output = new Map([
    [outputFile, text],
    [classesFile, generateEventClassSource({ prefix, maps })],
  ]);
  if (write) {
    for (const [file, contents] of output) writeFileSync(file, contents);
  }
  return output;
}

function main() {
  const output = generate({ write: true });
  const [[file, text]] = [...output];
  console.log(`Wrote ${path.relative(packageDir, classesFile)}.`);
  const eventCount = text.match(/^  '/gm)?.length ?? 0;
  console.log(
    `Wrote ${path.relative(packageDir, file)} (${eventCount} events, ${text.split('\n').length} lines).`,
  );
}

if (isMainModule(import.meta.url)) {
  main();
}
