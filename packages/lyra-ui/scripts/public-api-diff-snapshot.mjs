import { createHash } from 'node:crypto';
import path from 'node:path';
import { wildcardCapture } from './lib/package-exports.mjs';
import { expandManifestInheritance } from './manifest-compact.mjs';
import {
  normalizeAugmentations,
  normalizeExternalReExports,
  normalizeNamedExports,
  normalizeSubpathDeclarations,
  inputDeclarationContracts,
} from './public-api-diff-contracts.mjs';
import { normalizeFrameworkDeclarations, normalizeTypeParameters } from './public-api-diff-declarations.mjs';
import { addEntry, addPresence, explicitPartialSource } from './public-api-diff-entries.mjs';
import {
  declarationGraph,
  declarationIdentity,
  resolveDeclarationFile,
  resolveExportDeclaration,
  resolveLocalDeclaration,
  resolveScopedLocalDeclaration,
  tupleElementAliasType,
  typeNodeText,
} from './public-api-diff-graph.mjs';
import { MODULE_NAMESPACE_SEGMENT, normalizedFileKey, propertyName } from './public-api-diff-parser.mjs';
import { normalizeType, normalizeWhitespace } from './public-api-diff-types.mjs';

function normalizeDefault(value) {
  if (value === undefined) return null;
  return normalizeWhitespace(value);
}

function typeText(value) {
  return normalizeType(value?.text ?? value ?? 'unknown');
}

function eventCancelability(event) {
  if (event.cancelable === true || event.cancelable === 'always') return true;
  if (event.cancelable === false || event.cancelable === 'never') return false;
  const description = String(event.description ?? '');
  if (/\b(?:(?:not|never)\s+cancelable|non[- ]?cancelable)\b/i.test(description)) return false;
  if (/\bcancelable\b/i.test(description)) return true;
  return undefined;
}

function normalizeManifest(manifest, entries) {
  for (const module of manifest?.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.customElement || !declaration.tagName) continue;
      const tagName = declaration.tagName;
      const elementBase = `cem:${tagName}`;
      addPresence(entries, elementBase, 'cem', `<${tagName}>`);

      for (const member of declaration.members ?? []) {
        if (member.privacy === 'private') continue;
        const kind = member.kind ?? 'field';
        const normalizedParameters = (member.parameters ?? []).map((parameter) => ({
          name: parameter.name,
          type: typeText(parameter.type),
          optional: Boolean(parameter.optional || parameter.default !== undefined),
          default: normalizeDefault(parameter.default),
        }));
        const signature = kind === 'method'
          ? `(${normalizedParameters.map((parameter) =>
            `${parameter.name}:${parameter.optional ? '?' : ''}${parameter.type}`).join(',')})`
          : '';
        const memberBase = `${elementBase}:member:${kind}:${member.name}${signature}`;
        addPresence(entries, memberBase, 'cem', `${tagName}.${member.name}`);
        addEntry(entries, `${memberBase}:type`, 'cem', 'type', typeText(member.type), memberBase);
        addEntry(
          entries,
          `${memberBase}:privacy`,
          'cem',
          'privacy',
          member.privacy ?? 'public',
          memberBase,
        );
        addEntry(
          entries,
          `${memberBase}:readonly`,
          'cem',
          'readonly',
          Boolean(member.readonly),
          memberBase,
        );
        addEntry(
          entries,
          `${memberBase}:static`,
          'cem',
          'static',
          Boolean(member.static),
          memberBase,
        );
        addEntry(
          entries,
          `${memberBase}:default`,
          'cem',
          'default',
          normalizeDefault(member.default),
          memberBase,
        );
        addEntry(
          entries,
          `${memberBase}:attribute`,
          'cem',
          'attribute',
          member.attribute ?? null,
          memberBase,
        );
        addEntry(
          entries,
          `${memberBase}:reflects`,
          'cem',
          'reflects',
          Boolean(member.reflects),
          memberBase,
        );
        if (kind === 'method') {
          addEntry(
            entries,
            `${memberBase}:parameters`,
            'cem',
            'parameters',
            normalizedParameters,
            memberBase,
          );
          addEntry(
            entries,
            `${memberBase}:return`,
            'cem',
            'type',
            typeText(member.return?.type ?? member.return),
            memberBase,
          );
        }
      }

      for (const attribute of declaration.attributes ?? []) {
        const base = `${elementBase}:attribute:${attribute.name}`;
        addPresence(entries, base, 'cem', `${tagName}[${attribute.name}]`);
        addEntry(entries, `${base}:type`, 'cem', 'type', typeText(attribute.type), base);
        addEntry(
          entries,
          `${base}:default`,
          'cem',
          'default',
          normalizeDefault(attribute.default),
          base,
        );
        addEntry(entries, `${base}:field`, 'cem', 'field', attribute.fieldName ?? null, base);
      }

      for (const event of declaration.events ?? []) {
        const base = `${elementBase}:event:${event.name}`;
        addPresence(entries, base, 'cem', `${tagName} ${event.name}`);
        addEntry(entries, `${base}:type`, 'cem', 'type', typeText(event.type), base);
        const cancelable = eventCancelability(event);
        if (cancelable !== undefined) {
          addEntry(
            entries,
            `${base}:cancelable`,
            'cem',
            'cancelable',
            cancelable,
            base,
          );
        }
      }

      for (const [collection, segment] of [
        ['slots', 'slot'],
        ['cssParts', 'css-part'],
        ['cssProperties', 'css-property'],
        ['cssStates', 'css-state'],
      ]) {
        for (const item of declaration[collection] ?? []) {
          const publicName = item.name === '' ? '(default)' : item.name;
          const base = `${elementBase}:${segment}:${publicName}`;
          addPresence(entries, base, 'cem', `${tagName} ${segment} ${publicName}`);
          if (collection === 'cssProperties') {
            addEntry(
              entries,
              `${base}:default`,
              'cem',
              'default',
              normalizeDefault(item.default),
              base,
            );
          }
        }
      }
    }
  }
}

