import { isMainModule } from './is-main-module.mjs';

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';
import { visitAst } from './lib/ast.mjs';
import { ssrRegistrationSpecifier } from './lib/ssr-component-registration.mjs';

const components = fileURLToPath(new URL('../src/components/', import.meta.url));
const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
const packageRoot = resolve(sourceRoot, '..');
const inventoryPath = join(packageRoot, 'scripts', 'fixtures', 'component-inventory.json');

/**
 * Reads the authoritative root-registration partition from component-inventory.json.
 * Root-excluded components currently have one supported reason: their registration module would
 * pull optional peers into the all-components barrel. Any new exclusion reason must first gain a
 * corresponding public entry point and explicit architecture policy here.
 */
export function inventoryRootRegistrationSets(inventory) {
  assert.equal(inventory?.schemaVersion, 1, 'component inventory must use supported schemaVersion 1');
  assert.ok(Array.isArray(inventory.components), 'component inventory must contain components[]');

  const seenTags = new Set();
  const rootTags = [];
  const optionalTags = [];
  for (const component of inventory.components) {
    assert.equal(typeof component.tag, 'string', 'every inventory component must have a tag');
    assert.ok(!seenTags.has(component.tag), `component inventory contains duplicate tag ${component.tag}`);
    seenTags.add(component.tag);
    assert.equal(
      typeof component.rootIncluded,
      'boolean',
      `${component.tag}: rootIncluded must be a boolean`,
    );
    assert.ok(Array.isArray(component.optionalPeers), `${component.tag}: optionalPeers must be an array`);

    if (component.rootIncluded) {
      assert.equal(component.rootExclusion, null, `${component.tag}: an included tag cannot have a root exclusion`);
      rootTags.push(component.tag);
      continue;
    }

    assert.equal(
      component.rootExclusion,
      'optional-peer-family',
      `${component.tag}: unsupported root exclusion ${String(component.rootExclusion)}`,
    );
    assert.ok(component.optionalPeers.length > 0, `${component.tag}: optional-peer exclusion must name its peers`);
    optionalTags.push(component.tag);
  }

  return {
    rootTags: rootTags.sort(),
    optionalTags: optionalTags.sort(),
    allTags: [...seenTags].sort(),
  };
}

export function parseRootRegistrationAllowlist(source) {
  const rootBlock = source.match(/ROOT_BARREL_TAGS\s*=\s*\[([\s\S]*?)\]\s*as const/);
  assert.ok(rootBlock, 'root registration allowlist must define ROOT_BARREL_TAGS');
  const optionalBlock = source.match(/ROOT_BARREL_OPTIONAL_PEER_TAGS\s*=\s*\[([\s\S]*?)\]\s*as const/);
  assert.ok(optionalBlock, 'root registration allowlist must define ROOT_BARREL_OPTIONAL_PEER_TAGS');
  return {
    rootTags: [...rootBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]).sort(),
    optionalTags: [...optionalBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]).sort(),
  };
}

export function inventoryRootRegistrationSpecifiers(inventory) {
  inventoryRootRegistrationSets(inventory);
  const entries = inventory.components
    .filter((component) => component.rootIncluded)
    .sort((left, right) => left.tag.localeCompare(right.tag));
  const seen = new Set();
  return entries.map((component) => {
    assert.match(
      component.registrationModule ?? '',
      /^src\/components\/[a-z0-9/-]+\.ts$/,
      `${component.tag}: invalid inventory registrationModule`,
    );
    assert.ok(
      !seen.has(component.registrationModule),
      `${component.tag}: duplicate inventory registrationModule ${component.registrationModule}`,
    );
    seen.add(component.registrationModule);
    return `./${component.registrationModule.slice('src/'.length).replace(/\.ts$/, '.js')}`;
  });
}

export function inventoryAllRegistrationSpecifiers(inventory) {
  inventoryRootRegistrationSets(inventory);
  const seen = new Set();
  return inventory.components
    .slice()
    .sort((left, right) => left.tag.localeCompare(right.tag))
    .map((component) => {
      assert.match(
        component.registrationModule ?? '',
        /^src\/components\/[a-z0-9/-]+\.ts$/,
        `${component.tag}: invalid inventory registrationModule`,
      );
      assert.ok(
        !seen.has(component.registrationModule),
        `${component.tag}: duplicate inventory registrationModule ${component.registrationModule}`,
      );
      seen.add(component.registrationModule);
      return ssrRegistrationSpecifier(component);
    });
}

export function rootRegistrationSpecifiers(source, serverWrappers = []) {
  const program = parseProgram(source);
  return program.body
    .filter(
      (statement) =>
        statement.type === 'ImportDeclaration' &&
        statement.specifiers.length === 0 &&
        (/^\.\.?\/components\//.test(literalValue(statement.source) ?? '') ||
          serverWrappers.includes(literalValue(statement.source))),
    )
    .map((statement) => literalValue(statement.source));
}

async function findFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await findFiles(path)));
    else if (entry.name.endsWith('.class.ts')) files.push(path);
  }
  return files;
}

function parseProgram(source) {
  const result = parseSync('registration-audit.ts', source);
  if (result.errors.length > 0) {
    const details = result.errors
      .map((error) => error.message ?? String(error))
      .join('\n');
    throw new SyntaxError(`registration architecture parser rejected source:\n${details}`);
  }
  return result.program;
}

const TRANSPARENT_EXPRESSION_TYPES = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSInstantiationExpression',
  'ChainExpression',
]);

function unwrapExpression(node) {
  let current = node;
  while (current && TRANSPARENT_EXPRESSION_TYPES.has(current.type)) {
    current = current.expression;
  }
  return current;
}

function literalValue(node) {
  node = unwrapExpression(node);
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? node.quasis[0]?.value.raw;
  }
  return undefined;
}


