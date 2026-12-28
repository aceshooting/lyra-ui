// The Custom Elements Manifest records one type for an accessor, and the analyzer takes it from the
// getter. These helpers ask the TypeScript checker for the type that an assignment accepts.
import path from 'node:path';
import { ts } from '@custom-elements-manifest/analyzer';
import { compareCodeUnits } from './compare-code-units.mjs';

/** Checks `source` as a module of `src/` that exists only in memory. */
function checkVirtualModule(packageDir, source) {
  const file = path.join(packageDir, 'src', '__accessor-probe.ts');
  const { config } = ts.readConfigFile(path.join(packageDir, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, packageDir);
  // An optional property and an accepted `undefined` stay two different things.
  Object.assign(options, { noEmit: true, declaration: false, declarationMap: false, exactOptionalPropertyTypes: true });
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile } = host;
  host.fileExists = (name) => name === file || fileExists(name);
  host.getSourceFile = (name, ...rest) =>
    name === file ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2022, true) : getSourceFile(name, ...rest);
  const program = ts.createProgram([file], options, host);
  const probe = program.getSourceFile(file);
  const unresolved = program.getSemanticDiagnostics(probe).filter(({ code }) => code === 2305 || code === 2307 || code === 2339);
  if (unresolved.length > 0) {
    throw new Error(`accessor probe does not resolve: ${ts.flattenDiagnosticMessageText(unresolved[0].messageText, ' ')}`);
  }
  const classNames = new Map(probe.statements.filter(ts.isImportDeclaration)
    .flatMap(({ importClause }) => importClause.namedBindings.elements.map(({ name }) => [name.text, name])));
  return { checker: program.getTypeChecker(), blocks: probe.statements.filter(ts.isBlock), classNames };
}

const property = (name) => `[${JSON.stringify(name)}]`;
const expressionType = (checker, statement) => checker.getTypeAtLocation(statement.expression);
/** The left side of an assignment has the write type of the property. */
const assignedType = (checker, statement) => checker.getTypeAtLocation(statement.expression.left);

/**
 * Text of a type, with the imports it needs in place of absolute `import("...")` references. A type
 * that the module of the element exports is imported from there.
 */
function printType(checker, type, packageDir, element, ownExports) {
  const imports = [];
  const text = checker
    .typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType |
      ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType)
    .replaceAll(/import\(["']([^"']+)["']\)\.([A-Za-z_$][\w$]*)/g, (_, module, name) => {
      if (ownExports.has(name)) {
        imports.push({ name, specifier: element.specifier });
        return name;
      }
      const relative = path.relative(path.join(packageDir, 'src'), module).replaceAll('\\', '/');
      if (relative.startsWith('..')) throw new Error(`setter type ${name} is declared outside src/`);
      imports.push({ name, specifier: `./${relative.replace(/\.ts$/, '')}.js` });
      return name;
    });
  return { text, imports };
}

/**
 * For each property whose setter accepts more than its getter returns: the accepted types that the
 * getter type lacks, as `Map<tagName, Map<propertyName, { types, imports, coversRead }>>`. `coversRead`
 * says that `string` or `number` among them already contains the getter type, such as a union of strings.
 */
export function setterWriteTypes(elements, packageDir) {
  const rows = elements.flatMap((element) => element.propertyNames.map((name) => ({ element, name })));
  const source = [
    ...elements.map(({ className, specifier }) => `import type { ${className} } from '${specifier}';`),
    'declare function value<T>(): T;',
    ...rows.map(({ element: { className }, name }) =>
      `{ const element = value<${className}>(); element${property(name)}; element${property(name)} = null!; }`),
  ].join('\n');
  const { checker, blocks, classNames } = checkVirtualModule(packageDir, source);
  const exportsOf = ({ className }) => {
    const [declaration] = checker.getTypeAtLocation(classNames.get(className)).symbol.declarations;
    const module = checker.getSymbolAtLocation(declaration.getSourceFile());
    return new Set(checker.getExportsOfModule(module).map(({ name }) => name));
  };
  const result = new Map();
  rows.forEach(({ element, name }, index) => {
    const [, read, write] = blocks[index].statements;
    const readType = expressionType(checker, read);
    const writeType = assignedType(checker, write);
    const added = (writeType.isUnion() ? writeType.types : [writeType])
      .filter((type) => !checker.isTypeAssignableTo(type, readType));
    if (added.length === 0) return;
    if (!checker.isTypeAssignableTo(readType, writeType)) {
      throw new Error(`${element.tagName}.${name}: the setter does not accept what the getter returns`);
    }
    const printed = added.map((type) => printType(checker, type, packageDir, element, exportsOf(element)));
    let types = [...new Set(printed.map(({ text }) => text))].sort(compareCodeUnits);
    // The checker holds `boolean` as two literal types.
    if (types.includes('true') && types.includes('false')) {
      types = ['boolean', ...types.filter((text) => text !== 'true' && text !== 'false')];
    }
    if (!result.has(element.tagName)) result.set(element.tagName, new Map());
    result.get(element.tagName).set(name, {
      types,
      imports: printed.flatMap(({ imports }) => imports),
      coversRead: added.some((type) => (type.flags & (ts.TypeFlags.String | ts.TypeFlags.Number)) !== 0 && checker.isTypeAssignableTo(readType, type)),
    });
  });
  return result;
}

/** Names each `tag.property` whose setter accepts a value that the generated framework props reject. */
export function rejectedFrameworkWrites(elements, packageDir) {
  const rows = elements.flatMap(({ tagName, propertyNames }) => propertyNames.map((name) => ({ tagName, name })));
  const source = [
    "import type { LyraComponentTypeMap } from './framework-types.js';",
    'declare function value<T>(): T;',
    // The adapters intersect both parts, so an attribute with the name of a property narrows it.
    "type Props<Tag extends keyof LyraComponentTypeMap> = Required<LyraComponentTypeMap[Tag]['properties'] & LyraComponentTypeMap[Tag]['attributeAliases']>;",
    ...rows.map(({ tagName, name }) =>
      `{ const element = value<LyraComponentTypeMap['${tagName}']['element']>(); value<Props<'${tagName}'>>()${property(name)}; element${property(name)} = null!; }`),
  ].join('\n');
  const { checker, blocks } = checkVirtualModule(packageDir, source);
  return rows.filter((_, index) => {
    const [, prop, write] = blocks[index].statements;
    return !checker.isTypeAssignableTo(assignedType(checker, write), expressionType(checker, prop));
  }).map(({ tagName, name }) => `${tagName}.${name}`);
}