function normalizeExports(exportsValue, entries, packageFiles = []) {
  const normalizedPackageFiles = [...new Set(packageFiles)]
    .map((file) => `./${String(file).replace(/^\.\//, '').replaceAll(path.sep, '/')}`)
    .sort();
  const wildcardExpansions = [];
  const targets = new Map();

  const addTarget = (specifier, condition, value, label = `${specifier} (${condition})`) => {
    const id = `package-export:${specifier}:${condition}`;
    if (!entries.has(id)) {
      addEntry(entries, id, 'package-export', 'target', value, label);
      targets.set(id, { specifier, condition, target: value });
    }
  };

  const expandWildcard = (specifier, condition, target) => {
    if (!specifier.includes('*') || !target.includes('*')) return;
    for (const packageFile of normalizedPackageFiles) {
      const captured = wildcardCapture(target, packageFile);
      if (captured === null) continue;
      // Broad runtime wildcards also match the declaration siblings that happen to be packed.
      // Those are type authorities for the `.js` route, not a second supported `.d.ts` import
      // surface. Explicit `types` wildcard conditions remain eligible.
      if (
        !condition.split('.').includes('types')
        && /\.d\.[cm]?ts$/u.test(packageFile)
      ) {
        continue;
      }
      const publicSpecifier = specifier.replaceAll('*', captured);
      const publicTarget = target.replaceAll('*', captured);
      wildcardExpansions.push({
        publicSpecifier,
        condition,
        publicTarget,
        specificity: specifier.length,
      });
    }
  };

  const addWildcardExpansions = () => {
    wildcardExpansions
      .sort((left, right) => right.specificity - left.specificity)
      .forEach(({ publicSpecifier, condition, publicTarget }) =>
        addTarget(publicSpecifier, condition, publicTarget));
  };

  const walk = (specifier, value, conditions = []) => {
    if (typeof value === 'string' || value === null) {
      const condition = conditions.length > 0 ? conditions.join('.') : 'default';
      addTarget(specifier, condition, value);
      if (typeof value === 'string') expandWildcard(specifier, condition, value);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(specifier, item, [...conditions, String(index)]));
      return;
    }
    if (value && typeof value === 'object') {
      const keys = Object.keys(value);
      for (const key of keys) {
        walk(specifier, value[key], [...conditions, key]);
      }
      if (keys.length > 1) {
        const orderId = `package-export:${specifier}:${conditions.join('.') || 'root'}:condition-order`;
        if (!entries.has(orderId)) {
          addEntry(entries, orderId, 'package-export', 'order', keys, `${specifier} condition order`);
        }
      }
    }
  };

  if (typeof exportsValue === 'string' || Array.isArray(exportsValue)) {
    walk('.', exportsValue);
    addWildcardExpansions();
    return [...targets.values()];
  }
  const rootKeys = Object.keys(exportsValue ?? {});
  if (rootKeys.length > 0 && rootKeys.every((key) => !key.startsWith('.'))) {
    // Node's conditional-main sugar: an object whose keys are all conditions is the `.` export,
    // not a collection of bare package specifiers named `types`, `import`, or `default`.
    walk('.', exportsValue);
  } else {
    for (const specifier of rootKeys.sort()) {
      walk(specifier, exportsValue[specifier]);
    }
  }
  addWildcardExpansions();
  return [...targets.values()];
}

