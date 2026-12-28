#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

// Generates opt-in React/JSX, Vue, and Svelte declaration entry points from the public Custom
// Elements Manifest. The manifest owns the tag/class/module relationship and the documented
// properties, attributes, events, and CSS custom properties; this generator only translates that
// stable surface into each framework's declaration-merging vocabulary.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandManifestInheritance } from './manifest-compact.mjs';
import { sourceEventMapReferences } from './check-event-contracts.mjs';
import { compareCodeUnits } from './lib/compare-code-units.mjs';
import { rejectedFrameworkWrites, setterWriteTypes } from './lib/setter-write-types.mjs';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const manifestFile = path.join(packageDir, 'custom-elements.json');
const identifierPattern = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const builtInTypeNames = new Set([
  'AbortController',
  'AbortSignal',
  'Array',
  'ArrayBuffer',
  'ArrayLike',
  'AsyncIterable',
  'AsyncIterator',
  'Awaited',
  'BigInt',
  'Blob',
  'Boolean',
  'CSSStyleSheet',
  'CanvasRenderingContext2D',
  'CustomEvent',
  'DOMRect',
  'DataTransfer',
  'Date',
  'Document',
  'DocumentFragment',
  'Element',
  'ElementInternals',
  'Error',
  'Event',
  'EventTarget',
  'Exclude',
  'Extract',
  'File',
  'FileList',
  'FocusEvent',
  'FormData',
  'Function',
  'HTMLCollection',
  'HTMLElement',
  'HTMLFormElement',
  'Headers',
  'InputEvent',
  'InstanceType',
  'Intl',
  'Iterable',
  'Iterator',
  'KeyboardEvent',
  'Map',
  'MouseEvent',
  'Node',
  'NodeList',
  'NonNullable',
  'Number',
  'Object',
  'Omit',
  'Parameters',
  'Partial',
  'Pick',
  'PointerEvent',
  'Promise',
  'PromiseLike',
  'Range',
  'ReadableStream',
  'Readonly',
  'ReadonlyArray',
  'ReadonlyMap',
  'ReadonlySet',
  'Record',
  'RegExp',
  'Request',
  'Required',
  'Response',
  'ReturnType',
  'Selection',
  'Set',
  'ShadowRoot',
  'String',
  'Symbol',
  'URL',
  'URLSearchParams',
  'Uint8Array',
  'ValidityState',
  'WeakMap',
  'WeakSet',
  'Window',
  'any',
  'bigint',
  'boolean',
  'false',
  'never',
  'null',
  'number',
  'object',
  'string',
  'symbol',
  'true',
  'undefined',
  'unknown',
  'void',
]);

