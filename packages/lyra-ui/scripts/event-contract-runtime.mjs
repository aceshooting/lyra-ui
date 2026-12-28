import path from 'node:path';
import { parseProgram, visitAst } from './lib/ast.mjs';
import {
  EVENT_NAME_RE,
  RUNTIME_EVENT_MIXINS,
  propertyName,
  resolveBaseClass,
  resolveNamedDeclaration,
  unwrapDeclaration,
  unwrapExpression,
} from './event-contract-graph.mjs';

const walkAst = visitAst;

function literalEventNamesFromType(node) {
  if (!node) return [];
  if (node.type === 'TSTypeAnnotation' || node.type === 'TSParenthesizedType') {
    return literalEventNamesFromType(node.typeAnnotation);
  }
  if (node.type === 'TSLiteralType') return literalEventNames(node.literal);
  if (node.type === 'TSUnionType') {
    return node.types.flatMap((type) => literalEventNamesFromType(type));
  }
  return [];
}

function literalEventNames(node, bindings = new Map(), seen = new Set()) {
  if (!node) return [];
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return EVENT_NAME_RE.test(node.value) ? [node.value] : [];
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    const value = node.quasis[0]?.value?.cooked ?? node.quasis[0]?.value?.raw;
    return typeof value === 'string' && EVENT_NAME_RE.test(value) ? [value] : [];
  }
  if (node.type === 'Identifier' && bindings.has(node.name) && !seen.has(node.name)) {
    const nextSeen = new Set(seen).add(node.name);
    return [...bindings.get(node.name)].flatMap((value) =>
      typeof value === 'string' ? [value] : literalEventNames(value, bindings, nextSeen));
  }
  if (node.type === 'ConditionalExpression') {
    // One unknown arm makes the whole name unknown: its event would go unchecked.
    const arms = [node.consequent, node.alternate].map((arm) => literalEventNames(arm, bindings, seen));
    return arms.every((names) => names.length > 0) ? arms.flat() : [];
  }
  if (
    node.type === 'TSAsExpression' ||
    node.type === 'TSTypeAssertion' ||
    node.type === 'TSNonNullExpression' ||
    node.type === 'ChainExpression'
  ) {
    return literalEventNames(node.expression, bindings, seen);
  }
  return [];
}

function callableParameterTarget(parameter) {
  return parameter?.type === 'AssignmentPattern' ? parameter.left : parameter;
}

function addSeededEventNames(seeds, callable, parameterName, names) {
  if (!parameterName || names.length === 0) return false;
  const callableSeeds = seeds.get(callable) ?? new Map();
  const parameterSeeds = callableSeeds.get(parameterName) ?? new Set();
  const before = parameterSeeds.size;
  for (const name of names) parameterSeeds.add(name);
  callableSeeds.set(parameterName, parameterSeeds);
  seeds.set(callable, callableSeeds);
  return parameterSeeds.size !== before;
}

function isCallableNode(node) {
  return (
    node?.type === 'FunctionExpression' ||
    node?.type === 'ArrowFunctionExpression' ||
    node?.type === 'FunctionDeclaration'
  );
}

function directNestedCallables(callable) {
  const nested = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (isCallableNode(node)) {
      nested.push(node);
      return;
    }
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent' || key === 'start' || key === 'end') continue;
      if (Array.isArray(value)) {
        for (const child of value) visit(child);
      } else if (value && typeof value === 'object' && typeof value.type === 'string') {
        visit(value);
      }
    }
  };
  visit(callable.body);
  return nested;
}

function callableTree(roots) {
  const callables = [];
  const parents = new Map();
  const pending = roots.map((callable) => ({ callable, parent: undefined }));
  while (pending.length > 0) {
    const { callable, parent } = pending.shift();
    callables.push(callable);
    if (parent) parents.set(callable, parent);
    pending.push(...directNestedCallables(callable).map((child) => ({ callable: child, parent: callable })));
  }
  return { callables, parents };
}

function directClassBodies(node) {
  if (node?.type === 'ClassBody') return [node];
  if (node?.type === 'ClassDeclaration' || node?.type === 'ClassExpression') {
    return node.body ? [node.body] : [];
  }
  if (node?.type !== 'Program') return [];
  return node.body
    .map((statement) => unwrapDeclaration(statement))
    .filter((statement) => statement?.type === 'ClassDeclaration')
    .map((statement) => statement.body);
}

function runtimeCancelabilityContexts(node) {
  const classBodies = directClassBodies(node);
  if (classBodies.length === 0) return [{ classBody: undefined, scopes: [node], methods: new Map() }];
  return classBodies.map((classBody) => {
    const methods = new Map();
    const roots = [];
    for (const member of classBody.body ?? []) {
      let callable;
      if (member.type === 'MethodDefinition' && member.value) callable = member.value;
      else if (
        member.type === 'PropertyDefinition' &&
        (member.value?.type === 'ArrowFunctionExpression' ||
          member.value?.type === 'FunctionExpression')
      ) {
        callable = member.value;
      }
      if (!callable) continue;
      roots.push(callable);
      const name = propertyName(member.key);
      // Only private helpers have a closed set of class-internal call sites. A public/protected
      // string parameter may be invoked externally with an arbitrary name and must fail closed.
      if (name && member.accessibility === 'private') methods.set(name, callable);
    }
    const { callables, parents } = callableTree(roots);
    return { classBody, scopes: callables, parents, methods };
  });
}

