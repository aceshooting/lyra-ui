#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultStringKeys, literalString, readEnglishDefaults } from './lib/message-catalog.mjs';
export { defaultStringKeys };
import { lineAtOffset, parseProgram, visitAst } from './lib/ast.mjs';

// Measured, not aspirational (see docs/agents/ci-and-gates.md on budgets that are red on day one):
// the number of `localize()` call sites whose key this script cannot resolve to a set today. It is
// a ratchet, so a new component cannot quietly widen the blind spot -- lower it when a call site
// becomes decidable, raise it (with the reason in the commit) only when a genuinely runtime key is
// unavoidable. `node scripts/check-default-strings.mjs --list-unresolved` prints the current set.
// Raised 27 -> 28: `<lr-span-waterfall>`'s duration text used to call `Intl.NumberFormat` directly,
// which silently defeated `registerLyraLocale()` and `.strings` for both its visible text and its
// `aria-label`. Routing it through the shared `durationMessageValue()` helper fixes that and makes
// it consistent with `<lr-thinking-panel>` and `<lr-tool-result-dialog>`, which already localize the
// same way -- but that helper picks its key by magnitude (ms/s/m/h) at runtime, so the call site
// cannot take a literal shape. One unavoidable runtime key traded for one real localization bug.
// Raised 28 -> 29: `<lr-diff-view>` gained the viewer-family `search()`/`searchNext()`/
// `searchPrevious()`/`clearSearch()` surface, and its `lr-search-change` announcements route
// through the shared `internal/viewer-search.ts#announceSearchResult()` helper exactly like
// `<lr-ebook-viewer>`'s existing occurrence -- that helper takes a `localize` callback parameter,
// so its call site's key argument is a forwarded parameter, not a literal, by construction.
// Bare `localize()` calls now count (+1), and `<lr-chart>` names its type through a literal
// switch (-1).
// Lowered 29 -> 25: `<lr-agent-run>`'s status text, the shared short-duration formatter (waterfall
// and thinking-panel durations) and `<lr-pagination>`'s plural text now take decidable shapes (-5);
// `<lr-qr-code>` stores its error message key and localizes it at render (+1).
// Raised 25 -> 28: the optional-renderer controllers of `<lr-image-viewer>`, `<lr-video>` and
// `<lr-graph>` receive `localize` as a forwarding callback whose key parameter is a closed
// Engine3dMessageKey union (+3); their fallback notices read literal tables and stay decidable.
// Measured 19 unresolved after resolving local aliases and finite imported callback keys.
// Raised 19 -> 20: `<lr-style-panel>` localizes each look's label key from the shared look table (+1).
// Measured 25 after resolving options-object forwarding callbacks on exported helpers/controllers
// and narrow imported literal-union key types (excluding the open catalog-wide `LyraMessageKey`):
// remaining indirect forwarders are chart host adapters, gantt/heatmap field forwarders,
// color-picker's surfaceOptions() factory, combobox status-text forwarding, and TableViewerController.
// Lowered 25 -> 10, the measured count. Fifteen free places had let a computed key into the shared
// duration formatter; the string slices of its 13 callers then took 103 messages they never show.
const UNRESOLVED_CEILING = 10;

const componentsRoot = fileURLToPath(new URL('../src/components/', import.meta.url));
const internalRoot = fileURLToPath(new URL('../src/internal/', import.meta.url));
const packageRoot = fileURLToPath(new URL('../', import.meta.url));

/** Wrappers TypeScript puts around an expression without changing the value it produces. */
const TRANSPARENT = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'TSInstantiationExpression',
  'ParenthesizedExpression',
]);

const unwrap = (node) => {
  let current = node;
  while (current && TRANSPARENT.has(current.type)) current = current.expression;
  return current;
};

/** Read an object made entirely of string-valued data properties. */
function stringTable(node) {
  if (node?.type !== 'ObjectExpression' || node.properties.length === 0) return undefined;
  const byProperty = new Map();
  for (const property of node.properties) {
    const value = property.type === 'Property' && !property.computed ? literalString(property.value) : undefined;
    const name =
      property.type === 'Property' && !property.computed
        ? property.key.type === 'Identifier'
          ? property.key.name
          : property.key.type === 'Literal'
            ? String(property.key.value)
            : undefined
        : undefined;
    // One non-literal member and the table stops being a closed set of keys, so the whole
    // constant is dropped rather than half-resolved into a misleadingly short list.
    if (value === undefined || name === undefined) {
      return undefined;
    }
    byProperty.set(name, value);
  }
  return byProperty;
}

/** The keys one initializer holds, when it is a string literal or a table of them. */
function stringConstant(init) {
  const value = unwrap(init);
  const scalar = literalString(value);
  if (scalar !== undefined) return { scalar, byProperty: new Map(), values: [scalar] };
  const byProperty = stringTable(value);
  return byProperty && { byProperty, values: [...byProperty.values()] };
}

/**
 * `Map<name, {scalar?: string, byProperty: Map<string, string>, values: string[]}>` for every
 * module-level `const` whose value is a string literal or an object literal of string literals.
 *
 * These are the lookup tables the dynamic call sites read from (`STATUS_KEY[this.phase]`,
 * `KIND_LABEL_KEY[k]`, `keys[name]!`). Every value in such a table is a key that can actually reach
 * `localize()`, so resolving the table resolves the call site to a small, exact set.
 */
