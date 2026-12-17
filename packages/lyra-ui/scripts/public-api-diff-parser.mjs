import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { normalizeWhitespace } from './public-api-diff-types.mjs';

export function normalizedFileKey(file) {
  return path.posix
    .normalize(String(file).replaceAll('\\', '/'))
    .replace(/^\.\//, '');
}

export function nodeText(module, node) {
  return node && Number.isInteger(node.start) && Number.isInteger(node.end)
    ? module.source.slice(node.start, node.end)
    : '';
}

export function propertyName(node, module) {
  if (!node) return undefined;
  if (node.type === 'Identifier' || node.type === 'PrivateIdentifier') return node.name;
  if (node.type === 'Literal') return String(node.value);
  const text = nodeText(module, node);
  return text ? normalizeWhitespace(text) : undefined;
}

export function declarationName(node, module) {
  if (!node) return undefined;
  if (node.type === 'VariableDeclarator') return propertyName(node.id, module);
  if (node.type === 'TSModuleDeclaration') return entityNameParts(node.id)[0];
  return propertyName(node.id, module);
}

export function declarationKind(node) {
  if (node?.type === 'TSInterfaceDeclaration' || node?.type === 'TSTypeAliasDeclaration') {
    return 'type';
  }
  return 'value';
}

export function declarationRecords(node, module) {
  if (!node) return [];
  if (node.type === 'VariableDeclaration') {
    return (node.declarations ?? [])
      .map((declaration) => ({ node: declaration, name: declarationName(declaration, module) }))
      .filter((record) => record.name);
  }
  const name = declarationName(node, module);
  return name ? [{ node, name }] : [];
}

export function symbolPathKey(parts) {
  return JSON.stringify(parts);
}

export const MODULE_NAMESPACE_SEGMENT = '\0module';
export const ANONYMOUS_DEFAULT_SEGMENT = '\0default';

function rememberSymbol(module, parts, record) {
  const key = symbolPathKey(parts);
  const records = module.symbols.get(key) ?? [];
  records.push({ ...record, path: parts });
  module.symbols.set(key, records);
  if (parts.length === 1) {
    const topLevel = module.declarations.get(parts[0]) ?? [];
    topLevel.push({ ...record, path: parts });
    module.declarations.set(parts[0], topLevel);
  }
}

function ensureNamespace(module, parts, node) {
  const key = symbolPathKey(parts);
  const namespace = module.namespaces.get(key) ?? {
    path: parts,
    records: [],
    members: new Map(),
  };
  if (node && !namespace.records.some((record) => record.node === node)) {
    namespace.records.push({ node, name: parts.at(-1), path: parts });
  }
  module.namespaces.set(key, namespace);
  return namespace;
}

function exposeNamespaceMember(module, parentPath, exportedName, binding) {
  const namespace = ensureNamespace(module, parentPath);
  namespace.members.set(exportedName, binding);
}

function indexDeclaration(module, declaration, context = [], exported = false) {
  if (!declaration) return [];
  if (declaration.type === 'TSModuleDeclaration') {
    const ownParts = entityNameParts(declaration.id);
    if (ownParts.length === 0) return [];
    const fullPath = [...context, ...ownParts];
    for (let index = 0; index < ownParts.length; index += 1) {
      const namespacePath = [...context, ...ownParts.slice(0, index + 1)];
      ensureNamespace(
        module,
        namespacePath,
        index === ownParts.length - 1 ? declaration : undefined,
      );
      if ((index > 0 || exported) && namespacePath.length > 1) {
        exposeNamespaceMember(
          module,
          namespacePath.slice(0, -1),
          namespacePath.at(-1),
          { kind: 'value', localPath: namespacePath },
        );
      }
    }
    if (declaration.body?.type === 'TSModuleBlock') {
      for (const statement of declaration.body.body ?? []) {
        if (statement.type === 'ExportNamedDeclaration') {
          if (statement.declaration) {
            indexDeclaration(module, statement.declaration, fullPath, true);
          } else {
            for (const specifier of statement.specifiers ?? []) {
              const exportedName = propertyName(specifier.exported, module);
              const localName = propertyName(specifier.local, module);
              if (!exportedName || !localName) continue;
              exposeNamespaceMember(module, fullPath, exportedName, {
                kind:
                  statement.exportKind === 'type' || specifier.exportKind === 'type'
                    ? 'type'
                    : 'value',
                localPath: [...fullPath, localName],
                source: statement.source?.value ?? null,
              });
            }
          }
        } else if (statement.type === 'ExportAllDeclaration') {
          // Namespace export-stars are rare in declaration output. Keep the explicit namespace
          // alias form resolvable; plain stars are represented on external modules below.
          const exportedName = propertyName(statement.exported, module);
          if (exportedName) {
            exposeNamespaceMember(module, fullPath, exportedName, {
              kind: statement.exportKind === 'type' ? 'type' : 'value',
              local: '*',
              source: statement.source.value,
            });
          }
        } else {
          indexDeclaration(module, statement, fullPath, false);
        }
      }
    } else if (declaration.body?.type === 'TSModuleDeclaration') {
      indexDeclaration(module, declaration.body, fullPath, true);
    }
    return [{ name: ownParts[0], path: [...context, ownParts[0]], node: declaration }];
  }

  const indexed = [];
  for (const record of declarationRecords(declaration, module)) {
    const parts = [...context, record.name];
    rememberSymbol(module, parts, record);
    if (exported && context.length > 0) {
      exposeNamespaceMember(module, context, record.name, {
        kind: declarationKind(record.node),
        localPath: parts,
      });
    }
    indexed.push({ ...record, path: parts });
  }
  return indexed;
}

function augmentationModuleName(module, node) {
  if (node.global || node.kind === 'global') return 'global';
  if (node.id?.type === 'Literal' && typeof node.id.value === 'string') return node.id.value;
  return undefined;
}

function augmentationDeclarations(module) {
  const declarations = [];
  const visit = (node, moduleName, namespace = []) => {
    if (!node) return;
    if (node.type === 'TSModuleDeclaration') {
      const augmentation = augmentationModuleName(module, node);
      const nextModule = augmentation ?? moduleName;
      const nextNamespace = augmentation
        ? []
        : [...namespace, ...entityNameParts(node.id)];
      if (node.body?.type === 'TSModuleBlock') {
        for (const statement of node.body.body ?? []) {
          visit(
            statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement,
            nextModule,
            nextNamespace,
          );
        }
      } else {
        visit(node.body, nextModule, nextNamespace);
      }
      return;
    }
    if (!moduleName) return;
    for (const record of declarationRecords(node, module)) {
      declarations.push({
        moduleName,
        namespace,
        resolved: {
          module,
          records: [record],
          path: [`augmentation:${moduleName}`, ...namespace, record.name],
        },
      });
    }
  };
  module.body.forEach((statement) => visit(statement, undefined));
  return declarations;
}

export function nodePositionKey(node) {
  return node && Number.isInteger(node.start) && Number.isInteger(node.end)
    ? `${node.start}:${node.end}`
    : undefined;
}

export function leftmostEntityIdentifier(node) {
  if (!node) return undefined;
  if (node.type === 'Identifier') return node;
  if (node.type === 'TSQualifiedName') return leftmostEntityIdentifier(node.left);
  if (node.type === 'MemberExpression' && !node.computed) {
    return leftmostEntityIdentifier(node.object);
  }
  return undefined;
}

/** Record alpha-equivalent names for every TypeScript type binder. Names are keyed by AST
 * position, not by spelling, so a nested binder may shadow an outer binder without conflating the
 * two. The depth/index pair is deterministic across spelling-only edits. */
function collectTypeBinderNames(module) {
  const canonical = new Map();
  const resolveBinder = (scopes, name) => {
    for (let index = scopes.length - 1; index >= 0; index -= 1) {
      if (scopes[index].has(name)) return scopes[index].get(name);
    }
    return undefined;
  };
  const rememberReference = (entity, scopes) => {
    const identifier = leftmostEntityIdentifier(entity);
    const replacement = identifier && resolveBinder(scopes, identifier.name);
    const key = nodePositionKey(identifier);
    if (replacement && key) canonical.set(key, replacement);
  };
  const inferParameters = (node, output = []) => {
    if (!node || typeof node !== 'object') return output;
    if (node.type === 'TSInferType' && node.typeParameter) output.push(node.typeParameter);
    for (const [key, child] of Object.entries(node)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      if (Array.isArray(child)) child.forEach((item) => inferParameters(item, output));
      else inferParameters(child, output);
    }
    return output;
  };
  const binderScope = (parameters, depth) => {
    const scope = new Map();
    for (const [index, parameter] of parameters.entries()) {
      const name = propertyName(parameter.name, module);
      if (!name) continue;
      const replacement = `T${depth}_${index}`;
      scope.set(name, replacement);
      const key = nodePositionKey(parameter.name);
      if (key) canonical.set(key, replacement);
    }
    return scope;
  };
  const visit = (value, scopes = [], handledTypeParameters = false) => {
    if (!value || typeof value !== 'object') return;

    if (value.type === 'TSConditionalType') {
      visit(value.checkType, scopes);
      const parameters = inferParameters(value.extendsType);
      const scope = binderScope(parameters, scopes.length);
      visit(value.extendsType, [...scopes, scope]);
      visit(value.trueType, [...scopes, scope]);
      visit(value.falseType, scopes);
      return;
    }

    if (value.type === 'TSMappedType') {
      visit(value.constraint, scopes);
      const parameter = { name: value.key };
      const scope = binderScope([parameter], scopes.length);
      visit(value.nameType, [...scopes, scope]);
      visit(value.typeAnnotation, [...scopes, scope]);
      return;
    }

    let activeScopes = scopes;
    const parameters = handledTypeParameters ? [] : value.typeParameters?.params ?? [];
    if (parameters.length > 0) {
      const scope = binderScope(parameters, scopes.length);
      activeScopes = [...scopes, scope];
      for (const parameter of parameters) {
        visit(parameter.constraint, activeScopes);
        visit(parameter.default, activeScopes);
      }
    }

    if (value.type === 'TSTypeReference') rememberReference(value.typeName, activeScopes);
    else if (value.type === 'TSInterfaceHeritage' || value.type === 'TSClassImplements') {
      rememberReference(value.expression, activeScopes);
    } else if (value.type === 'ClassDeclaration') {
      rememberReference(value.superClass, activeScopes);
    }

    for (const [key, child] of Object.entries(value)) {
      if (key === 'type' || key === 'start' || key === 'end' || key === 'typeParameters') continue;
      if (Array.isArray(child)) child.forEach((item) => visit(item, activeScopes));
      else visit(child, activeScopes);
    }
  };
  module.body.forEach((statement) => visit(statement));
  return canonical;
}

function maskDeclarationComments(source, comments) {
  let output = '';
  let cursor = 0;
  for (const comment of comments) {
    output += source.slice(cursor, comment.start);
    // Preserve AST offsets and line breaks while removing prose from type/member text.
    // Parser ranges distinguish comments from slash-containing string and template literals.
    output += source.slice(comment.start, comment.end).replace(/[^\r\n\u2028\u2029]/g, ' ');
    cursor = comment.end;
  }
  return output + source.slice(cursor);
}

export function parseDeclarationModule(file, source, { publicGraph = false } = {}) {
  const parsed = parseSync(file, source, { lang: 'ts', sourceType: 'module' });
  if (parsed.errors.length > 0) {
    const details = parsed.errors.map((error) => error.message ?? String(error)).join('\n');
    throw new SyntaxError(`${file} could not be parsed:\n${details}`);
  }
  if (publicGraph) {
    const explicitlyUnsupported = parsed.program.body.find((statement) =>
      statement.type === 'TSNamespaceExportDeclaration'
        || statement.type === 'TSExportAssignment');
    if (explicitlyUnsupported) {
      throw new SyntaxError(
        `Unsupported public declaration form in ${file}: ${explicitlyUnsupported.type}.`,
      );
    }
    const isExternalModule = parsed.program.body.some((statement) =>
      statement.type === 'ImportDeclaration'
        || statement.type === 'ExportNamedDeclaration'
        || statement.type === 'ExportDefaultDeclaration'
        || statement.type === 'ExportAllDeclaration');
    const unsupportedGlobalScriptStatement = !isExternalModule
      && parsed.program.body.find((statement) =>
        statement.type !== 'EmptyStatement'
          && !(statement.type === 'TSModuleDeclaration'
            && statement.id?.type === 'Literal'
            && typeof statement.id.value === 'string'));
    if (unsupportedGlobalScriptStatement) {
      throw new SyntaxError(
        `Unsupported public declaration form in ${file}: global-script ${unsupportedGlobalScriptStatement.type}.`,
      );
    }
  }
  const module = {
    file,
    source: maskDeclarationComments(source, parsed.comments),
    body: parsed.program.body,
    declarations: new Map(),
    directExports: new Map(),
    exportStars: [],
    moduleReferences: [],
    externalReExports: [],
    imports: new Map(),
    canonicalTypeNames: new Map(),
    symbols: new Map(),
    namespaces: new Map(),
    binderNames: new Map(),
    resolveImportSource: undefined,
    resolveImportedTypeName: undefined,
    resolveImportTypeIdentity: undefined,
    augmentations: [],
  };

  for (const statement of module.body) {
    if (statement.type === 'ImportDeclaration') {
      module.moduleReferences.push(statement.source.value);
      for (const specifier of statement.specifiers ?? []) {
        const local = propertyName(specifier.local, module);
        if (!local) continue;
        const imported = specifier.type === 'ImportDefaultSpecifier'
          ? 'default'
          : specifier.type === 'ImportNamespaceSpecifier'
            ? '*'
            : propertyName(specifier.imported, module);
        module.imports.set(local, { imported, source: statement.source.value });
        if (imported) {
          module.canonicalTypeNames.set(local, imported === '*' ? '$namespace' : imported);
        }
      }
      continue;
    }

    if (statement.type === 'ExportNamedDeclaration' && statement.declaration) {
      const records = indexDeclaration(module, statement.declaration, [], true);
      for (const record of records) {
        module.directExports.set(record.name, {
          // Ambient value declarations can carry a type exportKind in the parser AST.
          // Their declaration still exposes a runtime value; explicit type-only specifiers
          // are handled separately below.
          kind: declarationKind(record.node),
          localPath: record.path,
          source: null,
        });
      }
    } else if (statement.type === 'ExportNamedDeclaration') {
      if (statement.source) module.moduleReferences.push(statement.source.value);
      for (const specifier of statement.specifiers ?? []) {
        const exported = propertyName(specifier.exported, module);
        const local = propertyName(specifier.local, module);
        if (!exported || !local) continue;
        module.directExports.set(exported, {
          local,
          source: statement.source?.value ?? null,
          kind:
            statement.exportKind === 'type' || specifier.exportKind === 'type'
              ? 'type'
              : 'value',
        });
        if (statement.source && !String(statement.source.value).startsWith('.')) {
          module.externalReExports.push({
            exported,
            imported: local,
            kind:
              statement.exportKind === 'type' || specifier.exportKind === 'type'
                ? 'type'
                : 'value',
            source: statement.source.value,
            mode: 'named',
          });
        }
      }
    } else if (statement.type === 'ExportDefaultDeclaration') {
      const declaration = statement.declaration;
      if (declaration?.type === 'Identifier') {
        module.directExports.set('default', {
          local: declaration.name,
          source: null,
          kind: 'value',
        });
      } else if (declaration) {
        const name = declarationName(declaration, module);
        if (name) {
          indexDeclaration(module, declaration);
          module.directExports.set('default', {
            localPath: [name],
            source: null,
            kind: declarationKind(declaration),
          });
        } else {
          const record = { node: declaration, name: 'default' };
          rememberSymbol(module, [ANONYMOUS_DEFAULT_SEGMENT], record);
          module.directExports.set('default', {
            localPath: [ANONYMOUS_DEFAULT_SEGMENT],
            source: null,
            kind: declarationKind(declaration),
          });
        }
      }
    } else if (statement.type === 'ExportAllDeclaration') {
      module.moduleReferences.push(statement.source.value);
      if (statement.exported) {
        const exported = propertyName(statement.exported, module);
        if (exported) {
          module.directExports.set(exported, {
            local: '*',
            source: statement.source.value,
            kind: statement.exportKind === 'type' ? 'type' : 'value',
            namespace: true,
          });
        }
        if (!String(statement.source.value).startsWith('.')) {
          module.externalReExports.push({
            exported: propertyName(statement.exported, module),
            imported: '*',
            kind: statement.exportKind === 'type' ? 'type' : 'value',
            source: statement.source.value,
            mode: 'namespace',
          });
        }
      } else {
        module.exportStars.push({
          source: statement.source.value,
          kind: statement.exportKind === 'type' ? 'type' : 'value',
        });
        if (!String(statement.source.value).startsWith('.')) {
          module.externalReExports.push({
            exported: '*',
            imported: '*',
            kind: statement.exportKind === 'type' ? 'type' : 'value',
            source: statement.source.value,
            mode: 'star',
          });
        }
      }
    } else {
      indexDeclaration(module, statement);
    }
  }
  module.binderNames = collectTypeBinderNames(module);
  module.augmentations = augmentationDeclarations(module);
  return module;
}

export function entityNameParts(node) {
  if (!node) return [];
  if (node.type === 'Identifier') return [node.name];
  if (node.type === 'TSQualifiedName') {
    return [...entityNameParts(node.left), ...entityNameParts(node.right)];
  }
  if (node.type === 'MemberExpression' && !node.computed) {
    return [...entityNameParts(node.object), ...entityNameParts(node.property)];
  }
  return [];
}