function booleanValuesFromType(node) {
  if (!node) return undefined;
  if (node.type === 'TSTypeAnnotation' || node.type === 'TSParenthesizedType') {
    return booleanValuesFromType(node.typeAnnotation);
  }
  if (
    node.type === 'TSLiteralType' &&
    node.literal?.type === 'Literal' &&
    typeof node.literal.value === 'boolean'
  ) {
    return [node.literal.value];
  }
  if (node.type === 'TSBooleanKeyword') return [false, true];
  if (node.type === 'TSUnionType') {
    const values = node.types.flatMap((type) => booleanValuesFromType(type) ?? []);
    return values.length > 0 ? [...new Set(values)] : undefined;
  }
  return undefined;
}

function eventInitValuesFromType(node) {
  if (!node) return undefined;
  if (node.type === 'TSTypeAnnotation' || node.type === 'TSParenthesizedType') {
    return eventInitValuesFromType(node.typeAnnotation);
  }
  if (node.type === 'TSUnionType') {
    const values = [];
    for (const type of node.types) {
      const branch = eventInitValuesFromType(type);
      if (!branch) return undefined;
      values.push(...branch);
    }
    return [...new Set(values)];
  }
  if (node.type !== 'TSTypeLiteral') return undefined;
  const member = [...node.members].reverse().find(
    (candidate) =>
      candidate.type === 'TSPropertySignature' &&
      propertyName(candidate.key) === 'cancelable',
  );
  if (!member) return undefined;
  const values = booleanValuesFromType(member.typeAnnotation);
  if (!values) return undefined;
  return member.optional ? [...new Set([false, ...values])] : values;
}

function booleanExpressionObservations(expression, booleanMembers) {
  const value = unwrapExpression(expression);
  if (value?.type === 'Literal' && typeof value.value === 'boolean') return [value.value];
  if (
    value?.type === 'MemberExpression' &&
    value.object?.type === 'ThisExpression'
  ) {
    const memberValue = booleanMembers.get(propertyName(value.property));
    if (typeof memberValue === 'boolean') return [memberValue];
  }
  if (value?.type === 'ConditionalExpression') {
    return [...new Set([
      ...booleanExpressionObservations(value.consequent, booleanMembers),
      ...booleanExpressionObservations(value.alternate, booleanMembers),
    ])];
  }
  return [false, true];
}

function objectPropertyName(entry) {
  if (!entry.computed) return propertyName(entry.key);
  const key = unwrapExpression(entry.key);
  if (key?.type === 'Literal' && typeof key.value === 'string') return key.value;
  if (key?.type === 'TemplateLiteral' && key.expressions.length === 0) {
    return key.quasis[0]?.value?.cooked ?? key.quasis[0]?.value?.raw;
  }
  return undefined;
}

function cancelabilityObservations(
  options,
  booleanMembers = new Map(),
  eventInitBindings = new Map(),
) {
  const value = unwrapExpression(options);
  if (!value || (value.type === 'Identifier' && value.name === 'undefined')) return [false];
  if (value.type === 'Identifier') {
    const observations = eventInitBindings.get(value.name);
    return observations ? [...observations] : ['unresolved'];
  }
  if (value.type !== 'ObjectExpression') return ['unresolved'];

  let observations = [false];
  for (const entry of value.properties) {
    if (entry.type === 'SpreadElement') {
      // A spread that comes after an explicit key may omit, replace, or change that key. Keeping
      // both outcomes is conservative; a later explicit property still overwrites it below.
      observations = [false, true];
      continue;
    }
    if (entry.type !== 'Property') continue;
    const key = objectPropertyName(entry);
    if (entry.computed && key === undefined) {
      // The key may or may not be `cancelable`; retain the prior value and the value this property
      // would assign when it is. A later explicit key still overwrites both possibilities.
      observations = [...new Set([
        ...observations,
        ...booleanExpressionObservations(entry.value, booleanMembers),
      ])];
      continue;
    }
    if (key !== 'cancelable') continue;
    observations = booleanExpressionObservations(entry.value, booleanMembers);
  }
  return observations;
}

function cloneBinding(binding) {
  return {
    events: binding.events ? new Set(binding.events) : null,
    init: [...binding.init],
  };
}

function cloneBindingStack(stack) {
  return stack.map((scope) => new Map(
    [...scope].map(([name, binding]) => [name, cloneBinding(binding)]),
  ));
}

