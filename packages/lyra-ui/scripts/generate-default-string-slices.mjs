#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';
import { literalLocalizeCalls } from './check-default-strings.mjs';
import { DEFAULT_STRING_SLICE_EXCLUSIONS } from './default-string-slice-exclusions.mjs';
import { compareCodeUnits } from './lib/compare-code-units.mjs';

const defaultPackageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const IMPORT_START = '// GENERATED DEFAULT-STRING SLICE IMPORT: START';
const IMPORT_END = '// GENERATED DEFAULT-STRING SLICE IMPORT: END';
const CLASS_START = '  // GENERATED DEFAULT-STRING SLICE: START';
const CLASS_END = '  // GENERATED DEFAULT-STRING SLICE: END';

function parseProgram(file, source) {
  const result = parseSync(file, source);
  if (result.errors.length > 0) {
    throw new SyntaxError(
      `${file} could not be parsed:\n${result.errors.map((error) => error.message ?? String(error)).join('\n')}`,
    );
  }
  return result.program;
}

// The registration graph and the slice generator walk every component's import graph, revisiting
// the same helper modules hundreds of times. A module's parse and its catalog-independent facts are
// cached per process by file and exact (generated-block-free) source text; nothing mutates an AST.
const moduleScans = new Map();
function scanModule(file, clean) {
  const cached = moduleScans.get(file);
  if (cached?.clean === clean) return cached;
  const scan = { clean, program: parseProgram(file, clean), byCatalog: new WeakMap() };
  moduleScans.set(file, scan);
  return scan;
}

function cachedProgram(file, clean) {
  return scanModule(file, clean).program;
}

/** Per-catalog facts of one scanned module, computed at most once. */
function catalogFacts(scan, catalogKeys) {
  let facts = scan.byCatalog.get(catalogKeys);
  if (!facts) scan.byCatalog.set(catalogKeys, facts = {});
  return facts;
}

function visitAst(node, visitor) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string') visitor(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'start' || key === 'end') continue;
    if (Array.isArray(value)) for (const child of value) visitAst(child, visitor);
    else if (value && typeof value === 'object') visitAst(value, visitor);
  }
}

function literalString(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? node.quasis[0]?.value.raw;
  }
  return undefined;
}

/**
 * True for a `this.localize(...)`-shaped callee: a non-computed MemberExpression whose property
 * is `localize`. Mirrors `literalLocalizeCalls()` in check-default-strings.mjs exactly.
 */
function isLocalizeMethodCallee(callee) {
  return (
    callee?.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property?.type === 'Identifier' &&
    callee.property.name === 'localize'
  );
}

/** True for a bare `resolveLyraString(...)` call (src/internal/localization-runtime.ts), whose
 *  key is its second argument -- `resolveLyraString(host, key, overrides?, fallback?, ...)`. */
function isResolveLyraStringCallee(callee) {
  return callee?.type === 'Identifier' && callee.name === 'resolveLyraString';
}

/**
 * True for a BARE `localize(...)` identifier call. Shared helper modules take the bound function as
 * a parameter and call it directly rather than through `this` -- e.g. `code-block-shared.ts`'s
 * `codeBlockCopyLabel(localize, justCopied)` returning `localize('copyCode')`. Its key sits at
 * argument 0, exactly like the method form; missing this shape silently drops every message a
 * component resolves through such a helper.
 */
function isLocalizeIdentifierCallee(callee) {
  return callee?.type === 'Identifier' && callee.name === 'localize';
}

/**
 * Collects every literal reachable from a key-argument position, following the one legitimate
 * non-literal shape this repo uses for that position: a ternary of literals, e.g.
 * `this.localize(expanded ? 'jsonCollapseLabel' : 'jsonExpandLabel')` (json-viewer.class.ts).
 */
function collectKeyLiterals(expression, sink) {
  const node = unwrapExpression(expression);
  const value = literalString(node);
  if (value !== undefined) {
    sink.add(value);
    return;
  }
  if (node?.type === 'ConditionalExpression') {
    collectKeyLiterals(node.consequent, sink);
    collectKeyLiterals(node.alternate, sink);
  }
}

/**
 * Strict, call-scoped counterpart of the broad literal walk below: a literal only counts as a
 * reachable catalog key when it is the key argument of an actual
 * `this.localize(...)`/`resolveLyraString(...)` call -- never merely a string literal that
 * textually collides with a catalog key name (a type-union member, an object-literal tag, a Lit
 * `changed.has('propName')` check, ...).
 */
function collectLocalizeCallKeys(program, catalogKeys, found) {
  visitAst(program, (node) => {
    if (node.type !== 'CallExpression') return;
    let keyArgIndex;
    if (isLocalizeMethodCallee(node.callee) || isLocalizeIdentifierCallee(node.callee)) keyArgIndex = 0;
    else if (isResolveLyraStringCallee(node.callee)) keyArgIndex = 1;
    else return;
    const argument = node.arguments?.[keyArgIndex];
    if (!argument) return;
    const keys = new Set();
    collectKeyLiterals(argument, keys);
    for (const key of keys) if (catalogKeys.has(key)) found.add(key);
  });
}

function literalLocalizeCallKeys(program, catalogKeys) {
  const found = new Set();
  collectLocalizeCallKeys(program, catalogKeys, found);
  return found;
}

/** Adds every binding name a parameter pattern introduces (plain, defaulted, rest, destructured). */
function collectParameterNames(pattern, sink) {
  if (!pattern || typeof pattern !== 'object') return;
  switch (pattern.type) {
    case 'Identifier':
      sink.add(pattern.name);
      return;
    case 'AssignmentPattern':
      collectParameterNames(pattern.left, sink);
      return;
    case 'RestElement':
      collectParameterNames(pattern.argument, sink);
      return;
    case 'ArrayPattern':
      for (const element of pattern.elements ?? []) collectParameterNames(element, sink);
      return;
    case 'ObjectPattern':
      for (const property of pattern.properties ?? []) {
        collectParameterNames(property.value ?? property.argument, sink);
      }
      return;
    default:
      return;
  }
}

/**
 * True for the one module whose non-literal `localize` key is pure plumbing rather than a real
 * lookup: `LyraElement.localize(key, ...)` forwards its own `key` parameter into
 * `resolveLyraString(this, key, ...)`. Every component inherits that method, so counting it as a
 * dynamic key would mark EVERY graph dynamic, switch the broad literal walk back on library-wide,
 * and re-admit exactly the incidental literals this narrowing exists to remove.
 *
 * Deliberately just this one file. A component-local forwarder is NOT plumbing -- e.g.
 * `document-compare.class.ts`'s `versionLabel(version, fallbackKey)` takes the key as a parameter,
 * but its real key literals sit at the call sites, so that graph must stay "dynamic" and resolve
 * them (or get the broad walk), or the messages silently vanish and the raw key name renders to
 * the user. A forwarder handed to an imported helper (`kbd.class.ts`'s
 * `parseShortcut(..., (key) => this.localize(key))`) is attributed to that helper instead; see
 * resolveDynamicLocalizeKeys().
 */
function isLocalizeForwarderModule(file) {
  return file.endsWith(path.join('internal', 'lyra-element.ts'));
}

/**
 * True when this module contains at least one `this.localize(...)`/`resolveLyraString(...)` call
 * whose key argument does NOT resolve to literals -- a genuinely dynamic key such as
 * `this.localize(FILE_SIZE_UNIT_KEYS[unit])` (file-icon/file-input/attachment-chip/email-viewer),
 * `this.localize(key)` over a class-file key map (citation-badge), or a key forwarded through a
 * component-local helper (document-compare, kbd). That is the one shape whose key cannot be read
 * off the call expression, so it is what makes the broad literal walk necessary. The sole exemption
 * is the base-class forwarder -- see isLocalizeForwarderModule() above.
 */
function hasDynamicLocalizeKey(program, file) {
  let dynamic = false;
  const exemptForwardedParameters = isLocalizeForwarderModule(file);
  const walk = (node, parameters) => {
    if (dynamic || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child, parameters);
      return;
    }
    let scope = parameters;
    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression'
    ) {
      scope = new Set(parameters);
      for (const parameter of node.params ?? []) collectParameterNames(parameter, scope);
    }
    if (node.type === 'CallExpression') {
      let keyArgIndex;
      if (isLocalizeMethodCallee(node.callee) || isLocalizeIdentifierCallee(node.callee)) keyArgIndex = 0;
      else if (isResolveLyraStringCallee(node.callee)) keyArgIndex = 1;
      if (keyArgIndex !== undefined) {
        const argument = node.arguments?.[keyArgIndex];
        if (argument) {
          const keys = new Set();
          collectKeyLiterals(argument, keys);
          const forwardedParameter =
            exemptForwardedParameters && argument.type === 'Identifier' && scope.has(argument.name);
          if (keys.size === 0 && !forwardedParameter) dynamic = true;
        }
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'start' || key === 'end') continue;
      if (value && typeof value === 'object') walk(value, scope);
    }
  };
  walk(program, new Set());
  return dynamic;
}

