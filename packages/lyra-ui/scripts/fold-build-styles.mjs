import path from 'node:path';
import { childNodes, visitAst } from './lib/ast.mjs';

function namedImports(node) {
  return node.type === 'ImportDeclaration' && !node.attributes?.length && node.specifiers.length > 0 &&
    node.specifiers.every(specifier => specifier.type === 'ImportSpecifier' && specifier.imported.name === specifier.local.name);
}

function cssLiteral(node) {
  return node?.type === 'TaggedTemplateExpression' && node.tag.type === 'Identifier' && node.tag.name === 'css';
}

const LIT_CSS = new Set(['css', 'unsafeCSS']);

// What a sheet may interpolate, and what a fragment or helper may additionally be built from. Together
// with `pure` below these can only combine constants, so the result is the same wherever the module
// graph evaluates them. The only property a sheet reads is the `cssText` of a helper's result.
const SHEET_NODES = [
  'ArrayExpression', 'BinaryExpression', 'CallExpression', 'ConditionalExpression', 'Identifier', 'Literal', 'ObjectExpression',
  'ParenthesizedExpression', 'Property', 'TaggedTemplateExpression', 'TemplateElement', 'TemplateLiteral', 'UnaryExpression',
];
const FRAGMENT_NODES = new Set([
  ...SHEET_NODES, 'ArrayPattern', 'ArrowFunctionExpression', 'AssignmentPattern', 'BlockStatement',
  'ChainExpression', 'FunctionDeclaration', 'IfStatement', 'LogicalExpression', 'MemberExpression', 'ObjectPattern',
  'ReturnStatement', 'VariableDeclaration', 'VariableDeclarator',
]);
const SHEET_NODE_SET = new Set(SHEET_NODES);
// Methods that return a new value; anything else a helper calls must be a verified function.
const PURE_METHODS = new Set(['concat', 'every', 'filter', 'includes', 'join', 'map', 'replace', 'replaceAll', 'slice', 'some', 'split', 'startsWith', 'trim']);

function patternNames(node) {
  switch (node?.type) {
    case 'Identifier': return [node.name];
    case 'AssignmentPattern': return patternNames(node.left);
    case 'ArrayPattern': return node.elements.flatMap(patternNames);
    case 'ObjectPattern': return node.properties.flatMap(property => patternNames(property.value));
    default: return [];
  }
}

const helperText = node => node.type === 'MemberExpression' && !node.computed && node.property.name === 'cssText' && node.object.type === 'CallExpression';

/** Whether `node` reads only `bindings`, its own parameters and its own constants, and changes nothing. */
function pure(node, bindings, nodes = FRAGMENT_NODES) {
  function check(child, scope, parent) {
    const callee = child.type === 'CallExpression' ? child.callee : undefined;
    if (!(nodes.has(child.type) || helperText(child)) || child.async || child.generator || child.method ||
        (child.type === 'Property' && child.kind !== 'init') ||
        (child.type === 'VariableDeclaration' && child.kind !== 'const') ||
        (child.type === 'UnaryExpression' && child.operator === 'delete') ||
        (child.type === 'TaggedTemplateExpression' && !cssLiteral(child)) ||
        (callee?.type === 'MemberExpression' && (callee.computed || !PURE_METHODS.has(callee.property.name)))) return false;
    if (child.type === 'Identifier') {
      if (!parent?.computed && (parent?.property === child || (parent?.key === child && !parent.shorthand))) return true;
      return scope.has(child.name) || (nodes === FRAGMENT_NODES && child.name === 'undefined');
    }
    // A parameter or a block-local constant cannot vouch for a free read in an outer scope.
    if (child.params) {
      scope = new Set(scope);
      if (child.id) scope.add(child.id.name);
      for (const param of child.params) for (const name of patternNames(param)) scope.add(name);
    }
    if (child.type === 'BlockStatement') {
      scope = new Set(scope);
      for (const statement of child.body) {
        for (const item of statement.declarations ?? []) for (const name of patternNames(item.id)) scope.add(name);
      }
    }
    return childNodes(child).every(item => check(item, scope, child));
  }
  return check(node, new Set(bindings.keys()));
}

/**
 * The exported names of a style module that always hold the same value; `undefined` when the module
 * imports anything but Lit's `css` and `unsafeCSS` and other style modules. Such a module never
 * reaches a component, so no import cycle can expose one of its bindings before it is set. A binding
 * that reads the page, keeps state or calls an unverified helper is left out.
 */
