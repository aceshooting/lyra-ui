import path from 'node:path';
import { visitAst } from './lib/ast.mjs';

function namedImports(node) {
  return node.type === 'ImportDeclaration' && !node.attributes?.length && node.specifiers.length > 0 &&
    node.specifiers.every(specifier => specifier.type === 'ImportSpecifier' && specifier.imported.name === specifier.local.name);
}

function cssLiteral(node) {
  return node?.type === 'TaggedTemplateExpression' && node.tag.type === 'Identifier' && node.tag.name === 'css';
}

// Fragment modules stay in place, including the pure annotations on their Lit initializers.
// A fragment read can move past subsequent imports only if it reads a stable CSSResult.
function cssConstant(init) {
  if (cssLiteral(init)) return true;
  const fn = init?.callee?.expression;
  return init?.type === 'CallExpression' && !init.arguments.length && fn?.type === 'ArrowFunctionExpression' &&
    !fn.async && !fn.params.length && cssLiteral(fn.body);
}

// Only the one-argument string builders are movable. Check the emitted body too, so a change
// such as consulting the DOM, tracking usage or delegating to another helper prevents folding.
function fillBuilder(fn) {
  if (!['activeFill', 'hoverFill'].includes(fn.id.name) || fn.async || fn.generator ||
      fn.params.length !== 1 || fn.params[0].type !== 'Identifier' || fn.body.body.length !== 1) return false;
  const statement = fn.body.body[0];
  const call = statement.argument;
  const result = call?.arguments?.[0];
  return statement.type === 'ReturnStatement' && call?.type === 'CallExpression' &&
    call.callee.type === 'Identifier' && call.callee.name === 'unsafeCSS' && fn.params[0].name !== 'unsafeCSS' &&
    call.arguments.length === 1 && result.type === 'TemplateLiteral' &&
    result.expressions.every(expr => expr.type === 'Identifier' && expr.name === fn.params[0].name);
}

function fragmentBindings(program) {
  const bindings = new Map();
  const [lit, ...body] = program.body;
  if (!lit || !namedImports(lit) || lit.source.value !== 'lit') return bindings;
  const imports = new Set(lit.specifiers.map(specifier => specifier.local.name));
  const exports = body.pop();
  if (exports?.type !== 'ExportNamedDeclaration' || exports.source) return bindings;
  const names = new Set(exports.specifiers.filter(item => item.exported.name === item.local.name).map(item => item.local.name));
  for (const node of body) {
    if (node.type === 'FunctionDeclaration') {
      if (imports.has('unsafeCSS') && names.has(node.id.name) && fillBuilder(node)) bindings.set(node.id.name, 'fill');
    } else if (node.kind === 'const' && imports.has('css')) {
      for (const { id, init } of node.declarations) {
        if (names.has(id.name) && cssConstant(init)) bindings.set(id.name, 'fragment');
      }
    } else return new Map();
  }
  return bindings;
}

function safeInterpolation(expression, bindings) {
  if (expression.type === 'Identifier') return bindings.get(expression.name) === 'fragment';
  return expression.type === 'CallExpression' && expression.callee.type === 'Identifier' &&
    bindings.get(expression.callee.name) === 'fill' && expression.arguments.length === 1 &&
    expression.arguments[0].type === 'Literal' && typeof expression.arguments[0].value === 'string';
}

/** Inspect the emitted single-export sheet. Only Lit and direct, verified CSS leaves can move. */
export function staticStyleTemplate({ file, program }, byPath, directory) {
  const imports = program.body.slice(0, -2);
  const declaration = program.body.at(-2);
  const exported = program.body.at(-1);
  const styles = declaration?.declarations?.[0];
  const binding = exported?.specifiers?.[0];
  if (declaration?.kind !== 'const' || declaration.declarations.length !== 1 || styles.id.name !== 'styles' ||
      !cssLiteral(styles.init) || exported.type !== 'ExportNamedDeclaration' || exported.source ||
      exported.specifiers.length !== 1 || binding.local.name !== 'styles' || binding.exported.name !== 'styles') return;
  const bindings = new Map();
  for (const node of imports) {
    if (!namedImports(node)) return;
    if (node.source.value === 'lit') {
      if (node.specifiers.length !== 1 || node.specifiers[0].local.name !== 'css') return;
      bindings.set('css', 'tag');
      continue;
    }
    const target = path.resolve(path.dirname(file), node.source.value);
    if (!node.source.value.startsWith('.') || !target.endsWith('.styles.js') ||
        path.dirname(target) !== path.resolve(directory, 'internal') || !byPath.has(target)) return;
    const available = fragmentBindings(byPath.get(target).program);
    for (const { local } of node.specifiers) {
      if (!available.has(local.name)) return;
      bindings.set(local.name, available.get(local.name));
    }
  }
  const quasi = styles.init.quasi;
  if (bindings.get('css') !== 'tag' || !quasi.expressions.every(expr => safeInterpolation(expr, bindings))) return;
  return { bindings, quasi, id: styles.id, end: declaration.end };
}

/** Keep dependency evaluation order and the original template bytes. The consumer and sheet
 * are siblings, so their relative import specifiers resolve identically. */
export function foldedStyleSource(template, source, consumer, specifier) {
  const { bindings, quasi, id, end } = template;
  const local = specifier.local.name;
  const literal = bindings.size === 1;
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
