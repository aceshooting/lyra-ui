import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProgram } from './lib/ast.mjs';

export const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const EVENT_NAME_RE = /^(?:lr-[a-z0-9]+(?:-[a-z0-9]+)*|beforeinput|input|change|focus|blur|ended|error|load|loadedmetadata|pause|play|request|timeupdate|volumechange)$/;
export const RUNTIME_EVENT_MIXINS = new Set([
  'CheckedFormAssociated',
  'DocumentAnchorTarget',
  'DocumentAnchorTargetBase',
  'FormAssociated',
  'TextViewerTarget',
]);

export function resolveImportFile(fromFile, specifier) {
  if (!specifier.startsWith('.')) return undefined;
  const base = path.resolve(path.dirname(fromFile), specifier.replace(/\.[cm]?[jt]s$/, ''));
  return [`${base}.ts`, path.join(base, 'index.ts')].find((candidate) => existsSync(candidate));
}

export function propertyName(node) {
  if (!node) return undefined;
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  return undefined;
}

export function unwrapExpression(node) {
  let current = node;
  while (
    current &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'ChainExpression' ||
      current.type === 'ParenthesizedExpression')
  ) {
    current = current.expression;
  }
  return current;
}

export function unwrapDeclaration(statement) {
  return statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
    ? statement.declaration
    : statement;
}

function parseModule(file) {
  const source = readFileSync(file, 'utf8');
  const program = parseProgram(file, source);

  const imports = new Map();
  const reexports = new Map();
  const interfaces = new Map();
  const classes = new Map();
  const mixinAliases = new Map();
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      const target = resolveImportFile(file, statement.source.value);
      if (!target) continue;
      for (const specifier of statement.specifiers) {
        if (specifier.type !== 'ImportSpecifier') continue;
        imports.set(specifier.local.name, {
          imported: propertyName(specifier.imported),
          file: target,
        });
      }
      continue;
    }

    if (statement.type === 'ExportNamedDeclaration' && statement.source) {
      const target = resolveImportFile(file, statement.source.value);
      if (target) {
        for (const specifier of statement.specifiers) {
          if (specifier.type !== 'ExportSpecifier') continue;
          reexports.set(propertyName(specifier.exported), {
            imported: propertyName(specifier.local),
            file: target,
          });
        }
      }
    }

    const declaration = unwrapDeclaration(statement);
    if (declaration?.type === 'TSInterfaceDeclaration') {
      interfaces.set(declaration.id.name, declaration);
    } else if (declaration?.type === 'ClassDeclaration' && declaration.id) {
      classes.set(declaration.id.name, declaration);
    } else if (declaration?.type === 'VariableDeclaration') {
      for (const variable of declaration.declarations ?? []) {
        const initializer = unwrapExpression(variable.init);
        if (
          variable.id?.type === 'Identifier' &&
          initializer?.type === 'CallExpression' &&
          initializer.callee?.type === 'Identifier' &&
          RUNTIME_EVENT_MIXINS.has(initializer.callee.name)
        ) {
          mixinAliases.set(variable.id.name, initializer.callee.name);
        }
      }
    }
  }
  return { file, source, program, imports, reexports, interfaces, classes, mixinAliases };
}

export function moduleGraph(root = packageDir) {
  const cache = new Map();
  return {
    root,
    runtimeMixins: new Map(),
    get(file) {
      const absolute = path.resolve(file);
      if (!cache.has(absolute)) cache.set(absolute, parseModule(absolute));
      return cache.get(absolute);
    },
  };
}

export function resolveNamedDeclaration(graph, module, localName, collection) {
  const local = module[collection].get(localName);
  if (local) return { module, declaration: local, name: localName };
  let imported = module.imports.get(localName);
  const seen = new Set();
  while (imported?.file && imported.imported) {
    const key = `${imported.file}#${imported.imported}`;
    if (seen.has(key)) return undefined;
    seen.add(key);
    const target = graph.get(imported.file);
    const declaration = target[collection].get(imported.imported);
    if (declaration) return { module: target, declaration, name: imported.imported };
    imported = target.reexports.get(imported.imported);
  }
  return undefined;
}

/** `FormAssociated(Base, valueAdapter, omitted?)`: the extra arguments only shape the form value. */
function isFormAdapterCall(module, call) {
  const name = module.imports.get(call.callee.name)?.imported ?? call.callee.name;
  const [, adapter, omitted] = call.arguments;
  return name === 'FormAssociated' && call.arguments.length <= 3 && adapter?.type === 'Identifier' &&
    (omitted === undefined || omitted.type === 'ArrayExpression');
}

export function resolveBaseClass(graph, module, classDeclaration) {
  let base = classDeclaration.superClass;
  if (
    base?.type === 'CallExpression' &&
    base.callee.type === 'Identifier' &&
    RUNTIME_EVENT_MIXINS.has(module.imports.get(base.callee.name)?.imported ?? base.callee.name) &&
    base.arguments[0]?.type === 'Identifier' &&
    (base.arguments.length === 1 || isFormAdapterCall(module, base))
  ) {
    base = base.arguments[0];
  }
  if (base?.type !== 'Identifier') return undefined;
  return resolveNamedDeclaration(
    graph,
    module,
    base.name,
    'classes',
  );
}
