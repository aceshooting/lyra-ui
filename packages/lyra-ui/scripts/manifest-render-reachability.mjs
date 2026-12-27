import path from "node:path";
import { parseSync } from "oxc-parser";
import { visitAst } from "./lib/ast.mjs";
import { maskTemplateHtmlComments } from "./html-comments.mjs";
import { stripJsComments } from "./lib/source-text.mjs";

/** The source with its script comments and its templates' HTML comments blanked. */
export function renderedSource(source) {
  return maskTemplateHtmlComments(stripJsComments(source));
}

/**
 * Every literal `part` attribute value in comment-free source. `[part="x"]` is a selector into
 * another element, and `data-part` is another attribute; neither renders a part.
 */
export function staticPartValues(source) {
  return [...source.matchAll(/(?<![\w.[-])part=(?:"([^"]*)"|'([^']*)'|([\w-]+)(?=[\s>/]))/g)]
    .map((match) => match[1] ?? match[2] ?? match[3]);
}

function moduleReferences(program) {
  const calls = new Set();
  const controllers = new Set();
  const superclasses = new Set();
  const dynamicImports = new Set();
  const classes = [];
  visitAst(program, node => {
    if (node.type === "CallExpression" && node.callee.type === "Identifier") calls.add(node.callee.name);
    if (node.type === "NewExpression" && node.callee.type === "Identifier" &&
      node.arguments[0]?.type === "ThisExpression") controllers.add(node.callee.name);
    if (node.type === "ImportExpression" && typeof node.source.value === "string") dynamicImports.add(node.source.value);
    if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
      classes.push(node);
      visitAst(node.superClass, part => {
        if (part.type === "Identifier") superclasses.add(part.name);
      });
    }
  });
  return { calls, controllers, superclasses, dynamicImports, classes };
}

function resolveSibling(currentPath, specifier, sources) {
  if (!specifier.startsWith(".")) return undefined;
  const directory = path.posix.dirname(currentPath);
  const candidate = path.posix.normalize(
    path.posix.join(directory, specifier.replace(/\.js$/, ".ts"))
  );
  if (sources.has(candidate)) return candidate;
  const indexCandidate = path.posix.join(
    candidate.replace(/\.ts$/, ""),
    "index.ts"
  );
  return sources.has(indexCandidate) ? indexCandidate : undefined;
}

function lexicalNodes(node, predicate, matches = []) {
  if (!node || typeof node !== "object") return matches;
  if (predicate(node)) matches.push(node);
  if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression", "ClassDeclaration", "ClassExpression"].includes(node.type)) return matches;
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent") continue;
    if (Array.isArray(value)) for (const child of value) lexicalNodes(child, predicate, matches);
    else if (value && typeof value === "object") lexicalNodes(value, predicate, matches);
  }
  return matches;
}

/** Whether any node matches, nested functions and classes included. */
function someNode(node, predicate) {
  if (!node || typeof node !== "object") return false;
  if (typeof node.type === "string" && predicate(node)) return true;
  return Object.entries(node).some(([key, value]) => key !== "parent" &&
    (Array.isArray(value) ? value.some(child => someNode(child, predicate)) : someNode(value, predicate)));
}

function patternNames(pattern, names) {
  if (!pattern) return names;
  if (pattern.type === "Identifier") names.add(pattern.name);
  else if (pattern.type === "RestElement") patternNames(pattern.argument, names);
  else if (pattern.type === "AssignmentPattern") patternNames(pattern.left, names);
  else if (pattern.type === "ArrayPattern") for (const item of pattern.elements) patternNames(item, names);
  else if (pattern.type === "ObjectPattern") {
    for (const item of pattern.properties) patternNames(item.type === "RestElement" ? item.argument : item.value, names);
  }
  return names;
}

const boundNameCache = new WeakMap();
// A declaration or reassignment prevents us from tracing an imported value through this scope.
function boundNames(body) {
  if (!body || typeof body !== "object") return new Set();
  let names = boundNameCache.get(body);
  if (names) return names;
  names = new Set();
  for (const node of lexicalNodes(body, () => true)) {
    if (node.type === "VariableDeclarator") patternNames(node.id, names);
    else if (["FunctionDeclaration", "ClassDeclaration"].includes(node.type) && node.id?.name) names.add(node.id.name);
    else if (node.type === "CatchClause") patternNames(node.param, names);
    else if (node.type === "AssignmentExpression") patternNames(node.left, names);
    else if (node.type === "UpdateExpression") patternNames(node.argument, names);
  }
  boundNameCache.set(body, names);
  return names;
}

const moduleReferenceCache = new WeakMap();
// A single walk resolves module calls and table references against enclosing bindings.
function unshadowedReferences(program) {
  const cached = moduleReferenceCache.get(program);
  if (cached) return cached;
  const calls = new Set();
  const tables = new WeakSet();
  const visit = (node, shadowed) => {
    if (!node || typeof node !== "object") return;
    let scope;
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) {
      scope = new Set(boundNames(node.body));
      if (node.id?.name) scope.add(node.id.name);
      for (const parameter of node.params) patternNames(parameter, scope);
    }
    if (["BlockStatement", "SwitchStatement"].includes(node.type)) scope = boundNames(node);
    if (node.type === "CatchClause") scope = patternNames(node.param, new Set());
    if (["ForStatement", "ForInStatement", "ForOfStatement"].includes(node.type)) scope = boundNames(node.init ?? node.left);
    const inner = scope && scope.size > 0 ? [...shadowed, scope] : shadowed;
    if (node.type === "CallExpression" && node.callee?.type === "Identifier" &&
      !inner.some(names => names.has(node.callee.name))) calls.add(node.callee.name);
    if (node.type === "ForOfStatement" && node.right.type === "Identifier" &&
      !inner.some(names => names.has(node.right.name))) tables.add(node.right);
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent") continue;
      if (Array.isArray(value)) for (const child of value) visit(child, inner);
      else if (value && typeof value === "object") visit(value, inner);
    }
  };
  visit(program, []);
  const references = { calls, tables };
  moduleReferenceCache.set(program, references);
  return references;
}

const TEMPLATE_TAG_RE = /^(?:html|staticHtml|svg|mathml)$/;
const RENDER_HELPER_RE = /^(?:render|create[A-Za-z0-9_$]*Template)/i;
const RENDER_METHOD_RE = /^render[A-Z]/;
// A collaborator may simply call its one template method `render`; its receiver is already resolved.
const COLLABORATOR_RENDER_METHOD_RE = /^render(?:[A-Z]|$)/;
const CUSTOM_ELEMENT_BASES = new Set(["LyraElement", "LitElement", "HTMLElement"]);

function unwrapExpr(node) {
  let current = node;
  while (
    current &&
    (current.type === "ParenthesizedExpression" ||
      current.type === "TSAsExpression" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "TSNonNullExpression" ||
      current.type === "ChainExpression")
  ) {
    current = current.expression;
  }
  return current;
}

function isTemplateTagNode(node) {
  return (
    node.type === "TaggedTemplateExpression" &&
    node.tag?.type === "Identifier" &&
    TEMPLATE_TAG_RE.test(node.tag.name)
  );
}