function quoted(value) {
  return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

function union(values, indent = '  ') {
  if (values.length === 0) return 'never';
  return values.map((value) => `${indent}| ${quoted(value)}`).join('\n');
}

function moduleSpecifier(modulePath) {
  if (
    typeof modulePath !== 'string' ||
    !modulePath.startsWith('src/') ||
    !modulePath.endsWith('.ts') ||
    modulePath.includes('..')
  ) {
    throw new Error(
      `custom-element module path ${JSON.stringify(modulePath)} must be a TypeScript module below src/`,
    );
  }
  return `./${modulePath.slice('src/'.length).replace(/\.ts$/, '.js')}`;
}

function normalizeTypeText(type) {
  if (typeof type?.text !== 'string') return undefined;
  const text = type.text.replaceAll(/\s+/g, ' ').trim().replace(/^\|\s*/, '');
  return text || undefined;
}

/** Platform element interfaces (`HTMLInputElement`, `SVGSVGElement`) come from the DOM library. */
const platformElementName = /^(?:HTML|SVG|MathML)\w*Element$/;

/** Index just past the string literal that opens at `start`. */
function stringEnd(text, start) {
  let index = start + 1;
  while (index < text.length && text[index] !== text[start]) index += text[index] === '\\' ? 2 : 1;
  return index + 1;
}

/**
 * Type text from `start` with its string literals blanked; a template literal type keeps what its
 * interpolations reference, read the same way. Inside an interpolation, stops after its closing brace.
 */
function scanTypeText(text, start = 0, interpolation = false) {
  let output = '';
  let depth = 0;
  let index = start;
  while (index < text.length) {
    const character = text[index];
    if (character === "'" || character === '"') {
      output += ' ';
      index = stringEnd(text, index);
    } else if (character === '`') {
      index += 1;
      while (index < text.length && text[index] !== '`') {
        if (text[index] === '\\') index += 2;
        else if (text.startsWith('${', index)) {
          const inner = scanTypeText(text, index + 2, true);
          output += ` ${inner.output} `;
          index = inner.end;
        } else index += 1;
      }
      index += 1;
    } else {
      if (interpolation && character === '{') depth += 1;
      if (interpolation && character === '}' && depth-- === 0) return { output, end: index + 1 };
      output += character;
      index += 1;
    }
  }
  return { output, end: index };
}

/** Type text without its string literals; a template literal type keeps what it interpolates. */
function withoutStringLiterals(typeText) {
  return scanTypeText(typeText).output;
}

function referencedTypeSymbols(typeText) {
  if (!typeText) return [];
  const text = withoutStringLiterals(typeText);
  return [
    ...new Set(
      [...text.matchAll(/[A-Za-z_$][A-Za-z0-9_$]*/g)]
        .filter(({ index = 0 }) => text[index - 1] !== '.')
        .map(([name]) => name)
        .filter((name) => /^[A-Z_$]/.test(name) && !builtInTypeNames.has(name) && !platformElementName.test(name)),
    ),
  ].sort(compareCodeUnits);
}

function sharedClassNames(manifest) {
  return new Set((manifest.modules ?? []).filter((module) => module.path?.endsWith('-shared.ts'))
    .flatMap((module) => module.declarations ?? [])
    .filter((declaration) => declaration.kind === 'class' && declaration.customElement !== true)
    .map((declaration) => declaration.name));
}

function collectElements(manifest, eventMapReferences) {
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.modules)) {
    throw new TypeError('Custom Elements Manifest must contain a modules array');
  }

  const elements = [];
  const tags = new Set();
  const classes = new Set();

  for (const module of manifest.modules) {
    for (const declaration of module.declarations ?? []) {
      if (declaration.customElement !== true || !declaration.tagName) continue;

      const { name: className, tagName } = declaration;
      if (typeof tagName !== 'string' || !tagName.includes('-')) {
        throw new Error(`invalid custom-element tag name ${JSON.stringify(tagName)}`);
      }
      if (tags.has(tagName)) {
        throw new Error(`duplicate custom-element tag name ${JSON.stringify(tagName)}`);
      }
      if (typeof className !== 'string' || !identifierPattern.test(className)) {
        throw new Error(`invalid class name ${JSON.stringify(className)} for <${tagName}>`);
      }
      if (classes.has(className)) {
        throw new Error(`duplicate custom-element class name ${JSON.stringify(className)}`);
      }
      tags.add(tagName);
      classes.add(className);

      const members = (declaration.members ?? []).filter(
        (member) =>
          member.kind === 'field' &&
          member.static !== true &&
          member.readonly !== true &&
          member.privacy !== 'private' &&
          member.privacy !== 'protected' &&
          typeof member.name === 'string',
      );
      const propertyNames = [...new Set(members.map((member) => member.name))].sort(compareCodeUnits);
      const propertySet = new Set(propertyNames);
      const propertyOverrides = members
        .filter((member) => member.lyraReadType !== undefined)
        .map((member) => {
          const readType = normalizeTypeText(member.lyraReadType);
          const writeType = normalizeTypeText(member.type);
          if (!readType || !writeType) {
            throw new Error(
              `${tagName}.${member.name}: asymmetric accessor metadata requires read and write types`,
            );
          }
          return { name: member.name, readType, writeType };
        })
        .filter(({ readType, writeType }) => readType !== writeType)
        .sort((a, b) => compareCodeUnits(a.name, b.name));

      const memberByName = new Map(
        (declaration.members ?? [])
          .filter(
            (member) =>
              member.kind === 'field' &&
              member.static !== true &&
              member.privacy !== 'private' &&
              member.privacy !== 'protected' &&
              typeof member.name === 'string',
          )
          .map((member) => [member.name, member]),
      );
      const aliases = [];
      for (const attribute of declaration.attributes ?? []) {
        if (typeof attribute.name !== 'string') continue;
        // Frameworks set the property of that name, also where the attribute feeds another one:
        // `value` is the live value, although the attribute feeds `defaultValue`.
        if (propertySet.has(attribute.name)) continue;
        const fieldName = attribute.fieldName;
        aliases.push({
          name: attribute.name,
          fieldName:
            typeof fieldName === 'string' && memberByName.has(fieldName) ? fieldName : undefined,
          typeText: normalizeTypeText(attribute.type),
        });
      }
      aliases.sort((a, b) => compareCodeUnits(a.name, b.name));

      elements.push({
        tagName,
        className,
        specifier: moduleSpecifier(module.path),
        superclassName:
          typeof declaration.superclass?.name === 'string'
            ? declaration.superclass.name
            : undefined,
        propertyNames,
        propertyOverrides,
        aliases,
        eventNames: [...new Set((declaration.events ?? []).map((event) => event.name).filter(Boolean))].sort(
          compareCodeUnits,
        ),
        cssNames: [
          ...new Set((declaration.cssProperties ?? []).map((property) => property.name).filter(Boolean)),
        ].sort(compareCodeUnits),
      });
    }
  }

  elements.sort((a, b) => compareCodeUnits(a.tagName, b.tagName));
  const byClassName = new Map(elements.map((element) => [element.className, element]));
  const sharedClasses = sharedClassNames(manifest);

  function eventMapOwner(element, visited = new Set()) {
    if (element.eventNames.length === 0) return undefined;
    if (visited.has(element.className)) {
      throw new Error(`custom-element inheritance cycle at ${element.className}`);
    }
    visited.add(element.className);
    const superclass = element.superclassName
      ? byClassName.get(element.superclassName)
      : undefined;
    if (
      superclass &&
      element.eventNames.length === superclass.eventNames.length &&
      element.eventNames.every((name, index) => name === superclass.eventNames[index])
    ) {
      return eventMapOwner(superclass, visited);
    }
    return element;
  }

  for (const element of elements) {
    const owner = eventMapOwner(element);
    element.eventMapName = owner ? `${owner.className}EventMap` : undefined;
    element.eventMapSpecifier = owner?.specifier;
    if (owner && sharedClasses.has(owner.superclassName)) {
      const reference = eventMapReferences.get(owner.tagName);
      if (!reference || typeof reference.name !== 'string' || !identifierPattern.test(reference.name)) {
        throw new Error(`${owner.tagName}: shared superclass requires an exported source EventMap reference`);
      }
      const sourceSpecifier = moduleSpecifier(reference.module);
      if (reference.exportedFrom !== undefined) moduleSpecifier(reference.exportedFrom);
      // Keep an existing public class-module re-export of the same interface identity when one
      // exists, rather than introducing a private implementation path into framework imports.
      const publicOwner = elements.find((candidate) => {
        const candidateReference = eventMapReferences.get(candidate.tagName);
        return candidateReference?.name === reference.name && candidateReference.module === reference.module &&
          candidateReference.exportedFrom !== undefined &&
          moduleSpecifier(candidateReference.exportedFrom) === candidate.specifier;
      });
      element.eventMapName = reference.name;
      element.eventMapSpecifier = publicOwner?.specifier ?? sourceSpecifier;
    }
  }

  return elements;
}

