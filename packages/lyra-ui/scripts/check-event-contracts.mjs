#!/usr/bin/env node

// Keeps the four public event-name surfaces synchronized:
//   * a component's EventMap type,
//   * the class JSDoc that feeds the manifest,
//   * custom-elements.json,
//   * and the authored llms/<family>.md Events contract.
// Event names/details are also gated by the type system: `LyraElement.emit()` is keyed by the
// component EventMap. Cancelability cannot be expressed there, so this checker derives it from
// every statically resolvable `this.emit()` call and compares that runtime truth with JSDoc/CEM.
// Interface inheritance is intentionally asymmetric. Events declared directly by a component's
// own EventMap must be advertised by that component. Inherited mixin events may instead be
// documented once as a shared contract, but any event a component does advertise still has to be
// present in its effective (inherited) EventMap. Ordinary subclass aliases inherit both the base
// class JSDoc and EventMap so their CEM surface remains checkable without duplicating @event tags.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { eventCancelabilityFromDescription } from './component-inventory.mjs';
import {
  findEventContractDrift,
  isImplicitAnyEventType,
  isUnknownEventType,
  proseBubbledEventsFromProse,
  sorted,
  splitAuthoredEventSections,
} from './event-contract-drift.mjs';
import {
  EVENT_NAME_RE,
  moduleGraph,
  packageDir,
  propertyName,
  resolveBaseClass,
  resolveImportFile,
  resolveNamedDeclaration,
} from './event-contract-graph.mjs';
import { effectiveClassRuntimeEventAnalysis } from './event-contract-runtime.mjs';
import { isMainModule } from './is-main-module.mjs';
import { hasFamilyDocs, readAuthoredDoc } from './lib/family-docs.mjs';
import { expandManifestInheritance } from './manifest-compact.mjs';

export {
  eventNamesFromAuthoredSection,
  findEventContractDrift,
  splitAuthoredEventSections,
} from './event-contract-drift.mjs';
export {
  cemEventsByTagFromManifest,
  findUncontainedChildEvents,
} from './event-contract-child-containment.mjs';
export {
  formControlInvalidInitValuesFromSource,
  runtimeEventCancelabilityFromSource,
} from './event-contract-runtime.mjs';

/** Effective custom-element declarations from a compact or expanded manifest. */
export function eventContractManifestDeclarations(manifest) {
  return (expandManifestInheritance(manifest).modules ?? []).flatMap((module) =>
    (module.declarations ?? [])
      .filter((declaration) => declaration.customElement && declaration.tagName)
      .map((declaration) => ({ modulePath: module.path, declaration })),
  );
}

function jsDocBlocks(source) {
  return [...source.matchAll(/\/\*\*[\s\S]*?\*\//g)].map((match) => ({
    text: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function eventContractsFromJsDocBlock(block) {
  const events = new Map();
  const lines = block
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s*\/\*\*?\s?/u, '').replace(/^\s*\*\/?\s?/u, ''));
  for (let index = 0; index < lines.length; index += 1) {
    const firstLine = lines[index].match(/^@event\s+(.+)$/u);
    if (!firstLine) continue;
    const declarationLines = [firstLine[1]];
    while (index + 1 < lines.length && !/^@[a-z]/iu.test(lines[index + 1])) {
      declarationLines.push(lines[index + 1]);
      index += 1;
    }
    let declaration = declarationLines.join(' ').replace(/\s+/gu, ' ').trim();
    let type;
    if (declaration.startsWith('{')) {
      let depth = 0;
      let end = -1;
      for (let index = 0; index < declaration.length; index += 1) {
        if (declaration[index] === '{') depth += 1;
        else if (declaration[index] === '}' && --depth === 0) {
          end = index;
          break;
        }
      }
      if (end >= 0) {
        type = declaration.slice(1, end).trim();
        declaration = declaration.slice(end + 1).trim();
      }
    }
    const name = declaration.match(/^([a-z][a-z0-9-]*)\b/)?.[1];
    if (!name || !EVENT_NAME_RE.test(name)) continue;
    const description = declaration
      .slice(name.length)
      .replace(/^\s*-\s*/u, '')
      .trim();
    events.set(name, { type, description });
  }
  return events;
}

/**
 * Extracts `lr-*` event names claimed in prose-only bubbling/forwarding sentences of a class JSDoc
 * block (outside `@event` tags and excluding `<lr-*>` tag names). Catches components that document
 * bubbled child events only in narrative prose without declaring `@event` tags or an EventMap entry.
 */
export function proseBubbledEventsFromJsDocBlock(block) {
  const lines = block
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s*\/\*\*?\s?/u, '').replace(/^\s*\*\/?\s?/u, ''));
  const proseParagraphs = [];
  let current = [];
  let inTag = false;
  for (const line of lines) {
    if (/^@[a-z]/iu.test(line)) {
      if (current.length > 0) {
        proseParagraphs.push(current.join(' '));
        current = [];
      }
      inTag = true;
      continue;
    }
    if (inTag) continue;
    if (line.trim() === '') {
      if (current.length > 0) {
        proseParagraphs.push(current.join(' '));
        current = [];
      }
      continue;
    }
    current.push(line.trim());
  }
  if (current.length > 0) proseParagraphs.push(current.join(' '));

  return proseBubbledEventsFromProse(proseParagraphs.join('\n\n'));
}