function propertyName(property) {
  if (property?.computed) return undefined;
  if (property?.key?.type === 'Identifier') return property.key.name;
  if (property?.key?.type === 'Literal' && typeof property.key.value === 'string') {
    return property.key.value;
  }
  return undefined;
}

function unwrapExpression(node) {
  let current = node;
  while (
    current &&
    [
      'ChainExpression',
      'ParenthesizedExpression',
      'TSAsExpression',
      'TSInstantiationExpression',
      'TSNonNullExpression',
      'TSSatisfiesExpression',
      'TypeCastExpression',
    ].includes(current.type)
  ) {
    current = current.expression;
  }
  return current;
}

function parameterIdentifier(pattern) {
  const current = unwrapExpression(pattern);
  if (current?.type === 'Identifier') return current.name;
  if (current?.type === 'AssignmentPattern') return parameterIdentifier(current.left);
  if (current?.type === 'RestElement') return parameterIdentifier(current.argument);
  return undefined;
}

function isFunctionNode(node) {
  return (
    node?.type === 'ArrowFunctionExpression' ||
    node?.type === 'FunctionDeclaration' ||
    node?.type === 'FunctionExpression'
  );
}

function memberName(member) {
  const property = unwrapExpression(member?.property);
  if (!member?.computed && property?.type === 'Identifier') return property.name;
  return literalString(property);
}

/**
 * Resolves the closed, module-local key maps that feed a dynamic localize() call. This is narrower
 * than the conservative whole-graph literal fallback: it follows identifier initializers, computed
 * object lookups, and named local-function parameters back to their call arguments. It exists so a
 * configured false-positive exclusion cannot later mask a real key added to time-input's segment
 * map or kbd's local callback/map chain.
 */
function dynamicLocalizeCallKeys(program, catalogKeys) {
  return resolveDynamicLocalizeKeys(program, catalogKeys).found;
}

/**
 * The closed-resolution core of {@link dynamicLocalizeCallKeys}. `closed` is true only when every
 * dynamic key argument in the module resolves, through module-local declarations, object maps,
 * private or readonly fields and in-module call arguments, to string literals alone. A key that
 * reaches a call result, a public field, a loop binding or a method parameter leaves the module
 * open, and an open module keeps the conservative whole-graph literal walk.
 *
 * With a `linker` (createModuleLinker()), three cross-module shapes close too, so a key is
 * attributed to the module that actually localizes it:
 * - an imported constant key map (`this.localize(ENGINE_3D_REASON_MESSAGE[reason])`) resolves to
 *   the string literals of its declaration in the exporting module;
 * - a parameter annotated with a closed string-literal union, local or imported
 *   (`(key: Engine3dMessageKey) => this.localize(key)`), resolves to exactly those literals;
 * - a forwarder `(key) => this.localize(key)` handed straight to an imported, non-class runtime
 *   module, either as a `localize` property of an object argument or as an argument whose
 *   parameter in the callee is named `localize`, adds nothing here: the receiving module is in the
 *   same import graph and its own `options.localize(...)`/`localize(...)` calls carry the keys.
 *
 * `request` is the linker's internal entry point: it resolves one export of this module (a value's
 * literals, a type alias's literal union, or a function parameter's name) instead of its calls.
 */