function defineElementBindings(program) {
  const bindings = new Set();
  const namespaces = new Set();
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') continue;
    const source = literalValue(statement.source);
    if (
      source !== './prefix.js' &&
      !source?.endsWith('/internal/prefix.js')
    ) {
      continue;
    }
    for (const specifier of statement.specifiers) {
      if (
        specifier.type === 'ImportSpecifier' &&
        specifier.importKind !== 'type' &&
        specifier.imported.type === 'Identifier' &&
        specifier.imported.name === 'defineElement'
      ) {
        bindings.add(specifier.local.name);
      } else if (specifier.type === 'ImportNamespaceSpecifier') {
        namespaces.add(specifier.local.name);
      }
    }
  }
  return { bindings, namespaces };
}

function reexportsDefineElement(program) {
  for (const statement of program.body) {
    const source = statement.source ? literalValue(statement.source) : undefined;
    if (
      source !== './prefix.js' &&
      !source?.endsWith('/internal/prefix.js')
    ) {
      continue;
    }
    if (statement.type === 'ExportAllDeclaration' && statement.exportKind !== 'type') {
      return true;
    }
    if (
      statement.type === 'ExportNamedDeclaration' &&
      statement.exportKind !== 'type' &&
      statement.specifiers.some((specifier) =>
        specifier.exportKind !== 'type' &&
        specifier.local.type === 'Identifier' &&
        specifier.local.name === 'defineElement'
      )
    ) {
      return true;
    }
  }
  return false;
}

function collectBindingNames(pattern, names) {
  if (!pattern) return;
  if (pattern.type === 'Identifier') {
    names.add(pattern.name);
  } else if (pattern.type === 'RestElement') {
    collectBindingNames(pattern.argument, names);
  } else if (pattern.type === 'AssignmentPattern') {
    collectBindingNames(pattern.left, names);
  } else if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) collectBindingNames(element, names);
  } else if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      collectBindingNames(property.type === 'Property' ? property.value : property.argument, names);
    }
  }
}

function collectDirectBlockBindings(block) {
  const names = new Set();
  for (const statement of block.body) {
    if (statement.type === 'VariableDeclaration') {
      for (const declaration of statement.declarations) collectBindingNames(declaration.id, names);
    } else if (
      (statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') &&
      statement.id
    ) {
      names.add(statement.id.name);
    }
  }
  return names;
}

function collectFunctionVarBindings(node, names, root = node) {
  if (!node || typeof node !== 'object') return;
  if (
    node !== root &&
    (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression' ||
      node.type === 'ClassDeclaration' ||
      node.type === 'ClassExpression' ||
      node.type === 'StaticBlock'
    )
  ) {
    return;
  }
  if (node.type === 'VariableDeclaration' && node.kind === 'var') {
    for (const declaration of node.declarations) collectBindingNames(declaration.id, names);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'start' || key === 'end') continue;
    if (Array.isArray(value)) {
      for (const child of value) collectFunctionVarBindings(child, names, root);
    } else if (value && typeof value === 'object') {
      collectFunctionVarBindings(value, names, root);
    }
  }
}

function propertyName(node) {
  const property = node.type === 'Property' ? node.key : node.property;
  if (node.computed) return literalValue(property);
  return property?.type === 'Identifier' ? property.name : undefined;
}

function isNamespaceReference(node, namespaces) {
  node = unwrapExpression(node);
  if (node?.type === 'SequenceExpression') {
    return isNamespaceReference(node.expressions.at(-1), namespaces);
  }
  return node?.type === 'Identifier' && namespaces.has(node.name);
}

function isRegistrarReference(node, bindings, namespaces) {
  node = unwrapExpression(node);
  if (node?.type === 'SequenceExpression') {
    return isRegistrarReference(node.expressions.at(-1), bindings, namespaces);
  }
  if (node?.type === 'Identifier') return bindings.has(node.name);
  if (node?.type !== 'MemberExpression') return false;
  const object = unwrapExpression(node.object);
  return (
    object?.type === 'Identifier' &&
    namespaces.has(object.name) &&
    propertyName(node) === 'defineElement'
  );
}

/**
 * Returns whether a runtime expression contains the registrar capability. This is deliberately
 * narrower than a generic AST walk: object property names and non-computed member names are not
 * values, while object property values, array elements, spreads, and computed operands are.
 */
