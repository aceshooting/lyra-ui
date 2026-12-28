import path from 'node:path';
import {
  MODULE_NAMESPACE_SEGMENT,
  declarationKind,
  declarationName,
  entityNameParts,
  nodePositionKey,
  nodeText,
  normalizedFileKey,
  parseDeclarationModule,
  symbolPathKey,
} from './public-api-diff-parser.mjs';
import { normalizeType } from './public-api-diff-types.mjs';

export function resolveDeclarationFile(files, fromFile, specifier) {
  if (typeof specifier !== 'string' || !specifier.startsWith('.')) return undefined;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
  const candidates = [base];
  if (base.endsWith('.mjs')) candidates.push(base.replace(/\.mjs$/, '.d.mts'));
  if (base.endsWith('.cjs')) candidates.push(base.replace(/\.cjs$/, '.d.cts'));
  if (base.endsWith('.js')) candidates.push(base.replace(/\.js$/, '.d.ts'));
  if (!/\.(?:d\.)?[cm]?[jt]s$/.test(base)) {
    candidates.push(`${base}.d.ts`, path.posix.join(base, 'index.d.ts'));
  }
  return candidates.find((candidate) => files.has(normalizedFileKey(candidate)));
}

export function declarationGraph(filesValue) {
  const files = new Map(
    Object.entries(filesValue ?? {}).map(([file, source]) => [normalizedFileKey(file), source]),
  );
  const moduleCache = new Map();
  const exportCache = new Map();
  const getModule = (file) => {
    const key = normalizedFileKey(file);
    if (!files.has(key)) return undefined;
    if (!moduleCache.has(key)) {
      const module = parseDeclarationModule(key, files.get(key), { publicGraph: true });
      module.resolveImportSource = (source) => resolveDeclarationFile(files, key, source);
      module.resolveImportedTypeName = (localName, position) => {
        const containingNamespaces = [...module.namespaces.values()]
          .filter((namespace) => namespace.records.some(({ node }) =>
            node.start <= position && position <= node.end))
          .sort((left, right) => right.path.length - left.path.length);
        if (containingNamespaces.some((namespace) =>
          resolveLocalDeclaration(module, [...namespace.path, localName]))) {
          return localName;
        }
        const imported = module.imports.get(localName);
        if (!imported || imported.imported === '*') return undefined;
        const target = resolveDeclarationFile(files, key, imported.source);
        const resolved = target
          ? resolveExportDeclaration(graph, target, imported.imported)
          : undefined;
        return resolved?.path?.at(-1) ?? resolved?.records[0]?.name;
      };
      module.computedMemberName = (key) => {
        const parts = entityNameParts(key);
        if (!parts.length) return undefined;
        const scope = [...module.namespaces.values()]
          .filter(({ records }) => records.some(({ node }) => node.start <= key.start && key.end <= node.end))
          .sort((left, right) => right.path.length - left.path.length)[0];
        const owner = { module, path: [...(scope?.path ?? []), ''] };
        const target = resolveTypeDependencies(graph, owner, parts.join('.'))[0]?.resolved;
        // A unique symbol is identified by its declaring binding. Its local spelling can be
        // reused by another module, or imported through multiple aliases into a merged interface.
        if (target?.records.some(({ node }) => node.type === 'VariableDeclarator'
          && node.id.typeAnnotation?.typeAnnotation?.type === 'TSTypeOperator'
          && node.id.typeAnnotation.typeAnnotation.operator === 'unique')) {
          return `[unique symbol ${declarationIdentity(target)}]`;
        }
        return undefined;
      };
      module.resolveImportTypeIdentity = (source, qualifier) => {
        const target = resolveDeclarationFile(files, key, source);
        if (!target) return undefined;
        const resolved = qualifier.length > 0
          ? resolveQualifiedExportDeclaration(graph, target, qualifier)
          : resolveModuleNamespace(graph, target);
        return resolved
          ? { file: resolved.module.file, qualifier: resolved.moduleNamespace ? [] : resolved.path }
          : { file: target, qualifier };
      };
      moduleCache.set(key, module);
    }
    return moduleCache.get(key);
  };
  const getExports = (file, ancestry = new Set()) => {
    const key = normalizedFileKey(file);
    if (exportCache.has(key)) return exportCache.get(key);
    if (ancestry.has(key)) return new Map();
    const module = getModule(key);
    if (!module) return new Map();
    const table = new Map(module.directExports);
    exportCache.set(key, table);
    const nextAncestry = new Set(ancestry).add(key);
    for (const star of module.exportStars) {
      const target = resolveDeclarationFile(files, key, star.source);
      if (!target) continue;
      for (const [name, binding] of getExports(target, nextAncestry)) {
        if (name === 'default' || table.has(name)) continue;
        table.set(name, {
          local: name,
          source: star.source,
          kind: star.kind === 'type' ? 'type' : binding.kind,
        });
      }
    }
    return table;
  };
  const graph = {
    files,
    modules: moduleCache,
    getModule,
    getExports,
    declarationSurfaceCache: new Map(),
    declarationContractCache: new Map(),
    dependencyContractCache: new Map(),
    dependencyEdgeDefinitions: new Map(),
    dependencyIdCache: new Map(),
    dependencyDefinitions: new Map(),
    reachableDefinitions: new Map(),
    contractIdCache: new Map(),
    contractDefinitions: new Map(),
    referencedTypeCache: new Map(),
    typeDependencyCache: new Map(),
    tupleElementAliasCache: new Map(),
    moduleDependencyCache: new Map(),
    directDependencyCache: new Map(),
    publicOrigins: new Map(),
    publicDeclarations: new Map(),
    publicAliasCandidates: new Map(),
  };
  return graph;
}

