import { addEntry, addPresence, addTypeSurface, normalizeParameterText } from './public-api-diff-entries.mjs';
import {
  canonicalNodeText,
  declarationIdentity,
  namespaceMemberBindings,
  resolveImportTypeDependencies,
  resolveTypeDependencies,
  tupleElementAliasType,
  typeNodeText,
} from './public-api-diff-graph.mjs';
import {
  declarationRecords,
  entityNameParts,
  leftmostEntityIdentifier,
  nodePositionKey,
  nodeText,
  parseDeclarationModule,
  propertyName,
  symbolPathKey,
} from './public-api-diff-parser.mjs';
import { normalizeType, normalizeWhitespace } from './public-api-diff-types.mjs';

export function normalizeTypeParameters(module, node) {
  return (node?.typeParameters?.params ?? []).map((parameter) => ({
    name:
      module.binderNames.get(nodePositionKey(parameter.name))
      ?? propertyName(parameter.name, module)
      ?? 'T',
    constraint: parameter.constraint
      ? normalizeType(canonicalNodeText(module, parameter.constraint))
      : null,
    default: parameter.default
      ? normalizeType(canonicalNodeText(module, parameter.default))
      : null,
    in: Boolean(parameter.in),
    out: Boolean(parameter.out),
    const: Boolean(parameter.const),
  }));
}

function typeParameterSignature(parameters) {
  if (parameters.length === 0) return '';
  return `<${parameters.map((parameter) => [
    parameter.in ? 'in' : '',
    parameter.out ? 'out' : '',
    parameter.const ? 'const' : '',
    parameter.name,
    parameter.constraint ? `extends:${parameter.constraint}` : '',
    parameter.default ? `default:${parameter.default}` : '',
  ].filter(Boolean).join(':')).join(',')}>`;
}

function normalizeParameterNode(module, parameter) {
  return normalizeParameterText(canonicalNodeText(module, parameter) || 'value: unknown');
}

function memberPropertyName(member, module) {
  return (member.computed && module.computedMemberName?.(member.key))
    || propertyName(member.key, module);
}

function memberDescriptor(module, member) {
  const methodNode = member.value && typeof member.value === 'object' ? member.value : member;
  let kind = 'property';
  if (member.type === 'TSMethodSignature' || member.type === 'MethodDefinition') kind = 'method';
  else if (member.type === 'TSCallSignatureDeclaration') kind = 'call';
  else if (member.type === 'TSConstructSignatureDeclaration') kind = 'construct';
  else if (member.type === 'TSIndexSignature') kind = 'index';
  else if (member.kind === 'constructor') kind = 'constructor';
  const parameters = methodNode.params ?? member.parameters;
  const name = kind === 'call' || kind === 'construct' || kind === 'index'
    ? kind
    : memberPropertyName(member, module) ?? member.kind ?? 'member';
  const normalizedParameters = parameters?.map((parameter) => normalizeParameterNode(module, parameter));
  const typeParameters = normalizeTypeParameters(module, methodNode);
  const genericSignature = typeParameterSignature(typeParameters);
  const signature = normalizedParameters ? `(${normalizedParameters.join(',')})` : '';
  return {
    member,
    kind: kind === 'property' && member.static ? 'static-property' : kind,
    name,
    idName: `${name}${genericSignature}${signature}`,
    parameters: normalizedParameters,
    typeParameters,
    optional: Boolean(member.optional),
    readonly: Boolean(member.readonly),
    static: Boolean(member.static),
    accessibility: member.accessibility ?? 'public',
    type: typeNodeText(
      module,
      methodNode.returnType ?? member.returnType ?? member.typeAnnotation ?? member.key?.typeAnnotation,
    ),
    sortKey: normalizeWhitespace(nodeText(module, member)),
  };
}

function accessorType(module, descriptor) {
  const { member } = descriptor;
  if (!['TSMethodSignature', 'MethodDefinition'].includes(member.type)
    || !['get', 'set'].includes(member.kind) || member.computed || member.optional
    || member.abstract || member.decorators?.length) return undefined;
  const method = member.value && typeof member.value === 'object' ? member.value : member;
  const parameters = method.params ?? member.parameters;
  if (!Array.isArray(parameters) || method.typeParameters?.params?.length
    || method.async || method.generator) return undefined;
  if (member.kind === 'get') {
    if (parameters.length !== 0 || !method.returnType) return undefined;
    return { read: typeNodeText(module, method.returnType), write: null };
  }
  const [parameter] = parameters;
  if (parameters.length !== 1 || parameter.type !== 'Identifier' || parameter.optional
    || parameter.name === 'this' || !parameter.typeAnnotation || method.returnType) return undefined;
  return { read: null, write: typeNodeText(module, parameter.typeAnnotation) };
}