function resolveDynamicLocalizeKeys(program, catalogKeys, file = '', linker = undefined, request = undefined) {
  const exemptForwardedParameters = isLocalizeForwarderModule(file);
  let closed = true;
  const imports = new Map();
  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration' || typeof node.source?.value !== 'string') continue;
    for (const specifier of node.specifiers ?? []) {
      if (specifier.type !== 'ImportSpecifier') continue;
      imports.set(specifier.local.name, {
        source: node.source.value,
        imported: specifier.imported?.name ?? specifier.imported?.value,
        typeOnly: node.importKind === 'type' || specifier.importKind === 'type',
      });
    }
  }
  const importedBinding = (name, { types = false } = {}) => {
    const binding = imports.get(name);
    if (!binding || !linker || (binding.typeOnly && !types)) return undefined;
    const target = linker.target(file, binding.source);
    return target ? { file: target, imported: binding.imported } : undefined;
  };
  const openFields = new Set();
  const parents = new WeakMap();
  const declarations = new Map();
  const fields = new Map();
  const fieldTypes = new Map();
  const typeDeclarations = new Map();
  const calls = new Map();
  const index = (node, parent) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) index(child, parent);
      return;
    }
    if (parent) parents.set(node, parent);
    if ((node.type === 'TSTypeAliasDeclaration' || node.type === 'TSInterfaceDeclaration') && node.id?.type === 'Identifier') {
      typeDeclarations.set(node.id.name, node);
    }
    if (node.type === 'PropertyDefinition' && node.typeAnnotation) {
      const name = propertyName(node) ?? (node.key?.type === 'PrivateIdentifier' ? node.key.name : undefined);
      if (name !== undefined) fieldTypes.set(name, node.typeAnnotation);
    }
    if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && node.init) {
      const values = declarations.get(node.id.name) ?? [];
      values.push(node.init);
      declarations.set(node.id.name, values);
    } else if (node.type === 'PropertyDefinition' && node.value) {
      const name = propertyName(node) ?? (node.key?.type === 'PrivateIdentifier' ? node.key.name : undefined);
      // Only an owned field is closed: a public, decorated or accessor field can be written from outside.
      if (name !== undefined && (node.decorators?.length || (node.key?.type !== 'PrivateIdentifier' &&
        node.accessibility !== 'private' && node.accessibility !== 'protected' && !node.readonly))) openFields.add(name);
      if (name !== undefined) {
        const values = fields.get(name) ?? [];
        values.push(node.value);
        fields.set(name, values);
      }
    } else if (node.type === 'AssignmentExpression') {
      if (node.left?.type === 'Identifier') {
        const values = declarations.get(node.left.name) ?? [];
        values.push(node.right);
        declarations.set(node.left.name, values);
      } else if (
        node.left?.type === 'MemberExpression' &&
        unwrapExpression(node.left.object)?.type === 'ThisExpression'
      ) {
        const name = memberName(node.left);
        if (name !== undefined) {
          const values = fields.get(name) ?? [];
          values.push(node.right);
          fields.set(name, values);
        }
      }
    }
    if (node.type === 'CallExpression') {
      const callee = unwrapExpression(node.callee);
      const calleeName = callee?.type === 'Identifier' ? callee.name
        : callee?.type === 'MemberExpression' && unwrapExpression(callee.object)?.type === 'ThisExpression'
          ? `this.${memberName(callee) ?? unwrapExpression(callee.property)?.name}` : undefined;
      if (calleeName !== undefined) {
        const entries = calls.get(calleeName) ?? [];
        entries.push(node);
        calls.set(calleeName, entries);
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'start' || key === 'end') continue;
      if (value && typeof value === 'object') index(value, node);
    }
  };
  index(program, undefined);

  const containingParameter = (identifier) => {
    let current = parents.get(identifier);
    while (current) {
      if (isFunctionNode(current)) {
        const parameterIndex = (current.params ?? [])
          .findIndex((parameter) => parameterIdentifier(parameter) === identifier.name);
        return parameterIndex >= 0 ? { functionNode: current, parameterIndex } : undefined;
      }
      current = parents.get(current);
    }
    return undefined;
  };
  const functionBindingName = (functionNode) => {
    if (functionNode.id?.type === 'Identifier') return functionNode.id.name;
    const parent = parents.get(functionNode);
    // Only an owned method's callers are all in this module; a public method can be called from outside.
    if (parent?.type === 'MethodDefinition' && parent.value === functionNode && !parent.static &&
      (parent.key?.type === 'PrivateIdentifier' || parent.accessibility === 'private' || parent.accessibility === 'protected')) {
      return `this.${parent.key?.type === 'PrivateIdentifier' ? parent.key.name : propertyName(parent)}`;
    }
    if (
      parent?.type === 'VariableDeclarator' &&
      parent.init === functionNode &&
      parent.id?.type === 'Identifier'
    ) {
      return parent.id.name;
    }
    if (
      parent?.type === 'AssignmentExpression' &&
      parent.right === functionNode &&
      parent.left?.type === 'Identifier'
    ) {
      return parent.left.name;
    }
    return undefined;
  };

  // A module-local type annotation is a compile-time guarantee, so a key read as
  // `this.<field>.<property>` whose declared property type is a closed union of string literals
  // (qr-code's `{ kind: 'error'; key: 'qrCodeMissingLibrary' | 'qrCodeGenerationFailed' }`)
  // resolves to exactly those literals, whoever writes the field.
  const typeNode = (type) => (type?.type === 'TSTypeAnnotation' ? type.typeAnnotation : type);
  const declaredType = (type, depth) => {
    const node = typeNode(type);
    if (node?.type !== 'TSTypeReference' || node.typeName?.type !== 'Identifier' || node.typeArguments) return node;
    const declaration = typeDeclarations.get(node.typeName.name);
    if (!declaration || depth > 8) return undefined;
    return declaration.type === 'TSInterfaceDeclaration' && !declaration.extends?.length
      ? { type: 'TSTypeLiteral', members: declaration.body?.body ?? [] }
      : declaration.type === 'TSTypeAliasDeclaration' && !declaration.typeParameters ? declaredType(declaration.typeAnnotation, depth + 1) : undefined;
  };
  const stringLiteralTypes = (type, depth = 0) => {
    const reference = typeNode(type);
    if (reference?.type === 'TSTypeReference' && reference.typeName?.type === 'Identifier' &&
      !reference.typeArguments && !typeDeclarations.has(reference.typeName.name)) {
      const binding = importedBinding(reference.typeName.name, { types: true });
      return binding ? linker.exported(binding.file, 'type', binding.imported)?.literals : undefined;
    }
    const node = declaredType(type, depth);
    if (node?.type === 'TSLiteralType' && typeof node.literal?.value === 'string') return [node.literal.value];
    if (node?.type !== 'TSUnionType' || depth > 8) return undefined;
    const values = [];
    for (const member of node.types ?? []) {
      const literals = stringLiteralTypes(member, depth + 1);
      if (!literals) return undefined;
      values.push(...literals);
    }
    return values;
  };
  const propertyLiteralTypes = (type, property, depth = 0) => {
    const node = declaredType(type, depth);
    if (!node || depth > 8) return undefined;
    if (node.type === 'TSUnionType') {
      const values = [];
      let matched = false;
      for (const member of node.types ?? []) {
        const literals = propertyLiteralTypes(member, property, depth + 1);
        if (literals === undefined) return undefined;
        if (literals !== null) { matched = true; values.push(...literals); }
      }
      return matched ? values : null;
    }
    if (node.type !== 'TSTypeLiteral') return undefined;
    const signature = (node.members ?? []).find((member) => member.type === 'TSPropertySignature' && propertyName(member) === property);
    // A union branch without the property is unreachable at a type-checked read of it.
    if (!signature) return null;
    return stringLiteralTypes(signature.typeAnnotation, depth + 1);
  };
  const typedMemberKeys = (member) => {
    const property = memberName(member);
    const owner = unwrapExpression(member.object);
    if (property === undefined || owner?.type !== 'MemberExpression' || unwrapExpression(owner.object)?.type !== 'ThisExpression') return undefined;
    const field = memberName(owner) ?? (unwrapExpression(owner.property)?.type === 'PrivateIdentifier' ? unwrapExpression(owner.property).name : undefined);
    const type = field === undefined ? undefined : fieldTypes.get(field);
    const literals = type ? propertyLiteralTypes(type, property) : undefined;
    return literals?.length ? literals : undefined;
  };

  // A parameter annotated with a closed literal union: `(key: Engine3dMessageKey) => ...`.
  const parameterLiteralTypes = ({ functionNode, parameterIndex }) => {
    let parameter = functionNode.params?.[parameterIndex];
    if (parameter?.type === 'AssignmentPattern') parameter = parameter.left;
    const literals = parameter?.typeAnnotation ? stringLiteralTypes(parameter.typeAnnotation) : undefined;
    return literals?.length ? literals : undefined;
  };
  // Adds an imported binding's resolved literals; false when the linker cannot close it.
  const addImportedValueKeys = (name) => {
    const binding = importedBinding(name);
    const resolved = binding ? linker.exported(binding.file, 'value', binding.imported) : undefined;
    if (!resolved) return false;
    for (const key of resolved.found) found.add(key);
    return resolved.closed;
  };
  // An imported runtime callee whose module joins this import graph; a class module owns its own slice.
  const importedCallee = (call) => {
    if (call?.type !== 'CallExpression' && call?.type !== 'NewExpression') return undefined;
    const callee = unwrapExpression(call.callee);
    const binding = callee?.type === 'Identifier' && !declarations.has(callee.name) ? importedBinding(callee.name) : undefined;
    return binding && !binding.file.endsWith('.class.ts') ? binding : undefined;
  };
  // `localize: (key) => this.localize(key)` in an object handed to an imported runtime callee, or
  // `(key, values) => this.localize(key, ...)` passed where the callee -- imported, or a function of
  // this module, whose own `localize(...)` calls are then resolved here -- names its parameter `localize`.
  const isEscapingLocalizeForwarder = ({ functionNode }) => {
    const parent = parents.get(functionNode);
    if (parent?.type === 'Property' && parent.value === functionNode && propertyName(parent) === 'localize') {
      const object = parents.get(parent);
      const call = object?.type === 'ObjectExpression' ? parents.get(object) : undefined;
      return importedCallee(call) !== undefined && call.arguments.includes(object);
    }
    if (parent?.type !== 'CallExpression' && parent?.type !== 'NewExpression') return false;
    const index = parent.arguments.indexOf(functionNode);
    const local = unwrapExpression(parent.callee);
    if (index >= 0 && local?.type === 'Identifier' && !imports.has(local.name)) {
      return functionParameterName(program, local.name, index) === 'localize';
    }
    const callee = importedCallee(parent);
    return index >= 0 && callee !== undefined && linker.exported(callee.file, 'param', callee.imported, index)?.name === 'localize';
  };

  const found = new Set();
  const resolvingValues = new Set();
  const resolvingObjects = new Set();
  const memberValueNodes = (member) => {
    if (unwrapExpression(member.object)?.type === 'ThisExpression') {
      const requested = memberName(member) ??
        (unwrapExpression(member.property)?.type === 'PrivateIdentifier' ? unwrapExpression(member.property).name : undefined);
      if (requested === undefined || openFields.has(requested) || !fields.has(requested)) closed = false;
      return requested === undefined
        ? [...fields.values()].flat()
        : fields.get(requested) ?? [];
    }
    const objectCandidates = objectNodes(member.object);
    if (objectCandidates.length === 0) closed = false;
    const requested = memberName(member);
    const values = [];
    for (const object of objectCandidates) {
      for (const entry of object.properties ?? []) {
        if (entry.type !== 'Property') { closed = false; continue; }
        const name = propertyName(entry);
        if (name === undefined) closed = false;
        if (requested === undefined || name === requested) values.push(entry.value);
      }
    }
    if (values.length === 0) closed = false;
    return values;
  };
  const parameterArguments = (identifier) => {
    const parameter = containingParameter(identifier);
    if (!parameter) return [];
    const binding = functionBindingName(parameter.functionNode);
    const values = binding ? (calls.get(binding) ?? [])
      .map((call) => call.arguments?.[parameter.parameterIndex]) : [];
    // A parameter with no in-module caller, or a caller that omits it, is supplied from outside.
    if (values.length === 0 || values.some((value) => !value || value.type === 'SpreadElement')) closed = false;
    return values.filter(Boolean);
  };
  function objectNodes(expression) {
    const node = unwrapExpression(expression);
    if (!node || resolvingObjects.has(node)) return [];
    resolvingObjects.add(node);
    let objects = [];
    if (node.type === 'ObjectExpression') objects = [node];
    else if (node.type === 'Identifier') {
      for (const value of declarations.get(node.name) ?? []) objects.push(...objectNodes(value));
      for (const value of parameterArguments(node)) objects.push(...objectNodes(value));
    } else if (node.type === 'MemberExpression') {
      for (const value of memberValueNodes(node)) objects.push(...objectNodes(value));
    } else if (node.type === 'ConditionalExpression') {
      objects.push(...objectNodes(node.consequent), ...objectNodes(node.alternate));
    } else if (node.type === 'LogicalExpression') {
      objects.push(...objectNodes(node.left), ...objectNodes(node.right));
    }
    resolvingObjects.delete(node);
    return objects;
  }
  function resolveExpression(expression) {
    const node = unwrapExpression(expression);
    if (!node || resolvingValues.has(node)) return;
    resolvingValues.add(node);
    const literal = literalString(node);
    if (literal !== undefined) {
      if (catalogKeys.has(literal)) found.add(literal);
    } else if (node.type === 'Identifier') {
      const parameter = containingParameter(node);
      const typedParameter = parameter ? parameterLiteralTypes(parameter) : undefined;
      // The type closes a typed parameter; a same-named declaration elsewhere is another binding.
      const declared = typedParameter ? [] : declarations.get(node.name) ?? [];
      for (const value of declared) resolveExpression(value);
      if (typedParameter) {
        for (const key of typedParameter) if (catalogKeys.has(key)) found.add(key);
      } else if (parameter) {
        for (const value of parameterArguments(node)) resolveExpression(value);
      } else if (declared.length === 0 && !addImportedValueKeys(node.name)) {
        // A loop variable, a global or an import the linker cannot close: its values live outside.
        closed = false;
      }
    } else if (node.type === 'MemberExpression') {
      const owner = unwrapExpression(node.object);
      const importedMap = owner?.type === 'Identifier' && !declarations.has(owner.name) &&
        importedBinding(owner.name) !== undefined;
      const typed = importedMap ? undefined : typedMemberKeys(node);
      if (importedMap) {
        // An imported key map: every value of its declaration in the exporting module.
        if (!addImportedValueKeys(owner.name)) closed = false;
      } else if (typed) {
        for (const key of typed) if (catalogKeys.has(key)) found.add(key);
      } else {
        for (const value of memberValueNodes(node)) resolveExpression(value);
      }
    } else if (node.type === 'ConditionalExpression') {
      resolveExpression(node.consequent);
      resolveExpression(node.alternate);
    } else if (node.type === 'LogicalExpression') {
      resolveExpression(node.left);
      resolveExpression(node.right);
    } else if (node.type === 'ArrayExpression') {
      for (const value of node.elements ?? []) resolveExpression(value);
    } else if (node.type === 'ObjectExpression') {
      for (const entry of node.properties ?? []) {
        if (entry.type === 'Property') resolveExpression(entry.value);
        else if (entry.type === 'SpreadElement') resolveExpression(entry.argument);
      }
    } else if (node.type !== 'Literal') {
      // A call result, template with holes, binary concatenation, await and the like.
      closed = false;
    }
    resolvingValues.delete(node);
  }

  if (request) return resolveExportRequest(program, request, {
    declarations,
    typeDeclarations,
    resolveExpression,
    stringLiteralTypes,
    result: () => ({ found, closed }),
    open: () => { closed = false; },
    linker,
    file,
  });

  visitAst(program, (node) => {
    if (node.type !== 'CallExpression') return;
    let keyArgIndex;
    if (isLocalizeMethodCallee(node.callee) || isLocalizeIdentifierCallee(node.callee)) keyArgIndex = 0;
    else if (isResolveLyraStringCallee(node.callee)) keyArgIndex = 1;
    else return;
    const argument = node.arguments?.[keyArgIndex];
    if (!argument) return;
    const literalKeys = new Set();
    collectKeyLiterals(argument, literalKeys);
    if (literalKeys.size > 0) return;
    const key = unwrapExpression(argument);
    const parameter = key?.type === 'Identifier' ? containingParameter(key) : undefined;
    if (parameter && exemptForwardedParameters) return;
    if (parameter && !parameterLiteralTypes(parameter) && isEscapingLocalizeForwarder(parameter)) return;
    resolveExpression(argument);
  });
  return { found, closed };
}