function imports(elements) {
  const symbolsBySpecifier = new Map();
  for (const element of elements) {
    const classSymbols = symbolsBySpecifier.get(element.specifier) ?? new Set();
    classSymbols.add(element.className);
    symbolsBySpecifier.set(element.specifier, classSymbols);
    if (element.eventMapName && element.eventMapSpecifier) {
      const eventSymbols = symbolsBySpecifier.get(element.eventMapSpecifier) ?? new Set();
      eventSymbols.add(element.eventMapName);
      symbolsBySpecifier.set(element.eventMapSpecifier, eventSymbols);
    }
    // A field-backed attribute alias is emitted as Class['field'], so its manifest type text is
    // deliberately not a dependency here. Scanning that redundant text imports private source
    // aliases, generic parameters, platform namespace members, and the same inherited alias from
    // every subclass even though none of those names appear in the generated type expression.
    for (const alias of element.aliases.filter(({ fieldName }) => !fieldName)) {
      for (const symbol of referencedTypeSymbols(alias.typeText)) classSymbols.add(symbol);
    }
    for (const override of element.propertyOverrides) {
      if (!override.imports) {
        for (const symbol of referencedTypeSymbols(override.writeType)) classSymbols.add(symbol);
        continue;
      }
      for (const { name, specifier } of override.imports) {
        const symbols = symbolsBySpecifier.get(specifier) ?? new Set();
        symbols.add(name);
        symbolsBySpecifier.set(specifier, symbols);
      }
    }
  }
  return [
    "import type { LyraGlobalEventMap } from './events.js';",
    ...[...symbolsBySpecifier]
      .sort(([a], [b]) => compareCodeUnits(a, b))
      .map(
        ([specifier, symbols]) =>
          `import type { ${[...symbols].sort(compareCodeUnits).join(', ')} } from '${specifier}';`,
      ),
  ].join('\n');
}