/** Explicit accessors share a property identity; unsupported or conflicting declarations retain
 * their complete shape instead of guessing read/write capabilities from incomplete annotations. */
function memberDescriptors(module, members) {
  const descriptors = members
    .map((member) => memberDescriptor(module, member))
    .filter(({ member, accessibility }) =>
      member.key?.type !== 'PrivateIdentifier' && accessibility !== 'private')
    .sort((left, right) => left.sortKey.localeCompare(right.sortKey));
  const groups = new Map();
  for (const descriptor of descriptors) {
    const key = JSON.stringify([descriptor.name, descriptor.static]);
    const group = groups.get(key) ?? [];
    group.push(descriptor);
    groups.set(key, group);
  }
  return [...groups.values()].flatMap((group) => {
    if (!group.some(({ member }) => member.kind === 'get' || member.kind === 'set')) return group;
    const types = group.map((descriptor) => accessorType(module, descriptor));
    const supported = types.every(Boolean)
      && new Set(group.map(({ accessibility }) => accessibility)).size === 1
      && new Set(group.map(({ member }) => member.kind)).size === group.length;
    const first = group[0];
    const common = {
      ...first,
      idName: first.name,
      parameters: undefined,
      typeParameters: [],
    };
    if (!supported) return [{
      ...common,
      kind: first.static ? 'static-unsupported-accessor' : 'unsupported-accessor',
      unsupportedAccessor: true,
      type: group.map(({ member }) => normalizeWhitespace(canonicalNodeText(module, member))).sort(),
    }];
    const access = {
      read: types.find((type) => type.read !== null)?.read ?? null,
      write: types.find((type) => type.write !== null)?.write ?? null,
    };
    return [{ ...common, kind: first.static ? 'static-property' : 'property',
      readonly: access.write === null, access }];
  });
}

function addMemberSurfaces(entries, base, surface, label, module, members, ofClass = false) {
  const descriptors = memberDescriptors(module, members);
  for (const descriptor of descriptors) {
    const memberBase = `${base}:${descriptor.kind}:${descriptor.idName}`;
    addPresence(entries, memberBase, surface, `${label}.${descriptor.name}`);
    addEntry(entries, `${memberBase}:optional`, surface, 'optional', descriptor.optional, memberBase);
    addEntry(entries, `${memberBase}:readonly`, surface, 'readonly', descriptor.readonly, memberBase);
    addEntry(entries, `${memberBase}:static`, surface, 'static', descriptor.static, memberBase);
    addEntry(
      entries,
      `${memberBase}:accessibility`,
      surface,
      'privacy',
      descriptor.accessibility,
      memberBase,
    );
    // A subclass may not redeclare a field as an accessor or an accessor as a field (TS2610, TS2611).
    if (ofClass && descriptor.kind === 'property') {
      addEntry(entries, `${memberBase}:declaration`, surface, 'declaration',
        descriptor.access ? 'accessor' : 'field', memberBase);
    }
    if (descriptor.parameters) {
      addEntry(
        entries,
        `${memberBase}:parameters`,
        surface,
        'parameters',
        descriptor.parameters,
        memberBase,
      );
    }
    if (descriptor.parameters || descriptor.typeParameters.length > 0) {
      addEntry(
        entries,
        `${memberBase}:type-parameters`,
        surface,
        'parameters',
        descriptor.typeParameters,
        memberBase,
      );
    }
    if (descriptor.access || descriptor.unsupportedAccessor) {
      addEntry(entries, `${memberBase}:type`, surface,
        descriptor.access ? 'property-access' : 'shape', descriptor.access ?? descriptor.type, memberBase);
    } else addTypeSurface(entries, memberBase, surface, descriptor.type, memberBase,
      descriptor.kind === 'property' && descriptor.optional);
  }
}