/** One module's export bindings: exported name -> `{ local }` or `{ source, imported }` (re-export). */
function exportBindings(program) {
  const bindings = new Map();
  for (const node of program.body) {
    if (node.type !== 'ExportNamedDeclaration') continue;
    const declaration = node.declaration;
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        if (declarator.id?.type === 'Identifier') bindings.set(declarator.id.name, { local: declarator.id.name });
      }
    } else if (declaration?.id?.type === 'Identifier') {
      bindings.set(declaration.id.name, { local: declaration.id.name });
    }
    for (const specifier of node.specifiers ?? []) {
      const exported = specifier.exported?.name ?? specifier.exported?.value;
      const local = specifier.local?.name ?? specifier.local?.value;
      if (exported === undefined || local === undefined) continue;
      bindings.set(exported, typeof node.source?.value === 'string' ? { source: node.source.value, imported: local } : { local });
    }
  }
  return bindings;
}

/**
 * Answers a linker request against one module: `value` resolves an exported constant's string
 * literals, `type` an exported type alias's closed literal union, `param` the name of an exported
 * function's parameter at `index`. Anything else is reported open/unknown.
 */
function resolveExportRequest(program, request, context) {
  const binding = exportBindings(program).get(request.name);
  if (binding?.source !== undefined) {
    const target = context.linker.target(context.file, binding.source);
    return target ? context.linker.exported(target, request.kind, binding.imported, request.index) : undefined;
  }
  const local = binding?.local;
  if (request.kind === 'value') {
    const values = local === undefined ? [] : context.declarations.get(local) ?? [];
    if (values.length === 0) context.open();
    for (const value of values) context.resolveExpression(value);
    return context.result();
  }
  if (request.kind === 'type') {
    if (local === undefined || !context.typeDeclarations.has(local)) return undefined;
    const literals = context.stringLiteralTypes({ type: 'TSTypeReference', typeName: { type: 'Identifier', name: local } });
    return literals?.length ? { literals } : undefined;
  }
  if (request.kind === 'param' && local !== undefined) {
    const name = functionParameterName(program, local, request.index);
    return name === undefined ? undefined : { name };
  }
  return undefined;
}

/** The name of parameter `index` of a top-level function (declaration or `const` initializer). */
function functionParameterName(program, local, index) {
  for (const node of program.body) {
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node;
    let fn;
    if (declaration?.type === 'FunctionDeclaration' && declaration.id?.name === local) fn = declaration;
    else if (declaration?.type === 'VariableDeclaration') {
      const init = unwrapExpression(declaration.declarations.find((declarator) => declarator.id?.name === local)?.init);
      if (isFunctionNode(init)) fn = init;
    }
    if (fn) return parameterIdentifier(fn.params?.[index]);
  }
  return undefined;
}

/**
 * Lets resolveDynamicLocalizeKeys() follow a relative import into another runtime source module.
 * Requests are memoized per module and export; a request re-entered while it is being answered
 * (an import cycle) is reported unknown, which keeps the requesting module open.
 */
function createModuleLinker(sourceRoot, sourceCache, catalogKeys) {
  const programs = new Map();
  const answers = new Map();
  const program = (file) => {
    if (programs.has(file)) return programs.get(file);
    let parsed = null;
    if (isRuntimeHelper(file, file, sourceRoot)) {
      let source = sourceCache.get(file);
      if (source === undefined) {
        try {
          source = readFileSync(file, 'utf8');
          sourceCache.set(file, source);
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error;
        }
      }
      if (source !== undefined) parsed = cachedProgram(file, withoutGeneratedBlocks(source));
    }
    programs.set(file, parsed);
    return parsed;
  };
  const linker = {
    target(fromFile, specifier) {
      return dependencyCandidates(fromFile, specifier).find((candidate) => program(candidate) !== null);
    },
    exported(file, kind, name, index) {
      // The catalog-wide key union closes nothing: a parameter typed with it can receive any key.
      if (kind === 'type' && file.endsWith(path.join('internal', 'localization-types.ts'))) return undefined;
      const key = [kind, file, name, index ?? ''].join('\0');
      if (answers.has(key)) return answers.get(key);
      answers.set(key, undefined);
      const parsed = program(file);
      const answer = parsed ? resolveDynamicLocalizeKeys(parsed, catalogKeys, file, linker, { kind, name, index }) : undefined;
      answers.set(key, answer);
      return answer;
    },
  };
  return linker;
}

/**
 * Reads a top-level `const <name>: ... = { ... }` object literal into `Map<key, rawSourceText>`,
 * in source order, preserving each value's exact source text (never re-serialized) so a caller that
 * relocates entries between files -- `generate-translation-slices.mjs` moving a locale's messages
 * into per-family slices -- reproduces byte-identical values. `name` defaults to `DEFAULT_STRINGS`
 * for the original English-catalog caller; translation catalogs pass their own `strings` (or
 * per-slice) identifier.
 */
export function catalogEntries(source, file = 'localization.ts', name = 'DEFAULT_STRINGS') {
  const program = parseProgram(file, source);
  let object;
  visitAst(program, (node) => {
    if (object || node.type !== 'VariableDeclarator' || node.id?.type !== 'Identifier' || node.id.name !== name) return;
    let initializer = unwrapExpression(node.init);
    if (initializer?.type === 'CallExpression' && initializer.callee?.type === 'MemberExpression' &&
        !initializer.callee.computed && initializer.callee.object?.name === 'Object' &&
        initializer.callee.property?.name === 'freeze' && initializer.arguments.length === 1) {
      initializer = unwrapExpression(initializer.arguments[0]);
    }
    if (initializer?.type === 'ObjectExpression') object = initializer;
  });
  if (!object) throw new Error(`${file} does not declare ${name} as an object literal`);
  const entries = new Map();
  for (const property of object.properties) {
    if (property.type !== 'Property') continue;
    const key = propertyName(property);
    if (!key) throw new Error(`${file}: ${name} contains an unsupported computed key`);
    if (!/^[$A-Z_a-z][$\w]*$/.test(key)) {
      throw new Error(`${file}: default-string key ${JSON.stringify(key)} is not an identifier`);
    }
    if (entries.has(key)) throw new Error(`${file}: duplicate ${name} key ${key}`);
    entries.set(key, source.slice(property.value.start, property.value.end));
  }
  return entries;
}

function isSharedClassSource(file, program) {
  return file.endsWith('-shared.ts') && program.body.some((node) =>
    node.type === 'ExportNamedDeclaration' &&
    node.declaration?.type === 'ClassDeclaration' &&
    /^Lyra[A-Z]/.test(node.declaration.id?.name ?? ''),
  );
}

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(fullPath);
    if (entry.isFile() && entry.name.endsWith('.class.ts')) return [fullPath];
    if (entry.isFile() && entry.name.endsWith('-shared.ts')) {
      const program = parseProgram(fullPath, await readFile(fullPath, 'utf8'));
      if (isSharedClassSource(fullPath, program)) return [fullPath];
    }
    return [];
  }));
  return nested.flat();
}

function defaultImportDeclarations(source, file) {
  if (!source.includes('default-strings')) return [];
  return parseProgram(file, source).body.filter((node) =>
    node.type === 'ImportDeclaration' &&
    /(?:^|\/)default-strings(?:\.generated|\/[^/]+\.generated)\.js$/.test(node.source.value),
  );
}