export function resolveLocalDeclaration(module, pathParts) {
  const key = symbolPathKey(pathParts);
  const records = module.symbols.get(key) ?? [];
  const namespace = module.namespaces.get(key);
  if (records.length === 0 && !namespace) return undefined;
  const mergedRecords = [...records];
  for (const record of namespace?.records ?? []) {
    if (!mergedRecords.some((candidate) => candidate.node === record.node)) {
      mergedRecords.push(record);
    }
  }
  return {
    module,
    records: mergedRecords,
    path: pathParts,
    namespace: Boolean(namespace),
    namespaceEntry: namespace,
  };
}

function resolveModuleNamespace(graph, file) {
  const module = graph.getModule(file);
  return module
    ? {
      module,
      records: [],
      path: [MODULE_NAMESPACE_SEGMENT],
      namespace: true,
      moduleNamespace: true,
    }
    : undefined;
}

export function resolveExportDeclaration(graph, file, exportedName, seen = new Set()) {
  const key = `${normalizedFileKey(file)}#${exportedName}`;
  if (seen.has(key)) return undefined;
  seen.add(key);
  const module = graph.getModule(file);
  const binding = graph.getExports(file).get(exportedName);
  if (!module || !binding) return undefined;

  if (binding.source) {
    const target = resolveDeclarationFile(graph.files, module.file, binding.source);
    if (!target) return undefined;
    if (binding.namespace || binding.local === '*') return resolveModuleNamespace(graph, target);
    const resolved = resolveExportDeclaration(graph, target, binding.local, seen);
    if (resolved) {
      module.canonicalTypeNames.set(
        exportedName,
        resolved.path?.at(-1) ?? resolved.records[0]?.name ?? binding.local,
      );
    }
    return resolved;
  }
  const localPath = binding.localPath ?? (binding.local ? [binding.local] : undefined);
  const local = localPath && resolveLocalDeclaration(module, localPath);
  if (local) return local;
  const imported = module.imports.get(binding.local);
  if (!imported || imported.imported === '*') return undefined;
  const target = resolveDeclarationFile(graph.files, module.file, imported.source);
  if (!target) return undefined;
  const resolved = resolveExportDeclaration(graph, target, imported.imported, seen);
  if (resolved) {
    module.canonicalTypeNames.set(
      binding.local,
      resolved.path?.at(-1) ?? resolved.records[0]?.name ?? imported.imported,
    );
  }
  return resolved;
}