// A single nongeneric method returning void can forward the exact argument tuple of its
// direct base method without adding a member. Parameters cannot preserve overloads, method
// generics or explicit this parameters, so those shapes deliberately remain conservative.
// A generic base is supported only when its type parameters do not occur in the method.
function inheritedParameterForwarder(graph, resolved, primary, member) {
  const method = member.value;
  const ordinaryVoidMethod = (candidate) => candidate.type === 'MethodDefinition'
    && candidate.kind === 'method' && !candidate.computed && !candidate.static
    && !candidate.abstract && !candidate.optional && !candidate.decorators?.length
    && (candidate.accessibility ?? 'public') === 'public'
    && !candidate.value?.typeParameters?.params?.length
    && candidate.value?.returnType?.typeAnnotation?.type === 'TSVoidKeyword';
  if (!graph || !primary.superClass
    || primary.typeParameters?.params?.length || resolved.records.length !== 1 || resolved.path?.length !== 1
    || !ordinaryVoidMethod(member) || method.params.length !== 1) return false;
  const parameter = method.params[0];
  const type = parameter.typeAnnotation?.typeAnnotation;
  if (parameter.type !== 'RestElement' || parameter.optional
    || type?.type !== 'TSTypeReference' || type.typeName?.type !== 'Identifier'
    || type.typeName.name !== 'Parameters' || type.typeArguments?.params?.length !== 1
    || resolved.module.imports.has('Parameters')
    || resolveTypeDependencies(graph, resolved, 'Parameters').length) return false;
  const indexed = type.typeArguments.params[0];
  const key = propertyName(member.key, resolved.module);
  if (indexed.type !== 'TSIndexedAccessType'
    || indexed.indexType?.type !== 'TSLiteralType' || indexed.indexType.literal?.value !== key
    || indexed.objectType?.type !== 'TSTypeReference' || indexed.objectType.typeArguments) return false;
  const heritage = entityNameParts(primary.superClass).join('.');
  const target = entityNameParts(indexed.objectType.typeName).join('.');
  if (!heritage || target !== heritage) return false;
  const parents = resolveTypeDependencies(graph, resolved, heritage);
  if (parents.length !== 1) return false;
  const parent = parents[0].resolved;
  if (parent.records.length !== 1) return false;
  const parentClass = parent.records[0].node;
  if (parentClass.type !== 'ClassDeclaration') return false;
  const ownGroup = primary.body.body.filter((candidate) =>
    propertyName(candidate.key, resolved.module) === key);
  const inherited = parentClass.body.body.filter((candidate) =>
    propertyName(candidate.key, parent.module) === key);
  const parentParameters = new Set((parentClass.typeParameters?.params ?? []).map((type) => type.name.name));
  const dependsOnInstance = (node) => node && typeof node === 'object'
    && (node.type === 'TSThisType' || node.type === 'ThisExpression'
      || (node.type === 'Identifier' && parentParameters.has(node.name))
      || Object.values(node).some((value) =>
        Array.isArray(value) ? value.some(dependsOnInstance) : dependsOnInstance(value)));
  return ownGroup.length === 1 && inherited.length === 1 && ordinaryVoidMethod(inherited[0])
    && !inherited[0].value.params.some((argument) => argument.name === 'this' || dependsOnInstance(argument));
}

// Lit is a runtime dependency whose declarations are not part of this package, so a class's
// chain ends at `LitElement`. The lifecycle members every element inherits from it are restated
// here exactly as lit's own typings declare them (lit 3, `@lit/reactive-element` 2), so removing
// a redundant override resolves to the member that remains reachable instead of to nothing.
// Anything not listed stays unresolved, which keeps a removal conservative.
const EXTERNAL_BASE_CLASSES = new Map([
  ['lit#LitElement', `import type { PropertyValues } from 'lit';
export declare class LitElement {
  connectedCallback(): void;
  disconnectedCallback(): void;
  attributeChangedCallback(name: string, _old: string | null, value: string | null): void;
  protected createRenderRoot(): HTMLElement | DocumentFragment;
  protected shouldUpdate(_changedProperties: PropertyValues): boolean;
  protected willUpdate(_changedProperties: PropertyValues): void;
  protected update(changedProperties: PropertyValues): void;
  protected updated(_changedProperties: PropertyValues): void;
  protected firstUpdated(_changedProperties: PropertyValues): void;
  protected render(): unknown;
}`],
]);

const externalBaseCache = new Map();

