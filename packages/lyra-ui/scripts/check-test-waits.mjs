import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { parseProgram, visitAst } from './lib/ast.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = path.join(packageDir, 'scripts/fixtures/test-wait-baseline.json');
const TEST = /\b(?:it|test|specify)\s*\(\s*(['"`])([^'"`]+)\1/;
const MIN_WAIT_MS = 100;

/** Whether a timer callback settles the promise: `resolve` itself, or a callback that calls it. */
function callsResolver(callback, resolver) {
  if (callback?.type === 'Identifier') return resolver === undefined || callback.name === resolver;
  if (resolver === undefined || (callback?.type !== 'ArrowFunctionExpression' && callback?.type !== 'FunctionExpression')) return false;
  let found = false;
  visitAst(callback.body, (node) => {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === resolver) found = true;
  });
  return found;
}

function timerDelay({ callee, arguments: [callback, delay] }, resolver) {
  const target = callee.type === 'MemberExpression' && !callee.computed ? callee.property : callee;
  if (target.name === 'setTimeout' && callsResolver(callback, resolver)) return delay;
}

/** A delay written as a number, a numeric constant, or arithmetic over those. */
function delayValue(node, constants) {
  if (!node) return undefined;
  if (node.type === 'ParenthesizedExpression' || node.type === 'TSAsExpression') return delayValue(node.expression, constants);
  if (typeof node.value === 'number') return node.value;
  if (node.type === 'Identifier') return constants.get(node.name);
  if (node.type === 'UnaryExpression' && node.operator === '-') {
    const value = delayValue(node.argument, constants);
    return value === undefined ? undefined : -value;
  }
  if (node.type === 'BinaryExpression' && ['+', '-', '*', '/'].includes(node.operator)) {
    const left = delayValue(node.left, constants);
    const right = delayValue(node.right, constants);
    if (left === undefined || right === undefined) return undefined;
    return { '+': left + right, '-': left - right, '*': left * right, '/': left / right }[node.operator];
  }
  return undefined;
}

/** Timers inside a `new Promise` executor whose callback settles that promise. */
function executorTimers(program) {
  const timers = new Map();
  visitAst(program, (node) => {
    if (node.type !== 'NewExpression' || node.callee.name !== 'Promise') return;
    const executor = node.arguments[0];
    const resolve = executor?.params?.[0];
    if (resolve?.type !== 'Identifier') return;
    visitAst(executor.body, (bodyNode) => {
      if (bodyNode.type !== 'CallExpression') return;
      const delay = timerDelay(bodyNode, resolve.name);
      if (delay) timers.set(bodyNode.start, delay);
    });
  });
  return timers;
}

/** Find which argument a local promise-based sleep passes to its timer. */
function sleepParameter(callable) {
  if (!callable?.params) return -1;
  let parameter = -1;
  visitAst(callable.body, (node) => {
    if (node.type !== 'NewExpression' || node.callee.name !== 'Promise') return;
    const executor = node.arguments[0];
    const resolve = executor?.params?.[0];
    if (resolve?.type !== 'Identifier') return;
    visitAst(executor.body, (bodyNode) => {
      if (bodyNode.type !== 'CallExpression') return;
      const delay = timerDelay(bodyNode, resolve.name);
      const index = callable.params.findIndex((param) => param.type === 'Identifier' && param.name === delay?.name);
      if (index >= 0) parameter = index;
    });
  });
  return parameter;
}

function waitCalls(program, source) {
  const constants = new Map();
  const wrappers = new Map([['aTimeout', 0]]);
  const calls = [];
  visitAst(program, (node) => {
    if (node.type === 'VariableDeclaration' && node.kind === 'const') {
      for (const { id, init } of node.declarations) {
        const value = delayValue(init, constants);
        if (id.type === 'Identifier' && typeof value === 'number') constants.set(id.name, value);
      }
    }
    if (node.type === 'FunctionDeclaration' || node.type === 'VariableDeclarator') {
      const parameter = sleepParameter(node.type === 'FunctionDeclaration' ? node : node.init);
      if (node.id?.type === 'Identifier' && parameter >= 0) wrappers.set(node.id.name, parameter);
    }
    if (node.type === 'CallExpression') calls.push(node);
  });

  const settling = executorTimers(program);
  const waits = [];
  for (const call of calls) {
    const name = call.callee.type === 'Identifier' ? call.callee.name : undefined;
    const parameter = wrappers.get(name);
    const delay = parameter === undefined ? (settling.get(call.start) ?? timerDelay(call)) : call.arguments[parameter];
    const milliseconds = delayValue(delay, constants);
    if (typeof milliseconds !== 'number' || milliseconds < MIN_WAIT_MS) continue;
    const written = typeof delay.value === 'number' ? '' : source.slice(delay.start, delay.end).replace(/\s+/gu, '');
    const argument = written ? `${written}=${milliseconds}` : milliseconds;
    waits.push({ start: call.start, fingerprint: `${parameter === undefined ? 'setTimeout' : name}(${argument})` });
  }
  return waits;
}

/** Stable test title + call fingerprint; line moves do not renew a wait allowance. */
export function literalLongWaits(source, file) {
  if (!/\b(?:aTimeout|setTimeout)\b/.test(source)) return [];
  const calls = waitCalls(parseProgram(file, source), source);
  let scope = '<module>';
  const lines = source.split(/\r?\n/);
  const scopes = lines.map((line) => {
    const title = TEST.exec(line);
    if (title) scope = title[2];
    return scope;
  });
  return calls.map(({ start, fingerprint }) => {
    const line = source.slice(0, start).split('\n').length;
    const key = `${file}\t${scopes[line - 1]}\t${fingerprint}`;
    const reason = lines.slice(Math.max(0, line - 3), line).some((text) => /wait-reason:\s*\S/.test(text));
    return { key, reason, line };
  });
}

export function newLongWaits(rows, baseline) {
  const grouped = new Map();
  for (const row of rows) {
    const group = grouped.get(row.key) ?? [];
    group.push(row);
    grouped.set(row.key, group);
  }
  const failures = [];
  for (const [key, group] of grouped) {
    const allowance = (baseline[key] ?? 0) + group.filter(row => row.reason).length;
    if (group.length > allowance) failures.push(`${key} (${group.length - allowance} new wait${group.length - allowance === 1 ? '' : 's'})`);
  }
  return failures.sort();
}

/** Baseline allowances no wait uses any more. An allowance only ever shrinks. */
export function staleAllowances(rows, baseline) {
  const counts = new Map();
  for (const row of rows) if (!row.reason) counts.set(row.key, (counts.get(row.key) ?? 0) + 1);
  return Object.entries(baseline)
    .filter(([key, allowed]) => (counts.get(key) ?? 0) < allowed)
    .map(([key, allowed]) => ({ key, allowed, used: counts.get(key) ?? 0 }))
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** The baseline with every unused allowance removed. */
export function prunedBaseline(rows, baseline) {
  const next = { ...baseline };
  for (const { key, used } of staleAllowances(rows, baseline)) {
    if (used === 0) delete next[key];
    else next[key] = used;
  }
  return next;
}

function testFiles(dir, prefix = '') {
  const files = [];
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, item.name);
    if (item.isDirectory()) files.push(...testFiles(path.join(dir, item.name), relative));
    else if (/\.test\.(?:ts|js|mjs)$/.test(item.name)) files.push(relative);
  }
  return files;
}

export function checkTestWaits() {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const files = [...testFiles(path.join(packageDir, 'src'), 'src'), ...testFiles(path.join(packageDir, 'test'), 'test')];
  const rows = files.flatMap(file => literalLongWaits(readFileSync(path.join(packageDir, file), 'utf8'), file));
  const stale = staleAllowances(rows, baseline).map(({ key, allowed, used }) =>
    `${key} (allows ${allowed}, ${used} used; run with --prune)`);
  return { failures: newLongWaits(rows, baseline), stale, rows, baseline, waits: rows.length, files: files.length };
}

if (isMainModule(import.meta.url)) {
  const { failures, stale, rows, baseline, waits, files } = checkTestWaits();
  if (process.argv.includes('--prune')) {
    writeFileSync(baselinePath, `${JSON.stringify(prunedBaseline(rows, baseline), null, 2)}\n`);
    process.stdout.write(`Removed ${stale.length} unused wait allowance(s).\n`);
  } else {
    process.stdout.write(`Examined ${waits} waits of ${MIN_WAIT_MS} ms or more across ${files} test files.\n`);
    if (stale.length) {
      process.stderr.write(`Wait allowances no longer used (a removed wait cannot come back unreviewed):\n${stale.join('\n')}\n`);
      process.exitCode = 1;
    }
  }
  if (failures.length) {
    process.stderr.write(`New waits of ${MIN_WAIT_MS} ms or more need a nearby wait-reason comment:\n${failures.join('\n')}\n`);
    process.exitCode = 1;
  }
}
