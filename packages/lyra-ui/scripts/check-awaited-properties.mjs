import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { childNodes, lineAtOffset, parseProgram } from './lib/ast.mjs';

// fast-check 5 reports every property through a promise, also one with a synchronous predicate. A
// call nobody waits for turns a failing property into an unhandled rejection after its test passed.

const repositoryDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RUNNERS = new Set(['assert', 'check', 'sample', 'statistics']);
const PROPERTY_BUILDERS = new Set(['property', 'asyncProperty']);
const TEST_CALLS = new Set(['it', 'test', 'specify', 'before', 'after', 'beforeEach', 'afterEach']);
const SYNCHRONOUS_CALLERS = new Set(['describe', 'suite', 'context', 'forEach', 'some', 'every', 'filter', 'find']);
// These return an array of promises, which only a joining call such as `Promise.all` waits for.
const ARRAY_CALLERS = new Set(['map', 'flatMap']);
const JOINING_CALLERS = new Set(['all', 'allSettled']);
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', 'coverage']);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const TRANSPARENT = new Set([
  'ParenthesizedExpression', 'TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion',
  'ConditionalExpression', 'LogicalExpression', 'ArrayExpression', 'SpreadElement', 'ChainExpression',
]);

const unwrap = (node) => (node?.type === 'ParenthesizedExpression' || node?.type === 'TSAsExpression' ? unwrap(node.expression) : node);
const memberName = (node) => (node?.type === 'MemberExpression' ? (node.computed ? node.property.value : node.property.name) : undefined);

function parentMap(program) {
  const parents = new Map();
  const visit = (node) => {
    for (const child of childNodes(node)) {
      parents.set(child, node);
      visit(child);
    }
  };
  visit(program);
  return parents;
}

/** `require('fast-check')` or `createRequire(...)('fast-check')`, optionally awaited as `import()`. */
function loadsFastCheck(node) {
  const value = unwrap(node);
  if (value?.type === 'AwaitExpression') return loadsFastCheck(value.argument);
  if (value?.type === 'ImportExpression') return value.source.value === 'fast-check';
  return value?.type === 'CallExpression' && value.arguments[0]?.value === 'fast-check';
}

/** Local names of the fast-check namespace, and of its members imported or destructured one by one. */
function fastCheckNames(nodes) {
  const namespaces = new Set();
  const members = new Map();
  for (const node of nodes) {
    if (node.type === 'ImportDeclaration' && node.source.value === 'fast-check') {
      for (const { type, imported, local } of node.specifiers) {
        const name = imported?.name ?? imported?.value;
        if (type !== 'ImportSpecifier' || name === 'default') namespaces.add(local.name);
        else members.set(local.name, name);
      }
    }
  }
  for (const node of nodes) {
    if (node.type !== 'VariableDeclarator') continue;
    if (node.id.type === 'Identifier' && node.init?.type === 'MemberExpression' && namespaces.has(node.init.object.name)) {
      members.set(node.id.name, memberName(node.init));
      continue;
    }
    if (!loadsFastCheck(node.init) && !(node.init?.type === 'Identifier' && namespaces.has(node.init.name))) continue;
    if (node.id.type === 'Identifier') namespaces.add(node.id.name);
    else for (const { key, value } of node.id.properties ?? []) if (key && value?.type === 'Identifier') members.set(value.name, key.name);
  }
  return { namespaces, members };
}

/** Name of the test-framework or array function a call invokes: `it.only(...)` is `it`, `list.map(...)` is `map`. */
function calledName(call) {
  const callee = unwrap(call.callee);
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'CallExpression') return calledName(callee);
  if (['only', 'skip', 'todo', 'each'].includes(memberName(callee))) return calledName({ callee: callee.object });
  return memberName(callee);
}

/**
 * Every fast-check run in `source` whose promise nobody waits for. `expression` is the node an `await`
 * belongs in front of, `owner` the function around it, and `caller` a function such as `describe`,
 * `forEach` or `map` that drops the promise its callback returns or leaves it in an array.
 */