function lexicalUnshadowedDirectCalls(body, initialShadowed) {
  const called = new Set();
  const visit = (node, shadowed) => {
    if (!node || typeof node !== "object") return;
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression", "ClassDeclaration", "ClassExpression"].includes(node.type)) {
      return;
    }
    let scope;
    if (["BlockStatement", "SwitchStatement"].includes(node.type)) scope = boundNames(node);
    else if (node.type === "CatchClause") scope = patternNames(node.param, new Set());
    else if (["ForStatement", "ForInStatement", "ForOfStatement"].includes(node.type)) {
      scope = boundNames(node.init ?? node.left);
    }
    const inner = scope && scope.size > 0 ? [...shadowed, scope] : shadowed;
    if (
      node.type === "CallExpression" &&
      node.callee?.type === "Identifier" &&
      !inner.some((names) => names.has(node.callee.name))
    ) {
      called.add(node.callee.name);
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent") continue;
      if (Array.isArray(value)) for (const child of value) visit(child, inner);
      else if (value && typeof value === "object") visit(value, inner);
    }
  };
  visit(body, initialShadowed.size > 0 ? [initialShadowed] : []);
  return called;
}

function collectTopLevelFunctions(program) {
  const topLevel = new Map();
  const exported = new Map();
  const register = (name, fn, isExported) => {
    if (!name || !fn) return;
    topLevel.set(name, fn);
    if (isExported) {
      const list = exported.get(name) ?? [];
      list.push(fn);
      exported.set(name, list);
    }
  };
  const registerDecl = (decl, isExported) => {
    if (decl?.type === "FunctionDeclaration" && decl.id?.name) {
      register(decl.id.name, decl, isExported);
    } else if (decl?.type === "VariableDeclaration") {
      for (const item of decl.declarations) {
        if (item.id?.type !== "Identifier") continue;
        const init = unwrapExpr(item.init);
        if (init && ["ArrowFunctionExpression", "FunctionExpression"].includes(init.type)) {
          register(item.id.name, init, isExported);
        }
      }
    }
  };
  for (const statement of program.body) {
    if (statement.type === "ExportNamedDeclaration") {
      if (statement.declaration) registerDecl(statement.declaration, true);
      else if (!statement.source) {
        for (const spec of statement.specifiers ?? []) {
          const local = spec.local?.name;
          const exportedName = spec.exported?.name ?? spec.exported?.value;
          if (local && exportedName && topLevel.has(local)) {
            register(exportedName, topLevel.get(local), true);
          }
        }
      }
    } else {
      registerDecl(statement, false);
    }
  }
  return { topLevel, exported };
}

function functionReachesTemplate(fn, topLevel, visited = new Set()) {
  if (!fn || visited.has(fn)) return false;
  visited.add(fn);
  if (lexicalNodes(fn.body, isTemplateTagNode).length > 0) return true;
  const paramNames = new Set();
  for (const param of fn.params ?? []) patternNames(param, paramNames);
  const directCalls = lexicalUnshadowedDirectCalls(fn.body, paramNames);
  for (const name of directCalls) {
    const helper = topLevel.get(name);
    if (helper && functionReachesTemplate(helper, topLevel, visited)) return true;
  }
  return false;
}

function hasTemplateExport(modulePath, source, importedName) {
  if (!source || !/\b(?:html|staticHtml|svg|mathml)\s*`/.test(source)) return false;
  const parsed = parseSync(modulePath, source, { lang: "ts", sourceType: "module" });
  if (parsed.errors.length) return false;
  const { topLevel, exported } = collectTopLevelFunctions(parsed.program);
  const entries = exported.get(importedName) ?? [];
  return entries.some((fn) => functionReachesTemplate(fn, topLevel));
}

function memberKeyName(key) {
  if (!key) return undefined;
  return key.type === "PrivateIdentifier" ? `#${key.name}` : key.name;
}

function typeAnnotationName(typeNode) {
  if (!typeNode) return undefined;
  if (typeNode.type === "TSTypeReference" && typeNode.typeName?.type === "Identifier") {
    return typeNode.typeName.name;
  }
  if (typeNode.type === "TSUnionType") {
    const nonNullish = typeNode.types.filter(
      (item) => item.type !== "TSUndefinedKeyword" && item.type !== "TSNullKeyword"
    );
    if (nonNullish.length === 1) return typeAnnotationName(nonNullish[0]);
  }
  return undefined;
}

const siblingProgramCache = new WeakMap();
/** Program of a sibling module, or undefined when it has syntax errors. */
function siblingProgram(modulePath, sources) {
  let programs = siblingProgramCache.get(sources);
  if (!programs) siblingProgramCache.set(sources, programs = new Map());
  if (!programs.has(modulePath)) {
    const parsed = parseSync(modulePath, sources.get(modulePath), { lang: "ts", sourceType: "module" });
    programs.set(modulePath, parsed.errors.length > 0 ? undefined : parsed.program);
  }
  return programs.get(modulePath);
}

const moduleExportName = (node) => node?.name ?? node?.value;

/** The module and name behind an import binding of `program`. */
function importedBinding(modulePath, program, localName, sources) {
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    const specifier = statement.specifiers.find(item => item.type === "ImportSpecifier" && item.local.name === localName);
    if (!specifier) continue;
    const target = resolveSibling(modulePath, statement.source.value, sources);
    return target && { target, name: moduleExportName(specifier.imported) };
  }
  return undefined;
}

/** Top-level declaration node of `name`: a function, a class, a type alias or a variable's initializer. */
function topLevelDeclaration(program, name) {
  for (const statement of program.body) {
    const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (declaration?.type === "VariableDeclaration") {
      const variable = declaration.declarations.find(item => item.id.type === "Identifier" && item.id.name === name);
      if (variable) return variable.init ?? undefined;
    } else if (declaration?.id?.name === name) return declaration;
  }
  return undefined;
}

/** Follows re-exports to the module that declares `name`: `{ modulePath, program, declaration }`. */
function resolveExportedDeclaration(modulePath, name, sources, seen = new Set()) {
  const key = `${modulePath}\0${name}`;
  if (seen.has(key)) return undefined;
  seen.add(key);
  const program = siblingProgram(modulePath, sources);
  if (!program) return undefined;
  const follow = (specifier, imported) => {
    const target = resolveSibling(modulePath, specifier, sources);
    return target && resolveExportedDeclaration(target, imported, sources, seen);
  };
  for (const statement of program.body) {
    if (statement.type !== "ExportNamedDeclaration") continue;
    if (statement.declaration) {
      const names = statement.declaration.type === "VariableDeclaration"
        ? statement.declaration.declarations.map(item => item.id.name)
        : [statement.declaration.id?.name];
      if (names.includes(name)) return { modulePath, program, declaration: topLevelDeclaration(program, name) };
      continue;
    }
    const specifier = statement.specifiers.find(item => moduleExportName(item.exported) === name);
    if (!specifier) continue;
    const local = moduleExportName(specifier.local);
    if (statement.source) return follow(statement.source.value, local);
    const imported = importedBinding(modulePath, program, local, sources);
    return imported
      ? resolveExportedDeclaration(imported.target, imported.name, sources, seen)
      : { modulePath, program, declaration: topLevelDeclaration(program, local) };
  }
  for (const statement of program.body) {
    if (statement.type !== "ExportAllDeclaration" || statement.exported) continue;
    const found = follow(statement.source.value, name);
    if (found) return found;
  }
  return undefined;
}