function containsRegistrarCapability(node, bindings, namespaces) {
  node = unwrapExpression(node);
  if (!node) return false;
  if (
    isRegistrarReference(node, bindings, namespaces) ||
    isNamespaceReference(node, namespaces)
  ) {
    return true;
  }
  if (node.type === 'SpreadElement') {
    return containsRegistrarCapability(node.argument, bindings, namespaces);
  }
  if (node.type === 'SequenceExpression' || node.type === 'ArrayExpression') {
    const expressions = node.type === 'SequenceExpression' ? node.expressions : node.elements;
    return expressions.some((expression) =>
      expression && containsRegistrarCapability(expression, bindings, namespaces)
    );
  }
  if (node.type === 'ObjectExpression') {
    return node.properties.some((property) => {
      if (property.type === 'SpreadElement') {
        return containsRegistrarCapability(property.argument, bindings, namespaces);
      }
      return containsRegistrarCapability(property.value, bindings, namespaces);
    });
  }
  if (node.type === 'MemberExpression') {
    const object = unwrapExpression(node.object);
    // Accessing an unrelated member of the imported prefix namespace is not an escape. A direct
    // `prefix.defineElement` member was already recognized by isRegistrarReference() above.
    if (!isNamespaceReference(object, namespaces)) {
      if (containsRegistrarCapability(object, bindings, namespaces)) return true;
    }
    return Boolean(
      node.computed &&
      containsRegistrarCapability(node.property, bindings, namespaces)
    );
  }
  if (node.type === 'CallExpression' || node.type === 'NewExpression') {
    return (
      containsRegistrarCapability(node.callee, bindings, namespaces) ||
      node.arguments.some((argument) =>
        containsRegistrarCapability(argument, bindings, namespaces)
      )
    );
  }
  if (
    node.type === 'AssignmentExpression' ||
    node.type === 'BinaryExpression' ||
    node.type === 'LogicalExpression'
  ) {
    return (
      containsRegistrarCapability(node.left, bindings, namespaces) ||
      containsRegistrarCapability(node.right, bindings, namespaces)
    );
  }
  if (node.type === 'ConditionalExpression') {
    return (
      containsRegistrarCapability(node.test, bindings, namespaces) ||
      containsRegistrarCapability(node.consequent, bindings, namespaces) ||
      containsRegistrarCapability(node.alternate, bindings, namespaces)
    );
  }
  if (
    node.type === 'AwaitExpression' ||
    node.type === 'UnaryExpression' ||
    node.type === 'UpdateExpression' ||
    node.type === 'YieldExpression'
  ) {
    return containsRegistrarCapability(node.argument, bindings, namespaces);
  }
  if (node.type === 'TaggedTemplateExpression') {
    return (
      containsRegistrarCapability(node.tag, bindings, namespaces) ||
      node.quasi.expressions.some((expression) =>
        containsRegistrarCapability(expression, bindings, namespaces)
      )
    );
  }
  if (node.type === 'TemplateLiteral') {
    return node.expressions.some((expression) =>
      containsRegistrarCapability(expression, bindings, namespaces)
    );
  }
  return false;
}

function directVariableDeclarations(statements) {
  return statements
    .filter((statement) => statement.type === 'VariableDeclaration')
    .flatMap((statement) => statement.declarations);
}

function addRegistrarAliases(declarations, bindings, namespaces) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const declaration of declarations) {
      if (!declaration.init) continue;
      if (declaration.id.type === 'Identifier') {
        if (
          isRegistrarReference(declaration.init, bindings, namespaces) &&
          !bindings.has(declaration.id.name)
        ) {
          bindings.add(declaration.id.name);
          changed = true;
        } else if (
          isNamespaceReference(declaration.init, namespaces) &&
          !namespaces.has(declaration.id.name)
        ) {
          namespaces.add(declaration.id.name);
          changed = true;
        }
        continue;
      }
      if (
        declaration.id.type !== 'ObjectPattern' ||
        !isNamespaceReference(declaration.init, namespaces)
      ) {
        continue;
      }
      for (const property of declaration.id.properties) {
        if (
          property.type !== 'Property' ||
          propertyName(property) !== 'defineElement'
        ) {
          continue;
        }
        const value = property.value.type === 'AssignmentPattern'
          ? property.value.left
          : property.value;
        if (value.type === 'Identifier' && !bindings.has(value.name)) {
          bindings.add(value.name);
          changed = true;
        }
      }
    }
  }
}

function scopedBindings(statements, parentBindings, parentNamespaces) {
  const bindings = new Set(parentBindings);
  const namespaces = new Set(parentNamespaces);
  const block = { body: statements };
  for (const name of collectDirectBlockBindings(block)) {
    bindings.delete(name);
    namespaces.delete(name);
  }
  addRegistrarAliases(directVariableDeclarations(statements), bindings, namespaces);
  return { bindings, namespaces };
}

/**
 * `options.capabilityReexportRegisters` (default `true`) decides whether merely re-exporting
 * `defineElement` counts as registering. For `*.class.ts` purity the answer has to be yes: handing
 * the registrar onward is a capability escape the audit cannot follow, so it fails closed. For the
 * package-root audit the answer is no — `export { defineElement } from './internal/prefix.js'` is
 * the documented way a consumer registers its own tags, and re-exporting a function defines
 * nothing at import time.
 */