/**
 * Retain unique, non-generic alias definitions as semantic comparison aids. Public members often
 * adopt a newly named union while preserving their old atom (`number` -> `ZoomValue`, where
 * `ZoomValue = number | Stops`). Comparing only printed text calls that breaking. Duplicate names
 * with different definitions remain as multiple candidates and deliberately cannot be resolved.
 */
function normalizedTypeAliases(graph) {
  const aliases = new Map();
  for (const module of graph?.modules?.values() ?? []) {
    for (const records of module.symbols.values()) {
      for (const record of records) {
        const node = record.node;
        if (
          node.type !== 'TSTypeAliasDeclaration' ||
          (node.typeParameters?.params?.length ?? 0) > 0
        ) {
          continue;
        }
        const definition = tupleElementAliasType(graph, { module, records: [record], path: record.path })
          ?? typeNodeText(module, node.typeAnnotation);
        const names = new Set([
          record.name,
          ...(record.path?.length > 1 ? [record.path.join('.')] : []),
        ]);
        for (const name of names) {
          if (!name || name.includes(MODULE_NAMESPACE_SEGMENT)) continue;
          const definitions = aliases.get(name) ?? new Set();
          definitions.add(definition);
          aliases.set(name, definitions);
        }
      }
    }
  }
  return Object.fromEntries(
    [...aliases]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, definitions]) => [name, [...definitions].sort()]),
  );
}

/** Declared types of ambient constants and the members of plain interfaces, keyed by name. They
 * let a type text that names `typeof CONSTANT` or `Interface['member']` be compared with an
 * equivalent spelling. A name declared more than once keeps every definition, which disables its
 * expansion; generic or extending interfaces are omitted because their members need substitution
 * or merging first. */
