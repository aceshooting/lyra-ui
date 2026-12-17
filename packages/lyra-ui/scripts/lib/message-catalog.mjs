import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseProgram } from './ast.mjs';
import { memberName, unwrapExpression } from './class-members.mjs';

export function propertyName(property) {
  return property.computed ? undefined : memberName(property);
}

export function literalString(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? node.quasis[0]?.value.raw;
  }
  return undefined;
}

/**
 * Reads one message-map object literal into `[key, string | Record<category, string>][]`, in
 * source order. Anything that is not a plain string or a flat object of plain strings is reported
 * rather than silently skipped -- a computed or interpolated message would defeat every check
 * below.
 */
export function messageEntries(objectExpression, file, errors) {
  const entries = [];
  for (const property of objectExpression.properties) {
    const key = propertyName(property);
    if (key === undefined || key === '__proto__') {
      errors.push(`${file}: a message entry is computed or spread; every entry must be a literal key`);
      continue;
    }
    const text = literalString(property.value);
    if (text !== undefined) {
      entries.push([key, text]);
      continue;
    }
    if (property.value.type === 'ObjectExpression') {
      const variants = {};
      let ok = true;
      for (const variant of property.value.properties) {
        const category = propertyName(variant);
        const variantText = literalString(variant.value);
        if (category === undefined || variantText === undefined) {
          errors.push(`${file}: "${key}" has a plural variant that is not a literal category: string pair`);
          ok = false;
          continue;
        }
        if (category === '__proto__' || Object.hasOwn(variants, category)) {
          errors.push(`${file}: "${key}" has a duplicate or invalid plural category ${category}`);
          ok = false;
          continue;
        }
        variants[category] = variantText;
      }
      if (ok) entries.push([key, variants]);
      continue;
    }
    errors.push(`${file}: "${key}" is neither a string literal nor a plural-category object`);
  }
  return entries;
}

/** Only a direct declaration can supply a catalog. A local of the same name in another scope
 *  must never replace a missing table. The full English catalog is built in a pure initializer. */
export function namedObjectLiteral(program, name, allowWrapped = false) {
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
    const binding = declaration.declarations.find(item => item.id?.name === name);
    if (!binding) continue;
    let value = allowWrapped ? unwrapExpression(binding.init) : binding.init;
    if (allowWrapped && value?.type === 'CallExpression' && value.callee.type === 'MemberExpression' &&
        !value.callee.computed && value.callee.object.name === 'Object' &&
        value.callee.property.name === 'freeze' && value.arguments.length === 1) {
      value = unwrapExpression(value.arguments[0]);
    }
    if (value?.type === 'ObjectExpression') return value;
  }
}

/** Resolve one named value import, never execute a module or follow arbitrary paths. */
function importedTables(program, file, snapshots) {
  const tables = new Map();
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    const match = /^\.\/default-strings\/([a-z][a-z-]*\.messages)\.js$/u.exec(statement.source.value);
    if (!match) continue;
    const target = join(dirname(file), 'default-strings', `${match[1]}.ts`);
    const source = readFileSync(target, 'utf8');
    snapshots?.set(target, source);
    const exports = parseProgram(target, source).body.filter(node => node.type === 'ExportNamedDeclaration');
    for (const specifier of statement.specifiers) {
      if (specifier.type !== 'ImportSpecifier' || specifier.importKind === 'type') continue;
      const name = specifier.imported.name;
      const table = namedObjectLiteral({ body: exports }, name, true);
      if (!table) throw new Error(`${target} does not export ${name} as an object literal`);
      tables.set(specifier.local.name, { source, table });
    }
  }
  return tables;
}

/** Preserve the spelling of every value for slice generation and its decoded text for review.
 *  Only DEFAULT_STRINGS may spread named imports. Leaf tables must contain plain messages. */
export function readMessageCatalog(source, file, name, {
  program = parseProgram(file, source), snapshots, plain = false, identifiers = true,
} = {}) {
  const english = !plain && name === 'DEFAULT_STRINGS';
  const initializer = english && program.body.find(node =>
    node.type === 'FunctionDeclaration' && node.id?.name === 'freezeDefaultStrings');
  const object = namedObjectLiteral(program, name, !plain) ?? (initializer && namedObjectLiteral(initializer.body, name));
  if (!object) throw new Error(`${file} does not declare ${name} as an object literal`);
  const tables = english ? importedTables(program, file, snapshots) : new Map();
  const raw = new Map();
  const properties = [];
  const append = (property, text) => {
    const key = propertyName(property);
    if (!key) throw new Error(`${file}: ${name} contains a computed or spread key`);
    if (identifiers && !/^[$A-Z_a-z][$\w]*$/.test(key))
      throw new Error(`${file}: default-string key ${JSON.stringify(key)} is not an identifier`);
    if (raw.has(key)) throw new Error(`${file}: duplicate ${name} key ${key}`);
    raw.set(key, text.slice(property.value.start, property.value.end));
    properties.push(property);
  };
  for (const property of object.properties) {
    if (property.type !== 'SpreadElement') {
      append(property, source);
      continue;
    }
    const local = property.argument.type === 'Identifier' && property.argument.name;
    const imported = tables.get(local);
    if (!imported) throw new Error(`${file}: invalid ${name} spread ${local || source.slice(property.start, property.end)}`);
    for (const member of imported.table.properties) append(member, imported.source);
  }
  const errors = [];
  const entries = messageEntries({ properties }, file, errors);
  if (errors.length) throw new Error(errors.join('\n'));
  return { entries, raw };
}

export function defaultStringKeys(source, file = 'localization.ts') {
  return new Set(readMessageCatalog(source, file, 'DEFAULT_STRINGS', { identifiers: false }).raw.keys());
}

export function catalogEntries(source, file = 'localization.ts', name = 'DEFAULT_STRINGS') {
  return readMessageCatalog(source, file, name).raw;
}

export function readEnglishDefaults(packageDir, snapshots) {
  const file = join(packageDir, 'src/internal/localization.ts');
  const source = readFileSync(file, 'utf8');
  snapshots?.set(file, source);
  return readMessageCatalog(source, file, 'DEFAULT_STRINGS', { snapshots });
}
