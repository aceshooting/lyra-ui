import { createHash } from 'node:crypto';
import { addDeclarationSurface } from './public-api-diff-declarations.mjs';
import { addEntry, addPresence } from './public-api-diff-entries.mjs';
import {
  declarationIdentity,
  namespaceMemberBindings,
  resolveDeclarationFile,
  resolveExportDeclaration,
  resolveImportTypeDependencies,
  resolveLocalDeclaration,
  resolveNamespaceMember,
  resolveTypeDependencies,
  tupleElementAliasType,
} from './public-api-diff-graph.mjs';
import { inputDeclarations } from './public-api-diff-inputs.mjs';
import {
  declarationKind,
  entityNameParts,
  leftmostEntityIdentifier,
  nodePositionKey,
  normalizedFileKey,
} from './public-api-diff-parser.mjs';

/** Public routes with competing or unresolved wildcard exports cannot prove one alias authority. */
function recordPublicOrigin(graph, base, entryFile, name, resolved) {
  graph.publicOrigins.set(base, declarationIdentity(resolved));
  graph.publicDeclarations.set(declarationIdentity(resolved), resolved);
  if (resolved.records.length !== 1 || resolved.records[0].node.type !== 'TSTypeAliasDeclaration') return;
  const seen = new Set();
  let file = entryFile;
  let exported = name;
  while (file) {
    const key = JSON.stringify([file, exported]);
    if (seen.has(key)) return;
    seen.add(key);
    const module = graph.getModule(file);
    const binding = module?.directExports.get(exported);
    if (binding && !binding.source) {
      const local = binding.localPath ?? (binding.local ? [binding.local] : undefined);
      if (local && resolveLocalDeclaration(module, local)) {
        graph.publicAliasCandidates.set(base, resolved);
        return;
      }
      const imported = module.imports.get(binding.local);
      if (!imported || imported.imported === '*') return;
      file = resolveDeclarationFile(graph.files, file, imported.source);
      exported = imported.imported;
    } else if (binding) {
      file = resolveDeclarationFile(graph.files, file, binding.source);
      exported = binding.local;
    } else {
      if (module?.exportStars.length !== 1) return;
      file = resolveDeclarationFile(graph.files, file, module.exportStars[0].source);
    }
  }
}

function referencedTypeNames(module, records) {
  const names = new Set();
  const seen = new Set();
  const visit = (value) => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (value.type === 'TSTypeReference') {
      const identifier = leftmostEntityIdentifier(value.typeName);
      if (module.binderNames.has(nodePositionKey(identifier))) return;
      const name = entityNameParts(value.typeName).join('.');
      if (name) names.add(name);
    } else if (value.type === 'TSInterfaceHeritage') {
      const identifier = leftmostEntityIdentifier(value.expression);
      if (module.binderNames.has(nodePositionKey(identifier))) return;
      const name = entityNameParts(value.expression).join('.');
      if (name) names.add(name);
    } else if (value.type === 'TSTypeQuery') {
      const name = entityNameParts(value.exprName).join('.');
      if (name) names.add(name);
    } else if (value.type === 'ClassDeclaration') {
      const name = entityNameParts(value.superClass).join('.');
      if (name) names.add(name);
      visit(value.typeParameters);
      visit(value.superTypeArguments);
      (value.implements ?? []).forEach(visit);
      for (const member of value.body?.body ?? []) {
        if (member.accessibility === 'private' || member.key?.type === 'PrivateIdentifier') continue;
        visit(member);
      }
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  };
  records.forEach(({ node }) => visit(node));
  return [...names].sort();
}