function assignBinding(stack, name, binding) {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    if (!stack[index].has(name)) continue;
    stack[index].set(name, binding);
    return;
  }
  stack.at(-1).set(name, binding);
}

function mergeBindingStacks(target, branches) {
  for (let scopeIndex = 0; scopeIndex < target.length; scopeIndex += 1) {
    for (const name of target[scopeIndex].keys()) {
      const bindings = branches.map((branch) => branch[scopeIndex].get(name));
      const events = bindings.every((binding) => binding?.events)
        ? new Set(bindings.flatMap((binding) => [...binding.events]))
        : null;
      const init = [...new Set(bindings.flatMap((binding) => binding?.init ?? ['unresolved']))];
      target[scopeIndex].set(name, { events, init });
    }
  }
}

function eventNameBindingsFromStack(stack) {
  const bindings = new Map();
  for (const scope of stack) {
    for (const [name, binding] of scope) {
      bindings.set(name, binding.events ?? new Set());
    }
  }
  return bindings;
}

function eventInitBindingsFromStack(stack) {
  const bindings = new Map();
  for (const scope of stack) {
    for (const [name, binding] of scope) bindings.set(name, binding.init);
  }
  return bindings;
}

function eventNamesAt(node, stack) {
  const names = literalEventNames(node, eventNameBindingsFromStack(stack));
  return names.length > 0 ? new Set(names) : null;
}

function eventInitAt(node, stack, booleanMembers) {
  return cancelabilityObservations(
    node,
    booleanMembers,
    eventInitBindingsFromStack(stack),
  );
}

function bindingForDeclaration(target, initializer, stack, booleanMembers, seededNames) {
  const typeNames = literalEventNamesFromType(target.typeAnnotation);
  const initializedNames = eventNamesAt(initializer, stack);
  const events = new Set([
    ...(seededNames ?? []),
    ...typeNames,
    ...(initializedNames ?? []),
  ]);
  const typeInit = eventInitValuesFromType(target.typeAnnotation);
  const initializedInit = initializer
    ? eventInitAt(initializer, stack, booleanMembers)
    : undefined;
  return {
    events: events.size > 0 ? events : null,
    init: initializedInit ?? typeInit ?? ['unresolved'],
  };
}

/**
 * Carry typed parameters into nested callbacks only when an intervening write or declaration
 * cannot change their value. An opaque capture stays unresolved.
 */
function capturedParameterBindings(callable, parents, seeds, booleanMembers) {
  const captured = new Map();
  const ancestors = [];
  for (let parent = parents?.get(callable); parent; parent = parents.get(parent)) ancestors.unshift(parent);
  for (const ancestor of ancestors) {
    for (const parameter of ancestor.params ?? []) {
      const target = callableParameterTarget(parameter);
      if (target?.type !== 'Identifier') continue;
      let reassignedOrShadowed = false;
      walkAst(ancestor.body, (candidate) => {
        if (candidate.type === 'VariableDeclarator' && candidate.id?.type === 'Identifier' &&
            candidate.id.name === target.name) reassignedOrShadowed = true;
        if (candidate.type === 'AssignmentExpression' && candidate.left?.type === 'Identifier' &&
            candidate.left.name === target.name) reassignedOrShadowed = true;
      });
      if (reassignedOrShadowed) continue;
      captured.set(target.name, bindingForDeclaration(
        target,
        parameter.type === 'AssignmentPattern' ? parameter.right : undefined,
        [captured],
        booleanMembers,
        seeds?.get(ancestor)?.get(target.name),
      ));
    }
  }
  return captured;
}