export function stringConstants(program) {
  const constants = new Map();
  for (const statement of program.body ?? []) {
    const exported = statement.type === 'ExportNamedDeclaration';
    const declaration = exported ? statement.declaration : statement;
    // Only a module-level `const` keeps its value for every reader: `let`/`var` are reassignable and
    // a function's own locals are resolved from the call site instead (see `lexicalConstants`).
    if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
    for (const { id, init } of declaration.declarations) {
      const constant = id.type === 'Identifier' ? stringConstant(init) : undefined;
      // Names another module can import, so the runner can resolve a shared table
      // (`FILE_SIZE_UNIT_KEYS`, declared once beside <lr-attachment-chip> and read by five components).
      if (constant) constants.set(id.name, { ...constant, exported });
    }
  }
  return constants;
}

/**
 * The complete set of keys an expression can hand to `localize()`, or `undefined` when that set is
 * not statically decidable.
 *
 * `undefined` is the important half. Before this existed, every non-literal argument was silently
 * treated as "nothing to check", so 131 of 1739 call sites — every ternary, every lookup table, and
 * the components whose whole localized surface is a table read (`lr-browser-frame`,
 * `lr-agent-trace`, `lr-tool-result-dialog`) — were invisible to a gate whose entire job is
 * catching a key with no English default. Resolving what is decidable and *counting* what is not is
 * the difference between a gate that is quiet because the code is clean and a gate that is quiet
 * because it is not looking.
 */
export function resolveKeys(node, constants) {
  const expression = unwrap(node);
  if (!expression) return undefined;
  const literal = literalString(expression);
  if (literal !== undefined) return [literal];

  const union = (...groups) => {
    if (groups.some((group) => group === undefined)) return undefined;
    return [...new Set(groups.flat())];
  };

  switch (expression.type) {
    case 'ConditionalExpression':
      // `cond ? 'a' : 'b'`, nested arbitrarily deep -- both arms are reachable, so both count.
      return union(
        resolveKeys(expression.consequent, constants),
        resolveKeys(expression.alternate, constants),
      );
    case 'LogicalExpression':
      // `TABLE[x] ?? TABLE.fallback`, `a || 'b'`. `&&` yields its right side when truthy; its left
      // side only surfaces when falsy, which is never a usable key, so only the right side counts.
      return expression.operator === '&&'
        ? resolveKeys(expression.right, constants)
        : union(resolveKeys(expression.left, constants), resolveKeys(expression.right, constants));
    case 'BinaryExpression': {
      if (expression.operator !== '+') return undefined;
      const left = resolveKeys(expression.left, constants);
      const right = resolveKeys(expression.right, constants);
      if (!left || !right) return undefined;
      return [...new Set(left.flatMap((prefix) => right.map((suffix) => prefix + suffix)))];
    }
    case 'TemplateLiteral': {
      // `\`prefix${suffixExpression}\`` -- resolvable exactly when every hole is.
      let combinations = [expression.quasis[0]?.value.cooked ?? ''];
      for (const [index, hole] of expression.expressions.entries()) {
        const resolved = resolveKeys(hole, constants);
        if (!resolved) return undefined;
        const tail = expression.quasis[index + 1]?.value.cooked ?? '';
        combinations = combinations.flatMap((prefix) =>
          resolved.map((piece) => `${prefix}${piece}${tail}`),
        );
      }
      return [...new Set(combinations)];
    }
    case 'MemberExpression': {
      const object = unwrap(expression.object);
      const byProperty = object?.type === 'Identifier'
        ? constants.get(object.name)?.byProperty
        : stringTable(object);
      if (!byProperty) return undefined;
      // `TABLE[whatever]` can produce any value in the table; `TABLE.named` produces exactly one.
      if (expression.computed) return [...new Set(byProperty.values())];
      const property =
        expression.property?.type === 'Identifier'
          ? expression.property.name
          : expression.property?.type === 'Literal'
            ? String(expression.property.value)
            : undefined;
      const value = property === undefined ? undefined : byProperty.get(property);
      return value === undefined ? undefined : [value];
    }
    case 'Identifier': {
      const constant = constants.get(expression.name);
      return constant?.scalar === undefined ? constant?.keys?.() : [constant.scalar];
    }
    default:
      return undefined;
  }
}

const lineAt = lineAtOffset;

/** Add bindings from parameters and declarations, dropping destructured property names. */
function collectBindings(pattern, names) {
  switch (pattern?.type) {
    case 'Identifier':
      names.add(pattern.name);
      break;
    case 'TSParameterProperty':
      collectBindings(pattern.parameter, names);
      break;
    case 'RestElement':
      collectBindings(pattern.argument, names);
      break;
    case 'AssignmentPattern':
      collectBindings(pattern.left, names);
      break;
    case 'ArrayPattern':
      for (const element of pattern.elements) collectBindings(element, names);
      break;
    case 'ObjectPattern':
      for (const property of pattern.properties) {
        collectBindings(property.type === 'Property' ? property.value : property, names);
      }
      break;
  }
}

/** Whether `pattern` binds `name`. */
function binds(pattern, name) {
  const names = new Set();
  collectBindings(pattern, names);
  return names.has(name);
}

/** How `statements` declare `name` directly: its `const` initializer, `opaque`, or not at all. */
function declarationIn(statements, name) {
  for (const statement of statements) {
    const declaration = statement.declaration ?? statement;
    if (declaration.type === 'VariableDeclaration') {
      const binding = declaration.declarations.find((item) => binds(item.id, name));
      if (!binding) continue;
      return declaration.kind === 'const' && binding.id.type === 'Identifier' ? { init: binding.init } : { opaque: true };
    }
    if (['FunctionDeclaration', 'ClassDeclaration', 'TSEnumDeclaration'].includes(declaration.type) && binds(declaration.id, name)) {
      return { opaque: true };
    }
  }
  return undefined;
}