function referencedImportTypes(records) {
  const references = [];
  const seenNodes = new Set();
  const seenReferences = new Set();
  const visit = (value) => {
    if (!value || typeof value !== 'object' || seenNodes.has(value)) return;
    seenNodes.add(value);
    if (value.type === 'TSImportType') {
      const source = value.source?.value;
      const qualifier = entityNameParts(value.qualifier);
      if (typeof source === 'string') {
        const key = `${source}#${qualifier.join('.')}`;
        if (!seenReferences.has(key)) {
          seenReferences.add(key);
          references.push({ source, qualifier });
        }
      }
    }
    if (value.type === 'ClassDeclaration') {
      visit(value.typeParameters);
      visit(value.superClass);
      visit(value.superTypeArguments);
      (value.implements ?? []).forEach(visit);
      for (const member of value.body?.body ?? []) {
        if (member.accessibility === 'private' || member.key?.type === 'PrivateIdentifier') continue;
        visit(member);
      }
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  };
  records.forEach(({ node }) => visit(node));
  return references.sort((left, right) =>
    left.source.localeCompare(right.source)
      || left.qualifier.join('.').localeCompare(right.qualifier.join('.')));
}

/** Materializing one declaration surface walks every public member and normalizes every nested
 * type. Granular routes intentionally expose the same class/type through several registration,
 * class, family, and wildcard paths, so doing that work independently per route grows into
 * gigabytes. Cache a base-independent template by declaration identity. */
function declarationSurfaceTemplate(graph, resolved) {
  const identity = declarationIdentity(resolved);
  let template = graph.declarationSurfaceCache.get(identity);
  if (!template) {
    const templateEntries = new Map();
    addDeclarationSurface(templateEntries, '$', 'declaration-template', '$', resolved, graph);
    template = [...templateEntries.entries()].sort(([left], [right]) => left.localeCompare(right));
    graph.declarationSurfaceCache.set(identity, template);
  }
  return template;
}

function addCachedDeclarationSurface(entries, base, surface, label, graph, resolved) {
  const template = declarationSurfaceTemplate(graph, resolved);
  for (const [templateId, entry] of template) {
    const suffix = templateId.slice(1);
    const projectedLabel = entry.label === '$'
      ? label
      : entry.label.startsWith('$')
        ? `${base}${entry.label.slice(1)}`
        : entry.label;
    addEntry(
      entries,
      `${base}${suffix}`,
      surface,
      entry.semantic,
      entry.value,
      projectedLabel,
    );
  }
}

/** Store granular declaration details as one compact, route-namespaced contract. This retains
 * additive-vs-breaking member classification while avoiding hundreds of duplicated Map entries
 * for every `.js`/`.d.ts` alias of the same declaration. Contract objects are cached and shared
 * in memory across routes; only their stable route entry is duplicated. */
function declarationContractValue(graph, resolved) {
  const identity = declarationIdentity(resolved);
  if (!graph.declarationContractCache.has(identity)) {
    const contract = Object.fromEntries(
      declarationSurfaceTemplate(graph, resolved).map(([templateId, entry]) => [
        templateId.slice(1),
        { semantic: entry.semantic, value: entry.value },
      ]),
    );
    graph.declarationContractCache.set(identity, contract);
  }
  return graph.declarationContractCache.get(identity);
}

function declarationContractReference(graph, resolved) {
  const identity = declarationIdentity(resolved);
  if (!graph.contractIdCache.has(identity)) {
    const contract = declarationContractValue(graph, resolved);
    graph.contractIdCache.set(
      identity,
      registerDeclarationContract(graph, identity, contract),
    );
  }
  return graph.contractIdCache.get(identity);
}

/** The contract of every declaration that applications create values of, by declaration identity. */
export function inputDeclarationContracts(graph) {
  return Object.fromEntries([...inputDeclarations(graph, graph.publicDeclarations.values())]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([identity, resolved]) => [identity, declarationContractReference(graph, resolved)]));
}

function registerDeclarationContract(graph, identity, contract) {
  const serialized = JSON.stringify(contract);
  const id = createHash('sha256').update(serialized).digest('hex');
  const existing = graph.contractDefinitions.get(id);
  if (existing && JSON.stringify(existing) !== serialized) {
    throw new Error(`Declaration contract digest collision for ${identity}.`);
  }
  graph.contractDefinitions.set(id, contract);
  return id;
}