function walkCallableLexically(callable, seededNames, booleanMembers, onCall, captured = new Map(), parameterInits = new Map()) {
  const parameters = new Map();
  for (const parameter of callable.params ?? []) {
    const target = callableParameterTarget(parameter);
    if (target?.type !== 'Identifier') continue;
    const binding = bindingForDeclaration(
      target,
      parameter.type === 'AssignmentPattern' ? parameter.right : undefined,
      [captured, parameters],
      booleanMembers,
      seededNames?.get(target.name),
    );
    if (binding.init.includes('unresolved') && parameterInits.has(target.name)) {
      binding.init = parameterInits.get(target.name);
    }
    parameters.set(
      target.name,
      binding,
    );
  }
  let stack = [captured, parameters];

  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (isCallableNode(node) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      return;
    }
    if (node.type === 'BlockStatement') {
      stack.push(new Map());
      for (const statement of node.body ?? []) visit(statement);
      stack.pop();
      return;
    }
    if (node.type === 'IfStatement') {
      visit(node.test);
      const original = stack;
      const consequent = cloneBindingStack(original);
      stack = consequent;
      visit(node.consequent);
      const alternate = cloneBindingStack(original);
      stack = alternate;
      visit(node.alternate);
      stack = original;
      mergeBindingStacks(original, [consequent, alternate]);
      return;
    }
    if (
      node.type === 'WhileStatement' ||
      node.type === 'DoWhileStatement' ||
      node.type === 'ForStatement' ||
      node.type === 'ForInStatement' ||
      node.type === 'ForOfStatement'
    ) {
      const original = stack;
      const zeroIterations = cloneBindingStack(original);
      const iteration = cloneBindingStack(original);
      stack = iteration;
      // Visit in source order where possible; merging with the zero-iteration snapshot keeps any
      // outer binding assigned in a loop conservative after it exits.
      if (node.type === 'ForStatement') {
        visit(node.init);
        visit(node.test);
        visit(node.body);
        visit(node.update);
      } else if (node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
        visit(node.right);
        visit(node.left);
        visit(node.body);
      } else {
        visit(node.test);
        visit(node.body);
      }
      stack = original;
      mergeBindingStacks(original, [zeroIterations, iteration]);
      return;
    }
    if (node.type === 'VariableDeclaration') {
      for (const declaration of node.declarations ?? []) {
        visit(declaration.init);
        if (declaration.id?.type !== 'Identifier') continue;
        stack.at(-1).set(
          declaration.id.name,
          bindingForDeclaration(
            declaration.id,
            declaration.init,
            stack,
            booleanMembers,
          ),
        );
      }
      return;
    }
    if (node.type === 'AssignmentExpression' && node.left?.type === 'Identifier') {
      visit(node.right);
      assignBinding(
        stack,
        node.left.name,
        bindingForDeclaration(node.left, node.right, stack, booleanMembers),
      );
      return;
    }
    if (node.type === 'UpdateExpression' && node.argument?.type === 'Identifier') {
      assignBinding(stack, node.argument.name, { events: null, init: ['unresolved'] });
      return;
    }
    if (node.type === 'CallExpression') onCall(node, stack);

    for (const [key, value] of Object.entries(node)) {
      if (
        key === 'parent' ||
        key === 'start' ||
        key === 'end' ||
        key === 'typeAnnotation' ||
        key === 'returnType' ||
        key === 'typeArguments' ||
        key === 'typeParameters'
      ) {
        continue;
      }
      if (Array.isArray(value)) {
        for (const child of value) visit(child);
      } else if (value && typeof value === 'object' && typeof value.type === 'string') {
        visit(value);
      }
    }
  };
  visit(callable.body ?? callable);
}

function directEmittedParameterNames(callable) {
  const parameterNames = new Set(
    (callable.params ?? [])
      .map((parameter) => callableParameterTarget(parameter))
      .filter((parameter) => parameter?.type === 'Identifier')
      .map((parameter) => parameter.name),
  );
  const emitted = new Set();
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (isCallableNode(node) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      return;
    }
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      const argument = unwrapExpression(node.arguments[0]);
      if (
        callee?.type === 'MemberExpression' &&
        unwrapExpression(callee.object)?.type === 'ThisExpression' &&
        propertyName(callee.property) === 'emit' &&
        argument?.type === 'Identifier' &&
        parameterNames.has(argument.name)
      ) {
        emitted.add(argument.name);
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent' || key === 'start' || key === 'end') continue;
      if (Array.isArray(value)) {
        for (const child of value) visit(child);
      } else if (value && typeof value === 'object' && typeof value.type === 'string') {
        visit(value);
      }
    }
  };
  visit(callable.body);
  return emitted;
}

function privateHelperEventNameSeeds(context, booleanMembers) {
  const seeds = new Map();
  let changed = true;
  while (changed) {
    changed = false;
    for (const caller of context.scopes) {
      walkCallableLexically(caller, seeds.get(caller), booleanMembers, (candidate, stack) => {
        const callee = candidate.callee;
        if (
          callee?.type !== 'MemberExpression' ||
          callee.object?.type !== 'ThisExpression'
        ) {
          return;
        }
        const target = context.methods.get(propertyName(callee.property));
        if (!target) return;
        for (let index = 0; index < (target.params?.length ?? 0); index += 1) {
          const parameter = callableParameterTarget(target.params[index]);
          if (parameter?.type !== 'Identifier') continue;
          const names = eventNamesAt(candidate.arguments[index], stack);
          if (!names) continue;
          changed = addSeededEventNames(
            seeds,
            target,
            parameter.name,
            [...names],
          ) || changed;
        }
      }, capturedParameterBindings(caller, context.parents, seeds, booleanMembers));
    }
  }
  return seeds;
}

function constructorWrittenMembers(classBody) {
  const written = new Set();
  const constructor = (classBody?.body ?? []).find(
    (member) => member.type === 'MethodDefinition' && member.kind === 'constructor',
  );
  if (!constructor) return written;
  walkAst(constructor.value?.body, (candidate) => {
    if (candidate.type !== 'AssignmentExpression') return;
    const target = unwrapExpression(candidate.left);
    if (target?.type !== 'MemberExpression') return;
    const object = unwrapExpression(target.object);
    if (object?.type !== 'ThisExpression') return;
    const name = propertyName(target.property);
    if (name) written.add(name);
  });
  return written;
}