/** Whether running a declaration can reach a literal `import()` of the controller module. */
function reachesControllerImport({ modulePath, program, declaration }, controllerPath, sources, seen = new Set()) {
  if (!declaration || seen.has(declaration)) return false;
  seen.add(declaration);
  let found = false;
  const followName = (name, property) => {
    const local = topLevelDeclaration(program, name);
    if (local) {
      const table = unwrapExpr(local);
      const member = property !== undefined && table.type === "ObjectExpression" &&
        table.properties.find(item => item.type === "Property" && !item.computed && moduleExportName(item.key) === property);
      return reachesControllerImport({ modulePath, program, declaration: member ? member.value : local }, controllerPath, sources, seen);
    }
    const imported = importedBinding(modulePath, program, name, sources);
    const target = imported && resolveExportedDeclaration(imported.target, imported.name, sources);
    return Boolean(target) && reachesControllerImport(target, controllerPath, sources, seen);
  };
  const visit = (node, shadowed) => {
    if (found || !node || typeof node !== "object") return;
    if (typeof node.type === "string" && node.type.startsWith("TS") && !node.expression) return;
    if (node.type === "ImportExpression") {
      found = typeof node.source?.value === "string" &&
        resolveSibling(modulePath, node.source.value, sources) === controllerPath;
      return;
    }
    let inner = shadowed;
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) {
      const scope = new Set();
      for (const parameter of node.params) patternNames(parameter, scope);
      for (const item of lexicalNodes(node.body, child => child.type === "VariableDeclarator")) patternNames(item.id, scope);
      inner = [...shadowed, scope];
    }
    const visible = (name) => !inner.some(names => names.has(name));
    if (node.type === "Identifier") {
      if (visible(node.name)) found = followName(node.name);
      return;
    }
    if (node.type === "MemberExpression" && !node.computed) {
      if (node.object.type === "Identifier") {
        if (visible(node.object.name)) found = followName(node.object.name, node.property.name);
      } else visit(node.object, inner);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (["parent", "id", "params"].includes(key) || key === "key" && !node.computed) continue;
      if (Array.isArray(value)) for (const child of value) visit(child, inner);
      else visit(value, inner);
    }
  };
  visit(declaration, []);
  return found;
}

/**
 * Local names of `typeof import(controller)` aliases that come from a sibling module of loaders. This
 * module must also call an export of a sibling that reaches the `import()` of the controller module.
 */
function siblingLoaderTypeAliases(modulePath, program, controllerPath, sources) {
  const aliases = new Set();
  const { calls } = unshadowedReferences(program);
  const typeNames = new Set();
  visitAst(program, (node) => {
    if (node.type === "TSTypeReference" && node.typeName?.type === "Identifier") typeNames.add(node.typeName.name);
  });
  const called = [];
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    const target = resolveSibling(modulePath, statement.source.value, sources);
    if (!target || target === controllerPath) continue;
    for (const specifier of statement.specifiers) {
      if (specifier.type !== "ImportSpecifier") continue;
      const name = moduleExportName(specifier.imported);
      const typeOnly = statement.importKind === "type" || specifier.importKind === "type";
      if (!typeOnly && calls.has(specifier.local.name)) called.push({ target, name });
      if (!typeNames.has(specifier.local.name)) continue;
      const found = resolveExportedDeclaration(target, name, sources);
      const query = found?.declaration?.type === "TSTypeAliasDeclaration" ? found.declaration.typeAnnotation : undefined;
      if (query?.type !== "TSTypeQuery" || query.exprName?.type !== "TSImportType") continue;
      if (resolveSibling(found.modulePath, query.exprName.source?.value ?? "", sources) === controllerPath) aliases.add(specifier.local.name);
    }
  }
  if (aliases.size === 0) return aliases;
  const loads = called.some(({ target, name }) => {
    const found = resolveExportedDeclaration(target, name, sources);
    return Boolean(found) && reachesControllerImport(found, controllerPath, sources);
  });
  return loads ? aliases : new Set();
}

function isCustomElementClass(cls) {
  if (!cls?.superClass) return false;
  let found = false;
  visitAst(cls.superClass, (node) => {
    if (node.type === "Identifier" && CUSTOM_ELEMENT_BASES.has(node.name)) found = true;
  });
  return found;
}

