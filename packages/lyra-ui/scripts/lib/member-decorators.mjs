import path from 'node:path';
import { parseProgram, visitAst } from './ast.mjs';

export const helperPath = 'internal/member-decorator.js';
// tslib still applies each decorator, including Reflect.decorate and descriptor installation.
// A field needs an explicit fourth argument of undefined, an accessor needs null.
export const memberDecorator =
  'import{__decorate as apply}from"tslib";function __decorate(decorator,ctor,key,desc){return apply([decorator],ctor.prototype,key,desc)}export{__decorate};\n';

function memberCall(call, source) {
  const [list, target, key, desc] = call.arguments;
  if (call.optional || call.arguments.length !== 4 || list.type !== 'ArrayExpression' ||
    list.elements.length !== 1 || list.elements[0]?.type !== 'CallExpression' ||
    target.type !== 'MemberExpression' || target.computed || target.optional ||
    target.object.type !== 'Identifier' || target.property.name !== 'prototype' ||
    key.type !== 'Literal' || typeof key.value !== 'string') return;
  const accessor = desc.type === 'Literal' && desc.value === null;
  if (!accessor && !(desc.type === 'UnaryExpression' && desc.operator === 'void' &&
    desc.argument.type === 'Literal' && desc.argument.value === 0)) return;

  const read = node => source.slice(node.start, node.end);
  return `__decorate(${read(list.elements[0])},${read(target.object)},${read(key)}${accessor ? ',null' : ''})`;
}

/** Share the repeated wrapper in TypeScript's single-member calls. A shadowed binding, a
 * different call shape or any other use leaves the whole module on the original import. */
export function compactMemberDecorators(source, file) {
  if (!source.includes('__decorate(')) return source;
  const program = parseProgram(file, source);
  const dependency = program.body.find(node => node.type === 'ImportDeclaration' && node.source.value === 'tslib');
  const spec = dependency?.specifiers[0];
  if (dependency?.specifiers.length !== 1 || spec.type !== 'ImportSpecifier' ||
    spec.imported.name !== '__decorate' || spec.local.name !== '__decorate') return source;

  const uses = new Set();
  const calls = new Map();
  visitAst(program, node => {
    if (node.type === 'Identifier' && node.name === '__decorate' &&
      (node.start < dependency.start || node.start >= dependency.end)) uses.add(node.start);
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === '__decorate') {
      const replacement = memberCall(node, source);
      if (replacement) calls.set(node.callee.start, [node.start, node.end, replacement]);
    }
  });
  if (!calls.size || [...uses].some(start => !calls.has(start))) return source;

  const relative = path.posix.relative(path.posix.dirname(file.split(path.sep).join('/')), helperPath);
  const specifier = relative.startsWith('.') ? relative : './' + relative;
  const edits = [...calls.values(), [dependency.source.start, dependency.source.end, JSON.stringify(specifier)]];
  let code = '';
  let offset = 0;
  for (const [start, end, replacement] of edits.sort((a, b) => a[0] - b[0])) {
    if (start < offset) return source;
    code += source.slice(offset, start) + replacement;
    offset = end;
  }
  return code + source.slice(offset);
}