function externalBaseClass(module, reference) {
  const imported = module.imports.get(reference);
  if (!imported || imported.imported === '*' || /^[./]/.test(imported.source)) return undefined;
  const key = `${imported.source}#${imported.imported}`;
  if (!EXTERNAL_BASE_CLASSES.has(key)) return undefined;
  if (!externalBaseCache.has(key)) {
    const external = parseDeclarationModule(`\0external/${key}.d.ts`, EXTERNAL_BASE_CLASSES.get(key));
    const records = external.symbols.get(symbolPathKey([imported.imported])) ?? [];
    externalBaseCache.set(key, records.length === 1
      ? { module: external, records, path: [imported.imported], external: true }
      : undefined);
  }
  return externalBaseCache.get(key);
}

/** Whether an inherited member's recorded text means the same thing when projected into the
 * deriving class. Its spelling must be free of `this`/`typeof`/inline imports and of the
 * ancestor's own type parameters, and every named type must either carry an external package
 * authority in the recorded text or resolve to the same declaration from both scopes. */
function scopeSafeInheritedMember(graph, ancestor, derived, member) {
  if (!['MethodDefinition', 'PropertyDefinition', 'TSPropertySignature'].includes(member.type)
    || (member.type === 'MethodDefinition' && !['method', 'get', 'set'].includes(member.kind))
    || member.computed || member.abstract || member.decorators?.length
    || member.accessibility === 'private' || member.key?.type === 'PrivateIdentifier') return false;
  const { module } = ancestor;
  const sameDeclaration = (name) => {
    const leftmost = name.split('.')[0];
    const imported = module.imports.get(leftmost);
    if (imported && imported.imported !== '*' && !/^[./]/.test(imported.source)
      && !module.resolveImportSource?.(imported.source)) return true;
    if (!graph || ancestor.external) return false;
    const from = resolveTypeDependencies(graph, ancestor, name);
    const to = resolveTypeDependencies(graph, derived, name);
    return from.length === 1 && to.length === 1
      && declarationIdentity(from[0].resolved) === declarationIdentity(to[0].resolved);
  };
  const scopeDependent = new Set(['TSTypeQuery', 'TSImportType', 'TSThisType', 'ThisExpression']);
  const visit = (node) => {
    if (!node || typeof node !== 'object') return true;
    if (scopeDependent.has(node.type)) return false;
    if (node.type === 'TSTypeReference') {
      const leftmost = leftmostEntityIdentifier(node.typeName);
      if (!leftmost || module.binderNames.has(nodePositionKey(leftmost))) return false;
      if (!sameDeclaration(entityNameParts(node.typeName).join('.'))) return false;
      return visit(node.typeArguments);
    }
    return Object.entries(node).every(([key, value]) =>
      key === 'type' || key === 'start' || key === 'end'
        || (Array.isArray(value) ? value.every(visit) : visit(value)));
  };
  return visit(member);
}

/** Members a mixin's constructor type adds, by name and with their owner, or undefined when one
 * cannot be resolved. A name declared more than once maps to null. */
function mixinInstanceMembers(graph, owner, constructorType, seen = new Set()) {
  const members = new Map();
  const add = (name, owner, member) => members.set(name, members.has(name) ? null : { owner, member });
  const unwrap = (node) => {
    while (node?.type === 'TSParenthesizedType' || node?.type === 'TSTypeAnnotation') node = node.typeAnnotation;
    return node;
  };
  const collect = (resolvedOwner, node) => {
    node = unwrap(node);
    if (node?.type === 'TSIntersectionType') return node.types.every((part) => collect(resolvedOwner, part));
    let targets;
    if (node?.type === 'TSTypeReference') {
      targets = resolveTypeDependencies(graph, resolvedOwner, entityNameParts(node.typeName).join('.'));
    } else if (node?.type === 'TSImportType' && typeof node.source?.value === 'string') {
      targets = resolveImportTypeDependencies(graph, resolvedOwner.module,
        { source: node.source.value, qualifier: entityNameParts(node.qualifier) });
    } else if (node?.type === 'TSTypeLiteral') {
      for (const member of node.members) {
        const name = propertyName(member.key, resolvedOwner.module);
        if (name === undefined) return false;
        add(name, resolvedOwner, member);
      }
      return true;
    } else return false;
    if (targets.length !== 1 || targets[0].resolved.records.length !== 1) return false;
    const target = targets[0].resolved;
    const identity = declarationIdentity(target);
    if (seen.has(identity)) return true;
    seen.add(identity);
    const declaration = target.records[0].node;
    if (declaration.type === 'TSTypeAliasDeclaration') return collect(target, declaration.typeAnnotation);
    if (declaration.type !== 'TSInterfaceDeclaration' && declaration.type !== 'ClassDeclaration') return false;
    for (const member of declaration.body?.body ?? []) {
      const name = propertyName(member.key, target.module);
      if (name === undefined) return false;
      add(name, target, member);
    }
    if (declaration.type === 'ClassDeclaration' && declaration.superClass) return false;
    return (declaration.extends ?? []).every((heritage) => collect(target, {
      type: 'TSTypeReference', typeName: heritage.expression, typeArguments: heritage.typeArguments,
    }));
  };
  const constructor = unwrap(constructorType);
  if (constructor?.type !== 'TSConstructorType') return undefined;
  return collect(owner, constructor.returnType) ? members : undefined;
}