/** Returns prose-only bubbled `lr-*` event names from one custom element's class JSDoc block. */
export function proseBubbledEventsFromComponentJsDoc(source, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const customElement = new RegExp(`@customElement\\s+${escaped}(?:\\s|\\*|$)`);
  const block = jsDocBlocks(source).find(({ text }) => customElement.test(text));
  return block ? proseBubbledEventsFromJsDocBlock(block.text) : new Set();
}

function eventNamesFromJsDocBlock(block) {
  return new Set(eventContractsFromJsDocBlock(block).keys());
}

function eventTypesFromJsDocBlock(block) {
  return new Map(
    [...eventContractsFromJsDocBlock(block)]
      .filter(([, contract]) => contract.type !== undefined)
      .map(([name, contract]) => [name, contract.type]),
  );
}

function eventCancelabilityFromJsDocBlock(block) {
  return new Map(
    [...eventContractsFromJsDocBlock(block)].map(([name, contract]) => [
      name,
      eventCancelabilityFromDescription(contract.description, 'lyra', name),
    ]),
  );
}

/**
 * Returns the @event names on the JSDoc block for one custom element tag.
 */
export function eventNamesFromComponentJsDoc(source, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const customElement = new RegExp(`@customElement\\s+${escaped}(?:\\s|\\*|$)`);
  const block = jsDocBlocks(source).find(({ text }) => customElement.test(text));
  return block ? eventNamesFromJsDocBlock(block.text) : new Set();
}

/** Returns normalized cancelability from one component's authored @event descriptions. */
export function eventCancelabilityFromComponentJsDoc(source, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const customElement = new RegExp(`@customElement\\s+${escaped}(?:\\s|\\*|$)`);
  const block = jsDocBlocks(source).find(({ text }) => customElement.test(text));
  return block ? eventCancelabilityFromJsDocBlock(block.text) : new Map();
}

function directInterfaceEvents(interfaceDeclaration) {
  const events = new Set();
  for (const member of interfaceDeclaration.body.body) {
    if (member.type !== 'TSPropertySignature') continue;
    const name = propertyName(member.key);
    if (name && EVENT_NAME_RE.test(name)) events.add(name);
  }
  return events;
}

function directInterfaceEventTypes(module, interfaceDeclaration) {
  const events = new Map();
  for (const member of interfaceDeclaration.body.body) {
    if (member.type !== 'TSPropertySignature') continue;
    const name = propertyName(member.key);
    if (!name || !EVENT_NAME_RE.test(name)) continue;
    const typeNode = member.typeAnnotation?.typeAnnotation ?? member.typeAnnotation;
    const type = typeNode
      ? module.source.slice(typeNode.start, typeNode.end).trim()
      : 'any';
    events.set(name, type);
  }
  return events;
}

