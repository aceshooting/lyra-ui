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

function hasTemplateExport(modulePath, source, importedName) {
  if (!/\b(?:html|staticHtml|svg|mathml)\s*`/.test(source)) return false;
  const parsed = parseSync(modulePath, source, { lang: "ts", sourceType: "module" });
  if (parsed.errors.length) return false;
  for (const statement of parsed.program.body) {
    if (statement.type !== "ExportNamedDeclaration") continue;
    const declaration = statement.declaration;
    const functions = declaration?.type === "FunctionDeclaration" && declaration.id?.name === importedName
      ? [declaration]
      : declaration?.type === "VariableDeclaration"
        ? declaration.declarations.filter(item => item.id?.name === importedName &&
          ["ArrowFunctionExpression", "FunctionExpression"].includes(item.init?.type)).map(item => item.init)
        : [];
    if (functions.some(fn => lexicalNodes(fn.body, node => node.type === "TaggedTemplateExpression" &&
      node.tag?.type === "Identifier" && /^(?:html|staticHtml|svg|mathml)$/.test(node.tag.name)).length)) return true;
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

function moduleEdges(modulePath, source, sources, allowDynamicImports) {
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
      const isLazyController = renderControllers.has(localName) &&
        classes.some(node => classLazyHostController(node, statement.source.value, importedName, localName));
      if (typeOnly && !isLazyController) continue;
      const isSuperclass = !typeOnly && superclasses.has(localName);
      const isRenderHelper =
        !typeOnly && calls.has(localName) &&
        (/^(?:render|create[A-Za-z0-9_$]*Template)/i.test(importedName) ||
          unshadowedReferences(parsed.program).calls.has(localName) && hasTemplateExport(target, sources.get(target), importedName));
      const isRenderController =
        isLazyController || (!typeOnly && renderControllers.has(localName) && controllers.has(localName));
      if (isSuperclass || isRenderHelper || isRenderController) {
        targets.set(target, targets.get(target) || isRenderController);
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
  return targets;
}

/**
 * Returns only source that can contribute to a component's own rendered surface: its class module,
 * relative superclasses, explicitly invoked render helpers, annotated host-bound controllers,
 * and literal dynamic imports from annotated host-bound controllers.
 * A controller's @renderController comment names its local value import and requires an actual
 * new Controller(this, ...) expression, directly or through a literal lazy loader and typed factory.
 * Invoked exports with an actual markup template body also contribute helper surfaces.
 * Stylesheets, registered child
 * classes, and unrelated siblings are deliberately excluded so selector text cannot satisfy a
 * documented `@csspart` contract.
 */
const moduleEdgeCache = new WeakMap();
/** `moduleEdges`, parsed once per module, mode and source text for a given `sources` map. */
function cachedModuleEdges(modulePath, source, sources, allowDynamicImports) {
  let cache = moduleEdgeCache.get(sources);
  if (!cache) moduleEdgeCache.set(sources, cache = new Map());
  const key = `${modulePath}\0${allowDynamicImports}`;
  const hit = cache.get(key);
  if (hit && hit.source === source) return hit.targets;
  const targets = moduleEdges(modulePath, source, sources, allowDynamicImports);
  cache.set(key, { source, targets });
  return targets;
}

export function renderSurfaceFor(modulePath, sources) {
  const seen = new Set();
  const addedSources = new Set();
  const reachableSources = [];

  const visit = (currentPath, allowDynamicImports = false) => {
    const modeKey = `${currentPath}\0${allowDynamicImports}`;
    if (seen.has(modeKey)) return;
    seen.add(modeKey);
    const source = sources.get(currentPath);
    if (source === undefined) return;
    if (!addedSources.has(currentPath)) {
      addedSources.add(currentPath);
      reachableSources.push(source);
    }
    for (const [target, isRenderController] of cachedModuleEdges(currentPath, source, sources, allowDynamicImports))
      visit(target, isRenderController);
  };

  visit(modulePath);
  return reachableSources.join("\n");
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