/** The next class up a heritage chain. A `typeof Base & (new (...) => Mixin)` constant, the
 * declaration a mixin call leaves behind, continues at `Base`; the mixin's own members are
 * returned so they shadow anything `Base` declares under those names. */
function nextHeritageClass(graph, owner, reference, seen) {
  const dependencies = resolveTypeDependencies(graph, owner, reference);
  if (dependencies.length === 0) {
    const external = externalBaseClass(owner.module, reference);
    return external ? { ancestor: external, node: external.records[0].node, mixinMembers: [] } : undefined;
  }
  if (dependencies.length !== 1) return undefined;
  const ancestor = dependencies[0].resolved;
  const identity = declarationIdentity(ancestor);
  if (seen.has(identity) || ancestor.records.length !== 1) return undefined;
  seen.add(identity);
  const node = ancestor.records[0].node;
  if (node.type === 'ClassDeclaration') return { ancestor, node, mixinMembers: [] };
  let type = node.type === 'VariableDeclarator' ? node.id?.typeAnnotation?.typeAnnotation : undefined;
  while (type?.type === 'TSParenthesizedType') type = type.typeAnnotation;
  if (type?.type !== 'TSIntersectionType') return undefined;
  const queries = type.types.filter((part) => part.type === 'TSTypeQuery');
  const baseName = queries.length === 1 && !queries[0].typeArguments
    ? entityNameParts(queries[0].exprName).join('.')
    : '';
  if (!baseName) return undefined;
  const mixinMembers = [];
  for (const part of type.types) {
    if (part === queries[0]) continue;
    const members = mixinInstanceMembers(graph, ancestor, part);
    if (!members) return undefined;
    mixinMembers.push(...members);
  }
  const next = nextHeritageClass(graph, ancestor, baseName, seen);
  return next && { ...next, mixinMembers: [...mixinMembers, ...next.mixinMembers] };
}

/** Project inherited members into the effective class contract when their text provably means
 * the same thing in the deriving class. An explicit identical override then retains the same
 * entries, a changed override is still compared with the inherited signature, and removing a
 * redundant override leaves the inherited member in place. Nearest declarations shadow whole
 * overload groups and accessor pairs; an unresolvable step ends the walk conservatively. */