function aliasType(element, indent) {
  if (element.aliases.length === 0) return '{}';
  const memberIndent = `${indent}  `;
  const writeTypes = new Map(element.propertyOverrides.map(({ name, writeType }) => [name, writeType]));
  return [
    '{',
    ...element.aliases.map(({ name, fieldName, typeText }) =>
      fieldName
        ? `${memberIndent}${quoted(name)}?: ${writeTypes.get(fieldName) ?? `${element.className}[${quoted(fieldName)}]`};`
        : typeText
          ? `${memberIndent}${quoted(name)}?: LyraAttributeValue<${typeText}>;`
          : `${memberIndent}${quoted(name)}?: LyraUnknownAttributeValue;`,
    ),
    `${indent}}`,
  ].join('\n');
}

function propertyOverrideType(element, indent) {
  if (element.propertyOverrides.length === 0) return '{}';
  const memberIndent = `${indent}  `;
  return [
    '{',
    ...element.propertyOverrides.map(
      ({ name, writeType }) =>
        `${memberIndent}${identifierPattern.test(name) ? name : quoted(name)}: ${writeType};`,
    ),
    `${indent}}`,
  ].join('\n');
}

function elementType(element, frameworkName) {
  const helper = frameworkName === 'React' ? 'LyraReactElementProps'
    : frameworkName === 'Svelte' ? 'LyraSvelteElementProps' : 'LyraVueCustomElement';
  return `export type ${element.className}${frameworkName}Props = ${helper}<${quoted(element.tagName)}>;`;
}

function adapterImports(frameworkImport, cssProperties = true) {
  return [
    frameworkImport,
    `import type { LyraComponentTypeMap, LyraBoundEvent${cssProperties ? ", LyraCSSCustomProperties" : ""} } from './framework-types.js';`,
    "export type { LyraUnknownAttributeValue, LyraAttributeValue, LyraCSSCustomProperties } from './framework-types.js';",
  ].join('\n');
}

function renderShared(elements) {
  const entries = elements.map((element) => [
    `  ${quoted(element.tagName)}: {`,
    `    element: ${element.className};`,
    '    properties: LyraElementProperties<',
    `      ${element.className},`,
    `${union(element.propertyNames, '      ')},`,
    `      ${propertyOverrideType(element, '      ')}`,
    '    >;',
    `    events: ${element.eventMapName ?? '{}'};`,
    `    eventNames: ${union(element.eventNames, '      ')};`,
    `    cssNames: ${union(element.cssNames, '      ')};`,
    `    attributeAliases: ${aliasType(element, '    ')};`,
    '  };',
  ].join('\n')).join('\n');
  return `${generatedHeader('framework-neutral')}${imports(elements)}

${sharedEventTypes()}

type LyraElementProperties<
  ElementType extends HTMLElement,
  PropertyNames extends keyof ElementType,
  PropertyOverrides extends object,
> = Partial<Omit<Pick<ElementType, PropertyNames>, keyof PropertyOverrides> & PropertyOverrides>;

/** Shared component metadata used by the opt-in framework declaration adapters. */
export interface LyraComponentTypeMap {
${entries}
}
`;
}