function literalBooleanMembersForClassBody(classBody, inherited = new Map()) {
  const members = new Map(inherited);
  const constructorWrites = constructorWrittenMembers(classBody);
  for (const member of classBody?.body ?? []) {
    const name = propertyName(member.key);
    if (!name) continue;
    // Every direct override first invalidates a base invariant. Only the two proven immutable
    // shapes below may establish a replacement constant.
    members.delete(name);
    let value;
    if (
      member.type === 'MethodDefinition' &&
      member.kind === 'get' &&
      member.value?.body?.body?.length === 1 &&
      member.value.body.body[0].type === 'ReturnStatement'
    ) {
      value = member.value.body.body[0].argument;
    } else if (
      member.type === 'PropertyDefinition' &&
      member.readonly &&
      !constructorWrites.has(name)
    ) {
      value = member.value;
    }
    if (value?.type === 'Literal' && typeof value.value === 'boolean') {
      members.set(name, value.value);
    }
  }
  return members;
}

function isThisEmitCall(candidate) {
  const callee = candidate?.callee;
  return (
    candidate?.type === 'CallExpression' &&
    callee?.type === 'MemberExpression' &&
    unwrapExpression(callee.object)?.type === 'ThisExpression' &&
    propertyName(callee.property) === 'emit'
  );
}

function runtimeEventAnalysisFromNode(node, suppliedBooleanMembers, contextualParameterInits = new Map(), callbackEventNames = new Map()) {
  const observations = new Map();
  let unresolvedNames = 0;
  for (const context of runtimeCancelabilityContexts(node)) {
    const booleanMembers = suppliedBooleanMembers ??
      literalBooleanMembersForClassBody(context.classBody);
    const seeds = privateHelperEventNameSeeds(context, booleanMembers);
    for (const [callback, names] of callbackEventNames) {
      const parameter = callableParameterTarget(callback.params?.[0]);
      if (parameter?.type === 'Identifier') addSeededEventNames(seeds, callback, parameter.name, names);
    }
    const helperEventParameters = new Map(
      [...context.methods.values()].map((callable) => [
        callable,
        directEmittedParameterNames(callable),
      ]),
    );

    // A private helper is closed-world only when every event-carrying argument resolves. Keep a
    // dynamic call visible even if another call seeded the same helper with a literal.
    for (const scope of context.scopes) {
      walkCallableLexically(scope, seeds.get(scope), booleanMembers, (candidate, stack) => {
        const callee = candidate.callee;
        if (
          callee?.type !== 'MemberExpression' ||
          callee.object?.type !== 'ThisExpression'
        ) {
          return;
        }
        const target = context.methods.get(propertyName(callee.property));
        if (!target) return;
        const eventParameters = helperEventParameters.get(target);
        for (let index = 0; index < (target.params?.length ?? 0); index += 1) {
          const parameter = callableParameterTarget(target.params[index]);
          if (
            parameter?.type === 'Identifier' &&
            eventParameters.has(parameter.name) &&
            !eventNamesAt(candidate.arguments[index], stack)
          ) {
            unresolvedNames += 1;
          }
        }
      }, capturedParameterBindings(scope, context.parents, seeds, booleanMembers), contextualParameterInits.get(scope));
    }

    for (const scope of context.scopes) {
      walkCallableLexically(scope, seeds.get(scope), booleanMembers, (candidate, stack) => {
        if (!isThisEmitCall(candidate)) return;
        const names = eventNamesAt(candidate.arguments[0], stack);
        if (!names) {
          unresolvedNames += 1;
          return;
        }
        const values = eventInitAt(candidate.arguments[2], stack, booleanMembers);
        for (const name of names) {
          const observed = observations.get(name) ?? new Set();
          for (const value of values) observed.add(value);
          observations.set(name, observed);
        }
      }, capturedParameterBindings(scope, context.parents, seeds, booleanMembers), contextualParameterInits.get(scope));
    }
  }
  return runtimeAnalysisFromObservations(observations, unresolvedNames);
}

/** Derives observed cancelability from statically named `this.emit()` calls in TypeScript source. */
export function runtimeEventCancelabilityFromSource(source, file = 'event-contract-fixture.ts') {
  const program = parseProgram(file, source);
  const analysis = runtimeEventAnalysisFromNode(program);
  if (analysis.unresolvedNames > 0) {
    throw new Error(
      `${file}: could not statically resolve ${analysis.unresolvedNames} emitted event name${
        analysis.unresolvedNames === 1 ? '' : 's'
      }`,
    );
  }
  const unresolvedEvents = [...analysis.events]
    .filter(([, cancelability]) => cancelability === 'unresolved')
    .map(([event]) => event);
  if (unresolvedEvents.length > 0) {
    throw new Error(`${file}: unresolved EventInit cancelability for ${unresolvedEvents.join(', ')}`);
  }
  return analysis.events;
}