function fragmentModule(file, byPath, seen) {
  if (seen.has(file)) return seen.get(file);
  seen.set(file, undefined); // a cycle between style modules is not verified
  const program = byPath.get(file)?.program;
  if (!program || !file.endsWith('.styles.js')) return undefined;
  const known = new Map();
  const declared = new Map();
  const exported = new Set();
  for (const node of program.body) {
    if (node.type === 'ImportDeclaration') {
      if (!styleImports(node, file, byPath, seen, known)) return undefined;
      continue;
    }
    if (node.type === 'ExportNamedDeclaration' && node.source) return undefined;
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node;
    const items = declaration?.type === 'FunctionDeclaration' ? [[declaration.id, declaration]]
      : declaration?.type === 'VariableDeclaration' && declaration.kind === 'const'
        ? declaration.declarations.map(({ id, init }) => [id, init]) : [];
    if (declaration && !items.length) return undefined;
    for (const [id, value] of items) {
      if (id.type !== 'Identifier') return undefined;
      declared.set(id.name, value);
      if (declaration !== node) exported.add(id.name);
    }
    for (const { local, exported: name } of node.specifiers ?? []) if (local.name === name.name) exported.add(name.name);
  }
  for (let found = true; found;) {
    found = false;
    for (const [name, value] of declared) {
      if (known.has(name) || !pure(value, known)) continue;
      known.set(name, 'binding');
      found = true;
    }
  }
  const result = new Set([...exported].filter(name => known.has(name)));
  seen.set(file, result);
  return result;
}

/** Adds the verified names of one import to `bindings`; false when it leaves the style modules. */
function styleImports(node, file, byPath, seen, bindings) {
  if (!namedImports(node)) return false;
  const available = node.source.value === 'lit' ? LIT_CSS
    : node.source.value.startsWith('.') && fragmentModule(path.resolve(path.dirname(file), node.source.value), byPath, seen);
  // The literal-only shortcut emits Lit's css tag. A local helper of that name is not interchangeable.
  if (!available || node.specifiers.some(({ local }) => LIT_CSS.has(local.name) !== (available === LIT_CSS))) return false;
  for (const { local } of node.specifiers) if (available.has(local.name)) bindings.set(local.name, 'binding');
  return true;
}

/** Inspect the emitted single-export sheet. Only Lit and verified style modules can move. */
export function staticStyleTemplate({ file, program }, byPath, seen = new Map()) {
  const imports = program.body.slice(0, -2);
  const declaration = program.body.at(-2);
  const exported = program.body.at(-1);
  const styles = declaration?.declarations?.[0];
  const binding = exported?.specifiers?.[0];
  if (declaration?.kind !== 'const' || declaration.declarations.length !== 1 || styles.id.name !== 'styles' ||
      !(cssLiteral(styles.init) || styles.init.type === 'ArrayExpression') || exported.type !== 'ExportNamedDeclaration' || exported.source ||
      exported.specifiers.length !== 1 || binding.local.name !== 'styles' || binding.exported.name !== 'styles') return;
  const bindings = new Map();
  if (!imports.every(node => styleImports(node, path.resolve(file), byPath, seen, bindings) &&
      node.specifiers.every(({ local }) => bindings.has(local.name)))) return;
  const { quasi } = styles.init; // absent for a sheet that is an array of fragments
  if (!pure(styles.init, bindings, SHEET_NODE_SET)) return;
  return { bindings, quasi, id: styles.id, end: declaration.end };
}

/** Keep dependency evaluation order and the original template bytes. The consumer and sheet
 * are siblings, so their relative import specifiers resolve identically. */
export function foldedStyleSource(template, source, consumer, specifier) {
  const { bindings, quasi, id, end } = template;
  const local = specifier.local.name;
  const literal = quasi?.expressions.length === 0 && bindings.size === 1;
  const names = literal ? new Set(['lyraStaticStyleCss']) : bindings;
  // Keep interpolated sheets separate if another module could read them during a cycle,
  // for example through a re-export. Only allow reads in the emitted static style array.
  const allowed = new Set([specifier.local, specifier.imported]);
  let collision = false;
  visitAst(consumer, node => {
    if (node.type === 'MemberExpression' && !node.computed) allowed.add(node.property);
    if (node.type === 'Property' && !node.computed && !node.shorthand) allowed.add(node.key);
    if (node.type === 'StaticBlock') {
      for (const { expression } of node.body) {
        if (expression?.type === 'AssignmentExpression' && expression.left.object?.type === 'ThisExpression' &&
            expression.left.property?.name === 'styles' && expression.right.type === 'ArrayExpression') {
          for (const item of expression.right.elements) allowed.add(item);
        }
      }
    }
    if (!literal && node.type === 'Identifier' && node.name === local && !allowed.has(node)) collision = true;
    if (node.type === 'Identifier' && (names.has(node.name) || node.name === 'eval')) collision = true;
  });
  if (collision) return;
  if (literal) return 'import{css as lyraStaticStyleCss}from"lit";const ' + local +
    '=lyraStaticStyleCss' + source.slice(quasi.start, quasi.end) + ';';
  return source.slice(0, id.start) + local + source.slice(id.end, end) + (source[end - 1] === ';' ? '' : ';');
}