function defaultImportKey(specifier, file) {
  const name = specifier.imported?.name;
  if (specifier.type !== 'ImportSpecifier' || !name?.startsWith('LYRA_DEFAULT_')) {
    throw new Error(`${file}: default-string imports must name LYRA_DEFAULT_ constants`);
  }
  return name.slice('LYRA_DEFAULT_'.length);
}

/** Standalone helpers own fallback imports too; tests are rewritten but do not own catalog keys. */
async function defaultImportConsumers(directory, classFiles) {
  const consumers = new Map();
  async function scan(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await scan(file);
      else if (entry.isFile() && file.endsWith('.ts') && !file.endsWith('.generated.ts') && !classFiles.has(file)) {
        const source = await readFile(file, 'utf8');
        const imports = defaultImportDeclarations(source, file);
        if (imports.length) consumers.set(file, { source, imports });
      }
    }
  }
  await scan(directory);
  return new Map([...consumers].sort(([a], [b]) => compareCodeUnits(a, b)));
}

function rewriteDefaultImports(source, file, imports, keyFiles) {
  for (const declaration of [...imports].reverse()) {
    const grouped = new Map();
    for (const specifier of declaration.specifiers) {
      const key = defaultImportKey(specifier, file);
      const target = keyFiles.get(key);
      if (!target) throw new Error(`${file}: default-string import ${key} has no runtime catalog owner`);
      const names = grouped.get(target) ?? [];
      names.push(source.slice(specifier.start, specifier.end));
      grouped.set(target, names);
    }
    const replacement = [...grouped].sort(([a], [b]) => compareCodeUnits(a, b)).map(([target, names]) =>
      `import ${declaration.importKind === 'type' ? 'type ' : ''}{ ${names.join(', ')} } from '${relativeImport(file, target)}';`,
    ).join('\n');
    source = source.slice(0, declaration.start) + replacement + source.slice(declaration.end);
  }
  return source;
}

function runtimeImports(program) {
  const imports = [];
  for (const node of program.body) {
    if (typeof node.source?.value !== 'string') continue;
    if (node.type === 'ImportDeclaration') {
      if (node.importKind === 'type') continue;
      if (
        node.specifiers.length > 0 &&
        node.specifiers.every(
          (specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind === 'type',
        )
      ) continue;
      imports.push(node.source.value);
      continue;
    }
    if (node.type === 'ExportNamedDeclaration') {
      if (node.exportKind === 'type') continue;
      if (
        node.specifiers.length > 0 &&
        node.specifiers.every(
          (specifier) => specifier.type === 'ExportSpecifier' && specifier.exportKind === 'type',
        )
      ) continue;
      imports.push(node.source.value);
      continue;
    }
    if (node.type === 'ExportAllDeclaration' && node.exportKind !== 'type') {
      imports.push(node.source.value);
    }
  }
  return imports;
}

/**
 * Same-directory helpers a module loads lazily with a literal `import('./helper.js')`. A split-off
 * helper still localizes through its host, so its keys belong to the host's slice. Only a sibling
 * helper is followed: a lazy class or registration module owns its own slice, and any wider dynamic
 * import stays outside this component's graph.
 */
function siblingDynamicImports(program) {
  const found = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    const source = node.type === 'ImportExpression' ? node.source : undefined;
    if (
      source?.type === 'Literal' &&
      typeof source.value === 'string' &&
      /^\.\/[^/]+\.js$/.test(source.value) &&
      !source.value.endsWith('.class.js') &&
      !source.value.startsWith('./lr-')
    ) {
      found.push(source.value);
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'start' || key === 'end') continue;
      if (value && typeof value === 'object') walk(value);
    }
  };
  walk(program);
  return found;
}

function dependencyCandidates(file, specifier) {
  if (!specifier.startsWith('.')) return [];
  const absolute = path.resolve(path.dirname(file), specifier);
  if (specifier.endsWith('.js')) return [absolute.slice(0, -3) + '.ts'];
  if (specifier.endsWith('.ts')) return [absolute];
  if (path.extname(specifier)) return [];
  return [`${absolute}.ts`, path.join(absolute, 'index.ts')];
}

function isRuntimeHelper(rootFile, candidate, sourceRoot) {
  const relative = path.relative(sourceRoot, candidate);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return false;
  if (
    candidate.endsWith('.test.ts') ||
    candidate.endsWith('.stories.ts') ||
    candidate.endsWith('.styles.ts') ||
    candidate.endsWith('default-strings.generated.ts') ||
    relative.startsWith(path.join('internal', 'default-strings') + path.sep) ||
    candidate.endsWith(path.join('internal', 'localization.ts')) ||
    candidate.endsWith(path.join('internal', 'localization-runtime.ts'))
  ) {
    return false;
  }
  return true;
}

/**
 * Collect catalog keys that can reach one component class through its authored runtime import
 * graph. Class, story, test and style imports are deliberate graph boundaries: another class owns
 * its own slice, while non-runtime sources must never pull messages into a component bundle.
 *
 * Key collection is call-scoped (collectLocalizeCallKeys()) for the root class file AND for helper
 * modules -- a literal that merely textually collides with a catalog key name never counts. The one
 * exception is the shape that genuinely hides its key from the call expression: a dynamic argument
 * such as `this.localize(FILE_SIZE_UNIT_KEYS[unit])` or `this.localize(key)`. A dynamic call whose
 * key resolves entirely to literals declared in its own module (resolveDynamicLocalizeKeys()) adds
 * exactly those keys. When (and only when) some module in this graph contains a dynamic call that
 * stays open -- its key reaches an import, a call result, a public field or a method parameter --
 * EVERY scanned module in the graph, the root class file included, falls back to the broad literal
 * walk, so the key map feeding that call is picked up wherever it happens to live. Restricting that
 * fallback to helper modules is not enough: the map is just as often a module-level constant in the
 * class file itself.
 *
 * Without that condition every helper in the graph leaked its incidental literals: `internal/a11y.ts`
 * re-exports `accessibility-visibility.ts`, whose `visibility === 'collapse'`,
 * `localName !== 'details'` and `hasAttribute('open')` checks made `collapse`/`details`/`open` look
 * like reachable message keys for every component that touches a11y helpers -- e.g.
 * `lr-typing-indicator`, which only ever localizes `thinking`.
 *
 * Exported so `generate-registration-graph.mjs` can reuse this exact per-class reachability walk
 * (rather than a second ad-hoc scan) to derive each registration entry's `localeKeys`.
 */
export async function reachableCatalogKeys(rootFile, catalogKeys, sourceRoot, sourceCache) {
  const found = new Set();
  const visited = new Set();
  // Phase 1: walk the graph once, parsing each reachable module and recording whether any of them
  // needs the broad walk. Parsed programs are kept so phase 2 never re-parses.
  const programs = [];
  const linker = createModuleLinker(sourceRoot, sourceCache, catalogKeys);
  let graphHasDynamicKey = false;
  const visitFile = async (file) => {
    if (visited.has(file) || !isRuntimeHelper(rootFile, file, sourceRoot)) return;
    visited.add(file);
    let source;
    try {
      source = sourceCache.get(file) ?? await readFile(file, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
    sourceCache.set(file, source);
    const clean = withoutGeneratedBlocks(source);
    const scan = scanModule(file, clean);
    const { program } = scan;
    scan.dynamic ??= hasDynamicLocalizeKey(program, file);
    scan.imports ??= [...runtimeImports(program), ...siblingDynamicImports(program)];
    const dynamic = scan.dynamic;
    // A dynamic key that resolves entirely to literals (module-local or through linked imports)
    // needs no whole-graph walk.
    const resolved = dynamic ? resolveDynamicLocalizeKeys(program, catalogKeys, file, linker) : undefined;
    programs.push({ file, program, scan, dynamicKeys: resolved?.found });
    if (resolved && !resolved.closed) graphHasDynamicKey = true;
    for (const specifier of scan.imports) {
      for (const candidate of dependencyCandidates(file, specifier)) {
        await visitFile(candidate);
      }
    }
  };
  await visitFile(rootFile);

  // Phase 2: collect keys, now that we know whether the broad walk is warranted at all.
  //
  // A nested class file contributes nothing either way: it may be traversed because it re-exports a
  // runtime key map (attachment-chip.class.ts does this for file-size units), but its own message
  // literals belong to its own generated slice, never to this one.
  for (const { file, program, scan, dynamicKeys } of programs) {
    if (file !== rootFile && (file.endsWith('.class.ts') || isSharedClassSource(file, program))) continue;
    const facts = catalogFacts(scan, catalogKeys);
    if (graphHasDynamicKey) {
      // The broad walk covers the ROOT class file too, not just helpers: a key map feeding a
      // dynamic call frequently lives in the class file itself (lr-citation-badge's
      // `STATUS_MESSAGE_KEY` -> `this.localize(key)`), and skipping the root there silently drops
      // every one of those messages, which surfaces as the raw key name rendering in the UI.
      if (!facts.broad) {
        facts.broad = new Set();
        visitAst(program, (node) => {
          const value = literalString(node);
          if (value !== undefined && catalogKeys.has(value)) facts.broad.add(value);
        });
      }
      for (const key of facts.broad) found.add(key);
    } else {
      facts.literal ??= literalLocalizeCallKeys(program, catalogKeys);
      for (const key of facts.literal) found.add(key);
      for (const key of dynamicKeys ?? []) found.add(key);
    }
  }
  return [...found].sort();
}

const GENERATED_IMPORT_LINE =
  /^import (?:type \{ LyraLocaleStrings \}|\{ LYRA_DEFAULT_\w+(?:, LYRA_DEFAULT_\w+)* \}) from '[^']+';$/u;

const GENERATED_CLASS_LINE =
  /^(?:\/\*\* @internal \*\/|protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = \{|\.\.\.super\.defaultStrings,|(\w+): LYRA_DEFAULT_\1,|\};)$/u;

/** Each START needs exactly one END before the next START, or the lazy match spans authored code. */
function assertBalancedMarkers(source, start, end) {
  const lines = source.split('\n').map((line) => line.trimEnd());
  let open = false;
  for (const line of lines) {
    if (line === start) {
      if (open) throw new Error(`"${start.trim()}" repeats before its "${end.trim()}" marker`);
      open = true;
    } else if (line === end) {
      if (!open) throw new Error(`"${end.trim()}" has no preceding "${start.trim()}" marker`);
      open = false;
    }
  }
  if (open) throw new Error(`"${start.trim()}" has no matching "${end.trim()}" marker`);
}

/** The replaced block is regenerated wholesale, so any line the generator does not emit fails closed. */
function assertOnlyGeneratedLines(block, start, end, generatedLine, label) {
  const authored = block
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && line !== start.trim() && line !== end.trim())
    .find((line) => !generatedLine.test(line));
  if (authored !== undefined) {
    throw new Error(
      `authored code inside the generated default-string ${label} block would be discarded; ` +
        `move it outside "${start.trim()}": ${authored}`,
    );
  }
}

