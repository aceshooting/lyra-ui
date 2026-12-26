#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

// Every ReactiveElement/LyraElement lifecycle override whose superclass exposes a callable matching
// hook must keep that hook in the chain. Today several hooks are no-ops in ReactiveElement, while
// `LyraElement.adoptedCallback()` restores adopted stylesheets and re-subscribes the locale cache;
// silently skipping any of them breaks shared behavior and intermediate mixins.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { walk } from './lib/fs-walk.mjs';
import {
  childNodes,
  lineAtOffset,
  parseProgram,
  statementsUnconditionallyReach,
} from './lib/ast.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(packageDir, 'src');

const CALLABLE_LIFECYCLE_HOOKS = Object.freeze([
  'connectedCallback',
  'disconnectedCallback',
  'adoptedCallback',
  'attributeChangedCallback',
  'createRenderRoot',
  'requestUpdate',
  'performUpdate',
  'scheduleUpdate',
  'shouldUpdate',
  'willUpdate',
  'update',
  'updated',
  'firstUpdated',
]);

const callableHooks = new Set(CALLABLE_LIFECYCLE_HOOKS);

function isMatchingSuperCall(node, hook) {
  if (node.type !== 'CallExpression' || node.optional) return false;
  const target = node.callee;
  return (
    target.type === 'MemberExpression' &&
    !target.computed &&
    !target.optional &&
    target.object.type === 'Super' &&
    target.property.type === 'Identifier' &&
    target.property.name === hook
  );
}

function statementsCallReachableSuper(statements, hook) {
  return statementsUnconditionallyReach(statements, (node) => isMatchingSuperCall(node, hook));
}

/** Returns each explicit lifecycle override that omits its matching `super.<hook>(...)` call. */
export function findLifecycleSuperOmissions(source) {
  const program = parseProgram('lifecycle-source.ts', source);
  const omissions = [];

  const methodName = (key) => {
    if (key.type === 'Identifier') return key.name;
    if (key.type === 'Literal' && typeof key.value === 'string') return key.value;
    return undefined;
  };

  // Directive.update is a render adapter, not a ReactiveElement lifecycle hook. A direct
  // replacement manages its own parts; calling the adapter would also render the entire value.
  // Resolve only top-level value imports and direct bases, so a shadowed or intermediate
  // implementation cannot bypass the superclass policy merely by using the name Directive.
  // AsyncDirective inherits the same adapter, so its direct subclasses replace it the same way.
  const directiveModules = new Map([
    ['lit/directive.js', 'Directive'],
    ['lit-html/directive.js', 'Directive'],
    ['lit/async-directive.js', 'AsyncDirective'],
    ['lit-html/async-directive.js', 'AsyncDirective'],
  ]);
  const directiveBindings = new Set(program.body
    .filter(node => node.type === 'ImportDeclaration' && node.importKind !== 'type' &&
      directiveModules.has(node.source.value))
    .flatMap(node => node.specifiers.filter(specifier => specifier.type === 'ImportSpecifier' &&
      specifier.importKind !== 'type' && methodName(specifier.imported) === directiveModules.get(node.source.value))
      .map(specifier => specifier.local.name)));
  const replaceableDirectiveUpdates = new Set();
  for (const statement of program.body) {
    const declaration = ['ExportNamedDeclaration', 'ExportDefaultDeclaration'].includes(statement.type)
      ? statement.declaration : statement;
    if (declaration?.type !== 'ClassDeclaration' || declaration.superClass?.type !== 'Identifier' ||
      !directiveBindings.has(declaration.superClass.name)) continue;
    for (const member of declaration.body.body) {
      if (member.type === 'MethodDefinition' && !member.computed && !member.static &&
        member.kind === 'method' && methodName(member.key) === 'update') {
        replaceableDirectiveUpdates.add(member);
      }
    }
  }

  const visit = (node) => {
    const hook = node.type === 'MethodDefinition' ? methodName(node.key) : undefined;
    if (
      node.type === 'MethodDefinition' &&
      node.override &&
      node.value.body &&
      callableHooks.has(hook) &&
      !replaceableDirectiveUpdates.has(node)
    ) {
      if (!statementsCallReachableSuper(node.value.body.body, hook)) {
        const line = lineAtOffset(source, node.start);
        omissions.push({ hook, line });
      }
    }
    for (const child of childNodes(node)) visit(child);
  };
  visit(program);

  return omissions;
}


function isCheckedSource(file) {
  return (
    file.endsWith('.ts') &&
    !file.endsWith('.d.ts') &&
    !file.endsWith('.test.ts') &&
    !file.endsWith('.stories.ts')
  );
}

export function checkLifecycleSuper(root = sourceRoot) {
  const failures = [];
  for (const file of walk(root).filter(isCheckedSource)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const omission of findLifecycleSuperOmissions(source)) {
      failures.push({
        ...omission,
        file: path.relative(packageDir, file).replaceAll('\\', '/'),
      });
    }
  }
  return failures;
}

function main() {
  const failures = checkLifecycleSuper();
  if (failures.length > 0) {
    console.error('Lifecycle overrides must call their matching callable superclass hook:');
    for (const failure of failures) {
      console.error(`  ${failure.file}:${failure.line} ${failure.hook}()`);
    }
    process.exitCode = 1;
    return;
  }
  console.log('Lifecycle superclass policy passed.');
}

if (isMainModule(import.meta.url)) main();