/** A `var` anywhere in `body`, outside nested functions, is bound in the whole function. */
function hoistsVar(body, name) {
  if (!body || typeof body !== 'object') return false;
  if (Array.isArray(body)) return body.some((child) => hoistsVar(child, name));
  if (body.type?.includes('Function') || body.type?.startsWith('Class')) return false;
  if (body.type === 'VariableDeclaration' && body.kind === 'var') return body.declarations.some((item) => binds(item.id, name));
  return Object.values(body).some((child) => hoistsVar(child, name));
}

/** The innermost binding of `name` visible at `node`, stopping short of the module scope. */
function localBinding(name, node, parents) {
  for (let scope = parents.get(node); scope && scope.type !== 'Program'; scope = parents.get(scope)) {
    if (scope.type === 'BlockStatement' || scope.type === 'StaticBlock') {
      const found = declarationIn(scope.body, name);
      if (found) return found;
    } else if (scope.type === 'SwitchStatement') {
      const found = declarationIn(scope.cases.flatMap((branch) => branch.consequent), name);
      if (found) return found;
    } else if (scope.type.includes('Function')) {
      if ((scope.params ?? []).some((parameter) => binds(parameter, name)) || binds(scope.id, name) ||
        hoistsVar(scope.body?.body, name)) return { opaque: true };
    } else if (scope.type.startsWith('For')) {
      const declaration = scope.init ?? scope.left;
      if (declaration?.type === 'VariableDeclaration' && declarationIn([declaration], name)) return { opaque: true };
    } else if ((scope.type === 'CatchClause' && binds(scope.param, name)) ||
      (scope.type === 'ClassExpression' && binds(scope.id, name))) return { opaque: true };
  }
  return undefined;
}

/**
 * The constants as an expression at `node` sees them: a local `const` by its own initializer, any
 * other local binding as unknown, and everything else from the module-level `constants`. `resolving`
 * holds the initializers being resolved on this path, so a cyclic declaration reads as unknown.
 */
function lexicalConstants(node, constants, parents, resolving = []) {
  return {
    get(name) {
      const binding = localBinding(name, node, parents);
      if (!binding) return constants.get(name);
      if (binding.opaque || !binding.init || resolving.includes(binding.init)) return undefined;
      return stringConstant(binding.init) ??
        { keys: () => resolveKeys(binding.init, lexicalConstants(binding.init, constants, parents, [...resolving, binding.init])) };
    },
  };
}

function buildParents(program) {
  const parents = new WeakMap();
  visitAst(program, (node) => {
    for (const child of Object.values(node)) {
      for (const item of Array.isArray(child) ? child : [child]) {
        if (item?.type) parents.set(item, node);
      }
    }
  });
  return parents;
}

function moduleConstantsFor(program, sharedConstants) {
  const declared = [...sharedConstants.keys()].filter((name) => declarationIn(program.body, name));
  const constants = new Map(sharedConstants);
  for (const name of declared) constants.delete(name);
  for (const [name, constant] of stringConstants(program)) constants.set(name, constant);
  return constants;
}

function propertyKeyName(node) {
  if (!node || node.computed) return undefined;
  const key = node.key ?? node.property;
  if (key?.type === 'Identifier') return key.name;
  if (key?.type === 'Literal' && typeof key.value === 'string') return key.value;
  return undefined;
}

function literalTypeKeys(type) {
  if (!type) return undefined;
  const members = type.type === 'TSUnionType' ? type.types : [type];
  const keys = members.map((member) =>
    member.type === 'TSLiteralType' ? literalString(member.literal) : undefined
  );
  return keys.every((key) => key !== undefined) ? keys : undefined;
}

/** Exported non-generic string-literal union type aliases in one module. */
function exportedLiteralTypes(program) {
  const exported = new Map();
  for (const statement of program.body) {
    if (statement.type !== 'ExportNamedDeclaration') continue;
    const declaration = statement.declaration;
    if (declaration?.type !== 'TSTypeAliasDeclaration' || declaration.typeParameters) continue;
    // `LyraMessageKey` is the catalog-wide open key union (equivalent to `keyof LyraLocaleStrings`),
    // not a narrowed feature-specific union; resolving it would hide genuinely open forwarders.
    if (declaration.id.name === 'LyraMessageKey') continue;
    const keys = literalTypeKeys(declaration.typeAnnotation);
    if (keys) exported.set(declaration.id.name, keys);
  }
  return exported;
}

/** Local and imported non-generic string-literal union type aliases visible in `program`. */
function visibleLiteralTypes(program, file, typeModules) {
  const types = new Map();
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') continue;
    const specifier = literalString(statement.source);
    if (!specifier?.startsWith('.') || !specifier.endsWith('.js')) continue;
    const imported = typeModules.get(join(dirname(file), specifier.replace(/\.js$/, '.ts')));
    if (!imported) continue;
    for (const entry of statement.specifiers) {
      if (entry.type !== 'ImportSpecifier') continue;
      const keys = imported.get(entry.imported.name);
      if (keys) types.set(entry.local.name, keys);
    }
  }
  for (const statement of program.body) {
    const declaration = statement.declaration ?? statement;
    if (declaration.type !== 'TSTypeAliasDeclaration' || declaration.typeParameters) continue;
    const keys = literalTypeKeys(declaration.typeAnnotation);
    if (keys) types.set(declaration.id.name, keys);
  }
  return types;
}

function resolveTypeKeys(type, types) {
  if (!type) return undefined;
  if (type.type === 'TSTypeReference' && !type.typeArguments && type.typeName?.type === 'Identifier') {
    return types.get(type.typeName.name);
  }
  return literalTypeKeys(type);
}