function mergeRuntimeCancelability(target, source) {
  for (const [event, cancelability] of source) {
    const observed = target.get(event) ?? new Set();
    if (cancelability === 'always' || cancelability === 'conditional') observed.add(true);
    if (cancelability === 'never' || cancelability === 'conditional') observed.add(false);
    if (cancelability === 'unresolved') observed.add('unresolved');
    target.set(event, observed);
  }
}

function runtimeAnalysisFromObservations(observations, unresolvedNames) {
  return {
    events: new Map(
      [...observations]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([event, values]) => [
          event,
          values.has('unresolved')
            ? 'unresolved'
            : values.size > 1
              ? 'conditional'
              : values.has(true)
                ? 'always'
                : 'never',
        ]),
    ),
    unresolvedNames,
  };
}

function runtimeMixinNamesFromExpression(module, expression, names = new Set()) {
  const value = unwrapExpression(expression);
  if (!value) return names;
  if (value.type === 'Identifier') {
    const alias = module.mixinAliases.get(value.name);
    if (alias) names.add(alias);
    return names;
  }
  if (value.type !== 'CallExpression') return names;
  if (value.callee?.type === 'Identifier') {
    const importedName = module.imports.get(value.callee.name)?.imported ?? value.callee.name;
    if (RUNTIME_EVENT_MIXINS.has(importedName)) names.add(value.callee.name);
  }
  for (const argument of value.arguments ?? []) {
    runtimeMixinNamesFromExpression(module, argument, names);
  }
  return names;
}

function runtimeMixinAnalysis(graph, fromModule, localName, seen = new Set()) {
  const imported = fromModule.imports.get(localName);
  const canonicalName = imported?.imported ?? localName;
  if (!RUNTIME_EVENT_MIXINS.has(canonicalName) || !imported?.file) {
    return { events: new Map(), unresolvedNames: 0 };
  }
  const key = `${imported.file}#${canonicalName}`;
  if (graph.runtimeMixins.has(key)) return graph.runtimeMixins.get(key);
  if (seen.has(key)) return { events: new Map(), unresolvedNames: 0 };
  const nextSeen = new Set(seen).add(key);
  const module = graph.get(imported.file);
  const observations = new Map();
  let unresolvedNames = 0;
  const classes = [];
  walkAst(module.program, (candidate) => {
    if (candidate.type === 'ClassDeclaration' || candidate.type === 'ClassExpression') {
      classes.push(candidate);
    }
  });
  for (const classDeclaration of classes) {
    const own = runtimeEventAnalysisFromNode(
      classDeclaration.body,
      undefined,
      contextualFormInvalidCallbackInits(graph, module, classDeclaration),
    );
    mergeRuntimeCancelability(observations, own.events);
    unresolvedNames += own.unresolvedNames;
  }
  walkAst(module.program, (candidate) => {
    if (candidate.type !== 'ClassDeclaration' && candidate.type !== 'ClassExpression') return;
    for (const dependency of runtimeMixinNamesFromExpression(module, candidate.superClass)) {
      const inherited = runtimeMixinAnalysis(graph, module, dependency, nextSeen);
      mergeRuntimeCancelability(observations, inherited.events);
      unresolvedNames += inherited.unresolvedNames;
    }
  });
  const analysis = runtimeAnalysisFromObservations(observations, unresolvedNames);
  graph.runtimeMixins.set(key, analysis);
  return analysis;
}

function runtimeMixinAnalysisForClass(graph, module, classDeclaration, localName) {
  const analysis = runtimeMixinAnalysis(graph, module, localName);
  const canonicalName = module.imports.get(localName)?.imported ?? localName;
  if (canonicalName !== 'DocumentAnchorTarget' && canonicalName !== 'DocumentAnchorTargetBase') return analysis;
  let bindsSelection = false;
  walkAst(classDeclaration.body, node => {
    const callee = unwrapExpression(node.callee);
    if (node.type === 'CallExpression' && callee?.type === 'MemberExpression' &&
        ['ThisExpression', 'Super'].includes(unwrapExpression(callee.object)?.type) &&
        propertyName(callee.property) === 'bindTextSelection') bindsSelection = true;
  });
  if (bindsSelection) return analysis;
  const events = new Map(analysis.events);
  events.delete('lr-text-select');
  return { events, unresolvedNames: analysis.unresolvedNames };
}

function effectiveClassLiteralBooleanMembers(graph, module, classDeclaration, seen = new Set()) {
  const className = classDeclaration.id?.name;
  const key = `${module.file}#${className ?? '<anonymous>'}`;
  if (seen.has(key)) return new Map();
  seen.add(key);
  const base = resolveBaseClass(graph, module, classDeclaration);
  const members = base
    ? effectiveClassLiteralBooleanMembers(graph, base.module, base.declaration, seen)
    : new Map();
  return literalBooleanMembersForClassBody(classDeclaration.body, members);
}