function effectiveInterfaceEvents(graph, resolved, seen = new Set()) {
  const key = `${resolved.module.file}#${resolved.name}`;
  if (seen.has(key)) return new Set();
  seen.add(key);

  const events = directInterfaceEvents(resolved.declaration);
  for (const heritage of resolved.declaration.extends ?? []) {
    const parentName = propertyName(heritage.expression);
    if (!parentName) continue;
    if (parentName === 'Omit' || parentName === 'Pick') {
      const [baseType, keysType] = heritage.typeArguments?.params ?? [];
      const baseName =
        baseType?.type === 'TSTypeReference' && baseType.typeName?.type === 'Identifier'
          ? baseType.typeName.name
          : undefined;
      const base = baseName
        ? resolveNamedDeclaration(graph, resolved.module, baseName, 'interfaces')
        : undefined;
      if (!base) continue;
      const inherited = effectiveInterfaceEvents(graph, base, new Set(seen));
      const keys = new Set();
      const collectLiteralKeys = (node) => {
        if (node?.type === 'TSLiteralType' && typeof node.literal?.value === 'string') {
          keys.add(node.literal.value);
        } else if (node?.type === 'TSUnionType') {
          for (const type of node.types) collectLiteralKeys(type);
        }
      };
      collectLiteralKeys(keysType);
      for (const event of inherited) {
        if ((parentName === 'Omit' && !keys.has(event)) || (parentName === 'Pick' && keys.has(event))) {
          events.add(event);
        }
      }
      continue;
    }

    const parent = resolveNamedDeclaration(graph, resolved.module, parentName, 'interfaces');
    if (parent) {
      for (const event of effectiveInterfaceEvents(graph, parent, new Set(seen))) events.add(event);
    }
  }
  return events;
}

function effectiveInterfaceEventTypes(graph, resolved, seen = new Set()) {
  const key = `${resolved.module.file}#${resolved.name}`;
  if (seen.has(key)) return new Map();
  seen.add(key);

  const events = directInterfaceEventTypes(resolved.module, resolved.declaration);
  for (const heritage of resolved.declaration.extends ?? []) {
    const parentName = propertyName(heritage.expression);
    if (!parentName) continue;
    if (parentName === 'Omit' || parentName === 'Pick') {
      const [baseType, keysType] = heritage.typeArguments?.params ?? [];
      const baseName =
        baseType?.type === 'TSTypeReference' && baseType.typeName?.type === 'Identifier'
          ? baseType.typeName.name
          : undefined;
      const base = baseName
        ? resolveNamedDeclaration(graph, resolved.module, baseName, 'interfaces')
        : undefined;
      if (!base) continue;
      const inherited = effectiveInterfaceEventTypes(graph, base, new Set(seen));
      const keys = new Set();
      const collectLiteralKeys = (node) => {
        if (node?.type === 'TSLiteralType' && typeof node.literal?.value === 'string') {
          keys.add(node.literal.value);
        } else if (node?.type === 'TSUnionType') {
          for (const type of node.types) collectLiteralKeys(type);
        }
      };
      collectLiteralKeys(keysType);
      for (const [event, type] of inherited) {
        const included =
          (parentName === 'Omit' && !keys.has(event)) ||
          (parentName === 'Pick' && keys.has(event));
        if (included && !events.has(event)) events.set(event, type);
      }
      continue;
    }

    const parent = resolveNamedDeclaration(graph, resolved.module, parentName, 'interfaces');
    if (!parent) continue;
    for (const [event, type] of effectiveInterfaceEventTypes(graph, parent, new Set(seen))) {
      if (!events.has(event)) events.set(event, type);
    }
  }
  return events;
}