function mergedDeclarationContract(graph, resolvedDeclarations) {
  const declarationsByIdentity = new Map();
  for (const resolved of resolvedDeclarations) {
    const identity = declarationIdentity(resolved);
    const merged = declarationsByIdentity.get(identity) ?? { ...resolved, records: [] };
    merged.records.push(...resolved.records);
    declarationsByIdentity.set(identity, merged);
  }
  const entries = new Map();
  for (const resolved of [...declarationsByIdentity.values()].sort((left, right) =>
    declarationIdentity(left).localeCompare(declarationIdentity(right)))) {
    for (const [id, entry] of Object.entries(declarationContractValue(graph, resolved))) {
      const existing = entries.get(id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(entry)) {
        if (
          id === ':extends'
          && existing.semantic === 'heritage'
          && entry.semantic === 'heritage'
          && Array.isArray(existing.value)
          && Array.isArray(entry.value)
        ) {
          entries.set(id, {
            ...existing,
            value: [...new Set([...existing.value, ...entry.value])].sort(),
          });
          continue;
        }
        throw new Error(`Conflicting merged public declaration entry: ${id}`);
      }
      entries.set(id, entry);
    }
  }
  return Object.fromEntries([...entries].sort(([left], [right]) => left.localeCompare(right)));
}

function addCompactDeclarationSurface(entries, base, surface, label, graph, resolved) {
  addEntry(
    entries,
    `${base}:contract`,
    surface,
    'declaration-contract-ref',
    declarationContractReference(graph, resolved),
    label,
  );
}

function cachedReferencedTypeNames(graph, resolved) {
  const identity = declarationIdentity(resolved);
  if (!graph.referencedTypeCache.has(identity)) {
    graph.referencedTypeCache.set(
      identity,
      tupleElementAliasType(graph, resolved) !== undefined
        ? []
        : referencedTypeNames(
          resolved.module,
          resolved.records.filter(({ node }) => node.type !== 'TSModuleDeclaration'),
        ),
    );
  }
  return graph.referencedTypeCache.get(identity);
}

function cachedImportTypeReferences(graph, resolved) {
  const identity = declarationIdentity(resolved);
  const key = `${identity}:import-types`;
  if (!graph.referencedTypeCache.has(key)) {
    graph.referencedTypeCache.set(
      key,
      referencedImportTypes(
        resolved.records.filter(({ node }) => node.type !== 'TSModuleDeclaration'),
      ),
    );
  }
  return graph.referencedTypeCache.get(key);
}

function canonicalDependencyReference(resolved) {
  return `declaration:${declarationIdentity(resolved)}`;
}

function canonicalImportTypeReference(resolved) {
  return `declaration:${declarationIdentity(resolved)}`;
}

function cachedTypeDependencies(graph, resolved, referenceName) {
  const key = `${declarationIdentity(resolved)}#${referenceName}`;
  if (!graph.typeDependencyCache.has(key)) {
    graph.typeDependencyCache.set(key, resolveTypeDependencies(graph, resolved, referenceName));
  }
  return graph.typeDependencyCache.get(key);
}

function directDependencyRecords(graph, resolved) {
  const rootIdentity = declarationIdentity(resolved);
  if (!graph.directDependencyCache.has(rootIdentity)) {
    const candidates = [
      ...namespaceMemberBindings(graph, resolved).map(({ name }) => {
        const dependency = resolveNamespaceMember(graph, resolved, name);
        return {
          dependencies: dependency ? [{ resolved: dependency, suffix: '' }] : [],
          namespaceMember: name,
        };
      }),
      ...cachedReferencedTypeNames(graph, resolved).map((localName) => ({
        dependencies: cachedTypeDependencies(graph, resolved, localName),
      })),
      ...cachedImportTypeReferences(graph, resolved).map((importType) => ({
        dependencies: resolveImportTypeDependencies(graph, resolved.module, importType),
      })),
    ];
    const dependencies = new Map();
    for (const candidate of candidates) {
      for (const dependency of candidate.dependencies) {
        const targetReference = candidate.namespaceMember
          ? `namespace-member:${candidate.namespaceMember}`
          : candidate.importType
            ? canonicalImportTypeReference(dependency.resolved)
            : canonicalDependencyReference(dependency.resolved);
        const reference = dependency.suffix
          ? `${targetReference}.${dependency.suffix}`
          : targetReference;
        const key = `${reference}#${declarationIdentity(dependency.resolved)}`;
        dependencies.set(key, { reference, resolved: dependency.resolved });
      }
    }
    graph.directDependencyCache.set(
      rootIdentity,
      [...dependencies.values()].sort((left, right) =>
        left.reference.localeCompare(right.reference)
          || declarationIdentity(left.resolved).localeCompare(declarationIdentity(right.resolved))),
    );
  }
  return graph.directDependencyCache.get(rootIdentity);
}

