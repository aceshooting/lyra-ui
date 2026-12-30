import {
  declarationIdentity,
  resolveImportTypeDependencies,
  resolveTypeDependencies,
} from './public-api-diff-graph.mjs';
import { entityNameParts, leftmostEntityIdentifier, nodePositionKey } from './public-api-diff-parser.mjs';

/** Built-in wrappers whose first argument may gain a required member without a caller noticing. */
const MEMBER_ONLY_WRAPPERS = new Set(['Partial', 'Pick']);
/** Built-in types that hold values of their arguments. Others, such as `Omit`, stand for the argument itself. */
const CONTAINERS = new Set(['Array', 'ReadonlyArray', 'Record', 'Map', 'ReadonlyMap', 'Set', 'ReadonlySet', 'Promise']);

/**
 * The interfaces and type aliases whose values an application writes itself: everything reachable
 * from a parameter or a writable class property of `roots`, and from the result of a callback the
 * application supplies. A position flips inside each function type, so the detail of an event
 * listener's event is not an input, while the options of a returned controller's method are.
 */
export function inputDeclarations(graph, roots) {
  const inputs = new Map();
  const visited = new Set();
  /** Type parameter constraints or mixin arguments in their original scope, by name. */
  let constraints = new Map();

  // The return of a mixin constructor acts like the class instance. Only writable
  // properties and method parameters accept values from the application.
  const instance = 'instance';
  const MAX_BINDING_DEPTH = 12;

  const resolveBoundArg = (arg, owner, outer) => {
    if (
      arg?.type === 'TSTypeReference' &&
      !arg.typeArguments &&
      owner.module.binderNames.has(nodePositionKey(leftmostEntityIdentifier(arg.typeName)))
    ) {
      const bound = outer.get(entityNameParts(arg.typeName).join('.'));
      if (bound && 'arg' in bound) return bound;
    }
    // Only the names that the argument uses give it its meaning. With every outer name in the key, one
    // declaration would be visited again for each way that leads to it.
    const used = usedParameters(arg, outer);
    const outerParts = [];
    let outerDepth = 0;
    for (const [name, entry] of outer) {
      if (used.has(name) && entry && 'arg' in entry) {
        outerParts.push(`${name}=${entry.key}`);
        if (entry.chainDepth > outerDepth) outerDepth = entry.chainDepth;
      }
    }
    const outerKey = outerParts.length ? `@(${outerParts.join(',')})` : '';
    return {
      arg,
      owner,
      outer,
      chainDepth: outerDepth + 1,
      key: `${owner.module.file}:${nodePositionKey(arg)}${outerKey}`,
    };
  };

  const visitDeclaration = (resolved, input, depth = 0, binding, detailIndex = false) => {
    const identity = declarationIdentity(resolved);
    const outer = constraints;
    const resolvedBindings = [];
    let bindingKey = '';
    if (binding) {
      for (const arg of binding.args.params) {
        const entry = resolveBoundArg(arg, binding.owner, outer);
        if (entry.chainDepth > MAX_BINDING_DEPTH) return;
        resolvedBindings.push(entry);
      }
      bindingKey = `:[${resolvedBindings.map((entry) => entry.key).join(',')}]`;
    }
    const key = `${identity}:${input}:${depth}` + (detailIndex ? ':detail' : '') + bindingKey;
    if (visited.has(key)) return;
    visited.add(key);
    for (const { node } of resolved.records) {
      constraints = withTypeParameters(new Map(), node);
      if (binding) {
        const parameters = [...constraints.keys()];
        resolvedBindings.forEach((entry, i) => {
          if (i < parameters.length) constraints.set(parameters[i], entry);
        });
      }
      if (node.type === 'TSInterfaceDeclaration') {
        if (input === true && depth === 0) inputs.set(identity, resolved);
        visit(node.body?.body, resolved, input, inside(depth));
        for (const base of node.extends ?? []) {
          visit({ type: 'TSTypeReference', typeName: base.expression, typeArguments: base.typeArguments },
            resolved, input, depth);
        }
      } else if (node.type === 'TSTypeAliasDeclaration') {
        if (input === true && depth === 0) inputs.set(identity, resolved);
        visit(node.typeAnnotation, resolved, input, depth, detailIndex);
      } else if (node.type === 'ClassDeclaration') {
        // A class passed as a parameter accepts structural objects, so its non-static public
        // fields (including readonly ones) are inputs; a returned or root class instance is output-only.
        const classInput = input === true ? true : false;
        visit(node.body?.body, resolved, classInput, inside(depth));
        visitReference(
          entityNameParts(node.superClass).join('.'),
          resolved,
          input === true ? true : instance,
          depth,
          node.superTypeArguments ? { owner: resolved, args: node.superTypeArguments } : undefined,
        );
      } else if (node.type === 'VariableDeclarator') visit(node.id?.typeAnnotation, resolved, input);
      else visit(node, resolved, false);
    }
    constraints = outer;
  };

  const visitReference = (name, owner, input, depth = 0, binding) => {
    if (!name) return;
    for (const { resolved } of resolveTypeDependencies(graph, owner, name)) {
      visitDeclaration(resolved, input, depth, binding);
    }
  };

  const visitCallable = (node, owner, input) => {
    const outer = constraints;
    constraints = withTypeParameters(outer, node);
    visit(node.params ?? node.parameters, owner, !input);
    visit(node.returnType, owner, input);
    constraints = outer;
  };

  /** `depth` counts the containers around the input: 0 is the object itself, 1 is `Partial<Options>` or
   * `Map['key']`, where only the member values matter, and 2 is `Maps['map']['key']`. */
  function visit(node, owner, input, depth = 0, detailIndex = false) {
    if (Array.isArray(node)) {
      for (const item of node) visit(item, owner, input, depth, detailIndex);
      return;
    }
    if (!node || typeof node !== 'object') return;
    switch (node.type) {
      case 'TSTypeReference': {
        const args = node.typeArguments?.params;
        const name = entityNameParts(node.typeName).join('.');
        if (owner.module.binderNames.has(nodePositionKey(leftmostEntityIdentifier(node.typeName)))) {
          // A value of a type parameter must satisfy its constraint, which may name the parameter again.
          const outer = constraints;
          const parameter = outer.get(name);
          constraints = parameter?.outer ?? new Map([...outer].filter(([key]) => key !== name));
          visit(parameter?.arg ?? parameter, parameter?.owner ?? owner, input, depth, detailIndex);
          constraints = outer;
          return;
        }
        const known = resolveTypeDependencies(graph, owner, name);
        const binding = known.length > 0 && node.typeArguments ? { owner, args: node.typeArguments } : undefined;
        for (const { resolved } of known) visitDeclaration(resolved, input, depth, binding, detailIndex);
        if (binding) return;
        // The browser or the component creates an event, whatever takes it as a parameter;
        // indexing `CustomEvent<T>['detail']` names the detail payload itself.
        const builtIn = known.length === 0;
        const readingDetail = builtIn && name === 'CustomEvent' && detailIndex;
        const argumentIsInput = input && (known.length > 0 || name !== 'CustomEvent' || readingDetail);
        const argumentDepth = builtIn && MEMBER_ONLY_WRAPPERS.has(name) ? depth + 1
          : (builtIn && CONTAINERS.has(name)) || readingDetail ? inside(depth) : depth;
        visit(args, owner, argumentIsInput, argumentDepth);
        return;
      }
      case 'TSImportType': {
        const known = resolveImportTypeDependencies(graph, owner.module, {
          source: node.source?.value,
          qualifier: entityNameParts(node.qualifier),
        });
        const binding = known.length > 0 && node.typeArguments ? { owner, args: node.typeArguments } : undefined;
        for (const { resolved } of known) visitDeclaration(resolved, input, depth, binding, detailIndex);
        if (binding) return;
        visit(node.typeArguments?.params, owner, input);
        return;
      }
      case 'TSFunctionType':
      case 'TSConstructorType':
      case 'TSMethodSignature':
      case 'TSCallSignatureDeclaration':
      case 'TSConstructSignatureDeclaration':
      case 'TSDeclareFunction':
      case 'FunctionDeclaration':
        if (input === instance && node.type === 'TSConstructorType') visit(node.returnType, owner, instance);
        visitCallable(node, owner, input === true);
        return;
      case 'MethodDefinition':
      case 'TSAbstractMethodDefinition':
        if (!isPublicMember(node)) return;
        if (input === true) {
          if (node.static || node.kind === 'constructor') return;
          visitCallable(node.value, owner, true);
        } else {
          visitCallable(node.value, owner, false);
        }
        return;
      case 'PropertyDefinition':
      case 'AccessorProperty':
      case 'TSAbstractPropertyDefinition':
        if (!isPublicMember(node)) return;
        if (input === true) {
          if (node.static) return;
          visit(node.typeAnnotation, owner, true, depth);
          return;
        }
        // The application supplies what it can assign, so a callback there receives Lyra's objects.
        visit(node.typeAnnotation, owner, !node.readonly);
        return;
      case 'TSPropertySignature':
      case 'TSIndexSignature':
        visit(node.typeAnnotation, owner, input === instance ? !node.readonly : input, depth);
        return;
      case 'TSParameterProperty':
        visit(node.parameter, owner, input);
        return;
      case 'AssignmentPattern':
        visit(node.left, owner, input);
        return;
      case 'TSTypeOperator':
        if (node.operator !== 'keyof') visit(node.typeAnnotation, owner, input, depth);
        return;
      case 'TSIndexedAccessType':
        // Bounded, for an alias that indexes itself.
        visit(node.objectType, owner, input, Math.min(depth + 1, 8), indexIncludes(node.indexType, 'detail'));
        return;
      case 'TSConditionalType':
        visit([node.trueType, node.falseType], owner, input, depth, detailIndex);
        return;
      case 'TSMappedType':
        visit(node.typeAnnotation, owner, input, inside(depth));
        return;
      case 'TSTypeQuery':
        if (input === instance) visitReference(entityNameParts(node.exprName).join('.'), owner, instance);
        return;
      default:
        // Annotations, unions, intersections and parameter names, then the contents of arrays, tuples and literals.
        for (const key of ['typeAnnotation', 'types']) visit(node[key], owner, input, depth, detailIndex);
        for (const key of ['elementType', 'elementTypes', 'members']) visit(node[key], owner, input, inside(depth));
    }
  }

  for (const root of roots) {
    if (root.records.some(({ node }) => !['TSInterfaceDeclaration', 'TSTypeAliasDeclaration'].includes(node.type))) {
      visitDeclaration(root, false);
    }
  }
  return inputs;
}