function isValueReference(node, parent, parents) {
  if (!parent) return false;
  if (parent.type.startsWith('TS') && parent.type !== 'TSAsExpression' &&
      parent.type !== 'TSSatisfiesExpression' && parent.type !== 'TSNonNullExpression' &&
      parent.type !== 'TSTypeAssertion' && parent.type !== 'TSInstantiationExpression') {
    return false;
  }
  if (parent.type === 'MemberExpression' && parent.property === node && !parent.computed) return false;
  if (parent.type === 'Property') {
    if (parents?.get(parent)?.type === 'ObjectPattern') return false;
    if (parent.key === node && !parent.computed && parent.value !== node) return false;
  }
  if (parent.type === 'MethodDefinition' && parent.key === node && !parent.computed) return false;
  if (parent.type === 'PropertyDefinition' && parent.key === node && !parent.computed) return false;
  if ((parent.type === 'FunctionDeclaration' || parent.type === 'FunctionExpression' ||
       parent.type === 'ClassDeclaration' || parent.type === 'ClassExpression') && parent.id === node) return false;
  if (parent.type === 'VariableDeclarator' && parent.id === node) return false;
  if (parent.type === 'LabeledStatement' || parent.type === 'BreakStatement' || parent.type === 'ContinueStatement') {
    return false;
  }
  if (parent.type === 'ObjectPattern' || parent.type === 'ArrayPattern' || parent.type === 'RestElement') return false;
  if (parent.type === 'AssignmentPattern' && parent.left === node) return false;
  if (parent.type.includes('Function') && (parent.params ?? []).includes(node)) return false;
  if (parent.type === 'CatchClause' && parent.param === node) return false;
  return true;
}

function isShadowedInside(node, root, name, parents) {
  for (let scope = parents.get(node); scope && scope !== root; scope = parents.get(scope)) {
    if (scope.type === 'BlockStatement' || scope.type === 'StaticBlock') {
      if (declarationIn(scope.body, name)) return true;
    } else if (scope.type === 'SwitchStatement') {
      if (declarationIn(scope.cases.flatMap((branch) => branch.consequent), name)) return true;
    } else if (scope.type.includes('Function')) {
      if ((scope.params ?? []).some((parameter) => binds(parameter, name)) || binds(scope.id, name) ||
        hoistsVar(scope.body?.body, name)) return true;
    } else if (scope.type.startsWith('For')) {
      const declaration = scope.init ?? scope.left;
      if (declaration?.type === 'VariableDeclaration' && declarationIn([declaration], name)) return true;
    } else if ((scope.type === 'CatchClause' && binds(scope.param, name)) ||
      (scope.type === 'ClassExpression' && binds(scope.id, name))) {
      return true;
    }
  }
  return false;
}

/** A callback whose only value uses are direct calls with decidable keys needs no type inference. */
function directCallbackKeys(body, name, constants, parents) {
  const keys = new Set();
  let calls = 0;
  let failed = false;
  visitAst(body, (node) => {
    if (failed || node.type !== 'Identifier' || node.name !== name) return;
    const parent = parents.get(node);
    if (!isValueReference(node, parent, parents) || isShadowedInside(node, body, name, parents)) return;
    if (parent?.type !== 'CallExpression' || parent.callee !== node) {
      failed = true;
      return;
    }
    const resolved = resolveKeys(parent.arguments[0], lexicalConstants(parent, constants, parents));
    if (!resolved || resolved.length === 0) {
      failed = true;
      return;
    }
    calls += 1;
    for (const key of resolved) keys.add(key);
  });
  return !failed && calls > 0 ? [...keys] : undefined;
}

function destructuredPropertyBinding(pattern, propName) {
  let bound;
  let hasRest = false;
  for (const property of pattern.properties ?? []) {
    if (property.type === 'RestElement') {
      hasRest = true;
      continue;
    }
    if (property.type !== 'Property' || propertyKeyName(property) !== propName) continue;
    const target = property.value?.type === 'AssignmentPattern' ? property.value.left : property.value;
    if (target?.type !== 'Identifier') return { unsafe: true };
    bound = target.name;
  }
  if (!bound && hasRest) return { unsafe: true };
  return { bound };
}

/**
 * Traces an options-object holder (either a parameter identifier or a `this.<field>` / `this.#<field>`
 * property) through its scope and any same-module helper functions it is passed to, proving that
 * `propName` never escapes and every invocation carries statically decidable keys.
 */