function programRegistersElement(program, options = {}) {
  const imported = defineElementBindings(program);
  if ((options.capabilityReexportRegisters ?? true) && reexportsDefineElement(program)) return true;
  if (imported.bindings.size === 0 && imported.namespaces.size === 0) return false;
  let found = false;

  const walkBindingInitializers = (pattern, bindings, namespaces) => {
    if (found || !pattern) return;
    if (pattern.type === 'TSParameterProperty') {
      walkBindingInitializers(pattern.parameter, bindings, namespaces);
    } else if (pattern.type === 'AssignmentPattern') {
      walk(pattern.right, bindings, namespaces);
      walkBindingInitializers(pattern.left, bindings, namespaces);
    } else if (pattern.type === 'RestElement') {
      walkBindingInitializers(pattern.argument, bindings, namespaces);
    } else if (pattern.type === 'ArrayPattern') {
      for (const element of pattern.elements) {
        walkBindingInitializers(element, bindings, namespaces);
      }
    } else if (pattern.type === 'ObjectPattern') {
      for (const property of pattern.properties) {
        if (property.type === 'RestElement') {
          walkBindingInitializers(property.argument, bindings, namespaces);
          continue;
        }
        if (property.computed) walk(property.key, bindings, namespaces);
        walkBindingInitializers(property.value, bindings, namespaces);
      }
    }
  };

  const walk = (node, bindings, namespaces) => {
    if (found || !node || typeof node !== 'object') return;
    if (
      node.type === 'VariableDeclarator' &&
      node.init &&
      containsRegistrarCapability(node.init, bindings, namespaces)
    ) {
      // Aliasing the registrar (including exporting that alias later) is itself an unsafe
      // registration-capability edge. Treat it fail-closed instead of requiring every downstream
      // import/export spelling to reproduce the alias dataflow.
      found = true;
      return;
    }
    if (
      node.type === 'AssignmentExpression' &&
      containsRegistrarCapability(node.right, bindings, namespaces)
    ) {
      found = true;
      return;
    }
    if (
      node.type === 'ExportNamedDeclaration' &&
      !node.source &&
      node.specifiers.some((specifier) =>
        specifier.exportKind !== 'type' &&
        (
          isRegistrarReference(specifier.local, bindings, namespaces) ||
          isNamespaceReference(specifier.local, namespaces)
        )
      )
    ) {
      found = true;
      return;
    }
    if (
      node.type === 'ExportDefaultDeclaration' &&
      containsRegistrarCapability(node.declaration, bindings, namespaces)
    ) {
      found = true;
      return;
    }
    if (
      node.type === 'ReturnStatement' &&
      node.argument &&
      containsRegistrarCapability(node.argument, bindings, namespaces)
    ) {
      found = true;
      return;
    }
    if (
      node.type === 'CallExpression' &&
      (
        containsRegistrarCapability(node.callee, bindings, namespaces) ||
        (
          unwrapExpression(node.callee)?.type === 'MemberExpression' &&
          ['apply', 'bind', 'call'].includes(propertyName(unwrapExpression(node.callee)) ?? '') &&
          isRegistrarReference(
            unwrapExpression(node.callee).object,
            bindings,
            namespaces,
          )
        )
        ||
        node.arguments.some((argument) =>
          containsRegistrarCapability(argument, bindings, namespaces)
        )
      )
    ) {
      found = true;
      return;
    }
    if (
      (node.type === 'PropertyDefinition' || node.type === 'AccessorProperty') &&
      node.value &&
      containsRegistrarCapability(node.value, bindings, namespaces)
    ) {
      found = true;
      return;
    }

    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression'
    ) {
      // For a package-entry import audit, only work performed while modules evaluate can register
      // a tag. An exported imperative helper may deliberately call defineElement() when invoked;
      // traversing its body would conflate that opt-in behavior with a bare import side effect.
      if (options.importEvaluationOnly) return;
      const parameterBindings = new Set(bindings);
      const parameterNamespaces = new Set(namespaces);
      const parameterNames = new Set();
      if (node.id) parameterNames.add(node.id.name);
      for (const parameter of node.params) collectBindingNames(parameter, parameterNames);
      for (const name of parameterNames) {
        parameterBindings.delete(name);
        parameterNamespaces.delete(name);
      }

      const functionBindings = new Set(bindings);
      const functionNamespaces = new Set(namespaces);
      const localNames = new Set(parameterNames);
      collectFunctionVarBindings(node.body, localNames);
      for (const name of localNames) {
        functionBindings.delete(name);
        functionNamespaces.delete(name);
      }
      for (const parameter of node.params) {
        walkBindingInitializers(parameter, parameterBindings, parameterNamespaces);
      }
      if (
        !found &&
        node.type === 'ArrowFunctionExpression' &&
        node.body.type !== 'BlockStatement' &&
        containsRegistrarCapability(node.body, functionBindings, functionNamespaces)
      ) {
        found = true;
        return;
      }
      walk(node.body, functionBindings, functionNamespaces);
      return;
    }

    if (node.type === 'SwitchStatement') {
      walk(node.discriminant, bindings, namespaces);
      const statements = node.cases.flatMap((switchCase) => switchCase.consequent);
      const scoped = scopedBindings(statements, bindings, namespaces);
      for (const switchCase of node.cases) {
        walk(switchCase.test, scoped.bindings, scoped.namespaces);
        for (const statement of switchCase.consequent) {
          walk(statement, scoped.bindings, scoped.namespaces);
        }
      }
      return;
    }

    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      const classBindings = new Set(bindings);
      const classNamespaces = new Set(namespaces);
      if (node.id) {
        classBindings.delete(node.id.name);
        classNamespaces.delete(node.id.name);
      }
      walk(node.superClass, bindings, namespaces);
      walk(node.body, classBindings, classNamespaces);
      return;
    }

    if (node.type === 'BlockStatement') {
      const scoped = scopedBindings(node.body, bindings, namespaces);
      for (const statement of node.body) {
        walk(statement, scoped.bindings, scoped.namespaces);
      }
      return;
    }

    if (node.type === 'StaticBlock') {
      const scoped = scopedBindings(node.body, bindings, namespaces);
      for (const statement of node.body) {
        walk(statement, scoped.bindings, scoped.namespaces);
      }
      return;
    }

    if (node.type === 'CatchClause') {
      const catchBindings = new Set(bindings);
      const catchNamespaces = new Set(namespaces);
      const catchNames = new Set();
      collectBindingNames(node.param, catchNames);
      for (const name of catchNames) {
        catchBindings.delete(name);
        catchNamespaces.delete(name);
      }
      walk(node.body, catchBindings, catchNamespaces);
      return;
    }

    if (
      node.type === 'ForStatement' ||
      node.type === 'ForInStatement' ||
      node.type === 'ForOfStatement'
    ) {
      const loopBindings = new Set(bindings);
      const loopNamespaces = new Set(namespaces);
      const declaration = node.type === 'ForStatement' ? node.init : node.left;
      if (declaration?.type === 'VariableDeclaration') {
        const loopNames = new Set();
        for (const item of declaration.declarations) {
          collectBindingNames(item.id, loopNames);
        }
        for (const name of loopNames) {
          loopBindings.delete(name);
          loopNamespaces.delete(name);
        }
        addRegistrarAliases(declaration.declarations, loopBindings, loopNamespaces);
      }
      for (const [key, value] of Object.entries(node)) {
        if (key === 'start' || key === 'end') continue;
        if (Array.isArray(value)) {
          for (const child of value) walk(child, loopBindings, loopNamespaces);
        } else if (value && typeof value === 'object') {
          walk(value, loopBindings, loopNamespaces);
        }
      }
      return;
    }

    for (const [key, value] of Object.entries(node)) {
      if (key === 'start' || key === 'end') continue;
      if (Array.isArray(value)) {
        for (const child of value) walk(child, bindings, namespaces);
      } else if (value && typeof value === 'object') {
        walk(value, bindings, namespaces);
      }
    }
  };

  const root = scopedBindings(program.body, imported.bindings, imported.namespaces);
  for (const statement of program.body) {
    walk(statement, root.bindings, root.namespaces);
  }
  return found;
}

