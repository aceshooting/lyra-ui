import { visitAst } from './ast.mjs';

const CLASS_TYPES = new Set(['ClassDeclaration', 'ClassExpression']);
const TYPE_WRAPPERS = new Set([
  'ParenthesizedExpression', 'TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion',
]);

/** The expression inside parentheses and TypeScript-only wrappers. */
export function unwrapExpression(node) {
  let current = node;
  while (current && TYPE_WRAPPERS.has(current.type)) current = current.expression;
  return current;
}

/** Every class in `program`, nested ones included. */
export function classesOf(program) {
  const classes = [];
  visitAst(program, (node) => {
    if (CLASS_TYPES.has(node.type)) classes.push(node);
  });
  return classes;
}

/** The static name of a class member or object property, or `undefined` when it is computed. */
export function memberName(node) {
  if (!node?.key) return undefined;
  if (!node.computed && node.key.type === 'Identifier') return node.key.name;
  return typeof node.key.value === 'string' ? node.key.value : undefined;
}

/** The value expression of option `name` in an object literal, or `undefined`. */
export function optionValue(options, name) {
  const property = options?.properties?.find((entry) => entry.type === 'Property' && memberName(entry) === name);
  return property ? unwrapExpression(property.value) : undefined;
}

function staticPropertiesObject(member) {
  if (!member.static || memberName(member) !== 'properties') return undefined;
  const value = member.type === 'MethodDefinition'
    ? member.value.body?.body.find((statement) => statement.type === 'ReturnStatement')?.argument
    : member.value;
  const object = unwrapExpression(value);
  return object?.type === 'ObjectExpression' ? object : undefined;
}

/**
 * Every Lit reactive property `classNode` declares, from `@property(...)` on a field, an `accessor`
 * or a getter/setter, and from `static properties`, whatever modifiers surround them:
 * `{ name, options, start, member }`. `options` is the options object literal or `undefined`,
 * `start` the offset of the decorator or entry, `member` the decorated class member or `undefined`.
 */
export function reactiveProperties(classNode) {
  const found = [];
  for (const member of classNode.body.body) {
    for (const entry of staticPropertiesObject(member)?.properties ?? []) {
      const name = entry.type === 'Property' ? memberName(entry) : undefined;
      const options = unwrapExpression(entry.value);
      if (name && options?.type === 'ObjectExpression') found.push({ name, options, start: entry.start, member: undefined });
    }
    const name = memberName(member);
    for (const decorator of name ? member.decorators ?? [] : []) {
      const call = unwrapExpression(decorator.expression);
      if (call?.type !== 'CallExpression' || call.callee.name !== 'property') continue;
      const options = unwrapExpression(call.arguments[0]);
      found.push({ name, options: options?.type === 'ObjectExpression' ? options : undefined, start: decorator.start, member });
    }
  }
  return found;
}

/**
 * Names a superclass expression applies: the identifier itself, and for a mixin application the
 * mixin and everything it is applied to (`A(B(C), options)` gives `A`, `B`, `C`, `options`).
 */
export function superclassNames(node) {
  const expression = unwrapExpression(node);
  if (expression?.type === 'Identifier') return [expression.name];
  if (expression?.type !== 'CallExpression') return [];
  return [expression.callee, ...expression.arguments].flatMap(superclassNames);
}

/** Top-level `const Base = Mixin(Parent)` bindings of `program`, as name to applied names. */
export function mixinAliases(program) {
  const aliases = new Map();
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration') continue;
    for (const { id, init } of declaration.declarations) {
      const names = unwrapExpression(init)?.type === 'CallExpression' ? superclassNames(init) : [];
      if (id.type === 'Identifier' && names.length > 0) aliases.set(id.name, names);
    }
  }
  return aliases;
}