function eventMapForClass(graph, module, classDeclaration, seen = new Set()) {
  const className = classDeclaration.id?.name;
  if (!className) return undefined;
  const key = `${module.file}#${className}`;
  if (seen.has(key)) return undefined;
  seen.add(key);

  const ownName = `${className}EventMap`;
  const own = resolveNamedDeclaration(graph, module, ownName, 'interfaces');
  // Only a same-module convention-named map counts as directly owned. An imported interface with
  // the same name is an inherited/shared type and must not force duplicate per-component docs.
  if (own && own.module.file === module.file) {
    return {
      name: ownName,
      reference: own,
      direct: directInterfaceEvents(own.declaration),
      effective: effectiveInterfaceEvents(graph, own),
      directTypes: directInterfaceEventTypes(own.module, own.declaration),
      effectiveTypes: effectiveInterfaceEventTypes(graph, own),
    };
  }

  const typeArgument = classDeclaration.superTypeArguments?.params?.[0];
  if (typeArgument?.type === 'TSTypeReference' && typeArgument.typeName?.type === 'Identifier') {
    const explicit = resolveNamedDeclaration(
      graph,
      module,
      typeArgument.typeName.name,
      'interfaces',
    );
    if (explicit) {
      return {
        name: explicit.name,
        reference: explicit,
        direct: explicit.module.file === module.file
          ? directInterfaceEvents(explicit.declaration)
          : new Set(),
        effective: effectiveInterfaceEvents(graph, explicit),
        directTypes: explicit.module.file === module.file
          ? directInterfaceEventTypes(explicit.module, explicit.declaration)
          : new Map(),
        effectiveTypes: effectiveInterfaceEventTypes(graph, explicit),
      };
    }
  }

  const base = resolveBaseClass(graph, module, classDeclaration);
  return base
    ? eventMapForClass(graph, base.module, base.declaration, seen)
    : undefined;
}

/**
 * Resolves every manifest-authored public event against its component EventMap and source
 * module/class identity. This is consumed by CEM/inventory generation so analyzer-omitted
 * `@event` types never degrade to `unknown`; `any` and top-level `unknown` fail closed instead of
 * becoming compatibility wildcards. An inherited/shared EventMap member that a component does not
 * advertise is intentionally outside this projection; the event contract checker separately
 * requires every directly owned EventMap member to be documented.
 */
export function sourceEventTypeContracts(manifest, root = packageDir) {
  const graph = moduleGraph(root);
  const contracts = new Map();
  for (const moduleDoc of manifest.modules ?? []) {
    const relative = String(moduleDoc.path ?? '').replace(/^\/+/, '');
    const sourceFile = path.join(root, relative);
    if (!relative || !existsSync(sourceFile)) continue;
    const module = graph.get(sourceFile);
    for (const declaration of moduleDoc.declarations ?? []) {
      if (!declaration.customElement || !declaration.tagName) continue;
      const classDeclaration = module.classes.get(declaration.name);
      if (!classDeclaration) continue;
      const eventMap = eventMapForClass(graph, module, classDeclaration);
      if (!eventMap) continue;
      const contract = {};
      const publicEvents = new Set(
        (declaration.events ?? []).map((event) => event.name).filter(Boolean),
      );
      for (const [event, type] of eventMap.effectiveTypes) {
        if (!publicEvents.has(event)) continue;
        if (
          isImplicitAnyEventType(type) ||
          isUnknownEventType(type)
        ) {
          throw new Error(
            `${declaration.tagName}#${event}: source EventMap must publish a concrete type, got ${type}`,
          );
        }
        contract[event] = type;
      }
      contracts.set(declaration.tagName, contract);
    }
  }
  return contracts;
}

function exportsEventMap(module, reference) {
  return module.program.body.some((statement) => {
    if (statement.type !== 'ExportNamedDeclaration') return false;
    if (module.file === reference.module.file && statement.declaration === reference.declaration) return true;
    const target = statement.source
      ? resolveImportFile(module.file, statement.source.value)
      : module.file;
    return target === reference.module.file && (statement.specifiers ?? []).some((specifier) =>
      specifier.type === 'ExportSpecifier' &&
      propertyName(specifier.local) === reference.name &&
      propertyName(specifier.exported) === reference.name,
    );
  });
}