function traceOptionsHolderKeys(
  scopeNode,
  matcher,
  propName,
  constants,
  parents,
  localFunctions,
  visited = new Set(),
  requireCalls = true,
) {
  const keys = new Set();
  let calls = 0;
  let failed = false;

  const consumeObjectPattern = (pattern, bindingScope) => {
    const { bound, unsafe } = destructuredPropertyBinding(pattern, propName);
    if (unsafe) {
      failed = true;
      return;
    }
    if (!bound) return;
    const resolved = directCallbackKeys(bindingScope, bound, constants, parents);
    if (!resolved) {
      failed = true;
      return;
    }
    calls += 1;
    for (const key of resolved) keys.add(key);
  };

  visitAst(scopeNode, (node) => {
    if (failed || !matcher(node)) return;
    const parent = parents.get(node);
    if (parent?.type === 'MemberExpression' && parent.object === node) {
      if (parent.computed) {
        failed = true;
        return;
      }
      const accessed = propertyKeyName(parent);
      if (accessed !== propName) return;
      const call = parents.get(parent);
      if (call?.type !== 'CallExpression' || call.callee !== parent) {
        failed = true;
        return;
      }
      const resolved = resolveKeys(call.arguments[0], lexicalConstants(call, constants, parents));
      if (!resolved || resolved.length === 0) {
        failed = true;
        return;
      }
      calls += 1;
      for (const key of resolved) keys.add(key);
      return;
    }
    if (parent?.type === 'VariableDeclarator' && parent.init === node && parent.id?.type === 'ObjectPattern') {
      const declaration = parents.get(parent);
      const block = parents.get(declaration);
      if (!block) {
        failed = true;
        return;
      }
      consumeObjectPattern(parent.id, block);
      return;
    }
    if (parent?.type === 'CallExpression' && parent.callee?.type === 'Identifier') {
      const argIndex = parent.arguments.indexOf(node);
      if (argIndex >= 0 && !parent.arguments.slice(0, argIndex).some(({ type }) => type === 'SpreadElement')) {
        const helper = localFunctions.get(parent.callee.name);
        const helperParam = helper?.params[argIndex];
        const visitKey = helper ? `${helper.id.name}:${argIndex}` : undefined;
        if (helper && helperParam) {
          if (visited.has(visitKey)) return;
          visited.add(visitKey);
          const nested = optionsParamCallbackKeys(
            helper.body,
            helperParam,
            propName,
            constants,
            parents,
            localFunctions,
            visited,
            false,
          );
          if (!nested) {
            failed = true;
            return;
          }
          if (nested.length > 0) calls += 1;
          for (const key of nested) keys.add(key);
          return;
        }
      }
    }
    failed = true;
  });

  if (failed) return undefined;
  return calls > 0 || !requireCalls ? [...keys] : undefined;
}

function optionsParamCallbackKeys(
  body,
  param,
  propName,
  constants,
  parents,
  localFunctions,
  visited = new Set(),
  requireCalls = true,
) {
  const target = param.type === 'AssignmentPattern' ? param.left : param;
  if (target.type === 'ObjectPattern') {
    const { bound, unsafe } = destructuredPropertyBinding(target, propName);
    if (unsafe) return undefined;
    if (!bound) return requireCalls ? undefined : [];
    return directCallbackKeys(body, bound, constants, parents);
  }
  if (target.type !== 'Identifier') return undefined;
  const paramName = target.name;
  return traceOptionsHolderKeys(
    body,
    (node) =>
      node.type === 'Identifier' &&
      node.name === paramName &&
      isValueReference(node, parents.get(node), parents) &&
      !isShadowedInside(node, body, paramName, parents),
    propName,
    constants,
    parents,
    localFunctions,
    visited,
    requireCalls,
  );
}

/** Identifies the single `this.<field>` / `this.#<field>` where a constructor stores `rawParam`. */
function constructorStoredField(ctorBody, rawParam, parents) {
  const isParamProperty = rawParam.type === 'TSParameterProperty';
  const param = isParamProperty ? rawParam.parameter : rawParam;
  const target = param.type === 'AssignmentPattern' ? param.left : param;
  if (target.type !== 'Identifier') return undefined;
  const paramName = target.name;
  let field = isParamProperty ? { name: paramName, private: false } : undefined;
  let unsafe = false;
  visitAst(ctorBody, (node) => {
    if (unsafe || node.type !== 'Identifier' || node.name !== paramName) return;
    const parent = parents.get(node);
    if (!isValueReference(node, parent, parents) || isShadowedInside(node, ctorBody, paramName, parents)) return;
    if (
      parent?.type === 'AssignmentExpression' &&
      parent.operator === '=' &&
      parent.right === node &&
      parent.left?.type === 'MemberExpression' &&
      !parent.left.computed &&
      parent.left.object?.type === 'ThisExpression' &&
      (parent.left.property?.type === 'Identifier' || parent.left.property?.type === 'PrivateIdentifier')
    ) {
      const next = {
        name: parent.left.property.name,
        private: parent.left.property.type === 'PrivateIdentifier',
      };
      if (field && (field.name !== next.name || field.private !== next.private)) {
        unsafe = true;
      } else {
        field = next;
      }
      return;
    }
    // Reading an unrelated property of the options object during construction is harmless; passing
    // the options object or its callback anywhere else fails closed.
    if (parent?.type === 'MemberExpression' && parent.object === node && !parent.computed) return;
    unsafe = true;
  });
  return unsafe ? undefined : field;
}

function classOptionsCallbackKeys(
  classBody,
  ctorBody,
  rawParam,
  propName,
  constants,
  parents,
  localFunctions,
) {
  const field = constructorStoredField(ctorBody, rawParam, parents);
  if (!field) return undefined;
  const param = rawParam.type === 'TSParameterProperty' ? rawParam.parameter : rawParam;
  const target = param.type === 'AssignmentPattern' ? param.left : param;
  const paramName = target.type === 'Identifier' ? target.name : undefined;
  // Also reject direct constructor-body reads of `paramName.<propName>` unless they are decidable calls.
  let ctorFailed = false;
  const ctorKeys = new Set();
  let ctorCalls = 0;
  if (paramName) {
    visitAst(ctorBody, (node) => {
      if (ctorFailed || node.type !== 'Identifier' || node.name !== paramName) return;
      const parent = parents.get(node);
      if (!isValueReference(node, parent, parents) || isShadowedInside(node, ctorBody, paramName, parents)) return;
      if (parent?.type === 'MemberExpression' && parent.object === node && propertyKeyName(parent) === propName) {
        const call = parents.get(parent);
        if (call?.type !== 'CallExpression' || call.callee !== parent) {
          ctorFailed = true;
          return;
        }
        const resolved = resolveKeys(call.arguments[0], lexicalConstants(call, constants, parents));
        if (!resolved || resolved.length === 0) {
          ctorFailed = true;
          return;
        }
        ctorCalls += 1;
        for (const key of resolved) ctorKeys.add(key);
      }
    });
  }
  if (ctorFailed) return undefined;

  const isFieldRead = (node) => {
    if (
      node.type !== 'MemberExpression' ||
      node.computed ||
      node.object?.type !== 'ThisExpression' ||
      node.property?.name !== field.name ||
      (field.private ? node.property.type !== 'PrivateIdentifier' : node.property.type !== 'Identifier')
    ) {
      return false;
    }
    const parent = parents.get(node);
    // Ignore the constructor's own `this.<field> = param` initialization.
    if (parent?.type === 'AssignmentExpression' && parent.left === node) return false;
    return true;
  };

  const bodyKeys = traceOptionsHolderKeys(
    classBody,
    isFieldRead,
    propName,
    constants,
    parents,
    localFunctions,
  );
  if (bodyKeys) return [...new Set([...ctorKeys, ...bodyKeys])];
  return ctorCalls > 0 ? [...ctorKeys] : undefined;
}