const FORM_CONTROL_CONTROLLERS = [
  { relativePath: 'src/internal/form-control-controller.ts', className: 'FormControlController' },
  { relativePath: 'src/internal/form-control-controller-core.ts', className: 'FormControlCoreController' },
];

/** Resolve the callback's exact EventInit contract from the controller declaration. */
function formControlInvalidInitValues(controller, graph = undefined, className = undefined) {
  const resolvedClass = className ?? (
    controller.classes.has('FormControlController') ? 'FormControlController' : 'FormControlCoreController'
  );
  const constructor = controller.classes.get(resolvedClass)?.body.body.find(
    (member) => member.type === 'MethodDefinition' && member.kind === 'constructor',
  );
  const optionsType = callableParameterTarget(constructor?.value?.params?.[1])?.typeAnnotation?.typeAnnotation;
  if (optionsType?.type !== 'TSTypeReference' || optionsType.typeName?.name !== 'FormControlOptions') {
    return undefined;
  }
  const optionsInterface = graph
    ? resolveNamedDeclaration(graph, controller, 'FormControlOptions', 'interfaces')?.declaration
    : controller.interfaces.get('FormControlOptions');
  const invalidOption = optionsInterface?.body.body.find(
    (member) => member.type === 'TSPropertySignature' && propertyName(member.key) === 'invalid',
  );
  const invalidType = invalidOption?.typeAnnotation?.typeAnnotation;
  if (invalidType?.type !== 'TSFunctionType') return undefined;
  const invalidParameter = callableParameterTarget(invalidType.params?.[0]);
  return eventInitValuesFromType(invalidParameter?.typeAnnotation);
}

export function formControlInvalidInitValuesFromSource(source) {
  const program = parseProgram('form-control-controller-core.ts', source);
  const interfaces = new Map();
  const classes = new Map();
  for (const statement of program.body) {
    const declaration = unwrapDeclaration(statement);
    if (declaration?.type === 'TSInterfaceDeclaration') interfaces.set(declaration.id.name, declaration);
    if (declaration?.type === 'ClassDeclaration') classes.set(declaration.id.name, declaration);
  }
  return formControlInvalidInitValues({ interfaces, classes });
}

/** Read the imported API before treating a contextually typed `init` as known. */
function contextualFormInvalidCallbackInits(graph, module, classDeclaration) {
  const allowedByLocal = new Map();
  for (const { relativePath, className } of FORM_CONTROL_CONTROLLERS) {
    const controllerFile = path.resolve(graph.root, relativePath);
    const localNames = [...module.imports]
      .filter(([, imported]) => imported.imported === className && imported.file === controllerFile)
      .map(([local]) => local);
    if (localNames.length === 0) continue;
    const allowedInit = formControlInvalidInitValues(graph.get(controllerFile), graph, className);
    if (!allowedInit) continue;
    for (const local of localNames) allowedByLocal.set(local, allowedInit);
  }
  if (allowedByLocal.size === 0) return new Map();

  const callbacks = new Map();
  walkAst(classDeclaration.body, (candidate) => {
    if (candidate.type !== 'NewExpression' || candidate.callee?.type !== 'Identifier') return;
    const allowedInit = allowedByLocal.get(candidate.callee.name);
    if (!allowedInit) return;
    const options = unwrapExpression(candidate.arguments?.[1]);
    if (options?.type !== 'ObjectExpression') return;
    for (const property of options.properties) {
      if (property.type !== 'Property' || objectPropertyName(property) !== 'invalid') continue;
      const callback = unwrapExpression(property.value);
      if (!isCallableNode(callback)) continue;
      const parameter = callableParameterTarget(callback.params?.[0]);
      if (parameter?.type === 'Identifier') callbacks.set(callback, new Map([[parameter.name, allowedInit]]));
    }
  });
  return callbacks;
}

/** Derive forwarded names from the imported reporter's actual calls. An escaping host or a
 * dynamic event name makes the callback opaque, so the normal unresolved-name check still fires. */
function copyReporterEventNames(module) {
  const reporter = module.program.body.find(statement => statement.type === 'ExportNamedDeclaration' &&
    statement.declaration?.type === 'FunctionDeclaration' && statement.declaration.id?.name === 'reportCopyOutcome')?.declaration;
  const host = reporter?.params[0];
  if (host?.type !== 'Identifier') return [];
  const names = new Set();
  const references = [];
  const receivers = new Set();
  walkAst(reporter.body, node => {
    if (node.type === 'Identifier' && node.name === host.name) references.push(node);
    if (node.type !== 'CallExpression') return;
    const member = node.callee;
    if (member?.type !== 'MemberExpression' || member.computed || member.object?.name !== host.name) return;
    if (propertyName(member.property) === 'emit') {
      const argument = node.arguments[0];
      if (argument?.type !== 'Literal' || typeof argument.value !== 'string' || !EVENT_NAME_RE.test(argument.value)) return;
      names.add(argument.value);
    } else if (propertyName(member.property) !== 'announce') return;
    receivers.add(member.object);
  });
  return references.every(reference => receivers.has(reference)) ? [...names] : [];
}