function normalizedStructuralNames(graph) {
  const constants = new Map();
  const interfaces = new Map();
  const partialInputs = new Map();
  const remember = (map, name, value) => {
    const values = map.get(name) ?? [];
    values.push(value);
    map.set(name, values);
  };
  // Only declarations the public graph reaches: a private-only helper must not enter the snapshot.
  const reachable = graph?.directDependencyCache ?? new Map();
  for (const module of graph?.modules?.values() ?? []) {
    for (const records of module.symbols.values()) {
      for (const record of records) {
        const node = record.node;
        if (!record.name || record.name.includes(MODULE_NAMESPACE_SEGMENT)) continue;
        if (!reachable.has(declarationIdentity({ module, records: [record], path: record.path }))) continue;
        // Only this homomorphic mapping preserves every Partial key and indexed value.
        // A constraint, renamed key, required field or competing declaration disables the proof.
        const parameters = node.type === 'TSTypeAliasDeclaration' && node.typeAnnotation.type === 'TSMappedType'
          ? normalizeTypeParameters(module, node) : [];
        const [parameter] = parameters;
        remember(partialInputs, record.name, parameters.length === 1 && !parameter.constraint
          && !parameter.default && !parameter.in && !parameter.out && !parameter.const
          && explicitPartialSource(typeNodeText(module, node.typeAnnotation)) === parameter.name
          ? declarationIdentity({ module, records: [record], path: record.path }) : null);
        if (node.type === 'VariableDeclarator') {
          remember(constants, record.name, node.id?.typeAnnotation
            ? typeNodeText(module, node.id.typeAnnotation)
            : null);
        } else if (node.type === 'TSInterfaceDeclaration') {
          if (node.typeParameters?.params?.length || node.extends?.length) {
            remember(interfaces, record.name, null);
            continue;
          }
          const members = {};
          let supported = true;
          for (const member of node.body?.body ?? []) {
            const key = member.type === 'TSPropertySignature' && !member.computed
              ? propertyName(member.key, module)
              : undefined;
            if (key === undefined || !member.typeAnnotation || Object.hasOwn(members, key)) {
              supported = false;
              break;
            }
            const type = typeNodeText(module, member.typeAnnotation);
            members[key] = member.optional ? normalizeType(`${type}|undefined`) : type;
          }
          remember(interfaces, record.name, supported ? members : null);
        } else if (node.type === 'ClassDeclaration' || node.type === 'TSEnumDeclaration') {
          // A same-named value or class makes a bare name ambiguous for both maps.
          remember(constants, record.name, null);
          remember(interfaces, record.name, null);
        }
      }
    }
  }
  const unique = (map) => Object.fromEntries([...map]
    .filter(([, values]) => values.length === 1 && values[0] !== null)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, [value]]) => [name, value]));
  const explicitPartialInputs = unique(partialInputs);
  for (const module of graph?.modules.values() ?? []) {
    for (const [name, binding] of module.imports) {
      if (!Object.hasOwn(explicitPartialInputs, name)) continue;
      const file = resolveDeclarationFile(graph.files, module.file, binding.source);
      const origin = file && resolveExportDeclaration(graph, file, binding.imported);
      if (!origin || declarationIdentity(origin) !== explicitPartialInputs[name]) delete explicitPartialInputs[name];
    }
  }
  return { constantTypes: unique(constants), interfaceMembers: unique(interfaces), explicitPartialInputs };
}

/** A proof for public, non-generic string-union aliases. Only a local declaration or a direct
 * relative named import can supply a referenced alias. Preserve the original declaration text
 * and dependency edges for every other part of the comparison. */
function publicLiteralAliasSets(graph) {
  if (!graph) return {};
  const cache = new Map();
  const visiting = new Set();
  const fingerprints = {};
  const literals = (owner) => {
    const declaration = owner?.records.length === 1 && owner.records[0].node;
    if (!declaration || declaration.type !== 'TSTypeAliasDeclaration' ||
        declaration.typeParameters?.params?.length || owner.namespace) return undefined;
    if (cache.has(declaration)) return cache.get(declaration);
    if (visiting.has(declaration)) return undefined;
    visiting.add(declaration);
    const values = new Set();
    const collect = (node) => {
      if (node.type === 'TSParenthesizedType') return collect(node.typeAnnotation);
      if (node.type === 'TSUnionType') return node.types.every(collect);
      if (node.type === 'TSLiteralType' && typeof node.literal?.value === 'string') {
        values.add(node.literal.value);
        return true;
      }
      if (node.type !== 'TSTypeReference' || node.typeName.type !== 'Identifier' ||
          node.typeArguments?.params?.length) return false;
      const name = node.typeName.name;
      let target = resolveScopedLocalDeclaration(owner.module, owner.path, [name]);
      if (!target) {
        const imported = owner.module.imports.get(name);
        const file = imported && resolveDeclarationFile(graph.files, owner.module.file, imported.source);
        const module = file && graph.getModule(file);
        const binding = module?.directExports.get(imported.imported);
        if (!binding || binding.source) return false;
        const local = binding.localPath ?? (binding.local ? [binding.local] : undefined);
        target = local && resolveLocalDeclaration(module, local);
      }
      const nested = literals(target);
      if (!nested) return false;
      for (const value of nested) values.add(value);
      return true;
    };
    const result = collect(declaration.typeAnnotation) ? values : undefined;
    visiting.delete(declaration);
    cache.set(declaration, result);
    return result;
  };
  const byDeclaration = new Map();
  for (const [route, owner] of graph.publicAliasCandidates) {
    if (!byDeclaration.has(owner.records[0].node)) {
      const values = literals(owner);
      byDeclaration.set(owner.records[0].node, values && createHash('sha256')
        .update(JSON.stringify([...values].sort())).digest('hex'));
    }
    const proof = byDeclaration.get(owner.records[0].node);
    if (proof) fingerprints[route] = proof;
  }
  return fingerprints;
}