const inside = (depth) => Math.max(depth - 1, 0);

function indexIncludes(node, name) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'TSLiteralType') return node.literal?.type === 'Literal' && node.literal.value === name;
  if (node.type === 'TSParenthesizedType') return indexIncludes(node.typeAnnotation, name);
  if (node.type === 'TSUnionType') return node.types?.some((item) => indexIncludes(item, name)) ?? false;
  return false;
}

/** The type parameters of `outer` that `node` names, also through the constraint of a parameter without an argument. */
function usedParameters(node, outer, used = new Set()) {
  if (Array.isArray(node)) for (const item of node) usedParameters(item, outer, used);
  else if (node && typeof node === 'object') {
    if (node.type === 'Identifier' && outer.has(node.name) && !used.has(node.name)) {
      used.add(node.name);
      const entry = outer.get(node.name);
      if (entry && !('arg' in entry)) usedParameters(entry, outer, used);
    }
    for (const value of Object.values(node)) usedParameters(value, outer, used);
  }
  return used;
}

function withTypeParameters(outer, node) {
  const params = node.typeParameters?.params ?? [];
  return new Map([...outer, ...params.map(({ name, constraint }) => [name.name ?? name, constraint])]);
}

function isPublicMember(member) {
  return (member.accessibility ?? 'public') === 'public' && member.key?.type !== 'PrivateIdentifier';
}
