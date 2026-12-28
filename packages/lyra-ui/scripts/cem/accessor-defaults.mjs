import { posix as posixPath } from 'node:path';
import { normalizeSourcePath } from './manifest-sort.mjs';

// Resolve backing fields and @default tags by declaring class before linking accessors.
const SIMPLE_DEFAULT =
  /^(?:'[^'\n]*'|"[^"\n]*"|-?\d+(?:\.\d+)?|true|false|null|undefined|Infinity|\[\])$/u;

const classKey = (path, name) => `${normalizeSourcePath(path)}#${name}`;
const ownerKey = (module, declaration, member) =>
  member.inheritedFrom
    ? classKey(member.inheritedFrom.module ?? module.path, member.inheritedFrom.name)
    : classKey(module.path, declaration.name);

function resolveImportPath(fromModulePath, specifier) {
  if (!specifier || !specifier.startsWith('.')) return undefined;
  const fromDir = posixPath.dirname(normalizeSourcePath(fromModulePath));
  return normalizeSourcePath(posixPath.normalize(posixPath.join(fromDir, specifier)));
}

export function accessorBackingDefaultsPlugins() {
  const defaultsByClass = new Map();
  const accessorsByClass = new Map();
  const fieldsByClass = new Map();
  const delegatedLookups = [];
  const unwrap = (ts, expression) => {
    let current = expression;
    while (
      current &&
      (ts.isAsExpression(current) ||
        ts.isParenthesizedExpression(current) ||
        ts.isNonNullExpression(current) ||
        (ts.isSatisfiesExpression?.(current) ?? false))
    )
      current = current.expression;
    return current;
  };
  const isPropertyDecorated = (ts, member) =>
    (ts.getDecorators?.(member) ?? member.decorators ?? []).some((decorator) => {
      const call = decorator.expression;
      return ts.isCallExpression(call) && call.expression.getText() === 'property';
    });
  const derive = {
    name: 'lr-accessor-backing-defaults',
    analyzePhase({ ts, node, moduleDoc }) {
      if (!ts.isClassDeclaration(node) || !node.name) return;
      const key = classKey(moduleDoc.path, node.name.text);
      // Same-file literal constants resolve here; an imported constant needs an `@default` tag.
      const constants = new Map();
      const imports = new Map();
      for (const statement of node.getSourceFile().statements) {
        if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
          const targetPath = resolveImportPath(moduleDoc.path, statement.moduleSpecifier.text);
          const named = statement.importClause?.namedBindings;
          if (targetPath && named && ts.isNamedImports(named)) {
            for (const element of named.elements) {
              imports.set(element.name.text, {
                path: targetPath,
                exported: (element.propertyName ?? element.name).text,
              });
            }
          }
          continue;
        }
        if (!ts.isVariableStatement(statement)) continue;
        for (const variable of statement.declarationList.declarations) {
          if (ts.isIdentifier(variable.name) && variable.initializer) {
            constants.set(variable.name.text, unwrap(ts, variable.initializer).getText().trim());
          }
        }
      }
      const fields = new Map();
      const delegates = new Map();
      for (const member of node.members) {
        if (!ts.isPropertyDeclaration(member)) continue;
        const fieldName = member.name.getText();
        const init = member.initializer ? unwrap(ts, member.initializer) : undefined;
        if (init && ts.isNewExpression(init) && ts.isIdentifier(init.expression)) {
          const ctorName = init.expression.text;
          const imported = imports.get(ctorName);
          delegates.set(
            fieldName,
            imported ? classKey(imported.path, imported.exported) : classKey(moduleDoc.path, ctorName),
          );
        }
        const text = init ? init.getText().trim() : undefined;
        fields.set(fieldName, text !== undefined && constants.has(text) ? constants.get(text) : text);
      }
      if (fields.size > 0) fieldsByClass.set(key, fields);
      const defaults = new Map();
      const accessors = new Set();
      const uninitialized = new Set();
      for (const member of node.members) {
        if (!ts.isGetAccessorDeclaration(member) || !isPropertyDecorated(ts, member)) continue;
        const name = member.name.getText();
        accessors.add(name);
        const tagged = ts
          .getJSDocTags(member)
          .find((tag) => tag.tagName.text === 'default');
        const taggedText = typeof tagged?.comment === 'string' ? tagged.comment.trim() : undefined;
        if (taggedText) {
          defaults.set(name, taggedText.replace(/^`(.*)`$/u, '$1'));
          continue;
        }
        const statements = member.body?.statements ?? [];
        if (statements.length !== 1 || !ts.isReturnStatement(statements[0])) continue;
        const returned = unwrap(ts, statements[0].expression);
        if (!returned || !ts.isPropertyAccessExpression(returned)) continue;
        if (returned.expression.kind === ts.SyntaxKind.ThisKeyword) {
          const backing = returned.name.getText();
          if (!fields.has(backing)) continue;
          const initializer = fields.get(backing);
          // An uninitialized backing field is the accessor form of an optional `@property` field:
          // it has no default, exactly like its plain-field siblings.
          if (initializer === undefined) uninitialized.add(name);
          else if (SIMPLE_DEFAULT.test(initializer)) defaults.set(name, initializer);
        } else if (
          ts.isPropertyAccessExpression(returned.expression) &&
          returned.expression.expression.kind === ts.SyntaxKind.ThisKeyword
        ) {
          const delegateField = returned.expression.name.getText();
          const targetClassKey = delegates.get(delegateField);
          if (targetClassKey) {
            delegatedLookups.push({
              owner: key,
              accessor: name,
              targetClassKey,
              targetField: returned.name.getText(),
            });
          }
        }
      }
      if (defaults.size > 0) defaultsByClass.set(key, defaults);
      for (const name of uninitialized) accessors.delete(name);
      if (accessors.size > 0) accessorsByClass.set(key, accessors);
    },
    packageLinkPhase({ customElementsManifest }) {
      for (const { owner, accessor, targetClassKey, targetField } of delegatedLookups) {
        const targetFields = fieldsByClass.get(targetClassKey);
        if (!targetFields?.has(targetField)) continue;
        const initializer = targetFields.get(targetField);
        if (initializer === undefined) {
          accessorsByClass.get(owner)?.delete(accessor);
        } else if (SIMPLE_DEFAULT.test(initializer)) {
          let ownerDefaults = defaultsByClass.get(owner);
          if (!ownerDefaults) {
            ownerDefaults = new Map();
            defaultsByClass.set(owner, ownerDefaults);
          }
          if (!ownerDefaults.has(accessor)) ownerDefaults.set(accessor, initializer);
        }
      }
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          for (const member of declaration.members ?? []) {
            if (member.kind !== 'field' || member.default !== undefined) continue;
            const value = defaultsByClass.get(ownerKey(module, declaration, member))?.get(member.name);
            if (value === undefined) continue;
            member.default = value;
            const attribute = (declaration.attributes ?? []).find(
              (candidate) =>
                candidate.fieldName === member.name ||
                (member.attribute !== undefined && candidate.name === member.attribute)
            );
            if (attribute && attribute.default === undefined) attribute.default = value;
          }
        }
      }
    },
  };
  const gate = {
    name: 'lr-accessor-default-gate',
    packageLinkPhase({ customElementsManifest }) {
      assertAccessorDefaults(customElementsManifest, accessorsByClass);
    },
  };
  return { derive, gate };
}