export function namespaceMemberBindings(graph, resolved) {
  if (!resolved?.namespace) return [];
  if (resolved.moduleNamespace) {
    return [...graph.getExports(resolved.module.file)]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, binding]) => ({ name, binding, moduleExport: true }));
  }
  return [...(resolved.namespaceEntry?.members ?? [])]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, binding]) => ({ name, binding, moduleExport: false }));
}

export function resolveNamespaceMember(graph, resolved, memberName, seen = new Set()) {
  const member = namespaceMemberBindings(graph, resolved)
    .find((candidate) => candidate.name === memberName);
  if (!member) return undefined;
  if (member.moduleExport) {
    return resolveExportDeclaration(graph, resolved.module.file, memberName, seen);
  }
  const { binding } = member;
  if (binding.source) {
    const target = resolveDeclarationFile(graph.files, resolved.module.file, binding.source);
    if (!target) return undefined;
    if (binding.local === '*') return resolveModuleNamespace(graph, target);
    return resolveExportDeclaration(graph, target, binding.local ?? memberName, seen);
  }
  return binding.localPath
    ? resolveLocalDeclaration(resolved.module, binding.localPath)
    : undefined;
}

function resolveQualifiedDeclaration(graph, resolved, memberParts, seen = new Set()) {
  let current = resolved;
  for (const memberName of memberParts) {
    current = resolveNamespaceMember(graph, current, memberName, seen);
    if (!current) return undefined;
  }
  return current;
}

function resolveQualifiedExportDeclaration(graph, file, qualifierParts) {
  if (qualifierParts.length === 0) return resolveModuleNamespace(graph, file);
  const [head, ...tail] = qualifierParts;
  const root = resolveExportDeclaration(graph, file, head);
  return root ? resolveQualifiedDeclaration(graph, root, tail) : undefined;
}

function unwrapTypeAnnotation(node) {
  return node?.type === 'TSTypeAnnotation' ? node.typeAnnotation : node;
}

export function typeNodeText(module, node) {
  return normalizeType(canonicalNodeText(module, unwrapTypeAnnotation(node)) || 'unknown');
}

/** Canonicalize imported identifiers only where the TypeScript AST says they are type/entity
 * references. A textual replacement also rewrites string literal types and property keys that
 * merely happen to share an import alias, creating false breaking changes. */