function contextualCopyReporterEvents(graph, module, declaration) {
  const file = path.resolve(graph.root, 'src/internal/record-copy-feedback.ts');
  const imports = new Set([...module.imports].filter(([, entry]) =>
    entry.imported === 'reportCopyOutcome' && entry.file === file).map(([name]) => name));
  const callbacks = new Map();
  if (!imports.size) return callbacks;
  const names = copyReporterEventNames(graph.get(file));
  if (!names.length) return callbacks;
  walkAst(declaration.body, node => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier' || !imports.has(node.callee.name)) return;
    const options = unwrapExpression(node.arguments[0]);
    if (options?.type !== 'ObjectExpression') return;
    const emit = options.properties.find(property => property.type === 'Property' && objectPropertyName(property) === 'emit');
    if (isCallableNode(emit?.value)) callbacks.set(emit.value, names);
  });
  return callbacks;
}

/** String-literal members of a type annotation, or undefined when any member is not one. */
function literalEventNameUnion(type) {
  if (!type) return undefined;
  const members = type.type === 'TSUnionType' ? type.types : [type];
  const names = members.map((member) =>
    member.type === 'TSLiteralType' && typeof member.literal?.value === 'string' && EVENT_NAME_RE.test(member.literal.value)
      ? member.literal.value
      : undefined);
  return names.length && names.every(Boolean) ? names : undefined;
}

/**
 * Seeds an emit callback handed to an imported helper whose matching parameter is typed as a
 * function taking a closed string-literal union of event names: the type system already confines
 * every name the helper can pass, so `(name, detail) => this.emit(name, detail)` stays decidable.
 */
function contextualTypedEmitCallbacks(graph, module, declaration) {
  const callbacks = new Map();
  const signatures = new Map();
  const callbackNames = (localName) => {
    const entry = module.imports.get(localName);
    if (!entry?.file) return undefined;
    const key = `${entry.file}#${entry.imported}`;
    if (signatures.has(key)) return signatures.get(key);
    let names;
    const helper = graph.get(entry.file)?.program.body.find((statement) =>
      statement.type === 'ExportNamedDeclaration' && statement.declaration?.type === 'FunctionDeclaration'
      && statement.declaration.id?.name === entry.imported)?.declaration;
    if (helper) {
      names = helper.params.map((parameter) => {
        const callback = parameter.typeAnnotation?.typeAnnotation;
        return callback?.type === 'TSFunctionType' && !callback.typeParameters
          ? literalEventNameUnion(callback.params[0]?.typeAnnotation?.typeAnnotation)
          : undefined;
      });
      if (!names.some(Boolean)) names = undefined;
    }
    signatures.set(key, names);
    return names;
  };
  walkAst(declaration.body, (node) => {
    if (node.type !== 'CallExpression' || node.callee?.type !== 'Identifier') return;
    const names = callbackNames(node.callee.name);
    if (!names) return;
    node.arguments.forEach((argument, index) => {
      const callback = unwrapExpression(argument);
      if (names[index] && isCallableNode(callback)) callbacks.set(callback, names[index]);
    });
  });
  return callbacks;
}

export function effectiveClassRuntimeEventAnalysis(
  graph,
  module,
  classDeclaration,
  seen = new Set(),
  booleanMembers = effectiveClassLiteralBooleanMembers(graph, module, classDeclaration),
) {
  const className = classDeclaration.id?.name;
  const key = `${module.file}#${className ?? '<anonymous>'}`;
  if (seen.has(key)) return { events: new Map(), unresolvedNames: 0 };
  seen.add(key);

  const own = runtimeEventAnalysisFromNode(
    classDeclaration.body,
    booleanMembers,
    contextualFormInvalidCallbackInits(graph, module, classDeclaration),
    new Map([
      ...contextualCopyReporterEvents(graph, module, classDeclaration),
      ...contextualTypedEmitCallbacks(graph, module, classDeclaration),
    ]),
  );
  const observations = new Map();
  mergeRuntimeCancelability(observations, own.events);
  let unresolvedNames = own.unresolvedNames;
  for (const mixin of runtimeMixinNamesFromExpression(module, classDeclaration.superClass)) {
    const mixed = runtimeMixinAnalysisForClass(graph, module, classDeclaration, mixin);
    mergeRuntimeCancelability(observations, mixed.events);
    unresolvedNames += mixed.unresolvedNames;
  }
  const base = resolveBaseClass(graph, module, classDeclaration);
  if (base) {
    const inherited = effectiveClassRuntimeEventAnalysis(
      graph,
      base.module,
      base.declaration,
      seen,
      booleanMembers,
    );
    mergeRuntimeCancelability(observations, inherited.events);
    unresolvedNames += inherited.unresolvedNames;
  }
  return runtimeAnalysisFromObservations(observations, unresolvedNames);
}