function generatedHeader(kind) {
  return [
    `// GENERATED FILE — do not edit by hand. Opt-in ${kind} custom-element declarations.`,
    '// Regenerate with `pnpm --filter @aceshooting/lyra-ui run framework-types`.',
    '// This module contains types only; its emitted JavaScript is an empty module.',
    '',
  ].join('\n');
}

function sharedEventTypes() {
  return [
    'export type LyraUnknownAttributeValue = string | number | boolean | null | undefined;',
    '',
    'type LyraAttributePrimitive<Value> = Value extends boolean',
    "  ? Value | '' | 'true' | 'false'",
    '  : Value extends number',
    '    ? Value | `${Value}`',
    '    : Value extends string',
    '      ? Value',
    '      : LyraUnknownAttributeValue;',
    '',
    '/** Markup-compatible values for a typed attribute alias that has no public class field. */',
    'export type LyraAttributeValue<Value> =',
    '  | LyraAttributePrimitive<Exclude<Value, null | undefined>>',
    '  | Extract<Value, null | undefined>;',
    '',
    'type LyraFallbackEvent<Name extends string> = Name extends keyof LyraGlobalEventMap',
    '  ? LyraGlobalEventMap[Name]',
    '  : Name extends keyof HTMLElementEventMap',
    '    ? HTMLElementEventMap[Name]',
    '    : Event;',
    '',
    'type LyraEventFor<',
    '  ElementEvents extends object,',
    '  Name extends string,',
    '> = Name extends keyof ElementEvents',
    '  ? ElementEvents[Name] extends Event',
    '    ? ElementEvents[Name]',
    '    : LyraFallbackEvent<Name>',
    '  : LyraFallbackEvent<Name>;',
    '',
    'export type LyraBoundEvent<',
    '  ElementType extends HTMLElement,',
    '  ElementEvents extends object,',
    '  Name extends string,',
    '> = LyraEventFor<ElementEvents, Name> & { readonly currentTarget: ElementType };',
    '',
    'export type LyraCSSCustomProperties<Names extends string> = Partial<',
    '  Record<Names, string | number>',
    '>;',
  ].join('\n');
}

function renderReact(elements) {
  const types = elements.map((element) => elementType(element, 'React')).join('\n\n');
  const entries = elements
    .map(({ tagName, className }) => `  ${quoted(tagName)}: ${className}ReactProps;`)
    .join('\n');
  return `${generatedHeader('React 19 and JSX')}\
${adapterImports("import type * as React from 'react';")}

type LyraReactEventProps<
  ElementType extends HTMLElement,
  ElementEvents extends object,
  EventNames extends string,
> = {
  [Name in EventNames as \`on\${Name}\`]?: (
    event: LyraBoundEvent<ElementType, ElementEvents, Name>,
  ) => void;
} & {
  [Name in EventNames as \`on\${Name}Capture\`]?: (
    event: LyraBoundEvent<ElementType, ElementEvents, Name>,
  ) => void;
};

type LyraReactElementProps<
  Tag extends keyof LyraComponentTypeMap,
  ElementType extends HTMLElement = LyraComponentTypeMap[Tag]['element'],
  Properties extends object = LyraComponentTypeMap[Tag]['properties'],
  ElementEvents extends object = LyraComponentTypeMap[Tag]['events'],
  EventNames extends string = LyraComponentTypeMap[Tag]['eventNames'],
  CSSNames extends string = LyraComponentTypeMap[Tag]['cssNames'],
  AttributeAliases extends object = LyraComponentTypeMap[Tag]['attributeAliases'],
> = Omit<
  React.HTMLAttributes<ElementType>,
  keyof Properties | keyof AttributeAliases | keyof LyraReactEventProps<ElementType, ElementEvents, EventNames> | 'style'
> &
  React.RefAttributes<ElementType> &
  Properties &
  AttributeAliases &
  LyraReactEventProps<ElementType, ElementEvents, EventNames> & {
    style?: React.CSSProperties & LyraCSSCustomProperties<CSSNames>;
  };

${types}

export interface LyraReactIntrinsicElements {
${entries}
}

declare global {
  namespace JSX {
    interface IntrinsicElements extends LyraReactIntrinsicElements {}
  }
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends LyraReactIntrinsicElements {}
  }
}
`;
}