/** Exported source identity for framework event maps inherited through private shared classes. */
export function sourceEventMapReferences(manifest, root = packageDir) {
  const graph = moduleGraph(root);
  const references = new Map();
  for (const moduleDoc of manifest.modules ?? []) {
    for (const declaration of moduleDoc.declarations ?? []) {
      if (!declaration.customElement || !declaration.tagName || !declaration.events?.length) continue;
      const relative = String(moduleDoc.path ?? '').replace(/^\/+/, '');
      const file = path.resolve(root, relative);
      if (!relative.startsWith('src/') || path.relative(root, file).startsWith('..') || !existsSync(file)) {
        throw new Error(`${declaration.tagName}: source EventMap module is unresolved`);
      }
      const module = graph.get(file);
      const owner = module.classes.get(declaration.name);
      const eventMap = owner && eventMapForClass(graph, module, owner);
      const reference = eventMap?.reference;
      if (!reference || !exportsEventMap(reference.module, reference)) {
        throw new Error(`${declaration.tagName}: source EventMap must resolve to an exported interface`);
      }
      const sourcePath = path.relative(root, reference.module.file).split(path.sep).join('/');
      references.set(declaration.tagName, {
        name: reference.name,
        module: sourcePath,
        exportedFrom: exportsEventMap(module, reference) ? relative : undefined,
      });
    }
  }
  return references;
}

function jsDocBlockForClass(module, classDeclaration) {
  const candidates = jsDocBlocks(module.source).filter((block) => block.end <= classDeclaration.start);
  const block = candidates.at(-1);
  if (!block) return undefined;
  const between = module.source.slice(block.end, classDeclaration.start);
  return /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?$/.test(between)
    ? block.text
    : undefined;
}

function effectiveClassJsDocEvents(graph, module, classDeclaration, seen = new Set()) {
  const className = classDeclaration.id?.name;
  const key = `${module.file}#${className ?? '<anonymous>'}`;
  if (seen.has(key)) return new Set();
  seen.add(key);

  const ownBlock = jsDocBlockForClass(module, classDeclaration);
  const events = ownBlock ? eventNamesFromJsDocBlock(ownBlock) : new Set();
  const base = resolveBaseClass(graph, module, classDeclaration);
  if (base) {
    for (const event of effectiveClassJsDocEvents(graph, base.module, base.declaration, seen)) {
      events.add(event);
    }
  }
  return events;
}

function effectiveClassJsDocEventTypes(graph, module, classDeclaration, seen = new Set()) {
  const className = classDeclaration.id?.name;
  const key = `${module.file}#${className ?? '<anonymous>'}`;
  if (seen.has(key)) return new Map();
  seen.add(key);

  const ownBlock = jsDocBlockForClass(module, classDeclaration);
  const events = ownBlock ? eventTypesFromJsDocBlock(ownBlock) : new Map();
  const base = resolveBaseClass(graph, module, classDeclaration);
  if (base) {
    for (const [event, type] of effectiveClassJsDocEventTypes(
      graph,
      base.module,
      base.declaration,
      seen,
    )) {
      if (!events.has(event)) events.set(event, type);
    }
  }
  return events;
}

function effectiveClassJsDocEventCancelability(graph, module, classDeclaration, seen = new Set()) {
  const className = classDeclaration.id?.name;
  const key = `${module.file}#${className ?? '<anonymous>'}`;
  if (seen.has(key)) return new Map();
  seen.add(key);

  const ownBlock = jsDocBlockForClass(module, classDeclaration);
  const events = ownBlock ? eventCancelabilityFromJsDocBlock(ownBlock) : new Map();
  const base = resolveBaseClass(graph, module, classDeclaration);
  if (base) {
    for (const [event, cancelability] of effectiveClassJsDocEventCancelability(
      graph,
      base.module,
      base.declaration,
      seen,
    )) {
      if (!events.has(event)) events.set(event, cancelability);
    }
  }
  return events;
}