export function normalizePublicApi({ packageJson, manifest, declarations = {} }) {
  if (!packageJson?.name || !packageJson?.version) {
    throw new Error('Public API input requires packageJson.name and packageJson.version.');
  }
  const entries = new Map();
  const exportTargets = normalizeExports(packageJson.exports, entries, declarations.packageFiles);
  const declarationFiles = { ...(declarations.files ?? {}) };
  const namedEntry = normalizedFileKey(declarations.namedEntry ?? 'dist/lyra.d.ts');
  if (typeof declarations.named === 'string') declarationFiles[namedEntry] = declarations.named;
  const graph = Object.keys(declarationFiles).length > 0
    ? declarationGraph(declarationFiles)
    : undefined;
  // Published manifests before v8 flattened standard superclass surfaces into every subclass,
  // while the compact v8 representation stores them once on the resolvable base declaration.
  // Compare effective public surfaces, not those two byte-level encodings; expansion is
  // idempotent for an already-flattened manifest because subclass entries override inherited
  // entries by public name.
  normalizeManifest(expandManifestInheritance(manifest), entries);
  normalizeNamedExports(declarations, entries, graph);
  normalizeSubpathDeclarations(exportTargets, entries, graph);
  normalizeAugmentations(exportTargets, entries, graph);
  normalizeExternalReExports(exportTargets, entries, graph);
  for (const framework of ['react', 'vue', 'svelte']) {
    if (typeof declarations[framework] === 'string') {
      normalizeFrameworkDeclarations(framework, declarations[framework], entries);
    }
  }
  // Before the contracts are listed below: it can register further ones.
  const inputContracts = graph ? inputDeclarationContracts(graph) : {};
  return {
    packageName: packageJson.name,
    version: packageJson.version,
    entries: Object.fromEntries([...entries].sort(([left], [right]) => left.localeCompare(right))),
    contracts: Object.fromEntries(
      [...(graph?.contractDefinitions ?? [])].sort(([left], [right]) =>
        left.localeCompare(right)),
    ),
    dependencies: Object.fromEntries(
      [...(graph?.dependencyDefinitions ?? [])].sort(([left], [right]) =>
        left.localeCompare(right)),
    ),
    reachableClosures: Object.fromEntries(
      [...(graph?.reachableDefinitions ?? [])].sort(([left], [right]) =>
        left.localeCompare(right)),
    ),
    publicOrigins: Object.fromEntries(
      [...(graph?.publicOrigins ?? [])].sort(([left], [right]) => left.localeCompare(right)),
    ),
    inputContracts,
    runtimeForwards: declarations.runtimeForwards ?? {},
    dependencyTopology: Object.fromEntries(
      [...(graph?.directDependencyCache ?? [])]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([identity, dependencies]) => [identity, dependencies.map(({ reference, resolved }) => {
          const target = declarationIdentity(resolved);
          const prefix = `declaration:${target}`;
          return [reference.startsWith(prefix) ? `declaration${reference.slice(prefix.length)}` : reference, target];
        })]),
    ),
    typeAliases: normalizedTypeAliases(graph),
    ...normalizedStructuralNames(graph),
    literalAliasSets: publicLiteralAliasSets(graph),
    shadowedPartial: [...(graph?.modules.values() ?? [])].some((module) =>
      module.imports.has('Partial') || [...module.symbols.values()].some((records) =>
        records.some((record) => record.name === 'Partial'))),
    shadowedReadonly: [...(graph?.modules.values() ?? [])].some((module) =>
      module.imports.has('Readonly') || [...module.symbols.values()].some((records) =>
        records.some((record) => record.name === 'Readonly'))),
  };
}