// Recognize module-cached lazy host controllers:
// `import type { Ctrl } from './ctrl.js'`, a real `import('./ctrl.js')` in the module, and an
// invoked class factory method taking `mod: typeof import('./ctrl.js')` (or a type alias of it)
// that constructs `new mod.Ctrl(this, ...)`. The import and the type alias may both live in one
// sibling module of loaders, see `siblingLoaderTypeAliases`.
function moduleLazyHostController(program, classes, specifier, importedName, siblingAliases) {
  const hasLiteralImport = someNode(
    program,
    (node) => node.type === "ImportExpression" && node.source?.value === specifier
  );
  if (!hasLiteralImport && siblingAliases.size === 0) return false;
  const moduleTypeAliases = new Set(siblingAliases);
  for (const statement of program.body) {
    if (
      statement.type === "TSTypeAliasDeclaration" &&
      statement.id?.type === "Identifier" &&
      statement.typeAnnotation?.type === "TSTypeQuery" &&
      statement.typeAnnotation.exprName?.type === "TSImportType" &&
      statement.typeAnnotation.exprName.source?.value === specifier
    ) {
      moduleTypeAliases.add(statement.id.name);
    }
  }
  const matchesModuleType = (typeNode) => {
    if (!typeNode) return false;
    if (
      typeNode.type === "TSTypeQuery" &&
      typeNode.exprName?.type === "TSImportType" &&
      typeNode.exprName.source?.value === specifier
    ) {
      return true;
    }
    return (
      typeNode.type === "TSTypeReference" &&
      typeNode.typeName?.type === "Identifier" &&
      moduleTypeAliases.has(typeNode.typeName.name)
    );
  };
  const ownCall = (node) =>
    node?.type === "CallExpression" &&
    node.callee?.type === "MemberExpression" &&
    node.callee.object?.type === "ThisExpression" &&
    !node.callee.computed;

  for (const cls of classes) {
    const methods = cls.body.body.filter(
      (node) =>
        node.type === "MethodDefinition" &&
        !node.computed &&
        ["Identifier", "PrivateIdentifier"].includes(node.key.type)
    );
    const factories = new Set();
    for (const method of methods) {
      for (const parameter of method.value?.params ?? []) {
        if (parameter.type !== "Identifier") continue;
        if (!matchesModuleType(parameter.typeAnnotation?.typeAnnotation)) continue;
        if (boundNames(method.value.body).has(parameter.name)) continue;
        const constructsHostController = lexicalNodes(
          method.value.body,
          (node) =>
            node.type === "NewExpression" &&
            node.callee?.type === "MemberExpression" &&
            !node.callee.computed &&
            node.callee.object?.type === "Identifier" &&
            node.callee.object.name === parameter.name &&
            node.callee.property?.type === "Identifier" &&
            node.callee.property.name === importedName &&
            node.arguments?.[0]?.type === "ThisExpression"
        ).length > 0;
        if (constructsHostController) factories.add(memberKeyName(method.key));
      }
    }
    if (!factories.size) continue;
    for (const method of methods) {
      if (
        someNode(
          method.value?.body,
          (node) => ownCall(node) && factories.has(memberKeyName(node.callee.property))
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

// Resolve `export const loader = mapFeatureLoader(() => import('./target.js'))` from a module
// importing `mapFeatureLoader` from `map-feature-loader-core`.
function resolveFeatureLoaderTarget(loaderModulePath, loaderSource, importedName, sources) {
  if (!loaderSource || !loaderSource.includes("mapFeatureLoader")) return undefined;
  const parsed = parseSync(loaderModulePath, loaderSource, { lang: "ts", sourceType: "module" });
  if (parsed.errors.length) return undefined;
  const loaderFns = new Set();
  for (const statement of parsed.program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    const spec = statement.source?.value;
    if (!spec || !/map-feature-loader-core\.(?:js|ts)$/.test(spec)) continue;
    for (const specifier of statement.specifiers ?? []) {
      const orig = specifier.imported?.name ?? specifier.imported?.value ?? specifier.local?.name;
      if (orig === "mapFeatureLoader" && specifier.local?.name) loaderFns.add(specifier.local.name);
    }
  }
  if (!loaderFns.size) return undefined;
  for (const statement of parsed.program.body) {
    if (statement.type !== "ExportNamedDeclaration" || statement.declaration?.type !== "VariableDeclaration") continue;
    for (const decl of statement.declaration.declarations) {
      if (decl.id?.type !== "Identifier" || decl.id.name !== importedName) continue;
      const call = unwrapExpr(decl.init);
      if (!call || call.type !== "CallExpression" || call.callee?.type !== "Identifier" || !loaderFns.has(call.callee.name)) {
        continue;
      }
      const importer = unwrapExpr(call.arguments?.[0]);
      if (!importer || !["ArrowFunctionExpression", "FunctionExpression"].includes(importer.type)) continue;
      let importExpr;
      if (importer.body?.type === "ImportExpression") importExpr = importer.body;
      else if (importer.body?.type === "BlockStatement") {
        const ret = importer.body.body.find((stmt) => stmt.type === "ReturnStatement");
        if (ret?.argument && unwrapExpr(ret.argument)?.type === "ImportExpression") {
          importExpr = unwrapExpr(ret.argument);
        }
      }
      const specifier = importExpr?.source?.value;
      if (typeof specifier !== "string") continue;
      const target = resolveSibling(loaderModulePath, specifier, sources);
      if (target && !/(?:^|\.)styles\.ts$/.test(target) && !/\/lr-[a-z0-9-]+\.ts$/.test(target)) {
        return target;
      }
    }
  }
  return undefined;
}

/** The import() specifiers of the entries of an exported loader table that `program` really calls. */
function calledLoaderSpecifiers(program, localName, tablePath, tableSource, exportName) {
  if (!tableSource || !tableSource.includes("import(")) return [];
  const table = parseSync(tablePath, tableSource, { lang: "ts", sourceType: "module" }).program.body
    .filter((statement) => statement.type === "ExportNamedDeclaration" && statement.declaration?.type === "VariableDeclaration")
    .flatMap((statement) => statement.declaration.declarations)
    .find((declaration) => declaration.id?.name === exportName);
  const object = unwrapExpr(table?.init);
  if (object?.type !== "ObjectExpression") return [];
  return object.properties.flatMap((property) => {
    const load = property.type === "Property" && !property.computed ? unwrapExpr(property.value) : undefined;
    const imported = load?.type === "ArrowFunctionExpression" ? unwrapExpr(load.body) : undefined;
    if (imported?.type !== "ImportExpression" || typeof imported.source?.value !== "string") return [];
    const name = property.key.name ?? property.key.value;
    const called = someNode(program, (node) => node.type === "CallExpression" &&
      node.callee?.type === "MemberExpression" && !node.callee.computed &&
      node.callee.object?.type === "Identifier" && node.callee.object.name === localName &&
      node.callee.property?.name === name);
    return called ? [imported.source.value] : [];
  });
}

function isLoadedPropertyOf(node, loaderLocalName, shadowed) {
  const expr = unwrapExpr(node);
  return (
    expr?.type === "MemberExpression" &&
    !expr.computed &&
    expr.object?.type === "Identifier" &&
    expr.object.name === loaderLocalName &&
    expr.property?.type === "Identifier" &&
    expr.property.name === "loaded" &&
    !shadowed.some((names) => names.has(loaderLocalName))
  );
}

// Find all member names called on `<loaderLocalName>.loaded` (directly or via an unshadowed local
// variable initialized to `<loaderLocalName>.loaded`).
function loadedMemberCalls(program, loaderLocalName) {
  const called = new Set();
  const visit = (node, shadowed, aliases) => {
    if (!node || typeof node !== "object") return;
    let scope;
    let nextAliases = aliases;
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) {
      scope = new Set();
      if (node.id?.name) scope.add(node.id.name);
      for (const parameter of node.params ?? []) patternNames(parameter, scope);
      nextAliases = new Set();
    } else if (["BlockStatement", "SwitchStatement"].includes(node.type)) {
      scope = new Set();
      for (const stmt of node.body ?? node.cases ?? []) {
        if (stmt.type === "VariableDeclaration") {
          for (const decl of stmt.declarations) {
            if (decl.id?.type === "Identifier" && isLoadedPropertyOf(decl.init, loaderLocalName, shadowed)) {
              if (nextAliases === aliases) nextAliases = new Set(aliases);
              nextAliases.add(decl.id.name);
            } else {
              patternNames(decl.id, scope);
            }
          }
        }
      }
    } else if (node.type === "CatchClause") {
      scope = patternNames(node.param, new Set());
    } else if (["ForStatement", "ForInStatement", "ForOfStatement"].includes(node.type)) {
      scope = boundNames(node.init ?? node.left);
    }
    const inner = scope && scope.size > 0 ? [...shadowed, scope] : shadowed;
    if (node.type === "CallExpression") {
      const callee = unwrapExpr(node.callee);
      if (callee?.type === "MemberExpression" && !callee.computed && callee.property?.type === "Identifier") {
        const obj = unwrapExpr(callee.object);
        if (
          isLoadedPropertyOf(obj, loaderLocalName, inner) ||
          (obj?.type === "Identifier" && nextAliases.has(obj.name) && !inner.some((names) => names.has(obj.name)))
        ) {
          called.add(callee.property.name);
        }
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent") continue;
      if (Array.isArray(value)) for (const child of value) visit(child, inner, nextAliases);
      else if (value && typeof value === "object") visit(value, inner, nextAliases);
    }
  };
  visit(program, [], new Set());
  return called;
}

// Find all `render[A-Z]*` member calls in a module (used to check whether a component invokes a
// runtime class's render method).
function invokedRenderMethodNames(program) {
  const names = new Set();
  visitAst(program, (node) => {
    if (node.type !== "CallExpression") return;
    const callee = unwrapExpr(node.callee);
    if (
      callee?.type === "MemberExpression" &&
      !callee.computed &&
      callee.property?.type === "Identifier" &&
      RENDER_METHOD_RE.test(callee.property.name)
    ) {
      names.add(callee.property.name);
    }
  });
  return names;
}

// Collect class-member bindings to imported collaborator class names inside a module:
// - `this.prop = new LocalClass(...)`, field `prop = new LocalClass(...)`, or `prop = this.make()`
//   where `make()` is typed or returns `new LocalClass(...)`
// - field `prop: LocalClass` or constructor parameter property `private prop: LocalClass`
// - destructured `const { prop } = this` referencing one of those collaborator fields
// Returns:
// - `direct`: Map<localClassName, Set<renderMethodName>> for `prop.renderX()` calls
// - `viaAccessor`: Map<localClassName, Array<{ accessor: string, renderMethod: string }>> for
//   `const rt = this.prop.getRt(); rt.renderX()` or `this.prop.getRt()?.renderX()` calls
function collaboratorRenderMethodCalls(program, importedClassNames) {
  const direct = new Map();
  const viaAccessor = new Map();
  if (!importedClassNames.size) return { direct, viaAccessor };
  const recordDirect = (className, methodName) => {
    let set = direct.get(className);
    if (!set) direct.set(className, set = new Set());
    set.add(methodName);
  };
  const recordAccessor = (className, accessor, renderMethod) => {
    let list = viaAccessor.get(className);
    if (!list) viaAccessor.set(className, list = []);
    list.push({ accessor, renderMethod });
  };

  for (const statement of program.body) {
    const decl = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (decl?.type !== "ClassDeclaration") continue;
    const methodReturnClass = new Map();
    for (const member of decl.body.body) {
      if (member.type !== "MethodDefinition" || member.computed) continue;
      const key = memberKeyName(member.key);
      if (!key) continue;
      const retType = typeAnnotationName(member.value?.returnType?.typeAnnotation);
      if (retType && importedClassNames.has(retType)) {
        methodReturnClass.set(key, retType);
        continue;
      }
      if (member.value?.body) {
        const created = lexicalNodes(
          member.value.body,
          (node) =>
            node.type === "ReturnStatement" &&
            unwrapExpr(node.argument)?.type === "NewExpression" &&
            unwrapExpr(node.argument).callee?.type === "Identifier" &&
            importedClassNames.has(unwrapExpr(node.argument).callee.name)
        );
        if (created.length === 1) {
          methodReturnClass.set(key, unwrapExpr(created[0].argument).callee.name);
        }
      }
    }

    const propToClass = new Map();
    for (const member of decl.body.body) {
      if (member.type === "PropertyDefinition" && !member.computed) {
        const key = memberKeyName(member.key);
        const typeName = typeAnnotationName(member.typeAnnotation?.typeAnnotation);
        if (key && typeName && importedClassNames.has(typeName)) propToClass.set(key, typeName);
        const init = unwrapExpr(member.value);
        if (key && init?.type === "NewExpression" && init.callee?.type === "Identifier" && importedClassNames.has(init.callee.name)) {
          propToClass.set(key, init.callee.name);
        } else if (
          key &&
          init?.type === "CallExpression" &&
          unwrapExpr(init.callee)?.type === "MemberExpression" &&
          unwrapExpr(init.callee).object?.type === "ThisExpression" &&
          !unwrapExpr(init.callee).computed
        ) {
          const factoryKey = memberKeyName(unwrapExpr(init.callee).property);
          if (factoryKey && methodReturnClass.has(factoryKey)) {
            propToClass.set(key, methodReturnClass.get(factoryKey));
          }
        }
      } else if (member.type === "MethodDefinition" && member.kind === "constructor") {
        for (const param of member.value?.params ?? []) {
          if (param.type !== "TSParameterProperty") continue;
          const inner = param.parameter?.type === "AssignmentPattern" ? param.parameter.left : param.parameter;
          if (inner?.type !== "Identifier") continue;
          const typeName = typeAnnotationName(inner.typeAnnotation?.typeAnnotation);
          if (typeName && importedClassNames.has(typeName)) propToClass.set(inner.name, typeName);
        }
        visitAst(member.value?.body, (node) => {
          if (
            node.type === "AssignmentExpression" &&
            node.left?.type === "MemberExpression" &&
            node.left.object?.type === "ThisExpression" &&
            !node.left.computed
          ) {
            const key = memberKeyName(node.left.property);
            const rhs = unwrapExpr(node.right);
            if (key && rhs?.type === "NewExpression" && rhs.callee?.type === "Identifier" && importedClassNames.has(rhs.callee.name)) {
              propToClass.set(key, rhs.callee.name);
            }
          }
        });
      }
    }
    if (!propToClass.size) continue;

    const collaboratorOfReceiver = (expr, localPropAliases) => {
      const obj = unwrapExpr(expr);
      if (obj?.type === "MemberExpression" && obj.object?.type === "ThisExpression" && !obj.computed) {
        const propKey = memberKeyName(obj.property);
        return propKey ? propToClass.get(propKey) : undefined;
      }
      if (obj?.type === "Identifier") return localPropAliases.get(obj.name);
      return undefined;
    };

    const accessorCallOf = (expr, localPropAliases) => {
      const call = unwrapExpr(expr);
      if (call?.type !== "CallExpression") return undefined;
      const callee = unwrapExpr(call.callee);
      if (callee?.type !== "MemberExpression" || callee.computed || callee.property?.type !== "Identifier") {
        return undefined;
      }
      const className = collaboratorOfReceiver(callee.object, localPropAliases);
      return className ? { className, accessor: callee.property.name } : undefined;
    };

    for (const member of decl.body.body) {
      if (member.type !== "MethodDefinition" || !member.value?.body) continue;
      const localPropAliases = new Map();
      const localAccessorValues = new Map();
      visitAst(member.value.body, (node) => {
        if (node.type !== "VariableDeclarator") return;
        if (node.id?.type === "ObjectPattern" && unwrapExpr(node.init)?.type === "ThisExpression") {
          for (const prop of node.id.properties ?? []) {
            if (prop.type !== "Property" || prop.computed) continue;
            const key = prop.key?.name;
            const local = prop.value?.type === "Identifier" ? prop.value.name : undefined;
            if (key && local && propToClass.has(key)) localPropAliases.set(local, propToClass.get(key));
          }
        } else if (node.id?.type === "Identifier" && node.init) {
          const acc = accessorCallOf(node.init, localPropAliases);
          if (acc) localAccessorValues.set(node.id.name, acc);
        }
      });
      visitAst(member.value.body, (node) => {
        if (node.type !== "CallExpression") return;
        const callee = unwrapExpr(node.callee);
        if (
          callee?.type !== "MemberExpression" ||
          callee.computed ||
          callee.property?.type !== "Identifier" ||
          !COLLABORATOR_RENDER_METHOD_RE.test(callee.property.name)
        ) {
          return;
        }
        const directClass = collaboratorOfReceiver(callee.object, localPropAliases);
        if (directClass) {
          recordDirect(directClass, callee.property.name);
          return;
        }
        const chained = accessorCallOf(callee.object, localPropAliases);
        if (chained) {
          recordAccessor(chained.className, chained.accessor, callee.property.name);
          return;
        }
        const obj = unwrapExpr(callee.object);
        if (obj?.type === "Identifier" && localAccessorValues.has(obj.name)) {
          const acc = localAccessorValues.get(obj.name);
          recordAccessor(acc.className, acc.accessor, callee.property.name);
        }
      });
    }
  }
  return { direct, viaAccessor };
}

// Verify whether class `className` in `modulePath` (a non-custom-element helper class) defines
// `accessorName()` which creates/returns a lazy `mapFeatureLoader` runtime whose `renderMethod`
// reaches a real Lit template.
function classAccessorReachesTemplate(modulePath, className, accessorName, renderMethod, sources) {
  const source = sources.get(modulePath);
  if (!source) return false;
  const parsed = parseSync(modulePath, source, { lang: "ts", sourceType: "module" });
  if (parsed.errors.length) return false;
  let targetClass;
  for (const statement of parsed.program.body) {
    const decl = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (decl?.type === "ClassDeclaration" && decl.id?.name === className) {
      targetClass = decl;
      break;
    }
  }
  if (!targetClass || isCustomElementClass(targetClass)) return false;
  const method = targetClass.body.body.find(
    (member) =>
      member.type === "MethodDefinition" &&
      !member.computed &&
      member.key?.type === "Identifier" &&
      member.key.name === accessorName
  );
  if (!method?.value?.body) return false;

  const featureLoaders = new Map();
  for (const statement of parsed.program.body) {
    if (statement.type !== "ImportDeclaration" || statement.importKind === "type") continue;
    const target = resolveSibling(modulePath, statement.source.value, sources);
    if (!target || /(?:^|\.)styles\.ts$/.test(target)) continue;
    for (const spec of statement.specifiers ?? []) {
      if (spec.importKind === "type") continue;
      const local = spec.local?.name;
      if (!local) continue;
      const orig = spec.type === "ImportSpecifier" ? spec.imported?.name ?? spec.imported?.value ?? local : local;
      const loaderTarget = resolveFeatureLoaderTarget(target, sources.get(target), orig, sources);
      if (loaderTarget) featureLoaders.set(local, loaderTarget);
    }
  }
  const renderMethods = new Set([renderMethod]);
  for (const [loaderLocal, loaderTarget] of featureLoaders) {
    for (const memberName of loadedMemberCalls(method.value.body, loaderLocal)) {
      if (factoryExportReachesTemplate(loaderTarget, memberName, renderMethods, sources)) return true;
    }
  }
  return false;
}

// Verify whether class `className` in `modulePath` (a non-custom-element helper class) defines
// `methodName` (`render*`) and whether that method reaches a Lit template directly, via
// same-module helpers, or via collaborator `render*` delegation (cycle-safe).
function classMethodReachesTemplate(modulePath, className, methodName, sources, visiting = new Set()) {
  const visitKey = `${modulePath}\0${className}\0${methodName}`;
  if (visiting.has(visitKey)) return false;
  visiting.add(visitKey);
  const source = sources.get(modulePath);
  if (!source) return false;
  const parsed = parseSync(modulePath, source, { lang: "ts", sourceType: "module" });
  if (parsed.errors.length) return false;
  const { topLevel } = collectTopLevelFunctions(parsed.program);
  let targetClass;
  for (const statement of parsed.program.body) {
    const decl = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (decl?.type === "ClassDeclaration" && decl.id?.name === className) {
      targetClass = decl;
      break;
    }
  }
  if (!targetClass || isCustomElementClass(targetClass)) return false;
  const method = targetClass.body.body.find(
    (member) =>
      member.type === "MethodDefinition" &&
      !member.computed &&
      member.key?.type === "Identifier" &&
      member.key.name === methodName
  );
  if (!method?.value?.body) return false;
  if (functionReachesTemplate(method.value, topLevel)) return true;

  // Check whether the method delegates to an imported non-component collaborator's `render*` method.
  const importedClasses = new Map();
  for (const statement of parsed.program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    const target = resolveSibling(modulePath, statement.source.value, sources);
    if (!target || /(?:^|\.)styles\.ts$/.test(target) || target.endsWith(".class.ts")) continue;
    for (const spec of statement.specifiers ?? []) {
      const local = spec.local?.name;
      if (!local) continue;
      const orig = spec.type === "ImportSpecifier" ? spec.imported?.name ?? spec.imported?.value ?? local : local;
      importedClasses.set(local, { target, orig });
    }
  }
  const { direct: delegated } = collaboratorRenderMethodCalls(parsed.program, new Set(importedClasses.keys()));
  for (const [localClass, methods] of delegated) {
    const info = importedClasses.get(localClass);
    if (!info) continue;
    for (const subMethod of methods) {
      if (classMethodReachesTemplate(info.target, info.orig, subMethod, sources, visiting)) return true;
    }
  }
  return false;
}

// Check whether `factoryName` in `modulePath` is an exported factory returning `new RuntimeClass(...)`
// where `RuntimeClass` has a `render*` method present in `invokedRenderMethods` that reaches a Lit template.
function factoryExportReachesTemplate(modulePath, factoryName, invokedRenderMethods, sources) {
  if (!invokedRenderMethods.size) return false;
  const source = sources.get(modulePath);
  if (!source) return false;
  const parsed = parseSync(modulePath, source, { lang: "ts", sourceType: "module" });
  if (parsed.errors.length) return false;
  const { exported } = collectTopLevelFunctions(parsed.program);
  const fns = exported.get(factoryName) ?? [];
  for (const fn of fns) {
    const createdClasses = new Set();
    for (const node of lexicalNodes(fn.body, (item) => item.type === "NewExpression" && item.callee?.type === "Identifier")) {
      createdClasses.add(node.callee.name);
    }
    for (const className of createdClasses) {
      for (const methodName of invokedRenderMethods) {
        if (classMethodReachesTemplate(modulePath, className, methodName, sources)) return true;
      }
    }
  }
  return false;
}

// Recognize the literal loader -> destructured export -> typed factory -> new Parameter(this)
// chain. An annotation or type-only import alone does not establish a render surface.
function classLazyHostController(program, specifier, importedName, localType) {
  const name = key => key.type === "PrivateIdentifier" ? `#${key.name}` : key.name;
  const methods = program.body.body.filter(node => node.type === "MethodDefinition" && !node.computed &&
    ["Identifier", "PrivateIdentifier"].includes(node.key.type));
  const loaders = new Set(methods.filter(method => method.value?.body?.body.some(statement =>
    statement.type === "ReturnStatement" && statement.argument?.type === "ImportExpression" &&
    statement.argument.source?.value === specifier)).map(method => name(method.key)));
  if (!loaders.size) return false;
  const ownCall = node => node?.type === "CallExpression" && node.callee?.type === "MemberExpression" &&
    node.callee.object?.type === "ThisExpression" && !node.callee.computed;
  const factories = new Map();
  for (const method of methods) {
    for (const [index, parameter] of (method.value?.params ?? []).entries()) {
      if (parameter.type !== "Identifier" || parameter.typeAnnotation?.typeAnnotation?.type !== "TSTypeQuery" ||
        parameter.typeAnnotation.typeAnnotation.exprName?.name !== localType) continue;
      if (!boundNames(method.value.body).has(parameter.name) && lexicalNodes(method.value.body, node => node.type === "NewExpression" &&
        node.callee?.type === "Identifier" && node.callee.name === parameter.name &&
        node.arguments?.[0]?.type === "ThisExpression").length) factories.set(name(method.key), index);
    }
  }
  for (const then of methods.flatMap(method => lexicalNodes(method.value.body, node => node.type === "CallExpression" &&
    node.callee?.type === "MemberExpression" && !node.callee.computed && name(node.callee.property) === "then"))) {
    const load = then.callee.object;
    if (!ownCall(load) || !loaders.has(name(load.callee.property))) continue;
    const callback = then.arguments?.[0];
    if (callback?.type !== "ArrowFunctionExpression" || callback.params?.[0]?.type !== "ObjectPattern") continue;
    const binding = callback.params[0].properties.find(property => property.type === "Property" &&
      !property.computed && property.key?.name === importedName && property.value?.type === "Identifier");
    if (!binding || boundNames(callback.body).has(binding.value.name)) continue;
    for (const call of lexicalNodes(callback.body, ownCall)) {
      const index = factories.get(name(call.callee.property));
      const argument = call.arguments[index];
      if (argument?.type === "Identifier" && argument.name === binding.value.name) return true;
    }
  }
  return false;
}

function moduleEdges(modulePath, source, sources, allowDynamicImports, ancestorRenderMethods = new Set()) {
  const parsed = parseSync(modulePath, source, {
    lang: "ts",
    sourceType: "module",
  });
  if (parsed.errors.length > 0) {
    throw new Error(
      `${modulePath}: unable to parse render reachability: ${parsed.errors[0].message}`
    );
  }

  const { calls, controllers, superclasses, dynamicImports, classes } = moduleReferences(parsed.program);
  // Only actual comments establish an explicit controller render surface; string/template text
  // and annotations without a value import constructed for this host provide no evidence.
  const renderControllers = new Set(parsed.comments.flatMap((comment) =>
    [...comment.value.matchAll(/^\s*\*?\s*@renderController\s+([A-Za-z_$][\w$]*)\s*$/gm)]
      .map((match) => match[1])));
  const targets = new Map();
  const localRenderMethods = invokedRenderMethodNames(parsed.program);
  const allRenderMethods = new Set([...ancestorRenderMethods, ...localRenderMethods]);
  const collaboratorImports = new Map();
  const loaderTables = [];

  for (const statement of parsed.program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    const target = resolveSibling(modulePath, statement.source.value, sources);
    if (!target || /(?:^|\.)styles\.ts$/.test(target)) continue;

    for (const specifier of statement.specifiers) {
      const typeOnly = statement.importKind === "type" || specifier.importKind === "type";
      const localName = specifier.local?.name;
      if (!localName) continue;
      const importedName =
        specifier.type === "ImportSpecifier"
          ? specifier.imported?.name ?? specifier.imported?.value ?? localName
          : localName;
      if (!typeOnly) loaderTables.push({ target, importedName, localName });
      if (!target.endsWith(".class.ts")) {
        collaboratorImports.set(localName, { target, importedName });
      }
      const isLazyController = renderControllers.has(localName) && (
        classes.some(node => classLazyHostController(node, statement.source.value, importedName, localName)) ||
        moduleLazyHostController(parsed.program, classes, statement.source.value, importedName,
          siblingLoaderTypeAliases(modulePath, parsed.program, target, sources))
      );
      if (typeOnly && !isLazyController) continue;
      const isSuperclass = !typeOnly && superclasses.has(localName);
      const isRenderHelper =
        !typeOnly && calls.has(localName) &&
        (RENDER_HELPER_RE.test(importedName) ||
          unshadowedReferences(parsed.program).calls.has(localName) && hasTemplateExport(target, sources.get(target), importedName));
      const isRenderController =
        isLazyController || (!typeOnly && renderControllers.has(localName) && controllers.has(localName));
      if (isSuperclass || isRenderHelper || isRenderController) {
        targets.set(target, targets.get(target) || isRenderController);
      }
      if (!typeOnly) {
        const loaderTarget = resolveFeatureLoaderTarget(target, sources.get(target), importedName, sources);
        if (loaderTarget) {
          for (const memberName of loadedMemberCalls(parsed.program, localName)) {
            if (
              (RENDER_HELPER_RE.test(memberName) && hasTemplateExport(loaderTarget, sources.get(loaderTarget), memberName)) ||
              factoryExportReachesTemplate(loaderTarget, memberName, allRenderMethods, sources)
            ) {
              targets.set(loaderTarget, targets.get(loaderTarget) || false);
              break;
            }
          }
        }
      }
    }
  }

  // Follow non-component collaborator classes when this module invokes one of their `render*`
  // methods (directly, or on a runtime returned by one of their accessors) and that method
  // genuinely reaches a Lit template.
  if (collaboratorImports.size > 0) {
    const { direct, viaAccessor } = collaboratorRenderMethodCalls(
      parsed.program,
      new Set(collaboratorImports.keys())
    );
    for (const [localName, methods] of direct) {
      const info = collaboratorImports.get(localName);
      if (!info) continue;
      for (const methodName of methods) {
        if (classMethodReachesTemplate(info.target, info.importedName, methodName, sources)) {
          targets.set(info.target, targets.get(info.target) || false);
          break;
        }
      }
    }
    for (const [localName, accesses] of viaAccessor) {
      const info = collaboratorImports.get(localName);
      if (!info) continue;
      for (const { accessor, renderMethod } of accesses) {
        if (classAccessorReachesTemplate(info.target, info.importedName, accessor, renderMethod, sources)) {
          targets.set(info.target, targets.get(info.target) || false);
          break;
        }
      }
    }
  }
  // Only an annotated host-bound controller may contribute a lazy painting module. A component
  // can also lazy-load unrelated children, whose parts must not satisfy its own manifest contract.
  if (allowDynamicImports) {
    for (const specifier of dynamicImports) {
      const target = resolveSibling(modulePath, specifier, sources);
      if (target && !/(?:^|\.)styles\.ts$/.test(target)) {
        targets.set(target, targets.get(target) || false);
      }
    }
    // `chunks.svg()` on an imported table of loaders reaches the module that this one entry imports.
    for (const { target, importedName, localName } of loaderTables) {
      for (const specifier of calledLoaderSpecifiers(parsed.program, localName, target, sources.get(target), importedName)) {
        const chunk = resolveSibling(target, specifier, sources);
        if (chunk && !/(?:^|\.)styles\.ts$/.test(chunk)) targets.set(chunk, targets.get(chunk) || false);
      }
    }
    // A helper reached through a shared loader has no import() here: the controller names it, and the
    // name must be a template export of that module and a method this controller really calls.
    for (const comment of parsed.comments) {
      for (const [, name, specifier] of comment.value.matchAll(/^\s*\*?\s*@renderHelper\s+([A-Za-z_$][\w$]*)\s+from\s+(\S+)\s*$/gm)) {
        const target = resolveSibling(modulePath, specifier, sources);
        const called = someNode(parsed.program, node => node.type === "CallExpression" &&
          node.callee?.type === "MemberExpression" && !node.callee.computed && node.callee.property?.name === name);
        if (target && called && hasTemplateExport(target, sources.get(target), name)) targets.set(target, targets.get(target) || false);
      }
    }
  }
  return { targets, renderMethods: localRenderMethods };
}

/**
 * Returns only source that can contribute to a component's own rendered surface: its class module,
 * relative superclasses, explicitly invoked render helpers, annotated host-bound controllers,
 * literal dynamic imports from annotated host-bound controllers, verified `mapFeatureLoader`
 * template/runtime render helpers, and non-component collaborator classes whose invoked `render*`
 * methods genuinely reach a Lit template.
 * A controller's @renderController comment names its local value import and requires an actual
 * new Controller(this, ...) expression, directly or through a literal lazy loader and typed factory.
 * Invoked exports with an actual markup template body also contribute helper surfaces.
 * Stylesheets, registered child
 * classes, and unrelated siblings are deliberately excluded so selector text cannot satisfy a
 * documented `@csspart` contract.
 */
const moduleEdgeCache = new WeakMap();
/** `moduleEdges`, parsed once per module, mode, render-method context and source text for a given `sources` map. */
function cachedModuleEdges(modulePath, source, sources, allowDynamicImports, ancestorRenderMethods) {
  let cache = moduleEdgeCache.get(sources);
  if (!cache) moduleEdgeCache.set(sources, cache = new Map());
  const methodKey = ancestorRenderMethods.size ? [...ancestorRenderMethods].sort().join(",") : "";
  const key = `${modulePath}\0${allowDynamicImports}\0${methodKey}`;
  const hit = cache.get(key);
  if (hit && hit.source === source) return hit.result;
  const result = moduleEdges(modulePath, source, sources, allowDynamicImports, ancestorRenderMethods);
  cache.set(key, { source, result });
  return result;
}

export function renderSurfaceFor(modulePath, sources) {
  const seen = new Set();
  const addedSources = new Set();
  const reachableSources = [];

  const visit = (currentPath, allowDynamicImports = false, ancestorRenderMethods = new Set()) => {
    const methodKey = ancestorRenderMethods.size ? [...ancestorRenderMethods].sort().join(",") : "";
    const modeKey = `${currentPath}\0${allowDynamicImports}\0${methodKey}`;
    if (seen.has(modeKey)) return;
    seen.add(modeKey);
    const source = sources.get(currentPath);
    if (source === undefined) return;
    if (!addedSources.has(currentPath)) {
      addedSources.add(currentPath);
      reachableSources.push(source);
    }
    const { targets, renderMethods } = cachedModuleEdges(
      currentPath,
      source,
      sources,
      allowDynamicImports,
      ancestorRenderMethods,
    );
    const nextMethods = renderMethods.size
      ? new Set([...ancestorRenderMethods, ...renderMethods])
      : ancestorRenderMethods;
    for (const [target, isRenderController] of targets) {
      visit(target, isRenderController, nextMethods);
    }
  };

  visit(modulePath);
  return reachableSources.join("\n");
}

/**
 * Extracts TypeScript AST argument source slices for every direct `calleeName(...)` call so
 * generic type arguments containing commas (for example `LyraElement<LyraTableEventMap<T, K>>`)
 * never split arguments. Returns `null` when the source cannot be parsed as TypeScript.
 */
export function callArgumentSlices(source, calleeName) {
  const parsed = parseSync("render-surface.ts", source, {
    lang: "ts",
    sourceType: "module",
  });
  if (parsed.errors.length > 0) return null;
  const calls = [];
  visitAst(parsed.program, (node) => {
    if (
      node.type === "CallExpression" &&
      node.callee?.type === "Identifier" &&
      node.callee.name === calleeName
    ) {
      calls.push({
        start: node.start,
        args: node.arguments.map((arg) => source.slice(arg.start, arg.end)),
      });
    }
  });
  return calls;
}

// Match only the second binding in a const [selector, token] loop over literal pairs.
// Key by reference node so identical names outside this loop cannot contribute evidence.
function tuplePartBindings(program, loops) {
  const values = new Map();
  const tables = new Map();
  for (const declaration of program.body) {
    if (declaration.type !== "VariableDeclaration" || declaration.kind !== "const") continue;
    for (const { id, init } of declaration.declarations) {
      if (id.type === "Identifier") tables.set(id.name, tables.has(id.name) ? null : init);
    }
  }
  for (const { left, right, body } of loops) {
    const pattern = left.kind === "const" && left.declarations[0].id;
    const token = pattern.type === "ArrayPattern" && pattern.elements[1];
    if (token?.type !== "Identifier" || boundNames(body).has(token.name)) continue;
    if (right.type === "Identifier" && !unshadowedReferences(program).tables.has(right)) continue;
    const source = right.type === "Identifier" ? tables.get(right.name) : right;
    const table = source?.type === "TSAsExpression" ? source.expression : source;
    if (table?.type !== "ArrayExpression" || !table.elements.every(pair =>
      pair?.type === "ArrayExpression" && pair.elements.length === 2 &&
      pair.elements.every(item => item?.type === "Literal" && typeof item.value === "string"))) continue;
    const tokens = table.elements.map(pair => pair.elements[1]);
    for (const node of lexicalNodes(body, item => item.type === "Identifier" && item.name === token.name)) {
      values.set(node, tokens);
    }
  }
  return values;
}

/** DOMTokenList part sinks accept literal names and finite selector/part tables. */
export function literalDOMPartNames(source) {
  const parsed = parseSync('render-surface.ts', source, { lang: "ts", sourceType: "module" });
  const names = new Set();
  if (parsed.errors.length) return names;
  const calls = [];
  const loops = [];
  visitAst(parsed.program, node => {
    if (node.type === "ForOfStatement") loops.push(node);
    if (node.type === "CallExpression" && node.callee.object?.property?.name === "part") calls.push(node);
  });
  if (!calls.length) return names;
  const bindings = tuplePartBindings(parsed.program, loops);
  for (const call of calls) {
    const method = call.callee;
    const part = method?.object;
    if (method.type !== "MemberExpression" || method.computed || method.property.type !== "Identifier" ||
      !["add", "toggle"].includes(method.property?.name) ||
      part.type !== "MemberExpression" || part.computed || part.property.type !== "Identifier") continue;
    if (method.property.name === "toggle" && call.arguments[1]?.type === "Literal" &&
      call.arguments[1].value === false) continue;
    const args = method.property.name === "toggle" ? call.arguments.slice(0, 1) : call.arguments;
    for (const argument of args.flatMap(item => bindings.get(item) ?? item)) {
      if (argument.type === "Literal" && typeof argument.value === "string" &&
        /^[A-Za-z0-9_-]+$/.test(argument.value)) names.add(argument.value);
    }
  }
  return names;
}