function moduleSpecifiers(source) {
  const eager = [];
  const dynamic = [];
  const program = parseProgram(source);

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      const specifier = literalValue(statement.source);
      const hasRuntimeBindings =
        statement.importKind !== 'type' &&
        (
          statement.specifiers.length === 0 ||
          statement.specifiers.some((binding) => binding.importKind !== 'type')
        );
      if (specifier?.startsWith('.') && hasRuntimeBindings) eager.push(specifier);
    } else if (statement.type === 'ExportNamedDeclaration' && statement.source) {
      const specifier = literalValue(statement.source);
      const hasRuntimeBindings =
        statement.exportKind !== 'type' &&
        (
          statement.specifiers.length === 0 ||
          statement.specifiers.some((binding) => binding.exportKind !== 'type')
        );
      if (specifier?.startsWith('.') && hasRuntimeBindings) eager.push(specifier);
    } else if (statement.type === 'ExportAllDeclaration') {
      const specifier = literalValue(statement.source);
      if (specifier?.startsWith('.') && statement.exportKind !== 'type') eager.push(specifier);
    }
  }

  visitAst(program, (node) => {
    if (node.type !== 'ImportExpression') return;
    const specifier = literalValue(node.source);
    if (specifier?.startsWith('.')) dynamic.push(specifier);
  });

  return {
    eager: [...new Set(eager)],
    dynamic: [...new Set(dynamic)],
  };
}

/**
 * Returns relative module specifiers that survive TypeScript's
 * `verbatimModuleSyntax` emit. Type-only imports/re-exports are deliberately
 * absent because they cannot execute a registration entry.
 */
export function runtimeRelativeSpecifiers(source) {
  return moduleSpecifiers(source).eager;
}

/** Returns relative literal dynamic-import specifiers for separate lazy-registration auditing. */
export function dynamicRelativeSpecifiers(source) {
  return moduleSpecifiers(source).dynamic;
}

function resolveRuntimeSpecifier(fromFile, specifier, modules) {
  const base = resolve(dirname(fromFile), specifier);
  const candidates = base.endsWith('.js')
    ? [base.replace(/\.js$/, '.ts')]
    : [`${base}.ts`, join(base, 'index.ts')];
  return candidates.find((candidate) => modules.has(candidate));
}

/**
 * Finds every runtime import path from a class module to the first module
 * that calls `defineElement()`. The map-shaped input keeps the graph logic
 * independently testable without creating fixture files in the repository.
 */
export function findTransitiveRegistrationPaths(classFiles, modules, options = {}) {
  const graph = new Map();
  const registering = new Set();
  for (const [file, source] of modules) {
    const program = parseProgram(source);
    if (programRegistersElement(program, options)) registering.add(file);
    const analysis = moduleSpecifiers(source);
    const specifiers = analysis.eager;
    if (options.includeDynamic) specifiers.push(...analysis.dynamic);
    graph.set(
      file,
      [...new Set(specifiers)]
        .map((specifier) => resolveRuntimeSpecifier(file, specifier, modules))
        .filter(Boolean),
    );
  }

  const paths = [];
  for (const classFile of classFiles) {
    const visit = (file, path, seen) => {
      if (registering.has(file)) {
        paths.push(path);
        return;
      }
      for (const dependency of graph.get(file) ?? []) {
        if (seen.has(dependency)) continue;
        visit(dependency, [...path, dependency], new Set([...seen, dependency]));
      }
    };
    visit(classFile, [classFile], new Set([classFile]));
  }
  return paths;
}

function collectSourceFiles(directory, output = []) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      collectSourceFiles(path, output);
    } else if (
      entry.endsWith('.ts') &&
      !entry.endsWith('.test.ts') &&
      !entry.endsWith('.stories.ts') &&
      !entry.endsWith('.d.ts')
    ) {
      output.push(path);
    }
  }
  return output;
}


const REGENERATE_HINT = 'Run `pnpm registrations` and commit the regenerated files.';

/**
 * Lazy (dynamic-import) registration edges that are deliberate opt-in loaders rather than eager
 * registrations. Each entry is a full `a -> b` module path.
 */