function collectObjectPropertyTypes(typeNode, objectTypes) {
  if (!typeNode) return undefined;
  if (typeNode.type === 'TSTypeLiteral') {
    const props = new Map();
    for (const member of typeNode.members ?? []) {
      if (member.type !== 'TSPropertySignature') continue;
      const name = propertyKeyName(member);
      const annotation = member.typeAnnotation?.typeAnnotation;
      if (name && annotation) props.set(name, annotation);
    }
    return props.size > 0 ? props : undefined;
  }
  if (typeNode.type === 'TSTypeReference' && typeNode.typeName?.type === 'Identifier') {
    return objectTypes.get(typeNode.typeName.name);
  }
  return undefined;
}

function unwrapFunctionType(typeNode, functionTypes) {
  if (!typeNode) return undefined;
  if (typeNode.type === 'TSFunctionType' && !typeNode.typeParameters) return typeNode;
  if (typeNode.type === 'TSTypeReference' && !typeNode.typeArguments && typeNode.typeName?.type === 'Identifier') {
    return functionTypes.get(typeNode.typeName.name);
  }
  return undefined;
}

/** Collect explicit string-literal unions and direct callback keys for exported functions and classes. */
function exportedCallbackKeys(program, file = 'module.ts', sharedConstants = new Map(), typeModules = new Map()) {
  const types = visibleLiteralTypes(program, file, typeModules);
  const functionTypes = new Map();
  const objectTypes = new Map();
  const localFunctions = new Map();
  for (const statement of program.body) {
    const declaration = statement.declaration ?? statement;
    if (declaration?.type === 'TSTypeAliasDeclaration') {
      if (!declaration.typeParameters && declaration.typeAnnotation?.type === 'TSFunctionType' && !declaration.typeAnnotation.typeParameters) {
        functionTypes.set(declaration.id.name, declaration.typeAnnotation);
      } else if (declaration.typeAnnotation?.type === 'TSTypeLiteral') {
        const props = collectObjectPropertyTypes(declaration.typeAnnotation, objectTypes);
        if (props) objectTypes.set(declaration.id.name, props);
      }
    } else if (declaration?.type === 'TSInterfaceDeclaration') {
      const props = new Map();
      for (const member of declaration.body?.body ?? []) {
        if (member.type !== 'TSPropertySignature') continue;
        const name = propertyKeyName(member);
        const annotation = member.typeAnnotation?.typeAnnotation;
        if (name && annotation) props.set(name, annotation);
      }
      if (props.size > 0) objectTypes.set(declaration.id.name, props);
    } else if (declaration?.type === 'FunctionDeclaration' && declaration.id?.name) {
      localFunctions.set(declaration.id.name, declaration);
    }
  }
  const constants = moduleConstantsFor(program, sharedConstants);
  const parents = buildParents(program);
  const callbacks = new Map();

  const analyzeParam = (rawParam, ownerKind, ownerBody, ctorBody) => {
    const param = rawParam.type === 'TSParameterProperty' ? rawParam.parameter : rawParam;
    const target = param.type === 'AssignmentPattern' ? param.left : param;
    const paramType = param.typeAnnotation?.typeAnnotation ?? target.typeAnnotation?.typeAnnotation;

    const fnType = unwrapFunctionType(paramType, functionTypes);
    if (fnType) {
      const keys = resolveTypeKeys(fnType.params[0]?.typeAnnotation?.typeAnnotation, types);
      if (keys) return { direct: keys };
    }
    if (ownerKind === 'function' && target.type === 'Identifier' && paramType) {
      const direct = directCallbackKeys(ownerBody, target.name, constants, parents);
      if (direct) return { direct };
    }

    const propTypes = collectObjectPropertyTypes(paramType, objectTypes);
    if (!propTypes) return undefined;
    const properties = new Map();
    for (const [propName, rawPropType] of propTypes) {
      const propFn = unwrapFunctionType(rawPropType, functionTypes);
      if (!propFn) continue;
      const explicit = resolveTypeKeys(propFn.params[0]?.typeAnnotation?.typeAnnotation, types);
      if (explicit) {
        properties.set(propName, explicit);
        continue;
      }
      const direct = ownerKind === 'class'
        ? classOptionsCallbackKeys(ownerBody, ctorBody, rawParam, propName, constants, parents, localFunctions)
        : optionsParamCallbackKeys(ownerBody, rawParam, propName, constants, parents, localFunctions);
      if (direct) properties.set(propName, direct);
    }
    return properties.size > 0 ? { properties } : undefined;
  };

  for (const statement of program.body) {
    if (statement.type !== 'ExportNamedDeclaration') continue;
    const declaration = statement.declaration;
    if (declaration?.type === 'FunctionDeclaration' && declaration.id?.name) {
      const parameters = declaration.params.map((parameter) =>
        analyzeParam(parameter, 'function', declaration.body, undefined),
      );
      if (parameters.some(Boolean)) callbacks.set(declaration.id.name, parameters);
    } else if (declaration?.type === 'ClassDeclaration' && declaration.id?.name) {
      const ctor = declaration.body?.body?.find(
        (member) => member.type === 'MethodDefinition' && member.kind === 'constructor',
      );
      if (!ctor?.value) continue;
      const parameters = ctor.value.params.map((parameter) =>
        analyzeParam(parameter, 'class', declaration.body, ctor.value.body),
      );
      if (parameters.some(Boolean)) callbacks.set(declaration.id.name, parameters);
    }
  }
  return callbacks;
}