function dependencyEdgeReference(graph, value) {
  const serialized = JSON.stringify(value);
  const id = createHash('sha256').update(serialized).digest('hex');
  const existing = graph.dependencyEdgeDefinitions.get(id);
  if (existing && existing !== serialized) {
    throw new Error('Dependency edge digest collision.');
  }
  graph.dependencyEdgeDefinitions.set(id, serialized);
  return id;
}

/** Returns the deterministic edge-digest closure for every declaration reachable from one public
 * root. Each declaration identity is visited once, so cycles terminate and diamond graphs do not
 * emit one copy per path. Only fixed-size edge digests survive the traversal: retaining every
 * expanded closure for every granular route otherwise duplicates hundreds of megabytes. */
function reachableContractValue(graph, resolved) {
  const rootIdentity = declarationIdentity(resolved);
  const contracts = new Set();
  const visited = new Set();
  // identity -> contract reference, for EVERY declaration the walk touches. This is what lets a
  // changed fingerprint be explained declaration by declaration instead of only counted; see
  // `dependencyContractBump()`. It is one entry per reachable declaration, not per edge, and the
  // whole map is interned by `reachableContractReference()`, so routes that reach the same closure
  // (every chart subclass, say) share a single stored copy.
  const reachable = new Map();
  const queue = [resolved];
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    const identity = declarationIdentity(current);
    if (visited.has(identity)) continue;
    visited.add(identity);
    const ownerContract = declarationContractReference(graph, current);
    reachable.set(identity, ownerContract);
    for (const dependency of directDependencyRecords(graph, current)) {
      const targetIdentity = declarationIdentity(dependency.resolved);
      const targetContract = declarationContractReference(graph, dependency.resolved);
      reachable.set(targetIdentity, targetContract);
      contracts.add(dependencyEdgeReference(graph, [
        identity,
        ownerContract,
        dependency.reference,
        targetIdentity,
        targetContract,
      ]));
      if (!visited.has(targetIdentity)) {
        queue.push(dependency.resolved);
      }
    }
  }
  // The ROOT's own entry is deliberately excluded: `addCachedDeclarationSurface()` already emits its
  // full surface (including its `:contract`) under the same base, immediately before this runs, so
  // including it here would be redundant -- and, far more importantly, it would make every root's
  // map unique and destroy the interning below. 120 roots over one shared 80-declaration chain went
  // from one stored closure to 120 copies, blowing the serialization budget by 2.2x.
  reachable.delete(rootIdentity);
  return {
    edges: [...contracts].sort(),
    reachable: Object.fromEntries([...reachable].sort(([left], [right]) => left.localeCompare(right))),
  };
}

function reachableContractReference(graph, resolved) {
  const rootIdentity = declarationIdentity(resolved);
  if (!graph.dependencyIdCache.has(rootIdentity)) {
    const contract = reachableContractValue(graph, resolved);
    const serialized = JSON.stringify([rootIdentity, contract]);
    const id = createHash('sha256').update(serialized).digest('hex');
    const existing = graph.dependencyDefinitions.get(id);
    if (existing && existing.edgeCount !== contract.edges.length) {
      throw new Error(`Dependency contract digest collision for ${rootIdentity}.`);
    }
    // Interned separately from the edge digest. The edges embed the root identity, so every root
    // gets a distinct dependency id even when the CLOSURE it reaches is identical -- which is the
    // common case (every chart subclass reaches the same internals). Keying the closure by its own
    // digest lets all of them share one stored copy.
    const reachableSerialized = JSON.stringify(contract.reachable);
    const reachableId = createHash('sha256').update(reachableSerialized).digest('hex');
    graph.reachableDefinitions.set(reachableId, contract.reachable);
    graph.dependencyDefinitions.set(id, {
      root: rootIdentity,
      edgeCount: contract.edges.length,
      reachableId,
    });
    graph.dependencyContractCache.set(rootIdentity, { edgeCount: contract.edges.length, id });
    graph.dependencyIdCache.set(rootIdentity, id);
  }
  return graph.dependencyIdCache.get(rootIdentity);
}