const DOCUMENTED_LAZY_REGISTRATION_EDGES = [
  // Questions with a supplied, supported schema load the parameter form on demand.
  'src/components/agent-tools/agent-question/agent-question.class.ts -> src/components/agent-tools/agent-question/agent-question-children.ts -> src/components/lr-tool-param-form.ts',
  // A connected confirmation bar loads argument disclosure and JSON rendering when it receives args.
  // The expanded evaluation-run detail and the tool-timeline result view register on first use.
  'src/components/agent-tools/evaluation-run/evaluation-run.class.ts -> src/components/lr-code-block.ts',
  'src/components/agent-tools/evaluation-run/evaluation-run.class.ts -> src/components/lr-grounding-summary.ts',
  'src/components/agent-tools/evaluation-run/evaluation-run.class.ts -> src/components/lr-markdown.ts',
  'src/components/agent-tools/evaluation-run/evaluation-run.class.ts -> src/components/lr-tool-timeline.ts',
  // A source-backed waterfall loads its virtual list with the hierarchy source runtime.
  'src/components/agent-tools/span-waterfall/span-waterfall.class.ts -> src/components/lr-virtual-list.ts',
  // A source-backed task list loads its virtual list with the hierarchy source runtime.
  'src/components/agent-tools/task-list/task-list.class.ts -> src/components/lr-virtual-list.ts',
  // The approval dialog registers when the first approval-gated entry arrives.
  'src/components/agent-tools/tool-timeline/tool-timeline.class.ts -> src/components/lr-tool-approval-dialog.ts',
  'src/components/agent-tools/tool-timeline/tool-timeline.class.ts -> src/components/lr-tool-result-view.ts',
  // A source-backed trace tree loads its virtual list with the hierarchy source runtime.
  'src/components/agent-tools/trace-tree/trace-tree.class.ts -> src/components/lr-virtual-list.ts',
  // Feedback reason choices load chips only when configured.
  'src/components/conversation/message-feedback/message-feedback.class.ts -> src/components/lr-chip.ts',
  // Message parts register non-text renderers only when a matching part or retry control appears.
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-attachment-chip.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-button.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-citation-badge.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-json-viewer.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-thinking-panel.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-tool-call-block.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-tool-call-chip.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-tool-result-view.ts',
  'src/components/conversation/message-parts/message-parts.class.ts -> src/components/lr-widget-renderer.ts',
  // An interrupted stream only loads the resume button when resume is enabled.
  'src/components/conversation/stream-status/stream-status.class.ts -> src/components/lr-button.ts',
  // Thread lists load the pager in provider mode and the error view after a load fails.
  'src/components/conversation/thread-list/thread-list.class.ts -> src/components/lr-empty.ts',
  'src/components/conversation/thread-list/thread-list.class.ts -> src/components/lr-pagination.ts',
  // Only grids opting into the columns menu load the dropdown, its items, and its trigger button.
  'src/components/data/data-grid/data-grid.class.ts -> src/components/data/data-grid/data-grid-shell.ts -> src/components/lr-button.ts',
  'src/components/data/data-grid/data-grid.class.ts -> src/components/data/data-grid/data-grid-shell.ts -> src/components/lr-dropdown-item.ts',
  'src/components/data/data-grid/data-grid.class.ts -> src/components/data/data-grid/data-grid-shell.ts -> src/components/lr-dropdown.ts',
  // Source-backed file trees and trees load the virtual list with the hierarchy source runtime.
  'src/components/data/file-tree/file-tree.class.ts -> src/components/lr-virtual-list.ts',
  'src/components/data/tree/tree.class.ts -> src/components/lr-virtual-list.ts',
  // The searchable catalog pickers load the filter combobox on first use.
  'src/components/forms/country-picker/country-picker.class.ts -> src/components/forms/catalog-picker-base.ts -> src/components/forms/combobox/combobox-catalog.ts',
  'src/components/forms/currency-picker/currency-picker.class.ts -> src/components/forms/catalog-picker-base.ts -> src/components/forms/combobox/combobox-catalog.ts',
  'src/components/forms/phone-input/phone-input.class.ts -> src/components/lr-flag.ts',
  // Rubric criteria register their controls the first time a criterion of that kind renders.
  'src/components/forms/rubric-form/rubric-form.class.ts -> src/components/lr-checkbox-group.ts',
  'src/components/forms/rubric-form/rubric-form.class.ts -> src/components/lr-checkbox.ts',
  'src/components/forms/rubric-form/rubric-form.class.ts -> src/components/lr-option.ts',
  'src/components/forms/rubric-form/rubric-form.class.ts -> src/components/lr-select.ts',
  'src/components/forms/time-zone-picker/time-zone-picker.class.ts -> src/components/forms/catalog-picker-base.ts -> src/components/forms/combobox/combobox-catalog.ts',
  'src/components/forms/unit-picker/unit-picker.class.ts -> src/components/forms/catalog-picker-base.ts -> src/components/forms/combobox/combobox-catalog.ts',
  // The drilldown panel registers each category's card when the category first renders.
  'src/components/layout/drilldown-panel/drilldown-panel.class.ts -> src/components/lr-document-preview.ts',
  'src/components/layout/drilldown-panel/drilldown-panel.class.ts -> src/components/lr-entity-card.ts',
  'src/components/layout/drilldown-panel/drilldown-panel.class.ts -> src/components/lr-source-card.ts',
  // `toast()` loads the toast stack on its first call.
  'src/components/overlays/alert/alert.class.ts -> src/components/lr-toast.ts',
  // Only source-backed graphs need a pager.
  'src/components/retrieval/graph/graph.class.ts -> src/components/retrieval/graph/graph-lifecycle-controller.ts -> src/components/lr-pagination.ts',
  // A supplied path enables the explorer's optional path strip; empty paths need no registration.
  'src/components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.ts -> src/components/lr-path-strip.ts',
  // Explorer details load on selection.
  'src/components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.ts -> src/components/retrieval/knowledge-graph-explorer/knowledge-graph-optional-children.ts -> src/components/lr-entity-card.ts',
  'src/components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.ts -> src/components/retrieval/knowledge-graph-explorer/knowledge-graph-optional-children.ts -> src/components/lr-neighbor-list.ts',
  // A source-backed mind map loads its virtual list with the hierarchy source runtime.
  'src/components/retrieval/mind-map/mind-map.class.ts -> src/components/lr-virtual-list.ts',
  // Neighbor lists use the pager for centered sources and the virtualizer for long local lists.
  'src/components/retrieval/neighbor-list/neighbor-list.class.ts -> src/components/lr-pagination.ts',
  'src/components/retrieval/neighbor-list/neighbor-list.class.ts -> src/components/lr-virtual-list.ts',
  // Large capped diffs lazily load the virtual list when rows exceed the virtualization threshold.
  'src/components/utility/diff-view/diff-view.class.ts -> src/components/lr-virtual-list.ts',
  // A source-backed JSON viewer loads its virtual list with the hierarchy source runtime.
  'src/components/utility/json-viewer/json-viewer.class.ts -> src/components/lr-virtual-list.ts',
  // The custom-accent axis loads its picker on demand. Only the launcher needs the other controls.
  'src/components/utility/style-panel/style-panel.class.ts -> src/components/forms/icon-button/icon-button-register.ts',
  'src/components/utility/style-panel/style-panel.class.ts -> src/components/lr-color-picker.ts',
  'src/components/utility/style-panel/style-panel.class.ts -> src/components/lr-locale-picker.ts',
  'src/components/utility/style-panel/style-panel.class.ts -> src/components/lr-popover.ts',
  'src/components/utility/style-panel/style-panel.class.ts -> src/components/lr-tooltip.ts',
  // The GeoJSON class entry point loads the JSON viewer only when the optional map peer is absent.
  'src/components/viewers/geojson-view/geojson-viewer.class.ts -> src/components/lr-json-viewer.ts',
  // The actual map element is only needed after MapLibre is admitted.
  'src/components/viewers/geojson-view/geojson-viewer.class.ts -> src/components/lr-map.ts',
  // OpenAPI viewer loads code samples, JSON schema views, and sanitized Markdown on demand.
  'src/components/viewers/openapi-viewer/openapi-viewer.class.ts -> src/components/lr-code-block-core.ts',
  'src/components/viewers/openapi-viewer/openapi-viewer.class.ts -> src/components/lr-json-schema-viewer.ts',
  'src/components/viewers/openapi-viewer/openapi-viewer.class.ts -> src/components/lr-markdown-core.ts',
  // A PDF viewer loads virtual scrolling for large documents and registers its signature dialog
  // and pad only when a signature is being placed.
  'src/components/viewers/pdf-viewer/pdf-viewer.class.ts -> src/components/lr-virtual-list.ts',
  'src/components/viewers/pdf-viewer/pdf-viewer.class.ts -> src/components/viewers/pdf-viewer/pdf-lazy-bridges.ts -> src/components/viewers/pdf-viewer/pdf-annotations-controller.ts -> src/components/lr-dialog.ts',
  'src/components/viewers/pdf-viewer/pdf-viewer.class.ts -> src/components/viewers/pdf-viewer/pdf-lazy-bridges.ts -> src/components/viewers/pdf-viewer/pdf-annotations-controller.ts -> src/components/lr-signature-pad.ts',
  // A source-backed XML viewer loads its virtual list with the hierarchy source runtime.
  'src/components/viewers/xml-viewer/xml-viewer.class.ts -> src/components/lr-virtual-list.ts',
];