function withoutGeneratedBlocks(source) {
  assertBalancedMarkers(source, IMPORT_START, IMPORT_END);
  assertBalancedMarkers(source, CLASS_START, CLASS_END);
  const importPattern = new RegExp(
    `\\n?${IMPORT_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?` +
      `${IMPORT_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`,
    'g',
  );
  const classPattern = new RegExp(
    `\\n?${CLASS_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?` +
      `${CLASS_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`,
    'g',
  );
  // A class block at the opening brace owns its separator; a displaced block after an authored
  // member must leave one newline or removing it joins that member to the next one.
  // The import block is replaced wholesale, so an authored import or re-export placed between its
  // markers would vanish on the next run; refuse it instead of dropping it.
  const withoutImports = source.replace(importPattern, (block) => {
    assertOnlyGeneratedLines(block, IMPORT_START, IMPORT_END, GENERATED_IMPORT_LINE, 'import');
    return '';
  });
  return withoutImports.replace(classPattern, (block, offset) => {
    assertOnlyGeneratedLines(block, CLASS_START, CLASS_END, GENERATED_CLASS_LINE, 'class');
    const previous = withoutImports[offset - 1];
    return previous === '{' || previous === '\n' || previous === undefined ? '' : '\n';
  });
}

function constantName(key) {
  return `LYRA_DEFAULT_${key}`;
}

function relativeImport(fromFile, generatedFile) {
  let specifier = path.relative(path.dirname(fromFile), generatedFile).replaceAll(path.sep, '/');
  if (!specifier.startsWith('.')) specifier = `./${specifier}`;
  return specifier.replace(/\.ts$/, '.js');
}

function packageRelativePath(packageDir, file) {
  return path.relative(packageDir, file).split(path.sep).join('/');
}

function validateConfiguredExclusions(config, catalogKeys, classFiles) {
  const configuredPaths = Object.keys(config);
  const sortedPaths = [...configuredPaths].sort();
  if (configuredPaths.join('\0') !== sortedPaths.join('\0')) {
    throw new Error('Default-string slice exclusion paths must be sorted.');
  }
  for (const file of configuredPaths) {
    if (!classFiles.has(file)) {
      throw new Error(`${file}: default-string slice exclusion target is not a discovered class file`);
    }
    const keys = config[file];
    if (!Array.isArray(keys) || keys.length === 0) {
      throw new Error(`${file}: default-string slice exclusions must be a non-empty array`);
    }
    const sortedKeys = [...new Set(keys)].sort();
    if (keys.join('\0') !== sortedKeys.join('\0')) {
      throw new Error(`${file}: default-string slice exclusions must be sorted and unique`);
    }
    for (const key of keys) {
      if (!catalogKeys.has(key)) {
        throw new Error(`${file}: excluded default-string key ${key} has no DEFAULT_STRINGS entry`);
      }
    }
  }
}

/**
 * Exported so `generate-registration-graph.mjs` can apply the same configured, validated
 * exclusions when deriving `localeKeys`, rather than shipping the more conservative raw
 * `reachableCatalogKeys()` result -- which would over-report for the handful of classes
 * `DEFAULT_STRING_SLICE_EXCLUSIONS` narrows (their real `defaultStrings` slice ships fewer keys
 * than their whole-graph literal walk conservatively finds).
 */
export function applyConfiguredExclusions({
  packageDir,
  file,
  source,
  keys,
  catalogKeys,
  exclusions,
}) {
  const relativeFile = packageRelativePath(packageDir, file);
  const excludedKeys = exclusions[relativeFile] ?? [];
  if (excludedKeys.length === 0) return keys;
  const discovered = new Set(keys);
  const program = parseProgram(file, withoutGeneratedBlocks(source));
  const direct = literalLocalizeCallKeys(program, catalogKeys);
  const dynamic = dynamicLocalizeCallKeys(program, catalogKeys);
  for (const key of excludedKeys) {
    if (!discovered.has(key)) {
      throw new Error(
        `${relativeFile}: excluded default-string key ${key} is no longer discovered; ` +
          'remove the stale exclusion',
      );
    }
    if (direct.has(key)) {
      throw new Error(
        `${relativeFile}: excluded default-string key ${key} is now used by a literal ` +
          'localize()/resolveLyraString() call',
      );
    }
    if (dynamic.has(key)) {
      throw new Error(
        `${relativeFile}: excluded default-string key ${key} is now used by a dynamic ` +
          'localize() flow',
      );
    }
  }
  const excluded = new Set(excludedKeys);
  return keys.filter((key) => !excluded.has(key));
}

export function rewriteClassSource(source, file, generatedFile, keys, keyFiles = new Map()) {
  const clean = withoutGeneratedBlocks(source);
  if (keys.length === 0) return clean;
  const program = parseProgram(file, clean);
  const exportedClassNames = new Set(
    program.body
      .filter((node) => node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'ClassDeclaration')
      .map((node) => node.declaration.id?.name)
      .filter(Boolean),
  );
  const classes = [];
  visitAst(program, (node) => {
    if (node.type !== 'ClassDeclaration' || !/^Lyra[A-Z]/.test(node.id?.name ?? '')) return;
    const classKeys = [...new Set(
      literalLocalizeCalls(clean.slice(node.start, node.end), file)
        .map(({ key }) => key),
    )].sort();
    classes.push({ node, keys: classKeys });
  });
  let classifiedKeys = [...new Set(classes.flatMap((entry) => entry.keys))].sort();
  const unclassifiedKeys = keys.filter((key) => !classifiedKeys.includes(key));
  if (unclassifiedKeys.length > 0) {
    const exported = classes.filter(({ node }) => exportedClassNames.has(node.id?.name));
    const target = exported.length === 1 ? exported[0] : classes.length === 1 ? classes[0] : undefined;
    if (target) target.keys = [...new Set([...target.keys, ...unclassifiedKeys])].sort();
  }
  classifiedKeys = [...new Set(classes.flatMap((entry) => entry.keys))].sort();
  const localizedClasses = classes.filter((entry) => entry.keys.length > 0);
  if (localizedClasses.length === 0 || classifiedKeys.join('\0') !== keys.join('\0')) {
    throw new Error(
      `${file}: could not assign every literal localize key to a Lyra class ` +
        `(file=${keys.join(',')}; classes=${classifiedKeys.join(',')})`,
    );
  }
  const imports = new Map();
  for (const key of keys) {
    const target = keyFiles.get(key) ?? generatedFile;
    const names = imports.get(target) ?? [];
    names.push(constantName(key));
    imports.set(target, names);
  }
  const importBlock =
    `${IMPORT_START}\n` +
    `import type { LyraLocaleStrings } from '${relativeImport(file, generatedFile).replace(/default-strings\.generated\.js$/, 'localization.js')}';\n` +
    [...imports].sort(([a], [b]) => compareCodeUnits(a, b)).map(([target, names]) =>
      `import { ${names.join(', ')} } from '${relativeImport(file, target)}';\n`).join('') +
    `${IMPORT_END}\n`;
  const lastImportEnd = program.body
    .filter((node) => node.type === 'ImportDeclaration')
    .at(-1)?.end ?? 0;
  let withImport = clean.slice(0, lastImportEnd) +
    `${lastImportEnd === 0 ? '' : '\n'}${importBlock}` + clean.slice(lastImportEnd);
  // The import insertion precedes the class and shifts its original body offset by exactly this
  // many characters. Insert into the freshly shifted source without reparsing or touching any
  // unrelated class text.
  const importDelta = withImport.length - clean.length;
  for (const entry of localizedClasses.sort((a, b) => b.node.body.start - a.node.body.start)) {
    const ownDefaults = entry.keys
      .map((key) => `    ${key}: ${constantName(key)},`)
      .join('\n');
    const classBlock =
      `\n${CLASS_START}\n` +
      `  /** @internal */\n` +
      `  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {\n` +
      `    ...super.defaultStrings,\n${ownDefaults}\n` +
      `  };\n${CLASS_END}\n`;
    const bodyStart = entry.node.body.start + importDelta;
    withImport = withImport.slice(0, bodyStart + 1) + classBlock + withImport.slice(bodyStart + 1);
  }
  return withImport;
}