function familyFromModulePath(modulePath) {
  return modulePath.match(/^src\/components\/([^/]+)\//)?.[1];
}

export function collectRepositoryEventContracts(root = packageDir, manifestOverride) {
  const manifest = manifestOverride ?? JSON.parse(
    readFileSync(path.join(root, 'custom-elements.json'), 'utf8'),
  );
  const graph = moduleGraph(root);
  const components = [];

  for (const { modulePath, declaration } of eventContractManifestDeclarations(manifest)) {
    const sourceFile = path.join(root, modulePath);
    if (!existsSync(sourceFile)) continue;
    const module = graph.get(sourceFile);
    const classDeclaration = module.classes.get(declaration.name);
    if (!classDeclaration) {
      throw new Error(
        `${modulePath}: custom-elements.json names class ${declaration.name}, but the source declaration was not found`,
      );
    }
    const eventMap = eventMapForClass(graph, module, classDeclaration);
    const runtimeAnalysis = effectiveClassRuntimeEventAnalysis(
      graph,
      module,
      classDeclaration,
    );
    components.push({
      tag: declaration.tagName,
      className: declaration.name,
      sourceFile: modulePath,
      family: familyFromModulePath(modulePath),
      eventMapName: eventMap?.name,
      directEventMapEvents: eventMap?.direct ?? new Set(),
      effectiveEventMapEvents: eventMap?.effective ?? new Set(),
      directEventMapTypes: eventMap?.directTypes ?? new Map(),
      effectiveEventMapTypes: eventMap?.effectiveTypes ?? new Map(),
      jsdocEvents: effectiveClassJsDocEvents(graph, module, classDeclaration),
      jsdocProseBubbledEvents: (() => {
        const ownBlock = jsDocBlockForClass(module, classDeclaration);
        return ownBlock ? proseBubbledEventsFromJsDocBlock(ownBlock) : new Set();
      })(),
      jsdocEventTypes: effectiveClassJsDocEventTypes(graph, module, classDeclaration),
      jsdocEventCancelability: effectiveClassJsDocEventCancelability(
        graph,
        module,
        classDeclaration,
      ),
      cemEvents: new Set((declaration.events ?? []).map((event) => event.name)),
      cemEventTypes: new Map(
        (declaration.events ?? [])
          .filter((event) => typeof event.type?.text === 'string' && event.type.text.trim() !== '')
          .map((event) => [event.name, event.type.text]),
      ),
      cemEventCancelability: new Map(
        (declaration.events ?? []).map((event) => [
          event.name,
          eventCancelabilityFromDescription(event.description, 'lyra', event.name),
        ]),
      ),
      runtimeEventCancelability: runtimeAnalysis.events,
      unresolvedRuntimeEmitCalls: runtimeAnalysis.unresolvedNames,
    });
  }

  const families = new Set(components.map(({ family }) => family).filter(Boolean));
  const authoredSections = [];
  for (const family of sorted(families)) {
    if (!hasFamilyDocs(root, family)) {
      throw new Error(`missing authored event source llms/${family}/`);
    }
    authoredSections.push(
      ...splitAuthoredEventSections(
        readAuthoredDoc(root, `llms/${family}.md`),
        `llms/${family}.md`,
      ),
    );
  }

  const componentTags = new Set(components.map(({ tag }) => tag));
  const knownEventNames = new Set(
    components.flatMap((component) => [
      ...component.directEventMapEvents,
      ...component.effectiveEventMapEvents,
      ...component.jsdocEvents,
      ...component.cemEvents,
    ]),
  );
  for (const component of components) {
    if (!component.jsdocProseBubbledEvents) continue;
    component.jsdocProseBubbledEvents = new Set(
      [...component.jsdocProseBubbledEvents].filter(
        (event) => !componentTags.has(event) || knownEventNames.has(event),
      ),
    );
  }
  for (const section of authoredSections) {
    section.events = new Set(
      [...section.events].filter(
        (event) => !componentTags.has(event) || knownEventNames.has(event),
      ),
    );
  }

  return {
    components,
    authoredSections,
    findings: findEventContractDrift({ components, authoredSections }),
  };
}

export function formatEventContractFindings(findings) {
  return findings
    .map(({ code, message }) => `  - [${code}] ${message}`)
    .join('\n');
}

async function main() {
  const { components, findings } = collectRepositoryEventContracts();
  if (findings.length > 0) {
    console.error(
      `Event-contract parity check failed (${findings.length} issue${findings.length === 1 ? '' : 's'}):\n`,
    );
    console.error(formatEventContractFindings(findings));
    console.error(
      '\nKeep EventMap members, class @event tags, custom-elements.json, and each authored Events ' +
        'contract aligned. Regenerate the manifest only after correcting source JSDoc/types.',
    );
    process.exitCode = 1;
    return;
  }

  const eventCount = components.reduce((count, component) => count + component.cemEvents.size, 0);
  console.log(
    `Event-contract parity check passed (${components.length} components, ${eventCount} CEM events).`,
  );
}

if (isMainModule(import.meta.url)) {
  await main();
}