function preview(entries, limit = 12) {
  const shown = entries.slice(0, limit).map((entry) => `    ${entry}`);
  if (entries.length > limit) shown.push(`    …and ${entries.length - limit} more`);
  return shown.join('\n');
}

/**
 * Renders an actionable diff for two lists instead of letting `assert.deepEqual` dump several
 * hundred lines of raw array. Returns `null` when the lists match exactly (order included).
 */
function describeListMismatch(label, actual, expected, hint) {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  const missing = expected.filter((entry) => !actualSet.has(entry));
  const unexpected = actual.filter((entry) => !expectedSet.has(entry));
  const sameMembers = missing.length === 0 && unexpected.length === 0;
  if (sameMembers && actual.length === expected.length && actual.every((entry, index) => entry === expected[index])) {
    return null;
  }
  const details = [`${label} (${actual.length} present, ${expected.length} expected)`];
  if (missing.length > 0) details.push(`  missing ${missing.length}:\n${preview(missing)}`);
  if (unexpected.length > 0) details.push(`  unexpected ${unexpected.length}:\n${preview(unexpected)}`);
  if (sameMembers) details.push('  entries are correct but out of order');
  if (hint) details.push(`  → ${hint}`);
  return details.join('\n');
}

function describeCountMismatch(label, actual, expected, hint) {
  if (actual === expected) return null;
  return `${label}: expected ${expected}, found ${actual}${hint ? `\n  → ${hint}` : ''}`;
}