export function floatingProperties(file, source) {
  if (!source.includes('fast-check')) return [];
  const program = parseProgram(file, source);
  const parents = parentMap(program);
  const nodes = [...parents.keys()];
  const { namespaces, members } = fastCheckNames(nodes);
  const fastCheckMember = (node) => {
    const callee = unwrap(node?.type === 'CallExpression' ? node.callee : undefined);
    if (callee?.type === 'Identifier') return members.get(callee.name);
    return callee?.type === 'MemberExpression' && namespaces.has(callee.object.name) ? memberName(callee) : undefined;
  };
  const enclosingFunction = (node) => {
    let current = parents.get(node);
    while (current && !FUNCTIONS.has(current.type)) current = parents.get(current);
    return current;
  };
  const helpers = new Set();
  const findings = [];
  const seen = new Set();

  /** The function returns the promise, so whoever calls it has to wait. */
  const checkFunction = (fn, origin) => {
    if (!fn || seen.has(fn)) return;
    seen.add(fn);
    if (fn.type === 'FunctionDeclaration') return void helpers.add(fn.id?.name);
    let node = fn;
    let parent = parents.get(node);
    while (TRANSPARENT.has(parent.type) && parent.type !== 'ArrayExpression') [node, parent] = [parent, parents.get(parent)];
    if (parent.type === 'VariableDeclarator') return void helpers.add(parent.id.name);
    if (parent.type !== 'CallExpression') return;
    if (parent.callee === node) checkCall(parent, origin);
    else checkCallback(parent, origin);
  };

  /** `call` receives a function that returns the promise. */
  const checkCallback = (call, origin) => {
    const name = calledName(call);
    if (PROPERTY_BUILDERS.has(fastCheckMember(call)) || TEST_CALLS.has(name)) return;
    if (SYNCHRONOUS_CALLERS.has(name)) findings.push({ origin, expression: call, owner: enclosingFunction(call), caller: name });
    else checkCall(call, origin, ARRAY_CALLERS.has(name) ? name : undefined);
  };

  /** `const run = fc.assert(p)` followed by `await run` as a statement of the same block. */
  const awaitedLater = (node, declarator) => {
    const declaration = parents.get(declarator);
    if (declarator.init !== node || declarator.id.type !== 'Identifier' || declaration.kind !== 'const') return false;
    const statements = parents.get(declaration).body;
    return Array.isArray(statements) && statements.some(({ type, expression }) => type === 'ExpressionStatement'
      && expression.type === 'AwaitExpression' && expression.argument.name === declarator.id.name);
  };

  /** `arrayCaller` names the call that turned the promises into an array. */
  const checkCall = (call, origin = call, arrayCaller = undefined) => {
    if (seen.has(call)) return;
    seen.add(call);
    let node = call;
    let inArray = arrayCaller !== undefined;
    for (let parent = parents.get(node); parent; [node, parent] = [parent, parents.get(parent)]) {
      const settles = parent.type === 'AwaitExpression' || parent.type === 'ReturnStatement';
      if (settles || (parent.type === 'ArrowFunctionExpression' && parent.body === node)) {
        if (!inArray) return checkFunction(settles ? enclosingFunction(node) : parent, origin);
        node = call;
        break;
      }
      if (parent.type === 'VariableDeclarator' && !inArray && awaitedLater(node, parent)) return checkFunction(enclosingFunction(node), origin);
      const chained = parent.type === 'MemberExpression' && ['then', 'catch', 'finally'].includes(memberName(parent)) && parent.object === node;
      const passed = parent.type === 'CallExpression' && (parent.arguments.includes(node) || memberName(node) !== undefined);
      const tested = (parent.type === 'ConditionalExpression' && parent.test === node) || (parent.type === 'LogicalExpression' && parent.left === node);
      if (!chained && !passed && (tested || !TRANSPARENT.has(parent.type))) break;
      if (parent.type === 'ArrayExpression') inArray = true;
      else if (parent.type === 'CallExpression' && parent.arguments.includes(node) && JOINING_CALLERS.has(calledName(parent))) inArray = false;
    }
    findings.push({ origin, expression: node, owner: enclosingFunction(node), caller: arrayCaller });
    // The caller of a helper has to wait as well once the helper itself does.
    checkFunction(enclosingFunction(node), origin);
  };

  const calls = nodes.filter((node) => node.type === 'CallExpression');
  for (const call of calls) if (RUNNERS.has(fastCheckMember(call))) checkCall(call);
  for (let known = -1; known !== helpers.size;) {
    known = helpers.size;
    for (const call of calls) {
      if (call.callee.type === 'Identifier' && helpers.has(call.callee.name)) checkCall(call);
      if (call.arguments.some(({ type, name }) => type === 'Identifier' && helpers.has(name))) checkCallback(call, call);
    }
  }
  return findings
    .map((finding) => ({ ...finding, line: lineAtOffset(source, finding.expression.start) }))
    .sort((a, b) => a.expression.start - b.expression.start);
}

/** Script files of every workspace package and of the repository tooling, relative to `root`. */
export function scriptFiles(root) {
  const files = [];
  const visit = (directory) => {
    for (const entry of readdirSync(path.join(root, directory), { withFileTypes: true })) {
      if (SKIPPED_DIRECTORIES.has(entry.name) || entry.name.startsWith('.')) continue;
      const relative = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) visit(relative);
      else if (/\.(?:ts|mts|js|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) files.push(relative);
    }
  };
  visit('packages');
  visit('scripts');
  return files;
}

export function checkAwaitedProperties(root = repositoryDir) {
  const failures = [];
  let files = 0;
  for (const file of scriptFiles(root)) {
    const source = readFileSync(path.join(root, file), 'utf8');
    if (!source.includes('fast-check')) continue;
    files += 1;
    for (const { line, caller } of floatingProperties(file, source)) {
      failures.push(`${file}:${line}${caller ? ` (${caller} does not wait for the promise of its callback)` : ''}`);
    }
  }
  return { files, failures };
}

if (isMainModule(import.meta.url)) {
  const { files, failures } = checkAwaitedProperties();
  process.stdout.write(`Examined ${files} files that use fast-check.\n`);
  if (files === 0) failures.push('no file uses fast-check, so this check looks in the wrong place');
  if (failures.length) {
    process.stderr.write(`A fast-check run must be awaited or returned, or its failure is lost:\n${failures.join('\n')}\n`);
    process.exitCode = 1;
  }
}