function importedCallbackKeys(program, file, modules, localBindings) {
  const callbacks = new Map();
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    const specifier = literalString(statement.source);
    if (!specifier?.startsWith('.') || !specifier.endsWith('.js')) continue;
    const functions = modules.get(join(dirname(file), specifier.replace(/\.js$/, '.ts')));
    if (!functions) continue;
    for (const entry of statement.specifiers) {
      if (entry.type !== 'ImportSpecifier' || entry.importKind === 'type' || localBindings.has(entry.local.name)) continue;
      const parameters = functions.get(entry.imported.name);
      if (parameters) callbacks.set(entry.local.name, parameters);
    }
  }
  return callbacks;
}

function forwardedKeys(argument, call, parents, callbacks, types) {
  const expression = unwrap(argument);
  const arrow = parents.get(call);
  if (expression?.type !== 'Identifier' || arrow?.type !== 'ArrowFunctionExpression' ||
      arrow.body !== call || arrow.params[0]?.type !== 'Identifier' ||
      arrow.params[0].name !== expression.name) return undefined;
  const annotated = resolveTypeKeys(arrow.params[0].typeAnnotation?.typeAnnotation, types);
  if (annotated) return annotated;
  const parent = parents.get(arrow);
  if (parent?.type === 'CallExpression' && parent.callee.type === 'Identifier') {
    const index = parent.arguments.indexOf(arrow);
    if (index < 0 || parent.arguments.slice(0, index).some(({ type }) => type === 'SpreadElement')) {
      return undefined;
    }
    return callbacks.get(parent.callee.name)?.[index]?.direct;
  }
  if (parent?.type === 'Property' && !parent.computed && parent.value === arrow) {
    const propName = propertyKeyName(parent);
    const object = parents.get(parent);
    const invocation = parents.get(object);
    if (!propName || object?.type !== 'ObjectExpression' ||
        (invocation?.type !== 'CallExpression' && invocation?.type !== 'NewExpression') ||
        invocation.callee.type !== 'Identifier') return undefined;
    const index = invocation.arguments.indexOf(object);
    if (index < 0 || invocation.arguments.slice(0, index).some(({ type }) => type === 'SpreadElement')) {
      return undefined;
    }
    return callbacks.get(invocation.callee.name)?.[index]?.properties?.get(propName);
  }
  return undefined;
}

/**
 * Every `localize()` call in `source` as `{ keys, line, expression }`.
 *
 * `keys` is `undefined` for a call whose argument is not statically decidable (a bare parameter, a
 * property read off a runtime object). Those are the calls the gate cannot vouch for, and the
 * runner counts and lists them rather than passing over them in silence.
 */
export function localizeCalls(
  source,
  file = 'component.ts',
  sharedConstants = new Map(),
  callbackModules = new Map(),
  program = parseProgram(file, source),
  typeModules = new Map(),
) {
  // A module's own declarations win; the shared pool only fills in names it imported.
  const constants = moduleConstantsFor(program, sharedConstants);
  const types = visibleLiteralTypes(program, file, typeModules);
  const calls = [];
  const callExpressions = [];
  const parents = new WeakMap();
  const localBindings = new Set();
  visitAst(program, (node) => {
    for (const child of Object.values(node)) {
      for (const item of Array.isArray(child) ? child : [child]) {
        if (item?.type) parents.set(item, node);
      }
    }
    if (node.type === 'CallExpression') callExpressions.push(node);
    if (node.type === 'VariableDeclarator') {
      const statement = parents.get(parents.get(node));
      if (statement?.type !== 'Program' && statement?.type !== 'ExportNamedDeclaration') {
        collectBindings(node.id, localBindings);
      }
    }
    if (node.type.includes('Function')) {
      for (const parameter of node.params ?? []) collectBindings(parameter, localBindings);
      collectBindings(node.id, localBindings);
    }
    if (node.type === 'CatchClause') collectBindings(node.param, localBindings);
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      collectBindings(node.id, localBindings);
    }
  });
  const callbacks = importedCallbackKeys(program, file, callbackModules, localBindings);
  for (const node of callExpressions) {
    // Helpers that receive `localize` as a parameter call it bare.
    const memberCall =
      node.callee?.type === 'MemberExpression' &&
      !node.callee.computed &&
      node.callee.property?.type === 'Identifier' &&
      node.callee.property.name === 'localize';
    const bareCall = node.callee?.type === 'Identifier' && node.callee.name === 'localize';
    if (!memberCall && !bareCall) continue;
    const argument = node.arguments?.[0];
    const keys = resolveKeys(argument, lexicalConstants(node, constants, parents)) ??
      forwardedKeys(argument, node, parents, callbacks, types);
    calls.push({
      keys: keys && keys.length > 0 ? keys : undefined,
      line: lineAt(source, node.start ?? 0),
      expression:
        argument === undefined
          ? '(no argument)'
          : source.slice(argument.start ?? 0, argument.end ?? 0).replace(/\s+/g, ' ').trim(),
    });
  }
  return calls;
}