function addReachableTypeSurfaces(entries, base, surface, graph, resolved) {
  addEntry(
    entries,
    `${base}:dependencies`,
    surface,
    'dependency-contract-ref',
    reachableContractReference(graph, resolved),
    `${base} reachable declaration contract`,
  );
}

export function normalizeNamedExports(declarations, entries, graph) {
  const entryFile = normalizedFileKey(declarations.namedEntry ?? 'dist/lyra.d.ts');
  if (!graph?.files.has(entryFile)) return;
  const exportTable = graph.getExports(entryFile);
  for (const [name, binding] of [...exportTable].sort(([left], [right]) =>
    left.localeCompare(right))) {
    if (name === 'default') continue;
    const resolved = resolveExportDeclaration(graph, entryFile, name);
    const resolvedKind = resolved?.records.every(({ node }) => declarationKind(node) === 'type')
      ? 'type'
      : 'value';
    const kind = binding.kind === 'type' || resolvedKind === 'type' ? 'type' : 'value';
    const base = `named-export:${name}`;
    addEntry(entries, base, 'named-export', 'export', { kind }, name);
    if (resolved) {
      recordPublicOrigin(graph, base, entryFile, name, resolved);
      addCachedDeclarationSurface(entries, base, 'named-export', name, graph, resolved);
      addReachableTypeSurfaces(entries, base, 'named-export', graph, resolved);
    }
  }
}

function declarationFileForTarget(graph, target) {
  if (typeof target !== 'string') return undefined;
  const normalized = normalizedFileKey(target);
  const candidates = [normalized];
  if (normalized.endsWith('.mjs')) {
    candidates.push(normalized.replace(/\.mjs$/, '.d.mts'), normalized.replace(/\.mjs$/, '.d.ts'));
  } else if (normalized.endsWith('.cjs')) {
    candidates.push(normalized.replace(/\.cjs$/, '.d.cts'), normalized.replace(/\.cjs$/, '.d.ts'));
  } else if (normalized.endsWith('.js')) {
    candidates.push(normalized.replace(/\.js$/, '.d.ts'));
  }
  return candidates.find((candidate) => graph.files.has(candidate));
}

function declarationVariants(exportTargets, graph) {
  const targetsBySpecifier = new Map();
  for (const record of exportTargets) {
    const records = targetsBySpecifier.get(record.specifier) ?? [];
    records.push(record);
    targetsBySpecifier.set(record.specifier, records);
  }
  const variants = [];
  for (const [specifier, records] of [...targetsBySpecifier].sort(([left], [right]) =>
    left.localeCompare(right))) {
    const byFile = new Map();
    for (const record of records) {
      const entryFile = declarationFileForTarget(graph, record.target);
      if (!entryFile) continue;
      const variant = byFile.get(entryFile) ?? { entryFile, conditions: [], specifier };
      variant.conditions.push(record.condition);
      byFile.set(entryFile, variant);
    }
    const fileVariants = [...byFile.values()].sort((left, right) =>
      left.entryFile.localeCompare(right.entryFile));
    // TypeScript reads a route through `types`, or `default` without one. That variant keeps the
    // plain name, so a further condition such as `node` adds a variant and renames nothing.
    const plain = ['types', 'default'].map((condition) =>
      fileVariants.find(({ conditions }) => conditions.includes(condition))).find(Boolean);
    for (const variant of fileVariants) {
      const canonicalCondition = [...variant.conditions].sort((left, right) => {
        const leftTypes = left.split('.').includes('types') ? 1 : 0;
        const rightTypes = right.split('.').includes('types') ? 1 : 0;
        return rightTypes - leftTypes || left.localeCompare(right);
      })[0];
      variants.push({
        ...variant,
        condition: variant === plain || fileVariants.length === 1 ? undefined : canonicalCondition,
      });
    }
  }
  return variants;
}

/** Normalizes the declaration graph behind every supported non-root package subpath. Package
 * export target presence alone cannot detect a breaking signature change while the pathname stays
 * stable. Keep each declaration namespaced by its public specifier so two routes may intentionally
 * export different views of the same local name without colliding. */