function renderVue(elements) {
  const types = elements.map((element) => elementType(element, 'Vue')).join('\n\n');
  const entries = elements
    .map(({ tagName, className }) => `  ${quoted(tagName)}: ${className}VueProps;`)
    .join('\n');
  return `${generatedHeader('Vue 3')}\
${adapterImports("import type { EmitFn, HTMLAttributes, PublicProps } from 'vue';")}

type LyraVueEmit<
  ElementType extends HTMLElement,
  ElementEvents extends object,
  EventNames extends string,
> = EmitFn<{
  [Name in EventNames]: (event: LyraBoundEvent<ElementType, ElementEvents, Name>) => void;
}>;

type LyraVueCustomElement<
  Tag extends keyof LyraComponentTypeMap,
  ElementType extends HTMLElement = LyraComponentTypeMap[Tag]['element'],
  Properties extends object = LyraComponentTypeMap[Tag]['properties'],
  ElementEvents extends object = LyraComponentTypeMap[Tag]['events'],
  EventNames extends string = LyraComponentTypeMap[Tag]['eventNames'],
  CSSNames extends string = LyraComponentTypeMap[Tag]['cssNames'],
  AttributeAliases extends object = LyraComponentTypeMap[Tag]['attributeAliases'],
> = new () => ElementType & {
  /** @deprecated Template prop metadata only; this property does not exist at runtime. */
  $props: Omit<HTMLAttributes, keyof Properties | keyof AttributeAliases | 'style'> &
    Properties &
    AttributeAliases &
    PublicProps & {
      style?: HTMLAttributes['style'] | LyraCSSCustomProperties<CSSNames>;
    };
  /** @deprecated Template event metadata only; this property does not exist at runtime. */
  $emit: LyraVueEmit<ElementType, ElementEvents, EventNames>;
};

${types}

export interface LyraVueGlobalComponents {
${entries}
}

declare module 'vue' {
  interface GlobalComponents extends LyraVueGlobalComponents {}
}
`;
}

function renderSvelte(elements) {
  const types = elements.map((element) => elementType(element, 'Svelte')).join('\n\n');
  const entries = elements
    .map(({ tagName, className }) => `  ${quoted(tagName)}: ${className}SvelteProps;`)
    .join('\n');
  const tagEntries = elements
    .map(({ tagName }) => `  ${quoted(tagName)}: LyraComponentTypeMap[${quoted(tagName)}]['element'];`)
    .join('\n');
  return `${generatedHeader('Svelte 5')}\
${adapterImports("import type { HTMLAttributes } from 'svelte/elements';", false)}

type LyraSvelteEventProps<
  ElementType extends HTMLElement,
  ElementEvents extends object,
  EventNames extends string,
> = {
  [Name in EventNames as \`on\${Name}\`]?: (
    event: LyraBoundEvent<ElementType, ElementEvents, Name>,
  ) => void | null;
} & {
  [Name in EventNames as \`on:\${Name}\`]?: (
    event: LyraBoundEvent<ElementType, ElementEvents, Name>,
  ) => void | null;
};

type LyraSvelteStyleProps<CSSNames extends string> = {
  [Name in CSSNames as \`style:\${Name}\`]?: string | number | null | undefined;
};

type LyraSvelteElementProps<
  Tag extends keyof LyraComponentTypeMap,
  ElementType extends HTMLElement = LyraComponentTypeMap[Tag]['element'],
  Properties extends object = LyraComponentTypeMap[Tag]['properties'],
  ElementEvents extends object = LyraComponentTypeMap[Tag]['events'],
  EventNames extends string = LyraComponentTypeMap[Tag]['eventNames'],
  CSSNames extends string = LyraComponentTypeMap[Tag]['cssNames'],
  AttributeAliases extends object = LyraComponentTypeMap[Tag]['attributeAliases'],
> = Omit<
  HTMLAttributes<ElementType>,
  keyof Properties | keyof AttributeAliases | keyof LyraSvelteEventProps<ElementType, ElementEvents, EventNames>
> &
  Properties &
  AttributeAliases &
  LyraSvelteEventProps<ElementType, ElementEvents, EventNames> &
  LyraSvelteStyleProps<CSSNames>;

${types}

export interface LyraSvelteElements {
${entries}
}

export interface LyraElementTagNameMap {
${tagEntries}
}

declare module 'svelte/elements' {
  export interface SvelteHTMLElements extends LyraSvelteElements {}
}

declare global {
  interface HTMLElementTagNameMap extends LyraElementTagNameMap {}
}
`;
}