function addClassMemberSurfaces(entries, base, surface, label, resolved, primary, graph) {
  const ownMembers = (primary.body?.body ?? []).filter((member) =>
    !inheritedParameterForwarder(graph, resolved, primary, member));
  addMemberSurfaces(entries, base, surface, label, resolved.module, ownMembers, true);
  if (!graph || !primary.superClass) return;
  // Member entry IDs share a name across static and instance sides. Do not project an
  // inherited entry over a same-named own member; its static flag remains part of the diff.
  const memberKey = (module, member) => memberPropertyName(member, module);
  const shadowed = new Set(ownMembers.map((member) =>
    memberKey(resolved.module, member)));
  let ancestor = resolved;
  let ancestorNode = primary;
  // Properties of mixin interfaces that no class of the chain declares as well.
  const mixed = new Map();
  const seen = new Set([declarationIdentity(resolved)]);
  while (ancestorNode.superClass) {
    const reference = entityNameParts(ancestorNode.superClass).join('.');
    if (!reference) break;
    const step = nextHeritageClass(graph, ancestor, reference, seen);
    if (!step || step.node.type !== 'ClassDeclaration') break;
    for (const [name, source] of step.mixinMembers) {
      if (!shadowed.has(name)) mixed.set(name, source);
      else if (mixed.has(name)) mixed.set(name, null);
      shadowed.add(name);
    }
    ancestor = step.ancestor;
    ancestorNode = step.node;
    const groups = new Map();
    for (const member of ancestorNode.body?.body ?? []) {
      const key = memberKey(ancestor.module, member);
      const group = groups.get(key) ?? [];
      group.push(member);
      groups.set(key, group);
    }
    for (const [key, inherited] of groups) {
      if (mixed.has(key)) mixed.set(key, null);
      if (shadowed.has(key)) continue;
      shadowed.add(key);
      if (inherited.every((member) => scopeSafeInheritedMember(graph, ancestor, resolved, member))) {
        addMemberSurfaces(entries, base, surface, label, ancestor.module, inherited, true);
      }
    }
  }
  // A class may override an interface property with a field or an accessor, so these carry no
  // `declaration` entry.
  for (const source of mixed.values()) {
    if (source?.member.type === 'TSPropertySignature'
      && scopeSafeInheritedMember(graph, source.owner, resolved, source.member)) {
      addMemberSurfaces(entries, base, surface, label, source.owner.module, [source.member]);
    }
  }
}

/** Include ordinary properties from an unambiguous interface base. Generic substitutions,
 * multiple inheritance and members with scope-dependent annotations require separate analysis. */
function addInterfaceMemberSurfaces(entries, base, surface, label, resolved, nodes, graph) {
  const members = nodes.flatMap((node) => node.body?.body ?? []);
  addMemberSurfaces(entries, base, surface, label, resolved.module, members);
  // An augmentation contributes only its declared members and heritage to the ambient merge.
  // Its entire base is not redeclared independently by each augmenting module.
  if (resolved.path?.[0]?.startsWith('augmentation:')) return;
  const shadowed = new Set(members.map((member) => memberPropertyName(member, resolved.module)));
  const seen = new Set([declarationIdentity(resolved)]);
  let owner = resolved;
  let heritage = nodes.flatMap((node) => node.extends ?? []);
  while (graph && heritage.length === 1 && !heritage[0].typeArguments) {
    const reference = entityNameParts(heritage[0].expression).join('.');
    const targets = resolveTypeDependencies(graph, owner, reference);
    if (targets.length !== 1) break;
    owner = targets[0].resolved;
    const identity = declarationIdentity(owner);
    if (seen.has(identity) || owner.records.length !== 1) break;
    seen.add(identity);
    const parent = owner.records[0].node;
    if (parent.type !== 'TSInterfaceDeclaration' || parent.typeParameters) break;
    for (const member of parent.body.body) {
      const key = memberPropertyName(member, owner.module);
      if (shadowed.has(key)) continue;
      shadowed.add(key);
      if (member.type === 'TSPropertySignature' && scopeSafeInheritedMember(graph, owner, resolved, member)) {
        addMemberSurfaces(entries, base, surface, label, owner.module, [member]);
      }
    }
    heritage = parent.extends ?? [];
  }
}