function generatedCatalogSource(entries, usedKeys) {
  const lines = [
    '// GENERATED by scripts/generate-default-string-slices.mjs -- do not edit by hand.',
    "import type { LyraMessage } from '../localization.js';",
    '',
  ];
  for (const key of usedKeys) {
    lines.push(`export const ${constantName(key)}: LyraMessage = ${entries.get(key)};`);
  }
  lines.push('');
  return lines.join('\n');
}

async function readOptionalFile(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function assertSourceSnapshotUnchanged(packageDir, file, snapshot) {
  if (await readOptionalFile(file) === snapshot) return;
  throw new Error(
    `${packageRelativePath(packageDir, file)} changed while default-string slices were being ` +
      'generated; refusing to overwrite it',
  );
}

// One reachability walk per process, reused only while every source it read is unchanged on disk.
const reachabilityMemo = new Map();

async function sourcesUnchanged(sourceCache) {
  const current = await Promise.all([...sourceCache.keys()].map((file) => readOptionalFile(file)));
  return [...sourceCache.values()].every((source, index) => current[index] === source);
}

async function classKeyReachability({ packageDir, exclusions }) {
  const catalogFile = path.join(packageDir, 'src', 'internal', 'localization.ts');
  const catalogSource = await readFile(catalogFile, 'utf8');
  const componentsDir = path.join(packageDir, 'src', 'components');
  const files = (await sourceFiles(componentsDir)).sort();
  const helperConsumers = await defaultImportConsumers(path.join(packageDir, 'src'), new Set(files));
  const memoKey = path.resolve(packageDir);
  const cached = reachabilityMemo.get(memoKey);
  if (
    cached &&
    cached.exclusions === exclusions &&
    cached.result.catalogSource === catalogSource &&
    cached.result.files.join('\0') === files.join('\0') &&
    [...cached.result.helperConsumers.keys()].join('\0') === [...helperConsumers.keys()].join('\0') &&
    await sourcesUnchanged(cached.result.sourceCache)
  ) {
    return cached.result;
  }
  const entries = catalogEntries(catalogSource, catalogFile);
  const catalogKeys = new Set(entries.keys());
  validateConfiguredExclusions(
    exclusions,
    catalogKeys,
    new Set(files.map((file) => packageRelativePath(packageDir, file))),
  );
  const sourceRoot = path.join(packageDir, 'src');
  const sourceCache = new Map([...helperConsumers].map(([file, consumer]) => [file, consumer.source]));
  const keysByFile = new Map();
  for (const file of files) {
    let source = sourceCache.get(file);
    if (source === undefined) {
      source = await readFile(file, 'utf8');
      sourceCache.set(file, source);
    }
    const discoveredKeys = await reachableCatalogKeys(file, catalogKeys, sourceRoot, sourceCache);
    keysByFile.set(file, applyConfiguredExclusions({
      packageDir,
      file,
      source,
      keys: discoveredKeys,
      catalogKeys,
      exclusions,
    }));
  }
  const companionMessages = [];
  for (const { family, standalone, file, messages } of await readCompanionLocalization(packageDir, sourceCache)) {
    if (standalone) continue;
    for (const [key, value] of messages) {
      if (entries.get(key) !== value) throw new Error(`${file}: companion message ${key} must match its DEFAULT_STRINGS entry`);
    }
    companionMessages.push({ family, keys: [...messages.keys()] });
  }
  const result = { catalogFile, catalogSource, entries, catalogKeys, componentsDir, files, sourceCache, keysByFile, helperConsumers, companionMessages };
  reachabilityMemo.set(memoKey, { exclusions, result });
  return result;
}

/** Read companion English source tables. Standalone tables only participate in translation tooling. */
export async function readCompanionLocalization(packageDir, sourceCache = new Map()) {
  const companionFile = path.join(packageDir, 'scripts/fixtures/companion-localization.json');
  const companionSource = await readOptionalFile(companionFile);
  sourceCache.set(companionFile, companionSource);
  if (companionSource === undefined) return [];
  const definitions = JSON.parse(companionSource);
  if (!Array.isArray(definitions)) throw new Error('Companion localization declarations must be an array');
  return Promise.all(definitions.map(async (definition) => {
    if (!definition || typeof definition.source !== 'string' || !/^[a-z][a-z-]*$/.test(definition.family ?? '') ||
        !/^[$A-Z_a-z][$\w]*$/.test(definition.export ?? '') ||
        (definition.standalone !== undefined && typeof definition.standalone !== 'boolean')) {
      throw new Error('Invalid companion localization declaration');
    }
    const file = path.resolve(packageDir, definition.source);
    const source = await readFile(file, 'utf8');
    sourceCache.set(file, source);
    const messages = catalogEntries(source, file, definition.export);
    if (messages.size === 0) throw new Error(`${file}: companion message table must not be empty`);
    return { family: definition.family, standalone: definition.standalone === true, file, messages };
  }));
}

/** Extend the core translation routing index and English source with standalone companion slices. */
export async function translationFamilyIndex(packageDir, exclusions) {
  const { keyToFamilies, familyToKeys, catalogKeys } = await computeFamilyKeyIndex(
    exclusions === undefined ? { packageDir } : { packageDir, exclusions },
  );
  const file = path.join(packageDir, 'src/internal/localization.ts');
  const english = catalogEntries(await readFile(file, 'utf8'), file);
  const standaloneFamilies = new Map();
  for (const { family, standalone, messages } of await readCompanionLocalization(packageDir)) {
    if (!standalone) continue;
    if (family === 'shared' || familyToKeys.has(family)) throw new Error(`Duplicate standalone localization family ${family}`);
    const keys = new Set();
    for (const [key, text] of messages) {
      if (catalogKeys.has(key) || english.has(key)) throw new Error(`Duplicate standalone localization key ${key}`);
      keys.add(key);
      keyToFamilies.set(key, new Set([family]));
      english.set(key, text);
    }
    familyToKeys.set(family, keys);
    standaloneFamilies.set(family, keys);
  }
  return { keyToFamilies, familyToKeys, english, standaloneFamilies };
}

/**
 * Aggregates the SAME per-class-file key-reachability walk `generateDefaultStringSlices()` uses
 * (`sourceFiles()` + `reachableCatalogKeys()` + `applyConfiguredExclusions()`, over the same
 * `DEFAULT_STRINGS` catalog), plus authored fallback imports in standalone helpers, by component FAMILY -- the directory segment directly under
 * `src/components/` (`src/components/forms/button/button.class.ts` -> `forms`) -- instead of by
 * class. This is deliberately not a re-derivation: `generate-translation-slices.mjs` imports this
 * function rather than re-walking the component tree, so a key's family assignment can never drift
 * from the per-component reachability data `check-localization-slices.mjs` already proves correct.
 *
 * Returns both directions: `familyToKeys` (what a per-family translation slice must contain) and
 * `keyToFamilies` (used to route a key reachable from more than one family into the cross-cutting
 * `shared` slice instead of duplicating it into every family that touches it).
 */
export async function computeFamilyKeyIndex({
  packageDir = defaultPackageDir,
  exclusions = DEFAULT_STRING_SLICE_EXCLUSIONS,
} = {}) {
  return familyKeyIndex(await classKeyReachability({ packageDir, exclusions }), packageDir);
}

function familyKeyIndex({ catalogKeys, files, keysByFile, helperConsumers, companionMessages }, packageDir, includeCompanions = true) {
  const familyToKeys = new Map();
  const keyToFamilies = new Map();
  for (const file of files) {
    const keys = keysByFile.get(file);
    const relative = packageRelativePath(packageDir, file);
    const family = relative.split('/')[2];
    if (!family) throw new Error(`${relative}: could not determine component family`);
    const familyKeys = familyToKeys.get(family) ?? new Set();
    for (const key of keys) {
      familyKeys.add(key);
      const families = keyToFamilies.get(key) ?? new Set();
      families.add(family);
      keyToFamilies.set(key, families);
    }
    familyToKeys.set(family, familyKeys);
  }
  for (const [file, { imports }] of helperConsumers) {
    if (file.endsWith('.test.ts') || file.endsWith('.stories.ts')) continue;
    const relative = packageRelativePath(packageDir, file);
    const family = relative.startsWith('src/components/') ? relative.split('/')[2] : 'shared';
    for (const declaration of imports) {
      if (declaration.importKind === 'type') continue;
      for (const specifier of declaration.specifiers) {
        if (specifier.importKind === 'type') continue;
        const key = defaultImportKey(specifier, file);
        if (!catalogKeys.has(key)) throw new Error(`${relative}: default-string import ${key} has no DEFAULT_STRINGS entry`);
        const owners = keyToFamilies.get(key) ?? new Set();
        owners.add(family);
        keyToFamilies.set(key, owners);
        if (family !== 'shared') {
          const familyKeys = familyToKeys.get(family) ?? new Set();
          familyKeys.add(key);
          familyToKeys.set(family, familyKeys);
        }
      }
    }
  }
  for (const { family, keys } of includeCompanions ? companionMessages : []) {
    const familyKeys = familyToKeys.get(family);
    if (!familyKeys) throw new Error(`Unknown companion localization family: ${family}`);
    for (const key of keys) {
      familyKeys.add(key);
      const owners = keyToFamilies.get(key) ?? new Set();
      owners.add(family);
      keyToFamilies.set(key, owners);
    }
  }
  return { familyToKeys, keyToFamilies, catalogKeys };
}

export async function generateDefaultStringSlices({
  packageDir = defaultPackageDir,
  write = false,
  exclusions = DEFAULT_STRING_SLICE_EXCLUSIONS,
  beforeWrite,
} = {}) {
  const generatedFile = path.join(packageDir, 'src', 'internal', 'default-strings.generated.ts');
  const generatedDir = path.join(packageDir, 'src', 'internal', 'default-strings');
  const reachability = await classKeyReachability({ packageDir, exclusions });
  const {
    catalogFile,
    catalogSource,
    entries,
    componentsDir,
    files,
    sourceCache,
    keysByFile,
    helperConsumers,
  } = reachability;
  const { keyToFamilies } = familyKeyIndex(reachability, packageDir);
  // Companion messages belong in translated catalogs, but their English defaults ship with the
  // companion. Only UI consumers need exports from the UI's physical default-string modules.
  const { keyToFamilies: coreKeyToFamilies } = familyKeyIndex(reachability, packageDir, false);
  const keyFiles = new Map();
  const keysByModule = new Map();
  for (const [key, families] of coreKeyToFamilies) {
    const family = families.size > 1 ? 'shared' : [...families][0];
    const file = path.join(generatedDir, `${family}.generated.ts`);
    keyFiles.set(key, file);
    const keys = keysByModule.get(file) ?? [];
    keys.push(key);
    keysByModule.set(file, keys);
  }
  const rewrites = [];
  const allUsedKeys = new Set(keyToFamilies.keys());
  for (const file of files) {
    const source = sourceCache.get(file);
    const keys = keysByFile.get(file);
    for (const key of keys) {
      if (!entries.has(key)) throw new Error(`${file}: localize key ${key} has no DEFAULT_STRINGS entry`);
      allUsedKeys.add(key);
    }
    const expected = rewriteClassSource(source, file, generatedFile, keys, keyFiles);
    if (expected !== source) rewrites.push({ file, source: expected });
  }
  const rewrittenClassFileCount = rewrites.length;
  for (const [file, { source, imports }] of helperConsumers) {
    const expected = rewriteDefaultImports(source, file, imports, keyFiles);
    if (expected !== source) rewrites.push({ file, source: expected });
  }
  const usedKeys = [...allUsedKeys].sort();
  const unusedKeys = [...entries.keys()].filter((key) => !allUsedKeys.has(key)).sort();
  const outputs = new Map([...keysByModule].sort(([a], [b]) => compareCodeUnits(a, b))
    .map(([file, keys]) => [file, generatedCatalogSource(entries, keys.sort())]));
  const generatedFiles = async () => {
    try {
      return (await readdir(generatedDir)).filter((name) => name.endsWith('.generated.ts'))
        .map((name) => path.join(generatedDir, name)).sort();
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
  };
  const existingFiles = await generatedFiles();
  const snapshots = new Map(await Promise.all([...new Set([generatedFile, ...existingFiles, ...outputs.keys()])]
    .map(async (file) => [file, await readOptionalFile(file)])));
  const obsolete = [...snapshots].filter(([file, source]) => source !== undefined && !outputs.has(file)).map(([file]) => file);
  const changedOutputs = [...outputs].filter(([file, source]) => snapshots.get(file) !== source);
  const generatedChanged = obsolete.length > 0 || changedOutputs.length > 0;
  if (write && (rewrites.length > 0 || generatedChanged)) {
    await beforeWrite?.();
    const currentFiles = (await sourceFiles(componentsDir)).sort();
    if (currentFiles.join('\0') !== files.join('\0')) {
      throw new Error(
        'src/components class-file inventory changed while default-string slices were being ' +
          'generated; refusing to write stale output',
      );
    }
    const currentHelpers = await defaultImportConsumers(path.join(packageDir, 'src'), new Set(files));
    if ([...currentHelpers.keys()].join('\0') !== [...helperConsumers.keys()].join('\0')) {
      throw new Error('Default-string consumer inventory changed while generating; refusing to write stale output');
    }
    if ((await generatedFiles()).join('\0') !== existingFiles.join('\0')) {
      throw new Error('Default-string module inventory changed while generating; refusing to write stale output');
    }
    await Promise.all([
      assertSourceSnapshotUnchanged(packageDir, catalogFile, catalogSource),
      ...[...sourceCache].map(([file, snapshot]) =>
        assertSourceSnapshotUnchanged(packageDir, file, snapshot)),
      ...[...snapshots].map(([file, snapshot]) => assertSourceSnapshotUnchanged(packageDir, file, snapshot)),
    ]);
    await Promise.all(rewrites.map(({ file, source }) => writeFile(file, source)));
    await mkdir(generatedDir, { recursive: true });
    await Promise.all(changedOutputs.map(([file, source]) => writeFile(file, source)));
    await Promise.all(obsolete.map((file) => rm(file)));
  }
  return {
    classFileCount: files.length,
    rewrittenFileCount: rewrites.length,
    rewrittenClassFileCount,
    usedKeyCount: usedKeys.length,
    unusedKeys,
    generatedChanged,
    fingerprint: createHash('sha256').update([...outputs].map(([file, source]) => `${path.basename(file)}\n${source}`).join('')).digest('hex'),
  };
}

/**
 * The CLI's whole pass/fail decision, as data so it can be tested without spawning a process.
 *
 * Two independent failures, both reported in one run rather than one-at-a-time:
 *
 *   1. STALE SLICES -- the committed per-class slices no longer match the catalog. Only meaningful
 *      in check mode; `--write` has just fixed them by definition.
 *   2. ORPHANED KEYS -- a `DEFAULT_STRINGS` entry no component can reach. This walk already
 *      computes exactly that set (it is the complement of `usedKeys`), and nothing else in the
 *      repo does: `check-default-strings.mjs` proves every *used* key has an entry, the opposite
 *      direction. An orphan is not free -- `check-translations.mjs` enforces key parity in BOTH
 *      directions across all ten shipped catalogs, so one dead key is eleven dead strings that
 *      every translator re-reviews and every consumer downloads forever. Reported in `--write`
 *      mode too: regenerating cannot delete a catalog entry, so staying silent there would let an
 *      orphan land in exactly the run most likely to be the one that introduced it.
 */
export function generationFailures(result, { write = false } = {}) {
  const failures = [];
  if (!write && (result.rewrittenFileCount > 0 || result.generatedChanged)) {
    failures.push(
      `Default-string slices are stale (${result.rewrittenFileCount} source files, ` +
        `${result.generatedChanged ? 'generated catalog changed' : 'catalog current'}); rerun with --write.`,
    );
  }
  if (result.unusedKeys.length > 0) {
    failures.push(
      `DEFAULT_STRINGS has ${result.unusedKeys.length} orphaned key(s) that no component can ` +
        `reach:\n${result.unusedKeys.map((key) => `  - ${key}`).join('\n')}\n` +
        'Delete each one from src/internal/localization.ts, from the LyraMessageKey union in ' +
        'src/internal/localization-types.ts, and from every src/translations/<tag>.ts catalog ' +
        '(check-translations.mjs requires key parity in both directions, so an orphan ships as a ' +
        'dead translated string in all ten locales).',
    );
  }
  return failures;
}

/** The CLI's whole run, returning its exit status (also run in-process by check-localization-catalogs.mjs). */
export async function runDefaultStringSlicesCli({ write = false } = {}) {
  const result = await generateDefaultStringSlices({ write });
  const failures = generationFailures(result, { write });
  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    return 1;
  }
  console.log(
    `Default-string slices ${write ? 'generated' : 'verified'}: ${result.usedKeyCount} keys across ` +
      `${result.classFileCount} class files (${result.fingerprint.slice(0, 12)}).`,
  );
  return 0;
}

if (isMainModule(import.meta.url)) {
  process.exitCode = await runDefaultStringSlicesCli({ write: process.argv.includes('--write') });
}