/** Adds a write type for each accessor whose manifest entry does not carry one. */
function addSetterWriteTypes(elements, writeTypes) {
  for (const element of elements) {
    for (const [name, { types, imports: typeImports, coversRead }] of writeTypes.get(element.tagName) ?? []) {
      if (element.propertyOverrides.some((override) => override.name === name)) continue;
      element.propertyOverrides.push({
        name,
        writeType: [...(coversRead ? [] : [`${element.className}[${quoted(name)}]`]), ...types].join(' | '),
        imports: typeImports,
      });
    }
    element.propertyOverrides.sort((a, b) => compareCodeUnits(a.name, b.name));
  }
}

/** `writeTypesFor` receives the elements and returns what `setterWriteTypes()` returns. */
export function generateFrameworkTypes(manifest, { eventMapReferences = new Map(), writeTypesFor } = {}) {
  const elements = collectElements(manifest, eventMapReferences);
  if (writeTypesFor) addSetterWriteTypes(elements, writeTypesFor(elements));
  if (elements.length === 0) {
    throw new Error('Custom Elements Manifest contains no custom-element declarations');
  }
  return new Map([
    ['src/framework-types.ts', renderShared(elements)],
    ['src/custom-elements-jsx.ts', renderReact(elements)],
    ['src/svelte.ts', renderSvelte(elements)],
    ['src/vue.ts', renderVue(elements)],
  ]);
}

const readManifest = () => expandManifestInheritance(JSON.parse(readFileSync(manifestFile, 'utf8')));

/** Properties whose setter accepts a value that the committed framework declarations reject. */
export function rejectedWrites() {
  const elements = collectElements({
    modules: readManifest().modules.map((module) => ({
      ...module,
      declarations: (module.declarations ?? []).map((declaration) => ({ ...declaration, events: [] })),
    })),
  }, new Map());
  return rejectedFrameworkWrites(elements, packageDir);
}

export function generate({ write = true } = {}) {
  const manifest = readManifest();
  const sharedClasses = sharedClassNames(manifest);
  const sharedOwners = { modules: manifest.modules.map((module) => ({
    ...module,
    declarations: (module.declarations ?? []).filter((declaration) => sharedClasses.has(declaration.superclass?.name)),
  })) };
  const eventMapReferences = sourceEventMapReferences(sharedOwners);
  const output = generateFrameworkTypes(manifest, {
    eventMapReferences,
    writeTypesFor: (elements) => setterWriteTypes(elements, packageDir),
  });
  if (write) {
    for (const [relative, text] of output) {
      writeFileSync(path.join(packageDir, relative), text);
    }
  }
  return output;
}

if (isMainModule(import.meta.url)) {
  const output = generate();
  const tagCount = output.get('src/custom-elements-jsx.ts')?.match(/^  'lr-[^']+':/gm)?.length ?? 0;
  console.log(`Generated React, Vue, and Svelte declarations for ${tagCount} custom elements.`);
}