export function normalizeSubpathDeclarations(exportTargets, entries, graph) {
  if (!graph) return;
  for (const variant of declarationVariants(exportTargets, graph)) {
    const conditionNamespace = variant.condition ? `:${variant.condition}` : '';
    const exportTable = graph.getExports(variant.entryFile);
    for (const [name, binding] of [...exportTable].sort(([left], [right]) =>
      left.localeCompare(right))) {
      const resolved = resolveExportDeclaration(graph, variant.entryFile, name);
      const resolvedKind = resolved?.records.every(({ node }) => declarationKind(node) === 'type')
        ? 'type'
        : 'value';
      const kind = binding.kind === 'type' || resolvedKind === 'type' ? 'type' : 'value';
      const base = `subpath-export:${variant.specifier}${conditionNamespace}:${name}`;
      addEntry(entries, base, 'subpath-export', 'export', { kind }, `${variant.specifier} ${name}`);
      if (resolved) {
        recordPublicOrigin(graph, base, variant.entryFile, name, resolved);
        addCompactDeclarationSurface(
          entries,
          base,
          'subpath-export',
          `${variant.specifier} ${name}`,
          graph,
          resolved,
        );
        addReachableTypeSurfaces(entries, base, 'subpath-export', graph, resolved);
      }
    }
  }
}

export function normalizeAugmentations(exportTargets, entries, graph) {
  if (!graph) return;
  for (const variant of declarationVariants(exportTargets, graph)) {
    const reachableFiles = new Set();
    const queue = [variant.entryFile];
    for (let index = 0; index < queue.length; index += 1) {
      const file = queue[index];
      if (reachableFiles.has(file)) continue;
      reachableFiles.add(file);
      const module = graph.getModule(file);
      for (const reference of module?.moduleReferences ?? []) {
        const target = resolveDeclarationFile(graph.files, file, reference);
        if (target && !reachableFiles.has(target)) queue.push(target);
      }
    }
    const grouped = new Map();
    for (const file of [...reachableFiles].sort()) {
      const module = graph.getModule(file);
      if (!module) continue;
      for (const augmentation of module.augmentations) {
        const record = augmentation.resolved.records[0];
        const key = JSON.stringify([
          augmentation.moduleName,
          augmentation.namespace,
          record?.name ?? 'declaration',
        ]);
        const group = grouped.get(key) ?? {
          moduleName: augmentation.moduleName,
          namespace: augmentation.namespace,
          resolvedDeclarations: [],
        };
        group.resolvedDeclarations.push(augmentation.resolved);
        grouped.set(key, group);
      }
    }
    for (const augmentation of [...grouped.values()].sort((left, right) =>
      left.moduleName.localeCompare(right.moduleName)
        || left.namespace.join('.').localeCompare(right.namespace.join('.'))
        || declarationIdentity(left.resolvedDeclarations[0])
          .localeCompare(declarationIdentity(right.resolvedDeclarations[0])))) {
      const record = augmentation.resolvedDeclarations[0].records[0];
      const base = [
        'augmentation',
        variant.specifier,
        ...(variant.condition ? [variant.condition] : []),
        JSON.stringify(augmentation.moduleName),
        ...augmentation.namespace,
        record?.name ?? 'declaration',
      ].join(':');
      addPresence(entries, base, 'augmentation', base);
      const contract = mergedDeclarationContract(graph, augmentation.resolvedDeclarations);
      addEntry(
        entries,
        `${base}:contract`,
        'augmentation',
        'declaration-contract-ref',
        registerDeclarationContract(graph, base, contract),
        base,
      );
    }
  }
}

export function normalizeExternalReExports(exportTargets, entries, graph) {
  if (!graph) return;
  for (const variant of declarationVariants(exportTargets, graph)) {
    const module = graph.getModule(variant.entryFile);
    for (const authority of [...(module?.externalReExports ?? [])].sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right)))) {
      const base = [
        'external-re-export',
        variant.specifier,
        ...(variant.condition ? [variant.condition] : []),
        authority.mode,
        authority.exported,
      ].join(':');
      addEntry(
        entries,
        base,
        'external-re-export',
        'authority',
        {
          source: authority.source,
          imported: authority.imported,
          kind: authority.kind,
        },
        `${variant.specifier} external ${authority.mode} re-export`,
      );
    }
  }
}