export function canonicalNodeText(module, node, includeUnresolvedImportAuthority = true) {
  if (!node) return '';
  const replacements = new Map();
  for (const [key, value] of module.binderNames) {
    const [start, end] = key.split(':').map(Number);
    if (start >= node.start && end <= node.end) {
      replacements.set(key, { start, end, value });
    }
  }
  const seen = new Set();
  const rememberEntity = (entity) => {
    if (!entity || typeof entity !== 'object') return;
    if (entity.type === 'Identifier') {
      const canonical = module.binderNames.get(nodePositionKey(entity))
        ?? module.resolveImportedTypeName?.(entity.name, entity.start)
        ?? (includeUnresolvedImportAuthority
          ? (() => {
            const imported = module.imports.get(entity.name);
            return imported
              ? `import(${JSON.stringify(imported.source)}).${imported.imported}`
              : undefined;
          })()
          : undefined)
        ?? module.canonicalTypeNames.get(entity.name);
      if (canonical && canonical !== entity.name) {
        replacements.set(nodePositionKey(entity), {
          start: entity.start,
          end: entity.end,
          value: canonical,
        });
      }
      return;
    }
    if (entity.type === 'TSQualifiedName') {
      rememberEntity(entity.left);
      return;
    }
    if (entity.type === 'MemberExpression' && !entity.computed) {
      rememberEntity(entity.object);
    }
  };
  const visit = (value) => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (value.type === 'TSTypeReference') rememberEntity(value.typeName);
    else if (value.type === 'TSInterfaceHeritage' || value.type === 'TSClassImplements') {
      rememberEntity(value.expression);
    } else if (value.type === 'TSTypeQuery') rememberEntity(value.exprName);
    else if (value.type === 'ClassDeclaration') rememberEntity(value.superClass);
    if (value.type === 'TSImportType') {
      const source = value.source;
      const qualifierParts = entityNameParts(value.qualifier);
      const identity = module.resolveImportTypeIdentity?.(source?.value, qualifierParts);
      const target = identity?.file ?? module.resolveImportSource?.(source?.value);
      if (target && source) {
        replacements.set(nodePositionKey(source), {
          start: source.start,
          end: source.end,
          value: JSON.stringify(target),
        });
      }
      if (identity && value.qualifier) {
        replacements.set(nodePositionKey(value.qualifier), {
          start: value.qualifier.start,
          end: value.qualifier.end,
          value: identity.qualifier.join('.'),
        });
      }
      visit(value.typeArguments);
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  };
  visit(node);
  const source = nodeText(module, node);
  if (replacements.size === 0) return source;
  let output = '';
  let cursor = node.start;
  for (const replacement of [...replacements.values()].sort((left, right) =>
    left.start - right.start)) {
    output += module.source.slice(cursor, replacement.start);
    output += replacement.value;
    cursor = replacement.end;
  }
  output += module.source.slice(cursor, node.end);
  return output;
}

function moduleExportDependencies(graph, file) {
  const key = normalizedFileKey(file);
  if (!graph.moduleDependencyCache.has(key)) {
    const resolved = resolveModuleNamespace(graph, key);
    graph.moduleDependencyCache.set(key, resolved ? [{ resolved, suffix: '' }] : []);
  }
  return graph.moduleDependencyCache.get(key);
}

export function resolveScopedLocalDeclaration(module, ownerPath, referenceParts) {
  const namespacePath = ownerPath?.[0] === MODULE_NAMESPACE_SEGMENT
    ? []
    : (ownerPath ?? []).slice(0, -1);
  for (let length = namespacePath.length; length >= 0; length -= 1) {
    const resolved = resolveLocalDeclaration(
      module,
      [...namespacePath.slice(0, length), ...referenceParts],
    );
    if (resolved) return resolved;
  }
  return undefined;
}

export function resolveTypeDependencies(graph, owner, referenceName) {
  const { module } = owner;
  const [localName, ...memberParts] = String(referenceName).split('.');
  const local = resolveScopedLocalDeclaration(
    module,
    owner.path,
    [localName, ...memberParts],
  );
  if (local) return [{ resolved: local, suffix: '' }];

  const imported = module.imports.get(localName);
  if (imported) {
    const target = resolveDeclarationFile(graph.files, module.file, imported.source);
    if (!target) return [];
    if (imported.imported === '*') {
      if (memberParts.length === 0) return moduleExportDependencies(graph, target);
      const resolved = resolveQualifiedExportDeclaration(graph, target, memberParts);
      return resolved ? [{ resolved, suffix: '' }] : [];
    }
    const importedRoot = resolveExportDeclaration(graph, target, imported.imported);
    const resolved = importedRoot
      ? resolveQualifiedDeclaration(graph, importedRoot, memberParts)
      : undefined;
    return resolved ? [{ resolved, suffix: '' }] : [];
  }

  return [];
}

export function declarationIdentity(resolved) {
  const pathParts = resolved.path?.length > 0
    ? resolved.path
    : resolved.records.map(({ name, node }) =>
      name ?? declarationName(node, resolved.module) ?? declarationKind(node));
  return `${resolved.module.file}#${JSON.stringify(pathParts)}`;
}