/**
 * The statically resolved keys only, flattened — the shape the original literal-only helper
 * returned, kept because it is what the freshness tooling and the self-test read.
 */
export function literalLocalizeCalls(source, file = 'component.ts', sharedConstants = new Map()) {
  return localizeCalls(source, file, sharedConstants)
    .filter(({ keys }) => keys !== undefined)
    .flatMap(({ keys, line }) => keys.map((key) => ({ key, line })));
}

/** The calls whose argument no static analysis of this file can pin down. */
export function unresolvedLocalizeCalls(source, file = 'component.ts', sharedConstants = new Map()) {
  return localizeCalls(source, file, sharedConstants).filter(({ keys }) => keys === undefined);
}

/**
 * The exported string tables of every scanned module, keyed by name.
 *
 * A name declared differently in two modules is dropped rather than merged: an over-wide key set
 * would invent findings, and "cannot resolve this" is the honest answer when two files disagree.
 * An entry may carry its already parsed `program`.
 */
export function sharedStringConstants(componentSources) {
  const shared = new Map();
  const conflicting = new Set();
  for (const { file, source, program = parseProgram(file, source) } of componentSources) {
    for (const [name, constant] of stringConstants(program)) {
      if (!constant.exported || conflicting.has(name)) continue;
      const existing = shared.get(name);
      if (!existing) {
        shared.set(name, constant);
      } else if (existing.values.join('\u0000') !== constant.values.join('\u0000')) {
        conflicting.add(name);
        shared.delete(name);
      }
    }
  }
  return shared;
}

export function findMissingDefaultStrings(componentSources, localizationSource) {
  return missingDefaultStrings(scanLocalizeCalls(componentSources), defaultStringKeys(localizationSource));
}

/** Every `localize()` call across `sources`, parsing each file once for all the passes over it. */
export function scanLocalizeCalls(sources, parse = parseProgram) {
  const parsed = sources.map(({ file, source }) => ({ file, source, program: parse(file, source) }));
  const shared = sharedStringConstants(parsed);
  const typeModules = new Map(parsed.map(({ file, program }) => [file, exportedLiteralTypes(program)]));
  const modules = new Map(
    parsed.map(({ file, program }) => [file, exportedCallbackKeys(program, file, shared, typeModules)]),
  );
  return parsed.flatMap(({ file, source, program }) =>
    localizeCalls(source, file, shared, modules, program, typeModules).map((call) => ({ ...call, file })),
  );
}

function missingDefaultStrings(calls, defaults) {
  return calls
    .flatMap(({ file, keys, line }) => (keys ?? [])
      .filter((key) => !defaults.has(key))
      .map((key) => ({ file, key, line })))
    .sort((a, b) => a.key.localeCompare(b.key) || a.file.localeCompare(b.file) || a.line - b.line);
}

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await sourceFiles(path)));
    } else if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.stories.ts')
    ) {
      files.push(path);
    }
  }
  return files;
}

async function main() {
  const files = [
    ...(await sourceFiles(componentsRoot)),
    ...(await sourceFiles(internalRoot)),
  ].sort();
  const sources = await Promise.all(files.map((file) => readFile(file, 'utf8')));
  const productionSources = files.map((file, index) => ({
    file: relative(packageRoot, file),
    source: sources[index],
  }));
  const all = scanLocalizeCalls(productionSources);
  const resolved = all.filter(({ keys }) => keys !== undefined);
  const unresolved = all.filter(({ keys }) => keys === undefined);
  const keys = new Set(resolved.flatMap(({ keys: resolvedKeys }) => resolvedKeys));
  const missing = missingDefaultStrings(resolved, readEnglishDefaults(packageRoot).raw);
  if (missing.length > 0) {
    console.error('Component localize() keys missing from DEFAULT_STRINGS:');
    for (const finding of missing) {
      console.error(`- ${finding.key}: ${finding.file}:${finding.line}`);
    }
    process.exitCode = 1;
    return;
  }
  if (unresolved.length > UNRESOLVED_CEILING) {
    console.error(
      `Default-string contract: ${unresolved.length} localize() call(s) cannot be resolved to a key ` +
        `set, above the recorded ceiling of ${UNRESOLVED_CEILING}:`,
    );
    for (const call of unresolved) console.error(`- ${call.file}:${call.line}: this.localize(${call.expression})`);
    console.error(
      '\nGive the key a decidable shape -- a literal, a ternary of literals, or a read from a ' +
        'module-level lookup table of literals -- so the English-default contract can see it. If the ' +
        'call genuinely cannot take one, lower/raise UNRESOLVED_CEILING in this script with the new ' +
        'measurement in the same change.',
    );
    process.exitCode = 1;
    return;
  }
  console.log(
    `Default-string contract passed: ${all.length} component/internal localize() call(s), ` +
      `${resolved.length} resolved to ${keys.size} distinct key(s), ` +
      `${unresolved.length} not statically decidable (ceiling ${UNRESOLVED_CEILING}).`,
  );
  if (unresolved.length > 0 && process.argv.includes('--list-unresolved')) {
    for (const call of unresolved) console.log(`  ? ${call.file}:${call.line}: this.localize(${call.expression})`);
  }
}

if (isMainModule(import.meta.url)) {
  await main();
}