/** Each attribute-backed accessor needs a simple backing-field initializer or a JSDoc @default, and
 * each `defaultValue` needs a default. */
export function assertAccessorDefaults(customElementsManifest, accessorsByClass) {
  const missing = [];
  for (const module of customElementsManifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.tagName) continue;
      // The form mixin's string default does not fit every value type: such a control names its own.
      const reset = (declaration.members ?? []).find(
        (candidate) => candidate.kind === 'field' && candidate.name === 'defaultValue'
      );
      if (reset && reset.default === undefined) missing.push(`${declaration.tagName}.defaultValue`);
      for (const attribute of declaration.attributes ?? []) {
        const member = (declaration.members ?? []).find(
          (candidate) => candidate.kind === 'field' && candidate.name === attribute.fieldName
        );
        if (!member || member.privacy === 'private' || member.privacy === 'protected') continue;
        if (!accessorsByClass.get(ownerKey(module, declaration, member))?.has(member.name)) continue;
        if (member.default === undefined && attribute.default === undefined) {
          missing.push(`${declaration.tagName}.${member.name}`);
        }
      }
    }
  }
  if (missing.length > 0) {
    throw new Error(
      'attribute-backed accessors without a manifest default (add a backing-field initializer, ' +
        `a JSDoc @default tag or an ACCESSOR_RUNTIME_CONTRACTS entry): ${[...new Set(missing)].sort().join(', ')}`
    );
  }
}

export function emptyNamedReexportsPlugin() {
  const exportCounts = new WeakMap();
  return {
    name: 'lr-empty-named-reexports',
    analyzePhase({ ts, node, moduleDoc }) {
      const previousCount = exportCounts.get(moduleDoc) ?? 0;
      // The analyzer treats an empty named clause as a wildcard. Remove only
      // the entry appended for this node; an ignored clause appends nothing.
      if (
        ts.isExportDeclaration(node) && node.moduleSpecifier &&
        node.exportClause && ts.isNamedExports(node.exportClause) &&
        node.exportClause.elements.length === 0 &&
        moduleDoc.exports.length === previousCount + 1
      ) {
        const entry = moduleDoc.exports.at(-1);
        if (entry.kind === 'js' && entry.name === '*' && entry.declaration?.name === '*') {
          moduleDoc.exports.pop();
        }
      }
      exportCounts.set(moduleDoc, moduleDoc.exports.length);
    },
  };
}