/** A whole alias of a nonempty readonly string tuple's element type exposes a union, not its
 * indices or length. Project only that complete, resolved shape; every other tuple use keeps
 * its ordinary declaration contract and dependency edges. */
export function tupleElementAliasType(graph, resolved) {
  if (!graph) return undefined;
  const identity = declarationIdentity(resolved);
  if (graph.tupleElementAliasCache.has(identity)) return graph.tupleElementAliasCache.get(identity);
  const project = () => {
    if (resolved.records.length !== 1) return undefined;
    const alias = resolved.records[0].node;
    if (alias.type !== 'TSTypeAliasDeclaration' || (alias.typeParameters?.params?.length ?? 0) > 0) {
      return undefined;
    }
    const unwrap = (node) => {
      while (node?.type === 'TSTypeAnnotation' || node?.type === 'TSParenthesizedType') {
        node = node.typeAnnotation;
      }
      return node;
    };
    const indexed = unwrap(alias.typeAnnotation);
    if (indexed?.type !== 'TSIndexedAccessType' || indexed.indexType?.type !== 'TSNumberKeyword') {
      return undefined;
    }
    const query = unwrap(indexed.objectType);
    if (query?.type !== 'TSTypeQuery' || (query.typeArguments?.params?.length ?? 0) > 0) return undefined;
    const parts = entityNameParts(query.exprName);
    if (parts.length === 0) return undefined;
    const localRoot = resolveScopedLocalDeclaration(resolved.module, resolved.path, [parts[0]]);
    let target = localRoot
      ? resolveLocalDeclaration(resolved.module, [...localRoot.path, ...parts.slice(1)])
      : undefined;
    if (!localRoot) {
      const imported = resolved.module.imports.get(parts[0]);
      const file = imported && resolveDeclarationFile(graph.files, resolved.module.file, imported.source);
      const module = file && graph.getModule(file);
      const [exported, ...members] = imported?.imported === '*'
        ? parts.slice(1)
        : [imported?.imported, ...parts.slice(1)];
      // Only direct exports prove one authority here. Re-export chains and ambiguous stars
      // retain their normal dependency contracts until their resolution can be proved.
      const binding = module?.directExports.get(exported);
      if (!binding || binding.source) return undefined;
      const local = binding.localPath ?? (binding.local ? [binding.local] : undefined);
      target = local && resolveLocalDeclaration(module, [...local, ...members]);
    }
    if (!target) return undefined;
    if (target.records.length !== 1) return undefined;
    const variable = target.records[0].node;
    if (variable.type !== 'VariableDeclarator' || variable.id?.type !== 'Identifier') return undefined;
    const annotation = unwrap(variable.id.typeAnnotation);
    if (annotation?.type !== 'TSTypeOperator' || annotation.operator !== 'readonly') return undefined;
    const tuple = unwrap(annotation.typeAnnotation);
    if (tuple?.type !== 'TSTupleType' || !Array.isArray(tuple.elementTypes)
      || tuple.elementTypes.length === 0) return undefined;
    if (!tuple.elementTypes.every((element) =>
      element.type === 'TSLiteralType' && typeof element.literal?.value === 'string')) return undefined;
    const literals = [...new Set(tuple.elementTypes.map((element) => JSON.stringify(element.literal.value)))];
    return normalizeType(literals.sort().join('|'));
  };
  const projected = project();
  graph.tupleElementAliasCache.set(identity, projected);
  return projected;
}

export function resolveImportTypeDependencies(graph, module, reference) {
  const target = resolveDeclarationFile(graph.files, module.file, reference.source);
  if (!target) return [];
  if (reference.qualifier.length === 0) return moduleExportDependencies(graph, target);
  const resolved = resolveQualifiedExportDeclaration(graph, target, reference.qualifier);
  return resolved ? [{ resolved, suffix: '' }] : [];
}