async function checkRegistrationArchitecture() {
  const failures = [];
  const fail = (finding) => {
    if (finding) failures.push(finding);
  };

  const classFiles = await findFiles(components);
  assert.ok(classFiles.length >= 80, 'expected pure class modules for the component families');
  const sourceFiles = collectSourceFiles(sourceRoot);
  const modules = new Map(sourceFiles.map((file) => [file, readFileSync(file, 'utf8')]));
  const pathKey = (path) => path.map((file) => relative(packageRoot, file)).join(' -> ');

  const registrationPaths = findTransitiveRegistrationPaths(classFiles, modules).map(pathKey).sort();
  const eagerPathKeys = new Set(registrationPaths);
  const lazyRegistrationPaths = findTransitiveRegistrationPaths(classFiles, modules, {
    includeDynamic: true,
  })
    .map(pathKey)
    .filter((path) => !eagerPathKeys.has(path))
    .sort();
  fail(
    describeListMismatch(
      'lazy registration edges must remain limited to the documented opt-in loaders',
      lazyRegistrationPaths,
      DOCUMENTED_LAZY_REGISTRATION_EDGES,
      'a new dynamic import into a registration entry needs an explicit entry in ' +
        'DOCUMENTED_LAZY_REGISTRATION_EDGES, with the reason it stays lazy.',
    ),
  );
  if (registrationPaths.length > 0) {
    failures.push(
      `class modules must not reach registration entries at runtime (${registrationPaths.length} path(s)):\n` +
        `${preview(registrationPaths)}\n` +
        '  → move the `defineElement()` call into the sibling registration module, or import the ' +
        '`*.class.js` module instead of the registration entry.',
    );
  }

  const rootPath = join(sourceRoot, 'lyra.ts');
  const rootBarrel = await readFile(rootPath, 'utf8');
  const allowlist = await readFile(join(sourceRoot, 'internal', 'root-registration-allowlist.ts'), 'utf8');
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
  const inventorySets = inventoryRootRegistrationSets(inventory);
  const allowlistSets = parseRootRegistrationAllowlist(allowlist);
  fail(
    describeListMismatch(
      'ROOT_BARREL_TAGS must match the inventory rootIncluded entries',
      allowlistSets.rootTags,
      inventorySets.rootTags,
      REGENERATE_HINT,
    ),
  );
  fail(
    describeListMismatch(
      'ROOT_BARREL_OPTIONAL_PEER_TAGS must match the inventory optional-peer exclusions',
      allowlistSets.optionalTags,
      inventorySets.optionalTags,
      REGENERATE_HINT,
    ),
  );

  fail(
    describeListMismatch(
      'the package root (src/lyra.ts) must be registration-free',
      rootRegistrationSpecifiers(rootBarrel),
      [],
      'move the side-effect import to src/all.ts — `@aceshooting/lyra-ui/all.js` is the explicit ' +
        'compatibility entry that registers the whole root-included set.',
    ),
  );
  // The root audit deliberately does not treat a `defineElement` re-export as a registration:
  // re-exporting the registrar is the public API consumers use to define their own tags.
  const rootRegistrationPaths = findTransitiveRegistrationPaths([rootPath], modules, {
    capabilityReexportRegisters: false,
    importEvaluationOnly: true,
  })
    .map(pathKey)
    .sort();
  fail(
    describeListMismatch(
      'the package root must not reach registration entries at runtime',
      rootRegistrationPaths,
      [],
      're-export the component from its `*.class.js` module, not from the sibling registration ' +
        'entry; imperative helpers must import pure class modules and call defineElement() only ' +
        'inside the helper invocation.',
    ),
  );

  const allBarrel = await readFile(join(sourceRoot, 'all.ts'), 'utf8');
  const allSpecifiers = rootRegistrationSpecifiers(allBarrel);
  const allComponentSpecifiers = allSpecifiers.filter((specifier) => !specifier.endsWith('-register.js'));
  const duplicateAllSpecifiers = allSpecifiers.filter(
    (specifier, index) => allSpecifiers.indexOf(specifier) !== index,
  );
  if (duplicateAllSpecifiers.length > 0) {
    failures.push(
      `all.js side-effect imports must not contain duplicates:\n${preview([...new Set(duplicateAllSpecifiers)])}`,
    );
  }
  fail(
    describeListMismatch(
      'all.js must import the exact, tag-sorted root-included registration modules',
      allComponentSpecifiers,
      inventoryRootRegistrationSpecifiers(inventory),
      REGENERATE_HINT,
    ),
  );

  const ssrAllBarrel = await readFile(join(sourceRoot, 'ssr', 'all.ts'), 'utf8');
  const ssrInventorySpecifiers = inventoryAllRegistrationSpecifiers(inventory);
  const ssrAllSpecifiers = rootRegistrationSpecifiers(ssrAllBarrel, ssrInventorySpecifiers);
  const duplicateSsrSpecifiers = ssrAllSpecifiers.filter(
    (specifier, index) => ssrAllSpecifiers.indexOf(specifier) !== index,
  );
  if (duplicateSsrSpecifiers.length > 0) {
    failures.push(
      `ssr/all.js side-effect imports must not contain duplicates:\n${preview([...new Set(duplicateSsrSpecifiers)])}`,
    );
  }
  fail(
    describeListMismatch(
      'ssr/all.js must register every inventory tag, including the optional-peer families',
      ssrAllSpecifiers,
      ssrInventorySpecifiers,
      REGENERATE_HINT,
    ),
  );

  const manifest = JSON.parse(readFileSync(join(sourceRoot, '..', 'custom-elements.json'), 'utf8'));
  const manifestTags = manifest.modules
    .flatMap((module) => module.declarations ?? [])
    .filter((declaration) => declaration.customElement && declaration.tagName)
    .map((declaration) => declaration.tagName)
    .filter((tag, index, tags) => tags.indexOf(tag) === index)
    .sort();
  fail(
    describeListMismatch(
      'the component inventory must cover every manifest custom element exactly once',
      inventorySets.allTags,
      manifestTags,
      'regenerate the inventory (`pnpm run inventory`) and the manifest (`pnpm manifest`) together.',
    ),
  );
  fail(
    describeCountMismatch(
      'all.js registration count',
      allComponentSpecifiers.length,
      inventorySets.rootTags.length,
      REGENERATE_HINT,
    ),
  );

  if (failures.length > 0) {
    console.error(`registration architecture check failed (${failures.length} finding(s)):\n`);
    console.error(failures.map((finding, index) => `${index + 1}. ${finding}`).join('\n\n'));
    return false;
  }

  console.log(`registration architecture verified: ${classFiles.length} pure class modules`);
  console.log(
    `registration entries verified: registration-free root + ${inventorySets.rootTags.length} all.js + ` +
      `${inventorySets.allTags.length} ssr/all.js tags`,
  );
  return true;
}

if (isMainModule(import.meta.url)) {
  try {
    if (!(await checkRegistrationArchitecture())) process.exitCode = 1;
  } catch (error) {
    // A thrown error here is an input-shape violation (malformed inventory, unparseable source),
    // not a policy finding. Surface the message first so the failure is readable, and keep the
    // stack for genuine tooling bugs.
    console.error(`registration architecture check could not run: ${error.message}`);
    if (!(error instanceof assert.AssertionError)) console.error(error.stack);
    process.exitCode = 1;
  }
}