export function addDeclarationSurface(entries, base, surface, label, resolved, graph) {
  const { module, records } = resolved;
  const nodes = records.map((record) => record.node);
  const primary = nodes.find((node) => node.type !== 'TSModuleDeclaration');
  if (resolved.namespace && graph) {
    addEntry(
      entries,
      `${base}:namespace`,
      surface,
      'shape',
      true,
      label,
    );
    for (const { name, binding } of namespaceMemberBindings(graph, resolved)) {
      const memberBase = `${base}:namespace-member:${name}`;
      addPresence(entries, memberBase, surface, `${label}.${name}`);
      addEntry(
        entries,
        `${memberBase}:kind`,
        surface,
        'shape',
        binding.kind ?? 'value',
        `${label}.${name}`,
      );
    }
  }
  if (!primary) return;
  const kind = primary.type === 'TSInterfaceDeclaration'
    ? 'interface'
    : primary.type === 'TSTypeAliasDeclaration'
      ? 'type'
      : primary.type === 'ClassDeclaration'
        ? 'class'
        : primary.type === 'VariableDeclarator'
          ? 'variable'
          : primary.type === 'TSDeclareFunction' || primary.type === 'FunctionDeclaration'
            ? 'function'
            : primary.type;
  addEntry(entries, `${base}:declaration-kind`, surface, 'shape', kind, label);

  if (kind === 'interface') {
    addEntry(
      entries,
      `${base}:type-parameters`,
      surface,
      'parameters',
      normalizeTypeParameters(module, primary),
      label,
    );
    const heritage = nodes
      .flatMap((node) => node.extends ?? [])
      .map((item) => normalizeType(canonicalNodeText(module, item)))
      .sort();
    addEntry(entries, `${base}:extends`, surface, 'heritage', heritage, label);
    addInterfaceMemberSurfaces(entries, base, surface, label, resolved, nodes, graph);
    return;
  }
  if (kind === 'type') {
    addEntry(
      entries,
      `${base}:type-parameters`,
      surface,
      'parameters',
      normalizeTypeParameters(module, primary),
      label,
    );
    addTypeSurface(entries, base, surface,
      tupleElementAliasType(graph, resolved) ?? typeNodeText(module, primary.typeAnnotation), label);
    return;
  }
  if (kind === 'class') {
    addEntry(
      entries,
      `${base}:type-parameters`,
      surface,
      'parameters',
      normalizeTypeParameters(module, primary),
      label,
    );
    const heritage = primary.superClass
      ? [
        normalizeType(
          `${canonicalNodeText(module, primary.superClass)}` +
            `${canonicalNodeText(module, primary.superTypeArguments)}`,
        ),
      ]
      : [];
    addEntry(entries, `${base}:extends`, surface, 'heritage', heritage, label);
    addClassMemberSurfaces(entries, base, surface, label, resolved, primary, graph);
    return;
  }
  if (kind === 'function') {
    for (const node of [...nodes].sort((left, right) =>
      nodeText(module, left).localeCompare(nodeText(module, right)))) {
      const parameters = (node.params ?? []).map((parameter) =>
        normalizeParameterNode(module, parameter));
      const typeParameters = normalizeTypeParameters(module, node);
      const overloadBase = `${base}:overload:${typeParameterSignature(typeParameters)}(${parameters.join(',')})`;
      addPresence(entries, overloadBase, surface, label);
      addEntry(entries, `${overloadBase}:parameters`, surface, 'parameters', parameters, label);
      addEntry(
        entries,
        `${overloadBase}:type-parameters`,
        surface,
        'parameters',
        typeParameters,
        label,
      );
      addTypeSurface(
        entries,
        overloadBase,
        surface,
        typeNodeText(module, node.returnType),
        label,
      );
    }
    return;
  }
  if (kind === 'variable') {
    addTypeSurface(entries, base, surface, typeNodeText(module, primary.id?.typeAnnotation), label);
  }
}

export function normalizeFrameworkDeclarations(framework, text, entries) {
  const module = parseDeclarationModule(`${framework}.d.ts`, text);
  const groups = new Map();
  const visit = (statements, namespace = '', nested = false) => {
    for (const statement of statements) {
      const exported = statement.type === 'ExportNamedDeclaration';
      const declaration = exported ? statement.declaration : statement;
      if (!declaration) continue;
      if (declaration.type === 'TSModuleDeclaration') {
        const moduleName = propertyName(declaration.id, module) ?? 'module';
        const nextNamespace = namespace ? `${namespace}.${moduleName}` : moduleName;
        let body = declaration.body;
        while (body?.type === 'TSModuleDeclaration') body = body.body;
        if (body?.type === 'TSModuleBlock') visit(body.body, nextNamespace, true);
        continue;
      }
      if (!nested && !exported) continue;
      for (const record of declarationRecords(declaration, module)) {
        const prefix = `framework:${framework}:${namespace ? `${namespace}:` : ''}`;
        const key = `${prefix}${record.name}`;
        const group = groups.get(key) ?? { base: key, label: record.name, module, records: [] };
        group.records.push(record);
        groups.set(key, group);
      }
    }
  };
  visit(module.body);
  for (const group of [...groups.values()].sort((left, right) =>
    left.base.localeCompare(right.base))) {
    addPresence(entries, group.base, `framework:${framework}`, group.label);
    addDeclarationSurface(
      entries,
      group.base,
      `framework:${framework}`,
      group.label,
      group,
    );
  }
}
